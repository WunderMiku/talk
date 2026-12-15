/* ============================================================
   talk. — Shared English Inflection & Term Matching Engine
   Single source of truth for regular/irregular English morphology,
   bidirectional lemma expansion, and word/chunk boundary matching
   across example highlighting, Reader sidenotes, sentence markup,
   context bubbles, sense-example validation, and deck quizzes.
   ============================================================ */

export const IRREGULAR_FORMS = {
  // Auxiliary & core irregular verbs
  be: ["am", "is", "are", "was", "were", "been", "being"],
  have: ["has", "had", "having"],
  do: ["does", "did", "done", "doing"],
  go: ["goes", "went", "gone", "going"],
  arise: ["arose", "arisen"],
  awake: ["awoke", "awoken"],
  bear: ["bore", "borne", "born"],
  beat: ["beaten"],
  become: ["became"],
  begin: ["began", "begun", "beginning"],
  bend: ["bent"],
  bet: ["bet", "betting"],
  bid: ["bade", "bidden", "bidding"],
  bind: ["bound"],
  bite: ["bit", "bitten", "biting"],
  bleed: ["bled"],
  blow: ["blew", "blown"],
  break: ["broke", "broken"],
  breed: ["bred"],
  bring: ["brought"],
  broadcast: ["broadcast"],
  build: ["built"],
  burn: ["burnt", "burned"],
  burst: ["burst"],
  buy: ["bought"],
  cast: ["cast"],
  catch: ["caught"],
  choose: ["chose", "chosen", "choosing"],
  cling: ["clung"],
  come: ["came", "coming"],
  cost: ["cost"],
  creep: ["crept"],
  cut: ["cut", "cutting"],
  deal: ["dealt"],
  dig: ["dug", "digging"],
  dive: ["dove", "dived"],
  draw: ["drew", "drawn"],
  dream: ["dreamt", "dreamed"],
  drink: ["drank", "drunk"],
  drive: ["drove", "driven", "driving"],
  eat: ["ate", "eaten"],
  fall: ["fell", "fallen"],
  feed: ["fed"],
  feel: ["felt"],
  fight: ["fought"],
  find: ["found"],
  flee: ["fled", "fleeing"],
  fling: ["flung"],
  fly: ["flew", "flown", "flies", "flying"],
  forbid: ["forbade", "forbidden", "forbidding"],
  forecast: ["forecast", "forecasted"],
  foresee: ["foresaw", "foreseen", "foreseeing"],
  forget: ["forgot", "forgotten", "forgetting"],
  forgive: ["forgave", "forgiven", "forgiving"],
  forgo: ["forwent", "forgone", "forgoing"],
  forsake: ["forsook", "forsaken"],
  freeze: ["froze", "frozen", "freezing"],
  get: ["got", "gotten", "getting"],
  give: ["gave", "given", "giving"],
  grind: ["ground"],
  grow: ["grew", "grown"],
  hang: ["hung", "hanged"],
  hear: ["heard"],
  hide: ["hid", "hidden", "hiding"],
  hit: ["hit", "hitting"],
  hold: ["held"],
  hurt: ["hurt"],
  keep: ["kept"],
  kneel: ["knelt", "kneeled"],
  knit: ["knit", "knitted", "knitting"],
  know: ["knew", "known"],
  lay: ["laid", "laying"],
  lead: ["led"],
  lean: ["leant", "leaned"],
  leap: ["leapt", "leaped"],
  learn: ["learnt", "learned"],
  leave: ["left", "leaving"],
  lend: ["lent"],
  let: ["let", "letting"],
  lie: ["lay", "lain", "lying", "lied"],
  light: ["lit", "lighted"],
  lose: ["lost", "losing"],
  make: ["made", "making"],
  mean: ["meant"],
  meet: ["met"],
  mislead: ["misled"],
  mistake: ["mistook", "mistaken"],
  misunderstand: ["misunderstood"],
  offset: ["offset", "offsetting"],
  outdo: ["outdid", "outdone", "outdoes"],
  outgrow: ["outgrew", "outgrown"],
  overcome: ["overcame", "overcoming"],
  overdo: ["overdid", "overdone", "overdoes"],
  overhear: ["overheard"],
  override: ["overrode", "overridden", "overriding"],
  overrun: ["overran", "overrunning"],
  oversee: ["oversaw", "overseen", "overseeing"],
  overtake: ["overtook", "overtaken", "overtaking"],
  overthrow: ["overthrew", "overthrown"],
  pay: ["paid"],
  prove: ["proved", "proven"],
  put: ["put", "putting"],
  quit: ["quit", "quitted", "quitting"],
  read: ["read"],
  rebuild: ["rebuilt"],
  redo: ["redid", "redone", "redoes"],
  remake: ["remade", "remaking"],
  repay: ["repaid"],
  reset: ["reset", "resetting"],
  rethink: ["rethought"],
  rewrite: ["rewrote", "rewritten", "rewriting"],
  rid: ["rid", "ridded", "ridding"],
  ride: ["rode", "ridden", "riding"],
  ring: ["rang", "rung"],
  rise: ["rose", "risen", "rising"],
  run: ["ran", "running"],
  say: ["said"],
  see: ["saw", "seen", "seeing"],
  seek: ["sought"],
  sell: ["sold"],
  send: ["sent"],
  set: ["set", "setting"],
  sew: ["sewed", "sewn"],
  shake: ["shook", "shaken", "shaking"],
  shed: ["shed", "shedding"],
  shine: ["shone", "shined", "shining"],
  shoot: ["shot"],
  show: ["showed", "shown"],
  shrink: ["shrank", "shrunk", "shrunken"],
  shut: ["shut", "shutting"],
  sing: ["sang", "sung"],
  sink: ["sank", "sunk", "sunken"],
  sit: ["sat", "sitting"],
  slay: ["slew", "slain"],
  sleep: ["slept"],
  slide: ["slid", "sliding"],
  sling: ["slung"],
  speak: ["spoke", "spoken"],
  speed: ["sped", "speeded"],
  spell: ["spelt", "spelled"],
  spend: ["spent"],
  spill: ["spilt", "spilled"],
  spin: ["spun", "spinning"],
  spit: ["spat", "spit", "spitting"],
  split: ["split", "splitting"],
  spoil: ["spoilt", "spoiled"],
  spread: ["spread"],
  spring: ["sprang", "sprung"],
  stand: ["stood"],
  steal: ["stole", "stolen"],
  stick: ["stuck"],
  sting: ["stung"],
  stink: ["stank", "stunk"],
  stride: ["strode", "stridden", "striding"],
  strike: ["struck", "stricken", "striking"],
  string: ["strung"],
  strive: ["strove", "striven", "striving"],
  swear: ["swore", "sworn"],
  sweep: ["swept"],
  swell: ["swelled", "swollen"],
  swim: ["swam", "swum", "swimming"],
  swing: ["swung"],
  take: ["took", "taken", "taking"],
  teach: ["taught"],
  tear: ["tore", "torn"],
  tell: ["told"],
  think: ["thought"],
  thrive: ["throve", "thriven", "thrived", "thriving"],
  throw: ["threw", "thrown"],
  thrust: ["thrust"],
  tread: ["trod", "trodden"],
  undergo: ["underwent", "undergone", "undergoes"],
  understand: ["understood"],
  undertake: ["undertook", "undertaken", "undertaking"],
  undo: ["undid", "undone", "undoes"],
  unwind: ["unwound"],
  uphold: ["upheld"],
  upset: ["upset", "upsetting"],
  wake: ["woke", "woken", "waking"],
  wear: ["wore", "worn"],
  weave: ["wove", "woven", "weaving"],
  weep: ["wept"],
  wet: ["wet", "wetted", "wetting"],
  win: ["won", "winning"],
  wind: ["wound"],
  withdraw: ["withdrew", "withdrawn"],
  withhold: ["withheld"],
  withstand: ["withstood"],
  wring: ["wrung"],
  write: ["wrote", "written", "writing"],
  // Irregular plurals
  child: ["children"],
  person: ["people", "persons"],
  man: ["men"],
  woman: ["women"],
  foot: ["feet"],
  tooth: ["teeth"],
  goose: ["geese"],
  mouse: ["mice"],
  ox: ["oxen"],
  datum: ["data"],
  criterion: ["criteria"],
  phenomenon: ["phenomena"],
  analysis: ["analyses"],
  basis: ["bases"],
  crisis: ["crises"],
  thesis: ["theses"],
  hypothesis: ["hypotheses"],
  axis: ["axes"],
  diagnosis: ["diagnoses"],
  ellipsis: ["ellipses"],
  synopsis: ["synopses"],
  oasis: ["oases"],
  parenthesis: ["parentheses"],
  index: ["indices", "indexes"],
  appendix: ["appendices", "appendixes"],
  matrix: ["matrices", "matrixes"],
  vertex: ["vertices", "vertexes"],
  vortex: ["vortices", "vortexes"],
  focus: ["foci", "focuses"],
  radius: ["radii", "radiuses"],
  stimulus: ["stimuli"],
  nucleus: ["nuclei"],
  syllabus: ["syllabi", "syllabuses"],
  alumnus: ["alumni"],
  medium: ["media", "mediums"],
  curriculum: ["curricula", "curriculums"],
  memorandum: ["memoranda", "memorandums"],
  bacterium: ["bacteria"],
  stratum: ["strata"],
  formula: ["formulae", "formulas"],
  antenna: ["antennae", "antennas"],
  larva: ["larvae"],
  leaf: ["leaves"],
  shelf: ["shelves"],
  knife: ["knives"],
  life: ["lives"],
  wife: ["wives"],
  wolf: ["wolves"],
  half: ["halves"],
  self: ["selves"],
  thief: ["thieves"],
  loaf: ["loaves"],
  calf: ["calves"],
  scarf: ["scarves", "scarfs"],
  elf: ["elves"],
  // Irregular adjectives / adverbs
  good: ["better", "best"],
  well: ["better", "best"],
  bad: ["worse", "worst"],
  far: ["farther", "farthest", "further", "furthest"],
  little: ["less", "least"],
  much: ["more", "most"],
  many: ["more", "most"]
};

