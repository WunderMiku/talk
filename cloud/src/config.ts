export type StorageBackend = "firestore" | "d1" | "file" | "memory";

export const DEFAULT_GOOGLE_OAUTH_CLIENT_ID =
  "452409388184-5dd7n8uaqdn3jsrdofsevftp2ihgtq3u.apps.googleusercontent.com";

export interface AppConfig {
  port: number;
  nodeEnv: string;
  storageBackend: StorageBackend;
  gcpProjectId: string;
  firestoreDatabaseId: string;
  dataDir: string;
  staticDir: string;
  corsOrigin: string;
  cacheMaxEntries: number;
  cacheTtlMs: number;
  rssCacheTtlMs: number;
  articleCacheTtlMs: number;
  rateLimitPerMinute: number;
  allowPrivateUpstream: boolean;
  googleOauthClientIds: string[];
  allowedGoogleEmails: string[];
  allowSpaceTokenFallback: boolean;
  vaultMasterKey: string;
  defaultLlmProvider: "openai" | "anthropic" | "google";
  defaultLlmBaseUrl: string;
  defaultLlmApiKey: string;
  defaultLlmModel: string;
}

function parseIntEnv(raw: string | undefined, fallback: number, min = 1): number {
  const n = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || n < min) return fallback;
  return n;
}

function parseBoolEnv(raw: string | undefined, fallback = false): boolean {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return fallback;
}

function parseCsvEnv(raw: string | undefined, lowercase = false): string[] {
  return String(raw || "")
    .split(/[\s,;]+/)
    .map((item) => (lowercase ? item.trim().toLowerCase() : item.trim()))
    .filter(Boolean);
}

/**
 * Runtime-neutral config loader shared by Cloudflare Workers (`env`) and Node.js (`process.env`).
 */
export function loadConfigFromRecord(env: Record<string, string | undefined>): AppConfig {
  const gcpProjectId = (env.GOOGLE_CLOUD_PROJECT || env.GCLOUD_PROJECT || "").trim();
  const explicitBackend = (env.STORAGE_BACKEND || "").trim().toLowerCase();
  let storageBackend: StorageBackend;
  if (
    explicitBackend === "firestore" ||
    explicitBackend === "d1" ||
    explicitBackend === "file" ||
    explicitBackend === "memory"
  ) {
    storageBackend = explicitBackend;
  } else if (gcpProjectId || env.K_SERVICE) {
    storageBackend = "firestore";
  } else {
    storageBackend = "file";
  }

  const rawProvider = (env.TALK_DEFAULT_LLM_PROVIDER || "openai").trim().toLowerCase();
  const defaultLlmProvider =
    rawProvider === "anthropic" || rawProvider === "google" ? rawProvider : "openai";

  const configuredClientIds = [
    ...parseCsvEnv(env.GOOGLE_OAUTH_CLIENT_ID),
    ...parseCsvEnv(env.GOOGLE_OAUTH_CLIENT_IDS)
  ];
  const googleOauthClientIds = Array.from(
    new Set(configuredClientIds.length ? configuredClientIds : [DEFAULT_GOOGLE_OAUTH_CLIENT_ID])
  );
  const allowedGoogleEmails = Array.from(new Set(parseCsvEnv(env.ALLOWED_GOOGLE_EMAILS, true)));
  // Security default: when an owner email allowlist is active, disable arbitrary space-token access
  // unless explicitly opted back in via ALLOW_SPACE_TOKEN_FALLBACK=true.
  const allowSpaceTokenFallback = parseBoolEnv(
    env.ALLOW_SPACE_TOKEN_FALLBACK,
    allowedGoogleEmails.length === 0
  );

  return {
    port: parseIntEnv(env.PORT, 8080, 1),
    nodeEnv: (env.NODE_ENV || "development").trim(),
    storageBackend,
    gcpProjectId,
    firestoreDatabaseId: (env.FIRESTORE_DATABASE_ID || "(default)").trim(),
    dataDir: (env.TALK_DATA_DIR || "./.data").trim(),
    staticDir: (env.STATIC_DIR || "").trim(),
    corsOrigin: (env.CORS_ORIGIN || "*").trim(),
    cacheMaxEntries: parseIntEnv(env.CACHE_MAX_ENTRIES, 2000, 16),
    cacheTtlMs: parseIntEnv(env.CACHE_TTL_MS, 5 * 60 * 1000, 1000),
    rssCacheTtlMs: parseIntEnv(env.RSS_CACHE_TTL_MS, 10 * 60 * 1000, 1000),
    articleCacheTtlMs: parseIntEnv(env.ARTICLE_CACHE_TTL_MS, 15 * 60 * 1000, 1000),
    rateLimitPerMinute: parseIntEnv(env.RATE_LIMIT_PER_MINUTE, 120, 1),
    allowPrivateUpstream: parseBoolEnv(env.ALLOW_PRIVATE_UPSTREAM, false),
    googleOauthClientIds,
    allowedGoogleEmails,
    allowSpaceTokenFallback,
    vaultMasterKey: (env.TALK_VAULT_MASTER_KEY || "").trim(),
    defaultLlmProvider,
    defaultLlmBaseUrl: (env.TALK_DEFAULT_LLM_BASE_URL || "").trim(),
    defaultLlmApiKey: (env.TALK_DEFAULT_LLM_KEY || "").trim(),
    defaultLlmModel: (env.TALK_DEFAULT_LLM_MODEL || "").trim()
  };
}

export function loadConfig(env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}): AppConfig {
  return loadConfigFromRecord(env);
}
