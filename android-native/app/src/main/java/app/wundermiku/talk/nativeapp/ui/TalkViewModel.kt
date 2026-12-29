package app.wundermiku.talk.nativeapp.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.wundermiku.talk.nativeapp.TalkApplication
import app.wundermiku.talk.nativeapp.data.local.BuiltinCorpus
import app.wundermiku.talk.nativeapp.data.local.HistoryEntity
import app.wundermiku.talk.nativeapp.data.model.DailyWordPick
import app.wundermiku.talk.nativeapp.data.model.RssArticle
import app.wundermiku.talk.nativeapp.data.model.TalkSettings
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import app.wundermiku.talk.nativeapp.data.model.WordbookItem
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class MainTab(val label: String) {
    DICT("词典"),
    TRANSLATE("翻译"),
    READER("精读"),
    WORDBOOK("词册")
}

data class ReaderDocState(
    val title: String = BuiltinCorpus.sampleEssayTitle,
    val author: String = "talk. Editorial",
    val body: String = BuiltinCorpus.sampleEssayBody,
    val isLoadingFull: Boolean = false
)

data class TalkUiState(
    val activeTab: MainTab = MainTab.DICT,
    val activeEntry: WordEntry? = null,
    val entryStack: List<WordEntry> = emptyList(),
    val isLookingUp: Boolean = false,
    val lookupError: String? = null,
    val deckIndex: Int? = null,
    val translationOutput: String = "",
    val isTranslating: Boolean = false,
    val rssArticles: List<RssArticle> = emptyList(),
    val isLoadingRss: Boolean = false,
    val rssError: String? = null,
    val readerDoc: ReaderDocState = ReaderDocState(),
    val quickLookupWord: WordEntry? = null,
    val showSettings: Boolean = false,
    val cloudStatus: String = "",
    val isSyncingCloud: Boolean = false,
    val toastMessage: String? = null
)

class TalkViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as TalkApplication
    private val repo = app.repository
    private val tts = app.tts

    val settings: StateFlow<TalkSettings> = repo.settingsFlow.stateIn(
        viewModelScope, SharingStarted.WhileSubscribed(5_000), TalkSettings()
    )
    val dailyWord: StateFlow<DailyWordPick> = repo.dailyWordFlow.stateIn(
        viewModelScope,
        SharingStarted.WhileSubscribed(5_000),
        DailyWordPick("resilient", "/rɪˈzɪl.jənt/", "adj.", "有韧性的；能迅速恢复的")
    )
    val recentHistory: StateFlow<List<HistoryEntity>> = repo.recentHistoryFlow.stateIn(
        viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList()
    )
    val wordbookItems: StateFlow<List<WordbookItem>> = repo.wordbookItemsFlow.stateIn(
        viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList()
    )
    val cachedEntries: StateFlow<List<WordEntry>> = repo.cachedEntriesFlow.stateIn(
        viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList()
    )

    private val _ui = MutableStateFlow(TalkUiState())
    val ui: StateFlow<TalkUiState> = _ui.asStateFlow()

    private var translateJob: Job? = null

    init {
        viewModelScope.launch {
            repo.seedBuiltinCorpusIfNeeded()
        }
    }

    fun selectTab(tab: MainTab) {
        _ui.update {
            if (it.activeTab == tab && (it.activeEntry != null || it.deckIndex != null)) {
                it.copy(activeEntry = null, entryStack = emptyList(), deckIndex = null, lookupError = null)
            } else {
                it.copy(activeTab = tab, showSettings = false)
            }
        }
    }

    fun openSettings(show: Boolean) {
        _ui.update { it.copy(showSettings = show) }
    }

    fun clearToast() {
        _ui.update { it.copy(toastMessage = null) }
    }

    fun speak(text: String) {
        tts.speak(text)
    }

    fun stopSpeaking() {
        tts.stop()
    }

    fun lookup(query: String, pushNested: Boolean = false, forceRefresh: Boolean = false) {
        val clean = query.trim()
        if (clean.isEmpty()) return
        _ui.update {
            it.copy(
                activeTab = MainTab.DICT,
                isLookingUp = true,
                lookupError = null,
                deckIndex = null,
                entryStack = if (pushNested && it.activeEntry != null) it.entryStack + it.activeEntry else emptyList()
            )
        }
        viewModelScope.launch {
            runCatching { repo.lookup(clean, forceRefresh) }
                .onSuccess { entry ->
                    _ui.update { it.copy(activeEntry = entry, isLookingUp = false, lookupError = null) }
                }
                .onFailure { err ->
                    _ui.update {
                        it.copy(
                            isLookingUp = false,
                            lookupError = err.message ?: "查询失败",
                            toastMessage = err.message ?: "查询失败"
                        )
                    }
                }
        }
    }

    fun quickLookupInReader(rawWord: String) {
        val clean = rawWord.trim().replace(Regex("^[^a-zA-Z]+|[^a-zA-Z]+$"), "")
        if (clean.length < 2) return
        viewModelScope.launch {
            runCatching { repo.lookup(clean) }
                .onSuccess { entry -> _ui.update { it.copy(quickLookupWord = entry) } }
                .onFailure { err -> _ui.update { it.copy(toastMessage = err.message ?: "未收录") } }
        }
    }

    fun dismissQuickLookup() {
        _ui.update { it.copy(quickLookupWord = null) }
    }

    fun popBack(): Boolean {
        val s = _ui.value
        return when {
            s.quickLookupWord != null -> {
                _ui.update { it.copy(quickLookupWord = null) }
                true
            }
            s.showSettings -> {
                _ui.update { it.copy(showSettings = false) }
                true
            }
            s.deckIndex != null -> {
                tts.stop()
                _ui.update { it.copy(deckIndex = null) }
                true
            }
            s.entryStack.isNotEmpty() -> {
                _ui.update {
                    it.copy(
                        activeEntry = it.entryStack.last(),
                        entryStack = it.entryStack.dropLast(1),
                        lookupError = null
                    )
                }
                true
            }
            s.activeEntry != null -> {
                _ui.update { it.copy(activeEntry = null, lookupError = null) }
                true
            }
            s.activeTab != MainTab.DICT -> {
                _ui.update { it.copy(activeTab = MainTab.DICT) }
                true
            }
            else -> false
        }
    }

    fun toggleBookmark(entry: WordEntry) {
        val saved = wordbookItems.value.any { it.term.equals(entry.word, ignoreCase = true) }
        viewModelScope.launch {
            repo.toggleBookmark(entry, saved)
            _ui.update { it.copy(toastMessage = if (saved) "已从词册移除" else "已收藏至密集书库") }
        }
    }

    fun openWordbookDeck(index: Int) {
        _ui.update { it.copy(deckIndex = index.coerceAtLeast(0)) }
        if (settings.value.deckAutoSpeak) {
            wordbookItems.value.getOrNull(index)?.let { tts.speak(it.term) }
        }
    }

    fun stepWordbookDeck(nextIndex: Int) {
        val items = wordbookItems.value
        if (items.isEmpty()) return
        val clamped = nextIndex.coerceIn(0, items.lastIndex)
        tts.stop()
        _ui.update { it.copy(deckIndex = clamped) }
        if (settings.value.deckAutoSpeak) {
            tts.speak(items[clamped].term)
        }
    }

    fun translate(text: String, style: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        translateJob?.cancel()
        _ui.update { it.copy(isTranslating = true, translationOutput = "") }
        translateJob = viewModelScope.launch {
            runCatching {
                repo.streamTranslation(clean, style, settings.value).collect { partial ->
                    _ui.update { it.copy(translationOutput = partial) }
                }
            }.onFailure { err ->
                _ui.update { it.copy(translationOutput = "翻译出错：${err.message}") }
            }
            _ui.update { it.copy(isTranslating = false) }
        }
    }

    fun refreshRss() {
        val s = settings.value
        if (s.cloudRunUrl.isBlank()) {
            _ui.update { it.copy(rssError = "请先在「设置 → 云端」填写 Talk Cloud 地址以开启 SSRF 安全 RSS 与全文正文抓取") }
            return
        }
        _ui.update { it.copy(isLoadingRss = true, rssError = null) }
        viewModelScope.launch {
            runCatching { repo.fetchRssFeed(s.cloudRunUrl, s.rssFeedUrl) }
                .onSuccess { articles ->
                    _ui.update { it.copy(rssArticles = articles, isLoadingRss = false) }
                }
                .onFailure { err ->
                    _ui.update { it.copy(isLoadingRss = false, rssError = err.message ?: "RSS 拉取失败") }
                }
        }
    }

    fun openRssArticleInReader(article: RssArticle) {
        _ui.update {
            it.copy(
                activeTab = MainTab.READER,
                readerDoc = ReaderDocState(
                    title = article.title,
                    author = article.author.ifBlank { article.feedTitle },
                    body = article.fullText.ifBlank { article.summary },
                    isLoadingFull = article.fullText.isBlank() && article.link.isNotBlank() && settings.value.cloudRunUrl.isNotBlank()
                )
            )
        }
        val cloudUrl = settings.value.cloudRunUrl
        if (article.fullText.isBlank() && article.link.isNotBlank() && cloudUrl.isNotBlank()) {
            viewModelScope.launch {
                runCatching { repo.fetchRssFullBody(cloudUrl, article.link) }
                    .onSuccess { full ->
                        if (full.length > article.summary.length) {
                            _ui.update {
                                it.copy(readerDoc = it.readerDoc.copy(body = full, isLoadingFull = false))
                            }
                        } else {
                            _ui.update { it.copy(readerDoc = it.readerDoc.copy(isLoadingFull = false)) }
                        }
                    }
                    .onFailure {
                        _ui.update { it.copy(readerDoc = it.readerDoc.copy(isLoadingFull = false)) }
                    }
            }
        }
    }

    fun updateSettings(transform: (TalkSettings) -> TalkSettings) {
        viewModelScope.launch { repo.settingsStore.update(transform) }
    }

    fun applyOAuthSession(
        sessionToken: String,
        cloudUrl: String,
        email: String,
        hasDriveRefresh: Boolean,
        error: String
    ) {
        if (error.isNotBlank() && sessionToken.isBlank()) {
            _ui.update { it.copy(cloudStatus = "Google 登录失败：$error", toastMessage = "登录失败：$error") }
            return
        }
        if (sessionToken.isBlank()) return
        viewModelScope.launch {
            repo.settingsStore.update { cur ->
                cur.copy(
                    cloudRunUrl = cloudUrl.trim().trimEnd('/').ifBlank { cur.cloudRunUrl },
                    cloudRunToken = sessionToken.trim()
                )
            }
            val detail = buildString {
                append("已登录")
                if (email.isNotBlank()) append(" · $email")
                append("（90 天会话")
                if (hasDriveRefresh) append(" + 云盘自动续期")
                append("）")
            }
            _ui.update { it.copy(cloudStatus = detail, toastMessage = detail) }
        }
    }

    fun testCloud(url: String, token: String) {
        _ui.update { it.copy(isSyncingCloud = true, cloudStatus = "正在连接 Talk Cloud…") }
        viewModelScope.launch {
            runCatching { repo.testCloudConnection(url, token) }
                .onSuccess { msg ->
                    repo.settingsStore.update { it.copy(cloudRunUrl = url.trim().trimEnd('/'), cloudRunToken = token.trim()) }
                    _ui.update { it.copy(isSyncingCloud = false, cloudStatus = msg, toastMessage = msg) }
                }
                .onFailure { err ->
                    _ui.update { it.copy(isSyncingCloud = false, cloudStatus = "连接失败：${err.message}") }
                }
        }
    }

    fun syncCloud(url: String, token: String) {
        _ui.update { it.copy(isSyncingCloud = true, cloudStatus = "正在执行无损合并同步…") }
        viewModelScope.launch {
            runCatching { repo.syncWithCloudRun(url, token) }
                .onSuccess { summary ->
                    _ui.update {
                        it.copy(
                            isSyncingCloud = false,
                            cloudStatus = "同步完成 · $summary",
                            toastMessage = "已同步：$summary"
                        )
                    }
                }
                .onFailure { err ->
                    _ui.update { it.copy(isSyncingCloud = false, cloudStatus = "同步失败：${err.message}") }
                }
        }
    }
}
