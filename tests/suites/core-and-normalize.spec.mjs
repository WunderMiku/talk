import { suite } from "../lib/harness.mjs";
import {
  esc,
  sanitizeQuery,
  normalizeWord,
  detectParadigm,
  detectSourceLanguage,
  posAbbr,
  chunkSlug,
  chunkFromSlug
} from "../../js/core/utils.js";
import { redact } from "../../js/core/diagnostics.js";
import { createActionRegistry } from "../../js/core/actions.js";
import { partialJsonString, streamPreviewFromJson } from "../../js/model/stream-preview.js";
import { stripReverseAnchors, markdownLite } from "../../js/model/markdown.js";
import {
  isHallucinatedWord,
  normalizeSpelling,
  localizeTimelineWhen,
  normalizeSegments,
  splitSentences,
  ensureChunk,
  normalizeModelWord
} from "../../js/model/normalize.js";
import {
  isEligibleDailyWord,
  easterSunday,
  thanksgivingDay,
  qingmingDay,
  winterSolsticeDay,
  festivalDailyWord,
  pickDailyWord
} from "../../js/features/daily-word.js";
import { swipeDragOffset, shouldCommitSwipe } from "../../js/features/wordbook-deck.js";

suite("core & normalize · extracted ES modules (unit)", { timeout: 10_000 }, (s) => {
  s.test("detectParadigm, sanitizeQuery, posAbbr and slug helpers handle edge inputs", async (_state, t) => {
    t.expect(sanitizeQuery('  "ephemeral..."  ')).toBe("ephemeral");
    t.expect(detectParadigm("ephemeral")).toBe("word");
    t.expect(detectParadigm("take off")).toBe("chunk");
    t.expect(detectParadigm("Hope is not a prediction.")).toBe("sentence");
    t.expect(detectParadigm("怎么礼貌地顺便问一句")).toBe("reverse");
    t.expect(detectParadigm("how do you say awkward pause")).toBe("reverse");
    t.expect(detectSourceLanguage("你好世界 ok")).toBe("zh");
    t.expect(detectSourceLanguage("hello world")).toBe("en");
    t.expect(posAbbr("noun / 动词")).toBe("n. / v.");
    t.expect(chunkFromSlug(chunkSlug("by the way"))).toBe("by the way");
    t.expect(esc('<script>"&\'</script>')).toBe("&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");
  });

  s.test("diagnostics redact strips API keys, Bearer headers, and long tokens", async (_state, t) => {
    const out = redact('Authorization: Bearer secret_token_12345 sk-abcdefgh123456 {"apiKey":"my-super-key"}');
    t.expect(out.includes("secret_token_12345")).toBe(false);
    t.expect(out.includes("sk-abcdefgh123456")).toBe(false);
    t.expect(out.includes("my-super-key")).toBe(false);
    t.expect(out.includes("Bearer ***")).toBe(true);
    t.expect(out.includes("sk-***")).toBe(true);
  });

  s.test("action registry dispatches registered actions and returns false for unknown ones", async (_state, t) => {
    const reg = createActionRegistry();
    const calls = [];
    reg.register({
      ping: (ctx) => calls.push(ctx.value)
    });
    t.expect(reg.has("ping")).toBe(true);
    t.expect(reg.has("missing")).toBe(false);
    t.expect(await reg.dispatch("ping", { value: 42 })).toBe(true);
    t.expect(await reg.dispatch("missing", {})).toBe(false);
    t.expect(calls).toEqual([42]);
  });

  s.test("streamPreviewFromJson extracts partial word/sentence fields and trims trailing [[ in reverse mode", async (_state, t) => {
    t.expect(partialJsonString('{"word":"lucent","translation":"透亮的"', "translation")).toBe("透亮的");
    const wordPrev = streamPreviewFromJson('{"word":"lucent","phonetic":"/ˈluːsnt/","senses":[{"zh":"透亮的"}]}', "word", "lucent");
    t.expect(wordPrev.word).toBe("lucent");
    t.expect(wordPrev.senses).toEqual(["透亮的"]);

    const revPrev = streamPreviewFromJson("可以试试 [[by the way]] 或 [[half open", "reverse", "顺便");
    t.expect(revPrev.narrative).toBe("可以试试 [[by the way]] 或");
    t.expect(stripReverseAnchors("Try [[take off]] now")).toBe("Try take off now");
    t.expect(markdownLite("Try [[take off]] now", true).includes('data-action="reverse-anchor"')).toBe(true);
  });

  s.test("normalize enforces hallucination guard, protected spelling, copula folding, and chunk keyword grounding", async (_state, t) => {
    t.expect(isHallucinatedWord("standard", "obfuscate")).toBe(true);
    t.expect(isHallucinatedWord("standard", "standard")).toBe(false);
    t.expect(isHallucinatedWord("go", "went")).toBe(false);

    // Brand / protected words must never be "corrected"
    t.expect(normalizeSpelling({ input: "google", corrected: "standard", changed: true, confidence: 0.99 })).toBe(null);
    t.expect(normalizeSpelling({ input: "take off", corrected: "take", changed: true, confidence: 0.99 })).toBe(null);
    const sp = normalizeSpelling({ input: "accomodate", corrected: "accommodate", changed: true, confidence: 0.95 });
    t.expect(sp?.corrected).toBe("accommodate");

    // Timeline localization
    t.expect(localizeTimelineWhen("Old English")).toBe("古英语时期");
    t.expect(localizeTimelineWhen("late 19th century")).toBe("19 世纪晚期");

    // Lone copula folding in sentence segments
    const segs = normalizeSegments(
      [
        { text: "Hope ", role: "theme" },
        { text: "is ", role: "rheme" },
        { text: "not a prediction.", role: "focus" }
      ],
      "Hope is not a prediction."
    );
    t.expect(segs.length).toBe(2);
    t.expect(segs[0].text).toBe("Hope is ");

    // Sentence splitting preserves abbreviations
    t.expect(splitSentences("Dr. Smith arrived early. He waited outside.")).toEqual([
      "Dr. Smith arrived early.",
      "He waited outside."
    ]);

    // ensureChunk drops hallucinated keyWords not actually inside the chunk
    const chunk = ensureChunk({
      chunk: "take off",
      form: "phrasal-verb",
      keyWords: [
        { word: "take", pos: "verb", gloss: "拿" },
        { word: "phantom", pos: "noun", gloss: "幻觉" }
      ]
    });
    t.expect(chunk.keyWords.map((k) => k.word)).toEqual(["take"]);
    t.expect(chunk.keyWords[0].pos).toBe("v.");

    const normalizedWord = normalizeModelWord({
      word: "Lucent",
      pos: "adj.",
      senses: [{ en: "glowing", zh: "透亮的" }],
      spelling: { input: "lucent", corrected: "lucent", changed: false }
    }, "lucent");
    t.expect(normalizeWord(normalizedWord.word)).toBe("lucent");
    t.expect(normalizedWord.translation).toBe("透亮的");
  });

  s.test("daily word filters to single 3-14 char words and picks stably from personal wordbooks & cache", async (_state, t) => {
    // Eligibility filter: single ASCII English word, 3–14 chars, optional single hyphen.
    t.expect(isEligibleDailyWord("lucid")).toBe(true);
    t.expect(isEligibleDailyWord("well-worn")).toBe(true);
    t.expect(isEligibleDailyWord("on")).toBe(false); // too short (<3)
    t.expect(isEligibleDailyWord("incomprehensibility")).toBe(false); // too long (>14)
    t.expect(isEligibleDailyWord("take off")).toBe(false); // phrase / chunk
    t.expect(isEligibleDailyWord("by and large")).toBe(false);
    t.expect(isEligibleDailyWord("荒诞里的微光")).toBe(false);
    t.expect(isEligibleDailyWord("web3")).toBe(false);

    // Ordinary non-festival day: 2026-07-15
    const ordinaryDay = new Date(2026, 6, 15, 12, 0, 0);
    const nextDay = new Date(2026, 6, 16, 12, 0, 0);

    const cached = [
      { word: "take off", data: { kind: "chunk", chunk: "take off", translation: "起飞" } },
      { word: "incomprehensibility", data: { word: "incomprehensibility", translation: "难以理解" } },
      { word: "halcyon", data: { word: "halcyon", phonetic: "/ˈhæl.si.ən/", pos: "adj.", translation: "宁静祥和的" } },
      { word: "ephemeral", data: { word: "ephemeral", phonetic: "/ɪˈfem.ər.əl/", pos: "adj.", translation: "转瞬即逝的" } }
    ];
    const wordbook = ["by and large", "ephemeral", "petrichor"];

    const picked = pickDailyWord({
      date: ordinaryDay,
      wordbookTerms: wordbook,
      cachedWords: cached,
      builtinWords: { serendipity: { word: "serendipity", translation: "机缘巧合" } },
      builtinDailyKeys: ["serendipity"]
    });
    t.expect(["halcyon", "ephemeral", "petrichor"].includes(picked.word)).toBe(true);
    t.expect(picked.isFestival).toBe(false);

    // Same day must be deterministic.
    const pickedAgain = pickDailyWord({
      date: ordinaryDay,
      wordbookTerms: wordbook,
      cachedWords: cached,
      builtinWords: { serendipity: { word: "serendipity", translation: "机缘巧合" } },
      builtinDailyKeys: ["serendipity"]
    });
    t.expect(pickedAgain.word).toBe(picked.word);

    // Wordbook-only word gets graceful fallback copy; wordbook+cache upgrades badge to "词册回顾".
    const wbOnly = pickDailyWord({
      date: ordinaryDay,
      wordbookTerms: ["petrichor"],
      cachedWords: [],
      builtinWords: {},
      builtinDailyKeys: []
    });
    t.expect(wbOnly.word).toBe("petrichor");
    t.expect(wbOnly.dailyBadge).toBe("词册回顾");
    t.expect(wbOnly.translation).toContain("词汇书库");

    // Empty personal pool falls back cleanly to built-in dailyWords.
    const fallback = pickDailyWord({
      date: nextDay,
      wordbookTerms: ["take off", "ok"],
      cachedWords: [{ word: "take off", data: { kind: "chunk", chunk: "take off" } }],
      builtinWords: { serendipity: { word: "serendipity", translation: "机缘巧合" } },
      builtinDailyKeys: ["serendipity"]
    });
    t.expect(fallback.word).toBe("serendipity");
    t.expect(fallback.dailySource).toBe("builtin");
  });

  s.test("daily word triggers East (lunar & solar-term) and West (fixed & movable) festival Easter eggs", async (_state, t) => {
    // Lunar festivals (2026): Eve 2/16, Spring 2/17, Lantern 3/3, Dragon Boat 6/19, Mid-Autumn 9/25, Double Ninth 10/18.
    t.expect(festivalDailyWord(new Date(2026, 1, 16))?.word).toBe("hearth");
    t.expect(festivalDailyWord(new Date(2026, 1, 17))?.word).toBe("auspicious");
    t.expect(festivalDailyWord(new Date(2026, 2, 3))?.word).toBe("lantern");
    t.expect(festivalDailyWord(new Date(2026, 5, 19))?.word).toBe("fragrant");
    t.expect(festivalDailyWord(new Date(2026, 8, 25))?.word).toBe("luminous");
    t.expect(festivalDailyWord(new Date(2026, 9, 18))?.word).toBe("autumnal");

    // Western fixed & movable festivals.
    t.expect(easterSunday(2025)).toEqual({ month: 4, day: 20 });
    t.expect(easterSunday(2027)).toEqual({ month: 3, day: 28 });
    t.expect(thanksgivingDay(2026)).toBe(26);
    t.expect(festivalDailyWord(new Date(2025, 3, 20))?.word).toBe("renewal");
    t.expect(festivalDailyWord(new Date(2026, 0, 1))?.word).toBe("threshold");
    t.expect(festivalDailyWord(new Date(2026, 1, 14))?.word).toBe("ardor");
    t.expect(festivalDailyWord(new Date(2026, 3, 23))?.word).toBe("marginalia");
    t.expect(festivalDailyWord(new Date(2026, 9, 24))?.word).toBe("elegance");
    t.expect(festivalDailyWord(new Date(2026, 9, 31))?.word).toBe("eerie");
    t.expect(festivalDailyWord(new Date(2026, 10, 26))?.word).toBe("abundance");
    t.expect(festivalDailyWord(new Date(2026, 11, 24))?.word).toBe("stillness");
    t.expect(festivalDailyWord(new Date(2026, 11, 25))?.word).toBe("yule");
    t.expect(festivalDailyWord(new Date(2026, 11, 31))?.word).toBe("epilogue");

    // Solar terms: Qingming (2025-04-04) & Winter Solstice (2026-12-22).
    t.expect(qingmingDay(2025)).toBe(4);
    t.expect(winterSolsticeDay(2026)).toBe(22);
    t.expect(festivalDailyWord(new Date(2025, 3, 4))?.word).toBe("verdant");
    t.expect(festivalDailyWord(new Date(2026, 11, 22))?.word).toBe("solstice");

    // Festival Easter egg takes priority over personal wordbook pool.
    const xmas = pickDailyWord({
      date: new Date(2026, 11, 25),
      wordbookTerms: ["halcyon", "petrichor"],
      cachedWords: [],
      builtinWords: {},
      builtinDailyKeys: []
    });
    t.expect(xmas.word).toBe("yule");
    t.expect(xmas.isFestival).toBe(true);
    t.expect(xmas.dailyBadge).toContain("圣诞");
  });

  s.test("wordbook deck swipe physics applies non-linear drag resistance, threshold/flick commits, and rubber-band boundary cap", async (_state, t) => {
    // Valid neighbor: progressive curve (responsive early, damped later, monotonically increasing).
    const small = swipeDragOffset(-40, 390, true);
    const large = swipeDragOffset(-200, 390, true);
    t.expect(small < 0 && Math.abs(small) > 30 && Math.abs(small) < 40).toBe(true);
    t.expect(Math.abs(large) > Math.abs(small) && Math.abs(large) < 200).toBe(true);

    // Boundary rubber-band: strictly capped below ~62px even on huge pulls.
    const edgeLight = swipeDragOffset(40, 390, false);
    const edgeHeavy = swipeDragOffset(1000, 390, false);
    t.expect(edgeLight > 0 && edgeLight < 35).toBe(true);
    t.expect(edgeHeavy > edgeLight && edgeHeavy <= 62.5).toBe(true);

    // Commit logic: below threshold slow drag bounces back; above threshold or fast flick commits; boundary never commits.
    t.expect(shouldCommitSwipe({ dx: -30, durationMs: 320, viewportWidth: 390, hasNeighbor: true })).toBe(false);
    t.expect(shouldCommitSwipe({ dx: -110, durationMs: 420, viewportWidth: 390, hasNeighbor: true })).toBe(true);
    t.expect(shouldCommitSwipe({ dx: -45, durationMs: 70, viewportWidth: 390, hasNeighbor: true })).toBe(true);
    t.expect(shouldCommitSwipe({ dx: 180, durationMs: 120, viewportWidth: 390, hasNeighbor: false })).toBe(false);
  });
});
