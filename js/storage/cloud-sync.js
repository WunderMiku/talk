/* ============================================================
   talk. — Cloud Sync Engine (GitHub Private Gist & Google Drive appDataFolder)
   - Zero-billing cloud transports (no GCP billing account required)
   - Pure-function complementary merge & cache hydration engine
   - Dry-run diff planner for mandatory two-step push/pull confirmation
   ============================================================ */

import { mergeBilingualData } from "../model/normalize.js";

export const SYNC_SCHEMA_VERSION = 1;
export const DEFAULT_BOOK_ID = "dense-stacks";
export const DEFAULT_BOOK_NAME = "密集书库";
export const SENTENCE_BOOK_ID = "sentence-vault";
export const SENTENCE_BOOK_NAME = "句本";

const DETAIL_RANK = { fast: 1, standard: 2, deep: 3 };

function normTermKey(raw) {
  let s = String(raw || "").trim();
  if (s.startsWith("word:")) s = s.slice(5).trim();
  else if (s.startsWith("chunk:")) s = s.slice(6).replace(/-/g, " ").trim();
  return s.replace(/\s+/g, " ").toLowerCase();
}

function baseCacheTermKey(cacheKey) {
  const raw = String(cacheKey || "").trim();
  if (!raw) return "";
  const strippedLang = raw.replace(/::(pure-en|en)$/i, "");
  if (strippedLang.startsWith("chunk:")) {
    return strippedLang.slice(6).replace(/-/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  }
  return strippedLang.replace(/\s+/g, " ").trim().toLowerCase();
}

function detailScore(detail) {
  return DETAIL_RANK[String(detail || "standard").toLowerCase()] || 2;
}

function dataRichness(data) {
  if (!data || typeof data !== "object") return 0;
  let score = 0;
  if (Array.isArray(data.posGroups)) score += data.posGroups.length * 3;
  if (Array.isArray(data.senses)) score += data.senses.length * 2;
  if (Array.isArray(data.examples)) score += data.examples.length * 2;
  if (data.examplesByTheme && typeof data.examplesByTheme === "object") {
    score += Object.keys(data.examplesByTheme).length * 2;
  }
  if (data.origin && typeof data.origin === "object" && (data.origin.story || data.origin.storyEn)) score += 4;
  if (data.memory || data.memoryEn) score += 2;
  if (data.noteEn) score += 1;
  if (Array.isArray(data.collocations) && data.collocations.length) score += 2;
  if (Array.isArray(data.family) && data.family.length) score += 2;
  return score;
}

function mergeExamplesByTheme(primaryMap, secondaryMap) {
  const a = primaryMap && typeof primaryMap === "object" ? primaryMap : null;
  const b = secondaryMap && typeof secondaryMap === "object" ? secondaryMap : null;
  if (!a && !b) return { merged: undefined, addedThemes: 0 };
  const out = {};
  let addedThemes = 0;
  if (a) {
    for (const [k, v] of Object.entries(a)) {
      if (Array.isArray(v) && v.length) out[k] = v;
    }
  }
  if (b) {
    for (const [k, v] of Object.entries(b)) {
      if (!Array.isArray(v) || !v.length) continue;
      if (!out[k]) {
        out[k] = v;
        addedThemes += 1;
      }
    }
  }
  return { merged: Object.keys(out).length ? out : undefined, addedThemes };
}

function pickBetterCacheRecord(localRec, remoteRec) {
  const lSchema = Number(localRec.schema) || 0;
  const rSchema = Number(remoteRec.schema) || 0;
  const lDetail = detailScore(localRec.detail);
  const rDetail = detailScore(remoteRec.detail);
  const lRich = dataRichness(localRec.data);
  const rRich = dataRichness(remoteRec.data);
  const lAt = Number(localRec.at) || 0;
  const rAt = Number(remoteRec.at) || 0;

  let winner = localRec;
  let loser = remoteRec;
  let upgradedFromRemote = false;

  if (
    rSchema > lSchema ||
    (rSchema === lSchema && rDetail > lDetail) ||
    (rSchema === lSchema && rDetail === lDetail && rRich > lRich) ||
    (rSchema === lSchema && rDetail === lDetail && rRich === lRich && rAt > lAt)
  ) {
    winner = remoteRec;
    loser = localRec;
    upgradedFromRemote = true;
  }

  const { merged, addedThemes } = mergeExamplesByTheme(
    winner.data?.examplesByTheme,
    loser.data?.examplesByTheme
  );
  const bilingual = mergeBilingualData(winner.data, loser.data);
  const mergedData = merged
    ? { ...bilingual, examplesByTheme: merged }
    : bilingual;

  return {
    record: { ...winner, data: mergedData },
    upgradedFromRemote,
    mergedThemeExamples: addedThemes
  };
}

function normalizeBookStore(raw) {
  const books = Array.isArray(raw?.books) ? raw.books : [];
  const cloned = books
    .filter((b) => b && b.id && b.name)
    .map((b) => ({
      id: String(b.id),
      name: String(b.name),
      system: b.id === DEFAULT_BOOK_ID || b.id === SENTENCE_BOOK_ID || Boolean(b.system),
      taxonomy: Boolean(b.taxonomy || String(b.id).startsWith("tax:")),
      ...(b.id === SENTENCE_BOOK_ID || b.kind === "sentences" ? { kind: "sentences" } : {}),
      createdAt: Number(b.createdAt) || 0,
      updatedAt: Number(b.updatedAt) || Number(b.createdAt) || 0,
      items: Array.isArray(b.items)
        ? b.items
            .map((it) => (typeof it === "string"
              ? { term: it.trim(), addedAt: 0, updatedAt: 0 }
              : {
                  term: String(it?.term || "").trim(),
                  addedAt: Number(it?.addedAt) || 0,
                  updatedAt: Number(it?.updatedAt) || Number(it?.addedAt) || 0
                }))
            .filter((it) => it.term)
        : []
    }));
  if (!cloned.some((b) => b.id === DEFAULT_BOOK_ID)) {
    cloned.unshift({
      id: DEFAULT_BOOK_ID,
      name: DEFAULT_BOOK_NAME,
      system: true,
      taxonomy: false,
      createdAt: Date.now(),
      updatedAt: 0,
      items: []
    });
  }
  const deletedTerms = raw?.deletedTerms && typeof raw.deletedTerms === "object" && !Array.isArray(raw.deletedTerms)
    ? { ...raw.deletedTerms }
    : {};
  return { version: 1, books: cloned, deletedTerms };
}

function collectTermLocations(store) {
  const map = new Map();
  for (const book of store.books) {
    for (const item of book.items) {
      const key = normTermKey(item.term);
      if (!key || map.has(key)) continue;
      map.set(key, {
        key,
        item,
        bookId: book.id,
        bookName: book.name,
        bookSystem: Boolean(book.system || book.id === DEFAULT_BOOK_ID),
        bookTaxonomy: Boolean(book.taxonomy || String(book.id).startsWith("tax:")),
        bookUpdatedAt: Number(book.updatedAt) || 0
      });
    }
  }
  return map;
}

/**
 * Pure-function Wordbook merge:
 * - Aligns books by canonical ID first (`tax:*` / `dense-stacks`), then normalized name
 * - Categorized shelf beats `dense-stacks`
 * - Newer `updatedAt` wins shelf conflicts
 * - Respects newer soft-delete tombstones (`deletedTerms`) in merge mode while guaranteeing zero accidental drops
 */
export function mergeWordbooks(localRaw, remoteRaw, { mode = "merge", primary = "local" } = {}) {
  const local = normalizeBookStore(localRaw);
  const remote = normalizeBookStore(remoteRaw);
  const localTerms = collectTermLocations(local);
  const remoteTerms = collectTermLocations(remote);

  if (mode === "overwrite") {
    const chosen = primary === "remote" ? remote : local;
    const other = primary === "remote" ? local : remote;
    const chosenTerms = collectTermLocations(chosen);
    const otherTerms = collectTermLocations(other);
    let wordsAdded = 0;
    let wordsRemoved = 0;
    for (const k of chosenTerms.keys()) {
      if (!otherTerms.has(k)) wordsAdded += 1;
    }
    for (const k of otherTerms.keys()) {
      if (!chosenTerms.has(k)) wordsRemoved += 1;
    }
    return {
      store: chosen,
      stats: {
        totalWords: chosenTerms.size,
        totalBooks: chosen.books.length,
        wordsAdded: primary === "remote" ? wordsAdded : 0,
        wordsRemoved: primary === "remote" ? wordsRemoved : 0,
        remoteWordsAdded: primary === "local" ? wordsAdded : 0,
        remoteWordsRemoved: primary === "local" ? wordsRemoved : 0,
        reclassified: 0
      }
    };
  }

  // Merge deletedTerms tombstones (keep latest timestamp per key)
  const deletedTerms = { ...local.deletedTerms };
  for (const [k, ts] of Object.entries(remote.deletedTerms)) {
    const t = Number(ts) || 0;
    if (t > (Number(deletedTerms[k]) || 0)) deletedTerms[k] = t;
  }

  // Build unified book registry keyed by canonical id or matched custom name
  const bookMap = new Map();
  const nameToId = new Map();
  const registerBook = (b) => {
    const lowerName = b.name.toLowerCase();
    let targetId = b.id;
    if (!bookMap.has(targetId) && !b.system && !b.taxonomy && nameToId.has(lowerName)) {
      targetId = nameToId.get(lowerName);
    }
    if (!bookMap.has(targetId)) {
      bookMap.set(targetId, {
        id: targetId,
        name: b.name,
        system: b.id === DEFAULT_BOOK_ID || b.id === SENTENCE_BOOK_ID || b.system,
        taxonomy: b.taxonomy,
        ...(b.id === SENTENCE_BOOK_ID || b.kind === "sentences" ? { kind: "sentences" } : {}),
        createdAt: b.createdAt || Date.now(),
        updatedAt: b.updatedAt || 0,
        items: []
      });
      nameToId.set(lowerName, targetId);
    } else {
      const existing = bookMap.get(targetId);
      existing.updatedAt = Math.max(existing.updatedAt || 0, b.updatedAt || 0);
    }
    return targetId;
  };

  for (const b of local.books) registerBook(b);
  const remoteIdAlias = new Map();
  for (const b of remote.books) {
    remoteIdAlias.set(b.id, registerBook(b));
  }

  const allKeys = new Set([...localTerms.keys(), ...remoteTerms.keys()]);
  let wordsAddedToLocal = 0;
  let wordsRemovedFromLocal = 0;
  let wordsAddedToRemote = 0;
  let reclassified = 0;

  for (const key of allKeys) {
    const loc = localTerms.get(key) || null;
    const rem = remoteTerms.get(key) || null;
    const delAt = Number(deletedTerms[key]) || 0;
    const locTs = loc ? Math.max(loc.item.updatedAt || 0, loc.item.addedAt || 0) : 0;
    const remTs = rem ? Math.max(rem.item.updatedAt || 0, rem.item.addedAt || 0) : 0;

    // Respect explicit deletion only if tombstoned strictly AFTER the surviving side's timestamp
    if (loc && !rem && delAt > locTs) {
      wordsRemovedFromLocal += 1;
      continue;
    }
    if (rem && !loc && delAt > remTs) {
      continue;
    }

    let chosenItem;
    let targetBookId;
    if (loc && !rem) {
      chosenItem = loc.item;
      targetBookId = loc.bookId;
      wordsAddedToRemote += 1;
    } else if (rem && !loc) {
      chosenItem = rem.item;
      targetBookId = remoteIdAlias.get(rem.bookId) || DEFAULT_BOOK_ID;
      wordsAddedToLocal += 1;
    } else {
      // Present on both sides: categorized shelf beats dense-stacks; otherwise newer timestamp wins
      const remMappedBook = remoteIdAlias.get(rem.bookId) || DEFAULT_BOOK_ID;
      chosenItem = remTs > locTs ? rem.item : loc.item;
      if (loc.bookSystem && !rem.bookSystem) {
        targetBookId = remMappedBook;
        reclassified += 1;
      } else if (!loc.bookSystem && rem.bookSystem) {
        targetBookId = loc.bookId;
      } else if (loc.bookId !== remMappedBook) {
        targetBookId = remTs > locTs ? remMappedBook : loc.bookId;
        if (targetBookId !== loc.bookId) reclassified += 1;
      } else {
        targetBookId = loc.bookId;
      }
    }

    if (String(key).startsWith("sentence:")) {
      if (!bookMap.has(SENTENCE_BOOK_ID)) {
        bookMap.set(SENTENCE_BOOK_ID, {
          id: SENTENCE_BOOK_ID,
          name: SENTENCE_BOOK_NAME,
          system: true,
          taxonomy: false,
          kind: "sentences",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          items: []
        });
      }
      targetBookId = SENTENCE_BOOK_ID;
    }

    const dest = bookMap.get(targetBookId) || bookMap.get(DEFAULT_BOOK_ID);
    dest.items.push(chosenItem);
  }

  // Keep dense-stacks first, preserve non-empty books + system book
  const books = [...bookMap.values()]
    .filter((b) => b.id === DEFAULT_BOOK_ID || b.items.length > 0)
    .sort((a, b) => (a.id === DEFAULT_BOOK_ID ? -1 : b.id === DEFAULT_BOOK_ID ? 1 : (b.updatedAt || 0) - (a.updatedAt || 0)));

  const mergedStore = { version: 1, books, deletedTerms };
  const finalTerms = collectTermLocations(mergedStore);
  return {
    store: mergedStore,
    stats: {
      totalWords: finalTerms.size,
      totalBooks: books.length,
      wordsAdded: wordsAddedToLocal,
      wordsRemoved: wordsRemovedFromLocal,
      remoteWordsAdded: wordsAddedToRemote,
      remoteWordsRemoved: 0,
      reclassified
    }
  };
}

/**
 * Pure-function Word/Chunk Cache complementary merge & hydration:
 * - Fills missing caches for words already in wordbooks (`hydratedTerms`)
 * - Upgrades weaker entries (`deep > standard > fast`, higher `schema`)
 * - Unions `examplesByTheme` across devices
 */
function canonicalSyncCacheKey(rawKey) {
  return String(rawKey || "").trim().replace(/::(?:pure-en|en)$/i, "");
}

export function mergeWordCaches(localRecords, remoteRecords, wordbookTerms = [], { mode = "merge", primary = "local" } = {}) {
  const localMap = new Map();
  for (const rec of Array.isArray(localRecords) ? localRecords : []) {
    if (!rec?.key || !rec?.data) continue;
    const key = canonicalSyncCacheKey(rec.key);
    const prev = localMap.get(key);
    localMap.set(key, prev ? pickBetterCacheRecord(prev, { ...rec, key }).record : { ...rec, key });
  }
  const remoteMap = new Map();
  for (const rec of Array.isArray(remoteRecords) ? remoteRecords : []) {
    if (!rec?.key || !rec?.data) continue;
    const key = canonicalSyncCacheKey(rec.key);
    const prev = remoteMap.get(key);
    remoteMap.set(key, prev ? pickBetterCacheRecord(prev, { ...rec, key }).record : { ...rec, key });
  }

  const wbTermSet = new Set((Array.isArray(wordbookTerms) ? wordbookTerms : []).map(normTermKey).filter(Boolean));
  const localCachedBases = new Set([...localMap.keys()].map(baseCacheTermKey));
  const remoteCachedBases = new Set([...remoteMap.keys()].map(baseCacheTermKey));

  if (mode === "overwrite") {
    const chosenMap = primary === "remote" ? remoteMap : localMap;
    const otherMap = primary === "remote" ? localMap : remoteMap;
    let added = 0;
    let removed = 0;
    let hydrated = 0;
    const hydratedSeen = new Set();
    for (const k of chosenMap.keys()) {
      if (!otherMap.has(k)) {
        added += 1;
        const base = baseCacheTermKey(k);
        if (primary === "remote" && wbTermSet.has(base) && !localCachedBases.has(base) && !hydratedSeen.has(base)) {
          hydrated += 1;
          hydratedSeen.add(base);
        }
      }
    }
    for (const k of otherMap.keys()) {
      if (!chosenMap.has(k)) removed += 1;
    }
    return {
      records: [...chosenMap.values()],
      stats: {
        totalCaches: chosenMap.size,
        cachesAdded: primary === "remote" ? added : 0,
        cachesRemoved: primary === "remote" ? removed : 0,
        remoteCachesAdded: primary === "local" ? added : 0,
        remoteCachesRemoved: primary === "local" ? removed : 0,
        cachesUpgraded: 0,
        themeExamplesMerged: 0,
        hydratedLocalTerms: hydrated,
        hydratedRemoteTerms: 0
      }
    };
  }

  const mergedMap = new Map();
  let cachesAddedToLocal = 0;
  let cachesAddedToRemote = 0;
  let cachesUpgraded = 0;
  let themeExamplesMerged = 0;
  const hydratedLocalSet = new Set();
  const hydratedRemoteSet = new Set();

  const allKeys = new Set([...localMap.keys(), ...remoteMap.keys()]);
  for (const key of allKeys) {
    const loc = localMap.get(key) || null;
    const rem = remoteMap.get(key) || null;
    const base = baseCacheTermKey(key);
    if (loc && !rem) {
      mergedMap.set(key, loc);
      cachesAddedToRemote += 1;
      if (wbTermSet.has(base) && !remoteCachedBases.has(base)) hydratedRemoteSet.add(base);
    } else if (rem && !loc) {
      mergedMap.set(key, rem);
      cachesAddedToLocal += 1;
      if (wbTermSet.has(base) && !localCachedBases.has(base)) hydratedLocalSet.add(base);
    } else if (loc && rem) {
      const picked = pickBetterCacheRecord(loc, rem);
      mergedMap.set(key, picked.record);
      if (picked.upgradedFromRemote) cachesUpgraded += 1;
      themeExamplesMerged += picked.mergedThemeExamples;
    }
  }

  return {
    records: [...mergedMap.values()],
    stats: {
      totalCaches: mergedMap.size,
      cachesAdded: cachesAddedToLocal,
      cachesRemoved: 0,
      remoteCachesAdded: cachesAddedToRemote,
      remoteCachesRemoved: 0,
      cachesUpgraded,
      themeExamplesMerged,
      hydratedLocalTerms: hydratedLocalSet.size,
      hydratedRemoteTerms: hydratedRemoteSet.size
    }
  };
}

/**
 * Pure-function Intensive Reader docs & blocks merge (optional sync scope).
 */
/**
 * Reader per-document extras (highlights/notes, grouped highlight digest & reading position)
 * merge independently of which side wins the doc body: marks are unioned by id
 * (newer `at` wins, tombstones `del` win ties), markDigest keeps the latest `updatedAt`
 * per language, and the latest readPos is kept.
 */
export function mergeDocExtras(winner, l, r) {
  const byId = new Map();
  for (const m of [...(Array.isArray(l?.marks) ? l.marks : []), ...(Array.isArray(r?.marks) ? r.marks : [])]) {
    if (!m?.id) continue;
    const prev = byId.get(m.id);
    const at = Number(m.at) || 0;
    const prevAt = Number(prev?.at) || 0;
    if (!prev || at > prevAt || (at === prevAt && m.del && !prev.del)) byId.set(m.id, m);
  }
  const posL = l?.readPos;
  const posR = r?.readPos;
  const pos = (Number(posR?.at) || 0) > (Number(posL?.at) || 0) ? posR : posL;
  const digL = l?.markDigest && typeof l.markDigest === "object" ? l.markDigest : null;
  const digR = r?.markDigest && typeof r.markDigest === "object" ? r.markDigest : null;
  let markDigest = null;
  if (digL || digR) {
    markDigest = {};
    for (const k of new Set([...Object.keys(digL || {}), ...Object.keys(digR || {})])) {
      const a = digL?.[k];
      const b = digR?.[k];
      markDigest[k] = (Number(b?.updatedAt) || 0) > (Number(a?.updatedAt) || 0) ? b : a;
    }
  }
  if (!byId.size && !pos && !markDigest) return winner;
  const out = { ...winner };
  if (byId.size) out.marks = [...byId.values()];
  if (pos) out.readPos = pos;
  if (markDigest) out.markDigest = markDigest;
  return out;
}

export function mergeReaderData(localReader, remoteReader, { mode = "merge", primary = "local" } = {}) {
  const lDocs = new Map((Array.isArray(localReader?.docs) ? localReader.docs : []).filter((d) => d?.docHash).map((d) => [d.docHash, d]));
  const rDocs = new Map((Array.isArray(remoteReader?.docs) ? remoteReader.docs : []).filter((d) => d?.docHash).map((d) => [d.docHash, d]));
  const lBlks = new Map((Array.isArray(localReader?.blocks) ? localReader.blocks : []).filter((b) => b?.cacheKey).map((b) => [b.cacheKey, b]));
  const rBlks = new Map((Array.isArray(remoteReader?.blocks) ? remoteReader.blocks : []).filter((b) => b?.cacheKey).map((b) => [b.cacheKey, b]));

  if (mode === "overwrite") {
    const cDocs = primary === "remote" ? rDocs : lDocs;
    const oDocs = primary === "remote" ? lDocs : rDocs;
    const cBlks = primary === "remote" ? rBlks : lBlks;
    const oBlks = primary === "remote" ? lBlks : rBlks;
    let docsAdded = 0;
    let docsRemoved = 0;
    let blocksAdded = 0;
    for (const k of cDocs.keys()) if (!oDocs.has(k)) docsAdded += 1;
    for (const k of oDocs.keys()) if (!cDocs.has(k)) docsRemoved += 1;
    for (const k of cBlks.keys()) if (!oBlks.has(k)) blocksAdded += 1;
    return {
      reader: { docs: [...cDocs.values()], blocks: [...cBlks.values()] },
      stats: {
        totalDocs: cDocs.size,
        totalBlocks: cBlks.size,
        docsAdded: primary === "remote" ? docsAdded : 0,
        docsRemoved: primary === "remote" ? docsRemoved : 0,
        remoteDocsAdded: primary === "local" ? docsAdded : 0,
        remoteDocsRemoved: primary === "local" ? docsRemoved : 0,
        blocksAdded: primary === "remote" ? blocksAdded : 0,
        remoteBlocksAdded: primary === "local" ? blocksAdded : 0
      }
    };
  }

  const outDocs = new Map();
  let docsAddedToLocal = 0;
  let docsAddedToRemote = 0;
  for (const hash of new Set([...lDocs.keys(), ...rDocs.keys()])) {
    const l = lDocs.get(hash);
    const r = rDocs.get(hash);
    if (l && !r) {
      outDocs.set(hash, l);
      docsAddedToRemote += 1;
    } else if (r && !l) {
      outDocs.set(hash, r);
      docsAddedToLocal += 1;
    } else {
      const pickR = (!l.overview && Boolean(r.overview)) || ((Number(r.updatedAt) || 0) > (Number(l.updatedAt) || 0));
      outDocs.set(hash, mergeDocExtras(pickR ? r : l, l, r));
    }
  }

  const outBlks = new Map();
  let blocksAddedToLocal = 0;
  let blocksAddedToRemote = 0;
  for (const key of new Set([...lBlks.keys(), ...rBlks.keys()])) {
    const l = lBlks.get(key);
    const r = rBlks.get(key);
    if (l && !r) {
      outBlks.set(key, l);
      blocksAddedToRemote += 1;
    } else if (r && !l) {
      outBlks.set(key, r);
      blocksAddedToLocal += 1;
    } else {
      const pickR = (Number(r.updatedAt) || 0) > (Number(l.updatedAt) || 0);
      outBlks.set(key, pickR ? r : l);
    }
  }

  return {
    reader: { docs: [...outDocs.values()], blocks: [...outBlks.values()] },
    stats: {
      totalDocs: outDocs.size,
      totalBlocks: outBlks.size,
      docsAdded: docsAddedToLocal,
      docsRemoved: 0,
      remoteDocsAdded: docsAddedToRemote,
      remoteDocsRemoved: 0,
      blocksAdded: blocksAddedToLocal,
      remoteBlocksAdded: blocksAddedToRemote
    }
  };
}

/**
 * Merges sentence analysis caches (talk.words.v1 / sentences) across devices.
 * Preserves bilingual slots via mergeBilingualData, prefers higher schema/detail/segments,
 * and handles overwrite mode cleanly.
 */
export function mergeSentenceCaches(localRecords, remoteRecords, { mode = "merge", primary = "local" } = {}) {
  const localMap = new Map();
  for (const r of Array.isArray(localRecords) ? localRecords : []) {
    if (!r || typeof r !== "object" || !r.key || !r.data || typeof r.data !== "object") continue;
    localMap.set(String(r.key).trim(), r);
  }
  const remoteMap = new Map();
  for (const r of Array.isArray(remoteRecords) ? remoteRecords : []) {
    if (!r || typeof r !== "object" || !r.key || !r.data || typeof r.data !== "object") continue;
    remoteMap.set(String(r.key).trim(), r);
  }

  const pickRicher = (loc, rem) => {
    const locRank = (Number(loc.schema) || 1) * 10 + detailScore(loc.detail) + (Array.isArray(loc.data?.segments) && loc.data.segments.length ? 5 : 0);
    const remRank = (Number(rem.schema) || 1) * 10 + detailScore(rem.detail) + (Array.isArray(rem.data?.segments) && rem.data.segments.length ? 5 : 0);
    const newerRem = (Number(rem.savedAt) || 0) > (Number(loc.savedAt) || 0);
    const primaryRec = remRank > locRank ? rem : (locRank > remRank ? loc : (newerRem ? rem : loc));
    const secondaryRec = primaryRec === rem ? loc : rem;
    return {
      key: primaryRec.key,
      schema: Math.max(Number(loc.schema) || 1, Number(rem.schema) || 1, 2),
      savedAt: Math.max(Number(loc.savedAt) || 0, Number(rem.savedAt) || 0) || Date.now(),
      level: String(primaryRec.level || secondaryRec.level || "gaokao"),
      detail: String(primaryRec.detail || secondaryRec.detail || "standard"),
      data: mergeBilingualData(secondaryRec.data, primaryRec.data)
    };
  };

  if (mode === "overwrite") {
    const src = primary === "local" ? localMap : remoteMap;
    const records = [...src.values()];
    let added = 0;
    let removed = 0;
    let remoteAdded = 0;
    let remoteRemoved = 0;
    for (const key of src.keys()) {
      if (!localMap.has(key)) added += 1;
      if (!remoteMap.has(key)) remoteAdded += 1;
    }
    for (const key of localMap.keys()) if (!src.has(key)) removed += 1;
    for (const key of remoteMap.keys()) if (!src.has(key)) remoteRemoved += 1;
    return {
      records,
      stats: {
        totalSentences: records.length,
        sentencesAdded: added,
        sentencesRemoved: removed,
        remoteSentencesAdded: remoteAdded,
        remoteSentencesRemoved: remoteRemoved
      }
    };
  }

  const allKeys = new Set([...localMap.keys(), ...remoteMap.keys()]);
  const merged = [];
  let added = 0;
  let remoteAdded = 0;
  for (const key of allKeys) {
    const loc = localMap.get(key) || null;
    const rem = remoteMap.get(key) || null;
    if (loc && !rem) {
      merged.push(loc);
      remoteAdded += 1;
    } else if (rem && !loc) {
      merged.push(rem);
      added += 1;
    } else if (loc && rem) {
      merged.push(pickRicher(loc, rem));
    }
  }
  return {
    records: merged,
    stats: {
      totalSentences: merged.length,
      sentencesAdded: added,
      sentencesRemoved: 0,
      remoteSentencesAdded: remoteAdded,
      remoteSentencesRemoved: 0
    }
  };
}

/**
 * Dry-Run Sync Planner — computes exact next snapshot & diff stats in memory
 * before showing the mandatory two-step confirmation UI.
 */
export function computeSyncPlan({
  direction = "pull", // "push" | "pull"
  mode = "merge",     // "merge" | "overwrite"
  local = {},
  remote = null,
  includeReader = true,
  deviceName = ""
} = {}) {
  const primary = direction === "push" ? "local" : "remote";
  const remoteSafe = remote && typeof remote === "object"
    ? remote
    : { wordbooks: { version: 1, books: [] }, wordCache: [], sentenceCache: [], reader: { docs: [], blocks: [] }, meta: null };

  const wb = mergeWordbooks(local.wordbooks, remoteSafe.wordbooks, { mode, primary });
  const mergedTerms = wb.store.books.flatMap((b) => b.items.map((it) => it.term));
  const wc = mergeWordCaches(local.wordCache, remoteSafe.wordCache, mergedTerms, { mode, primary });
  const sc = mergeSentenceCaches(local.sentenceCache, remoteSafe.sentenceCache, { mode, primary });
  const rd = includeReader
    ? mergeReaderData(local.reader, remoteSafe.reader, { mode, primary })
    : {
        reader: direction === "push" ? (remoteSafe.reader || { docs: [], blocks: [] }) : (local.reader || { docs: [], blocks: [] }),
        stats: {
          totalDocs: (local.reader?.docs || []).length,
          totalBlocks: (local.reader?.blocks || []).length,
          docsAdded: 0,
          docsRemoved: 0,
          remoteDocsAdded: 0,
          remoteDocsRemoved: 0,
          blocksAdded: 0,
          remoteBlocksAdded: 0
        }
      };

  const nextSnapshot = {
    app: "talk.",
    schemaVersion: SYNC_SCHEMA_VERSION,
    meta: {
      exportedAt: new Date().toISOString(),
      deviceName: String(deviceName || "Talk Device").trim(),
      wordCount: wb.stats.totalWords,
      bookCount: wb.stats.totalBooks,
      cacheCount: wc.stats.totalCaches,
      sentenceCacheCount: sc.stats.totalSentences,
      readerDocCount: rd.stats.totalDocs,
      readerBlockCount: rd.stats.totalBlocks,
      includeReader: Boolean(includeReader)
    },
    wordbooks: wb.store,
    wordCache: wc.records,
    sentenceCache: sc.records,
    reader: rd.reader
  };

  return {
    direction,
    mode,
    includeReader: Boolean(includeReader),
    hasRemote: Boolean(remote && remote.meta),
    remoteMeta: remote?.meta || null,
    nextSnapshot,
    summary: {
      wordbooks: wb.stats,
      wordCache: wc.stats,
      sentenceCache: sc.stats,
      reader: rd.stats,
      isDestructive: mode === "overwrite" && (
        (direction === "pull" && (wb.stats.wordsRemoved > 0 || wc.stats.cachesRemoved > 0 || sc.stats.sentencesRemoved > 0 || rd.stats.docsRemoved > 0)) ||
        (direction === "push" && (wb.stats.remoteWordsRemoved > 0 || wc.stats.remoteCachesRemoved > 0 || sc.stats.remoteSentencesRemoved > 0 || rd.stats.remoteDocsRemoved > 0))
      )
    }
  };
}

/* ============================================================
   Payload Compression Helpers (gzip + base64 with plain fallback)
   ============================================================ */

function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function compressJsonToString(obj) {
  const text = JSON.stringify(obj);
  if (typeof CompressionStream === "undefined" || typeof Blob === "undefined") {
    return { encoding: "json", content: text };
  }
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    const buf = await new Response(stream).arrayBuffer();
    return { encoding: "gzip+base64", content: bytesToBase64(new Uint8Array(buf)) };
  } catch (_) {
    return { encoding: "json", content: text };
  }
}

