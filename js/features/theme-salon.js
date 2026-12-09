/* ============================================================
   talk. — Theme Salon (AI-curated word exhibitions + IndexedDB store,
   wordbook-prioritized deduplicated curation, daily auto-edition &
   home-return random rotation)
   ============================================================ */

import { $, esc, attr, posLabel } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { localDateKey } from "./daily-word.js";

const THEME_DB_NAME = "talk.themeDecks.v1";
const THEME_DB_STORE = "decks";
const THEME_LEGACY_KEY = "talk.themeDecks.v1";
const THEME_DISPLAY_LIMIT = 8;
const THEME_DISPLAY_KEY = "talk.themeDisplay.v1";
const THEME_DAILY_KEY = "talk.themeDaily.v1";
const SALON_SINGLE_WORD_RE = /^[A-Za-z]+(?:-[A-Za-z]+)?$/;
const SALON_WORD_MIN_LEN = 3;
const SALON_WORD_MAX_LEN = 20;
const SALON_AVOID_LIMIT = 120;
const DAILY_FAIL_COOLDOWN_MS = 15 * 60 * 1000;

export function isEligibleSalonWord(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return false;
  if (clean.length < SALON_WORD_MIN_LEN || clean.length > SALON_WORD_MAX_LEN) return false;
  return SALON_SINGLE_WORD_RE.test(clean);
}

/** Collect every lowercased word already exhibited across existing Salon decks. */
export function collectUsedSalonWords(decks = []) {
  const used = new Set();
  for (const deck of Array.isArray(decks) ? decks : []) {
    for (const item of Array.isArray(deck?.words) ? deck.words : []) {
      const w = String(item?.word || "").trim().toLowerCase();
      if (w) used.add(w);
    }
  }
  return used;
}

/**
 * Pick a cohesive, deduplicated batch of unused English single words from
 * the user's wordbooks for the AI curator to naturally weave into a new theme.
 */
export function selectWordbookSalonCandidates({
  books = [],
  usedWords = new Set(),
  maxCandidates = 18,
  rng = Math.random
} = {}) {
  const used = usedWords instanceof Set
    ? usedWords
    : new Set([...(usedWords || [])].map((w) => String(w || "").trim().toLowerCase()));
  const allWordbookSet = new Set();
  const byBook = [];
  const globalSeen = new Set();

  for (const book of Array.isArray(books) ? books : []) {
    const bookId = String(book?.id || "");
    const bookName = String(book?.name || "").trim();
    const freshTerms = [];
    const rawList = Array.isArray(book?.items) && book.items.length
      ? book.items
      : (Array.isArray(book?.terms) ? book.terms : []);
    for (const entry of rawList) {
      const raw = String(typeof entry === "string" ? entry : (entry?.term || "")).replace(/^word:/i, "").trim();
      if (!isEligibleSalonWord(raw)) continue;
      const key = raw.toLowerCase();
      allWordbookSet.add(key);
      if (used.has(key) || globalSeen.has(key)) continue;
      globalSeen.add(key);
      freshTerms.push(raw);
    }
    if (freshTerms.length) {
      byBook.push({
        id: bookId,
        name: bookName,
        isCustomOrDomain: Boolean(
          bookName
          && !book?.system
          && bookId !== "dense"
          && bookId !== "dense-stacks"
          && bookName !== "密集书库"
        ),
        terms: freshTerms
      });
    }
  }

  const shuffle = (list) => {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  let bookHint = "";
  const picked = [];
  const pickedSet = new Set();
  const pushUnique = (w) => {
    if (picked.length >= maxCandidates || pickedSet.has(w)) return;
    pickedSet.add(w);
    picked.push(w);
  };

  // Prefer anchoring around a categorized/custom book that has >= 3 fresh words
  // so the AI gets naturally related vocabulary instead of an incoherent grab-bag.
  const themedBooks = byBook.filter((b) => b.isCustomOrDomain && b.terms.length >= 3);
  if (themedBooks.length) {
    const anchor = themedBooks[Math.floor(rng() * themedBooks.length)];
    bookHint = anchor.name;
    const primaryQuota = Math.min(anchor.terms.length, Math.max(8, Math.ceil(maxCandidates * 0.65)));
    shuffle(anchor.terms).slice(0, primaryQuota).forEach(pushUnique);
  }

  const restPool = [];
  for (const b of byBook) {
    for (const w of b.terms) {
      if (!pickedSet.has(w)) restPool.push(w);
    }
  }
  shuffle(restPool).forEach(pushUnique);

  const avoidWords = [...used].slice(0, SALON_AVOID_LIMIT);
  return {
    candidates: picked,
    bookHint,
    avoidWords,
    wordbookSet: allWordbookSet,
    unusedCount: globalSeen.size
  };
}

/** Pick a random index in [0, length - 1] strictly different from currentIndex when length >= 2. */
export function pickRandomOtherIndex(length, currentIndex, rng = Math.random) {
  const n = Math.floor(Number(length) || 0);
  if (n <= 1) return 0;
  const cur = ((Math.floor(Number(currentIndex) || 0) % n) + n) % n;
  const step = 1 + Math.floor(rng() * (n - 1));
  return (cur + step) % n;
}

function themeDbOpen() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(THEME_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(THEME_DB_STORE)) {
        const store = db.createObjectStore(THEME_DB_STORE, { keyPath: "key" });
        store.createIndex("at", "at");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Theme DB error"));
  });
}

