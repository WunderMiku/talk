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

  // Handle Android deep-link OAuth return (e.g. app.wundermiku.talk://oauth-callback?access_token=...)
  function handleIncomingAppUrl(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url) return;
    if (url.includes("oauth-callback") || url.includes("access_token=") || url.includes("state=talk-gdrive-sync")) {
      window.__TALK_PENDING_OAUTH_URL__ = url;
      window.dispatchEvent(new CustomEvent("talk:oauth-callback", { detail: { url } }));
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

  window.addEventListener("DOMContentLoaded", () => {
    syncStatusBar();
    const obs = new MutationObserver(syncStatusBar);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  });
})();