export async function decompressJsonFromString(content, encoding = "json") {
  const raw = String(content || "").trim();
  if (!raw) return null;
  if (encoding === "gzip+base64" && typeof DecompressionStream !== "undefined" && typeof Blob !== "undefined") {
    const bytes = base64ToBytes(raw);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }
  return JSON.parse(raw);
}

/* ============================================================
   Provider 1: GitHub Private Gist (0 billing, Web + Android APK)
   ============================================================ */

const GITHUB_API = "https://api.github.com";
const GIST_MANIFEST_FILE = "talk-sync-manifest.json";
const GIST_WORDBOOKS_FILE = "talk-sync-wordbooks.json";
const GIST_CACHE_FILE = "talk-sync-cache.txt";
const GIST_SENTENCES_FILE = "talk-sync-sentences.txt";
const GIST_READER_FILE = "talk-sync-reader.txt";
const GIST_DESCRIPTION = "talk. Cloud Sync Snapshot (private)";

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${String(token || "").trim()}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

async function readGistFileContent(fileObj, headers) {
  if (!fileObj) return "";
  if (fileObj.truncated && fileObj.raw_url) {
    const res = await fetch(fileObj.raw_url, { headers });
    if (!res.ok) throw new Error(`GitHub Gist raw fetch HTTP ${res.status}`);
    return await res.text();
  }
  return String(fileObj.content || "");
}

