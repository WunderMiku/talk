import type { MiddlewareHandler } from "hono";
import type { AppConfig } from "../config.js";
import {
  GoogleAuthError,
  looksLikeJwt,
  verifyGoogleIdToken,
  type VerifyGoogleTokenOptions
} from "../services/google-auth.js";

export interface AuthContextVariables {
  uid: string;
  authType: "google" | "space";
  email: string;
  name: string;
}

const encoder = new TextEncoder();

export async function deriveSpaceUid(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < 12; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return `space_${hex}`;
}

export function extractSpaceToken(authHeader: string | undefined, spaceHeader: string | undefined): string {
  const bearer = String(authHeader || "").trim();
  if (/^bearer\s+/i.test(bearer)) {
    return bearer.replace(/^bearer\s+/i, "").trim();
  }
  return String(spaceHeader || "").trim();
}

export function talkAuthMiddleware(
  config: AppConfig,
  googleVerifyOpts?: VerifyGoogleTokenOptions
): MiddlewareHandler<{ Variables: AuthContextVariables }> {
  return async (c, next) => {
    const token = extractSpaceToken(c.req.header("authorization"), c.req.header("x-talk-space-key"));
    if (!token) {
      return c.json(
        {
          ok: false,
          error: "Missing credentials. Sign in with Google (Bearer ID Token) or provide a space token."
        },
        401
      );
    }

    if (looksLikeJwt(token)) {
      try {
        const identity = await verifyGoogleIdToken(token, config, googleVerifyOpts);
        c.set("uid", identity.uid);
        c.set("authType", "google");
        c.set("email", identity.email);
        c.set("name", identity.name);
        await next();
        return;
      } catch (err) {
        if (err instanceof GoogleAuthError) {
          return c.json({ ok: false, error: err.message }, err.status);
        }
        return c.json({ ok: false, error: "Google ID Token verification failed" }, 401);
      }
    }

    if (!config.allowSpaceTokenFallback) {
      return c.json(
        {
          ok: false,
          error: "This Talk Cloud deployment is locked to Google Sign-In (ALLOWED_GOOGLE_EMAILS). Please sign in with Google."
        },
        403
      );
    }

    if (token.length < 8) {
      return c.json(
        { ok: false, error: "Space token must be at least 8 characters." },
        401
      );
    }

    c.set("uid", await deriveSpaceUid(token));
    c.set("authType", "space");
    c.set("email", "");
    c.set("name", "Space Token");
    await next();
  };
}

/**
 * Lightweight bounded per-IP sliding-window rate limiter to protect Cloudflare Workers free-tier quotas.
 */
export function rateLimitMiddleware(limitPerMinute: number): MiddlewareHandler {
  const buckets = new Map<string, number[]>();
  const windowMs = 60_000;

  return async (c, next) => {
    const now = Date.now();
    const ip =
      (c.req.header("x-forwarded-for") || "").split(",")[0].trim() ||
      c.req.header("cf-connecting-ip") ||
      "local";

    const list = (buckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= limitPerMinute) {
      const retryAfter = Math.ceil((windowMs - (now - list[0])) / 1000);
      c.header("Retry-After", String(Math.max(1, retryAfter)));
      return c.json({ ok: false, error: "Rate limit exceeded. Please retry shortly." }, 429);
    }
    list.push(now);
    buckets.set(ip, list);

    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
      }
    }
    await next();
  };
}
