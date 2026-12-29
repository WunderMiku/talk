export const SYNC_SCHEMA_VERSION = 1;
export const DEFAULT_BOOK_ID = "dense-stacks";
export const DEFAULT_BOOK_NAME = "密集书库";
export const SENTENCE_BOOK_ID = "sentence-vault";
export const SENTENCE_BOOK_NAME = "句本";

const DETAIL_RANK: Record<string, number> = { fast: 1, standard: 2, deep: 3 };

export interface SyncWordbookItem {
  term: string;
  addedAt?: number;
  updatedAt?: number;
  [k: string]: unknown;
}

export interface SyncWordbook {
  id: string;
  name: string;
  system?: boolean;
  taxonomy?: boolean;
  items: SyncWordbookItem[];
  [k: string]: unknown;
}

export interface SyncWordbookStore {
  version: number;
  books: SyncWordbook[];
  deletedTerms?: Record<string, number>;
  [k: string]: unknown;
}

export interface SyncCacheRecord {
  key: string;
  at?: number;
  detail?: string;
  schema?: number;
  data?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface SyncReaderData {
  docs?: Array<Record<string, unknown>>;
  deletedDocs?: Record<string, number>;
  [k: string]: unknown;
}

export interface SyncSnapshot {
  version: number;
  updatedAt?: number;
  deviceName?: string;
  wordbooks?: SyncWordbookStore;
  wordCache?: SyncCacheRecord[];
  sentenceCache?: SyncCacheRecord[];
  reader?: SyncReaderData;
  [k: string]: unknown;
}

export interface MergeStats {
  totalWords: number;
  wordsAdded: number;
  wordsRemoved: number;
  reclassified: number;
  cacheMerged: number;
  cacheUpgraded: number;
  sentencesMerged: number;
  docsMerged: number;
}

function normTermKey(raw: unknown): string {
  let s = String(raw || "").trim();
  if (s.startsWith("word:")) s = s.slice(5).trim();
  else if (s.startsWith("chunk:")) s = s.slice(6).replace(/-/g, " ").trim();
  return s.replace(/\s+/g, " ").toLowerCase();
}

function detailScore(detail: unknown): number {
  return DETAIL_RANK[String(detail || "standard").toLowerCase()] || 2;
}

function dataRichness(data: Record<string, unknown> | undefined): number {
  if (!data || typeof data !== "object") return 0;
  let score = 0;
  if (Array.isArray(data.posGroups)) score += data.posGroups.length * 3;
  if (Array.isArray(data.senses)) score += data.senses.length * 2;
  if (Array.isArray(data.examples)) score += data.examples.length * 2;
  if (data.examplesByTheme && typeof data.examplesByTheme === "object") {
    score += Object.keys(data.examplesByTheme as Record<string, unknown>).length * 2;
  }
  const origin = data.origin as Record<string, unknown> | undefined;
  if (origin && (origin.story || origin.storyEn)) score += 4;
  if (data.memory || data.memoryEn) score += 2;
  if (data.noteEn) score += 1;
  if (Array.isArray(data.collocations) && data.collocations.length) score += 2;
  if (Array.isArray(data.family) && data.family.length) score += 2;
  return score;
}

function isShelfSpecialized(bookId: string): boolean {
  return bookId !== DEFAULT_BOOK_ID && bookId !== SENTENCE_BOOK_ID;
}

export function computeWeakEtag(payload: unknown): string {
  const str = JSON.stringify(payload) ?? "";
  // Allocation-free multi-lane 32-bit mixing hash (fast on large snapshots within Workers CPU limits).
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  let h3 = 0x85ebca6b;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x27d4eb2d);
    h3 = Math.imul(h3 ^ (ch << 5 | ch >>> 11), 0x165667b1);
  }
  const mix = (x: number) => {
    x ^= x >>> 16;
    x = Math.imul(x, 0x7feb352d);
    x ^= x >>> 15;
    x = Math.imul(x, 0x846ca68b);
    x ^= x >>> 16;
    return (x >>> 0).toString(16).padStart(8, "0");
  };
  const hex = `${mix(h1)}${mix(h2)}${mix(h3 ^ str.length)}`.slice(0, 20);
  return `W/"${hex}"`;
}

