import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

suite("dictionary · sense group", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
  });

  s.beforeEach((state) => state.env.server.mock.reset());
  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("recognises a phrasal verb and renders every section", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");

    t.expect(await page.textContent(".chunk-title")).toBe("take off");
    t.expect(await page.locator(".sense-card").count()).toBe(2);
    t.expect(await page.locator(".keyeye").count()).toBe(2);
    t.expect(await page.locator(".chunk-example").count()).toBe(2);
    t.expect(await page.locator(".sense-card .sense-zh").first().innerText()).toMatch("起飞");
    t.expect(page.errors).toEqual([]);
  });

  s.test("keeps the chunk in cache on the next visit", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    t.expect(state.env.server.mock.requestsOf("chunk").length).toBe(1);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForPage("chunk");
    t.expect(state.env.server.mock.requestsOf("chunk").length).toBe(1);
  });

  s.test("opening a cached chunk from Cache Manager renders chunk view with working regenerate and delete", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    t.expect(state.env.server.mock.requestsOf("chunk").length).toBe(1);

    // Go home, open Settings -> Data -> Cache Manager, verify chunk label & click it.
    await page.click('[data-action="back"]');
    await page.waitForSelector("#search-input");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="data"]');
    await page.click('[data-action="open-cache"]');
    await page.waitForSelector("#cache-dashboard .cache-word-item");

    const itemInfo = await page.evaluate(() => {
      const btn = document.querySelector("#cache-dashboard .cache-word-item");
      return {
        text: btn?.querySelector("strong")?.textContent?.trim() || "",
        sub: btn?.querySelector("small")?.textContent?.trim() || "",
        action: btn?.dataset.action || "",
        type: btn?.dataset.type || ""
      };
    });
    t.expect(itemInfo.text).toBe("take off");
    t.expect(itemInfo.sub).toContain("意群");
    t.expect(itemInfo.action).toBe("lookup");
    t.expect(itemInfo.type).toBe("chunk");

    // Clicking the cached chunk must open the real chunk page (not a broken word page) without hitting the network.
    await page.click("#cache-dashboard .cache-word-item");
    await page.waitForPage("chunk");
    t.expect(await page.textContent(".chunk-title")).toBe("take off");
    t.expect(state.env.server.mock.requestsOf("chunk").length).toBe(1);

    // Regenerate triggers a fresh chunk model call.
    await Promise.all([
      page.waitForResponse((res) => res.url().includes("/__mock/")),
      page.click('[data-action="regenerate-chunk"]')
    ]);
    await page.waitForPage("chunk");
    t.expect(state.env.server.mock.requestsOf("chunk").length).toBe(2);

    // Delete cache removes the chunk record and navigates back cleanly.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForPage("chunk");
    await page.click('[data-action="delete-chunk-cache"]');
    await page.waitForSelector("#search-input");
    t.expect(page.errors).toEqual([]);
  });
});