// Reverse lookup: inflected irregular form -> base lemmas (e.g. "took" -> ["take"], "children" -> ["child"]).
const IRREGULAR_TO_BASES = new Map();
for (const [base, list] of Object.entries(IRREGULAR_FORMS)) {
  for (const form of list) {
    const f = String(form || "").toLowerCase();
    if (!f) continue;
    let arr = IRREGULAR_TO_BASES.get(f);
    if (!arr) {
      arr = [];
      IRREGULAR_TO_BASES.set(f, arr);
    }
    if (!arr.includes(base)) arr.push(base);
  }
}

// Multi-syllable verbs/nouns that double their final consonant in BrE/AmE inflections.
const DOUBLE_FINAL_STEMS = new Set([
  "admit", "allot", "annul", "appal", "barrel", "befit", "benefit", "bevel",
  "cancel", "channel", "chisel", "combat", "commit", "compel", "concur", "confer",
  "control", "counsel", "defer", "demur", "deter", "dial", "dispel", "distil",
  "duel", "embed", "emit", "enamel", "enrol", "enrol", "equal", "equip", "excel",
  "expel", "extol", "format", "fuel", "fulfil", "funnel", "gravel", "grovel",
  "imbed", "impel", "incur", "infer", "input", "instil", "jewel", "kennel",
  "kidnap", "label", "level", "libel", "marshal", "marvel", "medal", "metal",
  "model", "occur", "omit", "outwit", "overlap", "panel", "parcel", "patrol",
  "pedal", "pencil", "permit", "pivot", "prefer", "program", "propel", "quarrel",
  "rebel", "recur", "refer", "refit", "regret", "remit", "repel", "revel",
  "rival", "shovel", "shrivel", "signal", "snorkel", "spiral", "stencil",
  "submit", "swivel", "target", "tassel", "tinsel", "total", "towel", "transfer",
  "transmit", "travel", "trowel", "tunnel", "unravel", "upset", "worship", "yodel"
]);

