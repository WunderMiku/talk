/* ============================================================
   talk. — Zero-Token Context-First Deck Quiz Engine
   Finds natural usage passages for a target word/chunk across:
     1. User Intensive Reader docs (highlights > sidenotes > passages)
     2. Sentence Vault & analyzed sentence cache
     3. Cross-word cached examples & theme examples
     4. Target word's own cached examples
   Builds plausible bilingual (ZH / EN) 4-choice meaning questions
   with zero model calls using local cache, wordbooks & built-in lexicon.
   ============================================================ */

import { hasCJK, normalizeWord, normalizeChunk, posAbbr, chunkSlug } from "../core/utils.js";
import { splitSentences } from "../model/normalize.js";

// Compact irregular verb forms (base -> inflected surface forms) for local passage matching.
const IRREGULAR_FORMS = {
  arise: ["arose", "arisen"],
  bear: ["bore", "borne", "born"],
  beat: ["beaten"],
  become: ["became"],
  begin: ["began", "begun"],
  bend: ["bent"],
  bet: ["bet"],
  bind: ["bound"],
  bite: ["bit", "bitten"],
  bleed: ["bled"],
  blow: ["blew", "blown"],
  break: ["broke", "broken"],
  breed: ["bred"],
  bring: ["brought"],
  build: ["built"],
  burn: ["burnt"],
  burst: ["burst"],
  buy: ["bought"],
  cast: ["cast"],
  catch: ["caught"],
  choose: ["chose", "chosen"],
  cling: ["clung"],
  come: ["came"],
  cost: ["cost"],
  creep: ["crept"],
  cut: ["cut"],
  deal: ["dealt"],
  dig: ["dug"],
  do: ["did", "done", "does"],
  draw: ["drew", "drawn"],
  dream: ["dreamt"],
  drink: ["drank", "drunk"],
  drive: ["drove", "driven"],
  eat: ["ate", "eaten"],
  fall: ["fell", "fallen"],
  feed: ["fed"],
  feel: ["felt"],
  fight: ["fought"],
  find: ["found"],
  flee: ["fled"],
  fling: ["flung"],
  fly: ["flew", "flown"],
  forbid: ["forbade", "forbidden"],
  forget: ["forgot", "forgotten"],
  forgive: ["forgave", "forgiven"],
  forgo: ["forwent", "forgone"],
  freeze: ["froze", "frozen"],
  get: ["got", "gotten"],
  give: ["gave", "given"],
  go: ["went", "gone", "goes"],
  grind: ["ground"],
  grow: ["grew", "grown"],
  hang: ["hung"],
  have: ["had", "has"],
  hear: ["heard"],
  hide: ["hid", "hidden"],
  hit: ["hit"],
  hold: ["held"],
  hurt: ["hurt"],
  keep: ["kept"],
  kneel: ["knelt"],
  know: ["knew", "known"],
  lay: ["laid"],
  lead: ["led"],
  lean: ["leant"],
  leap: ["leapt"],
  leave: ["left"],
  lend: ["lent"],
  let: ["let"],
  lie: ["lay", "lain", "lying"],
  light: ["lit"],
  lose: ["lost"],
  make: ["made"],
  mean: ["meant"],
  meet: ["met"],
  overcome: ["overcame"],
  overtake: ["overtook", "overtaken"],
  pay: ["paid"],
  put: ["put"],
  quit: ["quit"],
  read: ["read"],
  ride: ["rode", "ridden"],
  ring: ["rang", "rung"],
  rise: ["rose", "risen"],
  run: ["ran", "running"],
  say: ["said"],
  see: ["saw", "seen"],
  seek: ["sought"],
  sell: ["sold"],
  send: ["sent"],
  set: ["set", "setting"],
  shake: ["shook", "shaken"],
  shed: ["shed"],
  shine: ["shone"],
  shoot: ["shot"],
  show: ["showed", "shown"],
  shrink: ["shrank", "shrunk"],
  shut: ["shut"],
  sing: ["sang", "sung"],
  sink: ["sank", "sunk"],
  sit: ["sat", "sitting"],
  sleep: ["slept"],
  slide: ["slid"],
  sling: ["slung"],
  speak: ["spoke", "spoken"],
  spend: ["spent"],
  spin: ["spun"],
  split: ["split"],
  spread: ["spread"],
  spring: ["sprang", "sprung"],
  stand: ["stood"],
  steal: ["stole", "stolen"],
  stick: ["stuck"],
  sting: ["stung"],
  stride: ["strode", "stridden"],
  strike: ["struck", "stricken"],
  strive: ["strove", "striven"],
  swear: ["swore", "sworn"],
  sweep: ["swept"],
  swell: ["swelled", "swollen"],
  swim: ["swam", "swum"],
  swing: ["swung"],
  take: ["took", "taken"],
  teach: ["taught"],
  tear: ["tore", "torn"],
  tell: ["told"],
  think: ["thought"],
  thrive: ["throve", "thriven"],
  throw: ["threw", "thrown"],
  tread: ["trod", "trodden"],
  undergo: ["underwent", "undergone"],
  understand: ["understood"],
  undertake: ["undertook", "undertaken"],
  uphold: ["upheld"],
  wake: ["woke", "woken"],
  wear: ["wore", "worn"],
  weave: ["wove", "woven"],
  weep: ["wept"],
  win: ["won"],
  wind: ["wound"],
  withdraw: ["withdrew", "withdrawn"],
  withhold: ["withheld"],
  withstand: ["withstood"],
  wring: ["wrung"],
  write: ["wrote", "written"]
};

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function expandWordForms(rawWord) {
  const w = String(rawWord || "").trim().toLowerCase();
  if (!w) return [];
  const forms = new Set([w]);
  if (/^[a-z]{2,}$/.test(w)) {
    forms.add(`${w}s`);
    forms.add(`${w}es`);
    forms.add(`${w}ed`);
    forms.add(`${w}ing`);
    forms.add(`${w}er`);
    forms.add(`${w}est`);
    forms.add(`${w}ly`);
    if (w.endsWith("e") && w.length >= 3) {
      const stem = w.slice(0, -1);
      forms.add(`${w}d`);
      forms.add(`${w}r`);
      forms.add(`${w}st`);
      forms.add(`${stem}ing`);
      forms.add(`${stem}ed`);
      forms.add(`${stem}er`);
      forms.add(`${stem}est`);
      if (w.endsWith("le")) forms.add(`${stem}y`);
    }
    if (/[^aeiou]y$/.test(w) && w.length >= 3) {
      const stem = w.slice(0, -1);
      forms.add(`${stem}ies`);
      forms.add(`${stem}ied`);
      forms.add(`${stem}ier`);
      forms.add(`${stem}iest`);
      forms.add(`${stem}ily`);
    }
    if (/^[a-z]*[bcdfghjklmnpqrstvwxyz][aeiou][bcdfgklmnprstz]$/.test(w) && w.length <= 7) {
      const last = w[w.length - 1];
      forms.add(`${w}${last}ed`);
      forms.add(`${w}${last}ing`);
      forms.add(`${w}${last}er`);
      forms.add(`${w}${last}est`);
    }
    if (IRREGULAR_FORMS[w]) {
      for (const irr of IRREGULAR_FORMS[w]) forms.add(irr);
    }
  }
  return [...forms].sort((a, b) => b.length - a.length);
}

