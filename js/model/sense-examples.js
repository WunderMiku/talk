/* ============================================================
   talk. — Sense-level example helpers & anti-contamination
   batch planner/validator (keeps neighboring words strictly
   isolated during wordbook batch sense-example generation)
   ============================================================ */

import { hasCJK, normalizeWord } from "../core/utils.js";
import { buildTermPattern } from "../core/inflect.js";

export const SENSE_BATCH_MAX_WORDS = 4;
export const SENSE_BATCH_MAX_ITEMS = 12;

const STOP_PARTS = new Set([
  "a", "an", "the", "of", "in", "on", "to", "for", "at", "by", "with", "from", "up", "out", "off", "down", "into", "over", "as", "be", "is", "are"
]);

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenForms(rawToken) {
  const w = String(rawToken || "").trim().toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, "");
  if (!w) return [];
  const forms = new Set([w]);
  if (w.length >= 3) {
    forms.add(`${w}s`);
    forms.add(`${w}es`);
    forms.add(`${w}ed`);
    forms.add(`${w}ing`);
    forms.add(`${w}er`);
    forms.add(`${w}est`);
  }
  if (w.endsWith("e") && w.length >= 3) {
    const stem = w.slice(0, -1);
    forms.add(`${w}d`);
    forms.add(`${w}r`);
    forms.add(`${stem}ing`);
    forms.add(`${stem}ion`);
  }
  if (w.endsWith("y") && w.length >= 3 && !/[aeiou]y$/.test(w)) {
    const stem = w.slice(0, -1);
    forms.add(`${stem}ies`);
    forms.add(`${stem}ied`);
    forms.add(`${stem}ier`);
    forms.add(`${stem}iest`);
    forms.add(`${stem}ily`);
  }
  if (w.endsWith("f") && w.length >= 3) forms.add(`${w.slice(0, -1)}ves`);
  if (w.endsWith("fe") && w.length >= 4) forms.add(`${w.slice(0, -2)}ves`);
  if (/[bcdfghjklmnpqrstvwxyz]$/.test(w) && w.length >= 3 && w.length <= 7 && /[aeiou][bcdfghjklmnpqrstvwxyz]$/.test(w)) {
    const last = w[w.length - 1];
    if (!/[wxy]/.test(last)) {
      forms.add(`${w}${last}ed`);
      forms.add(`${w}${last}ing`);
      forms.add(`${w}${last}er`);
      forms.add(`${w}${last}est`);
    }
  }
  return Array.from(forms);
}

/**
 * Checks whether `word` (or a natural English inflection / stem variant)
 * genuinely appears inside `sentence` at word boundaries.
 */
export function wordAppearsInSentence(word, sentence) {
  const cleanWord = String(word || "").trim().toLowerCase();
  const text = String(sentence || "").trim();
  if (!cleanWord || !text) return false;
  const lower = text.toLowerCase();

  // Multi-word / hyphenated target: accept inflected phrase or all content words present.
  const parts = cleanWord.split(/[\s-]+/).filter(Boolean);
  if (parts.length > 1) {
    if (lower.includes(cleanWord)) return true;
    const chunkRe = buildTermPattern(cleanWord, "chunk");
    if (chunkRe && chunkRe.test(text)) return true;
    const contentParts = parts.filter((p) => p.length >= 2 && !STOP_PARTS.has(p));
    const required = contentParts.length ? contentParts : parts;
    return required.every((part) => wordAppearsInSentence(part, text));
  }

  const wordRe = buildTermPattern(cleanWord, "word");
  if (wordRe && wordRe.test(text)) return true;

  const forms = tokenForms(cleanWord);
  for (const form of forms) {
    if (new RegExp(`(?<![a-z0-9])${escapeRegExp(form)}(?![a-z0-9])`, "i").test(lower)) {
      return true;
    }
  }
  // Longer words (>= 5 chars): allow morphological derivation sharing >= 5-char stem (e.g. "depreciate" -> "depreciation").
  if (cleanWord.length >= 5) {
    const stemLen = Math.max(4, cleanWord.length - (cleanWord.endsWith("e") ? 2 : 1));
    const stem = cleanWord.slice(0, stemLen);
    if (stem.length >= 4 && new RegExp(`(?<![a-z0-9])${escapeRegExp(stem)}[a-z]{0,5}(?![a-z0-9])`, "i").test(lower)) {
      return true;
    }
  }
  return false;
}

