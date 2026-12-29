import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { LruCache } from "../cache/lru.js";
import type { TalkRepository } from "../db/repository.js";
import { assertSafeUpstreamUrl } from "./ssrf.js";
import { decryptSecret } from "./vault-crypto.js";

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string()
});

export const llmChatSchema = z.object({
  profileId: z.string().max(120).optional(),
  provider: z.enum(["openai", "anthropic", "google"]).optional(),
  baseUrl: z.string().optional(),
  apiKey: z.string().optional(),
  model: z.string().min(1).optional(),
  messages: z.array(messageSchema).min(1),
  stream: z.boolean().optional().default(false),
  responseFormat: z.enum(["text", "json_object"]).optional(),
  maxTokens: z.number().int().positive().max(16384).optional(),
  temperature: z.number().min(0).max(2).optional(),
  enableThinking: z.boolean().optional(),
  thinkingBudget: z.number().int().nonnegative().max(32768).optional(),
  cacheKey: z.string().max(256).optional()
});

export const llmTargetSchema = z.object({
  profileId: z.string().max(120).optional(),
  provider: z.enum(["openai", "anthropic", "google"]).optional(),
  baseUrl: z.string().optional(),
  apiKey: z.string().optional(),
  model: z.string().optional()
});

export type LlmChatRequest = z.infer<typeof llmChatSchema>;
export type LlmTargetRequest = z.infer<typeof llmTargetSchema>;

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function defaultBaseUrlFor(provider: "openai" | "anthropic" | "google"): string {
  if (provider === "anthropic") return "https://api.anthropic.com";
  if (provider === "google") return "https://generativelanguage.googleapis.com";
  return "https://api.openai.com";
}

async function resolveCredentials(
  req: { profileId?: string; provider?: "openai" | "anthropic" | "google"; baseUrl?: string; apiKey?: string; model?: string; enableThinking?: boolean; thinkingBudget?: number },
  uid: string,
  repo: TalkRepository,
  config: AppConfig
): Promise<{
  provider: "openai" | "anthropic" | "google";
  baseUrl: string;
  apiKey: string;
  model: string;
  enableThinking?: boolean;
  thinkingBudget?: number;
}> {
  if (req.profileId) {
    const stored = await repo.getVaultProfile(uid, req.profileId);
    if (!stored) {
      throw new Error(`Cloud vault profile "${req.profileId}" not found.`);
    }
    const decryptedKey = stored.encryptedApiKey
      ? await decryptSecret(stored.encryptedApiKey, uid, config.vaultMasterKey, config.nodeEnv)
      : "";
    if (!decryptedKey) {
      throw new Error(`Cloud vault profile "${stored.name}" has no stored API key.`);
    }
    return {
      provider: req.provider || stored.provider,
      baseUrl: trimSlash(req.baseUrl || stored.baseUrl || defaultBaseUrlFor(stored.provider)),
      apiKey: decryptedKey,
      model: (req.model || stored.model || "").trim(),
      enableThinking: req.enableThinking ?? stored.enableThinking,
      thinkingBudget: req.thinkingBudget ?? stored.thinkingBudget
    };
  }

  const provider = req.provider || config.defaultLlmProvider;
  const apiKey = (req.apiKey || config.defaultLlmApiKey).trim();
  if (!apiKey) {
    throw new Error("Missing LLM API key (select a cloud vault profileId or configure TALK_DEFAULT_LLM_KEY).");
  }
  return {
    provider,
    baseUrl: trimSlash(req.baseUrl || config.defaultLlmBaseUrl || defaultBaseUrlFor(provider)),
    apiKey,
    model: (req.model || config.defaultLlmModel || "").trim(),
    enableThinking: req.enableThinking,
    thinkingBudget: req.thinkingBudget
  };
}

