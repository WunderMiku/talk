import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { Context } from "hono";
import type { AuthContextVariables } from "./middleware/auth.js";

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

function matchesEtag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch || !etag) return false;
  const cleanTarget = etag.replace(/^W\//, "");
  return ifNoneMatch
    .split(",")
    .map((v) => v.trim())
    .some((candidate) => candidate === "*" || candidate === etag || candidate.replace(/^W\//, "") === cleanTarget);
}

/**
 * Node.js filesystem static asset fallback used by Cloud Run / Docker / local dev.
 * Cloudflare Workers bypasses this entirely via Workers Static Assets (`env.ASSETS`).
 */
export function createNodeStaticFallback(rawStaticDir: string) {
  const staticDir = path.resolve(rawStaticDir);

  return async (c: Context<{ Variables: AuthContextVariables }>): Promise<Response> => {
    const reqUrl = new URL(c.req.url);
    const decodedPath = decodeURIComponent(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname);
    const resolved = path.resolve(staticDir, `.${decodedPath}`);
    const isInsideRoot = resolved === staticDir || resolved.startsWith(`${staticDir}${path.sep}`);
    if (!isInsideRoot) {
      return c.text("Forbidden", 403);
    }

    let filePath = resolved;
    let stat = await fs.stat(filePath).catch(() => null);
    if (!stat || stat.isDirectory()) {
      filePath = path.join(staticDir, "index.html");
      stat = await fs.stat(filePath).catch(() => null);
      if (!stat) return c.text("Static bundle not found", 404);
    }

    const relPath = path.relative(staticDir, filePath).replace(/\\/g, "/");
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    const isImmutable =
      reqUrl.searchParams.has("v") ||
      relPath.startsWith("fonts/") ||
      relPath.startsWith("icons/") ||
      relPath.startsWith("vendor/");

    const buf = await fs.readFile(filePath);
    const etag = `W/"${crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16)}"`;
    const cacheHeader =
      isImmutable && !REVALIDATE_FILES.has(relPath)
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
  };
}
