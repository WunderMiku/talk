import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import { LruCache } from "./cache/lru.js";
import { toPublicVaultProfile, type TalkRepository } from "./db/repository.js";
import { rateLimitMiddleware, talkAuthMiddleware, type AuthContextVariables } from "./middleware/auth.js";
import type { VerifyGoogleTokenOptions } from "./services/google-auth.js";
import { encryptSecret, isVaultMasterKeyConfigured, maskApiKey } from "./services/vault-crypto.js";
import { mergeSnapshots, type SyncSnapshot } from "./services/sync-merge.js";
import { llmChatSchema, llmTargetSchema, proxyLlmChat, proxyLlmModels, proxyLlmPing } from "./services/llm-proxy.js";
import { fetchArticleBody, fetchRssFeed, type ExtractedArticle } from "./services/rss-proxy.js";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon"
};

const REVALIDATE_FILES = new Set(["index.html", "sw.js", "manifest.webmanifest", "privacy.html"]);

const snapshotBodySchema = z.object({
  snapshot: z.record(z.unknown()).optional(),
  deviceName: z.string().max(80).optional()
});

const deltaWordsSchema = z.object({
  words: z.array(
    z.object({
      key: z.string().min(1).max(200),
      deleted: z.boolean().optional(),
      updatedAt: z.number().optional(),
      data: z.record(z.unknown()).default({})
    })
  ).max(500)
});

const vaultProfileUpsertSchema = z.object({
  id: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  name: z.string().min(1).max(80),
  provider: z.enum(["openai", "anthropic", "google"]),
  baseUrl: z.string().max(300).optional().default(""),
  model: z.string().min(1).max(160),
  apiKey: z.string().max(512).optional().default(""),
  enableThinking: z.boolean().optional().default(false),
  thinkingBudget: z.number().int().nonnegative().max(32768).optional().default(0)
});