function buildUpstreamSpec(
  req: LlmChatRequest,
  creds: { provider: "openai" | "anthropic" | "google"; baseUrl: string; apiKey: string; model: string; enableThinking?: boolean; thinkingBudget?: number },
  config: AppConfig
): {
  provider: "openai" | "anthropic" | "google";
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  if (!creds.model) {
    throw new Error("Missing LLM model name.");
  }
  assertSafeUpstreamUrl(creds.baseUrl, config.allowPrivateUpstream);

  if (creds.provider === "anthropic") {
    const endpoint = creds.baseUrl.endsWith("/v1/messages")
      ? creds.baseUrl
      : creds.baseUrl.endsWith("/v1")
        ? `${creds.baseUrl}/messages`
        : `${creds.baseUrl}/v1/messages`;
    const systemParts = req.messages.filter((m) => m.role === "system").map((m) => m.content);
    const turns = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));
    const body: Record<string, unknown> = {
      model: creds.model,
      max_tokens: req.maxTokens ?? 2048,
      stream: Boolean(req.stream),
      messages: turns.length ? turns : [{ role: "user", content: "" }]
    };
    if (systemParts.length) body.system = systemParts.join("\n\n");
    if (req.temperature !== undefined && !creds.enableThinking) body.temperature = req.temperature;
    if (creds.enableThinking && (creds.thinkingBudget ?? 0) >= 1024) {
      body.thinking = { type: "enabled", budget_tokens: creds.thinkingBudget };
    }
    return {
      provider: creds.provider,
      url: endpoint,
      headers: {
        "content-type": "application/json",
        "x-api-key": creds.apiKey,
        "anthropic-version": "2023-06-01"
      },
      body
    };
  }

  if (creds.provider === "google") {
    const base = creds.baseUrl.replace(/\/v1beta\/?$/i, "").replace(/\/v1\/?$/i, "");
    const method = req.stream ? "streamGenerateContent?alt=sse" : "generateContent";
    const endpoint = `${base}/v1beta/models/${encodeURIComponent(creds.model)}:${method}`;
    const systemParts = req.messages.filter((m) => m.role === "system").map((m) => m.content);
    const contents = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }));
    const generationConfig: Record<string, unknown> = {};
    if (req.maxTokens) generationConfig.maxOutputTokens = req.maxTokens;
    if (req.temperature !== undefined) generationConfig.temperature = req.temperature;
    if (req.responseFormat === "json_object") generationConfig.responseMimeType = "application/json";
    if (creds.enableThinking === false) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (creds.thinkingBudget && creds.thinkingBudget > 0) {
      generationConfig.thinkingConfig = { thinkingBudget: creds.thinkingBudget };
    }
    const body: Record<string, unknown> = {
      contents: contents.length ? contents : [{ role: "user", parts: [{ text: "" }] }],
      generationConfig
    };
    if (systemParts.length) {
      body.systemInstruction = { parts: [{ text: systemParts.join("\n\n") }] };
    }
    return {
      provider: creds.provider,
      url: endpoint,
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": creds.apiKey
      },
      body
    };
  }

  const endpoint = creds.baseUrl.endsWith("/chat/completions")
    ? creds.baseUrl
    : /\/v\d+$/.test(creds.baseUrl)
      ? `${creds.baseUrl}/chat/completions`
      : `${creds.baseUrl}/v1/chat/completions`;
  const body: Record<string, unknown> = {
    model: creds.model,
    messages: req.messages,
    stream: Boolean(req.stream)
  };
  if (req.maxTokens) body.max_tokens = req.maxTokens;
  if (req.temperature !== undefined) body.temperature = req.temperature;
  if (req.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }
  return {
    provider: creds.provider,
    url: endpoint,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${creds.apiKey}`
    },
    body
  };
}

export async function proxyLlmChat(
  req: LlmChatRequest,
  uid: string,
  repo: TalkRepository,
  config: AppConfig,
  cache: LruCache<{ status: number; contentType: string; body: string }>
): Promise<Response> {
  const creds = await resolveCredentials(req, uid, repo, config);
  const spec = buildUpstreamSpec(req, creds, config);
  const canCache = !req.stream && Boolean(req.cacheKey);
  const cacheSlot = canCache ? `llm:${uid}:${spec.provider}:${creds.model}:${req.cacheKey}` : "";

  if (canCache) {
    const hit = cache.get(cacheSlot);
    if (hit) {
      return new Response(hit.body, {
        status: hit.status,
        headers: {
          "content-type": hit.contentType,
          "x-talk-cache": "HIT"
        }
      });
    }
  }

  const upstream = await fetch(spec.url, {
    method: "POST",
    headers: spec.headers,
    body: JSON.stringify(spec.body),
    signal: AbortSignal.timeout(90_000)
  });

  if (req.stream && upstream.ok && upstream.body) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
        "x-talk-cache": "BYPASS"
      }
    });
  }

  const text = await upstream.text();
  const contentType = upstream.headers.get("content-type") || "application/json; charset=utf-8";
  if (canCache && upstream.ok && text.length < 256 * 1024) {
    cache.set(cacheSlot, { status: upstream.status, contentType, body: text }, config.cacheTtlMs);
  }
  return new Response(text, {
    status: upstream.status,
    headers: {
      "content-type": contentType,
      "x-talk-cache": canCache ? "MISS" : "BYPASS"
    }
  });
}

export async function proxyLlmModels(
  req: LlmTargetRequest,
  uid: string,
  repo: TalkRepository,
  config: AppConfig
): Promise<{ models: string[]; provider: string }> {
  const creds = await resolveCredentials(req, uid, repo, config);
  assertSafeUpstreamUrl(creds.baseUrl, config.allowPrivateUpstream);

  let url: string;
  let headers: Record<string, string>;
  if (creds.provider === "anthropic") {
    url = creds.baseUrl.endsWith("/v1") ? `${creds.baseUrl}/models` : `${creds.baseUrl.replace(/\/v1\/messages$/, "")}/v1/models`;
    headers = { accept: "application/json", "x-api-key": creds.apiKey, "anthropic-version": "2023-06-01" };
  } else if (creds.provider === "google") {
    const base = creds.baseUrl.replace(/\/v1beta\/?$/i, "").replace(/\/v1\/?$/i, "");
    url = `${base}/v1beta/models`;
    headers = { accept: "application/json", "x-goog-api-key": creds.apiKey };
  } else {
    url = /\/v\d+$/.test(creds.baseUrl)
      ? `${creds.baseUrl}/models`
      : `${creds.baseUrl.replace(/\/chat\/completions$/, "")}/v1/models`;
    headers = { accept: "application/json", authorization: `Bearer ${creds.apiKey}` };
  }

  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Models discovery failed (HTTP ${res.status})`);
  const data = (await res.json()) as {
    data?: Array<{ id?: string }>;
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };

  if (creds.provider === "google") {
    const models = (data.models || [])
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter((id) => id && !/embedding|aqa/i.test(id));
    return { models, provider: creds.provider };
  }
  const models = (data.data || []).map((m) => String(m.id || "")).filter(Boolean);
  return { models, provider: creds.provider };
}

export async function proxyLlmPing(
  req: LlmTargetRequest,
  uid: string,
  repo: TalkRepository,
  config: AppConfig,
  cache: LruCache<{ status: number; contentType: string; body: string }>
): Promise<{ ok: boolean; ms: number; status: number; text: string }> {
  const started = Date.now();
  const res = await proxyLlmChat(
    {
      ...req,
      messages: [{ role: "user", content: "Reply with the single word: pong" }],
      stream: false,
      maxTokens: 16,
      temperature: 0
    },
    uid,
    repo,
    config,
    cache
  );
  const raw = await res.text();
  return {
    ok: res.ok,
    ms: Math.max(0, Date.now() - started),
    status: res.status,
    text: res.ok ? raw.slice(0, 160) : `HTTP ${res.status}: ${raw.slice(0, 160)}`
  };
}
