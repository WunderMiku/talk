/**
 * Browser side of the harness.
 *
 * Every suite gets the static site and the scripted model on ONE origin, so the
 * page can talk to `__mock` without CORS or the `upgrade-insecure-requests`
 * rewrite. Service workers are blocked: tests must never fight a cached shell.
 */

import { startServer } from "./server.mjs";

const VIEWPORT = { width: 390, height: 844 };

/** Settings blob the app reads at boot; baseUrl points at the mock endpoint. */
export function modelSettings(origin, overrides = {}) {
  const baseUrl = `${origin}/__mock`;
  return {
    provider: "custom",
    protocol: "openai",
    baseUrl,
    model: "mock-model",
    apiKey: "test-key",
    remember: true,
    detailLevel: "standard",
    profiles: [
      {
        id: "mock",
        name: "Mock",
        provider: "custom",
        protocol: "openai",
        baseUrl,
        model: "mock-model",
        apiKey: "test-key",
      },
    ],
    activeProfileId: "mock",
    ...overrides,
  };
}

export async function startEnv({ headless = true } = {}) {
  const server = await startServer();
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    headless,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const contexts = new Set();

  /**
   * Opens a fresh page. Pass `config: null` for the offline/no-key scenario,
   * or a settings object to override parts of the default mock config.
   */
  async function newPage({ config = true, theme = "paper", viewport = VIEWPORT, reducedMotion = "reduce" } = {}) {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      serviceWorkers: "block",
      reducedMotion,
    });
    contexts.add(context);
    if (config) {
      const settings = config === true ? modelSettings(server.origin) : modelSettings(server.origin, config);
      await context.addInitScript(
        ([cfg, th]) => {
          if (!/^https?:$/i.test(location.protocol)) return;
          localStorage.setItem("talk.model.v1", JSON.stringify(cfg));
          localStorage.setItem("talk.theme.v1", th);
        },
        [settings, theme]
      );
    } else if (theme) {
      await context.addInitScript((th) => {
        if (!/^https?:$/i.test(location.protocol)) return;
        localStorage.setItem("talk.theme.v1", th);
      }, theme);
    }

    const page = await context.newPage();
    context.on("close", () => contexts.delete(context));
    page.on("close", () => {
      if (contexts.has(context)) context.close().catch(() => {});
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error?.message || error)));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      // View transitions can abort when a route changes mid-animation.
      if (/Transition was skipped|ViewTransition/.test(text)) return;
      errors.push(text);
    });

    page.errors = errors;

    /** Navigate and wait for the app shell to mount a route (retries on transient Chromium ERR_ABORTED). */
    page.open = async (hash = "/") => {
      const targetUrl = `${server.origin}${hash}`;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          if (attempt > 0) await page.goto("about:blank").catch(() => {});
          errors.length = 0;
          await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
          await page.waitForSelector(".screen[data-page]", { timeout: attempt === 0 ? 4_000 : 10_000 });
          return page;
        } catch (err) {
          if (attempt === 2) throw err;
        }
      }
      return page;
    };

    const rawReload = page.reload.bind(page);
    page.reload = async (options = {}) => {
      const url = page.url();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const res = attempt === 0
            ? await rawReload(options)
            : await (async () => {
                await page.goto("about:blank").catch(() => {});
                errors.length = 0;
                return page.goto(url, { waitUntil: options.waitUntil || "domcontentloaded" });
              })();
          await page.waitForSelector(".screen[data-page]", { timeout: attempt === 0 ? 4_000 : 10_000 });
          return res;
        } catch (err) {
          if (attempt === 2) throw err;
        }
      }
      return null;
    };

    /** Wait until a specific route has painted. */
    page.waitForPage = (name, options = {}) =>
      page.waitForFunction(
        (route) => document.querySelector(".screen")?.dataset.page === route,
        name,
        { timeout: options.timeout ?? 10_000 }
      );

    return page;
  }

  async function closeContexts() {
    for (const context of [...contexts]) {
      contexts.delete(context);
      await context.close().catch(() => {});
    }
  }

  async function close() {
    await closeContexts();
    await browser.close().catch(() => {});
    await server.stop().catch(() => {});
  }

  return { server, browser, origin: server.origin, newPage, closeContexts, close };
}
