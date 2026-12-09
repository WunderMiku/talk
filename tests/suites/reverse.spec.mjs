import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

/* The reverse desk now speaks Markdown with [[expression]] anchors. The stub
   answers any unrecognised request (the client sends natural language, not a
   JSON task envelope), so other tasks keep their fixtures. */
const NOTE = `你这句话的重点不是“荒诞”，而是“荒诞里还有一点线索”。

- **第一层**：[[absurdity]] 说的是处境本身不合逻辑，不是人蠢。
- **第二层**：[[faint traces of]] 比 hint 更克制，适合书面叙述。

如果想把两层压进一句，可以写：

> A surreal reality underpinned by subtle clues.

这样 [[a surreal reality underpinned by subtle clues]] 就把两层放在一起了。`;

suite("dictionary · context word search", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("*", { content: NOTE });
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
  });

  s.beforeEach((state) => {
    state.env.server.mock.requests = [];
    state.env.server.mock.requestCount = {};
  });
  s.afterEach(async (state) => {
    await state.env?.closeContexts?.();
  });
  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("renders Markdown and keeps [[...]] as inline anchors", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    t.expect(await page.locator(".rev-anchor").count()).toBeGreaterThanOrEqual(3);
    t.expect(await page.locator(".rev-anchor.is-word").count()).toBeGreaterThanOrEqual(1);
    t.expect(await page.locator(".rev-anchor.is-phrase").count()).toBeGreaterThanOrEqual(2);
    t.expect(await page.locator("strong").count()).toBeGreaterThan(0);
    t.expect(await page.locator("blockquote").count()).toBe(1);
    t.expect(await page.evaluate(() => document.body.innerText.includes("[["))).toBe(false);
    t.expect(page.errors).toEqual([]);
  });

  s.test("keeps the thread in place and dedupes follow-up chips", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    await page.fill("#reverse-input", "再口语一点怎么说");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    t.expect(await page.locator(".reverse-turn-mine").count()).toBe(2);
    t.expect(await page.locator(".reverse-markdown").count()).toBe(2);
    const chips = await page.locator(".reverse-chip").allInnerTexts();
    t.expect(chips.some((text) => text.includes("再口语一点怎么说"))).toBe(false);
    t.expect(await page.evaluate(() => location.hash)).toMatch("#/reverse/");
  });

  s.test("restores the whole thread after a reload", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");
    t.expect(await page.locator(".reverse-turn-mine").count()).toBe(1);
    t.expect(await page.locator(".rev-anchor").count()).toBeGreaterThanOrEqual(3);
    t.expect(state.env.server.mock.requestsOf("reverse").length).toBe(0);
  });

  s.test("opens an anchor as its own lookup and returns to the thread", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达荒诞里带一点线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".rev-anchor");

    await page.locator(".rev-anchor.is-word").first().click();
    await page.waitForPage("word");
    await page.goBack();
    await page.waitForPage("reverse");
    t.expect(await page.locator(".rev-anchor").count()).toBeGreaterThanOrEqual(3);
  });

  s.test("follow-up preserves [[...]] in history, hides follow-up chips when model omits >>>, and regenerate avoids duplicate user turns", async (state, t) => {
    const LONG_NOTE = `核心表达可以用 [[a surreal reality underpinned by subtle clues]] 整句收束，或者拆分用 [[in the nick of time]] 与 [[faint traces of]]。`;
    state.env.server.mock.setFallback("*", { content: LONG_NOTE });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "想表达千钧一发里的荒诞线索");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector('[data-action="reverse-regen"]');

    // When the model provides no `>>>` follow-ups, render ZERO fallback follow-up chips.
    const chips = await page.locator('[data-action="reverse-follow"]').allInnerTexts();
    t.expect(chips).toEqual([]);

    // Send a follow-up and inspect the actual request payload sent to the model.
    await page.fill("#reverse-input", "换成发给老板的正式邮件怎么改");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });

    const followReq = state.env.server.mock.requests.at(-1);
    const followMsgs = followReq?.body?.messages || [];
    const assistantHistory = followMsgs.find((m) => m.role === "assistant");
    t.expect(Boolean(assistantHistory?.content?.includes("[[in the nick of time]]"))).toBe(true);
    t.expect(followMsgs.at(-1)).toEqual({ role: "user", content: "换成发给老板的正式邮件怎么改" });

    // Regenerate the follow-up: must NOT send two identical consecutive user messages!
    await page.click('[data-action="reverse-regen"]');
    await page.waitForFunction(() => !document.querySelector(".reverse-turn.is-pending"), null, { timeout: 10_000 });

    const regenReq = state.env.server.mock.requests.at(-1);
    const regenMsgs = regenReq?.body?.messages || [];
    const nonSystem = regenMsgs.filter((m) => m.role !== "system");
    for (let i = 1; i < nonSystem.length; i++) {
      t.expect(nonSystem[i].role === nonSystem[i - 1].role).toBe(false);
    }
    t.expect(nonSystem.at(-1)).toEqual({ role: "user", content: "换成发给老板的正式邮件怎么改" });

    // Restore default fallback for any subsequent tests.
    state.env.server.mock.setFallback("*", { content: NOTE });
    t.expect(page.errors).toEqual([]);
  });

  s.test("errored follow-up exposes a working retry button and recovers cleanly", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "测试追问失败重试");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    // Make the next follow-up fail (500), then recover on retry.
    state.env.server.mock.setFallback("*", { status: 500, body: { error: { message: "mock gateway hiccup" } } });
    await page.fill("#reverse-input", "帮我改短一点");
    await page.keyboard.press("Enter");
    await page.waitForSelector('.reverse-turn.is-error [data-action="reverse-regen"]');

    state.env.server.mock.setFallback("*", { content: NOTE });
    await page.click('.reverse-turn.is-error [data-action="reverse-regen"]');
    await page.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });
    t.expect(await page.locator(".reverse-turn.is-error").count()).toBe(0);
    t.expect(page.errors.filter((msg) => !msg.includes("status of 500"))).toEqual([]);
  });

  s.test("converts Markdown tables into mobile-friendly comparison cards with clickable anchors", async (state, t) => {
    const TABLE_NOTE = [
      "按语境对比如下：",
      "",
      "| 表达 | 语气 | 场景 |",
      "| --- | --- | --- |",
      "| [[absurdity]] | 冷静客观 | 书面评论 |",
      "| [[take off]] | 轻松口语 | 日常聊天 |"
    ].join("\n");
    state.env.server.mock.setFallback("*", { content: TABLE_NOTE });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "对比两个表达的语气");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".rev-compare-card");

    t.expect(await page.locator(".rev-compare-card").count()).toBe(2);
    t.expect(await page.locator(".reverse-markdown table").count()).toBe(0);
    t.expect(await page.locator(".rev-compare-card .rev-anchor").count()).toBe(2);
    t.expect(await page.evaluate(() => document.body.innerText.includes("| --- |"))).toBe(false);
    state.env.server.mock.setFallback("*", { content: NOTE });
    t.expect(page.errors).toEqual([]);
  });

  s.test("Ask AI opens as an in-place overlay without leaving the originating word page or wordbook deck", async (state, t) => {
    const page = await state.env.newPage();

    // 1) Main word page -> Ask AI -> opens overlay while keeping word page mounted underneath -> Back pops overlay immediately.
    await page.open("/");
    await page.fill("#search-input", "serendipity");
    await page.click(".search-submit");
    await page.waitForPage("word");
    await page.click('[data-action="ask-ai-about"]');
    await page.waitForSelector('.word-layer.is-reverse-layer.is-open [data-action="back"]');
    // Originating word page stays mounted in #screen without navigating away!
    t.expect(await page.evaluate(() => document.getElementById("screen")?.dataset?.page)).toBe("word");
    t.expect(await page.textContent("#screen .word-title")).toBe("serendipity");
    await page.click('.word-layer.is-reverse-layer.is-open [data-action="back"]');
    await page.waitForSelector(".word-layer.is-reverse-layer", { state: "detached" });
    t.expect(await page.evaluate(() => document.getElementById("screen")?.dataset?.page)).toBe("word");
    t.expect(await page.textContent(".word-title")).toBe("serendipity");

    // 2) Wordbook deck word layer -> Ask AI -> overlays on top of deck without closing it -> Back reveals exact deck item.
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
    await page.waitForSelector(".word-layer.has-deck.is-open .word-title");
    await page.click('.word-layer.has-deck.is-open [data-action="ask-ai-about"]');
    await page.waitForSelector('.word-layer.is-reverse-layer.is-open [data-action="back"]');
    // Wordbook deck layer stays alive underneath (marked is-behind, not torn down).
    t.expect(await page.locator(".word-layer.has-deck.is-behind").count()).toBe(1);

    await page.click('.word-layer.is-reverse-layer.is-open [data-action="back"]');
    await page.waitForSelector(".word-layer.has-deck.is-open .word-title");
    t.expect(await page.textContent(".word-layer.has-deck.is-open .word-title")).toBe("serendipity");
    t.expect(await page.locator(".word-layer.has-deck .wb-deck-bar").count()).toBe(1);
    t.expect(page.errors).toEqual([]);
  });

  s.test("word table words support long-press to enter with a restrained slow upward-float animation", async (state, t) => {
    const TABLE_NOTE = [
      "对比词表：",
      "",
      "| 表达 | 语气 | 备注 |",
      "| --- | --- | --- |",
      "| **ephemeral** (adj.) | 书面 | See also nuance here for contrast. |"
    ].join("\n");
    state.env.server.mock.setFallback("*", { content: TABLE_NOTE });

    const page = await state.env.newPage({ reducedMotion: "no-preference" });
    await page.open("/");
    await page.fill("#search-input", "对比瞬间相关的词");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".rev-compare-card .rev-anchor");
    await page.waitForTimeout(550);

    // 1) Long-press the table headword anchor: shows slow upward float while pressed, then enters word.
    const box = await page.locator(".rev-compare-head .rev-anchor").boundingBox();
    t.expect(Boolean(box)).toBe(true);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(140);
    const pressingState = await page.evaluate(() => {
      const el = document.querySelector(".rev-compare-head .rev-anchor");
      return {
        hasClass: el?.classList.contains("is-long-pressing"),
        transform: el ? getComputedStyle(el).transform : "none"
      };
    });
    t.expect(pressingState.hasClass).toBe(true);
    t.expect(pressingState.transform === "none").toBe(false);

    await page.waitForTimeout(420);
    await page.mouse.up();
    await page.waitForPage("word");
    t.expect(await page.evaluate(() => Boolean(document.querySelector(".word-title")))).toBe(true);

    // Return to reverse and test long-pressing a bare word ("nuance") inside .rev-compare-v.
    await page.click('[data-action="back"]');
    await page.waitForPage("reverse");
    await page.waitForSelector(".rev-compare-v");
    await page.waitForTimeout(550);
    const barePt = await page.evaluate(() => {
      const vals = [...document.querySelectorAll(".rev-compare-v")];
      const v = vals.find((el) => (el.textContent || "").includes("nuance"));
      if (!v) return null;
      const walk = document.createTreeWalker(v, NodeFilter.SHOW_TEXT);
      let node = walk.nextNode();
      while (node) {
        const idx = (node.nodeValue || "").indexOf("nuance");
        if (idx >= 0) {
          const r = document.createRange();
          r.setStart(node, idx);
          r.setEnd(node, idx + 6);
          const rect = r.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
        node = walk.nextNode();
      }
      return null;
    });
    t.expect(Boolean(barePt)).toBe(true);
    await page.mouse.move(barePt.x, barePt.y);
    await page.mouse.down();
    await page.waitForTimeout(140);
    t.expect(await page.locator(".rev-compare-card .rev-press-word.is-long-pressing").count()).toBe(1);
    await page.waitForTimeout(420);
    await page.mouse.up();
    await page.waitForPage("word");

    state.env.server.mock.setFallback("*", { content: NOTE });
    t.expect(page.errors).toEqual([]);
  });

  s.test("keeps Pure English prose unbracketed while turning bullet/quote targets into anchors, and frames bare CJK queries in zh mode", async (state, t) => {
    const EN_NOTE = `Your point here is not merely looking calm on the surface, but carrying quiet self-assurance under pressure without sounding rehearsed or aloof.

[This explanatory commentary paragraph uses single brackets and exceeds one hundred and forty characters so the renderer should keep it as clean readable prose without leaking raw brackets onto the page.]

- [quietly confident] — calm self-assurance without arrogance
- [[matter-of-fact]] — grounded and unpretentious

> She kept her composure throughout the debate.`;
    state.env.server.mock.setFallback("*", { content: EN_NOTE });
    const page = await state.env.newPage();
    await page.open("/");

    // Switch to Pure English mode and query Reverse.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="pure-en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(100);

    await page.fill("#search-input", "how do you express calm under pressure without sounding boastful");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    const pureCheck = await page.evaluate(() => {
      const md = document.querySelector(".reverse-markdown");
      const anchors = [...(md?.querySelectorAll(".rev-anchor") || [])].map((el) => el.dataset.text);
      const text = md?.innerText || "";
      return {
        anchors,
        hasRawBrackets: text.includes("[") || text.includes("]"),
        hasProse: text.includes("quiet self-assurance under pressure") && text.includes("exceeds one hundred and forty characters")
      };
    });
    t.expect(pureCheck.hasRawBrackets).toBe(false);
    t.expect(pureCheck.hasProse).toBe(true);
    t.expect(pureCheck.anchors).toEqual([
      "quietly confident",
      "matter-of-fact",
      "She kept her composure throughout the debate."
    ]);

    // Return to home, switch back to zh and query a bare Chinese term: request prompt must forbid explaining the Chinese word itself.
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="zh"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(100);

    state.env.server.mock.setFallback("*", { content: NOTE });
    state.env.server.mock.requests = [];
    await page.fill("#search-input", "松弛感");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    const lastReq = state.env.server.mock.requests.at(-1);
    const lastUser = lastReq?.body?.messages?.filter((m) => m.role === "user").at(-1)?.content || "";
    t.expect(lastUser).toContain("松弛感");
    t.expect(lastUser).toContain("不要解释中文词本身");
    t.expect(page.errors).toEqual([]);
  });

  s.test("scrolls smoothly via wheel/touch and keeps bottom composer pinned across native push, Ask AI overlay, and desktop threads", async (state, t) => {
    const longThread = Array.from(
      { length: 40 },
      (_, i) => `### Expression ${i + 1}\nUse [[expression ${i}]] in natural prose. Extra explanation line ${i} for tall scroll testing.`
    ).join("\n\n");
    state.env.server.mock.setFallback("*", { content: longThread });
    state.env.server.mock.setFallback("word", { fixture: "word-min" });

    // 1. Native Android L1 push reverse layer (.word-layer.is-push-layer[data-page="reverse"])
    const pNative = await state.env.newPage({ viewport: { width: 390, height: 844 } });
    await pNative.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.classList.add("is-native-app");
      });
    });
    await pNative.open("/");
    await pNative.fill("#search-input", "怎么形容很久不见的朋友");
    await pNative.keyboard.press("Enter");
    await pNative.waitForSelector(".word-layer.is-push-layer[data-page='reverse'] .reverse-markdown");

    await pNative.mouse.move(195, 400);
    await pNative.mouse.wheel(0, 600);
    await pNative.waitForTimeout(160);
    const nativeSearchMetrics = await pNative.evaluate(() => {
      const rp = document.querySelector(".word-layer[data-page='reverse'] .reverse-page");
      const comp = document.querySelector(".word-layer[data-page='reverse'] .reverse-composer");
      const halo = document.querySelector(".word-layer[data-page='reverse'] .reverse-composer-halo");
      return {
        scrollTop: rp?.scrollTop || 0,
        scrollHeight: rp?.scrollHeight || 0,
        clientHeight: rp?.clientHeight || 0,
        compBottom: comp ? Math.round(comp.getBoundingClientRect().bottom) : 0,
        haloPointer: halo ? getComputedStyle(halo).pointerEvents : "",
        haloBottom: halo ? Math.round(halo.getBoundingClientRect().bottom) : 0
      };
    });
    t.expect(nativeSearchMetrics.scrollHeight).toBeGreaterThan(nativeSearchMetrics.clientHeight);
    t.expect(nativeSearchMetrics.scrollTop).toBeGreaterThanOrEqual(450);
    t.expect(nativeSearchMetrics.compBottom).toBeGreaterThan(800);
    t.expect(nativeSearchMetrics.haloPointer).toBe("none");
    t.expect(nativeSearchMetrics.haloBottom).toBeGreaterThanOrEqual(840);

    // 2. Native in-place Ask AI overlay (.word-layer.is-reverse-layer)
    await pNative.open("/");
    await pNative.fill("#search-input", "serendipity");
    await pNative.keyboard.press("Enter");
    await pNative.waitForSelector('[data-action="ask-ai-about"]');
    await pNative.click('[data-action="ask-ai-about"]');
    await pNative.waitForSelector(".word-layer.is-reverse-layer #reverse-input");
    await pNative.fill(".word-layer.is-reverse-layer #reverse-input", "给一些长例句");
    await pNative.click(".word-layer.is-reverse-layer .reverse-send");
    await pNative.waitForFunction(() => document.querySelectorAll(".word-layer.is-reverse-layer .reverse-turn .reverse-markdown").length >= 2);
    await pNative.mouse.move(195, 400);
    await pNative.mouse.wheel(0, 600);
    await pNative.waitForTimeout(160);
    const nativeOverlayMetrics = await pNative.evaluate(() => {
      const rp = document.querySelector(".word-layer.is-reverse-layer .reverse-page");
      const comp = document.querySelector(".word-layer.is-reverse-layer .reverse-composer");
      return {
        scrollTop: rp?.scrollTop || 0,
        compBottom: comp ? Math.round(comp.getBoundingClientRect().bottom) : 0
      };
    });
    t.expect(nativeOverlayMetrics.scrollTop).toBeGreaterThanOrEqual(450);
    t.expect(nativeOverlayMetrics.compBottom).toBeGreaterThan(800);
    t.expect(pNative.errors).toEqual([]);

    // 3. Desktop Web (.screen[data-page="reverse"]) with Lenis smooth scroll prevented inside .reverse-page
    const pWeb = await state.env.newPage({ viewport: { width: 1024, height: 768 } });
    await pWeb.open("/");
    await pWeb.fill("#search-input", "怎么形容很久不见的朋友");
    await pWeb.keyboard.press("Enter");
    await pWeb.waitForSelector('.screen[data-page="reverse"] .reverse-markdown');
    await pWeb.mouse.move(512, 400);
    await pWeb.mouse.wheel(0, 600);
    await pWeb.waitForTimeout(160);
    const webMetrics = await pWeb.evaluate(() => {
      const rp = document.querySelector('.screen[data-page="reverse"] .reverse-page');
      const comp = document.querySelector('.screen[data-page="reverse"] .reverse-composer');
      return {
        scrollTop: rp?.scrollTop || 0,
        compBottom: comp ? Math.round(comp.getBoundingClientRect().bottom) : 0
      };
    });
    t.expect(webMetrics.scrollTop).toBeGreaterThanOrEqual(450);
    t.expect(webMetrics.compBottom).toBeGreaterThan(720);
    t.expect(pWeb.errors).toEqual([]);
  });

  s.test("routes word, 2-word chunk, and sentence anchors to their true lookup modes and sends clean prompts in en mode", async (state, t) => {
    const ROUTED_NOTE = [
      "- [[absurdity]] — 荒诞",
      "- [[take off]] — 起飞 / 走红",
      "- [[The currency [[appreciated]] against the dollar.]]（货币对美元升值。）"
    ].join("\n");
    state.env.server.mock.setFallback("*", { content: ROUTED_NOTE });
    state.env.server.mock.setFallback("sentence", { fixture: "sentence-min" });

    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "devalue和appreciate");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector('.rev-anchor[data-kind="sentence"]');

    // Mixed EN/ZH query must NOT be forced into "请为下面这个中文词或意思推荐最地道的英文表达".
    const mixedUser = state.env.server.mock.requests.at(-1)?.body?.messages?.filter((m) => m.role === "user").at(-1)?.content || "";
    t.expect(mixedUser).toBe("devalue和appreciate");

    // 1. Clicking 2-word phrase [[take off]] must route to chunk, NOT word.
    await page.click('.rev-anchor[data-text="take off"]');
    await page.waitForPage("chunk");
    await page.goBack();
    await page.waitForPage("reverse");

    // 2. Clicking sentence anchor must route to sentence, NOT chunk.
    await page.click('.rev-anchor[data-kind="sentence"]');
    await page.waitForPage("sentence");

    // 3. Inside Ask AI overlay on sentence/word page, clicking a sentence anchor opens a nested sentence layer.
    await page.click('[data-action="ask-ai-about"]');
    await page.waitForSelector(".word-layer.is-reverse-layer #reverse-input");
    await page.fill(".word-layer.is-reverse-layer #reverse-input", "给个例句");
    await page.click(".word-layer.is-reverse-layer .reverse-send");
    await page.waitForSelector('.word-layer.is-reverse-layer .rev-anchor[data-kind="sentence"]');
    await page.click('.word-layer.is-reverse-layer .rev-anchor[data-kind="sentence"]');
    await page.waitForSelector('.word-layer.is-open[data-layer-kind="sentence"]');
    await page.click('.word-layer.is-open[data-layer-kind="sentence"] [data-action="layer-back"]');
    await page.click('.word-layer.is-reverse-layer [data-action="back"]');

    // 4. In "en" UI mode, reverse system prompt must be pure English without JSON-field instructions.
    await page.click('[data-action="back"]');
    await page.waitForPage("reverse");
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="en"]');
    await page.click('[data-action="save-settings"]');
    await page.waitForTimeout(100);

    state.env.server.mock.requests = [];
    await page.fill("#search-input", "difference between affect and effect");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    const enReq = state.env.server.mock.requests.at(-1)?.body?.messages?.[0]?.content || "";
    t.expect(/[\u4e00-\u9fff]/.test(enReq)).toBe(false);
    t.expect(enReq.includes("JSON keys")).toBe(false);

    state.env.server.mock.setFallback("*", { content: NOTE });
    t.expect(page.errors).toEqual([]);
  });

  s.test("renders model-generated contextual >>> follow-ups cleanly, hides trailer from body/history, and persists across reload", async (state, t) => {
    const TURN_1 = `关于“沙龙”，英语里按氛围可以分三档：

- [[a salon]] — 带文艺/思想沙龙质感
- [[an intimate gathering]] — 小范围熟人聚会
- [[a get-together]] — 最轻松随意的聚一聚

> [[The author hosted a weekly salon where poets debated modernism.]]

>>> 用 salon 邀请朋友来家里会不会太端着？ | 想表达“带点门槛的读书会”哪个词更准？ | gathering 和 reception 常用什么动词搭配？`;

    const TURN_2 = `如果是熟人之间随口约来家里，直接说 [[salon]] 确实容易带一点复古沙龙腔；更自然的说法是 [[a small get-together]] 或 [[a book night]]。

>>> 如果想发朋友圈或群聊邀请，怎么写一句自然又不做作的英文？ | book club 和 reading salon 听感差在哪？`;

    state.env.server.mock.setFallback("*", { content: TURN_1 });
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "关于沙龙英语怎么说");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    // 1. Body must NOT leak `>>>` or follow-up text, while preserving the real blockquote.
    const turn1Check = await page.evaluate(() => ({
      bodyText: document.querySelector(".reverse-markdown")?.innerText || "",
      hasBlockquote: Boolean(document.querySelector(".reverse-markdown blockquote")),
      chips: [...document.querySelectorAll('[data-action="reverse-follow"]')].map((el) => el.textContent.trim())
    }));
    t.expect(turn1Check.bodyText.includes(">>>")).toBe(false);
    t.expect(turn1Check.bodyText.includes("会不会太端着")).toBe(false);
    t.expect(turn1Check.hasBlockquote).toBe(true);
    t.expect(turn1Check.chips).toEqual([
      "用 salon 邀请朋友来家里会不会太端着？",
      "想表达“带点门槛的读书会”哪个词更准？",
      "gathering 和 reception 常用什么动词搭配？"
    ]);

    // 2. Reload preserves the dynamic contextual follow-up chips from thread storage.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForPage("reverse");
    await page.waitForSelector('[data-action="reverse-follow"]');
    const chipsAfterReload = await page.locator('[data-action="reverse-follow"]').allInnerTexts();
    t.expect(chipsAfterReload).toEqual(turn1Check.chips);

    // 3. Clicking a dynamic chip sends clean assistant history (without `>>>`) and updates to turn 2 follow-ups.
    state.env.server.mock.setFallback("*", { content: TURN_2 });
    state.env.server.mock.requests = [];
    await page.locator('[data-action="reverse-follow"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });

    const followMsgs = state.env.server.mock.requests.at(-1)?.body?.messages || [];
    const assistantMsg = followMsgs.find((m) => m.role === "assistant")?.content || "";
    t.expect(assistantMsg.includes(">>>")).toBe(false);
    t.expect(followMsgs.at(-1)).toEqual({ role: "user", content: "用 salon 邀请朋友来家里会不会太端着？" });

    const chipsTurn2 = await page.locator('[data-action="reverse-follow"]').allInnerTexts();
    t.expect(chipsTurn2).toEqual([
      "如果想发朋友圈或群聊邀请，怎么写一句自然又不做作的英文？",
      "book club 和 reading salon 听感差在哪？"
    ]);

    state.env.server.mock.setFallback("*", { content: NOTE });
    t.expect(page.errors).toEqual([]);
  });

  s.test("opt-in web search stays off by default, toggles cleanly for qwen3.8-flash & deepseek-flash, and hides on unsupported models", async (state, t) => {
    // 1. Default mock-model is unsupported -> topbar web search button stays hidden and no search params sent.
    const pageUnsupported = await state.env.newPage();
    await pageUnsupported.open("/");
    await pageUnsupported.fill("#search-input", "美式咖啡地道说法");
    await pageUnsupported.keyboard.press("Enter");
    await pageUnsupported.waitForPage("reverse");
    await pageUnsupported.waitForSelector(".reverse-markdown");
    t.expect(await pageUnsupported.locator('[data-action="reverse-toggle-search"]').count()).toBe(0);
    const mockReq = state.env.server.mock.requests.at(-1)?.body || {};
    t.expect(mockReq.enable_search).toBe(undefined);
    t.expect(mockReq.tools).toBe(undefined);
    t.expect(pageUnsupported.errors).toEqual([]);

    const profileConfig = (model) => ({
      model,
      profiles: [{
        id: "mock",
        name: "Mock",
        provider: "custom",
        protocol: "openai",
        baseUrl: `${state.env.server.origin}/__mock`,
        model,
        apiKey: "test-key"
      }],
      activeProfileId: "mock"
    });

    // 2. qwen3.8-flash -> button appears OFF by default; enabling sends enable_search: true (no search_options) and persists across reload.
    const pageQwen = await state.env.newPage({ config: profileConfig("qwen3.8-flash") });
    await pageQwen.open("/");
    await pageQwen.fill("#search-input", "美式咖啡地道说法");
    await pageQwen.keyboard.press("Enter");
    await pageQwen.waitForPage("reverse");
    await pageQwen.waitForSelector(".reverse-markdown");

    const qwenBtn = pageQwen.locator('[data-action="reverse-toggle-search"]');
    t.expect(await qwenBtn.count()).toBe(1);
    t.expect(await qwenBtn.getAttribute("aria-pressed")).toBe("false");
    const firstQwenReq = state.env.server.mock.requests.at(-1)?.body || {};
    t.expect(firstQwenReq.enable_search).toBe(undefined);

    await qwenBtn.click();
    t.expect(await qwenBtn.getAttribute("aria-pressed")).toBe("true");
    state.env.server.mock.requests = [];
    // Delay the network slightly so we can verify the live searching UI is visibly rendered while pending.
    await pageQwen.route("**/__mock/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 280));
      await route.continue();
    });
    await pageQwen.fill("#reverse-input", "2026年最近流行的咖啡梗怎么说");
    await pageQwen.keyboard.press("Enter");
    await pageQwen.waitForSelector(".reverse-turn.is-pending.is-searching .rev-live-status:not([hidden])");
    const liveUi = await pageQwen.evaluate(() => ({
      pillText: document.querySelector(".reverse-turn.is-pending [data-search-pill]")?.textContent?.trim() || "",
      statusText: document.querySelector(".reverse-turn.is-pending [data-live-label]")?.textContent?.trim() || ""
    }));
    t.expect(liveUi.pillText).toContain("正在联网检索");
    t.expect(liveUi.statusText).toContain("正在联网检索");

    await pageQwen.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });
    const qwenReq = state.env.server.mock.requests.at(-1)?.body || {};
    t.expect(qwenReq.enable_search).toBe(true);
    t.expect(qwenReq.search_options).toBe(undefined);
    t.expect(await pageQwen.locator(".rev-search-pill.is-done").last().innerText()).toContain("已联网");

    await pageQwen.reload({ waitUntil: "domcontentloaded" });
    await pageQwen.waitForPage("reverse");
    t.expect(await pageQwen.locator('[data-action="reverse-toggle-search"]').getAttribute("aria-pressed")).toBe("true");
    t.expect(await pageQwen.locator(".rev-search-pill.is-done").last().innerText()).toContain("已联网");
    t.expect(pageQwen.errors).toEqual([]);

    // 3. deepseek-flash -> enabling sends tools: [{ type: "deepseek_web_search" }] without enable_search.
    const pageDs = await state.env.newPage({ config: profileConfig("deepseek-flash") });
    await pageDs.open("/");
    await pageDs.fill("#search-input", "关于沙龙");
    await pageDs.keyboard.press("Enter");
    await pageDs.waitForPage("reverse");
    await pageDs.waitForSelector('[data-action="reverse-toggle-search"]');
    await pageDs.click('[data-action="reverse-toggle-search"]');
    state.env.server.mock.requests = [];
    await pageDs.fill("#reverse-input", "再用更口语的表达举一例");
    await pageDs.keyboard.press("Enter");
    await pageDs.waitForFunction(() => document.querySelectorAll(".reverse-markdown").length === 2, null, { timeout: 10_000 });
    const dsReq = state.env.server.mock.requests.at(-1)?.body || {};
    t.expect(dsReq.tools).toEqual([{ type: "deepseek_web_search" }]);
    t.expect(dsReq.enable_search).toBe(undefined);
    t.expect(pageDs.errors).toEqual([]);
  });

  s.test("history sheet tabs (2-col) and reverse-thread rows stay fully styled before Reader CSS loads", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "形容铲子的地道表达");
    await page.keyboard.press("Enter");
    await page.waitForPage("reverse");
    await page.waitForSelector(".reverse-markdown");

    await page.click('[data-action="reverse-history"]');
    await page.waitForSelector(".history-tabs .history-tab.active");
    await page.waitForSelector(".saved-row .saved-remove-btn");

    const layout = await page.evaluate(() => {
      const readerLink = document.querySelector('link[href^="css/print-reader.css"]');
      const tabsEl = document.querySelector(".history-tabs");
      const tabs = [...document.querySelectorAll(".history-tabs .history-tab")];
      const activeTab = document.querySelector(".history-tabs .history-tab.active");
      const row = document.querySelector(".saved-row");
      const item = row?.querySelector(".saved-item-btn");
      const del = row?.querySelector(".saved-remove-btn");
      const tabsRect = tabsEl?.getBoundingClientRect();
      const tab1Rect = tabs[0]?.getBoundingClientRect();
      const tab2Rect = tabs[1]?.getBoundingClientRect();
      const itemRect = item?.getBoundingClientRect();
      const delRect = del?.getBoundingClientRect();
      const activeStyle = activeTab ? getComputedStyle(activeTab) : null;
      const rowStyle = row ? getComputedStyle(row) : null;
      return {
        readerMedia: readerLink?.media || "",
        tabCount: tabs.length,
        tabsRightGap: tabsRect && tab2Rect ? Math.abs(tabsRect.right - tab2Rect.right) : 999,
        tabsEqualWidth: tab1Rect && tab2Rect ? Math.abs(tab1Rect.width - tab2Rect.width) : 999,
        activeBg: activeStyle?.backgroundColor || "",
        activeColor: activeStyle?.color || "",
        rowDisplay: rowStyle?.display || "",
        sameTop: itemRect && delRect ? Math.abs(itemRect.top - delRect.top) : 999,
        delToRight: itemRect && delRect ? delRect.left >= itemRect.right - 1 : false,
        sameHeight: itemRect && delRect ? Math.abs(itemRect.height - delRect.height) : 999
      };
    });

    t.expect(layout.readerMedia).toBe("not all");
    t.expect(layout.tabCount).toBe(2);
    t.expect(layout.tabsRightGap).toBeLessThan(4);
    t.expect(layout.tabsEqualWidth).toBeLessThan(4);
    t.expect(layout.activeBg !== layout.activeColor).toBe(true);
    t.expect(layout.rowDisplay).toBe("flex");
    t.expect(layout.sameTop).toBeLessThan(4);
    t.expect(layout.delToRight).toBe(true);
    t.expect(layout.sameHeight).toBeLessThan(4);
    t.expect(page.errors).toEqual([]);
  });
});
