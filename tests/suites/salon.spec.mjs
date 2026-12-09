import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

const DECK_A = {
  title: "晨雾中的旧电车",
  subtitle: "玻璃窗起雾，铁轨在冷空气里轻响。",
  scene: "清晨六点的终点站，票夹里还留着昨夜的折痕。",
  words: [
    { word: "serene", pos: "adj.", gloss: "宁静的", why: "晨雾把整条街按了静音键。" },
    { word: "wistful", pos: "adj.", gloss: "惆怅的", why: "回头看空荡站台时的余味。" },
    { word: "lantern", pos: "n.", gloss: "灯笼；提灯", why: "车头那一点暖黄的光。" },
    { word: "rattle", pos: "v.", gloss: "嘎吱作响", why: "旧窗框随轨道轻微颤动。" },
    { word: "mist", pos: "n.", gloss: "薄雾", why: "让远处的街灯边缘发虚。" }
  ]
};

const DECK_B = {
  title: "暴雨后的屋顶花园",
  subtitle: "积水映着晚霞，泥土气味刚刚散开。",
  scene: "雷声退到城市另一端，栏杆上还挂着成串雨滴。",
  words: [
    { word: "candor", pos: "n.", gloss: "坦率", why: "雨停之后人总更容易说出真话。" },
    { word: "reverie", pos: "n.", gloss: "遐想", why: "盯着积水倒影出神的几分钟。" },
    { word: "petrichor", pos: "n.", gloss: "雨后泥土清香", why: "一阵急雨过后的标志气味。" },
    { word: "trellis", pos: "n.", gloss: "花架；棚架", why: "攀援植物被雨水压弯的木格。" },
    { word: "breeze", pos: "n.", gloss: "微风", why: "吹散闷热的一口凉气。" }
  ]
};

suite("home · theme salon wordbook linkage, daily edition & manual-only cycling", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
  });

  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("daily auto-print links wordbook words, deduplicates on manual print, omits redundant tags, and only switches manually", async (state, t) => {
    state.env.server.mock.queue({ task: "theme" }, [
      { content: DECK_A },
      { content: DECK_B }
    ]);

    const page = await state.env.newPage();
    await page.addInitScript(() => {
      window.__talkTestDailySalon = true;
      if (!localStorage.getItem("talk.wordbooks.v1")) {
        localStorage.setItem("talk.wordbooks.v1", JSON.stringify({
          version: 1,
          activeBookId: "mood-custom",
          books: [
            { id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "lantern" }, { term: "take off" }] },
            { id: "mood-custom", name: "情绪与心境", system: false, items: [{ term: "serene" }, { term: "wistful" }, { term: "candor" }, { term: "reverie" }] }
          ]
        }));
      }
    });

    await page.open("/");

    // 1. Daily auto-print triggers once on first visit of the day and renders Daily + Wordbook badges.
    await page.waitForFunction(
      () => document.querySelector("#theme-salon .poster-title")?.textContent?.trim() === "晨雾中的旧电车",
      null,
      { timeout: 10_000 }
    );
    t.expect(state.env.server.mock.requestsOf("theme").length).toBe(1);

    const parseReqUser = (req) => {
      const msg = req?.body?.messages?.filter((m) => m.role === "user").at(-1)?.content || "{}";
      return JSON.parse(msg);
    };
    const firstPayload = parseReqUser(state.env.server.mock.requestsOf("theme")[0]);
    t.expect(Array.isArray(firstPayload.wordbookCandidates)).toBe(true);
    t.expect(firstPayload.wordbookCandidates.includes("serene")).toBe(true);
    t.expect(firstPayload.wordbookCandidates.includes("take off")).toBe(false);
    t.expect(firstPayload.bookHint).toBe("情绪与心境");
    t.expect(Boolean(firstPayload.editionDate)).toBe(true);

    const firstUi = await page.evaluate(() => ({
      dailyPill: document.querySelectorAll("#theme-salon .poster-daily-pill").length,
      wbPill: document.querySelectorAll("#theme-salon .poster-wb-pill").length,
      wbTags: document.querySelectorAll("#theme-salon .poster-wb-tag").length,
      dailyTop: document.querySelectorAll(".daily .daily-top").length,
      dailyBadge: document.querySelectorAll(".daily .daily-badge").length,
      dailyWord: document.querySelector(".daily .daily-word")?.textContent?.trim() || ""
    }));
    t.expect(firstUi.dailyPill).toBe(0);
    t.expect(firstUi.wbPill).toBe(0);
    t.expect(firstUi.wbTags).toBe(0);
    t.expect(firstUi.dailyTop).toBe(0);
    t.expect(firstUi.dailyBadge).toBe(0);
    t.expect(firstUi.dailyWord.length).toBeGreaterThan(0);

    // 2. Reloading the same day does NOT trigger another automatic daily print.
    await page.reload();
    await page.waitForSelector("#theme-salon .poster-title");
    await page.waitForTimeout(1600);
    t.expect(state.env.server.mock.requestsOf("theme").length).toBe(1);

    // 3. User keeps the right to manually click "再印一版", which deduplicates already-used words.
    await page.click('#theme-salon [data-action="theme-generate"]');
    await page.waitForFunction(
      () => document.querySelector("#theme-salon .poster-title")?.textContent?.trim() === "暴雨后的屋顶花园",
      null,
      { timeout: 10_000 }
    );
    t.expect(state.env.server.mock.requestsOf("theme").length).toBe(2);

    const secondPayload = parseReqUser(state.env.server.mock.requestsOf("theme")[1]);
    t.expect(secondPayload.exclude.includes("晨雾中的旧电车")).toBe(true);
    t.expect(secondPayload.avoidWords.includes("serene")).toBe(true);
    t.expect(secondPayload.avoidWords.includes("lantern")).toBe(true);
    t.expect(secondPayload.wordbookCandidates.includes("serene")).toBe(false);
    t.expect(secondPayload.wordbookCandidates.includes("candor")).toBe(true);
    t.expect(secondPayload.wordbookCandidates.includes("reverie")).toBe(true);

    // 4. Leaving Home (clicking a word or switching tabs) and returning MUST keep the same Salon edition.
    const titleBeforeLeave = await page.locator("#theme-salon .poster-title").innerText();
    t.expect(titleBeforeLeave.trim()).toBe("暴雨后的屋顶花园");

    await page.locator("#theme-salon .poster-lead").click();
    await page.waitForPage("word");
    await page.click('[data-action="back"]');
    await page.waitForPage("home");
    t.expect((await page.locator("#theme-salon .poster-title").innerText()).trim()).toBe("暴雨后的屋顶花园");

    await page.click('[data-action="module"][data-module="translator"]');
    await page.waitForPage("translator");
    await page.click('[data-action="module"][data-module="dictionary"]');
    await page.waitForPage("home");
    t.expect((await page.locator("#theme-salon .poster-title").innerText()).trim()).toBe("暴雨后的屋顶花园");

    // 5. Only manual cycling switches editions.
    await page.click('#theme-salon [data-action="theme-cycle"][data-delta="1"]');
    t.expect((await page.locator("#theme-salon .poster-title").innerText()).trim()).toBe("晨雾中的旧电车");
    t.expect(page.errors).toEqual([]);
  });
});
