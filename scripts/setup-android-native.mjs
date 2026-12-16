#!/usr/bin/env node
/**
 * Configures the generated Capacitor Android project:
 * 1. Enables cleartext HTTP & VIBRATE permission in AndroidManifest.xml, configures
 *    windowSoftInputMode="adjustResize" and custom_url_scheme OAuth deep link.
 * 2. Registers TalkPrintBridge (Android PrintManager), TalkNativeMeta JS bridge, and
 *    WindowInsetsCompat.Type.ime() keyboard insets in MainActivity.java.
 * 3. Copies icons/icon-512.png into mipmap launcher icons if present.
 */
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANDROID_WIDGETS_ENABLED, setupAndroidWidgets } from "./setup-android-widgets.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ANDROID = process.env.TALK_ANDROID_DIR
  ? path.resolve(process.env.TALK_ANDROID_DIR)
  : path.join(ROOT, "android");

if (!existsSync(ANDROID)) {
  console.error("android/ directory not found. Run `npx cap add android` first.");
  process.exit(1);
}

// 1. AndroidManifest.xml — allow cleartext local LAN API endpoints
const manifestPath = path.join(ANDROID, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
if (!manifest.includes("android.permission.VIBRATE")) {
  manifest = manifest.replace(/<manifest[^>]*>/, (tag) => `${tag}\n    <uses-permission android:name="android.permission.VIBRATE" />`);
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (VIBRATE permission)");
}

if (!manifest.includes("usesCleartextTraffic")) {
  manifest = manifest.replace("<application", '<application\n        android:usesCleartextTraffic="true"');
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (usesCleartextTraffic=true)");
}

if (!manifest.includes("windowSoftInputMode")) {
  manifest = manifest.replace(
    /(<activity\b[^>]*MainActivity[^>]*)(>)/,
    '$1\n            android:windowSoftInputMode="adjustResize"$2'
  );
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (windowSoftInputMode=adjustResize)");
}

if (!manifest.includes("android:launchMode=")) {
  manifest = manifest.replace(
    /(<activity\b[^>]*MainActivity[^>]*)(>)/,
    '$1\n            android:launchMode="singleTask"$2'
  );
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (launchMode=singleTask)");
}

if (!manifest.includes("custom_url_scheme")) {
  const oauthIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="@string/custom_url_scheme" />
            </intent-filter>`;
  manifest = manifest.replace(
    /(<activity\b[^>]*MainActivity[\s\S]*?)(<\/activity>)/,
    `$1${oauthIntentFilter}\n        $2`
  );
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (custom_url_scheme OAuth callback intent-filter)");
}

if (!manifest.includes("android.intent.action.TTS_SERVICE")) {
  manifest = manifest.replace(
    /<manifest[^>]*>/,
    (tag) => `${tag}\n    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>`
  );
  await writeFile(manifestPath, manifest, "utf8");
  console.log("Patched AndroidManifest.xml (TTS_SERVICE queries for Android 11+ system TTS)");
}

// 1b. Android home screen widgets (Daily Word/Quote + per-widget bindable Wordbook card) & morning push
await setupAndroidWidgets({ androidDir: ANDROID });
console.log("Injected Android home screen widgets & morning daily word notifications");

// 2. MainActivity.java — transparent bottom gesture bar + IME-aware safe-area insets + PrintManager + Widget bridges
const mainActPath = path.join(ANDROID, "app/src/main/java/app/wundermiku/talk/MainActivity.java");
if (existsSync(mainActPath)) {
  const javaCode = `package app.wundermiku.talk;

import android.Manifest;
import android.content.Context;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 9101;
    private int lastBottomDp = -1;
    private int lastTopDp = -1;
    private int lastImeDp = -1;
    private boolean lastImeOpen = false;
    private volatile String pendingDeepLinkUrl = "";
    private volatile boolean pendingTestNotifyAfterPerm = false;
    private final ExecutorService ttsExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService widgetExecutor = Executors.newSingleThreadExecutor();
    private final AtomicInteger nativeTtsGen = new AtomicInteger(0);
    private volatile String pendingWidgetSnapshotJson = null;
    private TextToSpeech systemTts;
    private volatile boolean systemTtsReady = false;
    private volatile boolean systemTtsFailed = false;
    private volatile String lastAppliedTtsLocale = "";
    private String pendingSystemTtsText = null;
    private String pendingSystemTtsLang = "en-US";
    private float pendingSystemTtsRate = 0.94f;
    private String pendingSystemTtsId = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        TalkDailyNotifyScheduler.ensureChannel(this);
        captureDeepLinkIntent(getIntent());

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime()) && ime.bottom > 0;
                // True edge-to-edge: the root view keeps top padding 0 so web content bleeds behind the
                // status bar; the status-bar height is handed to CSS as --safe-top (dp) instead.
                // When keyboard is closed, keep bottom padding 0 so canvas bleeds behind the gesture bar.
                // When keyboard is open, pad by ime.bottom so WebView shrinks above the IME and fixed composers ride on top.
                int bottomPad = imeVisible ? ime.bottom : 0;
                if (view.getPaddingLeft() != bars.left || view.getPaddingTop() != 0
                        || view.getPaddingRight() != bars.right || view.getPaddingBottom() != bottomPad) {
                    view.setPadding(bars.left, 0, bars.right, bottomPad);
                }
                float density = Math.max(getResources().getDisplayMetrics().density, 1f);
                int nextBottomDp = imeVisible ? 0 : Math.round(bars.bottom / density);
                int nextTopDp = Math.round(bars.top / density);
                int nextImeDp = imeVisible ? Math.round(ime.bottom / density) : 0;
                if (nextBottomDp != lastBottomDp || nextTopDp != lastTopDp
                        || nextImeDp != lastImeDp || imeVisible != lastImeOpen) {
                    lastBottomDp = nextBottomDp;
                    lastTopDp = nextTopDp;
                    lastImeDp = nextImeDp;
                    lastImeOpen = imeVisible;
                    pushSafeBottom();
                }
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            // GPU-composited WebView layer + pre-rastered off-screen tiles: smoother scroll, no resume flash.
            wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                wv.getSettings().setOffscreenPreRaster(true);
            }
            wv.addJavascriptInterface(new TalkPrintBridge(), "TalkPrintBridge");
            wv.addJavascriptInterface(new TalkSystemBars(), "TalkSystemBars");
            wv.addJavascriptInterface(new TalkHaptics(), "TalkHaptics");
            wv.addJavascriptInterface(new TalkNativeMeta(), "TalkNativeMeta");
            wv.addJavascriptInterface(new TalkWidgetBridge(), "TalkWidgetBridge");
            wv.addJavascriptInterface(new TalkNativeTtsBridge(), "TalkNativeTtsBridge");
            wv.addJavascriptInterface(new TalkFileBridge(), "TalkFileBridge");
        }
        initSystemTts();
    }

    private void emitNativeTtsEvent(final String type, final String utteranceId) {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) return;
        final String js = "window.__talkNativeTtsEvent&&window.__talkNativeTtsEvent("
            + JSONObject.quote(type) + "," + JSONObject.quote(utteranceId != null ? utteranceId : "") + ");";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private synchronized void initSystemTts() {
        if (systemTts != null) return;
        systemTtsReady = false;
        systemTtsFailed = false;
        try {
            systemTts = new TextToSpeech(getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS) {
                    systemTtsReady = true;
                    systemTtsFailed = false;
                    try {
                        if (systemTts != null) {
                            systemTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                                @Override
                                public void onStart(String utteranceId) {
                                    emitNativeTtsEvent("start", utteranceId);
                                }

                                @Override
                                public void onDone(String utteranceId) {
                                    emitNativeTtsEvent("done", utteranceId);
                                }

                                @Override
                                public void onError(String utteranceId) {
                                    emitNativeTtsEvent("error", utteranceId);
                                }

                                @Override
                                public void onError(String utteranceId, int errorCode) {
                                    emitNativeTtsEvent("error", utteranceId);
                                }
                            });
                        }
                    } catch (Exception ignored) { }
                    String queuedText;
                    String queuedLang;
                    float queuedRate;
                    String queuedId;
                    synchronized (MainActivity.this) {
                        queuedText = pendingSystemTtsText;
                        queuedLang = pendingSystemTtsLang;
                        queuedRate = pendingSystemTtsRate;
                        queuedId = pendingSystemTtsId;
                        pendingSystemTtsText = null;
                        pendingSystemTtsId = null;
                    }
                    if (queuedText != null && !queuedText.isEmpty()) {
                        final String tText = queuedText;
                        final String tLang = queuedLang;
                        final float tRate = queuedRate;
                        final String tId = queuedId;
                        final int gen = nativeTtsGen.get();
                        ttsExecutor.execute(() -> {
                            if (gen != nativeTtsGen.get()) return;
                            if (!speakNativeNow(tText, tLang, tRate, tId)) {
                                emitNativeTtsEvent("error", tId);
                            }
                        });
                    }
                } else {
                    systemTtsReady = false;
                    systemTtsFailed = true;
                    String failedId;
                    synchronized (MainActivity.this) {
                        failedId = pendingSystemTtsId;
                        pendingSystemTtsText = null;
                        pendingSystemTtsId = null;
                    }
                    if (failedId != null) emitNativeTtsEvent("error", failedId);
                }
            });
        } catch (Exception ignored) {
            systemTtsReady = false;
            systemTtsFailed = true;
        }
    }

    private boolean speakNativeNow(String text, String lang, float rate, String utteranceId) {
        TextToSpeech tts = systemTts;
        if (tts == null || !systemTtsReady) return false;
        try {
            Locale target = Locale.US;
            String targetKey = "en-us";
            if (lang != null) {
                String lower = lang.toLowerCase(Locale.US);
                if (lower.startsWith("zh")) {
                    target = Locale.SIMPLIFIED_CHINESE;
                    targetKey = "zh-cn";
                } else if (lower.contains("gb") || lower.contains("uk")) {
                    target = Locale.UK;
                    targetKey = "en-gb";
                }
            }
            if (!targetKey.equals(lastAppliedTtsLocale)) {
                int avail = tts.setLanguage(target);
                if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                    if (Locale.UK.equals(target)) {
                        avail = tts.setLanguage(Locale.US);
                    }
                    if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                        tts.setLanguage(Locale.ENGLISH);
                    }
                }
                lastAppliedTtsLocale = targetKey;
            }
            tts.setSpeechRate(Math.max(0.6f, Math.min(1.6f, rate > 0f ? rate : 0.94f)));
            int res = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId != null ? utteranceId : "talk-tts");
            return res == TextToSpeech.SUCCESS;
        } catch (Exception ignored) {
            return false;
        }
    }

    @Override
    public void onDestroy() {
        nativeTtsGen.incrementAndGet();
        try { ttsExecutor.shutdownNow(); } catch (Exception ignored) { }
        try { widgetExecutor.shutdownNow(); } catch (Exception ignored) { }
        try {
            if (systemTts != null) {
                systemTts.stop();
                systemTts.shutdown();
                systemTts = null;
            }
        } catch (Exception ignored) { }
        super.onDestroy();
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureDeepLinkIntent(intent);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_POST_NOTIFICATIONS) return;
        boolean granted = grantResults != null && grantResults.length > 0
            && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            TalkDailyNotifyScheduler.scheduleNext(this);
            if (pendingTestNotifyAfterPerm) {
                pendingTestNotifyAfterPerm = false;
                TalkDailyNotifyScheduler.postDailyNotification(this, true);
            }
        } else {
            pendingTestNotifyAfterPerm = false;
        }
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView != null) {
            final String js = "window.dispatchEvent(new CustomEvent('talk:notify-permission',{detail:{granted:"
                + (granted ? "true" : "false") + "}}));";
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    private void captureDeepLinkIntent(Intent intent) {
        if (intent == null) return;
        String raw = intent.getStringExtra("talk_deeplink_url");
        if (raw == null || raw.trim().isEmpty()) {
            Uri data = intent.getData();
            if (data != null) raw = data.toString();
        }
        if (raw == null || raw.trim().isEmpty()) return;
        final String clean = raw.trim();
        if (!clean.contains("://open") && !clean.contains("kind=")) return;
        pendingDeepLinkUrl = clean;
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView != null) {
            final String js = "window.dispatchEvent(new CustomEvent('talk:native-deeplink-url',{detail:{url:"
                + JSONObject.quote(clean) + "}}));";
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.requestApplyInsets(content);
            content.invalidate();
        }
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
            webView.post(() -> {
                webView.invalidate();
                webView.requestLayout();
                webView.evaluateJavascript(
                    "window.dispatchEvent(new Event('talk:native-resume'));",
                    null
                );
            });
            pushSafeBottom();
        }
    }

    private void pushSafeBottom() {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null || lastBottomDp < 0) return;
        final String js = "(function(){var r=document.documentElement;"
            + "r.style.setProperty('--native-safe-bottom','" + lastBottomDp + "px');"
            + "r.style.setProperty('--safe-top','" + Math.max(lastTopDp, 0) + "px');"
            + "r.style.setProperty('--ime-height','" + Math.max(lastImeDp, 0) + "px');"
            + "r.classList.toggle('is-ime-open'," + (lastImeOpen ? "true" : "false") + ");})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private class TalkNativeMeta {
        @JavascriptInterface
        public String getPackageName() {
            return MainActivity.this.getPackageName();
        }

        @JavascriptInterface
        public String getScheme() {
            try {
                int id = getResources().getIdentifier("custom_url_scheme", "string", MainActivity.this.getPackageName());
                if (id != 0) {
                    String val = getString(id);
                    if (val != null && !val.trim().isEmpty()) return val.trim();
                }
            } catch (Exception ignored) { }
            return MainActivity.this.getPackageName();
        }
    }

    private class TalkHaptics {
        @JavascriptInterface
        public void tick() {
            tick(9);
        }

        @JavascriptInterface
        public void tick(final int ms) {
            runOnUiThread(() -> {
                try {
                    Vibrator v = null;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                        if (vm != null) v = vm.getDefaultVibrator();
                    }
                    if (v == null) {
                        v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                    }
                    if (v == null || !v.hasVibrator()) {
                        WebView wv = bridge != null ? bridge.getWebView() : null;
                        if (wv != null) {
                            wv.performHapticFeedback(
                                ms >= 11 ? HapticFeedbackConstants.KEYBOARD_TAP : HapticFeedbackConstants.CLOCK_TICK
                            );
                        }
                        return;
                    }
                    int duration = Math.max(4, Math.min(ms, 24));
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        VibrationEffect effect = VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE);
                        VibrationAttributes attrs = new VibrationAttributes.Builder()
                            .setUsage(VibrationAttributes.USAGE_TOUCH)
                            .build();
                        v.vibrate(effect, attrs);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(duration);
                    }
                } catch (Exception ignored) { }
            });
        }
    }

    private class TalkSystemBars {
        @JavascriptInterface
        public void sync(final String colorHex, final boolean isDark) {
            runOnUiThread(() -> {
                Window window = getWindow();
                try {
                    int parsed = Color.parseColor(colorHex != null ? colorHex.trim() : "#F3F0E7");
                    // Edge-to-edge: the status bar stays transparent so page content flows behind it.
                    window.setStatusBarColor(Color.TRANSPARENT);
                    window.getDecorView().setBackgroundColor(parsed);
                } catch (IllegalArgumentException ignored) { }
                window.setNavigationBarColor(Color.TRANSPARENT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.setNavigationBarContrastEnforced(false);
                }
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
                pushSafeBottom();
            });
        }
    }

    private class TalkPrintBridge {
        @JavascriptInterface
        public void print(final String jobName) {
            runOnUiThread(() -> {
                WebView webView = bridge != null ? bridge.getWebView() : null;
                if (webView == null) return;
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (pm == null) return;
                String name = (jobName != null && !jobName.trim().isEmpty()) ? jobName.trim() : "talk-reader";
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(name);
                PrintAttributes attrs = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build();
                pm.print(name, adapter, attrs);
            });
        }
    }

    private class TalkWidgetBridge {
        @JavascriptInterface
        public void pushSnapshot(final String json) {
            if (json == null || json.isEmpty()) return;
            pendingWidgetSnapshotJson = json;
            widgetExecutor.execute(() -> {
                final String latest = pendingWidgetSnapshotJson;
                if (latest == null || latest.isEmpty()) return;
                pendingWidgetSnapshotJson = null;
                try {
                    TalkWidgetStore.saveSnapshot(MainActivity.this, latest);
                    ${ANDROID_WIDGETS_ENABLED ? "TalkWidgetStore.refreshAllWidgets(MainActivity.this);" : "// Home widgets disabled by default (set TALK_ENABLE_WIDGETS=1 to re-enable)."}
                    if (TalkWidgetStore.isNotifyEnabled(MainActivity.this)) {
                        TalkDailyNotifyScheduler.scheduleNext(MainActivity.this);
                    }
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public void setBoundBook(final String bookId) {
            widgetExecutor.execute(() -> {
                try {
                    TalkWidgetStore.setDefaultBoundBook(MainActivity.this, bookId);
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public String syncNotificationConfig(final boolean enabled, final int hour, final int minute) {
            TalkWidgetStore.saveNotificationConfig(MainActivity.this, enabled, hour, minute);
            if (!enabled) {
                TalkDailyNotifyScheduler.scheduleNext(MainActivity.this);
                return "disabled";
            }
            if (TalkDailyNotifyScheduler.hasNotificationPermission(MainActivity.this)) {
                TalkDailyNotifyScheduler.scheduleNext(MainActivity.this);
                return "ok";
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                runOnUiThread(() -> ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_POST_NOTIFICATIONS
                ));
                return "permission_requested";
            }
            return "denied";
        }

        @JavascriptInterface
        public String sendTestNotification() {
            if (TalkDailyNotifyScheduler.hasNotificationPermission(MainActivity.this)) {
                TalkDailyNotifyScheduler.postDailyNotification(MainActivity.this, true);
                return "ok";
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pendingTestNotifyAfterPerm = true;
                runOnUiThread(() -> ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_POST_NOTIFICATIONS
                ));
                return "permission_requested";
            }
            return "denied";
        }

        @JavascriptInterface
        public String getBoundBookId() {
            return TalkWidgetStore.getDefaultBoundBookId(MainActivity.this);
        }

        @JavascriptInterface
        public String getNotificationPermissionState() {
            return TalkDailyNotifyScheduler.hasNotificationPermission(MainActivity.this) ? "granted" : "denied";
        }

        @JavascriptInterface
        public String consumePendingDeepLink() {
            String url = pendingDeepLinkUrl;
            pendingDeepLinkUrl = "";
            return url != null ? url : "";
        }
    }

    private class TalkNativeTtsBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return !systemTtsFailed;
        }

        @JavascriptInterface
        public String speak(final String text, final String lang, final float rate, final String utteranceId) {
            if (text == null || text.trim().isEmpty()) return "empty";
            final String clean = text.trim();
            final String safeLang = (lang != null && !lang.isEmpty()) ? lang : "en-US";
            final float safeRate = rate > 0f ? rate : 0.94f;
            final String safeId = (utteranceId != null && !utteranceId.isEmpty()) ? utteranceId : ("talk-" + System.currentTimeMillis());
            final int gen = nativeTtsGen.incrementAndGet();
            if (systemTtsReady && systemTts != null) {
                ttsExecutor.execute(() -> {
                    if (gen != nativeTtsGen.get()) return;
                    if (!speakNativeNow(clean, safeLang, safeRate, safeId)) {
                        emitNativeTtsEvent("error", safeId);
                    }
                });
                return "ok";
            }
            synchronized (MainActivity.this) {
                pendingSystemTtsText = clean;
                pendingSystemTtsLang = safeLang;
                pendingSystemTtsRate = safeRate;
                pendingSystemTtsId = safeId;
            }
            if (systemTts == null || systemTtsFailed) {
                runOnUiThread(() -> {
                    synchronized (MainActivity.this) {
                        if (systemTtsFailed && systemTts != null) {
                            try { systemTts.shutdown(); } catch (Exception ignored) { }
                            systemTts = null;
                            lastAppliedTtsLocale = "";
                        }
                    }
                    initSystemTts();
                });
            }
            return "queued";
        }

        @JavascriptInterface
        public void stop() {
            nativeTtsGen.incrementAndGet();
            synchronized (MainActivity.this) {
                pendingSystemTtsText = null;
                pendingSystemTtsId = null;
            }
            if (systemTts == null || !systemTtsReady) return;
            ttsExecutor.execute(() -> {
                try {
                    TextToSpeech tts = systemTts;
                    if (tts != null) tts.stop();
                } catch (Exception ignored) { }
            });
        }
    }

    private class TalkFileBridge {
        @JavascriptInterface
        public String exportTextFile(final String rawName, final String content, final String rawMime, final boolean alsoShare) {
            final String safeName = sanitizeExportName(rawName, "talk-perf.txt");
            final String mime = (rawMime != null && !rawMime.trim().isEmpty()) ? rawMime.trim() : "text/plain";
            final byte[] bytes = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);
            return writeAndMaybeShare(safeName, bytes, mime, alsoShare);
        }

        @JavascriptInterface
        public String exportBase64File(final String rawName, final String base64Content, final String rawMime, final boolean alsoShare) {
            final String safeName = sanitizeExportName(rawName, "talk-card.png");
            final String mime = (rawMime != null && !rawMime.trim().isEmpty()) ? rawMime.trim() : "image/png";
            String clean = base64Content != null ? base64Content.trim() : "";
            int commaIdx = clean.indexOf(',');
            if (clean.startsWith("data:") && commaIdx >= 0) {
                clean = clean.substring(commaIdx + 1);
            }
            if (clean.isEmpty()) return "error";
            try {
                final byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
                if (bytes == null || bytes.length == 0) return "error";
                return writeAndMaybeShare(safeName, bytes, mime, alsoShare);
            } catch (Exception e) {
                return "error";
            }
        }

        private String sanitizeExportName(final String rawName, final String fallback) {
            if (rawName == null || rawName.trim().isEmpty()) return fallback;
            final String cleaned = rawName.trim().replaceAll("[^A-Za-z0-9._-]", "_");
            return cleaned.isEmpty() ? fallback : cleaned;
        }

        private String writeAndMaybeShare(final String safeName, final byte[] bytes, final String mime, final boolean alsoShare) {
            final boolean isImage = mime.startsWith("image/");
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    final Uri collection;
                    final String displayDir;
                    if (isImage) {
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/talk");
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);
                        collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                        displayDir = "Pictures/talk/";
                    } else {
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, mime);
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                        values.put(MediaStore.Downloads.IS_PENDING, 1);
                        collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                        displayDir = "Download/";
                    }
                    final Uri uri = resolver.insert(collection, values);
                    if (uri == null) return "error";
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) return "error";
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(isImage ? MediaStore.Images.Media.IS_PENDING : MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    if (alsoShare) {
                        launchShareIntent(uri, mime, safeName);
                    }
                    return displayDir + safeName;
                }
                File dir = getExternalFilesDir(isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOCUMENTS);
                if (dir == null) dir = getCacheDir();
                if (dir != null && !dir.exists()) dir.mkdirs();
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                if (alsoShare) {
                    try {
                        Uri uri = androidx.core.content.FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            outFile
                        );
                        launchShareIntent(uri, mime, safeName);
                    } catch (Exception ignored) { }
                }
                return outFile.getName();
            } catch (Exception e) {
                return "error";
            }
        }

        private void launchShareIntent(final Uri uri, final String mime, final String title) {
            runOnUiThread(() -> {
                try {
                    Intent shareIntent = new Intent(Intent.ACTION_SEND);
                    shareIntent.setType(mime);
                    shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
                    shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                    shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(shareIntent, title));
                } catch (Exception ignored) { }
            });
        }
    }
}
`;
  await writeFile(mainActPath, javaCode, "utf8");
  console.log("Patched MainActivity.java (Edge-to-Edge nav + TalkPrintBridge)");
}

// 3. Replace ALL Android launcher icons (including API 26+ Adaptive Icons)
//    Per-density assets live in icons/android/<density>/ and are regenerated
//    offline; copying one 512px bitmap into every bucket makes the launcher
//    scale it by density and shows a different crop than the app info page.
const srcIcon = path.join(ROOT, "icons/icon-512.png");
const iconDensities = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];
const resDir = path.join(ANDROID, "app/src/main/res");

if (existsSync(srcIcon)) {
  for (const density of iconDensities) {
    const dir = path.join(resDir, `mipmap-${density}`);
    await mkdir(dir, { recursive: true });
    const set = path.join(ROOT, "icons", "android", density);
    const legacy = existsSync(path.join(set, "ic_launcher.png"))
      ? path.join(set, "ic_launcher.png")
      : srcIcon;
    const foreground = existsSync(path.join(set, "ic_launcher_foreground.png"))
      ? path.join(set, "ic_launcher_foreground.png")
      : legacy;
    await copyFile(legacy, path.join(dir, "ic_launcher.png"));
    await copyFile(legacy, path.join(dir, "ic_launcher_round.png"));
    await copyFile(foreground, path.join(dir, "ic_launcher_foreground.png"));
    const background = existsSync(path.join(set, "ic_launcher_background.png"))
      ? path.join(set, "ic_launcher_background.png")
      : null;
    if (background) await copyFile(background, path.join(dir, "ic_launcher_background.png"));
  }

  // Remove any default Capacitor vector foreground/background XMLs that could shadow our PNGs
  for (const stale of [
    "drawable/ic_launcher_foreground.xml",
    "drawable-v24/ic_launcher_foreground.xml",
    "drawable/ic_launcher_background.xml"
  ]) {
    await rm(path.join(resDir, stale), { force: true });
  }

  // Adaptive background must be the icon's own ink, not the paper colour.
  const valuesDir = path.join(resDir, "values");
  await mkdir(valuesDir, { recursive: true });
  await writeFile(
    path.join(valuesDir, "ic_launcher_background.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#141414</color>
</resources>
`,
    "utf8"
  );

  // Point API 26+ Adaptive Icons at the transparent foreground + ink background.
  const anydpiDir = path.join(resDir, "mipmap-anydpi-v26");
  await mkdir(anydpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  await writeFile(path.join(anydpiDir, "ic_launcher.xml"), adaptiveXml, "utf8");
  await writeFile(path.join(anydpiDir, "ic_launcher_round.xml"), adaptiveXml, "utf8");
  console.log("Replaced all Android mipmap & API 26+ Adaptive Icons");
}

