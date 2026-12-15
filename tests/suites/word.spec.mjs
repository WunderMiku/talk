import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

suite("dictionary · word lookup", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
  });

  s.afterEach(async (state) => {
    await state.env?.closeContexts?.();
  });

  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("paints the word, senses and examples", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    t.expect(await page.textContent(".word-title")).toBe("serendipity");
    t.expect(await page.locator(".meaning-card .sense").count()).toBeGreaterThanOrEqual(1);
    t.expect(await page.locator(".example-card").count()).toBeGreaterThanOrEqual(1);
    t.expect(await page.locator(".reclassify").count()).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("hits the cache on a reload instead of the model", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    t.expect(state.env.server.mock.requestsOf("word").length).toBe(1);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForPage("word");
    t.expect(await page.textContent(".word-title")).toBe("serendipity");
    t.expect(state.env.server.mock.requestsOf("word").length).toBe(1);
  });

  s.test("opens a nested word layer from the family card", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "take" }, { fixture: "word-take" });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    await page.locator(".keyeye").first().click();
    await page.waitForSelector(".word-layer .word-title");
    t.expect(await page.locator(".word-layer .word-title").innerText()).toBe("take");
    t.expect(await page.locator(".word-layer").count()).toBe(1);
  });

  s.test("opens collocation chips in a drawer layer and closes back to the originating word or wordbook", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    // Clicking a collocation opens a chunk drawer (.word-layer) rather than navigating away.
    await page.locator(".collocation").first().click();
    await page.waitForSelector('.word-layer[data-layer-kind="chunk"].is-open .chunk-title');
    t.expect(await page.evaluate(() => location.hash)).toContain("#/word/serendipity");

    // Closing the drawer returns directly to the word page.
    await page.click('.word-layer[data-layer-kind="chunk"] [data-action="layer-back"]');
    await page.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length === 0);
    t.expect(await page.textContent(".word-title")).toBe("serendipity");

    // Also works from inside a wordbook deck without losing the deck.
    await page.click('[data-action="save"]');
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="history"]');
    await page.waitForSelector(".sheet");
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.waitForSelector('[data-action="wb-open-book"]');
    await page.locator('[data-action="wb-open-book"]').first().click();
    await page.waitForSelector('[data-action="saved-item"]');
    await page.locator('[data-action="saved-item"]').first().click();
    await page.waitForSelector(".word-layer.has-deck.is-open .collocation");

    await page.locator(".word-layer.has-deck.is-open .collocation").first().click();
    await page.waitForSelector('.word-layer[data-layer-kind="chunk"].is-open .chunk-title');
    t.expect(await page.locator(".word-layer:not(.is-closing)").count()).toBe(2);

    await page.click('.word-layer[data-layer-kind="chunk"] [data-action="layer-back"]');
    await page.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length === 1);
    t.expect(await page.locator(".word-layer.has-deck.is-open .wb-deck-bar").count()).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("preserves SVG copy buttons across language switches even when word collides with TALK_CONTENT keys", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "home" }, {
      content: JSON.stringify({
        word: "home",
        phonetic: "/həʊm/",
        pos: "n.",
        translation: "家；归属地",
        short: "the place where one lives",
        senses: [{ zh: "家", en: "the place where one lives", label: "核心义" }],
        family: [],
        synonyms: [],
        antonyms: [],
        examples: [{ en: "Home is where the heart is.", zh: "心之所安即是家。" }],
        examplesByTheme: { paper: [{ en: "Home is where the heart is.", zh: "心之所安即是家。" }] },
        collocations: ["at home"],
        note: "可作名词、副词。",
        noteEn: "Used as a noun or adverb."
      })
    });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "home");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    // Switch language twice (zh -> pure-en -> zh) so applyContentCopy runs repeatedly; verify SVG copy buttons stay intact each time.
    for (const lang of ["pure-en", "zh"]) {
      await page.click('[data-action="back"]');
      await page.waitForPage("home");
      await page.click('[data-action="settings"]');
      await page.waitForSelector(".settings-sheet");
      await page.click('[data-action="settings-tab"][data-tab="appearance"]');
      await page.click(`[data-action="lang"][data-lang="${lang}"]`);
      await page.click('[data-action="save-settings"]');
      await page.waitForSelector(".sheet-backdrop", { state: "hidden" });
      await page.fill("#search-input", "home");
      await page.keyboard.press("Enter");
      await page.waitForPage("word");

      const copyBtnCheck = await page.evaluate(() => {
        const heroCopy = document.querySelector('.word-subrow .word-copy[data-action="copy-text"]');
        const exCopy = document.querySelector('.example-card .example-copy[data-action="copy-text"]');
        return {
          heroHasSvg: Boolean(heroCopy?.querySelector("svg")),
          heroText: (heroCopy?.textContent || "").trim(),
          heroCopyAttr: heroCopy?.dataset.copyText || "",
          exHasSvg: Boolean(exCopy?.querySelector("svg")),
          exText: (exCopy?.textContent || "").trim(),
          exCopyAttr: exCopy?.dataset.copyText || ""
        };
      });
      t.expect(copyBtnCheck.heroHasSvg).toBe(true);
      t.expect(copyBtnCheck.heroText).toBe("");
      t.expect(copyBtnCheck.heroCopyAttr).toBe("home");
      t.expect(copyBtnCheck.exHasSvg).toBe(true);
      t.expect(copyBtnCheck.exText).toBe("");
      t.expect(copyBtnCheck.exCopyAttr.startsWith("Home is where the heart is.")).toBe(true);
    }
    t.expect(page.errors).toEqual([]);
  });

  s.test("dynamically compacts subrow on long IPA, keeps settings on Home only, puts icon Ask AI in topbar, and limits footer to regenerate + delete", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "hypothetical" }, {
      content: {
        word: "hypothetical",
        phonetic: "/ˌhaɪ.pəˈθet.ɪ.kəl/",
        pos: "adj.",
        level: "B2",
        register: "formal",
        short: "Based on a supposed situation rather than reality.",
        translation: "假设的；假定的",
        note: "常用于学术讨论。",
        senses: [
          { pos: "adj.", zh: "假设的", en: "Suggested as a hypothesis.", tag: "核心义" },
          { pos: "n.", zh: "假设情况", en: "A hypothetical situation.", tag: "名词" }
        ],
        family: [{ word: "hypothesis", pos: "n.", gloss: "假设" }],
        synonyms: [],
        antonyms: [],
        examples: [{ en: "This is purely hypothetical.", zh: "这纯属假设。", source: "Academic" }],
        collocations: []
      }
    });
    const page = await state.env.newPage({ viewport: { width: 360, height: 844 } });
    // Mirror the Capacitor Android shell font-floor class so exact mobile typography metrics apply.
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.classList.add("is-native-app");
      });
    });
    await page.open("/");
    await page.fill("#search-input", "hypothetical");
    await page.keyboard.press("Enter");
    await page.waitForSelector('.word-layer.is-push-layer[data-page="word"] .word-subrow, .screen[data-page="word"] .word-subrow');

    const audit = await page.evaluate(() => {
      const root = document.querySelector('.word-layer.is-push-layer[data-page="word"]') || document.querySelector('.screen[data-page="word"]');
      const sub = root?.querySelector(".word-subrow");
      const tools = sub?.querySelector(".subrow-tools");
      const speak = tools?.querySelector('[data-action="speak"]');
      const speakLabel = speak?.querySelector(".speak-label");
      const regenAudio = tools?.querySelector('[data-action="regenerate-audio"]');
      const copy = tools?.querySelector('[data-action="copy-text"]');
      const topActions = root?.querySelector(".topbar .top-actions");
      const askBtn = topActions?.querySelector('[data-action="ask-ai-about"]');
      const footerActions = [...(root?.querySelectorAll(".page-actions button") || [])].map((b) => b.dataset.action);
      return {
        isCompact: Boolean(sub?.classList.contains("is-compact")),
        speakLabelHidden: speakLabel ? getComputedStyle(speakLabel).display === "none" : false,
        sameRow: Boolean(
          sub && speak && regenAudio && copy &&
          Math.abs(speak.getBoundingClientRect().top - regenAudio.getBoundingClientRect().top) <= 3 &&
          Math.abs(speak.getBoundingClientRect().top - copy.getBoundingClientRect().top) <= 3 &&
          Math.abs((speak.getBoundingClientRect().top + speak.getBoundingClientRect().height / 2) - (sub.querySelector(".ipa").getBoundingClientRect().top + sub.querySelector(".ipa").getBoundingClientRect().height / 2)) <= 10
        ),
        hasRegenIconSvg: Boolean(regenAudio?.querySelector("svg")),
        topbarSettingsCount: root ? root.querySelectorAll('.topbar [data-action="settings"]').length : -1,
        hasTopbarAskAi: Boolean(askBtn),
        askAiIconOnly: askBtn ? (askBtn.textContent || "").trim() === "" && Boolean(askBtn.querySelector("svg")) : false,
        askAiIsLeftmost: Boolean(topActions && askBtn && [...topActions.children].indexOf(askBtn) === 0),
        footerActions
      };
    });

    t.expect(audit).toEqual({
      isCompact: true,
      speakLabelHidden: true,
      sameRow: true,
      hasRegenIconSvg: true,
      topbarSettingsCount: 0,
      hasTopbarAskAi: true,
      askAiIconOnly: true,
      askAiIsLeftmost: true,
      footerActions: ["regenerate-word", "delete-word-cache"]
    });
    t.expect(page.errors).toEqual([]);
  });

  s.test("bookmark button reflects saved state across chunks, inflected lemmas, punctuation, themes, and live wordbook edits", async (state, t) => {
    state.env.server.mock.on(
      { task: "word", query: "persisted" },
      {
        content: {
          word: "persist",
          phonetic: "/pəˈsɪst/",
          pos: "v.",
          translation: "坚持；持续存在",
          short: "continue firmly",
          senses: [{ zh: "持续存在", en: "continue to exist" }]
        }
      }
    );
    state.env.server.mock.on(
      { task: "chunk", query: "take off" },
      {
        content: {
          chunk: "take off",
          form: "phrasal verb",
          translation: "起飞；脱下",
          short: "leave the ground or rise rapidly",
          senses: [{ zh: "起飞；突然成功", en: "become airborne or rapidly successful" }],
          examples: [{ en: "Her career really took off.", zh: "她的事业真正起飞了。" }]
        }
      }
    );

    const seededBooks = {
      version: 1,
      books: [
        {
          id: "dense-stacks",
          name: "密集书库",
          system: true,
          createdAt: 1700000000000,
          items: [
            { term: "persisted", addedAt: 1700000001000 },
            { term: "take off", addedAt: 1700000002000 }
          ]
        },
        {
          id: "book-custom-save",
          name: "精读摘录",
          system: false,
          createdAt: 1700000003000,
          items: [{ term: "Serene.", addedAt: 1700000004000 }]
        }
      ]
    };

    const page = await state.env.newPage();
    await page.addInitScript((wb) => {
      localStorage.setItem("talk.wordbooks.v1", JSON.stringify(wb));
      localStorage.setItem("talk.theme.v1", "folio-press");
    }, seededBooks);
    await page.open("/");

    // 1. Word saved in custom book with uppercase + trailing period ("Serene.") shows as saved & visually distinct in folio-press.
    await page.fill("#search-input", "serene");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    const sereneState = await page.evaluate(() => {
      const saveBtn = document.querySelector('[data-action="save"]');
      const shareBtn = document.querySelector('[data-action="share-page"]');
      const path = saveBtn?.querySelector("svg path");
      const saveBg = saveBtn ? getComputedStyle(saveBtn).backgroundColor : "";
      const shareBg = shareBtn ? getComputedStyle(shareBtn).backgroundColor : "";
      const pathFill = path ? getComputedStyle(path).fill : "";
      return {
        isSaved: Boolean(saveBtn?.classList.contains("is-saved")),
        pressed: saveBtn?.getAttribute("aria-pressed"),
        distinctBg: Boolean(saveBg && shareBg && saveBg !== shareBg),
        filledIcon: Boolean(pathFill && pathFill !== "none")
      };
    });
    t.expect(sereneState).toEqual({
      isSaved: true,
      pressed: "true",
      distinctBg: true,
      filledIcon: true
    });

    // 2. Multi-word chunk ("take off") shows as saved (regression for chunkSlug '+' mismatch).
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    const chunkSaved = await page.evaluate(() => ({
      isSaved: Boolean(document.querySelector('[data-action="save"]')?.classList.contains("is-saved")),
      pressed: document.querySelector('[data-action="save"]')?.getAttribute("aria-pressed")
    }));
    t.expect(chunkSaved).toEqual({ isSaved: true, pressed: "true" });

    // 3. Inflected wordbook entry ("persisted") shows as saved when model returns lemma ("persist"), and tapping unsave removes it cleanly.
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "persisted");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    t.expect(await page.locator('[data-action="save"].is-saved').count()).toBe(1);
    await page.click('[data-action="save"]');
    t.expect(await page.locator('[data-action="save"].is-saved').count()).toBe(0);
    t.expect(await page.evaluate(() => window.TALK_WORDBOOKS.hasTerm("persisted"))).toBe(false);

    // 4. Constructivist theme must preserve natural model casing (never force ALL-CAPS on headwords).
    state.env.server.mock.on(
      { task: "word", query: "Kafkaesque" },
      {
        content: {
          word: "Kafkaesque",
          phonetic: "/ˌkæf.kəˈesk/",
          pos: "adj.",
          translation: "卡夫卡式的；荒诞压抑的",
          short: "nightmarishly complex and surreal",
          senses: [{ zh: "卡夫卡式的", en: "marked by surreal bureaucracy" }]
        }
      }
    );
    await page.evaluate(() => window.TALK_THEME.apply("constructivist"));
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "Kafkaesque");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    const casingCheck = await page.evaluate(() => {
      const h1 = document.querySelector(".word-title");
      return {
        text: h1?.textContent?.trim() || "",
        transform: h1 ? getComputedStyle(h1).textTransform : ""
      };
    });
    t.expect(casingCheck).toEqual({ text: "Kafkaesque", transform: "none" });
    t.expect(page.errors).toEqual([]);
  });

  s.test("long-pressing an English word opens contextual gloss bubble below it, hides optional collocation when absent, dismisses on outside tap, and stays disabled in Reader", async (state, t) => {
    state.env.server.mock.on({ task: "word", query: "addicted" }, {
      content: JSON.stringify({
        word: "addicted",
        phonetic: "/əˈdɪk.tɪd/",
        pos: "adj.",
        translation: "上瘾的；沉迷的",
        short: "physically or mentally dependent on something",
        senses: [{ zh: "上瘾的；沉迷的", en: "dependent on a habit or substance", label: "核心义" }],
        examples: [{ en: "He has been addicted to video games since he was a teenager.", zh: "他从青少年起就沉迷于电子游戏。" }],
        examplesByTheme: { paper: [{ en: "He has been addicted to video games since he was a teenager.", zh: "他从青少年起就沉迷于电子游戏。" }] }
      })
    });
    state.env.server.mock.queue({ task: "contextBubble" }, [
      {
        content: JSON.stringify({
          word: "addicted",
          pos: "adj.",
          meaning: "沉迷于（电子游戏）的",
          meaningEn: "compulsively hooked on something",
          collocation: "be addicted to",
          note: "固定搭配，表示对某事上瘾。",
          noteEn: "Fixed phrase for being hooked on something."
        })
      },
      {
        content: JSON.stringify({
          word: "teenager",
          pos: "n.",
          meaning: "青少年",
          meaningEn: "a young person aged 13 to 19",
          collocation: "",
          note: "",
          noteEn: ""
        })
      }
    ]);
    state.env.server.mock.on({ task: "chunk" }, { fixture: "chunk-takeoff" });

    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "addicted");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    await page.waitForSelector(".example-en");

    // Helper: measure exact viewport coordinates of a word inside a selector.
    const wordCoords = async (selector, targetWord) => {
      await page.evaluate((sel) => {
        document.querySelector(sel)?.scrollIntoView({ block: "center", behavior: "instant" });
      }, selector);
      await page.waitForTimeout(80);
      return page.evaluate(([sel, word]) => {
        const root = document.querySelector(sel);
        if (!root) return null;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const val = node.nodeValue || "";
          const i = val.toLowerCase().indexOf(word.toLowerCase());
          if (i >= 0) {
            const r = document.createRange();
            r.setStart(node, i);
            r.setEnd(node, i + word.length);
            const rect = r.getBoundingClientRect();
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, bottom: rect.bottom };
          }
          node = walker.nextNode();
        }
        return null;
      }, [selector, targetWord]);
    };

    // 1. Long-press "addicted" inside the example sentence: highlights companions "been" & "to" and makes collocation clickable as a Chunk!
    const firstWord = "addicted";
    const pt1 = await wordCoords(".example-en", firstWord);
    t.expect(Boolean(pt1)).toBe(true);

    await page.mouse.move(pt1.x, pt1.y);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();

    await page.waitForSelector('#context-gloss-bubble[data-open="1"] .ctx-bubble-meaning');
    const firstBubble = await page.evaluate(() => ({
      meaning: document.querySelector("#context-gloss-bubble .ctx-bubble-meaning")?.textContent?.trim() || "",
      pattern: document.querySelector("#context-gloss-bubble .ctx-pattern-text")?.textContent?.trim() || "",
      mergedCount: document.querySelectorAll(".ctx-word-highlight.is-primary-merged").length,
      totalCollocationPills: document.querySelectorAll(".ctx-word-highlight.is-collocation").length,
      baseVisible: Boolean(document.querySelector("#context-gloss-highlight.is-visible")),
      top: document.querySelector("#context-gloss-bubble")?.getBoundingClientRect()?.top || 0,
      placement: document.querySelector("#context-gloss-bubble")?.dataset?.placement || ""
    }));
    t.expect(firstBubble.meaning).toBe("沉迷于（电子游戏）的");
    t.expect(firstBubble.pattern).toBe("be addicted to");
    // Same-line adjacent "been addicted to" merges into ONE single continuous pill with zero overlapping base pill.
    t.expect(firstBubble.mergedCount).toBe(1);
    t.expect(firstBubble.totalCollocationPills).toBe(1);
    t.expect(firstBubble.baseVisible).toBe(false);
    t.expect(firstBubble.placement === "bottom" || firstBubble.placement === "top").toBe(true);
    if (firstBubble.placement === "bottom") {
      t.expect(firstBubble.top >= pt1.bottom - 2).toBe(true);
    }

    // Verify request sent word + full sentence context with thinking disabled.
    const bubbleReqs = state.env.server.mock.requests.filter((r) => {
      const u = r?.body?.messages?.find((m) => m.role === "user")?.content || "";
      return u.includes('"task":"contextBubble"');
    });
    t.expect(bubbleReqs.length).toBe(1);
    const reqUser = JSON.parse(bubbleReqs[0].body.messages.find((m) => m.role === "user").content);
    t.expect(reqUser.word.toLowerCase()).toBe(firstWord.toLowerCase());
    t.expect(reqUser.sentence.length).toBeGreaterThan(firstWord.length + 5);

    // 2. Clicking outside dismisses the bubble AND clears companion collocation highlights.
    await page.mouse.click(10, 10);
    await page.waitForFunction(() => !document.querySelector('#context-gloss-bubble[data-open="1"]'));
    t.expect(await page.locator(".ctx-word-highlight.is-collocation").count()).toBe(0);

    // 2b. Toggling L2-First re-uses the cached bilingual payload and renders clean English meaning with zero blurred Chinese!
    await page.click('[data-action="toggle-l2-first"]');
    const pt1L2 = await wordCoords(".example-en", firstWord);
    await page.mouse.move(pt1L2.x, pt1L2.y);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await page.waitForSelector('#context-gloss-bubble[data-open="1"] .ctx-bubble-meaning');
    const l2Bubble = await page.evaluate(() => ({
      meaning: document.querySelector("#context-gloss-bubble .ctx-bubble-meaning")?.textContent?.trim() || "",
      note: document.querySelector("#context-gloss-bubble .ctx-bubble-note")?.textContent?.trim() || "",
      maskedCount: document.querySelectorAll("#context-gloss-bubble [data-l2-mask]").length,
      hasCjk: /[\u3400-\u9fff]/.test(document.querySelector("#context-gloss-bubble .ctx-bubble-meaning")?.textContent || "")
    }));
    t.expect(l2Bubble).toEqual({
      meaning: "compulsively hooked on something",
      note: "Fixed phrase for being hooked on something.",
      maskedCount: 0,
      hasCjk: false
    });

    // 2c. Clicking the collocation pill opens it directly as a Chunk drawer layer with clean "第 1 层" header (no trailing origin/relation noise)!
    await page.click('#context-gloss-bubble [data-ctx-action="open-chunk"]');
    await page.waitForSelector('.word-layer[data-layer-kind="chunk"].is-open .chunk-title');
    t.expect(await page.locator('#context-gloss-bubble[data-open="1"]').count()).toBe(0);
    t.expect((await page.textContent('.word-layer[data-layer-kind="chunk"] .topbar-context .mono')).trim()).toBe("第 1 层");
    await page.click('.word-layer[data-layer-kind="chunk"] [data-action="layer-back"]');
    await page.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length === 0);
    await page.click('[data-action="toggle-l2-first"]');

    // 3. Long-pressing another word whose response has NO collocation omits .ctx-bubble-pattern completely.
    const secondWord = "teenager";
    const pt2 = await wordCoords(".example-en", secondWord);
    await page.mouse.move(pt2.x, pt2.y);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await page.waitForSelector('#context-gloss-bubble[data-open="1"] .ctx-bubble-meaning');
    t.expect(await page.textContent("#context-gloss-bubble .ctx-bubble-meaning")).toBe("青少年");
    t.expect(await page.locator("#context-gloss-bubble .ctx-bubble-pattern").count()).toBe(0);
    await page.mouse.click(10, 10);
    await page.waitForFunction(() => !document.querySelector('#context-gloss-bubble[data-open="1"]'));

    // 4. Inside Intensive Reader, long-pressing English prose must NOT open #context-gloss-bubble.
    await page.click('[data-action="module"][data-module="reader"]');
    await page.waitForSelector(".reader-page");
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-en-prose p");
    const readerPt = await wordCoords(".pdf-en-prose p", "the");
    if (readerPt) {
      await page.mouse.move(readerPt.x, readerPt.y);
      await page.mouse.down();
      await page.waitForTimeout(500);
      await page.mouse.up();
      t.expect(await page.locator('#context-gloss-bubble[data-open="1"]').count()).toBe(0);
    }

    t.expect(page.errors).toEqual([]);
  });
});