// Short/common words that should NOT be reverse-stripped to avoid bogus base forms.
const NO_REVERSE_STRIP = new Set([
  "as", "is", "us", "was", "has", "his", "its", "this", "thus", "plus", "bus", "gas", "yes",
  "news", "lens", "series", "species", "means", "works", "physics", "ethics", "politics",
  "bed", "red", "fed", "led", "wed", "shed", "sled", "seed", "need", "feed", "weed", "speed",
  "king", "ring", "sing", "wing", "thing", "bring", "spring", "string", "sting", "swing", "fling", "cling"
]);

const PLACEHOLDER_TOKEN_RE = /^(?:sb\.?|sth\.?|sb\.?\/sth\.?|sth\.?\/sb\.?|someone|something|somebody|oneself|one's|one’s|\.\.\.|…|<[^>]+>)$/i;
const FUNCTION_WORDS = new Set([
  "a", "an", "the", "of", "in", "on", "to", "for", "at", "by", "with", "from",
  "up", "out", "off", "down", "into", "over", "under", "about", "as", "than",
  "and", "or", "but", "not", "no", "so", "too", "very", "just", "all", "any",
  "my", "your", "his", "her", "its", "our", "their", "one's", "oneself",
  "it", "them", "him", "me", "us", "you", "this", "that", "these", "those"
]);

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addForwardForms(w, forms) {
  if (!w || !/^[a-z]{2,}$/.test(w)) return;
  forms.add(w);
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
    if (w.endsWith("ie") && w.length >= 3) forms.add(`${w.slice(0, -2)}ying`);
  }
  if (/[^aeiou]y$/.test(w) && w.length >= 3) {
    const stem = w.slice(0, -1);
    forms.add(`${stem}ies`);
    forms.add(`${stem}ied`);
    forms.add(`${stem}ier`);
    forms.add(`${stem}iest`);
    forms.add(`${stem}ily`);
  }
  if (w.endsWith("f") && w.length >= 3) {
    forms.add(`${w.slice(0, -1)}ves`);
  }
  if (w.endsWith("fe") && w.length >= 4) {
    forms.add(`${w.slice(0, -2)}ves`);
  }
  if (w.endsWith("ic") && w.length >= 4) {
    forms.add(`${w}ked`);
    forms.add(`${w}king`);
    forms.add(`${w}ker`);
    forms.add(`${w}ally`);
  }
  const shortCvc = w.length <= 7 && /^[a-z]*[bcdfghjklmnpqrstvwxyz][aeiou][bcdfgklmnprstz]$/.test(w);
  if (shortCvc || DOUBLE_FINAL_STEMS.has(w)) {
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

function inferRegularBases(w) {
  const bases = [];
  if (!w || w.length < 4 || NO_REVERSE_STRIP.has(w) || !/^[a-z]+$/.test(w)) return bases;
  if (w.endsWith("ies") && w.length >= 5) bases.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("ied") && w.length >= 5) bases.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("ier") && w.length >= 5) bases.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("iest") && w.length >= 6) bases.push(`${w.slice(0, -4)}y`);
  if (w.endsWith("ves") && w.length >= 5) {
    bases.push(`${w.slice(0, -3)}f`, `${w.slice(0, -3)}fe`);
  }
  if (w.endsWith("ying") && w.length >= 5) bases.push(`${w.slice(0, -4)}ie`);
  if (w.endsWith("cked") && w.length >= 6) bases.push(w.slice(0, -3));
  if (w.endsWith("cking") && w.length >= 7) bases.push(w.slice(0, -4));
  if (w.endsWith("es") && w.length >= 5) bases.push(w.slice(0, -2), w.slice(0, -1));
  else if (w.endsWith("s") && !w.endsWith("ss") && w.length >= 4) bases.push(w.slice(0, -1));
  if (w.endsWith("ed") && w.length >= 5) {
    const stem = w.slice(0, -2);
    bases.push(stem, w.slice(0, -1));
    if (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]) {
      bases.push(stem.slice(0, -1));
    }
  }
  if (w.endsWith("ing") && w.length >= 6) {
    const stem = w.slice(0, -3);
    bases.push(stem, `${stem}e`);
    if (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]) {
      bases.push(stem.slice(0, -1));
    }
  }
  return bases.filter((b) => b.length >= 3);
}

