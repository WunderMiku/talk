import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it, after } from "node:test";
import { LruCache } from "../src/cache/lru.js";
import { assertSafeUpstreamUrl } from "../src/services/ssrf.js";
import { mergeSnapshots } from "../src/services/sync-merge.js";
import { decryptSecret, encryptSecret, maskApiKey } from "../src/services/vault-crypto.js";
import type { GoogleJwk } from "../src/services/google-auth.js";
import { LocalRepository } from "../src/db/local-repo.js";
import { createTalkCloudApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

function createTestRsaKeypair(): { jwk: GoogleJwk; signJwt: (payload: Record<string, unknown>) => string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const exported = publicKey.export({ format: "jwk" }) as GoogleJwk;
  const jwk: GoogleJwk = { ...exported, kid: "test-kid-1", alg: "RS256" };
  const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");

  return {
    jwk,
    signJwt: (payload) => {
      const head = b64url({ alg: "RS256", typ: "JWT", kid: "test-kid-1" });
      const body = b64url(payload);
      const sig = crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`, "utf8"), privateKey).toString("base64url");
      return `${head}.${body}.${sig}`;
    }
  };
}

function createMockUpstream(): Promise<{
  url: string;
  close: () => Promise<void>;
  lastAuthHeader: () => string;
}> {
  let hits = 0;
  let lastAuth = "";
  const server = http.createServer((req, res) => {
    hits += 1;
    lastAuth = String(req.headers.authorization || "");
    if (req.url === "/feed.xml") {
      res.writeHead(200, { "content-type": "application/xml" });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel><title>Editorial Weekly</title>
          <item>
            <title>Slow Reading in a Fast Age</title>
            <link>http://127.0.0.1/article</link>
            <dc:creator>Ada Lovelace</dc:creator>
            <description>A concise reflection on reading deeply.</description>
            <pubDate>Mon, 28 Dec 2026 08:00:00 GMT</pubDate>
          </item>
        </channel></rss>`);
      return;
    }
    if (req.url === "/article") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html><head><title>Slow Reading</title><meta name="author" content="Ada Lovelace"></head>
        <body><header>NAV NOISE</header><main><article>
          <h1>Slow Reading in a Fast Age</h1>
          <p>Deep reading trains attention like a quiet instrument tuned over years of patient attention.</p>
          <p>When we pause to examine how a single metaphor shifts meaning, prose reveals its hidden architecture.</p>
          <p>Copyright 2026 Example News</p>
        </article></main><footer>FOOTER NOISE</footer></body></html>`);
      return;
    }
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const payload = JSON.parse(body || "{}");
        if (payload.stream) {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.write('data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n');
          res.write('data: {"choices":[{"delta":{"content":"Cloud"}}]}\n\n');
          res.write("data: [DONE]\n\n");
          res.end();
        } else {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { content: "Cached reply" } }], mockHit: hits }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        lastAuthHeader: () => lastAuth,
        close: () => new Promise((r) => server.close(() => r()))
      });
    });
  });
}

describe("talk-cloud backend", () => {
  const cleanups: Array<() => Promise<unknown>> = [];
  after(async () => {
    for (const fn of cleanups) await fn();
  });

  it("LruCache evicts oldest entries, respects TTL, and deduplicates concurrent singleFlight calls", async () => {
    const cache = new LruCache<string>(2, 1000);
    cache.set("a", "1");
    cache.set("b", "2");
    assert.equal(cache.get("a"), "1");
    cache.set("c", "3");
    assert.equal(cache.get("b"), undefined);
    assert.equal(cache.get("a"), "1");
    assert.equal(cache.get("c"), "3");

    let calls = 0;
    const [r1, r2] = await Promise.all([
      cache.singleFlight("sf", async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return "computed";
      }),
      cache.singleFlight("sf", async () => {
        calls += 1;
        return "computed";
      })
    ]);
    assert.equal(calls, 1);
    assert.equal(r1.value, "computed");
    assert.equal(r2.value, "computed");
  });

  it("SSRF validator blocks private networks, localhost, and GCP metadata IP", () => {
    assert.throws(() => assertSafeUpstreamUrl("http://169.254.169.254/computeMetadata/v1/"));
    assert.throws(() => assertSafeUpstreamUrl("http://127.0.0.1:8080/healthz"));
    assert.throws(() => assertSafeUpstreamUrl("http://localhost:3000/"));
    assert.throws(() => assertSafeUpstreamUrl("http://10.0.0.5/internal"));
    assert.throws(() => assertSafeUpstreamUrl("http://metadata.google.internal/"));
    assert.throws(() => assertSafeUpstreamUrl("file:///etc/passwd"));
    assert.equal(assertSafeUpstreamUrl("https://feeds.bbci.co.uk/news/world/rss.xml").hostname, "feeds.bbci.co.uk");
  });

  it("AES-256-GCM vault binds secrets to uid AAD and masks keys safely", () => {
    const master = "test-master-secret-key-32bytes-min";
    const ct = encryptSecret("sk-live-super-secret-4f9a", "google_owner_1", master, "production");
    assert.ok(ct.startsWith("enc:v1:"));
    assert.ok(!ct.includes("sk-live"));
    assert.equal(decryptSecret(ct, "google_owner_1", master, "production"), "sk-live-super-secret-4f9a");
    // Cross-user decryption MUST fail because uid is authenticated AAD.
    assert.throws(() => decryptSecret(ct, "google_other_2", master, "production"));
    assert.equal(maskApiKey("sk-live-super-secret-4f9a"), "sk-••••4f9a");
    // Missing master key fails closed in production.
    assert.throws(() => encryptSecret("sk-abc", "u1", "", "production"));
  });

  it("mergeSnapshots promotes categorized shelf over dense-stacks, respects tombstones, and upgrades fast->deep cache", () => {
    const merged = mergeSnapshots(
      {
        version: 1,
        wordbooks: {
          version: 1,
          books: [
            { id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "subsidy", updatedAt: 100 }, { term: "stale", updatedAt: 100 }] }
          ],
          deletedTerms: {}
        },
        wordCache: [
          { key: "serendipity", schema: 2, detail: "fast", at: 100, data: { short: "v1", examplesByTheme: { paper: [{ en: "a" }] } } }
        ]
      },
      {
        version: 1,
        wordbooks: {
          version: 1,
          books: [
            { id: "tax:econ", name: "Economy", taxonomy: true, items: [{ term: "subsidy", updatedAt: 200 }, { term: "tariff", updatedAt: 200 }] }
          ],
          deletedTerms: { stale: 300 }
        },
        wordCache: [
          { key: "serendipity", schema: 2, detail: "deep", at: 200, data: { short: "v2", examplesByTheme: { nocturne: [{ en: "b" }] } } }
        ]
      }
    );

    assert.equal(merged.stats.totalWords, 2);
    assert.equal(merged.stats.wordsRemoved, 1);
    assert.equal(merged.stats.reclassified, 1);
    assert.equal(merged.stats.cacheUpgraded, 1);
  });

  it("enforces Google ID Token RS256 + ALLOWED_GOOGLE_EMAILS lock, encrypted server-side Key Vault & authenticated LLM proxy", async () => {
    const upstream = await createMockUpstream();
    cleanups.push(upstream.close);
    const { jwk, signJwt } = createTestRsaKeypair();
    const nowSec = Math.floor(Date.now() / 1000);
    const clientId = "test-google-client.apps.googleusercontent.com";

    const config = loadConfig({
      NODE_ENV: "production",
      STORAGE_BACKEND: "memory",
      ALLOW_PRIVATE_UPSTREAM: "true",
      RATE_LIMIT_PER_MINUTE: "500",
      GOOGLE_OAUTH_CLIENT_ID: clientId,
      ALLOWED_GOOGLE_EMAILS: "owner@gmail.com",
      TALK_VAULT_MASTER_KEY: "super-strong-secret-manager-master-key-2026"
    });
    const repo = new LocalRepository("memory");
    const app = createTalkCloudApp({ config, repo, googleVerifyOpts: { jwksOverride: [jwk], nowSec } });

    const ownerToken = signJwt({
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "100200300",
      email: "owner@gmail.com",
      email_verified: true,
      name: "Talk Owner",
      exp: nowSec + 3600
    });
    const intruderToken = signJwt({
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "999999999",
      email: "stranger@gmail.com",
      email_verified: true,
      name: "Stranger",
      exp: nowSec + 3600
    });

    // 1. Unauthenticated LLM proxy is rejected (401)
    const unauthLlm = await app.request("/api/v1/llm/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] })
    });
    assert.equal(unauthLlm.status, 401);

    // 2. Arbitrary space token is blocked (403) because ALLOWED_GOOGLE_EMAILS locks the server to Google Sign-In
    const spaceAttempt = await app.request("/api/v1/auth/me", {
      headers: { authorization: "Bearer arbitrary-space-token-12345" }
    });
    assert.equal(spaceAttempt.status, 403);

    // 3. Valid Google ID Token from non-allowlisted email is blocked (403)
    const strangerAttempt = await app.request("/api/v1/auth/me", {
      headers: { authorization: `Bearer ${intruderToken}` }
    });
    assert.equal(strangerAttempt.status, 403);

    // 4. Owner Google ID Token succeeds and maps to google_100200300
    const ownerHeaders = { authorization: `Bearer ${ownerToken}`, "content-type": "application/json" };
    const meRes = await app.request("/api/v1/auth/me", { headers: ownerHeaders });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { uid: string; email: string; ownerLocked: boolean };
    assert.equal(meJson.uid, "google_100200300");
    assert.equal(meJson.email, "owner@gmail.com");
    assert.equal(meJson.ownerLocked, true);

    // 5. Save real LLM API key into server-side AES-256-GCM Vault -> response NEVER contains plaintext key
    const saveVault = await app.request("/api/v1/vault/profiles", {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({
        id: "main_deepseek",
        name: "DeepSeek Cloud",
        provider: "openai",
        baseUrl: upstream.url,
        model: "deepseek-chat",
        apiKey: "sk-vault-secret-9988"
      })
    });
    assert.equal(saveVault.status, 200);
    const saveVaultText = await saveVault.text();
    assert.ok(!saveVaultText.includes("sk-vault-secret-9988"), "plaintext API key must never be echoed back");
    const saveVaultJson = JSON.parse(saveVaultText) as { profile: { id: string; keyMask: string; hasKey: boolean } };
    assert.equal(saveVaultJson.profile.id, "main_deepseek");
    assert.equal(saveVaultJson.profile.keyMask, "sk-••••9988");
    assert.equal(saveVaultJson.profile.hasKey, true);

    // 6. Call LLM chat & models using ONLY profileId (zero API key on client!) -> backend decrypts & injects upstream Bearer key
    const modelsRes = await app.request("/api/v1/llm/models", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({ profileId: "main_deepseek" })
    });
    assert.equal(modelsRes.status, 200);
    const modelsJson = (await modelsRes.json()) as { models: string[] };
    assert.deepEqual(modelsJson.models, ["deepseek-chat", "deepseek-reasoner"]);
    assert.equal(upstream.lastAuthHeader(), "Bearer sk-vault-secret-9988");

    const sseRes = await app.request("/api/v1/llm/chat", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        profileId: "main_deepseek",
        stream: true,
        messages: [{ role: "user", content: "hi" }]
      })
    });
    assert.equal(sseRes.status, 200);
    assert.ok((await sseRes.text()).includes("Hello "));
    assert.equal(upstream.lastAuthHeader(), "Bearer sk-vault-secret-9988");

    // 7. Edit profile metadata without re-sending apiKey -> preserves existing encrypted key
    const editRes = await app.request("/api/v1/vault/profiles", {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({
        id: "main_deepseek",
        name: "DeepSeek Renamed",
        provider: "openai",
        baseUrl: upstream.url,
        model: "deepseek-reasoner"
      })
    });
    assert.equal(editRes.status, 200);
    const pingRes = await app.request("/api/v1/llm/ping", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({ profileId: "main_deepseek" })
    });
    assert.equal(pingRes.status, 200);
    assert.equal(upstream.lastAuthHeader(), "Bearer sk-vault-secret-9988");
  });

  it("handles space-token sync, ETag 304, merge, delta sync, RSS proxy & static caching when not email-locked", async () => {
    const upstream = await createMockUpstream();
    cleanups.push(upstream.close);

    const tmpStatic = await fs.mkdtemp(path.join(os.tmpdir(), "talk-static-"));
    cleanups.push(() => fs.rm(tmpStatic, { recursive: true, force: true }));
    await fs.writeFile(path.join(tmpStatic, "index.html"), "<!doctype html><html><body>talk.</body></html>");
    await fs.mkdir(path.join(tmpStatic, "js"), { recursive: true });
    await fs.writeFile(path.join(tmpStatic, "js", "app.js"), "console.log('ok');");

    const config = loadConfig({
      STORAGE_BACKEND: "memory",
      STATIC_DIR: tmpStatic,
      ALLOW_PRIVATE_UPSTREAM: "true",
      RATE_LIMIT_PER_MINUTE: "500"
    });
    const repo = new LocalRepository("memory");
    const app = createTalkCloudApp({ config, repo });

    const health = await app.request("/healthz");
    assert.equal(health.status, 200);
    const authHeadersA = { authorization: "Bearer space-alpha-token-1234", "content-type": "application/json" };
    const authHeadersB = { authorization: "Bearer space-beta-token-5678", "content-type": "application/json" };

    const putRes = await app.request("/api/v1/sync/snapshot", {
      method: "PUT",
      headers: authHeadersA,
      body: JSON.stringify({
        deviceName: "Pixel 9",
        snapshot: {
          version: 1,
          wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "resilient", updatedAt: 100 }] }] }
        }
      })
    });
    assert.equal(putRes.status, 200);
    const putJson = (await putRes.json()) as { rev: number; etag: string };

    const get304 = await app.request("/api/v1/sync/snapshot", {
      headers: { ...authHeadersA, "if-none-match": putJson.etag }
    });
    assert.equal(get304.status, 304);

    const getB = await app.request("/api/v1/sync/snapshot", { headers: authHeadersB });
    const getBJson = (await getB.json()) as { snapshot: unknown };
    assert.equal(getBJson.snapshot, null);

    const mergeRes = await app.request("/api/v1/sync/merge", {
      method: "POST",
      headers: authHeadersA,
      body: JSON.stringify({
        deviceName: "Web Desktop",
        snapshot: {
          version: 1,
          wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "luminous", updatedAt: 200 }] }] }
        }
      })
    });
    const mergeJson = (await mergeRes.json()) as { stats: { totalWords: number } };
    assert.equal(mergeJson.stats.totalWords, 2);

    const pushWords = await app.request("/api/v1/sync/words", {
      method: "POST",
      headers: authHeadersA,
      body: JSON.stringify({ words: [{ key: "serendipity", data: { word: "serendipity", translation: "机缘巧合" } }] })
    });
    assert.equal(pushWords.status, 200);
    const delta = await app.request("/api/v1/sync/delta?sinceRev=1", { headers: authHeadersA });
    const deltaJson = (await delta.json()) as { items: Array<{ key: string }> };
    assert.equal(deltaJson.items.length, 1);

    const rss1 = await app.request(`/api/v1/rss/fetch?format=json&url=${encodeURIComponent(`${upstream.url}/feed.xml`)}`);
    assert.equal(rss1.status, 200);
    assert.equal(rss1.headers.get("x-talk-cache"), "MISS");
    const rss2 = await app.request(`/api/v1/rss/fetch?format=json&url=${encodeURIComponent(`${upstream.url}/feed.xml`)}`);
    assert.equal(rss2.headers.get("x-talk-cache"), "HIT");

    const artRes = await app.request(`/api/v1/rss/article?url=${encodeURIComponent(`${upstream.url}/article`)}`);
    const artJson = (await artRes.json()) as { article: { text: string } };
    assert.ok(artJson.article.text.includes("Deep reading trains attention"));
    assert.ok(!artJson.article.text.includes("Copyright"));

    const indexRes = await app.request("/");
    assert.equal(indexRes.status, 200);
    assert.equal(indexRes.headers.get("cache-control"), "no-cache, must-revalidate");
    const jsRes = await app.request("/js/app.js?v=409");
    assert.equal(jsRes.headers.get("cache-control"), "public, max-age=31536000, immutable");
  });
});
