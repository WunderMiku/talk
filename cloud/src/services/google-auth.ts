import type { AppConfig } from "../config.js";

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const VALID_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface GoogleJwk {
  kid?: string;
  kty: string;
  alg?: string;
  n?: string;
  e?: string;
  [k: string]: unknown;
}

export interface VerifiedGoogleIdentity {
  uid: string;
  sub: string;
  email: string;
  name: string;
  picture: string;
}

export class GoogleAuthError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403 = 401
  ) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

interface JwksCacheEntry {
  keys: GoogleJwk[];
  expiresAt: number;
}

let cachedJwks: JwksCacheEntry | null = null;

function decodeBase64UrlBytes(segment: string): Uint8Array<ArrayBuffer> {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = decoder.decode(decodeBase64UrlBytes(segment));
  return JSON.parse(json) as T;
}

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  const res = await fetch(GOOGLE_JWKS_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) {
    throw new GoogleAuthError(`Unable to fetch Google signing keys (HTTP ${res.status})`, 401);
  }
  const cc = res.headers.get("cache-control") || "";
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.min(3600_000, Math.max(60_000, Number(maxAgeMatch[1]) * 1000)) : 3600_000;
  const body = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  cachedJwks = { keys, expiresAt: now + ttlMs };
  return keys;
}

export function looksLikeJwt(token: string): boolean {
  const parts = token.trim().split(".");
  return parts.length === 3 && parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p));
}

export interface VerifyGoogleTokenOptions {
  jwksOverride?: GoogleJwk[];
  nowSec?: number;
}

/**
 * Zero-dependency Web Crypto RS256 verifier for Google Sign-In ID Tokens.
 * Enforces iss, aud, exp, email_verified, and optional ALLOWED_GOOGLE_EMAILS owner lock.
 * Works identically on Cloudflare Workers and Node.js 22+.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  config: Pick<AppConfig, "googleOauthClientIds" | "allowedGoogleEmails">,
  opts: VerifyGoogleTokenOptions = {}
): Promise<VerifiedGoogleIdentity> {
  const parts = String(idToken || "").trim().split(".");
  if (parts.length !== 3) {
    throw new GoogleAuthError("Malformed Google ID Token", 401);
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string | string[];
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
    name?: string;
    picture?: string;
    exp?: number;
    nbf?: number;
  };
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new GoogleAuthError("Invalid JWT encoding", 401);
  }

  if (header.alg !== "RS256") {
    throw new GoogleAuthError(`Unsupported Google JWT algorithm: ${header.alg || "none"}`, 401);
  }

  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp + 30 < nowSec) {
    throw new GoogleAuthError("Google ID Token has expired; please sign in again", 401);
  }
  if (payload.nbf && payload.nbf - 30 > nowSec) {
    throw new GoogleAuthError("Google ID Token is not yet valid", 401);
  }
  if (!payload.iss || !VALID_ISSUERS.has(payload.iss)) {
    throw new GoogleAuthError("Invalid Google token issuer", 401);
  }

  const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (config.googleOauthClientIds.length > 0) {
    const allowedAud = new Set(config.googleOauthClientIds);
    if (!audList.some((a) => allowedAud.has(a))) {
      throw new GoogleAuthError("Google ID Token audience does not match GOOGLE_OAUTH_CLIENT_ID", 401);
    }
  }

  let keys = opts.jwksOverride ?? (await fetchGoogleJwks(false));
  let jwk = keys.find((k) => !header.kid || k.kid === header.kid);
  if (!jwk && !opts.jwksOverride) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => !header.kid || k.kid === header.kid);
  }
  if (!jwk) {
    throw new GoogleAuthError("Matching Google JWK public key not found", 401);
  }

  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk as JsonWebKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signingInput = encoder.encode(`${headerB64}.${payloadB64}`);
  const signature = decodeBase64UrlBytes(sigB64);
  const validSig = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, signature, signingInput);
  if (!validSig) {
    throw new GoogleAuthError("Google ID Token signature verification failed", 401);
  }

  const sub = String(payload.sub || "").trim();
  const email = String(payload.email || "").trim().toLowerCase();
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  if (!sub) {
    throw new GoogleAuthError("Google ID Token missing subject (sub)", 401);
  }
  if (email && !emailVerified) {
    throw new GoogleAuthError("Google account email is not verified", 403);
  }

  if (config.allowedGoogleEmails.length > 0) {
    if (!email || !config.allowedGoogleEmails.includes(email)) {
      throw new GoogleAuthError("This Google account is not in ALLOWED_GOOGLE_EMAILS", 403);
    }
  }

  return {
    uid: `google_${sub}`,
    sub,
    email,
    name: String(payload.name || email || "Google User"),
    picture: String(payload.picture || "")
  };
}
