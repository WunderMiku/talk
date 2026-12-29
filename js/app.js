/* ============================================================
   talk. — AI dictionary, multi-style translator & intensive reader
   Vanilla ES Modules. No build step.
   ============================================================ */

import {
  $,
  $$,
  esc,
  attr,
  shorten,
  sanitizeQuery,
  normalizeWord,
  normalizeSentence,
  chunkSlug,
  chunkFromSlug,
  hashText,
  detectParadigm,
  wait,
  tapFeedback,
  titleCase,
  copyText
} from "./core/utils.js";
import { icon } from "./core/icons.js";
import {
  formatDiagText,
  formatFullDiagExport,
  installGlobalErrorLogging,
  installPerfObserver,
  nowMs,
  roundMs,
  recentLongTasks,
  recordPerfTrace,
  getPerfLogs,
  setPerfContextTag,
  wordPerfShape
} from "./core/diagnostics.js";
import { createActionRegistry } from "./core/actions.js";
import {
  SENTENCE_LEVELS,
  DETAIL_LEVELS,
  CUSTOM_TEMPLATE,
  PROVIDER_TEMPLATES,
  sentenceLevelOf,
  applyProfileToSettings,
  sanitizeHistory,
  exampleStyleOverrides,
  exampleStyleFor,
  saveExampleStyles,
  exampleForTheme,
  themesMissingExamples,
  createSettingsStore
} from "./storage/settings.js";
import {
  PREFETCH_LIMIT,
  formatBytes,
  chunkCacheKey,
  createWordCacheStore
} from "./storage/word-cache.js";
import {
  captureGdriveTokenFromHash,
  parseGdriveOAuthUrl,
  captureTalkCloudSessionFromHash,
  parseTalkCloudAuthUrl,
  hasTalkCloudDriveRefresh,
  renewGdriveTokenViaTalkCloud,
  buildApkReturnIntentUrl,
  buildApkReturnSchemeUrl,
  normalizeCloudSyncConfig,
  effectiveGdriveClientId,
  requestGdriveTokenViaGis,
  buildGdriveAuthUrl,
  isNativeApp,
  cloudSyncBadgeState
} from "./storage/cloud-sync.js";
import {
  initKvStore,
  kvGet,
  kvSet,
  getStorageEstimate
} from "./storage/idb-kv.js";
import { ensureWord, ensureChunk, ensureSentence, missingCacheLang } from "./model/normalize.js";
import {
  MODEL_TIMEOUT_MS,
  MODEL_TIMEOUT_TEXT,
  createLookupService
} from "./model/lookup.js";
import {
  qwenTtsProfile,
  qwenTtsEndpoint,
  createTtsController
} from "./features/tts.js";
import { createShareController } from "./features/share.js";
import { createThemeSalon } from "./features/theme-salon.js";
import { createPracticeFeature } from "./features/practice.js";
import { createWordbookBatchLoader } from "./features/wordbook-batch.js";
import { createRssService, formatRssDate } from "./features/rss.js";
import { createContextBubble } from "./features/context-bubble.js";
import { HOME_WIDGETS_ENABLED, buildWidgetSnapshot, normalizeDailyNotifyTime } from "./features/widget-snapshot.js";
import { createTranslatorView } from "./views/translator.js";
import { createStatusViews } from "./views/status.js";
import { createWordView } from "./views/word.js";
import { createChunkView } from "./views/chunk.js";
import { createSentenceView } from "./views/sentence.js";
import { createReverseView } from "./views/reverse.js";
import { createLayerController } from "./views/layers.js";
import { createSheetController } from "./views/sheets.js";
import { createSettingsSheet } from "./views/settings-sheet.js";
import { createHistorySheet } from "./views/history-sheet.js";
import { applyInputMode, createHomeView } from "./views/home.js";

