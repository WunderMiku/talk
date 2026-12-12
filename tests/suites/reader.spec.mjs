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

    // Ensure .reader-chrome & .reader-topbar buttons keep clean horizontal gutter inside .reader-workspace.
    const topbarGeometry = await page.evaluate(() => {
      const ws = document.querySelector("#workspace-root .reader-workspace").getBoundingClientRect();
      const chrome = document.querySelector("#workspace-root .reader-chrome").getBoundingClientRect();
      const back = document.querySelector('[data-reader-action="back-input"]').getBoundingClientRect();
      const exp = document.querySelector('[data-reader-action="open-modal"]').getBoundingClientRect();
      return {
        chromeLeftInset: Math.round(chrome.left - ws.left),
        chromeRightInset: Math.round(ws.right - chrome.right),
        backLeftInset: Math.round(back.left - ws.left),
        exportRightInset: Math.round(ws.right - exp.right)
      };
    });
    t.expect(topbarGeometry.chromeLeftInset).toBe(0);
    t.expect(topbarGeometry.chromeRightInset).toBe(0);
    t.expect(topbarGeometry.backLeftInset).toBeGreaterThanOrEqual(20);
    t.expect(topbarGeometry.exportRightInset).toBeGreaterThanOrEqual(20);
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
    await page.click('[data-reader-action="back-input"]');
    await page.waitForFunction(() => document.querySelectorAll("#workspace-root .reader-workspace").length === 0);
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
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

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

  s.test("stacks word layer above reader sub-page and unwinds word layer before closing reader workspace on Escape", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector("#workspace-root .reader-workspace.show .pdf-en-prose .pdf-w");

    await page.locator("#workspace-root .reader-workspace .pdf-en-prose .pdf-w").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    await page.click('[data-reader-action="dock-word"]');
    await page.waitForSelector(".reader-dock-gloss-zh");
    await page.click('[data-reader-action="dock-deep"]');
    await page.waitForSelector("#layer-root .word-layer.is-open");

    const zOrder = await page.evaluate(() => {
      const layerZ = Number(getComputedStyle(document.getElementById("layer-root")).zIndex) || 0;
      const wsZ = Number(getComputedStyle(document.getElementById("workspace-root")).zIndex) || 0;
      return { layerZ, wsZ, hasReaderWs: Boolean(document.querySelector("#workspace-root .reader-workspace")) };
    });
    t.expect(zOrder.layerZ).toBeGreaterThan(zOrder.wsZ);
    t.expect(zOrder.hasReaderWs).toBe(true);

    // First Escape pops the nested word layer while keeping the Reader article open.
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer").length === 0);
    t.expect(await page.locator("#workspace-root .reader-workspace").count()).toBe(1);

    // Second Escape closes the Reader sub-page back to the Reader landing view.
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelectorAll("#workspace-root .reader-workspace").length === 0);
    t.expect(await page.locator('#screen[data-page="reader"] .reader-page').count()).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("auto-regenerates missing language overview and blocks on reopen and live language switch without manual retry", async (state, t) => {
    const page = await state.env.newPage();
    state.env.server.mock.queue(
      { task: "docOverview" },
      [
        { fixture: "reader-overview" },
        {
          content: {
            kind: "docOverview",
            titleZh: "Commoditizing Intelligence",
            subtitle: "Pure English Overview",
            genre: "Commentary",
            tone: "Crisp and analytical",
            summary: "Open-weight models reshape AI economics through commodity inference.",
            readingTips: ["Compare proprietary moats with open distribution."],
            glossary: [{ term: "orthodoxy", zh: "Orthodoxy", note: "Established conventional doctrine." }]
          }
        },
        {
          content: {
            kind: "docOverview",
            titleZh: "Commoditizing Intelligence",
            subtitle: "English UI Mode Overview",
            genre: "Commentary",
            tone: "Crisp and analytical",
            summary: "Open-weight competition commoditizes core intelligence layers.",
            readingTips: ["Focus on cost curves."],
            glossary: [{ term: "orthodoxy", zh: "Orthodoxy", note: "Established belief." }]
          }
        }
      ]
    );
    state.env.server.mock.queue(
      { task: "docBlock" },
      [
        { fixture: "reader-block" },
        {
          content: {
            kind: "docBlock",
            translation: "Pure-English Mode Note: open-weight rivals lower marginal barriers.",
            focusSentence: {
              en: "However, the rapid ascent of open-weight model developers has fundamentally disrupted this assumption.",
              why: "Adversative transition with present perfect highlights rapid open-weight progress."
            },
            notes: [{ term: "orthodoxy", pos: "n.", inContextZh: "Established doctrine", nuance: "Conventional belief that goes unquestioned." }]
          }
        },
        {
          content: {
            kind: "docBlock",
            translation: "English UI Mode Note: open-weight rivals lower barriers.",
            focusSentence: {
              en: "However, the rapid ascent of open-weight model developers has fundamentally disrupted this assumption.",
              why: "Contrastive clause with present perfect underscores momentum."
            },
            notes: [{ term: "orthodoxy", pos: "n.", inContextZh: "Established doctrine", nuance: "Accepted view in the field." }]
          }
        }
      ]
    );

    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector("#workspace-root .reader-workspace.show .pdf-sheet--study");
    t.expect(state.env.server.mock.requestsOf("docOverview").length).toBe(1);
    t.expect(state.env.server.mock.requestsOf("docBlock").length).toBe(1);

    // Case A: Switch to Pure English in Settings and reopen from recent docs -> must auto-generate, never show retry error.
    await page.click('[data-reader-action="back-input"]');
    await page.waitForSelector(".reader-recent-row");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

    await page.click('[data-reader-action="open-recent"]');
    await page.waitForFunction(() => {
      const txt = document.querySelector("#workspace-root .reader-workspace")?.textContent || "";
      return txt.includes("Pure English Overview") && txt.includes("Established doctrine");
    });
    t.expect(state.env.server.mock.requestsOf("docOverview").length).toBe(2);
    t.expect(state.env.server.mock.requestsOf("docBlock").length).toBe(2);
    t.expect((await page.textContent("#workspace-root .reader-workspace")).includes("尚未生成")).toBe(false);

    // Case B: Switch live inside an open article back to zh -> uses cached zh with 0 new requests,
    // and then switch to uncached "en" live inside the open article -> auto-generates without retry clicks.
    await page.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

    await page.waitForFunction(
      () => document.querySelector("#workspace-root .reader-workspace .pdf-cover-title-zh")?.textContent?.includes("开放权重模型的商业逻辑")
    );
    t.expect(state.env.server.mock.requestsOf("docOverview").length).toBe(2);
    t.expect(state.env.server.mock.requestsOf("docBlock").length).toBe(2);

    await page.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForSelector(".sheet-backdrop", { state: "hidden" });

    await page.waitForFunction(() => {
      const txt = document.querySelector("#workspace-root .reader-workspace")?.textContent || "";
      return txt.includes("English UI Mode Overview") && txt.includes("English UI Mode Note");
    });
    t.expect(state.env.server.mock.requestsOf("docOverview").length).toBe(3);
    t.expect(state.env.server.mock.requestsOf("docBlock").length).toBe(3);
    t.expect((await page.textContent("#workspace-root .reader-workspace")).includes("尚未生成")).toBe(false);
    t.expect(page.errors).toEqual([]);
  });
  s.test("tracks reading progress separately from analysis and persists Aa typography preferences", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-sheet--text");

    await page.evaluate(() => {
      const host = document.querySelector("#workspace-root .reader-workspace-scroll");
      host.scrollTop = host.scrollHeight;
    });
    await page.waitForFunction(() => {
      const fill = document.querySelector(".reader-read-fill");
      return fill && /scaleX\(0\.9|scaleX\(1\)/.test(fill.style.transform);
    });
    t.expect(await page.textContent("[data-read-pct]")).toMatch(/^(9\d|100)%$/);

    await page.click('[data-reader-action="typo-toggle"]');
    await page.waitForSelector(".reader-typo-panel");
    await page.click('[data-reader-action="typo-fs"][data-val="1"]');
    await page.click('[data-reader-action="typo-fs"][data-val="1"]');
    await page.click('[data-reader-action="typo-font"][data-val="serif"]');
    const typo = await page.evaluate(() => {
      const p = document.querySelector(".pdf-en-prose p");
      const cs = getComputedStyle(p);
      return { fs: cs.fontSize, family: cs.fontFamily, saved: JSON.parse(localStorage.getItem("talk.readerPrefs.v1")) };
    });
    t.expect(typo.fs).toBe("20px");
    t.expect(typo.family).toContain("TalkNewsreader");
    t.expect(typo.saved.fs).toBe(3);
    t.expect(typo.saved.font).toBe("serif");

    await page.click('[data-reader-action="typo-reset"]');
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".pdf-en-prose p")).fontSize === "16px");
    t.expect(await page.evaluate(() => JSON.parse(localStorage.getItem("talk.readerPrefs.v1")).fs)).toBe(null);
    t.expect(page.errors).toEqual([]);
  });

  s.test("highlights a phrase with a note, survives re-render and reopen, and lists it in 我的批注", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");

    await page.locator(".pdf-en-prose .pdf-w").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    t.expect(await page.textContent('[data-reader-action="dock-mark"]')).toBe("划线");
    await page.click('[data-reader-action="dock-mark"]');
    await page.waitForSelector(".reader-mark-pop");
    await page.click('[data-reader-action="mark-color"][data-val="1"]');
    await page.fill(".reader-mark-note", "开篇定调");
    await page.click('[data-reader-action="mark-done"]');

    t.expect(await page.locator(".pdf-w.pdf-mark.mc-1").count()).toBe(1);
    t.expect(await page.locator(".pdf-w.pdf-mark.has-note").count()).toBe(1);

    // A full re-render (toggle focus) must keep the mark.
    await page.click('[data-reader-action="toggle-focus-en"]');
    await page.waitForSelector(".pdf-w.pdf-mark.mc-1");

    await page.click('[data-reader-action="typo-toggle"]');
    await page.click('[data-reader-action="marks-open"]');
    await page.waitForSelector(".reader-marks-item");
    t.expect(await page.textContent(".reader-marks-note")).toBe("开篇定调");

    // Close and reopen from the recent library: marks are persisted on the doc record.
    await page.click('[data-reader-action="marks-close"]');
    await page.click('[data-reader-action="back-input"]');
    await page.waitForSelector(".reader-recent-row");
    await page.waitForTimeout(300);
    await page.click('[data-reader-action="open-recent"]');
    await page.waitForSelector(".pdf-w.pdf-mark.mc-1");
    t.expect(await page.locator(".pdf-w.pdf-mark.has-note").count()).toBe(1);

    // Tapping the same word again offers 批注 (edit) instead of creating a duplicate.
    await page.locator(".pdf-w.pdf-mark").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    t.expect(await page.textContent('[data-reader-action="dock-mark"]')).toBe("批注");
    await page.click('[data-reader-action="dock-mark"]');
    await page.waitForSelector(".reader-mark-pop");
    await page.click('[data-reader-action="mark-delete"]');
    t.expect(await page.locator(".pdf-w.pdf-mark").count()).toBe(0);
    t.expect(page.errors).toEqual([]);
  });
});