export function mergeWordbooks(
  localRaw: SyncWordbookStore | undefined,
  remoteRaw: SyncWordbookStore | undefined
): { store: SyncWordbookStore; wordsAdded: number; wordsRemoved: number; reclassified: number; totalWords: number } {
  const localBooks = Array.isArray(localRaw?.books) ? localRaw.books : [];
  const remoteBooks = Array.isArray(remoteRaw?.books) ? remoteRaw.books : [];

  const deletedTerms: Record<string, number> = {};
  for (const src of [localRaw?.deletedTerms, remoteRaw?.deletedTerms]) {
    if (!src || typeof src !== "object") continue;
    for (const [k, v] of Object.entries(src)) {
      const key = normTermKey(k);
      const ts = Number(v) || 0;
      if (key && ts > (deletedTerms[key] || 0)) deletedTerms[key] = ts;
    }
  }

  const bookMeta = new Map<string, SyncWordbook>();
  const registerBook = (b: SyncWordbook) => {
    if (!b?.id) return;
    if (!bookMeta.has(b.id)) {
      bookMeta.set(b.id, { ...b, items: [] });
    }
  };
  for (const b of localBooks) registerBook(b);
  for (const b of remoteBooks) registerBook(b);
  if (!bookMeta.has(DEFAULT_BOOK_ID)) {
    bookMeta.set(DEFAULT_BOOK_ID, { id: DEFAULT_BOOK_ID, name: DEFAULT_BOOK_NAME, system: true, items: [] });
  }

  type Placement = { bookId: string; item: SyncWordbookItem; updatedAt: number; fromLocal: boolean };
  const placements = new Map<string, Placement>();
  const localPlacement = new Map<string, string>();
  let wordsAdded = 0;
  let wordsRemoved = 0;
  let reclassified = 0;

  for (const b of localBooks) {
    for (const item of Array.isArray(b.items) ? b.items : []) {
      const key = normTermKey(item.term);
      if (!key) continue;
      const updatedAt = Number(item.updatedAt || item.addedAt || 0);
      localPlacement.set(key, b.id);
      const cur = placements.get(key);
      if (
        !cur ||
        (isShelfSpecialized(b.id) && !isShelfSpecialized(cur.bookId)) ||
        (isShelfSpecialized(b.id) === isShelfSpecialized(cur.bookId) && updatedAt > cur.updatedAt)
      ) {
        placements.set(key, { bookId: b.id, item: { ...item }, updatedAt, fromLocal: true });
      }
    }
  }

  for (const b of remoteBooks) {
    for (const item of Array.isArray(b.items) ? b.items : []) {
      const key = normTermKey(item.term);
      if (!key) continue;
      const updatedAt = Number(item.updatedAt || item.addedAt || 0);
      const cur = placements.get(key);
      if (!cur) {
        placements.set(key, { bookId: b.id, item: { ...item }, updatedAt, fromLocal: false });
        wordsAdded += 1;
        continue;
      }
      const curSpec = isShelfSpecialized(cur.bookId);
      const nextSpec = isShelfSpecialized(b.id);
      if ((nextSpec && !curSpec) || (nextSpec === curSpec && updatedAt > cur.updatedAt)) {
        if (cur.bookId !== b.id) reclassified += 1;
        placements.set(key, { bookId: b.id, item: { ...cur.item, ...item }, updatedAt, fromLocal: false });
      }
    }
  }

  for (const [key, p] of placements.entries()) {
    const tombstoneAt = deletedTerms[key] || 0;
    if (tombstoneAt > 0 && tombstoneAt >= p.updatedAt) {
      if (localPlacement.has(key)) wordsRemoved += 1;
      placements.delete(key);
      continue;
    }
    const target = bookMeta.get(p.bookId) || bookMeta.get(DEFAULT_BOOK_ID)!;
    target.items.push(p.item);
  }

  return {
    store: {
      version: SYNC_SCHEMA_VERSION,
      books: Array.from(bookMeta.values()),
      deletedTerms
    },
    wordsAdded,
    wordsRemoved,
    reclassified,
    totalWords: placements.size
  };
}

function mergeExamplesByTheme(
  aRaw: unknown,
  bRaw: unknown
): Record<string, unknown[]> | undefined {
  const a = aRaw && typeof aRaw === "object" ? (aRaw as Record<string, unknown>) : null;
  const b = bRaw && typeof bRaw === "object" ? (bRaw as Record<string, unknown>) : null;
  if (!a && !b) return undefined;
  const out: Record<string, unknown[]> = {};
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) {
      if (Array.isArray(v) && v.length && !out[k]) out[k] = v;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function mergeCacheRecordList(
  localList: SyncCacheRecord[] = [],
  remoteList: SyncCacheRecord[] = []
): { records: SyncCacheRecord[]; upgraded: number } {
  const map = new Map<string, SyncCacheRecord>();
  let upgraded = 0;

  for (const rec of localList) {
    if (rec?.key) map.set(rec.key, { ...rec });
  }

  for (const remote of remoteList) {
    if (!remote?.key) continue;
    const local = map.get(remote.key);
    if (!local) {
      map.set(remote.key, { ...remote });
      upgraded += 1;
      continue;
    }
    const lSchema = Number(local.schema) || 0;
    const rSchema = Number(remote.schema) || 0;
    const lDetail = detailScore(local.detail);
    const rDetail = detailScore(remote.detail);
    const lRich = dataRichness(local.data);
    const rRich = dataRichness(remote.data);
    const lAt = Number(local.at) || 0;
    const rAt = Number(remote.at) || 0;

    const remoteWins =
      rSchema > lSchema ||
      (rSchema === lSchema && rDetail > lDetail) ||
      (rSchema === lSchema && rDetail === lDetail && rRich > lRich) ||
      (rSchema === lSchema && rDetail === lDetail && rRich === lRich && rAt > lAt);

    const winner = remoteWins ? remote : local;
    const loser = remoteWins ? local : remote;
    if (remoteWins) upgraded += 1;

    const mergedExamplesByTheme = mergeExamplesByTheme(
      winner.data?.examplesByTheme,
      loser.data?.examplesByTheme
    );
    const mergedData = {
      ...(loser.data && typeof loser.data === "object" ? loser.data : {}),
      ...(winner.data && typeof winner.data === "object" ? winner.data : {})
    };
    if (mergedExamplesByTheme) {
      mergedData.examplesByTheme = mergedExamplesByTheme;
    }
    map.set(remote.key, {
      ...loser,
      ...winner,
      at: Math.max(lAt, rAt),
      data: mergedData
    });
  }

  return { records: Array.from(map.values()), upgraded };
}

function mergeHighlightLists(
  aRaw: unknown,
  bRaw: unknown
): Array<Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const list of [aRaw, bRaw]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const id = String(obj.id || "").trim();
      if (!id) continue;
      const prev = map.get(id);
      if (!prev) {
        map.set(id, { ...obj });
      } else {
        const pDel = Boolean(prev.deleted);
        const cDel = Boolean(obj.deleted);
        const pAt = Number(prev.updatedAt || prev.createdAt || 0);
        const cAt = Number(obj.updatedAt || obj.createdAt || 0);
        if ((cDel && !pDel && cAt >= pAt) || (!pDel && !cDel && cAt > pAt) || (cDel && pDel && cAt > pAt)) {
          map.set(id, { ...prev, ...obj });
        }
      }
    }
  }
  return Array.from(map.values());
}

