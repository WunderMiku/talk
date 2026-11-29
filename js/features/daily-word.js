/* ============================================================
   talk. — Daily word selector (personal wordbooks + cache pool
   with single-word length guard & East/West festival Easter eggs)
   ============================================================ */

export const DAILY_WORD_MIN_LEN = 3;
export const DAILY_WORD_MAX_LEN = 14;

// Single English word: ASCII letters only, with at most one internal hyphen
// (rejects phrases, chunks, sentences, numbers, Chinese terms, and awkward overlong words).
const SINGLE_WORD_RE = /^[A-Za-z]+(?:-[A-Za-z]+)?$/;

export function isEligibleDailyWord(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return false;
  if (clean.length < DAILY_WORD_MIN_LEN || clean.length > DAILY_WORD_MAX_LEN) return false;
  return SINGLE_WORD_RE.test(clean);
}

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/* ---------- Astronomical / algorithmic calendar helpers ---------- */

// Meeus / Jones / Butcher anonymous Gregorian algorithm for Easter Sunday.
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

// 4th Thursday of November (US Thanksgiving).
export function thanksgivingDay(year) {
  const nov1 = new Date(year, 10, 1);
  const firstThu = 1 + ((4 - nov1.getDay() + 7) % 7);
  return firstThu + 21;
}

// 21st-century solar-term day formula (valid 2000–2099; falls back gracefully outside).
function solarTermDay(year, c20, c21) {
  const y = year % 100;
  const c = year >= 2000 ? c21 : c20;
  return Math.floor(y * 0.2422 + c) - Math.floor(y / 4);
}

export function qingmingDay(year) {
  return solarTermDay(year, 5.59, 4.81); // April 4 or 5
}

export function summerSolsticeDay(year) {
  return solarTermDay(year, 22.2, 21.37); // June 21 or 22
}

export function winterSolsticeDay(year) {
  return solarTermDay(year, 22.6, 21.94); // December 21 or 22
}

let chineseCalendarFmt = null;
function getChineseCalendarFmt() {
  if (chineseCalendarFmt !== null) return chineseCalendarFmt;
  try {
    chineseCalendarFmt = new Intl.DateTimeFormat("en-u-ca-chinese", {
      month: "numeric",
      day: "numeric"
    });
  } catch (_) {
    chineseCalendarFmt = false;
  }
  return chineseCalendarFmt;
}

// Returns { month, day, isLeap } in the Chinese lunar calendar via native Intl, or null if unsupported.
export function chineseLunarDate(date = new Date()) {
  const fmt = getChineseCalendarFmt();
  if (!fmt) return null;
  try {
    // Use local noon to avoid DST / midnight timezone boundary shifts.
    const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
    const parts = fmt.formatToParts(noon);
    const rawMonth = parts.find((p) => p.type === "month")?.value || "";
    const rawDay = parts.find((p) => p.type === "day")?.value || "";
    const isLeap = /bis/i.test(rawMonth);
    const month = parseInt(rawMonth, 10);
    const day = parseInt(rawDay, 10);
    if (!Number.isFinite(month) || !Number.isFinite(day)) return null;
    return { month, day, isLeap };
  } catch (_) {
    return null;
  }
}

/* ---------- Curated East & West Festival Easter Eggs ---------- */

const LUNAR_FESTIVALS = {
  "1-1": {
    id: "spring-festival",
    badge: "春节 · 新岁",
    kicker: "新春彩蛋",
    word: "auspicious",
    phonetic: "/ɔːˈspɪʃ.əs/",
    pos: "adj.",
    register: "formal",
    translation: "吉兆的；万象更新、开了个好头的",
    short: "suggesting a bright, fortunate beginning ahead"
  },
  "1-15": {
    id: "lantern-festival",
    badge: "元宵 · 上元",
    kicker: "上元彩蛋",
    word: "lantern",
    phonetic: "/ˈlæn.tərn/",
    pos: "n.",
    register: "literary",
    translation: "灯笼；提灯夜行时那一点温润的光",
    short: "a warm portable lamp carried into the night"
  },
  "5-5": {
    id: "dragon-boat",
    badge: "端午 · 仲夏",
    kicker: "端午彩蛋",
    word: "fragrant",
    phonetic: "/ˈfreɪ.ɡrənt/",
    pos: "adj.",
    register: "literary",
    translation: "馥郁清香的；粽叶与艾草漫开的气息",
    short: "carrying a fresh, sweet, herbal scent"
  },
  "7-7": {
    id: "qixi",
    badge: "七夕 · 乞巧",
    kicker: "七夕彩蛋",
    word: "constellation",
    phonetic: "/ˌkɒn.stəˈleɪ.ʃən/",
    pos: "n.",
    register: "literary",
    translation: "星群；隔河相望、连缀成辉的星辰",
    short: "a pattern of stars linked together across the night sky"
  },
  "8-15": {
    id: "mid-autumn",
    badge: "中秋 · 望月",
    kicker: "中秋彩蛋",
    word: "luminous",
    phonetic: "/ˈluː.mɪ.nəs/",
    pos: "adj.",
    register: "literary",
    translation: "澄澈发光的；如满月清辉照亮夜色",
    short: "glowing softly with clear, steady light"
  },
  "9-9": {
    id: "double-ninth",
    badge: "重阳 · 登高",
    kicker: "重阳彩蛋",
    word: "autumnal",
    phonetic: "/ɔːˈtʌm.nəl/",
    pos: "adj.",
    register: "literary",
    translation: "深秋的；登高望远时的清冽与澄明",
    short: "crisp and reflective, belonging to late autumn"
  },
  "12-8": {
    id: "laba",
    badge: "腊八 · 岁暮",
    kicker: "腊八彩蛋",
    word: "simmer",
    phonetic: "/ˈsɪm.ər/",
    pos: "v.",
    register: "common",
    translation: "文火慢炖；寒冬里慢慢熬出香气的等待",
    short: "to cook gently just below boiling until flavours deepen"
  }
};