function deckHasCjk(deck) {
  if (!deck) return false;
  const check = (s) => /[\u3400-\u9fff]/.test(String(s || ""));
  if (check(deck.title) || check(deck.subtitle) || check(deck.scene)) return true;
  return (Array.isArray(deck.words) ? deck.words : []).some(
    (item) => check(item?.gloss) || check(item?.why) || check(item?.word)
  );
}

function normalizeStoredTheme(deck) {
  if (!deck || typeof deck !== "object" || !deck.title || !Array.isArray(deck.words)) return null;
  return {
    key: String(deck.key || deck.title).trim(),
    title: String(deck.title),
    subtitle: String(deck.subtitle || ""),
    scene: String(deck.scene || ""),
    lang: deck.lang ? String(deck.lang) : "",
    dailyDate: deck.dailyDate ? String(deck.dailyDate) : "",
    autoDaily: Boolean(deck.autoDaily),
    bookHint: deck.bookHint ? String(deck.bookHint) : "",
    wordbookCount: Number(deck.wordbookCount) || 0,
    words: deck.words,
    at: Number(deck.at) || 0
  };
}

export function normalizeThemeDeck(raw, { wordbookSet = null, dailyDate = "", autoDaily = false, bookHint = "" } = {}) {
  const base = raw && typeof raw === "object" ? raw : {};
  const title = String(base.title || "").trim();
  const subtitle = String(base.subtitle || "").trim();
  const scene = String(base.scene || "").trim();
  const seen = new Set();
  const words = [];
  for (const item of Array.isArray(base.words) ? base.words : []) {
    const word = String(item?.word || "").trim().replace(/\s+/g, " ");
    const key = word.toLowerCase();
    const gloss = String(item?.gloss || "").trim();
    if (!key || !gloss || seen.has(key)) continue;
    seen.add(key);
    const fromWordbook = wordbookSet instanceof Set ? wordbookSet.has(key) : Boolean(item?.fromWordbook);
    words.push({
      word,
      pos: String(item?.pos || "").trim(),
      gloss,
      why: String(item?.why || "").trim(),
      ...(fromWordbook ? { fromWordbook: true } : {})
    });
    if (words.length >= 5) break;
  }
  if (!title || words.length < 3) throw new Error("主题内容不完整。");
  const wordbookCount = words.filter((item) => item.fromWordbook).length;
  return {
    title,
    subtitle,
    scene,
    words,
    generated: true,
    ...(dailyDate ? { dailyDate } : {}),
    ...(autoDaily ? { autoDaily: true } : {}),
    ...(bookHint ? { bookHint } : {}),
    ...(wordbookCount ? { wordbookCount } : {}),
    at: Date.now()
  };
}

