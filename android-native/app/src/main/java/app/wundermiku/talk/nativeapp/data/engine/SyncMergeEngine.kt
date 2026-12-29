package app.wundermiku.talk.nativeapp.data.engine

import app.wundermiku.talk.nativeapp.data.model.SyncCacheRecordPayload
import app.wundermiku.talk.nativeapp.data.model.SyncSnapshotPayload
import app.wundermiku.talk.nativeapp.data.model.SyncWordbookStorePayload
import app.wundermiku.talk.nativeapp.data.model.Wordbook
import app.wundermiku.talk.nativeapp.data.model.WordbookItem

/**
 * Lossless complementary merge engine aligned with Talk Cloud sync-merge.ts & Web cloud-sync.js.
 */
object SyncMergeEngine {
    const val DEFAULT_BOOK_ID = "dense-stacks"
    const val DEFAULT_BOOK_NAME = "密集书库"
    const val SENTENCE_BOOK_ID = "sentence-vault"

    private val DETAIL_RANK = mapOf("fast" to 1, "standard" to 2, "deep" to 3)

    private fun normTermKey(raw: String): String {
        var s = raw.trim()
        if (s.startsWith("word:")) s = s.removePrefix("word:").trim()
        else if (s.startsWith("chunk:")) s = s.removePrefix("chunk:").replace('-', ' ').trim()
        return s.replace(Regex("\\s+"), " ").lowercase()
    }

    private fun isSpecialized(bookId: String): Boolean =
        bookId != DEFAULT_BOOK_ID && bookId != SENTENCE_BOOK_ID

    fun mergeSnapshots(local: SyncSnapshotPayload, remote: SyncSnapshotPayload): SyncSnapshotPayload {
        val wb = mergeWordbooks(local.wordbooks, remote.wordbooks)
        val wc = mergeWordCaches(local.wordCache, remote.wordCache)
        return SyncSnapshotPayload(
            version = 1,
            updatedAt = maxOf(local.updatedAt, remote.updatedAt, System.currentTimeMillis()),
            deviceName = local.deviceName,
            wordbooks = wb,
            wordCache = wc
        )
    }

    fun mergeWordbooks(local: SyncWordbookStorePayload, remote: SyncWordbookStorePayload): SyncWordbookStorePayload {
        val deleted = mutableMapOf<String, Long>()
        for (src in listOf(local.deletedTerms, remote.deletedTerms)) {
            for ((k, ts) in src) {
                val norm = normTermKey(k)
                if (norm.isNotEmpty() && ts > (deleted[norm] ?: 0L)) {
                    deleted[norm] = ts
                }
            }
        }

        val booksMeta = linkedMapOf<String, Wordbook>()
        for (b in local.books + remote.books) {
            if (b.id.isNotBlank() && b.id !in booksMeta) {
                booksMeta[b.id] = b.copy(items = emptyList())
            }
        }
        if (DEFAULT_BOOK_ID !in booksMeta) {
            booksMeta[DEFAULT_BOOK_ID] = Wordbook(DEFAULT_BOOK_ID, DEFAULT_BOOK_NAME, system = true)
        }

        data class Placement(val bookId: String, val item: WordbookItem, val ts: Long)
        val placements = linkedMapOf<String, Placement>()

        for (b in local.books + remote.books) {
            for (item in b.items) {
                val key = normTermKey(item.term)
                if (key.isEmpty()) continue
                val ts = maxOf(item.updatedAt, item.addedAt)
                val prev = placements[key]
                val takeNew = prev == null ||
                    (isSpecialized(b.id) && !isSpecialized(prev.bookId)) ||
                    (isSpecialized(b.id) == isSpecialized(prev.bookId) && ts > prev.ts)
                if (takeNew) {
                    placements[key] = Placement(b.id, item.copy(bookId = b.id), ts)
                }
            }
        }

        val buckets = booksMeta.keys.associateWith { mutableListOf<WordbookItem>() }
        for ((key, p) in placements) {
            val delTs = deleted[key] ?: 0L
            if (delTs > 0L && delTs >= p.ts) continue
            val target = if (p.bookId in buckets) p.bookId else DEFAULT_BOOK_ID
            buckets[target]?.add(p.item)
        }

        val mergedBooks = booksMeta.values.map { it.copy(items = buckets[it.id].orEmpty()) }
        return SyncWordbookStorePayload(version = 1, books = mergedBooks, deletedTerms = deleted)
    }

    fun mergeWordCaches(
        local: List<SyncCacheRecordPayload>,
        remote: List<SyncCacheRecordPayload>
    ): List<SyncCacheRecordPayload> {
        val map = linkedMapOf<String, SyncCacheRecordPayload>()
        for (rec in local + remote) {
            if (rec.key.isBlank()) continue
            val prev = map[rec.key]
            if (prev == null) {
                map[rec.key] = rec
                continue
            }
            val pDetail = DETAIL_RANK[prev.detail.lowercase()] ?: 2
            val rDetail = DETAIL_RANK[rec.detail.lowercase()] ?: 2
            val remoteWins = rec.schema > prev.schema ||
                (rec.schema == prev.schema && rDetail > pDetail) ||
                (rec.schema == prev.schema && rDetail == pDetail && rec.at > prev.at)
            if (remoteWins) map[rec.key] = rec
        }
        return map.values.toList()
    }
}