const LUNAR_EVE_FESTIVAL = {
  id: "lunar-eve",
  badge: "除夕 · 守岁",
  kicker: "除夕彩蛋",
  word: "hearth",
  phonetic: "/hɑːrθ/",
  pos: "n.",
  register: "literary",
  translation: "炉火边；家人围坐、灯火可亲的暖意",
  short: "the warm fireside heart of a home"
};

const GREGORIAN_FESTIVALS = {
  "1-1": {
    id: "new-year",
    badge: "元旦 · 新年",
    kicker: "元旦彩蛋",
    word: "threshold",
    phonetic: "/ˈθreʃ.həʊld/",
    pos: "n.",
    register: "literary",
    translation: "门槛；新一年悄然跨入的起点",
    short: "the doorway where a new chapter begins"
  },
  "2-14": {
    id: "valentines",
    badge: "情人节 · 彩蛋",
    kicker: "情人节",
    word: "ardor",
    phonetic: "/ˈɑːr.dər/",
    pos: "n.",
    register: "literary",
    translation: "炽热深情；毫不保留的心动与热忱",
    short: "warm, wholehearted passion and devotion"
  },
  "4-1": {
    id: "april-fools",
    badge: "愚人节 · 彩蛋",
    kicker: "愚人节",
    word: "whimsical",
    phonetic: "/ˈwɪm.zɪ.kəl/",
    pos: "adj.",
    register: "literary",
    translation: "异想天开的；带点狡黠与童趣的奇思",
    short: "playfully quaint, mischievous, and unexpected"
  },
  "4-23": {
    id: "world-book-day",
    badge: "读书日 · 彩蛋",
    kicker: "世界读书日",
    word: "marginalia",
    phonetic: "/ˌmɑːr.dʒɪˈneɪ.li.ə/",
    pos: "n.",
    register: "literary",
    translation: "书页批注；前人在书边留下的思考痕迹",
    short: "notes and quiet thoughts pencilled in the margins of a book"
  },
  "5-1": {
    id: "labour-day",
    badge: "劳动节 · 致敬",
    kicker: "劳动节",
    word: "craft",
    phonetic: "/krɑːft/",
    pos: "n.",
    register: "common",
    translation: "匠艺；以双手与耐心雕琢出的好东西",
    short: "skill honed through patient, attentive making"
  },
  "10-24": {
    id: "programmers-day",
    badge: "1024 · 彩蛋",
    kicker: "程序员节",
    word: "elegance",
    phonetic: "/ˈel.ɪ.ɡəns/",
    pos: "n.",
    register: "formal",
    translation: "精妙简洁；以最少笔墨解开复杂难题之美",
    short: "graceful simplicity that solves a hard problem cleanly"
  },
  "10-31": {
    id: "halloween",
    badge: "万圣节 · 彩蛋",
    kicker: "万圣夜",
    word: "eerie",
    phonetic: "/ˈɪə.ri/",
    pos: "adj.",
    register: "common",
    translation: "诡谲微凉的；南瓜灯影下令人起鸡皮疙瘩的神秘",
    short: "strangely unsettling in a quiet, spine-tingling way"
  },
  "12-24": {
    id: "christmas-eve",
    badge: "平安夜 · 静夜",
    kicker: "平安夜",
    word: "stillness",
    phonetic: "/ˈstɪl.nəs/",
    pos: "n.",
    register: "literary",
    translation: "静谧安宁；雪夜钟声落下前的温柔寂静",
    short: "a deep, hushed calm resting over the night"
  },
  "12-25": {
    id: "christmas",
    badge: "圣诞节 · 彩蛋",
    kicker: "圣诞节",
    word: "yule",
    phonetic: "/juːl/",
    pos: "n.",
    register: "literary",
    translation: "圣诞冬节；壁炉、松枝与冬日欢聚的古老名号",
    short: "an old poetic name for the midwinter Christmas season"
  },
  "12-31": {
    id: "new-years-eve",
    badge: "跨年夜 · 终章",
    kicker: "跨年夜",
    word: "epilogue",
    phonetic: "/ˈep.ɪ.lɒɡ/",
    pos: "n.",
    register: "literary",
    translation: "尾声；为这一整年轻轻合上书页的结语",
    short: "a closing scene that gathers up the year just lived"
  }
};

