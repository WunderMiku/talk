/* ============================================================
   talk. — Wordbooks (分册词汇书库) Engine
   Completely decoupled from IndexedDB wordCache (supports both
   cached and uncached terms). Guarantees lossless AI sorting
   with before/after database counts.
   ============================================================ */
(function () {
  "use strict";

  const STORAGE_KEY = "talk.wordbooks.v1";
  const DEFAULT_BOOK_ID = "dense-stacks";
  const DEFAULT_BOOK_NAME = "密集书库";
  const SENTENCE_BOOK_ID = "sentence-vault";
  const SENTENCE_BOOK_NAME = "句本";

  function isSentenceTerm(raw) {
    return /^sentence:/i.test(String(raw || "").trim());
  }

  /**
   * Literature-grounded canonical semantic taxonomy (13 fixed domains + dense-stacks inbox).
   * Synthesized from:
   *   - USAS (UCREL Semantic Analysis System, Lancaster University / Longman Lexicon, McArthur 1981)
   *   - CEFR Core Inventory / British Council–EAQUALS Thematic Domains (North et al. 2010)
   *   - Academic Word List (Coxhead 2000) for abstract reasoning & discourse vocabulary
   * Stable canonical IDs guarantee deterministic classification and cross-language cloud sync.
   */
  const CANONICAL_TAXONOMY = [
    { id: "tax:discourse", name: "论证与思辨", en: "Reasoning & Discourse", usas: "A/Q · AWL", aliases: ["学术论证", "论证与逻辑", "思辨", "academic", "discourse", "reasoning", "reasoning & discourse"] },
    { id: "tax:mind-emotion", name: "心智与情绪", en: "Mind & Emotion", usas: "X/E", aliases: ["心理与情绪", "情绪心理", "mind", "emotion", "psychology", "mind & emotion"] },
    { id: "tax:society-law", name: "社会与法治", en: "Society, Politics & Law", usas: "G/S", aliases: ["社会政治", "政治法律", "社会与法律", "society", "politics", "law", "society, politics & law"] },
    { id: "tax:econ-work", name: "商业与职场", en: "Business, Economy & Work", usas: "I", aliases: ["商业与经济", "经济职场", "金融商业", "business", "economy", "work", "business, economy & work"] },
    { id: "tax:sci-tech", name: "科技与系统", en: "Science, Tech & Systems", usas: "Y/O", aliases: ["科技与产品", "科学技术", "科技工程", "science", "tech", "technology", "science, tech & systems"] },
    { id: "tax:nature-env", name: "自然与生态", en: "Nature, Environment & Space", usas: "W/L", aliases: ["自然生态", "环境地理", "nature", "environment", "nature, environment & space"] },
    { id: "tax:body-health", name: "身体与健康", en: "Body, Health & Medicine", usas: "B", aliases: ["健康医疗", "身体医疗", "body", "health", "medicine", "body, health & medicine"] },
    { id: "tax:arts-culture", name: "文学与审美", en: "Arts, Literature & Aesthetics", usas: "K/C", aliases: ["文学艺术", "文化审美", "arts", "literature", "culture", "arts, literature & aesthetics"] },
    { id: "tax:media-comm", name: "语言与表达", en: "Language, Media & Expression", usas: "Q", aliases: ["语言沟通", "媒体传播", "language", "media", "communication", "language, media & expression"] },
    { id: "tax:people-rel", name: "人际与品格", en: "People, Character & Relations", usas: "S", aliases: ["人际关系", "人物性格", "people", "character", "relations", "people, character & relations"] },
    { id: "tax:daily-life", name: "日常与出行", en: "Everyday Life & Travel", usas: "F/H/M", aliases: ["日常生活", "日常表达", "生活出行", "daily life", "travel", "everyday", "everyday life & travel"] },
    { id: "tax:time-change", name: "时间与变化", en: "Time, Motion & Change", usas: "T/M/N", aliases: ["时间变化", "运动变化", "time", "motion", "change", "time, motion & change"] },
    { id: "tax:idiom-style", name: "习语与搭配", en: "Idioms, Collocations & Spoken", usas: "Phrasal/Idiom", aliases: ["地道口语", "习语搭配", "固定搭配", "idioms", "collocations", "phrasal", "idioms, collocations & spoken"] }
  ];

  const TAXONOMY_BY_ID = new Map(CANONICAL_TAXONOMY.map((t) => [t.id, t]));
  const TAXONOMY_LOOKUP = new Map();
  for (const tax of CANONICAL_TAXONOMY) {
    TAXONOMY_LOOKUP.set(tax.id.toLowerCase(), tax);
    TAXONOMY_LOOKUP.set(tax.name.toLowerCase(), tax);
    TAXONOMY_LOOKUP.set(tax.en.toLowerCase(), tax);
    for (const alias of tax.aliases) TAXONOMY_LOOKUP.set(alias.toLowerCase(), tax);
  }

  function resolveCanonicalBook(raw) {
    const clean = String(raw || "").trim().toLowerCase();
    if (!clean) return null;
    return TAXONOMY_LOOKUP.get(clean) || null;
  }

  function displayBookName(book) {
    if (!book) return "";
    const isEn = typeof window !== "undefined" && Boolean(window.TALK_I18N?.isEnglish);
    if (book.id === DEFAULT_BOOK_ID) return isEn ? "Core Wordbook" : DEFAULT_BOOK_NAME;
    if (book.id === SENTENCE_BOOK_ID) return isEn ? "Sentences" : SENTENCE_BOOK_NAME;
    const tax = TAXONOMY_BY_ID.get(book.id) || resolveCanonicalBook(book.name);
    if (tax) return isEn ? tax.en : tax.name;
    return book.name;
  }

  function cleanTerm(raw) {
    let s = String(raw || "").trim();
    if (!s) return "";
    if (/^word:/i.test(s)) s = s.slice(5).trim();
    else if (/^chunk:/i.test(s)) {
      s = s.slice(6).trim();
      try { s = decodeURIComponent(s); } catch (_) { /* keep raw */ }
      if (s.includes("+")) s = s.replace(/\+/g, " ");
    }
    return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  }

  function normKey(raw) {
    const cleaned = cleanTerm(raw);
    if (!cleaned) return "";
    if (/^sentence:/i.test(cleaned)) {
      return `sentence:${cleaned.slice(9).trim().replace(/\s+/g, " ").toLowerCase()}`;
    }
    return cleaned
      .toLowerCase()
      .replace(/^["']+|["']+$/g, "")
      .replace(/[.,!?;:]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function slugId(name) {
    const base = String(name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    return `${base || "book"}-${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
  }

  function defaultStore() {
    return {
      version: 1,
      books: [
        {
          id: DEFAULT_BOOK_ID,
          name: DEFAULT_BOOK_NAME,
          system: true,
          createdAt: Date.now(),
          items: []
        }
      ]
    };
  }

  const WB_DB_NAME = "talk.wordbooks.v1";
  const WB_DB_STORE = "store";
  const WB_RECORD_ID = "main";

  let memoryStore = null;
  let wbDb = null;
  let idbReady = false;
  let wbWriteChain = Promise.resolve();

  function openRawWbDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(WB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WB_DB_STORE)) {
          db.createObjectStore(WB_DB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function rawWbGet(db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(WB_DB_STORE, "readonly");
      const req = tx.objectStore(WB_DB_STORE).get(WB_RECORD_ID);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  function rawWbPut(db, record) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(WB_DB_STORE, "readwrite");
      tx.objectStore(WB_DB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function normalizeStoreShape(parsed, legacySaved = []) {
    if (!parsed || !Array.isArray(parsed.books)) {
      parsed = defaultStore();
      // Migrate legacy flat saved list into 密集书库 without losing anything
      const seen = new Set();
      if (Array.isArray(legacySaved)) {
        for (const raw of legacySaved) {
          const term = cleanTerm(raw);
          const key = normKey(term);
          if (!term || seen.has(key)) continue;
          seen.add(key);
          parsed.books[0].items.push({ term, addedAt: Date.now() });
        }
      }
    }
    // Ensure 密集书库 always exists and sits first
    let dense = parsed.books.find((b) => b.id === DEFAULT_BOOK_ID);
    if (!dense) {
      dense = { id: DEFAULT_BOOK_ID, name: DEFAULT_BOOK_NAME, system: true, createdAt: Date.now(), items: [] };
      parsed.books.unshift(dense);
    } else {
      dense.system = true;
      if (!dense.name) dense.name = DEFAULT_BOOK_NAME;
    }
    parsed.books.forEach((b) => {
      if (!Array.isArray(b.items)) b.items = [];
    });
    // Separate sentence: entries into the dedicated sentence-vault so 密集书库 & wordbooks stay pure vocabulary.
    let sentenceBook = parsed.books.find((b) => b.id === SENTENCE_BOOK_ID) || null;
    const ensureSentenceBook = () => {
      if (!sentenceBook) {
        sentenceBook = {
          id: SENTENCE_BOOK_ID,
          name: SENTENCE_BOOK_NAME,
          system: true,
          kind: "sentences",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          items: []
        };
        parsed.books.push(sentenceBook);
      } else {
        sentenceBook.system = true;
        sentenceBook.kind = "sentences";
        if (!sentenceBook.name) sentenceBook.name = SENTENCE_BOOK_NAME;
      }
      return sentenceBook;
    };
    const seenSentences = new Set((sentenceBook?.items || []).map((it) => normKey(it?.term)).filter(Boolean));
    for (const book of parsed.books) {
      if (book.id === SENTENCE_BOOK_ID) continue;
      if (!book.items.some((it) => isSentenceTerm(it?.term))) continue;
      const kept = [];
      for (const item of book.items) {
        if (isSentenceTerm(item?.term)) {
          const sk = normKey(item.term);
          if (sk && !seenSentences.has(sk)) {
            ensureSentenceBook().items.push(item);
            seenSentences.add(sk);
          }
        } else {
          kept.push(item);
        }
      }
      book.items = kept;
    }
    if (sentenceBook) {
      // Rescue any stray non-sentence item mistakenly placed inside sentence-vault back into dense-stacks.
      const denseKeys = new Set(dense.items.map((it) => normKey(it?.term)).filter(Boolean));
      const keptSentences = [];
      for (const item of sentenceBook.items) {
        if (!isSentenceTerm(item?.term)) {
          const wk = normKey(item?.term);
          if (wk && !denseKeys.has(wk)) {
            dense.items.unshift(item);
            denseKeys.add(wk);
          }
        } else {
          keptSentences.push(item);
        }
      }
      sentenceBook.items = keptSentences;
    }
    return parsed;
  }

  // Merge any books/terms from a legacy localStorage copy into the primary IDB store without losing anything.
  function mergeStoresLossless(primary, extra) {
    if (!extra || !Array.isArray(extra.books)) return primary;
    const seen = new Set();
    primary.books.forEach((b) => {
      (b.items || []).forEach((it) => {
        const k = normKey(it?.term);
        if (k) seen.add(k);
      });
    });
    for (const srcBook of extra.books) {
      if (!srcBook || !Array.isArray(srcBook.items) || !srcBook.items.length) continue;
      let dstBook = primary.books.find((b) => b.id === srcBook.id)
        || primary.books.find((b) => b.name === srcBook.name);
      if (!dstBook) {
        dstBook = {
          id: srcBook.id || slugId(srcBook.name),
          name: srcBook.name || DEFAULT_BOOK_NAME,
          system: srcBook.id === DEFAULT_BOOK_ID,
          createdAt: srcBook.createdAt || Date.now(),
          items: []
        };
        primary.books.push(dstBook);
      }
      for (const it of srcBook.items) {
        const term = cleanTerm(it?.term);
        const k = normKey(term);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        dstBook.items.push({ term, addedAt: Number(it?.addedAt) || Date.now() });
      }
    }
    return primary;
  }

  function readLocalStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.books)) return parsed;
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  let termBookIndex = null;

  function invalidateTermIndex() {
    termBookIndex = null;
  }

  function getTermBookIndex() {
    if (termBookIndex) return termBookIndex;
    const map = new Map();
    const store = loadStore();
    for (const book of store.books) {
      for (const it of book.items) {
        const k = normKey(it.term);
        if (k && !map.has(k)) map.set(k, book);
      }
    }
    termBookIndex = map;
    return map;
  }

  function loadStore(legacySaved = []) {
    if (memoryStore) return memoryStore;
    const rawLocal = readLocalStore();
    const hadLocal = Boolean(rawLocal);
    const parsed = normalizeStoreShape(rawLocal, legacySaved);
    memoryStore = parsed;
    invalidateTermIndex();
    if (!hadLocal) saveStore(parsed);
    return memoryStore;
  }

  async function initStore(legacySaved = []) {
    if (idbReady) return memoryStore || loadStore(legacySaved);
    if (typeof indexedDB === "undefined") {
      return loadStore(legacySaved);
    }
    try {
      let existingRow = null;
      if (window.idb?.openDB) {
        wbDb = await window.idb.openDB(WB_DB_NAME, 1, {
          upgrade(db) {
            if (!db.objectStoreNames.contains(WB_DB_STORE)) {
              db.createObjectStore(WB_DB_STORE, { keyPath: "id" });
            }
          }
        });
        existingRow = await wbDb.get(WB_DB_STORE, WB_RECORD_ID);
      } else {
        const rawDb = await openRawWbDb();
        wbDb = {
          __raw: rawDb,
          put: (_store, record) => rawWbPut(rawDb, record)
        };
        existingRow = await rawWbGet(rawDb);
      }

      const idbStore = existingRow?.data && Array.isArray(existingRow.data.books) ? existingRow.data : null;
      const localStore = readLocalStore();
      let merged;
      if (idbStore) {
        merged = normalizeStoreShape(idbStore, []);
        if (localStore) mergeStoresLossless(merged, localStore);
      } else if (localStore) {
        merged = normalizeStoreShape(localStore, []);
      } else if (memoryStore) {
        merged = normalizeStoreShape(memoryStore, []);
      } else {
        merged = normalizeStoreShape(null, []);
      }
      if (Array.isArray(legacySaved) && legacySaved.length) {
        mergeStoresLossless(merged, normalizeStoreShape(null, legacySaved));
      }

      memoryStore = merged;
      invalidateTermIndex();
      await wbDb.put(WB_DB_STORE, { id: WB_RECORD_ID, data: merged, updatedAt: Date.now() });
      idbReady = true;
      // Clear legacy localStorage copy only after IndexedDB commit succeeded.
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* ignore */ }
      return memoryStore;
    } catch (error) {
      console.warn("IndexedDB wordbooks store unavailable; using localStorage fallback.", error);
      wbDb = null;
      idbReady = false;
      return loadStore(legacySaved);
    }
  }

  const STORAGE_LIMIT = 4600000;

  function usage() {
    try {
      if (memoryStore) return JSON.stringify(memoryStore).length;
      return (localStorage.getItem(STORAGE_KEY) || "").length;
    } catch (_) {
      return 0;
    }
  }

  // IndexedDB has hundreds of MB to GB available; only enforce the ~4.6M UTF-16
  // guard when running on the localStorage fallback.
  function wouldFit(extraChars = 0) {
    if (idbReady) return true;
    return usage() + Math.ceil(Math.max(0, Number(extraChars) || 0) * 1.3) + 1024 < STORAGE_LIMIT;
  }

  function backend() {
    return idbReady ? "IndexedDB" : "localStorage";
  }

  function reportStorageError() {
    try {
      window.dispatchEvent(new CustomEvent("talk:wordbook-storage-error", { detail: { usage: usage(), limit: STORAGE_LIMIT } }));
    } catch (_) { /* no-op */ }
  }

  function saveStore(store = memoryStore) {
    if (!store) return false;
    memoryStore = store;
    invalidateTermIndex();
    if (idbReady && wbDb) {
      const snapshot = store;
      wbWriteChain = wbWriteChain
        .catch(() => {})
        .then(() => wbDb.put(WB_DB_STORE, { id: WB_RECORD_ID, data: snapshot, updatedAt: Date.now() }))
        .catch(() => {
          reportStorageError();
        });
      return true;
    }
    let payload = "";
    try {
      payload = JSON.stringify(store);
    } catch (_) {
      reportStorageError();
      return false;
    }
    if (payload.length >= STORAGE_LIMIT) {
      reportStorageError();
      return false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, payload);
      return true;
    } catch (_) {
      reportStorageError();
      return false;
    }
  }

  function flush() {
    return wbWriteChain.catch(() => {});
  }

  function resetMemoryCache() {
    memoryStore = null;
  }

  function stats() {
    const store = loadStore();
    const uniqueWords = new Set();
    const uniqueSentences = new Set();
    let totalEntries = 0;
    const wordBooks = [];
    const perBook = [];
    for (const b of store.books) {
      if (b.id === SENTENCE_BOOK_ID) {
        b.items.forEach((it) => {
          const k = normKey(it.term);
          if (k) uniqueSentences.add(k);
        });
        continue;
      }
      wordBooks.push(b);
      totalEntries += b.items.length;
      b.items.forEach((it) => {
        const k = normKey(it.term);
        if (k) uniqueWords.add(k);
      });
      perBook.push({ id: b.id, name: b.name, count: b.items.length });
    }
    return {
      bookCount: wordBooks.length,
      totalEntries,
      uniqueWords: uniqueWords.size,
      sentenceCount: uniqueSentences.size,
      totalSaved: uniqueWords.size + uniqueSentences.size,
      perBook
    };
  }

  function listBooks() {
    return loadStore().books.filter((b) => b.id !== SENTENCE_BOOK_ID);
  }

  function listAllBooks() {
    return loadStore().books;
  }

  function getSentenceBook({ create = false } = {}) {
    const store = loadStore();
    let book = store.books.find((b) => b.id === SENTENCE_BOOK_ID) || null;
    if (!book && create) {
      book = {
        id: SENTENCE_BOOK_ID,
        name: SENTENCE_BOOK_NAME,
        system: true,
        kind: "sentences",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        items: []
      };
      store.books.push(book);
      saveStore(store);
    }
    return book;
  }

  function listSentences() {
    return getSentenceBook()?.items || [];
  }

  function getBook(id) {
    return loadStore().books.find((b) => b.id === id) || null;
  }

  function allTermsFlat() {
    const seen = new Set();
    const out = [];
    for (const book of loadStore().books) {
      for (const item of book.items) {
        const key = normKey(item.term);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item.term);
      }
    }
    return out;
  }

  function findBookOf(term) {
    const key = normKey(term);
    if (!key) return null;
    return getTermBookIndex().get(key) || null;
  }

  function hasTerm(term) {
    return Boolean(findBookOf(term));
  }

  function createBook(name, options = {}) {
    const clean = String(name || "").trim().slice(0, 36);
    if (!clean) return null;
    const store = loadStore();
    const fixedId = String(options?.id || "").trim();
    const existing = (fixedId && store.books.find((b) => b.id === fixedId))
      || store.books.find((b) => b.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const book = {
      id: fixedId || slugId(clean),
      name: clean,
      system: false,
      taxonomy: Boolean(options?.taxonomy || TAXONOMY_BY_ID.has(fixedId)),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      items: []
    };
    store.books.push(book);
    saveStore(store);
    return book;
  }

  function renameBook(id, newName) {
    const clean = String(newName || "").trim().slice(0, 24);
    if (!clean || id === DEFAULT_BOOK_ID || id === SENTENCE_BOOK_ID) return false;
    const book = getBook(id);
    if (!book) return false;
    book.name = clean;
    saveStore();
    return true;
  }

  function deleteBook(id, { rescueToDense = true } = {}) {
    if (id === DEFAULT_BOOK_ID || id === SENTENCE_BOOK_ID) return { ok: false, rescued: 0 };
    const store = loadStore();
    const idx = store.books.findIndex((b) => b.id === id);
    if (idx < 0) return { ok: false, rescued: 0 };
    const [removed] = store.books.splice(idx, 1);
    let rescued = 0;
    if (rescueToDense && removed.items.length) {
      const dense = getBook(DEFAULT_BOOK_ID);
      const existingKeys = new Set(dense.items.map((it) => normKey(it.term)));
      for (const item of removed.items) {
        const key = normKey(item.term);
        if (!existingKeys.has(key)) {
          dense.items.unshift(item);
          existingKeys.add(key);
          rescued += 1;
        }
      }
    }
    saveStore(store);
    return { ok: true, rescued };
  }

  function addTerm(term, bookId = DEFAULT_BOOK_ID) {
    const clean = cleanTerm(term);
    const key = normKey(clean);
    if (!clean) return { added: false, book: null };
    const store = loadStore();
    if (store.deletedTerms && store.deletedTerms[key]) {
      delete store.deletedTerms[key];
    }
    const sentenceEntry = isSentenceTerm(clean);
    const target = sentenceEntry
      ? getSentenceBook({ create: true })
      : (bookId !== SENTENCE_BOOK_ID && getBook(bookId)) || getBook(DEFAULT_BOOK_ID);
    if (target.items.some((it) => normKey(it.term) === key)) {
      return { added: false, book: target };
    }
    const now = Date.now();
    target.items.unshift({ term: clean, addedAt: now, updatedAt: now });
    target.updatedAt = now;
    saveStore();
    return { added: true, book: target };
  }

  function removeTerm(term, bookId = null) {
    const key = normKey(term);
    if (!key) return false;
    const store = loadStore();
    let changed = false;
    for (const book of store.books) {
      if (bookId && book.id !== bookId) continue;
      const before = book.items.length;
      book.items = book.items.filter((it) => normKey(it.term) !== key);
      if (book.items.length !== before) {
        book.updatedAt = Date.now();
        changed = true;
      }
    }
    if (changed) {
      if (!store.deletedTerms || typeof store.deletedTerms !== "object") store.deletedTerms = {};
      if (!hasTerm(key)) store.deletedTerms[key] = Date.now();
      saveStore(store);
    }
    return changed;
  }

  function moveTerm(term, fromBookId, toBookId) {
    if (fromBookId === toBookId) return false;
    if (fromBookId === SENTENCE_BOOK_ID || toBookId === SENTENCE_BOOK_ID || isSentenceTerm(term)) return false;
    const key = normKey(term);
    const from = getBook(fromBookId);
    const to = getBook(toBookId);
    if (!from || !to || !key) return false;
    const idx = from.items.findIndex((it) => normKey(it.term) === key);
    if (idx < 0) return false;
    const [item] = from.items.splice(idx, 1);
    if (!to.items.some((it) => normKey(it.term) === key)) {
      to.items.unshift(item);
    }
    saveStore();
    return true;
  }

  /* Batch import: supports .json (full wordbooks backup or string[]), .csv, or line/comma-separated .txt */
  function importData(rawText, targetBookId = DEFAULT_BOOK_ID) {
    const before = stats();
    const text = String(rawText || "").trim();
    if (!text) return { before, after: before, added: 0, skipped: 0, booksImported: 0 };
    if (!wouldFit(text.length)) {
      reportStorageError();
      return { before, after: before, added: 0, skipped: 0, booksImported: 0, storageFull: true };
    }

    let added = 0;
    let skipped = 0;
    let booksImported = 0;

    // 1. Try JSON backup or JSON array
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.books)) {
          for (const incoming of parsed.books) {
            if (!incoming || !Array.isArray(incoming.items)) continue;
            const isSentenceBook = incoming.id === SENTENCE_BOOK_ID || incoming.kind === "sentences" || incoming.name === SENTENCE_BOOK_NAME;
            const dest = incoming.id === DEFAULT_BOOK_ID || incoming.name === DEFAULT_BOOK_NAME
              ? getBook(DEFAULT_BOOK_ID)
              : isSentenceBook
                ? getSentenceBook({ create: incoming.items.length > 0 })
                : createBook(incoming.name || "导入分册");
            if (!dest) continue;
            booksImported += 1;
            for (const it of incoming.items) {
              const t = typeof it === "string" ? it : it?.term;
              const res = addTerm(t, dest.id);
              if (res.added) added += 1;
              else if (cleanTerm(t)) skipped += 1;
            }
          }
          const after = stats();
          return { before, after, added, skipped, booksImported };
        }
        if (Array.isArray(parsed)) {
          const dest = getBook(targetBookId) || getBook(DEFAULT_BOOK_ID);
          for (const it of parsed) {
            const t = typeof it === "string" ? it : it?.term || it?.word;
            const res = addTerm(t, dest.id);
            if (res.added) added += 1;
            else if (cleanTerm(t)) skipped += 1;
          }
          const after = stats();
          return { before, after, added, skipped, booksImported: 1 };
        }
      } catch (_) { /* fall through to plain text */ }
    }

    // 2. Plain text / CSV: split by newlines, semicolons, or Chinese commas (keep spaces inside phrases!)
    const dest = getBook(targetBookId) || getBook(DEFAULT_BOOK_ID);
    const lines = text.split(/\r?\n/);
    const terms = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      // If CSV with tab or comma, take parts if they look like word list; if "word, 中文释义", keep first col
      if (trimmed.includes("\t")) {
        terms.push(trimmed.split("\t")[0].trim());
      } else if (trimmed.includes(",")) {
        const parts = trimmed.split(",").map((x) => x.trim()).filter(Boolean);
        // If second column contains Chinese characters, treat as "term, meaning" CSV and take column 1 only
        if (parts.length >= 2 && /[\u3400-\u9fff]/.test(parts[1])) {
          terms.push(parts[0].replace(/^["']|["']$/g, ""));
        } else {
          parts.forEach((p) => terms.push(p.replace(/^["']|["']$/g, "")));
        }
      } else {
        terms.push(trimmed);
      }
    }

    for (const t of terms) {
      const res = addTerm(t, dest.id);
      if (res.added) added += 1;
      else if (cleanTerm(t)) skipped += 1;
    }

    const after = stats();
    return { before, after, added, skipped, booksImported: 1 };
  }

  function exportBookTxt(bookId) {
    const book = getBook(bookId);
    if (!book) return "";
    return book.items.map((it) => it.term).join("\n") + (book.items.length ? "\n" : "");
  }

  function exportAllJson() {
    return JSON.stringify(loadStore(), null, 2);
  }

  /**
   * Lossless AI Thematic Classification:
   * Takes a sourceBookId (typically 密集书库) and AI-returned groups:
   *   [{ book: "科技与产品", words: ["autocomplete", ...] }, ...]
   * Audits before/after counts and GUARANTEES zero word loss:
   * any source word omitted or misspelled by the AI stays safely in sourceBookId.
   */
  function applyAiClassification(sourceBookId, groups) {
    const before = stats();
    const store = loadStore();
    const source = store.books.find((b) => b.id === sourceBookId) || null;
    if (!source || !source.items.length) {
      return { before, after: before, moved: 0, retained: 0, createdBooks: [], lost: 0, recovered: 0 };
    }

    // Snapshot EVERY unique word across ALL books before touching anything (hard zero-loss baseline)
    const beforeAllMap = new Map();
    for (const b of store.books) {
      for (const item of b.items) {
        const k = normKey(item.term);
        if (k && !beforeAllMap.has(k)) beforeAllMap.set(k, item);
      }
    }

    const sourceSnapshot = new Map();
    for (const item of source.items) {
      const k = normKey(item.term);
      if (k && !sourceSnapshot.has(k)) sourceSnapshot.set(k, item);
    }

    const existingBookNames = new Set(store.books.map((b) => b.name));
    const createdBooks = [];
    const movedKeys = new Set(); // ONLY tracks words actually inserted into a DIFFERENT destination book
    let moved = 0;

    if (Array.isArray(groups)) {
      for (const group of groups) {
        const rawId = String(group?.bookId || group?.id || "").trim();
        const rawBook = String(group?.book || group?.name || group?.topic || "").trim().slice(0, 36);
        const words = Array.isArray(group?.words) ? group.words : [];
        if ((!rawId && !rawBook) || !words.length) continue;

        // Resolve canonical literature-grounded taxonomy first for cross-device determinism.
        const canonical = resolveCanonicalBook(rawId) || resolveCanonicalBook(rawBook);
        const targetName = canonical ? canonical.name : rawBook;
        const targetId = canonical ? canonical.id : "";

        // Resolve or create destination book FIRST before marking any word as moved
        let dest = (targetId && store.books.find((b) => b.id === targetId))
          || store.books.find((b) => b.name.toLowerCase() === targetName.toLowerCase())
          || (canonical && store.books.find((b) => resolveCanonicalBook(b.name)?.id === canonical.id));
        if (!dest) {
          dest = createBook(targetName, canonical ? { id: canonical.id, taxonomy: true } : {});
          if (dest && !existingBookNames.has(dest.name)) {
            createdBooks.push(displayBookName(dest));
            existingBookNames.add(dest.name);
          }
        }
        // If AI assigned words back to the same source book (e.g. "密集书库"), keep them safely in source!
        if (!dest || dest.id === source.id) continue;
        dest.updatedAt = Date.now();

        const destKeys = new Set(dest.items.map((it) => normKey(it.term)));
        for (const w of words) {
          const k = normKey(w);
          if (!k || movedKeys.has(k) || !sourceSnapshot.has(k)) continue;
          const item = sourceSnapshot.get(k);
          if (!destKeys.has(k)) {
            dest.items.unshift({ ...item, updatedAt: Date.now() });
            destKeys.add(k);
          }
          movedKeys.add(k);
          moved += 1;
        }
      }
    }

    // Remove ONLY words confirmed moved to another book
    source.items = source.items.filter((item) => !movedKeys.has(normKey(item.term)));

    // Hard post-audit reconciliation: compare against beforeAllMap and restore any missing word
    const afterKeys = new Set();
    for (const b of store.books) {
      for (const item of b.items) {
        const k = normKey(item.term);
        if (k) afterKeys.add(k);
      }
    }
    let recovered = 0;
    const rescueBook = store.books.find((b) => b.id === source.id) || store.books.find((b) => b.id === DEFAULT_BOOK_ID);
    if (rescueBook) {
      for (const [k, item] of beforeAllMap.entries()) {
        if (!afterKeys.has(k)) {
          rescueBook.items.push(item);
          afterKeys.add(k);
          recovered += 1;
        }
      }
    }

    const retained = source.items.length;
    saveStore(store);

    const after = stats();
    const lost = Math.max(0, before.uniqueWords - after.uniqueWords);
    return { before, after, moved, retained, createdBooks, lost, recovered };
  }

  /**
   * Resets all non-system wordbooks back into 密集书库 (dense-stacks) with
   * strict zero-loss before/after audit so users can cleanly re-classify under
   * the canonical 13-domain taxonomy.
   */
  function resetAllToDense({ removeEmptyBooks = true } = {}) {
    const before = stats();
    const store = loadStore();
    const dense = store.books.find((b) => b.id === DEFAULT_BOOK_ID) || store.books[0];
    if (!dense) return { before, after: before, moved: 0, removedBooks: 0, lost: 0 };

    const denseKeys = new Set(dense.items.map((it) => normKey(it.term)));
    let moved = 0;
    let removedBooks = 0;
    const now = Date.now();

    for (const book of store.books) {
      if (book.id === DEFAULT_BOOK_ID || book.id === SENTENCE_BOOK_ID) continue;
      for (const item of book.items) {
        const k = normKey(item.term);
        if (!k) continue;
        if (!denseKeys.has(k)) {
          dense.items.unshift({ ...item, updatedAt: now });
          denseKeys.add(k);
          moved += 1;
        }
      }
      book.items = [];
      book.updatedAt = now;
    }

    if (removeEmptyBooks) {
      const kept = store.books.filter((b) => b.id === DEFAULT_BOOK_ID || b.id === SENTENCE_BOOK_ID || b.items.length > 0);
      removedBooks = store.books.length - kept.length;
      store.books = kept;
    }
    dense.updatedAt = now;
    saveStore(store);

    const after = stats();
    const lost = Math.max(0, before.uniqueWords - after.uniqueWords);
    return { before, after, moved, removedBooks, lost };
  }

  function exportSnapshot() {
    const store = loadStore();
    return JSON.parse(JSON.stringify(store));
  }

  function replaceStore(nextRaw) {
    const normalized = normalizeStoreShape(nextRaw, []);
    if (nextRaw && typeof nextRaw.deletedTerms === "object" && !Array.isArray(nextRaw.deletedTerms)) {
      normalized.deletedTerms = { ...nextRaw.deletedTerms };
    }
    saveStore(normalized);
    return normalized;
  }

  window.TALK_WORDBOOKS = {
    STORAGE_KEY,
    DEFAULT_BOOK_ID,
    DEFAULT_BOOK_NAME,
    SENTENCE_BOOK_ID,
    SENTENCE_BOOK_NAME,
    isSentenceTerm,
    CANONICAL_TAXONOMY,
    resolveCanonicalBook,
    displayBookName,
    initStore,
    loadStore,
    saveStore,
    flush,
    backend,
    resetMemoryCache,
    stats,
    listBooks,
    listAllBooks,
    getSentenceBook,
    listSentences,
    getBook,
    allTermsFlat,
    findBookOf,
    hasTerm,
    createBook,
    renameBook,
    deleteBook,
    resetAllToDense,
    addTerm,
    removeTerm,
    moveTerm,
    importData,
    exportBookTxt,
    exportAllJson,
    exportSnapshot,
    replaceStore,
    usage,
    wouldFit,
    STORAGE_LIMIT,
    applyAiClassification
  };
})();