/**
 * Builds a case-insensitive RegExp matching a word or multi-word chunk
 * (including standard English inflections and irregular verb forms).
 */
export function buildTermPattern(rawTerm, kind = "word") {
  const clean = String(rawTerm || "").trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const words = clean.split(" ").filter(Boolean);
  if (kind !== "chunk" && words.length === 1) {
    const forms = expandWordForms(words[0]).map(escapeRegExp);
    return new RegExp(`(?<![A-Za-z0-9'])(?:${forms.join("|")})(?![A-Za-z0-9'])`, "i");
  }
  // Multi-word chunk / phrasal verb: inflect first word, allow hyphen/space separators,
  // and allow up to 3 short intervening words for 2-word separable phrasal verbs.
  const firstForms = expandWordForms(words[0]).map(escapeRegExp);
  const rest = words.slice(1).map((tok) => escapeRegExp(tok));
  if (words.length === 2 && /^[a-z]+$/i.test(words[1])) {
    const body = `(?:${firstForms.join("|")})(?:[\\s-]+(?:[A-Za-z']+\\s+){0,3}|[\\s-]+)${rest[0]}`;
    return new RegExp(`(?<![A-Za-z0-9'])${body}(?![A-Za-z0-9'])`, "i");
  }
  const body = `(?:${firstForms.join("|")})[\\s-]+${rest.join("[\\s-]+")}`;
  return new RegExp(`(?<![A-Za-z0-9'])${body}(?![A-Za-z0-9'])`, "i");
}

export function findTermMatchInText(text, term, kind = "word", precompiledRe = null) {
  const s = String(text || "");
  if (!s.trim()) return null;
  const re = precompiledRe || buildTermPattern(term, kind);
  if (!re) return null;
  const m = re.exec(s);
  if (!m) return null;
  return { start: m.index, end: m.index + m[0].length, matchedText: m[0] };
}

function countWordsSimple(text) {
  const m = String(text || "").match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  return m ? m.length : 0;
}

/**
 * Extracts ONLY the single matched sentence by default so the quiz card and all 4 choices
 * fit comfortably on one mobile screen (pulls in 1 short neighbor only if the sentence is
 * ultra-brief < 8 words). Keeps `fullText` + `isTrimmed` for on-demand "展开整段".
 */
