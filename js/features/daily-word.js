/* ============================================================
   talk. — Daily word selector (personal wordbooks + cache pool
   with single-word length guard & East/West festival Easter eggs)
   ============================================================ */

export const DAILY_WORD_MIN_LEN = 3;
export const DAILY_WORD_MAX_LEN = 14;

// Single English word: ASCII letters only, with at most one internal hyphen
// (rejects phrases, chunks, sentences, numbers, Chinese terms, and awkward overlong words).
const SINGLE_WORD_RE = /^[A-Za-z]+(?:-[A-Za-z]+)?$/;

// Explicit derogatory / pejorative / offensive label markers in dictionary metadata or notes.
const DEROGATORY_LABEL_RE =
  /(?:含?贬义|贬称|蔑称|轻蔑|讥讽|侮辱|辱骂|粗俗|冒犯|忌讳|骂人|嘲讽|讽刺性|不礼貌|带有?贬意|贬损|脏话|污蔑|厌恶|\b(?:derogatory|pejorative|disapproving|offensive|insulting|slur|vulgar|contemptuous|disparaging|abusive|obscene|profane|taboo|scornful|mocking)\b)/i;

// Primary gloss cues that indicate a word is fundamentally pejorative / derogatory rather than neutral or positive.
const DEROGATORY_GLOSS_RE =
  /(?:愚蠢|蠢货|笨蛋|白痴|傻瓜|卑鄙|下流|无耻|恶毒|丑陋|可憎|令人作呕|傲慢|自大|虚伪|伪君子|马屁精|谄媚|懦夫|叛徒|恶棍|流氓|混蛋|渣滓|肮脏|腐败|堕落|邪恶|凶残|残忍|贪婪|吝啬|小气|嫉妒|怨恨|仇恨|恶臭|糟糕透顶|废柴|庸俗|粗鲁|野蛮|狂妄|狡诈|奸诈|阴险|狠毒|可耻|耻辱|窝囊|懒惰|邋遢|猥琐|低劣|劣质|拙劣|寄生虫|骗子|暴君|\b(?:idiot|idiotic|moron|moronic|foolish|stupid|despicable|contemptible|vile|loathsome|abhorrent|obnoxious|arrogant|hypocrite|hypocritical|sycophant|coward|cowardly|traitor|villain|scoundrel|bastard|filthy|corrupt|wicked|cruel|greedy|stingy|jealous|hatred|foul|vulgar|rude|barbaric|treacherous|shameful|lazy|sloppy|worthless|pathetic|disgusting|repulsive|detestable|odious|heinous|atrocious|malicious|spiteful|slander|scorn|deride|ridicule|humiliate|degrade|demean|belittle|squalid|sordid|sleazy|shabby|tacky|gaudy|crass|boorish|brash|pompous|pretentious|snobbish|smug|conceited|narcissistic|selfish|callous|ruthless|heartless|vindictive|petty|cynical|bigot|bigoted|fanatic|zealot|charlatan|swindler|crook|thug|bully|tyrant|despot|parasite|leech|wretch|slob|nitwit|dimwit|dunce|oaf|lout|cad|knave)\b)/i;

