/* ============================================================
   talk. — Word, Chunk & Sentence IndexedDB / localStorage Cache Store
   ============================================================ */

import { $, $$, normalizeWord, normalizeChunk, normalizeSentence } from "../core/utils.js";
import { isHallucinatedWord, ensureChunk, ensureWord, mergeBilingualData } from "../model/normalize.js";
import { diagLog } from "../core/diagnostics.js";
import { DEFAULT_CACHE_MAX, DEFAULT_CACHE_TTL_DAYS } from "./settings.js";

// Bumped when the stored shape grows, never to invalidate old entries:
// schema 2 payloads stay readable and are upgraded in place on next write.
export const WORD_CACHE_SCHEMA = 3;
export const WORD_CACHE_MIN_SCHEMA = 2;
export const WORD_CACHE_KEY = "talk.wordcache.v1";
export const WORD_DB_NAME = "talk.words.v1";
export const WORD_DB_STORE = "entries";
export const SENTENCE_DB_STORE = "sentences";
export const SENTENCE_CACHE_SCHEMA = 2;
export const SENTENCE_LIMIT = 120;
export const CHUNK_CACHE_PREFIX = "chunk:";
export const CHUNK_CACHE_LIMIT = 60;
export const PREFETCH_LIMIT = 4;

export function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

const recordByteCache = new WeakMap();

function utf8ByteLength(str) {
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
  return bytes;
}

function cacheRecordBytes(record) {
  if (!record || typeof record !== "object") return 0;
  const cached = recordByteCache.get(record);
  if (typeof cached === "number") return cached;
  if (typeof record.bytes === "number" && record.bytes > 0) {
    recordByteCache.set(record, record.bytes);
    return record.bytes;
  }
  try {
    const size = utf8ByteLength(JSON.stringify(record));
    recordByteCache.set(record, size);
    return size;
  } catch (_) {
    return 0;
  }
}

export function chunkCacheKey(value) {
  return CHUNK_CACHE_PREFIX + normalizeChunk(value);
}

export function canonicalCacheKey(rawKey, data = null) {
  const cleanKey = String(rawKey || "").trim().replace(/::(?:pure-en|en)$/i, "");
  const isChunk = data?.kind === "chunk" || cleanKey.toLowerCase().startsWith(CHUNK_CACHE_PREFIX);
  if (isChunk) {
    const phrase = String(data?.chunk || cleanKey.replace(/^chunk:/i, "")).trim();
    return phrase ? chunkCacheKey(phrase) : "";
  }
  return normalizeWord(cleanKey || data?.word || "");
}

