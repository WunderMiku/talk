/* ============================================================
   talk. — Android Home Screen Widget Snapshot Builder
   Pure ESM builder producing compact JSON snapshots for
   SharedPreferences-backed Android AppWidgets (Daily Word/Quote,
   bound Wordbook card & scrollable word list, theme & stats).
   ============================================================ */

import { pickDailyWord, localDateKey, isNonDerogatoryDailyWord } from "./daily-word.js";

// Home screen widgets are temporarily disabled by default until redesigned.
// Flip to true (along with TALK_ENABLE_WIDGETS=1 for Android APK) to re-enable.
export const HOME_WIDGETS_ENABLED = false;

const WIDGET_THEME_PALETTES = {
  still: { bg: "#f9f9f7", card: "#ffffff", ink: "#141414", inkSoft: "#3a3a37", muted: "#757570", accent: "#141414", accentBg: "#ecece8", border: "#e6e6e1", isDark: false },
  paper: { bg: "#f5f2ea", card: "#fbf9f3", ink: "#171813", inkSoft: "#42433b", muted: "#7c7d73", accent: "#4e6800", accentBg: "#e8f3b5", border: "#e2ddd0", isDark: false },
  constructivist: { bg: "#f4ede2", card: "#fbf6ee", ink: "#191514", inkSoft: "#453d39", muted: "#776b63", accent: "#9e1f18", accentBg: "#f5d7d3", border: "#e2d6c7", isDark: false },
  "swiss-lab": { bg: "#ebe7de", card: "#f5f2eb", ink: "#1a1917", inkSoft: "#44413c", muted: "#736e66", accent: "#8f451f", accentBg: "#edd9cc", border: "#d6d0c4", isDark: false },
  "topo-acid": { bg: "#f4f4f1", card: "#ffffff", ink: "#141412", inkSoft: "#3e3e39", muted: "#72726b", accent: "#6b5d00", accentBg: "#f7f3a6", border: "#e1e1db", isDark: false },
  "archive-grid": { bg: "#f2f0ea", card: "#faf9f5", ink: "#151612", inkSoft: "#3f4139", muted: "#74756a", accent: "#4c6200", accentBg: "#e4f2a6", border: "#dcd9cf", isDark: false },
  "retro-stub": { bg: "#f1e7ce", card: "#f9f2df", ink: "#1d1a14", inkSoft: "#474136", muted: "#786e5c", accent: "#2b6b66", accentBg: "#d6e8e4", border: "#dfd0af", isDark: false },
  "folio-press": { bg: "#f6f1e6", card: "#fcf9f2", ink: "#1b1a16", inkSoft: "#444139", muted: "#767063", accent: "#1c4a38", accentBg: "#dce9e2", border: "#e2dac9", isDark: false },
  nocturne: { bg: "#1c1e1c", card: "#242724", ink: "#f2efe8", inkSoft: "#c9c6be", muted: "#8c9189", accent: "#86d4ad", accentBg: "#243a2e", border: "#2c302c", isDark: true }
};

function clip(text, max = 140) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s || s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

