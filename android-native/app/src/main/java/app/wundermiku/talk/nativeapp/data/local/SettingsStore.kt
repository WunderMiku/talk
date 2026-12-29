package app.wundermiku.talk.nativeapp.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.wundermiku.talk.nativeapp.data.model.ColorSchemeMode
import app.wundermiku.talk.nativeapp.data.model.DEFAULT_TALK_CLOUD_URL
import app.wundermiku.talk.nativeapp.data.model.LlmProvider
import app.wundermiku.talk.nativeapp.data.model.TalkSettings
import app.wundermiku.talk.nativeapp.data.model.ThemeId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.talkDataStore: DataStore<Preferences> by preferencesDataStore(name = "talk_settings")

class SettingsStore(private val context: Context) {
    private object Keys {
        val PROVIDER = stringPreferencesKey("provider")
        val BASE_URL = stringPreferencesKey("base_url")
        val MODEL = stringPreferencesKey("model")
        val API_KEY = stringPreferencesKey("api_key")
        val CLOUD_RUN_URL = stringPreferencesKey("cloud_run_url")
        val CLOUD_RUN_TOKEN = stringPreferencesKey("cloud_run_token")
        val CLOUD_RUN_ETAG = stringPreferencesKey("cloud_run_etag")
        val CLOUD_VAULT_PROFILE_ID = stringPreferencesKey("cloud_vault_profile_id")
        val THEME_ID = stringPreferencesKey("theme_id")
        val COLOR_SCHEME = stringPreferencesKey("color_scheme")
        val L2_FIRST = booleanPreferencesKey("l2_first")
        val DECK_AUTO_SPEAK = booleanPreferencesKey("deck_auto_speak")
        val RSS_FEED_URL = stringPreferencesKey("rss_feed_url")
        val LAST_SYNC_SUMMARY = stringPreferencesKey("last_sync_summary")
    }

    val settingsFlow: Flow<TalkSettings> = context.talkDataStore.data.map { p ->
        val provider = runCatching { LlmProvider.valueOf(p[Keys.PROVIDER] ?: "") }.getOrDefault(LlmProvider.OPENAI)
        val theme = runCatching { ThemeId.valueOf(p[Keys.THEME_ID] ?: "") }.getOrDefault(ThemeId.PAPER)
        val scheme = runCatching { ColorSchemeMode.valueOf(p[Keys.COLOR_SCHEME] ?: "") }.getOrDefault(ColorSchemeMode.SYSTEM)
        TalkSettings(
            provider = provider,
            baseUrl = p[Keys.BASE_URL] ?: provider.defaultBaseUrl,
            model = p[Keys.MODEL] ?: provider.defaultModel,
            apiKey = p[Keys.API_KEY] ?: "",
            cloudRunUrl = p[Keys.CLOUD_RUN_URL]?.takeIf { it.isNotBlank() } ?: DEFAULT_TALK_CLOUD_URL,
            cloudRunToken = p[Keys.CLOUD_RUN_TOKEN] ?: "",
            cloudRunEtag = p[Keys.CLOUD_RUN_ETAG] ?: "",
            cloudVaultProfileId = p[Keys.CLOUD_VAULT_PROFILE_ID] ?: "",
            themeId = theme,
            colorScheme = scheme,
            l2First = p[Keys.L2_FIRST] ?: false,
            deckAutoSpeak = p[Keys.DECK_AUTO_SPEAK] ?: false,
            rssFeedUrl = p[Keys.RSS_FEED_URL] ?: "https://feeds.bbci.co.uk/news/world/rss.xml",
            lastSyncSummary = p[Keys.LAST_SYNC_SUMMARY] ?: ""
        )
    }

    suspend fun update(transform: (TalkSettings) -> TalkSettings) {
        context.talkDataStore.edit { p ->
            val currentProvider = runCatching { LlmProvider.valueOf(p[Keys.PROVIDER] ?: "") }.getOrDefault(LlmProvider.OPENAI)
            val current = TalkSettings(
                provider = currentProvider,
                baseUrl = p[Keys.BASE_URL] ?: currentProvider.defaultBaseUrl,
                model = p[Keys.MODEL] ?: currentProvider.defaultModel,
                apiKey = p[Keys.API_KEY] ?: "",
                cloudRunUrl = p[Keys.CLOUD_RUN_URL]?.takeIf { it.isNotBlank() } ?: DEFAULT_TALK_CLOUD_URL,
                cloudRunToken = p[Keys.CLOUD_RUN_TOKEN] ?: "",
                cloudRunEtag = p[Keys.CLOUD_RUN_ETAG] ?: "",
                cloudVaultProfileId = p[Keys.CLOUD_VAULT_PROFILE_ID] ?: "",
                themeId = runCatching { ThemeId.valueOf(p[Keys.THEME_ID] ?: "") }.getOrDefault(ThemeId.PAPER),
                colorScheme = runCatching { ColorSchemeMode.valueOf(p[Keys.COLOR_SCHEME] ?: "") }.getOrDefault(ColorSchemeMode.SYSTEM),
                l2First = p[Keys.L2_FIRST] ?: false,
                deckAutoSpeak = p[Keys.DECK_AUTO_SPEAK] ?: false,
                rssFeedUrl = p[Keys.RSS_FEED_URL] ?: "https://feeds.bbci.co.uk/news/world/rss.xml",
                lastSyncSummary = p[Keys.LAST_SYNC_SUMMARY] ?: ""
            )
            val next = transform(current)
            p[Keys.PROVIDER] = next.provider.name
            p[Keys.BASE_URL] = next.baseUrl
            p[Keys.MODEL] = next.model
            p[Keys.API_KEY] = next.apiKey
            p[Keys.CLOUD_RUN_URL] = next.cloudRunUrl
            p[Keys.CLOUD_RUN_TOKEN] = next.cloudRunToken
            p[Keys.CLOUD_RUN_ETAG] = next.cloudRunEtag
            p[Keys.CLOUD_VAULT_PROFILE_ID] = next.cloudVaultProfileId
            p[Keys.THEME_ID] = next.themeId.name
            p[Keys.COLOR_SCHEME] = next.colorScheme.name
            p[Keys.L2_FIRST] = next.l2First
            p[Keys.DECK_AUTO_SPEAK] = next.deckAutoSpeak
            p[Keys.RSS_FEED_URL] = next.rssFeedUrl
            p[Keys.LAST_SYNC_SUMMARY] = next.lastSyncSummary
        }
    }
}
