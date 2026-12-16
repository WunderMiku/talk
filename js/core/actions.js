/* ============================================================
   talk. — Declarative data-action dispatch registry
   Allows each feature/view module to register its own click
   action handlers so app.js no longer carries a monolithic switch.
   ============================================================ */

import { tapFeedback } from "./utils.js";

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
  "wb-import-submit",
  "wb-inline-submit",
  "wb-delete-confirm",
  "wb-move-confirm",
  "wb-reset-confirm",
  "practice-submit",
  "reverse-regen",
  "regenerate-word",
  "regenerate-chunk",
  "regenerate-sentence",
  "regenerate-translation",
  "regenerate-audio",
  "regen-examples",
  "delete-history",
  "delete-word-cache",
  "delete-chunk-cache",
  "forget-sentence",
  "clear-cache",
  "clear-word-cache",
  "clear-audio-cache",
  "clear-sentence-cache",
  "clear-theme-cache",
  "clear-history",
  "clear-reverse-threads",
  "clear-diagnostics",
  "share-save",
  "share-native",
  "export-diagnostics",
  "export-word-cache",
  "cloud-sync-commit",
  "provider-save"
]);

const SILENT_HAPTIC_ACTIONS = new Set([
  "hide-gen-meta",
  "wb-dismiss-audit"
]);

function triggerActionHaptic(action) {
  if (!action || SILENT_HAPTIC_ACTIONS.has(action)) return;
  const ms = CONFIRM_HAPTIC_ACTIONS.has(action) ? 12 : 7;
  tapFeedback(ms);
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
    triggerActionHaptic(action);
    await fn(ctx);
    return true;
  }

  function list() {
    return [...handlers.keys()].sort();
  }

  return { register, has, dispatch, list };
}