export function extractContextExcerpt(fullText, match, { targetMaxWords = 28 } = {}) {
  const cleanFull = String(fullText || "").replace(/\s+/g, " ").trim();
  if (!cleanFull) return null;
  const sentences = splitSentences(cleanFull);
  if (sentences.length <= 1) {
    const m = match && match.start >= 0 && match.end <= cleanFull.length ? match : null;
    return {
      excerpt: cleanFull,
      fullText: cleanFull,
      isTrimmed: false,
      trimmedStart: false,
      trimmedEnd: false,
      match: m
    };
  }

  // Locate sentence boundaries inside cleanFull.
  const spans = [];
  let cursor = 0;
  for (const s of sentences) {
    const idx = cleanFull.indexOf(s, cursor);
    const start = idx >= 0 ? idx : cursor;
    const end = start + s.length;
    spans.push({ text: s, start, end, words: countWordsSimple(s) });
    cursor = end;
  }

  let hitIdx = 0;
  if (match && Number.isFinite(match.start)) {
    const found = spans.findIndex((sp) => match.start >= sp.start && match.start < sp.end);
    if (found >= 0) hitIdx = found;
  }

  let lo = hitIdx;
  let hi = hitIdx;
  let totalWords = spans[hitIdx].words;

  // Keep a single sentence unless it is very short (< 8 words) and a neighbor keeps it concise.
  if (totalWords < 8) {
    if (hi + 1 < spans.length && totalWords + spans[hi + 1].words <= targetMaxWords) {
      hi += 1;
      totalWords += spans[hi].words;
    } else if (lo > 0 && totalWords + spans[lo - 1].words <= targetMaxWords) {
      lo -= 1;
      totalWords += spans[lo].words;
    }
  }

  const startOffset = spans[lo].start;
  const endOffset = spans[hi].end;
  const excerpt = cleanFull.slice(startOffset, endOffset).trim();
  const relStart = match ? Math.max(0, match.start - startOffset) : -1;
  const relEnd = match ? Math.min(excerpt.length, match.end - startOffset) : -1;

  return {
    excerpt,
    fullText: cleanFull,
    isTrimmed: lo > 0 || hi < spans.length - 1,
    trimmedStart: lo > 0,
    trimmedEnd: hi < spans.length - 1,
    match: relStart >= 0 && relEnd > relStart
      ? { start: relStart, end: relEnd, matchedText: excerpt.slice(relStart, relEnd) }
      : null
  };
}

function normKeyFor(term, kind = "word") {
  return kind === "chunk" ? normalizeChunk(term) : normalizeWord(term);
}

function normExcerptSig(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
}