function matchesEtag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch || !etag) return false;
  const cleanTarget = etag.replace(/^W\//, "");
  return ifNoneMatch
    .split(",")
    .map((v) => v.trim())
    .some((candidate) => candidate === "*" || candidate === etag || candidate.replace(/^W\//, "") === cleanTarget);
}

export interface CreateAppOptions {
  config: AppConfig;
  repo: TalkRepository;
  startedAt?: number;
  googleVerifyOpts?: VerifyGoogleTokenOptions;
}

export function createTalkCloudApp({ config, repo, startedAt = Date.now(), googleVerifyOpts }: CreateAppOptions) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const llmCache = new LruCache<{ status: number; contentType: string; body: string }>(
    config.cacheMaxEntries,
    config.cacheTtlMs
  );
  const rssXmlCache = new LruCache<string>(200, config.rssCacheTtlMs);
  const articleCache = new LruCache<ExtractedArticle>(300, config.articleCacheTtlMs);

  app.use("*", async (c, next) => {
    const t0 = performance.now();
    await next();
    const dur = (performance.now() - t0).toFixed(1);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Server-Timing", `app;dur=${dur}`);
  });

  // Skip compression on SSE streaming endpoints to preserve chunked immediacy.
  const gzipMiddleware = compress();
  app.use("*", async (c, next) => {
    if (c.req.path === "/api/v1/llm/chat") {
      await next();
      return;
    }
    return gzipMiddleware(c, next);
  });

  app.use(
    "/api/*",
    cors({
      origin: config.corsOrigin === "*" ? "*" : config.corsOrigin.split(",").map((s) => s.trim()),
      allowHeaders: ["Content-Type", "Authorization", "X-Talk-Space-Key", "If-None-Match"],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      exposeHeaders: ["ETag", "X-Talk-Cache", "Server-Timing"]
    })
  );

  app.use("/api/v1/*", rateLimitMiddleware(config.rateLimitPerMinute));

  app.get("/healthz", (c) => {
    return c.json({
      ok: true,
      service: "talk-cloud",
      backend: repo.kind,
      auth: {
        googleSignIn: config.googleOauthClientIds.length > 0,
        ownerLocked: config.allowedGoogleEmails.length > 0,
        spaceTokenFallback: config.allowSpaceTokenFallback,
        vaultMasterKeyReady: isVaultMasterKeyConfigured(config.vaultMasterKey) || config.nodeEnv !== "production"
      },
      uptimeMs: Date.now() - startedAt,
      cache: {
        llm: llmCache.stats(),
        rss: rssXmlCache.stats(),
        articles: articleCache.stats()
      }
    });
  });

  const requireAuth = talkAuthMiddleware(config, googleVerifyOpts);

  // Identity introspection
  app.get("/api/v1/auth/me", requireAuth, async (c) => {
    const uid = c.get("uid");
    const profiles = await repo.listVaultProfiles(uid);
    return c.json({
      ok: true,
      uid,
      authType: c.get("authType"),
      email: c.get("email"),
      name: c.get("name"),
      vaultProfileCount: profiles.length,
      ownerLocked: config.allowedGoogleEmails.length > 0
    });
  });

  app.get("/api/v1/ping", requireAuth, async (c) => {
    const uid = c.get("uid");
    const meta = await repo.getSnapshotMeta(uid);
    return c.json({
      ok: true,
      uid,
      authType: c.get("authType"),
      email: c.get("email"),
      backend: repo.kind,
      rev: meta.rev,
      etag: meta.etag,
      updatedAt: meta.updatedAt,
      serverTime: Date.now()
    });
  });

  // Server-side AES-256-GCM Encrypted API Key Vault (never returns plaintext keys!)
  app.get("/api/v1/vault/profiles", requireAuth, async (c) => {
    const uid = c.get("uid");
    const profiles = await repo.listVaultProfiles(uid);
    return c.json({
      ok: true,
      profiles: profiles.map(toPublicVaultProfile)
    });
  });

  app.put("/api/v1/vault/profiles", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = vaultProfileUpsertSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid vault profile payload", details: parsed.error.flatten() }, 400);
    }
    const input = parsed.data;
    const id = input.id || `vp_${crypto.randomBytes(6).toString("hex")}`;
    const existing = await repo.getVaultProfile(uid, id);

    let encryptedApiKey = existing?.encryptedApiKey || "";
    let keyMask = existing?.keyMask || "";
    if (input.apiKey.trim()) {
      try {
        encryptedApiKey = encryptSecret(input.apiKey.trim(), uid, config.vaultMasterKey, config.nodeEnv);
        keyMask = maskApiKey(input.apiKey.trim());
      } catch (err) {
        return c.json({ ok: false, error: err instanceof Error ? err.message : "Vault encryption error" }, 500);
      }
    }
    if (!encryptedApiKey) {
      return c.json({ ok: false, error: "API Key is required when creating a new cloud vault profile." }, 400);
    }

    const saved = await repo.upsertVaultProfile(uid, {
      id,
      name: input.name.trim(),
      provider: input.provider,
      baseUrl: input.baseUrl.trim(),
      model: input.model.trim(),
      encryptedApiKey,
      keyMask,
      enableThinking: input.enableThinking,
      thinkingBudget: input.thinkingBudget,
      updatedAt: Date.now()
    });

    return c.json({ ok: true, profile: toPublicVaultProfile(saved) });
  });

  app.delete("/api/v1/vault/profiles/:id", requireAuth, async (c) => {
    const uid = c.get("uid");
    const id = c.req.param("id");
    const removed = await repo.deleteVaultProfile(uid, id);
    if (!removed) return c.json({ ok: false, error: "Profile not found" }, 404);
    return c.json({ ok: true, id });
  });

  // Sync routes
  app.get("/api/v1/sync/snapshot", requireAuth, async (c) => {
    const uid = c.get("uid");
    const ifNoneMatch = c.req.header("if-none-match");
    const meta = await repo.getSnapshotMeta(uid);
    if (matchesEtag(ifNoneMatch, meta.etag)) {
      c.header("ETag", meta.etag);
      return c.body(null, 304);
    }
    const stored = await repo.getSnapshot(uid);
    c.header("ETag", stored.etag);
    c.header("Cache-Control", "no-cache");
    return c.json({
      ok: true,
      rev: stored.rev,
      etag: stored.etag,
      updatedAt: stored.updatedAt,
      deviceName: stored.deviceName,
      snapshot: stored.snapshot
    });
  });

  app.put("/api/v1/sync/snapshot", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = snapshotBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid snapshot payload", details: parsed.error.flatten() }, 400);
    }
    const body = parsed.data;
    const rawSnap = (body.snapshot || body) as SyncSnapshot;
    const meta = await repo.putSnapshot(uid, rawSnap, body.deviceName || "");
    c.header("ETag", meta.etag);
    return c.json({ ok: true, ...meta });
  });

  app.post("/api/v1/sync/merge", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = snapshotBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid merge payload", details: parsed.error.flatten() }, 400);
    }
    const incoming = (parsed.data.snapshot || parsed.data) as SyncSnapshot;
    const current = await repo.getSnapshot(uid);
    const merged = mergeSnapshots(current.snapshot, incoming, parsed.data.deviceName || "");
    const meta = await repo.putSnapshot(uid, merged.snapshot, parsed.data.deviceName || "");
    c.header("ETag", meta.etag);
    return c.json({
      ok: true,
      rev: meta.rev,
      etag: meta.etag,
      updatedAt: meta.updatedAt,
      stats: merged.stats,
      snapshot: merged.snapshot
    });
  });

  app.get("/api/v1/sync/delta", requireAuth, async (c) => {
    const uid = c.get("uid");
    const sinceRev = Number.parseInt(c.req.query("sinceRev") || "0", 10) || 0;
    const limit = Number.parseInt(c.req.query("limit") || "200", 10) || 200;
    const res = await repo.getWordsSince(uid, Math.max(0, sinceRev), limit);
    return c.json({ ok: true, rev: res.rev, items: res.items });
  });

  app.post("/api/v1/sync/words", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = deltaWordsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid delta words payload", details: parsed.error.flatten() }, 400);
    }
    const res = await repo.upsertWords(uid, parsed.data.words);
    return c.json({ ok: true, ...res });
  });

  // Authenticated Unified LLM Proxy (strictly guarded to protect server-held API keys!)
  app.post("/api/v1/llm/chat", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = llmChatSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid LLM request", details: parsed.error.flatten() }, 400);
    }
    try {
      return await proxyLlmChat(parsed.data, uid, repo, config, llmCache);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "LLM proxy error";
      const status = /blocked|invalid upstream|only http/i.test(msg) ? 403 : /not found/i.test(msg) ? 404 : 400;
      return c.json({ ok: false, error: msg }, status);
    }
  });

  app.post("/api/v1/llm/models", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = llmTargetSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid models request" }, 400);
    }
    try {
      const res = await proxyLlmModels(parsed.data, uid, repo, config);
      return c.json({ ok: true, ...res });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Models lookup failed";
      return c.json({ ok: false, error: msg }, /not found/i.test(msg) ? 404 : 400);
    }
  });

  app.post("/api/v1/llm/ping", requireAuth, async (c) => {
    const uid = c.get("uid");
    const parsed = llmTargetSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json({ ok: false, error: "Invalid ping request" }, 400);
    }
    try {
      const res = await proxyLlmPing(parsed.data, uid, repo, config, llmCache);
      return c.json(res, res.ok ? 200 : 502);
    } catch (err) {
      return c.json({ ok: false, ms: 0, text: err instanceof Error ? err.message : "Ping failed" }, 400);
    }
  });

  // SSRF-safe RSS feed & full article proxy
  app.get("/api/v1/rss/fetch", async (c) => {
    const target = c.req.query("url") || "";
    const format = (c.req.query("format") || "xml").toLowerCase();
    if (!target) return c.json({ ok: false, error: "Missing url query parameter" }, 400);
    try {
      const { xml, feed, cached } = await fetchRssFeed(target, config, rssXmlCache);
      c.header("X-Talk-Cache", cached ? "HIT" : "MISS");
      if (format === "json") {
        return c.json({ ok: true, cached, feed });
      }
      return c.body(xml, 200, { "content-type": "application/xml; charset=utf-8" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "RSS fetch error";
      const status = /blocked|invalid upstream|only http/i.test(msg) ? 403 : 502;
      return c.json({ ok: false, error: msg }, status);
    }
  });

  app.get("/api/v1/rss/article", async (c) => {
    const target = c.req.query("url") || "";
    if (!target) return c.json({ ok: false, error: "Missing url query parameter" }, 400);
    try {
      const article = await fetchArticleBody(target, config, articleCache);
      c.header("X-Talk-Cache", article.cached ? "HIT" : "MISS");
      return c.json({ ok: true, article });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Article fetch error";
      const status = /blocked|invalid upstream|only http/i.test(msg) ? 403 : 502;
      return c.json({ ok: false, error: msg }, status);
    }
  });

  // Static web host (serves built dist/ when STATIC_DIR is configured)
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ ok: false, error: "API route not found" }, 404);
    }
    if (!config.staticDir) {
      return c.json({ ok: true, service: "talk-cloud", hint: "Set STATIC_DIR to serve the web app." });
    }

    const reqUrl = new URL(c.req.url);
    const decodedPath = decodeURIComponent(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname);
    const resolved = path.resolve(config.staticDir, `.${decodedPath}`);
    const isInsideRoot = resolved === config.staticDir || resolved.startsWith(`${config.staticDir}${path.sep}`);
    if (!isInsideRoot) {
      return c.text("Forbidden", 403);
    }

    let filePath = resolved;
    let stat = await fs.stat(filePath).catch(() => null);
    if (!stat || stat.isDirectory()) {
      filePath = path.join(config.staticDir, "index.html");
      stat = await fs.stat(filePath).catch(() => null);
      if (!stat) return c.text("Static bundle not found", 404);
    }

    const relPath = path.relative(config.staticDir, filePath).replace(/\\/g, "/");
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    const isImmutable =
      reqUrl.searchParams.has("v") ||
      relPath.startsWith("fonts/") ||
      relPath.startsWith("icons/") ||
      relPath.startsWith("vendor/");

    const buf = await fs.readFile(filePath);
    const etag = `W/"${crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16)}"`;
    const cacheHeader = isImmutable && !REVALIDATE_FILES.has(relPath)
      ? "public, max-age=31536000, immutable"
      : "no-cache, must-revalidate";

    if (matchesEtag(c.req.header("if-none-match"), etag)) {
      c.header("ETag", etag);
      c.header("Cache-Control", cacheHeader);
      return c.body(null, 304);
    }

    return new Response(buf, {
      status: 200,
      headers: {
        "content-type": mime,
        "cache-control": cacheHeader,
        etag
      }
    });
  });

  return app;
}
