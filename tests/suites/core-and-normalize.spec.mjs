import { suite } from "../lib/harness.mjs";
import {
  esc,
  sanitizeQuery,
  normalizeWord,
  detectParadigm,
  detectSourceLanguage,
  posAbbr,
  chunkSlug,
  chunkFromSlug,
  highlightPlain
} from "../../js/core/utils.js";
import { expandWordForms, wordsInflectionMatch, buildTermPattern } from "../../js/core/inflect.js";
import { redact, wordPerfShape, recordPerfTrace, formatFullDiagExport, clearAllDiagnostics } from "../../js/core/diagnostics.js";
import { createActionRegistry } from "../../js/core/actions.js";
import { partialJsonString, streamPreviewFromJson } from "../../js/model/stream-preview.js";
import { stripReverseAnchors, markdownLite, classifyAnchorType } from "../../js/model/markdown.js";
import {
  collectUsedSalonWords,
  selectWordbookSalonCandidates,
  normalizeThemeDeck
} from "../../js/features/theme-salon.js";
import {
  extractSentenceAtOffset,
  normalizeBubblePayload,
  findCollocationSpansInSentence,
  cleanCollocationForChunk
} from "../../js/features/context-bubble.js";
import {
  wordAppearsInSentence,
  countMissingSenseExamples,
  buildMissingSenseBatches,
  validateBatchSenseExamples,
  applySenseExampleToWord
} from "../../js/model/sense-examples.js";
import {
  isHallucinatedWord,
  normalizeSpelling,
  localizeTimelineWhen,
  normalizeSegments,
  splitSentences,
  ensureChunk,
  normalizeModelWord,
  bilingualText,
  missingCacheLang,
  mergeBilingualData,
  ensureWord,
  hasChinglishLeak,
  collectChinglishFields,
  applyChinglishRepairs
} from "../../js/model/normalize.js";
import {
  isEligibleDailyWord,
  isNonDerogatoryDailyWord,
  easterSunday,
  thanksgivingDay,
  qingmingDay,
  winterSolsticeDay,
  festivalDailyWord,
  pickDailyWord
} from "../../js/features/daily-word.js";
import { swipeDragOffset, shouldCommitSwipe } from "../../js/features/wordbook-deck.js";
import {
  parseRssFeedXml,
  buildRssRequestUrl,
  isSummaryOnlyArticle,
  extractArticleFromHtml
} from "../../js/features/rss.js";
import { practiceGapRowHtml } from "../../js/features/practice.js";
import { extractReverseFollowups, stripStreamingFollowups } from "../../js/views/reverse.js";

