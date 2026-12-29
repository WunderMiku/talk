package app.wundermiku.talk.nativeapp.data.repository

import android.content.Context
import android.util.LruCache
import app.wundermiku.talk.nativeapp.data.engine.DailyWordEngine
import app.wundermiku.talk.nativeapp.data.engine.ParadigmDetector
import app.wundermiku.talk.nativeapp.data.engine.SyncMergeEngine
import app.wundermiku.talk.nativeapp.data.local.BuiltinCorpus
import app.wundermiku.talk.nativeapp.data.local.HistoryEntity
import app.wundermiku.talk.nativeapp.data.local.SettingsStore
import app.wundermiku.talk.nativeapp.data.local.TalkDatabase
import app.wundermiku.talk.nativeapp.data.local.WordCacheEntity
import app.wundermiku.talk.nativeapp.data.local.WordbookItemEntity
import app.wundermiku.talk.nativeapp.data.model.DailyWordPick
import app.wundermiku.talk.nativeapp.data.model.Paradigm
import app.wundermiku.talk.nativeapp.data.model.RssArticle
import app.wundermiku.talk.nativeapp.data.model.SyncCacheRecordPayload
import app.wundermiku.talk.nativeapp.data.model.SyncSnapshotPayload
import app.wundermiku.talk.nativeapp.data.model.SyncWordbookStorePayload
import app.wundermiku.talk.nativeapp.data.model.TalkSettings
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import app.wundermiku.talk.nativeapp.data.model.Wordbook
import app.wundermiku.talk.nativeapp.data.model.WordbookItem
import app.wundermiku.talk.nativeapp.data.remote.CloudSyncClient
import app.wundermiku.talk.nativeapp.data.remote.LlmClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import java.time.LocalDate
import java.util.concurrent.TimeUnit

/**
 * 3-tier cache repository: L1 memory LRU -> L2 Room SQLite (WAL) -> L3 LLM / Talk Cloud (Workers + D1).
 */
