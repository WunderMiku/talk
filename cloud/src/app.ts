import { Hono, type Context } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import { LruCache } from "./cache/lru.js";
import { toPublicVaultProfile, type TalkRepository } from "./db/repository.js";
import { rateLimitMiddleware, talkAuthMiddleware, type AuthContextVariables } from "./middleware/auth.js";
import type { VerifyGoogleTokenOptions } from "./services/google-auth.js";
import { GoogleAuthError, verifyGoogleIdToken } from "./services/google-auth.js";
import {
  buildGoogleCodeAuthUrl,
  completeGoogleCodeCallback,
  mintFreshGoogleDriveToken,
  mintUserSession,
  resolveSafeReturnTo,
  type GoogleOAuthEndpoints,
  type RefreshedDriveToken
} from "./services/google-oauth.js";
import { encryptSecret, isVaultMasterKeyConfigured, maskApiKey } from "./services/vault-crypto.js";
import { mergeSnapshots, type SyncSnapshot } from "./services/sync-merge.js";
import { llmChatSchema, llmTargetSchema, proxyLlmChat, proxyLlmModels, proxyLlmPing } from "./services/llm-proxy.js";
import { fetchArticleBody, fetchRssFeed, type ExtractedArticle } from "./services/rss-proxy.js";

const snapshotBodySchema = z.object({
  snapshot: z.record(z.unknown()).optional(),
  deviceName: z.string().max(80).optional()
});

const deltaWordsSchema = z.object({
  words: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        deleted: z.boolean().optional(),
        updatedAt: z.number().optional(),
        data: z.record(z.unknown()).default({})
      })
    )
    .max(500)
});

const vaultProfileUpsertSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  name: z.string().min(1).max(80),
  provider: z.enum(["openai", "anthropic", "google"]),
  baseUrl: z.string().max(300).optional().default(""),
  model: z.string().min(1).max(160),
  apiKey: z.string().max(512).optional().default(""),
  enableThinking: z.boolean().optional().default(false),
  thinkingBudget: z.number().int().nonnegative().max(32768).optional().default(0)
});