(() => {
  "use strict";

  const DATA = window.TALK_DATA;
  const CONTENT = window.TALK_CONTENT;
  const LLM = window.TALK_LLM;
  const APP_VERSION = "1.0"; // display version
  const APP_BUILD = "414"; // cache-busting build, kept in step with ?v= and sw.js
  const actions = createActionRegistry();

  const app = document.getElementById("app");
  const screen = document.getElementById("screen");
  const layerRoot = document.getElementById("layer-root");
  const workspaceRoot = document.getElementById("workspace-root");
  const overlayRoot = document.getElementById("overlay-root");
  const cacheCorner = document.getElementById("cache-corner");
  const cloudCorner = document.getElementById("cloud-corner");
  const toastEl = document.getElementById("toast");

  function updateCloudCorner() {
    if (!cloudCorner) return;
    const badge = cloudSyncBadgeState(state.settings?.cloudSync);
    cloudCorner.hidden = !badge.visible;
    cloudCorner.classList.toggle("is-active", badge.status === "active");
    cloudCorner.classList.toggle("is-expired", badge.status === "expired");
    const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    const label = i18nT(badge.label || "云同步状态");
    cloudCorner.dataset.status = badge.status;
    cloudCorner.setAttribute("aria-label", label);
    cloudCorner.title = label;
  }

  // The cloud-sync badge lives in the top bar next to the settings entry (never in the
  // bottom-left corner, where it collided with composers and the wide-screen rail).
  // It is re-docked whenever a page re-renders its top bar; with no top bar it floats top-right.
  function dockCloudCorner() {
    if (!cloudCorner || !screen) return;
    const slot = screen.querySelector(".topbar .top-actions, .reverse-topbar .reverse-topbar-actions");
    if (slot) {
      if (cloudCorner.parentElement !== slot) slot.prepend(cloudCorner);
    } else if (app && cloudCorner.parentElement !== app) {
      app.appendChild(cloudCorner);
    }
  }
  if (cloudCorner && screen && typeof MutationObserver === "function") {
    let dockRaf = 0;
    new MutationObserver(() => {
      if (dockRaf) return;
      dockRaf = window.requestAnimationFrame(() => {
        dockRaf = 0;
        dockCloudCorner();
      });
    }).observe(screen, { childList: true, subtree: true });
    dockCloudCorner();
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const usableApiKey = (value) => LLM.usableApiKey(value);

  installGlobalErrorLogging();
  installPerfObserver();

  function copyFor(section) {
    const theme = window.TALK_THEME?.current?.() || { id: "paper", copyKey: null };
    const base = CONTENT[section] || {};
    const key = theme.copyKey || theme.id;
    const override = CONTENT.themeCopy?.[key]?.[section];
    return override ? { ...base, ...override } : base;
  }

  function uiLang() {
    const cur = window.TALK_I18N?.lang;
    return (cur === "pure-en" || cur === "en") ? cur : "zh";
  }

  function isEnglishUi() {
    const cur = uiLang();
    return cur === "en" || cur === "pure-en";
  }

  function tr(text) {
    return window.TALK_I18N?.t ? window.TALK_I18N.t(text) : text;
  }

  function langSuffix() {
    return "";
  }

  function englishDirective() {
    const cur = uiLang();
    if (cur === "pure-en") {
      return "\n\nCRITICAL — PURE ENGLISH IMMERSION MODE: Output MUST be 100% monolingual English with ZERO Chinese characters (no CJK characters anywhere). Write every human-readable explanation, nuance, note, memory hook, etymology, summary, tone, syntax, verdict, worked, gap, why, tag, gloss, subtitle, scene, and reading tip in crisp, idiomatic learner-dictionary English. For redundant Chinese-only translation slots where an English sentence/definition already exists (examples[].zh, senses[].zh, meaningZh, contrast.zh), return an empty string \"\". For standalone translation/gloss fields (word/chunk translation, sentence translation, titleZh, inContextZh, phrases[].zh), write a concise plain-English gloss or paraphrase instead of Chinese. Keep JSON keys, English headwords, phonetics, and pos abbreviations unchanged.";
    }
    if (cur !== "en") return "";
    return "\n\nIMPORTANT: The interface language is English. Write every human-readable string in English — translation, note, memory, zh, gloss, why, tag, summary, verdict, tone, structure, examples[].zh. Never contain Chinese characters. Keep JSON keys, English words, phonetics and pos abbreviations unchanged.";
  }

  function reverseIdFor(text) {
    const cur = uiLang();
    const tag = cur === "pure-en" ? "p" : cur === "en" ? "e" : "";
    return `r${hashText(normalizeSentence(text))}${tag}`;
  }

  function diagText() {
    return formatDiagText({
      version: `${APP_VERSION} (b${APP_BUILD})`,
      model: state.settings?.model || "",
      baseUrl: state.settings?.baseUrl || "",
      lastModelRaw: state.lastModelRaw
    });
  }

  function fullDiagText() {
    const cacheSum = typeof wordCacheSummary === "function" ? wordCacheSummary() : null;
    const wbStore = window.TALK_WORDBOOKS?.loadStore?.(state.saved);
    return formatFullDiagExport({
      version: `${APP_VERSION} (b${APP_BUILD})`,
      model: state.settings?.model || "",
      baseUrl: state.settings?.baseUrl || "",
      theme: window.TALK_THEME?.current?.()?.id || "paper",
      lang: uiLang(),
      nativeApp: isNativeAppShell(),
      counts: {
        cachedWords: cacheSum?.count ?? 0,
        savedWords: state.saved?.length ?? 0,
        cachedSentences: sentenceCache?.size ?? 0,
        books: wbStore?.books?.length ?? 0,
        docs: window.TALK_READER?.getDocCount?.() ?? 0
      },
      cacheTop: typeof topCachedWords === "function" ? topCachedWords(15, wordPerfShape) : [],
      lastModelRaw: state.lastModelRaw
    });
  }

  let lastTapMeta = null;
  let activeOpenPerf = null;

  function detectOpenSource(target) {
    if (!target || typeof target.closest !== "function") return "api";
    if (target.closest(".daily")) return "daily";
    if (target.closest(".recent, .home-recent")) return "recent";
    if (target.closest(".mood-card, .home-moods")) return "mood";
    if (target.closest(".poster-card, .salon")) return "salon";
    if (target.closest("#cache-dashboard")) return "cache-dash";
    if (target.closest(".sheet")) return "sheet";
    if (target.closest(".word-layer")) return "layer";
    return "ui";
  }

  function startOpenPerf(label, source = "ui") {
    const tClick = nowMs();
    const tap = lastTapMeta && (tClick - lastTapMeta.at) <= 6000 ? lastTapMeta : null;
    const perf = {
      word: String(label || "").trim().slice(0, 40),
      src: source,
      tTap: tap ? tap.at : tClick,
      tClick,
      tap2clk: tap ? roundMs(tClick - tap.at) : 0,
      mode: "unknown",
      push: false,
      inPlace: false,
      cache: 0,
      hist: 0,
      pushState: 0,
      html: 0,
      mount: 0,
      i18n: 0,
      sync: 0,
      raf1: 0,
      raf2: 0,
      subrow: 0,
      settled: 0,
      done: false
    };
    activeOpenPerf = perf;
    return perf;
  }

  function flushOpenPerf(perf, extra = {}) {
    if (!perf || perf.done) return;
    perf.done = true;
    if (activeOpenPerf === perf) activeOpenPerf = null;
    const endAt = nowMs();
    const settled = roundMs(endAt - perf.tClick);
    perf.settled = settled;
    const total = roundMs(endAt - perf.tTap);
    const slow = total >= 250 || perf.sync >= 100 || perf.raf2 >= 180 || perf.tap2clk >= 150;
    const lt = slow ? recentLongTasks(4500, endAt) : [];
    const tag = `${perf.src}·${perf.mode}${perf.push ? (perf.inPlace ? "·push-upd" : "·push") : "·screen"}`;
    const mDetail = perf.nodes
      ? ` [p=${perf.mParse} r=${perf.mRev} c=${perf.mCol} b=${perf.mBdr} a=${perf.mApp} h=${perf.mHook} ${perf.hlen}k/${perf.nodes}n]`
      : "";
    const summary = `${perf.word || "?"} [${tag}] total=${total}ms tap2clk=${perf.tap2clk} sync=${perf.sync} (cache=${perf.cache} html=${perf.html} mount=${perf.mount}${mDetail}) raf1=${perf.raf1} raf2=${perf.raf2}${lt.length ? ` lt=${lt.slice(-3).join(",")}` : ""}`;
    recordPerfTrace("perf.open", summary, {
      word: perf.word,
      src: perf.src,
      mode: perf.mode,
      push: perf.push,
      total,
      tap2clk: perf.tap2clk,
      sync: perf.sync,
      cache: perf.cache,
      hist: perf.hist,
      pushState: perf.pushState,
      html: perf.html,
      mount: perf.mount,
      ...(perf.nodes ? {
        hlen: perf.hlen,
        nodes: perf.nodes,
        mParse: perf.mParse,
        mRev: perf.mRev,
        mCol: perf.mCol,
        mBdr: perf.mBdr,
        mApp: perf.mApp,
        mHook: perf.mHook
      } : {}),
      ...(perf.shape ? { shape: perf.shape } : {}),
      i18n: perf.i18n,
      raf1: perf.raf1,
      raf2: perf.raf2,
      subrow: perf.subrow,
      settled,
      ...(lt.length ? { lt } : {}),
      ...extra
    }, { warn: slow, delayMs: 450 });
  }

  function updateScrollLock() {
    if (!screen) return;
    screen.classList.toggle(
      "is-locked",
      state.sheetOpen || state.workspaceOpen || Boolean(window.TALK_READER?.isDocOpen?.()) || state.wordLayers.length > 0
    );
  }

  let suppressNextPopstate = false;
  let activeViewTransition = null;
  let queuedRender = null;

  const state = {
    mode: "auto",
    settings: null,
    history: [],
    saved: [],
    route: { name: "home" },
    sheetOpen: false,
    sheetStack: [],
    wordLayers: [],
    draft: null,
    searchSeq: 0,
    loadingTimer: null,
    toastTimer: null,
    sheetCloseTimer: null,
    sheetOpenedAt: 0,
    settingsOpen: false,
    settingsTab: "model",
    settingsDirty: false,
    settingsSaveTimer: null,
    module: "dictionary",
    translatorSeq: 0,
    translatorMode: "auto",
    translatorStyles: (CONTENT.translator?.styles || []).map((style) => style.id),
    workspaceOpen: false,
    themeDeck: null,
    themeDecks: [],
    themeDisplay: [],
    themeIndex: 0,
    themeGenerating: false,
    themeSeq: 0,
    lastTranslationInput: "",
    lastTranslationResult: null,
    lastAttempt: null,
    openKey: 0,
    moodOffset: 0,
    installPrompt: null
  };

  /* ============================================================
     Stores, services & view controllers
     ============================================================ */

  const settingsStore = createSettingsStore({ state, data: DATA, llm: LLM, toast });
  const {
    activeProfile,
    profileSupportsThinking,
    syncDraftProfile,
    loadSettings,
    persistSettings,
    unlockStoredKeys,
    hadPlainKeys,
    hasModelConfig,
    loadHistory,
    persistHistory,
    addHistory,
    loadSaved,
    persistSaved,
    syncSavedFromWordbooks,
    parseSavedEntry,
    findSavedIndex,
    isSavedKey
  } = settingsStore;

  state.settings = loadSettings();
  state.history = loadHistory();
  state.saved = loadSaved();

  const cacheStore = createWordCacheStore({
    state,
    data: DATA,
    appEl: app,
    cacheCornerEl: cacheCorner,
    uiLang,
    langSuffix,
    renderCacheContent: () => sheets.renderCacheContent(),
    onCacheMutated: () => syncNativeWidgetSnapshot(),
    toast
  });
  const {
    sentenceCache,
    initWordStore,
    removeWordRecord,
    deleteWordCacheFor,
    pruneWordCache,
    clearWordStore,
    sentenceKey,
    cacheGetSentence,
    cacheFindSentenceByText,
    cacheHasSentenceText,
    cachePutSentence,
    removeSentenceRecord,
    clearSentenceCache,
    cacheGetWord,
    cachePutWord,
    cacheGetChunk,
    cachePutChunk,
    exportWordCache,
    importWordCache,
    readAllRecords,
    exportAllRecords,
    applySyncedRecords,
    readAllSentenceRecords,
    exportAllSentenceRecords,
    applySyncedSentenceRecords,
    wordCacheSummary,
    wordCacheStats,
    wordCacheEstimate,
    cachedWordRecords,
    getWordRecordBytes,
    topCachedWords,
    isWordCached,
    applyCacheDisplay,
    refreshCacheBorders: rawRefreshCacheBorders,
    updateCacheCorner,
    hideCacheCorner
  } = cacheStore;

  let widgetSyncTimer = 0;
  let lastWidgetSnapshotSig = "";
  function collectWidgetSnapshot() {
    return buildWidgetSnapshot({
      lang: window.TALK_I18N?.lang || state.settings?.lang || "zh",
      themeId: window.TALK_THEME?.current?.().id || "paper",
      wordbooks: window.TALK_WORDBOOKS?.listBooks?.() || [],
      cachedWords: cachedWordRecords(),
      cachedSentences: [...sentenceCache.values()],
      lookupChunk: (phrase) => cacheGetChunk(phrase),
      builtinWords: DATA.words || {},
      builtinSentences: DATA.sentences || [],
      builtinDailyKeys: DATA.dailyWords || [],
      readerDocCount: window.TALK_READER?.getDocCount?.() || 0,
      boundBookId: state.settings?.widgetBoundBookId || window.TALK_NATIVE_WIDGET?.getBoundBookId?.() || ""
    });
  }

  function syncNativeWidgetSnapshot({ immediate = false } = {}) {
    if (!HOME_WIDGETS_ENABLED && !state.settings?.dailyNotifyEnabled) return;
    const hasNative = Boolean(window.TALK_NATIVE_WIDGET?.isAvailable?.());
    const hasHook = typeof window.__TALK_WIDGET_HOOK__ === "function";
    if (!hasNative && !hasHook) return;
    window.clearTimeout(widgetSyncTimer);
    const flush = () => {
      widgetSyncTimer = 0;
      try {
        const snapshot = collectWidgetSnapshot();
        const sig = JSON.stringify(snapshot);
        if (!immediate && sig === lastWidgetSnapshotSig) return;
        lastWidgetSnapshotSig = sig;
        if (hasNative) window.TALK_NATIVE_WIDGET.pushSnapshot(snapshot);
        if (hasHook) window.__TALK_WIDGET_HOOK__(snapshot);
      } catch (error) {
        console.warn("Widget snapshot sync skipped.", error);
      }
    };
    if (immediate) flush();
    else widgetSyncTimer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(flush, { timeout: 1000 });
      } else {
        flush();
      }
    }, 1000);
  }

  function syncNativeNotificationSchedule() {
    if (!window.TALK_NATIVE_WIDGET?.isAvailable?.()) return;
    const enabled = Boolean(state.settings?.dailyNotifyEnabled);
    const time = normalizeDailyNotifyTime(state.settings?.dailyNotifyTime || "08:00");
    window.TALK_NATIVE_WIDGET.syncNotification({ enabled, time });
  }

  function refreshCacheBorders(...args) {
    rawRefreshCacheBorders(...args);
  }

  const lookup = createLookupService({
    state,
    data: DATA,
    llm: LLM,
    englishDirective,
    reverseIdFor,
    sentenceLevelOf,
    exampleStyleFor,
    themesMissingExamples,
    hasModelConfig,
    isWordCached,
    cacheGetWord,
    cachePutWord,
    cacheGetChunk,
    cachePutChunk,
    cacheGetSentence,
    cachePutSentence,
    sentenceKey,
    cacheGetReverseFirst: (...args) => reverseView.cacheGetReverseFirst(...args),
    updateReverseStream: (...args) => reverseView.updateReverseStream(...args),
    updateExamplesBlock: (...args) => wordView.updateExamplesBlock(...args),
    refreshCacheBorders,
    updateCacheCorner,
    hideCacheCorner
  });
  const {
    reverseBudget,
    reverseZoneName,
    reverseStyleName,
    modelLookup,
    lookupWordDeduped,
    schedulePrefetch,
    cancelPrefetch,
    scheduleThemeExamples,
    fillThemeExamples,
    fillSenseExample,
    fillWordbookSenseExamplesBatch,
    supplementEntryLang,
    updateStreamPreview,
    callWordbookAi
  } = lookup;

  const tts = createTtsController({
    state,
    usableApiKey,
    toast
  });
  const { stopSpeech, getAudioStats, clearAudioCache, refreshTtsError, speakText } = tts;

  let wordAutoSpeakTimer = 0;
  let lastAutoSpokenKey = "";
  let lastAutoSpokenAt = 0;

  function cancelWordAutoSpeak({ resetDedupe = false, stop = false } = {}) {
    if (wordAutoSpeakTimer) {
      window.clearTimeout(wordAutoSpeakTimer);
      wordAutoSpeakTimer = 0;
    }
    if (resetDedupe) lastAutoSpokenKey = "";
    if (stop) stopSpeech();
  }

  function scheduleWordAutoSpeak(wordText, { guard = null, force = false } = {}) {
    cancelWordAutoSpeak();
    const clean = String(wordText || "").trim();
    if (!clean || !state.settings?.deckAutoSpeak || typeof speakText !== "function") return;
    const norm = normalizeWord(clean) || clean.toLowerCase();
    if (!force && norm === lastAutoSpokenKey && Date.now() - lastAutoSpokenAt < 1200) return;
    wordAutoSpeakTimer = window.setTimeout(() => {
      wordAutoSpeakTimer = 0;
      if (!state.settings?.deckAutoSpeak) return;
      if (typeof guard === "function" && !guard()) return;
      lastAutoSpokenKey = norm;
      lastAutoSpokenAt = Date.now();
      void speakText(clean, null, state.settings, { silent: true });
    }, 180);
  }

  const sheets = createSheetController({
    state,
    overlayRoot,
    data: DATA,
    reduceMotion,
    updateScrollLock,
    flushSettingsDraft: () => settingsSheet.flushSettingsDraft(),
    onSheetClose: () => settingsSheetRef?.clearSyncPending?.(),
    renderSettingsContent: () => settingsSheet.renderSettingsContent(),
    wordCacheStats,
    wordCacheEstimate,
    getAudioStats,
    getStorageEstimate,
    formatBytes,
    clearWordStore,
    clearAudioCache,
    exportWordCache,
    refreshCacheBorders,
    activeWordData,
    schedulePrefetch,
    toast
  });
  const { openSheetShell, closeSheet, refreshCacheUi } = sheets;

  const share = createShareController({
    state,
    screen,
    activeWordData,
    getChunk,
    getSentence,
    exampleForTheme,
    openSheetShell,
    toast
  });

  const themeSalon = createThemeSalon({
    state,
    content: CONTENT,
    llm: LLM,
    copyFor,
    uiLang,
    englishDirective,
    getWordbookBooks: () => window.TALK_WORDBOOKS?.listBooks?.() || [],
    hasModelConfig,
    openSheetShell,
    closeSheet,
    renderSettingsContent: () => settingsSheet.renderSettingsContent(),
    onCacheCleared: () => invalidateHomePane(),
    formatBytes,
    toast
  });
  const {
    initThemeStore,
    currentThemeDeck,
    themeSalonMarkup,
    syncPendingDailySalon,
    ensureDailyEdition,
    scheduleDailyEdition,
    renderThemeCacheStats,
    themeCacheStatsSync
  } = themeSalon;

  const translator = createTranslatorView({
    state,
    workspaceRoot,
    overlayRoot,
    llm: LLM,
    styles: CONTENT.translator?.styles || [],
    systemPrompt: window.TALK_PROMPTS.translator,
    modelTimeoutMs: MODEL_TIMEOUT_MS,
    modelTimeoutText: MODEL_TIMEOUT_TEXT,
    copyFor,
    uiLang,
    kvGet,
    kvSet,
    englishDirective,
    hasModelConfig,
    homeTopbar,
    applyInputMode,
    updateScrollLock,
    queueReveal,
    openSheetShell,
    addHistory,
    toast
  });
  const {
    translatorPage,
    openTranslationWorkspace,
    closeTranslationWorkspace,
    syncTranslatorInputsFromWorkspace,
    updateTranslatorLanguage,
    updateTranslatorStyleControls,
    runTranslation
  } = translator;

  const statusViews = createStatusViews({
    state,
    data: DATA,
    backTopbar,
    runSearch,
    lookupDemo,
    addHistory,
    navigate,
    toast
  });
  const { loadingBody, loadingPage, missPage, errorPage } = statusViews;

  const practiceFeature = createPracticeFeature({
    state,
    llm: LLM,
    kvGet,
    kvSet,
    hasModelConfig,
    englishDirective,
    toast
  });
  const { practiceBlockHtml, submitPracticeForm } = practiceFeature;

  const wordView = createWordView({
    state,
    screen,
    data: DATA,
    reduceMotion,
    backTopbar,
    layerTopbar,
    isSavedKey,
    hasModelConfig,
    exampleForTheme,
    themesMissingExamples,
    fillThemeExamples,
    fillSenseExample,
    activeWordData,
    getActiveSurface,
    removeWordRecord,
    deleteWordCacheFor,
    hydrateLayerWithModel: (...args) => layers.hydrateLayerWithModel(...args),
    runSearch,
    scrollScreenTo,
    applyCacheDisplay,
    refreshCacheBorders,
    persistSettings,
    refreshThemedPage,
    practiceBlockHtml,
    closeTopWordLayer: () => layers.popWordLayer(),
    goBack,
    toast
  });
  const { moveWordPos, wordPage } = wordView;

  const chunkView = createChunkView({
    state,
    copyFor,
    backTopbar,
    layerTopbar,
    isSavedKey,
    hasModelConfig,
    activeWordData,
    getActiveSurface,
    chunkCacheKey,
    removeWordRecord,
    hydrateChunkLayer: (...args) => layers.hydrateChunkLayer(...args),
    openSentenceLayer: (...args) => layers.openSentenceLayer(...args),
    runSearch,
    practiceBlockHtml,
    refreshCacheBorders,
    closeTopWordLayer: () => layers.popWordLayer(),
    goBack,
    toast
  });
  const { chunkPage } = chunkView;

  const sentenceView = createSentenceView({
    state,
    data: DATA,
    backTopbar,
    layerTopbar,
    isSavedKey,
    hasModelConfig,
    openSheetShell,
    cacheGetChunk,
    navigate,
    runSearch,
    getActiveSurface,
    sentenceLevelOf,
    sentenceKey,
    removeSentenceRecord,
    clearSentenceCache,
    refreshCacheUi: () => sheets.refreshCacheUi(),
    hydrateSentenceLayer: (...args) => layers.hydrateSentenceLayer(...args),
    openChunkLayer: (...args) => layers.openChunkLayer(...args),
    closeTopWordLayer: () => layers.popWordLayer(),
    toast
  });
  const { sentencePage } = sentenceView;

  const reverseView = createReverseView({
    state,
    copyFor,
    uiLang,
    kvGet,
    kvSet,
    reverseIdFor,
    reverseBudget,
    reverseStyleName,
    modelLookup,
    closeAllWordLayers: (...args) => layers.closeAllWordLayers(...args),
    openReverseLayer: (...args) => layers.openReverseLayer(...args),
    openWordLayer: (...args) => layers.openWordLayer(...args),
    openChunkLayer: (...args) => layers.openChunkLayer(...args),
    openSentenceLayer: (...args) => layers.openSentenceLayer(...args),
    captureReturnOrigin: () => ({
      route: state.route ? { ...state.route } : { name: "home" },
      scrollTop: screen?.scrollTop || 0,
      layers: layers.snapshotWordLayers()
    }),
    closeSheet,
    navigate,
    runSearch,
    openHistorySheet: (...args) => historySheet.openHistorySheet(...args),
    captureHistorySheetOrigin: () => historySheet.captureSheetOrigin?.() || null,
    renderHistoryContent: () => historySheet.renderHistoryContent(),
    clearReturnSheetOrigins: () => clearReturnSheetOrigins(),
    persistSettings,
    toast
  });
  const {
    loadReverseThread,
    listReverseThreads,
    reversePage,
    startReverse,
    submitReverseComposer,
    gotoReverseAnchor
  } = reverseView;

  const layers = createLayerController({
    state,
    layerRoot,
    data: DATA,
    reduceMotion,
    modelTimeoutText: MODEL_TIMEOUT_TEXT,
    layerTopbar,
    loadingBody,
    wordPage,
    chunkPage,
    sentencePage,
    getWord,
    getSentence,
    cacheGetWord,
    cacheGetChunk,
    cacheGetSentence,
    readAllRecords,
    readAllSentenceRecords,
    exportAllRecords,
    exportAllSentenceRecords,
    persistSettings,
    sentenceLevelOf,
    sentenceKey,
    activeProfile,
    applyProfileToSettings,
    hasModelConfig,
    lookupWordDeduped,
    modelLookup,
    supplementEntryLang,
    parseSavedEntry,
    addHistory,
    closeSheet,
    enhanceWordColumns,
    syncWordSubrows,
    applyCacheDisplay,
    refreshCacheBorders,
    schedulePrefetch,
    updateCacheCorner,
    hideCacheCorner,
    updateScrollLock,
    syncAllSaveButtons,
    abortReverseStream: () => reverseView.abortReverseStream?.(),
    speakText,
    stopSpeech,
    toast
  });
  const {
    openWordLayer,
    openChunkLayer,
    openSentenceLayer,
    openWordbookDeck,
    stepActiveDeck,
    handleDeckQuizKeydown,
    popWordLayer,
    closeAllWordLayers
  } = layers;

  let settingsSheetRef = null;
  let homeViewRef = null;
  const rssService = createRssService({
    kvGet,
    kvSet,
    onChange: () => {
      settingsSheetRef?.refreshRssSettingsCard?.();
      invalidateHomePane();
      homeViewRef?.refreshHomeRss?.();
      window.TALK_READER?.refreshRss?.();
    }
  });

  const settingsSheet = createSettingsSheet({
    state,
    overlayRoot,
    llm: LLM,
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
    providerTemplates: PROVIDER_TEMPLATES,
    customTemplate: CUSTOM_TEMPLATE,
    detailLevels: DETAIL_LEVELS,
    sentenceLevels: SENTENCE_LEVELS,
    prefetchLimit: PREFETCH_LIMIT,
    sentenceCache,
    copyFor,
    openSheetShell,
    closeSheet,
    activeProfile,
    applyProfileToSettings,
    syncDraftProfile,
    profileSupportsThinking,
    hasModelConfig,
    persistSettings,
    applyCacheDisplay,
    refreshCacheBorders,
    activeWordData,
    schedulePrefetch,
    hydrateLayerWithModel: (...args) => layers.hydrateLayer(...args),
    sentenceLevelOf,
    reverseZoneName,
    exampleStyleFor,
    saveExampleStyles,
    wordCacheSummary,
    wordCacheStats,
    exportAllRecords,
    applySyncedRecords,
    exportAllSentenceRecords,
    applySyncedSentenceRecords,
    syncSavedFromWordbooks,
    themeCacheStatsSync,
    formatBytes,
    diagText,
    fullDiagText,
    refreshTtsError,
    renderThemeCacheStats,
    applyContentCopy,
    refreshThemedPage,
    getWord,
    scheduleThemeExamples,
    rssService,
    onCloudSyncChanged: updateCloudCorner,
    onLangChange: handleLanguageSwitch,
    onSettingsCommitted: (nextSettings) => {
      syncNativeWidgetSnapshot({ immediate: true });
      syncNativeNotificationSchedule();
      if (nextSettings?.dailyNotifyEnabled && window.TALK_NATIVE_WIDGET?.isAvailable?.()) {
        const perm = window.TALK_NATIVE_WIDGET.getNotificationPermission();
        if (perm === "denied") {
          toast("请在系统设置中为 talk. 开启通知权限");
        }
      }
    },
    onDailyNotifyTest: () => {
      if (!window.TALK_NATIVE_WIDGET?.isAvailable?.()) {
        toast("仅在 Android APK 中支持本地系统通知");
        return;
      }
      syncNativeWidgetSnapshot({ immediate: true });
      const res = window.TALK_NATIVE_WIDGET.sendTestNotification();
      if (res === "ok") toast("已发送今日一词测试通知");
      else if (res === "permission_requested") toast("请在系统弹窗中允许通知权限");
      else toast("请在系统设置中为 talk. 开启通知权限");
    },
    toast
  });
  settingsSheetRef = settingsSheet;
  const { scheduleSettingsCommit, commitSettingsDraft } = settingsSheet;

  let historySheet = null;
  const wordbookBatchLoader = createWordbookBatchLoader({
    state,
    parseSavedEntry,
    isTermLocallyCached: (term) => historySheet?.isTermLocallyCached?.(term) || false,
    getCachedWordEntry: (word) => cacheGetWord(word),
    hasModelConfig,
    activeProfile,
    applyProfileToSettings,
    lookupWordDeduped,
    modelLookup,
    fillWordbookSenseExamplesBatch,
    refreshCacheBorders,
    onUpdate: (bookId) => historySheet?.refreshBatchProgress?.(bookId)
  });

  historySheet = createHistorySheet({
    state,
    data: DATA,
    openSheetShell,
    closeSheet,
    listReverseThreads,
    syncSavedFromWordbooks,
    parseSavedEntry,
    findSavedIndex,
    persistSaved,
    persistHistory,
    cacheGetWord,
    cacheGetChunk,
    cacheFindSentenceByText,
    cacheHasSentenceText,
    hasModelConfig,
    callWordbookAi,
    batchLoader: wordbookBatchLoader,
    openWordbookDeck,
    navigate,
    runSearch,
    openWordLayer,
    restoreSheetOrigin: (...args) => restoreSheetOrigin(...args),
    toast
  });
  const { openHistorySheet, isTermLocallyCached, updateWordbookImportHint } = historySheet;

  const homeView = createHomeView({
    state,
    data: DATA,
    copyFor,
    sanitizeHistory,
    homeTopbar,
    themeSalonMarkup,
    currentThemeDeck,
    cachedWordRecords,
    getWordbookTerms: () => window.TALK_WORDBOOKS?.allTermsFlat?.() || [],
    getPinnedRssLatest: () => rssService.getPinnedLatest()
  });
  homeViewRef = homeView;
  const { renderMoods, homePage } = homeView;

  const contextBubble = createContextBubble({
    state,
    data: DATA,
    llm: LLM,
    activeProfile,
    applyProfileToSettings,
    hasModelConfig,
    isWordCached,
    cacheGetWord,
    speakText,
    openWordLayer,
    openChunkLayer,
    onSuppressClick: (ms) => {
      suppressClickUntil = Math.max(suppressClickUntil, Date.now() + Number(ms || 600));
    }
  });

  function openReaderWithArticle(article) {
    if (!article) return;
    closeSheet({ immediate: true });
    closeAllWordLayers({ immediate: true });
    navigate({ name: "reader" }, { replace: false, instant: true, moduleSwitch: true });
    window.setTimeout(() => {
      void window.TALK_READER?.openArticle?.(article);
    }, 60);
  }

  function applyL2FirstMode() {
    // Pure English is already monolingual: "English first" has nothing to mask there.
    const on = !window.TALK_I18N?.isPureEnglish && Boolean(state.settings?.l2First);
    app?.classList.toggle("is-l2-first", on);
    $$('[data-action="toggle-l2-first"]').forEach((btn) => {
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    if (!on) {
      $$("[data-l2-mask].is-l2-revealed").forEach((el) => el.classList.remove("is-l2-revealed"));
    }
  }

  actions.register({
    ...tts.actions,
    ...sheets.actions,
    ...share.actions,
    ...themeSalon.actions,
    ...practiceFeature.actions,
    ...translator.actions,
    ...statusViews.actions,
    ...wordView.actions,
    ...chunkView.actions,
    ...sentenceView.actions,
    ...reverseView.actions,
    ...layers.actions,
    ...settingsSheet.actions,
    ...historySheet.actions,
    async "rss-refresh-home"({ event }) {
      event.preventDefault();
      const pinnedId = rssService.getState().pinnedFeedId;
      if (!pinnedId) return;
      const res = await rssService.refreshFeed(pinnedId);
      toast(res.ok ? `已刷新 · ${res.count || 0} 篇文章` : (res.error || "刷新失败"));
    },
    "rss-open-reader"({ event, target }) {
      event.preventDefault();
      const feedId = target.dataset.feedId || "";
      const articleId = target.dataset.articleId || "";
      const list = rssService.getAllArticles({ feedId: feedId || "all" });
      const article = list.find((item) => item.id === articleId) || list[0];
      if (!article) {
        toast("未找到该篇文章，请先刷新订阅");
        return;
      }
      openReaderWithArticle(article);
    },
    "toggle-l2-first"({ event }) {
      event.preventDefault();
      tapFeedback();
      const next = !Boolean(state.settings?.l2First);
      state.settings = { ...(state.settings || {}), l2First: next };
      if (state.draft) state.draft.l2First = next;
      persistSettings(state.settings);
      applyL2FirstMode();
      toast(next ? "已开启先英后中 · 轻点中文可掀开" : "已恢复常规双语显示");
    },
    home({ event }) {
      event.preventDefault();
      tapFeedback();
      clearReturnSheetOrigins();
      navigate({ name: "home" }, { direction: "back" });
    },
    back({ event }) {
      event.preventDefault();
      goBack();
    },
    "cache-status"({ event }) {
      event.preventDefault();
      toast(cacheCorner?.dataset.label || "缓存状态");
    },
    async "cloud-status"({ event }) {
      event.preventDefault();
      tapFeedback();
      const cfg = normalizeCloudSyncConfig(state.settings?.cloudSync);
      const badge = cloudSyncBadgeState(cfg);
      if (badge.status === "expired" && badge.provider === "gdrive") {
        const clientId = effectiveGdriveClientId(cfg);
        if (clientId) {
          if (isNativeApp()) {
            window.location.href = buildGdriveAuthUrl(clientId, "", { silent: true, nativeApk: true });
            return;
          }
          cloudCorner?.classList.add("is-syncing");
          try {
            const renewed = await requestGdriveTokenViaGis(clientId, { silent: true });
            cfg.gdriveAccessToken = renewed.accessToken;
            cfg.gdriveTokenExpiresAt = renewed.expiresAt;
            cfg.gdriveAuthorized = true;
            state.settings.cloudSync = cfg;
            if (state.draft) state.draft.cloudSync = cfg;
            persistSettings(state.settings);
            updateCloudCorner();
            toast("Google 云同步已续期");
            return;
          } catch (_) {
            // Fall through to Settings -> Data if silent renewal wasn't possible.
          } finally {
            cloudCorner?.classList.remove("is-syncing");
          }
        }
      }
      state.settingsTab = "data";
      settingsSheet.openSettingsSheet();
    },
    module({ event, target }) {
      event.preventDefault();
      const rawMod = target.dataset.module;
      const module = rawMod === "translator" ? "translator" : rawMod === "reader" ? "reader" : "dictionary";
      clearReturnSheetOrigins();
      if (module === state.module) {
        if (state.sheetOpen) {
          tapFeedback();
          closeSheet();
          return;
        }
        if (module === "reader") {
          const hadOverlay = Boolean(state.wordLayers.length || window.TALK_READER?.hasOpenModal?.() || window.TALK_READER?.isDocOpen?.());
          if (hadOverlay) {
            tapFeedback();
            closeAllWordLayers({ immediate: true });
            window.TALK_READER?.closeAllModals?.();
            window.TALK_READER?.closeDoc?.();
            return;
          }
        } else if (module === "translator") {
          if (state.workspaceOpen || state.wordLayers.length) {
            tapFeedback();
            closeAllWordLayers({ immediate: true });
            if (state.workspaceOpen) closeTranslationWorkspace();
            return;
          }
        } else {
          if (state.wordLayers.length || (state.route && state.route.name !== "home")) {
            tapFeedback();
            closeAllWordLayers({ immediate: false });
            if (state.route && state.route.name !== "home") {
              navigate({ name: "home" }, { direction: "back" });
            }
            return;
          }
        }
        if (screen && screen.scrollTop > 16) scrollScreenTo(0, false);
        return;
      }
      tapFeedback();
      closeAllWordLayers({ immediate: true });
      if (module === "translator") navigate({ name: "translator" }, { replace: false, instant: true, moduleSwitch: true });
      else if (module === "reader") navigate({ name: "reader" }, { replace: false, instant: true, moduleSwitch: true });
      else navigate({ name: "home" }, { replace: false, instant: true, moduleSwitch: true });
    },
    mode({ event, target }) {
      event.preventDefault();
      state.mode = target.dataset.mode || "auto";
      $$(".mode-btn", screen).forEach((button) => {
        const active = button.dataset.mode === state.mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      updateSearchMeta({ syncPlaceholder: true });
    },
    lookup({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const query = target.dataset.query || "";
      startOpenPerf(query, detectOpenSource(target));
      const returnSheet = target?.closest?.("#cache-dashboard") ? captureCacheSheetOrigin() : null;
      closeSheet({ immediate: true });
      runSearch(query, target.dataset.type || "auto", returnSheet ? { returnSheet } : {});
    },
    word({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const word = target.dataset.word || "";
      startOpenPerf(word, detectOpenSource(target));
      const returnSheet = target?.closest?.("#cache-dashboard") ? captureCacheSheetOrigin() : null;
      openWordRoute(word, returnSheet ? { returnSheet } : {});
    },
    save({ event, target }) {
      event.preventDefault();
      toggleSaved(target);
    },
    copy({ event }) {
      event.preventDefault();
      copyCurrentPage();
    },
    "copy-text"({ event, target }) {
      event.preventDefault();
      const text = target.dataset.copyText ?? target.dataset.copy ?? "";
      if (!text) return;
      void copyText(text).then((copied) => toast(copied ? "已复制" : "这个浏览器不允许复制"));
    },
    "shuffle-moods"({ event }) {
      event.preventDefault();
      state.moodOffset += 3;
      renderMoods();
      tapFeedback();
    }
  });

  /* ============================================================
     Routing & transitions
     ============================================================ */

  function routeHash(route) {
    if (route.name === "word") return `#/word/${encodeURIComponent(route.word || "")}`;
    if (route.name === "sentence") return `#/sentence/${encodeURIComponent(route.id || route.result?.id || "")}`;
    if (route.name === "chunk") return `#/chunk/${encodeURIComponent(chunkSlug(route.query || route.result?.chunk || ""))}`;
    if (route.name === "reverse") return `#/reverse/${encodeURIComponent(route.id || route.result?.id || "")}`;
    if (route.name === "translator") return "#/translate";
    if (route.name === "reader") return "#/reader";
    if (route.name === "loading") return "#/search";
    if (route.name === "miss" || route.name === "error") {
      return `#/search?q=${encodeURIComponent(route.query || "")}&type=${encodeURIComponent(route.type || "auto")}`;
    }
    return "#/";
  }

  function routeFromHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    if (!raw) return { name: "home" };
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded.startsWith("word/")) {
        const word = normalizeWord(decoded.slice(5));
        if (DATA.words[word]) return { name: "word", word, result: DATA.words[word] };
        if (word && cacheGetWord(word)) return { name: "word", word };
      }
      if (decoded.startsWith("sentence/")) {
        const id = decoded.slice(9);
        const result = DATA.sentences.find((item) => item.id === id);
        if (result) return { name: "sentence", id, result };
        if (id.startsWith("model-")) return { name: "sentence", id };
      }
      if (decoded.startsWith("chunk/")) {
        const query = chunkFromSlug(decoded.slice(6));
        if (query) return { name: "chunk", query };
      }
      if (decoded === "reverse") return { name: "reverse", id: "" };
      if (decoded.startsWith("reverse/")) {
        const id = decoded.slice(8);
        if (id) return { name: "reverse", id };
      }
      if (decoded === "translate" || decoded === "translator") return { name: "translator" };
      if (decoded === "reader") return { name: "reader" };
    } catch (_) {
      return { name: "home" };
    }
    return { name: "home" };
  }

  let currentHistoryDepth = 0;
  const routeSheetOrigins = new Map();

  function captureCacheSheetOrigin() {
    if (!state.sheetOpen || !$("#cache-dashboard")) return null;
    const scroller = $("#sheet-scroll");
    return {
      type: "cache",
      fromSettings: Boolean(state.settingsOpen),
      settingsTab: state.settingsTab || "data",
      scrollTop: scroller ? scroller.scrollTop : 0
    };
  }

  function clearReturnSheetOrigins() {
    routeSheetOrigins.clear();
    nativePushStack.forEach((rec) => { if (rec) rec.returnSheet = null; });
  }

  function restoreSheetOrigin(origin) {
    if (!origin) return;
    if (origin.type === "history") {
      historySheet?.restoreSheetOrigin?.(origin);
      return;
    }
    if (origin.type === "cache") {
      if (origin.fromSettings) {
        state.settingsOpen = true;
        state.settingsTab = origin.settingsTab || "data";
      }
      sheets?.openCacheSheet?.();
      if (Number.isFinite(origin.scrollTop) && origin.scrollTop > 0) {
        window.setTimeout(() => {
          const scroller = $("#sheet-scroll");
          if (scroller) scroller.scrollTop = origin.scrollTop;
        }, 60);
      }
    }
  }

  function navigate(route, { replace = false, instant = false, direction = "forward", moduleSwitch = false, restoreReturn = false, fromSearchToken = 0, preserveOverlays = false, returnSheet = null } = {}) {
    // External navigation away from a pending search cancels any in-flight runSearch hijack.
    if (route?.name !== "loading" && !fromSearchToken) {
      state.searchSeq += 1;
      clearLoadingTimer();
    }
    const currentDepth = Number(history.state?.depth) || 0;
    const depth = replace ? currentDepth : route.name === "home" ? 0 : currentDepth + 1;
    currentHistoryDepth = depth;
    if (returnSheet) {
      routeSheetOrigins.set(depth, returnSheet);
    } else if (!replace && direction === "forward") {
      for (const k of routeSheetOrigins.keys()) {
        if (k >= depth) routeSheetOrigins.delete(k);
      }
    }
    const histRoute = (route && route.result && (route.name === "word" || route.name === "chunk") && route.result.cached)
      ? { ...route, result: null }
      : route;
    const histState = { route: histRoute, depth };
    const tPushState0 = activeOpenPerf ? nowMs() : 0;
    try {
      if (replace) history.replaceState(histState, "", routeHash(route));
      else history.pushState(histState, "", routeHash(route));
    } catch (_) {
      /* History can fail in private frames. The screen still works. */
    }
    if (activeOpenPerf) activeOpenPerf.pushState = roundMs(nowMs() - tPushState0);
    if (direction === "back" && route.name === "home") setRevealMode("instant-top");
    renderRoute(route, direction, { instant, moduleSwitch, restoreReturn, preserveOverlays, replace, returnSheet });
  }

  function maybeSupplementRoute(kind, query, data, route) {
    if (!data || data.source === "demo" || !hasModelConfig()) return;
    const lang = uiLang();
    if (!missingCacheLang(kind, data, lang)) return;
    void supplementEntryLang(kind, query, data, lang)
      .then((enriched) => {
        if (!enriched || state.route !== route || state.workspaceOpen || window.TALK_READER?.isDocOpen?.()) return;
        route.result = enriched;
        refreshThemedPage();
      })
      .catch(() => { /* keep existing display when supplement fails offline */ });
  }

  function resetNativePushState() {
    nativePushStack.length = 0;
    nativePushRecord = null;
    app?.classList.remove("has-push-layer");
  }

  function closeNonPushLayersImmediate() {
    let safety = state.wordLayers.length + 2;
    while (safety-- > 0 && state.wordLayers.length && !nativePushStack.includes(state.wordLayers[state.wordLayers.length - 1])) {
      const top = state.wordLayers[state.wordLayers.length - 1];
      popWordLayer({ fromSwipe: true });
      if (top?.el?.isConnected) top.el.remove();
    }
  }

  function handleLanguageSwitch() {
    applyContentCopy();
    applyInputMode();
    if (nativePushRecord?.el?.isConnected) {
      closeNonPushLayersImmediate();
    } else {
      resetNativePushState();
      closeAllWordLayers({ immediate: true });
    }
    state.lastTranslationResult = null;
    if (state.workspaceOpen && state.module === "translator") {
      translator.renderWorkspace?.();
    }
    if (state.module === "reader") {
      void window.TALK_READER?.onLangChange?.();
    }
    const route = state.route;
    if (route) {
      if (route.name === "home" || route.name === "translator") {
        refreshThemedPage();
      } else if (route.name === "word" && route.word) {
        const key = normalizeWord(route.word);
        const hit = cacheGetWord(key) || DATA.words[key] || null;
        if (hit) {
          route.result = hit;
          refreshThemedPage();
          maybeSupplementRoute("word", route.word, hit, route);
        } else if (hasModelConfig()) {
          void runSearch(route.word, "word", { replace: true });
        } else {
          refreshThemedPage();
        }
      } else if (route.name === "chunk") {
        const phrase = route.query || route.result?.chunk || "";
        const hit = phrase ? (cacheGetChunk(phrase) || DATA.chunks?.[chunkSlug(phrase)] || null) : null;
        if (hit) {
          route.result = hit;
          refreshThemedPage();
          maybeSupplementRoute("chunk", phrase, hit, route);
        } else if (phrase && hasModelConfig()) {
          void runSearch(phrase, "chunk", { replace: true });
        } else {
          refreshThemedPage();
        }
      } else if (route.name === "sentence") {
        const sentQuery = route.query || route.result?.text || getSentence(route)?.text || "";
        if (route.result || getSentence(route)) {
          refreshThemedPage();
          if (sentQuery) maybeSupplementRoute("sentence", sentQuery, route.result || getSentence(route), route);
        } else if (sentQuery && hasModelConfig()) {
          void runSearch(sentQuery, "sentence", { replace: true });
        } else {
          refreshThemedPage();
        }
      } else if (route.name === "reverse") {
        const firstUserTurn = Array.isArray(state.reverseThread)
          ? state.reverseThread.find((turn) => turn && turn.role === "user" && (turn.content || turn.text))
          : null;
        const query = route.query || firstUserTurn?.content || firstUserTurn?.text || state.reverseTitle || "";
        state.reverseThread = null;
        const nextId = query ? reverseIdFor(query) : "";
        const saved = nextId ? loadReverseThread(nextId) : null;
        if (saved?.messages?.length) {
          state.reverseThreadId = saved.id;
          state.reverseThread = saved.messages.map((turn) => ({ ...turn }));
          state.reverseBudget = Number(saved.budget) || state.reverseBudget;
          state.reverseStyle = saved.style || state.reverseStyle;
          route.id = nextId;
          refreshThemedPage();
        } else if (query && hasModelConfig()) {
          void runSearch(query, "reverse", { replace: true });
        } else {
          resetNativePushState();
          closeAllWordLayers({ immediate: true });
          navigate({ name: "home" }, { replace: true, instant: true });
        }
      }
    }
    refreshCacheBorders();
  }

  const L0_ROUTE_NAMES = new Set(["home", "translator", "reader"]);
  const L1_PUSH_ROUTES = new Set(["loading", "word", "chunk", "sentence", "reverse"]);
  const l0ScrollTop = { home: 0, translator: 0, reader: 0 };
  const l0Mounted = { home: false, translator: false, reader: false };
  const l0Fragments = Object.create(null);
  let l0HomeHistorySig = "";
  const nativePushStack = [];
  let nativePushRecord = null;
  let suppressNativePushPop = false;

  function isNativeAppShell() {
    return typeof document !== "undefined" && document.documentElement.classList.contains("is-native-app");
  }

  function currentHistorySig() {
    return (state.history || []).slice(0, 12).map((h) => `${h.type}:${h.query}`).join("|");
  }

  function parkActiveL0(routeName) {
    if (!screen || !L0_ROUTE_NAMES.has(routeName) || !l0Mounted[routeName]) return;
    l0ScrollTop[routeName] = screen.scrollTop || 0;
    const frag = document.createDocumentFragment();
    while (screen.firstChild) frag.appendChild(screen.firstChild);
    if (frag.childNodes.length) l0Fragments[routeName] = frag;
  }

  function invalidateL0Panes(exceptName = "") {
    for (const key of Object.keys(l0Mounted)) {
      if (key !== exceptName) {
        l0Mounted[key] = false;
        delete l0Fragments[key];
      }
    }
  }

  function invalidateHomePane() {
    delete l0Fragments.home;
    if (state.route?.name !== "home") {
      l0Mounted.home = false;
    }
  }

  let nativePushPopTimer = 0;

  function syncHomeRecentRow() {
    if (!screen || state.route?.name !== "home") return;
    const row = $(".home-recent", screen);
    if (!row) {
      l0HomeHistorySig = currentHistorySig();
      return;
    }
    const copy = copyFor("home");
    const dictionaryHistory = (state.history || []).filter((item) => item && item.type !== "translation");
    const recent = dictionaryHistory.length ? dictionaryHistory.slice(0, 3) : sanitizeHistory(DATA.recent);
    row.innerHTML = `<span class="recent-label">${esc(copy.recentLabel || "最近")}</span>` + recent.map((item) => `
      <button class="chip" type="button" data-action="lookup" data-query="${attr(item.query)}" data-type="${attr(item.type)}">
        ${item.type === "sentence" ? `<span class="quote-dot"></span>` : ""}
        ${esc(shorten(item.query, 34))}
      </button>`).join("");
    refreshCacheBorders(row);
    window.TALK_I18N?.apply(row);
    l0HomeHistorySig = currentHistorySig();
  }

  function handleNativePushPop(poppedRecord = null) {
    if (suppressNativePushPop) return;
    const rec = poppedRecord || nativePushRecord;
    const idx = rec ? nativePushStack.lastIndexOf(rec) : -1;
    if (idx >= 0) nativePushStack.splice(idx, 1);
    else if (nativePushStack.length) nativePushStack.pop();
    const returnSheet = rec?.returnSheet || null;
    nativePushRecord = nativePushStack[nativePushStack.length - 1] || null;

    if (nativePushRecord?.el?.isConnected) {
      state.searchSeq += 1;
      clearLoadingTimer();
      const restoredRoute = nativePushRecord.pushRoute || { name: nativePushRecord.kind || "home" };
      state.route = restoredRoute;
      state.module = "dictionary";
      if (restoredRoute.name === "reverse" && nativePushRecord.reverseSnapshot) {
        const snap = nativePushRecord.reverseSnapshot;
        state.reverseThreadId = snap.id;
        state.reverseThread = snap.thread;
        state.reverseTitle = snap.title;
        state.reverseBudget = snap.budget;
        state.reverseStyle = snap.style;
      }
      app?.classList.add("has-push-layer", "is-detail-page");
      document.title = pageTitle(state.route);
      currentHistoryDepth = nativePushStack.length;
      const targetUrl = routeHash(state.route);
      if (location.hash !== targetUrl) {
        try { history.replaceState({ route: state.route, depth: nativePushStack.length }, "", targetUrl); } catch (_) { /* no-op */ }
      }
      if (returnSheet) {
        window.setTimeout(() => {
          if (!state.sheetOpen) restoreSheetOrigin(returnSheet);
        }, 40);
      }
      return;
    }

    nativePushStack.length = 0;
    nativePushRecord = null;
    app?.classList.remove("has-push-layer", "is-detail-page");
    if (state.route && state.route.name !== "home") {
      state.searchSeq += 1;
      clearLoadingTimer();
      state.route = { name: "home" };
      state.module = "dictionary";
      if (screen) screen.dataset.page = "home";
      document.title = pageTitle(state.route);
      updateModuleBar();
      currentHistoryDepth = 0;
      const targetUrl = routeHash(state.route);
      if (location.hash !== targetUrl) {
        try { history.replaceState({ route: state.route, depth: 0 }, "", targetUrl); } catch (_) { /* no-op */ }
      }
      if (l0Mounted.home && screen) {
        // Defer background Home DOM updates until after the 300ms exit transition finishes
        // so WebView never stalls frame 0 rebuilding the background Home DOM.
        if (nativePushPopTimer) window.clearTimeout(nativePushPopTimer);
        nativePushPopTimer = window.setTimeout(() => {
          nativePushPopTimer = 0;
          if (!nativePushRecord && state.route?.name === "home") {
            if (currentHistorySig() !== l0HomeHistorySig) syncHomeRecentRow();
            syncPendingDailySalon();
            scheduleDailyEdition({ delayMs: 800 });
          }
        }, 320);
      }
      scrollScreenTo(l0ScrollTop.home || 0, true);
    }
    if (returnSheet) {
      window.setTimeout(() => {
        if (!state.sheetOpen) restoreSheetOrigin(returnSheet);
      }, 60);
    }
  }

  function refreshThemedPage() {
    if (!screen || !state.route || state.route.name === "loading") return;
    if (!state.settings?.showGenMeta) {
      layerRoot?.querySelectorAll(".gen-meta").forEach((el) => el.remove());
    }
    if (window.TALK_READER?.isDocOpen?.()) {
      window.TALK_READER?.refreshTheme?.();
    }
    if (nativePushRecord?.el?.isConnected) {
      const html = pageHtml(state.route);
      if (html) {
        layers.replaceLayerContent(nativePushRecord, html);
        nativePushRecord.el.querySelectorAll(".reveal, .reveal-item").forEach((el) => el.classList.add("is-in"));
      }
      // Keep Home mounted in #screen so popping back preserves L1 native push capability
      // while re-rendering Home itself to reflect updated theme/language.
      l0Mounted.translator = false;
      l0Mounted.reader = false;
      delete l0Fragments.translator;
      delete l0Fragments.reader;
      if (l0Mounted.home && screen.dataset.page === "home") {
        const prevSearchVal = $("#search-input", screen)?.value || "";
        screen.innerHTML = homePage();
        l0HomeHistorySig = currentHistorySig();
        screen.querySelectorAll(".reveal, .reveal-item").forEach((el) => el.classList.add("is-in"));
        if (prevSearchVal) {
          const inp = $("#search-input", screen);
          if (inp) inp.value = prevSearchVal;
        }
        enhanceWordColumns(screen);
        refreshCacheBorders(screen);
        scrollScreenTo(l0ScrollTop.home || 0, true);
      }
      updateModuleBar();
      applyContentCopy();
      window.TALK_I18N?.apply(document.body);
      return;
    }
    const html = pageHtml(state.route);
    if (!html) return;
    const prevScroll = screen.scrollTop;
    const prevReverseScroll = $(".reverse-page", screen)?.scrollTop || 0;
    const prevSearchVal = state.route.name === "home" ? ($("#search-input", screen)?.value || "") : "";
    const prevTransVal = state.route.name === "translator" ? ($("#translator-input", screen)?.value || "") : "";
    screen.innerHTML = html;
    if (L0_ROUTE_NAMES.has(state.route.name)) {
      l0Mounted[state.route.name] = true;
      delete l0Fragments[state.route.name];
      if (state.route.name === "home") l0HomeHistorySig = currentHistorySig();
    }
    invalidateL0Panes(state.route.name);
    screen.querySelectorAll(".reveal, .reveal-item").forEach((element) => element.classList.add("is-in"));
    if (prevSearchVal) {
      const inp = $("#search-input", screen);
      if (inp) inp.value = prevSearchVal;
    }
    if (prevTransVal) {
      const inp = $("#translator-input", screen);
      if (inp) inp.value = prevTransVal;
    }
    if (state.route.name === "translator") {
      updateTranslatorLanguage?.();
    }
    if (state.route.name === "reader") {
      window.TALK_READER?.onMount?.(screen);
    }
    enhanceWordColumns(screen);
    applyCacheDisplay();
    refreshCacheBorders(screen);
    updateModuleBar();
    applyContentCopy();
    window.TALK_I18N?.apply(document.body);
    scrollScreenTo(prevScroll, true);
    if (prevReverseScroll) {
      const revScroller = $(".reverse-page", screen);
      if (revScroller) revScroller.scrollTop = prevReverseScroll;
    }
  }

  function syncWordSubrows(root = document) {
    if (!root?.querySelectorAll) return;
    root.querySelectorAll(".word-subrow, .sentence-source").forEach((row) => {
      if (!row.isConnected) return;
      const wasCompact = row.classList.contains("is-compact");
      if (wasCompact) row.classList.remove("is-compact");
      const children = row.children;
      let firstCy = null;
      let count = 0;
      let wrapped = false;
      for (let i = 0; i < children.length; i += 1) {
        const el = children[i];
        const h = el.offsetHeight;
        if (h <= 0 || el.offsetWidth <= 0) continue;
        const cy = el.offsetTop + h * 0.5;
        count += 1;
        if (firstCy === null) firstCy = cy;
        else if (Math.abs(cy - firstCy) > 14) {
          wrapped = true;
          break;
        }
      }
      if (count >= 2 && wrapped) row.classList.add("is-compact");
    });
  }

  function enhanceWordColumns(root = screen) {
    if (root?.isConnected) syncWordSubrows(root);
    const page = root?.querySelector?.(".result-page");
    if (!page || page.querySelector(":scope > .word-columns")) return;
    const meaning = page.querySelector(":scope > .word-meaning-block");
    const family = page.querySelector(":scope > .word-family-block");
    const anchor = family || meaning;
    if (!anchor) return;
    const blocks = [];
    let node = anchor.nextElementSibling;
    while (node) {
      if (node.classList?.contains("block")) blocks.push(node);
      node = node.nextElementSibling;
    }
    const origin = blocks.find((block) => block.classList.contains("word-origin-block"));
    const related = blocks.find((block) => block.classList.contains("word-related-block"));
    const practice = blocks.find((block) => block.classList.contains("practice-block"));
    const columns = blocks.filter((block) => block !== origin && block !== related && block !== practice);
    let wrapper = null;
    if (columns.length) {
      wrapper = document.createElement("div");
      wrapper.className = "word-columns";
      anchor.after(wrapper);
      columns.forEach((block) => wrapper.append(block));
    }
    let tailAnchor = wrapper || anchor;
    if (origin) { tailAnchor.after(origin); tailAnchor = origin; }
    if (related) { tailAnchor.after(related); tailAnchor = related; }
    if (practice) tailAnchor.after(practice);
  }

  /* ============================================================
     Smooth scroll & reveal observer
     ============================================================ */

  let revealObserver = null;
  let lenis = null;

  let lenisRafId = 0;
  let lenisIdleFrames = 0;

  function wakeLenis() {
    if (!lenis || lenisRafId) return;
    lenisIdleFrames = 0;
    const step = (time) => {
      lenisRafId = 0;
      if (!lenis) return;
      lenis.raf(time);
      const moving = Boolean(lenis.isScrolling) || Math.abs(Number(lenis.velocity) || 0) > 0.01;
      if (moving) {
        lenisIdleFrames = 0;
        lenisRafId = window.requestAnimationFrame(step);
      } else if (++lenisIdleFrames < 18) {
        lenisRafId = window.requestAnimationFrame(step);
      }
    };
    lenisRafId = window.requestAnimationFrame(step);
  }

  function setupSmoothScroll() {
    if (reduceMotion || !window.Lenis || lenis) return;
    // Native WebView / touch devices scroll natively: no Lenis, no idle rAF loop.
    if (document.documentElement.classList.contains("is-native-app")
      || window.matchMedia?.("(pointer: coarse)").matches) return;
    try {
      lenis = new Lenis({
        wrapper: screen,
        content: screen,
        lerp: 0.09,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 1
      });
    } catch (_) {
      lenis = null;
      return;
    }
    screen.addEventListener("wheel", wakeLenis, { passive: true });
    screen.addEventListener("scroll", wakeLenis, { passive: true });
  }

  function scrollScreenTo(top, immediate = false) {
    if (lenis) {
      lenis.scrollTo(top, { immediate, force: true });
      if (immediate) screen.scrollTop = top;
      else wakeLenis();
      return;
    }
    screen.scrollTop = top;
  }

  function resizeSmoothScroll() {
    if (!lenis) return;
    window.requestAnimationFrame(() => lenis?.resize());
  }

  function revealAllRemaining() {
    const pending = $$(".reveal:not(.is-in), .reveal-item:not(.is-in)");
    pending.forEach((element) => element.classList.add("is-in"));
  }

  const STAGGER_MS = 40;
  const MAX_STAGGER_MS = 180;
  let revealMode = "normal";
  let revealWatcher = null;
  let revealRafId = 0;
  let screenEnterTimer = 0;

  function setRevealMode(mode) {
    revealMode = mode;
  }

  function observeReveals(scope, { syncAboveFold = false } = {}) {
    if (!revealObserver) return;
    const root = scope || screen;
    if (!root) return;
    // Nested .reveal nodes ride along with their section (CSS handles it).
    root.querySelectorAll(".reveal").forEach((element) => {
      if (element.parentElement?.closest(".reveal")) element.classList.add("is-in");
    });
    const pending = [...root.querySelectorAll(".reveal:not(.is-in)")].filter(
      (element) => !element.parentElement?.closest(".reveal") && element.dataset.revealQueued !== "1"
    );
    const pendingItems = [...root.querySelectorAll(".reveal-item:not(.is-in)")].filter(
      (element) => element.dataset.revealQueued !== "1"
    );
    if (!pending.length && !pendingItems.length) return;

    const viewport = window.innerHeight || 800;
    const mode = revealMode;
    revealMode = "normal";
    let order = 0;
    pending.forEach((element) => {
      const rect = element.getBoundingClientRect();
      const inView = rect.top < viewport && rect.bottom > 0;
      // When ViewTransition is handling the crossfade/slide, mark above-the-fold
      // blocks visible synchronously so the transition snapshot never captures
      // semi-transparent / scaled-down cards that pop a second time afterward.
      if (syncAboveFold && inView) {
        element.dataset.revealQueued = "1";
        element.classList.add("is-in");
        return;
      }
      // A route that lands on top of an existing screen does not need to push
      // in: the top band is simply there.
      if ((mode === "instant-home" || mode === "instant-top") && rect.top < (mode === "instant-home" ? viewport : 220)) {
        element.dataset.revealQueued = "1";
        element.style.transition = "none";
        element.classList.add("is-in");
        window.requestAnimationFrame(() => { element.style.transition = ""; });
        return;
      }
      // Content that replaces a skeleton fades in without scale, so the grey
      // blocks never appear to morph into text.
      if (mode === "soft" && rect.top < viewport) {
        element.dataset.revealQueued = "1";
        element.classList.add("reveal-soft");
        const delay = Math.min(order * 35, MAX_STAGGER_MS);
        order += 1;
        window.setTimeout(() => {
          if (element.classList.contains("is-in")) return;
          element.style.transitionDelay = "0ms";
          element.classList.add("is-in");
        }, delay);
        return;
      }
      // Anything already on the first screen cascades top-to-bottom quickly;
      // everything below waits for the observer.
      if (rect.top < viewport) {
        element.dataset.revealQueued = "1";
        const delay = Math.min(order * STAGGER_MS, MAX_STAGGER_MS);
        order += 1;
        window.setTimeout(() => {
          if (element.classList.contains("is-in")) return;
          element.style.transitionDelay = "0ms";
          element.classList.add("is-in");
        }, delay);
      } else {
        element.dataset.revealQueued = "1";
        revealObserver.observe(element);
      }
    });
    pendingItems.forEach((element) => {
      element.dataset.revealQueued = "1";
      const rect = element.getBoundingClientRect();
      if (syncAboveFold && rect.top < viewport && rect.bottom > 0) {
        element.classList.add("is-in");
      } else {
        revealObserver.observe(element);
      }
    });
  }

  function setupReveal() {
    const html = document.documentElement;
    if (reduceMotion) {
      html.classList.add("motion-off");
      html.classList.remove("motion-ready");
      return;
    }
    if (!("IntersectionObserver" in window)) {
      html.classList.remove("motion-ready");
      return;
    }
    html.classList.add("motion-ready");
    window.__talkReveal = true;
    screen.addEventListener("scroll", () => {
      if (screen.scrollHeight - screen.scrollTop - screen.clientHeight < 40) revealAllRemaining();
    }, { passive: true });
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        revealObserver.unobserve(entry.target);
      });
    }, {
      root: null,
      threshold: 0.01,
      rootMargin: "0px 0px 120px 0px"
    });
    observeReveals(screen);
    if (!revealWatcher) {
      revealWatcher = new MutationObserver((mutations) => {
        const fresh = mutations.some((mutation) =>
          [...mutation.addedNodes].some((node) =>
            node.nodeType === 1 && (
              (node.matches?.(".reveal:not(.is-in), .reveal-item:not(.is-in)") && node.dataset.revealQueued !== "1")
              || Boolean(node.querySelector?.(".reveal:not(.is-in):not([data-reveal-queued='1']), .reveal-item:not(.is-in):not([data-reveal-queued='1'])"))
            )));
        if (!fresh) return;
        if (!revealRafId) {
          revealRafId = window.requestAnimationFrame(() => {
            revealRafId = 0;
            observeReveals(document);
          });
        }
      });
      revealWatcher.observe(document.body, { childList: true, subtree: true });
    }
  }

  function queueReveal(scope) {
    if (!revealObserver) return;
    const target = scope || screen;
    if (revealRafId) window.cancelAnimationFrame(revealRafId);
    revealRafId = window.requestAnimationFrame(() => {
      revealRafId = 0;
      observeReveals(target);
    });
  }

  function renderRoute(route, direction = "forward", { instant = false, moduleSwitch = false, restoreReturn = false, preserveOverlays = false, replace = false, returnSheet = null } = {}) {
    contextBubble?.close?.({ immediate: true });
    if (route.name === "home" && revealMode === "normal") setRevealMode("instant-home");
    const prevRoute = state.route;
    const prevModule = state.module;
    const returnOrigin = (restoreReturn && direction === "back" && prevRoute?.name === "reverse" && prevRoute.id)
      ? (state.reverseReturnOrigins?.get?.(prevRoute.id) || null)
      : null;
    const nextModule = route.name === "translator" ? "translator" : route.name === "reader" ? "reader" : "dictionary";
    const isCrossModule = Boolean(moduleSwitch || (prevRoute && prevModule && prevModule !== nextModule));
    const isReaderRoute = route.name === "reader" || prevRoute?.name === "reader";
    const canNativePush = isNativeAppShell()
      && L1_PUSH_ROUTES.has(route.name)
      && (prevRoute?.name === "home" || Boolean(nativePushRecord?.el?.isConnected))
      && l0Mounted.home;
    const isNativePushBack = isNativeAppShell()
      && route.name === "home"
      && direction === "back"
      && Boolean(nativePushRecord?.el?.isConnected)
      && nativePushStack.length === 1
      && state.wordLayers.length === 1
      && state.wordLayers[0] === nativePushRecord;
    // Never run document.startViewTransition when the L1 native push layer owns
    // the slide-in/slide-out, or ViewTransition will animate a cloned #screen over #layer-root.
    const useViewTransition = Boolean(!instant && !canNativePush && !isNativePushBack && !isCrossModule && !isReaderRoute && !reduceMotion && document.startViewTransition);

    if (!useViewTransition && activeViewTransition) {
      try { activeViewTransition.__cancelUpdate?.(); } catch (_) { /* ignore */ }
      try { activeViewTransition.skipTransition?.(); } catch (_) { /* ignore */ }
      activeViewTransition = null;
      queuedRender = null;
    }

    if (isNativePushBack && !instant) {
      popWordLayer();
      return;
    }

    const apply = (withViewTransition = false) => {
      if (!screen) return;

      if (canNativePush) {
        if (nativePushPopTimer) {
          window.clearTimeout(nativePushPopTimer);
          nativePushPopTimer = 0;
        }
        if (prevRoute?.name === "home") l0ScrollTop.home = screen.scrollTop || 0;
        if (route.name !== "reader") {
          window.TALK_READER?.closeDoc?.({ immediate: true });
          app?.classList.remove("is-reader-doc");
        }
        state.route = route;
      setPerfContextTag(`${route.name}:${route.word || route.chunk || route.query || ""}`);
        state.module = "dictionary";
        suppressClickUntil = 0;
        if (!preserveOverlays) {
          closeTranslationWorkspace({ immediate: true });
          closeSheet({ immediate: true });
        }
        const perf = (route.name === "word" || route.name === "chunk" || route.name === "sentence")
          ? activeOpenPerf
          : null;
        if (perf) perf.push = true;
        const entryData = route.name === "word"
          ? getWord(route)
          : route.name === "chunk"
            ? getChunk(route)
            : route.name === "sentence"
              ? getSentence(route)
              : null;
        if (entryData && !route.result) route.result = entryData;
        setPerfContextTag(`${route.name}:${route.word || route.chunk || route.query || ""}`);
        if (perf && entryData && route.name === "word") {
          perf.shape = wordPerfShape(entryData, getWordRecordBytes(entryData.word || route.word || ""));
        }
        const tHtml0 = perf ? nowMs() : 0;
        const html = pageHtml(route);
        if (perf) perf.html = roundMs(nowMs() - tHtml0);
        const label = route.word || route.chunk || route.query || entryData?.text || route.name;
        const updateInPlace = Boolean(
          nativePushRecord?.el?.isConnected
          && (replace || nativePushRecord.loading || direction === "back")
        );
        if (perf) perf.inPlace = updateInPlace;
        const tMount0 = perf ? nowMs() : 0;
        if (updateInPlace) {
          nativePushRecord.kind = route.name;
          nativePushRecord.word = label;
          nativePushRecord.query = label;
          nativePushRecord.data = entryData;
          nativePushRecord.loading = route.name === "loading";
          nativePushRecord.pushRoute = { ...route };
          if (returnSheet) nativePushRecord.returnSheet = returnSheet;
          if (route.name === "reverse") {
            nativePushRecord.reverseSnapshot = {
              id: state.reverseThreadId,
              thread: state.reverseThread,
              title: state.reverseTitle,
              budget: state.reverseBudget,
              style: state.reverseStyle
            };
          }
          nativePushRecord.el.dataset.page = route.name;
          nativePushRecord.el.dataset.layerKind = route.name;
          layers.replaceLayerContent(nativePushRecord, html);
          app?.classList.add("has-push-layer", "is-detail-page");
          if (perf) {
            perf.mount = roundMs(nowMs() - tMount0);
            window.requestAnimationFrame(() => {
              perf.raf1 = roundMs(nowMs() - perf.tClick);
              window.requestAnimationFrame(() => {
                perf.raf2 = roundMs(nowMs() - perf.tClick);
                flushOpenPerf(perf);
              });
            });
          }
        } else {
          if (nativePushRecord?.el?.isConnected && prevRoute?.name === "reverse") {
            nativePushRecord.reverseSnapshot = {
              id: state.reverseThreadId,
              thread: state.reverseThread,
              title: state.reverseTitle,
              budget: state.reverseBudget,
              style: state.reverseStyle
            };
          }
          if (!nativePushStack.length) closeAllWordLayers({ immediate: true });
          else closeNonPushLayersImmediate();
          const nextRec = layers.mountWordLayer({
            word: label,
            query: label,
            data: entryData,
            origin: "talk.",
            relation: "",
            depth: state.wordLayers.length + 1,
            content: html,
            kind: route.name,
            push: true,
            immediate: Boolean(instant),
            options: {
              perf,
              onPerfSettled: perf ? () => flushOpenPerf(perf) : null,
              onOpenStart: () => app?.classList.add("has-push-layer", "is-detail-page"),
              onPop: ({ record: popped }) => handleNativePushPop(popped)
            }
          });
          if (perf) perf.mount = roundMs(nowMs() - tMount0);
          nextRec.loading = route.name === "loading";
          nextRec.pushRoute = { ...route };
          nextRec.returnSheet = returnSheet || null;
          if (route.name === "reverse") {
            nextRec.reverseSnapshot = {
              id: state.reverseThreadId,
              thread: state.reverseThread,
              title: state.reverseTitle,
              budget: state.reverseBudget,
              style: state.reverseStyle
            };
          }
          nativePushStack.push(nextRec);
          nativePushRecord = nextRec;
        }
        if (route.name === "word") {
          const word = entryData || getWord(route);
          if (word) {
            schedulePrefetch(word);
            scheduleThemeExamples(word);
            const activePush = nativePushRecord;
            scheduleWordAutoSpeak(word.word, {
              guard: () => state.route?.name === "word" && Boolean(activePush?.el?.isConnected) && state.wordLayers[state.wordLayers.length - 1] === activePush
            });
          }
        } else {
          cancelPrefetch();
          cancelWordAutoSpeak({ resetDedupe: true });
        }
        document.title = pageTitle(route);
        const tI18n0 = perf ? nowMs() : 0;
        window.TALK_I18N?.apply(nativePushRecord.el);
        if (perf) {
          perf.i18n = roundMs(nowMs() - tI18n0);
          perf.sync = roundMs(nowMs() - perf.tClick);
          if (instant) flushOpenPerf(perf);
        }
        return;
      }

      if (prevRoute?.name === "reader" && route.name !== "reader") {
        window.TALK_READER?.onBeforeLeave?.(screen);
      }
      if (prevRoute && L0_ROUTE_NAMES.has(prevRoute.name) && prevRoute.name !== route.name) {
        parkActiveL0(prevRoute.name);
      }

      if (nativePushRecord?.el?.isConnected || nativePushStack.length) {
        suppressNativePushPop = true;
        nativePushStack.length = 0;
        nativePushRecord = null;
        closeAllWordLayers({ immediate: true });
        suppressNativePushPop = false;
        app?.classList.remove("has-push-layer");
      }

      if (route.name !== "reader") {
        app?.classList.remove("is-reader-doc");
      }
      state.route = route;
      setPerfContextTag(`${route.name}:${route.word || route.chunk || route.query || ""}`);
      suppressClickUntil = 0;
      screen.dataset.page = route.name;
      // Native tab bar steps aside on secondary pages (see css/native-app.css).
      app?.classList.toggle("is-detail-page", !L0_ROUTE_NAMES.has(route.name));
      screen.classList.remove("is-swipe-selecting");
      const moduleChanged = state.module !== nextModule;
      state.module = nextModule;
      if (moduleChanged || !app?.dataset?.modIndReady) updateModuleBar();
      if (!preserveOverlays) {
        closeTranslationWorkspace({ immediate: true });
        closeSheet({ immediate: true });
        closeAllWordLayers({ immediate: true });
      }
      // Drop observed nodes from the outgoing page before it is discarded.
      revealObserver?.disconnect();

      const isL0 = L0_ROUTE_NAMES.has(route.name);
      let keptAlive = false;
      if (isL0 && l0Mounted[route.name] && l0Fragments[route.name]) {
        const frag = l0Fragments[route.name];
        delete l0Fragments[route.name];
        if (route.name === "home" && currentHistorySig() !== l0HomeHistorySig) {
          const prevVal = frag.querySelector("#search-input")?.value || "";
          screen.innerHTML = pageHtml(route);
          l0HomeHistorySig = currentHistorySig();
          const inp = $("#search-input", screen);
          if (inp && prevVal) inp.value = prevVal;
        } else {
          screen.replaceChildren(frag);
          keptAlive = true;
        }
      } else if (isL0 && prevRoute?.name === route.name && l0Mounted[route.name] && screen.childElementCount > 0) {
        keptAlive = true;
      } else {
        const screenPerf = (route.name === "word" || route.name === "chunk" || route.name === "sentence")
          ? activeOpenPerf
          : null;
        if (screenPerf && route.name === "word") {
          const wObj = getWord(route);
          if (wObj) screenPerf.shape = wordPerfShape(wObj, getWordRecordBytes(wObj.word || route.word || ""));
        }
        const tHtml0 = screenPerf ? nowMs() : 0;
        const html = pageHtml(route);
        if (screenPerf) screenPerf.html = roundMs(nowMs() - tHtml0);
        const tMount0 = screenPerf ? nowMs() : 0;
        screen.innerHTML = html;
        if (screenPerf) {
          screenPerf.mount = roundMs(nowMs() - tMount0);
          screenPerf.sync = roundMs(nowMs() - screenPerf.tClick);
          window.requestAnimationFrame(() => {
            screenPerf.raf1 = roundMs(nowMs() - screenPerf.tClick);
            window.requestAnimationFrame(() => {
              screenPerf.raf2 = roundMs(nowMs() - screenPerf.tClick);
              flushOpenPerf(screenPerf);
            });
          });
        }
        if (isL0) {
          l0Mounted[route.name] = true;
          if (route.name === "home") l0HomeHistorySig = currentHistorySig();
        }
      }

      if (route.name === "home" && prevRoute?.name && prevRoute.name !== "home") {
        syncPendingDailySalon();
        scheduleDailyEdition({ delayMs: 900 });
      }
      screen.classList.toggle("reveal-soft-mode", revealMode === "soft");
      if (!keptAlive) {
        applyInputMode($("#search-input", screen), "en");
        enhanceWordColumns(screen);
      }
      applyCacheDisplay();
      refreshCacheBorders(screen);
      const nextScrollTop = (returnOrigin && Number.isFinite(returnOrigin.scrollTop) && returnOrigin.scrollTop > 0)
        ? returnOrigin.scrollTop
        : (keptAlive ? (l0ScrollTop[route.name] || 0) : 0);
      scrollScreenTo(nextScrollTop, true);
      if (keptAlive) {
        screen.querySelectorAll(".reveal:not(.is-in), .reveal-item:not(.is-in)").forEach((el) => el.classList.add("is-in"));
      } else if (withViewTransition || isCrossModule || isReaderRoute) {
        observeReveals(screen, { syncAboveFold: true });
      } else {
        queueReveal(screen);
      }
      if (route.name === "word") {
        const word = getWord(route);
        if (word) {
          schedulePrefetch(word);
          scheduleThemeExamples(word);
          scheduleWordAutoSpeak(word.word, {
            guard: () => state.route?.name === "word" && !state.wordLayers.length
          });
        }
      } else {
        cancelPrefetch();
        cancelWordAutoSpeak({ resetDedupe: true });
      }
      resizeSmoothScroll();
      screen.classList.remove("is-leaving", "is-back-leaving", "is-entering", "is-module-glide");
      if (state.moduleGlideListener) {
        screen.removeEventListener("animationend", state.moduleGlideListener);
        state.moduleGlideListener = null;
      }
      if (state.moduleGlideTimer) {
        window.clearTimeout(state.moduleGlideTimer);
        state.moduleGlideTimer = 0;
      }
      if (isCrossModule && !reduceMotion) {
        window.requestAnimationFrame(() => {
          if (!screen) return;
          screen.classList.add("is-module-glide");
        });
        const finishGlide = () => {
          screen.classList.remove("is-module-glide");
          if (state.moduleGlideListener) {
            screen.removeEventListener("animationend", state.moduleGlideListener);
            state.moduleGlideListener = null;
          }
          if (state.moduleGlideTimer) {
            window.clearTimeout(state.moduleGlideTimer);
            state.moduleGlideTimer = 0;
          }
        };
        const onAnimEnd = (event) => {
          if (event.target !== screen) return;
          finishGlide();
        };
        state.moduleGlideListener = onAnimEnd;
        screen.addEventListener("animationend", onAnimEnd);
        state.moduleGlideTimer = window.setTimeout(finishGlide, 240);
      } else if (!withViewTransition && !isCrossModule && !isReaderRoute && !instant && !keptAlive) {
        window.requestAnimationFrame(() => {
          if (!screen) return;
          screen.classList.add("is-entering");
        });
        if (screenEnterTimer) window.clearTimeout(screenEnterTimer);
        screenEnterTimer = window.setTimeout(() => {
          screenEnterTimer = 0;
          screen.classList.remove("is-entering");
        }, 1300);
      }
      document.title = pageTitle(route);
      if (!keptAlive) window.TALK_I18N?.apply(screen);
      if (returnOrigin) {
        if (Array.isArray(returnOrigin.layers) && returnOrigin.layers.length) {
          layers.restoreWordLayers(returnOrigin.layers);
        }
      }
      if (route.name === "reverse" && Number.isFinite(state.restoreScroll) && state.restoreScroll >= 0) {
        const target = state.restoreScroll;
        state.restoreScroll = -1;
        window.requestAnimationFrame(() => {
          const scroller = $(".reverse-page", screen) || screen;
          scroller.scrollTop = target;
        });
      }
      if (route.name === "reader") {
        window.TALK_READER?.onMount?.(screen, { keptAlive });
        if (!keptAlive && screen.scrollTop > 0) scrollScreenTo(screen.scrollTop, true);
      }
      if (route.name === "translator") {
        if (!keptAlive) {
          updateTranslatorLanguage({ syncInputMode: true });
          updateTranslatorStyleControls();
        }
        if (route.text) {
          const field = $("#translator-input", screen);
          if (field) field.value = route.text;
          updateTranslatorLanguage();
          openTranslationWorkspace(route.text);
        }
      }
    };

    if (useViewTransition) {
      if (activeViewTransition) {
        /* The running transition has not painted its own update callback yet.
           Rendering now would let that callback overwrite this page later. */
        queuedRender = { route, direction, restoreReturn };
        activeViewTransition.finished.catch(() => {}).finally(() => {
          activeViewTransition = null;
          const next = queuedRender;
          queuedRender = null;
          if (next) renderRoute(next.route, next.direction, { instant: true, restoreReturn: Boolean(next.restoreReturn) });
        });
        return;
      }
      try {
        const navType = direction === "back" ? "backward" : "forward";
        document.documentElement.dataset.navDir = navType;
        let cancelled = false;
        const runUpdate = () => {
          if (cancelled) return;
          apply(true);
        };
        let transition;
        try {
          transition = document.startViewTransition({
            update: runUpdate,
            types: [navType]
          });
        } catch (_) {
          transition = document.startViewTransition(runUpdate);
        }
        transition.__cancelUpdate = () => { cancelled = true; };
        transition.ready?.catch?.(() => {});
        transition.updateCallbackDone?.catch?.(() => {});
        activeViewTransition = transition;
        transition.finished?.catch?.(() => {}).finally(() => {
          if (activeViewTransition === transition) activeViewTransition = null;
          delete document.documentElement.dataset.navDir;
        });
        return;
      } catch (_) {
        delete document.documentElement.dataset.navDir;
        /* Fall through to the static render. */
      }
    }

    if (!instant && !isCrossModule && !isReaderRoute && !reduceMotion && !document.startViewTransition) {
      screen.classList.add(direction === "back" ? "is-back-leaving" : "is-leaving");
      window.setTimeout(() => apply(false), 150);
      return;
    }

    apply(false);
  }

  function unwindActiveSheetStep() {
    if (!state.sheetOpen) return false;
    if (overlayRoot?.querySelector?.(".wb-pop-menu")) {
      const toggle = overlayRoot.querySelector('[data-action="wb-toggle-menu"]');
      if (toggle) { toggle.click(); return true; }
    }
    if (historySheet?.closeInlinePanel?.()) {
      return true;
    }
    const wbBack = overlayRoot?.querySelector?.('[data-action="wb-back-shelf"]');
    if (wbBack) {
      wbBack.click();
      return true;
    }
    const settingsBack = overlayRoot?.querySelector?.('[data-action="settings-back"]');
    if (settingsBack) {
      settingsBack.click();
      return true;
    }
    const syncCancel = overlayRoot?.querySelector?.('[data-action="cloud-sync-cancel"]');
    if (syncCancel) {
      syncCancel.click();
      return true;
    }
    if (state.sheetStack.length > 1) {
      sheets.goBackInSheet();
      return true;
    }
    closeSheet();
    return true;
  }

  function unwindBackStep() {
    if (contextBubble?.isOpen?.()) {
      contextBubble.close();
      return true;
    }
    if (state.sheetOpen) return unwindActiveSheetStep();
    if (state.wordLayers.length) {
      popWordLayer();
      return true;
    }
    if (state.workspaceOpen) {
      closeTranslationWorkspace();
      return true;
    }
    if (window.TALK_READER?.unwindBack?.()) {
      return true;
    }
    return false;
  }

  function goBack() {
    if (unwindBackStep()) return;
    state.searchSeq += 1;
    clearLoadingTimer();
    tapFeedback();
    const depth = Number(history.state?.depth) || 0;
    if (depth > 0) {
      history.back();
      return;
    }
    const fallbackSheet = routeSheetOrigins.get(0) || null;
    if (fallbackSheet) routeSheetOrigins.delete(0);
    if (state.route?.name === "reverse" && state.route.id) {
      const origin = state.reverseReturnOrigins?.get?.(state.route.id) || null;
      const fallbackRoute = origin?.route || loadReverseThread(state.route.id)?.returnRoute || null;
      if (fallbackRoute && (fallbackRoute.name !== "home" || origin?.layers?.length)) {
        navigate(fallbackRoute, { replace: true, direction: "back", restoreReturn: true });
        if (fallbackSheet) window.setTimeout(() => restoreSheetOrigin(fallbackSheet), 60);
        return;
      }
    }
    navigate({ name: "home" }, { replace: true, direction: "back" });
    if (fallbackSheet) window.setTimeout(() => restoreSheetOrigin(fallbackSheet), 60);
  }

  function pageTitle(route) {
    if (isEnglishUi()) {
      const pure = uiLang() === "pure-en";
      if (route.name === "word") return `${titleCase(route.word)} — talk. dictionary`;
      if (route.name === "sentence") return "Sentence analysis — talk.";
      if (route.name === "translate" || route.name === "translator") return pure ? "Multi-register rewriter — talk." : "Multi-style translation — talk.";
      if (route.name === "reader") return "Intensive Reader — talk.";
      if (route.name === "reverse") return "Find the wording — talk.";
      if (route.name === "chunk") return `${route.chunk || route.query || "Chunk"} — talk.`;
      return pure ? "talk. — Pure English, in context" : "talk. — English, in context";
    }
    if (route.name === "word") return `${titleCase(route.word)} — talk.`;
    if (route.name === "sentence") return "句子理解 — talk.";
    if (route.name === "translator") return "多风格翻译 — talk.";
    if (route.name === "reader") return "长文精读 — talk.";
    return "talk. — 英语，在语境中理解";
  }

  function pageHtml(route) {
    switch (route.name) {
      case "word": {
        const word = getWord(route);
        return word ? wordPage(word) : missPage("word", route.word || "", ["serendipity", "ephemeral", "resilient"]);
      }
      case "sentence": {
        const sentence = getSentence(route);
        return sentence ? sentencePage(sentence) : missPage("sentence", route.query || "", []);
      }
      case "chunk": {
        const chunk = getChunk(route);
        return chunk ? chunkPage(chunk) : missPage("chunk", route.query || "", ["by and large", "take off", "in the end"]);
      }
      case "reverse": {
        state.reverse = null;
        if (!state.reverseThread?.length || state.reverseThreadId !== route.id) {
          const stored = loadReverseThread(route.id);
          if (stored) {
            state.reverseThreadId = stored.id;
            state.reverseThread = stored.messages.map((turn) => ({ ...turn }));
            state.reverseBudget = Number(stored.budget) || state.reverseBudget;
            state.reverseStyle = stored.style || state.reverseStyle;
          }
        }
        if (!state.reverseThread?.length) {
          // No thread in the URL: resume the most recent conversation so the
          // history entry point stays reachable.
          const recent = listReverseThreads()[0];
          if (recent) {
            state.reverseThreadId = recent.id;
            state.reverseThread = recent.messages.map((turn) => ({ ...turn }));
            state.reverseBudget = Number(recent.budget) || state.reverseBudget;
            state.reverseStyle = recent.style || state.reverseStyle;
            history.replaceState({ ...history.state, route: { name: "reverse", id: recent.id } }, "", routeHash({ name: "reverse", id: recent.id }));
          } else {
            return missPage("reverse", route.query || "", []);
          }
        }
        return reversePage({ id: route.id });
      }
      case "translator":
        return translatorPage();
      case "reader":
        return window.TALK_READER ? window.TALK_READER.pageHtml() : "";
      case "loading":
        return loadingPage(route.query, route.type);
      case "miss":
        return missPage(route.type, route.query, route.suggestions || []);
      case "error":
        return errorPage(route);
      default:
        return homePage();
    }
  }

  function getWord(route) {
    if (route?.result) {
      if (route.result.__ensured) return route.result;
      const ensured = ensureWord(route.result);
      if (ensured) {
        ensured.__ensured = true;
        route.result = ensured;
      }
      return ensured;
    }
    const cached = cacheGetWord(route?.word || "");
    if (cached) {
      cached.__ensured = true;
      return cached;
    }
    const built = ensureWord(DATA.words[normalizeWord(route?.word || "")]);
    if (built) built.__ensured = true;
    return built;
  }

  function getChunk(route) {
    if (route?.result) return ensureChunk(route.result);
    return cacheGetChunk(route?.query || "");
  }

  function getSentence(route) {
    if (route?.result) return ensureSentence(route.result);
    const id = String(route?.id || "");
    if (id.startsWith("model-")) {
      const cached = cacheGetSentence(id.slice("model-".length));
      if (cached) return ensureSentence(cached);
    }
    return ensureSentence(DATA.sentences.find((item) => item.id === id));
  }

  /* ============================================================
     Top bar & module indicator
     ============================================================ */

  function contentValue(path) {
    const parts = String(path || "").split(".");
    const section = parts.shift();
    if (!section) return "";
    let cur = copyFor(section);
    for (const key of parts) {
      if (!cur || typeof cur !== "object" || !Object.hasOwn(cur, key)) return "";
      cur = cur[key];
    }
    return typeof cur === "string" ? cur : "";
  }

  function applyContentCopy(root = document) {
    $$('[data-copy]:not([data-action="copy-text"])', root).forEach((element) => {
      const value = contentValue(element.dataset.copy);
      if (value) element.textContent = value;
    });
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(root);
    syncWordSubrows(root);
    if (root === document || root === app) scheduleInstantIndicatorSync();
  }

  let modIndRaf = 0;
  let modIndInstantRaf = 0;
  let modIndSettleRaf = 0;

  function scheduleInstantIndicatorSync() {
    if (modIndSettleRaf) {
      window.cancelAnimationFrame(modIndSettleRaf);
      modIndSettleRaf = 0;
    }
    if (modIndInstantRaf) return;
    modIndInstantRaf = window.requestAnimationFrame(() => {
      modIndInstantRaf = 0;
      syncModuleIndicator({ instant: true });
      modIndSettleRaf = window.requestAnimationFrame(() => {
        modIndSettleRaf = 0;
        syncModuleIndicator({ instant: true });
      });
    });
  }

  function syncModuleIndicator({ instant = false } = {}) {
    const sw = $(".module-switch", app);
    if (!sw) return;
    let ind = $(".module-indicator", sw);
    if (!ind) {
      ind = document.createElement("span");
      ind.className = "module-indicator";
      ind.setAttribute("aria-hidden", "true");
      sw.prepend(ind);
    }
    const activeBtn = $(".module-btn.active", sw);
    if (!activeBtn) return;
    // Measure subpixel geometry relative to .module-switch's padding box (absolute origin),
    // subtracting border widths (clientLeft / clientTop) so bordered themes like retro-stub
    // and constructivist never drift by 1-2px.
    const swRect = sw.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const x = btnRect.left - swRect.left - sw.clientLeft;
    const y = btnRect.top - swRect.top - sw.clientTop;
    const w = btnRect.width;
    const h = btnRect.height;
    if (!w || !h) return;
    if (instant) {
      const prev = ind.style.transition;
      ind.style.transition = "none";
      ind.style.width = `${w}px`;
      ind.style.height = `${h}px`;
      ind.style.transform = `translate(${x}px, ${y}px)`;
      window.requestAnimationFrame(() => {
        if (ind.isConnected) ind.style.transition = prev;
      });
    } else {
      ind.style.width = `${w}px`;
      ind.style.height = `${h}px`;
      ind.style.transform = `translate(${x}px, ${y}px)`;
    }
    sw.classList.add("has-indicator");
  }

  function updateModuleBar() {
    if (!app) return;
    $$(".module-btn", app).forEach((button) => {
      const active = button.dataset.module === state.module;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (modIndRaf) {
      window.cancelAnimationFrame(modIndRaf);
      modIndRaf = 0;
    }
    if (app.dataset.modIndReady === "1") {
      syncModuleIndicator({ instant: false });
    } else {
      modIndRaf = window.requestAnimationFrame(() => {
        modIndRaf = 0;
        syncModuleIndicator({ instant: true });
        app.dataset.modIndReady = "1";
      });
    }
  }

  window.addEventListener("resize", () => {
    syncModuleIndicator({ instant: true });
    syncWordSubrows(document);
  });
  if (typeof MutationObserver !== "undefined") {
    new MutationObserver(() => {
      syncModuleIndicator({ instant: true });
      scheduleInstantIndicatorSync();
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "lang"]
    });
  }
  if (typeof ResizeObserver !== "undefined") {
    const swEl = $(".module-switch", app);
    if (swEl) {
      const ro = new ResizeObserver(() => scheduleInstantIndicatorSync());
      ro.observe(swEl);
      $$(".module-btn", swEl).forEach((btn) => ro.observe(btn));
    }
  }
  document.fonts?.ready?.then(() => {
    scheduleInstantIndicatorSync();
    syncWordSubrows(document);
  });

  function homeTopbar() {
    return `
      <header class="topbar">
        <button class="brand" type="button" data-action="home" aria-label="Talk 首页">talk<span class="dot">.</span></button>
        <div class="top-actions">
          <button class="icon-btn" type="button" data-action="history" aria-label="最近查询" title="最近查询">${icon("clock")}</button>
          <button class="icon-btn" type="button" data-action="settings" aria-label="连接模型" title="连接模型">${icon("settings")}</button>
        </div>
      </header>`;
  }

  function isAnyBookmarkSaved(bookmark, aliases = []) {
    const keys = [bookmark, ...(Array.isArray(aliases) ? aliases : [])].filter(Boolean);
    return keys.some((k) => isSavedKey(k));
  }

  function bookmarkButtonHtml(bookmark, aliases = []) {
    if (!bookmark) return "";
    const cleanAliases = [...new Set((Array.isArray(aliases) ? aliases : []).filter((k) => k && k !== bookmark))];
    const saved = isAnyBookmarkSaved(bookmark, cleanAliases);
    const aliasAttr = cleanAliases.length ? ` data-bookmark-aliases="${attr(cleanAliases.join("\n"))}"` : "";
    return `<button class="icon-btn ${saved ? "is-saved" : ""}" type="button" data-action="save" data-bookmark="${attr(bookmark)}"${aliasAttr} aria-label="${saved ? "取消收藏" : "收藏"}" aria-pressed="${saved}" title="${saved ? "已收藏" : "收藏"}">${icon("bookmark")}</button>`;
  }

  function backTopbar({ label, title, bookmark = null, bookmarkAliases = [], share = false, askAi = null, actions: extraActions = "" }) {
    const askBtn = askAi && hasModelConfig()
      ? `<button class="icon-btn" type="button" data-action="ask-ai-about" data-kind="${attr(askAi.kind || "word")}" data-subject="${attr(askAi.subject || "")}" aria-label="向 AI 提问" title="向 AI 提问">${icon("sparkle")}</button>`
      : "";
    return `
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">${icon("arrowLeft")}</button>
        <div class="topbar-context">
          <span class="mono">${esc(label)}</span>
          <strong>${esc(title)}</strong>
        </div>
        <div class="top-actions">
          ${askBtn}
          ${bookmarkButtonHtml(bookmark, bookmarkAliases)}
          ${share ? `<button class="icon-btn" type="button" data-action="share-page" aria-label="分享这一页" title="分享这一页">${icon("share")}</button>` : ""}
          ${extraActions}
        </div>
      </header>`;
  }

  function layerTopbar({ title, bookmark = null, bookmarkAliases = [], origin = "", relation = "", depth = 1, askAi = null }) {
    const askBtn = askAi && hasModelConfig()
      ? `<button class="icon-btn" type="button" data-action="ask-ai-about" data-kind="${attr(askAi.kind || "word")}" data-subject="${attr(askAi.subject || "")}" aria-label="向 AI 提问" title="向 AI 提问">${icon("sparkle")}</button>`
      : "";
    const isDeckCounter = /^\d+\s*\/\s*\d+$/.test(String(relation || "").trim());
    const monoText = isDeckCounter
      ? (origin ? `${origin} · ${relation}` : relation)
      : `第 ${depth} 层`;
    return `
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="layer-back" aria-label="返回上一层">${icon("arrowLeft")}</button>
        <div class="topbar-context">
          <span class="mono">${esc(monoText)}</span>
          <strong>${esc(title)}</strong>
        </div>
        <div class="top-actions">
          ${askBtn}
          ${bookmarkButtonHtml(bookmark, bookmarkAliases)}
          <button class="icon-btn" type="button" data-action="share-page" aria-label="分享这一页" title="分享这一页">${icon("share")}</button>
        </div>
      </header>`;
  }

  /* ============================================================
     Search & offline demo fallback
     ============================================================ */

  class DemoMiss extends Error {
    constructor(type, query, suggestions = []) {
      super("Not in the offline demo");
      this.name = "DemoMiss";
      this.type = type;
      this.query = query;
      this.suggestions = suggestions;
    }
  }

  function suggestionsForWord(query) {
    const q = normalizeWord(query);
    const keys = Object.keys(DATA.words);
    const close = keys.filter((key) => key !== q && (key.includes(q.slice(0, 3)) || q.includes(key.slice(0, 3))));
    return (close.length ? close : ["serendipity", "ephemeral", "resilient"]).slice(0, 3);
  }

  function lookupDemo(query, type) {
    if (type === "word") {
      const key = normalizeWord(query);
      if (DATA.words[key]) return { type: "word", data: DATA.words[key] };
      throw new DemoMiss("word", query, suggestionsForWord(query));
    }

    const target = normalizeSentence(query);
    const match = DATA.sentences.find((item) => {
      const text = normalizeSentence(item.text);
      return text === target || target.includes(text) || text.includes(target);
    });
    if (match) return { type: "sentence", data: match };
    throw new DemoMiss("sentence", query, DATA.sentences.slice(0, 2).map((item) => item.text));
  }

  function startLoadingStatus(type) {
    clearLoadingTimer();
    const messages = type === "sentence"
      ? ["正在读这句话", "找出真正重要的词", "整理语气与含义"]
      : type === "chunk"
        ? ["正在辨认这个意群", "拆开它的槽位", "找出关键的那个词"]
        : type === "reverse"
          ? ["正在读你描述的场景", "翻找贴切的表达", "把候选写进手记"]
          : ["正在理解词义", "收集同根词", "寻找自然例句"];
    let index = 0;
    const timer = window.setInterval(() => {
      index = (index + 1) % messages.length;
      const target = $("#loading-status-text");
      if (target) target.textContent = tr(messages[index]);
    }, 1200);
    state.loadingTimer = timer;
  }

  function clearLoadingTimer() {
    if (state.loadingTimer) {
      window.clearInterval(state.loadingTimer);
      state.loadingTimer = null;
    }
  }

  async function runSearch(rawQuery, requestedMode = "auto", options = {}) {
    const query = sanitizeQuery(rawQuery);
    const input = $("#search-input");
    if (!query) {
      if (input && input.value) {
        input.value = "";
        autoGrow(input);
        updateSearchMeta();
      }
      const card = $(".search-card");
      if (card) {
        card.classList.remove("is-shaking");
        window.requestAnimationFrame(() => {
          if (card.isConnected) card.classList.add("is-shaking");
        });
      }
      toast("先输入一个单词或一句话");
      return;
    }

    const type = requestedMode === "auto" ? detectParadigm(query) : requestedMode;
    state.lastAttempt = { query, type };
    const token = ++state.searchSeq;
    let loadingTimerId = null;
    // Dismiss the search input's soft keyboard right on submit so the IME does not
    // linger semi-transparently over the incoming skeleton or detail page.
    if (document.activeElement && typeof document.activeElement.blur === "function"
      && document.activeElement.closest?.(".search-card, .topbar")) {
      document.activeElement.blur();
    }
    // Clear the submitted home search box so returning Home always starts fresh
    // (unsubmitted drafts across L0 tab switches remain preserved).
    if (input && input.value) {
      input.value = "";
      autoGrow(input);
      updateSearchMeta();
    }
    const detachedInput = l0Fragments.home?.querySelector?.("#search-input");
    if (detachedInput && detachedInput.value) {
      detachedInput.value = "";
    }
    if (type === "reverse" && hasModelConfig()) {
      clearLoadingTimer();
      void startReverse(query);
      return;
    }

    // Cached fast-path: skip the skeleton/loading route completely when the entry is already
    // cached locally so opening a cached word/chunk/sentence performs a single crisp push with
    // zero skeleton flash and zero double-transition ghosting.
    const perf = activeOpenPerf || ((type === "word" || type === "chunk" || type === "sentence")
      ? startOpenPerf(query, "search")
      : null);
    if (hasModelConfig() && !options.skipCache) {
      let cachedHit = null;
      const tCache0 = perf ? nowMs() : 0;
      if (type === "word") {
        const hit = cacheGetWord(normalizeWord(query));
        if (hit) cachedHit = { type: "word", data: hit };
      } else if (type === "chunk") {
        const hit = cacheGetChunk(query);
        if (hit) cachedHit = { type: "chunk", data: hit };
      } else if (type === "sentence") {
        const detail = state.settings?.detailLevel || "standard";
        const sKey = await sentenceKey(query, sentenceLevelOf(state.settings?.sentenceLevel).id, detail);
        if (token !== state.searchSeq) return;
        const hit = sKey ? cacheGetSentence(sKey) : null;
        if (hit) cachedHit = { type: "sentence", data: hit };
      }
      if (perf) perf.cache = roundMs(nowMs() - tCache0);
      if (cachedHit) {
        clearLoadingTimer();
        if (perf) perf.mode = "cache";
        const tHist0 = perf ? nowMs() : 0;
        addHistory(cachedHit.type, query);
        if (perf) perf.hist = roundMs(nowMs() - tHist0);
        const route = cachedHit.type === "word"
          ? { name: "word", word: cachedHit.data.word, query, result: cachedHit.data }
          : cachedHit.type === "chunk"
            ? { name: "chunk", query, result: cachedHit.data }
            : { name: "sentence", id: cachedHit.data.id, query, result: cachedHit.data };
        setRevealMode("normal");
        navigate(route, { direction: "forward", returnSheet: options.returnSheet || null });
        maybeSupplementRoute(cachedHit.type, query, cachedHit.data, route);
        return;
      }
    }
    if (perf) perf.mode = hasModelConfig() ? "net" : "demo";

    navigate({ name: "loading", query, type }, { instant: !isNativeAppShell(), direction: "forward", returnSheet: options.returnSheet || null });
    startLoadingStatus(type);
    loadingTimerId = state.loadingTimer;

    try {
      let result;
      if (hasModelConfig()) {
        const onPreview = (preview) => {
          if (token !== state.searchSeq) return;
          updateStreamPreview(preview, type);
        };
        result = type === "word"
          ? await lookupWordDeduped(query, { onPreview })
          : await modelLookup(query, type, state.settings, { ...options, onPreview });
      } else if (type === "chunk") {
        await wait(620);
        throw new DemoMiss("chunk", query, ["by and large", "take off", "in the end"]);
      } else if (type === "reverse") {
        await wait(620);
        throw new DemoMiss("reverse", query, []);
      } else {
        await wait(820);
        result = lookupDemo(query, type);
      }
      if (loadingTimerId && state.loadingTimer === loadingTimerId) clearLoadingTimer();
      const stillOnLoadingShell = result.type === "reverse"
        ? state.route?.name === "reverse"
        : state.route?.name === "loading";
      const hasOtherWordLayer = state.wordLayers.some((rec) => !nativePushStack.includes(rec) && !rec.el?.classList?.contains("is-closing"));
      const nativePushClosing = Boolean(nativePushRecord?.el?.classList?.contains("is-closing"));
      const leftForWorkspace = Boolean(
        state.workspaceOpen
        || window.TALK_READER?.isDocOpen?.()
        || hasOtherWordLayer
        || nativePushClosing
      );
      if (token !== state.searchSeq || !stillOnLoadingShell || leftForWorkspace) {
        return;
      }
      const preserveOverlays = Boolean(state.sheetOpen);
      if (result.type !== "reverse") addHistory(result.type, query);
      const route = result.type === "word"
        ? { name: "word", word: result.data.word, query, result: result.data }
        : result.type === "chunk"
          ? { name: "chunk", query, result: result.data }
          : result.type === "reverse"
            ? { name: "reverse", id: result.data.id, result: result.data }
            : { name: "sentence", id: result.data.id, query, result: result.data };
      if (result.type === "reverse") {
        state.reverseThread = [{ role: "user", text: query }, { role: "assistant", result: result.data }];
      }
      setRevealMode("soft");
      /* The pending reverse shell was pushed a few milliseconds ago; a second
         replace in the same frame can be swallowed by the running transition.
         Render the settled route directly when we are already on the desk. */
      if (result.type === "reverse" && state.route?.name === "reverse") {
        try {
          history.replaceState({ route, depth: Number(history.state?.depth) || 1 }, "", routeHash(route));
        } catch (_) {}
        renderRoute(route, "forward", { instant: true, preserveOverlays });
      } else {
        navigate(route, { replace: true, instant: true, direction: "forward", fromSearchToken: token, preserveOverlays });
      }
      if (result.type !== "reverse") {
        maybeSupplementRoute(result.type, query, result.data, route);
      }
    } catch (error) {
      if (loadingTimerId && state.loadingTimer === loadingTimerId) clearLoadingTimer();
      const hasOtherWordLayer = state.wordLayers.some((rec) => !nativePushStack.includes(rec) && !rec.el?.classList?.contains("is-closing"));
      const nativePushClosing = Boolean(nativePushRecord?.el?.classList?.contains("is-closing"));
      const leftForWorkspace = Boolean(
        state.workspaceOpen
        || window.TALK_READER?.isDocOpen?.()
        || hasOtherWordLayer
        || nativePushClosing
      );
      if (token !== state.searchSeq || state.route?.name !== "loading" || leftForWorkspace) {
        return;
      }
      const preserveOverlays = Boolean(state.sheetOpen);
      clearLoadingTimer();
      if (error instanceof DemoMiss) {
        navigate({ name: "miss", type: error.type, query: error.query, suggestions: error.suggestions }, { replace: true, instant: true, fromSearchToken: token, preserveOverlays });
        return;
      }
      const message = error?.name === "AbortError"
        ? `${MODEL_TIMEOUT_TEXT}，已中断。`
        : String(error?.message || "模型返回了未知错误。");
      navigate({ name: "error", query, type, message }, { replace: true, instant: true, fromSearchToken: token, preserveOverlays });
    }
  }

  /* ============================================================
     Interactions
     ============================================================ */

  let suppressClickUntil = 0;

  async function handleClick(event) {
    if (Date.now() < suppressClickUntil) {
      suppressClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (app?.classList.contains("is-l2-first")) {
      const veiled = event.target.closest?.("[data-l2-mask]:not(.is-l2-revealed)");
      if (veiled) {
        event.preventDefault();
        event.stopPropagation();
        veiled.classList.add("is-l2-revealed");
        return;
      }
    }
    const target = event.target.closest("[data-action]");
    if (target) {
      await actions.dispatch(target.dataset.action, { event, target });
      return;
    }
    if (app?.classList.contains("is-l2-first")) {
      const revealed = event.target.closest?.("[data-l2-mask].is-l2-revealed");
      if (revealed) {
        revealed.classList.remove("is-l2-revealed");
      }
    }
  }

  function handleInput(event) {
    const target = event.target;
    if (target.id === "word-cache-file") {
      const file = target.files?.[0];
      target.value = "";
      if (!file) return;
      void importWordCache(file).then((count) => {
        refreshCacheUi();
        refreshCacheBorders();
        toast(`已导入 ${count} 个词条`);
      }).catch((error) => {
        toast(`导入失败：${String(error?.message || error)}`);
      });
      return;
    }
    if (target.id === "sync-bundle-file") {
      const file = target.files?.[0];
      target.value = "";
      if (!file) return;
      void settingsSheet.handleSyncBundleFile(file);
      return;
    }
    if (target.id === "translator-input") {
      updateTranslatorLanguage();
      return;
    }
    if (target.id === "workspace-translator-input") {
      syncTranslatorInputsFromWorkspace();
      return;
    }
    if (target.id === "search-input") {
      autoGrow(target, { isComposing: Boolean(event.isComposing) });
      updateSearchMeta({ syncPlaceholder: false });
      return;
    }
    if (target.matches("[data-profile-option]") && state.draft) {
      const profile = activeProfile(state.draft);
      if (!profile) return;
      const key = target.dataset.profileOption;
      if (key === "enableThinking") {
        profile.enableThinking = Boolean(target.checked);
        state.draft.enableThinking = profile.enableThinking;
      }
      if (key === "thinkingBudget") {
        const value = Math.max(0, Math.min(262144, Math.round(Number(target.value) || 0)));
        profile.thinkingBudget = value;
        state.draft.thinkingBudget = value;
      }
      scheduleSettingsCommit();
      return;
    }
    if (target.matches("[data-profile-name]") && state.draft) {
      const profile = activeProfile(state.draft);
      if (profile) profile.name = target.value;
      scheduleSettingsCommit();
      return;
    }
    if (target.matches("[data-example-style]")) {
      const id = target.dataset.exampleStyle;
      const next = exampleStyleOverrides();
      const value = String(target.value || "").trim();
      if (value) next[id] = value;
      else delete next[id];
      saveExampleStyles(next);
      return;
    }
    if (target.matches("[data-setting]") && state.draft) {
      const key = target.dataset.setting;
      state.draft[key] = target.type === "checkbox" ? target.checked : target.value;
      if (key === "l2First") {
        state.settings = { ...(state.settings || {}), l2First: Boolean(state.draft.l2First) };
        applyL2FirstMode();
      }
      if (key === "dailyNotifyTime") {
        const rawTime = String(target.value || "").trim();
        const isCompleteTime = /^\d{1,2}:\d{2}$/.test(rawTime);
        if (!isCompleteTime && event.type !== "change") return;
        const normalizedTime = normalizeDailyNotifyTime(rawTime);
        state.draft.dailyNotifyTime = normalizedTime;
        $$('[data-action="daily-notify-time"]').forEach((btn) => {
          const active = btn.dataset.time === normalizedTime;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-pressed", String(active));
        });
        commitSettingsDraft();
        return;
      }
      if (key === "dailyNotifyEnabled") {
        commitSettingsDraft();
        return;
      }
      if (key === "widgetBoundBookId") {
        window.TALK_NATIVE_WIDGET?.setBoundBook?.(String(state.draft.widgetBoundBookId || ""));
        commitSettingsDraft();
        return;
      }
      if (key === "reverseMaxTokens") {
        let value = Number(target.value) || 1500;
        for (const stop of [1000, 2000]) {
          if (Math.abs(value - stop) <= 40) value = stop;
        }
        if (String(value) !== String(target.value)) target.value = String(value);
        const badge = $("#reverse-token-value");
        if (badge) badge.textContent = String(value);
        const zone = $("#reverse-token-zone");
        if (zone) zone.textContent = reverseZoneName(value);
        const scale = $("#reverse-token-scale");
        if (scale) {
          [...scale.children].forEach((el, index) => {
            const active = index === (value < 1000 ? 0 : value < 2000 ? 1 : 2);
            el.classList.toggle("is-active", active);
          });
        }
      }
      if (key === "qwenTtsModel" || key === "qwenTtsVoice" || key === "qwenTtsInstruct") {
        if (key === "qwenTtsModel" && /^qwen3-tts/i.test(target.value) && /_v3\.1$/i.test(state.draft.qwenTtsVoice || "")) {
          state.draft.qwenTtsVoice = "Cherry";
          const voiceInput = $("#qwen-tts-voice");
          if (voiceInput) voiceInput.value = "Cherry";
        }
        state.draft.qwenTtsPreset = "custom";
        $$('[data-action="qwen-tts-preset"]').forEach((btn) => {
          btn.classList.remove("active");
          btn.setAttribute("aria-pressed", "false");
        });
        const activeLabel = $("#qwen-tts-active-label");
        if (activeLabel) {
          const v = String(state.draft.qwenTtsVoice || "Cindy_v3.1").trim() || "Cindy_v3.1";
          const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
          activeLabel.textContent = `${i18nT("自定义")} · ${v}`;
        }
        if (key === "qwenTtsModel") {
          const endpoint = $("#qwen-tts-endpoint");
          if (endpoint) {
            const profile = qwenTtsProfile(state.draft);
            if (profile) endpoint.textContent = `使用「${profile.name}」的 API 密钥 · ${qwenTtsEndpoint(profile, target.value)}`;
          }
        }
      }
      if (key === "apiKey" || key === "baseUrl" || key === "model") {
        const status = $("#api-test-status");
        if (status) {
          status.className = `key-status ${hasModelConfig(state.draft) ? "" : "off"}`;
          status.innerHTML = hasModelConfig(state.draft)
            ? `${icon("shield")} <span>已配置模型 · ${esc(state.draft.model || "自定义")}</span>`
            : "<span>演示模式 · 无需密钥</span>";
        }
      }
      scheduleSettingsCommit();
    }
  }

  function handleSubmit(event) {
    if (event.target.classList?.contains("practice-form")) {
      event.preventDefault();
      void submitPracticeForm(event.target);
      return;
    }
    if (event.target.classList?.contains("reverse-composer")) {
      event.preventDefault();
      submitReverseComposer();
      return;
    }
    if (event.target.id === "translator-form") {
      event.preventDefault();
      const input = $("#translator-input");
      if (input) openTranslationWorkspace(input.value);
      return;
    }
    if (event.target.id === "workspace-translator-form") {
      event.preventDefault();
      const input = $("#workspace-translator-input");
      if (input) {
        syncTranslatorInputsFromWorkspace();
        runTranslation(input.value);
      }
      return;
    }
    if (event.target.id !== "search-form") return;
    event.preventDefault();
    const input = $("#search-input");
    if (input) runSearch(input.value, state.mode);
  }

  const autoGrowLastLen = new WeakMap();

  function autoGrow(input, { isComposing = false } = {}) {
    if (!input || isComposing) return;
    const val = String(input.value || "");
    const prevLen = autoGrowLastLen.get(input) ?? 0;
    autoGrowLastLen.set(input, val.length);
    if (!val) {
      if (input.style.height) input.style.height = "";
      return;
    }
    // Fast-path: short single-line input never overflows 1 row, avoiding a forced
    // synchronous layout read (scrollHeight / clientHeight) on every keystroke.
    if (!input.style.height && !val.includes("\n") && val.length <= 22) {
      return;
    }
    const maxH = 130;
    // Grow directly without collapsing to "auto" so caret & scrollTop never jump mid-edit.
    if (input.scrollHeight > input.clientHeight + 1) {
      const next = `${Math.min(input.scrollHeight, maxH)}px`;
      if (input.style.height !== next) input.style.height = next;
      return;
    }
    // Only re-measure with height:auto when text actually shrank (deletion/cut) or unfocused programmatic fill.
    if (val.length < prevLen || document.activeElement !== input) {
      const prevScroll = input.scrollTop;
      input.style.height = "auto";
      const next = `${Math.min(input.scrollHeight, maxH)}px`;
      input.style.height = next;
      if (input.scrollTop !== prevScroll) input.scrollTop = prevScroll;
    }
  }

  function updateSearchMeta({ syncPlaceholder = false } = {}) {
    const input = $("#search-input");
    const label = $("#detect-label");
    if (!input || !label) return;
    const paradigmLabels = { word: "单词", chunk: "意群", sentence: "句子", reverse: "语境寻词" };
    const detected = state.mode === "auto" ? detectParadigm(input.value) : state.mode;
    const rawLabel = state.mode === "auto"
      ? `自动 · ${paradigmLabels[detected] || "单词"}`
      : `${paradigmLabels[state.mode] || "单词"}模式`;
    const nextLabel = window.TALK_I18N?.t ? window.TALK_I18N.t(rawLabel) : rawLabel;
    if (label.textContent !== nextLabel) label.textContent = nextLabel;
    if (syncPlaceholder) {
      const rawPlaceholder = state.mode === "sentence"
        ? "粘贴一句想读懂的英文…"
        : state.mode === "word"
          ? "输入一个想查的单词…"
          : state.mode === "chunk"
            ? "输入一个搭配或短语，例如 take off…"
            : "输入一个单词、一个搭配，或一句中文…";
      const nextPlaceholder = window.TALK_I18N?.t ? window.TALK_I18N.t(rawPlaceholder) : rawPlaceholder;
      if (input.placeholder !== nextPlaceholder) input.placeholder = nextPlaceholder;
    }
  }

  function openWordRoute(word, options = {}) {
    const raw = String(word || "").trim();
    if (raw.toLowerCase().startsWith("chunk:")) {
      const phrase = raw.slice(6).replace(/::(?:pure-en|en)$/i, "").replace(/-/g, " ").trim();
      if (phrase) runSearch(phrase, "chunk", options);
      return;
    }
    const key = normalizeWord(raw);
    const entry = DATA.words[key];
    if (entry) {
      const perf = activeOpenPerf || startOpenPerf(key, "api");
      perf.mode = "builtin";
      const tHist0 = nowMs();
      addHistory("word", key);
      perf.hist = roundMs(nowMs() - tHist0);
      navigate({ name: "word", word: key, result: entry }, { returnSheet: options.returnSheet || null });
      return;
    }
    runSearch(raw, "word", options);
  }

  /**
   * Unified active surface resolver: checks top overlay layer first, then main screen route.
   * All page-level actions (regenerate, delete cache, ask AI, save) read from here.
   */
  function getActiveSurface() {
    const top = state.wordLayers[state.wordLayers.length - 1];
    if (top) {
      const kind = top.kind || "word";
      const query = kind === "chunk"
        ? (top.data?.chunk || top.word || "")
        : kind === "sentence"
          ? (top.data?.text || top.word || "")
          : (top.data?.word || top.word || "");
      return { kind, query, data: top.data || null, isLayer: true, record: top };
    }
    const name = state.route?.name || "home";
    if (name === "word") {
      const data = getWord(state.route);
      return { kind: "word", query: data?.word || state.route?.word || "", data, isLayer: false, record: null };
    }
    if (name === "chunk") {
      const data = getChunk(state.route);
      return { kind: "chunk", query: data?.chunk || state.route?.query || "", data, isLayer: false, record: null };
    }
    if (name === "sentence") {
      const data = getSentence(state.route);
      return { kind: "sentence", query: data?.text || "", data, isLayer: false, record: null };
    }
    return { kind: name, query: "", data: null, isLayer: false, record: null };
  }

  function activeWordData() {
    const surface = getActiveSurface();
    return surface.kind === "word" ? surface.data : null;
  }

  function bookmarkKey() {
    const topLayer = state.wordLayers[state.wordLayers.length - 1];
    if (topLayer?.kind === "chunk" && topLayer.data?.chunk) return String(topLayer.data.chunk).trim().toLowerCase();
    if (topLayer?.kind === "sentence" && topLayer.data?.text) return `sentence:${String(topLayer.data.text).trim()}`;
    const active = activeWordData();
    if (active?.word) return normalizeWord(active.word);
    if (state.route.name === "sentence") {
      const text = String(state.route.result?.text || state.route.query || "").trim();
      return text ? `sentence:${text}` : null;
    }
    if (state.route.name === "chunk") {
      const text = String(state.route.result?.chunk || state.route.query || "").trim().toLowerCase();
      return text || null;
    }
    return null;
  }

  function syncSaveButton(item, saved) {
    if (!item) return;
    item.classList.toggle("is-saved", saved);
    item.setAttribute("aria-pressed", String(saved));
    item.setAttribute("aria-label", saved ? "取消收藏" : "收藏");
    item.setAttribute("title", saved ? "已收藏" : "收藏");
    const baseLabel = item.dataset.saveLabel;
    if (baseLabel) {
      item.innerHTML = `${icon("bookmark")} ${saved ? "已收藏" : esc(baseLabel)}`;
    }
  }

  function syncAllSaveButtons() {
    $$('[data-action="save"][data-bookmark]').forEach((item) => {
      const bm = item.dataset.bookmark || "";
      const aliases = item.dataset.bookmarkAliases ? item.dataset.bookmarkAliases.split("\n").filter(Boolean) : [];
      syncSaveButton(item, isAnyBookmarkSaved(bm, aliases));
    });
  }

  function toggleSaved(button) {
    const btnBookmark = button?.dataset?.bookmark || "";
    const btnAliases = button?.dataset?.bookmarkAliases
      ? button.dataset.bookmarkAliases.split("\n").filter(Boolean)
      : [];
    const primary = bookmarkKey() || (btnBookmark ? parseSavedEntry(btnBookmark).text : "");
    if (!primary) return;
    const wb = window.TALK_WORDBOOKS;
    if (wb) wb.loadStore(state.saved);
    const candidates = [...new Set([primary, btnBookmark, ...btnAliases].filter(Boolean))];
    const matched = candidates.filter((k) => isSavedKey(k));
    if (matched.length) {
      for (const mk of matched) {
        if (wb) wb.removeTerm(mk);
        const idx = findSavedIndex(mk);
        if (idx >= 0) state.saved.splice(idx, 1);
      }
      toast("已移出词汇书库");
    } else {
      if (wb) wb.addTerm(primary, wb.DEFAULT_BOOK_ID);
      state.saved.unshift(primary);
      toast("已收入「密集书库」");
    }
    if (wb) state.saved = wb.allTermsFlat();
    persistSaved();
    const saved = isAnyBookmarkSaved(primary, candidates);
    syncSaveButton(button, saved);
    syncAllSaveButtons();
  }

  async function copyCurrentPage() {
    let text = "";
    const active = activeWordData();
    if (active) {
      text = `${active.word} ${active.phonetic}\n${active.translation}\n${active.short}`;
    } else if (state.route.name === "sentence") {
      const sentence = getSentence(state.route);
      if (sentence) text = `${sentence.text}\n${sentence.translation}`;
    }
    if (!text) return;
    const copied = await copyText(text);
    toast(copied ? "Copied to clipboard" : "Could not copy in this browser");
  }

  function toast(message, options = null) {
    if (!toastEl) return;
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    const translated = window.TALK_I18N?.t ? window.TALK_I18N.t(message) : message;
    toastEl.replaceChildren();
    toastEl.classList.remove("has-action");
    if (options && options.actionLabel && typeof options.onAction === "function") {
      const msgSpan = document.createElement("span");
      msgSpan.className = "toast-msg";
      msgSpan.textContent = translated;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action-btn";
      btn.textContent = window.TALK_I18N?.t ? window.TALK_I18N.t(options.actionLabel) : options.actionLabel;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (state.toastTimer) {
          window.clearTimeout(state.toastTimer);
          state.toastTimer = null;
        }
        toastEl.classList.remove("show", "has-action");
        options.onAction();
      }, { once: true });
      toastEl.append(msgSpan, btn);
      toastEl.classList.add("has-action");
    } else {
      toastEl.textContent = translated;
    }
    toastEl.classList.add("show");
    const duration = Number(options?.duration) || (options?.actionLabel ? 5200 : 2300);
    state.toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("show", "has-action");
      state.toastTimer = null;
    }, duration);
  }

  window.addEventListener("talk:lang-change", () => {
    applyL2FirstMode();
    document.title = pageTitle(state.route);
    if (state.route?.name === "reader") {
      window.TALK_READER?.onLangChange?.();
    } else if (state.route && state.route.name !== "loading") {
      refreshThemedPage();
    }
    updateSearchMeta({ syncPlaceholder: true });
    scheduleInstantIndicatorSync();
  });

  let lastWordbookStorageWarn = 0;
  window.addEventListener("talk:wordbook-storage-error", () => {
    const now = Date.now();
    if (now - lastWordbookStorageWarn < 6000) return;
    lastWordbookStorageWarn = now;
    toast("词汇书库存储已满，这次改动可能没保存。先导出 JSON 备份，再删掉一些词条。");
  });

  document.addEventListener("input", (event) => {
    if (event.target?.id === "wb-import-textarea") updateWordbookImportHint();
  });

  /* ============================================================
     Keyboard
     ============================================================ */

  function handleKeydown(event) {
    if (event.key === "Escape") {
      if (unwindBackStep()) {
        event.preventDefault();
        return;
      }
      const input = $("#search-input");
      if (input && document.activeElement === input) input.blur();
    }

    if (state.wordLayers.length && !state.sheetOpen) {
      const active = document.activeElement;
      const inField = Boolean(
        active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable)
      );
      if (!inField && handleDeckQuizKeydown(event)) return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const top = state.wordLayers[state.wordLayers.length - 1];
      const active = document.activeElement;
      const inField = Boolean(
        active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable)
      );
      if (top?.deck && !state.sheetOpen && !inField && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        stepActiveDeck(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      const input = $("#search-input");
      if (input) {
        event.preventDefault();
        input.focus();
        input.select();
      }
    }

    if (event.key === "Enter" && !event.shiftKey && (event.target?.id === "search-input" || event.target?.classList?.contains("practice-input"))) {
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.target.form?.requestSubmit();
    }
  }

  /* ============================================================
     Init & bridges
     ============================================================ */

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") return;
    if (window.Capacitor?.isNativePlatform?.()) return;
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((error) => {
      console.warn("PWA service worker registration failed.", error);
    });
  }

  function setupInstallPrompt() {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.installPrompt = event;
      const button = $("#install-app");
      if (button) button.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      state.installPrompt = null;
      const button = $("#install-app");
      if (button) button.hidden = true;
      toast("已安装到主屏幕");
    });
  }

  function setupViewportKeyboardSync() {
    const vv = window.visualViewport;
    let lastKb = -1;
    let lastHeight = window.innerHeight;
    const sync = () => {
      const kb = vv
        ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
        : 0;
      const effectiveKb = kb > 40 ? kb : 0;
      if (effectiveKb !== lastKb) {
        lastKb = effectiveKb;
        document.documentElement.style.setProperty("--kb-inset", `${effectiveKb}px`);
      }
      const nextHeight = vv ? Math.round(vv.height) : window.innerHeight;
      const shrank = nextHeight < lastHeight - 60;
      lastHeight = nextHeight;
      if (shrank) {
        const active = document.activeElement;
        if (active instanceof Element && active.matches("input, textarea") && active.id !== "reverse-input") {
          window.requestAnimationFrame(() => {
            try { active.scrollIntoView({ block: "nearest" }); } catch (_) { /* ignore */ }
          });
        }
      }
    };
    if (vv) {
      vv.addEventListener("resize", sync, { passive: true });
      vv.addEventListener("scroll", sync, { passive: true });
    }
    window.addEventListener("resize", sync, { passive: true });
  }

  const KV_LEGACY_KEYS = [
    "talk.reverse.threads.v1",
    "talk.reverse.threads.v1.en",
    "talk.reverse.threads.v1.pure-en",
    "talk.reverse.v2",
    "talk.reverse.v2.en",
    "talk.reverse.v2.pure-en",
    "talk.translations.v3",
    "talk.translations.v3.en",
    "talk.translations.v3.pure-en"
  ];

  function applyGdriveOAuthResult(oauthRes) {
    if (!oauthRes) return false;
    if (oauthRes.error && !oauthRes.accessToken) {
      toast(`Google 授权未完成：${String(oauthRes.error).slice(0, 100)}`);
      return true;
    }
    if (!oauthRes.accessToken) return false;
    const nextSync = normalizeCloudSyncConfig(state.settings.cloudSync);
    nextSync.provider = "gdrive";
    nextSync.gdriveAccessToken = oauthRes.accessToken;
    nextSync.gdriveTokenExpiresAt = oauthRes.expiresAt || 0;
    nextSync.gdriveAuthorized = true;
    state.settings.cloudSync = nextSync;
    if (state.draft) state.draft.cloudSync = { ...nextSync };
    persistSettings(state.settings);
    updateCloudCorner();
    settingsSheetRef?.refreshCloudSyncCard?.();
    window.setTimeout(() => toast("Google 云同步已连接"), 350);
    return true;
  }

  function showApkOAuthBridgeOverlay(oauthRes) {
    const intentUrl = buildApkReturnIntentUrl({
      scheme: oauthRes.scheme,
      accessToken: oauthRes.accessToken,
      expiresIn: oauthRes.expiresIn,
      error: oauthRes.error
    });
    const schemeUrl = buildApkReturnSchemeUrl({
      scheme: oauthRes.scheme,
      accessToken: oauthRes.accessToken,
      expiresIn: oauthRes.expiresIn,
      error: oauthRes.error
    });
    const ok = Boolean(oauthRes.accessToken);
    const el = document.createElement("div");
    el.className = "apk-oauth-bridge";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `
      <div class="apk-oauth-bridge-card">
        <span class="apk-oauth-bridge-mark">talk.</span>
        <h2>${ok ? "Google 授权成功" : "Google 授权未完成"}</h2>
        <p>${ok ? "正在将登录凭证带回 talk. 应用。如果浏览器拦截了自动跳转，请轻点下方按钮返回。" : esc(oauthRes.error || "请返回应用后重试。")}</p>
        <a class="btn btn-primary apk-oauth-bridge-btn" href="${attr(intentUrl)}">返回 talk. 应用</a>
        <a class="apk-oauth-bridge-alt" href="${attr(schemeUrl)}">备用返回链接</a>
      </div>`;
    document.body.appendChild(el);
    // Attempt automatic handoff once; Chromium/Edge on Android may block non-gesture
    // external-app launches, in which case the 1-tap button above always succeeds.
    if (/Android/i.test(navigator.userAgent || "")) {
      window.setTimeout(() => {
        try { window.location.href = intentUrl; } catch (_) { /* wait for user tap */ }
      }, 120);
    }
  }

  function applyTalkCloudAuthResult(authRes) {
    if (!authRes) return false;
    if (authRes.error && !authRes.sessionToken) {
      toast(`Google 登录未完成：${String(authRes.error).slice(0, 120)}`);
      return true;
    }
    if (!authRes.sessionToken) return false;
    const nextSync = normalizeCloudSyncConfig(state.settings.cloudSync);
    let targetProvider = "";
    try {
      targetProvider = sessionStorage.getItem("talk.oauth.targetProvider") || "";
      sessionStorage.removeItem("talk.oauth.targetProvider");
    } catch (_) { /* no-op */ }
    if (targetProvider === "gdrive" || targetProvider === "cloudrun") {
      nextSync.provider = targetProvider;
    } else if (nextSync.provider !== "gdrive") {
      nextSync.provider = "cloudrun";
    }
    if (authRes.cloudRunUrl && !nextSync.cloudRunUrl) {
      nextSync.cloudRunUrl = authRes.cloudRunUrl;
    }
    nextSync.cloudRunSessionToken = authRes.sessionToken;
    nextSync.cloudRunSessionExpiresAt = authRes.expiresAt || 0;
    nextSync.cloudRunHasDriveRefresh = Boolean(authRes.hasDriveRefresh);
    if (authRes.email) nextSync.cloudRunGoogleEmail = authRes.email;
    if (authRes.accessToken) {
      nextSync.gdriveAccessToken = authRes.accessToken;
      nextSync.gdriveTokenExpiresAt = authRes.accessExpiresAt || 0;
      nextSync.gdriveAuthorized = true;
    }
    state.settings.cloudSync = nextSync;
    if (state.draft) state.draft.cloudSync = { ...nextSync };
    persistSettings(state.settings);
    updateCloudCorner();
    settingsSheetRef?.refreshCloudSyncCard?.();
    const msg = authRes.hasDriveRefresh
      ? "Google 已登录 · 已启用 90 天会话与云盘自动续期"
      : "Google 已登录 · 已启用 90 天长期会话";
    window.setTimeout(() => toast(msg), 350);
    return true;
  }

  function handleNativeOAuthCallbackUrl(rawUrl) {
    const talkAuth = parseTalkCloudAuthUrl(rawUrl);
    if (talkAuth) return applyTalkCloudAuthResult(talkAuth);
    const parsed = parseGdriveOAuthUrl(rawUrl);
    if (!parsed) return false;
    return applyGdriveOAuthResult(parsed);
  }

  async function init() {
    await unlockStoredKeys();
    const talkAuth = captureTalkCloudSessionFromHash();
    const gdriveOAuth = (!talkAuth && !window.__TALK_APK_OAUTH_BRIDGE_HANDLED__) ? captureGdriveTokenFromHash() : null;
    if (talkAuth) {
      applyTalkCloudAuthResult(talkAuth);
    } else if (gdriveOAuth?.apkBridge) {
      showApkOAuthBridgeOverlay(gdriveOAuth);
    } else if (gdriveOAuth?.accessToken || gdriveOAuth?.error) {
      applyGdriveOAuthResult(gdriveOAuth);
    } else if (window.__TALK_PENDING_OAUTH_URL__) {
      const pendingUrl = window.__TALK_PENDING_OAUTH_URL__;
      window.__TALK_PENDING_OAUTH_URL__ = "";
      handleNativeOAuthCallbackUrl(pendingUrl);
    } else if (hadPlainKeys()) {
      persistSettings(state.settings);
    }
    window.addEventListener("talk:oauth-callback", (event) => {
      const url = event?.detail?.url || window.__TALK_PENDING_OAUTH_URL__ || "";
      window.__TALK_PENDING_OAUTH_URL__ = "";
      if (url) handleNativeOAuthCallbackUrl(url);
    });
    updateCloudCorner();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        updateCloudCorner();
        scheduleDailyEdition({ delayMs: 600 });
        syncNativeWidgetSnapshot();
      }
    });
    window.setInterval(updateCloudCorner, 60_000);
    setupInstallPrompt();
    setupViewportKeyboardSync();
    await initKvStore(KV_LEGACY_KEYS);
    rssService.init();
    await window.TALK_WORDBOOKS?.initStore?.(state.saved);
    window.addEventListener("talk:saved-changed", syncAllSaveButtons);
    window.addEventListener("talk:saved-changed", () => syncNativeWidgetSnapshot());
    window.addEventListener("talk:reader-docs-changed", () => syncNativeWidgetSnapshot());
    window.addEventListener("talk:native-resume", () => syncNativeWidgetSnapshot());
    syncSavedFromWordbooks();
    await initThemeStore();
    applyCacheDisplay();
    applyL2FirstMode();
    applyContentCopy();
    $$("[data-app-version]").forEach((element) => { element.textContent = `v${APP_VERSION}`; });
    await initWordStore();
    let wordSwipe = null;
    app.addEventListener("pointerdown", (event) => {
      const pager = event.target.closest?.(".meaning-pager");
      if (!pager) return;
      wordSwipe = { pager, x: event.clientX, y: event.clientY };
    }, { passive: true });
    app.addEventListener("pointerup", (event) => {
      if (!wordSwipe) return;
      const swipe = wordSwipe;
      wordSwipe = null;
      const dx = event.clientX - swipe.x;
      const dy = event.clientY - swipe.y;
      if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        moveWordPos(swipe.pager, dx < 0 ? 1 : -1);
      }
    }, { passive: true });
    app.addEventListener("pointercancel", () => { wordSwipe = null; }, { passive: true });

    document.addEventListener("pointerdown", (ev) => {
      const btn = ev.target?.closest?.("[data-action]");
      if (!btn) return;
      const act = btn.dataset.action || "";
      if (act === "word" || act === "lookup" || act === "saved-item" || act === "layer-word" || act === "open-wordbook-deck") {
        lastTapMeta = { at: nowMs(), action: act };
      }
    }, { capture: true, passive: true });
    document.addEventListener("click", handleClick);
    function englishOnly(text) {
      const head = String(text || "").split(/\s[—–]\s|\s-\s/)[0] || "";
      const cleaned = head.replace(/[「」“”"'`]/g, "").replace(/\s+/g, " ").trim();
      return /[A-Za-z]/.test(cleaned) ? cleaned : "";
    }

    function appendToComposer(text) {
      const host = reverseView.activeReverseHost?.() || document;
      const field = $("#reverse-input", host) || $("#reverse-input");
      if (!field) return false;
      const clean = String(text || "").replace(/\s+/g, " ").trim();
      if (!clean) return false;
      const current = field.value;
      const start = typeof field.selectionStart === "number" ? field.selectionStart : current.length;
      const end = typeof field.selectionEnd === "number" ? field.selectionEnd : start;
      const before = current.slice(0, start);
      const after = current.slice(end);
      const padLeft = before && !/\s$/.test(before) ? " " : "";
      const padRight = after && !/^\s/.test(after) ? " " : "";
      const inserted = `${padLeft}${clean}${padRight}`;
      field.value = `${before}${inserted}${after}`;
      const nextCaret = before.length + inserted.length;
      field.focus();
      field.setSelectionRange(nextCaret, nextCaret);
      toast("已加入输入框");
      return true;
    }

    function caretTextPoint(x, y) {
      if (typeof document.caretRangeFromPoint === "function") {
        const range = document.caretRangeFromPoint(x, y);
        if (range) return { node: range.startContainer, offset: range.startOffset };
      }
      if (typeof document.caretPositionFromPoint === "function") {
        const pos = document.caretPositionFromPoint(x, y);
        if (pos) return { node: pos.offsetNode, offset: pos.offset };
      }
      return null;
    }

    function unwrapTransientWord(span) {
      if (!span || !span.parentNode) return;
      const parent = span.parentNode;
      parent.replaceChild(document.createTextNode(span.textContent || ""), span);
      parent.normalize();
    }

    function resolveTableLongPressTarget(target, clientX, clientY) {
      const elTarget = target instanceof Element ? target : null;
      const card = elTarget?.closest(".reverse-markdown .rev-compare-card");
      if (!card || elTarget.closest("input, textarea, [contenteditable], .rev-compare-k")) return null;
      const anchor = elTarget.closest(".rev-anchor");
      if (anchor?.dataset?.text) {
        return { card, el: anchor, word: anchor.dataset.text.trim(), transient: false };
      }
      const inline = elTarget.closest("strong, em, code");
      if (inline && card.contains(inline)) {
        const word = englishOnly(inline.textContent || "");
        if (word && word.split(/\s+/).length <= 5) {
          inline.classList.add("rev-press-inline");
          return { card, el: inline, word, transient: false, cleanupClass: "rev-press-inline" };
        }
      }
      const pt = caretTextPoint(clientX, clientY);
      if (!pt || pt.node?.nodeType !== 3 || !card.contains(pt.node)) return null;
      if (pt.node.parentElement?.closest?.(".rev-compare-k")) return null;
      const txt = pt.node.nodeValue || "";
      if (!txt) return null;
      const isWordChar = (ch) => /[A-Za-z0-9'’-]/.test(ch || "");
      let idx = Math.min(Math.max(0, pt.offset), Math.max(0, txt.length - 1));
      if (!isWordChar(txt[idx]) && idx > 0 && isWordChar(txt[idx - 1])) idx -= 1;
      if (!isWordChar(txt[idx])) return null;
      let start = idx;
      let end = idx + 1;
      while (start > 0 && isWordChar(txt[start - 1])) start -= 1;
      while (end < txt.length && isWordChar(txt[end])) end += 1;
      while (start < end && !/[A-Za-z0-9]/.test(txt[start])) start += 1;
      while (end > start && !/[A-Za-z0-9]/.test(txt[end - 1])) end -= 1;
      const word = txt.slice(start, end).trim();
      if (!word || !/[A-Za-z]/.test(word)) return null;
      try {
        const range = document.createRange();
        range.setStart(pt.node, start);
        range.setEnd(pt.node, end);
        const span = document.createElement("span");
        span.className = "rev-press-word";
        range.surroundContents(span);
        return { card, el: span, word, transient: true };
      } catch (_) {
        return null;
      }
    }

    let pressStart = null;
    let tablePress = null;
    let suppressContextUntil = 0;

    function clearTablePress({ immediate = false } = {}) {
      if (!tablePress) return;
      const active = tablePress;
      tablePress = null;
      if (active.visualTimer) window.clearTimeout(active.visualTimer);
      if (active.triggerTimer) window.clearTimeout(active.triggerTimer);
      active.card?.classList?.remove("is-table-pressing");
      active.el?.classList?.remove("is-long-pressing", "is-long-pressing-multiline");
      if (active.cleanupClass) {
        if (immediate) active.el?.classList?.remove(active.cleanupClass);
        else window.setTimeout(() => active.el?.classList?.remove(active.cleanupClass), 240);
      }
      if (active.transient) {
        if (immediate) unwrapTransientWord(active.el);
        else window.setTimeout(() => unwrapTransientWord(active.el), 240);
      }
    }

    document.addEventListener("pointerdown", (event) => {
      if (event.button && event.button !== 0) return;
      clearTablePress({ immediate: true });
      pressStart = { x: event.clientX, y: event.clientY, at: Date.now(), target: event.target };
      if ($("#reverse-input")) {
        const hit = resolveTableLongPressTarget(event.target, event.clientX, event.clientY);
        if (hit) {
          const stateObj = {
            ...hit,
            x: event.clientX,
            y: event.clientY,
            triggered: false,
            visualTimer: 0,
            triggerTimer: 0
          };
          tablePress = stateObj;
          stateObj.visualTimer = window.setTimeout(() => {
            if (tablePress !== stateObj || !stateObj.el.isConnected) return;
            stateObj.card.classList.add("is-table-pressing");
            const cls = stateObj.el.getClientRects().length > 1 ? "is-long-pressing-multiline" : "is-long-pressing";
            stateObj.el.classList.add(cls);
          }, 65);
          stateObj.triggerTimer = window.setTimeout(() => {
            if (tablePress !== stateObj || !stateObj.el.isConnected) return;
            stateObj.triggered = true;
            suppressClickUntil = Date.now() + 700;
            suppressContextUntil = Date.now() + 700;
            const word = stateObj.word;
            tapFeedback();
            clearTablePress({ immediate: true });
            pressStart = null;
            gotoReverseAnchor(word);
          }, 465);
        }
      }
    }, { passive: true });

    document.addEventListener("pointermove", (event) => {
      if (!tablePress) return;
      if (Math.hypot(event.clientX - tablePress.x, event.clientY - tablePress.y) > 12) {
        clearTablePress();
      }
    }, { passive: true });

    document.addEventListener("pointercancel", () => {
      pressStart = null;
      clearTablePress({ immediate: true });
    }, { passive: true });

    document.addEventListener("contextmenu", (event) => {
      const inTable = event.target instanceof Element && event.target.closest(".reverse-markdown .rev-compare-card");
      if (inTable && (tablePress || Date.now() < suppressContextUntil)) {
        event.preventDefault();
      }
    });

    document.addEventListener("pointerup", (event) => {
      const start = pressStart;
      pressStart = null;
      if (tablePress) {
        const wasTriggered = tablePress.triggered;
        clearTablePress();
        if (wasTriggered) {
          suppressClickUntil = Date.now() + 300;
          return;
        }
      }
      if (contextBubble?.isOpen?.()) return;
      if (!start || Date.now() - start.at < 450) return;
      if (start.target instanceof Element && start.target.closest("input, textarea, [contenteditable]")) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 14) return;
      if (!$("#reverse-input")) return;
      if (start.target instanceof Element && start.target.closest(".reverse-markdown .rev-compare-card")) return;
      const anchor = start.target instanceof Element ? start.target.closest(".rev-anchor") : null;
      if (anchor?.dataset?.text) {
        if (appendToComposer(`「${anchor.dataset.text.trim()}」`)) {
          suppressClickUntil = Date.now() + 700;
          return;
        }
      }
      const selection = window.getSelection();
      const text = englishOnly(selection?.toString() || "");
      if (!text) return;
      const node = selection.anchorNode;
      const element = node?.nodeType === 3 ? node.parentElement : node;
      if (!element?.closest?.(".reverse-markdown")) return;
      if (appendToComposer(text)) suppressClickUntil = Date.now() + 700;
    });

    document.addEventListener("keydown", (event) => {
      const anchor = event.target instanceof Element ? event.target.closest(".rev-anchor") : null;
      if (anchor && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        gotoReverseAnchor(anchor.dataset.text || "");
        return;
      }
      const example = event.target instanceof Element ? event.target.closest('[data-action="example-lookup"]') : null;
      if (example && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        example.click();
        return;
      }
      if (event.key !== "Enter" || event.target?.id !== "reverse-input") return;
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      submitReverseComposer();
    });
    app.addEventListener("input", handleInput);
    app.addEventListener("change", handleInput);
    app.addEventListener("compositionend", (event) => {
      if (event.target?.id === "search-input") {
        autoGrow(event.target, { isComposing: false });
        updateSearchMeta({ syncPlaceholder: false });
      }
    });
    app.addEventListener("submit", handleSubmit);
    document.addEventListener("keydown", handleKeydown);

    window.__TALK_UNWIND_BACK__ = unwindBackStep;

    window.addEventListener("popstate", (event) => {
      if (suppressNextPopstate) {
        suppressNextPopstate = false;
        return;
      }
      // Browser back should peel one overlay/sub-view at a time. The URL has already
      // moved to the previous history entry, so immediately move forward
      // again while closing the overlay; otherwise the app would jump to the
      // previous page and close every layer at once.
      if (contextBubble?.isOpen?.() || state.sheetOpen || state.wordLayers.length || state.workspaceOpen || window.TALK_READER?.hasOpenModal?.() || window.TALK_READER?.isDocOpen?.()) {
        unwindBackStep();
        suppressNextPopstate = true;
        history.forward();
        window.setTimeout(() => { suppressNextPopstate = false; }, 700);
        return;
      }
      state.searchSeq += 1;
      clearLoadingTimer();
      const stored = event.state?.route;
      const route = stored && stored.name && routeHash(stored) === location.hash
        ? stored
        : routeFromHash();
      const prevDepth = currentHistoryDepth;
      const nextDepth = Number(event.state?.depth) || 0;
      const popDirection = nextDepth <= prevDepth ? "back" : "forward";
      currentHistoryDepth = nextDepth;
      let restoreSheet = null;
      if (popDirection === "back") {
        restoreSheet = routeSheetOrigins.get(prevDepth) || null;
        for (const k of routeSheetOrigins.keys()) {
          if (k >= prevDepth) routeSheetOrigins.delete(k);
        }
      }
      renderRoute(route, popDirection, { restoreReturn: popDirection === "back" });
      if (restoreSheet) {
        window.setTimeout(() => {
          if (!state.sheetOpen) restoreSheetOrigin(restoreSheet);
        }, 60);
      }
    });

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";

    const storedRoute = history.state?.route;
    const initial = storedRoute && storedRoute.name && routeHash(storedRoute) === location.hash
      ? storedRoute
      : routeFromHash();
    currentHistoryDepth = 0;
    history.replaceState({ route: initial, depth: 0 }, "", routeHash(initial));
    setupReveal();
    renderRoute(initial, "forward", { instant: true });
    let lastDeepLinkKey = "";
    let lastDeepLinkAt = 0;
    function handleNativeDeepLink(detail) {
      if (!detail || typeof detail !== "object") return false;
      const key = String(detail.rawUrl || `${detail.kind || ""}|${detail.id || ""}|${detail.q || ""}|${detail.bookId || ""}`).trim();
      const now = Date.now();
      if (key && key === lastDeepLinkKey && now - lastDeepLinkAt < 1500) return false;
      lastDeepLinkKey = key;
      lastDeepLinkAt = now;

      const kind = String(detail.kind || "home").toLowerCase();
      const q = String(detail.q || "").trim();
      const id = String(detail.id || "").trim();
      const bookId = String(detail.bookId || "").trim();

      contextBubble?.hide?.();
      closeAllWordLayers({ immediate: true });
      if (state.workspaceOpen) closeTranslationWorkspace({ immediate: true });
      if (window.TALK_READER?.isDocOpen?.()) {
        window.TALK_READER.closeDoc?.({ immediate: true });
      }
      closeSheet({ immediate: true });

      if (kind === "word" && q) {
        openWordRoute(q);
        return true;
      }
      if (kind === "chunk" && q) {
        runSearch(q, "chunk");
        return true;
      }
      if (kind === "sentence") {
        if (id) {
          const hit = DATA.sentences.find((item) => item.id === id);
          if (hit) {
            addHistory("sentence", hit.text);
            navigate({ name: "sentence", id: hit.id, result: hit });
            return true;
          }
        }
        if (q) {
          runSearch(q, "sentence");
          return true;
        }
      }
      if (kind === "wordbook") {
        const books = window.TALK_WORDBOOKS?.listBooks?.() || [];
        const targetBook = bookId && books.find((b) => b.id === bookId);
        if (targetBook && typeof historySheet?.restoreSheetOrigin === "function") {
          historySheet.restoreSheetOrigin({
            type: "history",
            tab: "wordbooks",
            wordbookSubTab: "books",
            bookId: targetBook.id
          });
          return true;
        }
        openHistorySheet("wordbooks");
        if (bookId && !targetBook) {
          toast("未在词库中找到该词册，已打开全部词册");
        }
        return true;
      }
      navigate({ name: "home" });
      return true;
    }

    window.addEventListener("talk:native-deeplink", (event) => {
      handleNativeDeepLink(event?.detail);
    });
    window.addEventListener("talk:notify-permission", (event) => {
      const granted = Boolean(event?.detail?.granted);
      toast(granted ? "已开启每日一词通知权限" : "请在系统设置中为 talk. 开启通知权限");
    });

    setupSmoothScroll();
    registerServiceWorker();
    void rssService.refreshPinnedIfStale();
    scheduleDailyEdition({ delayMs: 1200 });
    syncNativeWidgetSnapshot({ immediate: true });
    syncNativeNotificationSchedule();
    void window.TALK_READER?.refreshDocCount?.().then(() => syncNativeWidgetSnapshot());
    if (window.__TALK_PENDING_DEEPLINK__) {
      const pendingLink = window.__TALK_PENDING_DEEPLINK__;
      window.__TALK_PENDING_DEEPLINK__ = null;
      handleNativeDeepLink(pendingLink);
    }

    // Expose a tiny debugging surface for the design review.
    window.TALK_APP = {
      goHome: () => navigate({ name: "home" }, { replace: true }),
      openWord: (word) => openWordRoute(word),
      openSentence: (id) => {
        const sentence = DATA.sentences.find((item) => item.id === id);
        if (sentence) navigate({ name: "sentence", id, result: sentence });
      },
      search: (query, mode = "auto") => runSearch(query, mode),
      ensureDailySalon: (opts) => ensureDailyEdition(opts),
      buildWidgetSnapshot: collectWidgetSnapshot,
      handleDeepLink: handleNativeDeepLink,
      wordCacheStats,
      exportWordCache,
      perfLogs: () => getPerfLogs(),
      exportDiagText: () => fullDiagText(),
      state
    };
  }

  window.__TALK_BRIDGE__ = {
    isWordCached: (term) => isTermLocallyCached(term),
    callWordbookAi,
    openWordbooksSheet: () => openHistorySheet("wordbooks"),
    openReaderWithBook: (bookId) => {
      closeSheet({ immediate: true });
      navigate({ name: "reader" }, { replace: false, instant: true, moduleSwitch: true });
      window.setTimeout(() => window.TALK_READER?.selectWordbook?.(bookId), 80);
    },
    openReaderWithArticle,
    getRssFeeds: () => rssService.listFeeds(),
    getAllRssArticles: (opts) => rssService.getAllArticles(opts),
    refreshAllRss: () => rssService.refreshAllFeeds(),
    getRssAutoFetchFull: () => rssService.getState().autoFetchFull !== false,
    isRssSummaryOnly: (item) => rssService.isSummaryOnlyArticle(item),
    fetchRssArticleFull: (feedId, articleId, opts) => rssService.fetchArticleFullContent(feedId, articleId, opts),
    formatRssDate: (ts) => formatRssDate(ts),
    hasModelConfig: () => hasModelConfig(),
    renderEntryBodyHtml: (kind, data) => {
      if (!data) return "";
      const full = kind === "chunk" ? chunkPage(ensureChunk(data)) : wordPage(ensureWord(data));
      return full.replace(/^\s*<header class="topbar">[\s\S]*?<\/header>/i, "");
    },
    enhanceEntryDom: (container) => {
      if (!container) return;
      enhanceWordColumns(container);
      container.querySelectorAll(".reveal, .reveal-item").forEach((el) => el.classList.add("is-in"));
      refreshCacheBorders(container);
    },
    lookupFullEntry: async (phrase, mode = "word") => {
      const clean = String(phrase || "").trim();
      if (!clean) return null;
      const isChunk = mode === "chunk" || clean.includes(" ");
      if (isChunk) {
        const cached = cacheGetChunk(clean);
        if (cached) return { kind: "chunk", data: cached };
        const demo = DATA.chunks?.[chunkSlug(clean)];
        if (demo) return { kind: "chunk", data: ensureChunk(demo) };
        if (!hasModelConfig()) return null;
        const res = await modelLookup(clean, "chunk", state.settings);
        return res?.data ? { kind: "chunk", data: res.data } : null;
      }
      const key = normalizeWord(clean);
      const cached = cacheGetWord(key);
      if (cached) return { kind: "word", data: ensureWord(cached) };
      const demo = DATA.words?.[key];
      if (demo) return { kind: "word", data: ensureWord(demo) };
      if (!hasModelConfig()) return null;
      const res = await lookupWordDeduped(key);
      return res?.data ? { kind: "word", data: ensureWord(res.data) } : null;
    },
    homeTopbar: () => homeTopbar(),
    toast: (msg) => toast(msg),
    isWordSaved: (term) => isSavedKey(term),
    toggleSaveWord: (term, bookId = null) => {
      const clean = String(term || "").trim();
      if (!clean) return false;
      const wb = window.TALK_WORDBOOKS;
      if (wb) wb.loadStore(state.saved);
      const idx = findSavedIndex(clean);
      if (idx >= 0) {
        if (wb) wb.removeTerm(clean);
        state.saved.splice(idx, 1);
        if (wb) state.saved = wb.allTermsFlat();
        persistSaved();
        syncAllSaveButtons();
        return false;
      }
      if (wb) wb.addTerm(clean, bookId || wb.DEFAULT_BOOK_ID);
      state.saved.unshift(clean);
      if (wb) state.saved = wb.allTermsFlat();
      persistSaved();
      syncAllSaveButtons();
      return true;
    },
    openWord: (word, opts = {}) => openWordLayer(word, { relation: "精读词眼", origin: "精读本", ...opts }),
    openChunk: (phrase, opts = {}) => openChunkLayer(phrase, { relation: "精读意群", origin: "精读本", ...opts }),
    openSentence: (sentence, opts = {}) => openSentenceLayer(sentence, { relation: "精读拆句", origin: "精读本", ...opts }),
    openTranslator: (text) => navigate({ name: "translator", text }),
    updateScrollLock: () => updateScrollLock(),
    closeTranslationWorkspace: (opts) => closeTranslationWorkspace(opts),
    speakText: (text, btn) => speakText(text, btn),
    getSentenceLevel: () => state.settings?.sentenceLevel || "cet6",
    getSentenceLevelLabel: () => {
      const lv = state.settings?.sentenceLevel || "cet6";
      const found = SENTENCE_LEVELS.find((x) => x.id === lv);
      return found ? found.label : lv.toUpperCase();
    },
    callModelJSON: async (systemPrompt, userPayload, { signal, maxTokens = 4096, temperature = 0.3 } = {}) => {
      return LLM.requestJson({
        settings: state.settings,
        system: systemPrompt,
        user: userPayload,
        maxTokens,
        timeoutMs: Math.max(MODEL_TIMEOUT_MS, 90_000),
        signal,
        label: "模型接口",
        disableThinking: true,
        temperature,
        retries: 1
      });
    }
  };

  window.TALK_THEME?.onSchemeChange?.(() => {
    try {
      applyContentCopy();
      refreshThemedPage();
      syncNativeWidgetSnapshot();
    } catch (_) { /* ignore before mount */ }
  });

  init().catch((error) => {
    console.error("Talk failed to initialise.", error);
    renderRoute({ name: "home" }, "forward", { instant: true });
  });
})();