async function findTalkGistId(token, explicitGistId = "") {
  const cleanId = String(explicitGistId || "").trim();
  if (cleanId) return cleanId;
  const res = await fetch(`${GITHUB_API}/gists?per_page=50`, { headers: githubHeaders(token) });
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) return "";
  const hit = list.find((g) => g?.files && Boolean(g.files[GIST_MANIFEST_FILE]));
  return hit?.id ? String(hit.id) : "";
}

export async function githubTestConnection(cfg) {
  const token = String(cfg?.githubToken || "").trim();
  if (!token) throw new Error("请先填写 GitHub Personal Access Token（需勾选 gist 权限）");
  const userRes = await fetch(`${GITHUB_API}/user`, { headers: githubHeaders(token) });
  if (!userRes.ok) throw new Error(`GitHub 鉴权失败（HTTP ${userRes.status}）`);
  const user = await userRes.json();
  const gistId = await findTalkGistId(token, cfg.githubGistId);
  let remoteMeta = null;
  if (gistId) {
    const gRes = await fetch(`${GITHUB_API}/gists/${encodeURIComponent(gistId)}`, { headers: githubHeaders(token) });
    if (gRes.ok) {
      const gist = await gRes.json();
      const rawManifest = await readGistFileContent(gist?.files?.[GIST_MANIFEST_FILE], githubHeaders(token));
      try {
        const parsed = JSON.parse(rawManifest);
        remoteMeta = parsed?.meta || null;
      } catch (_) { /* ignore */ }
    }
  }
  return {
    ok: true,
    provider: "github",
    account: user?.login || "GitHub",
    gistId,
    remoteMeta
  };
}

