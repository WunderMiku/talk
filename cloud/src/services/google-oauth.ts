import type { AppConfig } from "../config.js";
import type { LruCache } from "../cache/lru.js";
import type { StoredSession, TalkRepository } from "../db/repository.js";
import { verifyGoogleIdToken, type VerifiedGoogleIdentity, type VerifyGoogleTokenOptions } from "./google-auth.js";
import { decryptSecret, encryptSecret } from "./vault-crypto.js";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GDRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const SESSION_PREFIX = "tks_";
const STATE_TTL_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface GoogleOAuthEndpoints {
  tokenUrl?: string;
}

export interface SignedStatePayload {
  returnTo: string;
  wantDrive: boolean;
  nonce: string;
  exp: number;
}

export interface MintedSession {
  sessionToken: string;
  tokenHash: string;
  expiresAt: number;
}

export interface RefreshedDriveToken {
  accessToken: string;
  expiresIn: number;
  expiresAt: number;
  scope: string;
  cached?: boolean;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function isSessionToken(token: string): boolean {
  const clean = String(token || "").trim();
  return clean.startsWith(SESSION_PREFIX) && clean.length >= 32;
}

export async function hashSessionToken(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(String(token || "").trim()));
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

/**
 * Mints a 256-bit revocable long-lived session token (`tks_...`) and stores only its SHA-256 hash.
 */
export async function mintUserSession(
  identity: Pick<VerifiedGoogleIdentity, "uid" | "email" | "name">,
  repo: TalkRepository,
  config: Pick<AppConfig, "sessionTtlDays">,
  now = Date.now()
): Promise<MintedSession> {
  const rawBytes = crypto.getRandomValues(new Uint8Array(32));
  const sessionToken = `${SESSION_PREFIX}${bytesToBase64Url(rawBytes)}`;
  const tokenHash = await hashSessionToken(sessionToken);
  const expiresAt = now + Math.max(1, config.sessionTtlDays) * DAY_MS;

  const record: StoredSession = {
    tokenHash,
    uid: identity.uid,
    email: identity.email,
    name: identity.name,
    createdAt: now,
    expiresAt,
    lastUsedAt: now
  };
  await repo.createSession(record);
  return { sessionToken, tokenHash, expiresAt };
}

async function resolveStateHmacKey(config: Pick<AppConfig, "vaultMasterKey" | "googleOauthClientSecret" | "nodeEnv">): Promise<CryptoKey> {
  const material = (config.vaultMasterKey || config.googleOauthClientSecret || "").trim();
  let secretText: string;
  if (material) {
    secretText = `talk-oauth-state-v1:${material}`;
  } else if (config.nodeEnv === "production") {
    throw new Error("TALK_VAULT_MASTER_KEY is required in production to sign OAuth state.");
  } else {
    secretText = "talk-dev-oauth-state-key-do-not-use-in-prod";
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secretText));
  return crypto.subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signOAuthState(
  payload: Omit<SignedStatePayload, "nonce" | "exp">,
  config: Pick<AppConfig, "vaultMasterKey" | "googleOauthClientSecret" | "nodeEnv">,
  now = Date.now()
): Promise<string> {
  const nonce = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(12)));
  const full: SignedStatePayload = {
    returnTo: payload.returnTo,
    wantDrive: payload.wantDrive,
    nonce,
    exp: now + STATE_TTL_MS
  };
  const bodyB64 = bytesToBase64Url(encoder.encode(JSON.stringify(full)));
  const key = await resolveStateHmacKey(config);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(bodyB64)));
  return `${bodyB64}.${bytesToBase64Url(sig)}`;
}