const FORMS_CACHE = new Map();
const FORMS_CACHE_LIMIT = 512;

/**
 * Expands an English word (base OR already inflected) into its complete
 * set of regular & irregular inflected surface forms, longest-first.
 */
export function expandWordForms(rawWord) {
  const w = String(rawWord || "").trim().toLowerCase().replace(/^['’]+|['’]+$/g, "");
  if (!w) return [];
  const cached = FORMS_CACHE.get(w);
  if (cached) return cached;

  const forms = new Set([w]);
  if (/^[a-z]{2,}$/.test(w)) {
    addForwardForms(w, forms);
    // Bidirectional irregular rescue (e.g. "took" -> "take" -> "takes/taken/taking")
    const irrBases = IRREGULAR_TO_BASES.get(w);
    if (irrBases) {
      for (const base of irrBases) addForwardForms(base, forms);
    }
    // Bidirectional regular rescue (e.g. "provisions" -> "provision", "hollowed" -> "hollow")
    for (const base of inferRegularBases(w)) {
      forms.add(base);
      if (IRREGULAR_FORMS[base]) addForwardForms(base, forms);
    }
  } else if (/^[a-z]+(?:-[a-z]+)+$/.test(w)) {
    // Hyphenated compound (e.g. "passer-by", "fine-tune", "check-in"): inflect head or tail.
    const parts = w.split("-");
    const last = parts[parts.length - 1];
    const head = parts[0];
    const prefix = parts.slice(0, -1).join("-");
    const suffix = parts.slice(1).join("-");
    for (const f of expandWordForms(last)) forms.add(`${prefix}-${f}`);
    if (!FUNCTION_WORDS.has(head)) {
      for (const f of expandWordForms(head)) forms.add(`${f}-${suffix}`);
    }
  }

  const out = [...forms].sort((a, b) => b.length - a.length);
  if (FORMS_CACHE.size >= FORMS_CACHE_LIMIT) FORMS_CACHE.clear();
  FORMS_CACHE.set(w, out);
  return out;
}

