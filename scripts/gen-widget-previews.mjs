#!/usr/bin/env node
/**
 * Generates crisp editorial preview thumbnails for the 4 Android home screen widgets:
 *   icons/android/widgets/preview_daily_2x2.png
 *   icons/android/widgets/preview_daily_4x2.png
 *   icons/android/widgets/preview_wordbook_2x2.png
 *   icons/android/widgets/preview_wordbook_4x2.png
 *
 * Rendered at true dp proportions (3x scale, transparent outer corners) so
 * Android / ColorOS / HyperOS widget pickers show faithful high-DPI cards.
 */
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "icons/android/widgets");

const serifFontB64 = (await readFile(path.join(ROOT, "fonts/newsreader-latin-opsz-normal.woff2"))).toString("base64");

function baseCss() {
  return `
    @font-face {
      font-family: "TalkSerif";
      src: url("data:font/woff2;base64,${serifFontB64}") format("woff2");
      font-weight: 200 800;
      font-style: normal;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: transparent;
      -webkit-font-smoothing: antialiased;
      font-family: -apple-system, BlinkMacSystemFont, "Noto Sans CJK SC", "PingFang SC", sans-serif;
    }
    .card {
      width: 100%;
      height: 100%;
      border-radius: 24px;
      background: #f5f2ea;
      border: 1px solid #e2ddd0;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      color: #171813;
      overflow: hidden;
    }
    .top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .kicker {
      font-size: 12px;
      font-weight: 700;
      color: #4e6800;
      letter-spacing: 0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: #7c7d73;
      flex-shrink: 0;
    }
    .hero {
      display: flex;
      flex-direction: column;
      justify-content: center;
      flex: 1;
      min-height: 0;
      padding: 4px 0;
    }
    .word {
      font-family: "TalkSerif", Georgia, serif;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.06;
      color: #171813;
    }
    .word--wide { font-size: 33px; }
    .word--compact { font-size: 24px; }
    .ipa {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #7c7d73;
      margin-top: 5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ipa--compact { font-size: 10.5px; margin-top: 4px; }
    .meaning {
      font-size: 15px;
      line-height: 1.3;
      color: #42433b;
      margin-top: 7px;
      font-weight: 450;
    }
    .meaning--compact { font-size: 13px; margin-top: 6px; line-height: 1.28; }
    .foot {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: #7c7d73;
      padding-top: 4px;
    }
    .peek {
      border-top: 1px solid #e2ddd0;
      padding-top: 7px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      opacity: 0.58;
    }
    .peek-word {
      font-family: "TalkSerif", Georgia, serif;
      font-weight: 600;
      font-size: 13px;
      color: #171813;
    }
    .peek-mean {
      font-size: 11px;
      color: #7c7d73;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;
}

const CARDS = [
  {
    file: "preview_daily_2x2.png",
    width: 180,
    height: 180,
    body: `
      <div class="card" style="padding: 15px 17px;">
        <div class="top">
          <span class="kicker">今日一词</span>
          <span class="meta">12.14</span>
        </div>
        <div class="hero">
          <div class="word word--compact">serendipity</div>
          <div class="ipa ipa--compact">/ˌser.ənˈdɪp.ə.ti/</div>
          <div class="meaning meaning--compact">意外发现美好事物的运气</div>
        </div>
      </div>`
  },
  {
    file: "preview_daily_4x2.png",
    width: 344,
    height: 168,
    body: `
      <div class="card">
        <div class="top">
          <span class="kicker">今日一词</span>
          <span class="meta">12.14</span>
        </div>
        <div class="hero">
          <div class="word word--wide">serendipity</div>
          <div class="ipa">/ˌser.ənˈdɪp.ə.ti/ · n.</div>
          <div class="meaning">意外发现美好事物的运气</div>
        </div>
        <div class="foot">词册 42 · 缓存 128 · 句本 9 · 精读 3</div>
      </div>`
  },
  {
    file: "preview_wordbook_2x2.png",
    width: 180,
    height: 180,
    body: `
      <div class="card" style="padding: 15px 17px;">
        <div class="top">
          <span class="kicker">密集书库 ▾</span>
          <span class="meta">01</span>
        </div>
        <div class="hero">
          <div class="word word--compact">luminous</div>
          <div class="ipa ipa--compact">/ˈluː.mɪ.nəs/ · adj.</div>
          <div class="meaning meaning--compact">发光的；明晰动人的</div>
        </div>
        <div class="peek">
          <span class="peek-word">solace</span>
          <span class="peek-mean">慰藉 · 宽慰</span>
        </div>
      </div>`
  },
  {
    file: "preview_wordbook_4x2.png",
    width: 344,
    height: 168,
    body: `
      <div class="card">
        <div class="top">
          <span class="kicker">密集书库 ▾</span>
          <span class="meta">01 / 24</span>
        </div>
        <div class="hero">
          <div class="word word--wide">ephemeral</div>
          <div class="ipa">/ɪˈfem.ər.əl/ · adj.</div>
          <div class="meaning">转瞬即逝的；短暂而珍贵的</div>
        </div>
        <div class="peek">
          <span class="peek-word">resilient</span>
          <span class="peek-mean">有韧性的；能迅速复原的</span>
        </div>
      </div>`
  }
];

await mkdir(OUT_DIR, { recursive: true });
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

try {
  for (const card of CARDS) {
    const page = await browser.newPage({
      viewport: { width: card.width, height: card.height },
      deviceScaleFactor: 3
    });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${baseCss()}</style></head><body>${card.body}</body></html>`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: path.join(OUT_DIR, card.file),
      omitBackground: true
    });
    await page.close();
    console.log(`Generated ${card.file}`);
  }
} finally {
  await browser.close();
}
