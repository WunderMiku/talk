import crypto from "node:crypto";
import type { MiddlewareHandler } from "hono";

export interface AuthContextVariables {
  uid: string;
}

export function deriveSpaceUid(token: string): string {
  const hash = crypto.createHash("sha256").update(token).digest("hex").slice(0, 24);
  return `space_${hash}`;
}

export function extractSpaceToken(authHeader: string | undefined, spaceHeader: string | undefined): string {
  const bearer = String(authHeader || "").trim();
  if (/^bearer\s+/i.test(bearer)) {
    return bearer.replace(/^bearer\s+/i, "").trim();
  }
  return String(spaceHeader || "").trim();
}

export function spaceAuthMiddleware(): MiddlewareHandler<{ Variables: AuthContextVariables }> {
  return async (c, next) => {
    const token = extractSpaceToken(c.req.header("authorization"), c.req.header("x-talk-space-key"));
    if (!token || token.length < 8) {
      return c.json(
        { ok: false, error: "Missing or too-short space token (min 8 chars via Authorization: Bearer or X-Talk-Space-Key)." },
        401
      );
    }
    c.set("uid", deriveSpaceUid(token));
    await next();
  };
}

/**
 * Lightweight bounded per-IP sliding-window rate limiter to protect Cloud Run free-tier quotas.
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

    // Prevent unbounded growth on long-lived containers.
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
      }
    }
    await next();
  };
}