suite("core & normalize · extracted ES modules (unit)", { timeout: 10_000 }, (s) => {
  s.test("detectParadigm, sanitizeQuery, posAbbr and slug helpers handle edge inputs", async (_state, t) => {
    t.expect(sanitizeQuery('  "ephemeral..."  ')).toBe("ephemeral");
    t.expect(detectParadigm("ephemeral")).toBe("word");
    t.expect(detectParadigm("take off")).toBe("chunk");
    t.expect(detectParadigm("Hope is not a prediction.")).toBe("sentence");
    t.expect(detectParadigm("怎么礼貌地顺便问一句")).toBe("reverse");
    t.expect(detectParadigm("how do you say awkward pause")).toBe("reverse");
    t.expect(detectParadigm("difference between affect and effect")).toBe("reverse");
    t.expect(detectParadigm("affect vs effect")).toBe("reverse");
    t.expect(detectParadigm("polite way to say no")).toBe("reverse");
    t.expect(detectParadigm("synonyms for happy")).toBe("reverse");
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

    const shape = wordPerfShape({
      word: "capability",
      phonetic: "/ˌkeɪ.pəˈbɪl.ə.ti/",
      posGroups: [{ pos: "n.", senses: [{ en: "ability", zh: "能力", example: { en: "Her capability grew." } }, { en: "feature", zh: "功能" }] }],
      examples: [{ en: "One", zh: "一" }],
      family: [{ word: "capable" }],
      collocations: ["core capability"],
      origin: { story: "Latin capabilis", stages: [{ when: "15c", label: "M", text: "t" }] }
    }, 4096);
    t.expect(shape.kb).toBe(4);
    t.expect(shape.senses).toBe(2);
    t.expect(shape.sEx).toBe(1);
    t.expect(shape.origSt).toBe(1);

    clearAllDiagnostics();
    recordPerfTrace("perf.open", "capability [daily] total=512ms", { word: "capability", total: 512, mount: 180, raf1: 420, shape }, { warn: true, delayMs: 0, toDiag: false });
    const exported = formatFullDiagExport({
      version: "1.0 (b405)",
      model: "qwen3.7-flash",
      baseUrl: "https://example.com",
      theme: "folio-press",
      lang: "zh",
      nativeApp: true,
      cacheTop: [{ key: "capability", kb: 4, schema: 3, detail: "standard", shape }]
    });
    t.expect(exported.includes("=== Performance Summary")).toBe(true);
    t.expect(exported.includes("Top Slowest Events")).toBe(true);
    t.expect(exported.includes("Largest Cached Words")).toBe(true);
    t.expect(exported.includes("capability")).toBe(true);
    clearAllDiagnostics();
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

  s.test("daily word excludes derogatory/pejorative words from cache and wordbooks while preserving neutral and positive entries", async (_state, t) => {
    // 1. Offline blocklist blocks uncached derogatory terms & inflections, allows neutral/positive words.
    t.expect(isNonDerogatoryDailyWord("arrogant")).toBe(false);
    t.expect(isNonDerogatoryDailyWord("hypocrites")).toBe(false);
    t.expect(isNonDerogatoryDailyWord("sycophant")).toBe(false);
    t.expect(isNonDerogatoryDailyWord("obnoxious")).toBe(false);
    t.expect(isNonDerogatoryDailyWord("serendipity")).toBe(true);
    t.expect(isNonDerogatoryDailyWord("resilient")).toBe(true);
    t.expect(isNonDerogatoryDailyWord("lantern")).toBe(true);
    t.expect(isNonDerogatoryDailyWord("threshold")).toBe(true);

    // 2. Cached metadata with derogatory/pejorative label or gloss is excluded even if word is not in blocklist.
    t.expect(isNonDerogatoryDailyWord("bookworm", {
      word: "bookworm",
      translation: "书呆子",
      senses: [{ zh: "书呆子", tags: ["贬义"] }]
    })).toBe(false);
    t.expect(isNonDerogatoryDailyWord("egghead", {
      word: "egghead",
      translation: "书呆子",
      note: "Usually disapproving or pejorative in spoken English."
    })).toBe(false);

    // 3. pickDailyWord skips derogatory wordbook & cached entries (including rejecting wordbook terms whose cache proved derogatory).
    const picked = pickDailyWord({
      date: new Date(2026, 2, 10), // non-festival Tuesday
      wordbookTerms: ["arrogant", "hypocrite", "egghead", "halcyon"],
      cachedWords: [
        { word: "egghead", data: { word: "egghead", translation: "迂腐学者", note: "含贬义" } },
        { word: "vile", data: { word: "vile", translation: "卑鄙的" } }
      ],
      builtinWords: { serendipity: { word: "serendipity", translation: "机缘巧合" } },
      builtinDailyKeys: ["serendipity"]
    });
    t.expect(picked.word).toBe("halcyon");

    // 4. If every personal candidate is derogatory, falls back cleanly to neutral/positive built-in dailyWords.
    const fallback = pickDailyWord({
      date: new Date(2026, 2, 10),
      wordbookTerms: ["arrogant", "moron", "sycophant"],
      cachedWords: [{ word: "despicable", data: { word: "despicable", translation: "卑鄙可耻的" } }],
      builtinWords: { serendipity: { word: "serendipity", translation: "机缘巧合" } },
      builtinDailyKeys: ["serendipity"]
    });
    t.expect(fallback.word).toBe("serendipity");
    t.expect(fallback.dailySource).toBe("builtin");
  });

  s.test("RSS parser extracts title, author, date, link, summary & multi-paragraph content from RSS 2.0 and Atom 1.0 feeds", async (_state, t) => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
        <channel>
          <title>Literary Review</title>
          <link>https://lit.example.com</link>
          <item>
            <title>Older Essay</title>
            <author>bob@example.com (Bob Stone)</author>
            <link>https://lit.example.com/older</link>
            <pubDate>Fri, 27 Nov 2026 10:00:00 GMT</pubDate>
            <description><![CDATA[<p>First paragraph.</p>]]></description>
          </item>
          <item>
            <title>On Quiet Craft &amp; Memory</title>
            <dc:creator>Ada Lin</dc:creator>
            <link>https://lit.example.com/quiet-craft</link>
            <pubDate>Sun, 29 Nov 2026 12:00:00 GMT</pubDate>
            <content:encoded><![CDATA[<p>Craft begins with attention.</p><p>Nothing hurried endures.</p>]]></content:encoded>
          </item>
        </channel>
      </rss>`;

    const rss = parseRssFeedXml(rssXml, "https://lit.example.com/feed.xml");
    t.expect(rss.title).toBe("Literary Review");
    t.expect(rss.items.length).toBe(2);
    // Newest-first sort puts Nov 29 before Nov 27.
    t.expect(rss.items[0].title).toBe("On Quiet Craft & Memory");
    t.expect(rss.items[0].author).toBe("Ada Lin");
    t.expect(rss.items[0].content).toBe("Craft begins with attention.\n\nNothing hurried endures.");
    t.expect(rss.items[1].author).toBe("Bob Stone");

    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Design Notes</title>
        <link href="https://design.example.org/" rel="alternate"/>
        <entry>
          <id>tag:design.example.org,2026:1</id>
          <title>Paper &amp; Rhythm</title>
          <author><name>Mina Cho</name></author>
          <published>2026-11-29T08:30:00Z</published>
          <link rel="alternate" href="/paper-rhythm"/>
          <summary>Short lead on print rhythm.</summary>
          <content type="html">&lt;p&gt;Good typography breathes.&lt;/p&gt;&lt;p&gt;Margins hold the eye.&lt;/p&gt;</content>
        </entry>
      </feed>`;

    const atom = parseRssFeedXml(atomXml, "https://design.example.org/atom.xml");
    t.expect(atom.title).toBe("Design Notes");
    t.expect(atom.items.length).toBe(1);
    t.expect(atom.items[0].title).toBe("Paper & Rhythm");
    t.expect(atom.items[0].author).toBe("Mina Cho");
    t.expect(atom.items[0].link).toBe("https://design.example.org/paper-rhythm");
    t.expect(atom.items[0].content).toBe("Good typography breathes.\n\nMargins hold the eye.");

    t.expect(buildRssRequestUrl("https://a.com/rss", "")).toBe("https://a.com/rss");
    t.expect(buildRssRequestUrl("https://a.com/rss", "https://proxy.dev/?u=")).toBe("https://proxy.dev/?u=https%3A%2F%2Fa.com%2Frss");
    t.expect(buildRssRequestUrl("https://a.com/rss", "https://proxy.dev/get?url={url}&raw=1")).toBe("https://proxy.dev/get?url=https%3A%2F%2Fa.com%2Frss&raw=1");
  });

  s.test("RSS full-article detector & HTML extractor extract BBC blocks, JSON-LD body, and strip site chrome", async (_state, t) => {
    // 1. Summary detection triggers for short 1-paragraph RSS teasers and skips already-full articles.
    t.expect(isSummaryOnlyArticle({
      link: "https://www.bbc.com/news/articles/c123",
      content: "World leaders have gathered in Geneva to discuss climate adaptation."
    })).toBe(true);
    t.expect(isSummaryOnlyArticle({
      link: "https://www.bbc.com/news/articles/c123",
      content: "Short summary.",
      fullContent: "A".repeat(320)
    })).toBe(false);

    // 2. BBC News component HTML extraction keeps text-blocks & subheadline-blocks, drops nav/footer/links-block.
    const bbcHtml = `<html><head><title>Geneva Summit - BBC</title>
      <script type="application/ld+json">{"@type":"NewsArticle","author":{"@type":"Person","name":"Nadia Patel"}}</script>
      </head><body>
      <header><nav><a href="/">News</a></nav></header>
      <main><article>
        <h1>World leaders meet in Geneva</h1>
        <div data-component="text-block"><p>Delegates from forty nations opened talks in Geneva on Monday morning with an urgent agenda on flood resilience.</p></div>
        <div data-component="subheadline-block"><h2>Funding remains the sticking point</h2></div>
        <div data-component="text-block"><p>Negotiators spent the afternoon debating whether coastal cities should receive direct grants rather than loans.</p></div>
        <div data-component="links-block"><p>More on this story: Climate</p></div>
      </article></main>
      <footer><p>Copyright © BBC News</p></footer></body></html>`;

    const extracted = extractArticleFromHtml(bbcHtml, "https://www.bbc.com/news/articles/c123");
    t.expect(extracted.author).toBe("Nadia Patel");
    t.expect(extracted.content).toContain("Delegates from forty nations opened talks");
    t.expect(extracted.content).toContain("## Funding remains the sticking point");
    t.expect(extracted.content).toContain("Negotiators spent the afternoon debating");
    t.expect(extracted.content.includes("Copyright")).toBe(false);
    t.expect(extracted.content.includes("More on this story")).toBe(false);

    // 3. JSON-LD articleBody fallback works when HTML body is sparse.
    const ldHtml = `<html><head><script type="application/ld+json">${JSON.stringify({
      "@type": "NewsArticle",
      headline: "Sparse Shell Article",
      author: [{ name: "Samira Khan" }],
      articleBody: "First sentence of a detailed report on urban transit reform across northern cities. Second sentence explains how dedicated bus corridors cut commute times in half. Third sentence notes that smaller towns are copying the blueprint. Fourth sentence details the funding timeline through next autumn."
    })}</script></head><body><main><p>Loading...</p></main></body></html>`;
    const ldRes = extractArticleFromHtml(ldHtml, "https://news.example.com/transit");
    t.expect(ldRes.author).toBe("Samira Khan");
    t.expect(ldRes.content).toContain("dedicated bus corridors cut commute times in half");
    t.expect(ldRes.paragraphs >= 2).toBe(true);
  });

  s.test("markdownLite converts pipe tables into stacked mobile comparison cards and supports italic/strike", async (_state, t) => {
    const md = [
      "对比：",
      "",
      "| 表达 | 语气 | 适用场景 |",
      "| --- | --- | --- |",
      "| [[rain-soaked]] | *文学感* | 小说、散文 |",
      "| rain-drenched | ~~偏弱~~ **画面感强** | 暴雨描写 |"
    ].join("\n");
    const html = markdownLite(md, true);
    t.expect(html.includes("<table")).toBe(false);
    t.expect(html.includes("| --- |")).toBe(false);
    t.expect(html.includes("rev-compare-list")).toBe(true);
    t.expect((html.match(/class="rev-compare-card"/g) || []).length).toBe(2);
    t.expect(html.includes('data-text="rain-soaked"')).toBe(true);
    t.expect(html.includes('data-text="rain-drenched"')).toBe(true);
    t.expect(html.includes("<em>文学感</em>")).toBe(true);
    t.expect(html.includes("<del>偏弱</del>")).toBe(true);
    t.expect(html.includes("<strong>画面感强</strong>")).toBe(true);

    // Streaming half-written table should not leak raw separator syntax.
    const partial = "| 表达 | 语气 |\n| --- | --- |\n";
    const partialHtml = markdownLite(partial, false);
    t.expect(partialHtml.includes("| --- |")).toBe(false);

    // Bilingual Q&A with Markdown bold English terms & parenthetical Chinese example translations
    // must automatically promote target terms and example sentences into clickable anchors.
    const bilingual = [
      "- 贬值：**devalue**（政府下调）或 **depreciate**（市场贬值）。",
      "- 升值：**appreciate** 或 `revalue`。",
      "✅ 正确说法是：**appreciate**",
      "- The currency **devalued** against the dollar.（货币对美元贬值。）"
    ].join("\n");
    const bilingualHtml = markdownLite(bilingual, true);
    for (const expected of ["devalue", "depreciate", "appreciate", "revalue", "The currency devalued against the dollar."]) {
      t.expect(bilingualHtml.includes(`data-text="${expected}"`)).toBe(true);
    }

    // Anchor hygiene & classification: flatten nested [[...]], split slash pairs, strip POS tails,
    // skip structural labels & pure CJK, and route word / chunk / sentence consistently.
    t.expect(classifyAnchorType("ephemeral")).toBe("word");
    t.expect(classifyAnchorType("take off")).toBe("chunk");
    t.expect(classifyAnchorType("The currency appreciated against the dollar.")).toBe("sentence");
    t.expect(classifyAnchorType("松弛感")).toBe("");

    const messy = [
      "1. **revalue** — 官方上调（区别于 [[appreciate]]）",
      "- [[devalue / depreciate]] · [[ephemeral (adj.)]] · [[a rainy night（雨夜）]] · [[松弛感]]",
      "- **Formal**: 用 [[commence]]，对比 **A** 和 **B** 的语气。",
      "- [[The currency [[appreciated]] against the dollar.]]",
      "> The yen appreciated after the policy shift.（政策转向后日元走强。）"
    ].join("\n");
    const messyHtml = markdownLite(messy, true);
    t.expect(messyHtml.includes("[[")).toBe(false);
    t.expect(messyHtml.includes("]]")).toBe(false);
    for (const expected of ["revalue", "appreciate", "devalue", "depreciate", "ephemeral", "a rainy night", "commence", "The currency appreciated against the dollar.", "The yen appreciated after the policy shift."]) {
      t.expect(messyHtml.includes(`data-text="${expected}"`)).toBe(true);
    }
    t.expect(messyHtml.includes('data-text="Formal"')).toBe(false);
    t.expect(messyHtml.includes('data-text="A"')).toBe(false);
    t.expect(messyHtml.includes('data-text="松弛感"')).toBe(false);
    t.expect(messyHtml.includes('data-kind="sentence" data-text="The currency appreciated against the dollar."')).toBe(true);
    t.expect(markdownLite("[[take off]]", true).includes('class="rev-anchor is-phrase"')).toBe(true);
  });

  s.test("bilingual cache merge & missing-language detection unify zh/en/pure-en into one record", async (_state, t) => {
    const zhOnly = normalizeModelWord({
      word: "resilient",
      pos: "adj.",
      short: "Able to bounce back quickly.",
      translation: "有韧性的；能迅速恢复的",
      note: "常用于形容人在困境中的恢复力。",
      memory: "re- 回 + salire 跳 → 弹回来。",
      senses: [{ en: "Able to bounce back quickly.", zh: "有韧性的", tag: "核心义" }],
      family: [{ word: "resilience", pos: "n.", gloss: "韧性" }],
      origin: { root: "re- + salire（跳）", original: "向后弹回", story: "源自拉丁语 resilire。", stages: [] }
    }, "resilient");
    t.expect(missingCacheLang("word", zhOnly, "zh")).toBe(false);
    t.expect(missingCacheLang("word", zhOnly, "pure-en")).toBe(true);

    const enPatch = {
      noteEn: "Often describes emotional or physical recovery after hardship.",
      memoryEn: "re- back + salire leap -> bouncing back.",
      senses: [{ en: "Able to bounce back quickly.", tagEn: "core" }],
      family: [{ word: "resilience", pos: "n.", glossEn: "ability to recover" }],
      origin: { rootEn: "re- + salire (to leap)", originalEn: "to leap back", storyEn: "From Latin resilire.", stages: [] }
    };
    const unified = mergeBilingualData(zhOnly, enPatch);
    t.expect(missingCacheLang("word", unified, "zh")).toBe(false);
    t.expect(missingCacheLang("word", unified, "en")).toBe(false);
    t.expect(missingCacheLang("word", unified, "pure-en")).toBe(false);
    t.expect(bilingualText(unified.note, unified.noteEn, "zh")).toBe("常用于形容人在困境中的恢复力。");
    t.expect(bilingualText(unified.note, unified.noteEn, "en")).toBe("Often describes emotional or physical recovery after hardship.");
    t.expect(bilingualText(unified.note, unified.noteEn, "pure-en")).toBe("Often describes emotional or physical recovery after hardship.");
    t.expect(unified.family[0].zh).toBe("韧性");
    t.expect(unified.family[0].glossEn).toBe("ability to recover");
  });

  s.test("Theme Salon prioritizes unused wordbook words, deduplicates across editions, and shuffles away from current index", async (_state, t) => {
    const existingDecks = [
      {
        title: "雨夜书店",
        words: [
          { word: "solace", pos: "n.", gloss: "慰藉" },
          { word: "ephemeral", pos: "adj.", gloss: "短暂的" }
        ]
      }
    ];
    const used = collectUsedSalonWords(existingDecks);
    t.expect(used.has("solace")).toBe(true);
    t.expect(used.has("ephemeral")).toBe(true);

    const books = [
      { id: "dense-stacks", system: true, name: "密集书库", items: [{ term: "solace" }, { term: "lucent" }, { term: "take off" }, { term: "ab" }, { term: "word:lantern" }] },
      { id: "emotion", system: false, name: "情绪与心境", items: [{ term: "ephemeral" }, { term: "serene" }, { term: "wistful" }, { term: "candor" }, { term: "reverie" }] }
    ];
    const sel = selectWordbookSalonCandidates({ books, usedWords: used, maxCandidates: 8, rng: () => 0 });
    t.expect(sel.bookHint).toBe("情绪与心境");
    t.expect(sel.candidates.includes("solace")).toBe(false);
    t.expect(sel.candidates.includes("ephemeral")).toBe(false);
    t.expect(sel.candidates.includes("take off")).toBe(false);
    t.expect(sel.candidates.includes("ab")).toBe(false);
    t.expect(sel.candidates.includes("serene")).toBe(true);
    t.expect(sel.candidates.includes("wistful")).toBe(true);
    t.expect(sel.candidates.includes("lantern")).toBe(true);
    t.expect(sel.avoidWords.includes("solace")).toBe(true);
    t.expect(sel.avoidWords.includes("ephemeral")).toBe(true);

    const normalized = normalizeThemeDeck({
      title: "暮色长廊",
      subtitle: "黄昏尽头的低语。",
      scene: "光线沿着砖墙退去。",
      words: [
        { word: "Serene", pos: "adj.", gloss: "宁静的", why: "廊下的安静。" },
        { word: "serene", pos: "adj.", gloss: "重复词", why: "应被去重。" },
        { word: "wistful", pos: "adj.", gloss: "惆怅的", why: "黄昏的余味。" },
        { word: "Kafkaesque", pos: "adj.", gloss: "卡夫卡式的", why: "荒诞而疏离的长廊。" }
      ]
    }, { wordbookSet: sel.wordbookSet, dailyDate: "2026-12-07", autoDaily: true, bookHint: sel.bookHint });

    t.expect(normalized.words.length).toBe(3);
    t.expect(normalized.words[0].word).toBe("Serene");
    t.expect(normalized.words[0].fromWordbook).toBe(true);
    t.expect(normalized.words[1].fromWordbook).toBe(true);
    t.expect(normalized.words[2].word).toBe("Kafkaesque");
    t.expect(normalized.words[2].fromWordbook).toBe(undefined);
    t.expect(normalized.wordbookCount).toBe(2);
    t.expect(normalized.dailyDate).toBe("2026-12-07");
    t.expect(normalized.autoDaily).toBe(true);
  });

  s.test("practiceGapRowHtml softens or hides the gap tag when verdict is natural", async (_state, t) => {
    const polishHtml = practiceGapRowHtml({
      verdict: "natural",
      gap: "表达非常标准且自然，无需修改；若追求更强烈的决心，可将 aim to 替换为 aspire to be。"
    });
    t.expect(polishHtml).toContain("is-polish");
    t.expect(polishHtml).toContain("更进一步");
    t.expect(polishHtml.includes("is-gap")).toBe(false);
    t.expect(polishHtml.includes("语境缝隙")).toBe(false);

    t.expect(practiceGapRowHtml({ verdict: "natural", gap: "无需修改。" })).toBe("");
    t.expect(practiceGapRowHtml({ verdict: "natural", gap: "" })).toBe("");

    const gapHtml = practiceGapRowHtml({
      verdict: "almost",
      gap: "happen 不能直接接宾语。"
    });
    t.expect(gapHtml).toContain("is-gap");
    t.expect(gapHtml).toContain("语境缝隙");
  });

  s.test("extractReverseFollowups & stripStreamingFollowups parse >>> trailers while preserving normal blockquotes", async (_state, t) => {
    const raw = `Try [[an intimate gathering]] or [[a get-together]].\n\n> [[We're having a small get-together this Saturday.]]\n\n>>> When does [[salon]] sound pretentious? | 1. What verbs pair naturally with gathering? | How to invite a friend casually?`;
    const parsed = extractReverseFollowups(raw);
    t.expect(parsed.content).toContain("> [[We're having a small get-together this Saturday.]]");
    t.expect(parsed.content.includes(">>>")).toBe(false);
    t.expect(parsed.followups).toEqual([
      "When does salon sound pretentious?",
      "What verbs pair naturally with gathering?",
      "How to invite a friend casually?"
    ]);

    // Multi-line `>>>` + pureEn CJK filtering
    const multi = `Main note.\n>>> 中文追问应该被过滤 | How would a host phrase the invite?`;
    const pureParsed = extractReverseFollowups(multi, { pureEn: true });
    t.expect(pureParsed.followups).toEqual(["How would a host phrase the invite?"]);

    // Streaming hides partial `>` / `>>` / `>>>` trailing lines without hiding real blockquotes
    t.expect(stripStreamingFollowups("Body line\n\n>")).toBe("Body line");
    t.expect(stripStreamingFollowups("Body line\n\n>>")).toBe("Body line");
    t.expect(stripStreamingFollowups("Body line\n\n>>> When does salon")).toBe("Body line");
    t.expect(stripStreamingFollowups("Body line\n\n> [[A real blockquote.]]")).toBe("Body line\n\n> [[A real blockquote.]]");

    // Natural model casing is preserved for proper nouns, acronyms, and proper-noun chunks
    const properWord = normalizeModelWord({
      word: "Kafkaesque",
      pos: "adj.",
      translation: "卡夫卡式的",
      short: "nightmarishly complex and absurd",
      senses: [{ en: "nightmarishly complex and absurd", zh: "卡夫卡式的" }]
    }, "kafkaesque");
    t.expect(properWord.word).toBe("Kafkaesque");

    const properChunk = ensureChunk({
      chunk: "Achilles' heel",
      form: "idiom",
      translation: "致命弱点",
      short: "a fatal vulnerability",
      keyWords: [{ word: "Achilles", pos: "n.", gloss: "阿喀琉斯" }]
    });
    t.expect(properChunk.chunk).toBe("Achilles' heel");
    t.expect(properChunk.keyWords.length).toBe(1);

    // Nested or indented Markdown blockquotes (`> > ...`, `>> ...`, `  > ...`) never leak literal `>` inside <blockquote>.
    const nestedQuoteHtml = markdownLite('> > "I\'ll have a large [[Americano]], please."\n  > "Indented quote."', true);
    t.expect(nestedQuoteHtml).toContain("<blockquote>");
    t.expect(nestedQuoteHtml.includes("&gt;")).toBe(false);
    t.expect(nestedQuoteHtml).toContain("Americano");
    t.expect(nestedQuoteHtml).toContain("Indented quote.");

    // Malformed model brackets (`[[watched ... grow]`, `[[noticed that] / [[observed that]]`, `[[[witnessed]]]`) repair cleanly into separate anchors without leaking `[` or `]`.
    const malformedSrc = [
      "- [[watched ... grow] / seen ... grow — We've watched the races grow in popularity.",
      "- [[witnessed] / seen — 见证转变",
      "- [[noticed that] / [[observed that]] — 比单用 notice 正式一点",
      "- [[[realized]]] / [come to realize]] — 逐渐意识到"
    ].join("\n");
    const repairedHtml = markdownLite(malformedSrc, true);
    t.expect(repairedHtml).toContain('data-text="watched ... grow"');
    t.expect(repairedHtml).toContain('data-text="witnessed"');
    t.expect(repairedHtml).toContain('data-text="noticed that"');
    t.expect(repairedHtml).toContain('data-text="observed that"');
    t.expect(repairedHtml).toContain('data-text="realized"');
    t.expect(repairedHtml).toContain('data-text="come to realize"');
    t.expect(repairedHtml.includes("[watched")).toBe(false);
    t.expect(repairedHtml.includes("[witnessed")).toBe(false);
    t.expect(repairedHtml.includes("noticed that]")).toBe(false);
  });

  s.test("context-bubble extracts full sentence around word and treats collocation as strictly optional", async (_state, t) => {
    const para = "Dr. Smith paused. We often take quiet mornings for granted in busy cities. Later, everyone left.";
    const idx = para.indexOf("granted");
    t.expect(extractSentenceAtOffset(para, idx, idx + 7)).toBe("We often take quiet mornings for granted in busy cities.");

    const withPattern = normalizeBubblePayload({
      word: "granted",
      pos: "adj.",
      meaning: "理所当然的",
      meaningEn: "assumed without appreciation",
      collocation: "take ... for granted",
      note: "固定搭配，表示把某事视为理所当然。",
      noteEn: "Idiom meaning to undervalue something familiar."
    }, "granted");
    t.expect(withPattern.collocation).toBe("take ... for granted");
    t.expect(withPattern.meaning).toBe("理所当然的");
    t.expect(withPattern.meaningEn).toBe("assumed without appreciation");
    t.expect(withPattern.noteEn).toBe("Idiom meaning to undervalue something familiar.");

    // Empty / placeholder / bare-word collocations must normalize to empty string so UI hides the row.
    const noPattern1 = normalizeBubblePayload({ word: "quiet", pos: "adj.", meaning: "安静的", collocation: "无", note: "暂无" }, "quiet");
    const noPattern2 = normalizeBubblePayload({ word: "quiet", pos: "adj.", meaning: "安静的", collocation: "quiet", note: "" }, "quiet");
    t.expect(noPattern1.collocation).toBe("");
    t.expect(noPattern1.note).toBe("");
    t.expect(noPattern2.collocation).toBe("");

    // Contiguous collocation tokens (including anchor) merge into ONE seamless span; gapped patterns stay cleanly separated.
    const addictedSent = "He has been addicted to video games since he was a teenager.";
    const addIdx = addictedSent.indexOf("addicted");
    const addSpans = findCollocationSpansInSentence(addictedSent, addIdx, addIdx + 8, "be addicted to");
    t.expect(addSpans.map((sp) => addictedSent.slice(sp.start, sp.end))).toEqual(["been addicted to"]);
    t.expect(addSpans[0].includesAnchor).toBe(true);

    const depSent = "Physically or mentally dependent on a substance.";
    const depIdx = depSent.indexOf("dependent");
    const depSpans = findCollocationSpansInSentence(depSent, depIdx, depIdx + 9, "dependent on");
    t.expect(depSpans.map((sp) => depSent.slice(sp.start, sp.end))).toEqual(["dependent on"]);

    const grantSent = "We often take quiet mornings for granted in busy cities.";
    const grantIdx = grantSent.indexOf("granted");
    const grantSpans = findCollocationSpansInSentence(grantSent, grantIdx, grantIdx + 7, "take ... for granted");
    t.expect(grantSpans.map((sp) => grantSent.slice(sp.start, sp.end))).toEqual(["take", "for granted"]);
    t.expect(grantSpans.map((sp) => sp.includesAnchor)).toEqual([false, true]);

    t.expect(cleanCollocationForChunk("be addicted to sth.")).toBe("be addicted to");
    t.expect(cleanCollocationForChunk("take … for granted")).toBe("take ... for granted");
  });

  s.test("sense-examples micro-batch planner and anti-contamination validator isolate neighboring words cleanly", async (_state, t) => {
    t.expect(wordAppearsInSentence("depreciate", "The currency depreciated sharply last autumn.")).toBe(true);
    t.expect(wordAppearsInSentence("carry", "She carried two heavy bags up the stairs.")).toBe(true);
    t.expect(wordAppearsInSentence("serendipity", "Their fleeting joy vanished by dusk.")).toBe(false);

    const words = [
      {
        word: "serendipity",
        pos: "n.",
        posGroups: [{
          pos: "n.",
          senses: [
            { en: "A happy accident.", zh: "机缘巧合", tag: "核心义", tagEn: "core" },
            { en: "Already filled.", zh: "已有例句", example: { en: "Existing serendipity example.", zh: "已有。" } }
          ]
        }]
      },
      {
        word: "ephemeral",
        pos: "adj.",
        posGroups: [{
          pos: "adj.",
          senses: [{ en: "Lasting a very short time.", zh: "短暂的", tag: "核心义", tagEn: "core" }]
        }]
      },
      {
        word: "luminous",
        pos: "adj.",
        posGroups: [{
          pos: "adj.",
          senses: [{ en: "Bright or shining.", zh: "发光的", tag: "核心义", tagEn: "core" }]
        }]
      }
    ];

    t.expect(countMissingSenseExamples(words[0])).toBe(1);
    const batches = buildMissingSenseBatches(words, { maxWords: 2, maxItems: 6 });
    t.expect(batches.length).toBe(2);
    t.expect(batches[0].map((it) => `${it.id}:${it.word}`)).toEqual(["w0_g0_s0:serendipity", "w1_g0_s0:ephemeral"]);
    t.expect(batches[1].map((it) => `${it.id}:${it.word}`)).toEqual(["w0_g0_s0:luminous"]);

    // Anti-contamination validation:
    // - w0_g0_s0: clean sentence for serendipity -> accepted
    // - w1_g0_s0: contaminated sentence mixing previous word 'serendipity' into ephemeral -> rejected (cross-word-bleed)
    const bleedCheck = validateBatchSenseExamples(batches[0], {
      results: [
        { id: "w0_g0_s0", word: "serendipity", en: "Finding that bookshop in the rain was pure serendipity.", zh: "雨中偶遇那家书店纯属机缘巧合。" },
        { id: "w1_g0_s0", word: "ephemeral", en: "Their ephemeral serendipity faded before sunrise.", zh: "他们短暂的机缘巧合在黎明前消散了。" }
      ]
    });
    t.expect(bleedCheck.accepted.has("w0_g0_s0")).toBe(true);
    t.expect(bleedCheck.accepted.has("w1_g0_s0")).toBe(false);
    t.expect(bleedCheck.rejected.some((r) => r.id === "w1_g0_s0" && r.reason === "cross-word-bleed")).toBe(true);

    // Word mismatch, missing target word, and duplicate sentence across words must all be rejected.
    const dupAndShift = validateBatchSenseExamples(batches[0], {
      results: [
        { id: "w0_g0_s0", word: "ephemeral", en: "Finding that bookshop was pure serendipity.", zh: "错位。" },
        { id: "w1_g0_s0", word: "ephemeral", en: "The morning mist drifted quietly over the river.", zh: "漏掉目标词。" }
      ]
    });
    t.expect(dupAndShift.accepted.size).toBe(0);
    t.expect(dupAndShift.rejected.map((r) => r.reason)).toEqual(["word-mismatch", "missing-target-word"]);

    // Apply accepted example and verify normalizeModelWord + mergeBilingualData preserve sense.example losslessly.
    t.expect(applySenseExampleToWord(words[0], 0, 0, bleedCheck.accepted.get("w0_g0_s0"))).toBe(true);
    t.expect(countMissingSenseExamples(words[0])).toBe(0);
    const normalized = normalizeModelWord(words[0], "serendipity");
    t.expect(normalized.posGroups[0].senses[0].example?.en).toContain("serendipity");
    const merged = mergeBilingualData("word", normalized, { ...normalized, noteEn: "Added English note." });
    t.expect(merged.posGroups[0].senses[0].example?.en).toContain("serendipity");
  });

  s.test("shared inflection engine highlights regular/irregular/plural/phrasal inflections without substring leakage", async (_state, t) => {
    // Plural & inflected nouns/verbs inside examples
    t.expect(highlightPlain("They stored enough provisions to last through winter.", "provision"))
      .toBe("They stored enough <mark>provisions</mark> to last through winter.");
    t.expect(highlightPlain("The provision's scope was narrow.", "provision"))
      .toBe("The <mark>provision</mark>&#39;s scope was narrow.");
    t.expect(highlightPlain("She took the early train while he was taking notes.", "take"))
      .toBe("She <mark>took</mark> the early train while he was <mark>taking</mark> notes.");
    t.expect(highlightPlain("Two independent analyses lined the wooden shelves.", "analysis"))
      .toBe("Two independent <mark>analyses</mark> lined the wooden shelves.");
    t.expect(highlightPlain("Books lined the wooden shelves.", "shelf"))
      .toBe("Books lined the wooden <mark>shelves</mark>.");
    t.expect(highlightPlain("She preferred quiet mornings after panicking briefly.", "prefer"))
      .toBe("She <mark>preferred</mark> quiet mornings after panicking briefly.");
    t.expect(highlightPlain("He took his coat off slowly.", "take off"))
      .toBe("He <mark>took his coat off</mark> slowly.");
    t.expect(highlightPlain("Shortcuts quietly hollowed out public trust.", "hollow out"))
      .toBe("Shortcuts quietly <mark>hollowed out</mark> public trust.");

    // Strict word boundary protection: never highlight inside longer words or contractions
    t.expect(highlightPlain("Under close supervision, he worked.", "vision"))
      .toBe("Under close supervision, he worked.");
    t.expect(highlightPlain("We don't agree.", "don"))
      .toBe("We don&#39;t agree.");

    // Bidirectional lemma matching & irregular sense-example validation
    t.expect(wordsInflectionMatch("provisions", "provision")).toBe(true);
    t.expect(wordsInflectionMatch("took", "take")).toBe(true);
    t.expect(wordsInflectionMatch("children", "child")).toBe(true);
    t.expect(expandWordForms("took")).toContain("take");
    t.expect(buildTermPattern("paper over <cracks>", "chunk")?.exec("Summaries papered over the cracks.")?.[0])
      .toBe("papered over");
    t.expect(wordAppearsInSentence("take", "She took the earliest train home.")).toBe(true);
    t.expect(wordAppearsInSentence("go", "They went across the bridge at dawn.")).toBe(true);
  });

  s.test("mergeBilingualData is strictly idempotent across repeated merges and ensureWord repairs bloated related/collocations", async (_state, t) => {
    let word = ensureWord({
      word: "capability",
      phonetic: "/ˌkeɪ.pəˈbɪl.ə.ti/",
      pos: "n.",
      short: "the power or ability to do something",
      translation: "能力；性能",
      senses: [{ en: "the power or ability to do something", zh: "能力；才能", tag: "核心义" }],
      family: [{ word: "capable", pos: "adj.", gloss: "有能力的" }],
      synonyms: [{ word: "capacity", pos: "n.", gloss: "容量；能力" }],
      antonyms: [{ word: "inability", pos: "n.", gloss: "无能" }],
      examples: [{ en: "Her capability grew rapidly.", zh: "她的能力迅速提升。" }],
      collocations: ["core capability", "technical capability", "Core Capability"],
      related: ["capacity", "competence", "aptitude", "skill", "Capacity"],
      origin: { root: "capere", story: "From Latin capabilis.", stages: [{ when: "15c", label: "Middle French", text: "capable" }] }
    });
    const baseRelLen = word.related.length;
    const baseColLen = word.collocations.length;
    t.expect(baseRelLen).toBe(4);
    t.expect(baseColLen).toBe(2);

    // 25 repeated merges (simulating cloud sync + theme/sense writebacks) must never grow arrays exponentially.
    for (let i = 0; i < 25; i += 1) {
      word = mergeBilingualData(word, word);
    }
    t.expect(word.related.length).toBe(baseRelLen);
    t.expect(word.collocations.length).toBe(baseColLen);
    t.expect(word.senses.length).toBe(1);
    t.expect(word.family.length).toBe(1);
    t.expect(word.examples.length).toBe(1);

    // Repair a legacy bloated record with 50,000 duplicate related entries instantly.
    const bloatedRelated = [];
    for (let i = 0; i < 50000; i += 1) bloatedRelated.push(["capacity", "competence", "aptitude", "skill"][i % 4]);
    const repaired = ensureWord({ ...word, related: bloatedRelated });
    t.expect(repaired.related).toEqual(["capacity", "competence", "aptitude", "skill"]);
  });

  s.test("Chinglish leak detector flags untranslated English in Chinese glosses/examples while allowing acronyms & proper nouns", async (_state, t) => {
    // Real-world chunk example leak
    t.expect(hasChinglishLeak("批评人士认为，社交媒体正在 perpetuating 不切实际的审美标准。", {
      targetTerm: "perpetuating unattainable beauty standards",
      sourceEn: "Critics argue that social media is perpetuating unattainable beauty standards."
    })).toBe(true);

    // Core meaning leak with inflected target word
    t.expect(hasChinglishLeak("让这种状态 perpetuate 下去", {
      targetTerm: "perpetuate",
      sourceEn: "to make something continue indefinitely"
    })).toBe(true);

    // Clean Chinese, acronyms, camelCase brands, and mid-sentence proper nouns must NOT be flagged
    t.expect(hasChinglishLeak("批评人士认为，社交媒体正在不断固化不切实际的审美标准。", {
      targetTerm: "perpetuating unattainable beauty standards",
      sourceEn: "Critics argue that social media is perpetuating unattainable beauty standards."
    })).toBe(false);
    t.expect(hasChinglishLeak("AI 技术正在重塑医疗行业。", {
      targetTerm: "reshape",
      sourceEn: "AI technology is reshaping healthcare."
    })).toBe(false);
    t.expect(hasChinglishLeak("他用 iPhone 拍下了 London 的雨夜。", {
      targetTerm: "capture",
      sourceEn: "He captured a rainy night in London on his iPhone."
    })).toBe(false);

    // Collect + apply repair patches only leaked fields cleanly
    const chunk = ensureChunk({
      chunk: "perpetuating unattainable beauty standards",
      translation: "使不切实际的审美标准 perpetuate",
      short: "Keeping unrealistic ideals of beauty alive.",
      examples: [
        {
          en: "Critics argue that social media is perpetuating unattainable beauty standards.",
          zh: "批评人士认为，社交媒体正在 perpetuating 不切实际的审美标准。"
        },
        {
          en: "The campaign challenges unrealistic ideals.",
          zh: "这项活动旨在挑战不切实际的审美标准。"
        }
      ]
    });
    const leaked = collectChinglishFields("chunk", chunk, chunk.chunk);
    t.expect(leaked.map((i) => i.id)).toEqual(["translation", "ex0"]);
    const fixedCount = applyChinglishRepairs(leaked, [
      { id: "translation", zh: "固化不切实际的审美标准" },
      { id: "ex0", zh: "批评人士认为，社交媒体正在不断固化不切实际的审美标准。" }
    ]);
    t.expect(fixedCount).toBe(2);
    t.expect(chunk.translation).toBe("固化不切实际的审美标准");
    t.expect(chunk.examples[0].zh).toBe("批评人士认为，社交媒体正在不断固化不切实际的审美标准。");
    t.expect(collectChinglishFields("chunk", chunk, chunk.chunk).length).toBe(0);
  });
});
