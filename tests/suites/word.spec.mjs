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
});
