/* ============================================================
   talk. — Pure model payload normalizers (word / chunk / sentence)
   Keeps schema normalization deterministic and directly unit-testable.
   ============================================================ */

import { asArray, cleanDisplayChunk, cleanDisplayWord, hasCJK, normalizeChunk, normalizeStrings, normalizeWord, posAbbr } from "../core/utils.js";
import { wordsInflectionMatch } from "../core/inflect.js";

// Model sometimes echoes a parameter value (e.g. "standard") instead of the requested word.
// Only that narrow mistake is treated as a hallucination; inflections and irregular forms
// (went -> go, mice -> mouse) are legitimate answers and must pass.
export const PARAM_WORDS = new Set(["standard", "detail", "fast", "deep", "word", "query", "json", "english", "chinese"]);

export function isHallucinatedWord(returnedWord, requestedWord) {
  const got = normalizeWord(returnedWord);
  const req = normalizeWord(requestedWord);
  if (!got || !req || got === req) return false;
  return PARAM_WORDS.has(got) && !PARAM_WORDS.has(req);
}

export const PROTECTED_SPELLING = new Set([
  "google", "standard", "apple", "amazon", "microsoft", "openai", "qwen",
  "deepseek", "github", "android", "iphone", "chatgpt", "twitter", "youtube"
]);

export const CHUNK_FORMS = ["idiom", "phrasal-verb", "collocation", "chunk-skeleton"];
export const STRUCTURE_KINDS = ["main", "clause", "phrase", "modifier"];
export const SEGMENT_ROLES = ["theme", "rheme", "focus", "modifier"];
export const SEGMENT_ROLE_LABELS = { theme: "起点", rheme: "推进", focus: "焦点", modifier: "背景" };

export function unwrapModel(raw) {
  if (!raw || typeof raw !== "object") return {};
  if (raw.data && typeof raw.data === "object") return raw.data;
  if (raw.result && typeof raw.result === "object") return raw.result;
  return raw;
}

export function normalizeSpelling(value, fallbackWord = "") {
  if (!value || typeof value !== "object") return null;
  const input = String(value.input || value.query || "").trim();
  const corrected = String(value.corrected || value.correction || value.word || fallbackWord || "").trim();
  if (!input || !corrected) return null;
  // Multi-word input is a phrase/idiom, never a spelling mistake.
  if (/\s/.test(input.trim())) return null;
  const changed = value.changed !== undefined
    ? Boolean(value.changed)
    : normalizeWord(input) !== normalizeWord(corrected);
  const inputKey = normalizeWord(input);
  if (!changed || inputKey === normalizeWord(corrected)) return null;
  const confidence = Number(value.confidence || 0);
  if (PROTECTED_SPELLING.has(inputKey)) return null;
  const rawNote = String(value.note || value.reason || "").trim();
  const rawNoteEn = String(value.noteEn || value.note_en || "").trim();
  return {
    input,
    corrected,
    confidence,
    note: hasCJK(rawNote) ? rawNote : (rawNoteEn ? rawNote : ""),
    noteEn: rawNoteEn || (!hasCJK(rawNote) ? rawNote : "")
  };
}

export function localizeTimelineWhen(value) {
  const text = String(value || "").trim();
  if (!text || /[\u3400-\u9fff]/.test(text)) return text;
  const lower = text.toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
  const map = {
    "old english": "古英语时期",
    "middle english": "中古英语时期",
    "early modern english": "早期现代英语",
    "modern english": "现代英语",
    "ancient greek": "古希腊时期",
    "latin": "拉丁语时期",
    "old norse": "古诺斯语时期",
    "proto germanic": "原始日耳曼语时期",
    "today": "今天",
    "present": "今天",
    "now": "今天"
  };
  if (map[lower]) return map[lower];
  let match = lower.match(/^(early|mid|late)?\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+century$/);
  if (match) {
    const prefix = match[1] === "early" ? "早期" : match[1] === "mid" ? "中期" : match[1] === "late" ? "晚期" : "";
    return `${match[2]} 世纪${prefix}`;
  }
  match = lower.match(/^(?:c\.?\s*)?(\d{3,4})$/);
  if (match) return `${match[1]} 年`;
  match = lower.match(/^(?:before|prior to)\s+(\d{3,4})$/);
  if (match) return `${match[1]} 年以前`;
  match = lower.match(/^(\d{3,4})\s*[-–—]\s*(\d{3,4})$/);
  if (match) return `${match[1]}–${match[2]} 年`;
  return text;
}

export function normalizeOrigin(value) {
  if (!value || typeof value !== "object") return null;
  const stages = asArray(value.stages).map((stage) => {
    const rawWhen = String(stage.when || stage.time || stage.period || "").trim();
    const rawWhenEn = String(stage.whenEn || stage.when_en || "").trim();
    const rawLabel = String(stage.label || stage.title || "").trim();
    const rawLabelEn = String(stage.labelEn || stage.label_en || "").trim();
    const rawText = String(stage.text || stage.description || "").trim();
    const rawTextEn = String(stage.textEn || stage.text_en || "").trim();
    return {
      when: localizeTimelineWhen(rawWhen),
      whenEn: rawWhenEn || (!hasCJK(rawWhen) ? rawWhen : ""),
      label: hasCJK(rawLabel) ? rawLabel : (rawLabelEn ? rawLabel : ""),
      labelEn: rawLabelEn || (!hasCJK(rawLabel) ? rawLabel : ""),
      text: hasCJK(rawText) ? rawText : (rawTextEn ? rawText : ""),
      textEn: rawTextEn || (!hasCJK(rawText) ? rawText : "")
    };
  }).filter((stage) => stage.when || stage.whenEn || stage.text || stage.textEn);
  const rawRoot = String(value.root || value.rootWord || "").trim();
  const rawRootEn = String(value.rootEn || value.root_en || "").trim();
  const rawOrig = String(value.original || value.originalMeaning || "").trim();
  const rawOrigEn = String(value.originalEn || value.original_en || "").trim();
  const rawStory = String(value.story || value.etymology || "").trim();
  const rawStoryEn = String(value.storyEn || value.story_en || "").trim();
  const origin = {
    root: rawRoot,
    rootEn: rawRootEn || (!hasCJK(rawRoot) ? rawRoot : ""),
    original: hasCJK(rawOrig) ? rawOrig : (rawOrigEn ? rawOrig : ""),
    originalEn: rawOrigEn || (!hasCJK(rawOrig) ? rawOrig : ""),
    story: hasCJK(rawStory) ? rawStory : (rawStoryEn ? rawStory : ""),
    storyEn: rawStoryEn || (!hasCJK(rawStory) ? rawStory : ""),
    stages
  };
  return origin.root || origin.rootEn || origin.story || origin.storyEn || origin.original || origin.originalEn || stages.length ? origin : null;
}

export function normalizeSenses(value) {
  return asArray(value).map((item) => {
    if (typeof item === "string") return { en: item, zh: "", tag: "", tagEn: "", example: null };
    const en = String(item.en || item.definition || item.meaning || "").trim();
    const rawZh = String(item.zh || item.translation || item.meaningZh || "").trim();
    const rawTag = String(item.tag || item.label || "").trim();
    const rawTagEn = String(item.tagEn || item.tag_en || "").trim();
    const rawEx = item.example && typeof item.example === "object"
      ? item.example
      : (typeof item.example === "string" ? { en: item.example, zh: "" } : null);
    const exEn = String(rawEx?.en || rawEx?.sentence || rawEx?.text || "").trim();
    const exZh = String(rawEx?.zh || rawEx?.translation || "").trim();
    const example = exEn ? { en: exEn, zh: exZh } : null;
    return {
      en: en || (!hasCJK(rawZh) ? rawZh : ""),
      zh: rawZh,
      tag: rawTag,
      tagEn: rawTagEn || (!hasCJK(rawTag) ? rawTag : ""),
      ...(example ? { example } : {})
    };
  }).filter((item) => item.en || item.zh);
}

