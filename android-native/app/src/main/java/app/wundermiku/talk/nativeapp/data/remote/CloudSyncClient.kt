package app.wundermiku.talk.nativeapp.data.remote

import app.wundermiku.talk.nativeapp.data.model.RssArticle
import app.wundermiku.talk.nativeapp.data.model.SyncSnapshotPayload
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder

data class CloudPingResult(val ok: Boolean, val backend: String, val rev: Int, val etag: String)
data class CloudMergeResult(val rev: Int, val etag: String, val snapshot: SyncSnapshotPayload)

/**
 * Client for the Cloudflare Workers + D1 backend (talk-cloud).
 */
class CloudSyncClient(
    private val http: OkHttpClient,
    private val json: Json
) {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private fun cleanBase(url: String): String = url.trim().trimEnd('/')

    fun buildGoogleAuthStartUrl(baseUrl: String, returnTo: String = "talknative://oauth-callback", wantDrive: Boolean = true): String {
        val clean = cleanBase(baseUrl)
        require(clean.startsWith("http://") || clean.startsWith("https://")) { "请输入合法的 Talk Cloud 地址（https://...）" }
        val encodedReturn = URLEncoder.encode(returnTo, "UTF-8")
        val driveFlag = if (wantDrive) "1" else "0"
        return "$clean/api/v1/auth/google/start?drive=$driveFlag&return_to=$encodedReturn"
    }

    suspend fun ping(baseUrl: String, token: String): CloudPingResult = withContext(Dispatchers.IO) {
        val clean = cleanBase(baseUrl)
        require(clean.startsWith("http://") || clean.startsWith("https://")) { "请输入合法的 Talk Cloud 地址（https://...）" }
        require(token.trim().length >= 8) { "空间口令至少需要 8 位字符" }

        val req = Request.Builder()
            .url("$clean/api/v1/ping")
            .header("Authorization", "Bearer ${token.trim()}")
            .get()
            .build()

        http.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IllegalStateException("Talk Cloud HTTP ${resp.code}: ${raw.take(180)}")
            val obj = json.parseToJsonElement(raw).jsonObject
            CloudPingResult(
                ok = obj["ok"]?.jsonPrimitive?.contentOrNull == "true",
                backend = obj["backend"]?.jsonPrimitive?.contentOrNull ?: "d1",
                rev = obj["rev"]?.jsonPrimitive?.intOrNull ?: 0,
                etag = obj["etag"]?.jsonPrimitive?.contentOrNull.orEmpty()
            )
        }
    }

    suspend fun mergeSync(baseUrl: String, token: String, snapshot: SyncSnapshotPayload): CloudMergeResult =
        withContext(Dispatchers.IO) {
            val clean = cleanBase(baseUrl)
            val bodyJson = buildJsonObject {
                put("deviceName", snapshot.deviceName)
                put("snapshot", json.encodeToJsonElement(SyncSnapshotPayload.serializer(), snapshot))
            }
            val req = Request.Builder()
                .url("$clean/api/v1/sync/merge")
                .header("Authorization", "Bearer ${token.trim()}")
                .post(bodyJson.toString().toRequestBody(jsonMedia))
                .build()

            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) throw IllegalStateException("同步失败 HTTP ${resp.code}: ${raw.take(180)}")
                val obj = json.parseToJsonElement(raw).jsonObject
                val snapEl = obj["snapshot"] ?: throw IllegalStateException("云端未返回合并快照")
                val merged = json.decodeFromJsonElement(SyncSnapshotPayload.serializer(), snapEl)
                CloudMergeResult(
                    rev = obj["rev"]?.jsonPrimitive?.intOrNull ?: 0,
                    etag = resp.header("ETag") ?: obj["etag"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                    snapshot = merged
                )
            }
        }

    suspend fun fetchRssArticles(cloudBaseUrl: String, feedUrl: String): List<RssArticle> =
        withContext(Dispatchers.IO) {
            val clean = cleanBase(cloudBaseUrl)
            require(clean.isNotBlank()) { "请先在「设置 → 云端」配置 Talk Cloud 服务地址以启用 RSS 代理与全文抓取" }
            val encoded = URLEncoder.encode(feedUrl.trim(), "UTF-8")
            val req = Request.Builder()
                .url("$clean/api/v1/rss/fetch?format=json&url=$encoded")
                .get()
                .build()

            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) throw IllegalStateException("RSS 拉取失败 HTTP ${resp.code}")
                val feedObj = json.parseToJsonElement(raw).jsonObject["feed"]?.jsonObject ?: return@use emptyList()
                val feedTitle = feedObj["title"]?.jsonPrimitive?.contentOrNull.orEmpty()
                feedObj["items"]?.jsonArray?.mapNotNull { el ->
                    val item = el.jsonObject
                    val title = item["title"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    if (title.isBlank()) return@mapNotNull null
                    RssArticle(
                        id = item["id"]?.jsonPrimitive?.contentOrNull ?: title,
                        title = title,
                        link = item["link"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                        author = item["author"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                        summary = item["summary"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                        feedTitle = feedTitle,
                        publishedAt = item["publishedAt"]?.jsonPrimitive?.longOrNull ?: 0L
                    )
                }.orEmpty()
            }
        }

    suspend fun fetchFullArticle(cloudBaseUrl: String, articleUrl: String): String =
        withContext(Dispatchers.IO) {
            val clean = cleanBase(cloudBaseUrl)
            val encoded = URLEncoder.encode(articleUrl.trim(), "UTF-8")
            val req = Request.Builder()
                .url("$clean/api/v1/rss/article?url=$encoded")
                .get()
                .build()

            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) throw IllegalStateException("正文抓取失败 HTTP ${resp.code}")
                json.parseToJsonElement(raw).jsonObject["article"]?.jsonObject
                    ?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
            }
        }
}