export function createThemeSalon({
  state,
  content,
  llm,
  copyFor,
  uiLang = () => window.TALK_I18N?.lang || "zh",
  englishDirective = () => "",
  getWordbookBooks = () => window.TALK_WORDBOOKS?.listBooks?.() || [],
  hasModelConfig,
  openSheetShell,
  closeSheet,
  renderSettingsContent,
  formatBytes,
  toast
}) {
  let dailyInFlight = null;
  let lastDailyFailAt = 0;
  let dailyTimer = 0;
  let justPrintedDaily = false;

  function isPureEn() {
    return uiLang() === "pure-en";
  }

  function readDailyLog() {
    try {
      const parsed = JSON.parse(localStorage.getItem(THEME_DAILY_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeDailyLog(log) {
    try { localStorage.setItem(THEME_DAILY_KEY, JSON.stringify(log || {})); } catch (_) { /* no-op */ }
  }

  function dailyBucketKey() {
    const cur = uiLang();
    return cur === "pure-en" ? "pure-en" : cur === "en" ? "en" : "zh";
  }

  function hasTodayDailyEdition(todayKey = localDateKey()) {
    const bucket = dailyBucketKey();
    const log = readDailyLog();
    if (log[bucket] === todayKey) return true;
    return activeDeckPool().some((deck) => deck.dailyDate === todayKey);
  }

  function markTodayDailyEdition(todayKey = localDateKey()) {
    const bucket = dailyBucketKey();
    const log = readDailyLog();
    log[bucket] = todayKey;
    writeDailyLog(log);
  }

  function activeDeckPool() {
    const decks = Array.isArray(state.themeDecks) ? state.themeDecks : [];
    const cur = uiLang();
    if (cur === "pure-en") return decks.filter((deck) => !deckHasCjk(deck));
    if (cur === "en") return decks.filter((deck) => deck.lang === "en" || (!deck.lang && !deckHasCjk(deck)));
    return decks.filter((deck) => deck.lang !== "pure-en" && deck.lang !== "en");
  }
  async function themeDecksRead() {
    const db = await themeDbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(THEME_DB_STORE, "readonly");
      const request = tx.objectStore(THEME_DB_STORE).getAll();
      request.onsuccess = () => {
        const decks = (Array.isArray(request.result) ? request.result : [])
          .map(normalizeStoredTheme)
          .filter(Boolean)
          .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
        db.close();
        resolve(decks);
      };
      request.onerror = () => {
        db.close();
        reject(request.error || new Error("Theme read failed"));
      };
    });
  }

  async function themeDeckSave(deck) {
    const db = await themeDbOpen();
    const key = String(deck.title || "").trim();
    if (!key) throw new Error("主题没有标题。");
    const stored = { ...deck, key, at: Date.now() };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(THEME_DB_STORE, "readwrite");
      tx.objectStore(THEME_DB_STORE).put(stored);
      tx.oncomplete = () => { db.close(); resolve(stored); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Theme write failed")); };
    });
  }

  async function clearThemeStore() {
    const db = await themeDbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(THEME_DB_STORE, "readwrite");
      tx.objectStore(THEME_DB_STORE).clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Theme clear failed")); };
    });
  }

  const themeDeckBytes = new WeakMap();

  function deckByteLength(deck) {
    if (!deck || typeof deck !== "object") return 0;
    const cached = themeDeckBytes.get(deck);
    if (typeof cached === "number") return cached;
    try {
      const str = JSON.stringify(deck);
      let bytes = 0;
      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code < 0x80) bytes += 1;
        else if (code < 0x800) bytes += 2;
        else if (code >= 0xd800 && code <= 0xdbff) {
          bytes += 4;
          i += 1;
        } else bytes += 3;
      }
      themeDeckBytes.set(deck, bytes);
      return bytes;
    } catch (_) {
      return 0;
    }
  }

  function themeCacheStatsSync() {
    const decks = Array.isArray(state.themeDecks) ? state.themeDecks : [];
    let bytes = 0;
    let words = 0;
    for (const deck of decks) {
      bytes += deckByteLength(deck);
      words += deck.words?.length || 0;
    }
    return {
      count: decks.length,
      displayCount: Array.isArray(state.themeDisplay) ? state.themeDisplay.length : 0,
      max: THEME_DISPLAY_LIMIT,
      bytes,
      words
    };
  }

  async function themeCacheStats() {
    if (Array.isArray(state.themeDecks)) return themeCacheStatsSync();
    const decks = await themeDecksRead();
    state.themeDecks = decks;
    return themeCacheStatsSync();
  }

  async function renderThemeCacheStats() {
    const target = $("#theme-cache-stats");
    if (!target) return;
    try {
      const stats = await themeCacheStats();
      if (!target.isConnected) return;
      target.innerHTML = `<div class="cache-settings-summary"><span><strong>${stats.count}</strong> 个主题 · 展览 ${stats.displayCount} / ${stats.max}</span><span>${formatBytes(stats.bytes)} · IndexedDB</span></div>
        <p class="api-note">共 ${stats.words} 个词。数据库保留全部主题；首页展览队列最多 ${stats.max} 版，换入新版只会移出最早一版，不删除数据库。</p>`;
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(target);
    } catch (_) {
      target.innerHTML = `<p class="api-note">主题库暂时无法读取。</p>`;
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(target);
    }
  }

  function themeDisplayLoad() {
    try {
      const value = JSON.parse(localStorage.getItem(THEME_DISPLAY_KEY) || "[]");
      return Array.isArray(value) ? value.map(String) : [];
    } catch (_) {
      return [];
    }
  }

  function themeDisplaySave() {
    try { localStorage.setItem(THEME_DISPLAY_KEY, JSON.stringify(state.themeDisplay)); } catch (_) { /* no-op */ }
  }

  async function initThemeStore() {
    try {
      let decks = await themeDecksRead();
      if (!decks.length) {
        // One-time migration from the old localStorage cache.
        let legacy = [];
        try { legacy = JSON.parse(localStorage.getItem(THEME_LEGACY_KEY) || "[]"); } catch (_) { legacy = []; }
        if (Array.isArray(legacy) && legacy.length) {
          for (const deck of legacy) {
            try { await themeDeckSave(deck); } catch (_) { /* skip malformed */ }
          }
          try { localStorage.removeItem(THEME_LEGACY_KEY); } catch (_) { /* no-op */ }
          decks = await themeDecksRead();
        }
      }
      state.themeDecks = decks;
      const titles = new Set(decks.map((deck) => deck.title));
      let display = themeDisplayLoad().filter((title) => titles.has(title));
      for (const deck of decks) {
        if (display.length >= THEME_DISPLAY_LIMIT) break;
        if (!display.includes(deck.title)) display.push(deck.title);
      }
      state.themeDisplay = display.slice(0, THEME_DISPLAY_LIMIT);
      state.themeIndex = 0;
      themeDisplaySave();
    } catch (error) {
      console.warn("Theme database unavailable.", error);
      state.themeDecks = [];
      state.themeDisplay = [];
    }
  }

  function ensureThemeDecks() {
    if (!Array.isArray(state.themeDecks)) state.themeDecks = [];
    if (!Array.isArray(state.themeDisplay)) state.themeDisplay = [];
    if (!state.themeDisplay.length && state.themeDecks.length) {
      state.themeDisplay = state.themeDecks.slice(0, THEME_DISPLAY_LIMIT).map((deck) => deck.title);
    }
    if (!state.themeDisplay.length) return;
    state.themeIndex = Math.max(0, Math.min(Number(state.themeIndex) || 0, state.themeDisplay.length - 1));
  }

  function themeDeckByTitle(title) {
    return state.themeDecks.find((deck) => deck.title === title) || null;
  }

  function fallbackDeckList() {
    const pure = isPureEn();
    return pure && Array.isArray(content.themeDecksEn) && content.themeDecksEn.length
      ? content.themeDecksEn
      : (Array.isArray(content.themeDecks) ? content.themeDecks : []);
  }

  function fallbackThemeDeck() {
    const pure = isPureEn();
    const decks = fallbackDeckList();
    return decks[state.themeSeq % Math.max(1, decks.length)] || (pure
      ? {
          title: "Theme Salon",
          subtitle: "Give words a world to stand in.",
          scene: "Gather a handful of words into one atmosphere and let them illuminate each other.",
          words: []
        }
      : {
          title: "主题展",
          subtitle: "给词语一个可以站立的地方。",
          scene: "先把一组词放进同一个世界，再让它们彼此照亮。",
          words: []
        });
  }

  function activeDisplayTitles() {
    const pool = activeDeckPool();
    const allowed = new Set(pool.map((deck) => deck.title));
    const filtered = (Array.isArray(state.themeDisplay) ? state.themeDisplay : []).filter((title) => allowed.has(title));
    if (filtered.length) return filtered;
    return pool.slice(0, THEME_DISPLAY_LIMIT).map((deck) => deck.title);
  }

  function currentThemeDeck() {
    ensureThemeDecks();
    const displayTitles = activeDisplayTitles();
    const pool = activeDeckPool();
    const idx = Math.max(0, Math.min(Number(state.themeIndex) || 0, Math.max(0, displayTitles.length - 1)));
    const title = displayTitles[idx];
    const deck = title ? pool.find((d) => d.title === title) || null : null;
    if (deck) return deck;
    if (pool.length) return pool[0];
    if (!isPureEn() && state.themeDeck) return state.themeDeck;
    return fallbackThemeDeck();
  }

  function themeSalonMarkup(deck) {
    const copy = copyFor("themeSalon");
    const words = Array.isArray(deck.words) ? deck.words : [];
    const lead = words[0];
    const columns = words.slice(1);
    ensureThemeDecks();
    const displayTitles = activeDisplayTitles();
    const pool = activeDeckPool();
    const total = displayTitles.length;
    const libraryTotal = pool.length;
    const clampedIdx = total ? Math.max(0, Math.min(Number(state.themeIndex) || 0, total - 1)) : 0;
    const issue = String(total ? clampedIdx + 1 : 1).padStart(2, "0");
    const totalLabel = total ? String(total).padStart(2, "0") : "01";
    const libraryLabel = libraryTotal ? String(libraryTotal).padStart(2, "0") : "00";
    const canCycle = total > 1;
    const todayKey = localDateKey();
    const isTodayDaily = Boolean(deck.dailyDate && deck.dailyDate === todayKey);
    const hasWordbookLinks = words.some((item) => item?.fromWordbook);
    return `<div class="theme-poster">
      <div class="poster-masthead">
        <div class="poster-brand">
          <span class="poster-brand-mark">${esc(copy.brand || "TALK")}</span>
          <span class="poster-brand-section">${esc(copy.masthead)}</span>
        </div>
        <div class="poster-edition">
          <span>${esc(copy.editionLabel)} · No. ${issue} / ${totalLabel}</span>
          <div class="poster-nav" aria-label="缓存内切换">
            <button type="button" data-action="theme-cycle" data-delta="-1" aria-label="上一版" ${canCycle ? "" : "disabled"}>‹</button>
            <button type="button" data-action="theme-cycle" data-delta="1" aria-label="下一版" ${canCycle ? "" : "disabled"}>›</button>
          </div>
        </div>
      </div>
      <div class="poster-rule"></div>
      <div class="poster-head">
        <div>
          <div class="eyebrow poster-kicker"><span class="spark"></span><span>${esc(copy.kicker)}</span>${isTodayDaily ? `<span class="poster-daily-pill">今日特刊</span>` : ""}${hasWordbookLinks ? `<span class="poster-wb-pill">词册联动</span>` : ""}</div>
          <h2 class="poster-title">${esc(deck.title)}</h2>
          <p class="poster-subtitle">${esc(deck.subtitle || "")}</p>
        </div>
      </div>
      <div class="poster-body">
        ${lead ? `<button class="poster-lead" type="button" data-action="word" data-word="${attr(lead.word)}" aria-label="查看 ${attr(lead.word)}" style="--i:0">
          <span class="poster-lead-label">01 / ${esc(copy.leadLabel)}${lead.fromWordbook ? `<em class="poster-wb-tag">词册</em>` : ""}</span>
          <span class="poster-lead-word">${esc(lead.word)}</span>
          <span class="poster-lead-pos">${esc(posLabel(lead.pos))}</span>
          <span class="poster-lead-gloss">${esc(lead.gloss)}</span>
          <span class="poster-lead-why">${esc(lead.why || "")}</span>
        </button>` : ""}
        <div class="poster-columns">
          ${columns.map((item, index) => `<button class="poster-col" type="button" data-action="word" data-word="${attr(item.word)}" aria-label="查看 ${attr(item.word)}" style="--i:${index + 1}">
            <span class="poster-col-index">${String(index + 2).padStart(2, "0")}${item.fromWordbook ? `<em class="poster-wb-tag">词册</em>` : ""}</span>
            <span class="poster-col-word">${esc(item.word)}</span>
            <span class="poster-col-pos">${esc(posLabel(item.pos))}</span>
            <span class="poster-col-gloss">${esc(item.gloss)}</span>
            <span class="poster-col-why">${esc(item.why || "")}</span>
          </button>`).join("")}
        </div>
      </div>
      ${deck.scene ? `<div class="poster-scene"><span>${esc(copy.sceneLabel)}</span><p>${esc(deck.scene)}</p></div>` : ""}
      <div class="poster-bottom">
        <span class="poster-cache-count">${total ? `${totalLabel} ${esc(copy.cacheUnit)} · ${esc(copy.libraryLabel)} ${libraryLabel} ${esc(copy.libraryUnit)}` : esc(copy.noCache)}</span>
        <div class="poster-actions">
          <button class="poster-picker" type="button" data-action="theme-picker">${esc(copy.pickerCta)}</button>
          <button class="poster-single ${state.themeGenerating ? "is-loading" : ""}" type="button" data-action="theme-generate" ${state.themeGenerating ? "disabled" : ""}>
            ${state.themeGenerating ? esc(copy.printing) : `${icon("sparkle")} ${esc(copy.singleCta)}`}
          </button>
        </div>
      </div>
      <div class="poster-footer"><span>talk. · ${esc(copy.local)}</span><span>${esc(copy.footerRight)}</span></div>
    </div>`;
  }

  function renderThemeSalon({ animate = false } = {}) {
    const host = $("#theme-salon");
    if (!host) return;
    host.classList.remove("is-printing");
    host.innerHTML = themeSalonMarkup(currentThemeDeck());
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(host);
    if (animate) {
      void host.offsetWidth;
      host.classList.add("is-printing");
      window.setTimeout(() => host.classList.remove("is-printing"), 1100);
    }
  }

  function showThemeDeck(deck, { animate = false } = {}) {
    if (!deck) return;
    ensureThemeDecks();
    let index = state.themeDisplay.indexOf(deck.title);
    if (index === -1) {
      state.themeDisplay.unshift(deck.title);
      if (state.themeDisplay.length > THEME_DISPLAY_LIMIT) {
        state.themeDisplay = state.themeDisplay.slice(0, THEME_DISPLAY_LIMIT);
      }
      themeDisplaySave();
      index = 0;
    }
    state.themeIndex = index;
    state.themeDeck = deck;
    renderThemeSalon({ animate });
  }

  function cycleTheme(delta) {
    ensureThemeDecks();
    const displayTitles = activeDisplayTitles();
    if (displayTitles.length <= 1) return;
    state.themeIndex = (state.themeIndex + Number(delta || 1) + displayTitles.length) % displayTitles.length;
    state.themeDeck = themeDeckByTitle(displayTitles[state.themeIndex]) || state.themeDeck;
    renderThemeSalon({ animate: true });
  }

  /**
   * Randomly switch to a different existing Salon edition whenever the user
   * returns to Home (never mutating the exhibition queue or interrupting a print).
   */
  function rotateRandomOnHomeReturn({ animate = false } = {}) {
    if (state.themeGenerating) return false;
    if (justPrintedDaily) {
      justPrintedDaily = false;
      renderThemeSalon({ animate });
      return true;
    }
    ensureThemeDecks();
    const displayTitles = activeDisplayTitles();
    if (displayTitles.length >= 2) {
      const nextIndex = pickRandomOtherIndex(displayTitles.length, state.themeIndex);
      state.themeIndex = nextIndex;
      state.themeDeck = themeDeckByTitle(displayTitles[nextIndex]) || state.themeDeck;
      renderThemeSalon({ animate });
      return true;
    }
    if (!displayTitles.length) {
      const fallbacks = fallbackDeckList();
      if (fallbacks.length >= 2) {
        state.themeSeq = pickRandomOtherIndex(fallbacks.length, state.themeSeq);
        renderThemeSalon({ animate });
        return true;
      }
    }
    return false;
  }

  async function requestThemeDeck(seed, exclude = [], { dailyDate = "", autoDaily = false } = {}) {
    const dir = englishDirective ? englishDirective() : "";
    const system = dir
      ? `${window.TALK_PROMPTS.theme}${dir}\nFor Theme Salon: write title, subtitle, scene, every word's gloss (concise English definition), and every word's why (vivid editorial English note) 100% in English with ZERO Chinese characters. Mandatory wordbook priority: whenever wordbookCandidates contains at least 2 words, you MUST select 2-4 fitting words from wordbookCandidates as the core anchors (never select 0 when >= 2 candidates are given), and never reuse any word in avoidWords.`
      : window.TALK_PROMPTS.theme;
    const books = typeof getWordbookBooks === "function" ? (getWordbookBooks() || []) : [];
    const usedWords = collectUsedSalonWords(activeDeckPool());
    const selection = selectWordbookSalonCandidates({ books, usedWords });
    const userPayload = {
      task: "theme",
      seed,
      exclude,
      lang: uiLang(),
      ...(selection.candidates.length ? { wordbookCandidates: selection.candidates } : {}),
      ...(selection.bookHint ? { bookHint: selection.bookHint } : {}),
      ...(selection.avoidWords.length ? { avoidWords: selection.avoidWords } : {}),
      ...(dailyDate ? { editionDate: dailyDate } : {})
    };
    const data = await llm.requestJson({
      settings: state.settings,
      system,
      user: userPayload,
      maxTokens: 1400,
      timeoutMs: 50_000,
      label: autoDaily ? "每日主题沙龙" : "主题沙龙",
      disableThinking: true,
      temperature: 0.35,
      retries: 1
    });
    return {
      ...normalizeThemeDeck(data, {
        wordbookSet: selection.wordbookSet,
        dailyDate,
        autoDaily,
        bookHint: selection.bookHint
      }),
      lang: uiLang()
    };
  }

  async function generateThemeDeck({ autoDaily = false, silent = false } = {}) {
    if (state.themeGenerating) return null;
    if (!hasModelConfig(state.settings)) {
      if (!silent) toast("未连接模型，先在设置里接入模型");
      return null;
    }
    const todayKey = localDateKey();
    const shouldStampToday = autoDaily || !hasTodayDailyEdition(todayKey);
    state.themeGenerating = true;
    renderThemeSalon();
    try {
      const exclude = state.themeDecks.map((deck) => deck.title);
      const deck = await requestThemeDeck(
        `${todayKey}-${Date.now()}-${state.themeSeq++}`,
        exclude,
        { dailyDate: shouldStampToday ? todayKey : "", autoDaily }
      );
      await themeDeckSave(deck);
      state.themeDecks = await themeDecksRead();
      if (shouldStampToday) markTodayDailyEdition(todayKey);
      if (autoDaily) {
        const onHome = Boolean($("#theme-salon"));
        if (onHome) {
          showThemeDeck(deck, { animate: true });
        } else {
          ensureThemeDecks();
          if (!state.themeDisplay.includes(deck.title)) {
            state.themeDisplay.unshift(deck.title);
            if (state.themeDisplay.length > THEME_DISPLAY_LIMIT) {
              state.themeDisplay = state.themeDisplay.slice(0, THEME_DISPLAY_LIMIT);
            }
            themeDisplaySave();
          }
          state.themeIndex = Math.max(0, state.themeDisplay.indexOf(deck.title));
          state.themeDeck = deck;
          justPrintedDaily = true;
        }
        if (!silent) toast("今日主题特刊已印好");
      } else {
        showThemeDeck(deck, { animate: true });
        toast(deck.wordbookCount ? `已印好一版（联动 ${deck.wordbookCount} 个词册词）` : "已印好一版，存入主题库");
      }
      return deck;
    } catch (error) {
      if (autoDaily) lastDailyFailAt = Date.now();
      console.warn("Theme generation failed.", error);
      if (!silent) toast(`主题生成失败：${String(error?.message || error).slice(0, 100)}`);
      return null;
    } finally {
      state.themeGenerating = false;
      renderThemeSalon();
    }
  }

  /**
   * Automatically print one fresh Salon edition per calendar day (per language).
   * Safe against duplicate triggers, offline failures, and unrelated E2E suites.
   */
  async function ensureDailyEdition({ force = false } = {}) {
    if (!force) {
      if (state.settings?.salonAutoDaily === false) return null;
      if (typeof navigator !== "undefined" && navigator.webdriver && !window.__talkTestDailySalon) return null;
      if (lastDailyFailAt && Date.now() - lastDailyFailAt < DAILY_FAIL_COOLDOWN_MS) return null;
    }
    if (!hasModelConfig(state.settings)) return null;
    const todayKey = localDateKey();
    if (!force && hasTodayDailyEdition(todayKey)) return null;
    if (dailyInFlight) return dailyInFlight;
    dailyInFlight = generateThemeDeck({ autoDaily: true, silent: !force && !$("#theme-salon") })
      .finally(() => { dailyInFlight = null; });
    return dailyInFlight;
  }

  function scheduleDailyEdition({ delayMs = 1200 } = {}) {
    if (dailyTimer) {
      window.clearTimeout(dailyTimer);
      dailyTimer = 0;
    }
    if (state.settings?.salonAutoDaily === false) return;
    if (typeof navigator !== "undefined" && navigator.webdriver && !window.__talkTestDailySalon) return;
    if (!hasModelConfig(state.settings)) return;
    if (hasTodayDailyEdition()) return;
    dailyTimer = window.setTimeout(() => {
      dailyTimer = 0;
      void ensureDailyEdition();
    }, Math.max(0, Number(delayMs) || 0));
  }

  function openThemePicker() {
    const copy = copyFor("themeSalon");
    const pool = activeDeckPool();
    if (!pool.length) {
      toast("主题库里还没有缓存");
      return;
    }
    openSheetShell({ kicker: copy.pickerKicker, title: copy.pickerTitle });
    const holder = $("#sheet-scroll");
    if (!holder) return;
    const currentTitle = currentThemeDeck()?.title || "";
    const displayTitles = activeDisplayTitles();
    holder.innerHTML = `<div class="sheet-content theme-picker">
      <p class="settings-intro">数据库共 ${pool.length} 版。选一个不在展览队列里的主题，会替换掉队列里最早的一版，但不会删除数据库。</p>
      <div class="theme-picker-list">
        ${pool.map((deck, index) => `<button class="theme-picker-item ${deck.title === currentTitle ? "active" : ""}" type="button" data-action="theme-pick" data-title="${attr(deck.title)}">
          <span class="theme-picker-index">No. ${String(index + 1).padStart(2, "0")}</span>
          <span class="theme-picker-copy"><strong>${esc(deck.title)}</strong><small>${esc(deck.subtitle || "无副标题")}</small></span>
          <span class="theme-picker-count">${deck.words?.length || 0} 词${deck.dailyDate ? ` · ${esc(deck.dailyDate.slice(5))}` : ""}${displayTitles.includes(deck.title) ? " · 展览中" : ""}</span>
        </button>`).join("")}
      </div>
    </div>`;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(holder);
  }

  function pickTheme(title) {
    const deck = themeDeckByTitle(String(title || ""));
    if (!deck) return;
    closeSheet();
    showThemeDeck(deck, { animate: true });
  }

  const actions = {
    "theme-cycle": ({ event, target }) => {
      event.preventDefault();
      cycleTheme(target.dataset.delta);
    },
    "theme-generate": ({ event }) => {
      event.preventDefault();
      generateThemeDeck();
    },
    "theme-picker": ({ event }) => {
      event.preventDefault();
      openThemePicker();
    },
    "theme-pick": ({ event, target }) => {
      event.preventDefault();
      pickTheme(target.dataset.title);
    },
    "clear-theme-cache": async ({ event }) => {
      event.preventDefault();
      await clearThemeStore();
      state.themeDecks = [];
      state.themeDisplay = [];
      state.themeIndex = 0;
      state.themeDeck = null;
      justPrintedDaily = false;
      themeDisplaySave();
      writeDailyLog({});
      renderThemeSalon();
      renderSettingsContent();
      toast("主题库已清空");
    }
  };

  return {
    initThemeStore,
    currentThemeDeck,
    themeSalonMarkup,
    renderThemeSalon,
    rotateRandomOnHomeReturn,
    ensureDailyEdition,
    scheduleDailyEdition,
    renderThemeCacheStats,
    themeCacheStats,
    themeCacheStatsSync,
    clearThemeStore,
    actions
  };
}