suite("dictionary · generation receipt", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-obfuscate" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
  });

  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("shows ms, model and tokens once, then the model at the foot of a cached page", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "obfuscate");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    const meta = await page.textContent(".gen-meta");
    t.expect(meta).toContain("ms");
    t.expect(meta).toContain("mock-model");
    t.expect(meta).toContain("tok");
    t.expect(await page.locator(".page-gen-note").count()).toBe(0);

    const before = state.env.server.mock.requestsOf("word").length;
    await page.open("/");
    await page.fill("#search-input", "obfuscate");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    t.expect(state.env.server.mock.requestsOf("word").length).toBe(before);
    t.expect(await page.locator(".gen-meta").count()).toBe(0);
    t.expect(await page.textContent(".page-gen-note")).toContain("mock-model");
  });

  s.test("allows desktop mouse drag-selection on English text, opens demo translation detail sheets, and persists cleared API keys", async (state, t) => {
    // 1. Desktop mouse drag-selection across an English example must not be blocked by context-bubble selectstart.
    const page = await state.env.newPage();
    await page.open("/#/word/serendipity");
    await page.waitForSelector(".example-en");
    const pts = await page.evaluate(() => {
      const el = document.querySelector(".example-en");
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if ((node.nodeValue || "").trim().length >= 8) break;
      }
      const range = document.createRange();
      const len = node.nodeValue.length;
      range.setStart(node, Math.min(2, len));
      range.setEnd(node, Math.min(len, 18));
      const r = range.getBoundingClientRect();
      return { x1: r.left + 1, y: r.top + r.height / 2, x2: r.right - 1 };
    });
    await page.mouse.move(pts.x1, pts.y);
    await page.mouse.down();
    await page.mouse.move(pts.x2, pts.y, { steps: 8 });
    await page.mouse.up();
    const selLen = await page.evaluate(() => (window.getSelection()?.toString() || "").trim().length);
    t.expect(selLen).toBeGreaterThan(2);

    // 2. Clearing a saved API key in Model Provider Editor must persist empty key instead of falling back to previous key.
    await page.click('[data-action="back"]');
    await page.waitForSelector('[data-action="settings"]');
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".provider-select");
    await page.locator(".provider-edit").first().click();
    await page.waitForSelector('[data-provider-field="apiKey"]');
    await page.fill('[data-provider-field="apiKey"]', "");
    await page.click('[data-action="provider-save"]');
    await page.waitForSelector(".provider-select");
    await page.waitForFunction(() => {
      try { return JSON.parse(sessionStorage.getItem("talk.model.v1") || "{}").apiKey === ""; } catch { return false; }
    });
    const savedKey = await page.evaluate(() => JSON.parse(sessionStorage.getItem("talk.model.v1") || "{}").apiKey ?? "UNEXPECTED");
    t.expect(savedKey).toBe("");
    await page.click(".sheet-close");
    t.expect(page.errors).toEqual([]);

    // 3. Offline demo translation cards open their detail sheet cleanly.
    const offline = await state.env.newPage({ config: null });
    await offline.open("/#/translator");
    await offline.waitForSelector("#translator-input");
    await offline.fill("#translator-input", "今天有点累");
    await offline.click('.translator-form button[type="submit"]');
    await offline.waitForSelector('[data-action="demo-translation"]');
    await offline.click('[data-action="demo-translation"]');
    await offline.waitForSelector('[data-action="translation-detail"]');
    await offline.locator('[data-action="translation-detail"]').first().click();
    await offline.waitForSelector(".sheet.show .translation-detail");
    t.expect(offline.errors).toEqual([]);
    await offline.close();
  });

  s.test("clickable senses expand/collapse preloaded & lazy-generated examples, wordbook batches sense examples safely, and auto-speak runs on entering any word page", async (state, t) => {
    const TINY_WAV_B64 = "UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    state.env.server.mock.setFallback("tts", {
      rawJson: { output: { audio: { data: TINY_WAV_B64 } } }
    });
    state.env.server.mock.on(
      { task: "word", query: "solace" },
      {
        content: {
          word: "solace",
          phonetic: "/ˈsɒl.əs/",
          pos: "n.",
          level: "C1",
          register: "literary",
          short: "comfort in times of distress",
          translation: "慰藉；宽慰",
          posGroups: [
            {
              pos: "n.",
              senses: [
                {
                  en: "Comfort or consolation in a time of distress.",
                  zh: "困顿时的慰藉",
                  tag: "核心义",
                  tagEn: "core",
                  example: {
                    en: "She found quiet solace in late-night reading.",
                    zh: "她在深夜阅读中找到了宁静的慰藉。"
                  }
                },
                {
                  en: "A thing that provides comfort.",
                  zh: "带来宽慰的事物",
                  tag: "引申义",
                  tagEn: "figurative"
                },
                {
                  en: "To give comfort or consolation to.",
                  zh: "抚慰；宽解",
                  tag: "书面",
                  tagEn: "formal"
                }
              ]
            }
          ],
          family: [{ word: "console", pos: "v.", gloss: "安慰", glossEn: "to comfort" }],
          examples: [{ en: "Music was his only solace.", zh: "音乐是他唯一的慰藉。" }]
        }
      }
    );
    state.env.server.mock.on(
      { task: "sense_example" },
      {
        delayMs: 120,
        content: {
          results: [
            {
              id: "g0_s1",
              en: "The garden bench became a steady solace after long hospital shifts.",
              zh: "漫长的值班之后，花园长椅成了他稳定的宽慰所在。"
            },
            {
              id: "g0_s2",
              en: "Old letters from home always solaced her through lonely winters.",
              zh: "来自家乡的旧信总能在孤寂的冬日里抚慰她。"
            }
          ]
        }
      }
    );
    state.env.server.mock.on(
      { task: "word", query: "console" },
      {
        content: {
          word: "console",
          phonetic: "/kənˈsəʊl/",
          pos: "v.",
          short: "comfort someone at a time of grief",
          translation: "安慰；抚慰",
          posGroups: [{ pos: "v.", senses: [{ en: "Comfort someone.", zh: "安慰某人", tag: "核心义", tagEn: "core" }] }]
        }
      }
    );

    const page = await state.env.newPage({
      config: {
        deckAutoSpeak: true,
        ttsEngine: "qwen",
        qwenTtsModel: "qwen-audio-3.1-tts-flash",
        qwenTtsVoice: "Cindy_v3.1",
        activeProfileId: "qwen",
        profiles: [
          {
            id: "qwen",
            name: "Qwen",
            provider: "custom",
            protocol: "openai",
            baseUrl: `${state.env.server.origin}/__mock/v1`,
            model: "qwen3.7-flash",
            apiKey: "sk-qwen-sense-test"
          }
        ]
      }
    });

    await page.open("/");
    await page.waitForPage("home");

    // 1. Entering word page from Search triggers global auto-speak automatically
    const ttsBefore = state.env.server.mock.requestsOf("tts").length;
    await page.fill("#search-input", "solace");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    await state.env.server.mock.waitForRequests(ttsBefore + 1, { task: "tts" });
    t.expect(state.env.server.mock.lastRequest("tts").body.input.text).toBe("solace");

    // 2. Clicking sense 1 (preloaded example) expands dynamically without extra request, clicking again collapses
    const sense1 = page.locator("details[data-sense-disclosure]").nth(0);
    await sense1.locator("summary.sense-trigger").click();
    t.expect(await sense1.evaluate((el) => el.open)).toBe(true);
    t.expect(await sense1.locator(".sense-example-en").innerText()).toContain("late-night reading");
    t.expect(state.env.server.mock.requestsOf("sense_example").length).toBe(0);
    await sense1.locator("summary.sense-trigger").click();
    t.expect(await sense1.evaluate((el) => el.open)).toBe(false);

    // 3. Clicking sense 2 (missing example) shows loading state, fetches ALL missing senses of this word in 1 request, and hydrates sense 3 instantly
    const sense2 = page.locator("details[data-sense-disclosure]").nth(1);
    await sense2.locator("summary.sense-trigger").click();
    await page.waitForSelector(".sense-example-card.is-loading");
    await state.env.server.mock.waitForRequests(1, { task: "sense_example" });
    await page.waitForFunction(() => {
      const el = document.querySelectorAll("details[data-sense-disclosure]")[1];
      return Boolean(el && el.querySelector(".sense-example-en")?.textContent?.includes("garden bench"));
    });
    const sentSenses = state.env.server.mock.lastRequest("sense_example").payload.senses || [];
    t.expect(sentSenses.map((it) => it.id)).toEqual(["g0_s1", "g0_s2"]);

    // Clicking sense 3 now opens immediately with 0 extra requests & highlights inflected form ("solaced")
    const sense3 = page.locator("details[data-sense-disclosure]").nth(2);
    await sense3.locator("summary.sense-trigger").click();
    t.expect(await sense3.locator(".sense-example-en").innerText()).toContain("Old letters");
    t.expect(await sense3.locator(".sense-example-en mark").innerText()).toBe("solaced");
    t.expect(state.env.server.mock.requestsOf("sense_example").length).toBe(1);

    // Sense example renders as a borderless nested left-bar quote (no closed outer box) in both light & Nocturne dark modes
    const quoteStyleLight = await page.evaluate(() => {
      const card = document.querySelector("details[data-sense-disclosure][open] .sense-example-card");
      if (!card) return null;
      const cs = getComputedStyle(card);
      return {
        borderTop: cs.borderTopWidth,
        borderRight: cs.borderRightWidth,
        borderBottom: cs.borderBottomWidth,
        borderLeft: cs.borderLeftWidth,
        bg: cs.backgroundColor
      };
    });
    t.expect(quoteStyleLight).toEqual({
      borderTop: "0px",
      borderRight: "0px",
      borderBottom: "0px",
      borderLeft: "2px",
      bg: "rgba(0, 0, 0, 0)"
    });
    const prevTheme = await page.evaluate(() => {
      const prev = document.documentElement.dataset.theme || "paper";
      window.TALK_THEME?.apply?.("nocturne");
      return prev;
    });
    await page.waitForFunction(() => {
      if (document.documentElement.dataset.theme !== "nocturne") return false;
      const link = document.getElementById("talk-theme-css");
      return !link || Boolean(link.sheet);
    });
    await page.locator("details[data-sense-disclosure]").nth(2).locator("summary.sense-trigger").click();
    const quoteStyleDark = await page.evaluate(() => {
      const card = document.querySelector("details[data-sense-disclosure][open] .sense-example-card");
      const cs = card ? getComputedStyle(card) : null;
      return cs ? {
        borderTop: cs.borderTopWidth,
        borderRight: cs.borderRightWidth,
        borderBottom: cs.borderBottomWidth,
        borderLeft: cs.borderLeftWidth,
        bg: cs.backgroundColor
      } : null;
    });
    t.expect(quoteStyleDark).toEqual({
      borderTop: "0px",
      borderRight: "0px",
      borderBottom: "0px",
      borderLeft: "2px",
      bg: "rgba(0, 0, 0, 0)"
    });
    await page.evaluate((theme) => {
      window.TALK_THEME?.apply?.(theme);
    }, prevTheme);

    // Re-opening same word uses cached sense 2 & 3 examples with 0 additional sense_example requests
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "solace");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    const sense2Reloaded = page.locator("details[data-sense-disclosure]").nth(1);
    await sense2Reloaded.locator("summary.sense-trigger").click();
    t.expect(await sense2Reloaded.locator(".sense-example-en").innerText()).toContain("garden bench");
    t.expect(state.env.server.mock.requestsOf("sense_example").length).toBe(1);

    // 4. Opening a nested word layer (family card 'console') also auto-speaks the entered word
    const ttsBeforeLayer = state.env.server.mock.requestsOf("tts").length;
    await page.click('.family-card[data-word="console"]');
    await page.waitForSelector(".word-layer");
    await state.env.server.mock.waitForRequests(ttsBeforeLayer + 1, { task: "tts" });
    t.expect(state.env.server.mock.lastRequest("tts").body.input.text).toBe("console");
    await page.click('.word-layer [data-action="layer-back"]');
    await page.waitForFunction(() => document.querySelectorAll("#layer-root .word-layer:not(.is-closing)").length === 0);

    // 5. Wordbook batch sense-example fill runs in isolated batch and rejects contaminated peer bleed
    // Note: addTerm prepends newest first, so items are [ephemeral (w0), console (w1)].
    state.env.server.mock.on(
      { task: "sense_examples_batch" },
      {
        content: {
          results: [
            { id: "w0_g0_s0", word: "ephemeral", en: "She tried to console their ephemeral sorrow.", zh: "污染例句：混入了相邻词 console。" },
            { id: "w1_g0_s0", word: "console", en: "Friends gathered to console him after the sudden loss.", zh: "朋友们聚在一起安慰突然遭逢变故的他。" }
          ]
        }
      }
    );
    state.env.server.mock.on(
      { task: "word", query: "ephemeral" },
      {
        content: {
          word: "ephemeral",
          phonetic: "/ɪˈfem.ər.əl/",
          pos: "adj.",
          short: "lasting for a very short time",
          translation: "短暂的",
          posGroups: [{ pos: "adj.", senses: [{ en: "Lasting for a very short time.", zh: "转瞬即逝的", tag: "核心义", tagEn: "core" }] }]
        }
      }
    );
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "ephemeral");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    await page.evaluate(() => {
      window.TALK_WORDBOOKS.addTerm("console");
      window.TALK_WORDBOOKS.addTerm("ephemeral");
    });
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="history"]');
    await page.waitForSelector('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.click('[data-action="history-tab"][data-tab="wordbooks"]');
    await page.waitForSelector('[data-action="wb-open-book"]');
    await page.locator('[data-action="wb-open-book"]').first().click();
    await page.waitForSelector('[data-action="wb-batch-senses"]');
    await page.click('[data-action="wb-batch-senses"]');
    await state.env.server.mock.waitForRequests(1, { task: "sense_examples_batch" });
    await page.waitForFunction(() => {
      const txt = document.querySelector("#wb-batch-card .wb-batch-status")?.textContent || "";
      return txt.includes("已补全");
    });
    const batchStatus = await page.locator("#wb-batch-card .wb-batch-status").innerText();
    // Only 1 clean sentence accepted (console); contaminated ephemeral sentence was rejected!
    t.expect(batchStatus).toContain("1");

    t.expect(page.errors).toEqual([]);
  });
});