export async function verifyOAuthState(
  stateToken: string,
  config: Pick<AppConfig, "vaultMasterKey" | "googleOauthClientSecret" | "nodeEnv">,
  now = Date.now()
): Promise<SignedStatePayload> {
  const parts = String(stateToken || "").trim().split(".");
  if (parts.length !== 2) throw new Error("Malformed OAuth state parameter");
  const [bodyB64, sigB64] = parts;
  const key = await resolveStateHmacKey(config);
  const valid = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(sigB64), encoder.encode(bodyB64));
  if (!valid) throw new Error("OAuth state signature mismatch");

  const parsed = JSON.parse(decoder.decode(base64UrlToBytes(bodyB64))) as SignedStatePayload;
  if (!parsed || typeof parsed.returnTo !== "string" || !parsed.exp || parsed.exp < now) {
    throw new Error("OAuth state expired; please start login again");
  }
  return parsed;
}

/**
 * Validates that `return_to` is safe against open-redirect attacks:
 * allows same Worker origin, GitHub Pages (`wundermiku.github.io`), localhost/127.0.0.1,
 * configured `OAUTH_RETURN_ORIGINS`, and the native Android callback scheme.
 */
export function resolveSafeReturnTo(rawReturnTo: string | undefined, workerOrigin: string, config: Pick<AppConfig, "oauthReturnOrigins">): string {
  const fallback = `${workerOrigin.replace(/\/+$/, "")}/`;
  const raw = String(rawReturnTo || "").trim();
  if (!raw) return fallback;

  if (/^(app\.wundermiku\.talk|talknative):\/\/oauth-callback$/i.test(raw)) {
    return raw;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return fallback;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return fallback;
  }

  const normalizedOrigin = parsed.origin.toLowerCase();
  const workerNorm = new URL(workerOrigin).origin.toLowerCase();
  const allowedOrigins = new Set<string>([
    workerNorm,
    "https://wundermiku.github.io",
    ...config.oauthReturnOrigins.map((o) => {
      try {
        return new URL(o).origin.toLowerCase();
      } catch {
        return "";
      }
    }).filter(Boolean)
  ]);

  const isLoopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (allowedOrigins.has(normalizedOrigin) || isLoopback) {
    // Strip any existing hash so we can append our fresh fragment cleanly.
    parsed.hash = "";
    return parsed.toString();
  }
  return fallback;
}

export async function buildGoogleCodeAuthUrl(
  workerOrigin: string,
  returnTo: string,
  wantDrive: boolean,
  config: AppConfig
): Promise<string> {
  if (!config.googleOauthClientSecret) {
    throw new Error(
      "GOOGLE_OAUTH_CLIENT_SECRET is not configured on this server (run `wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET`)."
    );
  }
  const clientId = config.googleOauthClientIds[0];
  if (!clientId) throw new Error("Missing GOOGLE_OAUTH_CLIENT_ID");

  const safeReturnTo = resolveSafeReturnTo(returnTo, workerOrigin, config);
  const state = await signOAuthState({ returnTo: safeReturnTo, wantDrive }, config);
  const redirectUri = `${workerOrigin.replace(/\/+$/, "")}/api/v1/auth/google/callback`;
  const scopes = wantDrive ? `openid email profile ${GDRIVE_APPDATA_SCOPE}` : "openid email profile";

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: wantDrive ? "consent select_account" : "select_account",
    state
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

export async function completeGoogleCodeCallback(
  code: string,
  stateToken: string,
  workerOrigin: string,
  repo: TalkRepository,
  config: AppConfig,
  googleVerifyOpts?: VerifyGoogleTokenOptions,
  endpoints?: GoogleOAuthEndpoints
): Promise<{
  returnTo: string;
  session: MintedSession;
  identity: VerifiedGoogleIdentity;
  hasDriveRefresh: boolean;
  accessToken: string;
  accessExpiresIn: number;
}> {
  if (!config.googleOauthClientSecret) {
    throw new Error("GOOGLE_OAUTH_CLIENT_SECRET is not configured on this server.");
  }
  const state = await verifyOAuthState(stateToken, config);
  const clientId = config.googleOauthClientIds[0];
  const redirectUri = `${workerOrigin.replace(/\/+$/, "")}/api/v1/auth/google/callback`;

  const tokenUrl = endpoints?.tokenUrl || GOOGLE_TOKEN_ENDPOINT;
  const form = new URLSearchParams({
    code: code.trim(),
    client_id: clientId,
    client_secret: config.googleOauthClientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code"
  });

  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000)
  });

  const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
    id_token?: string;
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenBody.id_token) {
    throw new Error(tokenBody.error_description || tokenBody.error || `Google token exchange failed (HTTP ${tokenRes.status})`);
  }

  // Strictly enforce RS256 signature + aud + exp + ALLOWED_GOOGLE_EMAILS before saving anything!
  const identity = await verifyGoogleIdToken(tokenBody.id_token, config, googleVerifyOpts);

  let hasDriveRefresh = false;
  if (tokenBody.refresh_token) {
    const encryptedRefreshToken = await encryptSecret(
      tokenBody.refresh_token,
      identity.uid,
      config.vaultMasterKey,
      config.nodeEnv
    );
    await repo.upsertOAuthToken({
      uid: identity.uid,
      email: identity.email,
      encryptedRefreshToken,
      scopes: String(tokenBody.scope || ""),
      updatedAt: Date.now()
    });
    hasDriveRefresh = true;
  } else {
    const existing = await repo.getOAuthToken(identity.uid);
    hasDriveRefresh = Boolean(existing?.encryptedRefreshToken);
  }

  const session = await mintUserSession(identity, repo, config);
  return {
    returnTo: state.returnTo,
    session,
    identity,
    hasDriveRefresh,
    accessToken: String(tokenBody.access_token || ""),
    accessExpiresIn: Number(tokenBody.expires_in) || 3500
  };
}

