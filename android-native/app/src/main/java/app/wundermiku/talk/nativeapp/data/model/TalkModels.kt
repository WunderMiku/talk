package app.wundermiku.talk.nativeapp.data.model

import androidx.compose.runtime.Immutable
import kotlinx.serialization.Serializable

enum class Paradigm { WORD, CHUNK, SENTENCE, REVERSE }

@Serializable
enum class LlmProvider(val label: String, val defaultBaseUrl: String, val defaultModel: String) {
    OPENAI("OpenAI 兼容", "https://api.deepseek.com", "deepseek-chat"),
    ANTHROPIC("Anthropic Claude", "https://api.anthropic.com", "claude-3-5-sonnet-latest"),
    GOOGLE("Google Gemini", "https://generativelanguage.googleapis.com", "gemini-2.5-flash")
}

@Serializable
enum class ThemeId(val label: String, val isDark: Boolean) {
    PAPER("Paper", false),
    FOLIO_PRESS("Folio Press", false),
    STILL("Still", false),
    NOCTURNE("Nocturne", true)
}

@Serializable
enum class ColorSchemeMode(val label: String) {
    SYSTEM("跟随系统"),
    LIGHT("浅色"),
    DARK("深夜")
}

@Immutable
@Serializable
data class ExampleItem(
    val en: String,
    val zh: String = "",
    val source: String = ""
)

@Immutable
@Serializable
data class SenseItem(
    val en: String = "",
    val zh: String = "",
    val tag: String = "",
    val tagEn: String = "",
    val example: ExampleItem? = null
)

@Immutable
@Serializable
data class PosGroup(
    val pos: String,
    val senses: List<SenseItem> = emptyList()
)

@Immutable
@Serializable
data class WordFamilyItem(
    val word: String,
    val pos: String = "",
    val gloss: String = "",
    val glossEn: String = ""
)

@Immutable
@Serializable
data class RelationItem(
    val word: String,
    val gloss: String = "",
    val glossEn: String = ""
)

@Immutable
@Serializable
data class OriginStage(
    val whenLabel: String = "",
    val label: String = "",
    val text: String = ""
)

@Immutable
@Serializable
data class OriginInfo(
    val root: String = "",
    val original: String = "",
    val story: String = "",
    val stages: List<OriginStage> = emptyList()
)

@Immutable
@Serializable
data class WordEntry(
    val word: String,
    val kind: String = "word",
    val phonetic: String = "",
    val pos: String = "",
    val level: String = "",
    val register: String = "",
    val short: String = "",
    val translation: String = "",
    val note: String = "",
    val noteEn: String = "",
    val posGroups: List<PosGroup> = emptyList(),
    val senses: List<SenseItem> = emptyList(),
    val family: List<WordFamilyItem> = emptyList(),
    val synonyms: List<RelationItem> = emptyList(),
    val antonyms: List<RelationItem> = emptyList(),
    val examples: List<ExampleItem> = emptyList(),
    val collocations: List<String> = emptyList(),
    val memory: String = "",
    val origin: OriginInfo? = null,
    val source: String = "ai",
    val updatedAt: Long = System.currentTimeMillis()
) {
    val isChunk: Boolean get() = kind == "chunk" || word.trim().contains(' ')
}

@Immutable
@Serializable
data class DailyWordPick(
    val word: String,
    val phonetic: String,
    val pos: String,
    val translation: String,
    val festivalBadge: String? = null,
    val dayOfYear: Int = 1
)

@Immutable
@Serializable
data class WordbookItem(
    val term: String,
    val bookId: String = "dense-stacks",
    val gloss: String = "",
    val addedAt: Long = 0L,
    val updatedAt: Long = 0L
)

@Immutable
@Serializable
data class Wordbook(
    val id: String,
    val name: String,
    val system: Boolean = false,
    val items: List<WordbookItem> = emptyList()
)

@Immutable
@Serializable
data class RssArticle(
    val id: String,
    val title: String,
    val link: String = "",
    val author: String = "",
    val summary: String = "",
    val fullText: String = "",
    val feedTitle: String = "",
    val publishedAt: Long = 0L
)

@Immutable
@Serializable
data class CloudVaultProfile(
    val id: String,
    val name: String,
    val provider: String = "openai",
    val baseUrl: String = "",
    val model: String = "",
    val keyMask: String = "",
    val hasKey: Boolean = true
)

const val DEFAULT_TALK_CLOUD_URL = "https://talk-cloud.mikuwunder.workers.dev"

@Immutable
data class TalkSettings(
    val provider: LlmProvider = LlmProvider.OPENAI,
    val baseUrl: String = LlmProvider.OPENAI.defaultBaseUrl,
    val model: String = LlmProvider.OPENAI.defaultModel,
    val apiKey: String = "",
    val cloudRunUrl: String = DEFAULT_TALK_CLOUD_URL,
    val cloudRunToken: String = "",
    val cloudRunEtag: String = "",
    val cloudVaultProfileId: String = "",
    val themeId: ThemeId = ThemeId.PAPER,
    val colorScheme: ColorSchemeMode = ColorSchemeMode.SYSTEM,
    val l2First: Boolean = false,
    val deckAutoSpeak: Boolean = false,
    val rssFeedUrl: String = "https://feeds.bbci.co.uk/news/world/rss.xml",
    val lastSyncSummary: String = ""
)

@Serializable
data class SyncWordbookStorePayload(
    val version: Int = 1,
    val books: List<Wordbook> = emptyList(),
    val deletedTerms: Map<String, Long> = emptyMap()
)

@Serializable
data class SyncCacheRecordPayload(
    val key: String,
    val at: Long = 0L,
    val detail: String = "standard",
    val schema: Int = 3,
    val data: WordEntry? = null
)

@Serializable
data class SyncSnapshotPayload(
    val version: Int = 1,
    val updatedAt: Long = 0L,
    val deviceName: String = "talk-android-native",
    val wordbooks: SyncWordbookStorePayload = SyncWordbookStorePayload(),
    val wordCache: List<SyncCacheRecordPayload> = emptyList()
)
