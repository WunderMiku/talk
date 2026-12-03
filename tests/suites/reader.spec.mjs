import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

const SAMPLE_ARTICLE = [
  "Commoditizing Intelligence: The Business Model of Open-Weight AI",
  "For years, the prevailing orthodoxy in artificial intelligence held that frontier capabilities could only survive behind proprietary walls. However, the rapid ascent of open-weight model developers has fundamentally disrupted this assumption."
].join("\n");

suite("reader · intensive booklet & linkages", { timeout: 60_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("docOverview", { fixture: "reader-overview" });
    state.env.server.mock.setFallback("docBlock", { fixture: "reader-block" });
    state.env.server.mock.setFallback("docQuickGloss", { fixture: "reader-quick-gloss" });
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
  });

  s.beforeEach((state) => state.env.server.mock.reset());
  s.afterEach(async (state) => {
    await state.env?.closeContexts?.();
  });
  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("loads built-in offline sample with separate text/study sheets and notranslate guard", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');

    await page.waitForSelector(".pdf-sheet--text");
    t.expect(await page.locator(".pdf-sheet--text").count()).toBe(3);
    t.expect(await page.locator(".pdf-sheet--study").count()).toBe(3);
    t.expect(await page.locator(".pdf-appendix--index").count()).toBe(1);
    t.expect(await page.locator(".pdf-appendix--recall").count()).toBe(1);
    t.expect(await page.locator('.pdf-en-prose[translate="no"]').count()).toBe(3);
    t.expect(await page.locator(".pdf-simplified").count()).toBeGreaterThan(0);
    t.expect(page.errors).toEqual([]);
  });

  s.test("runs mocked docOverview + docBlock pipeline, caches locally, and supports library deletion", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');

    await page.waitForSelector(".pdf-sheet--study");
    t.expect(state.env.server.mock.requestsOf("docOverview").length).toBe(1);
    t.expect(state.env.server.mock.requestsOf("docBlock").length).toBe(1);
    t.expect(await page.textContent(".pdf-cover-title-zh")).toMatch("开放权重模型的商业逻辑");

    await page.click('[data-reader-action="back-input"]');
    await page.waitForSelector(".reader-recent-row");
    t.expect(await page.locator(".reader-recent-row").count()).toBe(1);

    await page.click('[data-reader-action="delete-recent"]');
    await page.waitForFunction(() => document.querySelectorAll(".reader-recent-row").length === 0);
    t.expect(page.errors).toEqual([]);
  });

  s.test("shows inline contextual quick gloss in bottom dock and syncs saved wordbook in clock drawer", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");

    await page.locator(".pdf-en-prose .pdf-w").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    await page.click('[data-reader-action="dock-word"]');
    await page.waitForSelector(".reader-dock-gloss-zh");
    t.expect(state.env.server.mock.requestsOf("docQuickGloss").length).toBe(1);

    await page.click('#reader-dock-gloss [data-reader-action="save-term"]');
    await page.click('[data-action="history"]');
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.waitForSelector(".wb-row-title");
    t.expect(await page.locator(".wb-row-title").count()).toBeGreaterThan(0);
    t.expect(page.errors).toEqual([]);
  });

  s.test("toggles left binding margin option in export modal", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-sheet--text");

    await page.click('[data-reader-action="open-modal"]');
    await page.click('[data-opt="bindingMargin"]');
    t.expect(await page.locator(".reader-doc-wrap.reader-binding-margin").count()).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("renders A4 print sheets in classic periodical style and deduplicates repeated glossary terms", async (state, t) => {
    const page = await state.env.newPage();
    state.env.server.mock.on(
      { task: "docOverview" },
      {
        content: {
          kind: "docOverview",
          titleZh: "The Architecture of Inner Strength",
          subtitle: "Contrasting genuine psychological resilience with arrogance.",
          genre: "Editorial",
          tone: "Analytical",
          summary: "True fortitude rests on self-awareness rather than external applause.",
          readingTips: ["Trace the contrast between fortitude and arrogance."],
          glossary: [
            { term: "Inner Strength", zh: "Inner Strength", note: "Psychological resilience enabling navigation of uncertainty" },
            { term: "Fortitude", zh: "Courage under adversity", note: "Steady endurance beyond physical toughness" }
          ]
        }
      }
    );

    await page.open("/");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "detached" });

    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForSelector(".reader-page");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-glossary-item");
    await page.waitForSelector(".pdf-note-num");

    const glossary = await page.evaluate(() =>
      [...document.querySelectorAll(".pdf-glossary-item")].map((el) => ({
        en: el.querySelector(".pdf-glossary-en")?.textContent?.trim() || "",
        zh: el.querySelector(".pdf-glossary-zh")?.textContent?.trim() || ""
      }))
    );
    t.expect(glossary).toEqual([
      { en: "Inner Strength", zh: "" },
      { en: "Fortitude", zh: "Courage under adversity" }
    ]);

    await page.emulateMedia({ media: "print" });
    await page.waitForTimeout(80);
    const printStyle = await page.evaluate(() => {
      const sheet = document.querySelector(".pdf-sheet");
      const mast = document.querySelector(".pdf-masthead");
      const title = document.querySelector(".pdf-cover-title-en--primary");
      const noteNum = document.querySelector(".pdf-note-num");
      const sidenotes = document.querySelector(".pdf-sidenotes");
      return {
        sheetBg: getComputedStyle(sheet).backgroundColor,
        mastDisplay: getComputedStyle(mast).display,
        mastTopWidth: parseFloat(getComputedStyle(mast).borderTopWidth),
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        noteBorder: parseFloat(getComputedStyle(noteNum).borderTopWidth),
        sidenoteRule: parseFloat(getComputedStyle(sidenotes).borderLeftWidth)
      };
    });
    t.expect(printStyle.sheetBg).toBe("rgb(253, 252, 248)");
    t.expect(printStyle.mastDisplay).toBe("flex");
    t.expect(printStyle.mastTopWidth).toBeGreaterThan(1);
    t.expect(printStyle.titleSize).toBeGreaterThan(30);
    t.expect(printStyle.noteBorder).toBe(0);
    t.expect(printStyle.sidenoteRule).toBeGreaterThan(0);
    t.expect(page.errors).toEqual([]);
  });
});