export function normalizeSenseExample(raw, { pureEn = false } = {}) {
  if (!raw) return null;
  if (typeof raw === "string") {
    const en = raw.trim();
    return en ? { en, zh: "" } : null;
  }
  if (typeof raw !== "object") return null;
  const en = String(raw.en || raw.sentence || raw.example || raw.text || "").trim();
  if (!en) return null;
  const zh = pureEn ? "" : String(raw.zh || raw.translation || "").trim();
  return { en, zh };
}

export function wordPosGroupsOf(word) {
  if (!word || typeof word !== "object") return [];
  const groups = Array.isArray(word.posGroups) ? word.posGroups.filter((g) => g && Array.isArray(g.senses) && g.senses.length) : [];
  if (groups.length) return groups;
  const senses = Array.isArray(word.senses) ? word.senses.filter(Boolean) : [];
  return senses.length ? [{ pos: word.pos || "", senses }] : [];
}

/**
 * Counts how many senses in a word entry lack a usable example sentence.
 */
export function countMissingSenseExamples(word) {
  let missing = 0;
  for (const group of wordPosGroupsOf(word)) {
    for (const sense of group.senses) {
      if (!sense?.example?.en) missing += 1;
    }
  }
  return missing;
}

/**
 * Collects missing sense-example tasks from an array of cached word entries and
 * partitions them into small, isolated micro-batches (<= maxWords words and
 * <= maxItems senses per batch) to prevent LLM cross-word context bleed.
 */
export function buildMissingSenseBatches(words, {
  maxWords = SENSE_BATCH_MAX_WORDS,
  maxItems = SENSE_BATCH_MAX_ITEMS
} = {}) {
  const safeMaxWords = Math.max(1, Number(maxWords) || SENSE_BATCH_MAX_WORDS);
  const safeMaxItems = Math.max(1, Number(maxItems) || SENSE_BATCH_MAX_ITEMS);
  const wordTasksList = [];

  for (const word of Array.isArray(words) ? words : []) {
    if (!word || !word.word) continue;
    const wordKey = normalizeWord(word.word);
    if (!wordKey) continue;
    const groups = wordPosGroupsOf(word);
    const items = [];
    groups.forEach((group, groupIndex) => {
      (group.senses || []).forEach((sense, senseIndex) => {
        if (sense?.example?.en) return;
        const senseEn = String(sense?.en || "").trim();
        const senseZh = String(sense?.zh || "").trim();
        if (!senseEn && !senseZh) return;
        items.push({
          word: String(word.word).trim(),
          wordKey,
          pos: String(group.pos || word.pos || "").trim(),
          groupIndex,
          senseIndex,
          senseEn,
          senseZh
        });
      });
    });
    if (items.length) wordTasksList.push({ wordKey, word: String(word.word).trim(), items });
  }

  const batches = [];
  let curItems = [];
  let curWordCount = 0;

  const flush = () => {
    if (!curItems.length) return;
    // Assign batch-scoped deterministic IDs so each word/sense is unambiguously anchored.
    const wordIdxMap = new Map();
    let nextWordIdx = 0;
    const anchored = curItems.map((item) => {
      if (!wordIdxMap.has(item.wordKey)) wordIdxMap.set(item.wordKey, nextWordIdx++);
      const wi = wordIdxMap.get(item.wordKey);
      return {
        ...item,
        id: `w${wi}_g${item.groupIndex}_s${item.senseIndex}`
      };
    });
    batches.push(anchored);
    curItems = [];
    curWordCount = 0;
  };

  for (const entry of wordTasksList) {
    // If adding this word would exceed either word limit or item limit, flush first.
    if (curItems.length && (curWordCount + 1 > safeMaxWords || curItems.length + entry.items.length > safeMaxItems)) {
      flush();
    }
    // Single word with unusually many senses (> maxItems): slice cleanly on its own.
    if (entry.items.length > safeMaxItems) {
      for (let i = 0; i < entry.items.length; i += safeMaxItems) {
        curItems = entry.items.slice(i, i + safeMaxItems);
        curWordCount = 1;
        flush();
      }
      continue;
    }
    curItems.push(...entry.items);
    curWordCount += 1;
  }
  flush();
  return batches;
}