class TalkRepository(context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        coerceInputValues = true
    }

    // Single shared HTTP/2 connection pool for minimal cold-start & battery overhead.
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val db = TalkDatabase.get(context)
    private val dao = db.talkDao()
    val settingsStore = SettingsStore(context)
    private val llmClient = LlmClient(httpClient, json)
    private val cloudClient = CloudSyncClient(httpClient, json)

    private val l1Cache = LruCache<String, WordEntry>(160)

    val settingsFlow: Flow<TalkSettings> = settingsStore.settingsFlow
    val recentHistoryFlow: Flow<List<HistoryEntity>> = dao.observeRecentHistory()

    val cachedEntriesFlow: Flow<List<WordEntry>> = dao.observeAllWords().map { rows ->
        rows.mapNotNull { decodeEntry(it.payloadJson) }
    }

    val wordbookItemsFlow: Flow<List<WordbookItem>> = dao.observeWordbookItems().map { rows ->
        rows.map {
            WordbookItem(
                term = it.term,
                bookId = it.bookId,
                gloss = it.gloss,
                addedAt = it.addedAt,
                updatedAt = it.updatedAt
            )
        }
    }

    val dailyWordFlow: Flow<DailyWordPick> = cachedEntriesFlow.map { entries ->
        DailyWordEngine.pick(LocalDate.now(), entries)
    }

    suspend fun seedBuiltinCorpusIfNeeded() = withContext(Dispatchers.IO) {
        if (dao.wordCount() > 0) return@withContext
        val now = System.currentTimeMillis()
        val cacheRows = BuiltinCorpus.entries.mapIndexed { idx, entry ->
            val key = ParadigmDetector.normalizeKey(entry.word, if (entry.isChunk) Paradigm.CHUNK else Paradigm.WORD)
            l1Cache.put(key, entry)
            WordCacheEntity(
                cacheKey = key,
                word = entry.word,
                kind = entry.kind,
                phonetic = entry.phonetic,
                translation = entry.translation,
                payloadJson = json.encodeToString(WordEntry.serializer(), entry),
                detail = "standard",
                updatedAt = now - idx * 1000L
            )
        }
        dao.upsertWords(cacheRows)

        val starterBookmarks = BuiltinCorpus.entries.take(4).mapIndexed { idx, entry ->
            WordbookItemEntity(
                termKey = entry.word.lowercase(),
                term = entry.word,
                bookId = SyncMergeEngine.DEFAULT_BOOK_ID,
                gloss = entry.translation,
                addedAt = now - idx * 1000L,
                updatedAt = now - idx * 1000L
            )
        }
        dao.upsertWordbookItems(starterBookmarks)
        dao.upsertHistory(HistoryEntity("serendipity", "serendipity", "word", now))
        dao.upsertHistory(HistoryEntity("chunk:take-off", "take off", "chunk", now - 2000L))
    }

    suspend fun lookup(rawQuery: String, forceRefresh: Boolean = false): WordEntry = withContext(Dispatchers.IO) {
        val clean = rawQuery.trim().replace(Regex("\\s+"), " ")
        val paradigm = ParadigmDetector.detect(clean)
        val isChunk = paradigm == Paradigm.CHUNK || paradigm == Paradigm.SENTENCE
        val key = ParadigmDetector.normalizeKey(clean, paradigm)

        dao.upsertHistory(
            HistoryEntity(
                queryKey = key,
                query = clean,
                kind = if (isChunk) "chunk" else "word",
                at = System.currentTimeMillis()
            )
        )

        if (!forceRefresh) {
            l1Cache.get(key)?.let { return@withContext it }
            dao.getWord(key)?.let { row ->
                decodeEntry(row.payloadJson)?.let { decoded ->
                    l1Cache.put(key, decoded)
                    return@withContext decoded
                }
            }
            BuiltinCorpus.entries.firstOrNull { it.word.equals(clean, ignoreCase = true) }?.let { builtin ->
                l1Cache.put(key, builtin)
                return@withContext builtin
            }
        }

        val settings = settingsFlow.first()
        val fetched = llmClient.lookupWordOrChunk(clean, isChunk, settings)
        saveEntry(key, fetched)
        fetched
    }

    private suspend fun saveEntry(key: String, entry: WordEntry) {
        l1Cache.put(key, entry)
        dao.upsertWord(
            WordCacheEntity(
                cacheKey = key,
                word = entry.word,
                kind = entry.kind,
                phonetic = entry.phonetic,
                translation = entry.translation,
                payloadJson = json.encodeToString(WordEntry.serializer(), entry),
                updatedAt = entry.updatedAt
            )
        )
    }

    suspend fun toggleBookmark(entry: WordEntry, currentlySaved: Boolean) = withContext(Dispatchers.IO) {
        val termKey = entry.word.trim().lowercase()
        if (currentlySaved) {
            dao.deleteWordbookItem(termKey)
        } else {
            val now = System.currentTimeMillis()
            dao.upsertWordbookItem(
                WordbookItemEntity(
                    termKey = termKey,
                    term = entry.word,
                    bookId = SyncMergeEngine.DEFAULT_BOOK_ID,
                    gloss = entry.translation,
                    addedAt = now,
                    updatedAt = now
                )
            )
        }
    }

    fun streamTranslation(text: String, style: String, settings: TalkSettings): Flow<String> =
        llmClient.streamTranslation(text, style, settings)

    suspend fun testCloudConnection(url: String, token: String): String {
        val res = cloudClient.ping(url, token)
        return "已连接 · ${res.backend} · rev ${res.rev}"
    }

    suspend fun syncWithCloudRun(url: String, token: String): String = withContext(Dispatchers.IO) {
        val wbItems = dao.getWordbookItems().map {
            WordbookItem(it.term, it.bookId, it.gloss, it.addedAt, it.updatedAt)
        }
        val booksMap = wbItems.groupBy { it.bookId }
        val books = buildList {
            add(Wordbook(SyncMergeEngine.DEFAULT_BOOK_ID, SyncMergeEngine.DEFAULT_BOOK_NAME, system = true, items = booksMap[SyncMergeEngine.DEFAULT_BOOK_ID].orEmpty()))
            for ((bookId, items) in booksMap) {
                if (bookId != SyncMergeEngine.DEFAULT_BOOK_ID) {
                    add(Wordbook(bookId, bookId, system = false, items = items))
                }
            }
        }
        val caches = dao.getAllWords().mapNotNull { row ->
            decodeEntry(row.payloadJson)?.let {
                SyncCacheRecordPayload(row.cacheKey, row.updatedAt, row.detail, 3, it)
            }
        }
        val localSnapshot = SyncSnapshotPayload(
            version = 1,
            updatedAt = System.currentTimeMillis(),
            deviceName = "talk-android-native",
            wordbooks = SyncWordbookStorePayload(version = 1, books = books),
            wordCache = caches
        )

        val remoteResult = cloudClient.mergeSync(url, token, localSnapshot)
        val merged = SyncMergeEngine.mergeSnapshots(localSnapshot, remoteResult.snapshot)

        val mergedItems = merged.wordbooks.books.flatMap { b ->
            b.items.map { item ->
                WordbookItemEntity(
                    termKey = item.term.trim().lowercase(),
                    term = item.term,
                    bookId = b.id,
                    gloss = item.gloss,
                    addedAt = item.addedAt,
                    updatedAt = item.updatedAt
                )
            }
        }
        if (mergedItems.isNotEmpty()) dao.upsertWordbookItems(mergedItems)

        val mergedCaches = merged.wordCache.mapNotNull { rec ->
            rec.data?.let { entry ->
                l1Cache.put(rec.key, entry)
                WordCacheEntity(
                    cacheKey = rec.key,
                    word = entry.word,
                    kind = entry.kind,
                    phonetic = entry.phonetic,
                    translation = entry.translation,
                    payloadJson = json.encodeToString(WordEntry.serializer(), entry),
                    detail = rec.detail,
                    updatedAt = rec.at
                )
            }
        }
        if (mergedCaches.isNotEmpty()) dao.upsertWords(mergedCaches)

        val summary = "rev ${remoteResult.rev} · ${mergedItems.size} 词册 / ${mergedCaches.size} 缓存"
        settingsStore.update {
            it.copy(
                cloudRunUrl = url.trim().trimEnd('/'),
                cloudRunToken = token.trim(),
                cloudRunEtag = remoteResult.etag,
                lastSyncSummary = summary
            )
        }
        summary
    }

    suspend fun fetchRssFeed(cloudUrl: String, feedUrl: String): List<RssArticle> =
        cloudClient.fetchRssArticles(cloudUrl, feedUrl)

    suspend fun fetchRssFullBody(cloudUrl: String, articleUrl: String): String =
        cloudClient.fetchFullArticle(cloudUrl, articleUrl)

    private fun decodeEntry(raw: String): WordEntry? =
        runCatching { json.decodeFromString(WordEntry.serializer(), raw) }.getOrNull()
}
