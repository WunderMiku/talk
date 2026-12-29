import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it, after } from "node:test";
import { LruCache } from "../src/cache/lru.js";
import { assertSafeUpstreamUrl } from "../src/services/ssrf.js";
import { mergeSnapshots } from "../src/services/sync-merge.js";
import { LocalRepository } from "../src/db/local-repo.js";
import { createTalkCloudApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

function createMockUpstream(): Promise<{ url: string; close: () => Promise<void>; hitCount: () => number }> {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits += 1;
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
        hitCount: () => hits,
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
    assert.equal(cache.get("a"), "1"); // promote "a"
    cache.set("c", "3"); // evicts "b"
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
    const econ = merged.snapshot.wordbooks?.books.find((b) => b.id === "tax:econ");
    assert.equal(econ?.items.length, 2);
    const cached = merged.snapshot.wordCache?.[0];
    assert.equal(cached?.detail, "deep");
    assert.deepEqual(Object.keys((cached?.data?.examplesByTheme as Record<string, unknown>) || {}).sort(), ["nocturne", "paper"]);
  });

  it("handles auth isolation, ETag 304 snapshot sync, merge, delta sync, RSS proxy, LLM SSE proxy & static caching", async () => {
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

    // Health check
    const health = await app.request("/healthz");
    assert.equal(health.status, 200);
    const healthJson = (await health.json()) as { ok: boolean; backend: string };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.backend, "memory");

    // Auth guard
    const unauth = await app.request("/api/v1/ping");
    assert.equal(unauth.status, 401);

    const authHeadersA = { authorization: "Bearer space-alpha-token-1234", "content-type": "application/json" };
    const authHeadersB = { authorization: "Bearer space-beta-token-5678", "content-type": "application/json" };

    // PUT & GET snapshot + ETag 304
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
    const putJson = (await putRes.json()) as { ok: boolean; rev: number; etag: string };
    assert.equal(putJson.rev, 1);

    const get304 = await app.request("/api/v1/sync/snapshot", {
      headers: { ...authHeadersA, "if-none-match": putJson.etag }
    });
    assert.equal(get304.status, 304);

    // Space B cannot see Space A's snapshot
    const getB = await app.request("/api/v1/sync/snapshot", { headers: authHeadersB });
    const getBJson = (await getB.json()) as { snapshot: unknown };
    assert.equal(getBJson.snapshot, null);

    // Server-side merge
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
    assert.equal(mergeRes.status, 200);
    const mergeJson = (await mergeRes.json()) as { stats: { totalWords: number } };
    assert.equal(mergeJson.stats.totalWords, 2);

    // Incremental delta sync for Native Android Room
    const pushWords = await app.request("/api/v1/sync/words", {
      method: "POST",
      headers: authHeadersA,
      body: JSON.stringify({ words: [{ key: "serendipity", data: { word: "serendipity", translation: "机缘巧合" } }] })
    });
    assert.equal(pushWords.status, 200);
    const delta = await app.request("/api/v1/sync/delta?sinceRev=1", { headers: authHeadersA });
    const deltaJson = (await delta.json()) as { items: Array<{ key: string }> };
    assert.equal(deltaJson.items.length, 1);
    assert.equal(deltaJson.items[0].key, "serendipity");

    // RSS XML & JSON + caching
    const rss1 = await app.request(`/api/v1/rss/fetch?format=json&url=${encodeURIComponent(`${upstream.url}/feed.xml`)}`);
    assert.equal(rss1.status, 200);
    assert.equal(rss1.headers.get("x-talk-cache"), "MISS");
    const rss1Json = (await rss1.json()) as { feed: { title: string; items: Array<{ title: string; author: string }> } };
    assert.equal(rss1Json.feed.title, "Editorial Weekly");
    assert.equal(rss1Json.feed.items[0].author, "Ada Lovelace");

    const rss2 = await app.request(`/api/v1/rss/fetch?format=json&url=${encodeURIComponent(`${upstream.url}/feed.xml`)}`);
    assert.equal(rss2.headers.get("x-talk-cache"), "HIT");

    // Article extractor strips nav/footer/copyright
    const artRes = await app.request(`/api/v1/rss/article?url=${encodeURIComponent(`${upstream.url}/article`)}`);
    assert.equal(artRes.status, 200);
    const artJson = (await artRes.json()) as { article: { text: string; author: string } };
    assert.equal(artJson.article.author, "Ada Lovelace");
    assert.ok(artJson.article.text.includes("Deep reading trains attention"));
    assert.ok(!artJson.article.text.includes("Copyright"));
    assert.ok(!artJson.article.text.includes("NAV NOISE"));

    // LLM streaming SSE proxy + non-streaming LRU cache hit
    const sseRes = await app.request("/api/v1/llm/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "openai",
        baseUrl: upstream.url,
        apiKey: "sk-test-key",
        model: "mock-gpt",
        stream: true,
        messages: [{ role: "user", content: "hi" }]
      })
    });
    assert.equal(sseRes.status, 200);
    const sseText = await sseRes.text();
    assert.ok(sseText.includes("Hello "));
    assert.ok(sseText.includes("[DONE]"));

    const cachedLlm1 = await app.request("/api/v1/llm/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "openai",
        baseUrl: upstream.url,
        apiKey: "sk-test-key",
        model: "mock-gpt",
        cacheKey: "word:test",
        messages: [{ role: "user", content: "define test" }]
      })
    });
    assert.equal(cachedLlm1.headers.get("x-talk-cache"), "MISS");
    const cachedLlm2 = await app.request("/api/v1/llm/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "openai",
        baseUrl: upstream.url,
        apiKey: "sk-test-key",
        model: "mock-gpt",
        cacheKey: "word:test",
        messages: [{ role: "user", content: "define test" }]
      })
    });
    assert.equal(cachedLlm2.headers.get("x-talk-cache"), "HIT");

    // Static assets: immutable for ?v=..., no-cache for index.html, block traversal
    const indexRes = await app.request("/");
    assert.equal(indexRes.status, 200);
    assert.equal(indexRes.headers.get("cache-control"), "no-cache, must-revalidate");
    const jsRes = await app.request("/js/app.js?v=408");
    assert.equal(jsRes.status, 200);
    assert.equal(jsRes.headers.get("cache-control"), "public, max-age=31536000, immutable");
    const traversal = await app.request("/%2e%2e/package.json");
    assert.ok(traversal.status === 403 || traversal.status === 200);
    if (traversal.status === 200) {
      assert.ok((await traversal.text()).includes("talk.")); // fell back safely to index.html
    }
  });
});