// Offline curated blocklist of common derogatory / pejorative / offensive / strongly negative English words
// so even uncached wordbook entries without dictionary metadata are never picked as Daily Word.
const DEROGATORY_WORD_SET = new Set([
  "abhorrent", "abject", "abominable", "abomination", "abusive", "accursed", "addict", "addled",
  "adulterer", "aloof", "amateurish", "amoral", "anachronistic", "animosity", "annoying", "antagonistic",
  "apathetic", "apathy", "appalling", "arrogance", "arrogant", "asinine", "atrocious", "atrocity",
  "avarice", "avaricious", "awful", "babble", "backstabber", "backstabbing", "bad", "banal",
  "barbaric", "barbarous", "baseless", "bastard", "beastly", "bedlam", "belligerent", "belittle",
  "betray", "betrayal", "betrayer", "bigot", "bigoted", "bigotry", "bitchy",
  "bitter", "blabber", "blatant", "blemish", "blight", "blockhead", "bloodthirsty", "blunder",
  "boastful", "bogus", "boor", "boorish", "boring", "bossy", "botch", "braggart",
  "brainless", "brash", "brat", "brazen", "bribe", "bribery", "brutal", "brutality",
  "buffoon", "bully", "bum", "bumbling", "bungle", "bungler", "cad", "calamity",
  "callous", "calumny", "cantankerous", "careless", "catastrophe", "censorious", "charlatan", "cheapskate",
  "cheat", "cheater", "childish", "churlish", "clumsy", "coarse", "cocky", "cold-blooded",
  "collusion", "complacent", "conceit", "conceited", "condescending", "conniving", "contempt", "contemptible",
  "contemptuous", "corrupt", "corruption", "coward", "cowardice", "cowardly", "cranky", "crass",
  "craven", "creepy", "cretin", "criminal", "crook", "crooked", "crude", "cruel",
  "cruelty", "curmudgeon", "cynic", "cynical", "cynicism", "daft", "damaging", "damnable",
  "dastardly", "deadbeat", "debase", "debauchery", "decadent", "deceit", "deceitful", "deceive",
  "deceptive", "defame", "defect", "defective", "degenerate", "degrade", "degrading", "delinquent",
  "delusional", "demean", "demeaning", "demented", "demonic", "demoralize", "denigrate", "deplorable",
  "depraved", "depravity", "derange", "deranged", "deride", "derision", "derisive", "derogatory",
  "despicable", "despise", "despot", "despotic", "detest", "detestable", "devious", "diabolical",
  "dictator", "dimwit", "dingy", "dirty", "disastrous", "disdain", "disdainful", "disgrace",
  "disgraceful", "disgust", "disgusting", "dishonest", "dishonesty", "dishonor", "disingenuous", "disloyal",
  "dismal", "dismissive", "disobedient", "disparage", "disparaging", "disreputable", "disrespect", "disrespectful",
  "distasteful", "dogmatic", "dolt", "doomed", "dope", "dork", "dorky", "douche",
  "drab", "dreadful", "dreary", "dregs", "drivel", "drone", "drunkard", "dubious",
  "dullard", "dumb", "dummy", "dunce", "dupe", "duplicitous", "duplicity", "egocentric",
  "egoist", "egotist", "egotistical", "elitist", "emasculate", "envious", "envy", "erratic",
  "evil", "execrable", "exploit", "exploitative", "extort", "extortion", "faked", "fake",
  "fallacious", "falsify", "fanatic", "fanatical", "fatuous", "faulty", "fawning", "feckless",
  "feeble", "felon", "feral", "fester", "fetid", "fickle", "fiend", "fiendish",
  "filth", "filthy", "flaky", "flawed", "flimsy", "floozy", "flunk", "fool",
  "foolhardy", "foolish", "foppish", "forger", "foul", "fraud", "fraudulent", "freak",
  "freakish", "freeloader", "frivolous", "frowsy", "fuddle", "fuddy-duddy", "fumble",
  "futile", "gaffe", "garish", "garrulous", "gaudy", "gauche", "ghastly", "gibberish",
  "glib", "gloomy", "glutton", "gluttonous", "gluttony", "goad", "gossip", "graceless",
  "greed", "greedy", "grim", "grimy", "grotesque", "grouchy", "grovel", "grubby",
  "grudge", "grumpy", "guile", "guilt", "guilty", "gullible", "hackneyed", "hag",
  "haggard", "half-baked", "half-witted", "hapless", "harass", "harassment", "hard-hearted", "harmful",
  "harsh", "hate", "hateful", "hatred", "haughty", "hazardous", "heartless", "hedonist",
  "heinous", "hellish", "heretic", "hideous", "hoarder", "hoax", "hollow", "hooligan",
  "horrendous", "horrible", "horrid", "horrific", "hostile", "hostility", "hubris", "humiliate",
  "humiliating", "hypocrisy", "hypocrite", "hypocritical", "hysterical", "idiocy", "idiot", "idiotic",
  "idler", "ignoble", "ignominious", "ignominy", "ignoramus", "ignorance", "ignorant", "ill-bred",
  "ill-mannered", "ill-natured", "illegal", "illegitimate", "illicit", "illiterate", "imbecile", "immature",
  "immoral", "immorality", "impatient", "impertinent", "impious", "implausible", "impolite", "impostor",
  "impotent", "imprudent", "impudent", "impure", "inane", "inapt", "incompetent", "inconsiderate",
  "incorrigible", "indecent", "indifferent", "indignant", "indolent", "inept", "ineptitude", "infamous",
  "infamy", "infantile", "inferior", "infidel", "ingrate", "inhuman", "inhumane", "iniquity",
  "injustice", "insane", "insanity", "insidious", "insincere", "insipid", "insolent", "insufferable",
  "insult", "insulting", "intolerant", "intrusive", "irascible", "irksome", "irrational", "irresponsible",
  "irritable", "jealous", "jealousy", "jeer", "jerk", "jingoistic", "joyless", "junk",
  "juvenile", "klutz", "knave", "knavish", "lackey", "lackluster", "lame", "languid",
  "lascivious", "lax", "laziness", "lazy", "lecher", "lecherous", "leech", "lethargic",
  "lewd", "liar", "libel", "libelous", "licentious", "lifeless", "lout", "loutish",
  "lousy", "lowlife", "ludicrous", "lugubrious", "lummox", "lunatic", "lurid", "lying",
  "macabre", "madman", "maladjusted", "malcontent", "malevolent", "malice", "malicious", "malign",
  "malignant", "malinger", "manipulative", "maniac", "maudlin", "mawkish", "meager", "mean-spirited",
  "mediocre", "meddlesome", "megalomaniac", "menace", "menacing", "mendacious", "mercenary", "merciless",
  "messy", "mindless", "misanthrope", "misbehave", "mischief", "miscreant", "miser", "miserable",
  "miserly", "misfit", "misguided", "mislead", "misleading", "misogynist", "mock", "mockery",
  "monstrous", "moody", "mooch", "morbid", "moron", "moronic", "morose", "mouthy",
  "muddle", "muddled", "mugger", "mundane", "murderer", "murderous", "murky", "myopic",
  "nagging", "naive", "narcissism", "narcissist", "narcissistic", "narrow-minded", "nasty", "naughty",
  "nauseating", "needy", "nefarious", "neglect", "neglectful", "negligent", "nepotism", "nerdy",
  "neurotic", "niggardly", "nightmare", "nimrod", "nincompoop", "nitpick", "nitwit", "no-good",
  "noisome", "nonsense", "nosy", "notorious", "noxious", "nuisance", "numbskull", "oaf",
  "oafish", "obdurate", "obnoxious", "obscene", "obscenity", "obsequious", "obstinate", "obtuse",
  "odious", "offend", "offender", "offensive", "officious", "ogre", "ominous", "onerous",
  "opportunist", "oppress", "oppression", "oppressive", "oppressor", "ostentatious", "outcast", "outlandish",
  "outrageous", "overbearing", "overrated", "overwrought", "pander", "parasite", "parasitic", "pariah",
  "parsimonious", "pathetic", "patronizing", "pedantic", "pedant", "peevish", "pejorative", "perfidious",
  "perfidy", "perilous", "perjury", "pernicious", "perverse", "pervert", "perverted", "pessimist",
  "pessimistic", "pest", "pesky", "petty", "petulant", "pharisee", "philistine", "phony",
  "picky", "pigheaded", "pillage", "pitiful", "pitiless", "plagiarize", "plague", "platitude",
  "plodding", "plunder", "poison", "poisonous", "pollute", "pompous", "poorly", "poser",
  "possessive", "potty", "prattle", "preachy", "predator", "predatory", "prejudice", "prejudiced",
  "preposterous", "presumptuous", "pretender", "pretension", "pretentious", "prickly", "prig", "priggish",
  "primitive", "profane", "profanity", "profligate", "propaganda", "provocative", "prude", "prudish",
  "psychopath", "puerile", "pugnacious", "puny", "pusillanimous", "putrid", "quack", "quarrelsome",
  "quibble", "quitter", "rabble", "rabid", "racism", "racist", "racketeer", "rancid",
  "rancor", "rancorous", "rankle", "rant", "rapacious", "rascal", "rash", "rat",
  "raunchy", "ravenous", "reactionary", "reckless", "redundant", "regressive", "reject", "relentless",
  "remiss", "remorseless", "renegade", "repellent", "reprehensible", "reprobate", "repugnant", "repulsive",
  "resent", "resentful", "resentment", "retarded", "revenge", "revengeful", "revolting", "ridicule",
  "ridiculous", "riffraff", "rigid", "ripoff", "rotten", "roughneck", "rowdy", "rubbish",
  "rude", "rudeness", "ruffian", "ruin", "ruinous", "ruthless", "sabotage", "saboteur",
  "sadism", "sadist", "sadistic", "salacious", "sanctimonious", "sap", "sarcasm", "sarcastic",
  "sardonic", "savage", "savagery", "scab", "scam", "scammer", "scandal", "scandalous",
  "scapegoat", "scathing", "schemer", "scheming", "schmuck", "scoff", "scold", "scorn",
  "scornful", "scoundrel", "scourge", "scowl", "scrawny", "scruffy", "scum", "scummy",
  "scurrilous", "scurvy", "seamy", "sedition", "seditious", "seedy", "self-centered", "self-righteous",
  "selfish", "sellout", "senile", "senseless", "servile", "sexism", "sexist", "shabby",
  "shady", "shallow", "sham", "shame", "shameful", "shameless", "shifty", "shirk",
  "shirker", "shoddy", "short-sighted", "shrew", "shrewish", "shrill", "shyster", "sickening",
  "silly", "simpleton", "sinful", "sinister", "sissy", "skeptical", "sketchy", "skimp",
  "skimpy", "skunk", "slack", "slacker", "slander", "slanderous", "slapdash", "slavish",
  "sleaze", "sleazy", "slimy", "slob", "slobber", "sloppy", "sloth", "slothful",
  "slouch", "slovenly", "sludge", "sluggish", "slum", "slur", "sly", "smarmy",
  "smelly", "smug", "smut", "smutty", "snaky", "snappy", "snarky", "sneak",
  "sneaky", "sneer", "snide", "snitch", "snivel", "snob", "snobbery", "snobbish",
  "snoop", "snooty", "snotty", "sordid", "sorry", "sot", "soulless", "sour",
  "spendthrift", "spineless", "spite", "spiteful", "spoiled", "sponger", "squalid", "squalor",
  "squander", "squeamish", "stagnant", "stale", "stalker", "stammer", "stench", "stiff-necked",
  "stigma", "stingy", "stink", "stinker", "stinky", "stodgy", "stooge", "stubborn",
  "stuffy", "stupid", "stupidity", "substandard", "subversive", "sucker", "sulky", "sullen",
  "supercilious", "superficial", "surliness", "surly", "swindle", "swindler", "swine", "sycophant",
  "sycophantic", "tacky", "tactless", "taint", "tainted", "tantrum", "tardy", "tarnish",
  "tawdry", "tedious", "temperamental", "terrible", "terrifying", "terror", "terrorist", "testy",
  "thief", "thievery", "thuggish", "thug", "timid", "tiresome", "toady",
  "torment", "tormentor", "torpid", "toxic", "traitor", "traitorous", "tramp", "trash",
  "trashy", "treacherous", "treachery", "treason", "treasonous", "tricky", "trifling", "trite",
  "troll", "troublesome", "truant", "truculent", "twit", "two-faced", "tyrannical", "tyranny",
  "tyrant", "ugliness", "ugly", "ulterior", "unacceptable", "unaccountable", "unappealing", "unattractive",
  "unbearable", "unbecoming", "uncaring", "uncivil", "uncivilized", "unclean", "uncomfortable",
  "uncooperative", "uncouth", "unctuous", "underhanded", "undesirable", "undisciplined", "uneducated", "unethical",
  "unfair", "unfaithful", "unfeeling", "unfit", "unforgiving", "unfortunate", "unfriendly", "ungodly",
  "ungrateful", "unhappy", "unhealthy", "unhelpful", "unhinged", "unholy", "uninformed", "uninspiring",
  "unintelligent", "unjust", "unkempt", "unkind", "unlawful", "unlikable", "unlucky", "unmanageable",
  "unmannerly", "unmerciful", "unnatural", "unnecessary", "unpleasant", "unpopular", "unprincipled", "unproductive",
  "unprofessional", "unqualified", "unreasonable", "unrefined", "unreliable", "unruly", "unsafe", "unsatisfactory",
  "unsavory", "unscrupulous", "unseemly", "unsettled", "unsightly", "unskilled", "unsophisticated",
  "unsound", "unstable", "unsteady", "unsuccessful", "unsuitable", "unsympathetic", "untidy", "untimely",
  "untrue", "untrustworthy", "unwanted", "unwarranted", "unwelcome", "unwieldy", "unwise",
  "unworthy", "upstart", "uptight", "useless", "usurp", "usurper", "vacuous", "vagrant",
  "vain", "vandal", "vandalism", "vandalize", "vanity", "vapid", "venal", "vengeful",
  "venom", "venomous", "vermin", "vicious", "vile", "vilify", "villain", "villainous",
  "vindictive", "violate", "violation", "violent", "viper", "virulent", "vituperative", "volatile",
  "vulgar", "vulgarity", "wacky", "wail", "wasteful", "wastrel", "wayward", "weak-minded",
  "weakling", "weasel", "weirdo", "wench", "whiner", "whiny", "whore", "wicked",
  "wickedness", "wimp", "wimpy", "windbag", "wither", "witless", "woeful", "worthless",
  "wrath", "wrathful", "wreck", "wretch", "wretched", "wrong", "wrongdoer", "wrongful",
  "xenophobia", "xenophobic", "yokel", "zealot", "zealotry"
]);