export async function githubPullSnapshot(cfg) {
  const token = String(cfg?.githubToken || "").trim();
  if (!token) throw new Error("请先填写 GitHub Token");
  const headers = githubHeaders(token);
  const gistId = await findTalkGistId(token, cfg.githubGistId);
  if (!gistId) return { snapshot: null, gistId: "", revision: "" };

  const res = await fetch(`${GITHUB_API}/gists/${encodeURIComponent(gistId)}`, { headers });
  if (res.status === 404) return { snapshot: null, gistId: "", revision: "" };
  if (!res.ok) throw new Error(`拉取 GitHub Gist 失败（HTTP ${res.status}）`);
  const gist = await res.json();
  const files = gist?.files || {};
  if (!files[GIST_MANIFEST_FILE]) return { snapshot: null, gistId, revision: gist.updated_at || "" };

  const manifestText = await readGistFileContent(files[GIST_MANIFEST_FILE], headers);
  const manifest = JSON.parse(manifestText);
  const wbText = await readGistFileContent(files[GIST_WORDBOOKS_FILE], headers);
  const wordbooks = wbText ? JSON.parse(wbText) : { version: 1, books: [] };

  let wordCache = [];
  if (files[GIST_CACHE_FILE]) {
    const cacheText = await readGistFileContent(files[GIST_CACHE_FILE], headers);
    const decoded = await decompressJsonFromString(cacheText, manifest?.encodings?.cache || "json");
    if (Array.isArray(decoded)) wordCache = decoded;
  }

  let sentenceCache = [];
  if (files[GIST_SENTENCES_FILE]) {
    const sentText = await readGistFileContent(files[GIST_SENTENCES_FILE], headers);
    const decoded = await decompressJsonFromString(sentText, manifest?.encodings?.sentences || "json");
    if (Array.isArray(decoded)) sentenceCache = decoded;
  }

  let reader = { docs: [], blocks: [] };
  if (files[GIST_READER_FILE]) {
    const readerText = await readGistFileContent(files[GIST_READER_FILE], headers);
    const decoded = await decompressJsonFromString(readerText, manifest?.encodings?.reader || "json");
    if (decoded && typeof decoded === "object") reader = decoded;
  }

  return {
    gistId,
    revision: String(gist.updated_at || ""),
    snapshot: {
      app: "talk.",
      schemaVersion: Number(manifest.schemaVersion) || SYNC_SCHEMA_VERSION,
      meta: manifest.meta || null,
      wordbooks,
      wordCache,
      sentenceCache,
      reader
    }
  };
}