export function createWordCacheStore({
  state,
  data: DATA,
  appEl,
  cacheCornerEl,
  uiLang,
  langSuffix,
  renderCacheContent,
  onCacheMutated = null,
  toast
}) {
  let wordDb = null;
  let wordStoreFallback = false;
  const wordCache = new Map();
  const sentenceCache = new Map();
  let summaryDirty = true;
  let summaryCount = 0;
  let summaryBytes = 0;

  function notifyCacheMutated() {
    try { onCacheMutated?.(); } catch (_) { /* best-effort */ }
  }

  function setWordCacheEntry(key, record) {
    if (!summaryDirty) {
      const prev = wordCache.get(key);
      if (prev?.key && prev?.data) {
        summaryCount -= 1;
        summaryBytes -= cacheRecordBytes(prev);
      }
      if (record?.key && record?.data) {
        summaryCount += 1;
        summaryBytes += cacheRecordBytes(record);
      }
    }
    wordCache.set(key, record);
  }

  function deleteWordCacheEntry(key) {
    if (!summaryDirty) {
      const prev = wordCache.get(key);
      if (prev?.key && prev?.data) {
        summaryCount -= 1;
        summaryBytes -= cacheRecordBytes(prev);
      }
    }
    wordCache.delete(key);
  }

  function recomputeSummary() {
    let count = 0;
    let bytes = 0;
    for (const entry of wordCache.values()) {
      if (!entry?.key || !entry?.data) continue;
      count += 1;
      bytes += cacheRecordBytes(entry);
    }
    summaryCount = count;
    summaryBytes = bytes;
    summaryDirty = false;
  }

  function legacyWordCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(WORD_CACHE_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function persistFallbackWordCache() {
    const entries = [...wordCache.values()]
      .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
    try {
      localStorage.setItem(WORD_CACHE_KEY, JSON.stringify(Object.fromEntries(entries.map((item) => [item.key, item]))));
    } catch (_) {
      try { localStorage.removeItem(WORD_CACHE_KEY); } catch (_) { /* no-op */ }
    }
  }

  async function removeWordRecord(key) {
    deleteWordCacheEntry(key);
    notifyCacheMutated();
    if (wordDb) {
      try { await wordDb.delete(WORD_DB_STORE, key); } catch (_) { /* no-op */ }
    } else if (wordStoreFallback) {
      persistFallbackWordCache();
    }
  }

  // IndexedDB caches are unlimited and never auto-expire; users can clear manually.
  async function pruneWordCache() {}

  async function initWordStore() {
    summaryDirty = true;
    if (!window.idb?.openDB || !("indexedDB" in window)) {
      wordStoreFallback = true;
      const legacy = legacyWordCache();
      for (const [key, hit] of Object.entries(legacy)) {
        if (hit?.data) wordCache.set(normalizeWord(key), { ...hit, key: normalizeWord(key) });
      }
      return;
    }
    try {
      wordDb = await window.idb.openDB(WORD_DB_NAME, 2, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(WORD_DB_STORE)) {
            db.createObjectStore(WORD_DB_STORE, { keyPath: "key" });
          }
          if (!db.objectStoreNames.contains(SENTENCE_DB_STORE)) {
            db.createObjectStore(SENTENCE_DB_STORE, { keyPath: "key" });
          }
        }
      });
      const entries = await wordDb.getAll(WORD_DB_STORE);
      const staleKeys = [];
      const dirtyCanon = new Set();
      let repairedBloat = 0;
      let reclaimedBytes = 0;
      const needsBloatRepair = (data) => {
        if (!data || data.kind === "chunk") return false;
        const rel = Array.isArray(data.related) ? data.related : null;
        if (rel && rel.length > 12) return true;
        const col = Array.isArray(data.collocations) ? data.collocations : null;
        if (col && col.length > 12) return true;
        if (rel && rel.length > 1) {
          const s = new Set();
          for (const item of rel) {
            const k = String(typeof item === "string" ? item : (item?.word || item?.text || "")).trim().toLowerCase();
            if (!k || s.has(k)) return true;
            s.add(k);
          }
        }
        return false;
      };
      for (const entry of entries) {
        if (!entry?.key || !entry?.data) continue;
        const canonKey = canonicalCacheKey(entry.key, entry.data);
        if (!canonKey) continue;
        const prev = wordCache.get(canonKey);
        if (prev) {
          const merged = {
            ...prev,
            at: Math.max(Number(prev.at) || 0, Number(entry.at) || 0) || Date.now(),
            detail: entry.detail === "deep" || prev.detail === "deep" ? "deep" : (entry.detail || prev.detail || "standard"),
            schema: Math.max(Number(prev.schema) || WORD_CACHE_MIN_SCHEMA, Number(entry.schema) || WORD_CACHE_MIN_SCHEMA, WORD_CACHE_SCHEMA),
            gen: prev.gen || entry.gen || null,
            data: mergeBilingualData(prev.data, entry.data)
          };
          merged.bytes = cacheRecordBytes(merged);
          wordCache.set(canonKey, merged);
          dirtyCanon.add(canonKey);
          if (entry.key !== canonKey) staleKeys.push(entry.key);
        } else if (entry.key !== canonKey) {
          const migratedRec = {
            ...entry,
            key: canonKey,
            bytes: 0,
            schema: Math.max(Number(entry.schema) || WORD_CACHE_MIN_SCHEMA, WORD_CACHE_SCHEMA),
            data: entry.data?.kind === "chunk" ? ensureChunk(entry.data) : ensureWord(entry.data) || entry.data
          };
          migratedRec.bytes = cacheRecordBytes(migratedRec);
          wordCache.set(canonKey, migratedRec);
          dirtyCanon.add(canonKey);
          staleKeys.push(entry.key);
        } else if (needsBloatRepair(entry.data)) {
          const beforeBytes = Number(entry.bytes) || 0;
          const repaired = {
            ...entry,
            bytes: 0,
            data: ensureWord(entry.data) || entry.data
          };
          repaired.bytes = cacheRecordBytes(repaired);
          if (beforeBytes > repaired.bytes) reclaimedBytes += (beforeBytes - repaired.bytes);
          repairedBloat += 1;
          wordCache.set(canonKey, repaired);
          dirtyCanon.add(canonKey);
        } else {
          wordCache.set(canonKey, entry);
        }
      }
      for (const canonKey of dirtyCanon) {
        const rec = wordCache.get(canonKey);
        if (rec) await wordDb.put(WORD_DB_STORE, rec);
      }
      for (const oldKey of staleKeys) {
        await wordDb.delete(WORD_DB_STORE, oldKey).catch(() => {});
      }
      if (repairedBloat > 0) {
        diagLog("info", "cache.repair", `repaired ${repairedBloat} bloated word(s), reclaimed ${Math.round(reclaimedBytes / 1024)}KB`, { repairedBloat, reclaimedKB: Math.round(reclaimedBytes / 1024) });
      }
      try {
        const storedSentences = await wordDb.getAll(SENTENCE_DB_STORE);
        for (const record of storedSentences) {
          if (record?.key && record?.data) sentenceCache.set(record.key, record);
        }
      } catch (_) { /* older databases may not have the store yet */ }
      const legacy = legacyWordCache();
      let migrated = 0;
      for (const [key, hit] of Object.entries(legacy)) {
        const normalized = normalizeWord(key);
        if (!hit?.data || wordCache.has(normalized)) continue;
        const record = {
          key: normalized,
          at: Number(hit.at) || Date.now(),
          detail: hit.detail || "standard",
          data: hit.data
        };
        record.bytes = cacheRecordBytes(record);
        wordCache.set(normalized, record);
        await wordDb.put(WORD_DB_STORE, record);
        migrated += 1;
      }
      if (migrated) {
        try { localStorage.removeItem(WORD_CACHE_KEY); } catch (_) { /* no-op */ }
      }
    } catch (error) {
      console.warn("IndexedDB word store unavailable; using localStorage fallback.", error);
      wordStoreFallback = true;
      const legacy = legacyWordCache();
      for (const [key, hit] of Object.entries(legacy)) {
        if (hit?.data) wordCache.set(normalizeWord(key), { ...hit, key: normalizeWord(key) });
      }
    }
  }

  function findWordRecord(word) {
    if (String(word || "").trim().toLowerCase().startsWith(CHUNK_CACHE_PREFIX)) return null;
    const key = normalizeWord(word);
    if (!key) return null;
    const direct = wordCache.get(key);
    if (direct && direct.data && direct.data.kind !== "chunk") return { key, hit: direct };
    return null;
  }

  function cacheGetWord(word, detail = state.settings?.detailLevel || "standard") {
    const found = findWordRecord(word);
    if (!found) return null;
    const { key, hit } = found;
    if (Number(hit.schema || 0) < WORD_CACHE_MIN_SCHEMA) {
      void removeWordRecord(key);
      return null;
    }
    if (hit.data?.word && isHallucinatedWord(hit.data.word, key)) {
      void removeWordRecord(key);
      return null;
    }
    const normalized = ensureWord(hit.data) || hit.data;
    return { ...normalized, gen: hit.gen || normalized.gen || null, cached: true };
  }

  function cachePutWord(word, data, detail = state.settings?.detailLevel || "standard", gen = null) {
    const key = normalizeWord(word);
    if (!key || !data) return;
    const { context, ...clean } = data;
    const prev = wordCache.get(key);
    const mergedData = prev?.data && prev.data.kind !== "chunk"
      ? mergeBilingualData(prev.data, clean)
      : (ensureWord(clean) || clean);
    const record = { key, at: Date.now(), detail, schema: WORD_CACHE_SCHEMA, gen: gen || prev?.gen || data.gen || null, data: mergedData };
    record.bytes = cacheRecordBytes(record);
    setWordCacheEntry(key, record);
    notifyCacheMutated();
    if (wordDb) {
      wordDb.put(WORD_DB_STORE, record).catch((error) => {
        console.warn("Could not write word cache to IndexedDB.", error);
      });
    } else if (wordStoreFallback) {
      persistFallbackWordCache();
    }
  }

  function cacheGetChunk(query) {
    const key = chunkCacheKey(query);
    const hit = wordCache.get(key);
    if (!hit?.data || hit.data.kind !== "chunk") return null;
    return { ...ensureChunk(hit.data), cached: true };
  }

  function cachePutChunk(query, data, detail = state.settings?.detailLevel || "standard") {
    const key = chunkCacheKey(query);
    if (!key || !data) return;
    const prev = wordCache.get(key);
    const incoming = { ...data, kind: "chunk" };
    const mergedData = prev?.data?.kind === "chunk"
      ? mergeBilingualData(prev.data, incoming)
      : (ensureChunk(incoming) || incoming);
    const record = { key, at: Date.now(), detail, schema: WORD_CACHE_SCHEMA, data: mergedData };
    record.bytes = cacheRecordBytes(record);
    setWordCacheEntry(key, record);
    notifyCacheMutated();
    if (wordDb) {
      wordDb.put(WORD_DB_STORE, record).catch((error) => {
        console.warn("Could not write chunk cache to IndexedDB.", error);
      });
    } else if (wordStoreFallback) {
      persistFallbackWordCache();
    }
  }

  async function sentenceKey(text, level, detail) {
    const raw = `${String(text).trim()}|${level}|${detail}`;
    try {
      const buffer = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch (_) {
      return `k-${raw.length}-${raw.slice(0, 40).replace(/\s+/g, "_")}`;
    }
  }

  function removeSentenceRecord(key) {
    if (!key) return;
    sentenceCache.delete(key);
    notifyCacheMutated();
    if (wordDb) wordDb.delete(SENTENCE_DB_STORE, key).catch(() => {});
  }

  function canonicalSentenceMatch(raw) {
    return normalizeSentence(raw)
      .toLowerCase()
      .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
      .replace(/[.!?。！？]+$/g, "")
      .trim();
  }

  function cacheFindSentenceByText(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    const needle = canonicalSentenceMatch(raw);
    if (!needle) return null;
    const builtIn = DATA.sentences?.find((item) => item.id === raw || canonicalSentenceMatch(item.text) === needle);
    if (builtIn) return builtIn;
    let best = null;
    let bestAt = -1;
    for (const record of sentenceCache.values()) {
      if (!record || !(record.schema >= 1) || !record.data) continue;
      if (canonicalSentenceMatch(record.data.text || "") !== needle) continue;
      const savedAt = Number(record.savedAt) || 0;
      if (savedAt >= bestAt) {
        best = record.data;
        bestAt = savedAt;
      }
    }
    return best;
  }

  function cacheHasSentenceText(text) {
    return Boolean(cacheFindSentenceByText(text));
  }

  function cacheGetSentence(key) {
    const record = sentenceCache.get(key);
    if (!record || !(record.schema >= 1) || !record.data) return null;
    return record.data;
  }

  function cachePutSentence(key, data, level, detail) {
    const prev = sentenceCache.get(key);
    const mergedData = prev?.data ? mergeBilingualData(prev.data, data) : data;
    const record = { key, schema: SENTENCE_CACHE_SCHEMA, savedAt: Date.now(), level, detail, data: mergedData };
    sentenceCache.set(key, record);
    notifyCacheMutated();
    if (wordDb) {
      wordDb.put(SENTENCE_DB_STORE, record).catch(() => {});
    }
  }

  function clearSentenceCache() {
    sentenceCache.clear();
    notifyCacheMutated();
    if (wordDb) wordDb.clear(SENTENCE_DB_STORE).catch(() => {});
  }

  function isWordCached(word) {
    const key = normalizeWord(word);
    if (!key) return false;
    if (DATA.words[key]) return true;
    const found = findWordRecord(key);
    return Boolean(found && Number(found.hit.schema || 0) >= WORD_CACHE_MIN_SCHEMA);
  }

  function applyCacheDisplay() {
    if (!appEl) return;
    const wantBorders = state.settings.cacheDisplay !== "corner";
    if (appEl.classList.contains("cache-display-borders") !== wantBorders) {
      appEl.classList.toggle("cache-display-borders", wantBorders);
    }
    if (!wantBorders) return;
    if (cacheCornerEl && !cacheCornerEl.hidden) cacheCornerEl.hidden = true;
  }

  function refreshCacheBorders(root = document) {
    $$("[data-cache-word]", root).forEach((element) => {
      const cached = isWordCached(element.dataset.cacheWord);
      element.classList.toggle("is-cache-ready", cached);
      element.classList.toggle("is-cache-pending", !cached);
      element.dataset.cacheState = cached ? "cached" : "pending";
    });
  }

  function updateCacheCorner(filled, label) {
    if (!cacheCornerEl) return;
    const trLabel = typeof window !== "undefined" && window.TALK_I18N?.t ? window.TALK_I18N.t(label) : label;
    if (state.settings.cacheDisplay !== "corner") {
      cacheCornerEl.hidden = true;
      cacheCornerEl.dataset.label = trLabel;
      return;
    }
    cacheCornerEl.hidden = false;
    cacheCornerEl.dataset.state = filled ? "filled" : "hollow";
    cacheCornerEl.dataset.label = trLabel;
    cacheCornerEl.classList.toggle("is-filled", filled);
    cacheCornerEl.classList.toggle("is-hollow", !filled);
    cacheCornerEl.title = trLabel;
    const ariaPrefix = typeof window !== "undefined" && window.TALK_I18N?.isEnglish ? "Cache status: " : "缓存状态：";
    cacheCornerEl.setAttribute("aria-label", `${ariaPrefix}${trLabel}`);
  }

  function hideCacheCorner() {
    if (!cacheCornerEl) return;
    cacheCornerEl.hidden = true;
    cacheCornerEl.dataset.label = "";
  }

  async function deleteWordCacheFor(word) {
    const target = normalizeWord(word);
    if (!target) return 0;
    const keys = [...wordCache.entries()]
      .filter(([key, record]) => {
        const baseKey = String(key || "").replace(/::(?:pure-en|en)$/i, "");
        return baseKey === target || normalizeWord(record?.data?.word) === target;
      })
      .map(([key]) => key);
    for (const key of keys) await removeWordRecord(key);
    refreshCacheBorders();
    if ($("#cache-dashboard")) void renderCacheContent();
    return keys.length;
  }

  async function clearWordStore() {
    wordCache.clear();
    summaryCount = 0;
    summaryBytes = 0;
    summaryDirty = false;
    notifyCacheMutated();
    if (wordDb) {
      try { await wordDb.clear(WORD_DB_STORE); } catch (_) { /* no-op */ }
    }
    try { localStorage.removeItem(WORD_CACHE_KEY); } catch (_) { /* no-op */ }
  }

  function exportWordCache() {
    const entries = [...wordCache.values()]
      .filter((entry) => entry?.key && entry?.data)
      .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
    if (!entries.length) {
      toast("还没有可导出的词条缓存");
      return;
    }
    const payload = {
      app: "talk.",
      format: "talk.word-cache",
      version: 1,
      exportedAt: new Date().toISOString(),
      entries
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `talk-word-cache-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已导出 ${entries.length} 个词条`);
  }

  async function importWordCache(file) {
    if (!file) return;
    if (file.size > 200 * 1024 * 1024) throw new Error("缓存文件超过 200MB");
    const text = await file.text();
    const parsed = JSON.parse(text);
    const entries = Array.isArray(parsed) ? parsed : parsed?.entries;
    if (!Array.isArray(entries)) throw new Error("不是有效的 Talk 缓存文件");
    let count = 0;
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const data = entry.data && typeof entry.data === "object" ? entry.data : null;
      if (!data) continue;
      const isChunk = data.kind === "chunk" || String(entry.key || "").startsWith(CHUNK_CACHE_PREFIX);
      const key = canonicalCacheKey(entry.key, data);
      if (!key) continue;
      if (!isChunk && !data.word) continue;
      const incoming = isChunk ? { ...data, kind: "chunk" } : data;
      const prev = wordCache.get(key);
      const mergedData = prev?.data
        ? mergeBilingualData(prev.data, incoming)
        : (isChunk ? (ensureChunk(incoming) || incoming) : (ensureWord(incoming) || incoming));
      const record = {
        key,
        at: Math.max(Number(prev?.at) || 0, Number(entry.at) || 0) || Date.now(),
        detail: entry.detail || prev?.detail || "standard",
        schema: Math.max(WORD_CACHE_MIN_SCHEMA, Number(entry.schema) || WORD_CACHE_MIN_SCHEMA, WORD_CACHE_SCHEMA),
        data: mergedData
      };
      record.bytes = cacheRecordBytes(record);
      setWordCacheEntry(key, record);
      if (wordDb) await wordDb.put(WORD_DB_STORE, record);
      count += 1;
    }
    if (!count) throw new Error("文件里没有可导入的词条");
    await pruneWordCache();
    if (wordStoreFallback) persistFallbackWordCache();
    notifyCacheMutated();
    refreshCacheBorders();
    return count;
  }

  function wordCacheSummary() {
    if (summaryDirty) recomputeSummary();
    return {
      count: summaryCount,
      unlimited: true,
      bytes: summaryBytes,
      backend: wordDb ? "IndexedDB" : "localStorage",
      fallback: wordStoreFallback
    };
  }

  function wordCacheStats({ limit = 0 } = {}) {
    const summary = wordCacheSummary();
    const entries = [...wordCache.values()]
      .filter((entry) => entry?.key && entry?.data)
      .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
    const slice = limit > 0 ? entries.slice(0, limit) : entries;
    return {
      ...summary,
      entries: slice.map((entry) => {
        const isChunk = entry.data.kind === "chunk" || String(entry.key).startsWith(CHUNK_CACHE_PREFIX);
        const display = isChunk
          ? (entry.data.chunk || String(entry.key).replace(/^chunk:/, "").replace(/::(?:pure-en|en)$/i, "").replace(/-/g, " "))
          : (entry.data.word || String(entry.key).replace(/::(?:pure-en|en)$/i, ""));
        return {
          key: entry.key,
          kind: isChunk ? "chunk" : "word",
          word: display,
          detail: entry.detail || "standard",
          at: Number(entry.at) || 0,
          bytes: cacheRecordBytes(entry)
        };
      })
    };
  }

  function wordCacheEstimate() {
    const summary = wordCacheSummary();
    const average = summary.count ? summary.bytes / summary.count : 2600;
    return { average, bytes: summary.bytes, label: formatBytes(summary.bytes) };
  }

  function cachedWordRecords() {
    const out = [];
    for (const entry of wordCache.values()) {
      if (!entry?.key || !entry?.data) continue;
      if (entry.data.kind === "chunk" || String(entry.key).startsWith(CHUNK_CACHE_PREFIX)) continue;
      const word = String(entry.data.word || "").trim();
      if (!word) continue;
      out.push({ word, data: entry.data });
    }
    return out;
  }

  function readAllRecords() {
    const out = [];
    for (const entry of wordCache.values()) {
      if (!entry?.key || !entry?.data) continue;
      out.push({ key: String(entry.key), data: entry.data });
    }
    return out;
  }

  function exportAllRecords() {
    return [...wordCache.values()]
      .filter((entry) => entry?.key && entry?.data)
      .map((entry) => ({
        key: String(entry.key),
        at: Number(entry.at) || 0,
        detail: String(entry.detail || "standard"),
        schema: Number(entry.schema) || WORD_CACHE_MIN_SCHEMA,
        data: JSON.parse(JSON.stringify(entry.data))
      }));
  }

  async function applySyncedRecords(records, { mode = "merge" } = {}) {
    const list = Array.isArray(records) ? records : [];
    if (mode === "overwrite") {
      await clearWordStore();
    }
    let written = 0;
    for (const entry of list) {
      if (!entry || typeof entry !== "object" || !entry.key || !entry.data || typeof entry.data !== "object") continue;
      const key = canonicalCacheKey(entry.key, entry.data);
      if (!key) continue;
      const prev = wordCache.get(key);
      const isChunk = entry.data.kind === "chunk" || String(entry.key || "").startsWith(CHUNK_CACHE_PREFIX);
      const mergedData = prev?.data
        ? mergeBilingualData(prev.data, entry.data)
        : (isChunk ? (ensureChunk(entry.data) || entry.data) : (ensureWord(entry.data) || entry.data));
      const record = {
        key,
        at: Math.max(Number(prev?.at) || 0, Number(entry.at) || 0) || Date.now(),
        detail: String(entry.detail || prev?.detail || "standard"),
        schema: Math.max(WORD_CACHE_MIN_SCHEMA, Number(entry.schema) || WORD_CACHE_MIN_SCHEMA, WORD_CACHE_SCHEMA),
        data: mergedData
      };
      record.bytes = cacheRecordBytes(record);
      setWordCacheEntry(key, record);
      if (wordDb) {
        try { await wordDb.put(WORD_DB_STORE, record); } catch (_) { /* no-op */ }
      }
      written += 1;
    }
    if (wordStoreFallback) persistFallbackWordCache();
    if (written > 0) notifyCacheMutated();
    refreshCacheBorders();
    return written;
  }

  function readAllSentenceRecords() {
    const out = [];
    for (const entry of sentenceCache.values()) {
      if (!entry?.key || !entry?.data) continue;
      out.push({ key: String(entry.key), data: entry.data });
    }
    return out;
  }

  function exportAllSentenceRecords() {
    return [...sentenceCache.values()]
      .filter((entry) => entry?.key && entry?.data)
      .map((entry) => ({
        key: String(entry.key),
        savedAt: Number(entry.savedAt) || 0,
        level: String(entry.level || "gaokao"),
        detail: String(entry.detail || "standard"),
        schema: Number(entry.schema) || SENTENCE_CACHE_SCHEMA,
        data: JSON.parse(JSON.stringify(entry.data))
      }));
  }

  async function applySyncedSentenceRecords(records, { mode = "merge" } = {}) {
    const list = Array.isArray(records) ? records : [];
    if (mode === "overwrite") {
      clearSentenceCache();
    }
    let written = 0;
    for (const entry of list) {
      if (!entry || typeof entry !== "object" || !entry.key || !entry.data || typeof entry.data !== "object") continue;
      const key = String(entry.key).trim();
      if (!key) continue;
      const prev = sentenceCache.get(key);
      const isChunk = entry.data.kind === "chunk" || String(entry.key || "").startsWith(CHUNK_CACHE_PREFIX);
      const mergedData = prev?.data
        ? mergeBilingualData(prev.data, entry.data)
        : (isChunk ? (ensureChunk(entry.data) || entry.data) : (ensureWord(entry.data) || entry.data));
      const record = {
        key,
        schema: Math.max(1, Number(prev?.schema) || 1, Number(entry.schema) || 1, SENTENCE_CACHE_SCHEMA),
        savedAt: Math.max(Number(prev?.savedAt) || 0, Number(entry.savedAt) || 0) || Date.now(),
        level: String(entry.level || prev?.level || "gaokao"),
        detail: String(entry.detail || prev?.detail || "standard"),
        data: mergedData
      };
      sentenceCache.set(key, record);
      if (wordDb) {
        try { await wordDb.put(SENTENCE_DB_STORE, record); } catch (_) { /* no-op */ }
      }
      written += 1;
    }
    if (written > 0) notifyCacheMutated();
    return written;
  }

  function getWordRecordBytes(word) {
    const found = findWordRecord(word);
    return found?.hit?.bytes ? Number(found.hit.bytes) || 0 : 0;
  }

  function topCachedWords(limit = 15, shapeFn = null) {
    const items = [];
    for (const [key, rec] of wordCache.entries()) {
      if (!rec?.data || rec.data.kind === "chunk") continue;
      const bytes = Number(rec.bytes) || 0;
      items.push({ key, bytes, schema: rec.schema || 0, detail: rec.detail || "", data: rec.data });
    }
    items.sort((a, b) => b.bytes - a.bytes);
    return items.slice(0, limit).map((item) => ({
      key: item.key,
      kb: Math.round((item.bytes / 1024) * 10) / 10,
      schema: item.schema,
      detail: item.detail,
      ...(typeof shapeFn === "function" ? { shape: shapeFn(item.data, item.bytes) } : {})
    }));
  }

  return {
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
    refreshCacheBorders,
    updateCacheCorner,
    hideCacheCorner
  };
}