export function normalizeDailyNotifyTime(raw = "08:00") {
  const m = String(raw || "").trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return "08:00";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return "08:00";
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function firstMeaning(entry, lang = "zh") {
  if (!entry || typeof entry !== "object") return "";
  const isPureEn = lang === "pure-en";
  if (isPureEn) {
    const enDef = entry.shortEn || entry.short || entry.senses?.[0]?.en || entry.posGroups?.[0]?.senses?.[0]?.en || "";
    return clip(enDef, 110);
  }
  if (lang === "en") {
    const enOrZh = entry.shortEn || entry.short || entry.senses?.[0]?.en || entry.posGroups?.[0]?.senses?.[0]?.en || entry.translation || entry.senses?.[0]?.zh || "";
    return clip(enOrZh, 110);
  }
  const zh = entry.translation || entry.short || entry.senses?.[0]?.zh || entry.posGroups?.[0]?.senses?.[0]?.zh || "";
  return clip(zh, 90);
}

function firstExample(entry, lang = "zh") {
  if (!entry || typeof entry !== "object") return "";
  const ex = Array.isArray(entry.examples) ? entry.examples[0] : null;
  if (ex && (ex.en || ex.sentence)) {
    return clip(ex.en || ex.sentence, 115);
  }
  if (lang !== "pure-en" && entry.short && entry.translation && entry.short !== entry.translation) {
    return clip(entry.short, 95);
  }
  return "";
}

export function resolveWidgetTheme(themeId = "paper") {
  const key = String(themeId || "paper").trim().toLowerCase();
  return { id: WIDGET_THEME_PALETTES[key] ? key : "paper", ...(WIDGET_THEME_PALETTES[key] || WIDGET_THEME_PALETTES.paper) };
}

function buildQuotePool({
  lang = "zh",
  wordbooks = [],
  cachedSentences = [],
  cachedWords = [],
  builtinSentences = [],
  builtinWords = {}
} = {}) {
  const out = [];
  const seen = new Set();
  const pushQuote = ({ id = "", en = "", zh = "", source = "daily", kind = "sentence" }) => {
    const cleanEn = String(en || "").replace(/\s+/g, " ").trim();
    if (!cleanEn || cleanEn.length < 10) return;
    const norm = cleanEn.toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    out.push({
      id: String(id || ""),
      en: clip(cleanEn, 150),
      query: cleanEn.slice(0, 400),
      zh: lang === "pure-en" ? "" : clip(zh, 90),
      source,
      kind
    });
  };

  // 1. User's sentence-vault (句本) matched with cached or built-in translations
  const sentenceCacheByText = new Map();
  for (const rec of cachedSentences) {
    const d = rec?.data || rec;
    const txt = String(d?.text || "").replace(/\s+/g, " ").trim();
    if (txt) sentenceCacheByText.set(txt.toLowerCase(), d);
  }
  const sentenceBook = wordbooks.find((b) => b?.id === "sentence-vault");
  for (const it of sentenceBook?.items || []) {
    const raw = String(it?.term || "").replace(/^sentence:/i, "").trim();
    if (!raw) continue;
    const hit = sentenceCacheByText.get(raw.toLowerCase());
    pushQuote({
      id: hit?.id || "",
      en: raw,
      zh: hit?.translation || hit?.overview || "",
      source: "vault",
      kind: "sentence"
    });
    if (out.length >= 24) return out;
  }

  // 2. Cached sentence analyses
  for (const rec of cachedSentences) {
    const d = rec?.data || rec;
    if (!d?.text) continue;
    pushQuote({
      id: d.id || "",
      en: d.text,
      zh: d.translation || d.overview || "",
      source: "cache",
      kind: "sentence"
    });
    if (out.length >= 24) return out;
  }

  // 3. Built-in editorial sentences
  for (const s of builtinSentences) {
    if (!s?.text) continue;
    pushQuote({
      id: s.id || "",
      en: s.text,
      zh: s.translation || "",
      source: "builtin",
      kind: "sentence"
    });
    if (out.length >= 24) return out;
  }

  // 4. Literary example sentences from cached/built-in words as rich extras
  for (const rec of [...cachedWords, ...Object.values(builtinWords)]) {
    const d = rec?.data || rec;
    if (!d || d.kind === "chunk") continue;
    const ex = Array.isArray(d.examples) ? d.examples[0] : null;
    if (!ex?.en) continue;
    pushQuote({
      id: d.word || "",
      en: ex.en,
      zh: ex.zh || "",
      source: d.word ? "example" : "builtin",
      kind: "word"
    });
    if (out.length >= 24) break;
  }

  return out;
}

export function buildWidgetSnapshot({
  date = new Date(),
  lang = "zh",
  themeId = "paper",
  wordbooks = [],
  cachedWords = [],
  cachedSentences = [],
  lookupChunk = null,
  builtinWords = {},
  builtinSentences = [],
  builtinDailyKeys = [],
  readerDocCount = 0,
  boundBookId = ""
} = {}) {
  const isEnMode = lang === "en" || lang === "pure-en";
  const safeBooks = Array.isArray(wordbooks) ? wordbooks : [];
  const vocabBooks = safeBooks.filter((b) => b && b.id !== "sentence-vault");
  const cacheMap = new Map();
  for (const rec of cachedWords) {
    const d = rec?.data || rec;
    const term = String(d?.word || rec?.word || "").trim().toLowerCase();
    if (term && d && !cacheMap.has(term)) cacheMap.set(term, d);
  }

  // Unique vocabulary terms across wordbooks (for pickDailyWord + stats)
  const wordTermSet = new Set();
  const wordbookTerms = [];
  for (const b of vocabBooks) {
    for (const it of b.items || []) {
      const term = String(it?.term || "").trim();
      if (!term || /^sentence:/i.test(term)) continue;
      const lower = term.toLowerCase();
      if (!wordTermSet.has(lower)) {
        wordTermSet.add(lower);
        wordbookTerms.push(term);
      }
    }
  }

  // 14-day pre-computed daily schedule so widget updates cleanly at midnight offline
  const dailySchedule = [];
  const baseDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  for (let offset = 0; offset < 14; offset += 1) {
    const d = new Date(baseDate.getTime() + offset * 86400000);
    const picked = pickDailyWord({
      date: d,
      wordbookTerms,
      cachedWords,
      builtinWords,
      builtinDailyKeys
    });
    if (!picked) continue;
    dailySchedule.push({
      dateKey: localDateKey(d),
      word: picked.word,
      phonetic: String(picked.phonetic || ""),
      pos: String(picked.pos || ""),
      meaning: firstMeaning(picked, lang) || clip(picked.translation || "", 90),
      example: firstExample(picked, lang),
      badge: isEnMode && !picked.isFestival ? "Word of the day" : String(picked.dailyBadge || (isEnMode ? "Word of the day" : "今日词条")),
      isFestival: Boolean(picked.isFestival)
    });
  }

  // Extra word pool for quick cycling on widget
  const extraWords = [];
  const dailySeen = new Set(dailySchedule.map((item) => item.word.toLowerCase()));
  for (const key of Object.keys(builtinWords)) {
    const w = builtinWords[key];
    if (!w?.word || dailySeen.has(w.word.toLowerCase())) continue;
    if (!isNonDerogatoryDailyWord(w.word, w)) continue;
    dailySeen.add(w.word.toLowerCase());
    extraWords.push({
      word: w.word,
      phonetic: String(w.phonetic || ""),
      pos: String(w.pos || ""),
      meaning: firstMeaning(w, lang),
      example: firstExample(w, lang),
      badge: isEnMode ? "Featured" : "精选词库"
    });
  }

  // Wordbooks payload for binding & scrolling on homescreen
  const resolveTermItem = (rawTerm) => {
    let clean = String(rawTerm || "").trim();
    const hasChunkPrefix = /^chunk:/i.test(clean);
    if (/^word:/i.test(clean)) {
      clean = clean.slice(5).trim();
    } else if (hasChunkPrefix) {
      clean = clean.slice(6).trim();
      try { clean = decodeURIComponent(clean); } catch (_) { /* keep raw */ }
      if (clean.includes("+")) clean = clean.replace(/\+/g, " ");
      else if (clean.includes("-") && !clean.includes(" ")) clean = clean.replace(/-/g, " ");
    }
    const display = clean.replace(/\s+/g, " ").trim();
    const isChunk = hasChunkPrefix || display.includes(" ");
    const chunkHit = isChunk && typeof lookupChunk === "function" ? lookupChunk(display) : null;
    const hit = chunkHit || cacheMap.get(display.toLowerCase()) || builtinWords[display.toLowerCase()] || null;
    return {
      term: display,
      kind: isChunk ? "chunk" : "word",
      phonetic: String(hit?.phonetic || ""),
      pos: String(hit?.pos || ""),
      meaning: firstMeaning(hit, lang) || (isEnMode ? "Tap to look up in talk." : "点击在 talk. 中查看详尽释义"),
      example: firstExample(hit, lang)
    };
  };

  let booksPayload = vocabBooks
    .filter((b) => Array.isArray(b.items) && b.items.length > 0)
    .slice(0, 12)
    .map((b) => ({
      id: String(b.id),
      name: String(b.name || b.id),
      count: b.items.length,
      items: b.items.slice(0, 80).map((it) => resolveTermItem(it.term))
    }));

  if (!booksPayload.length) {
    const fallbackTerms = (builtinDailyKeys.length ? builtinDailyKeys : Object.keys(builtinWords)).slice(0, 12);
    booksPayload = [
      {
        id: "builtin-featured",
        name: isEnMode ? "Featured Deck" : "精选示例词册",
        count: fallbackTerms.length,
        items: fallbackTerms.map((t) => resolveTermItem(t))
      }
    ];
  }

  const resolvedBoundBookId = booksPayload.some((b) => b.id === boundBookId)
    ? boundBookId
    : booksPayload[0].id;

  const sentenceBook = safeBooks.find((b) => b?.id === "sentence-vault");
  const quotes = buildQuotePool({
    lang,
    wordbooks: safeBooks,
    cachedSentences,
    cachedWords,
    builtinSentences,
    builtinWords
  });

  return {
    version: 1,
    updatedAt: Date.now(),
    lang,
    theme: resolveWidgetTheme(themeId),
    boundBookId: resolvedBoundBookId,
    dailySchedule,
    extraWords,
    quotes,
    books: booksPayload,
    stats: {
      savedWords: wordTermSet.size,
      cachedWords: cachedWords.length,
      savedSentences: (sentenceBook?.items || []).length,
      readerDocs: Number(readerDocCount) || 0,
      booksCount: vocabBooks.filter((b) => (b.items || []).length > 0).length
    }
  };
}
