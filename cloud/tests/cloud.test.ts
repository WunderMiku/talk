import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it, after } from "node:test";
import { LruCache } from "../src/cache/lru.js";
import { assertSafeUpstreamUrl } from "../src/services/ssrf.js";
import { mergeSnapshots } from "../src/services/sync-merge.js";
import { decryptSecret, encryptSecret, maskApiKey } from "../src/services/vault-crypto.js";
import type { GoogleJwk } from "../src/services/google-auth.js";
import { D1Repository, type D1DatabaseLike, type D1PreparedStatementLike, type D1ResultLike } from "../src/db/d1-repo.js";
import { LocalRepository } from "../src/db/local-repo.js";
import { createTalkCloudApp } from "../src/app.js";
import { createNodeStaticFallback } from "../src/node-static.js";
import { loadConfig } from "../src/config.js";
import workerEntry from "../src/worker.js";

function createSqliteD1Adapter(sqlite: DatabaseSync): D1DatabaseLike {
  const makeStmt = (sql: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind(...values: unknown[]) {
      return makeStmt(sql, values);
    },
    async first<T = Record<string, unknown>>() {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...(bound as never[])) as T | undefined;
      return row ?? null;
    },
    async all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>> {
      const stmt = sqlite.prepare(sql);
      const results = stmt.all(...(bound as never[])) as T[];
      return { success: true, results, meta: { changes: 0 } };
    },
    async run(): Promise<D1ResultLike> {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...(bound as never[]));
      return { success: true, meta: { changes: Number(info.changes) || 0 } };
    }
  });

  return {
    prepare: (query: string) => makeStmt(query),
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]): Promise<Array<D1ResultLike<T>>> {
      sqlite.exec("BEGIN");
      try {
        const out: Array<D1ResultLike<T>> = [];
        for (const s of statements) {
          out.push((await s.run()) as D1ResultLike<T>);
        }
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    }
  };
}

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

  it("SSRF validator blocks private networks, localhost, IPv6 loopback/mapped, and metadata IP", () => {
    assert.throws(() => assertSafeUpstreamUrl("http://169.254.169.254/computeMetadata/v1/"));
    assert.throws(() => assertSafeUpstreamUrl("http://127.0.0.1:8080/healthz"));
    assert.throws(() => assertSafeUpstreamUrl("http://[::1]:8080/"));
    assert.throws(() => assertSafeUpstreamUrl("http://[::ffff:127.0.0.1]/"));
    assert.throws(() => assertSafeUpstreamUrl("http://[::ffff:7f00:1]/"));
    assert.throws(() => assertSafeUpstreamUrl("http://localhost:3000/"));
    assert.throws(() => assertSafeUpstreamUrl("http://10.0.0.5/internal"));
    assert.throws(() => assertSafeUpstreamUrl("http://metadata.google.internal/"));
    assert.throws(() => assertSafeUpstreamUrl("file:///etc/passwd"));
    assert.equal(assertSafeUpstreamUrl("https://feeds.bbci.co.uk/news/world/rss.xml").hostname, "feeds.bbci.co.uk");
  });

  it("AES-256-GCM Web Crypto vault binds secrets to uid AAD and masks keys safely", async () => {
    const master = "test-master-secret-key-32bytes-min";
    const ct = await encryptSecret("sk-live-super-secret-4f9a", "google_owner_1", master, "production");
    assert.ok(ct.startsWith("enc:v1:"));
    assert.ok(!ct.includes("sk-live"));
    assert.equal(await decryptSecret(ct, "google_owner_1", master, "production"), "sk-live-super-secret-4f9a");
    // Cross-user decryption MUST fail because uid is authenticated AAD.
    await assert.rejects(() => decryptSecret(ct, "google_other_2", master, "production"));
    assert.equal(maskApiKey("sk-live-super-secret-4f9a"), "sk-••••4f9a");
    // Missing master key fails closed in production.
    await assert.rejects(() => encryptSecret("sk-abc", "u1", "", "production"));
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
    const app = createTalkCloudApp({ config, repo, staticFallback: createNodeStaticFallback(tmpStatic) });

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

  it("D1Repository (SQLite) chunks snapshots >450KB, cleans stale chunks, indexes delta words & seals Vault keys", async () => {
    const schemaPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../schema.sql");
    const schemaSql = await fs.readFile(schemaPath, "utf8");
    const sqlite = new DatabaseSync(":memory:");
    cleanups.push(async () => sqlite.close());
    sqlite.exec(schemaSql);

    const db = createSqliteD1Adapter(sqlite);
    const repo = new D1Repository(db);
    assert.equal(repo.kind, "d1");

    const uid = "google_d1_owner";
    // Build a wordCache exceeding 450 KB so D1Repository shards across multiple rows.
    const filler = "x".repeat(60 * 1024);
    const bigCache = Array.from({ length: 10 }, (_, i) => ({
      key: `word_${i}`,
      at: 100 + i,
      detail: "deep",
      schema: 2,
      data: { note: filler }
    }));

    const meta1 = await repo.putSnapshot(
      uid,
      {
        version: 1,
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "luminous" }] }] },
        wordCache: bigCache
      },
      "D1 Test Client"
    );
    assert.equal(meta1.rev, 1);

    const chunkRows1 = sqlite.prepare("SELECT chunk_id FROM sync_chunks WHERE uid = ? ORDER BY chunk_id").all(uid) as Array<{ chunk_id: string }>;
    const wordChunkCount1 = chunkRows1.filter((r) => r.chunk_id.startsWith("wordCache_")).length;
    assert.ok(wordChunkCount1 >= 2, `expected multi-chunk sharding, got ${wordChunkCount1}`);

    const pulled1 = await repo.getSnapshot(uid);
    assert.equal(pulled1.snapshot?.wordCache?.length, 10);
    assert.equal(pulled1.etag, meta1.etag);

    // Shrink snapshot -> stale wordCache_* rows must be deleted cleanly.
    const meta2 = await repo.putSnapshot(
      uid,
      {
        version: 1,
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "serendipity" }] }] },
        wordCache: [{ key: "serendipity", data: { short: "机缘巧合" } }]
      },
      "D1 Test Client"
    );
    assert.equal(meta2.rev, 2);
    const chunkRows2 = sqlite.prepare("SELECT chunk_id FROM sync_chunks WHERE uid = ? ORDER BY chunk_id").all(uid) as Array<{ chunk_id: string }>;
    assert.equal(chunkRows2.filter((r) => r.chunk_id.startsWith("wordCache_")).length, 1);

    // Atomic monotonic delta revision reservation + indexed query.
    const w1 = await repo.upsertWords(uid, [
      { key: "alpha", data: { word: "alpha" } },
      { key: "beta", data: { word: "beta" } }
    ]);
    assert.equal(w1.count, 2);
    assert.equal(w1.rev, 4);
    const delta = await repo.getWordsSince(uid, 2, 10);
    assert.deepEqual(
      delta.items.map((x) => [x.key, x.rev]),
      [
        ["alpha", 3],
        ["beta", 4]
      ]
    );

    // Encrypted Vault CRUD in SQLite (no plaintext stored)
    const master = "cf-workers-secret-master-key-2026";
    const encrypted = await encryptSecret("sk-cf-d1-secret-7788", uid, master, "production");
    await repo.upsertVaultProfile(uid, {
      id: "cf_prof",
      name: "Cloudflare Vault",
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com",
      model: "claude-sonnet-4-20250514",
      encryptedApiKey: encrypted,
      keyMask: maskApiKey("sk-cf-d1-secret-7788"),
      enableThinking: true,
      thinkingBudget: 2048,
      updatedAt: Date.now()
    });
    const rawRow = sqlite.prepare("SELECT encrypted_api_key FROM vault_profiles WHERE uid = ? AND id = ?").get(uid, "cf_prof") as { encrypted_api_key: string };
    assert.ok(!rawRow.encrypted_api_key.includes("sk-cf-d1-secret-7788"));
    const fetched = await repo.getVaultProfile(uid, "cf_prof");
    assert.equal(await decryptSecret(fetched!.encryptedApiKey, uid, master, "production"), "sk-cf-d1-secret-7788");
    assert.equal(await repo.deleteVaultProfile(uid, "cf_prof"), true);
    assert.equal(await repo.deleteVaultProfile(uid, "cf_prof"), false);
  });

  it("Cloudflare Worker entrypoint routes /healthz, D1 ETag 304 sync & env.ASSETS with zero node:* imports", async () => {
    const srcRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../src");
    const workerSafeFiles = [
      "app.ts",
      "config.ts",
      "worker.ts",
      "cache/lru.ts",
      "db/repository.ts",
      "db/d1-repo.ts",
      "middleware/auth.ts",
      "services/google-auth.ts",
      "services/llm-proxy.ts",
      "services/rss-proxy.ts",
      "services/ssrf.ts",
      "services/sync-merge.ts",
      "services/vault-crypto.ts"
    ];
    for (const rel of workerSafeFiles) {
      const code = await fs.readFile(path.join(srcRoot, rel), "utf8");
      assert.ok(!/from\s+["']node:/.test(code), `${rel} must not import node:* modules`);
      assert.ok(!/\bBuffer\./.test(code), `${rel} must not use Node Buffer global`);
    }

    const schemaSql = await fs.readFile(path.resolve(srcRoot, "../schema.sql"), "utf8");
    const sqlite = new DatabaseSync(":memory:");
    cleanups.push(async () => sqlite.close());
    sqlite.exec(schemaSql);

    const env = {
      DB: createSqliteD1Adapter(sqlite),
      NODE_ENV: "production",
      TALK_VAULT_MASTER_KEY: "workers-secret-key-for-integration-test",
      ALLOW_SPACE_TOKEN_FALLBACK: "true",
      ASSETS: {
        fetch: async () => new Response("<!doctype html><html>talk-cf</html>", { headers: { "content-type": "text/html" } })
      }
    };

    const health = await workerEntry.fetch(new Request("https://talk.workers.dev/healthz"), env);
    assert.equal(health.status, 200);
    const hJson = (await health.json()) as { backend: string; auth: { vaultMasterKeyReady: boolean } };
    assert.equal(hJson.backend, "d1");
    assert.equal(hJson.auth.vaultMasterKeyReady, true);

    const asset = await workerEntry.fetch(new Request("https://talk.workers.dev/"), env);
    assert.equal(asset.status, 200);
    assert.ok((await asset.text()).includes("talk-cf"));

    const headers = { authorization: "Bearer cf-space-token-98765432", "content-type": "application/json" };
    const put = await workerEntry.fetch(
      new Request("https://talk.workers.dev/api/v1/sync/snapshot", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          deviceName: "Worker Client",
          snapshot: {
            version: 1,
            wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "eloquent" }] }] }
          }
        })
      }),
      env
    );
    assert.equal(put.status, 200);
    const { etag } = (await put.json()) as { etag: string };

    const notMod = await workerEntry.fetch(
      new Request("https://talk.workers.dev/api/v1/sync/snapshot", {
        headers: { ...headers, "if-none-match": etag }
      }),
      env
    );
    assert.equal(notMod.status, 304);
  });
});
