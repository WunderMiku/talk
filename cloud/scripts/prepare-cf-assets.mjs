import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const cloudDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(cloudDir, "..");
const distDir = path.join(repoRoot, "dist");
const publicDir = path.join(cloudDir, "public");

const HEADERS_CONTENT = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/
  Cache-Control: no-cache, must-revalidate

/index.html
  Cache-Control: no-cache, must-revalidate

/sw.js
  Cache-Control: no-cache, must-revalidate

/manifest.webmanifest
  Cache-Control: no-cache, must-revalidate

/privacy.html
  Cache-Control: no-cache, must-revalidate

/fonts/*
  Cache-Control: public, max-age=31536000, immutable

/icons/*
  Cache-Control: public, max-age=31536000, immutable

/vendor/*
  Cache-Control: public, max-age=31536000, immutable
`;

execFileSync(process.execPath, [path.join(repoRoot, "scripts", "build-web.mjs")], {
  cwd: repoRoot,
  stdio: "inherit"
});

await fs.rm(publicDir, { recursive: true, force: true });
await fs.cp(distDir, publicDir, { recursive: true });
await fs.writeFile(path.join(publicDir, "_headers"), HEADERS_CONTENT, "utf8");
console.log(`[talk-cloud] prepared Cloudflare Workers static assets in ${path.relative(repoRoot, publicDir)}/ (+ _headers)`);