/**
 * Returns true if two English tokens are inflectional variants of each other
 * (e.g. "provision"/"provisions", "took"/"take", "children"/"child").
 */
export function wordsInflectionMatch(a, b) {
  const w1 = String(a || "").trim().toLowerCase().replace(/^['’]+|['’]+$/g, "");
  const w2 = String(b || "").trim().toLowerCase().replace(/^['’]+|['’]+$/g, "");
  if (!w1 || !w2) return false;
  if (w1 === w2) return true;
  if (expandWordForms(w1).includes(w2)) return true;
  if (expandWordForms(w2).includes(w1)) return true;
  return false;
}

function tokenPattern(tok, inflect = true) {
  const clean = String(tok || "").trim();
  if (!clean) return "";
  if (!inflect || !/^[a-z][a-z-]*$/i.test(clean) || FUNCTION_WORDS.has(clean.toLowerCase())) {
    return escapeRegExp(clean);
  }
  const forms = expandWordForms(clean).map(escapeRegExp);
  return forms.length > 1 ? `(?:${forms.join("|")})` : forms[0];
}

function boundaryWrap(body, rawStart, rawEnd, flags) {
  const lead = /^[A-Za-z0-9]/.test(rawStart) ? "(?<![A-Za-z0-9])(?<![A-Za-z]['’])" : "";
  const trail = /[A-Za-z0-9]$/.test(rawEnd) ? "(?![A-Za-z0-9])(?!['’](?!s(?![A-Za-z0-9]))[A-Za-z])" : "";
  return new RegExp(`${lead}${body}${trail}`, flags);
}

const PATTERN_CACHE = new Map();
const PATTERN_CACHE_LIMIT = 512;