export async function githubPushSnapshot(cfg, snapshot) {
  const token = String(cfg?.githubToken || "").trim();
  if (!token) throw new Error("请先填写 GitHub Token");
  const headers = { ...githubHeaders(token), "Content-Type": "application/json" };
  const existingId = await findTalkGistId(token, cfg.githubGistId);

  const encCache = await compressJsonToString(snapshot.wordCache || []);
  const sentencesList = Array.isArray(snapshot.sentenceCache) ? snapshot.sentenceCache : [];
  const encSentences = (sentencesList.length || existingId)
    ? await compressJsonToString(sentencesList)
    : null;
  const includeReader = Boolean(snapshot.meta?.includeReader);
  const encReader = includeReader ? await compressJsonToString(snapshot.reader || { docs: [], blocks: [] }) : null;

  const manifest = {
    app: "talk.",
    schemaVersion: SYNC_SCHEMA_VERSION,
    meta: snapshot.meta,
    encodings: {
      cache: encCache.encoding,
      ...(encSentences ? { sentences: encSentences.encoding } : {}),
      ...(encReader ? { reader: encReader.encoding } : {})
    }
  };

  const files = {
    [GIST_MANIFEST_FILE]: { content: JSON.stringify(manifest, null, 2) },
    [GIST_WORDBOOKS_FILE]: { content: JSON.stringify(snapshot.wordbooks || { version: 1, books: [] }, null, 2) },
    [GIST_CACHE_FILE]: { content: encCache.content || "[]" }
  };
  if (encSentences) {
    files[GIST_SENTENCES_FILE] = { content: encSentences.content || "[]" };
  }
  if (encReader) {
    files[GIST_READER_FILE] = { content: encReader.content || "{}" };
  }

  const url = existingId
    ? `${GITHUB_API}/gists/${encodeURIComponent(existingId)}`
    : `${GITHUB_API}/gists`;
  const method = existingId ? "PATCH" : "POST";
  const body = existingId
    ? { description: GIST_DESCRIPTION, files }
    : { description: GIST_DESCRIPTION, public: false, files };

  const res = await fetch(url, { method, headers, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`推送到 GitHub Gist 失败（HTTP ${res.status}）`);
  const saved = await res.json();
  return {
    ok: true,
    provider: "github",
    gistId: String(saved?.id || existingId || ""),
    revision: String(saved?.updated_at || new Date().toISOString())
  };
}

/* ============================================================
   Provider 2: Google Drive appDataFolder (0 billing, OAuth2)
   ============================================================ */

const GDRIVE_API = "https://www.googleapis.com/drive/v3";
const GDRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const GDRIVE_FILE_NAME = "talk-cloud-sync-v1.json";
const GDRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

export const APK_OAUTH_BRIDGE_URL = "https://wundermiku.github.io/talk/";
export const APK_OAUTH_STATE_PREFIX = "talk-gdrive-sync-apk:";
export const DEFAULT_NATIVE_APP_SCHEME = "app.wundermiku.talk";

export function sanitizeNativeAppScheme(raw) {
  const clean = String(raw || "").trim().toLowerCase();
  if (/^app\.wundermiku\.talk(\.[a-z0-9]+)?$/.test(clean)) return clean;
  return DEFAULT_NATIVE_APP_SCHEME;
}

export function getNativeAppScheme() {
  if (typeof window !== "undefined") {
    try {
      const nativeScheme = window.TalkNativeMeta?.getScheme?.() || window.TalkNativeMeta?.getPackageName?.();
      if (nativeScheme) return sanitizeNativeAppScheme(nativeScheme);
    } catch (_) { /* no-op */ }
  }
  return DEFAULT_NATIVE_APP_SCHEME;
}

export function buildGdriveAuthUrl(clientId, redirectUri = "", { silent = false, nativeApk = null, appScheme = "" } = {}) {
  const cleanId = String(clientId || "").trim();
  const useApkBridge = nativeApk === null ? isNativeApp() : Boolean(nativeApk);
  const redirect = String(
    redirectUri
    || (useApkBridge
      ? APK_OAUTH_BRIDGE_URL
      : (typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : ""))
  ).trim();
  const state = useApkBridge
    ? `${APK_OAUTH_STATE_PREFIX}${sanitizeNativeAppScheme(appScheme || getNativeAppScheme())}`
    : "talk-gdrive-sync";
  const params = new URLSearchParams({
    client_id: cleanId,
    redirect_uri: redirect,
    response_type: "token",
    scope: GDRIVE_SCOPE,
    include_granted_scopes: "true",
    state
  });
  if (!silent) params.set("prompt", "select_account");
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function buildApkReturnIntentUrl({ scheme = DEFAULT_NATIVE_APP_SCHEME, accessToken = "", expiresIn = 3500, error = "" } = {}) {
  const safeScheme = sanitizeNativeAppScheme(scheme);
  const params = new URLSearchParams({ state: `${APK_OAUTH_STATE_PREFIX}${safeScheme}` });
  if (accessToken) {
    params.set("access_token", String(accessToken).trim());
    params.set("expires_in", String(Math.max(60, Number(expiresIn) || 3500)));
  } else if (error) {
    params.set("error", String(error).trim());
  }
  return `intent://oauth-callback?${params.toString()}#Intent;scheme=${safeScheme};package=${safeScheme};end`;
}

export function buildApkReturnSchemeUrl({ scheme = DEFAULT_NATIVE_APP_SCHEME, accessToken = "", expiresIn = 3500, error = "" } = {}) {
  const safeScheme = sanitizeNativeAppScheme(scheme);
  const params = new URLSearchParams({ state: `${APK_OAUTH_STATE_PREFIX}${safeScheme}` });
  if (accessToken) {
    params.set("access_token", String(accessToken).trim());
    params.set("expires_in", String(Math.max(60, Number(expiresIn) || 3500)));
  } else if (error) {
    params.set("error", String(error).trim());
  }
  return `${safeScheme}://oauth-callback?${params.toString()}`;
}

export function parseGdriveOAuthUrl(rawUrl, now = Date.now()) {
  const text = String(rawUrl || "").trim();
  if (!text) return null;
  const hashIdx = text.indexOf("#");
  const queryIdx = text.indexOf("?");
  const hashPart = hashIdx >= 0 ? text.slice(hashIdx + 1) : "";
  const queryPart = queryIdx >= 0 ? text.slice(queryIdx + 1, hashIdx >= 0 && hashIdx > queryIdx ? hashIdx : text.length) : "";
  const hashParams = new URLSearchParams(hashPart);
  const queryParams = new URLSearchParams(queryPart);
  const pick = (key) => String(hashParams.get(key) || queryParams.get(key) || "").trim();

  const state = pick("state");
  const token = pick("access_token");
  const error = pick("error_description") || pick("error");
  const isTalkOAuth = state.startsWith("talk-gdrive-sync") || text.includes("://oauth-callback");
  if (!isTalkOAuth || (!token && !error)) return null;

  const isApkState = state.startsWith(APK_OAUTH_STATE_PREFIX);
  const scheme = isApkState ? sanitizeNativeAppScheme(state.slice(APK_OAUTH_STATE_PREFIX.length)) : DEFAULT_NATIVE_APP_SCHEME;
  const expiresIn = Math.max(60, Number(pick("expires_in")) || 3500);
  return {
    accessToken: token,
    expiresIn,
    expiresAt: token ? now + expiresIn * 1000 : 0,
    state,
    isApkState,
    scheme,
    error
  };
}

let gisLoadPromise = null;

/**
 * Lazy-loads Google Identity Services (GIS) on demand so offline users pay zero cost.
 */
export function loadGoogleGis(timeoutMs = 8000) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Browser environment required"));
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(window.google.accounts.oauth2);
  }
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    let activeScript = null;
    const cleanupFailedScript = () => {
      if (activeScript && activeScript.parentNode) activeScript.remove();
    };
    const timer = window.setTimeout(() => {
      cleanupFailedScript();
      gisLoadPromise = null;
      reject(new Error("Google 登录组件加载超时"));
    }, timeoutMs);
    const done = () => {
      window.clearTimeout(timer);
      if (window.google?.accounts?.oauth2?.initTokenClient) {
        resolve(window.google.accounts.oauth2);
      } else {
        cleanupFailedScript();
        gisLoadPromise = null;
        reject(new Error("Google 登录组件不可用"));
      }
    };
    const existing = document.querySelector('script[data-talk-gis="1"]');
    if (existing) {
      activeScript = existing;
      existing.addEventListener("load", done, { once: true });
      existing.addEventListener("error", () => {
        window.clearTimeout(timer);
        cleanupFailedScript();
        gisLoadPromise = null;
        reject(new Error("无法加载 Google 登录组件"));
      }, { once: true });
      return;
    }
    const script = document.createElement("script");
    activeScript = script;
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.dataset.talkGis = "1";
    script.onload = done;
    script.onerror = () => {
      window.clearTimeout(timer);
      cleanupFailedScript();
      gisLoadPromise = null;
      reject(new Error("无法加载 Google 登录组件"));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

/**
 * Requests a Google Drive appDataFolder access token via official GIS.
 * Passing `prompt: ""` skips both password and consent screen once previously
 * granted, renewing an expired token in ~1 second.
 */
export async function requestGdriveTokenViaGis(clientId, { silent = false } = {}) {
  const cleanId = String(clientId || "").trim();
  if (!cleanId) throw new Error("缺少 Google 客户端 ID");
  const oauth2 = await loadGoogleGis();
  return new Promise((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: cleanId,
      scope: GDRIVE_SCOPE,
      callback: (resp) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        const token = String(resp?.access_token || "").trim();
        if (!token) {
          reject(new Error("未获取到 Google 访问令牌"));
          return;
        }
        const expiresInSec = Math.max(60, Number(resp?.expires_in) || 3500);
        resolve({
          accessToken: token,
          expiresAt: Date.now() + expiresInSec * 1000
        });
      },
      error_callback: (err) => {
        reject(new Error(err?.message || err?.type || "Google 授权已取消"));
      }
    });
    tokenClient.requestAccessToken({ prompt: silent ? "" : "select_account" });
  });
}