export function mergeReaderData(
  localRaw: SyncReaderData | undefined,
  remoteRaw: SyncReaderData | undefined
): { reader: SyncReaderData; docsMerged: number } {
  const deletedDocs: Record<string, number> = {};
  for (const src of [localRaw?.deletedDocs, remoteRaw?.deletedDocs]) {
    if (!src || typeof src !== "object") continue;
    for (const [k, v] of Object.entries(src)) {
      const ts = Number(v) || 0;
      if (k && ts > (deletedDocs[k] || 0)) deletedDocs[k] = ts;
    }
  }

  const docMap = new Map<string, Record<string, unknown>>();
  for (const src of [localRaw?.docs, remoteRaw?.docs]) {
    if (!Array.isArray(src)) continue;
    for (const doc of src) {
      const id = String(doc?.id || doc?.docHash || "").trim();
      if (!id) continue;
      const prev = docMap.get(id);
      if (!prev) {
        docMap.set(id, { ...doc });
        continue;
      }
      const pAt = Number(prev.updatedAt || prev.lastReadAt || 0);
      const cAt = Number(doc.updatedAt || doc.lastReadAt || 0);
      const winner = cAt >= pAt ? doc : prev;
      const loser = cAt >= pAt ? prev : doc;
      const mergedHighlights = mergeHighlightLists(prev.highlights, doc.highlights);
      docMap.set(id, {
        ...loser,
        ...winner,
        highlights: mergedHighlights,
        updatedAt: Math.max(pAt, cAt)
      });
    }
  }

  const docs: Array<Record<string, unknown>> = [];
  for (const [id, doc] of docMap.entries()) {
    const delAt = deletedDocs[id] || 0;
    const updAt = Number(doc.updatedAt || doc.lastReadAt || 0);
    if (delAt > 0 && delAt >= updAt) continue;
    docs.push(doc);
  }

  return {
    reader: { docs, deletedDocs },
    docsMerged: docs.length
  };
}

export function mergeSnapshots(
  existing: SyncSnapshot | null,
  incoming: SyncSnapshot,
  deviceName = ""
): { snapshot: SyncSnapshot; stats: MergeStats; etag: string } {
  const wb = mergeWordbooks(existing?.wordbooks, incoming.wordbooks);
  const wc = mergeCacheRecordList(
    Array.isArray(existing?.wordCache) ? existing.wordCache : [],
    Array.isArray(incoming.wordCache) ? incoming.wordCache : []
  );
  const sc = mergeCacheRecordList(
    Array.isArray(existing?.sentenceCache) ? existing.sentenceCache : [],
    Array.isArray(incoming.sentenceCache) ? incoming.sentenceCache : []
  );
  const rd = mergeReaderData(existing?.reader, incoming.reader);

  const snapshot: SyncSnapshot = {
    version: SYNC_SCHEMA_VERSION,
    updatedAt: Date.now(),
    deviceName: deviceName || incoming.deviceName || existing?.deviceName || "talk-client",
    wordbooks: wb.store,
    wordCache: wc.records,
    sentenceCache: sc.records,
    reader: rd.reader
  };

  const stats: MergeStats = {
    totalWords: wb.totalWords,
    wordsAdded: wb.wordsAdded,
    wordsRemoved: wb.wordsRemoved,
    reclassified: wb.reclassified,
    cacheMerged: wc.records.length,
    cacheUpgraded: wc.upgraded,
    sentencesMerged: sc.records.length,
    docsMerged: rd.docsMerged
  };

  return { snapshot, stats, etag: computeWeakEtag(snapshot) };
}
