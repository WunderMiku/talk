import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { LruCache } from "../cache/lru.js";
import { assertSafeUpstreamUrl } from "./ssrf.js";

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string()
});

export const llmChatSchema = z.object({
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

export type LlmChatRequest = z.infer<typeof llmChatSchema>;

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function defaultBaseUrlFor(provider: "openai" | "anthropic" | "google"): string {
  if (provider === "anthropic") return "https://api.anthropic.com";
  if (provider === "google") return "https://generativelanguage.googleapis.com";
  return "https://api.openai.com";
}

function buildUpstreamSpec(req: LlmChatRequest, config: AppConfig): {
  provider: "openai" | "anthropic" | "google";
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  const provider = req.provider || config.defaultLlmProvider;
  const apiKey = (req.apiKey || config.defaultLlmApiKey).trim();
  if (!apiKey) {
    throw new Error("Missing LLM API key (provide apiKey in request or configure TALK_DEFAULT_LLM_KEY).");
  }
  const model = (req.model || config.defaultLlmModel || "").trim();
  if (!model) {
    throw new Error("Missing LLM model name.");
  }
  const rawBase = trimSlash(req.baseUrl || config.defaultLlmBaseUrl || defaultBaseUrlFor(provider));
  assertSafeUpstreamUrl(rawBase, config.allowPrivateUpstream);

  if (provider === "anthropic") {
    const endpoint = rawBase.endsWith("/v1/messages")
      ? rawBase
      : rawBase.endsWith("/v1")
        ? `${rawBase}/messages`
        : `${rawBase}/v1/messages`;
    const systemParts = req.messages.filter((m) => m.role === "system").map((m) => m.content);
    const turns = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));
    const body: Record<string, unknown> = {
      model,
      max_tokens: req.maxTokens ?? 2048,
      stream: Boolean(req.stream),
      messages: turns.length ? turns : [{ role: "user", content: "" }]
    };
    if (systemParts.length) body.system = systemParts.join("\n\n");
    if (req.temperature !== undefined && !req.enableThinking) body.temperature = req.temperature;
    if (req.enableThinking && (req.thinkingBudget ?? 0) >= 1024) {
      body.thinking = { type: "enabled", budget_tokens: req.thinkingBudget };
    }
    return {
      provider,
      url: endpoint,
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body
    };
  }

  if (provider === "google") {
    const base = rawBase.replace(/\/v1beta\/?$/i, "").replace(/\/v1\/?$/i, "");
    const method = req.stream ? "streamGenerateContent?alt=sse" : "generateContent";
    const endpoint = `${base}/v1beta/models/${encodeURIComponent(model)}:${method}`;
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
    if (req.enableThinking === false) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (req.thinkingBudget && req.thinkingBudget > 0) {
      generationConfig.thinkingConfig = { thinkingBudget: req.thinkingBudget };
    }
    const body: Record<string, unknown> = {
      contents: contents.length ? contents : [{ role: "user", parts: [{ text: "" }] }],
      generationConfig
    };
    if (systemParts.length) {
      body.systemInstruction = { parts: [{ text: systemParts.join("\n\n") }] };
    }
    return {
      provider,
      url: endpoint,
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey
      },
      body
    };
  }

  // OpenAI-compatible default
  const endpoint = rawBase.endsWith("/chat/completions")
    ? rawBase
    : /\/v\d+$/.test(rawBase)
      ? `${rawBase}/chat/completions`
      : `${rawBase}/v1/chat/completions`;
  const body: Record<string, unknown> = {
    model,
    messages: req.messages,
    stream: Boolean(req.stream)
  };
  if (req.maxTokens) body.max_tokens = req.maxTokens;
  if (req.temperature !== undefined) body.temperature = req.temperature;
  if (req.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }
  return {
    provider,
    url: endpoint,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body
  };
}

export async function proxyLlmChat(
  req: LlmChatRequest,
  config: AppConfig,
  cache: LruCache<{ status: number; contentType: string; body: string }>
): Promise<Response> {
  const spec = buildUpstreamSpec(req, config);
  const canCache = !req.stream && Boolean(req.cacheKey);
  const cacheSlot = canCache ? `llm:${spec.provider}:${req.model || config.defaultLlmModel}:${req.cacheKey}` : "";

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