/**
 * Captures OAuth2 implicit access_token & expires_in from URL hash after returning
 * from external browser redirect and strips it from the address bar immediately.
 */
export function captureGdriveTokenFromHash() {
  if (typeof window === "undefined") return null;
  const parsed = parseGdriveOAuthUrl(window.location.href);
  if (!parsed) return null;
  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch (_) { /* no-op */ }
  return {
    ...parsed,
    apkBridge: Boolean(parsed.isApkState && !isNativeApp())
  };
}

function gdriveHeaders(token) {
  return { Authorization: `Bearer ${String(token || "").trim()}` };
}

async function findGdriveFile(token) {
  const q = encodeURIComponent(`name='${GDRIVE_FILE_NAME}' and 'appDataFolder' in parents and trashed=false`);
  const url = `${GDRIVE_API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime,size)&pageSize=5`;
  const res = await fetch(url, { headers: gdriveHeaders(token) });
  if (!res.ok) throw new Error(`Google Drive API HTTP ${res.status}`);
  const data = await res.json();
  return Array.isArray(data?.files) && data.files.length ? data.files[0] : null;
}

export async function gdriveTestConnection(cfg) {
  const token = String(cfg?.gdriveAccessToken || "").trim();
  if (!token) throw new Error("请先完成 Google Drive 授权或填入 Access Token");
  const file = await findGdriveFile(token);
  let remoteMeta = null;
  if (file?.id) {
    const res = await fetch(`${GDRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`, { headers: gdriveHeaders(token) });
    if (res.ok) {
      try {
        const envelope = await res.json();
        remoteMeta = envelope?.meta || null;
      } catch (_) { /* ignore */ }
    }
  }
  return {
    ok: true,
    provider: "gdrive",
    account: "Google Drive (appDataFolder)",
    fileId: file?.id || "",
    remoteMeta
  };
}

export async function gdrivePullSnapshot(cfg) {
  const token = String(cfg?.gdriveAccessToken || "").trim();
  if (!token) throw new Error("请先授权 Google Drive");
  const file = await findGdriveFile(token);
  if (!file?.id) return { snapshot: null, fileId: "", revision: "" };
  const res = await fetch(`${GDRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`, { headers: gdriveHeaders(token) });
  if (res.status === 404) return { snapshot: null, fileId: "", revision: "" };
  if (!res.ok) throw new Error(`拉取 Google Drive 快照失败（HTTP ${res.status}）`);
  const envelope = await res.json();
  const wordCache = envelope?.cachePayload
    ? await decompressJsonFromString(envelope.cachePayload, envelope?.encodings?.cache || "json")
    : (Array.isArray(envelope?.wordCache) ? envelope.wordCache : []);
  const sentenceCache = envelope?.sentencesPayload
    ? await decompressJsonFromString(envelope.sentencesPayload, envelope?.encodings?.sentences || "json")
    : (Array.isArray(envelope?.sentenceCache) ? envelope.sentenceCache : []);
  const reader = envelope?.readerPayload
    ? await decompressJsonFromString(envelope.readerPayload, envelope?.encodings?.reader || "json")
    : (envelope?.reader || { docs: [], blocks: [] });

  return {
    fileId: String(file.id),
    revision: String(file.modifiedTime || ""),
    snapshot: {
      app: "talk.",
      schemaVersion: Number(envelope.schemaVersion) || SYNC_SCHEMA_VERSION,
      meta: envelope.meta || null,
      wordbooks: envelope.wordbooks || { version: 1, books: [] },
      wordCache: Array.isArray(wordCache) ? wordCache : [],
      sentenceCache: Array.isArray(sentenceCache) ? sentenceCache : [],
      reader: reader && typeof reader === "object" ? reader : { docs: [], blocks: [] }
    }
  };
}

export async function gdrivePushSnapshot(cfg, snapshot) {
  const token = String(cfg?.gdriveAccessToken || "").trim();
  if (!token) throw new Error("请先授权 Google Drive");
  const existing = await findGdriveFile(token);
  const encCache = await compressJsonToString(snapshot.wordCache || []);
  const sentencesList = Array.isArray(snapshot.sentenceCache) ? snapshot.sentenceCache : [];
  const encSentences = sentencesList.length ? await compressJsonToString(sentencesList) : null;
  const includeReader = Boolean(snapshot.meta?.includeReader);
  const encReader = includeReader ? await compressJsonToString(snapshot.reader || { docs: [], blocks: [] }) : null;

  const envelope = {
    app: "talk.",
    schemaVersion: SYNC_SCHEMA_VERSION,
    meta: snapshot.meta,
    encodings: {
      cache: encCache.encoding,
      ...(encSentences ? { sentences: encSentences.encoding } : {}),
      ...(encReader ? { reader: encReader.encoding } : {})
    },
    wordbooks: snapshot.wordbooks || { version: 1, books: [] },
    cachePayload: encCache.content,
    ...(encSentences ? { sentencesPayload: encSentences.content } : {}),
    ...(encReader ? { readerPayload: encReader.content } : {})
  };
  const bodyJson = JSON.stringify(envelope);

  if (existing?.id) {
    const res = await fetch(`${GDRIVE_UPLOAD_API}/files/${encodeURIComponent(existing.id)}?uploadType=media`, {
      method: "PATCH",
      headers: { ...gdriveHeaders(token), "Content-Type": "application/json; charset=UTF-8" },
      body: bodyJson
    });
    if (!res.ok) throw new Error(`更新 Google Drive 快照失败（HTTP ${res.status}）`);
    const saved = await res.json();
    return {
      ok: true,
      provider: "gdrive",
      fileId: String(saved?.id || existing.id),
      revision: String(saved?.modifiedTime || new Date().toISOString())
    };
  }

  const boundary = `talk_sync_${Date.now().toString(36)}`;
  const metadata = JSON.stringify({ name: GDRIVE_FILE_NAME, parents: ["appDataFolder"], mimeType: "application/json" });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${bodyJson}\r\n` +
    `--${boundary}--`;
  const res = await fetch(`${GDRIVE_UPLOAD_API}/files?uploadType=multipart`, {
    method: "POST",
    headers: {
      ...gdriveHeaders(token),
      "Content-Type": `multipart/related; boundary=${boundary}`
    },
    body: multipart
  });
  if (!res.ok) throw new Error(`创建 Google Drive 快照失败（HTTP ${res.status}）`);
  const saved = await res.json();
  return {
    ok: true,
    provider: "gdrive",
    fileId: String(saved?.id || ""),
    revision: String(saved?.modifiedTime || new Date().toISOString())
  };
}

/* ============================================================
   Unified Cloud Sync Facade & Guided Setup Helpers
   ============================================================ */

/**
 * Built-in public Google OAuth Client ID for 1-click zero-input Google Drive sign-in.
 * A Client ID is a public app identifier (NOT a secret); each user still signs into
 * their own Google Drive appDataFolder. Paste your Google OAuth Web Client ID here
 * once created to enable 1-tap login across all devices.
 */
export const BUILTIN_GDRIVE_CLIENT_ID = "452409388184-5dd7n8uaqdn3jsrdofsevftp2ihgtq3u.apps.googleusercontent.com";

export const GITHUB_TOKEN_CREATE_URL = "https://github.com/settings/tokens/new?description=talk-cloud-sync&scopes=gist";
export const GDRIVE_ENABLE_API_URL = "https://console.cloud.google.com/apis/library/drive.googleapis.com";
export const GDRIVE_CREDENTIALS_URL = "https://console.cloud.google.com/apis/credentials";

export function isNativeApp() {
  return Boolean(typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.());
}

export function isValidGdriveClientId(value) {
  const clean = String(value || "").trim();
  return Boolean(clean && /\.apps\.googleusercontent\.com$/i.test(clean) && !/\s/.test(clean));
}

export function effectiveGdriveClientId(cfg) {
  const custom = String(cfg?.gdriveClientId || "").trim();
  if (isValidGdriveClientId(custom)) return custom;
  return String(BUILTIN_GDRIVE_CLIENT_ID || custom || "").trim();
}

export function buildLocalSyncBundle({ local, includeReader = true, deviceName = "" } = {}) {
  const plan = computeSyncPlan({
    direction: "push",
    mode: "overwrite",
    local,
    remote: null,
    includeReader,
    deviceName: deviceName || detectDefaultDeviceName()
  });
  return {
    format: "talk.sync-bundle",
    ...plan.nextSnapshot
  };
}

export function parseLocalSyncBundle(rawText) {
  const parsed = JSON.parse(String(rawText || "").trim());
  if (!parsed || typeof parsed !== "object") {
    throw new Error("不是有效的 Talk 合并包文件");
  }
  const hasWordbooks = parsed.wordbooks && Array.isArray(parsed.wordbooks.books);
  const hasCache = Array.isArray(parsed.wordCache);
  const hasSentences = Array.isArray(parsed.sentenceCache);
  if (!hasWordbooks && !hasCache && !hasSentences) {
    throw new Error("文件里没有找到 Talk 词册或缓存数据");
  }
  return {
    app: "talk.",
    schemaVersion: Number(parsed.schemaVersion) || SYNC_SCHEMA_VERSION,
    meta: parsed.meta || {
      exportedAt: new Date().toISOString(),
      deviceName: "合并包文件",
      wordCount: hasWordbooks ? parsed.wordbooks.books.reduce((n, b) => n + (b.items?.length || 0), 0) : 0,
      cacheCount: hasCache ? parsed.wordCache.length : 0,
      sentenceCacheCount: hasSentences ? parsed.sentenceCache.length : 0,
      includeReader: Boolean(parsed.reader?.docs?.length)
    },
    wordbooks: hasWordbooks ? parsed.wordbooks : { version: 1, books: [] },
    wordCache: hasCache ? parsed.wordCache : [],
    sentenceCache: hasSentences ? parsed.sentenceCache : [],
    reader: parsed.reader && typeof parsed.reader === "object"
      ? { docs: Array.isArray(parsed.reader.docs) ? parsed.reader.docs : [], blocks: Array.isArray(parsed.reader.blocks) ? parsed.reader.blocks : [] }
      : { docs: [], blocks: [] }
  };
}

export function currentRedirectUri() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}${window.location.pathname}`;
}

