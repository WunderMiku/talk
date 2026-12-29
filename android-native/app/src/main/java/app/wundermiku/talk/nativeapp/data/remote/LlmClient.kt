package app.wundermiku.talk.nativeapp.data.remote

import app.wundermiku.talk.nativeapp.data.model.LlmProvider
import app.wundermiku.talk.nativeapp.data.model.TalkSettings
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.URLEncoder

/**
 * Multi-protocol OkHttp HTTP/2 LLM client supporting OpenAI-compatible, Anthropic Messages API,
 * and Google Gemini (plus optional Talk Cloud Run proxy routing).
 */
class LlmClient(
    private val http: OkHttpClient,
    private val json: Json
) {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    suspend fun lookupWordOrChunk(query: String, isChunk: Boolean, settings: TalkSettings): WordEntry =
        withContext(Dispatchers.IO) {
            val system = """
                You are talk., a concise bilingual English-Chinese editorial dictionary.
                Return ONLY a valid JSON object with no markdown fences:
                {
                  "word": "$query",
                  "kind": "${if (isChunk) "chunk" else "word"}",
                  "phonetic": "/.../",
                  "pos": "${if (isChunk) "phr." else "n./v./adj."}",
                  "level": "B2",
                  "register": "neutral",
                  "short": "Concise English definition",
                  "translation": "纯自然简体中文释义（严禁夹杂英文原词）",
                  "note": "简短中文语域/用法提示",
                  "posGroups": [{"pos":"${if (isChunk) "phr." else "n."}","senses":[{"en":"English sense","zh":"纯中文解释","tag":"核心义","tagEn":"core","example":{"en":"Natural example","zh":"中文翻译"}}]}],
                  "family": [{"word":"derived","pos":"adj.","gloss":"中文简注"}],
                  "synonyms": [{"word":"synonym","gloss":"不超过10字中文辨析"}],
                  "antonyms": [{"word":"antonym","gloss":"不超过10字中文辨析"}],
                  "examples": [{"en":"Natural English sentence","zh":"纯中文翻译"}],
                  "collocations": ["common phrase"],
                  "memory": "一句自然中文记忆钩子"
                }
            """.trimIndent()

            val rawText = completeText(system, """{"task":"${if (isChunk) "chunk" else "word"}","query":"$query"}""", settings, wantJson = true)
            val cleaned = stripCodeFence(rawText)
            val parsed = json.decodeFromString(WordEntry.serializer(), cleaned)
            parsed.copy(
                word = parsed.word.ifBlank { query },
                kind = if (isChunk) "chunk" else parsed.kind.ifBlank { "word" },
                source = "ai",
                updatedAt = System.currentTimeMillis()
            )
        }

    private fun usesCloudVault(settings: TalkSettings): Boolean =
        settings.cloudVaultProfileId.isNotBlank() &&
            settings.cloudRunUrl.trim().startsWith("http") &&
            settings.cloudRunToken.trim().length >= 8

    fun streamTranslation(text: String, style: String, settings: TalkSettings): Flow<String> = flow {
        val system = "你是 talk. 双语编辑部译者。请以「$style」风格将用户输入自然、准确地翻译成另一种语言（英译中或中译英），只输出译文正文。"
        if (!usesCloudVault(settings) && settings.apiKey.isBlank()) {
            emit("未配置模型 API Key 或云端托管密钥。请在「设置 → 模型 / 云端」配置后再试。\n\n原文：$text")
            return@flow
        }
        val req = buildChatRequest(system, text, settings, stream = true, wantJson = false)
        http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException("LLM HTTP ${resp.code}: ${resp.body?.string()?.take(200).orEmpty()}")
            }
            val body = resp.body ?: return@use
            BufferedReader(InputStreamReader(body.byteStream(), Charsets.UTF_8)).use { reader ->
                val acc = StringBuilder()
                while (true) {
                    val line = reader.readLine() ?: break
                    if (!line.startsWith("data:")) continue
                    val data = line.removePrefix("data:").trim()
                    if (data.isEmpty() || data == "[DONE]") continue
                    val delta = extractStreamDelta(data, settings.provider)
                    if (delta.isNotEmpty()) {
                        acc.append(delta)
                        emit(acc.toString())
                    }
                }
                if (acc.isEmpty()) emit("（未收到流式文本）")
            }
        }
    }.flowOn(Dispatchers.IO)

    private suspend fun completeText(
        system: String,
        user: String,
        settings: TalkSettings,
        wantJson: Boolean
    ): String = withContext(Dispatchers.IO) {
        if (!usesCloudVault(settings) && settings.apiKey.isBlank()) {
            throw IllegalStateException("请先在「设置 → 模型」配置 API Key，或在「设置 → 云端」选择云端托管密钥")
        }
        val req = buildChatRequest(system, user, settings, stream = false, wantJson = wantJson)
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("LLM HTTP ${resp.code}: ${text.take(240)}")
            }
            extractNonStreamText(text, settings.provider)
        }
    }

    private fun buildChatRequest(
        system: String,
        user: String,
        settings: TalkSettings,
        stream: Boolean,
        wantJson: Boolean
    ): Request {
        if (usesCloudVault(settings)) {
            val cleanBase = settings.cloudRunUrl.trim().trimEnd('/')
            val payload = buildJsonObject {
                put("profileId", settings.cloudVaultProfileId.trim())
                put("stream", stream)
                if (wantJson) put("responseFormat", "json_object")
                put("messages", buildJsonArray {
                    add(buildJsonObject {
                        put("role", "system")
                        put("content", system)
                    })
                    add(buildJsonObject {
                        put("role", "user")
                        put("content", user)
                    })
                })
            }
            return Request.Builder()
                .url("$cleanBase/api/v1/llm/chat")
                .header("Authorization", "Bearer ${settings.cloudRunToken.trim()}")
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
        }

        val base = settings.baseUrl.trim().trimEnd('/').ifBlank { settings.provider.defaultBaseUrl }
        val model = settings.model.trim().ifBlank { settings.provider.defaultModel }
        val key = settings.apiKey.trim()

        return when (settings.provider) {
            LlmProvider.ANTHROPIC -> {
                val url = when {
                    base.endsWith("/v1/messages") -> base
                    base.endsWith("/v1") -> "$base/messages"
                    else -> "$base/v1/messages"
                }
                val payload = buildJsonObject {
                    put("model", model)
                    put("max_tokens", 2048)
                    put("system", system)
                    put("stream", stream)
                    put("messages", buildJsonArray {
                        add(buildJsonObject {
                            put("role", "user")
                            put("content", user)
                        })
                    })
                }
                Request.Builder()
                    .url(url)
                    .header("x-api-key", key)
                    .header("anthropic-version", "2023-06-01")
                    .post(payload.toString().toRequestBody(jsonMedia))
                    .build()
            }
            LlmProvider.GOOGLE -> {
                val cleanBase = base.replace(Regex("/v1beta/?$"), "").replace(Regex("/v1/?$"), "")
                val action = if (stream) "streamGenerateContent?alt=sse" else "generateContent"
                val url = "$cleanBase/v1beta/models/${URLEncoder.encode(model, "UTF-8")}:$action"
                val payload = buildJsonObject {
                    put("systemInstruction", buildJsonObject {
                        put("parts", buildJsonArray { add(buildJsonObject { put("text", system) }) })
                    })
                    put("contents", buildJsonArray {
                        add(buildJsonObject {
                            put("role", "user")
                            put("parts", buildJsonArray { add(buildJsonObject { put("text", user) }) })
                        })
                    })
                    if (wantJson) {
                        put("generationConfig", buildJsonObject { put("responseMimeType", "application/json") })
                    }
                }
                Request.Builder()
                    .url(url)
                    .header("x-goog-api-key", key)
                    .post(payload.toString().toRequestBody(jsonMedia))
                    .build()
            }
            LlmProvider.OPENAI -> {
                val url = when {
                    base.endsWith("/chat/completions") -> base
                    Regex("/v\\d+$").containsMatchIn(base) -> "$base/chat/completions"
                    else -> "$base/v1/chat/completions"
                }
                val payload = buildJsonObject {
                    put("model", model)
                    put("stream", stream)
                    put("messages", buildJsonArray {
                        add(buildJsonObject {
                            put("role", "system")
                            put("content", system)
                        })
                        add(buildJsonObject {
                            put("role", "user")
                            put("content", user)
                        })
                    })
                    if (wantJson) {
                        put("response_format", buildJsonObject { put("type", "json_object") })
                    }
                }
                Request.Builder()
                    .url(url)
                    .header("Authorization", "Bearer $key")
                    .post(payload.toString().toRequestBody(jsonMedia))
                    .build()
            }
        }
    }

    private fun extractNonStreamText(raw: String, provider: LlmProvider): String {
        val obj = json.parseToJsonElement(raw).jsonObject
        return when (provider) {
            LlmProvider.ANTHROPIC ->
                (obj["content"] as? JsonArray)
                    ?.mapNotNull { (it as? JsonObject)?.get("text")?.jsonPrimitive?.contentOrNull }
                    ?.joinToString("")
                    .orEmpty()
            LlmProvider.GOOGLE ->
                obj["candidates"]?.jsonArray?.firstOrNull()?.jsonObject
                    ?.get("content")?.jsonObject?.get("parts")?.jsonArray
                    ?.mapNotNull { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull }
                    ?.joinToString("")
                    .orEmpty()
            LlmProvider.OPENAI ->
                obj["choices"]?.jsonArray?.firstOrNull()?.jsonObject
                    ?.get("message")?.jsonObject?.get("content")?.jsonPrimitive?.contentOrNull
                    .orEmpty()
        }
    }

    private fun extractStreamDelta(dataJson: String, provider: LlmProvider): String = runCatching {
        val obj = json.parseToJsonElement(dataJson).jsonObject
        when (provider) {
            LlmProvider.ANTHROPIC ->
                obj["delta"]?.jsonObject?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
            LlmProvider.GOOGLE ->
                obj["candidates"]?.jsonArray?.firstOrNull()?.jsonObject
                    ?.get("content")?.jsonObject?.get("parts")?.jsonArray
                    ?.firstOrNull()?.jsonObject?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
            LlmProvider.OPENAI ->
                obj["choices"]?.jsonArray?.firstOrNull()?.jsonObject
                    ?.get("delta")?.jsonObject?.get("content")?.jsonPrimitive?.contentOrNull.orEmpty()
        }
    }.getOrDefault("")

    private fun stripCodeFence(raw: String): String {
        val trimmed = raw.trim()
        val match = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(trimmed)
        return (match?.groupValues?.getOrNull(1) ?: trimmed).trim()
    }
}