function normalizeSentenceSig(sentence) {
  return String(sentence || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isDistinctPeerWord(otherWord, ownWord) {
  const a = String(otherWord || "").trim().toLowerCase();
  const b = String(ownWord || "").trim().toLowerCase();
  if (!a || !b || a === b) return false;
  if (a.length < 4) return false;
  if (b.includes(a) || a.includes(b)) return false;
  return true;
}

/**
 * Validates raw batch model output against the exact requested tasks and rejects
 * any mismatched ID, wrong word echo, missing target word, cross-word bleed,
 * or duplicate sentence reused across two different words.
 */
export function validateBatchSenseExamples(tasks, rawResults, { pureEn = false } = {}) {
  const taskById = new Map();
  const allBatchWords = new Set();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task?.id) continue;
    taskById.set(task.id, task);
    if (task.word) allBatchWords.add(String(task.word).trim().toLowerCase());
  }

  const rows = Array.isArray(rawResults)
    ? rawResults
    : Array.isArray(rawResults?.results)
      ? rawResults.results
      : Array.isArray(rawResults?.items)
        ? rawResults.items
        : [];

  const accepted = new Map();
  const rejected = [];
  const seenSentenceOwner = new Map();

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const id = String(row.id || "").trim();
    const task = taskById.get(id);
    if (!task) {
      rejected.push({ id, word: String(row.word || ""), reason: "unknown-id" });
      continue;
    }
    if (accepted.has(id)) {
      rejected.push({ id, word: task.word, reason: "duplicate-id" });
      continue;
    }
    const echoedWord = String(row.word || "").trim();
    if (echoedWord && normalizeWord(echoedWord) !== task.wordKey) {
      rejected.push({ id, word: task.word, reason: "word-mismatch" });
      continue;
    }
    const ex = normalizeSenseExample(row.example || row, { pureEn });
    if (!ex || !ex.en) {
      rejected.push({ id, word: task.word, reason: "empty-example" });
      continue;
    }
    if (hasCJK(ex.en) || ex.en.length < 8 || ex.en.length > 260 || ex.en.split(/\s+/).filter(Boolean).length < 3) {
      rejected.push({ id, word: task.word, reason: "invalid-sentence" });
      continue;
    }
    if (!wordAppearsInSentence(task.word, ex.en)) {
      rejected.push({ id, word: task.word, reason: "missing-target-word" });
      continue;
    }

    // Cross-word bleed guard: reject if sentence weaves in another distinctive (>=5 chars)
    // target word from the same batch, or packs 2+ shorter peer target words together.
    let strongPeerHits = 0;
    let shortPeerHits = 0;
    for (const peer of allBatchWords) {
      if (!isDistinctPeerWord(peer, task.word)) continue;
      if (!wordAppearsInSentence(peer, ex.en)) continue;
      if (peer.length >= 5) strongPeerHits += 1;
      else shortPeerHits += 1;
    }
    if (strongPeerHits >= 1 || shortPeerHits >= 2) {
      rejected.push({ id, word: task.word, reason: "cross-word-bleed" });
      continue;
    }

    // Cross-word duplicate sentence guard: two different words must never receive the same sentence.
    const sig = normalizeSentenceSig(ex.en);
    const prevOwner = seenSentenceOwner.get(sig);
    if (prevOwner && prevOwner !== task.wordKey) {
      rejected.push({ id, word: task.word, reason: "duplicate-across-words" });
      continue;
    }
    seenSentenceOwner.set(sig, task.wordKey);
    accepted.set(id, ex);
  }

  return { accepted, rejected };
}

/**
 * Applies validated sense example(s) onto a word object in-place without
 * clobbering existing examples or unrelated fields. Returns count applied.
 */
export function applySenseExampleToWord(word, groupIndex, senseIndex, example) {
  if (!word || !example?.en) return false;
  const groups = wordPosGroupsOf(word);
  const group = groups[groupIndex];
  const sense = group?.senses?.[senseIndex];
  if (!sense) return false;
  sense.example = { en: example.en, zh: example.zh || "" };
  // Keep legacy top-level word.senses synced with primary posGroups[0].senses.
  if (groupIndex === 0 && Array.isArray(word.senses) && word.senses[senseIndex]) {
    word.senses[senseIndex].example = { en: example.en, zh: example.zh || "" };
  }
  return true;
}