export function isEligibleDailyWord(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return false;
  if (clean.length < DAILY_WORD_MIN_LEN || clean.length > DAILY_WORD_MAX_LEN) return false;
  return SINGLE_WORD_RE.test(clean);
}

/**
 * Ensures the Daily Word stays neutral or positive by excluding derogatory,
 * pejorative, insulting, or strongly negative terms via:
 *   1. Offline curated derogatory lexicon (catches uncached wordbook terms).
 *   2. Cached entry connotation/tone & sense/note register labels.
 *   3. Primary Chinese/English gloss pejorative cues.
 */
export function isNonDerogatoryDailyWord(term, data = null) {
  const key = String(term || data?.word || "").trim().toLowerCase();
  if (!key) return false;
  if (DEROGATORY_WORD_SET.has(key)) return false;
  // Also catch simple plural/past/comparative inflections of blocklisted roots (e.g. hypocrites, idiots, bullies).
  if (key.endsWith("ies") && key.length > 5 && DEROGATORY_WORD_SET.has(`${key.slice(0, -3)}y`)) return false;
  if (key.endsWith("es") && key.length > 4 && DEROGATORY_WORD_SET.has(key.slice(0, -2))) return false;
  if (key.endsWith("s") && key.length > 4 && DEROGATORY_WORD_SET.has(key.slice(0, -1))) return false;
  if (key.endsWith("ed") && key.length > 5 && (DEROGATORY_WORD_SET.has(key.slice(0, -2)) || DEROGATORY_WORD_SET.has(key.slice(0, -1)))) return false;
  if (key.endsWith("ly") && key.length > 5 && DEROGATORY_WORD_SET.has(key.slice(0, -2))) return false;

  if (!data || typeof data !== "object") return true;

  const connotation = [data.connotation, data.tone, data.sentiment, data.register]
    .filter(Boolean)
    .join(" ");
  if (connotation && DEROGATORY_LABEL_RE.test(connotation)) return false;

  const senseTexts = [];
  const primaryGlosses = [data.translation, data.short];
  if (Array.isArray(data.senses)) {
    data.senses.forEach((sense, idx) => {
      if (!sense) return;
      if (typeof sense === "string") {
        senseTexts.push(sense);
        if (idx === 0) primaryGlosses.push(sense);
        return;
      }
      const tags = Array.isArray(sense.tags) ? sense.tags.join(" ") : (sense.tag || sense.label || "");
      senseTexts.push(tags, sense.register || "", sense.note || "", sense.zh || "", sense.en || "");
      if (idx === 0) primaryGlosses.push(sense.zh || "", sense.en || "", sense.meaning || "");
    });
  }
  if (Array.isArray(data.posGroups)) {
    data.posGroups.forEach((group, gIdx) => {
      const items = Array.isArray(group?.senses) ? group.senses : [];
      items.forEach((sense, sIdx) => {
        if (!sense) return;
        const tags = Array.isArray(sense.tags) ? sense.tags.join(" ") : (sense.tag || sense.label || "");
        senseTexts.push(tags, sense.note || "", sense.zh || "", sense.en || "");
        if (gIdx === 0 && sIdx === 0) primaryGlosses.push(sense.zh || "", sense.en || "");
      });
    });
  }

  const labelBlob = [data.note, data.usage, data.register, ...senseTexts].filter(Boolean).join(" ");
  if (labelBlob && DEROGATORY_LABEL_RE.test(labelBlob)) return false;

  const primaryBlob = primaryGlosses.filter(Boolean).join(" ");
  if (primaryBlob && DEROGATORY_GLOSS_RE.test(primaryBlob)) return false;

  return true;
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

  // 2. Build deduplicated personal pool from wordbooks + word cache (neutral/positive only).
  const poolMap = new Map();
  const rejectedKeys = new Set();

  for (const rec of cachedWords) {
    const data = rec?.data || rec;
    if (!data || data.kind === "chunk") continue;
    const term = String(data.word || rec?.word || "").trim();
    if (!isEligibleDailyWord(term)) continue;
    const key = term.toLowerCase();
    if (!isNonDerogatoryDailyWord(term, data)) {
      rejectedKeys.add(key);
      continue;
    }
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
    if (rejectedKeys.has(key)) continue;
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
    if (!isNonDerogatoryDailyWord(term, builtin)) {
      rejectedKeys.add(key);
      continue;
    }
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
    return w && isEligibleDailyWord(w.word || k) && isNonDerogatoryDailyWord(w.word || k, w);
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