const EASTER_FESTIVAL = {
  id: "easter",
  badge: "复活节 · 春生",
  kicker: "复活节彩蛋",
  word: "renewal",
  phonetic: "/rɪˈnjuː.əl/",
  pos: "n.",
  register: "formal",
  translation: "复苏与新生；沉寂之后重新抽芽的生机",
  short: "the quiet return of life and fresh beginnings"
};

const THANKSGIVING_FESTIVAL = {
  id: "thanksgiving",
  badge: "感恩节 · 丰收",
  kicker: "感恩节彩蛋",
  word: "abundance",
  phonetic: "/əˈbʌn.dəns/",
  pos: "n.",
  register: "formal",
  translation: "丰盈满溢；围坐餐桌时值得致谢的富足",
  short: "a generous fullness worth sharing and giving thanks for"
};

const SOLAR_TERM_FESTIVALS = {
  qingming: {
    id: "qingming",
    badge: "清明 · 踏青",
    kicker: "清明节气",
    word: "verdant",
    phonetic: "/ˈvɜːr.dənt/",
    pos: "adj.",
    register: "literary",
    translation: "草木青翠的；春雨洗过后的新绿",
    short: "lush and fresh with new spring greenery"
  },
  summerSolstice: {
    id: "summer-solstice",
    badge: "夏至 · 盛夏",
    kicker: "夏至节气",
    word: "zenith",
    phonetic: "/ˈzen.ɪθ/",
    pos: "n.",
    register: "literary",
    translation: "天顶；白昼与光热抵达最盛的时刻",
    short: "the highest point the sun reaches in its arc"
  },
  winterSolstice: {
    id: "winter-solstice",
    badge: "冬至 · 一阳生",
    kicker: "冬至节气",
    word: "solstice",
    phonetic: "/ˈsɒl.stɪs/",
    pos: "n.",
    register: "literary",
    translation: "至日；长夜极处、日影回转的节点",
    short: "the turning point when the sun pauses at its farthest tilt"
  }
};

export function festivalDailyWord(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  // 1. Chinese Lunar festivals (including Lunar New Year's Eve via tomorrow == 1/1).
  const lunar = chineseLunarDate(date);
  if (lunar && !lunar.isLeap) {
    const lunarHit = LUNAR_FESTIVALS[`${lunar.month}-${lunar.day}`];
    if (lunarHit) return { ...lunarHit, isFestival: true };
  }
  const tomorrow = new Date(year, date.getMonth(), day + 1, 12, 0, 0);
  const nextLunar = chineseLunarDate(tomorrow);
  if (nextLunar && !nextLunar.isLeap && nextLunar.month === 1 && nextLunar.day === 1) {
    return { ...LUNAR_EVE_FESTIVAL, isFestival: true };
  }

  // 2. Fixed Gregorian & movable Western festivals.
  const gregHit = GREGORIAN_FESTIVALS[`${month}-${day}`];
  if (gregHit) return { ...gregHit, isFestival: true };

  const easter = easterSunday(year);
  if (month === easter.month && day === easter.day) {
    return { ...EASTER_FESTIVAL, isFestival: true };
  }
  if (month === 11 && day === thanksgivingDay(year)) {
    return { ...THANKSGIVING_FESTIVAL, isFestival: true };
  }

  // 3. Signature East Asian solar terms.
  if (month === 4 && day === qingmingDay(year)) {
    return { ...SOLAR_TERM_FESTIVALS.qingming, isFestival: true };
  }
  if (month === 6 && day === summerSolsticeDay(year)) {
    return { ...SOLAR_TERM_FESTIVALS.summerSolstice, isFestival: true };
  }
  if (month === 12 && day === winterSolsticeDay(year)) {
    return { ...SOLAR_TERM_FESTIVALS.winterSolstice, isFestival: true };
  }

  return null;
}