/**
 * Builds a case-insensitive RegExp matching a word or multi-word chunk
 * (including regular/irregular English inflections, separable 2-word
 * phrasal verbs, and wildcard slots like `...` / `sb.` / `sth.` / `<X>`).
 */
export function buildTermPattern(rawTerm, kind = "word", { global = false } = {}) {
  const clean = String(rawTerm || "").trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const cacheKey = `${kind}|${global ? "g" : "1"}|${clean.toLowerCase()}`;
  const cached = PATTERN_CACHE.get(cacheKey);
  if (cached) {
    cached.lastIndex = 0;
    return new RegExp(cached.source, cached.flags);
  }

  const flags = global ? "ig" : "i";
  const words = clean.split(" ").filter(Boolean);
  let re = null;

  if (kind !== "chunk" && words.length === 1) {
    const body = tokenPattern(words[0], true);
    re = boundaryWrap(`(${body})`, words[0], words[0], flags);
  } else {
    // Strip leading/trailing placeholder tokens, keep interior placeholders as bounded wildcards.
    const tokens = [];
    for (const w of words) {
      if (PLACEHOLDER_TOKEN_RE.test(w)) {
        if (tokens.length && tokens[tokens.length - 1] !== "*") tokens.push("*");
      } else {
        tokens.push(w);
      }
    }
    while (tokens[tokens.length - 1] === "*") tokens.pop();
    if (!tokens.length) return null;

    if (tokens.length === 1) {
      const body = tokenPattern(tokens[0], true);
      re = boundaryWrap(`(${body})`, tokens[0], tokens[0], flags);
    } else if (tokens.length === 2 && tokens[1] !== "*" && /^[a-z]+$/i.test(tokens[1])) {
      // 2-word phrasal verb or collocation: inflect first word (and second if content word),
      // allow up to 3 short intervening words for separable phrasal verbs (e.g. "took her coat off").
      const firstPat = tokenPattern(tokens[0], true);
      const secondPat = tokenPattern(tokens[1], true);
      const body = `(${firstPat}(?:[\\s-]+(?:[A-Za-z'’]+\\s+){0,3}|[\\s-]+)${secondPat})`;
      re = boundaryWrap(body, tokens[0], tokens[1], flags);
    } else {
      // Multi-word expression: inflect first content word and final content word;
      // allow up to 4 intervening words across explicit wildcard placeholders.
      const firstContentIdx = tokens.findIndex((t) => t !== "*" && !FUNCTION_WORDS.has(t.toLowerCase()));
      let lastContentIdx = -1;
      for (let i = tokens.length - 1; i >= 0; i -= 1) {
        if (tokens[i] !== "*" && !FUNCTION_WORDS.has(tokens[i].toLowerCase())) {
          lastContentIdx = i;
          break;
        }
      }
      const parts = [];
      for (let i = 0; i < tokens.length; i += 1) {
        const tok = tokens[i];
        if (tok === "*") {
          parts.push("(?:[\\s-]+(?:[A-Za-z'’-]+[\\s-]+){0,4}|[\\s-]+)");
          continue;
        }
        if (i > 0 && tokens[i - 1] !== "*") parts.push("[\\s-]+");
        const shouldInflect = i === 0 || i === firstContentIdx || i === lastContentIdx;
        parts.push(tokenPattern(tok, shouldInflect));
      }
      const firstTok = tokens[0];
      const lastTok = tokens[tokens.length - 1];
      re = boundaryWrap(`(${parts.join("")})`, firstTok, lastTok, flags);
    }
  }

  if (re) {
    if (PATTERN_CACHE.size >= PATTERN_CACHE_LIMIT) PATTERN_CACHE.clear();
    PATTERN_CACHE.set(cacheKey, re);
    return new RegExp(re.source, re.flags);
  }
  return null;
}

if (typeof window !== "undefined") {
  window.TALK_INFLECT = {
    IRREGULAR_FORMS,
    expandWordForms,
    wordsInflectionMatch,
    buildTermPattern
  };
}
