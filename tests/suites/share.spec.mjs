import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

suite("share · composed page image", { timeout: 60_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
    state.env.server.mock.setFallback("word", { fixture: "word-take" });
  });
  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("composes a 1080 wide image from the current page", async (state, t) => {
    const page = await state.env.newPage({ theme: "retro-stub" });
    await page.open("/");
    await page.fill("#search-input", "take");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");
    await page.click("[data-action=share-page]");
    await page.locator(".share-card-img").waitFor();
    const size = await page.evaluate(() => {
      const img = document.querySelector(".share-card-img");
      return [img.naturalWidth, img.naturalHeight, img.src.startsWith("data:image/png")];
    });
    t.expect(size[0]).toBe(1080);
    t.expect(size[1]).toBeGreaterThan(800);
    t.expect(size[2]).toBe(true);
    const href = await page.locator(".share-actions a").getAttribute("href");
    t.expect(href?.startsWith("data:image/png")).toBe(true);

    // Web share-save (Blob download) and Web Share API (File) both work cleanly.
    const webResult = await page.evaluate(async () => {
      const shared = [];
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: (data) => Array.isArray(data?.files) && data.files.length === 1
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data) => {
          shared.push({
            name: data?.files?.[0]?.name,
            type: data?.files?.[0]?.type,
            size: data?.files?.[0]?.size
          });
        }
      });
      let createdBlobUrl = "";
      const origCreate = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        createdBlobUrl = origCreate.call(URL, blob);
        return createdBlobUrl;
      };
      document.querySelector('[data-action="share-save"]').click();
      document.querySelector('[data-action="share-native"]').click();
      await new Promise((r) => setTimeout(r, 30));
      URL.createObjectURL = origCreate;
      return { createdBlobUrl, shared };
    });
    t.expect(webResult.createdBlobUrl.startsWith("blob:")).toBe(true);
    t.expect(webResult.shared.length).toBe(1);
    t.expect(webResult.shared[0].name).toBe("talk-take.png");
    t.expect(webResult.shared[0].type).toBe("image/png");
    t.expect(webResult.shared[0].size).toBeGreaterThan(1000);

    // Native Android TalkFileBridge routes both Save Image and System Share cleanly.
    const nativeCalls = await page.evaluate(() => {
      const calls = [];
      window.TALK_NATIVE_FILE = {
        isAvailable: () => true,
        isBinaryAvailable: () => true,
        exportBase64File(name, dataUrl, mime, alsoShare) {
          calls.push({ name, len: String(dataUrl || "").length, mime, alsoShare: Boolean(alsoShare) });
          return `Pictures/talk/${name}`;
        }
      };
      document.querySelector('[data-action="share-save"]').click();
      const toastText = document.querySelector(".toast")?.textContent || "";
      document.querySelector('[data-action="share-native"]').click();
      return { calls, toastText };
    });
    t.expect(nativeCalls.calls.length).toBe(2);
    t.expect(nativeCalls.calls[0].alsoShare).toBe(false);
    t.expect(nativeCalls.calls[0].mime).toBe("image/png");
    t.expect(nativeCalls.calls[0].len).toBeGreaterThan(1000);
    t.expect(nativeCalls.toastText).toContain("图片已保存到相册");
    t.expect(nativeCalls.calls[1].alsoShare).toBe(true);
    t.expect(nativeCalls.calls[1].mime).toBe("image/png");
    t.expect(page.errors).toEqual([]);
  });
});
