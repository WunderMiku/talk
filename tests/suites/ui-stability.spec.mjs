import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

const NOTE = `核心表达可以用 [[absurdity]] 或 [[faint traces of]]，适合书面语境。`;

suite("ui stability · bug & twitch regressions", { timeout: 60_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
    state.env.server.mock.setFallback("*", { content: NOTE });
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
    state.env.server.mock.setFallback("*", { content: NOTE });
  });

  s.afterEach(async (state) => {
    await state.env?.closeContexts?.();
  });

  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("settings 4-tab layout removes legacy fold-mode, toggles controls in-place, and preserves scroll", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");

    const tabIds = await page.evaluate(() =>
      [...document.querySelectorAll('[data-action="settings-tab"]')].map((el) => el.dataset.tab)
    );
    t.expect(tabIds).toEqual(["model", "reading", "appearance", "data"]);

    // Reading tab: sentence-level & detail-level toggle in place; legacy fold-mode is gone.
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector('[data-action="sentence-level"][data-level="cet6"]');
    await page.click('[data-action="sentence-level"][data-level="cet6"]');
    await page.click('[data-action="detail-level"][data-level="deep"]');
    const readingState = await page.evaluate(() => ({
      foldCount: document.querySelectorAll('[data-action="fold-mode"]').length,
      levelActive: document.querySelector('[data-action="sentence-level"].active')?.dataset.level || "",
      detailActive: document.querySelector('[data-action="detail-level"].active')?.dataset.level || ""
    }));
    t.expect(readingState).toEqual({
      foldCount: 0,
      levelActive: "cet6",
      detailActive: "deep"
    });

    // Appearance tab: one-tap theme card + display toggles preserve scroll position.
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.waitForSelector('[data-action="cache-display"][data-display="corner"]');
    const appearanceChips = await page.evaluate(() => ({
      langActive: document.querySelectorAll('[data-action="lang"].active').length,
      genMetaActive: document.querySelectorAll('[data-action="gen-meta"].active').length,
      themeCards: document.querySelectorAll('.theme-grid [data-action="theme"]').length
    }));
    t.expect(appearanceChips.langActive).toBe(1);
    t.expect(appearanceChips.genMetaActive).toBe(1);
    t.expect(appearanceChips.themeCards).toBeGreaterThanOrEqual(6);

    const cacheBtn = page.locator('[data-action="cache-display"][data-display="corner"]');
    await cacheBtn.scrollIntoViewIfNeeded();
    const beforeScroll = await page.evaluate(() => document.querySelector("#sheet-scroll")?.scrollTop || 0);
    t.expect(beforeScroll).toBeGreaterThan(0);
    await cacheBtn.click();
    const afterScroll = await page.evaluate(() => document.querySelector("#sheet-scroll")?.scrollTop || 0);
    t.expect(afterScroll).toBe(beforeScroll);

    // One-tap theme switch updates active card in place without jumping scroll.
    const retroCard = page.locator('.theme-grid [data-action="theme"][data-theme="retro-stub"]');
    await retroCard.scrollIntoViewIfNeeded();
    const beforeThemeScroll = await page.evaluate(() => document.querySelector("#sheet-scroll")?.scrollTop || 0);
    await retroCard.click();
    const afterTheme = await page.evaluate(() => {
      const s = document.querySelector("#sheet-scroll");
      return {
        theme: document.documentElement.dataset.theme,
        activeCard: document.querySelector('.theme-grid [data-action="theme"].is-active')?.dataset.theme || "",
        scrollTop: s?.scrollTop || 0,
        maxScroll: s ? Math.max(0, s.scrollHeight - s.clientHeight) : 0
      };
    });
    t.expect(afterTheme.theme).toBe("retro-stub");
    t.expect(afterTheme.activeCard).toBe("retro-stub");
    t.expect(afterTheme.scrollTop).toBeGreaterThan(0);
    t.expect(Math.abs(afterTheme.scrollTop - beforeThemeScroll)).toBeLessThanOrEqual(24);
    t.expect(page.errors).toEqual([]);
  });

  s.test("settings button and active tab clicks are strictly idempotent across rapid taps and close/reopen races", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.waitForTimeout(120);

    // Switch to reading tab, scroll down, and mark an in-flight setting change.
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector('[data-action="sentence-level"][data-level="ielts"]');
    await page.click('[data-action="sentence-level"][data-level="ielts"]');
    await page.evaluate(() => {
      const scroller = document.querySelector("#sheet-scroll");
      if (scroller) scroller.scrollTop = 120;
      window.__sheetRef = document.querySelector("#overlay-root .sheet");
      window.__settingsRef = document.querySelector("#sheet-scroll .settings-sheet");
    });
    const scrollBefore = await page.evaluate(() => document.querySelector("#sheet-scroll")?.scrollTop || 0);

    // Fire 8 rapid clicks on the settings button and 5 rapid clicks on the active tab.
    await page.evaluate(() => {
      const settingsBtn = document.querySelector('[data-action="settings"]');
      const activeTab = document.querySelector('[data-action="settings-tab"].active');
      for (let i = 0; i < 8; i++) settingsBtn?.click();
      for (let i = 0; i < 5; i++) activeTab?.click();
    });
    await page.waitForTimeout(80);

    const idempotent = await page.evaluate(() => ({
      sheets: document.querySelectorAll("#overlay-root .sheet").length,
      backdrops: document.querySelectorAll("#overlay-root .sheet-backdrop").length,
      sameSheet: document.querySelector("#overlay-root .sheet") === window.__sheetRef,
      sameSettings: document.querySelector("#sheet-scroll .settings-sheet") === window.__settingsRef,
      scrollTop: document.querySelector("#sheet-scroll")?.scrollTop || 0,
      levelActive: document.querySelector('[data-action="sentence-level"].active')?.dataset.level || ""
    }));
    t.expect(idempotent).toEqual({
      sheets: 1,
      backdrops: 1,
      sameSheet: true,
      sameSettings: true,
      scrollTop: scrollBefore,
      levelActive: "ielts"
    });

    // Sub-sheet navigation (Data -> Cache Manager -> Back to Settings) reuses the same shell.
    await page.click('[data-action="settings-tab"][data-tab="data"]');
    await page.click('[data-action="open-cache"]');
    await page.waitForSelector("#cache-dashboard");
    const inSubSheet = await page.evaluate(() => ({
      sameSheet: document.querySelector("#overlay-root .sheet") === window.__sheetRef,
      hasBack: Boolean(document.querySelector('[data-action="settings-back"]'))
    }));
    t.expect(inSubSheet).toEqual({ sameSheet: true, hasBack: true });

    // Clicking settings button while in a sub-sheet returns cleanly to Settings root in the same shell.
    await page.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
    await page.waitForSelector(".settings-sheet");
    const returnedSameShell = await page.evaluate(() => ({
      sameSheet: document.querySelector("#overlay-root .sheet") === window.__sheetRef,
      hasBack: Boolean(document.querySelector('[data-action="settings-back"]'))
    }));
    t.expect(returnedSameShell).toEqual({ sameSheet: true, hasBack: false });

    // Rapid close + immediate reopen within the 520ms close animation must not get wiped by a stale timer.
    await page.click(".sheet-close");
    await page.waitForTimeout(80);
    await page.click('[data-action="settings"]');
    await page.waitForTimeout(620);
    const survivedCloseRace = await page.evaluate(() => ({
      sheets: document.querySelectorAll("#overlay-root .sheet.show").length,
      hasSettings: Boolean(document.querySelector("#sheet-scroll .settings-sheet"))
    }));
    t.expect(survivedCloseRace).toEqual({ sheets: 1, hasSettings: true });
    t.expect(page.errors).toEqual([]);
  });

  s.test("data tab and cache dashboard stay fast with 500 cached words in IndexedDB", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");

    // Seed 500 realistic cached word records (~3.5KB each) into IndexedDB.
    await page.evaluate(async () => {
      const db = await window.idb.openDB("talk.words.v1", 2, {
        upgrade(upgradeDb) {
          if (!upgradeDb.objectStoreNames.contains("entries")) {
            upgradeDb.createObjectStore("entries", { keyPath: "key" });
          }
          if (!upgradeDb.objectStoreNames.contains("sentences")) {
            upgradeDb.createObjectStore("sentences", { keyPath: "key" });
          }
        }
      });
      const tx = db.transaction("entries", "readwrite");
      const pad = "Detailed contextual usage note explaining subtle register differences and common collocations. ".repeat(24);
      const now = Date.now();
      for (let i = 0; i < 500; i++) {
        const word = `benchword${i}`;
        tx.store.put({
          key: word,
          at: now - i * 1000,
          detail: "standard",
          schema: 3,
          data: {
            word,
            phonetic: "/ˈbentʃ.wɜːrd/",
            pos: "noun",
            translation: `基准词 ${i}`,
            short: `Synthetic entry ${i} for cache latency verification.`,
            note: pad,
            senses: [
              { pos: "noun", gloss: `义项 ${i}`, en: pad.slice(0, 180) },
              { pos: "verb", gloss: `动词义 ${i}`, en: pad.slice(0, 180) }
            ],
            examples: [
              { en: `We benchmarked ${word} across five hundred stored entries.`, zh: `我们在五百条缓存记录上测试了 ${word}。` }
            ]
          }
        });
      }
      await tx.done;
      db.close();
    });

    await page.open("/");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");

    // Measure first click into Data tab (cold summary build) and repeat click (O(1) cached summary).
    const firstDataMs = await page.evaluate(() => {
      const t0 = performance.now();
      document.querySelector('[data-action="settings-tab"][data-tab="data"]')?.click();
      return performance.now() - t0;
    });
    await page.waitForSelector(".data-metrics-row");
    const dataText = await page.textContent(".data-metrics-row");
    t.expect(dataText).toContain("500");

    await page.click('[data-action="settings-tab"][data-tab="model"]');
    const secondDataMs = await page.evaluate(() => {
      const t0 = performance.now();
      document.querySelector('[data-action="settings-tab"][data-tab="data"]')?.click();
      return performance.now() - t0;
    });

    const cacheOpenMs = await page.evaluate(async () => {
      const t0 = performance.now();
      document.querySelector('[data-action="open-cache"]')?.click();
      while (!document.querySelector("#cache-dashboard .cache-word-item")) {
        await new Promise((r) => requestAnimationFrame(r));
      }
      return performance.now() - t0;
    });
    const dashboardStats = await page.evaluate(() => ({
      items: document.querySelectorAll("#cache-dashboard .cache-word-item").length,
      text: document.querySelector("#cache-dashboard")?.textContent || ""
    }));
    t.expect(dashboardStats.items).toBe(24);
    t.expect(dashboardStats.text).toContain("500");
    t.expect(firstDataMs).toBeLessThan(250);
    t.expect(secondDataMs).toBeLessThan(80);
    t.expect(cacheOpenMs).toBeLessThan(350);
    t.expect(page.errors).toEqual([]);
  });

  s.test("display headwords reserve descender clearance above phonetic subrow across chunk, word, and nested drawer", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "take" }, { fixture: "word-take" });
    const page = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await page.open("/");

    // 1) Chunk page (formerly 0px gap between .chunk-title and .word-subrow)
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    await page.waitForSelector(".chunk-title");

    const chunkGeo = await page.evaluate(() => {
      const h1 = document.querySelector(".chunk-title");
      const sub = document.querySelector(".word-subrow");
      const topStrong = document.querySelector(".topbar-context strong");
      const hs = getComputedStyle(h1);
      const ts = topStrong ? getComputedStyle(topStrong) : null;
      return {
        ratio: parseFloat(hs.lineHeight) / parseFloat(hs.fontSize),
        gap: sub.getBoundingClientRect().top - h1.getBoundingClientRect().bottom,
        topbarRatio: ts ? parseFloat(ts.lineHeight) / parseFloat(ts.fontSize) : 0
      };
    });
    t.expect(chunkGeo.ratio).toBeGreaterThanOrEqual(1.18);
    t.expect(chunkGeo.gap).toBeGreaterThanOrEqual(10);
    t.expect(chunkGeo.topbarRatio).toBeGreaterThanOrEqual(1.3);

    // 2) Secondary word drawer (.word-layer) opened from chunk keyeye
    await page.locator(".keyeye").first().click();
    await page.waitForSelector(".word-layer .word-title");
    const layerGeo = await page.evaluate(() => {
      const h1 = document.querySelector(".word-layer .word-title");
      const sub = document.querySelector(".word-layer .word-subrow");
      const hs = getComputedStyle(h1);
      return {
        ratio: parseFloat(hs.lineHeight) / parseFloat(hs.fontSize),
        gap: sub.getBoundingClientRect().top - h1.getBoundingClientRect().bottom
      };
    });
    t.expect(layerGeo.ratio).toBeGreaterThanOrEqual(1.16);
    t.expect(layerGeo.gap).toBeGreaterThanOrEqual(10);

    // 3) Main word page
    await page.open("/");
    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    await page.waitForSelector(".word-title");
    const wordGeo = await page.evaluate(() => {
      const h1 = document.querySelector(".word-title");
      const sub = document.querySelector(".word-subrow");
      const hs = getComputedStyle(h1);
      return {
        ratio: parseFloat(hs.lineHeight) / parseFloat(hs.fontSize),
        gap: sub.getBoundingClientRect().top - h1.getBoundingClientRect().bottom
      };
    });
    t.expect(wordGeo.ratio).toBeGreaterThanOrEqual(1.16);
    t.expect(wordGeo.gap).toBeGreaterThanOrEqual(10);
    t.expect(page.errors).toEqual([]);
  });

  s.test("desktop word page and theme switch keep .screen scroll auto and 0 unrevealed above-fold blocks", async (state, t) => {
    const page = await state.env.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "no-preference"
    });
    await page.open("/");

    const scrollBehavior = await page.evaluate(() => getComputedStyle(document.querySelector(".screen")).scrollBehavior);
    t.expect(scrollBehavior).toBe("auto");

    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    await page.waitForTimeout(350);

    const unrevealedWord = await page.evaluate(() =>
      [...document.querySelectorAll(".screen .reveal:not(.is-in)")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top < window.innerHeight && r.bottom > 0;
      }).length
    );
    t.expect(unrevealedWord).toBe(0);

    await page.evaluate(() => {
      window.TALK_THEME?.set?.("swiss-lab");
    });
    await page.waitForTimeout(120);
    const unrevealedAfterTheme = await page.evaluate(() =>
      [...document.querySelectorAll(".screen .reveal:not(.is-in)")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top < window.innerHeight && r.bottom > 0;
      }).length
    );
    t.expect(unrevealedAfterTheme).toBe(0);
    t.expect(page.errors).toEqual([]);
  });

  s.test("reverse follow-up redraw preserves #reverse-input node and focus in place", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    await page.evaluate(() => {
      const input = document.querySelector("#reverse-input");
      window.__revInputRef = input;
      input.focus();
    });
    await page.fill("#reverse-input", "更书面一点");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });

    const preserved = await page.evaluate(() => ({
      sameNode: document.querySelector("#reverse-input") === window.__revInputRef,
      stillFocused: document.activeElement === window.__revInputRef
    }));
    t.expect(preserved).toEqual({ sameNode: true, stillFocused: true });
    t.expect(page.errors).toEqual([]);
  });

  s.test("reverse streaming and completion do not force-scroll the user down on long replies", async (state, t) => {
    const longNote = Array.from({ length: 30 }, (_, i) =>
      `- **第 ${i + 1} 层**：可以用 [[absurdity]] 或 [[faint traces of]] 表达细致语境变化，适合书面与口语自然过渡。`
    ).join("\n\n");
    state.env.server.mock.setFallback("*", { content: longNote });

    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索的长解释");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    const scrollState = await page.evaluate(() => {
      const scroller = document.querySelector(".reverse-page");
      return {
        scrollTop: scroller?.scrollTop ?? -1,
        overflows: (scroller?.scrollHeight || 0) > (scroller?.clientHeight || 0)
      };
    });
    t.expect(scrollState).toEqual({ scrollTop: 0, overflows: true });
    t.expect(page.errors).toEqual([]);
  });

  s.test("nested layer rapid close/reopen does not get wiped by stale cleanup timer", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "take" }, { fixture: "word-take" });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");

    await page.locator(".keyeye").first().click();
    await page.waitForSelector(".word-layer .word-title");
    await page.click('.word-layer [data-action="layer-back"]');
    // Immediately reopen within the 420ms scrim / 540ms close animation window.
    await page.waitForTimeout(80);
    await page.locator(".keyeye").first().click();
    await page.waitForTimeout(650);

    const alive = await page.evaluate(() => ({
      openLayers: document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length,
      hasScrim: Boolean(document.querySelector("#layer-root .layer-scrim"))
    }));
    t.expect(alive).toEqual({ openLayers: 1, hasScrim: true });
    t.expect(page.errors).toEqual([]);
  });

  s.test("Android native backButton closes nested word layer and avoids transform on <html>", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "take" }, { fixture: "word-take" });
    const page = await state.env.newPage();
    await page.addInitScript(() => {
      window.__nativeBackHandlers = [];
      window.__exitAppCalled = 0;
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          App: {
            addListener(event, fn) {
              if (event === "backButton") window.__nativeBackHandlers.push(fn);
            },
            exitApp() {
              window.__exitAppCalled += 1;
            }
          }
        }
      };
    });

    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    // In native APK mode, Home -> chunk opens as an L1 push layer in #layer-root while Home stays alive underneath.
    await page.waitForSelector('.word-layer.is-push-layer[data-page="chunk"] .keyeye');
    await page.locator('.word-layer.is-push-layer[data-page="chunk"] .keyeye').first().click();
    await page.waitForSelector('.word-layer:not(.is-push-layer) .word-title');

    // 1st Android backButton: pops the nested word layer back to the L1 pushed chunk layer (never exits app).
    await page.evaluate(() => {
      window.__nativeBackHandlers.forEach((fn) => fn());
    });
    await page.waitForTimeout(120);

    const afterFirstBack = await page.evaluate(() => {
      const open = document.querySelectorAll("#layer-root .word-layer:not(.is-closing)");
      return {
        openLayers: open.length,
        topPage: open[open.length - 1]?.dataset.page || "",
        exitAppCalled: window.__exitAppCalled
      };
    });
    t.expect(afterFirstBack).toEqual({ openLayers: 1, topPage: "chunk", exitAppCalled: 0 });

    // 2nd Android backButton: pops the L1 pushed chunk layer cleanly back to kept-alive Home.
    await page.evaluate(() => {
      window.__nativeBackHandlers.forEach((fn) => fn());
    });
    await page.waitForTimeout(120);

    const afterSecondBack = await page.evaluate(() => ({
      openLayers: document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length,
      exitAppCalled: window.__exitAppCalled,
      backOnHome: document.querySelector(".screen")?.dataset.page === "home"
    }));
    t.expect(afterSecondBack).toEqual({ openLayers: 0, exitAppCalled: 0, backOnHome: true });

    // Trigger native resume repaint: <html> must never receive a transform that breaks position:fixed.
    const htmlTransformed = await page.evaluate(async () => {
      let sawTransform = false;
      const obs = new MutationObserver(() => {
        if (document.documentElement.style.transform) sawTransform = true;
      });
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
      window.dispatchEvent(new Event("talk:native-resume"));
      await new Promise((r) => setTimeout(r, 120));
      obs.disconnect();
      return sawTransform;
    });
    t.expect(htmlTransformed).toBe(false);
    t.expect(page.errors).toEqual([]);
  });

  s.test("3-mode switching closes open Reader sub-page, preserves landing draft, avoids ViewTransition, and aligns indicator", async (state, t) => {
    const page = await state.env.newPage({
      viewport: { width: 1024, height: 768 },
      reducedMotion: "no-preference"
    });
    await page.open("/");

    // Spy on startViewTransition during 3-mode switching.
    await page.evaluate(() => {
      window.__vtCalls = 0;
      const orig = document.startViewTransition?.bind(document);
      if (orig) {
        document.startViewTransition = (...args) => {
          window.__vtCalls += 1;
          return orig(...args);
        };
      }
    });

    // Switch to Reader, type a draft on landing page, and open sample as child sub-page.
    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForPage("reader");
    await page.fill("#reader-textarea", "Draft paragraph preserved under Reader sub-page.");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector("#workspace-root .reader-workspace.show .reader-doc-wrap");

    // Verify Reader landing textarea stays alive underneath in #screen while scrolled in sub-page.
    const subpageState = await page.evaluate(() => {
      const wsScroll = document.querySelector("#workspace-root .reader-workspace-scroll");
      if (wsScroll) wsScroll.scrollTop = 420;
      return {
        wsScrollTop: wsScroll?.scrollTop || 0,
        landingDraft: document.querySelector('#screen[data-page="reader"] #reader-textarea')?.value || ""
      };
    });
    t.expect(subpageState.wsScrollTop).toBeGreaterThan(200);
    t.expect(subpageState.landingDraft).toBe("Draft paragraph preserved under Reader sub-page.");

    // Rapidly toggle all 3 modules and return to Reader: should land on Reader L0 landing page cleanly.
    let sawScreenTransform = false;
    for (const mod of ["dictionary", "translator", "reader", "translator", "dictionary", "reader"]) {
      await page.click(`[data-action="module"][data-module="${mod}"]`);
      const transform = await page.evaluate(() => getComputedStyle(document.querySelector(".screen")).transform);
      if (transform && transform !== "none") sawScreenTransform = true;
      await page.waitForTimeout(45);
    }
    await page.waitForTimeout(280);

    const finalState = await page.evaluate(() => {
      const scr = document.querySelector(".screen");
      const ind = document.querySelector(".module-indicator");
      const activeBtn = document.querySelector(".module-btn.active");
      return {
        page: scr?.dataset.page || "",
        hasDocWorkspace: Boolean(document.querySelector("#workspace-root .reader-workspace")),
        hasLandingPage: Boolean(scr?.querySelector(".reader-page")),
        landingDraft: scr?.querySelector("#reader-textarea")?.value || "",
        vtCalls: window.__vtCalls || 0,
        glideLeftover: scr?.classList.contains("is-module-glide") || false,
        moduleDirLeftover: document.documentElement.dataset.moduleDir || null,
        indWidthMatches: ind && activeBtn ? Math.round(parseFloat(ind.style.width)) === activeBtn.offsetWidth : false,
        activeMod: activeBtn?.dataset.module || ""
      };
    });

    t.expect(sawScreenTransform).toBe(false);
    t.expect(finalState).toEqual({
      page: "reader",
      hasDocWorkspace: false,
      hasLandingPage: true,
      landingDraft: "Draft paragraph preserved under Reader sub-page.",
      vtCalls: 0,
      glideLeftover: false,
      moduleDirLeftover: null,
      indWidthMatches: true,
      activeMod: "reader"
    });
    t.expect(page.errors).toEqual([]);
  });

  s.test("migrates legacy wordbooks, reverse threads, and translation cache from localStorage into IndexedDB without loss", async (state, t) => {
    const page = await state.env.newPage();
    await page.addInitScript(() => {
      if (sessionStorage.getItem("__seeded_idb_test")) return;
      sessionStorage.setItem("__seeded_idb_test", "1");
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify({
        version: 1,
        books: [
          { id: "dense-stacks", name: "密集书库", system: true, createdAt: 1, items: [{ term: "ephemeral", addedAt: 1 }] },
          { id: "custom-1", name: "外刊高频", system: false, createdAt: 2, items: [{ term: "ubiquitous", addedAt: 2 }] }
        ]
      }));
      localStorage.setItem("talk.saved.v1", JSON.stringify(["ephemeral", "resilient"]));
      localStorage.setItem("talk.reverse.threads.v1", JSON.stringify({
        "rv-legacy-1": {
          id: "rv-legacy-1",
          title: "legacy thread",
          updatedAt: Date.now(),
          messages: [
            { role: "user", content: "测试迁移" },
            { role: "assistant", content: "已迁移到 [[IndexedDB]]。" }
          ]
        }
      }));
      localStorage.setItem("talk.translations.v3", JSON.stringify({
        "hello": { at: Date.now(), result: { sourceText: "hello", variants: [{ style: "natural", text: "Hello" }] } }
      }));
    });

    await page.open("/");
    await page.waitForTimeout(200);

    const migrated = await page.evaluate(async () => {
      const wb = window.TALK_WORDBOOKS;
      wb.addTerm("persistedword", "dense-stacks");
      await wb.flush();
      return {
        backend: wb.backend(),
        wouldFitLarge: wb.wouldFit(10_000_000),
        hasEphemeral: wb.hasTerm("ephemeral"),
        hasUbiquitous: wb.hasTerm("ubiquitous"),
        hasResilient: wb.hasTerm("resilient"),
        hasPersisted: wb.hasTerm("persistedword"),
        lsWordbooks: localStorage.getItem("talk.wordbooks.v1"),
        lsSaved: localStorage.getItem("talk.saved.v1"),
        lsReverse: localStorage.getItem("talk.reverse.threads.v1"),
        lsTrans: localStorage.getItem("talk.translations.v3")
      };
    });

    t.expect(migrated).toEqual({
      backend: "IndexedDB",
      wouldFitLarge: true,
      hasEphemeral: true,
      hasUbiquitous: true,
      hasResilient: true,
      hasPersisted: true,
      lsWordbooks: null,
      lsSaved: null,
      lsReverse: null,
      lsTrans: null
    });

    // Reload and confirm all migrated + newly added data survive from IndexedDB alone.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".screen");
    await page.waitForTimeout(200);

    const afterReload = await page.evaluate(() => ({
      backend: window.TALK_WORDBOOKS.backend(),
      uniqueWords: window.TALK_WORDBOOKS.stats().uniqueWords,
      hasPersisted: window.TALK_WORDBOOKS.hasTerm("persistedword"),
      hasUbiquitous: window.TALK_WORDBOOKS.hasTerm("ubiquitous"),
      lsWordbooks: localStorage.getItem("talk.wordbooks.v1")
    }));
    t.expect(afterReload).toEqual({
      backend: "IndexedDB",
      uniqueWords: 4,
      hasPersisted: true,
      hasUbiquitous: true,
      lsWordbooks: null
    });

    // Verify migrated legacy reverse thread is still openable from IndexedDB.
    await page.goto(`${state.env.origin}/#/reverse/rv-legacy-1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".reverse-markdown");
    t.expect(await page.textContent(".reverse-markdown")).toContain("IndexedDB");
    t.expect(page.errors).toEqual([]);
  });

  s.test("mid-text cursor insertion works without mutating active input attributes across search, translator, and reverse inputs", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.waitForSelector("#search-input");

    // 1. Dictionary home #search-input: valid inputmode="text", zero attribute mutations on mid-text typing.
    const searchCheck = await page.evaluate(async () => {
      const el = document.querySelector("#search-input");
      el.value = "hello world";
      el.focus();
      el.setSelectionRange(6, 6);
      const mutations = [];
      const obs = new MutationObserver((list) => {
        for (const m of list) mutations.push(m.attributeName);
      });
      obs.observe(el, { attributes: true });
      window.__searchObs = obs;
      window.__searchMut = mutations;
      return { inputmode: el.getAttribute("inputmode") };
    });
    t.expect(searchCheck.inputmode).toBe("text");

    await page.keyboard.type("dear ");
    const searchAfter = await page.evaluate(() => {
      window.__searchObs?.disconnect();
      const el = document.querySelector("#search-input");
      return {
        value: el.value,
        caret: el.selectionStart,
        mutations: window.__searchMut
      };
    });
    t.expect(searchAfter).toEqual({
      value: "hello dear world",
      caret: 11,
      mutations: []
    });

    // 2. Translator #translator-input: mid-text typing triggers zero attribute mutations (no Android IME restart).
    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForSelector("#translator-input");
    const transCheck = await page.evaluate(() => {
      const el = document.querySelector("#translator-input");
      el.value = "今天天气不错";
      el.focus();
      el.setSelectionRange(2, 2);
      const mutations = [];
      const obs = new MutationObserver((list) => {
        for (const m of list) mutations.push(m.attributeName);
      });
      obs.observe(el, { attributes: true });
      window.__transObs = obs;
      window.__transMut = mutations;
      return { inputmode: el.getAttribute("inputmode") };
    });
    t.expect(transCheck.inputmode).toBe("text");

    await page.keyboard.type("北京的");
    const transAfter = await page.evaluate(() => {
      window.__transObs?.disconnect();
      const el = document.querySelector("#translator-input");
      return {
        value: el.value,
        caret: el.selectionStart,
        mutations: window.__transMut
      };
    });
    t.expect(transAfter).toEqual({
      value: "今天北京的天气不错",
      caret: 5,
      mutations: []
    });

    // 3. Reverse composer #reverse-input: mid-text typing works cleanly and preserves caret.
    await page.click('[data-action="module"][data-module="dictionary"]');
    await page.waitForSelector("#search-input");
    await page.fill("#search-input", "有点讽刺但又很无奈");
    await page.click(".search-submit");
    await page.waitForSelector("#reverse-input");
    await page.evaluate(() => {
      const el = document.querySelector("#reverse-input");
      el.value = "请用它造句";
      el.focus();
      el.setSelectionRange(3, 3);
    });
    await page.keyboard.type("口语");
    const revAfter = await page.evaluate(() => {
      const el = document.querySelector("#reverse-input");
      return { value: el.value, caret: el.selectionStart };
    });
    t.expect(revAfter).toEqual({ value: "请用它口语造句", caret: 5 });
    t.expect(page.errors).toEqual([]);
  });

  s.test("L2-first mode promotes English definitions with tap-to-reveal Chinese, and Pushed Output practice diagnoses & persists attempts", async (state, t) => {
    state.env.server.mock.queue(
      { task: "practice" },
      [
        {
          content: {
            verdict: "almost",
            verdictLabel: "意思通 · 搭配略生",
            worked: "准确抓住了 serendipity 的“意外之喜”语境。",
            gap: "英文里通常不说 happen a serendipity，更自然是 pure serendipity 或 by serendipity。",
            natural: "Finding that little bookshop in the rain was pure serendipity.",
            alt: { label: "更口语", en: "Honestly, stumbling onto that bookshop was total serendipity." }
          }
        },
        {
          content: {
            verdict: "natural",
            verdictLabel: "地道自然",
            worked: "用词准确，语序自然。",
            gap: "表达非常标准且自然，无需修改；若追求更强烈的质感，可换成 pure serendipity。",
            natural: "Finding that bookshop was pure serendipity."
          }
        }
      ]
    );

    const page = await state.env.newPage();
    await page.open("/#/word/serendipity");
    await page.waitForSelector(".word-title");
    await page.waitForSelector(".practice-form");

    // 1. Toggle L2-first mode via on-page pill: English definition leads above blurred Chinese gloss,
    //    and every Chinese explanatory block (note, family, synonyms/antonyms, memory, origin) is veiled.
    await page.click('[data-action="toggle-l2-first"]');
    const l2On = await page.evaluate(() => {
      const appEl = document.querySelector("#app");
      const shortRect = document.querySelector(".word-short")?.getBoundingClientRect();
      const glossRowRect = document.querySelector(".word-gloss-row")?.getBoundingClientRect();
      const blurred = (sel) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el).filter.includes("blur") : false;
      };
      return {
        hasClass: Boolean(appEl?.classList.contains("is-l2-first")),
        shortAboveGloss: Boolean(shortRect && glossRowRect && shortRect.top < glossRowRect.top),
        glossBlurred: blurred(".word-gloss[data-l2-mask]"),
        noteBlurred: blurred(".hero-note[data-l2-mask]"),
        familyBlurred: blurred(".family-gloss[data-l2-mask]"),
        relBlurred: blurred(".rel-gloss[data-l2-mask]"),
        memoryBlurred: blurred(".memory-text[data-l2-mask]"),
        originBlurred: blurred(".origin-card[data-l2-mask]")
      };
    });
    t.expect(l2On).toEqual({
      hasClass: true,
      shortAboveGloss: true,
      glossBlurred: true,
      noteBlurred: true,
      familyBlurred: true,
      relBlurred: true,
      memoryBlurred: true,
      originBlurred: true
    });

    // Tapping a veiled Chinese gloss reveals it individually (and tapping a veiled gloss inside a relation chip
    // reveals it in place without navigating away into a nested layer).
    await page.click(".word-gloss[data-l2-mask]");
    await page.click(".rel-gloss[data-l2-mask]");
    await page.waitForFunction(() => {
      const gloss = document.querySelector(".word-gloss[data-l2-mask]");
      return Boolean(gloss && getComputedStyle(gloss).filter === "none");
    });
    const revealedState = await page.evaluate(() => {
      const gloss = document.querySelector(".word-gloss[data-l2-mask]");
      const rel = document.querySelector(".rel-gloss[data-l2-mask]");
      return {
        glossRevealed: gloss?.classList.contains("is-l2-revealed"),
        glossFilter: gloss ? getComputedStyle(gloss).filter : "",
        relRevealed: rel?.classList.contains("is-l2-revealed"),
        layersOpened: document.querySelectorAll("#layer-root .word-layer").length
      };
    });
    t.expect(revealedState).toEqual({
      glossRevealed: true,
      glossFilter: "none",
      relRevealed: true,
      layersOpened: 0
    });

    // 2. Submit a sentence in the Pushed Output practice box and verify structured Swain feedback + persistence.
    await page.fill(".practice-input", "Finding that bookshop happened a serendipity.");
    await page.click(".practice-submit");
    await page.waitForSelector(".practice-result");

    const fb = await page.evaluate(() => ({
      verdict: document.querySelector(".practice-verdict-pill")?.textContent?.trim() || "",
      natural: document.querySelector(".practice-natural-en")?.textContent?.trim() || "",
      alt: document.querySelector(".practice-alt-en")?.textContent?.trim() || "",
      sub: document.querySelector(".practice-block .block-note")?.textContent?.trim() || ""
    }));
    t.expect(fb.verdict).toBe("意思通 · 搭配略生");
    t.expect(fb.natural).toContain("pure serendipity");
    t.expect(fb.alt).toContain("total serendipity");
    t.expect(fb.sub).toContain("1 次");

    // Reloading preserves both L2-first setting and the saved output diagnosis from IndexedDB.
    await page.waitForFunction(() => new Promise((resolve) => {
      const req = indexedDB.open("talk.kv.v1");
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction("kv", "readonly");
          const get = tx.objectStore("kv").get("talk.practice.v1");
          get.onsuccess = () => { db.close(); resolve(Boolean(get.result?.value?.["word:serendipity"]?.last)); };
          get.onerror = () => { db.close(); resolve(false); };
        } catch (_) { db.close(); resolve(false); }
      };
      req.onerror = () => resolve(false);
    }));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".practice-result");
    const afterReload = await page.evaluate(() => ({
      l2Persisted: document.querySelector("#app")?.classList.contains("is-l2-first"),
      natural: document.querySelector(".practice-natural-en")?.textContent?.trim() || "",
      sub: document.querySelector(".practice-block .block-note")?.textContent?.trim() || ""
    }));
    t.expect(afterReload.l2Persisted).toBe(true);
    t.expect(afterReload.natural).toContain("pure serendipity");
    t.expect(afterReload.sub).toContain("1 次");

    // Clicking "继续打磨" pre-fills the prior attempt for iterative refinement.
    await page.click('[data-action="practice-again"]');
    const prefilled = await page.evaluate(() => document.querySelector(".practice-input")?.value || "");
    t.expect(prefilled).toBe("Finding that bookshop happened a serendipity.");

    // Submitting a natural line uses calm "更进一步" (.is-polish) rather than reddish "语境缝隙" (.is-gap).
    await page.fill(".practice-input", "Finding that bookshop was serendipity.");
    await page.click(".practice-submit");
    await page.waitForFunction(() => Boolean(document.querySelector(".practice-row-tag.is-polish")));
    const naturalPractice = await page.evaluate(() => ({
      polishTag: document.querySelector(".practice-row-tag.is-polish")?.textContent?.trim() || "",
      gapCount: document.querySelectorAll(".practice-row-tag.is-gap").length
    }));
    t.expect(naturalPractice).toEqual({ polishTag: "更进一步", gapCount: 0 });

    // 3. Sentence page also carries the L2-first toggle and veils its Chinese translation & segmented flow glosses.
    await page.open("/#/sentence/science-serendipity");
    await page.waitForSelector(".sentence-page .translation-text");
    const sentMasked = await page.evaluate(() => {
      const blurred = (sel) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el).filter.includes("blur") : false;
      };
      return {
        hasPill: Boolean(document.querySelector('.sentence-hero [data-action="toggle-l2-first"].is-active')),
        translationBlurred: blurred(".translation-text[data-l2-mask]"),
        keyContextBlurred: blurred(".key-context[data-l2-mask]")
      };
    });
    t.expect(sentMasked).toEqual({
      hasPill: true,
      translationBlurred: true,
      keyContextBlurred: true
    });

    // 4. In L2-first mode, streaming a new word suppresses #live-preview so Chinese never spoils before render.
    state.env.server.mock.on(
      { task: "word" },
      {
        content: {
          word: "perspicacious",
          phonetic: "/ˌpɜː.spɪˈkeɪ.ʃəs/",
          pos: "adj.",
          translation: "洞察力敏锐的",
          short: "quick to notice and understand subtle things",
          senses: [{ zh: "洞察力敏锐的", en: "quick to notice and understand subtle things", label: "核心义" }],
          examples: [{ en: "Her perspicacious critique changed the entire draft.", zh: "她敏锐的点评改变了整篇草稿。" }]
        },
        chunks: "words",
        delayMs: 25
      }
    );
    await page.open("/");
    await page.waitForSelector("#search-input");
    await page.fill("#search-input", "perspicacious");
    await page.click(".search-submit");
    await page.waitForSelector('.screen[data-page="loading"]');
    await page.waitForTimeout(160);
    const previewHidden = await page.evaluate(() => {
      const host = document.querySelector("#live-preview");
      return !host || host.hidden || !host.textContent.trim();
    });
    t.expect(previewHidden).toBe(true);
    await page.waitForSelector(".word-title");
    const streamedWord = await page.evaluate(() => document.querySelector(".word-title")?.textContent?.trim() || "");
    t.expect(streamedWord).toBe("perspicacious");

    // Settings -> Reading tab reflects persisted l2First checkbox state.
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector('[data-setting="l2First"]');
    const checked = await page.evaluate(() => Boolean(document.querySelector('[data-setting="l2First"]')?.checked));
    t.expect(checked).toBe(true);
    t.expect(page.errors).toEqual([]);
  });

  s.test("all 8 themes keep wide-screen salon below search/daily and keep 3-mode indicator behind text with zero drift", async (state, t) => {
    const themes = ["paper", "still", "constructivist", "swiss-lab", "topo-acid", "archive-grid", "retro-stub", "folio-press"];

    // 1. Desktop (1280x800): salon stays strictly between search/daily and footer; indicator aligns & stays behind active text.
    const desktop = await state.env.newPage({ viewport: { width: 1280, height: 800 } });
    await desktop.open("/");
    await desktop.waitForSelector(".module-switch.has-indicator");
    for (const theme of themes) {
      await desktop.evaluate((id) => window.TALK_THEME.apply(id), theme);
      await desktop.waitForFunction(() => {
        const ind = document.querySelector(".module-indicator");
        const btn = document.querySelector(".module-btn.active");
        if (!ind || !btn) return false;
        const ir = ind.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        return Math.abs(ir.left - br.left) <= 0.5 && Math.abs(ir.top - br.top) <= 0.5 && Math.abs(ir.width - br.width) <= 0.5;
      }, { timeout: 2000 }).catch(() => {});
      const res = await desktop.evaluate(() => {
        const sw = document.querySelector(".module-switch");
        const ind = document.querySelector(".module-indicator");
        const btn = document.querySelector(".module-btn.active");
        const swR = sw.getBoundingClientRect();
        const indR = ind.getBoundingClientRect();
        const btnR = btn.getBoundingClientRect();
        const swCs = getComputedStyle(sw);
        const indCs = getComputedStyle(ind);
        const btnCs = getComputedStyle(btn);
        const searchR = document.querySelector(".search-wrap")?.getBoundingClientRect();
        const searchCardR = document.querySelector(".search-card")?.getBoundingClientRect();
        const dailyR = document.querySelector(".daily-section")?.getBoundingClientRect();
        const dailyCardR = document.querySelector(".daily")?.getBoundingClientRect();
        const recentR = document.querySelector(".home-recent")?.getBoundingClientRect();
        const salonR = document.querySelector(".theme-salon")?.getBoundingClientRect();
        const footerR = document.querySelector(".home-footer")?.getBoundingClientRect();
        return {
          dx: Math.abs(indR.left - btnR.left),
          dy: Math.abs(indR.top - btnR.top),
          dw: Math.abs(indR.width - btnR.width),
          dh: Math.abs(indR.height - btnR.height),
          insideSwitch: btnR.right <= swR.right + 0.5,
          isolated: swCs.isolation === "isolate",
          behindText: Number(indCs.zIndex) < Number(btnCs.zIndex),
          readableContrast: indCs.backgroundColor !== btnCs.color,
          radiusMatched: indCs.borderRadius === btnCs.borderRadius,
          cardsAligned: Boolean(
            searchCardR && dailyCardR
            && Math.abs(searchCardR.top - dailyCardR.top) <= 1.5
            && Math.abs(searchCardR.bottom - dailyCardR.bottom) <= 1.5
          ),
          recentVisible: Boolean(recentR && recentR.height >= 16 && searchCardR && recentR.top >= searchCardR.bottom - 1),
          salonBelowSearch: Boolean(searchR && dailyR && salonR && footerR && salonR.top > searchR.top && salonR.top > dailyR.top && footerR.top > salonR.top)
        };
      });
      t.expect(res.dx <= 0.5, `${theme} desktop dx=${res.dx}`).toBe(true);
      t.expect(res.dy <= 0.5, `${theme} desktop dy=${res.dy}`).toBe(true);
      t.expect(res.dw <= 0.5, `${theme} desktop dw=${res.dw}`).toBe(true);
      t.expect(res.dh <= 0.5, `${theme} desktop dh=${res.dh}`).toBe(true);
      t.expect(res.insideSwitch, `${theme} desktop button inside switch`).toBe(true);
      t.expect(res.isolated && res.behindText, `${theme} indicator isolated behind text`).toBe(true);
      t.expect(res.readableContrast, `${theme} active text contrast vs indicator`).toBe(true);
      t.expect(res.radiusMatched, `${theme} indicator radius matches button`).toBe(true);
      t.expect(res.cardsAligned, `${theme} desktop search & daily cards aligned top & bottom`).toBe(true);
      t.expect(res.recentVisible, `${theme} desktop recent chips visible below cards`).toBe(true);
      t.expect(res.salonBelowSearch, `${theme} desktop salon below search/daily and above footer`).toBe(true);
    }

    // Verify Still monochrome word page, compact sense micro-tags, and 3 circular example action buttons (no top toolbar).
    await desktop.evaluate(() => window.TALK_THEME.apply("still"));
    await desktop.open("/#/word/serendipity");
    await desktop.waitForSelector(".word-title");
    const stillWord = await desktop.evaluate(() => {
      const tag = document.querySelector(".sense-body > .micro-tag");
      const body = document.querySelector(".sense-body");
      const actions = document.querySelector(".example-card .example-actions");
      return {
        tagCompact: Boolean(tag && body && tag.getBoundingClientRect().width < body.getBoundingClientRect().width * 0.5),
        hasToolbar: Boolean(document.querySelector(".example-toolbar")),
        exampleButtons: actions ? actions.querySelectorAll("button").length : 0,
        hasInlineRegen: Boolean(actions?.querySelector('[data-action="regen-examples"]')),
        synBgImg: getComputedStyle(document.querySelector(".relation-card.syn")).backgroundImage,
        antBgImg: getComputedStyle(document.querySelector(".relation-card.ant")).backgroundImage,
        memBgImg: getComputedStyle(document.querySelector(".memory-card")).backgroundImage,
        oriBgImg: getComputedStyle(document.querySelector(".origin-card")).backgroundImage
      };
    });
    t.expect(stillWord).toEqual({
      tagCompact: true,
      hasToolbar: false,
      exampleButtons: 3,
      hasInlineRegen: true,
      synBgImg: "none",
      antBgImg: "none",
      memBgImg: "none",
      oriBgImg: "none"
    });
    await desktop.open("/");
    await desktop.waitForSelector(".module-switch.has-indicator");

    // Switching modes in Constructivist stays aligned without hover/click drift.
    await desktop.evaluate(() => window.TALK_THEME.apply("constructivist"));
    await desktop.waitForTimeout(80);
    for (const mod of ["translator", "reader", "dictionary"]) {
      await desktop.click(`.module-btn[data-module="${mod}"]`);
      await desktop.waitForTimeout(80);
      const drift = await desktop.evaluate(() => {
        const indR = document.querySelector(".module-indicator").getBoundingClientRect();
        const btnR = document.querySelector(".module-btn.active").getBoundingClientRect();
        return {
          dx: Math.abs(indR.left - btnR.left),
          dy: Math.abs(indR.top - btnR.top),
          dw: Math.abs(indR.width - btnR.width),
          dh: Math.abs(indR.height - btnR.height)
        };
      });
      t.expect(drift.dx <= 0.5 && drift.dy <= 0.5 && drift.dw <= 0.5 && drift.dh <= 0.5, `constructivist ${mod} drift=${JSON.stringify(drift)}`).toBe(true);
    }
    t.expect(desktop.errors).toEqual([]);
    await desktop.close();

    // 2. Mobile (390x844): switching through all 8 themes keeps indicator aligned within 0.5px.
    const mobile = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.open("/");
    await mobile.waitForSelector(".module-switch.has-indicator");
    for (const theme of themes) {
      await mobile.evaluate((id) => window.TALK_THEME.apply(id), theme);
      await mobile.waitForFunction(() => {
        const ind = document.querySelector(".module-indicator");
        const btn = document.querySelector(".module-btn.active");
        if (!ind || !btn) return false;
        const ir = ind.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        return Math.abs(ir.left - br.left) <= 0.5 && Math.abs(ir.top - br.top) <= 0.5 && Math.abs(ir.width - br.width) <= 0.5 && Math.abs(ir.height - br.height) <= 0.5;
      }, { timeout: 2000 }).catch(() => {});
      const drift = await mobile.evaluate(() => {
        const indR = document.querySelector(".module-indicator").getBoundingClientRect();
        const btnR = document.querySelector(".module-btn.active").getBoundingClientRect();
        return {
          dx: Math.abs(indR.left - btnR.left),
          dy: Math.abs(indR.top - btnR.top),
          dw: Math.abs(indR.width - btnR.width),
          dh: Math.abs(indR.height - btnR.height)
        };
      });
      t.expect(drift.dx <= 0.5 && drift.dy <= 0.5 && drift.dw <= 0.5 && drift.dh <= 0.5, `mobile ${theme} drift=${JSON.stringify(drift)}`).toBe(true);
    }
    t.expect(mobile.errors).toEqual([]);
    await mobile.close();
  });

  s.test("wordbook batch loader hides without API, runs throttled background batches with failure progress segment & retry", async (state, t) => {
    const seededBooks = {
      version: 1,
      books: [
        {
          id: "book-custom-batch",
          name: "测试精读词册",
          system: false,
          createdAt: 1700000000000,
          items: [
            { term: "halcyon", addedAt: 1700000000001 },
            { term: "petrichor", addedAt: 1700000000002 },
            { term: "vellichor", addedAt: 1700000000003 }
          ]
        }
      ]
    };

    // 1. Without API config: batch load button MUST NOT appear inside the classified wordbook.
    const offlinePage = await state.env.newPage({ config: null });
    await offlinePage.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
    }, seededBooks);
    await offlinePage.open("/");
    await offlinePage.click('[data-action="history"]');
    await offlinePage.waitForSelector('[data-action="history-tab"][data-tab="wordbooks"]');
    await offlinePage.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await offlinePage.click('[data-action="wb-open-book"][data-book-id="book-custom-batch"]');
    await offlinePage.waitForSelector(".wb-word-item");
    const offlineBtnCount = await offlinePage.locator('[data-action="wb-batch-start"]').count();
    t.expect(offlineBtnCount).toBe(0);
    await offlinePage.close();

    // 2. With API config: 2 words succeed, 1 fails -> progress bar displays both ok & fail segments + retry button.
    state.env.server.mock.on(
      { task: "word", query: "halcyon" },
      { content: { word: "halcyon", phonetic: "/ˈhæl.si.ən/", pos: "adj.", translation: "宁静祥和的", short: "calm and peaceful", senses: [{ zh: "宁静祥和的", en: "calm and peaceful" }] } }
    );
    state.env.server.mock.on(
      { task: "word", query: "petrichor" },
      { content: { word: "petrichor", phonetic: "/ˈpet.rɪ.kɔːr/", pos: "n.", translation: "雨后泥土清香", short: "earthy scent after rain", senses: [{ zh: "雨后泥土清香", en: "earthy scent after rain" }] } }
    );
    // lookup.js tries stream, then chatJson (+1 internal retry), so queue three 403s for Run 1, then 200 for manual Retry.
    state.env.server.mock.queue(
      { task: "word", query: "vellichor" },
      [
        { status: 403, body: { error: { message: "Mock rate limit" } } },
        { status: 403, body: { error: { message: "Mock rate limit" } } },
        { status: 403, body: { error: { message: "Mock rate limit" } } },
        { content: { word: "vellichor", phonetic: "/ˈvel.ɪ.kɔːr/", pos: "n.", translation: "旧书店的沧桑感", short: "the wistfulness of used bookstores", senses: [{ zh: "旧书店的沧桑感", en: "the wistfulness of used bookstores" }] } }
      ]
    );

    const page = await state.env.newPage();
    await page.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
    }, seededBooks);
    await page.open("/");
    await page.click('[data-action="history"]');
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.click('[data-action="wb-open-book"][data-book-id="book-custom-batch"]');
    await page.waitForSelector('[data-action="wb-batch-start"]');
    await page.click('[data-action="wb-batch-start"]');

    await page.waitForSelector('[data-action="wb-batch-retry"]', { timeout: 10_000 });
    const afterFirstRun = await page.evaluate(() => ({
      status: document.querySelector(".wb-batch-status")?.textContent?.trim() || "",
      okWidth: document.querySelector(".wb-batch-fill.is-ok")?.style.width || "",
      failWidth: document.querySelector(".wb-batch-fill.is-fail")?.style.width || "",
      cachedDots: document.querySelectorAll(".wb-cache-dot.is-cached").length,
      failNote: document.querySelector(".wb-batch-fail-note")?.textContent?.trim() || ""
    }));
    t.expect(afterFirstRun.status).toContain("成功 2");
    t.expect(afterFirstRun.status).toContain("失败 1");
    t.expect(parseFloat(afterFirstRun.okWidth)).toBeGreaterThan(50);
    t.expect(parseFloat(afterFirstRun.failWidth)).toBeGreaterThan(20);
    t.expect(afterFirstRun.cachedDots).toBe(2);
    t.expect(afterFirstRun.failNote).toContain("vellichor");

    // 3. Retry the failed word -> all 3 become cached and failure segment disappears.
    await page.click('[data-action="wb-batch-retry"]');
    await page.waitForFunction(() => document.querySelectorAll(".wb-cache-dot.is-cached").length === 3, undefined, { timeout: 10_000 });
    const finalFailFill = await page.locator(".wb-batch-fill.is-fail").count();
    t.expect(finalFailFill).toBe(0);
    t.expect(page.errors.filter((msg) => !/403/.test(msg))).toEqual([]);
    await page.close();
  });

  s.test("wordbook rapid swipe-through deck supports threshold swipe, sub-threshold rebound, boundary bounce, and arrow keys", async (state, t) => {
    const seededBooks = {
      version: 1,
      books: [
        {
          id: "book-deck-demo",
          name: "速刷示范册",
          system: false,
          createdAt: 1700000000000,
          items: [
            { term: "serendipity", addedAt: 1700000000001 },
            { term: "ephemeral", addedAt: 1700000000002 },
            { term: "luminous", addedAt: 1700000000003 }
          ]
        }
      ]
    };

    const page = await state.env.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await page.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
    }, seededBooks);
    await page.open("/");
    await page.click('[data-action="history"]');
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.click('[data-action="wb-open-book"][data-book-id="book-deck-demo"]');
    await page.click('[data-action="saved-item"][data-term="serendipity"]');
    await page.waitForSelector(".word-layer.has-deck .word-title");

    const dispatchSwipe = async (startX, endX, steps = 5) => {
      await page.evaluate(({ sx, ex, n }) => {
        const layer = document.querySelector(".word-layer.has-deck");
        const target = layer.querySelector(".word-title") || layer;
        const mkTouch = (x) => new Touch({ identifier: 1, target, clientX: x, clientY: 300, pageX: x, pageY: 300 });
        target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [mkTouch(sx)], changedTouches: [mkTouch(sx)] }));
        for (let i = 1; i <= n; i += 1) {
          const x = sx + ((ex - sx) * i) / n;
          target.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [mkTouch(x)], changedTouches: [mkTouch(x)] }));
        }
        target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], changedTouches: [mkTouch(ex)] }));
      }, { sx: startX, ex: endX, n: steps });
    };

    const readDeck = () => page.evaluate(() => {
      const bar = document.querySelector(".word-layer.has-deck .wb-deck-bar");
      const meta = document.querySelector(".word-layer.has-deck .topbar-context .mono")?.textContent?.trim() || "";
      const m = meta.match(/(\d+\s*\/\s*\d+)/);
      return {
        title: document.querySelector(".word-layer.has-deck .word-title")?.textContent?.trim() || "",
        count: m ? m[1] : "",
        pct: document.querySelector(".word-layer.has-deck .wb-deck-progress-fill")?.style.width || "",
        ariaNow: bar?.getAttribute("aria-valuenow") || "",
        toast: document.getElementById("toast")?.textContent?.trim() || ""
      };
    });

    t.expect(await readDeck()).toEqual({
      title: "serendipity",
      count: "1 / 3",
      pct: "33%",
      ariaNow: "1",
      toast: ""
    });

    // 1. Boundary pull right on first word -> stays at 1/3 with boundary notice.
    await dispatchSwipe(120, 260);
    await page.waitForTimeout(80);
    const atStartEdge = await readDeck();
    t.expect(atStartEdge.title).toBe("serendipity");
    t.expect(atStartEdge.count).toBe("1 / 3");
    t.expect(atStartEdge.toast).toContain("首词");

    // 2. Small sub-threshold drag left (-24px) -> rebounds and stays on serendipity.
    await dispatchSwipe(220, 196, 8);
    await page.waitForTimeout(80);
    t.expect((await readDeck()).title).toBe("serendipity");

    // 3. Full swipe left beyond threshold (-140px) -> glides out & springs in to ephemeral (2/3)
    // with both headword letterpress (letter-in) and deferred .reveal block cascade intact.
    await dispatchSwipe(300, 140, 6);
    await page.waitForFunction(() => document.querySelector(".word-layer.has-deck .word-title")?.textContent?.trim() === "ephemeral");
    await page.waitForFunction(() => {
      const layer = document.querySelector(".word-layer.has-deck");
      const reveals = layer ? [...layer.querySelectorAll(".reveal")] : [];
      return reveals.length > 0 && reveals.every((el) => el.classList.contains("is-in"));
    });
    const afterSwipe = await page.evaluate(() => {
      const layer = document.querySelector(".word-layer.has-deck");
      const letter = layer?.querySelector(".word-title .letter");
      return {
        title: layer?.querySelector(".word-title")?.textContent?.trim() || "",
        letterAnim: letter ? getComputedStyle(letter).animationName : ""
      };
    });
    t.expect(afterSwipe.title).toBe("ephemeral");
    t.expect(afterSwipe.letterAnim).toBe("letter-in");
    t.expect((await readDeck()).count).toBe("2 / 3");
    t.expect((await readDeck()).pct).toBe("67%");

    // 4. Keyboard ArrowRight -> advances to luminous (3/3), keeps entrance animations, and fills progress bar to 100%.
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector(".word-layer.has-deck .word-title")?.textContent?.trim() === "luminous");
    await page.waitForFunction(() => {
      const layer = document.querySelector(".word-layer.has-deck");
      const reveals = layer ? [...layer.querySelectorAll(".reveal")] : [];
      return reveals.length > 0 && reveals.every((el) => el.classList.contains("is-in"));
    });
    const card3Anim = await page.evaluate(() => {
      const letter = document.querySelector(".word-layer.has-deck .word-title .letter");
      return letter ? getComputedStyle(letter).animationName : "";
    });
    t.expect(card3Anim).toBe("letter-in");
    const atLast = await readDeck();
    t.expect(atLast.count).toBe("3 / 3");
    t.expect(atLast.pct).toBe("100%");

    // 5. Boundary pull left on last word -> stays at 3/3 with end boundary notice.
    await dispatchSwipe(280, 120, 6);
    await page.waitForTimeout(80);
    const atEndEdge = await readDeck();
    t.expect(atEndEdge.title).toBe("luminous");
    t.expect(atEndEdge.toast).toContain("末词");

    // 6. Keyboard ArrowLeft -> steps back to ephemeral (2/3), and perf diagnostics capture swipe + word opens.
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelector(".word-layer.has-deck .word-title")?.textContent?.trim() === "ephemeral");
    t.expect((await readDeck()).count).toBe("2 / 3");
    await page.waitForTimeout(500);
    const perfCheck = await page.evaluate(() => {
      const logs = window.TALK_APP?.perfLogs?.() || [];
      const diagRaw = localStorage.getItem("talk.diagnostics.v1") || "[]";
      const diag = JSON.parse(diagRaw);
      return {
        hasSwipeLog: logs.some((entry) => entry.code === "perf.swipe" && entry.word === "ephemeral"),
        hasSwipeDiag: diag.some((entry) => entry.code === "perf.swipe" && String(entry.message || "").includes("ephemeral"))
      };
    });
    t.expect(perfCheck.hasSwipeLog).toBe(true);
    t.expect(perfCheck.hasSwipeDiag).toBe(true);
    await page.evaluate(() => {
      window.TALK_APP?.goHome?.();
      window.TALK_APP?.openWord?.("serendipity");
    });
    await page.waitForFunction(() => {
      try {
        const diag = JSON.parse(localStorage.getItem("talk.diagnostics.v1") || "[]");
        return diag.some((entry) => entry.code === "perf.open" && String(entry.message || "").includes("serendipity"));
      } catch (_) {
        return false;
      }
    }, null, { timeout: 3000 });
    const openPerf = await page.evaluate(() => {
      const logs = window.TALK_APP?.perfLogs?.() || [];
      const diag = JSON.parse(localStorage.getItem("talk.diagnostics.v1") || "[]");
      const exported = window.TALK_APP?.exportDiagText?.() || "";
      return {
        hasOpenLog: logs.some((entry) => entry.code === "perf.open" && entry.word === "serendipity"),
        hasOpenDiag: diag.some((entry) => entry.code === "perf.open" && String(entry.message || "").includes("serendipity")),
        hasFullExport: exported.includes("=== Performance Summary") && exported.includes("serendipity")
      };
    });
    t.expect(openPerf.hasOpenLog).toBe(true);
    t.expect(openPerf.hasOpenDiag).toBe(true);
    t.expect(openPerf.hasFullExport).toBe(true);
    t.expect(page.errors).toEqual([]);
    await page.close();
  });

  s.test("RSS subscriptions manage feeds in Settings, pin editorial dispatch on Home (only when populated), and jump straight into Intensive Reading from Reader RSS drawer", async (state, t) => {
    const page = await state.env.newPage({ viewport: { width: 1280, height: 800 } });

    const essaysXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel>
          <title>Aeon Editorial</title>
          <link>https://aeon.example.org</link>
          <item>
            <title>The Architecture of Slow Reading</title>
            <dc:creator>Clara Vance</dc:creator>
            <link>__ORIGIN__/__rss/article-slow.html</link>
            <pubDate>Sun, 29 Nov 2026 09:00:00 GMT</pubDate>
            <description><![CDATA[<p>Reading slowly is not a retreat from modern life.</p>]]></description>
          </item>
          <item>
            <title>Notes on Everyday Metaphor</title>
            <link>__ORIGIN__/__rss/article-metaphor.html</link>
            <pubDate>Sat, 28 Nov 2026 08:00:00 GMT</pubDate>
            <description><![CDATA[<p>A brief one-sentence RSS summary about everyday metaphor.</p>]]></description>
          </item>
        </channel>
      </rss>`;

    const bbcStyleArticleHtml = `<!DOCTYPE html>
      <html>
        <head>
          <title>Notes on Everyday Metaphor - BBC News</title>
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"NewsArticle","headline":"Notes on Everyday Metaphor","author":{"@type":"Person","name":"Julian Mercer"}}
          </script>
        </head>
        <body>
          <header><nav><a href="/">Home</a><a href="/world">World</a></nav></header>
          <main>
            <article>
              <h1>Notes on Everyday Metaphor</h1>
              <div data-component="text-block">
                <p>Metaphors are quiet scaffolding inside ordinary speech, shaping what feels obvious long before an argument even begins.</p>
              </div>
              <div data-component="subheadline-block">
                <h2>Why hidden images steer public debate</h2>
              </div>
              <div data-component="text-block">
                <p>When journalists describe an economic downturn as a storm rather than a policy choice, readers instinctively brace for weather instead of asking who built the roof.</p>
                <p>Attentive readers learn to spot these load-bearing metaphors and test whether the comparison clarifies or conceals the underlying facts.</p>
              </div>
              <div data-component="links-block">
                <p>Related topics: <a href="/t1">Language</a> <a href="/t2">Media</a></p>
              </div>
            </article>
          </main>
          <footer><p>Copyright © BBC. All rights reserved.</p></footer>
        </body>
      </html>`;

    const emptyXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <title>Silent Dispatch</title>
          <link>https://silent.example.org</link>
        </channel>
      </rss>`;

    await page.route("**/__rss/essays.xml", (route) => {
      const origin = new URL(route.request().url()).origin;
      return route.fulfill({
        status: 200,
        contentType: "application/rss+xml; charset=utf-8",
        body: essaysXml.replaceAll("__ORIGIN__", origin)
      });
    });
    await page.route("**/__rss/article-metaphor.html", (route) => route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: bbcStyleArticleHtml
    }));
    await page.route("**/__rss/empty.xml", (route) => route.fulfill({
      status: 200,
      contentType: "application/rss+xml; charset=utf-8",
      body: emptyXml
    }));

    // 1. Fresh Home: no RSS pinned -> #home-rss must NOT render at all.
    await page.open("/");
    await page.waitForSelector(".search-card");
    t.expect(await page.locator("#home-rss").count()).toBe(0);

    // 2. Open Settings -> Reading: add both feeds (populated + empty) and verify auto-fetch defaults ON.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector("#rss-settings-card");
    t.expect(await page.evaluate(() => Boolean(document.querySelector('[data-action="rss-toggle-autofetch"]')?.checked))).toBe(true);

    const origin = new URL(page.url()).origin;
    await page.fill("#rss-url-input", `${origin}/__rss/empty.xml`);
    await page.click('[data-action="rss-add"]');
    await page.waitForFunction(() => document.querySelectorAll("#rss-settings-card .rss-feed-row").length === 1);

    await page.fill("#rss-url-input", `${origin}/__rss/essays.xml`);
    await page.click('[data-action="rss-add"]');
    await page.waitForFunction(() => document.querySelectorAll("#rss-settings-card .rss-feed-row").length === 2);

    // 3. Pin the EMPTY feed -> Home MUST still hide #home-rss because it has 0 articles.
    const emptyPinBtn = page.locator('#rss-settings-card .rss-feed-row', { hasText: "Silent Dispatch" }).locator('[data-action="rss-pin"]');
    await emptyPinBtn.click();
    await page.waitForTimeout(80);
    t.expect(await page.locator("#home-rss").count()).toBe(0);

    // 4. Pin the POPULATED feed -> Home immediately renders editorial dispatch with latest title & author.
    const essaysPinBtn = page.locator('#rss-settings-card .rss-feed-row', { hasText: "Aeon Editorial" }).locator('[data-action="rss-pin"]');
    await essaysPinBtn.click();
    await page.waitForSelector("#home-rss .rss-dispatch-title");

    // Close settings and verify Home RSS card content & layout order (below recent, above salon).
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(120);
    const homeRss = await page.evaluate(() => {
      const card = document.querySelector("#home-rss");
      const recentR = document.querySelector(".home-recent")?.getBoundingClientRect();
      const rssR = card?.getBoundingClientRect();
      const salonR = document.querySelector("#theme-salon")?.getBoundingClientRect();
      return {
        source: card?.querySelector("h2")?.textContent?.trim() || "",
        title: card?.querySelector(".rss-dispatch-title")?.textContent?.trim() || "",
        byline: card?.querySelector(".rss-dispatch-byline")?.textContent?.trim() || "",
        betweenRecentAndSalon: Boolean(recentR && rssR && salonR && rssR.top >= recentR.bottom - 1 && salonR.top >= rssR.bottom - 1)
      };
    });
    t.expect(homeRss.source).toBe("Aeon Editorial");
    t.expect(homeRss.title).toBe("The Architecture of Slow Reading");
    t.expect(homeRss.byline).toContain("Clara Vance");
    t.expect(homeRss.betweenRecentAndSalon).toBe(true);

    // 5. Switch to Intensive Reader -> open RSS drawer -> click summary-only article -> auto-fetches full BBC-style web body & strips footer/related noise!
    await page.click('.module-btn[data-module="reader"]');
    await page.waitForSelector(".reader-rss-entry");
    await page.click('[data-reader-action="rss-open-modal"]');
    await page.waitForSelector(".reader-rss-sheet");
    const modalArticles = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".reader-rss-article-title")).map((el) => el.textContent.trim())
    );
    t.expect(modalArticles).toEqual([
      "The Architecture of Slow Reading",
      "Notes on Everyday Metaphor"
    ]);

    await page.locator('.reader-rss-article', { hasText: "Notes on Everyday Metaphor" }).click();
    await page.waitForSelector(".pdf-sheet .pdf-en-prose");
    const readerDoc = await page.evaluate(() => {
      const arts = window.__TALK_BRIDGE__?.getAllRssArticles?.() || [];
      const meta = arts.find((a) => a.title === "Notes on Everyday Metaphor");
      return {
        allText: Array.from(document.querySelectorAll(".pdf-en-prose")).map((el) => el.textContent).join("\n"),
        headings: Array.from(document.querySelectorAll(".pdf-heading")).map((el) => el.textContent.trim()),
        cachedAuthor: meta?.author || "",
        hasCachedFull: Boolean(meta?.fullContent && meta.fullContent.length > 250)
      };
    });
    t.expect(readerDoc.allText).toContain("Metaphors are quiet scaffolding inside ordinary speech");
    t.expect(readerDoc.allText).toContain("describe an economic downturn as a storm");
    t.expect(readerDoc.allText).toContain("test whether the comparison clarifies or conceals");
    t.expect(readerDoc.allText.includes("Copyright")).toBe(false);
    t.expect(readerDoc.allText.includes("Related topics")).toBe(false);
    t.expect(readerDoc.headings).toContain("Why hidden images steer public debate");
    t.expect(readerDoc.cachedAuthor).toBe("Julian Mercer");
    t.expect(readerDoc.hasCachedFull).toBe(true);
    t.expect(page.errors).toEqual([]);
    await page.close();
  });

  s.test("neo craft audit: headword letters stay visible under reduced motion, daily watermark tracks word initial, and sheet supports drag-to-dismiss", async (state, t) => {
    const page = await state.env.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce"
    });
    await page.open("/");

    // 1. Daily word watermark data-initial must match the rendered daily word's first letter.
    const dailyCheck = await page.evaluate(() => {
      const btn = document.querySelector(".daily");
      const word = btn?.querySelector(".daily-word")?.textContent?.trim() || "";
      const initial = btn?.getAttribute("data-initial") || "";
      return { word, initial, expected: word ? word[0].toUpperCase() : "" };
    });
    t.expect(dailyCheck.word.length).toBeGreaterThan(0);
    t.expect(dailyCheck.initial).toBe(dailyCheck.expected);

    // 2. Open Settings sheet on mobile -> kicker & title stack vertically without collision,
    //    small downward drag snaps back, and large downward drag dismisses cleanly.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.waitForTimeout(80);

    const headerLayout = await page.evaluate(() => {
      const kicker = document.querySelector(".sheet-head-left .mono")?.getBoundingClientRect();
      const title = document.querySelector(".sheet-head-left .sheet-title")?.getBoundingClientRect();
      const dir = getComputedStyle(document.querySelector(".sheet-head-left")).flexDirection;
      return {
        dir,
        stackedWithoutOverlap: Boolean(kicker && title && title.top >= kicker.bottom - 1)
      };
    });
    t.expect(headerLayout).toEqual({ dir: "column", stackedWithoutOverlap: true });

    // Small downward drag (32px) should snap back and keep sheet open.
    await page.evaluate(() => {
      const handle = document.querySelector(".sheet-handle");
      const rect = handle.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, button: 0, clientX: x, clientY: y }));
      handle.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 1, clientX: x, clientY: y + 32 }));
      handle.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1, clientX: x, clientY: y + 32 }));
    });
    await page.waitForTimeout(100);
    t.expect(await page.locator("#overlay-root .sheet.show").count()).toBe(1);

    // Large downward drag (220px) should dismiss the sheet cleanly.
    await page.evaluate(() => {
      const handle = document.querySelector(".sheet-handle");
      const rect = handle.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 2, button: 0, clientX: x, clientY: y }));
      handle.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 2, clientX: x, clientY: y + 110 }));
      handle.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 2, clientX: x, clientY: y + 220 }));
      handle.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 2, clientX: x, clientY: y + 220 }));
    });
    await page.waitForTimeout(360);
    t.expect(await page.locator("#overlay-root .sheet:not([hidden])").count()).toBe(0);

    // 3. Navigate to a word page under prefers-reduced-motion: reduce -> every .word-title .letter must be opacity: 1.
    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    await page.waitForTimeout(120);

    const headwordVisibility = await page.evaluate(() => {
      const title = document.querySelector('[data-page="word"] .word-title');
      const letters = Array.from(title?.querySelectorAll(".letter") || []);
      return {
        text: title?.textContent?.trim() || "",
        titleOpacity: title ? getComputedStyle(title).opacity : "",
        letterCount: letters.length,
        hiddenLetters: letters.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length
      };
    });
    t.expect(headwordVisibility.text.toLowerCase()).toBe("serendipity");
    t.expect(headwordVisibility.titleOpacity).toBe("1");
    t.expect(headwordVisibility.letterCount).toBe(11);
    t.expect(headwordVisibility.hiddenLetters).toBe(0);

    // 4. Chunk page under prefers-reduced-motion: reduce -> exact textContent ("take off") & all .letter visible.
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="chunk"] .chunk-title');
    await page.waitForTimeout(120);

    const chunkVisibility = await page.evaluate(() => {
      const title = document.querySelector('[data-page="chunk"] .chunk-title');
      const letters = Array.from(title?.querySelectorAll(".letter") || []);
      return {
        text: title?.textContent || "",
        letterCount: letters.length,
        wordGroups: title?.querySelectorAll(".letter-word").length || 0,
        hiddenLetters: letters.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length
      };
    });
    t.expect(chunkVisibility).toEqual({
      text: "take off",
      letterCount: 7,
      wordGroups: 2,
      hiddenLetters: 0
    });
    t.expect(page.errors).toEqual([]);
    await page.close();

    // 5. Normal motion mode -> both word and chunk titles animate with letter-in.
    const motionPage = await state.env.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "no-preference"
    });
    await motionPage.open("/");
    await motionPage.fill("#search-input", "take off");
    await motionPage.click(".search-submit");
    await motionPage.waitForSelector('[data-page="chunk"] .chunk-title .letter');
    // Re-open cached chunk from Home (direct cache hit, not skeleton->soft swap) to observe letter-in.
    await motionPage.open("/");
    await motionPage.fill("#search-input", "take off");
    await motionPage.click(".search-submit");
    await motionPage.waitForSelector('[data-page="chunk"] .chunk-title .letter');
    const chunkAnim = await motionPage.evaluate(() =>
      getComputedStyle(document.querySelector('[data-page="chunk"] .chunk-title .letter')).animationName
    );
    t.expect(chunkAnim).toBe("letter-in");

    await motionPage.open("/");
    await motionPage.fill("#search-input", "serendipity");
    await motionPage.click(".search-submit");
    await motionPage.waitForSelector('[data-page="word"] .word-title .letter');
    // Re-open cached word from Home (direct cache hit, not skeleton->soft swap) to observe letter-in.
    await motionPage.open("/");
    await motionPage.fill("#search-input", "serendipity");
    await motionPage.click(".search-submit");
    await motionPage.waitForSelector('[data-page="word"] .word-title .letter');
    const wordAnim = await motionPage.evaluate(() =>
      getComputedStyle(document.querySelector('[data-page="word"] .word-title .letter')).animationName
    );
    t.expect(wordAnim).toBe("letter-in");
    t.expect(motionPage.errors).toEqual([]);
    await motionPage.close();
  });

  s.test("English UI mode translates Home, Settings, Reader & Word chrome cleanly and restores Chinese losslessly", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");

    // Switch to English via Settings -> Appearance -> English.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="en"]');
    await page.waitForTimeout(80);

    // Module bar must translate all 3 workspaces including Reader (精读).
    const moduleLabels = await page.locator(".module-btn").allInnerTexts();
    t.expect(moduleLabels).toEqual(["Dictionary", "Translate", "Reader"]);

    // Settings footer & tabs should have no leftover Chinese chrome.
    const settingsTabs = await page.locator(".settings-tab").allInnerTexts();
    t.expect(settingsTabs.some((txt) => /[\u4e00-\u9fff]/.test(txt))).toBe(false);

    // Close settings and verify Home + Reader chrome are translated.
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(100);
    t.expect(await page.evaluate(() => document.title)).toContain("English, in context");

    // Typing into search input in English mode must keep detect label in English (no Chinese flicker).
    await page.fill("#search-input", "ephemeral");
    const detectLabel = await page.locator("#detect-label").innerText();
    t.expect(/[\u4e00-\u9fff]/.test(detectLabel)).toBe(false);

    // Open Reader workspace and verify its chrome has no untranslated Chinese headings/buttons.
    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForSelector(".reader-page");
    await page.waitForTimeout(80);
    const readerChrome = await page.evaluate(() => ({
      eyebrow: document.querySelector(".reader-eyebrow")?.textContent?.trim() || "",
      title: document.querySelector(".reader-title")?.textContent?.trim() || "",
      startBtn: document.querySelector('[data-reader-action="start-read"]')?.textContent?.trim() || ""
    }));
    t.expect(/[\u4e00-\u9fff]/.test(readerChrome.eyebrow)).toBe(false);
    t.expect(/[\u4e00-\u9fff]/.test(readerChrome.title)).toBe(false);
    t.expect(readerChrome.startBtn).toBe("Start reading");

    // Switch back to Chinese and verify exact restoration of module labels & title.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.waitForTimeout(80);
    const zhModules = await page.locator(".module-btn").allInnerTexts();
    t.expect(zhModules).toEqual(["词典", "翻译", "精读"]);
    t.expect(page.errors).toEqual([]);
  });

  s.test("Pure English mode eliminates all Chinese across Home, Salon, Word, Rewrite, Reader & Reverse while expanding English typography inside the same shell width", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");

    // Measure baseline shell width & Salon gloss font-size in Chinese mode.
    const zhMetrics = await page.evaluate(() => ({
      shellWidth: Math.round(document.querySelector(".app")?.getBoundingClientRect().width || 0),
      salonGlossSize: parseFloat(getComputedStyle(document.querySelector(".poster-lead-gloss")).fontSize)
    }));

    // Measure baseline Word page English typography in Chinese mode.
    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    const zhWordMetrics = await page.evaluate(() => ({
      senseEnSize: parseFloat(getComputedStyle(document.querySelector(".sense-en")).fontSize),
      exampleEnSize: parseFloat(getComputedStyle(document.querySelector(".example-en")).fontSize)
    }));
    await page.click('[data-action="back"]');
    await page.waitForSelector('[data-page="home"]');

    // Switch to Pure English via Settings -> Appearance -> Pure English.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.waitForTimeout(100);

    const langState = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      mode: document.documentElement.dataset.langMode,
      sheetHasCjk: /[\u4e00-\u9fff]/.test(document.querySelector(".sheet")?.innerText || "")
    }));
    t.expect(langState).toEqual({ lang: "en", mode: "pure-en", sheetHasCjk: false });

    // Switching tabs inside Pure English Settings must keep .sheet-head & .settings-tabs in English.
    for (const tabId of ["reading", "data", "model", "appearance"]) {
      await page.click(`[data-action="settings-tab"][data-tab="${tabId}"]`);
      const tabHasCjk = await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.querySelector(".sheet")?.innerText || ""));
      t.expect(tabHasCjk).toBe(false);
    }

    // Close settings, reload in Pure English, reopen Settings & switch tabs: zero CJK allowed anywhere in .sheet!
    await page.click('[data-action="save-settings"]');
    await page.reload();
    await page.waitForSelector('[data-page="home"]');
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    for (const tabId of ["reading", "appearance", "data"]) {
      await page.click(`[data-action="settings-tab"][data-tab="${tabId}"]`);
      const afterReloadCjk = await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.querySelector(".sheet")?.innerText || ""));
      t.expect(afterReloadCjk).toBe(false);
    }

    // Close settings and verify Home (Daily Word + Theme Salon) has zero Chinese & larger Salon English.
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(100);
    const homeCheck = await page.evaluate(() => ({
      hasCjk: /[\u4e00-\u9fff]/.test(document.body.innerText),
      shellWidth: Math.round(document.querySelector(".app")?.getBoundingClientRect().width || 0),
      salonTitle: document.querySelector(".poster-title")?.textContent?.trim() || "",
      salonGlossSize: parseFloat(getComputedStyle(document.querySelector(".poster-lead-gloss")).fontSize)
    }));
    t.expect(homeCheck.hasCjk).toBe(false);
    t.expect(homeCheck.shellWidth).toBe(zhMetrics.shellWidth);
    t.expect(homeCheck.salonTitle.length > 0).toBe(true);
    t.expect(homeCheck.salonGlossSize > zhMetrics.salonGlossSize).toBe(true);

    // Word page: zero Chinese, no .sense-zh / .example-zh / .l2-toggle-pill, larger English sense & example.
    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    await page.waitForTimeout(80);
    const wordCheck = await page.evaluate(() => ({
      hasCjk: /[\u4e00-\u9fff]/.test(document.body.innerText),
      senseZhCount: document.querySelectorAll(".sense-zh").length,
      exampleZhCount: document.querySelectorAll(".example-zh").length,
      l2ToggleVisible: Boolean(document.querySelector(".l2-toggle-pill")),
      senseEnSize: parseFloat(getComputedStyle(document.querySelector(".sense-en")).fontSize),
      exampleEnSize: parseFloat(getComputedStyle(document.querySelector(".example-en")).fontSize)
    }));
    t.expect(wordCheck.hasCjk).toBe(false);
    t.expect(wordCheck.senseZhCount).toBe(0);
    t.expect(wordCheck.exampleZhCount).toBe(0);
    t.expect(wordCheck.l2ToggleVisible).toBe(false);
    t.expect(wordCheck.senseEnSize > zhWordMetrics.senseEnSize).toBe(true);
    t.expect(wordCheck.exampleEnSize > zhWordMetrics.exampleEnSize).toBe(true);

    // Translator -> Multi-Register English Studio: zero Chinese.
    await page.click('[data-action="back"]');
    await page.waitForSelector('[data-page="home"]');
    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForSelector(".translator-page");
    await page.waitForTimeout(80);
    t.expect(await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.body.innerText))).toBe(false);

    // Intensive Reader + Built-in Sample article: zero Chinese, no bilingual Chinese cards.
    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForSelector(".reader-page");
    await page.waitForTimeout(80);
    t.expect(await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.body.innerText))).toBe(false);
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-cover");
    await page.waitForTimeout(100);
    const readerDocCheck = await page.evaluate(() => ({
      hasCjk: /[\u4e00-\u9fff]/.test(document.body.innerText),
      zhCards: document.querySelectorAll(".pdf-zh-card").length,
      primaryEnCover: Boolean(document.querySelector(".pdf-cover-title-en--primary"))
    }));
    t.expect(readerDocCheck).toEqual({ hasCjk: false, zhCards: 0, primaryEnCover: true });

    // Switch back to Chinese and verify lossless live restoration across chrome & active Reader article.
    await page.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.waitForTimeout(120);
    t.expect(await page.evaluate(() => document.documentElement.dataset.langMode)).toBe("zh");
    t.expect(await page.locator(".module-btn").allInnerTexts()).toEqual(["词典", "翻译", "精读"]);
    t.expect(await page.evaluate(() => document.querySelectorAll(".pdf-zh-card").length > 0)).toBe(true);
    t.expect(page.errors).toEqual([]);
  });

  s.test("Cloud Sync supports GitHub Gist & Google Drive UI, enforces two-step confirmation with danger gate, and hydrates uncached wordbook terms", async (state, t) => {
    const page = await state.env.newPage();
    let storedGist = {
      id: "gist-mock-001",
      updated_at: "2026-12-02T12:00:00Z",
      files: {
        "talk-sync-manifest.json": {
          content: JSON.stringify({
            app: "talk.",
            schemaVersion: 1,
            meta: {
              exportedAt: "2026-12-02T12:00:00Z",
              deviceName: "Remote Laptop",
              wordCount: 2,
              bookCount: 2,
              cacheCount: 1,
              readerDocCount: 0,
              readerBlockCount: 0,
              includeReader: true
            },
            encodings: { cache: "json", reader: "json" }
          })
        },
        "talk-sync-wordbooks.json": {
          content: JSON.stringify({
            version: 1,
            books: [
              { id: "dense-stacks", name: "密集书库", system: true, items: [] },
              { id: "tax:econ-work", name: "商业与职场", taxonomy: true, updatedAt: 2000, items: [
                { term: "subsidy", addedAt: 1000, updatedAt: 2000 },
                { term: "tariff", addedAt: 1100, updatedAt: 2000 }
              ] }
            ]
          })
        },
        "talk-sync-cache.txt": {
          content: JSON.stringify([
            {
              key: "subsidy",
              at: 2000,
              detail: "deep",
              schema: 2,
              data: {
                word: "subsidy",
                phonetic: "/ˈsʌb.sɪ.di/",
                pos: "n.",
                short: "Financial aid granted by a government.",
                translation: "补贴；津贴",
                posGroups: [{ pos: "n.", senses: [{ en: "Financial aid granted by a government.", zh: "补贴；津贴" }] }],
                examples: [{ en: "Farmers received a modest subsidy.", zh: "农民获得了一笔补贴。" }]
              }
            }
          ])
        }
      }
    };

    await page.route("https://api.github.com/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.endsWith("/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ login: "mock-user" }) });
      }
      if (url.includes("/gists?per_page=")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([storedGist]) });
      }
      if (url.includes("/gists/gist-mock-001") && method === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(storedGist) });
      }
      if (url.includes("/gists/gist-mock-001") && method === "PATCH") {
        const body = JSON.parse(route.request().postData() || "{}");
        storedGist = { ...storedGist, updated_at: "2026-12-02T12:05:00Z", files: { ...storedGist.files, ...(body.files || {}) } };
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(storedGist) });
      }
      return route.fulfill({ status: 404, body: "{}" });
    });

    await page.open("/");

    // Seed local wordbook with "subsidy" (uncached!) + "localword" (local-only).
    await page.evaluate(() => {
      window.TALK_WORDBOOKS.addTerm("subsidy", "dense-stacks");
      window.TALK_WORDBOOKS.addTerm("localword", "dense-stacks");
    });

    // Open Settings -> Data -> Cloud Sync.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="data"]');
    await page.waitForSelector("#cloud-sync-card");

    // Expand collapsed "More options & backup" disclosure before switching provider.
    const syncMore = page.locator("#cloud-sync-card details.sync-more");
    if (await syncMore.count() && !(await syncMore.evaluate((el) => el.open))) {
      await syncMore.locator("> summary").click();
    }

    // Switching to Google Drive renders 1-click zero-input Sign in button when built-in Client ID is configured; switch back to GitHub 2-step guide.
    await page.click('[data-action="sync-provider"][data-provider="gdrive"]');
    await page.waitForSelector('[data-action="sync-gdrive-auth"]');
    t.expect(await page.locator("#sync-gdrive-client-id").count()).toBe(0);
    await page.click('[data-action="sync-provider"][data-provider="github"]');
    await page.waitForSelector(".sync-wizard");
    await page.fill("#sync-github-token", "ghp_mock_test_token_123456");

    // Connect succeeds and transitions cleanly into the Connected Card with Push / Pull actions + active corner cloud icon.
    await page.click('[data-action="cloud-sync-test"]');
    await page.waitForSelector(".sync-connected-bar");
    t.expect(await page.locator("#cloud-sync-status").innerText()).toContain("mock-user");
    t.expect(await page.evaluate(() => {
      const el = document.getElementById("cloud-corner");
      return Boolean(el && !el.hidden && el.classList.contains("is-active"));
    })).toBe(true);

    // Click Pull -> opens mandatory Two-Step Confirmation sheet (nothing written yet!).
    await page.click('[data-action="cloud-sync-prepare"][data-direction="pull"]');
    await page.waitForSelector(".sync-confirm-sheet");
    const confirmText = await page.locator(".sync-confirm-sheet").innerText();
    t.expect(confirmText).toContain("二次确认");
    t.expect(confirmText).toContain("1 空白补齐");

    // Switching to Force Overwrite locks confirm button until danger checkbox is checked.
    await page.click('[data-action="cloud-sync-mode"][data-mode="overwrite"]');
    await page.waitForSelector("#sync-danger-ack");
    t.expect(await page.locator('[data-action="cloud-sync-commit"]').isDisabled()).toBe(true);
    await page.click("#sync-danger-ack");
    t.expect(await page.locator('[data-action="cloud-sync-commit"]').isDisabled()).toBe(false);

    // Switch back to safe Complementary Merge and commit Pull!
    await page.click('[data-action="cloud-sync-mode"][data-mode="merge"]');
    await page.click('[data-action="cloud-sync-commit"]');
    await page.waitForSelector("#cloud-sync-card");

    // Verify local wordbook kept localword, added tariff, promoted subsidy -> tax:econ-work, AND hydrated subsidy cache!
    const afterPull = await page.evaluate(() => ({
      hasLocalword: window.TALK_WORDBOOKS.hasTerm("localword"),
      hasTariff: window.TALK_WORDBOOKS.hasTerm("tariff"),
      subsidyBookId: window.TALK_WORDBOOKS.findBookOf("subsidy")?.id || "",
      subsidyCached: window.__TALK_BRIDGE__?.isWordCached?.("subsidy") || false
    }));
    t.expect(afterPull).toEqual({
      hasLocalword: true,
      hasTariff: true,
      subsidyBookId: "tax:econ-work",
      subsidyCached: true
    });

    // Click Push -> verify Two-Step Confirmation and successful commit.
    await page.click('[data-action="cloud-sync-prepare"][data-direction="push"]');
    await page.waitForSelector(".sync-confirm-sheet");
    await page.click('[data-action="cloud-sync-commit"]');
    await page.waitForSelector("#cloud-sync-card");
    t.expect(await page.locator("#cloud-sync-status").innerText()).toContain("已推送到云端");

    // Verify APK OAuth Bridge runs synchronously from index.html, exposes intent:// return,
    // strips location.hash, and does NOT swallow the APK token into the website's own storage.
    const origin = new URL(page.url()).origin;
    await page.evaluate(() => localStorage.removeItem("talk.model.v1"));
    await page.goto("about:blank");
    await page.goto(`${origin}/#access_token=ya29.apkbridge&expires_in=3600&state=talk-gdrive-sync-apk%3Aapp.wundermiku.talk`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".apk-oauth-bridge .apk-oauth-bridge-btn");
    const bridgeInfo = await page.evaluate(() => ({
      hash: window.location.hash,
      handled: Boolean(window.__TALK_APK_OAUTH_BRIDGE_HANDLED__),
      intentHref: document.querySelector(".apk-oauth-bridge-btn")?.getAttribute("href") || "",
      schemeHref: document.querySelector(".apk-oauth-bridge-alt")?.getAttribute("href") || "",
      storedRaw: localStorage.getItem("talk.model.v1") || ""
    }));
    t.expect(bridgeInfo.hash.includes("access_token")).toBe(false);
    t.expect(bridgeInfo.handled).toBe(true);
    t.expect(bridgeInfo.intentHref).toContain("intent://oauth-callback?");
    t.expect(bridgeInfo.intentHref).toContain("#Intent;scheme=app.wundermiku.talk;package=app.wundermiku.talk;end");
    t.expect(bridgeInfo.schemeHref).toContain("app.wundermiku.talk://oauth-callback?");
    t.expect(bridgeInfo.storedRaw.includes("ya29.apkbridge")).toBe(false);
    t.expect(page.errors).toEqual([]);
  });

  s.test("Cloud Vault saves local model key encrypted, activates proxy with zero local key, and deletes cleanly", async (state, t) => {
    const page = await state.env.newPage();
    let remoteProfiles = [];
    let pingHits = 0;

    await page.route("https://vault.mock.test/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const method = req.method();
      if (url.pathname === "/api/v1/vault/profiles" && method === "GET") {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, profiles: remoteProfiles }) });
        return;
      }
      if (url.pathname === "/api/v1/vault/profiles" && method === "PUT") {
        const body = JSON.parse(req.postData() || "{}");
        const saved = {
          id: body.id || "vp_mock01",
          name: body.name,
          provider: body.provider,
          baseUrl: body.baseUrl || "",
          model: body.model,
          keyMask: "sk-…test",
          enableThinking: Boolean(body.enableThinking),
          thinkingBudget: Number(body.thinkingBudget) || 0,
          updatedAt: Date.now()
        };
        remoteProfiles = [saved, ...remoteProfiles.filter((p) => p.id !== saved.id)];
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, profile: saved }) });
        return;
      }
      if (url.pathname.startsWith("/api/v1/vault/profiles/") && method === "DELETE") {
        const id = decodeURIComponent(url.pathname.split("/").pop() || "");
        remoteProfiles = remoteProfiles.filter((p) => p.id !== id);
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id }) });
        return;
      }
      if (url.pathname === "/api/v1/llm/ping" && method === "POST") {
        pingHits += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, text: "OK", ms: 42 }) });
        return;
      }
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Not mocked" }) });
    });

    await page.open("/");
    // Seed a valid Talk Cloud session pointing at the mocked vault origin.
    await page.evaluate(() => {
      localStorage.setItem("talk.cloudSync.v1", JSON.stringify({
        provider: "cloudrun",
        cloudRunUrl: "https://vault.mock.test",
        cloudRunSessionToken: "sess_mock_vault_token_123456",
        cloudRunSessionExpiresAt: Date.now() + 86_400_000,
        cloudRunGoogleEmail: "owner@example.com",
        cloudRunVaultProfileId: ""
      }));
    });
    await page.reload();
    await page.waitForSelector('[data-page="home"]');
    await page.evaluate(() => { window.confirm = () => true; });

    await page.click('[data-action="settings"]');
    await page.waitForSelector("#cloud-vault-card");
    await page.click('#cloud-vault-card > summary');
    await page.waitForSelector('[data-action="vault-upload-current"]');

    // Upload current local model profile into Cloud Vault (never stores plaintext in response).
    await page.click('[data-action="vault-upload-current"]');
    await page.waitForSelector('[data-action="vault-use"][data-vault-id="vp_mock01"]');
    t.expect(remoteProfiles.length).toBe(1);
    t.expect(await page.locator("#cloud-vault-card").innerText()).toContain("sk-…test");

    // Activate Cloud Vault proxy & test connection through Worker ping endpoint.
    await page.click('#cloud-vault-card .provider-edit[data-action="vault-use"]');
    await page.waitForFunction(() => document.querySelector("#api-test-status")?.innerText.includes("云端"));
    await page.click('[data-action="test-connection"]');
    await page.waitForFunction(() => document.querySelector("#api-test-status")?.innerText.includes("已连接"));
    t.expect(pingHits).toBe(1);

    // Confirm zero-local-key mode still reports configured and deletes cleanly.
    const storedAfterUse = await page.evaluate(() => JSON.parse(localStorage.getItem("talk.cloudSync.v1") || "{}").cloudRunVaultProfileId);
    t.expect(storedAfterUse).toBe("vp_mock01");
    await page.click('[data-action="vault-delete"][data-vault-id="vp_mock01"]');
    await page.waitForFunction(() => document.querySelectorAll('#cloud-vault-card .provider-row').length === 0);
    const storedAfterDel = await page.evaluate(() => JSON.parse(localStorage.getItem("talk.cloudSync.v1") || "{}").cloudRunVaultProfileId);
    t.expect(storedAfterDel).toBe("");
    t.expect(page.errors).toEqual([]);
  });

  s.test("Unified bilingual cache stores one entry across zh/en/pure-en, supplements missing side on switch, and prevents streaming loading flicker", async (state, t) => {
    const page = await state.env.newPage();
    let wordHits = 0;
    let supplementHits = 0;

    const fullResilient = {
      kind: "word",
      word: "resilient",
      phonetic: "/rɪˈzɪl.i.ənt/",
      level: "B2",
      register: "common",
      short: "Able to recover quickly from hardship or shock.",
      translation: "有韧性的；能迅速恢复的",
      note: "常形容人或系统在受挫后迅速反弹。",
      noteEn: "Often describes people or systems bouncing back after adversity.",
      posGroups: [{
        pos: "adj.",
        senses: [{ en: "Able to recover quickly from hardship.", zh: "有韧性的；能迅速恢复的", tag: "核心义", tagEn: "core" }]
      }],
      family: [{ word: "resilience", pos: "n.", gloss: "韧性", glossEn: "ability to bounce back" }],
      synonyms: [],
      antonyms: [],
      examples: [{ en: "She remained resilient throughout the crisis.", zh: "她在危机中始终保持韧性。" }],
      collocations: ["resilient spirit"],
      memory: "re- 回 + salire 跳 → 弹回来。",
      memoryEn: "re- back + salire leap -> springing back.",
      origin: {
        root: "re- + salire（跳）",
        rootEn: "re- + salire (to leap)",
        original: "向后弹回",
        originalEn: "to leap back",
        story: "源自拉丁语 resilire，意为弹回。",
        storyEn: "From Latin resilire, meaning to spring back.",
        stages: []
      }
    };

    await page.route("**/__mock/chat/completions", async (route) => {
      const body = JSON.parse(route.request().postData() || "{}");
      const sys = String(body.messages?.[0]?.content || "");
      const userText = String(body.messages?.[1]?.content || "");

      if (sys.includes("双语词条补全助手")) {
        supplementHits += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            choices: [{
              message: {
                content: JSON.stringify({
                  noteEn: "Subtle difference that gives something depth.",
                  memoryEn: "nuance shares a root with cloud-shading.",
                  origin: { rootEn: "nubes (cloud)", originalEn: "a shade of cloud", storyEn: "Borrowed from French nuance, meaning subtle shading.", stages: [] }
                })
              }
            }]
          })
        });
        return;
      }

      if (userText.includes('"task":"themes"')) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            choices: [{
              message: {
                content: JSON.stringify({
                  examplesByTheme: {
                    paper: [{ en: "Resilient minds adapt quickly.", zh: "有韧性的人适应得很快。" }]
                  }
                })
              }
            }]
          })
        });
        return;
      }

      if (userText.includes('"task":"word"') && userText.includes('"query":"resilient"')) {
        wordHits += 1;
        const jsonStr = JSON.stringify(fullResilient);
        const mid = Math.floor(jsonStr.length / 2);
        const sse = [
          `data: ${JSON.stringify({ choices: [{ delta: { content: jsonStr.slice(0, mid) } }] })}\n\n`,
          `data: ${JSON.stringify({ choices: [{ delta: { content: jsonStr.slice(mid) } }] })}\n\n`,
          "data: [DONE]\n\n"
        ].join("");
        await route.fulfill({
          status: 200,
          contentType: "text/event-stream",
          body: sse
        });
        return;
      }

      // Legacy Chinese-only word lookup for "halcyon"
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                kind: "word",
                word: "halcyon",
                phonetic: "/ˈhæl.si.ən/",
                level: "C2",
                register: "literary",
                short: "Calm, peaceful, and happy, often in the past.",
                translation: "宁静祥和的；黄金岁月的",
                note: "中文使用提示：出自希腊神话翠鸟平息海浪的典故。",
                posGroups: [{ pos: "adj.", senses: [{ en: "Calm and peaceful.", zh: "宁静祥和的", tag: "核心义" }] }],
                family: [],
                synonyms: [],
                antonyms: [],
                examples: [{ en: "She recalled those halcyon days by the sea.", zh: "她回忆起海边那段宁静美好的岁月。" }],
                collocations: ["halcyon days"],
                memory: "联想海面风平浪静的日子。",
                origin: { root: "halkyon（翠鸟）", original: "翠鸟", story: "源自希腊神话，翠鸟筑巢时大海风平浪静。", stages: [] }
              })
            }
          }]
        })
      });
    });

    await page.open("/");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.waitForTimeout(80);
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".search-input");

    // Watch #live-preview & #loading-status-text during streaming in Pure English mode: zero Chinese allowed!
    await page.evaluate(() => {
      window.__cjkPreviewSpotted = false;
      const obs = new MutationObserver(() => {
        const preview = document.querySelector("#live-preview")?.innerText || "";
        const status = document.querySelector("#loading-status-text")?.textContent || "";
        if (/[\u4e00-\u9fff]/.test(preview) || /[\u4e00-\u9fff]/.test(status)) {
          window.__cjkPreviewSpotted = true;
        }
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await page.fill("#search-input", "resilient");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    t.expect(await page.evaluate(() => window.__cjkPreviewSpotted)).toBe(false);
    t.expect(await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.body.innerText))).toBe(false);
    t.expect(wordHits).toBe(1);

    // Switch Pure English -> 中文 -> English across Home settings and reopen resilient: ZERO new model requests, single cache entry!
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.waitForTimeout(80);
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(80);
    await page.fill("#search-input", "resilient");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-gloss');
    t.expect(await page.locator('[data-page="word"] .word-gloss').innerText()).toContain("有韧性的");
    t.expect(wordHits).toBe(1);

    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="en"]');
    await page.waitForTimeout(80);
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(80);
    await page.fill("#search-input", "resilient");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .hero-note');
    t.expect(await page.locator('[data-page="word"] .hero-note').innerText()).toContain("adversity");
    t.expect(wordHits).toBe(1);

    // Verify IndexedDB / Cache Dashboard only holds ONE entry for resilient (not 3 separate entries).
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="data"]');
    await page.click('[data-action="open-cache"]');
    await page.waitForSelector("#cache-dashboard");
    const cacheItems = await page.locator("#cache-dashboard .cache-word-item strong").allInnerTexts();
    t.expect(cacheItems.filter((w) => w.toLowerCase() === "resilient").length).toBe(1);
    await page.click('.sheet [data-action="close-sheet"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

    // Now test supplementing a legacy Chinese-only entry ("halcyon") when switched to Pure English.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.waitForTimeout(80);
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector('[data-page="home"]');
    await page.fill("#search-input", "halcyon");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    t.expect(await page.locator('[data-page="word"] .hero-note').innerText()).toContain("中文使用提示");

    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.waitForTimeout(80);
    await page.click('[data-action="save-settings"]');
    await page.fill("#search-input", "halcyon");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .hero-note');
    await page.waitForFunction(() => !/[\u4e00-\u9fff]/.test(document.body.innerText));
    t.expect(supplementHits).toBe(1);
    t.expect(await page.evaluate(() => /[\u4e00-\u9fff]/.test(document.body.innerText))).toBe(false);
    t.expect(await page.locator('[data-page="word"] .hero-note').innerText()).toContain("Subtle difference");
    t.expect(page.errors).toEqual([]);
  });

  s.test("Pure English mode loads self-hosted Fraunces + Newsreader literary serif pairing with CJK & IPA fallback protection", async (state, t) => {
    const page = await state.env.newPage({ config: null });
    const externalFontRequests = [];
    page.on("request", (req) => {
      const url = req.url();
      if ((req.resourceType() === "font" || /\.(woff2?|ttf|otf)(\?|$)/i.test(url)) && !url.startsWith(state.env.server.origin)) {
        externalFontRequests.push(url);
      }
    });

    await page.open("/");

    // 1. Default Chinese mode does not apply Pure English serif fonts.
    const zhFonts = await page.evaluate(() => ({
      bodyFont: getComputedStyle(document.body).fontFamily,
      heroFont: getComputedStyle(document.querySelector(".home-title")).fontFamily,
      readyAttr: document.documentElement.dataset.pureEnFonts || ""
    }));
    t.expect(zhFonts.bodyFont.includes("TalkNewsreader")).toBe(false);
    t.expect(zhFonts.heroFont.includes("TalkFraunces")).toBe(false);
    t.expect(zhFonts.readyAttr).toBe("");

    // 2. Switch to Pure English and wait for self-hosted WOFF2 faces to finish loading.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });
    await page.waitForFunction(() => document.documentElement.dataset.pureEnFonts === "ready");
    await page.evaluate(() => document.fonts.ready);

    // 3. Verify loaded @font-face families & strict Latin unicode-range exclusion of CJK & IPA.
    const fontStatus = await page.evaluate(() => {
      const faces = [...document.fonts].map((f) => ({
        family: f.family.replace(/["']/g, ""),
        style: f.style,
        status: f.status,
        unicodeRange: f.unicodeRange || ""
      }));
      const loadedOf = (family, style) => faces.some((f) => f.family === family && f.style === style && f.status === "loaded");
      const excludesCjkAndIpa = faces
        .filter((f) => f.family === "TalkFraunces" || f.family === "TalkNewsreader")
        .every((f) => !/4E00|3400|0250/i.test(f.unicodeRange));
      return {
        frauncesNormal: loadedOf("TalkFraunces", "normal"),
        frauncesItalic: loadedOf("TalkFraunces", "italic"),
        newsreaderNormal: loadedOf("TalkNewsreader", "normal"),
        newsreaderItalic: loadedOf("TalkNewsreader", "italic"),
        excludesCjkAndIpa
      };
    });
    t.expect(fontStatus).toEqual({
      frauncesNormal: true,
      frauncesItalic: true,
      newsreaderNormal: true,
      newsreaderItalic: true,
      excludesCjkAndIpa: true
    });
    t.expect(externalFontRequests).toEqual([]);

    // 4. Verify Home & Theme Salon literary font pairing + zero overflow.
    const homeMetrics = await page.evaluate(() => {
      const title = document.querySelector(".home-title");
      const em = document.querySelector(".home-title em");
      const dailyWord = document.querySelector(".daily-word");
      const dailyMeaning = document.querySelector(".daily-meaning");
      const posterTitle = document.querySelector(".poster-title");
      const posterSub = document.querySelector(".poster-subtitle");
      const posterWhy = document.querySelector(".poster-lead-why");
      const screen = document.querySelector(".screen");
      return {
        bodyFamily: getComputedStyle(document.body).fontFamily,
        titleFamily: getComputedStyle(title).fontFamily,
        emFamily: getComputedStyle(em).fontFamily,
        emStyle: getComputedStyle(em).fontStyle,
        dailyWordFamily: getComputedStyle(dailyWord).fontFamily,
        dailyMeaningFamily: getComputedStyle(dailyMeaning).fontFamily,
        dailyMeaningStyle: getComputedStyle(dailyMeaning).fontStyle,
        posterTitleFamily: getComputedStyle(posterTitle).fontFamily,
        posterSubFamily: getComputedStyle(posterSub).fontFamily,
        posterSubStyle: getComputedStyle(posterSub).fontStyle,
        posterWhyStyle: getComputedStyle(posterWhy).fontStyle,
        rootOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        screenOverflow: Boolean(screen && screen.scrollWidth > screen.clientWidth)
      };
    });
    t.expect(homeMetrics.bodyFamily).toContain("TalkNewsreader");
    t.expect(homeMetrics.titleFamily).toContain("TalkFraunces");
    t.expect(homeMetrics.emFamily).toContain("TalkFraunces");
    t.expect(homeMetrics.emStyle).toBe("italic");
    t.expect(homeMetrics.dailyWordFamily).toContain("TalkFraunces");
    t.expect(homeMetrics.dailyMeaningFamily).toContain("TalkNewsreader");
    t.expect(homeMetrics.dailyMeaningStyle).toBe("italic");
    t.expect(homeMetrics.posterTitleFamily).toContain("TalkFraunces");
    t.expect(homeMetrics.posterSubFamily).toContain("TalkNewsreader");
    t.expect(homeMetrics.posterSubStyle).toBe("italic");
    t.expect(homeMetrics.posterWhyStyle).toBe("italic");
    t.expect(homeMetrics.rootOverflow).toBe(false);
    t.expect(homeMetrics.screenOverflow).toBe(false);

    // 5. Verify Word page ("serendipity") weights, italics, IPA fallback, and descender clearance.
    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForSelector('[data-page="word"] .word-title');
    await page.waitForTimeout(80);
    const wordMetrics = await page.evaluate(() => {
      const h1 = document.querySelector(".word-title");
      const sub = document.querySelector(".word-subrow");
      const sense = document.querySelector(".sense-en");
      const ex = document.querySelector(".example-en");
      const exSrc = document.querySelector(".example-source");
      const ipa = document.querySelector(".ipa");
      return {
        h1Family: getComputedStyle(h1).fontFamily,
        senseFamily: getComputedStyle(sense).fontFamily,
        senseStyle: getComputedStyle(sense).fontStyle,
        exFamily: getComputedStyle(ex).fontFamily,
        exStyle: getComputedStyle(ex).fontStyle,
        exSrcStyle: getComputedStyle(exSrc).fontStyle,
        ipaFamily: getComputedStyle(ipa).fontFamily,
        clearance: sub.getBoundingClientRect().top - h1.getBoundingClientRect().bottom
      };
    });
    t.expect(wordMetrics.h1Family).toContain("TalkFraunces");
    t.expect(wordMetrics.senseFamily).toContain("TalkNewsreader");
    t.expect(wordMetrics.senseStyle).toBe("normal");
    t.expect(wordMetrics.exFamily).toContain("TalkNewsreader");
    t.expect(wordMetrics.exStyle).toBe("italic");
    t.expect(wordMetrics.exSrcStyle).toBe("italic");
    t.expect(wordMetrics.ipaFamily).toContain("Charis SIL");
    t.expect(wordMetrics.clearance >= -1).toBe(true);

    // 5b. Verify Pure English relation chips truncate overly long glosses cleanly on a single line.
    const relMetrics = await page.evaluate(() => {
      const chip = document.querySelector(".rel-chip");
      const gloss = document.querySelector(".rel-gloss");
      const familyGloss = document.querySelector(".family-gloss");
      const prev = gloss.textContent;
      gloss.textContent = "General term for arranging things systematically across large collections.";
      const chipCs = getComputedStyle(chip);
      const glossCs = getComputedStyle(gloss);
      const famCs = getComputedStyle(familyGloss);
      const rect = gloss.getBoundingClientRect();
      const metrics = {
        flexDir: chipCs.flexDirection,
        whiteSpace: glossCs.whiteSpace,
        textOverflow: glossCs.textOverflow,
        overflowX: glossCs.overflowX,
        truncated: gloss.scrollWidth > gloss.clientWidth,
        singleLine: rect.height <= 26,
        familyClamp: famCs.webkitLineClamp
      };
      gloss.textContent = prev;
      return metrics;
    });
    t.expect(relMetrics.flexDir).toBe("column");
    t.expect(relMetrics.whiteSpace).toBe("nowrap");
    t.expect(relMetrics.textOverflow).toBe("ellipsis");
    t.expect(relMetrics.overflowX).toBe("hidden");
    t.expect(relMetrics.truncated).toBe(true);
    t.expect(relMetrics.singleLine).toBe(true);
    t.expect(relMetrics.familyClamp).toBe("2");

    // 6. Verify Intensive Reader sample uses Fraunces cover display and Newsreader prose.
    await page.click('[data-action="back"]');
    await page.waitForSelector('[data-page="home"]');
    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForSelector(".reader-page");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-cover-title-en--primary");
    const readerMetrics = await page.evaluate(() => ({
      coverFamily: getComputedStyle(document.querySelector(".pdf-cover-title-en--primary")).fontFamily,
      proseFamily: getComputedStyle(document.querySelector(".pdf-en-prose p")).fontFamily
    }));
    t.expect(readerMetrics.coverFamily).toContain("TalkFraunces");
    t.expect(readerMetrics.proseFamily).toContain("TalkNewsreader");

    // 7. Verify Runtime CJK Guard on search input AND custom Chinese-titled UI content.
    await page.click('[data-reader-action="back-input"]');
    await page.waitForFunction(() => document.querySelectorAll("#workspace-root .reader-workspace").length === 0);
    await page.click('[data-action="module"][data-module="dictionary"]');
    await page.waitForSelector('[data-page="home"]');
    await page.fill("#search-input", "林间薄雾");
    const inputCjk = await page.evaluate(() => {
      const el = document.querySelector("#search-input");
      const cs = getComputedStyle(el);
      return {
        attr: el.dataset.cjkFallback || "",
        fontStyle: cs.fontStyle,
        letterSpacing: cs.letterSpacing,
        fontFamily: cs.fontFamily
      };
    });
    t.expect(inputCjk.attr).toBe("1");
    t.expect(inputCjk.fontStyle).toBe("normal");
    t.expect(["normal", "0px"].includes(inputCjk.letterSpacing)).toBe(true);
    t.expect(inputCjk.fontFamily).toContain("TalkCjkLiterary");

    const uiCjk = await page.evaluate(() => {
      const node = document.createElement("h1");
      node.className = "word-title";
      node.textContent = "林间薄雾 · 文学随笔";
      document.querySelector(".screen").appendChild(node);
      window.TALK_I18N.markCjkFallback(node);
      const cs = getComputedStyle(node);
      const result = {
        attr: node.dataset.cjkFallback || "",
        fontStyle: cs.fontStyle,
        letterSpacing: cs.letterSpacing,
        fontFamily: cs.fontFamily,
        hasWidth: node.getBoundingClientRect().width > 0
      };
      node.remove();
      return result;
    });
    t.expect(uiCjk.attr).toBe("1");
    t.expect(uiCjk.fontStyle).toBe("normal");
    t.expect(["normal", "0px"].includes(uiCjk.letterSpacing)).toBe(true);
    t.expect(uiCjk.fontFamily).toContain("TalkCjkLiterary");
    t.expect(uiCjk.hasWidth).toBe(true);

    // 8. Verify Pure English serif wins over Swiss Lab theme, then restores Swiss Lab sans in zh.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="theme"][data-theme="swiss-lab"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });
    const swissPure = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      titleFamily: getComputedStyle(document.querySelector(".home-title")).fontFamily,
      bodyFamily: getComputedStyle(document.body).fontFamily
    }));
    t.expect(swissPure.theme).toBe("swiss-lab");
    t.expect(swissPure.titleFamily).toContain("TalkFraunces");
    t.expect(swissPure.bodyFamily).toContain("TalkNewsreader");

    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });
    const swissZh = await page.evaluate(() => ({
      mode: document.documentElement.dataset.langMode,
      readyAttr: document.documentElement.dataset.pureEnFonts || "",
      cjkAttr: document.querySelector("#search-input")?.dataset.cjkFallback || "",
      titleFamily: getComputedStyle(document.querySelector(".home-title")).fontFamily,
      bodyFamily: getComputedStyle(document.body).fontFamily
    }));
    t.expect(swissZh.mode).toBe("zh");
    t.expect(swissZh.readyAttr).toBe("");
    t.expect(swissZh.cjkAttr).toBe("");
    t.expect(swissZh.titleFamily.includes("TalkFraunces")).toBe(false);
    t.expect(swissZh.bodyFamily.includes("TalkNewsreader")).toBe(false);
    t.expect(page.errors).toEqual([]);
  });

  s.test("Folio Press theme in pure-en has zero Paper neon leakage, L0 tabs preserve drafts, and deckAutoSpeak persists", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");

    // 1. L0 three-tab keep-alive preserves search draft across module switches.
    await page.fill("#search-input", "halcyon");
    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForSelector('[data-page="translator"] #translator-input');
    await page.fill("#translator-input", "Keep this draft intact.");
    await page.click('[data-action="module"][data-module="dictionary"]');
    await page.waitForSelector('[data-page="home"] #search-input');
    t.expect(await page.inputValue("#search-input")).toBe("halcyon");
    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForSelector('[data-page="translator"] #translator-input');
    t.expect(await page.inputValue("#translator-input")).toBe("Keep this draft intact.");

    // 2. Toggle deckAutoSpeak in Settings -> Reading and verify persistence.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector('[data-setting="deckAutoSpeak"]');
    await page.click('[data-setting="deckAutoSpeak"]');
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.click('[data-action="theme"][data-theme="folio-press"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

    // 3. Check Folio Press Home hero italic & daily card contrast, then open word page in pure-en.
    await page.click('[data-action="module"][data-module="dictionary"]');
    const oxHome = await page.evaluate(() => {
      const em = document.querySelector(".home-title em");
      const dw = document.querySelector(".daily-word");
      const daily = document.querySelector(".daily");
      const salonText = document.querySelector("#theme-salon")?.innerText || "";
      return {
        emBg: em ? getComputedStyle(em).backgroundImage : "",
        dwColor: dw ? getComputedStyle(dw).color : "",
        dailyBg: daily ? getComputedStyle(daily).backgroundImage : "",
        salonHasCjk: /[\u4e00-\u9fff]/.test(salonText)
      };
    });
    t.expect(oxHome.emBg).toBe("none");
    t.expect(oxHome.dwColor).toBe("rgb(251, 248, 241)");
    t.expect(oxHome.dailyBg).toContain("gradient");
    t.expect(oxHome.salonHasCjk).toBe(false);

    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForPage("word");
    const ox = await page.evaluate(() => {
      const link = document.querySelector('link[href*="folio-press.css"]');
      const syn = document.querySelector(".relation-card.syn");
      const ant = document.querySelector(".relation-card.ant");
      const mem = document.querySelector(".memory-card");
      const famPos = document.querySelector(".family-pos");
      const styles = [syn, ant, mem, famPos].filter(Boolean).map((el) => {
        const cs = getComputedStyle(el);
        return `${cs.backgroundImage} ${cs.backgroundColor} ${cs.color}`;
      }).join(" | ");
      const prefs = JSON.parse(localStorage.getItem("talk.prefs.v1") || "{}");
      return {
        theme: document.documentElement.dataset.theme,
        media: link?.media || "",
        hasNeonLime: /201,\s*240,\s*82|217,\s*255,\s*107|86,\s*112,\s*13/.test(styles),
        hasPaperLavender: /199,\s*184,\s*255|239,\s*234,\s*255/.test(styles),
        deckAutoSpeak: Boolean(prefs.deckAutoSpeak)
      };
    });
    t.expect(ox.theme).toBe("folio-press");
    t.expect(ox.media).toBe("all");
    t.expect(ox.hasNeonLime).toBe(false);
    t.expect(ox.hasPaperLavender).toBe(false);
    t.expect(ox.deckAutoSpeak).toBe(true);

    // 4. Returning Home after a submitted search clears #search-input automatically.
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    t.expect(await page.inputValue("#search-input")).toBe("");
    t.expect(page.errors).toEqual([]);
  });

  s.test("tablet word and deck views add ergonomic top breathing room between progress bar, tag row, and headword", async (state, t) => {
    const seededBooks = {
      version: 1,
      books: [{
        id: "book-ergo",
        name: "人体工学",
        system: false,
        createdAt: 1700000000000,
        items: [{ term: "serendipity", addedAt: 1700000000001 }]
      }]
    };

    const tablet = await state.env.newPage({ viewport: { width: 800, height: 1280 } });
    await tablet.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
    }, seededBooks);
    await tablet.open("/");

    // 1. Wordbook deck view on portrait tablet
    await tablet.click('[data-action="history"]');
    await tablet.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await tablet.click('[data-action="wb-open-book"][data-book-id="book-ergo"]');
    await tablet.click('[data-action="saved-item"][data-term="serendipity"]');
    await tablet.waitForSelector(".word-layer.has-deck.is-open .word-title");
    await tablet.waitForTimeout(80);
    const deckGaps = await tablet.evaluate(() => {
      const bar = document.querySelector(".word-layer.has-deck .wb-deck-bar");
      const kicker = document.querySelector(".word-layer.has-deck .result-kicker");
      const title = document.querySelector(".word-layer.has-deck .word-title");
      const orn = document.querySelector(".word-layer.has-deck .hero-ornament");
      return {
        ornVisible: Boolean(orn && getComputedStyle(orn).display !== "none" && orn.getBoundingClientRect().height >= 16),
        gapTopToKicker: Math.round(kicker.getBoundingClientRect().top - bar.getBoundingClientRect().bottom),
        gapKickerToTitle: Math.round(title.getBoundingClientRect().top - kicker.getBoundingClientRect().bottom)
      };
    });
    t.expect(deckGaps.ornVisible).toBe(true);
    t.expect(deckGaps.gapTopToKicker >= 50, `deck gapTopToKicker=${deckGaps.gapTopToKicker}`).toBe(true);
    t.expect(deckGaps.gapKickerToTitle >= 18, `deck gapKickerToTitle=${deckGaps.gapKickerToTitle}`).toBe(true);

    // 2. Direct word lookup page on portrait tablet
    await tablet.open("/");
    await tablet.fill("#search-input", "serendipity");
    await tablet.keyboard.press("Enter");
    await tablet.waitForPage("word");
    const wordGaps = await tablet.evaluate(() => {
      const topbar = document.querySelector(".screen .topbar");
      const kicker = document.querySelector(".screen .result-kicker");
      const title = document.querySelector(".screen .word-title");
      const orn = document.querySelector(".screen .hero-ornament");
      return {
        ornVisible: Boolean(orn && getComputedStyle(orn).display !== "none" && orn.getBoundingClientRect().height >= 16),
        gapTopToKicker: Math.round(kicker.getBoundingClientRect().top - topbar.getBoundingClientRect().bottom),
        gapKickerToTitle: Math.round(title.getBoundingClientRect().top - kicker.getBoundingClientRect().bottom)
      };
    });
    t.expect(wordGaps.ornVisible).toBe(true);
    t.expect(wordGaps.gapTopToKicker >= 50, `word gapTopToKicker=${wordGaps.gapTopToKicker}`).toBe(true);
    t.expect(wordGaps.gapKickerToTitle >= 18, `word gapKickerToTitle=${wordGaps.gapKickerToTitle}`).toBe(true);
    t.expect(tablet.errors).toEqual([]);
    await tablet.close();

    // 3. Phone stays compact while avoiding cramped header-to-kicker contact
    const phone = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await phone.open("/");
    await phone.fill("#search-input", "serendipity");
    await phone.keyboard.press("Enter");
    await phone.waitForPage("word");
    const phoneGaps = await phone.evaluate(() => {
      const topbar = document.querySelector(".screen .topbar");
      const kicker = document.querySelector(".screen .result-kicker");
      const title = document.querySelector(".screen .word-title");
      const orn = document.querySelector(".screen .hero-ornament");
      return {
        ornHidden: !orn || getComputedStyle(orn).display === "none",
        gapTopToKicker: Math.round(kicker.getBoundingClientRect().top - topbar.getBoundingClientRect().bottom),
        gapKickerToTitle: Math.round(title.getBoundingClientRect().top - kicker.getBoundingClientRect().bottom)
      };
    });
    t.expect(phoneGaps.ornHidden).toBe(true);
    t.expect(phoneGaps.gapTopToKicker >= 18, `phone gapTopToKicker=${phoneGaps.gapTopToKicker}`).toBe(true);
    t.expect(phoneGaps.gapTopToKicker <= 40, `phone gapTopToKicker=${phoneGaps.gapTopToKicker}`).toBe(true);
    t.expect(phoneGaps.gapKickerToTitle >= 12, `phone gapKickerToTitle=${phoneGaps.gapKickerToTitle}`).toBe(true);
    t.expect(phone.errors).toEqual([]);
    await phone.close();

    // 4. Short landscape tablet (width >= 960, height < 740): .hero-ornament is hidden,
    //    yet .result-hero + .word-meaning-block must stay at the top side-by-side above
    //    .word-family-block and .word-columns (no empty Row 1 inversion).
    const landscape = await state.env.newPage({ viewport: { width: 1024, height: 640 } });
    await landscape.open("/");
    await landscape.fill("#search-input", "serendipity");
    await landscape.keyboard.press("Enter");
    await landscape.waitForPage("word");
    const landscapeLayout = await landscape.evaluate(() => {
      const orn = document.querySelector(".screen .hero-ornament");
      const hero = document.querySelector(".screen .result-hero")?.getBoundingClientRect();
      const meaning = document.querySelector(".screen .word-meaning-block")?.getBoundingClientRect();
      const family = document.querySelector(".screen .word-family-block")?.getBoundingClientRect();
      const cols = document.querySelector(".screen .word-columns")?.getBoundingClientRect();
      return {
        ornHidden: !orn || getComputedStyle(orn).display === "none",
        heroTop: hero ? Math.round(hero.top) : -1,
        heroBottom: hero ? Math.round(hero.bottom) : -1,
        meaningTop: meaning ? Math.round(meaning.top) : -1,
        meaningLeft: meaning ? Math.round(meaning.left) : -1,
        heroRight: hero ? Math.round(hero.right) : -1,
        familyTop: family ? Math.round(family.top) : -1,
        colsTop: cols ? Math.round(cols.top) : -1
      };
    });
    t.expect(landscapeLayout.ornHidden).toBe(true);
    t.expect(landscapeLayout.meaningLeft > landscapeLayout.heroRight, `meaning should sit right of hero: ${JSON.stringify(landscapeLayout)}`).toBe(true);
    t.expect(Math.abs(landscapeLayout.heroTop - landscapeLayout.meaningTop) <= 20, `hero and meaning should share top row: ${JSON.stringify(landscapeLayout)}`).toBe(true);
    t.expect(landscapeLayout.familyTop >= landscapeLayout.heroBottom, `family should sit below hero: ${JSON.stringify(landscapeLayout)}`).toBe(true);
    t.expect(landscapeLayout.colsTop > landscapeLayout.familyTop, `word-columns must stay below hero & family, never jump into row 1: ${JSON.stringify(landscapeLayout)}`).toBe(true);
    t.expect(landscape.errors).toEqual([]);
    await landscape.close();
  });

  s.test("native L1 push layer avoids ViewTransition cloned-home flash, blurs input on submit, and updates in-place from loading", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "quixotic" }, {
      content: JSON.stringify({
        word: "quixotic",
        phonetic: "/kwɪkˈsɒt.ɪk/",
        pos: "adj.",
        translation: "不切实际的；堂吉诃德式的",
        short: "exceedingly idealistic and unrealistic",
        senses: [{ zh: "不切实际的", en: "exceedingly idealistic and unrealistic", tag: "核心义", tagEn: "core" }],
        examples: [{ en: "It was a quixotic quest.", zh: "这是一场不切实际的追寻。" }]
      }),
      delayMs: 220
    });

    const page = await state.env.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true };
      const orig = document.startViewTransition;
      window.__vtCalls = 0;
      if (orig) {
        document.startViewTransition = function (...args) {
          window.__vtCalls += 1;
          return orig.apply(this, args);
        };
      }
    });
    await page.open("/");

    // 1. Cached entry push from Home must not trigger startViewTransition alongside is-push-layer.
    await page.click(".daily");
    await page.waitForSelector(".word-layer.is-push-layer.is-open .word-title");
    await page.waitForTimeout(380);
    const cachedPush = await page.evaluate(() => ({
      vtCalls: window.__vtCalls,
      screenPage: document.querySelector(".screen")?.dataset.page,
      pushCount: document.querySelectorAll(".word-layer.is-push-layer.is-open").length
    }));
    t.expect(cachedPush).toEqual({ vtCalls: 0, screenPage: "home", pushCount: 1 });

    await page.click('.word-layer [data-action="back"]');
    await page.waitForTimeout(600);
    t.expect(await page.locator(".word-layer").count()).toBe(0);

    // 2. Uncached search blurs active input, slides into loading push layer, and resolves in-place.
    await page.focus("#search-input");
    await page.fill("#search-input", "quixotic");
    await page.keyboard.press("Enter");
    await page.waitForSelector('.word-layer.is-push-layer[data-page="loading"]');
    const loadingCheck = await page.evaluate(() => ({
      blurred: document.activeElement?.id !== "search-input",
      vtCalls: window.__vtCalls
    }));
    t.expect(loadingCheck).toEqual({ blurred: true, vtCalls: 0 });

    await page.waitForSelector('.word-layer.is-push-layer[data-page="word"] .word-title');
    const resolvedCheck = await page.evaluate(() => ({
      vtCalls: window.__vtCalls,
      word: document.querySelector(".word-layer.is-push-layer .word-title")?.textContent?.trim(),
      layerCount: document.querySelectorAll(".word-layer.is-push-layer").length,
      isOpen: Boolean(document.querySelector(".word-layer.is-push-layer")?.classList.contains("is-open"))
    }));
    t.expect(resolvedCheck).toEqual({ vtCalls: 0, word: "quixotic", layerCount: 1, isOpen: true });

    // 3. Back button starts .is-closing smoothly and syncs recent chip after exit completes.
    await page.click('.word-layer [data-action="back"]');
    await page.waitForTimeout(40);
    const closingCheck = await page.evaluate(() => ({
      closing: Boolean(document.querySelector(".word-layer.is-push-layer")?.classList.contains("is-closing")),
      vtCalls: window.__vtCalls
    }));
    t.expect(closingCheck).toEqual({ closing: true, vtCalls: 0 });

    await page.waitForTimeout(580);
    const afterExit = await page.evaluate(() => ({
      remainingLayers: document.querySelectorAll(".word-layer").length,
      firstRecent: document.querySelector(".home-recent .chip")?.textContent?.trim() || ""
    }));
    t.expect(afterExit).toEqual({ remainingLayers: 0, firstRecent: "quixotic" });
    t.expect(page.errors).toEqual([]);
    await page.close();
  });

  s.test("background batch loading and in-flight word lookups never hijack active sheets, modules, or closed push layers", async (state, t) => {
    const seededBooks = {
      version: 1,
      books: [
        {
          id: "book-bg-guard",
          name: "后台防打断词册",
          system: false,
          createdAt: 1700000000000,
          items: [
            { term: "sonder", addedAt: 1700000000001 },
            { term: "vellum", addedAt: 1700000000002 }
          ]
        }
      ]
    };
    state.env.server.mock.on(
      { task: "word", query: "sonder" },
      { content: { word: "sonder", phonetic: "/ˈsɒn.dər/", pos: "n.", translation: "路人皆有故事感", short: "realization each passerby has a life", senses: [{ zh: "路人皆有故事感", en: "realization each passerby has a life" }] } }
    );
    state.env.server.mock.on(
      { task: "word", query: "vellum" },
      { content: { word: "vellum", phonetic: "/ˈvel.əm/", pos: "n.", translation: "小牛皮纸", short: "fine parchment", senses: [{ zh: "小牛皮纸", en: "fine parchment" }] } }
    );
    state.env.server.mock.on(
      { task: "word", query: "zephyr" },
      { content: { word: "zephyr", phonetic: "/ˈzef.ər/", pos: "n.", translation: "和风", short: "soft gentle breeze", senses: [{ zh: "和风", en: "soft gentle breeze" }] } }
    );
    state.env.server.mock.on(
      { task: "word", query: "labyrinth" },
      {
        content: { word: "labyrinth", phonetic: "/ˈlæb.ə.rɪnθ/", pos: "n.", translation: "迷宫", short: "intricate maze", senses: [{ zh: "迷宫", en: "intricate maze" }] },
        delayMs: 320
      }
    );
    state.env.server.mock.on(
      { task: "word", query: "halcyon" },
      {
        content: { word: "halcyon", phonetic: "/ˈhæl.si.ən/", pos: "adj.", translation: "宁静愉快的", short: "calm and peaceful", senses: [{ zh: "宁静愉快的", en: "calm and peaceful" }] }
      }
    );
    state.env.server.mock.on(
      { task: "word", query: "solstice" },
      {
        content: { word: "solstice", phonetic: "/ˈsɒl.stɪs/", pos: "n.", translation: "至日", short: "longest or shortest day", senses: [{ zh: "至日", en: "longest or shortest day" }] }
      }
    );

    // 1. Desktop: start batch loader, close wordbooks, open Settings -> Settings must NOT be overwritten when batch settles.
    const page = await state.env.newPage({ viewport: { width: 1200, height: 820 } });
    await page.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
    }, seededBooks);
    await page.open("/");
    await page.route("**/__mock/chat/completions", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 260));
      await route.continue();
    });

    await page.click('[data-action="history"]');
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.click('[data-action="wb-open-book"][data-book-id="book-bg-guard"]');
    await page.waitForSelector('[data-action="wb-batch-start"]');
    await page.click('[data-action="wb-batch-start"]');
    await page.click(".sheet-close");
    await page.waitForFunction(() => document.querySelectorAll("#overlay-root .sheet.show").length === 0);
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.waitForTimeout(950);
    const sheetCheck = await page.evaluate(() => ({
      sheetOpen: document.querySelectorAll("#overlay-root .sheet.show").length === 1,
      hasSettingsSheet: Boolean(document.querySelector("#sheet-scroll .settings-sheet")),
      hasHistoryTabs: Boolean(document.querySelector("#sheet-scroll .history-tabs"))
    }));
    t.expect(sheetCheck).toEqual({ sheetOpen: true, hasSettingsSheet: true, hasHistoryTabs: false });
    await page.click(".sheet-close");
    await page.waitForFunction(() => document.querySelectorAll("#overlay-root .sheet.show").length === 0);

    // 2. Desktop: search uncached slow word, switch to Translator while loading -> resolves silently into cache without pulling back to word page.
    await page.fill("#search-input", "zephyr");
    await page.keyboard.press("Enter");
    await page.waitForPage("loading");
    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForSelector(".translator-page #translator-input");
    await page.waitForTimeout(550);
    const moduleAfterLoad = await page.evaluate(async () => {
      const routeHash = location.hash;
      const inTranslator = Boolean(document.querySelector(".translator-page #translator-input"));
      const hasWordTitle = Boolean(document.querySelector('.screen[data-page="word"] .word-title'));
      return { routeHash, inTranslator, hasWordTitle };
    });
    t.expect(moduleAfterLoad.inTranslator).toBe(true);
    t.expect(moduleAfterLoad.hasWordTitle).toBe(false);

    // 2b. Desktop: search uncached slow word, open Wordbooks sheet while loading -> settling word must NOT slam the sheet shut.
    await page.click('[data-action="module"][data-module="dictionary"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "halcyon");
    await page.keyboard.press("Enter");
    await page.waitForPage("loading");
    await page.evaluate(() => window.__TALK_BRIDGE__?.openWordbooksSheet?.());
    await page.waitForSelector("#overlay-root .sheet.show .history-tabs");
    await page.waitForTimeout(550);
    const sheetStillOpen = await page.evaluate(() => ({
      sheetOpen: document.querySelectorAll("#overlay-root .sheet.show").length === 1,
      hasHistoryTabs: Boolean(document.querySelector("#sheet-scroll .history-tabs")),
      underlyingWord: document.querySelector('.screen[data-page="word"] .word-title')?.textContent?.trim() || ""
    }));
    t.expect(sheetStillOpen).toEqual({ sheetOpen: true, hasHistoryTabs: true, underlyingWord: "halcyon" });
    await page.click(".sheet-close");
    await page.waitForFunction(() => document.querySelectorAll("#overlay-root .sheet.show").length === 0);

    // 2c. Desktop: search uncached slow word, open Wordbook Deck layer while loading -> settling word must NOT close the Deck.
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "solstice");
    await page.keyboard.press("Enter");
    await page.waitForPage("loading");
    await page.evaluate(() => window.__TALK_BRIDGE__?.openWordbooksSheet?.());
    await page.waitForSelector('[data-action="saved-item"]');
    await page.click('[data-action="saved-item"]');
    await page.waitForSelector(".word-layer.has-deck.is-open .word-title");
    await page.waitForTimeout(550);
    const deckStillAlive = await page.evaluate(() => ({
      deckLayers: document.querySelectorAll(".word-layer.has-deck.is-open").length,
      topTitle: document.querySelector(".word-layer.has-deck.is-open .word-title")?.textContent?.trim() || ""
    }));
    t.expect(deckStillAlive.deckLayers).toBe(1);
    t.expect(deckStillAlive.topTitle === "sonder" || deckStillAlive.topTitle === "vellum").toBe(true);
    t.expect(page.errors).toEqual([]);
    await page.close();

    // 3. Native L1 push layer: search uncached slow word -> tap back during loading -> stays closed on Home after network resolves.
    const phone = await state.env.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await phone.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true };
    });
    await phone.open("/");
    await phone.fill("#search-input", "labyrinth");
    await phone.keyboard.press("Enter");
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="loading"]');
    await phone.click('.word-layer [data-action="back"]');
    await phone.waitForTimeout(750);
    const phoneAfterClose = await phone.evaluate(() => ({
      remainingLayers: document.querySelectorAll(".word-layer").length,
      screenPage: document.querySelector(".screen")?.dataset.page || ""
    }));
    t.expect(phoneAfterClose).toEqual({ remainingLayers: 0, screenPage: "home" });
    t.expect(phone.errors).toEqual([]);
    await phone.close();
  });

  s.test("browsing-flow audit: native push stack, sheet origin restore, layered back unwind, reader modal back, active tab reset, undo delete, and inline wordbooks", async (state, t) => {
    state.env.server.mock.setFallback("*", {
      content: "可以用 [[serendipity]] 来表达那种意外之喜，也可以搭配 [[take off]]。"
    });
    const phone = await state.env.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await phone.addInitScript(() => {
      window.__nativeBackHandlers = [];
      window.__promptCalls = 0;
      window.__confirmCalls = 0;
      window.prompt = () => { window.__promptCalls += 1; return "unexpected"; };
      window.confirm = () => { window.__confirmCalls += 1; return true; };
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          App: {
            addListener(ev, fn) {
              if (ev === "backButton") window.__nativeBackHandlers.push(fn);
            },
            exitApp() {}
          }
        }
      };
    });

    await phone.open("/");

    // 1. Native multi-step push stack: Home -> Reverse -> click [[serendipity]] -> Back returns to Reverse (NOT Home!).
    await phone.fill("#search-input", "意外之喜怎么表达");
    await phone.keyboard.press("Enter");
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="reverse"] .rev-anchor');
    await phone.locator('.word-layer.is-push-layer[data-page="reverse"] .rev-anchor').first().click();
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="word"] .word-title');
    t.expect(await phone.locator(".word-layer.is-push-layer:not(.is-closing)").count()).toBe(2);

    // Save word for wordbook tests below, then press Back -> must reveal Reverse thread!
    await phone.click('.word-layer.is-push-layer[data-page="word"] [data-action="save"]');
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForFunction(() => document.querySelectorAll(".word-layer.is-push-layer:not(.is-closing)").length === 1);
    t.expect(await phone.evaluate(() => document.querySelector(".word-layer.is-push-layer:not(.is-closing)")?.dataset?.page)).toBe("reverse");

    // 2nd Back returns cleanly to Home.
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForFunction(() => document.querySelectorAll(".word-layer:not(.is-closing)").length === 0);
    t.expect(await phone.evaluate(() => document.querySelector(".screen")?.dataset?.page)).toBe("home");

    // 2. Sheet origin restore: Home -> History (寻词记录) -> open thread -> Back returns right into 寻词记录!
    await phone.click('[data-action="history"]');
    await phone.waitForSelector(".sheet.show");
    await phone.click('[data-action="history-subtab"][data-subtab="reverse"]');
    await phone.waitForSelector('[data-action="reverse-open-thread"]');
    await phone.locator('[data-action="reverse-open-thread"]').first().click();
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="reverse"] .reverse-markdown');
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForSelector('.sheet.show [data-action="reverse-open-thread"]');

    // 3. Reverse thread delete with 5-second Undo toast.
    t.expect(await phone.locator('[data-action="reverse-open-thread"]').count()).toBe(1);
    await phone.locator('[data-action="reverse-delete-thread"]').first().click();
    await phone.waitForSelector("#toast.show.has-action .toast-action-btn");
    t.expect(await phone.locator('[data-action="reverse-open-thread"]').count()).toBe(0);
    await phone.click("#toast .toast-action-btn");
    await phone.waitForSelector('[data-action="reverse-open-thread"]');
    t.expect(await phone.locator('[data-action="reverse-open-thread"]').count()).toBe(1);

    // 4. Inline wordbook create/move/delete (zero window.prompt / window.confirm) + layered back + deck return-to-book!
    await phone.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await phone.waitForSelector('[data-action="wb-create-book"]');
    await phone.click('[data-action="wb-create-book"]');
    await phone.waitForSelector("#wb-inline-name");
    await phone.fill("#wb-inline-name", "阅读精选");
    await phone.click('[data-action="wb-inline-submit"]');
    await phone.waitForSelector('[data-action="wb-back-shelf"]');

    // Back inside Wordbook detail steps back to Wordbook shelf (does NOT close the whole sheet!).
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForSelector('[data-action="wb-open-book"]');
    t.expect(await phone.locator(".sheet.show").count()).toBe(1);

    // Open dense book, move word via inline chip picker (no prompt!), then open wordbook deck and return to book!
    await phone.locator('[data-action="wb-open-book"]').first().click();
    await phone.waitForSelector('[data-action="wb-move-term"]');
    await phone.locator('[data-action="wb-move-term"]').first().click();
    await phone.waitForSelector('[data-action="wb-move-confirm"]');
    await phone.locator('[data-action="wb-move-confirm"]').first().click();
    await phone.waitForTimeout(80);
    // Back to shelf, open custom book, verify word arrived, open deck -> Back restores that book!
    await phone.click('[data-action="wb-back-shelf"]');
    await phone.locator('[data-action="wb-open-book"]', { hasText: "阅读精选" }).click();
    await phone.waitForSelector('[data-action="saved-item"]');
    await phone.locator('[data-action="saved-item"]').first().click();
    await phone.waitForSelector(".word-layer.has-deck.is-open .word-title");
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForSelector('.sheet.show [data-action="wb-back-shelf"]');
    t.expect(await phone.textContent('[data-action="wb-back-shelf"]')).toContain("阅读精选");

    // Delete custom book via inline confirm strip (zero window.confirm).
    await phone.click('[data-action="wb-toggle-menu"]');
    await phone.click('[data-action="wb-delete-book"]');
    await phone.waitForSelector('[data-action="wb-delete-confirm"]');
    await phone.click('[data-action="wb-delete-confirm"]');
    await phone.waitForSelector('[data-action="wb-open-book"]');

    // Close sheet, reopen History -> remembers "词汇书库" top tab!
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForTimeout(340);
    await phone.click('[data-action="history"]');
    await phone.waitForSelector('.sheet.show [data-action="history-tab"][data-tab="wordbooks"].active');
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForTimeout(340);

    // 5. Settings sub-sheet layered back (Cache -> Settings -> close).
    await phone.click('[data-action="settings"]');
    await phone.waitForSelector(".settings-sheet");
    await phone.click('[data-action="settings-tab"][data-tab="data"]');
    await phone.waitForSelector('[data-action="open-cache"]');
    await phone.click('[data-action="open-cache"]');
    await phone.waitForSelector("#cache-dashboard");
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForSelector(".settings-sheet");
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForTimeout(340);
    t.expect(await phone.locator(".sheet.show").count()).toBe(0);

    // 6. Reader modal unwinds on Android back without leaving Reader.
    await phone.click('[data-action="module"][data-module="reader"]');
    await phone.waitForSelector(".reader-page");
    await phone.click('[data-reader-action="wb-open-modal"]');
    await phone.waitForSelector(".reader-wb-sheet");
    await phone.evaluate(() => window.__nativeBackHandlers.forEach((fn) => fn()));
    await phone.waitForFunction(() => !document.querySelector(".reader-wb-sheet"));
    t.expect(await phone.evaluate(() => document.querySelector(".screen")?.dataset?.page)).toBe("reader");

    // 7. On Web (where the module bar remains visible on detail pages), tapping the active Dictionary tab returns cleanly to Home.
    const web = await state.env.newPage();
    await web.open("/");
    await web.waitForSelector(".daily");
    await web.click(".daily");
    await web.waitForPage("word");
    await web.click('.module-bar [data-action="module"][data-module="dictionary"]');
    await web.waitForPage("home");
    t.expect(web.errors).toEqual([]);
    await web.close();

    const promptCheck = await phone.evaluate(() => ({
      prompts: window.__promptCalls,
      confirms: window.__confirmCalls
    }));
    t.expect(promptCheck).toEqual({ prompts: 0, confirms: 0 });
    t.expect(phone.errors).toEqual([]);
    await phone.close();
  });

  s.test("keeps Native L1 push pages unlocked across language switches, fills 861-959px viewports, and preserves tablet rail & sentence Share", async (state, t) => {
    // 1. Native L1 sentence push: Share succeeds & language switch does not trap .has-push-layer on #screen.
    state.env.server.mock.on("sentence", { fixture: "sentence-min" });
    const phone = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await phone.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true };
    });
    await phone.open("/");
    await phone.waitForSelector('.home-recent [data-type="sentence"]');
    await phone.click('.home-recent [data-type="sentence"]');
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="sentence"] .sentence-stage');

    // Share works on L1 pushed sentence layer.
    await phone.click('.word-layer.is-push-layer[data-page="sentence"] [data-action="share-page"]');
    await phone.waitForSelector(".sheet.show .share-sheet");
    const shareToast = await phone.evaluate(() => document.querySelector(".toast.show")?.textContent || "");
    t.expect(shareToast.includes("还没有可分享的内容")).toBe(false);
    await phone.click(".sheet-close");
    await phone.waitForFunction(() => !document.querySelector(".sheet.show"));

    // Language switch on L1 pushed layer keeps layer alive and #screen unblocked after Back.
    await phone.evaluate(() => window.TALK_I18N.set("en"));
    await phone.waitForFunction(() => document.documentElement.dataset.langMode === "en");
    await phone.click('.word-layer.is-push-layer[data-page="sentence"] [data-action="back"]');
    await phone.waitForFunction(() => !document.getElementById("app")?.classList.contains("has-push-layer"));
    await phone.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer").length === 0);
    const pe = await phone.evaluate(() => getComputedStyle(document.getElementById("screen")).pointerEvents);
    t.expect(pe === "none").toBe(false);

    // 2. Native tablet (>= 960px) L1 push keeps persistent left .module-bar clickable.
    await phone.setViewportSize({ width: 1024, height: 768 });
    await phone.click(".daily");
    await phone.waitForSelector('.word-layer.is-push-layer[data-page="word"]');
    const railHit = await phone.evaluate(() => {
      const btn = document.querySelector('.module-bar [data-module="translator"]');
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(btn.contains(hit) || hit === btn);
    });
    t.expect(railHit).toBe(true);
    t.expect(phone.errors).toEqual([]);
    await phone.close();

    // 3. 900px (861-959px) viewport must render full-bleed instead of collapsing to 430px bezel.
    const mid = await state.env.newPage({ viewport: { width: 900, height: 780 } });
    await mid.open("/");
    const widths = await mid.evaluate(() => ({
      win: window.innerWidth,
      dev: Math.round(document.getElementById("device").getBoundingClientRect().width)
    }));
    t.expect(widths.dev).toBe(widths.win);
    t.expect(mid.errors).toEqual([]);
    await mid.close();
  });
});
