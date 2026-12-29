import { suite } from "../lib/harness.mjs";
import {
  mergeWordbooks,
  mergeWordCaches,
  mergeSentenceCaches,
  mergeReaderData,
  mergeDocExtras,
  computeSyncPlan,
  buildGdriveAuthUrl,
  buildApkReturnIntentUrl,
  buildApkReturnSchemeUrl,
  parseGdriveOAuthUrl,
  APK_OAUTH_BRIDGE_URL,
  buildLocalSyncBundle,
  parseLocalSyncBundle,
  cloudSyncBadgeState,
  normalizeCloudSyncConfig,
  effectiveGdriveClientId,
  BUILTIN_GDRIVE_CLIENT_ID
} from "../../js/storage/cloud-sync.js";

suite("cloud sync · merge, hydration & dry-run planner (unit)", { timeout: 10_000 }, (s) => {
  s.test("mergeWordbooks aligns canonical taxonomy books, prefers categorized shelf over dense-stacks, and respects newer deletions", async (_state, t) => {
    const local = {
      version: 1,
      books: [
        { id: "dense-stacks", name: "密集书库", system: true, items: [
          { term: "subsidy", addedAt: 1000, updatedAt: 1000 },
          { term: "ephemeral", addedAt: 1000, updatedAt: 1000 },
          { term: "deleted_old", addedAt: 500, updatedAt: 500 }
        ] },
        { id: "tax:mind-emotion", name: "心智与情绪", taxonomy: true, items: [
          { term: "solace", addedAt: 2000, updatedAt: 2000 }
        ] }
      ],
      deletedTerms: {}
    };
    const remote = {
      version: 1,
      books: [
        { id: "dense-stacks", name: "密集书库", system: true, items: [
          { term: "luminous", addedAt: 1500, updatedAt: 1500 }
        ] },
        { id: "tax:econ-work", name: "Business, Economy & Work", taxonomy: true, items: [
          { term: "subsidy", addedAt: 1000, updatedAt: 1200 },
          { term: "tariff", addedAt: 1800, updatedAt: 1800 }
        ] }
      ],
      deletedTerms: { deleted_old: 900 }
    };

    const res = mergeWordbooks(local, remote, { mode: "merge" });
    t.expect(res.stats.totalWords).toBe(5);
    t.expect(res.stats.wordsAdded).toBe(2); // luminous + tariff
    t.expect(res.stats.wordsRemoved).toBe(1); // deleted_old tombstoned after 500
    t.expect(res.stats.reclassified).toBe(1); // subsidy promoted from dense-stacks -> tax:econ-work

    const econBook = res.store.books.find((b) => b.id === "tax:econ-work");
    t.expect(Boolean(econBook)).toBe(true);
    t.expect(econBook.items.map((i) => i.term).sort()).toEqual(["subsidy", "tariff"]);
  });

  s.test("mergeWordCaches hydrates uncached wordbook terms, upgrades fast->deep, and unions examplesByTheme", async (_state, t) => {
    const localCaches = [
      {
        key: "serendipity",
        at: 1000,
        detail: "fast",
        schema: 2,
        data: {
          word: "serendipity",
          short: "happy chance",
          examplesByTheme: { paper: [{ en: "Paper example", zh: "纸张例句" }] }
        }
      },
      {
        key: "localonly",
        at: 1100,
        detail: "standard",
        schema: 2,
        data: { word: "localonly", short: "only on device A" }
      }
    ];
    const remoteCaches = [
      {
        key: "serendipity",
        at: 900,
        detail: "deep",
        schema: 2,
        data: {
          word: "serendipity",
          short: "fortunate accidental discovery",
          origin: { story: "Walpole 1754" },
          examplesByTheme: { constructivist: [{ en: "Bold example", zh: "构筑例句" }] }
        }
      },
      {
        key: "ephemeral",
        at: 1200,
        detail: "standard",
        schema: 2,
        data: { word: "ephemeral", short: "lasting a very short time" }
      }
    ];

    // Local wordbook already has "ephemeral" (uncached locally) and "localonly" (uncached remotely).
    const res = mergeWordCaches(localCaches, remoteCaches, ["serendipity", "ephemeral", "localonly"], { mode: "merge" });
    t.expect(res.stats.totalCaches).toBe(3);
    t.expect(res.stats.cachesAdded).toBe(1); // ephemeral
    t.expect(res.stats.hydratedLocalTerms).toBe(1); // ephemeral filled!
    t.expect(res.stats.hydratedRemoteTerms).toBe(1); // localonly fills remote!
    t.expect(res.stats.cachesUpgraded).toBe(1); // serendipity upgraded fast -> deep
    t.expect(res.stats.themeExamplesMerged).toBe(1); // paper theme example merged onto deep winner

    const seren = res.records.find((r) => r.key === "serendipity");
    t.expect(seren.detail).toBe("deep");
    t.expect(Object.keys(seren.data.examplesByTheme).sort()).toEqual(["constructivist", "paper"]);
  });

  s.test("mergeReaderData fills missing blocks across devices and computeSyncPlan flags destructive overwrite", async (_state, t) => {
    const localReader = {
      docs: [{ docHash: "d1", title: "Essay A", updatedAt: 100 }],
      blocks: [{ cacheKey: "d1:b1", docHash: "d1", data: { notes: [] }, updatedAt: 100 }]
    };
    const remoteReader = {
      docs: [
        { docHash: "d1", title: "Essay A", overview: { summary: "Full" }, updatedAt: 200 },
        { docHash: "d2", title: "Essay B", updatedAt: 300 }
      ],
      blocks: [{ cacheKey: "d1:b2", docHash: "d1", data: { notes: [] }, updatedAt: 200 }]
    };

    const mergedRd = mergeReaderData(localReader, remoteReader, { mode: "merge" });
    t.expect(mergedRd.stats.totalDocs).toBe(2);
    t.expect(mergedRd.stats.totalBlocks).toBe(2);
    t.expect(mergedRd.stats.docsAdded).toBe(1);
    t.expect(mergedRd.stats.blocksAdded).toBe(1);

    const overwritePull = computeSyncPlan({
      direction: "pull",
      mode: "overwrite",
      includeReader: false,
      local: {
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "onlylocal" }] }] },
        wordCache: [{ key: "onlylocal", at: 100, detail: "standard", schema: 2, data: { word: "onlylocal" } }],
        reader: localReader
      },
      remote: {
        meta: { exportedAt: "2026-12-02T00:00:00Z", deviceName: "Phone", wordCount: 1, cacheCount: 0 },
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "onlyremote" }] }] },
        wordCache: [],
        reader: remoteReader
      }
    });
    t.expect(overwritePull.summary.isDestructive).toBe(true);
    t.expect(overwritePull.summary.wordbooks.wordsRemoved).toBe(1);
    t.expect(overwritePull.summary.wordCache.cachesRemoved).toBe(1);
    t.expect(overwritePull.includeReader).toBe(false);

    const authUrl = buildGdriveAuthUrl("123.apps.googleusercontent.com", "https://example.com/talk/");
    t.expect(authUrl).toContain("drive.appdata");
    t.expect(authUrl).toContain("state=talk-gdrive-sync");

    const bundle = buildLocalSyncBundle({
      local: {
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "solace" }] }] },
        wordCache: [{ key: "solace", at: 100, detail: "deep", schema: 2, data: { word: "solace" } }],
        reader: localReader
      },
      includeReader: true,
      deviceName: "Phone"
    });
    const parsedBundle = parseLocalSyncBundle(JSON.stringify(bundle));
    t.expect(parsedBundle.wordCache.length).toBe(1);
    t.expect(parsedBundle.reader.docs.length).toBe(1);

    // Corner cloud indicator states: hidden when unconfigured, green when fresh, grey when Google token expired.
    t.expect(cloudSyncBadgeState({ provider: "github", githubToken: "" }).visible).toBe(false);
    t.expect(cloudSyncBadgeState({ provider: "github", githubToken: "ghp_123" }).status).toBe("active");
    t.expect(cloudSyncBadgeState({ provider: "gdrive", gdriveAccessToken: "ya29.ok", gdriveTokenExpiresAt: 500_000 }, 100_000).status).toBe("active");
    t.expect(cloudSyncBadgeState({ provider: "gdrive", gdriveAccessToken: "ya29.old", gdriveTokenExpiresAt: 100_000, gdriveAuthorized: true }, 200_000).status).toBe("expired");

    // Stale non-Client-ID values (e.g. a numeric project ID) auto-clear and fall back to BUILTIN_GDRIVE_CLIENT_ID.
    const cleaned = normalizeCloudSyncConfig({ provider: "gdrive", gdriveClientId: "108625181652197546034" });
    t.expect(cleaned.gdriveClientId).toBe("");
    t.expect(effectiveGdriveClientId(cleaned)).toBe(BUILTIN_GDRIVE_CLIENT_ID);

    // APK OAuth bridge: uses hosted HTTPS bridge redirect_uri + whitelisted package intent URI.
    const apkAuthUrl = buildGdriveAuthUrl("123.apps.googleusercontent.com", "", { nativeApk: true, appScheme: "app.wundermiku.talk.neo" });
    t.expect(apkAuthUrl).toContain(encodeURIComponent(APK_OAUTH_BRIDGE_URL));
    t.expect(apkAuthUrl).toContain(encodeURIComponent("talk-gdrive-sync-apk:app.wundermiku.talk.neo"));

    const intentUrl = buildApkReturnIntentUrl({ scheme: "app.wundermiku.talk.neo", accessToken: "ya29.apk", expiresIn: 3600 });
    t.expect(intentUrl).toContain("intent://oauth-callback?");
    t.expect(intentUrl).toContain("#Intent;scheme=app.wundermiku.talk.neo;package=app.wundermiku.talk.neo;end");

    // Reject arbitrary schemes to prevent open-redirect abuse.
    const safeIntent = buildApkReturnIntentUrl({ scheme: "evil.app", accessToken: "ya29.apk" });
    t.expect(safeIntent).toContain("package=app.wundermiku.talk;end");

    const parsedApkReturn = parseGdriveOAuthUrl(buildApkReturnSchemeUrl({ scheme: "app.wundermiku.talk", accessToken: "ya29.back", expiresIn: 1800 }), 1000);
    t.expect(parsedApkReturn.accessToken).toBe("ya29.back");
    t.expect(parsedApkReturn.expiresAt).toBe(1000 + 1800 * 1000);
    t.expect(parsedApkReturn.isApkState).toBe(true);

    // Legacy ::pure-en and zh word caches consolidate into one canonical bilingual key during sync.
    const consolidated = mergeWordCaches(
      [{ key: "solace", at: 100, detail: "standard", schema: 2, data: { word: "solace", translation: "慰藉", note: "中文提示", short: "Comfort in sorrow." } }],
      [{ key: "solace::pure-en", at: 200, detail: "standard", schema: 2, data: { word: "solace", short: "Comfort in sorrow.", note: "English usage note." } }],
      ["solace"]
    );
    t.expect(consolidated.records.length).toBe(1);
    t.expect(consolidated.records[0].key).toBe("solace");
    t.expect(consolidated.records[0].data.note).toBe("中文提示");
    t.expect(consolidated.records[0].data.noteEn).toBe("English usage note.");
  });

  s.test("mergeSentenceCaches & computeSyncPlan sync sentence-vault and bilingual sentence caches across devices", async (_state, t) => {
    const localSent = [
      {
        key: "sent-hash-1",
        schema: 2,
        savedAt: 100,
        level: "gaokao",
        detail: "standard",
        data: {
          text: "Empty talk would lead a country astray.",
          translation: "空谈误国。",
          summary: "光说不干会误国。",
          segments: [{ text: "Empty talk", role: "theme", gloss: "空谈" }]
        }
      }
    ];
    const remoteSent = [
      {
        key: "sent-hash-1",
        schema: 2,
        savedAt: 200,
        level: "gaokao",
        detail: "deep",
        data: {
          text: "Empty talk would lead a country astray.",
          summaryEn: "Idle talk harms a nation.",
          segments: [
            { text: "Empty talk", role: "theme", glossEn: "idle talk" },
            { text: " would lead a country astray.", role: "focus", glossEn: "misleads a nation" }
          ]
        }
      },
      {
        key: "sent-hash-2",
        schema: 2,
        savedAt: 180,
        level: "gaokao",
        detail: "standard",
        data: { text: "Hope is not a prediction.", translation: "希望不是预言。" }
      }
    ];

    const merged = mergeSentenceCaches(localSent, remoteSent, { mode: "merge" });
    t.expect(merged.records.length).toBe(2);
    t.expect(merged.stats.sentencesAdded).toBe(1);
    const s1 = merged.records.find((r) => r.key === "sent-hash-1");
    t.expect(s1.detail).toBe("deep");
    t.expect(s1.data.translation).toBe("空谈误国。");
    t.expect(s1.data.summaryEn).toBe("Idle talk harms a nation.");

    // computeSyncPlan routes legacy sentence: entries into sentence-vault and round-trips sentenceCache in bundles.
    const plan = computeSyncPlan({
      direction: "pull",
      mode: "merge",
      local: {
        wordbooks: { version: 1, books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "sentence:Empty talk would lead a country astray." }] }] },
        wordCache: [],
        sentenceCache: localSent
      },
      remote: {
        wordbooks: { version: 1, books: [{ id: "sentence-vault", name: "句本", system: true, kind: "sentences", items: [{ term: "sentence:Hope is not a prediction." }] }] },
        wordCache: [],
        sentenceCache: remoteSent,
        meta: { exportedAt: new Date().toISOString() }
      }
    });
    const sentBook = plan.nextSnapshot.wordbooks.books.find((b) => b.id === "sentence-vault");
    t.expect(sentBook?.items.length).toBe(2);
    t.expect(plan.nextSnapshot.sentenceCache.length).toBe(2);
    t.expect(plan.nextSnapshot.meta.sentenceCacheCount).toBe(2);

    const bundle = buildLocalSyncBundle({ local: { wordbooks: plan.nextSnapshot.wordbooks, wordCache: [], sentenceCache: remoteSent } });
    const parsed = parseLocalSyncBundle(JSON.stringify(bundle));
    t.expect(parsed.sentenceCache.length).toBe(2);
  });
  s.test("mergeReaderData unions per-document highlights by id (tombstones win) and keeps the latest reading position", async (_state, t) => {
    const local = { docs: [{ docHash: "d1", updatedAt: 300, marks: [{ id: "a", q: "x", at: 10 }, { id: "b", q: "y", at: 20 }], readPos: { b: 1, o: 0.2, at: 50 } }], blocks: [] };
    const remote = { docs: [{ docHash: "d1", updatedAt: 100, marks: [{ id: "a", q: "x", at: 30, del: true }, { id: "c", q: "z", at: 5 }], readPos: { b: 2, o: 0.5, at: 90 } }], blocks: [] };
    const merged = mergeReaderData(local, remote, { mode: "merge" }).reader.docs[0];
    t.expect(merged.updatedAt).toBe(300);
    t.expect(merged.marks.length).toBe(3);
    t.expect(merged.marks.find((m) => m.id === "a").del).toBe(true);
    t.expect(merged.marks.find((m) => m.id === "c").q).toBe("z");
    t.expect(merged.readPos.b).toBe(2);
    t.expect(mergeDocExtras({ docHash: "d" }, {}, {}).marks).toBe(undefined);
  });

  s.test("Talk Cloud (Cloudflare Workers + D1) sync provider normalizes config, shows badge, and supports ETag 304 pull/push", async (_state, t) => {
    const mod = await import("../../js/storage/cloud-sync.js");
    const cfg = mod.normalizeCloudSyncConfig({
      provider: "cloudrun",
      cloudRunUrl: "https://talk-cloud.example.run.app///",
      cloudRunToken: "space-secret-token-99",
      cloudRunEtag: 'W/"abc123"'
    });
    t.expect(cfg.provider).toBe("cloudrun");
    t.expect(cfg.cloudRunUrl).toBe("https://talk-cloud.example.run.app");
    t.expect(mod.isCloudSyncConfigured(cfg)).toBe(true);
    t.expect(mod.cloudSyncBadgeState(cfg)).toEqual({
      visible: true,
      status: "active",
      provider: "cloudrun",
      label: "云同步在线 · Talk Cloud"
    });

    const prevFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url: String(url), method: init.method || "GET", headers: init.headers || {} });
      if (String(url).endsWith("/api/v1/ping")) {
        return new Response(JSON.stringify({ ok: true, backend: "d1", rev: 2, etag: 'W/"r2"', updatedAt: 123 }), { status: 200 });
      }
      if (init.method === "PUT") {
        return new Response(JSON.stringify({ ok: true, rev: 3, etag: 'W/"r3"', updatedAt: 456 }), { status: 200 });
      }
      if (init.headers?.["If-None-Match"] === 'W/"abc123"') {
        return new Response(null, { status: 304, headers: { etag: 'W/"abc123"' } });
      }
      return new Response(JSON.stringify({ ok: true, rev: 3, etag: 'W/"r3"', snapshot: { version: 1 } }), { status: 200 });
    };
    try {
      const ping = await mod.testCloudConnection(cfg);
      t.expect(ping.account).toContain("Talk Cloud");
      const pull304 = await mod.pullCloudSnapshot(cfg);
      t.expect(pull304.notModified).toBe(true);
      const pushed = await mod.pushCloudSnapshot(cfg, { version: 1 });
      t.expect(pushed.rev).toBe(3);
      t.expect(calls[1].headers["If-None-Match"]).toBe('W/"abc123"');
      t.expect(calls[2].headers.authorization).toBe("Bearer space-secret-token-99");
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  s.test("Talk Cloud 90-day session keeps Google Drive badge active across 1h expiry and silently renews access_token", async (_state, t) => {
    const mod = await import("../../js/storage/cloud-sync.js");
    const futureExp = Date.now() + 80 * 24 * 60 * 60 * 1000;
    const parsed = mod.parseTalkCloudAuthUrl(
      `https://wundermiku.github.io/talk/#talk_session=tks_abcdef0123456789abcdef0123456789&talk_expires_at=${futureExp}&talk_email=owner%40gmail.com&talk_drive=1&talk_access_token=ya29.init&talk_access_expires_in=3599&talk_cloud_url=https%3A%2F%2Ftalk-cloud.example.workers.dev`
    );
    t.expect(parsed.sessionToken).toBe("tks_abcdef0123456789abcdef0123456789");
    t.expect(parsed.email).toBe("owner@gmail.com");
    t.expect(parsed.hasDriveRefresh).toBe(true);
    t.expect(parsed.accessToken).toBe("ya29.init");
    t.expect(parsed.cloudRunUrl).toBe("https://talk-cloud.example.workers.dev");

    // Simulate expired 1h gdriveAccessToken while 90-day Talk Cloud session + Drive refresh are active
    const cfg = mod.normalizeCloudSyncConfig({
      provider: "gdrive",
      gdriveAccessToken: "ya29.expired",
      gdriveTokenExpiresAt: Date.now() - 3600_000,
      gdriveAuthorized: true,
      cloudRunUrl: parsed.cloudRunUrl,
      cloudRunSessionToken: parsed.sessionToken,
      cloudRunSessionExpiresAt: parsed.expiresAt,
      cloudRunHasDriveRefresh: true,
      cloudRunGoogleEmail: parsed.email
    });
    t.expect(mod.isGdriveTokenFresh(cfg)).toBe(false);
    t.expect(mod.hasTalkCloudDriveRefresh(cfg)).toBe(true);
    t.expect(mod.cloudSyncBadgeState(cfg)).toEqual({
      visible: true,
      status: "active",
      provider: "gdrive",
      label: "云同步在线 · Google Drive（自动续期）"
    });

    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).endsWith("/api/v1/auth/gdrive-token")) {
        t.expect(init.headers?.authorization).toBe(`Bearer ${parsed.sessionToken}`);
        return new Response(
          JSON.stringify({ ok: true, accessToken: "ya29.fresh-from-worker", expiresIn: 3599, expiresAt: Date.now() + 3500_000 }),
          { status: 200 }
        );
      }
      if (String(url).endsWith("/api/v1/auth/session")) {
        return new Response(
          JSON.stringify({ ok: true, sessionToken: "tks_exchanged_90d_token_0123456789", expiresAt: futureExp, email: "owner@gmail.com", hasDriveRefresh: true }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 404 });
    };
    try {
      const renewed = await mod.renewGdriveTokenViaTalkCloud(cfg);
      t.expect(renewed.accessToken).toBe("ya29.fresh-from-worker");
      const exchanged = await mod.cloudRunExchangeIdTokenForSession(cfg, "fake.jwt.token");
      t.expect(exchanged.sessionToken).toBe("tks_exchanged_90d_token_0123456789");
      t.expect(exchanged.hasDriveRefresh).toBe(true);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });
});
