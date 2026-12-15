import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";
import {
  findTermMatchInText,
  extractContextExcerpt,
  collectContextPassages,
  buildDeckQuizQuestion,
  applyAiQuizPayload
} from "../../js/features/deck-quiz.js";

suite("deck quiz · 0-token context recall engine (unit)", { timeout: 10_000 }, (s) => {
  s.test("matches inflections & separable phrasal verbs and trims long passages without cutting sentences", async (_state, t) => {
    const m1 = findTermMatchInText("Over decades, neglect has been steadily eroding public trust.", "erode", "word");
    t.expect(m1?.matchedText).toBe("eroding");

    const m2 = findTermMatchInText("Few structures withstood the winter gale.", "withstand", "word");
    t.expect(m2?.matchedText).toBe("withstood");

    const m3 = findTermMatchInText("She took her heavy coat off at the doorway.", "take off", "chunk");
    t.expect(m3?.matchedText).toBe("took her heavy coat off");

    const longPara = [
      "Sentence one introduces the wider historical backdrop of urban transport across industrial cities in Europe and North America.",
      "Sentence two adds further statistical background about ridership and municipal budgets during the postwar boom years.",
      "Sentence three sets up the immediate problem before the turn.",
      "Beneath the brisk civility lingers a quiet reckoning that software makers have barely begun to name.",
      "Sentence five explains how readers responded once they noticed the change.",
      "Sentence six closes the chapter with a long meditation on craft, patience, and attention in everyday digital workspaces."
    ].join(" ");
    const hit = findTermMatchInText(longPara, "reckoning", "word");
    const ex = extractContextExcerpt(longPara, hit);
    t.expect(ex.isTrimmed).toBe(true);
    t.expect(ex.excerpt).toBe("Beneath the brisk civility lingers a quiet reckoning that software makers have barely begun to name.");
    t.expect(ex.match?.matchedText).toBe("reckoning");
    t.expect(ex.excerpt.length).toBeLessThan(longPara.length);

    // Opt-in AI payload merger supplies a single sentence when local context is absent and replaces options cleanly.
    const base = buildDeckQuizQuestion({ term: "pragmatic", kind: "word", corpus: {}, lexicon: {} });
    const merged = applyAiQuizPayload(base, {
      sentence: "Her pragmatic approach solved the budget dispute within an afternoon.",
      correct: { zh: "务实的；讲求实效的", en: "dealing with things sensibly and realistically" },
      distractors: [
        { zh: "理想主义的；空想的", en: "guided by ideals rather than practical limits", hint: "idealistic" },
        { zh: "模棱两可的", en: "open to more than one interpretation", hint: "ambiguous" },
        { zh: "固执己见的", en: "stubbornly refusing to change one's view", hint: "dogmatic" }
      ],
      note: { zh: "这里强调脚踏实地解决预算分歧。", en: "Highlights a practical, results-first mindset." }
    }, { rng: () => 0.2 });
    t.expect(merged.aiEnhanced).toBe(true);
    t.expect(merged.contexts.length).toBe(1);
    t.expect(merged.contexts[0].sourceKind).toBe("ai-sentence");
    t.expect(merged.options.length).toBe(4);
  });

  s.test("ranks Intensive Reader highlights > sidenotes > passages > sentence cache > cross-word cache > own examples", async (_state, t) => {
    const corpus = {
      readerDocs: [
        {
          docHash: "doc-old",
          title: "Quiet Craft",
          updatedAt: 1000,
          annotations: [{ id: "m1", b: 0, q: "resilient systems", n: "重点短语" }],
          blocks: [{ index: 0, type: "passage", text: "Old article praises resilient systems built for decades." }]
        },
        {
          docHash: "doc-new",
          title: "Modern Supply Chains",
          updatedAt: 5000,
          annotations: [],
          blocks: [{ index: 0, type: "passage", text: "Newer firms demand resilient networks under pressure." }]
        }
      ],
      readerBlocks: [
        {
          docHash: "doc-new",
          blockIndex: 0,
          data: { notes: [{ term: "resilient", inContextZh: "有韧性的；抗压的", nuance: "强调受挫后迅速恢复" }] }
        }
      ],
      sentenceRecords: [
        { data: { text: "Communities remain resilient even after severe droughts.", translation: "社区在严旱之后依然很有韧性。" } }
      ],
      wordRecords: [
        {
          data: {
            word: "fortitude",
            pos: "n.",
            translation: "刚毅",
            short: "courage in adversity",
            examples: [{ en: "Her quiet fortitude kept the resilient crew together.", zh: "她的刚毅让充满韧性的船员团结一致。" }]
          }
        },
        {
          data: {
            word: "resilient",
            pos: "adj.",
            translation: "有韧性的",
            short: "able to recover quickly from difficulties",
            examples: [{ en: "Children are remarkably resilient.", zh: "孩子有着惊人的复原力。" }]
          }
        }
      ]
    };

    const hits = collectContextPassages("resilient", "word", corpus);
    t.expect(hits.map((h) => h.sourceKind)).toEqual([
      "reader-mark",
      "reader-note",
      "sentence",
      "cross-cache",
      "own-example"
    ]);
    t.expect(hits[0].sourceLabel).toContain("精读划线");
    t.expect(hits[1].contextMeaningZh).toBe("有韧性的；抗压的");
    t.expect(hits[3].sourceLabel).toContain("fortitude");
  });

  s.test("builds 4 bilingual options with antonym/same-POS distractors and excludes true synonyms", async (_state, t) => {
    const q = buildDeckQuizQuestion({
      term: "erode",
      kind: "word",
      corpus: {
        readerDocs: [{
          docHash: "d1",
          title: "Public Trust",
          updatedAt: 2000,
          annotations: [],
          blocks: [{ index: 0, type: "passage", text: "Short-term shortcuts steadily eroded public trust." }]
        }],
        readerBlocks: [{
          docHash: "d1",
          blockIndex: 0,
          data: { notes: [{ term: "erode", inContextZh: "逐渐侵蚀；削弱" }] }
        }],
        wordRecords: [
          {
            data: {
              word: "erode",
              pos: "v.",
              phonetic: "/ɪˈrəʊd/",
              translation: "侵蚀",
              short: "gradually wear away or weaken",
              synonyms: [{ word: "undermine", pos: "v.", zh: "暗中破坏；削弱", glossEn: "weaken gradually" }],
              antonyms: [{ word: "fortify", pos: "v.", zh: "加固；增强", glossEn: "strengthen and reinforce" }]
            }
          },
          { data: { word: "undermine", pos: "v.", translation: "暗中破坏", short: "weaken gradually" } },
          { data: { word: "amplify", pos: "v.", translation: "放大；扩大", short: "increase the effect or volume of" } },
          { data: { word: "mitigate", pos: "v.", translation: "缓和；减轻", short: "make less severe or painful" } }
        ]
      },
      bookItems: ["erode", "amplify", "mitigate", "undermine"],
      rng: () => 0.25
    });

    t.expect(q.hasMeaning).toBe(true);
    t.expect(q.options.length).toBe(4);
    const correct = q.options.find((o) => o.correct);
    t.expect(correct.zh).toBe("逐渐侵蚀；削弱");
    t.expect(correct.en).toBe("gradually wear away or weaken");
    // True synonym "undermine" must be excluded from distractors.
    t.expect(q.options.some((o) => o.sourceWord === "undermine")).toBe(false);
    // Antonym "fortify" should be chosen as a high-contrast distractor.
    t.expect(q.options.some((o) => o.sourceWord === "fortify")).toBe(true);
    t.expect(q.options.every((o) => o.zh && o.en)).toBe(true);
  });

  s.test("scans large cached corpora rapidly with precompiled regexes and mines posGroups sense examples", async (_state, t) => {
    const wordRecords = [];
    for (let i = 0; i < 400; i += 1) {
      wordRecords.push({
        data: {
          word: `term${i}`,
          pos: "n.",
          translation: `释义${i}`,
          short: `definition ${i}`,
          examples: [
            { en: `Every morning term${i} echoes through the quiet harbor.`, zh: `例句 A ${i}` },
            { en: `Analysts measured term${i} across three consecutive winters.`, zh: `例句 B ${i}` }
          ],
          posGroups: [{
            pos: "n.",
            senses: [{
              zh: `释义${i}`,
              en: `definition ${i}`,
              example: { en: `Only patience turns term${i} into reliable craft.`, zh: `义项例句 ${i}` }
            }]
          }]
        }
      });
    }
    wordRecords.push({
      data: {
        word: "persist",
        pos: "v.",
        translation: "持续存在",
        short: "continue firmly",
        posGroups: [{
          pos: "v.",
          senses: [{
            zh: "持续存在",
            en: "continue to exist",
            example: { en: "Even after the storm cleared, coastal fog persisted until noon.", zh: "即使风暴散去，海岸浓雾仍持续到中午。" }
          }]
        }]
      }
    });
    wordRecords.push({
      data: {
        word: "launch",
        pos: "v.",
        translation: "启动",
        short: "start or set in motion",
        examples: [{ en: "Her career really took off once the second monograph appeared.", zh: "第二本专著问世后，她的事业真正起飞了。" }]
      }
    });

    const corpus = { readerDocs: [], readerBlocks: [], sentenceRecords: [], wordRecords };
    const t0 = performance.now();
    const verbHits = collectContextPassages("persist", "word", corpus);
    const chunkHits = collectContextPassages("take off", "chunk", corpus);
    const elapsedMs = performance.now() - t0;

    t.expect(verbHits.some((h) => h.excerpt.includes("persisted until noon"))).toBe(true);
    t.expect(chunkHits.some((h) => h.excerpt.includes("took off once"))).toBe(true);
    t.expect(elapsedMs < 250).toBe(true);
  });
});

