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
    await page.waitForFunction(() => document.querySelectorAll("#workspace-root .reader-workspace").length === 0);
    await page.waitForSelector(".reader-recent-row");
    t.expect(await page.locator(".reader-recent-row").count()).toBe(1);

    await page.click('[data-reader-action="delete-recent"]');
    await page.waitForFunction(() => document.querySelectorAll(".reader-recent-row").length === 0);

    // Pasting multiple paragraphs separated by single \n must render distinct <p> elements (never merged into 1 wall of text).
    const multiParaSingleNl = [
      "Three Distinct Paragraphs",
      "First paragraph discusses why clear paragraph boundaries help readers locate words rapidly.",
      "Second paragraph contrasts single-newline pasted prose with hard-wrapped plain text files.",
      "Third paragraph confirms that every original paragraph remains its own readable block."
    ].join("\n");
    await page.fill("#reader-textarea", multiParaSingleNl);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForFunction(() => {
      const ws = document.querySelector("#workspace-root .reader-workspace:not(.is-closing)");
      return Boolean(ws?.querySelector(".pdf-sheet--study") && ws.textContent?.includes("First paragraph"));
    });
    const renderedParas = await page.locator("#workspace-root .reader-workspace:not(.is-closing) .pdf-sheet--text .pdf-en-prose p").count();
    t.expect(renderedParas).toBe(3);
    t.expect(page.errors).toEqual([]);
  });

  s.test("shows inline contextual quick gloss in bottom dock and syncs saved wordbook in clock drawer", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");
    // Ensure we are on Original text (not simplifiedText) before picking original indices.
    if (await page.locator('[data-reader-action="toggle-show-simplified"].active').count()) {
      await page.click('[data-reader-action="toggle-show-simplified"]');
      await page.waitForSelector(".pdf-en-prose .pdf-w");
    }

    await page.locator(".pdf-en-prose .pdf-w").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    await page.click('[data-reader-action="dock-word"]');
    await page.waitForSelector(".reader-dock-gloss-zh");
    t.expect(state.env.server.mock.requestsOf("docQuickGloss").length).toBe(1);

    // Regression: closing the dock and looking up the SAME word again must expand detent and show cached gloss.
    await page.click('[data-reader-action="dock-close"]');
    await page.waitForFunction(() => document.querySelector("#reader-lookup-dock")?.hidden === true);
    await page.locator(".pdf-en-prose .pdf-w").first().click();
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    await page.click('[data-reader-action="dock-word"]');
    await page.waitForSelector(".reader-dock-gloss-zh");
    t.expect(await page.locator(".reader-dock-gloss-zh").isVisible()).toBe(true);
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
    // Ensure we are on Original text (not simplifiedText) before picking original indices.
    if (await page.locator('[data-reader-action="toggle-show-simplified"].active').count()) {
      await page.click('[data-reader-action="toggle-show-simplified"]');
      await page.waitForSelector(".pdf-en-prose .pdf-w");
    }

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

  s.test("Pure English Aa controls adjust font size, line height & font family, and drag-select does not auto-translate", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.evaluate(() => window.TALK_I18N.set("pure-en"));
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");
    // Ensure we are on Original text (not simplifiedText) before picking original indices.
    if (await page.locator('[data-reader-action="toggle-show-simplified"].active').count()) {
      await page.click('[data-reader-action="toggle-show-simplified"]');
      await page.waitForSelector(".pdf-en-prose .pdf-w");
    }
    await page.waitForFunction(() => document.documentElement.dataset.langMode === "pure-en");

    // Aa typography controls MUST override Pure English defaults (fontSize, lineHeight, sans font).
    await page.click('[data-reader-action="typo-toggle"]');
    await page.waitForSelector(".reader-typo-panel");
    await page.click('[data-reader-action="typo-fs"][data-val="-1"]');
    await page.click('[data-reader-action="typo-fs"][data-val="-1"]');
    await page.click('[data-reader-action="typo-lh"][data-val="0"]');
    await page.click('[data-reader-action="typo-font"][data-val="sans"]');

    await page.waitForFunction(() => getComputedStyle(document.querySelector(".pdf-en-prose p")).fontSize === "14.5px");
    const pureTypo = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".pdf-en-prose p"));
      return {
        fs: cs.fontSize,
        lhRatio: Math.round((parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)) * 100) / 100,
        family: cs.fontFamily
      };
    });
    t.expect(pureTypo.fs).toBe("14.5px");
    t.expect(pureTypo.lhRatio).toBe(1.62);
    t.expect(pureTypo.family.includes("TalkNewsreader")).toBe(false);

    // Close panel, simulate long-press touch slide selection across 2 words -> opens dock WITHOUT auto-translating.
    await page.click('[data-reader-action="typo-toggle"]');
    const quickBefore = state.env.server.mock.requestsOf("docQuickGloss").length;
    await page.evaluate(async () => {
      const ws = document.querySelector("#workspace-root .reader-workspace");
      const words = [...ws.querySelectorAll(".pdf-en-prose p .pdf-w")];
      const w0 = words[0];
      const w1 = words[1];
      const r0 = w0.getBoundingClientRect();
      const r1 = w1.getBoundingClientRect();
      const mkTouch = (el, x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
      const t0 = mkTouch(w0, r0.left + 4, r0.top + 4);
      w0.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t0], targetTouches: [t0], changedTouches: [t0] }));
      await new Promise((res) => setTimeout(res, 260));
      const t1 = mkTouch(w1, r1.left + 4, r1.top + 4);
      ws.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [t1], targetTouches: [t1], changedTouches: [t1] }));
      ws.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t1] }));
    });
    await page.waitForSelector("#reader-lookup-dock:not([hidden])");
    await page.waitForTimeout(200);
    t.expect(state.env.server.mock.requestsOf("docQuickGloss").length).toBe(quickBefore);
    t.expect(await page.locator("#reader-dock-gloss").isHidden()).toBe(true);
    t.expect(page.errors).toEqual([]);
  });

  s.test("renders zero-overlap adjacent highlights, groups same-sentence marks at article end, and explains them on demand", async (state, t) => {
    state.env.server.mock.on({ task: "docMarksExplain" }, {
      content: {
        kind: "docMarksExplain",
        items: [
          {
            id: "g0",
            sentenceGloss: "多年来，人工智能界的主流共识认为前沿能力只能靠封闭壁垒维系。",
            terms: [
              { term: "prevailing orthodoxy", meaning: "主流共识；既定正统", explain: "强调行业内长期无人质疑的固有观念，为后文反转蓄势。" },
              { term: "proprietary walls", meaning: "封闭专有壁垒", explain: "以“高墙”隐喻闭源商业护城河，与后文开源形成对照。" }
            ]
          },
          {
            id: "g1",
            sentenceGloss: "开源权重模型的崛起迫使行业彻底重新审视价值究竟沉淀在何处。",
            terms: [
              { term: "rapid ascent", meaning: "迅速崛起", explain: "突出开源权重阵营在极短时间内追平前沿的势头。" }
            ]
          }
        ]
      }
    });

    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.fill("#reader-textarea", SAMPLE_ARTICLE);
    await page.click('[data-reader-action="start-read"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");
    // Ensure we are on Original text (not simplifiedText) before picking original indices.
    if (await page.locator('[data-reader-action="toggle-show-simplified"].active').count()) {
      await page.click('[data-reader-action="toggle-show-simplified"]');
      await page.waitForSelector(".pdf-en-prose .pdf-w");
    }

    // Helper: pick words [from..to] inside first paragraph via dock expand + Highlight.
    async function highlightWordRange(startIdx, count, colorIdx, note = "") {
      await page.locator(`.pdf-en-prose p .pdf-w[data-wi="${startIdx}"]`).first().click();
      await page.waitForSelector("#reader-lookup-dock:not([hidden])");
      for (let i = 1; i < count; i += 1) {
        await page.click('[data-reader-action="dock-expand-right"]');
      }
      await page.click('[data-reader-action="dock-mark"]');
      await page.waitForSelector(".reader-mark-pop");
      if (colorIdx > 0) await page.click(`[data-reader-action="mark-color"][data-val="${colorIdx}"]`);
      if (note) await page.fill(".reader-mark-note", note);
      await page.click('[data-reader-action="mark-done"]');
    }

    // Sentence 1: "For(0) years(1) the(2) prevailing(3) orthodoxy(4) ... survive(14) behind(15) proprietary(16) walls(17)"
    await highlightWordRange(3, 2, 0, "核心概念");
    await highlightWordRange(16, 2, 1);
    // Sentence 2: "However(18) the(19) rapid(20) ascent(21) ..."
    await highlightWordRange(20, 2, 2);

    // 1. Multi-word marks use seamless .pdf-mark-gap spans with ZERO overlapping box-shadow.
    const markGeom = await page.evaluate(() => {
      const marked = [...document.querySelectorAll(".pdf-w.pdf-mark")];
      const gaps = [...document.querySelectorAll(".pdf-mark-gap")];
      return {
        markedCount: marked.length,
        gapCount: gaps.length,
        anyShadow: marked.some((el) => getComputedStyle(el).boxShadow !== "none")
      };
    });
    t.expect(markGeom.markedCount).toBe(6);
    t.expect(markGeom.gapCount).toBe(3);
    t.expect(markGeom.anyShadow).toBe(false);

    // 2. Article-end digest groups both highlights from Sentence 1 together (2 sentence entries total, 0 auto LLM calls).
    await page.waitForSelector("#reader-mark-digest");
    t.expect(state.env.server.mock.requestsOf("docMarksExplain").length).toBe(0);
    const digestBefore = await page.evaluate(() => {
      const entries = [...document.querySelectorAll("#reader-mark-digest .pdf-digest-entry")];
      return {
        entryCount: entries.length,
        firstHits: [...(entries[0]?.querySelectorAll(".pdf-digest-hit") || [])].map((e) => e.textContent.trim()),
        secondHits: [...(entries[1]?.querySelectorAll(".pdf-digest-hit") || [])].map((e) => e.textContent.trim())
      };
    });
    t.expect(digestBefore.entryCount).toBe(2);
    t.expect(digestBefore.firstHits).toEqual(["prevailing orthodoxy", "proprietary walls"]);
    t.expect(digestBefore.secondHits).toEqual(["rapid ascent"]);

    // 3. Trigger on-demand explanation -> sends 1 batched docMarksExplain request and renders both highlights under Sentence 1.
    await page.click('[data-reader-action="explain-marks"]');
    await page.waitForSelector("#reader-mark-digest .pdf-digest-terms");
    t.expect(state.env.server.mock.requestsOf("docMarksExplain").length).toBe(1);
    const reqPayload = state.env.server.mock.requestsOf("docMarksExplain")[0].payload;
    t.expect(reqPayload.items.length).toBe(2);
    t.expect(reqPayload.items[0].highlights.length).toBe(2);

    const digestText = await page.locator("#reader-mark-digest").innerText();
    t.expect(digestText).toContain("主流共识；既定正统");
    t.expect(digestText).toContain("封闭专有壁垒");
    t.expect(digestText).toContain("迅速崛起");

    // 4. Close & reopen article -> saved explanations persist offline with ZERO additional LLM calls.
    await page.click('[data-reader-action="back-input"]');
    await page.waitForFunction(() => document.querySelectorAll("#workspace-root .reader-workspace").length === 0);
    await page.waitForSelector(".reader-recent-row");
    await page.click('[data-reader-action="open-recent"]');
    await page.waitForSelector("#workspace-root .reader-workspace:not(.is-closing) #reader-mark-digest .pdf-digest-terms");
    t.expect(state.env.server.mock.requestsOf("docMarksExplain").length).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("Reading Mode strips cover, sidenotes & lookup dock so taps/drags only highlight until Finish Reading exits", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-en-prose .pdf-w");

    // Enter pure Reading Mode via the cover action button (keeps 390px topbar uncrowded).
    await page.click('.pdf-cover-readmode[data-reader-action="toggle-reading-mode"]');
    await page.waitForSelector("#workspace-root .reader-workspace.is-reading-mode");

    const hiddenCheck = await page.evaluate(() => {
      const ws = document.querySelector("#workspace-root .reader-workspace");
      const hidden = (sel) => {
        const el = ws.querySelector(sel);
        return !el || getComputedStyle(el).display === "none";
      };
      return {
        coverHidden: hidden(".pdf-cover"),
        sidenotesHidden: hidden(".pdf-sidenotes"),
        studyHidden: hidden(".pdf-sheet--study"),
        appendixHidden: hidden(".pdf-appendix"),
        supHidden: hidden(".pdf-sup"),
        titleVisible: !hidden(".pdf-reading-header"),
        finishVisible: !hidden("#reader-reading-finish")
      };
    });
    t.expect(hiddenCheck).toEqual({
      coverHidden: true,
      sidenotesHidden: true,
      studyHidden: true,
      appendixHidden: true,
      supHidden: true,
      titleVisible: true,
      finishVisible: true
    });

    // Single tap in Reading Mode directly highlights the word (no lookup dock, 0 model requests).
    const reqsBefore = state.env.server.mock.requests.length;
    await page.locator(".pdf-en-prose p .pdf-w").first().click();
    await page.waitForSelector(".pdf-w.pdf-mark");
    t.expect(await page.locator("#reader-lookup-dock").isHidden()).toBe(true);
    t.expect(state.env.server.mock.requests.length).toBe(reqsBefore);

    // Touch long-press drag across 2 words directly highlights the phrase (no lookup dock, 0 model requests).
    await page.evaluate(async () => {
      const ws = document.querySelector("#workspace-root .reader-workspace");
      const words = [...ws.querySelectorAll(".pdf-en-prose p .pdf-w")];
      const w3 = words[3];
      const w4 = words[4];
      const r3 = w3.getBoundingClientRect();
      const r4 = w4.getBoundingClientRect();
      const mkTouch = (el, x, y) => new Touch({ identifier: 2, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
      const t0 = mkTouch(w3, r3.left + 4, r3.top + 4);
      w3.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t0], targetTouches: [t0], changedTouches: [t0] }));
      await new Promise((res) => setTimeout(res, 260));
      const t1 = mkTouch(w4, r4.left + 4, r4.top + 4);
      ws.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [t1], targetTouches: [t1], changedTouches: [t1] }));
      ws.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t1] }));
    });
    await page.waitForFunction(() => document.querySelectorAll(".pdf-w.pdf-mark").length === 3);
    t.expect(await page.locator("#reader-lookup-dock").isHidden()).toBe(true);
    t.expect(state.env.server.mock.requests.length).toBe(reqsBefore);

    // Click "完成阅读" at bottom -> exits Reading Mode & reveals article-end highlight digest!
    await page.click('[data-reader-action="finish-reading-mode"]');
    await page.waitForFunction(() => !document.querySelector("#workspace-root .reader-workspace")?.classList.contains("is-reading-mode"));
    await page.waitForSelector("#reader-mark-digest");
    t.expect(await page.locator("#reader-mark-digest .pdf-digest-hit").count()).toBe(2);
    t.expect(page.errors).toEqual([]);
  });

  s.test("keeps lookup dock open after mouse drag-selection, unwinds Aa panel on Escape, and layers Reader L0 modals above native bottom dock", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/#/reader");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-en-prose p .pdf-w");
    await page.waitForFunction(() => {
      const ws = document.querySelector("#workspace-root .reader-workspace.show");
      if (!ws) return false;
      const r = ws.getBoundingClientRect();
      return r.left >= 0 && r.left < 120;
    });

    // 1. Desktop mouse drag-selection across 2+ words must keep #reader-lookup-dock visible after mouseup + click.
    const dragPts = await page.evaluate(() => {
      const p = document.querySelector(".pdf-en-prose p");
      p.scrollIntoView({ block: "center", behavior: "instant" });
      const ws = [...p.querySelectorAll(".pdf-w")];
      const r1 = ws[0].getBoundingClientRect();
      const r2 = ws[2].getBoundingClientRect();
      return {
        x1: r1.left + 3,
        y1: r1.top + r1.height / 2,
        x2: r2.right - 3,
        y2: r2.top + r2.height / 2
      };
    });
    await page.mouse.move(dragPts.x1, dragPts.y1);
    await page.mouse.down();
    await page.mouse.move(dragPts.x2, dragPts.y2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    t.expect(await page.locator("#reader-lookup-dock").isHidden()).toBe(false);

    // 2. Escape unwinds Aa typography panel before leaving the Reader article.
    await page.click('[data-reader-action="typo-toggle"]');
    await page.waitForSelector(".reader-typo-panel");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".reader-typo-panel"));
    t.expect(await page.locator("#workspace-root .reader-workspace").count()).toBe(1);

    // 3. Native mobile Reader L0 modal (wb-open-modal) stacks above the bottom .module-bar.
    const phone = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await phone.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true };
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify({
        version: 1,
        books: [{ id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "serendipity" }] }]
      }));
    });
    await phone.open("/#/reader");
    await phone.click('[data-reader-action="wb-open-modal"]');
    await phone.waitForSelector('.reader-wb-backdrop [data-reader-action="wb-generate-reader"]');
    const topHit = await phone.evaluate(() => {
      const btn = document.querySelector('.reader-wb-backdrop [data-reader-action="wb-generate-reader"]');
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(btn.contains(hit) || hit === btn);
    });
    t.expect(topHit).toBe(true);
    t.expect(phone.errors).toEqual([]);
    await phone.close();
    t.expect(page.errors).toEqual([]);
  });
});