export function normalizePosGroups(value, fallbackPos, fallbackSenses) {
  const groups = asArray(value).map((item) => {
    if (!item || typeof item !== "object") return null;
    const senses = normalizeSenses(item.senses || item.meanings || item.definitions);
    if (!senses.length) return null;
    return {
      pos: String(item.pos || item.partOfSpeech || "").trim().toLowerCase(),
      senses
    };
  }).filter(Boolean);
  if (!groups.length) {
    groups.push({ pos: String(fallbackPos || "").trim().toLowerCase(), senses: fallbackSenses });
  }
  const wanted = String(fallbackPos || "").trim().toLowerCase();
  const mainIndex = groups.findIndex((group) => group.pos === wanted);
  if (mainIndex > 0) {
    const [main] = groups.splice(mainIndex, 1);
    groups.unshift(main);
  }
  return groups;
}

export function normalizeRelations(value) {
  return asArray(value).map((item) => {
    if (typeof item === "string") return { word: item, pos: "", gloss: "", zh: "", glossEn: "" };
    const rawGloss = String(item.gloss || item.meaning || item.definition || item.nuance || "").trim();
    const rawZh = String(item.zh || item.glossZh || item.meaningZh || item.translation || "").trim();
    const rawEn = String(item.glossEn || item.gloss_en || item.en || "").trim();
    const zh = hasCJK(rawZh) ? rawZh : (hasCJK(rawGloss) ? rawGloss : "");
    const glossEn = rawEn || (!hasCJK(rawGloss) ? rawGloss : (!hasCJK(rawZh) ? rawZh : ""));
    return {
      word: String(item.word || item.term || item.text || ""),
      pos: posAbbr(item.pos || item.partOfSpeech || ""),
      gloss: rawGloss || zh || glossEn,
      zh,
      glossEn
    };
  }).filter((item) => item.word);
}

export function normalizeExample(item) {
  if (!item) return null;
  if (typeof item === "string") return { en: item, zh: "", source: "" };
  return {
    en: String(item.en || item.sentence || item.text || item.example || ""),
    zh: String(item.zh || item.translation || ""),
    source: String(item.source || "")
  };
}

export function normalizeExamples(value) {
  return asArray(value).map((item) => normalizeExample(item)).filter((item) => item?.en);
}

export function normalizeExamplesByTheme(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out = {};
  for (const [id, list] of Object.entries(value)) {
    const examples = normalizeExamples(list);
    if (examples.length) out[id] = examples;
  }
  return Object.keys(out).length ? out : null;
}

export function normalizeKeyWords(value) {
  return asArray(value).map((item) => {
    if (typeof item === "string") {
      return {
        word: item,
        surface: item,
        phonetic: "",
        pos: "",
        meaning: "",
        meaningZh: "",
        why: "",
        whyEn: "",
        level: "",
        sentenceIndex: 0,
        family: [],
        synonyms: [],
        antonyms: [],
        example: null,
        externalExample: null
      };
    }
    const word = String(item.word || item.term || item.surface || "").trim();
    const exampleRaw = item.example || item.examples;
    const example = Array.isArray(exampleRaw) ? exampleRaw[0] : exampleRaw;
    const rawWhy = String(item.why || item.whyItMatters || item.nuance || "").trim();
    const rawWhyEn = String(item.whyEn || item.why_en || "").trim();
    return {
      word,
      surface: String(item.surface || item.text || word),
      phonetic: String(item.phonetic || item.ipa || ""),
      pos: String(item.pos || item.partOfSpeech || ""),
      meaning: String(item.meaning || item.definition || item.meaningInContext || ""),
      meaningZh: String(item.meaningZh || item.meaning_zh || item.zh || ""),
      why: hasCJK(rawWhy) ? rawWhy : (rawWhyEn ? rawWhy : ""),
      whyEn: rawWhyEn || (!hasCJK(rawWhy) ? rawWhy : ""),
      level: String(item.level || item.stage || "").trim().toLowerCase(),
      sentenceIndex: Number.isFinite(Number(item.sentenceIndex)) ? Number(item.sentenceIndex) : 0,
      family: normalizeRelations(item.family || item.derivatives),
      synonyms: normalizeRelations(item.synonyms),
      antonyms: normalizeRelations(item.antonyms),
      example: normalizeExample(example),
      externalExample: normalizeExample(item.externalExample || item.outsideExample || item.extraExample)
    };
  }).filter((item) => item.word);
}

/* The sentence tree is model-authored. The client only normalises it so a
   partial or malformed tree still renders, and so a future node kind can be
   added without breaking old data. */
export function normalizeStructureNodes(value, depth = 0, out = { count: 0 }) {
  if (!Array.isArray(value) || depth > 4) return [];
  return value.map((node, index) => {
    if (!node || typeof node !== "object") return null;
    const text = String(node.text || node.en || "").trim();
    if (!text) return null;
    out.count += 1;
    const kind = STRUCTURE_KINDS.includes(node.kind) ? node.kind : (depth === 0 ? "main" : "clause");
    const children = normalizeStructureNodes(node.children || node.items, depth + 1, out);
    const rawLabel = String(node.label || node.role || "").trim();
    const rawLabelEn = String(node.labelEn || node.label_en || "").trim();
    const rawRole = String(node.role || node.function || "").trim();
    const rawRoleEn = String(node.roleEn || node.role_en || "").trim();
    const rawGloss = String(node.gloss || node.meaningZh || node.zh || "").trim();
    const rawGlossEn = String(node.glossEn || node.gloss_en || "").trim();
    const rawNote = String(node.note || node.explain || "").trim();
    const rawNoteEn = String(node.noteEn || node.note_en || "").trim();
    return {
      id: String(node.id || `n${depth}-${index}`),
      kind,
      depth,
      anchor: String(node.anchor || node.attachAfter || "").trim(),
      label: hasCJK(rawLabel) ? rawLabel : (rawLabelEn ? rawLabel : ""),
      labelEn: rawLabelEn || (!hasCJK(rawLabel) ? rawLabel : ""),
      text,
      role: hasCJK(rawRole) ? rawRole : (rawRoleEn ? rawRole : ""),
      roleEn: rawRoleEn || (!hasCJK(rawRole) ? rawRole : ""),
      gloss: hasCJK(rawGloss) ? rawGloss : (rawGlossEn ? rawGloss : ""),
      glossEn: rawGlossEn || (!hasCJK(rawGloss) ? rawGloss : ""),
      note: hasCJK(rawNote) ? rawNote : (rawNoteEn ? rawNote : ""),
      noteEn: rawNoteEn || (!hasCJK(rawNote) ? rawNote : ""),
      children
    };
  }).filter(Boolean);
}

export function normalizeStructureTree(value) {
  if (!value) return [];
  if (Array.isArray(value)) return normalizeStructureNodes(value);
  if (typeof value !== "object") return [];
  const nodes = value.tree || value.nodes || value.root;
  if (Array.isArray(nodes)) return normalizeStructureNodes(nodes);
  if (nodes && typeof nodes === "object") return normalizeStructureNodes([nodes]);
  return [];
}