// 4. Optional channel isolation & build versioning (e.g. TALK_APP_SUFFIX=neo, TALK_BUILD=295).
//    Keeps Gradle `namespace` at app.wundermiku.talk so MainActivity.java stays untouched while
//    giving channel APKs a distinct applicationId, launcher label, and FileProvider authority so
//    they install side-by-side with the production app without overwriting it.
const rawSuffix = String(process.env.TALK_APP_SUFFIX || "").trim().toLowerCase();
const appSuffix = rawSuffix.replace(/[^a-z0-9]/g, "");
const buildNum = Number.parseInt(String(process.env.TALK_BUILD || "").trim(), 10);

if (appSuffix || Number.isInteger(buildNum) && buildNum > 0) {
  const baseAppId = "app.wundermiku.talk";
  const targetAppId = appSuffix ? `${baseAppId}.${appSuffix}` : baseAppId;
  const targetAppName = appSuffix ? `talk. ${appSuffix}` : "talk.";

  const gradlePath = path.join(ANDROID, "app/build.gradle");
  if (existsSync(gradlePath)) {
    let gradle = await readFile(gradlePath, "utf8");
    if (appSuffix) {
      gradle = gradle.replace(/applicationId\s+"[^"]+"/, `applicationId "${targetAppId}"`);
    }
    if (Number.isInteger(buildNum) && buildNum > 0) {
      gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${buildNum}`);
      const versionName = appSuffix ? `1.0.${buildNum}-${appSuffix}` : `1.0.${buildNum}`;
      gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
    } else if (appSuffix) {
      gradle = gradle.replace(/versionName\s+"([^"]+)"/, (_, cur) => `versionName "${cur}-${appSuffix}"`);
    }
    await writeFile(gradlePath, gradle, "utf8");
    console.log(`Patched build.gradle (applicationId=${targetAppId}${Number.isInteger(buildNum) && buildNum > 0 ? `, versionCode=${buildNum}` : ""})`);
  }

  if (appSuffix) {
    const stringsPath = path.join(ANDROID, "app/src/main/res/values/strings.xml");
    if (existsSync(stringsPath)) {
      let stringsXml = await readFile(stringsPath, "utf8");
      stringsXml = stringsXml
        .replace(/(<string name="app_name">)[^<]*(<\/string>)/, `$1${targetAppName}$2`)
        .replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, `$1${targetAppName}$2`)
        .replace(/(<string name="package_name">)[^<]*(<\/string>)/, `$1${targetAppId}$2`)
        .replace(/(<string name="custom_url_scheme">)[^<]*(<\/string>)/, `$1${targetAppId}$2`);
      await writeFile(stringsPath, stringsXml, "utf8");
      console.log(`Patched strings.xml (app_name=${targetAppName}, package_name=${targetAppId})`);
    }

    const assetConfigPath = path.join(ANDROID, "app/src/main/assets/capacitor.config.json");
    if (existsSync(assetConfigPath)) {
      const capCfg = JSON.parse(await readFile(assetConfigPath, "utf8"));
      capCfg.appId = targetAppId;
      capCfg.appName = targetAppName;
      await writeFile(assetConfigPath, `${JSON.stringify(capCfg, null, 2)}\n`, "utf8");
      console.log(`Patched assets/capacitor.config.json (appId=${targetAppId}, appName=${targetAppName})`);
    }
  }
}