suite("deck quiz · full-screen context recall flow (E2E)", { timeout: 60_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
  });

  s.afterAll(async (state) => {
    await state.env?.close();
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
  });

  s.test("runs 0-token full-screen quiz from Reader & cache, toggles ZH/EN, respects optional auto-advance, and summarizes missed words", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");

    // 1. Seed a Reader article in talk.docs.v1 and a wordbook containing words found in Reader + built-in cache.
    await page.evaluate(async () => {
      const db = await window.idb.openDB("talk.docs.v1", 1, {
        upgrade(d) {
          if (!d.objectStoreNames.contains("docs")) d.createObjectStore("docs", { keyPath: "docHash" });
          if (!d.objectStoreNames.contains("blocks")) d.createObjectStore("blocks", { keyPath: "cacheKey" });
        }
      });
      await db.put("docs", {
        docHash: "quiz-doc-1",
        title: "Essays on Resilience",
        updatedAt: Date.now(),
        annotations: [],
        blocks: [
          {
            index: 0,
            type: "passage",
            text: "Modern cities face sudden disruptions every decade. Yet the most resilient neighborhoods adapt through quiet mutual aid. Neighbors rebuild routines long before official grants arrive."
          }
        ]
      });
      await db.put("blocks", {
        cacheKey: "quiz-doc-1:0:zh",
        docHash: "quiz-doc-1",
        blockIndex: 0,
        data: {
          notes: [{ term: "resilient", inContextZh: "有韧性的；能迅速复原的", nuance: "指社区在冲击下保持恢复力" }]
        }
      });

      const wb = window.TALK_WORDBOOKS;
      const book = wb.createBook("精读复习册");
      wb.addTerm("serendipity", book.id);
      wb.addTerm("resilient", book.id);
    });

    // 2. Open Wordbooks -> open book -> launch Context Quiz (0 Token).
    await page.click('[data-action="history"]');
    await page.waitForSelector('.history-tab[data-tab="wordbooks"]');
    await page.click('.history-tab[data-tab="wordbooks"]');
    await page.locator('[data-action="wb-open-book"]', { hasText: "精读复习册" }).click();
    await page.waitForSelector('[data-action="wb-context-quiz"]');
    await page.click('[data-action="wb-context-quiz"]');

    // 3. Assert full-screen context quiz renders ONLY the 1 matched Reader sentence (not whole paragraph),
    // with AI toggle visible & OFF by default, and ZERO model requests.
    await page.waitForSelector(".deck-quiz-screen .dq-passage");
    t.expect(state.env.server.mock.requests.length).toBe(0);
    const firstCard = await page.evaluate(() => ({
      source: document.querySelector(".dq-source-pill")?.textContent?.trim() || "",
      passage: document.querySelector(".dq-passage")?.textContent?.trim() || "",
      hit: document.querySelector(".dq-hit")?.textContent?.trim() || "",
      optCount: document.querySelectorAll(".dq-opt").length,
      aiPressed: document.querySelector('[data-action="deck-quiz-toggle-ai"]')?.getAttribute("aria-pressed")
    }));
    t.expect(firstCard.source).toContain("精读词注");
    t.expect(firstCard.passage).toContain("resilient neighborhoods");
    t.expect(firstCard.passage.includes("Modern cities face")).toBe(false);
    t.expect(firstCard.hit).toBe("resilient");
    t.expect(firstCard.optCount).toBe(4);
    t.expect(firstCard.aiPressed).toBe("false");

    // 4. Toggle 中 / EN options in-place and confirm order stays stable while text switches to English.
    const zhOrder = await page.evaluate(() =>
      [...document.querySelectorAll(".dq-opt")].map((el) => el.dataset.optId)
    );
    await page.click('[data-action="deck-quiz-lang"]');
    await page.waitForFunction(() => document.querySelector(".deck-quiz-screen")?.dataset.quizLang === "en");
    const enState = await page.evaluate(() => ({
      order: [...document.querySelectorAll(".dq-opt")].map((el) => el.dataset.optId),
      texts: [...document.querySelectorAll(".dq-opt-text")].map((el) => el.textContent.trim())
    }));
    t.expect(enState.order).toEqual(zhOrder);
    t.expect(enState.texts.some((txt) => /[A-Za-z]{4,}/.test(txt))).toBe(true);

    // Switch back to ZH and pick the correct option -> MUST NOT auto-advance by default!
    await page.click('[data-action="deck-quiz-lang"]');
    await page.click('.dq-opt[data-opt-id="opt-correct"]');
    await page.waitForSelector(".dq-feedback.is-correct");
    await page.waitForTimeout(1050);
    // Still on word 1 ("resilient") because auto-advance is off by default.
    t.expect(await page.locator(".dq-target-word").innerText()).toBe("resilient");

    // 5. Reveal full word card, then return to quiz, then advance to word 2 ("serendipity").
    await page.click('[data-action="deck-quiz-reveal"]');
    await page.waitForSelector(".word-layer.has-deck .word-title");
    t.expect((await page.locator(".word-layer.has-deck .word-title").innerText()).toLowerCase()).toBe("resilient");
    await page.click('[data-action="deck-quiz-back"]');
    await page.waitForSelector(".deck-quiz-screen .dq-feedback.is-correct");
    await page.click('[data-action="deck-quiz-next"]');

    // 6. On word 2 ("serendipity"), answer WRONG first to test missed-word tracking, then advance to summary & retry missed!
    await page.waitForFunction(() => document.querySelector(".dq-target-word")?.textContent?.trim() === "serendipity");
    await page.locator('.dq-opt:not([data-opt-id="opt-correct"])').first().click();
    await page.waitForSelector(".dq-feedback.is-wrong");
    await page.click('[data-action="deck-quiz-next"]');

    await page.waitForSelector(".deck-quiz-screen.is-summary", { timeout: 4000 });
    const summaryText = await page.locator(".dq-summary-stage").innerText();
    t.expect(summaryText).toContain("1 / 2");
    t.expect(summaryText).toContain("精读内容");
    await page.click('[data-action="deck-quiz-retry-missed"]');

    // 7. Retry round only contains the missed word ("serendipity"); enable optional auto-advance and answer right -> finishes cleanly!
    await page.waitForFunction(() => document.querySelector(".dq-target-word")?.textContent?.trim() === "serendipity");
    await page.click('[data-action="deck-quiz-toggle-auto"]');
    await page.waitForSelector(".dq-auto-toggle.is-on");
    await page.click('.dq-opt[data-opt-id="opt-correct"]');
    await page.waitForSelector(".deck-quiz-screen.is-summary", { timeout: 4000 });
    t.expect(await page.locator(".dq-summary-stage").innerText()).toContain("1 / 1");
    t.expect(state.env.server.mock.requests.length).toBe(0);

    // 8. Restart and opt IN to AI context quiz via the topbar AI button -> enhances choices and caches locally.
    state.env.server.mock.on({ task: "deckQuiz" }, {
      content: {
        kind: "deckQuiz",
        sentence: "Yet the most resilient neighborhoods adapt through quiet mutual aid.",
        correct: { zh: "极富韧性的；能迅速恢复的", en: "quick to recover and adapt after shocks" },
        distractors: [
          { zh: "一碰就碎的", en: "easily broken under light stress", hint: "fragile" },
          { zh: "墨守成规的", en: "unwilling to depart from rigid habit", hint: "rigid" },
          { zh: "漠不关心的", en: "showing no interest or concern", hint: "indifferent" }
        ],
        note: { zh: "强调社区在突发冲击后靠互助迅速稳住秩序。", en: "Stresses fast community recovery via mutual aid." }
      }
    });
    await page.click('[data-action="deck-quiz-restart"]');
    await page.waitForSelector(".deck-quiz-screen .dq-passage");
    await page.click('[data-action="deck-quiz-toggle-ai"]');
    await page.waitForFunction(() => {
      const label = document.querySelector(".dq-prompt-label")?.textContent || "";
      return label.includes("AI 精编 ·") || label.includes("AI ·");
    });
    t.expect(state.env.server.mock.requestsOf("deckQuiz").length).toBeGreaterThanOrEqual(1);
    t.expect(await page.locator('.dq-opt[data-opt-id="opt-correct"] .dq-opt-text').innerText()).toBe("极富韧性的；能迅速恢复的");
    t.expect(page.errors).toEqual([]);
  });
});
