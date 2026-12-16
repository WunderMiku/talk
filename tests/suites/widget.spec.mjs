import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";
import {
  buildWidgetSnapshot,
  normalizeDailyNotifyTime,
  resolveWidgetTheme
} from "../../js/features/widget-snapshot.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

function countChar(str, ch) {
  let n = 0;
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === ch) n += 1;
  }
  return n;
}

suite("widget · Android widgets, morning push & snapshot builder", { timeout: 60_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("themes", { fixture: "theme-min" });
  });

  s.afterAll(async (state) => {
    if (state.env) await state.env.close();
  });

  s.test("normalizeDailyNotifyTime and buildWidgetSnapshot produce 14-day schedules, quotes, books & themes (unit)", async (_state, t) => {
    t.expect(normalizeDailyNotifyTime("7:5")).toBe("07:05");
    t.expect(normalizeDailyNotifyTime("07:30")).toBe("07:30");
    t.expect(normalizeDailyNotifyTime("23:59")).toBe("23:59");
    t.expect(normalizeDailyNotifyTime("25:90")).toBe("08:00");
    t.expect(normalizeDailyNotifyTime("invalid")).toBe("08:00");

    t.expect(resolveWidgetTheme("nocturne").isDark).toBe(true);
    t.expect(resolveWidgetTheme("nocturne").bg).toBe("#1c1e1c");
    t.expect(Boolean(resolveWidgetTheme("nocturne").inkSoft)).toBe(true);
    t.expect(resolveWidgetTheme("paper").isDark).toBe(false);
    t.expect(Boolean(resolveWidgetTheme("paper").inkSoft)).toBe(true);
    t.expect(resolveWidgetTheme("unknown-theme").id).toBe("paper");

    const snap = buildWidgetSnapshot({
      date: new Date(2026, 2, 10),
      lang: "zh",
      themeId: "folio-press",
      wordbooks: [
        {
          id: "dense-stacks",
          name: "密集书库",
          items: [
            { term: "word:serendipity" },
            { term: "chunk:take%20off" },
            { term: "ugly" }
          ]
        },
        {
          id: "sentence-vault",
          name: "句本",
          items: [
            { term: "sentence:Attention is the quiet craft of noticing what others hurry past." }
          ]
        }
      ],
      cachedWords: [
        { word: "serendipity", data: { word: "serendipity", phonetic: "/ˌser.ənˈdɪp.ə.ti/", pos: "n.", translation: "意外之喜" } }
      ],
      cachedSentences: [
        { data: { text: "Attention is the quiet craft of noticing what others hurry past.", translation: "专注是一门安静的手艺。" } }
      ],
      lookupChunk: (phrase) => (phrase === "take off" ? { chunk: "take off", phonetic: "/teɪk ɒf/", translation: "起飞；脱下" } : null),
      builtinWords: {
        ephemeral: { word: "ephemeral", phonetic: "/ɪˈfem.ər.əl/", pos: "adj.", translation: "短暂的", examples: [{ en: "Twilight is ephemeral.", zh: "暮色短暂。" }] }
      },
      builtinDailyKeys: ["ephemeral"],
      readerDocCount: 4,
      boundBookId: "dense-stacks"
    });

    t.expect(snap.theme.id).toBe("folio-press");
    t.expect(snap.dailySchedule.length).toBe(14);
    t.expect(snap.dailySchedule.every((d) => d.word.toLowerCase() !== "ugly")).toBe(true);
    t.expect(snap.quotes.length).toBeGreaterThan(0);
    t.expect(snap.quotes[0].source).toBe("vault");
    t.expect(snap.quotes[0].query).toBe("Attention is the quiet craft of noticing what others hurry past.");
    t.expect(snap.quotes[0].zh).toBe("专注是一门安静的手艺。");
    t.expect(snap.books.length).toBe(1);
    t.expect(snap.books[0].id).toBe("dense-stacks");
    t.expect(snap.books[0].items[0].term).toBe("serendipity");
    t.expect(snap.books[0].items[1]).toEqual({
      term: "take off",
      kind: "chunk",
      phonetic: "/teɪk ɒf/",
      pos: "",
      meaning: "起飞；脱下",
      example: ""
    });
    t.expect(snap.stats).toEqual({
      savedWords: 3,
      cachedWords: 1,
      savedSentences: 1,
      readerDocs: 4,
      booksCount: 1
    });

    const pureSnap = buildWidgetSnapshot({
      lang: "pure-en",
      builtinWords: {
        serendipity: { word: "serendipity", shortEn: "happy chance discovery", translation: "意外之喜" }
      },
      builtinDailyKeys: ["serendipity"],
      builtinSentences: [{ id: "s1", text: "Read slowly enough to hear a word.", translation: "慢下来读。" }]
    });
    t.expect(pureSnap.quotes[0].zh).toBe("");
    t.expect(pureSnap.books[0].name).toBe("Featured Deck");
  });

  s.test("setup-android-native generates valid idempotent widgets, config activity, alarms & MainActivity bridge (unit)", async (_state, t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "talk-android-widget-"));
    try {
      const pkgDir = path.join(tmpRoot, "app/src/main/java/app/wundermiku/talk");
      const valuesDir = path.join(tmpRoot, "app/src/main/res/values");
      const assetsDir = path.join(tmpRoot, "app/src/main/assets");
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.mkdirSync(valuesDir, { recursive: true });
      fs.mkdirSync(assetsDir, { recursive: true });

      fs.writeFileSync(
        path.join(tmpRoot, "app/src/main/AndroidManifest.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
        "utf8"
      );
      fs.writeFileSync(path.join(pkgDir, "MainActivity.java"), "package app.wundermiku.talk;\npublic class MainActivity {}\n", "utf8");
      fs.writeFileSync(path.join(tmpRoot, "app/build.gradle"), 'android { defaultConfig { applicationId "app.wundermiku.talk" versionCode 1 versionName "1.0" } }\n', "utf8");
      fs.writeFileSync(path.join(valuesDir, "strings.xml"), "<resources><string name=\"app_name\">talk.</string><string name=\"custom_url_scheme\">app.wundermiku.talk</string></resources>\n", "utf8");
      fs.writeFileSync(path.join(assetsDir, "capacitor.config.json"), '{"appId":"app.wundermiku.talk","appName":"talk."}\n', "utf8");

      const setupScript = path.join(ROOT, "scripts/setup-android-native.mjs");
      const env = { ...process.env, TALK_ANDROID_DIR: tmpRoot };
      const envDisabled = { ...process.env, TALK_ANDROID_DIR: tmpRoot, TALK_ENABLE_WIDGETS: "0" };
      const envEnabled = { ...process.env, TALK_ANDROID_DIR: tmpRoot, TALK_ENABLE_WIDGETS: "1" };

      // 1. Default (disabled) build strips home widget providers from AndroidManifest while keeping morning push & native TTS.
      execFileSync(process.execPath, [setupScript], { env: envDisabled, stdio: "pipe" });
      const manifestDisabled = fs.readFileSync(path.join(tmpRoot, "app/src/main/AndroidManifest.xml"), "utf8");
      t.expect(manifestDisabled.includes("android.permission.POST_NOTIFICATIONS")).toBe(true);
      t.expect(manifestDisabled.includes("android.permission.RECEIVE_BOOT_COMPLETED")).toBe(true);
      t.expect(manifestDisabled.includes("TalkDailyNotifyReceiver")).toBe(true);
      t.expect(manifestDisabled.includes("android.intent.action.TTS_SERVICE")).toBe(true);
      t.expect(manifestDisabled.includes("TalkDailyWidgetProvider")).toBe(false);
      t.expect(manifestDisabled.includes("TalkWordbookWidgetProvider")).toBe(false);
      t.expect(manifestDisabled.includes("APPWIDGET_CONFIGURE")).toBe(false);

      // 2. Opt-in re-enable (TALK_ENABLE_WIDGETS=1) registers all 4 widgets cleanly and idempotently.
      execFileSync(process.execPath, [setupScript], { env: envEnabled, stdio: "pipe" });
      execFileSync(process.execPath, [setupScript], { env: envEnabled, stdio: "pipe" });

      const manifest = fs.readFileSync(path.join(tmpRoot, "app/src/main/AndroidManifest.xml"), "utf8");
      t.expect(manifest.includes("android.permission.POST_NOTIFICATIONS")).toBe(true);
      t.expect(manifest.includes("android.permission.RECEIVE_BOOT_COMPLETED")).toBe(true);
      t.expect(manifest.includes("SCHEDULE_EXACT_ALARM")).toBe(false);
      t.expect(manifest.match(/TalkDailyCompactWidgetProvider/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkDailyWidgetProvider/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkWordbookCompactWidgetProvider/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkWordbookWidgetProvider/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkWordbookWidgetService/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkWordbookConfigActivity/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkWordbookRouterActivity/g)?.length).toBe(1);
      t.expect(manifest.match(/TalkDailyNotifyReceiver/g)?.length).toBe(1);
      t.expect(manifest.includes("android.permission.BIND_REMOTEVIEWS")).toBe(true);
      t.expect(manifest.includes("android.appwidget.action.APPWIDGET_CONFIGURE")).toBe(true);
      t.expect(manifest.includes("android.intent.action.TTS_SERVICE")).toBe(true);
      // Android PackageParser rejects leading dots in android:taskAffinity; must be "" or full package name.
      t.expect(/android:taskAffinity="\./.test(manifest)).toBe(false);

      // 3. Re-running with widgets disabled strips previously injected widget declarations cleanly.
      execFileSync(process.execPath, [setupScript], { env: envDisabled, stdio: "pipe" });
      const manifestStripped = fs.readFileSync(path.join(tmpRoot, "app/src/main/AndroidManifest.xml"), "utf8");
      t.expect(manifestStripped.includes("TalkDailyWidgetProvider")).toBe(false);
      t.expect(manifestStripped.includes("TalkWordbookWidgetProvider")).toBe(false);
      t.expect(manifestStripped.includes("TalkDailyNotifyReceiver")).toBe(true);

      const javaFiles = [
        "MainActivity.java",
        "TalkWidgetStore.java",
        "TalkDailyWidgetProvider.java",
        "TalkDailyCompactWidgetProvider.java",
        "TalkWordbookWidgetProvider.java",
        "TalkWordbookCompactWidgetProvider.java",
        "TalkWordbookWidgetService.java",
        "TalkWordbookConfigActivity.java",
        "TalkWordbookRouterActivity.java",
        "TalkDailyNotifyScheduler.java",
        "TalkDailyNotifyReceiver.java"
      ];
      for (const file of javaFiles) {
        const src = fs.readFileSync(path.join(pkgDir, file), "utf8");
        t.expect(src.startsWith("package app.wundermiku.talk;")).toBe(true);
        t.expect(src.includes("${")).toBe(false);
        t.expect(src.includes("undefined")).toBe(false);
        t.expect(countChar(src, "{")).toBe(countChar(src, "}"));
        t.expect(countChar(src, "(")).toBe(countChar(src, ")"));
      }
      const mainSrc = fs.readFileSync(path.join(pkgDir, "MainActivity.java"), "utf8");
      t.expect(mainSrc.includes("TalkWidgetBridge")).toBe(true);
      t.expect(mainSrc.includes("setBoundBook")).toBe(true);
      t.expect(mainSrc.includes("TalkNativeTtsBridge")).toBe(true);
      t.expect(mainSrc.includes("android.speech.tts.TextToSpeech")).toBe(true);
      t.expect(mainSrc.includes("ttsExecutor.execute")).toBe(true);
      t.expect(mainSrc.includes("widgetExecutor.execute")).toBe(true);
      t.expect(mainSrc.includes("lastAppliedTtsLocale")).toBe(true);
      t.expect(mainSrc.includes("TalkFileBridge")).toBe(true);
      t.expect(mainSrc.includes("exportTextFile")).toBe(true);
      t.expect(mainSrc.includes("exportBase64File")).toBe(true);
      t.expect(mainSrc.includes("MediaStore.Images.Media")).toBe(true);
      t.expect(mainSrc.includes("Base64.decode")).toBe(true);

      const storeSrc = fs.readFileSync(path.join(pkgDir, "TalkWidgetStore.java"), "utf8");
      t.expect(storeSrc.includes("OPTION_APPWIDGET_SIZES")).toBe(true);
      t.expect(storeSrc.includes("resolveSquareSideDp")).toBe(true);

      const dailyProv = fs.readFileSync(path.join(pkgDir, "TalkDailyWidgetProvider.java"), "utf8");
      t.expect(dailyProv.includes("ACTION_NEXT_ITEM")).toBe(false);
      t.expect(dailyProv.includes("↻")).toBe(false);

      const dailyCompactProv = fs.readFileSync(path.join(pkgDir, "TalkDailyCompactWidgetProvider.java"), "utf8");
      t.expect(dailyCompactProv.includes("resolveSquareSideDp")).toBe(true);
      t.expect(dailyCompactProv.includes("setViewLayoutWidth")).toBe(true);

      const wbProv = fs.readFileSync(path.join(pkgDir, "TalkWordbookWidgetProvider.java"), "utf8");
      t.expect(wbProv.includes("new Intent(context, TalkWordbookRouterActivity.class)")).toBe(true);
      t.expect(wbProv.includes("FLAG_MUTABLE")).toBe(true);
      t.expect(wbProv.includes("setPendingIntentTemplate")).toBe(true);
      t.expect(wbProv.includes("resolveSquareSideDp")).toBe(true);
      t.expect(wbProv.includes("setViewLayoutWidth")).toBe(true);

      const routerSrc = fs.readFileSync(path.join(pkgDir, "TalkWordbookRouterActivity.java"), "utf8");
      t.expect(routerSrc.includes("TalkWordbookConfigActivity.class")).toBe(true);
      t.expect(routerSrc.includes("MainActivity.class")).toBe(true);

      const wbSvc = fs.readFileSync(path.join(pkgDir, "TalkWordbookWidgetService.java"), "utf8");
      t.expect(wbSvc.includes("setViewLayoutHeight")).toBe(true);
      t.expect(wbSvc.includes("repeatCount")).toBe(true);
      t.expect(wbSvc.includes("widget_wb_item_book")).toBe(true);
      t.expect(wbSvc.includes("widget_wb_item_card_bg")).toBe(false);

      const notifySrc = fs.readFileSync(path.join(pkgDir, "TalkDailyNotifyScheduler.java"), "utf8");
      t.expect(notifySrc.includes('body.append("\\n")')).toBe(true);

      t.expect(fs.existsSync(path.join(tmpRoot, "app/src/main/res/drawable/bg_widget_inner_card.xml"))).toBe(false);
      t.expect(fs.existsSync(path.join(tmpRoot, "app/src/main/res/layout/widget_talk_wordbook_loading.xml"))).toBe(true);

      for (const [xmlName, previewName, needsConfig, isWide] of [
        ["talk_daily_compact_widget_info.xml", "preview_daily_2x2", false, false],
        ["talk_daily_widget_info.xml", "preview_daily_4x2", false, true],
        ["talk_wordbook_compact_widget_info.xml", "preview_wordbook_2x2", true, false],
        ["talk_wordbook_widget_info.xml", "preview_wordbook_4x2", true, true]
      ]) {
        const xml = fs.readFileSync(path.join(tmpRoot, "app/src/main/res/xml", xmlName), "utf8");
        t.expect(xml.includes(`android:previewImage="@drawable/${previewName}"`)).toBe(true);
        t.expect(xml.includes('android:resizeMode="none"')).toBe(true);
        if (isWide) t.expect(xml.includes('android:minWidth="250dp"')).toBe(true);
        t.expect(xml.includes("android:previewLayout=")).toBe(!needsConfig);
        t.expect(fs.existsSync(path.join(tmpRoot, "app/src/main/res/drawable-nodpi", `${previewName}.png`))).toBe(true);
        if (needsConfig) {
          t.expect(xml.includes('android:configure="app.wundermiku.talk.TalkWordbookConfigActivity"')).toBe(true);
          t.expect(xml.includes('android:widgetFeatures="reconfigurable|configuration_optional"')).toBe(true);
        }
      }
      for (const layoutName of [
        "widget_talk_daily_compact.xml",
        "widget_talk_daily.xml",
        "widget_talk_wordbook_compact.xml",
        "widget_talk_wordbook.xml",
        "widget_talk_wordbook_item_compact.xml",
        "widget_talk_wordbook_item.xml"
      ]) {
        const xml = fs.readFileSync(path.join(tmpRoot, "app/src/main/res/layout", layoutName), "utf8");
        t.expect(xml.includes("点击看词 · 长按换册")).toBe(false);
        t.expect(xml.includes("↻")).toBe(false);
        t.expect(xml.includes("widget_wb_item_divider")).toBe(false);
      }
      for (const itemXml of [
        "widget_talk_daily_compact.xml",
        "widget_talk_daily.xml",
        "widget_talk_wordbook_item_compact.xml",
        "widget_talk_wordbook_item.xml"
      ]) {
        const xml = fs.readFileSync(path.join(tmpRoot, "app/src/main/res/layout", itemXml), "utf8");
        t.expect(xml.includes('android:autoSizeTextType="uniform"')).toBe(true);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  s.test("syncs native widget snapshot, persists Reading widget/notify prefs, routes deep links & translates to English (E2E)", async (state, t) => {
    const page = await state.env.newPage();
    await page.addInitScript(() => {
      window.__widgetCalls = { snapshots: [], boundBooks: [], notifyConfigs: [], testCount: 0 };
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: { App: { addListener: () => {} } }
      };
      window.TalkWidgetBridge = {
        pushSnapshot(json) { window.__widgetCalls.snapshots.push(JSON.parse(json)); },
        setBoundBook(id) { window.__widgetCalls.boundBooks.push(id); },
        syncNotificationConfig(enabled, hour, minute) {
          window.__widgetCalls.notifyConfigs.push({ enabled, hour, minute });
          return enabled ? "ok" : "disabled";
        },
        sendTestNotification() {
          window.__widgetCalls.testCount += 1;
          return "ok";
        },
        getBoundBookId: () => "",
        getNotificationPermissionState: () => "granted",
        consumePendingDeepLink: () => ""
      };
      if (!localStorage.getItem("talk.wordbooks.v1")) {
        localStorage.setItem("talk.wordbooks.v1", JSON.stringify({
          version: 1,
          activeBookId: "dense-stacks",
          books: [
            { id: "dense-stacks", name: "密集书库", system: true, items: [{ term: "serendipity" }] },
            { id: "reading-notes", name: "外刊摘录", system: false, items: [{ term: "ephemeral" }, { term: "resilient" }] }
          ]
        }));
      }
    });

    await page.open("/");
    // With home widgets disabled and morning push off by default, zero idle snapshots are pushed on boot.
    await page.waitForPage("home");
    const idleSnaps = await page.evaluate(() => window.__widgetCalls?.snapshots?.length || 0);
    t.expect(idleSnaps).toBe(0);

    // Open Settings -> Reading: widget deck selector is hidden while morning daily notification works cleanly.
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector("#native-daily-settings-card");

    const hasWidgetSelect = await page.evaluate(() => Boolean(document.querySelector("#widget-bound-book-select")));
    t.expect(hasWidgetSelect).toBe(false);
    const defaultEnabled = await page.evaluate(() => Boolean(document.querySelector('[data-setting="dailyNotifyEnabled"]')?.checked));
    t.expect(defaultEnabled).toBe(false);

    await page.locator('#native-daily-settings-card [data-setting="dailyNotifyEnabled"]').locator("..").click();
    await page.click('[data-action="daily-notify-time"][data-time="07:30"]');
    await page.click('[data-action="daily-notify-test"]');

    await page.waitForFunction(() => (window.__widgetCalls?.snapshots?.length || 0) >= 1, null, { timeout: 6_000 });
    const calls = await page.evaluate(() => window.__widgetCalls);
    t.expect(calls.notifyConfigs.at(-1)).toEqual({ enabled: true, hour: 7, minute: 30 });
    t.expect(calls.testCount).toBe(1);
    const syncedSnap = calls.snapshots.at(-1);
    t.expect(syncedSnap.dailySchedule.length).toBe(14);
    t.expect(syncedSnap.books.length).toBe(2);
    t.expect(syncedSnap.theme.id).toBe("paper");

    // Persistence across reload
    await page.reload();
    await page.waitForFunction(() => (window.__widgetCalls?.notifyConfigs?.length || 0) >= 1, null, { timeout: 8_000 });
    const reloaded = await page.evaluate(() => window.__widgetCalls.notifyConfigs.at(-1));
    t.expect(reloaded).toEqual({ enabled: true, hour: 7, minute: 30 });

    // Deep-link routing: word, sentence, and bound wordbook sheet
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("talk:native-deeplink-url", {
        detail: { url: "app.wundermiku.talk://open?kind=word&q=serendipity" }
      }));
    });
    await page.waitForSelector('.word-layer .word-title, .screen[data-page="word"] .word-title');

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("talk:native-deeplink-url", {
        detail: { url: "app.wundermiku.talk://open?kind=sentence&id=science-serendipity" }
      }));
    });
    await page.waitForPage("sentence");

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("talk:native-deeplink-url", {
        detail: { url: "app.wundermiku.talk://open?kind=wordbook&bookId=reading-notes" }
      }));
    });
    await page.waitForFunction(
      () => document.querySelector("#overlay-root .sheet:not([hidden])")?.textContent?.includes("外刊摘录"),
      null,
      { timeout: 6_000 }
    );

    // Return home via deep link and verify English UI translates the new Reading settings card cleanly
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("talk:native-deeplink-url", {
        detail: { url: "app.wundermiku.talk://open?kind=home" }
      }));
    });
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.click('[data-action="settings-tab"][data-tab="appearance"]');
    await page.click('[data-action="lang"][data-lang="en"]');
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.waitForSelector("#native-daily-settings-card");
    const enText = await page.locator("#native-daily-settings-card").innerText();
    t.expect(enText.includes("Morning daily word push")).toBe(true);
    t.expect(enText.includes("Morning daily word notification")).toBe(true);
    t.expect(enText.includes("Send test notification")).toBe(true);
    t.expect(page.errors).toEqual([]);
  });
});