export async function mintFreshGoogleDriveToken(
  uid: string,
  repo: TalkRepository,
  config: AppConfig,
  driveTokenCache?: LruCache<RefreshedDriveToken>,
  endpoints?: GoogleOAuthEndpoints
): Promise<RefreshedDriveToken> {
  if (!config.googleOauthClientSecret) {
    throw new Error("GOOGLE_OAUTH_CLIENT_SECRET is not configured on this server.");
  }

  const cacheKey = `gdrive:${uid}`;
  if (driveTokenCache) {
    const cached = driveTokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 90_000) {
      return { ...cached, cached: true };
    }
  }

  const stored = await repo.getOAuthToken(uid);
  if (!stored?.encryptedRefreshToken) {
    const err = new Error("No stored Google Drive refresh token. Please sign in once via Google OAuth to enable auto-renewal.");
    (err as Error & { code?: string }).code = "reauth_required";
    throw err;
  }

  const refreshToken = await decryptSecret(
    stored.encryptedRefreshToken,
    uid,
    config.vaultMasterKey,
    config.nodeEnv
  );
  const tokenUrl = endpoints?.tokenUrl || GOOGLE_TOKEN_ENDPOINT;
  const form = new URLSearchParams({
    client_id: config.googleOauthClientIds[0],
    client_secret: config.googleOauthClientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token"
  });

  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000)
  });

  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !body.access_token) {
    if (body.error === "invalid_grant") {
      await repo.deleteOAuthToken(uid);
      driveTokenCache?.delete(cacheKey);
      const err = new Error("Google authorization expired or was revoked. Please sign in with Google again.");
      (err as Error & { code?: string }).code = "reauth_required";
      throw err;
    }
    throw new Error(body.error_description || body.error || `Google refresh failed (HTTP ${res.status})`);
  }

  const expiresIn = Math.max(60, Number(body.expires_in) || 3500);
  const expiresAt = Date.now() + expiresIn * 1000;
  const result: RefreshedDriveToken = {
    accessToken: body.access_token,
    expiresIn,
    expiresAt,
    scope: String(body.scope || stored.scopes || ""),
    cached: false
  };

  if (driveTokenCache) {
    const ttlMs = Math.min(30 * 60 * 1000, Math.max(30_000, (expiresIn - 120) * 1000));
    driveTokenCache.set(cacheKey, result, ttlMs);
  }
  return result;
}