/* ---------- Deterministic Rendezvous Hashing (stable all day) ---------- */

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function rendezvousPick(candidates, seed) {
  if (!candidates.length) return null;
  let best = candidates[0];
  let bestScore = -1;
  for (const item of candidates) {
    const score = fnv1a32(`${seed}::${item.key}`);
    if (score > bestScore || (score === bestScore && item.key < best.key)) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/**
 * Selects today's daily word:
 *   1. East/West festival Easter egg if today is a special date.
 *   2. Deterministic daily random pick (Rendezvous Hashing) from the user's
 *      personal pool (wordbooks + cached single words, filtered to 3–14 char
 *      single English words).
 *   3. Built-in demo dailyWords fallback when the personal pool is empty.
 */
export function pickDailyWord({
  date = new Date(),
  wordbookTerms = [],
  cachedWords = [],
  builtinWords = {},
  builtinDailyKeys = []
} = {}) {
  const dateKey = localDateKey(date);

  // 1. Festival Easter egg takes priority on special calendar days.
  const festival = festivalDailyWord(date);
  if (festival) {
    const lower = festival.word.toLowerCase();
    const cachedMatch = cachedWords.find((item) => String(item?.word || "").trim().toLowerCase() === lower);
    const builtinMatch = builtinWords[lower];
    const base = cachedMatch?.data || builtinMatch || null;
    return {
      ...(base || {}),
      word: festival.word,
      phonetic: festival.phonetic || base?.phonetic || "",
      pos: festival.pos || base?.pos || "",
      register: festival.register || base?.register || "literary",
      translation: festival.translation,
      short: festival.short || base?.short || "",
      dailyBadge: `✦ ${festival.badge}`,
      dailyKickerLabel: festival.kicker,
      dailySource: "festival",
      isFestival: true,
      festivalId: festival.id
    };
  }

  // 2. Build deduplicated personal pool from wordbooks + word cache.
  const poolMap = new Map();

  for (const rec of cachedWords) {
    const data = rec?.data || rec;
    if (!data || data.kind === "chunk") continue;
    const term = String(data.word || rec?.word || "").trim();
    if (!isEligibleDailyWord(term)) continue;
    const key = term.toLowerCase();
    if (!poolMap.has(key)) {
      poolMap.set(key, {
        key,
        source: "cache",
        entry: {
          ...data,
          word: term,
          dailyBadge: "温故知新",
          dailySource: "cache",
          isFestival: false
        }
      });
    }
  }

  for (const rawTerm of wordbookTerms) {
    const term = String(rawTerm || "").trim();
    if (!isEligibleDailyWord(term)) continue;
    const key = term.toLowerCase();
    const existing = poolMap.get(key);
    if (existing) {
      // Saved in wordbook AND cached -> upgrade badge to highlight personal wordbook review.
      existing.source = "wordbook";
      existing.entry = {
        ...existing.entry,
        dailyBadge: "词册回顾",
        dailySource: "wordbook"
      };
      continue;
    }
    const builtin = builtinWords[key] || null;
    poolMap.set(key, {
      key,
      source: "wordbook",
      entry: builtin
        ? {
            ...builtin,
            word: builtin.word || term,
            dailyBadge: "词册回顾",
            dailySource: "wordbook",
            isFestival: false
          }
        : {
            word: term,
            phonetic: "",
            pos: "",
            register: "",
            translation: "来自你的词汇书库 · 点击深入看透",
            short: "",
            dailyBadge: "词册回顾",
            dailyKickerLabel: "词册",
            dailySource: "wordbook",
            isFestival: false
          }
    });
  }

  if (poolMap.size > 0) {
    const picked = rendezvousPick([...poolMap.values()], dateKey);
    if (picked) return picked.entry;
  }

  // 3. Built-in demo fallback for brand-new users with empty wordbooks & cache.
  const fallbackKeys = (Array.isArray(builtinDailyKeys) && builtinDailyKeys.length
    ? builtinDailyKeys
    : Object.keys(builtinWords)
  ).filter((k) => {
    const w = builtinWords[k];
    return w && isEligibleDailyWord(w.word || k);
  });

  if (!fallbackKeys.length) return null;
  const fallbackPool = fallbackKeys.map((k) => ({
    key: k.toLowerCase(),
    entry: {
      ...builtinWords[k],
      dailyBadge: "今日词条",
      dailySource: "builtin",
      isFestival: false
    }
  }));
  const picked = rendezvousPick(fallbackPool, dateKey);
  return picked ? picked.entry : null;
}
