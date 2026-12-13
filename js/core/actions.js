/* ============================================================
   talk. — Declarative data-action dispatch registry
   Allows each feature/view module to register its own click
   action handlers so app.js no longer carries a monolithic switch.
   ============================================================ */

const CONFIRM_HAPTIC_ACTIONS = new Set([
  "save",
  "save-word",
  "close-sheet",
  "save-settings",
  "layer-back",
  "back",
  "search",
  "wb-create-confirm",
  "wb-import-confirm",
  "practice-submit",
  "reverse-regen",
  "delete-history",
  "clear-cache"
]);

const LIGHT_HAPTIC_ACTIONS = new Set([
  "module",
  "mode",
  "theme",
  "lang",
  "settings-tab",
  "history-tab",
  "history-subtab",
  "deck-prev",
  "deck-next",
  "deck-toggle-mode",
  "deck-quiz-back",
  "deck-quiz-lang",
  "deck-quiz-pick",
  "deck-quiz-next",
  "deck-quiz-reveal",
  "deck-quiz-cycle-ctx",
  "deck-quiz-expand",
  "deck-quiz-speak",
  "deck-quiz-speak-word",
  "deck-quiz-toggle-auto",
  "deck-quiz-toggle-ai",
  "deck-quiz-retry-missed",
  "deck-quiz-restart",
  "wb-context-quiz",
  "pos-tab",
  "sentence-view",
  "sentence-level",
  "detail-level",
  "cache-display",
  "tts-engine",
  "toggle-l2-first",
  "word-layer",
  "chunk-layer",
  "open-key",
  "copy",
  "copy-text",
  "speak",
  "settings",
  "history",
  "shuffle-moods",
  "chip",
  "recent",
  "mood",
  "daily",
  "wb-open-book",
  "wb-back-shelf",
  "saved-item"
]);

function triggerNativeHaptic(action) {
  if (typeof document === "undefined" || !document.documentElement.classList.contains("is-native-app")) return;
  let ms = 0;
  if (CONFIRM_HAPTIC_ACTIONS.has(action)) ms = 12;
  else if (LIGHT_HAPTIC_ACTIONS.has(action)) ms = 7;
  if (!ms) return;
  try {
    if (window.TalkHaptics?.tick) {
      window.TalkHaptics.tick(ms);
    } else {
      navigator.vibrate?.(ms);
    }
  } catch (_) { /* no-op */ }
}

export function createActionRegistry() {
  const handlers = new Map();

  function register(map) {
    for (const [action, fn] of Object.entries(map || {})) {
      if (typeof fn === "function") handlers.set(action, fn);
    }
  }

  function has(action) {
    return handlers.has(action);
  }

  async function dispatch(action, ctx) {
    const fn = handlers.get(action);
    if (!fn) return false;
    triggerNativeHaptic(action);
    await fn(ctx);
    return true;
  }

  function list() {
    return [...handlers.keys()].sort();
  }

  return { register, has, dispatch, list };
}