export function detectDefaultDeviceName() {
  if (typeof navigator === "undefined") return "My Device";
  const ua = String(navigator.userAgent || "");
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows PC";
  if (/Linux/i.test(ua)) return "Linux";
  return "My Device";
}

export function isGdriveTokenFresh(cfg, now = Date.now()) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (!norm.gdriveAccessToken.trim()) return false;
  if (!norm.gdriveTokenExpiresAt) return true;
  return now < norm.gdriveTokenExpiresAt - 60_000;
}

export function isTalkCloudSessionFresh(cfg, now = Date.now()) {
  const norm = cfg && typeof cfg === "object" ? cfg : {};
  const tok = String(norm.cloudRunSessionToken || "").trim();
  if (!tok) return false;
  const exp = Number(norm.cloudRunSessionExpiresAt) || 0;
  if (!exp) return true;
  return now < exp - 60_000;
}

export function effectiveCloudRunBearer(cfg, now = Date.now()) {
  const norm = cfg && typeof cfg === "object" ? cfg : {};
  const sess = String(norm.cloudRunSessionToken || "").trim();
  if (sess && isTalkCloudSessionFresh(norm, now)) return sess;
  const idTok = String(norm.cloudRunIdToken || "").trim();
  if (idTok) return idTok;
  return String(norm.cloudRunToken || "").trim();
}

export function hasTalkCloudDriveRefresh(cfg, now = Date.now()) {
  const norm = normalizeCloudSyncConfig(cfg);
  return Boolean(
    norm.cloudRunUrl.trim() &&
    norm.cloudRunHasDriveRefresh &&
    effectiveCloudRunBearer(norm, now).length >= 8
  );
}

export function isCloudSyncConfigured(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (norm.provider === "cloudrun") {
    return Boolean(
      norm.cloudRunUrl.trim() &&
      (effectiveCloudRunBearer(norm).length >= 8 || Boolean(norm.cloudRunSessionToken.trim()))
    );
  }
  return norm.provider === "gdrive"
    ? Boolean(norm.gdriveAccessToken.trim() || norm.gdriveAuthorized || hasTalkCloudDriveRefresh(norm))
    : Boolean(norm.githubToken.trim());
}

/**
 * Computes corner cloud indicator state:
 * - "none": sync never connected (hide corner icon)
 * - "active": green dot — ready / token valid (or Talk Cloud auto-refresh active)
 * - "expired": grey dot — session or Drive token expired; 1-tap renewal
 */
export function cloudSyncBadgeState(cfg, now = Date.now()) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (norm.provider === "cloudrun") {
    if (!norm.cloudRunUrl.trim()) {
      return { visible: false, status: "none", provider: "cloudrun", label: "" };
    }
    if (effectiveCloudRunBearer(norm, now).length < 8) {
      if (norm.cloudRunSessionToken.trim()) {
        return { visible: true, status: "expired", provider: "cloudrun", label: "Talk Cloud 会话已过期 · 点此重登" };
      }
      return { visible: false, status: "none", provider: "cloudrun", label: "" };
    }
    const label = norm.cloudRunGoogleEmail
      ? `云同步在线 · ${norm.cloudRunGoogleEmail}`
      : "云同步在线 · Talk Cloud";
    return { visible: true, status: "active", provider: "cloudrun", label };
  }
  if (norm.provider === "github") {
    if (!norm.githubToken.trim()) return { visible: false, status: "none", provider: "github", label: "" };
    return { visible: true, status: "active", provider: "github", label: "云同步就绪 · GitHub" };
  }
  const hasToken = Boolean(norm.gdriveAccessToken.trim());
  const autoRefresh = hasTalkCloudDriveRefresh(norm, now);
  if (!hasToken && !norm.gdriveAuthorized && !autoRefresh) {
    return { visible: false, status: "none", provider: "gdrive", label: "" };
  }
  if (autoRefresh) {
    return { visible: true, status: "active", provider: "gdrive", label: "云同步在线 · Google Drive（自动续期）" };
  }
  if (hasToken && isGdriveTokenFresh(norm, now)) {
    return { visible: true, status: "active", provider: "gdrive", label: "云同步在线 · Google Drive" };
  }
  return { visible: true, status: "expired", provider: "gdrive", label: "云同步已暂停 · 点此 1 秒续期" };
}

export function defaultCloudRunUrl() {
  if (typeof window === "undefined" || !window.location) return "";
  const { protocol, hostname, origin } = window.location;
  if ((protocol === "https:" || protocol === "http:") && hostname && !/github\.io$/i.test(hostname) && hostname !== "localhost" && hostname !== "127.0.0.1") {
    return origin;
  }
  return "";
}

function cleanCloudRunBaseUrl(raw) {
  const cleaned = String(raw || "").trim().replace(/\/+$/, "");
  if (!cleaned) return "";
  if (!/^https?:\/\//i.test(cleaned)) return "";
  return cleaned;
}

export function normalizeCloudSyncConfig(raw) {
  const base = raw && typeof raw === "object" ? raw : {};
  const rawClientId = String(base.gdriveClientId || "").trim();
  const gdriveClientId = (BUILTIN_GDRIVE_CLIENT_ID && (!isValidGdriveClientId(rawClientId) || rawClientId === BUILTIN_GDRIVE_CLIENT_ID))
    ? ""
    : rawClientId;
  const resolvedCloudUrl = cleanCloudRunBaseUrl(base.cloudRunUrl || defaultCloudRunUrl());
  const provider = base.provider === "gdrive"
    ? "gdrive"
    : base.provider === "cloudrun"
      ? "cloudrun"
      : base.provider === "github"
        ? "github"
        : (defaultCloudRunUrl() ? "cloudrun" : (BUILTIN_GDRIVE_CLIENT_ID ? "gdrive" : "github"));
  return {
    provider,
    githubToken: String(base.githubToken || ""),
    githubGistId: String(base.githubGistId || ""),
    gdriveClientId,
    gdriveAccessToken: String(base.gdriveAccessToken || ""),
    gdriveTokenExpiresAt: Number(base.gdriveTokenExpiresAt) || 0,
    gdriveAuthorized: Boolean(base.gdriveAuthorized || base.gdriveAccessToken || base.cloudRunHasDriveRefresh),
    cloudRunUrl: resolvedCloudUrl,
    cloudRunToken: String(base.cloudRunToken || ""),
    cloudRunIdToken: String(base.cloudRunIdToken || ""),
    cloudRunSessionToken: String(base.cloudRunSessionToken || ""),
    cloudRunSessionExpiresAt: Number(base.cloudRunSessionExpiresAt) || 0,
    cloudRunHasDriveRefresh: Boolean(base.cloudRunHasDriveRefresh),
    cloudRunGoogleEmail: String(base.cloudRunGoogleEmail || ""),
    cloudRunVaultProfileId: String(base.cloudRunVaultProfileId || ""),
    cloudRunEtag: String(base.cloudRunEtag || ""),
    deviceName: String(base.deviceName || "").trim() || detectDefaultDeviceName(),
    includeReader: base.includeReader !== false,
    lastSyncAt: Number(base.lastSyncAt) || 0,
    lastSyncSummary: String(base.lastSyncSummary || "")
  };
}

function cloudRunHeaders(token, extra = {}) {
  return {
    authorization: `Bearer ${String(token || "").trim()}`,
    "content-type": "application/json",
    ...extra
  };
}

export function buildTalkCloudGoogleAuthUrl(cloudRunUrl, { returnTo = "", wantDrive = true } = {}) {
  const base = cleanCloudRunBaseUrl(cloudRunUrl);
  if (!base) throw new Error("请先填写 Talk Cloud 服务地址（https://...）");
  const targetReturn = String(returnTo || currentRedirectUri() || `${base}/`).trim();
  const params = new URLSearchParams({
    drive: wantDrive ? "1" : "0",
    return_to: targetReturn
  });
  return `${base}/api/v1/auth/google/start?${params.toString()}`;
}

export function parseTalkCloudAuthUrl(rawUrl, now = Date.now()) {
  const str = String(rawUrl || "").trim();
  if (!str) return null;
  const hashIdx = str.indexOf("#");
  const fragment = hashIdx >= 0 ? str.slice(hashIdx + 1) : "";
  if (!fragment || (!fragment.includes("talk_session=") && !fragment.includes("talk_auth_error="))) {
    return null;
  }
  const params = new URLSearchParams(fragment);
  const error = String(params.get("talk_auth_error") || "").trim();
  const sessionToken = String(params.get("talk_session") || "").trim();
  if (!error && !sessionToken) return null;
  const expiresAt = Number(params.get("talk_expires_at")) || 0;
  const email = String(params.get("talk_email") || "").trim();
  const hasDriveRefresh = params.get("talk_drive") === "1";
  const cloudRunUrl = cleanCloudRunBaseUrl(params.get("talk_cloud_url") || "");
  const accessToken = String(params.get("talk_access_token") || "").trim();
  const accessExpiresIn = Number(params.get("talk_access_expires_in")) || 3500;
  return {
    sessionToken,
    expiresAt,
    email,
    hasDriveRefresh,
    cloudRunUrl,
    accessToken,
    accessExpiresAt: accessToken ? now + Math.max(60, accessExpiresIn - 60) * 1000 : 0,
    error
  };
}

export function captureTalkCloudSessionFromHash() {
  if (typeof window === "undefined") return null;
  const parsed = parseTalkCloudAuthUrl(window.location.href);
  if (!parsed) return null;
  try {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  } catch (_) { /* no-op */ }
  return parsed;
}

export async function cloudRunCheckOAuthCapabilities(cloudRunUrl) {
  const base = cleanCloudRunBaseUrl(cloudRunUrl);
  if (!base) return { ok: false, oauthCodeFlow: false, sessionTtlDays: 90 };
  try {
    const res = await fetch(`${base}/healthz`, { method: "GET" });
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && data?.ok),
      oauthCodeFlow: Boolean(data?.auth?.oauthCodeFlow),
      sessionTtlDays: Number(data?.auth?.sessionTtlDays) || 90
    };
  } catch (_) {
    return { ok: false, oauthCodeFlow: false, sessionTtlDays: 90 };
  }
}