export function splitSentences(text) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value) return [];
  const ABBR = /^(mr|mrs|ms|dr|prof|st|jr|sr|vs|etc|e\.g|i\.e|fig|no|approx|dept|est|al)$/i;
  const edges = /[.!?。！？…]["”’')」』]?$/;
  const mergePiece = (prev, next) => {
    if (!prev) return next;
    const bare = prev.replace(/[)"”’」』]+$/, "");
    const lastWord = (bare.split(/[\s(]/).pop() || "").replace(/\.$/, "");
    if (ABBR.test(lastWord)) return `${prev} ${next}`;
    if (/^[A-Z]$/.test(lastWord)) return `${prev} ${next}`;
    if (!edges.test(bare)) return `${prev} ${next}`;
    return null;
  };
  const collect = (input) => {
    try {
      if (typeof Intl !== "undefined" && Intl.Segmenter) {
        const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
        return [...segmenter.segment(input)].map((item) => item.segment.trim()).filter(Boolean);
      }
    } catch (_) { /* fall through to the regex */ }
    return input.split(/(?<=[.!?。！？…])\s+|(?<=[。！？])/).map((item) => item.trim()).filter(Boolean);
  };
  const merged = [];
  collect(value).forEach((piece) => {
    if (!merged.length) { merged.push(piece); return; }
    const joined = mergePiece(merged[merged.length - 1], piece);
    if (joined) merged[merged.length - 1] = joined;
    else merged.push(piece);
  });
  return merged.map((item) => item.trim()).filter(Boolean).slice(0, 8);
}

export function normalizeContrast(value) {
  if (!value || typeof value !== "object" || !value.text) return null;
  const rawLabel = String(value.label || "").trim();
  const rawLabelEn = String(value.labelEn || value.label_en || "").trim();
  return {
    label: (hasCJK(rawLabel) ? rawLabel : "") || (!rawLabel ? "结构对照" : ""),
    labelEn: rawLabelEn || (!hasCJK(rawLabel) && rawLabel ? rawLabel : "Structure contrast"),
    text: String(value.text).trim(),
    zh: String(value.zh || "").trim()
  };
}

export function normalizeSegments(value, text = "") {
  const source = String(text || "").trim();
  if (!Array.isArray(value) || !source) return [];
  const items = value.map((item) => {
    const rawGloss = String(item?.gloss || "").trim();
    const rawGlossEn = String(item?.glossEn || item?.gloss_en || "").trim();
    return {
      text: String(item?.text ?? ""),
      role: SEGMENT_ROLES.includes(item?.role) ? item.role : "rheme",
      gloss: hasCJK(rawGloss) ? rawGloss : (rawGlossEn ? rawGloss : ""),
      glossEn: rawGlossEn || (!hasCJK(rawGloss) ? rawGloss : ""),
      chunk: String(item?.chunk || "").trim()
    };
  }).filter((item) => item.text.trim());
  // A one-word function segment ("was", "is", "of") makes a stub of a rule;
  // fold it into its neighbour so the tray always carries a phrase.
  const LONE_FUNCTION = /^(is|am|are|was|were|be|been|being|do|does|did|has|have|had|will|would|can|could|may|might|must|shall|should|of|to|in|on|at|by|for|with|and|but|or|so|that|which|who)$/i;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (!LONE_FUNCTION.test(String(item.text).trim())) continue;
    if (index > 0) {
      items[index - 1].text += item.text;
      items.splice(index, 1);
    } else if (items.length > 1) {
      items[1].text = item.text + items[1].text;
      items.splice(0, 1);
    }
  }
  if (items.length < 1 || items.length > 6) return [];
  const squeeze = (val) => String(val).replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
  const tail = (source.match(/[.!?…]+$/) || [""])[0];
  const body = tail ? source.slice(0, -tail.length) : source;
  const joined = squeeze(items.map((item) => item.text).join(""));
  if (joined === squeeze(source)) return items;
  if (joined !== squeeze(body)) return [];
  if (tail) items[items.length - 1].text += tail;
  return items;
}

export function normalizeSentenceParts(value) {
  if (!Array.isArray(value)) return [];
  return value.map((part) => {
    const text = String(part?.text || part?.sentence || "").trim();
    const index = Number.isInteger(part?.index) ? part.index : null;
    if (!text && index === null) return null;
    const rawSum = String(part.summary || "").trim();
    const rawSumEn = String(part.summaryEn || part.summary_en || "").trim();
    const rawOrd = String(part.orderNote || part.order_note || "").trim();
    const rawOrdEn = String(part.orderNoteEn || part.order_note_en || "").trim();
    return {
      text,
      index,
      translation: String(part.translation || "").trim(),
      summary: hasCJK(rawSum) ? rawSum : (rawSumEn ? rawSum : ""),
      summaryEn: rawSumEn || (!hasCJK(rawSum) ? rawSum : ""),
      tree: normalizeStructureTree(part.tree || part.structure),
      segments: normalizeSegments(part.segments, text),
      orderNote: hasCJK(rawOrd) ? rawOrd : (rawOrdEn ? rawOrd : ""),
      orderNoteEn: rawOrdEn || (!hasCJK(rawOrd) ? rawOrd : ""),
      contrast: normalizeContrast(part.contrast),
      keyWords: normalizeKeyWords(part.keyWords || part.key_words || part.words)
    };
  }).filter(Boolean);
}

export function alignSentenceParts(parts, pieces) {
  if (!pieces.length) return parts;
  const byText = new Map();
  parts.forEach((part, index) => {
    const key = normalizeWord(part.text);
    if (key && !byText.has(key)) byText.set(key, part);
    if (index < pieces.length && !byText.has(normalizeWord(pieces[index]))) byText.set(normalizeWord(pieces[index]), part);
  });
  return pieces.map((text, index) => {
    const key = normalizeWord(text);
    const hit = byText.get(key)
      || parts.find((part) => part.index === index || part.index === index + 1)
      || parts[index]
      || null;
    const matches = hit && (!hit.text || normalizeWord(hit.text) === key);
    return {
      text,
      translation: matches ? hit.translation || "" : "",
      summary: matches ? hit.summary || "" : "",
      summaryEn: matches ? hit.summaryEn || "" : "",
      tree: matches ? hit.tree || [] : [],
      segments: matches ? hit.segments || [] : [],
      orderNote: matches ? hit.orderNote || "" : "",
      orderNoteEn: matches ? hit.orderNoteEn || "" : "",
      contrast: matches ? hit.contrast || null : null,
      keyWords: matches ? hit.keyWords || [] : [],
      incomplete: Boolean(hit && !matches)
    };
  });
}

function splitBi(zhRaw, enRaw) {
  const z = String(zhRaw || "").trim();
  const e = String(enRaw || "").trim();
  return {
    zh: hasCJK(z) ? z : (e ? z : ""),
    en: e || (!hasCJK(z) ? z : "")
  };
}

const COLLOCATION_CAP = { fast: 3, standard: 5, deep: 6 };
const RELATED_CAP = 12;

function capUniqueStrings(list, limit) {
  const arr = asArray(list);
  const seen = new Set();
  const out = [];
  for (let i = 0; i < arr.length; i += 1) {
    const raw = arr[i];
    const text = typeof raw === "string" ? raw : String(raw?.word || raw?.text || raw?.value || "");
    const clean = text.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (limit > 0 && out.length >= limit) break;
  }
  return out;
}

function capCollocations(list, detail = "standard") {
  return capUniqueStrings(list, COLLOCATION_CAP[detail] || COLLOCATION_CAP.standard);
}

export function capRelated(list, limit = RELATED_CAP) {
  return capUniqueStrings(list, limit);
}

export function normalizeModelWord(raw, fallbackWord, detail = "standard") {
  const base = unwrapModel(raw);
  const senses = normalizeSenses(base.senses);
  const posGroups = normalizePosGroups(base.posGroups, base.pos || base.partOfSpeech, senses);
  const mainGroup = posGroups[0] || { pos: "", senses };
  const mainSenses = mainGroup.senses.length ? mainGroup.senses : senses;
  const first = mainSenses[0] || {};
  const word = cleanDisplayWord(base.word || base.headword || fallbackWord || "");
  if (!word) throw new Error("模型返回的内容里没有词头。");
  const rawTrans = String(base.translation || first.zh || "").trim();
  const rawShort = String(base.short || base.definition || first.en || "").trim();
  const notePair = splitBi(base.note || base.usageNote, base.noteEn || base.note_en);
  const memPair = splitBi(base.memory || base.memoryHook, base.memoryEn || base.memory_en);
  const result = {
    word,
    phonetic: String(base.phonetic || base.ipa || ""),
    pos: String(base.pos || base.partOfSpeech || mainGroup.pos || ""),
    level: String(base.level || "—"),
    register: String(base.register || "common"),
    short: rawShort || (!hasCJK(rawTrans) ? rawTrans : ""),
    translation: hasCJK(rawTrans) ? rawTrans : "",
    note: notePair.zh,
    noteEn: notePair.en,
    senses: mainSenses.length ? mainSenses : [{ en: String(base.definition || ""), zh: String(base.translation || ""), tag: "", tagEn: "" }],
    posGroups,
    family: normalizeRelations(base.family || base.derivatives),
    synonyms: normalizeRelations(base.synonyms),
    antonyms: normalizeRelations(base.antonyms),
    examples: normalizeExamples(base.examples),
    examplesByTheme: normalizeExamplesByTheme(base.examplesByTheme || base.examples_by_theme),
    collocations: capCollocations(base.collocations, detail),
    memory: memPair.zh,
    memoryEn: memPair.en,
    related: capRelated(base.related),
    origin: normalizeOrigin(base.origin || base.etymology),
    spelling: normalizeSpelling(base.spelling || base.correction, base.word || fallbackWord)
  };
  if (result.spelling?.corrected) result.word = cleanDisplayWord(result.spelling.corrected) || result.word;
  if (!result.short) result.short = "";
  return result;
}

export function normalizeModelSentence(raw, fallbackSentence) {
  const base = unwrapModel(raw);
  const text = String(base.text || base.sentence || fallbackSentence || "").trim();
  let keyWords = normalizeKeyWords(base.keyWords || base.key_words || base.words);
  const sentences = normalizeSentenceParts(base.sentences || base.parts);
  if (sentences.length) {
    const bySentence = new Map();
    keyWords.forEach((item) => {
      const index = Number(item.sentenceIndex) || 0;
      if (!index) return;
      if (!bySentence.has(index)) bySentence.set(index, []);
      bySentence.get(index).push(item);
    });
    sentences.forEach((part, index) => {
      if (!part.keyWords?.length) part.keyWords = bySentence.get(index + 1) || bySentence.get(part.index || -1) || [];
    });
  }
  if (!keyWords.length && sentences.length) {
    const seen = new Set();
    keyWords = sentences.flatMap((part, index) => part.keyWords.map((item) => ({ ...item, sentenceIndex: index })))
      .filter((item) => {
        const key = `${normalizeWord(item.word)}:${item.sentenceIndex}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);
  }
  if (!text) throw new Error("模型返回的内容里没有原句。");
  const joinedTranslation = sentences.map((part) => part.translation).filter(Boolean).join(" ");
  const tonePair = splitBi(base.tone, base.toneEn || base.tone_en);
  const rawStruct = typeof base.structure === "string" ? base.structure : String(base.structure?.note || "");
  const structPair = splitBi(rawStruct, base.structureEn || base.structure_en);
  const sumPair = splitBi(base.summary || base.gist, base.summaryEn || base.summary_en);
  const synPair = splitBi(base.syntax, base.syntaxEn || base.syntax_en);
  const ordPair = splitBi(base.orderNote || base.order_note, base.orderNoteEn || base.order_note_en);
  // A sentence with no key words is still a valid page (short or plain
  // sentences happen); only a missing sentence is fatal.
  return {
    id: `model-${Date.now()}`,
    text,
    translation: String(base.translation || joinedTranslation || ""),
    tone: tonePair.zh,
    toneEn: tonePair.en,
    structure: structPair.zh,
    structureEn: structPair.en,
    summary: sumPair.zh,
    summaryEn: sumPair.en,
    syntax: synPair.zh,
    syntaxEn: synPair.en,
    segments: normalizeSegments(base.segments, text),
    orderNote: ordPair.zh,
    orderNoteEn: ordPair.en,
    contrast: normalizeContrast(base.contrast),
    tree: normalizeStructureTree(base.tree || base.structureTree || (base.structure && base.structure.tree)),
    sentences,
    keyWords,
    source: "语境分析",
    sourceType: "model"
  };
}

export function ensureChunk(raw) {
  if (!raw) return null;
  const chunk = cleanDisplayChunk(raw.chunk || raw.query || raw.word || "");
  if (!chunk) return null;
  const form = CHUNK_FORMS.includes(raw.form) ? raw.form : "collocation";
  const senses = (Array.isArray(raw.senses) ? raw.senses : [])
    .map((sense) => {
      const whenPair = splitBi(sense?.when || sense?.usage, sense?.whenEn || sense?.when_en);
      return {
        zh: String(sense?.zh || sense?.translation || "").trim(),
        en: String(sense?.en || sense?.definition || "").trim(),
        when: whenPair.zh,
        whenEn: whenPair.en
      };
    })
    .filter((sense) => sense.zh || sense.en)
    .slice(0, 3);
  const keyWords = (Array.isArray(raw.keyWords) ? raw.keyWords : [])
    .map((item) => {
      const glossPair = splitBi(item?.gloss || item?.zh, item?.glossEn || item?.gloss_en);
      const whyPair = splitBi(item?.why, item?.whyEn || item?.why_en);
      return {
        word: String(item?.word || "").trim(),
        pos: posAbbr(item?.pos),
        gloss: glossPair.zh || glossPair.en,
        zh: glossPair.zh,
        glossEn: glossPair.en,
        why: whyPair.zh,
        whyEn: whyPair.en
      };
    })
    .filter((item) => item.word && chunk.toLowerCase().includes(item.word.toLowerCase()))
    .slice(0, 2);
  const example = (value) => {
    if (!value || (!value.en && !value.zh)) return null;
    return { en: String(value.en || "").trim(), zh: String(value.zh || "").trim() };
  };
  const slots = (Array.isArray(raw.slots) ? raw.slots : [])
    .map((item) => {
      const rolePair = splitBi(item?.role || item?.why, item?.roleEn || item?.role_en);
      return {
        slot: String(item?.slot || "").trim(),
        role: rolePair.zh,
        roleEn: rolePair.en,
        example: example(item?.example)
      };
    })
    .filter((item) => item.slot)
    .slice(0, 3);
  const variants = (Array.isArray(raw.variants) ? raw.variants : [])
    .map((item) => ({
      form: String(item?.form || "").trim(),
      example: example(item?.example)
    }))
    .filter((item) => item.form)
    .slice(0, 3);
  const origStory = splitBi(raw.origin?.story, raw.origin?.storyEn || raw.origin?.story_en);
  const origEra = splitBi(raw.origin?.era, raw.origin?.eraEn || raw.origin?.era_en);
  const origin = raw.origin && (origStory.zh || origStory.en || origEra.zh || origEra.en)
    ? { story: origStory.zh, storyEn: origStory.en, era: origEra.zh, eraEn: origEra.en }
    : null;
  const notePair = splitBi(raw.note, raw.noteEn || raw.note_en);
  const rawTrans = String(raw.translation || senses[0]?.zh || "").trim();
  const rawShort = String(raw.short || senses[0]?.en || "").trim();
  return {
    kind: "chunk",
    chunk,
    form,
    phonetic: String(raw.phonetic || "").trim(),
    translation: hasCJK(rawTrans) ? rawTrans : "",
    short: rawShort || (!hasCJK(rawTrans) ? rawTrans : ""),
    register: String(raw.register || "neutral").trim(),
    note: notePair.zh,
    noteEn: notePair.en,
    senses,
    keyWords,
    slots,
    variants,
    origin,
    examples: normalizeExamples(raw.examples).slice(0, 4),
    cached: Boolean(raw.cached),
    source: raw.source || ""
  };
}

export function ensureWord(raw) {
  if (!raw) return null;
  const senses = Array.isArray(raw.senses) && raw.senses.length
    ? normalizeSenses(raw.senses)
    : [{ en: String(raw.short || raw.definition || ""), zh: String(raw.translation || ""), tag: "", tagEn: "" }];
  const posGroups = normalizePosGroups(raw.posGroups, raw.pos || raw.partOfSpeech, senses);
  const mainGroup = posGroups[0] || { pos: "", senses };
  const mainSenses = mainGroup.senses.length ? mainGroup.senses : senses;
  const notePair = splitBi(raw.note, raw.noteEn || raw.note_en);
  const memPair = splitBi(raw.memory, raw.memoryEn || raw.memory_en);
  const rawTrans = String(raw.translation || mainSenses[0]?.zh || "").trim();
  const rawShort = String(raw.short || mainSenses[0]?.en || "").trim();

  return {
    ...raw,
    word: String(raw.word || ""),
    phonetic: String(raw.phonetic || raw.ipa || ""),
    pos: String(raw.pos || raw.partOfSpeech || mainGroup.pos || ""),
    level: String(raw.level || "—"),
    register: String(raw.register || "common"),
    short: rawShort || (!hasCJK(rawTrans) ? rawTrans : ""),
    translation: hasCJK(rawTrans) ? rawTrans : "",
    note: notePair.zh,
    noteEn: notePair.en,
    memory: memPair.zh,
    memoryEn: memPair.en,
    senses: mainSenses,
    posGroups,
    family: normalizeRelations(raw.family || raw.derivatives),
    synonyms: normalizeRelations(raw.synonyms),
    antonyms: normalizeRelations(raw.antonyms),
    examples: normalizeExamples(raw.examples),
    examplesByTheme: normalizeExamplesByTheme(raw.examplesByTheme || raw.examples_by_theme),
    collocations: capCollocations(raw.collocations, "deep"),
    related: capRelated(raw.related),
    origin: normalizeOrigin(raw.origin || raw.etymology),
    spelling: normalizeSpelling(raw.spelling, raw.word),
    source: raw.source || "demo",
    cached: Boolean(raw.cached),
    model: raw.model || ""
  };
}

export function ensureSentence(raw) {
  if (!raw) return null;
  const keyWords = normalizeKeyWords(raw.keyWords || raw.key_words || raw.words);
  if (!keyWords.length) return null;
  const tonePair = splitBi(raw.tone, raw.toneEn || raw.tone_en);
  const structPair = splitBi(raw.structure, raw.structureEn || raw.structure_en);
  const sumPair = splitBi(raw.summary || raw.gist, raw.summaryEn || raw.summary_en);
  const synPair = splitBi(raw.syntax, raw.syntaxEn || raw.syntax_en);
  const ordPair = splitBi(raw.orderNote || raw.order_note, raw.orderNoteEn || raw.order_note_en);
  return {
    ...raw,
    id: String(raw.id || `model-${Date.now()}`),
    text: String(raw.text || raw.sentence || ""),
    translation: String(raw.translation || ""),
    tone: tonePair.zh,
    toneEn: tonePair.en,
    structure: structPair.zh,
    structureEn: structPair.en,
    source: String(raw.source || "Talk demo corpus"),
    summary: sumPair.zh,
    summaryEn: sumPair.en,
    syntax: synPair.zh,
    syntaxEn: synPair.en,
    segments: normalizeSegments(raw.segments, String(raw.text || raw.sentence || "")),
    orderNote: ordPair.zh,
    orderNoteEn: ordPair.en,
    contrast: normalizeContrast(raw.contrast),
    tree: normalizeStructureTree(raw.tree || raw.structureTree || (raw.structure && raw.structure.tree)),
    sentences: normalizeSentenceParts(raw.sentences || raw.parts),
    keyWords,
    sourceType: raw.sourceType || raw.source || "demo",
    model: raw.model || ""
  };
}

/**
 * Selects the Chinese or English variant of a bilingual field according to UI mode.
 */
export function bilingualText(zhVal, enVal, mode = "zh") {
  const z = String(zhVal || "").trim();
  const e = String(enVal || "").trim();
  if (mode === "pure-en") {
    if (e && !hasCJK(e)) return e;
    if (z && !hasCJK(z)) return z;
    return "";
  }
  if (mode === "en") return e || z;
  return z || e;
}

/**
 * Returns true if a cached model entry lacks prose needed for `targetLang`
 * ("zh" | "en" | "pure-en"), so callers can incrementally supplement only the missing side.
 */
export function missingCacheLang(kind, data, targetLang = "zh") {
  if (!data || typeof data !== "object" || data.source === "demo") return false;
  const wantEn = targetLang === "en" || targetLang === "pure-en";
  if (kind === "word") {
    const rels = [...(data.family || []), ...(data.synonyms || []), ...(data.antonyms || [])];
    if (wantEn) {
      const hasEnSense = (data.senses || []).some((s) => String(s?.en || "").trim() && !hasCJK(s.en));
      if (!String(data.short || "").trim() && !hasEnSense) return true;
      if (hasCJK(data.note) && !String(data.noteEn || "").trim()) return true;
      if (hasCJK(data.memory) && !String(data.memoryEn || "").trim()) return true;
      if (data.origin && hasCJK(data.origin.story) && !String(data.origin.storyEn || "").trim()) return true;
      if (rels.some((r) => hasCJK(r.zh || r.gloss) && !String(r.glossEn || "").trim())) return true;
      return false;
    }
    const hasZhSense = (data.senses || []).some((s) => hasCJK(s?.zh));
    if (!hasCJK(data.translation) && !hasZhSense) return true;
    if (String(data.noteEn || "").trim() && !hasCJK(data.note)) return true;
    if (String(data.memoryEn || "").trim() && !hasCJK(data.memory)) return true;
    if (data.origin && String(data.origin.storyEn || "").trim() && !hasCJK(data.origin.story)) return true;
    if ((data.examples || []).some((ex) => ex.en && !hasCJK(ex.zh))) return true;
    return false;
  }
  if (kind === "chunk") {
    if (wantEn) {
      const hasEnSense = (data.senses || []).some((s) => String(s?.en || "").trim() && !hasCJK(s.en));
      if (!String(data.short || "").trim() && !hasEnSense) return true;
      if (hasCJK(data.note) && !String(data.noteEn || "").trim()) return true;
      if ((data.senses || []).some((s) => hasCJK(s.when) && !String(s.whenEn || "").trim())) return true;
      if ((data.keyWords || []).some((k) => (hasCJK(k.gloss) && !k.glossEn) || (hasCJK(k.why) && !k.whyEn))) return true;
      if ((data.slots || []).some((s) => hasCJK(s.role) && !s.roleEn)) return true;
      if (data.origin && hasCJK(data.origin.story) && !data.origin.storyEn) return true;
      return false;
    }
    if (!hasCJK(data.translation)) return true;
    if (String(data.noteEn || "").trim() && !hasCJK(data.note)) return true;
    if ((data.examples || []).some((ex) => ex.en && !hasCJK(ex.zh))) return true;
    return false;
  }
  if (kind === "sentence") {
    if (wantEn) {
      if (hasCJK(data.summary) && !String(data.summaryEn || "").trim()) return true;
      if (hasCJK(data.tone) && !String(data.toneEn || "").trim()) return true;
      if (hasCJK(data.syntax || data.structure) && !String(data.syntaxEn || data.structureEn || "").trim()) return true;
      if ((data.segments || []).some((s) => hasCJK(s.gloss) && !String(s.glossEn || "").trim())) return true;
      if ((data.keyWords || []).some((k) => !String(k.meaning || "").trim() || (hasCJK(k.why) && !k.whyEn))) return true;
      return false;
    }
    if (!hasCJK(data.translation)) return true;
    if ((data.segments || []).some((s) => s.glossEn && !hasCJK(s.gloss))) return true;
    if ((data.keyWords || []).some((k) => !hasCJK(k.meaningZh) || (k.whyEn && !hasCJK(k.why)))) return true;
    return false;
  }
  return false;
}

function mergeArrayByKey(baseList, addList, keyFn, mergeItem) {
  const base = Array.isArray(baseList) ? baseList : [];
  const add = Array.isArray(addList) ? addList : [];
  if (!base.length) return add;
  if (!add.length) return base;
  const out = base.map((item) => ({ ...item }));
  const indexMap = new Map();
  out.forEach((item, idx) => {
    const k = keyFn(item, idx);
    if (k && !indexMap.has(k)) indexMap.set(k, idx);
  });
  add.forEach((item, idx) => {
    const k = keyFn(item, idx);
    const hitIdx = k && indexMap.has(k) ? indexMap.get(k) : (idx < out.length ? idx : -1);
    if (hitIdx >= 0 && hitIdx < out.length) {
      out[hitIdx] = mergeItem(out[hitIdx], item);
    } else {
      out.push(item);
    }
  });
  return out;
}

function mergeExampleLists(a, b) {
  return mergeArrayByKey(
    a,
    b,
    (ex) => String(ex?.en || "").trim().toLowerCase(),
    (x, y) => ({
      en: x.en || y.en || "",
      zh: hasCJK(x.zh) ? x.zh : (hasCJK(y.zh) ? y.zh : (x.zh || y.zh || "")),
      source: x.source || y.source || ""
    })
  );
}

function mergeRelationLists(a, b) {
  return mergeArrayByKey(
    a,
    b,
    (r) => normalizeWord(r?.word || ""),
    (x, y) => {
      const zh = hasCJK(x.zh) ? x.zh : (hasCJK(y.zh) ? y.zh : (x.zh || y.zh || ""));
      const glossEn = x.glossEn || y.glossEn || (!hasCJK(x.gloss) ? x.gloss : (!hasCJK(y.gloss) ? y.gloss : ""));
      return {
        word: x.word || y.word,
        pos: x.pos || y.pos || "",
        gloss: zh || glossEn || x.gloss || y.gloss || "",
        zh,
        glossEn
      };
    }
  );
}

function mergeOriginData(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const stages = mergeArrayByKey(
    a.stages,
    b.stages,
    (_st, i) => `s:${i}`,
    (x, y) => ({
      when: hasCJK(x.when) ? x.when : (hasCJK(y.when) ? y.when : (x.when || y.when || "")),
      whenEn: x.whenEn || y.whenEn || "",
      label: hasCJK(x.label) ? x.label : (hasCJK(y.label) ? y.label : (x.label || y.label || "")),
      labelEn: x.labelEn || y.labelEn || "",
      text: hasCJK(x.text) ? x.text : (hasCJK(y.text) ? y.text : (x.text || y.text || "")),
      textEn: x.textEn || y.textEn || ""
    })
  );
  return {
    root: hasCJK(a.root) ? a.root : (hasCJK(b.root) ? b.root : (a.root || b.root || "")),
    rootEn: a.rootEn || b.rootEn || (!hasCJK(a.root) ? a.root : (!hasCJK(b.root) ? b.root : "")),
    original: hasCJK(a.original) ? a.original : (hasCJK(b.original) ? b.original : (a.original || b.original || "")),
    originalEn: a.originalEn || b.originalEn || "",
    story: hasCJK(a.story) ? a.story : (hasCJK(b.story) ? b.story : (a.story || b.story || "")),
    storyEn: a.storyEn || b.storyEn || "",
    stages
  };
}

/**
 * Losslessly merges two cache payloads (e.g. a Chinese-only legacy record and an
 * English-only legacy record, or an existing entry plus a supplemented language pack)
 * into a single unified bilingual record.
 */
export function mergeBilingualData(existingRaw, incomingRaw) {
  if (!existingRaw) return incomingRaw || null;
  if (!incomingRaw) return existingRaw;
  const isChunk = existingRaw.kind === "chunk" || incomingRaw.kind === "chunk";
  if (isChunk) {
    const a = ensureChunk(existingRaw) || existingRaw;
    const b = ensureChunk(incomingRaw) || incomingRaw;
    const senses = mergeArrayByKey(
      a.senses,
      b.senses,
      (s, i) => String(s?.en || `i:${i}`).trim().toLowerCase(),
      (x, y) => ({
        zh: hasCJK(x.zh) ? x.zh : (hasCJK(y.zh) ? y.zh : (x.zh || y.zh || "")),
        en: x.en || y.en || "",
        when: hasCJK(x.when) ? x.when : (hasCJK(y.when) ? y.when : (x.when || y.when || "")),
        whenEn: x.whenEn || y.whenEn || ""
      })
    );
    const keyWords = mergeArrayByKey(
      a.keyWords,
      b.keyWords,
      (k) => normalizeWord(k?.word || ""),
      (x, y) => ({
        word: x.word || y.word,
        pos: x.pos || y.pos || "",
        zh: hasCJK(x.zh) ? x.zh : (hasCJK(y.zh) ? y.zh : ""),
        glossEn: x.glossEn || y.glossEn || "",
        gloss: (hasCJK(x.zh) ? x.zh : y.zh) || x.glossEn || y.glossEn || x.gloss || y.gloss || "",
        why: hasCJK(x.why) ? x.why : (hasCJK(y.why) ? y.why : (x.why || y.why || "")),
        whyEn: x.whyEn || y.whyEn || ""
      })
    );
    const slots = mergeArrayByKey(
      a.slots,
      b.slots,
      (s) => String(s?.slot || "").trim().toLowerCase(),
      (x, y) => ({
        slot: x.slot || y.slot,
        role: hasCJK(x.role) ? x.role : (hasCJK(y.role) ? y.role : (x.role || y.role || "")),
        roleEn: x.roleEn || y.roleEn || "",
        example: x.example || y.example ? {
          en: x.example?.en || y.example?.en || "",
          zh: hasCJK(x.example?.zh) ? x.example.zh : (hasCJK(y.example?.zh) ? y.example.zh : (x.example?.zh || y.example?.zh || ""))
        } : null
      })
    );
    const variants = mergeArrayByKey(
      a.variants,
      b.variants,
      (v) => String(v?.form || "").trim().toLowerCase(),
      (x, y) => ({
        form: x.form || y.form,
        example: x.example || y.example ? {
          en: x.example?.en || y.example?.en || "",
          zh: hasCJK(x.example?.zh) ? x.example.zh : (hasCJK(y.example?.zh) ? y.example.zh : (x.example?.zh || y.example?.zh || ""))
        } : null
      })
    );
    const origin = (a.origin || b.origin) ? {
      story: hasCJK(a.origin?.story) ? a.origin.story : (hasCJK(b.origin?.story) ? b.origin.story : (a.origin?.story || b.origin?.story || "")),
      storyEn: a.origin?.storyEn || b.origin?.storyEn || "",
      era: hasCJK(a.origin?.era) ? a.origin.era : (hasCJK(b.origin?.era) ? b.origin.era : (a.origin?.era || b.origin?.era || "")),
      eraEn: a.origin?.eraEn || b.origin?.eraEn || ""
    } : null;
    return {
      ...a,
      ...b,
      kind: "chunk",
      chunk: a.chunk || b.chunk,
      phonetic: a.phonetic || b.phonetic || "",
      translation: hasCJK(a.translation) ? a.translation : (hasCJK(b.translation) ? b.translation : (a.translation || b.translation || "")),
      short: a.short || b.short || "",
      note: hasCJK(a.note) ? a.note : (hasCJK(b.note) ? b.note : (a.note || b.note || "")),
      noteEn: a.noteEn || b.noteEn || "",
      senses,
      keyWords,
      slots,
      variants,
      origin,
      examples: mergeExampleLists(a.examples, b.examples)
    };
  }

  const isSentence = Boolean((existingRaw.text || incomingRaw.text) && (existingRaw.segments || incomingRaw.segments || existingRaw.keyWords || incomingRaw.keyWords));
  if (isSentence && !existingRaw.word && !incomingRaw.word) {
    const a = ensureSentence(existingRaw) || existingRaw;
    const b = ensureSentence(incomingRaw) || incomingRaw;
    const segments = mergeArrayByKey(
      a.segments,
      b.segments,
      (s, i) => `${i}:${String(s?.text || "").trim()}`,
      (x, y) => ({
        text: x.text || y.text,
        role: x.role || y.role,
        gloss: hasCJK(x.gloss) ? x.gloss : (hasCJK(y.gloss) ? y.gloss : (x.gloss || y.gloss || "")),
        glossEn: x.glossEn || y.glossEn || "",
        chunk: x.chunk || y.chunk || ""
      })
    );
    const keyWords = mergeArrayByKey(
      a.keyWords,
      b.keyWords,
      (k) => `${normalizeWord(k?.word || "")}:${k?.sentenceIndex || 0}`,
      (x, y) => ({
        ...x,
        ...y,
        meaning: x.meaning || y.meaning || "",
        meaningZh: hasCJK(x.meaningZh) ? x.meaningZh : (hasCJK(y.meaningZh) ? y.meaningZh : (x.meaningZh || y.meaningZh || "")),
        why: hasCJK(x.why) ? x.why : (hasCJK(y.why) ? y.why : (x.why || y.why || "")),
        whyEn: x.whyEn || y.whyEn || "",
        family: mergeRelationLists(x.family, y.family),
        synonyms: mergeRelationLists(x.synonyms, y.synonyms),
        antonyms: mergeRelationLists(x.antonyms, y.antonyms),
        example: (x.example || y.example) ? mergeExampleLists(x.example ? [x.example] : [], y.example ? [y.example] : [])[0] : null
      })
    );
    return {
      ...a,
      ...b,
      translation: hasCJK(a.translation) ? a.translation : (hasCJK(b.translation) ? b.translation : (a.translation || b.translation || "")),
      tone: hasCJK(a.tone) ? a.tone : (hasCJK(b.tone) ? b.tone : (a.tone || b.tone || "")),
      toneEn: a.toneEn || b.toneEn || "",
      structure: hasCJK(a.structure) ? a.structure : (hasCJK(b.structure) ? b.structure : (a.structure || b.structure || "")),
      structureEn: a.structureEn || b.structureEn || "",
      summary: hasCJK(a.summary) ? a.summary : (hasCJK(b.summary) ? b.summary : (a.summary || b.summary || "")),
      summaryEn: a.summaryEn || b.summaryEn || "",
      syntax: hasCJK(a.syntax) ? a.syntax : (hasCJK(b.syntax) ? b.syntax : (a.syntax || b.syntax || "")),
      syntaxEn: a.syntaxEn || b.syntaxEn || "",
      orderNote: hasCJK(a.orderNote) ? a.orderNote : (hasCJK(b.orderNote) ? b.orderNote : (a.orderNote || b.orderNote || "")),
      orderNoteEn: a.orderNoteEn || b.orderNoteEn || "",
      contrast: (a.contrast || b.contrast) ? {
        text: a.contrast?.text || b.contrast?.text || "",
        label: hasCJK(a.contrast?.label) ? a.contrast.label : (hasCJK(b.contrast?.label) ? b.contrast.label : (a.contrast?.label || b.contrast?.label || "")),
        labelEn: a.contrast?.labelEn || b.contrast?.labelEn || "",
        zh: hasCJK(a.contrast?.zh) ? a.contrast.zh : (hasCJK(b.contrast?.zh) ? b.contrast.zh : (a.contrast?.zh || b.contrast?.zh || ""))
      } : null,
      segments,
      keyWords
    };
  }

  // Word entry merge
  const a = ensureWord(existingRaw) || existingRaw;
  const b = ensureWord(incomingRaw) || incomingRaw;
  const mergeSense = (x, y) => {
    const exA = x?.example?.en ? x.example : null;
    const exB = y?.example?.en ? y.example : null;
    const example = (exA || exB)
      ? {
          en: exA?.en || exB?.en || "",
          zh: hasCJK(exA?.zh) ? exA.zh : (hasCJK(exB?.zh) ? exB.zh : (exA?.zh || exB?.zh || ""))
        }
      : null;
    return {
      en: x.en || y.en || "",
      zh: hasCJK(x.zh) ? x.zh : (hasCJK(y.zh) ? y.zh : (x.zh || y.zh || "")),
      tag: x.tag || y.tag || "",
      tagEn: x.tagEn || y.tagEn || "",
      ...(example?.en ? { example } : {})
    };
  };
  const posGroups = mergeArrayByKey(
    a.posGroups,
    b.posGroups,
    (g) => String(g?.pos || "").trim().toLowerCase(),
    (gx, gy) => ({
      pos: gx.pos || gy.pos,
      senses: mergeArrayByKey(gx.senses, gy.senses, (s, i) => String(s?.en || `i:${i}`).trim().toLowerCase(), mergeSense)
    })
  );
  const mainSenses = posGroups[0]?.senses || mergeArrayByKey(a.senses, b.senses, (s, i) => String(s?.en || `i:${i}`).trim().toLowerCase(), mergeSense);
  const mergedThemeExamples = normalizeExamplesByTheme({
    ...(a.examplesByTheme || {}),
    ...(b.examplesByTheme || {})
  });
  return {
    ...a,
    ...b,
    word: a.word || b.word,
    phonetic: a.phonetic || b.phonetic || "",
    pos: a.pos || b.pos || posGroups[0]?.pos || "",
    level: (a.level && a.level !== "—") ? a.level : (b.level || "—"),
    register: a.register || b.register || "common",
    short: a.short || b.short || mainSenses[0]?.en || "",
    translation: hasCJK(a.translation) ? a.translation : (hasCJK(b.translation) ? b.translation : (a.translation || b.translation || "")),
    note: hasCJK(a.note) ? a.note : (hasCJK(b.note) ? b.note : (a.note || b.note || "")),
    noteEn: a.noteEn || b.noteEn || "",
    memory: hasCJK(a.memory) ? a.memory : (hasCJK(b.memory) ? b.memory : (a.memory || b.memory || "")),
    memoryEn: a.memoryEn || b.memoryEn || "",
    senses: mainSenses,
    posGroups,
    family: mergeRelationLists(a.family, b.family),
    synonyms: mergeRelationLists(a.synonyms, b.synonyms),
    antonyms: mergeRelationLists(a.antonyms, b.antonyms),
    examples: mergeExampleLists(a.examples, b.examples),
    examplesByTheme: mergedThemeExamples,
    collocations: capCollocations([...(a.collocations || []), ...(b.collocations || [])], "deep"),
    related: capRelated([...(a.related || []), ...(b.related || [])]),
    origin: mergeOriginData(a.origin, b.origin),
    gen: a.gen || b.gen || null
  };
}

const ALLOWED_ZH_ENGLISH = new Set([
  "ai", "app", "api", "bbc", "ceo", "cfo", "cto", "cpu", "dna", "gdp", "gpu",
  "html", "http", "https", "ios", "ip", "ipad", "iphone", "it", "json", "kfc",
  "llm", "nba", "nasa", "ok", "pdf", "ppt", "pr", "qq", "rna", "rss", "seo",
  "sql", "tv", "ui", "uk", "un", "url", "us", "usa", "usb", "ux", "vip", "vr",
  "wifi", "wi-fi", "chatgpt", "deepseek", "github", "google", "linux", "macos",
  "openai", "qwen", "wechat", "windows", "youtube"
]);

const TARGET_STOP_WORDS = new Set([
  "the", "and", "for", "are", "but", "not", "you", "all", "can", "has", "her",
  "his", "its", "our", "out", "off", "was", "who", "with", "from", "that",
  "this", "into", "onto", "over", "under", "one", "ones", "some", "someone", "something"
]);

function extractTargetTokens(targetTerm) {
  const raw = String(targetTerm || "").trim();
  if (!raw) return [];
  const words = raw.match(/[A-Za-z][A-Za-z'-]{1,}/g) || [];
  const out = [];
  for (const w of words) {
    // Skip capitalized proper nouns (e.g. Shakespeare, Google, NASA) so legitimate transliteration/mentions aren't flagged.
    if (/^[A-Z]/.test(w)) continue;
    const lower = w.toLowerCase();
    if (lower.length < 3 || TARGET_STOP_WORDS.has(lower) || ALLOWED_ZH_ENGLISH.has(lower)) continue;
    out.push(lower);
  }
  return out;
}

function extractLowercaseSourceTokens(sourceEn) {
  const raw = String(sourceEn || "");
  if (!raw) return new Set();
  const out = new Set();
  const matches = raw.matchAll(/[A-Za-z][A-Za-z'-]{2,}/g);
  for (const m of matches) {
    const tok = m[0];
    const lower = tok.toLowerCase();
    if (lower.length < 4 || ALLOWED_ZH_ENGLISH.has(lower)) continue;
    // Allow sentence-initial words or lowercase words; skip mid-sentence capitalized proper nouns.
    const idx = m.index || 0;
    const isSentenceStart = idx === 0 || /[.!?\n]["'“”(\s]*$/.test(raw.slice(0, idx));
    if (tok === lower || isSentenceStart) out.add(lower);
  }
  return out;
}

/**
 * Detects untranslated English words leaked into Simplified Chinese translations or core glosses
 * (e.g. "社交媒体正在 perpetuating 不切实际的审美标准。").
 */
export function hasChinglishLeak(zhText, { targetTerm = "", sourceEn = "" } = {}) {
  const text = String(zhText || "").trim();
  if (!text || !hasCJK(text)) return false;
  const tokens = text.match(/[A-Za-z][A-Za-z'-]{1,}/g);
  if (!tokens || !tokens.length) return false;
  const targetTokens = extractTargetTokens(targetTerm);
  const sourceLowerSet = extractLowercaseSourceTokens(sourceEn);
  for (const rawTok of tokens) {
    const tok = rawTok.replace(/^['-]+|['-]+$/g, "");
    if (tok.length < 3) continue;
    const lower = tok.toLowerCase();
    if (ALLOWED_ZH_ENGLISH.has(lower)) continue;
    if (tok === tok.toUpperCase() && tok.length <= 6) continue;
    if (/[a-z][A-Z]/.test(tok)) continue; // camelCase brand (iPhone, ChatGPT, OpenAI)
    if (targetTokens.some((t) => wordsInflectionMatch(t, lower))) return true;
    if (tok === lower && lower.length >= 4) {
      if (!sourceEn || sourceLowerSet.has(lower)) return true;
    }
  }
  return false;
}

export function collectChinglishFields(kind, data, query = "") {
  if (!data || typeof data !== "object") return [];
  const items = [];
  const targetTerm = String(
    kind === "chunk" ? (data.chunk || query) : kind === "word" ? (data.word || query) : ""
  ).trim();
  const pushIfLeaked = (id, zh, sourceEn, apply, overrideTarget = targetTerm) => {
    if (items.length >= 16) return;
    const text = String(zh || "").trim();
    if (!text) return;
    if (!hasChinglishLeak(text, { targetTerm: overrideTarget, sourceEn })) return;
    items.push({ id, en: String(sourceEn || "").trim(), badZh: text, targetTerm: overrideTarget, apply });
  };

  if (kind === "word") {
    pushIfLeaked("translation", data.translation, data.short || targetTerm, (v) => { data.translation = v; });
    (Array.isArray(data.posGroups) ? data.posGroups : []).forEach((g, gi) => {
      (Array.isArray(g?.senses) ? g.senses : []).forEach((s, si) => {
        pushIfLeaked(`pg${gi}.s${si}.zh`, s?.zh, s?.en || "", (v) => { s.zh = v; });
        if (s?.example?.zh) {
          pushIfLeaked(`pg${gi}.s${si}.ex`, s.example.zh, s.example.en || "", (v) => { s.example.zh = v; });
        }
      });
    });
    (Array.isArray(data.examples) ? data.examples : []).forEach((ex, i) => {
      pushIfLeaked(`ex${i}`, ex?.zh, ex?.en || "", (v) => { ex.zh = v; });
    });
    if (data.examplesByTheme && typeof data.examplesByTheme === "object") {
      for (const [tid, list] of Object.entries(data.examplesByTheme)) {
        (Array.isArray(list) ? list : []).forEach((ex, i) => {
          pushIfLeaked(`thm.${tid}.${i}`, ex?.zh, ex?.en || "", (v) => { ex.zh = v; });
        });
      }
    }
    for (const relKey of ["family", "synonyms", "antonyms"]) {
      (Array.isArray(data[relKey]) ? data[relKey] : []).forEach((item, i) => {
        pushIfLeaked(`${relKey}.${i}`, item?.gloss, item?.glossEn || "", (v) => { item.gloss = v; }, item?.word || targetTerm);
      });
    }
    return items;
  }

  if (kind === "chunk") {
    pushIfLeaked("translation", data.translation, data.short || targetTerm, (v) => { data.translation = v; });
    (Array.isArray(data.senses) ? data.senses : []).forEach((s, si) => {
      pushIfLeaked(`s${si}.zh`, s?.zh, s?.en || "", (v) => { s.zh = v; });
    });
    (Array.isArray(data.keyWords) ? data.keyWords : []).forEach((kw, i) => {
      pushIfLeaked(`kw${i}`, kw?.gloss, kw?.glossEn || "", (v) => { kw.gloss = v; }, kw?.word || targetTerm);
    });
    (Array.isArray(data.examples) ? data.examples : []).forEach((ex, i) => {
      pushIfLeaked(`ex${i}`, ex?.zh, ex?.en || "", (v) => { ex.zh = v; });
    });
    (Array.isArray(data.slots) ? data.slots : []).forEach((slot, i) => {
      if (slot?.example?.zh) {
        pushIfLeaked(`slot${i}`, slot.example.zh, slot.example.en || "", (v) => { slot.example.zh = v; });
      }
    });
    (Array.isArray(data.variants) ? data.variants : []).forEach((v, i) => {
      if (v?.example?.zh) {
        pushIfLeaked(`var${i}`, v.example.zh, v.example.en || "", (val) => { v.example.zh = val; });
      }
    });
    return items;
  }

  if (kind === "sentence") {
    pushIfLeaked("translation", data.translation, data.text || query, (v) => { data.translation = v; }, "");
    if (data.contrast?.zh) {
      pushIfLeaked("contrast", data.contrast.zh, data.contrast.text || "", (v) => { data.contrast.zh = v; }, "");
    }
    (Array.isArray(data.sentences) ? data.sentences : []).forEach((part, i) => {
      pushIfLeaked(`p${i}.tr`, part?.translation, part?.text || "", (v) => { part.translation = v; }, "");
      if (part?.contrast?.zh) {
        pushIfLeaked(`p${i}.ct`, part.contrast.zh, part.contrast.text || "", (v) => { part.contrast.zh = v; }, "");
      }
    });
    return items;
  }

  return items;
}

export function applyChinglishRepairs(items, results) {
  const list = Array.isArray(items) ? items : [];
  const resList = Array.isArray(results) ? results : [];
  if (!list.length || !resList.length) return 0;
  const byId = new Map();
  for (const row of resList) {
    const id = String(row?.id || "").trim();
    const zh = String(row?.zh || "").trim();
    if (id && zh && hasCJK(zh)) byId.set(id, zh);
  }
  let fixed = 0;
  for (const item of list) {
    const nextZh = byId.get(item.id);
    if (!nextZh || nextZh === item.badZh) continue;
    if (hasChinglishLeak(nextZh, { targetTerm: item.targetTerm, sourceEn: item.en })) continue;
    item.apply(nextZh);
    fixed += 1;
  }
  return fixed;
}
