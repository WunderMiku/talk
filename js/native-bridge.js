/* talk. — optional Capacitor Android native bridge (no-op in standard browsers) */
(function () {
  "use strict";
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;

  document.documentElement.classList.add("is-native-app");

  // Local assets are bundled inside the APK; skip browser Service Worker registration.
  if ("serviceWorker" in navigator) {
    try {
      Object.defineProperty(navigator.serviceWorker, "register", {
        value: () => Promise.resolve(null),
        configurable: true
      });
    } catch (_) { /* ignore */ }
  }

  // Native Android PrintManager bridge for Intensive Reader PDF export.
  window.TALK_NATIVE_PRINT = function (title) {
    if (window.TalkPrintBridge && typeof window.TalkPrintBridge.print === "function") {
      window.TalkPrintBridge.print(String(title || document.title || "talk-reader"));
      return true;
    }
    return false;
  };

  function parseWidgetDeepLink(rawUrl) {
    const raw = String(rawUrl || "").trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      const host = String(parsed.hostname || "").toLowerCase();
      const path = String(parsed.pathname || "").replace(/^\/+/, "").toLowerCase();
      if (host !== "open" && path !== "open") return null;
      const kind = String(parsed.searchParams.get("kind") || "home").trim().toLowerCase();
      const q = String(parsed.searchParams.get("q") || "").trim();
      const id = String(parsed.searchParams.get("id") || "").trim();
      const bookId = String(parsed.searchParams.get("bookId") || "").trim();
      return { kind, q, id, bookId, rawUrl: raw };
    } catch (_) {
      return null;
    }
  }

  function parseNotifyTimeParts(timeStr = "08:00") {
    const m = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{1,2})$/);
    if (!m) return { hour: 8, minute: 0 };
    const hour = Math.max(0, Math.min(23, Number(m[1]) || 0));
    const minute = Math.max(0, Math.min(59, Number(m[2]) || 0));
    return { hour, minute };
  }

  let lastPolledDeepLink = "";
  let lastPolledDeepLinkAt = 0;
  function pollPendingNativeDeepLink() {
    try {
      const url = window.TalkWidgetBridge?.consumePendingDeepLink?.();
      const clean = String(url || "").trim();
      if (!clean) return;
      const now = Date.now();
      if (clean === lastPolledDeepLink && now - lastPolledDeepLinkAt < 1500) return;
      lastPolledDeepLink = clean;
      lastPolledDeepLinkAt = now;
      handleIncomingAppUrl(clean);
    } catch (_) { /* ignore */ }
  }

  window.TALK_NATIVE_WIDGET = {
    isAvailable: () => Boolean(window.TalkWidgetBridge && typeof window.TalkWidgetBridge.pushSnapshot === "function"),
    pushSnapshot(snapshotObj) {
      if (!window.TalkWidgetBridge?.pushSnapshot || !snapshotObj) return false;
      try {
        window.TalkWidgetBridge.pushSnapshot(JSON.stringify(snapshotObj));
        return true;
      } catch (_) {
        return false;
      }
    },
    syncNotification({ enabled = false, time = "08:00" } = {}) {
      if (!window.TalkWidgetBridge?.syncNotificationConfig) return "unavailable";
      const { hour, minute } = parseNotifyTimeParts(time);
      try {
        return String(window.TalkWidgetBridge.syncNotificationConfig(Boolean(enabled), hour, minute) || "ok");
      } catch (_) {
        return "error";
      }
    },
    sendTestNotification() {
      if (!window.TalkWidgetBridge?.sendTestNotification) return "unavailable";
      try {
        return String(window.TalkWidgetBridge.sendTestNotification() || "ok");
      } catch (_) {
        return "error";
      }
    },
    getBoundBookId() {
      try {
        return String(window.TalkWidgetBridge?.getBoundBookId?.() || "");
      } catch (_) {
        return "";
      }
    },
    setBoundBook(bookId = "") {
      try {
        window.TalkWidgetBridge?.setBoundBook?.(String(bookId || ""));
        return true;
      } catch (_) {
        return false;
      }
    },
    getNotificationPermission() {
      try {
        return String(window.TalkWidgetBridge?.getNotificationPermissionState?.() || "granted");
      } catch (_) {
        return "unknown";
      }
    }
  };

  window.TALK_NATIVE_FILE = {
    isAvailable: () => Boolean(window.TalkFileBridge && typeof window.TalkFileBridge.exportTextFile === "function"),
    isBinaryAvailable: () => Boolean(window.TalkFileBridge && typeof window.TalkFileBridge.exportBase64File === "function"),
    exportTextFile(filename, content, mime = "text/plain", alsoShare = true) {
      if (!window.TalkFileBridge?.exportTextFile) return "unavailable";
      try {
        return String(window.TalkFileBridge.exportTextFile(
          String(filename || "talk-perf.txt"),
          String(content || ""),
          String(mime || "text/plain"),
          Boolean(alsoShare)
        ) || "ok");
      } catch (_) {
        return "error";
      }
    },
    exportBase64File(filename, base64Content, mime = "image/png", alsoShare = false) {
      if (!window.TalkFileBridge?.exportBase64File) return "unavailable";
      try {
        const clean = String(base64Content || "").replace(/^data:[^;]+;base64,/i, "");
        if (!clean) return "error";
        return String(window.TalkFileBridge.exportBase64File(
          String(filename || "talk-card.png"),
          clean,
          String(mime || "image/png"),
          Boolean(alsoShare)
        ) || "ok");
      } catch (_) {
        return "error";
      }
    }
  };

  // Native Android TextToSpeech bridge (Android WebView leaves window.speechSynthesis unimplemented).
  const nativeTtsListeners = new Map();
  let nativeTtsSeq = 0;

  let nativeTtsActive = false;

  window.__talkNativeTtsEvent = function (type, utteranceId) {
    const id = String(utteranceId || "");
    const entry = nativeTtsListeners.get(id);
    if (!entry) return;
    if (type === "start") {
      nativeTtsActive = true;
      entry.onStart?.();
      return;
    }
    nativeTtsListeners.delete(id);
    if (!nativeTtsListeners.size) nativeTtsActive = false;
    if (type === "done") entry.onEnd?.();
    else entry.onError?.();
  };

  window.TALK_NATIVE_TTS = {
    isAvailable: () => Boolean(window.TalkNativeTtsBridge && typeof window.TalkNativeTtsBridge.speak === "function"),
    speak(text, { lang = "en-US", rate = 0.94, onStart, onEnd, onError } = {}) {
      if (!window.TalkNativeTtsBridge?.speak) return "unavailable";
      const id = `ntts-${++nativeTtsSeq}`;
      nativeTtsListeners.clear();
      nativeTtsListeners.set(id, { onStart, onEnd, onError });
      nativeTtsActive = true;
      try {
        const res = String(window.TalkNativeTtsBridge.speak(String(text || ""), String(lang || "en-US"), Number(rate) || 0.94, id) || "ok");
        if (res === "error" || res === "empty") {
          nativeTtsListeners.delete(id);
          nativeTtsActive = false;
          onError?.();
        }
        return res;
      } catch (_) {
        nativeTtsListeners.delete(id);
        nativeTtsActive = false;
        onError?.();
        return "error";
      }
    },
    stop() {
      const wasActive = nativeTtsActive || nativeTtsListeners.size > 0;
      nativeTtsListeners.clear();
      nativeTtsActive = false;
      if (!wasActive) return;
      try {
        window.TalkNativeTtsBridge?.stop?.();
      } catch (_) { /* ignore */ }
    }
  };

  // Sync Android StatusBar + transparent bottom gesture bar with active talk. theme.
  function syncStatusBar() {
    const theme = window.TALK_THEME?.current?.();
    const color = theme?.themeColor || "#f3f0e7";
    const isDark = /^#([0-3]|4[0-5])/i.test(color.trim());
    if (window.TalkSystemBars && typeof window.TalkSystemBars.sync === "function") {
      window.TalkSystemBars.sync(color, isDark);
      return;
    }
    const sb = cap.Plugins?.StatusBar;
    if (!sb) return;
    sb.setBackgroundColor?.({ color }).catch?.(() => {});
    sb.setStyle?.({ style: isDark ? "DARK" : "LIGHT" }).catch?.(() => {});
  }

  // Handle Android hardware / gesture back button gracefully.
  const appPlugin = cap.Plugins?.App;
  if (appPlugin?.addListener) {
    // Unwind order: unified app unwind (menus -> sheet subviews -> sheet -> word/push layers -> workspace -> reader modals/doc) -> non-home route -> exit.
    appPlugin.addListener("backButton", () => {
      if (typeof window.__TALK_UNWIND_BACK__ === "function" && window.__TALK_UNWIND_BACK__()) {
        return;
      }
      const popupToggle = document.querySelector("#overlay-root .wb-pop-menu")
        ? document.querySelector("#overlay-root [data-action='wb-toggle-menu']")
        : null;
      if (popupToggle) {
        popupToggle.click();
        return;
      }
      const overlayBack = document.querySelector("#overlay-root .sheet:not([hidden]) [data-action='wb-back-shelf'], #overlay-root .sheet:not([hidden]) [data-action='settings-back'], #overlay-root .sheet:not([hidden]) [data-action='cloud-sync-cancel'], #overlay-root .sheet:not([hidden]) [data-action='sheet-back']");
      if (overlayBack) {
        overlayBack.click();
        return;
      }
      const overlayClose = document.querySelector("#overlay-root .sheet:not([hidden]) [data-action='close-sheet'], #overlay-root .sheet:not([hidden]) .sheet-close, #overlay-root .sheet-backdrop:not([hidden])");
      if (overlayClose) {
        overlayClose.click();
        return;
      }
      const openLayers = document.querySelectorAll("#layer-root .word-layer:not(.is-closing)");
      const topLayer = openLayers.length ? openLayers[openLayers.length - 1] : null;
      const layerClose = topLayer?.querySelector(
        "[data-action='layer-back'], [data-action='back'], [data-action='close-layer'], .back-btn"
      );
      if (layerClose) {
        layerClose.click();
        return;
      }
      const workspaceClose = document.querySelector("#workspace-root [data-action='close-workspace'], #workspace-root .reader-workspace:not(.is-closing) [data-reader-action='back-input']");
      if (workspaceClose) {
        workspaceClose.click();
        return;
      }
      const hash = location.hash || "#/";
      if (hash !== "#/" && hash !== "#" && hash !== "") {
        history.back();
        return;
      }
      appPlugin.exitApp?.();
    });
  }

  // Force a 1-frame GPU compositor repaint when returning from Android background
  // so WebView never stays visually blank until the first touch event.
  // Avoid mutating transform on <html> because transform creates a containing block
  // that shifts position:fixed elements (composer bar, toasts) for one frame.
  let resumeTimer = 0;
  let hiddenAt = 0;
  function kickRepaint() {
    window.clearTimeout(resumeTimer);
    resumeTimer = window.setTimeout(() => {
      syncStatusBar();
      pollPendingNativeDeepLink();
      const target = document.body;
      // Only force the opacity flush after a real stay in the background; short
      // blips (permission dialogs, notification shade) would otherwise flicker.
      const longAway = hiddenAt > 0 && Date.now() - hiddenAt > 4000;
      hiddenAt = 0;
      if (target && longAway) {
        const prevOpacity = target.style.opacity;
        target.style.opacity = "0.9999";
        window.requestAnimationFrame(() => {
          target.style.opacity = prevOpacity;
          window.dispatchEvent(new Event("resize"));
        });
      } else {
        window.dispatchEvent(new Event("resize"));
      }
    }, 32);
  }

  // Handle Android deep-link OAuth return & widget/notification launches
  function handleIncomingAppUrl(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url) return;
    if (url.includes("oauth-callback") || url.includes("access_token=") || url.includes("talk_session=") || url.includes("state=talk-gdrive-sync")) {
      window.__TALK_PENDING_OAUTH_URL__ = url;
      window.dispatchEvent(new CustomEvent("talk:oauth-callback", { detail: { url } }));
      return;
    }
    const widgetLink = parseWidgetDeepLink(url);
    if (widgetLink) {
      window.__TALK_PENDING_DEEPLINK__ = widgetLink;
      window.dispatchEvent(new CustomEvent("talk:native-deeplink", { detail: widgetLink }));
    }
  }

  if (appPlugin?.addListener) {
    appPlugin.addListener("appUrlOpen", (data) => {
      handleIncomingAppUrl(data?.url);
      kickRepaint();
    });
  }
  if (appPlugin?.getLaunchUrl) {
    appPlugin.getLaunchUrl().then((res) => {
      handleIncomingAppUrl(res?.url);
    }).catch(() => {});
  }

  if (appPlugin?.addListener) {
    appPlugin.addListener("appStateChange", (state) => {
      if (state && !state.isActive) hiddenAt = hiddenAt || Date.now();
      if (state && state.isActive) kickRepaint();
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    kickRepaint();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) kickRepaint();
  });
  window.addEventListener("talk:native-resume", kickRepaint);
  window.addEventListener("talk:native-deeplink-url", (event) => {
    handleIncomingAppUrl(event?.detail?.url);
    kickRepaint();
  });

  window.addEventListener("DOMContentLoaded", () => {
    syncStatusBar();
    pollPendingNativeDeepLink();
    const obs = new MutationObserver(syncStatusBar);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  });
})();