function shortenTitle(title, max = 22) {
  const s = String(title || "").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trim()}…`;
}

function readerBlockMap(readerBlocks = []) {
  const map = new Map();
  for (const b of Array.isArray(readerBlocks) ? readerBlocks : []) {
    if (!b || !b.data) continue;
    const docHash = String(b.docHash || String(b.cacheKey || "").split(":")[0] || "");
    const idx = Number.isFinite(Number(b.blockIndex)) ? Number(b.blockIndex) : Number(String(b.cacheKey || "").split(":")[1]);
    if (!docHash || !Number.isFinite(idx)) continue;
    const key = `${docHash}:${idx}`;
    const existing = map.get(key);
    // Prefer entry with notes (and CJK notes if present) so bilingual meaning is richest.
    const score = (rec) => {
      const notes = Array.isArray(rec?.data?.notes) ? rec.data.notes : [];
      const hasZh = notes.some((n) => hasCJK(n?.inContextZh));
      return notes.length + (hasZh ? 100 : 0);
    };
    if (!existing || score(b) > score(existing)) {
      map.set(key, b);
    }
  }
  return map;
}

function findMatchingReaderNote(notes, term, kind, precompiledRe = null) {
  if (!Array.isArray(notes) || !notes.length) return null;
  const targetKey = normKeyFor(term, kind);
  const re = precompiledRe || buildTermPattern(term, kind);
  for (const n of notes) {
    const nt = String(n?.term || "").trim();
    if (!nt) continue;
    if (normKeyFor(nt, kind) === targetKey || (re && re.test(nt))) {
      return n;
    }
  }
  return null;
}

/**
 * Searches all local sources (0 tokens) for passages applying `term`:
 *   1. User Intensive Reader docs (highlights > sidenotes > passages)
 *   2. Analyzed Sentence Cache & built-in sentences
 *   3. Cross-word cached examples & theme examples
 *   4. Target word's own cached examples
 */
function buildQuickPrefilter(cleanTerm, kind) {
  const words = cleanTerm.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  if (kind !== "chunk" && words.length === 1) {
    const w = words[0];
    if (IRREGULAR_FORMS[w]) return [w, ...IRREGULAR_FORMS[w]];
    if (w.endsWith("fe") && w.length >= 4) return [w.slice(0, -2)];
    if ((w.endsWith("e") || w.endsWith("y") || w.endsWith("f")) && w.length >= 4) return [w.slice(0, -1)];
    return [w];
  }
  // For multi-word chunks, the final particle/word is never inflected so it must appear verbatim.
  const tail = words[words.length - 1];
  return tail && tail.length >= 2 ? [tail] : null;
}

function quickMightMatch(text, needles) {
  if (!needles || !needles.length) return true;
  const lower = text.toLowerCase();
  for (let i = 0; i < needles.length; i += 1) {
    if (lower.includes(needles[i])) return true;
  }
  return false;
}

export function collectContextPassages(term, kind = "word", corpus = {}) {
  const cleanTerm = String(term || "").trim();
  if (!cleanTerm) return [];
  const re = buildTermPattern(cleanTerm, kind);
  if (!re) return [];
  const quickNeedles = buildQuickPrefilter(cleanTerm, kind);

  const targetKey = normKeyFor(cleanTerm, kind);
  const targetSlug = kind === "chunk" ? chunkSlug(cleanTerm) : "";
  const candidates = [];
  const seenSig = new Set();

  const pushCandidate = (item) => {
    const sig = normExcerptSig(item.excerpt);
    if (!sig || seenSig.has(sig)) return;
    seenSig.add(sig);
    candidates.push(item);
  };

  /* 1. User Intensive Reader docs (talk.docs.v1) */
  const docs = [...(Array.isArray(corpus.readerDocs) ? corpus.readerDocs : [])]
    .sort((a, b) => (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0));
  const blockLookup = readerBlockMap(corpus.readerBlocks);

  for (const doc of docs) {
    if (!doc || !Array.isArray(doc.blocks)) continue;
    const docTitle = String(doc.overview?.titleZh || doc.title || "精读文章").trim();
    const shortDoc = shortenTitle(docTitle, 20);
    const annotations = [
      ...(Array.isArray(doc.marks) ? doc.marks.filter((m) => m && !m.del) : []),
      ...(Array.isArray(doc.annotations) ? doc.annotations : [])
    ];
    let passageOrder = 0;

    for (const blk of doc.blocks) {
      if (!blk || blk.type !== "passage" || !blk.text) continue;
      passageOrder += 1;
      const fullText = String(blk.text || "").replace(/\s+/g, " ").trim();
      if (!quickMightMatch(fullText, quickNeedles)) continue;
      const match = findTermMatchInText(fullText, cleanTerm, kind, re);
      if (!match) continue;

      const blkRec = blockLookup.get(`${doc.docHash}:${blk.index}`);
      const notes = blkRec?.data?.notes;
      const noteHit = findMatchingReaderNote(notes, cleanTerm, kind, re);
      const markHit = annotations.find((m) => Number(m?.b) === Number(blk.index) && re.test(String(m?.q || "")));
      const ex = extractContextExcerpt(fullText, match);
      if (!ex) continue;

      const rawGloss = String(noteHit?.inContextZh || "").trim();
      const noteZh = hasCJK(rawGloss) ? rawGloss : "";
      const noteEn = !hasCJK(rawGloss) && rawGloss ? rawGloss : "";
      const nuance = String(noteHit?.nuance || "").trim();

      let sourceKind = "reader";
      let priority = 80;
      let sourceLabel = `精读 · 《${shortDoc}》 §${passageOrder}`;
      if (markHit) {
        sourceKind = "reader-mark";
        priority = 100;
        sourceLabel = `精读划线 · 《${shortDoc}》 §${passageOrder}`;
      } else if (noteHit) {
        sourceKind = "reader-note";
        priority = 92;
        sourceLabel = `精读词注 · 《${shortDoc}》 §${passageOrder}`;
      }

      pushCandidate({
        priority,
        sourceKind,
        sourceLabel,
        docHash: String(doc.docHash || ""),
        docTitle,
        blockIndex: Number(blk.index),
        sectionNum: passageOrder,
        excerpt: ex.excerpt,
        fullText: ex.fullText,
        isTrimmed: ex.isTrimmed,
        trimmedStart: ex.trimmedStart,
        trimmedEnd: ex.trimmedEnd,
        match: ex.match,
        contextMeaningZh: noteZh,
        contextMeaningEn: noteEn,
        contextNote: markHit?.n ? `我的批注：${markHit.n}` : nuance
      });
    }
  }

  /* 2. Sentence Vault & analyzed sentence cache (+ built-in demo sentences) */
  const sentences = Array.isArray(corpus.sentenceRecords) ? corpus.sentenceRecords : [];
  for (const sRec of sentences) {
    const data = sRec?.data || sRec;
    const text = String(data?.text || "").replace(/\s+/g, " ").trim();
    if (!text || !quickMightMatch(text, quickNeedles)) continue;
    const match = findTermMatchInText(text, cleanTerm, kind, re);
    if (!match) continue;
    const ex = extractContextExcerpt(text, match);
    if (!ex) continue;
    const kws = Array.isArray(data?.keyWords) ? data.keyWords : [];
    const kwHit = kws.find((kw) => {
      const k = normKeyFor(kw?.word || kw?.surface || "", kind);
      return k === targetKey || (kw?.surface && re.test(String(kw.surface)));
    });
    pushCandidate({
      priority: 64,
      sourceKind: "sentence",
      sourceLabel: "句本缓存",
      excerpt: ex.excerpt,
      fullText: ex.fullText,
      isTrimmed: ex.isTrimmed,
      trimmedStart: ex.trimmedStart,
      trimmedEnd: ex.trimmedEnd,
      match: ex.match,
      contextMeaningZh: hasCJK(kwHit?.meaningZh) ? String(kwHit.meaningZh).trim() : "",
      contextMeaningEn: !hasCJK(kwHit?.meaning) ? String(kwHit?.meaning || "").trim() : "",
      contextNote: String(data?.translation || kwHit?.why || "").trim()
    });
  }

  /* 3. Cross-word cache & own cached examples */
  const wordRecs = Array.isArray(corpus.wordRecords) ? corpus.wordRecords : [];
  for (const rec of wordRecs) {
    const data = rec?.data || rec;
    if (!data || typeof data !== "object") continue;
    const recWord = String(data.chunk || data.word || "").trim();
    if (!recWord) continue;
    const recKind = data.chunk ? "chunk" : "word";
    const isOwn = (recKind === kind && normKeyFor(recWord, recKind) === targetKey)
      || (kind === "chunk" && recKind === "chunk" && chunkSlug(recWord) === targetSlug);

    const examplePool = [];
    if (Array.isArray(data.examples)) {
      for (const item of data.examples) {
        if (item?.en) examplePool.push({ en: item.en, zh: item.zh || "", theme: "" });
      }
    }
    if (Array.isArray(data.posGroups)) {
      for (const grp of data.posGroups) {
        for (const s of grp?.senses || []) {
          if (s?.example?.en) examplePool.push({ en: s.example.en, zh: s.example.zh || "", theme: "" });
        }
      }
    }
    if (data.examplesByTheme && typeof data.examplesByTheme === "object") {
      for (const [themeId, list] of Object.entries(data.examplesByTheme)) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (item?.en) examplePool.push({ en: item.en, zh: item.zh || "", theme: themeId });
        }
      }
    }

    for (const exItem of examplePool) {
      const cleanEn = String(exItem.en || "").replace(/\s+/g, " ").trim();
      if (!cleanEn || !quickMightMatch(cleanEn, quickNeedles)) continue;
      const match = findTermMatchInText(cleanEn, cleanTerm, kind, re);
      if (!match) continue;
      const ex = extractContextExcerpt(cleanEn, match);
      if (!ex) continue;
      const wc = countWordsSimple(ex.excerpt);
      pushCandidate({
        priority: isOwn ? (36 + Math.min(8, Math.floor(wc / 8))) : (48 + Math.min(8, Math.floor(wc / 8))),
        sourceKind: isOwn ? "own-example" : "cross-cache",
        sourceLabel: isOwn ? "词条例句" : `缓存语境 · ${recWord}`,
        excerpt: ex.excerpt,
        fullText: ex.fullText,
        isTrimmed: ex.isTrimmed,
        trimmedStart: ex.trimmedStart,
        trimmedEnd: ex.trimmedEnd,
        match: ex.match,
        contextMeaningZh: "",
        contextMeaningEn: "",
        contextNote: String(exItem.zh || "").trim()
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates.slice(0, 12);
}

/* ============================================================
   Zero-Token Bilingual Option & Plausible Distractor Engine
   ============================================================ */

function cleanGlossZh(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.replace(/^(?:[a-z]+\.\s*)+/i, "").trim();
  s = s.replace(/[。.;；,，]+$/, "").trim();
  if (s.length > 36) {
    const cut = s.split(/[；;。]/)[0]?.trim() || s;
    s = cut.length <= 36 ? cut : `${cut.slice(0, 35).trim()}…`;
  }
  return s;
}

function cleanGlossEn(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s || hasCJK(s)) return "";
  s = s.replace(/^(?:(?:noun|verb|adj\.?|adv\.?|prep\.?|conj\.?|n\.|v\.)\s+)+/i, "").trim();
  s = s.replace(/[.]+$/, "").trim();
  if (s.length > 76) {
    const cut = s.split(/[;]/)[0]?.trim() || s;
    s = cut.length <= 76 ? cut : `${cut.slice(0, 75).trim()}…`;
  }
  return s;
}

function primaryPosGroup(rawPos, kind = "word") {
  if (kind === "chunk") return "chunk";
  const p = posAbbr(rawPos || "").toLowerCase();
  if (p.startsWith("v")) return "v";
  if (p.startsWith("n")) return "n";
  if (p.startsWith("adj")) return "adj";
  if (p.startsWith("adv")) return "adv";
  return p || "";
}

function cjkChars(str) {
  return [...String(str || "").matchAll(/[\u3400-\u9fff]/g)].map((m) => m[0]);
}

function enContentTokens(str) {
  const STOP = new Set(["a", "an", "the", "to", "of", "in", "on", "at", "by", "for", "or", "and", "with", "from", "that", "which", "something", "someone", "being", "having", "make", "made", "state", "quality", "act", "process"]);
  return String(str || "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

function isMeaningTooSimilar(a, b) {
  if (!a || !b) return false;
  const az = cleanGlossZh(a.zh);
  const bz = cleanGlossZh(b.zh);
  if (az && bz) {
    if (az === bz || az.includes(bz) || bz.includes(az)) return true;
    const ac = new Set(cjkChars(az));
    const bc = new Set(cjkChars(bz));
    if (ac.size >= 2 && bc.size >= 2) {
      let common = 0;
      for (const ch of ac) if (bc.has(ch)) common += 1;
      if (common / Math.min(ac.size, bc.size) >= 0.55) return true;
    }
  }
  const ae = cleanGlossEn(a.en).toLowerCase();
  const be = cleanGlossEn(b.en).toLowerCase();
  if (ae && be) {
    if (ae === be || ae.includes(be) || be.includes(ae)) return true;
    const at = new Set(enContentTokens(ae));
    const bt = new Set(enContentTokens(be));
    if (at.size >= 1 && bt.size >= 1) {
      let common = 0;
      for (const tok of at) if (bt.has(tok)) common += 1;
      if (common / Math.min(at.size, bt.size) >= 0.5) return true;
    }
  }
  return false;
}

function extractEntryMeaning(data) {
  if (!data || typeof data !== "object") return { zh: "", en: "", pos: "", phonetic: "" };
  const firstSense = Array.isArray(data.senses) && data.senses[0] ? data.senses[0] : null;
  const zh = cleanGlossZh(
    (hasCJK(data.translation) ? data.translation : "")
    || (hasCJK(data.zh) ? data.zh : "")
    || (hasCJK(firstSense?.zh) ? firstSense.zh : "")
    || (hasCJK(data.literal) ? data.literal : "")
  );
  const en = cleanGlossEn(
    data.short
    || data.glossEn
    || (!hasCJK(data.gloss) ? data.gloss : "")
    || firstSense?.en
    || (!hasCJK(data.meaning) ? data.meaning : "")
    || (!hasCJK(data.core) ? data.core : "")
  );
  return {
    zh,
    en,
    pos: String(data.pos || data.form || ""),
    phonetic: String(data.phonetic || "")
  };
}

function shuffleWithRng(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds a complete 0-token bilingual context quiz question for `term`.
 */
export function buildDeckQuizQuestion({
  term,
  kind = "word",
  corpus = {},
  bookItems = [],
  lexicon = {},
  rng = Math.random
} = {}) {
  const cleanTerm = String(term || "").trim();
  const targetKey = normKeyFor(cleanTerm, kind);
  const targetSlug = kind === "chunk" ? chunkSlug(cleanTerm) : "";
  const wordRecs = Array.isArray(corpus.wordRecords) ? corpus.wordRecords : [];
  const contexts = collectContextPassages(cleanTerm, kind, corpus);

  // Locate the target entry from local wordCache / DATA.words / DATA.lexicon.
  let targetData = null;
  for (const rec of wordRecs) {
    const data = rec?.data || rec;
    if (!data) continue;
    const recWord = String(data.chunk || data.word || "").trim();
    const recKind = data.chunk ? "chunk" : "word";
    if (recKind === kind && normKeyFor(recWord, recKind) === targetKey) {
      targetData = data;
      break;
    }
    if (kind === "chunk" && recKind === "chunk" && chunkSlug(recWord) === targetSlug) {
      targetData = data;
      break;
    }
  }

  const lexHit = kind === "word" && lexicon && typeof lexicon === "object" ? lexicon[targetKey] : null;
  const baseMeaning = targetData ? extractEntryMeaning(targetData) : extractEntryMeaning(lexHit);
  const primaryCtx = contexts[0] || null;

  // Prefer Reader/sentence in-context gloss when present (handles polysemy cleanly).
  const correctZh = cleanGlossZh(primaryCtx?.contextMeaningZh) || baseMeaning.zh;
  const correctEn = cleanGlossEn(primaryCtx?.contextMeaningEn)
    || baseMeaning.en
    || cleanGlossEn(targetData?.synonyms?.[0]?.glossEn || targetData?.synonyms?.[0]?.word || "");

  const hasMeaning = Boolean(correctZh || correctEn);
  const targetPosGroup = primaryPosGroup(baseMeaning.pos, kind);

  // Build forbidden set (target + true synonyms + morphological family) so two choices are never synonymous.
  const forbidden = new Set([targetKey]);
  if (targetData) {
    for (const rel of [...(targetData.synonyms || []), ...(targetData.family || [])]) {
      const k = normKeyFor(rel?.word || "", "word");
      if (k) forbidden.add(k);
    }
  }

  const bookSet = new Set(
    (Array.isArray(bookItems) ? bookItems : [])
      .map((it) => String(typeof it === "string" ? it : it?.term || "").replace(/^(chunk|sentence):/i, "").trim().toLowerCase())
      .filter(Boolean)
  );

  // Index local word records & lexicon by normalized key for enriching antonym glosses.
  const quickLookup = new Map();
  for (const rec of wordRecs) {
    const data = rec?.data || rec;
    const w = String(data?.chunk || data?.word || "").trim();
    if (!w) continue;
    const k = normKeyFor(w, data?.chunk ? "chunk" : "word");
    if (!quickLookup.has(k)) quickLookup.set(k, data);
  }

  const distractorPool = [];
  const seenSource = new Set();

  const addCandidate = (cand) => {
    const srcKey = String(cand.sourceKey || "").toLowerCase();
    if (srcKey && (forbidden.has(srcKey) || seenSource.has(srcKey))) return;
    const zh = cleanGlossZh(cand.zh);
    const en = cleanGlossEn(cand.en);
    if (!zh && !en) return;
    const pair = { zh, en };
    if (isMeaningTooSimilar(pair, { zh: correctZh, en: correctEn })) return;
    if (srcKey) seenSource.add(srcKey);

    let score = Number(cand.baseScore || 0);
    if (zh && en) score += 18; // Strongly prefer bilingual-complete choices so ZH/EN toggle never leaves blanks.
    if (targetPosGroup && cand.posGroup && cand.posGroup === targetPosGroup) score += 26;
    if (srcKey && bookSet.has(srcKey)) score += 30;
    if (cleanTerm && cand.sourceWord && cleanTerm[0].toLowerCase() === cand.sourceWord[0].toLowerCase()) score += 6;
    // Reward similar length to correct answer so length never gives away the answer.
    if (correctZh && zh) score -= Math.min(12, Math.abs(correctZh.length - zh.length) * 0.6);
    if (correctEn && en) score -= Math.min(10, Math.abs(correctEn.length - en.length) * 0.15);
    score += rng() * 8; // Light tie-breaker jitter across rounds.

    distractorPool.push({
      zh,
      en,
      sourceWord: cand.sourceWord || "",
      tag: cand.tag || "",
      isAntonym: Boolean(cand.isAntonym),
      score
    });
  };

  // Tier 1: Antonyms of the target word (strongest semantic contrast; max 1 selected below).
  if (hasMeaning && Array.isArray(targetData?.antonyms)) {
    for (const ant of targetData.antonyms) {
      const aw = String(ant?.word || "").trim();
      if (!aw) continue;
      const ak = normKeyFor(aw, "word");
      const fullAnt = quickLookup.get(ak) || lexicon?.[ak] || null;
      const fullM = fullAnt ? extractEntryMeaning(fullAnt) : { zh: "", en: "", pos: "" };
      addCandidate({
        sourceKey: ak,
        sourceWord: aw,
        zh: (hasCJK(ant.zh) ? ant.zh : "") || (hasCJK(ant.gloss) ? ant.gloss : "") || fullM.zh,
        en: cleanGlossEn(ant.glossEn || (!hasCJK(ant.gloss) ? ant.gloss : "") || fullM.en || aw),
        posGroup: primaryPosGroup(ant.pos || fullM.pos, "word"),
        tag: "反义",
        isAntonym: true,
        baseScore: 52
      });
    }
  }

  // Tier 2: All locally cached words & chunks (same book & same POS automatically score highest).
  if (hasMeaning) {
    for (const rec of wordRecs) {
      const data = rec?.data || rec;
      const w = String(data?.chunk || data?.word || "").trim();
      if (!w) continue;
      const rk = data?.chunk ? "chunk" : "word";
      const k = normKeyFor(w, rk);
      const m = extractEntryMeaning(data);
      addCandidate({
        sourceKey: k,
        sourceWord: w,
        zh: m.zh,
        en: m.en,
        posGroup: primaryPosGroup(m.pos, rk),
        baseScore: 22
      });
    }

    // Tier 3: Sentence cache keyWords & Reader sidenotes (adds extra domain vocabulary).
    for (const sRec of Array.isArray(corpus.sentenceRecords) ? corpus.sentenceRecords : []) {
      const kws = Array.isArray((sRec?.data || sRec)?.keyWords) ? (sRec?.data || sRec).keyWords : [];
      for (const kw of kws) {
        const w = String(kw?.word || "").trim();
        if (!w) continue;
        addCandidate({
          sourceKey: normKeyFor(w, "word"),
          sourceWord: w,
          zh: kw.meaningZh || "",
          en: kw.meaning || "",
          posGroup: primaryPosGroup(kw.pos, "word"),
          baseScore: 16
        });
      }
    }

    // Tier 4: Built-in bilingual lexicon (115+ entries) ensures 4 crisp choices even offline on a tiny wordbook.
    if (lexicon && typeof lexicon === "object") {
      for (const [key, entry] of Object.entries(lexicon)) {
        if (!entry || typeof entry !== "object") continue;
        addCandidate({
          sourceKey: key,
          sourceWord: key,
          zh: entry.zh || "",
          en: entry.gloss || "",
          posGroup: primaryPosGroup(entry.pos, "word"),
          baseScore: 8
        });
      }
    }
  }

  distractorPool.sort((a, b) => b.score - a.score);

  const chosenDistractors = [];
  let hasAntonym = false;
  for (const cand of distractorPool) {
    if (chosenDistractors.length >= 3) break;
    if (cand.isAntonym && hasAntonym) continue;
    if (chosenDistractors.some((d) => isMeaningTooSimilar(d, cand))) continue;
    chosenDistractors.push(cand);
    if (cand.isAntonym) hasAntonym = true;
  }

  const rawOptions = hasMeaning
    ? [
        {
          id: "opt-correct",
          zh: correctZh,
          en: correctEn,
          correct: true,
          sourceWord: cleanTerm,
          tag: ""
        },
        ...chosenDistractors.map((d, idx) => ({
          id: `opt-d${idx}`,
          zh: d.zh,
          en: d.en,
          correct: false,
          sourceWord: d.sourceWord,
          tag: d.tag
        }))
      ]
    : [];

  const options = rawOptions.length >= 2 ? shuffleWithRng(rawOptions, rng) : [];

  return {
    term: cleanTerm,
    kind,
    displayTerm: String(targetData?.chunk || targetData?.word || cleanTerm),
    phonetic: baseMeaning.phonetic || "",
    pos: posAbbr(baseMeaning.pos || ""),
    hasMeaning: hasMeaning && options.length >= 2,
    contexts,
    activeContextIdx: 0,
    options,
    correctId: "opt-correct",
    explanation: {
      zh: cleanGlossZh(primaryCtx?.contextNote) || cleanGlossZh(targetData?.note) || correctZh,
      en: cleanGlossEn(targetData?.noteEn) || correctEn
    }
  };
}

/**
 * Builds a stable cache key for an optional AI-enhanced quiz question.
 */
export function aiQuizCacheKey(term, excerpt = "") {
  const t = String(term || "").trim().toLowerCase();
  const sig = normExcerptSig(excerpt).slice(0, 64);
  return `${t}|${sig}`;
}

/**
 * Merges an opt-in AI quiz payload onto a base 0-token quiz question cleanly.
 * Returns a new question object (or null if the AI payload lacks valid options).
 */
export function applyAiQuizPayload(baseQuiz, aiData, { rng = Math.random } = {}) {
  if (!baseQuiz || !aiData || typeof aiData !== "object") return null;
  const cZh = cleanGlossZh(aiData.correct?.zh || aiData.correctZh);
  const cEn = cleanGlossEn(aiData.correct?.en || aiData.correctEn);
  if (!cZh && !cEn) return null;

  const rawD = Array.isArray(aiData.distractors) ? aiData.distractors : [];
  const distractors = [];
  for (const item of rawD) {
    if (!item || typeof item !== "object") continue;
    const zh = cleanGlossZh(item.zh);
    const en = cleanGlossEn(item.en);
    if (!zh && !en) continue;
    const pair = { zh, en };
    if (isMeaningTooSimilar(pair, { zh: cZh, en: cEn })) continue;
    if (distractors.some((d) => isMeaningTooSimilar(d, pair))) continue;
    distractors.push({
      zh,
      en,
      sourceWord: String(item.hint || item.word || "").trim(),
      tag: ""
    });
    if (distractors.length >= 3) break;
  }
  if (distractors.length < 2) return null;

  const contexts = [...(Array.isArray(baseQuiz.contexts) ? baseQuiz.contexts : [])];
  const aiSent = String(aiData.sentence || "").replace(/\s+/g, " ").trim();
  if (!contexts.length && aiSent) {
    const match = findTermMatchInText(aiSent, baseQuiz.term, baseQuiz.kind);
    contexts.unshift({
      priority: 50,
      sourceKind: "ai-sentence",
      sourceLabel: "AI 语境短句",
      excerpt: aiSent,
      fullText: aiSent,
      isTrimmed: false,
      trimmedStart: false,
      trimmedEnd: false,
      match,
      contextMeaningZh: cZh,
      contextMeaningEn: cEn,
      contextNote: cleanGlossZh(aiData.note?.zh) || ""
    });
  }

  const options = shuffleWithRng(
    [
      { id: "opt-correct", zh: cZh, en: cEn, correct: true, sourceWord: baseQuiz.term, tag: "" },
      ...distractors.map((d, idx) => ({
        id: `opt-ai-d${idx}`,
        zh: d.zh,
        en: d.en,
        correct: false,
        sourceWord: d.sourceWord,
        tag: d.tag
      }))
    ],
    rng
  );

  return {
    ...baseQuiz,
    hasMeaning: true,
    aiEnhanced: true,
    contexts,
    options,
    correctId: "opt-correct",
    explanation: {
      zh: cleanGlossZh(aiData.note?.zh || aiData.noteZh) || baseQuiz.explanation?.zh || cZh,
      en: cleanGlossEn(aiData.note?.en || aiData.noteEn) || baseQuiz.explanation?.en || cEn
    }
  };
}