export async function cloudRunExchangeIdTokenForSession(cfg, idToken) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (!norm.cloudRunUrl) throw new Error("请先填写 Talk Cloud 服务地址（https://...）");
  const tok = String(idToken || "").trim();
  if (!tok) throw new Error("缺少 Google ID Token");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/auth/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken: tok })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok || !data?.sessionToken) {
    throw new Error(data?.error || `创建长期会话失败（HTTP ${res.status}）`);
  }
  return {
    sessionToken: String(data.sessionToken),
    expiresAt: Number(data.expiresAt) || 0,
    email: String(data.email || ""),
    hasDriveRefresh: Boolean(data.hasDriveRefresh)
  };
}

export async function renewGdriveTokenViaTalkCloud(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl || bearer.length < 8) {
    throw new Error("请先连接 Talk Cloud");
  }
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/auth/gdrive-token`, {
    method: "POST",
    headers: cloudRunHeaders(bearer)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok || !data?.accessToken) {
    const err = new Error(data?.error || `Google 云盘自动续期失败（HTTP ${res.status}）`);
    err.code = data?.code || (res.status === 401 ? "reauth_required" : "refresh_failed");
    throw err;
  }
  return {
    accessToken: String(data.accessToken),
    expiresIn: Number(data.expiresIn) || 3500,
    expiresAt: Number(data.expiresAt) || (Date.now() + 3400 * 1000),
    scope: String(data.scope || "")
  };
}

export async function cloudRunLogout(cfg, { revokeAll = false, disconnectDrive = false } = {}) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl || bearer.length < 8) return { ok: true, revokedSessions: 0 };
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/auth/logout`, {
    method: "POST",
    headers: cloudRunHeaders(bearer),
    body: JSON.stringify({ revokeAll, disconnectDrive })
  });
  return res.json().catch(() => ({ ok: res.ok }));
}

export async function requestGoogleIdTokenViaGis(clientId = BUILTIN_GDRIVE_CLIENT_ID) {
  const cid = String(clientId || BUILTIN_GDRIVE_CLIENT_ID || "").trim();
  if (!cid) throw new Error("缺少 Google OAuth Client ID");
  await loadGoogleGis();
  const gisId = window.google?.accounts?.id;
  if (!gisId) throw new Error("Google Identity Services 未能加载");
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(val);
    };
    gisId.initialize({
      client_id: cid,
      callback: (resp) => {
        if (resp?.credential) finish(null, String(resp.credential));
        else finish(new Error("未获取到 Google ID Token"));
      },
      auto_select: false
    });
    gisId.prompt((notification) => {
      if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
        finish(new Error("Google 登录弹窗被浏览器拦截或跳过，请确认已将当前网址加入 Google OAuth 授权来源。"));
      }
    });
    setTimeout(() => finish(new Error("Google 登录超时")), 60_000);
  });
}

export async function cloudRunTestConnection(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl) throw new Error("请先填写 Talk Cloud 服务地址（https://...）");
  if (bearer.length < 8) throw new Error("请先使用 Google 登录或输入 ≥ 8 位空间口令");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/ping`, {
    method: "GET",
    headers: cloudRunHeaders(bearer)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Talk Cloud HTTP ${res.status}`);
  }
  return {
    account: data.email ? `Talk Cloud · ${data.email}` : `Talk Cloud · ${data.backend || "d1"}`,
    email: String(data.email || ""),
    hasDriveRefresh: Boolean(data.hasDriveRefresh),
    sessionExpiresAt: Number(data.sessionExpiresAt) || 0,
    etag: data.etag || "",
    rev: Number(data.rev) || 0,
    remoteMeta: data.updatedAt ? { exportedAt: data.updatedAt, deviceName: "Talk Cloud", wordCount: 0, cacheCount: 0 } : null
  };
}

export async function cloudRunListVaultProfiles(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl || bearer.length < 8) throw new Error("请先连接 Talk Cloud");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/vault/profiles`, {
    method: "GET",
    headers: cloudRunHeaders(bearer)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) throw new Error(data?.error || `读取云端密钥库失败（HTTP ${res.status}）`);
  return Array.isArray(data.profiles) ? data.profiles : [];
}

export async function cloudRunSaveVaultProfile(cfg, profile) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl || bearer.length < 8) throw new Error("请先连接 Talk Cloud");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/vault/profiles`, {
    method: "PUT",
    headers: cloudRunHeaders(bearer),
    body: JSON.stringify(profile)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) throw new Error(data?.error || `保存云端密钥失败（HTTP ${res.status}）`);
  return data.profile;
}

export async function cloudRunDeleteVaultProfile(cfg, id) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl || bearer.length < 8) throw new Error("请先连接 Talk Cloud");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/vault/profiles/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: cloudRunHeaders(bearer)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) throw new Error(data?.error || `删除云端密钥失败（HTTP ${res.status}）`);
  return true;
}

export async function cloudRunPullSnapshot(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl) throw new Error("请先填写 Talk Cloud 服务地址");
  if (bearer.length < 8) throw new Error("请先使用 Google 登录或输入 ≥ 8 位空间口令");
  const extraHeaders = norm.cloudRunEtag ? { "If-None-Match": norm.cloudRunEtag } : {};
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/sync/snapshot`, {
    method: "GET",
    headers: cloudRunHeaders(bearer, extraHeaders)
  });
  if (res.status === 304) {
    return { notModified: true, etag: res.headers.get("etag") || norm.cloudRunEtag, snapshot: null };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Talk Cloud 拉取失败（HTTP ${res.status}）`);
  }
  return {
    notModified: false,
    etag: res.headers.get("etag") || data.etag || "",
    rev: Number(data.rev) || 0,
    snapshot: data.snapshot || null
  };
}

export async function cloudRunPushSnapshot(cfg, snapshot) {
  const norm = normalizeCloudSyncConfig(cfg);
  const bearer = effectiveCloudRunBearer(norm);
  if (!norm.cloudRunUrl) throw new Error("请先填写 Talk Cloud 服务地址");
  if (bearer.length < 8) throw new Error("请先使用 Google 登录或输入 ≥ 8 位空间口令");
  const res = await fetch(`${norm.cloudRunUrl}/api/v1/sync/snapshot`, {
    method: "PUT",
    headers: cloudRunHeaders(bearer),
    body: JSON.stringify({
      deviceName: norm.deviceName,
      snapshot
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Talk Cloud 推送失败（HTTP ${res.status}）`);
  }
  return {
    etag: res.headers.get("etag") || data.etag || "",
    rev: Number(data.rev) || 0,
    updatedAt: Number(data.updatedAt) || Date.now()
  };
}

export async function testCloudConnection(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (norm.provider === "cloudrun") return cloudRunTestConnection(norm);
  return norm.provider === "gdrive" ? gdriveTestConnection(norm) : githubTestConnection(norm);
}

export async function pullCloudSnapshot(cfg) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (norm.provider === "cloudrun") return cloudRunPullSnapshot(norm);
  return norm.provider === "gdrive" ? gdrivePullSnapshot(norm) : githubPullSnapshot(norm);
}

export async function pushCloudSnapshot(cfg, snapshot) {
  const norm = normalizeCloudSyncConfig(cfg);
  if (norm.provider === "cloudrun") return cloudRunPushSnapshot(norm, snapshot);
  return norm.provider === "gdrive" ? gdrivePushSnapshot(norm, snapshot) : githubPushSnapshot(norm, snapshot);
}
