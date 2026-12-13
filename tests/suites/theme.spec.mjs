import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

suite("themes · retro-stub chunk page", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("translator", { fixture: "translator-min" });
    state.env.server.mock.setFallback("*", {
      content: "尝试这些夜读表达：\n\n| 表达 | 语气 |\n| --- | --- |\n| [[winding down]] | 放松 |\n\n> \"Winding down with a warm cup of tea.\""
    });
  });

  s.beforeEach((state) => state.env.server.mock.reset());
  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("applies the theme tokens and squares every card", async (state, t) => {
    const page = await state.env.newPage({ theme: "retro-stub" });
    await page.open("/");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");

    t.expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("retro-stub");
    const radius = await page.evaluate(() => getComputedStyle(document.querySelector(".sense-card")).borderRadius);
    t.expect(radius).toBe("0px");
    t.expect(await page.locator(".chunk-title").innerText()).toBe("take off");
  });

  s.test("nocturne dark mode splits light/dark themes, restores daytime theme, and has zero bright light/neon leaks across all workspaces", async (state, t) => {
    const page = await state.env.newPage({ theme: "folio-press" });
    await page.open("/");

    // 1. Open Settings -> Appearance: verify separated Light/Dark groups and switch to 深夜 (Nocturne).
    await page.click('[data-action="settings"]');
    await page.waitForSelector('.settings-tab[data-tab="appearance"]');
    await page.click('.settings-tab[data-tab="appearance"]');
    await page.waitForSelector('[data-action="color-scheme"][data-scheme="dark"]');

    t.expect(await page.locator('[data-action="theme"][data-theme-mode="light"]').count()).toBe(8);
    t.expect(await page.locator('[data-action="theme"][data-theme-mode="dark"]').count()).toBe(1);

    await page.click('[data-action="color-scheme"][data-scheme="dark"]');
    await page.waitForTimeout(180);
    t.expect(await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      scheme: document.documentElement.dataset.colorScheme,
      meta: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content")
    }))).toEqual({ theme: "nocturne", scheme: "dark", meta: "dark" });

    // Helper: check that every targeted visible element has dark background luminance (no bright white/cream/neon leak).
    const auditDarkSurfaces = async (label, selectors) => {
      const leaks = await page.evaluate((sels) => {
        const out = [];
        const parseRgb = (s) => {
          const m = String(s || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
          if (!m) return null;
          const a = m[4] === undefined ? 1 : Number(m[4]);
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
        };
        for (const sel of sels) {
          for (const el of document.querySelectorAll(sel)) {
            const rect = el.getBoundingClientRect();
            if (rect.width < 12 || rect.height < 12) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
            const rgb = parseRgb(cs.backgroundColor);
            if (!rgb || rgb.a < 0.25) continue;
            const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b);
            if (lum > 145) {
              out.push(`${sel} bg=${cs.backgroundColor} lum=${Math.round(lum)}`);
            }
            if (cs.backgroundImage && cs.backgroundImage.includes("217, 255, 107")) {
              out.push(`${sel} neon-lime=${cs.backgroundImage.slice(0, 60)}`);
            }
          }
        }
        return out;
      }, selectors);
      t.expect(leaks).toEqual([]);
      if (leaks.length) throw new Error(`${label} dark leaks: ${leaks.join("; ")}`);
    };

    // Audit Settings sheet in Nocturne
    await auditDarkSurfaces("settings", [".sheet", ".settings-card", ".theme-card", ".level-chip"]);
    await page.click(".sheet-close");
    await page.waitForTimeout(150);

    // 2. Audit Home
    await auditDarkSurfaces("home", [".screen", ".topbar", ".search-card", ".daily", ".mood-card", ".poster-card"]);

    // 3. Audit Word page (senses, relations, examples, memory)
    await page.goto(state.env.origin + "/#/word/serendipity", { waitUntil: "networkidle" });
    await page.waitForSelector(".word-title");
    await auditDarkSurfaces("word", [".screen", ".meaning-card", ".family-card", ".relation-card", ".example-card", ".memory-card"]);

    // 4. Audit Translator (all 5 tone chips & result cards)
    await page.goto(state.env.origin + "/#/translate", { waitUntil: "networkidle" });
    await page.waitForSelector("#translator-input");
    await page.fill("#translator-input", "夜深了早点休息");
    await page.click('#translator-form button[type="submit"]');
    await page.waitForSelector(".translation-card", { timeout: 6000 });
    await auditDarkSurfaces("translator", [".translator-form", ".translator-style-chip", ".translation-card"]);

    // 5. Audit Reverse Search (user bubble, table card, composer)
    await page.goto(state.env.origin + "/", { waitUntil: "networkidle" });
    await page.fill("#search-input", "睡前放松怎么说");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".reverse-markdown", { timeout: 6000 });
    await auditDarkSurfaces("reverse", [".reverse-page", ".reverse-user", ".reverse-table-card", ".reverse-composer-box"]);

    // 6. Audit Intensive Reader built-in booklet & lookup dock
    await page.goto(state.env.origin + "/#/reader", { waitUntil: "networkidle" });
    await page.waitForSelector('[data-reader-action="load-sample"]', { timeout: 6000 });
    await page.click('[data-reader-action="load-sample"]');
    await page.waitForSelector(".pdf-sheet--text", { timeout: 6000 });
    await auditDarkSurfaces("reader", [".reader-workspace", ".pdf-sheet", ".reader-toolbar"]);

    // 7. Audit History & Wordbooks drawer
    await page.goto(state.env.origin + "/", { waitUntil: "networkidle" });
    await page.click('[data-action="history"]');
    await page.waitForSelector(".history-tabs");
    await auditDarkSurfaces("history", [".sheet", ".history-tab", ".wb-sub-pill", ".history-item"]);
    await page.click(".sheet-close");
    await page.waitForTimeout(150);

    // 8. Switch back to 浅色 -> cleanly restores previously chosen daytime theme (folio-press), NOT paper!
    await page.click('[data-action="settings"]');
    await page.waitForSelector('.settings-tab[data-tab="appearance"]');
    await page.click('.settings-tab[data-tab="appearance"]');
    await page.click('[data-action="color-scheme"][data-scheme="light"]');
    await page.waitForTimeout(160);
    t.expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("folio-press");
    t.expect(await page.evaluate(() => document.documentElement.dataset.colorScheme)).toBe("light");

    // 9. Nocturne dark surfaces: verify .origin-card, .rel-chip, and .key-card.open are dark (no white-on-white leak).
    await page.click('[data-action="color-scheme"][data-scheme="dark"]');
    await page.waitForTimeout(140);
    await page.click(".sheet-close");
    await page.waitForTimeout(320);
    await page.fill("#search-input", "serendipity");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".word-title");
    await auditDarkSurfaces("word-detail", [".origin-card", ".origin-root", ".rel-chip"]);
    state.env.server.mock.on("sentence", {
      content: JSON.stringify({
        text: "We are all ephemeral guests on a planet that will outlast us.",
        translation: "我们都只是这颗星球上转瞬即逝的过客。",
        tone: "克制",
        syntax: "主句 + 定语从句",
        summary: "短暂与存续。",
        segments: [{ text: "We are all ephemeral guests", role: "theme", gloss: "我们是短暂过客" }],
        contrast: { label: "最小内核", text: "We are guests.", zh: "我们是过客。" },
        keyWords: [{
          word: "ephemeral",
          pos: "adj.",
          meaningZh: "短暂的",
          synonyms: [{ word: "fleeting", gloss: "短暂的" }]
        }]
      })
    });
    await page.click('[data-action="back"]');
    await page.waitForSelector('.home-recent [data-type="sentence"]');
    await page.click('.home-recent [data-type="sentence"]');
    await page.waitForSelector(".sentence-page .key-card");
    const hasOpenKey = await page.locator(".sentence-page .key-card.open").count();
    if (!hasOpenKey) await page.locator(".sentence-page .key-card").first().click();
    await page.waitForSelector(".sentence-page .key-card.open");
    await auditDarkSurfaces("sentence-key", [".sentence-page .key-card.open", ".sentence-page .mini-rel"]);
  });
});