function randomHex(byteCount: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteCount));
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function matchesEtag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch || !etag) return false;
  const cleanTarget = etag.replace(/^W\//, "");
  return ifNoneMatch
    .split(",")
    .map((v) => v.trim())
    .some((candidate) => candidate === "*" || candidate === etag || candidate.replace(/^W\//, "") === cleanTarget);
}

export interface AppCaches {
  llm: LruCache<{ status: number; contentType: string; body: string }>;
  rssXml: LruCache<string>;
  articles: LruCache<ExtractedArticle>;
  driveTokens: LruCache<RefreshedDriveToken>;
}

export function createAppCaches(config: Pick<AppConfig, "cacheMaxEntries" | "cacheTtlMs" | "rssCacheTtlMs" | "articleCacheTtlMs">): AppCaches {
  return {
    llm: new LruCache<{ status: number; contentType: string; body: string }>(config.cacheMaxEntries, config.cacheTtlMs),
    rssXml: new LruCache<string>(200, config.rssCacheTtlMs),
    articles: new LruCache<ExtractedArticle>(300, config.articleCacheTtlMs),
    driveTokens: new LruCache<RefreshedDriveToken>(200, 30 * 60 * 1000)
  };
}

export interface CreateAppOptions {
  config: AppConfig;
  repo: TalkRepository;
  startedAt?: number;
  googleVerifyOpts?: VerifyGoogleTokenOptions;
  googleOAuthEndpoints?: GoogleOAuthEndpoints;
  /** Disable Hono JS compression on platforms like Cloudflare Workers that compress at the edge. */
  enableCompression?: boolean;
  /** Optional shared per-isolate LRU cache bundle. */
  caches?: AppCaches;
  /** Optional static asset fallback handler (Node filesystem or Cloudflare `env.ASSETS.fetch`). */
  staticFallback?: (c: Context<{ Variables: AuthContextVariables }>) => Promise<Response>;
}

/**
 * Runtime-neutral Hono application factory (zero `node:*` imports).
 * Runs unchanged on Cloudflare Workers + D1 and local Node.js dev/tests.
 */
export function createTalkCloudApp({
  config,
  repo,
  startedAt = Date.now(),
  googleVerifyOpts,
  googleOAuthEndpoints,
  enableCompression = true,
  caches,
  staticFallback
}: CreateAppOptions) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const resolvedCaches = caches ?? createAppCaches(config);
  const { llm: llmCache, rssXml: rssXmlCache, articles: articleCache, driveTokens: driveTokenCache } = resolvedCaches;

  app.use("*", async (c, next) => {
    const t0 = performance.now();
    await next();
    const dur = (performance.now() - t0).toFixed(1);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Server-Timing", `app;dur=${dur}`);
  });

  if (enableCompression) {
    // Skip compression on SSE streaming endpoints to preserve chunked immediacy.
    const gzipMiddleware = compress();
    app.use("*", async (c, next) => {
      if (c.req.path === "/api/v1/llm/chat") {
        await next();
        return;
      }
      return gzipMiddleware(c, next);
    });
  }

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
        oauthCodeFlow: Boolean(config.googleOauthClientSecret),
        sessionTtlDays: config.sessionTtlDays,
        ownerLocked: config.allowedGoogleEmails.length > 0,
        spaceTokenFallback: config.allowSpaceTokenFallback,
        vaultMasterKeyReady: isVaultMasterKeyConfigured(config.vaultMasterKey) || config.nodeEnv !== "production"
      },
      uptimeMs: Math.max(0, Date.now() - startedAt),
      cache: {
        llm: llmCache.stats(),
        rss: rssXmlCache.stats(),
        articles: articleCache.stats()
      }
    });
  });

  const requireAuth = talkAuthMiddleware(config, repo, googleVerifyOpts);

  // Full Google OAuth Authorization Code Flow (1-click sign-in + encrypted Google Drive refresh_token + 90-day session)
  app.get("/api/v1/auth/google/start", async (c) => {
    const workerOrigin = new URL(c.req.url).origin;
    const returnTo = c.req.query("return_to") || `${workerOrigin}/`;
    const wantDrive = c.req.query("drive") !== "0";
    try {
      const authUrl = await buildGoogleCodeAuthUrl(workerOrigin, returnTo, wantDrive, config);
      return c.redirect(authUrl, 302);
    } catch (err) {
      return c.json(
        { ok: false, error: err instanceof Error ? err.message : "OAuth start failed" },
        config.googleOauthClientSecret ? 400 : 501
      );
    }
  });

  app.get("/api/v1/auth/google/callback", async (c) => {
    const workerOrigin = new URL(c.req.url).origin;
    const errorParam = c.req.query("error");
    const code = c.req.query("code") || "";
    const state = c.req.query("state") || "";
    const fallbackUrl = resolveSafeReturnTo(undefined, workerOrigin, config);

    if (errorParam) {
      const frag = new URLSearchParams({ talk_auth_error: errorParam }).toString();
      return c.redirect(`${fallbackUrl}#${frag}`, 302);
    }
    if (!code || !state) {
      const frag = new URLSearchParams({ talk_auth_error: "Missing OAuth code or state" }).toString();
      return c.redirect(`${fallbackUrl}#${frag}`, 302);
    }

    try {
      const res = await completeGoogleCodeCallback(
        code,
        state,
        workerOrigin,
        repo,
        config,
        googleVerifyOpts,
        googleOAuthEndpoints
      );
      const fragParams = new URLSearchParams({
        talk_session: res.session.sessionToken,
        talk_expires_at: String(res.session.expiresAt),
        talk_email: res.identity.email,
        talk_drive: res.hasDriveRefresh ? "1" : "0",
        talk_cloud_url: workerOrigin
      });
      if (res.accessToken) {
        fragParams.set("talk_access_token", res.accessToken);
        fragParams.set("talk_access_expires_in", String(res.accessExpiresIn));
      }
      return c.redirect(`${res.returnTo}#${fragParams.toString()}`, 302);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "OAuth callback failed";
      const frag = new URLSearchParams({ talk_auth_error: msg }).toString();
      return c.redirect(`${fallbackUrl}#${frag}`, 302);
    }
  });

  // Exchange a short-lived Google Sign-In ID Token for a 90-day revocable Talk session (`tks_...`)
  app.post("/api/v1/auth/session", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { idToken?: string };
    const authHeader = c.req.header("authorization") || "";
    const bearer = /^bearer\s+/i.test(authHeader) ? authHeader.replace(/^bearer\s+/i, "").trim() : "";
    const idToken = String(body?.idToken || bearer || "").trim();
    if (!idToken) {
      return c.json({ ok: false, error: "Missing Google ID Token" }, 400);
    }
    try {
      const identity = await verifyGoogleIdToken(idToken, config, googleVerifyOpts);
      const session = await mintUserSession(identity, repo, config);
      const oauth = await repo.getOAuthToken(identity.uid);
      return c.json({
        ok: true,
        sessionToken: session.sessionToken,
        expiresAt: session.expiresAt,
        uid: identity.uid,
        email: identity.email,
        name: identity.name,
        hasDriveRefresh: Boolean(oauth?.encryptedRefreshToken)
      });
    } catch (err) {
      if (err instanceof GoogleAuthError) {
        return c.json({ ok: false, error: err.message }, err.status);
      }
      return c.json({ ok: false, error: "Unable to create session" }, 401);
    }
  });

  // Silently mint a fresh 1-hour Google Drive access_token using the encrypted server-side refresh_token
  app.post("/api/v1/auth/gdrive-token", requireAuth, async (c) => {
    const uid = c.get("uid");
    try {
      const token = await mintFreshGoogleDriveToken(uid, repo, config, driveTokenCache, googleOAuthEndpoints);
      c.header("X-Talk-Cache", token.cached ? "HIT" : "MISS");
      return c.json({
        ok: true,
        accessToken: token.accessToken,
        expiresIn: token.expiresIn,
        expiresAt: token.expiresAt,
        scope: token.scope
      });
    } catch (err) {
      const typed = err as Error & { code?: string };
      const code = typed?.code || "refresh_failed";
      const status = code === "reauth_required" ? 401 : config.googleOauthClientSecret ? 502 : 501;
      return c.json({ ok: false, code, error: typed?.message || "Failed to refresh Google Drive token" }, status);
    }
  });

  app.post("/api/v1/auth/logout", requireAuth, async (c) => {
    const uid = c.get("uid");
    const tokenHash = c.get("sessionTokenHash");
    const body = (await c.req.json().catch(() => ({}))) as { revokeAll?: boolean; disconnectDrive?: boolean };
    let revokedSessions = 0;
    if (body?.revokeAll) {
      revokedSessions = await repo.deleteUserSessions(uid);
    } else if (tokenHash) {
      revokedSessions = (await repo.deleteSession(tokenHash)) ? 1 : 0;
    }
    let driveDisconnected = false;
    if (body?.disconnectDrive) {
      driveDisconnected = await repo.deleteOAuthToken(uid);
      driveTokenCache.delete(`gdrive:${uid}`);
    }
    return c.json({ ok: true, revokedSessions, driveDisconnected });
  });

  // Identity introspection
  app.get("/api/v1/auth/me", requireAuth, async (c) => {
    const uid = c.get("uid");
    const [profiles, oauth] = await Promise.all([
      repo.listVaultProfiles(uid),
      repo.getOAuthToken(uid)
    ]);
    return c.json({
      ok: true,
      uid,
      authType: c.get("authType"),
      email: c.get("email"),
      name: c.get("name"),
      sessionExpiresAt: c.get("sessionExpiresAt"),
      hasDriveRefresh: Boolean(oauth?.encryptedRefreshToken),
      vaultProfileCount: profiles.length,
      ownerLocked: config.allowedGoogleEmails.length > 0
    });
  });

  app.get("/api/v1/ping", requireAuth, async (c) => {
    const uid = c.get("uid");
    const [meta, oauth] = await Promise.all([
      repo.getSnapshotMeta(uid),
      repo.getOAuthToken(uid)
    ]);
    return c.json({
      ok: true,
      uid,
      authType: c.get("authType"),
      email: c.get("email"),
      sessionExpiresAt: c.get("sessionExpiresAt"),
      hasDriveRefresh: Boolean(oauth?.encryptedRefreshToken),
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
    const id = input.id || `vp_${randomHex(6)}`;
    const existing = await repo.getVaultProfile(uid, id);

    let encryptedApiKey = existing?.encryptedApiKey || "";
    let keyMask = existing?.keyMask || "";
    if (input.apiKey.trim()) {
      try {
        encryptedApiKey = await encryptSecret(input.apiKey.trim(), uid, config.vaultMasterKey, config.nodeEnv);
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

  // Static web host fallback (env.ASSETS on Cloudflare Workers, Node filesystem in local dev/tests)
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ ok: false, error: "API route not found" }, 404);
    }
    if (staticFallback) {
      return staticFallback(c);
    }
    return c.json({ ok: true, service: "talk-cloud", backend: repo.kind, hint: "Static assets handler not configured." });
  });

  return app;
}
