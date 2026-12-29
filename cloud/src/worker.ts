import { createAppCaches, createTalkCloudApp, type AppCaches } from "./app.js";
import { loadConfigFromRecord } from "./config.js";
import { D1Repository, type D1DatabaseLike } from "./db/d1-repo.js";

export interface CloudflareAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface TalkWorkerEnv {
  DB: D1DatabaseLike;
  ASSETS?: CloudflareAssetsBinding;
  NODE_ENV?: string;
  STORAGE_BACKEND?: string;
  CORS_ORIGIN?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_IDS?: string;
  /** Stored as a Cloudflare Workers Secret (`wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET`). */
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  ALLOWED_GOOGLE_EMAILS?: string;
  ALLOW_SPACE_TOKEN_FALLBACK?: string;
  TALK_SESSION_TTL_DAYS?: string;
  OAUTH_RETURN_ORIGINS?: string;
  /** Stored as a Cloudflare Workers Secret (`wrangler secret put TALK_VAULT_MASTER_KEY`). */
  TALK_VAULT_MASTER_KEY?: string;
  RATE_LIMIT_PER_MINUTE?: string;
  CACHE_MAX_ENTRIES?: string;
  CACHE_TTL_MS?: string;
  RSS_CACHE_TTL_MS?: string;
  ARTICLE_CACHE_TTL_MS?: string;
  ALLOW_PRIVATE_UPSTREAM?: string;
  TALK_DEFAULT_LLM_PROVIDER?: string;
  TALK_DEFAULT_LLM_BASE_URL?: string;
  TALK_DEFAULT_LLM_KEY?: string;
  TALK_DEFAULT_LLM_MODEL?: string;
}

const startedAt = Date.now();
let cachedCaches: AppCaches | null = null;
let cachedAppKey = "";
let cachedDbRef: D1DatabaseLike | null = null;
let cachedApp: ReturnType<typeof createTalkCloudApp> | null = null;

function envSignature(env: TalkWorkerEnv): string {
  return [
    env.NODE_ENV || "",
    env.CORS_ORIGIN || "",
    env.GOOGLE_OAUTH_CLIENT_ID || "",
    env.GOOGLE_OAUTH_CLIENT_IDS || "",
    env.GOOGLE_OAUTH_CLIENT_SECRET ? `cs:${env.GOOGLE_OAUTH_CLIENT_SECRET.length}` : "cs:0",
    env.ALLOWED_GOOGLE_EMAILS || "",
    env.ALLOW_SPACE_TOKEN_FALLBACK || "",
    env.TALK_SESSION_TTL_DAYS || "",
    env.OAUTH_RETURN_ORIGINS || "",
    env.TALK_VAULT_MASTER_KEY ? `k:${env.TALK_VAULT_MASTER_KEY.length}` : "k:0",
    env.RATE_LIMIT_PER_MINUTE || "",
    env.ALLOW_PRIVATE_UPSTREAM || "",
    env.TALK_DEFAULT_LLM_PROVIDER || "",
    env.TALK_DEFAULT_LLM_BASE_URL || "",
    env.TALK_DEFAULT_LLM_MODEL || "",
    env.TALK_DEFAULT_LLM_KEY ? `d:${env.TALK_DEFAULT_LLM_KEY.length}` : "d:0"
  ].join("|");
}

function getOrCreateApp(env: TalkWorkerEnv) {
  const sig = envSignature(env);
  if (cachedApp && cachedAppKey === sig && cachedDbRef === env.DB) {
    return cachedApp;
  }

  const config = loadConfigFromRecord({
    NODE_ENV: env.NODE_ENV || "production",
    STORAGE_BACKEND: "d1",
    CORS_ORIGIN: env.CORS_ORIGIN,
    GOOGLE_OAUTH_CLIENT_ID: env.GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_IDS: env.GOOGLE_OAUTH_CLIENT_IDS,
    GOOGLE_OAUTH_CLIENT_SECRET: env.GOOGLE_OAUTH_CLIENT_SECRET,
    ALLOWED_GOOGLE_EMAILS: env.ALLOWED_GOOGLE_EMAILS,
    ALLOW_SPACE_TOKEN_FALLBACK: env.ALLOW_SPACE_TOKEN_FALLBACK,
    TALK_SESSION_TTL_DAYS: env.TALK_SESSION_TTL_DAYS,
    OAUTH_RETURN_ORIGINS: env.OAUTH_RETURN_ORIGINS,
    TALK_VAULT_MASTER_KEY: env.TALK_VAULT_MASTER_KEY,
    RATE_LIMIT_PER_MINUTE: env.RATE_LIMIT_PER_MINUTE,
    CACHE_MAX_ENTRIES: env.CACHE_MAX_ENTRIES,
    CACHE_TTL_MS: env.CACHE_TTL_MS,
    RSS_CACHE_TTL_MS: env.RSS_CACHE_TTL_MS,
    ARTICLE_CACHE_TTL_MS: env.ARTICLE_CACHE_TTL_MS,
    ALLOW_PRIVATE_UPSTREAM: env.ALLOW_PRIVATE_UPSTREAM,
    TALK_DEFAULT_LLM_PROVIDER: env.TALK_DEFAULT_LLM_PROVIDER,
    TALK_DEFAULT_LLM_BASE_URL: env.TALK_DEFAULT_LLM_BASE_URL,
    TALK_DEFAULT_LLM_KEY: env.TALK_DEFAULT_LLM_KEY,
    TALK_DEFAULT_LLM_MODEL: env.TALK_DEFAULT_LLM_MODEL
  });

  if (!cachedCaches) {
    cachedCaches = createAppCaches(config);
  }

  const repo = new D1Repository(env.DB);
  cachedApp = createTalkCloudApp({
    config,
    repo,
    startedAt,
    // Cloudflare Edge compresses responses outside the Worker 10ms CPU budget.
    enableCompression: false,
    caches: cachedCaches,
    staticFallback: env.ASSETS
      ? async (c) => env.ASSETS!.fetch(c.req.raw)
      : undefined
  });
  cachedAppKey = sig;
  cachedDbRef = env.DB;
  return cachedApp;
}

/**
 * Cloudflare Workers + D1 + Static Assets entrypoint (100% cardless Free Tier).
 * Static assets are served directly from the edge without counting against the 100k/day Worker quota;
 * Worker code executes strictly for `/api/*` and `/healthz` (`run_worker_first` in wrangler.jsonc).
 */
export default {
  async fetch(request: Request, env: TalkWorkerEnv): Promise<Response> {
    const app = getOrCreateApp(env);
    return app.fetch(request);
  }
};
