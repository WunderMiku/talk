/* ============================================================
   talk. — Intensive Reader & Vector PDF Booklet Module
   Renders reading docs in a pushed .reader-workspace sub-page
   over #workspace-root while keeping the Reader landing L0 live;
   auto-regenerates missing per-language overviews/blocks on switch.
   Reading comfort layer: distraction-free Reading Mode, scroll-driven reading progress,
   position memory (doc.readPos), Aa typography prefs, zero-overlap highlights/notes
   (doc.marks), and grouped highlight digest with one-click AI explain (doc.markDigest).
   Bridges cleanly with app.js via window.__TALK_BRIDGE__
   ============================================================ */
(function () {
  const DB_NAME = "talk.docs.v1";
  const DB_VERSION = 1;
  const MAX_DOCS = 20;
  const MAX_CONCURRENCY = 3;

  let dbPromise = null;
  const memDocs = new Map();
  const memBlocks = new Map();

  const readerState = {
    view: "input", // "input" | "doc"
    doc: null,
    overview: null,
    overviewState: "idle", // "idle" | "loading" | "done" | "error"
    overviewError: "",
    blockResults: new Map(), // blockIndex -> { status, data, error }
    recentDocs: [],
    focusEn: false,
    readingMode: false,
    lastMarkColor: 0,
    simplifyOnInput: false,
    wbBookId: "",
    wbSelected: new Set(),
    wbLevel: "",
    wbLength: "medium",
    wbSmartFilter: true,
    wbGenerating: false,
    wbSheetOpen: false,
    rssSheetOpen: false,
    rssFeedFilter: "all",
    rssRefreshing: false,
    showSimplified: true,
    modalOpen: false,
    opts: {
      cover: true,
      translation: true,
      focus: true,
      notes: true,
      appendix: true,
      bindingMargin: false
    },
    runSeq: 0,
    abortController: null,
    docScrollTop: 0
  };

  /* ---------- Built-in Offline Demo Sample ---------- */
  const BUILTIN_SAMPLE_RAW = `# The Quiet Architecture of Frictionless Convenience

## Why the tools built to save us time are subtly reshaping how we think

For the past decade, Silicon Valley has treated friction as an *unalloyed evil*. Every tap removed from a checkout flow, every paragraph condensed into three bullet points, and every awkward pause smoothed over by an autocomplete prompt has been celebrated as an unambiguous triumph of design. Yet what seemed like a modest concession to speed at first glance has quietly hollowed out the very cognitive guardrails that deep judgment relies upon.

Consider how an ordinary reader now encounters a difficult text. Not long ago, stumbling over an unfamiliar idiom or a dense policy clause forced a brief, productive halt. You had to re-read the preceding sentence, weigh the author's tone, and piece together the implied argument before moving on. Today, a single hover summons an instant summary that papers over ambiguity before you even notice it was there. The result is a deceptive sense of fluency: readers glide effortlessly across the surface of an argument while missing the undercurrents entirely.

## The paradox of borrowed certainty

Corporate leaders have embraced this shift with telling enthusiasm. When a major software firm recently unveiled its latest "instant comprehension" suite, its chief executive hedged his endorsement so carefully that you could almost hear the legal team's exit strategy warming up in the background. Productivity gains, he assured investors, were "directionally encouraging"—a phrase that, in boardroom English, reliably translates to "do not ask for audited numbers."

The deeper problem is not that automated summaries are occasionally wrong, though hallucinations still surface in the most inconvenient places. It is that they flatten register and erase hesitation. In diplomacy, law, and serious journalism, the gap between *suggests* and *demonstrates*, or between a *measured rebuke* and a *blunt refusal*, is where the real news lives. Strip away those subtle qualifiers in the name of efficiency, and you are left with prose that sounds authoritative precisely because it has been scrubbed clean of nuance.

## Designing for productive pause

None of this is a plea to return to paper ledgers or dusty reference shelves. Speed has its rightful place: no one wants to spend ten minutes decoding a train timetable or a routine customs form. The mistake lies in assuming that every reading task belongs on the same conveyor belt. Beneath the brisk civility of our productivity dashboards lingers a quiet reckoning that software makers have barely begun to name.

A more mature generation of tools will learn when to get out of the way—and when to slow the reader down on purpose. Instead of burying a thorny sentence under a generic paraphrase, good design should illuminate its load-bearing joints: why a writer inverted a clause, how a single metaphor tilts the moral weight of a paragraph, and where a familiar word quietly shifts its allegiance. Convenience is easy to engineer; clarity that actually sticks requires a little well-placed resistance.`;

  const BUILTIN_SAMPLE_OVERVIEW = {
    kind: "docOverview",
    titleZh: "无摩擦便利的静默架构",
    subtitle: "当效率抹平认知阻力，深度判断力正悄然流失",
    genre: "科技评论",
    tone: "克制冷峻、暗含讽刺",
    summary: "文章剖析了硅谷将「消除摩擦」奉为圭臬的设计哲学，指出即时摘要、一键压缩与自动补全虽然换来了表面流畅，却悄然掏空了深度判断赖以运转的认知护栏。作者认为，真正的清晰并非来自抹平一切复杂性，而是学会在关键节点为读者保留「生产性停顿」。",
    readingTips: [
      "留意作者如何用「动作极轻 + 后果极重」的搭配（如 quietly hollowed out、papers over）制造典型外刊式的英式冷讽。",
      "阅读第 2 节时，重点观察作者对职场黑话（directionally encouraging）与语域差异（suggests vs. demonstrates）的拆解。"
    ],
    glossary: [
      { term: "frictionless convenience", zh: "无摩擦便利", note: "指科技产品消除一切操作与思考阻力的设计执念" },
      { term: "cognitive guardrails", zh: "认知护栏", note: "借用道路护栏比喻防止思维失控的慢思考机制" },
      { term: "productive halt", zh: "生产性停顿", note: "阅读受阻时迫使大脑回看、反思的必要停留" },
      { term: "load-bearing joints", zh: "承重关节", note: "隐喻长难句中撑起逻辑与修辞重心的关键节点" }
    ]
  };

  const BUILTIN_SAMPLE_BLOCKS = [
    {
      kind: "docBlock",
      translation: "过去十年间，硅谷一直把「摩擦」视作彻头彻尾的恶。结账流程里省掉的每一次点击、长段文字压成的三个要点、自动补全抹平的每一处尴尬停顿，全都被奉为设计史上的绝对胜利。然而，这步初看温和的妥协，却在不动声色间掏空了深度判断赖以立身的认知护栏。\n\n看看普通读者如今如何面对晦涩文本就知道了。不久之前，撞上一个生僻习语或密不透风的政策条款，会逼着人来一次短暂却有益的「生产性停顿」：你得回读前句、掂量语气，拼出弦外之音再往下走。如今鼠标轻轻一悬停，即时摘要便在你察觉歧义之前将其粉饰平整。由此换来的是一种极具欺骗性的流畅感：读者在论点表面滑行自如，却彻底错过了底下的暗流。",
      focusSentence: {
        en: "Yet what seemed like a modest concession to speed at first glance has quietly hollowed out the very cognitive guardrails that deep judgment relies upon.",
        why: "用 What seemed like... 主语从句刻意压低前半句预期，再以 quietly hollowed out + 尾重定语从句完成冷峻反转，是典型的外刊「先抑后扬」句式。"
      },
      notes: [
        { term: "unalloyed evil", pos: "phr.", inContextZh: "纯粹的恶", nuance: "alloy 本指合金掺杂，unalloyed 即「不掺杂质的」。比 pure evil 多了一层对硅谷零容忍态度的冷峻反讽。", chunk: "treat <X> as an unalloyed evil" },
        { term: "hollowed out", pos: "v.", inContextZh: "掏空；名存实亡", nuance: "与 quietly 连用，描绘出「外壳依然光鲜完整，内部支撑已被悄悄抽空」的画面，呼应标题 Architecture。", chunk: "quietly hollow out <guardrails>" },
        { term: "cognitive guardrails", pos: "n.", inContextZh: "认知护栏", nuance: "借用高速路护栏隐喻那些迫使大脑慢下来、防止盲目下判断的思维防线。" },
        { term: "productive halt", pos: "n.", inContextZh: "生产性停顿", nuance: "刻意制造的矛盾修辞：效率主义把停顿视为浪费，作者却指出卡顿恰恰是深度理解诞生的时刻。" },
        { term: "papers over", pos: "phr.", inContextZh: "掩盖；粉饰", nuance: "源自 paper over the cracks（用壁纸糊住墙缝），暗讽即时摘要只是把歧义糊平。", chunk: "paper over <ambiguity / cracks>" }
      ],
      simplifiedText: "For the past decade, Silicon Valley has treated friction as an unalloyed evil. Every tap removed from a checkout flow, every paragraph shortened into three bullet points, and every awkward pause smoothed over by an autocomplete prompt has been celebrated as a clear victory of design. Yet what seemed like a small give-in to speed at first glance has quietly hollowed out the very cognitive guardrails that deep judgment relies upon.\n\nConsider how an ordinary reader now encounters a difficult text. Not long ago, running into an unfamiliar idiom or a hard-to-read policy clause forced a brief, productive halt. You had to re-read the earlier sentence, weigh the author's tone, and piece together the hidden argument before moving on. Today, a single hover brings up an instant summary that papers over confusion before you even notice it was there. The result is a misleading sense of fluency: readers glide easily across the surface of an argument while missing the deeper currents entirely.",
      replacements: [
        { simplified: "a clear victory", original: "an unambiguous triumph", note: "原词 unambiguous triumph 语气更庄重宏大，带反讽味" },
        { simplified: "small give-in", original: "modest concession", note: "原词 modest concession 是标准外交/政经书面语" },
        { simplified: "brings up", original: "summons", note: "原词 summons（召唤）把算法弹窗写得像施法" },
        { simplified: "misleading", original: "deceptive", note: "原词 deceptive 比 misleading 更强调表面诱人" }
      ]
    },
    {
      kind: "docBlock",
      translation: "企业高管们对这一转向展现出的热情耐人寻味。某大型软件公司最近发布最新「即时理解」套件时，首席执行官站台背书却字字设防，谨慎得让人几乎能听见幕后法务团队的撤退引擎正在嗡嗡预热。他向投资者保证，生产力提升「方向上令人鼓舞」——在董事会黑话里，这话翻成大白话就是「别追问审计数字」。\n\n更深层的问题并不在于自动摘要偶尔出错，而在于它们抹平了语域层级、擦掉了犹豫的痕迹。在外交、法律与严肃新闻里，真正的新闻就藏在「暗示」与「证实」、或「克制斥责」与「直白拒绝」之间的毫厘之差里。以效率之名剥掉这些微妙限定词，文字之所以听起来掷地有声，恰恰是因为它被彻底清洗得只剩扁平结论。",
      focusSentence: {
        en: "Strip away those subtle qualifiers in the name of efficiency, and you are left with prose that sounds authoritative precisely because it has been scrubbed clean of nuance.",
        why: "祈使句 + and 构成隐性因果，scrubbed clean of nuance 与前文 authoritative 形成辛辣反讽，揭示「伪权威」的本质。"
      },
      notes: [
        { term: "telling enthusiasm", pos: "phr.", inContextZh: "耐人寻味的热情", nuance: "telling 此处不是「讲述」，而是「泄露真相的、颇具说明性的」，暗指高管热捧背后另有盘算。", chunk: "a telling <detail / reaction>" },
        { term: "hedged his endorsement", pos: "phr.", inContextZh: "背书时留足后手", nuance: "hedge 由「树篱 → 金融对冲」转义为「说话留退路」，与正式站台（endorsement）拼出强烈荒诞感。", chunk: "hedge one's <endorsement / bets>" },
        { term: "directionally encouraging", pos: "adj.", inContextZh: "趋势向好但缺实据", nuance: "经典华尔街/硅谷委婉语，用模糊的「方向不错」遮掩拿不出硬数据的窘境。" },
        { term: "flatten register", pos: "v.", inContextZh: "抹平语域层级", nuance: "register 指语言随场合变化的正式度与分寸感；flatten 描绘出 AI 把一切语气压成同一高度的失真。", chunk: "flatten <register / nuance>" },
        { term: "scrubbed clean", pos: "phr.", inContextZh: "彻底擦洗干净", nuance: "scrub 带用力刷洗的机械粗暴感，反讽「过度净化的文字反而显出伪权威」。", chunk: "scrub <prose> clean of nuance" }
      ]
    },
    {
      kind: "docBlock",
      translation: "这并非呼吁大家回归纸质账本或积灰的参考书架。速度自有其正当位置：没人愿意花十分钟破译列车时刻表或常规海关表格。错就错在想当然地认为所有阅读任务都该放在同一条流水线上处理。在我们那些利落克制的效率仪表盘之下，潜藏着一场软件制造商几乎尚未命名的无声清算。\n\n更成熟的一代工具将学会何时退居幕后——以及何时刻意放慢读者的节奏。好的设计不应把棘手的句子掩埋在泛泛改写之下，而应照亮其「承重关节」：作者为何倒装从句、单个隐喻如何倾斜段落的道德分量、熟悉词汇又在哪里悄然改变立场。制造便利轻而易举，但真正能沉淀下来的清晰度，需要一点恰到好处的阻力。",
      focusSentence: {
        en: "Beneath the brisk civility of our productivity dashboards lingers a quiet reckoning that software makers have barely begun to name.",
        why: "介词短语前置 + 主谓倒装，先铺开表面礼貌高效的仪表盘，最后才缓缓推出悬而未决的「无声清算」，余韵极强。"
      },
      notes: [
        { term: "conveyor belt", pos: "n.", inContextZh: "同一条流水线", nuance: "批评软件把查时刻表和读深度长文塞进同一种流水线式速读处理。" },
        { term: "brisk civility", pos: "phr.", inContextZh: "利落克制的表面礼貌", nuance: "brisk 是干脆利落、不拖泥带水；civility 是维持距离的体面，精准刻画效率工具冷冰冰的顺滑。" },
        { term: "quiet reckoning", pos: "n.", inContextZh: "无声的隐性清算", nuance: "reckoning 本指「结清旧账」，与 quiet 构成张力，指代迟早要面对的认知退化代价。" },
        { term: "load-bearing joints", pos: "n.", inContextZh: "承重关节", nuance: "借用建筑结构术语，指一句话里撑起全部语气与逻辑的关键词眼与从句枢纽。" },
        { term: "shifts its allegiance", pos: "phr.", inContextZh: "悄然改变语境立场", nuance: "拟人修辞：形容熟词在特定语境中背离原本常规含义、转向全新语义阵营的「熟词僻义」。" }
      ]
    }
  ];

  const BUILTIN_SAMPLE_OVERVIEW_EN = {
    kind: "docOverview",
    titleZh: "The Quiet Architecture of Frictionless Convenience",
    subtitle: "When speed sands away productive friction, deep judgment erodes quietly.",
    genre: "Tech Essay",
    tone: "Measured, understated, quietly ironic",
    summary: "This essay examines Silicon Valley's devotion to eliminating friction, arguing that instant summaries, collapsed paragraphs, and frictionless UX create an illusion of fluency while hollowing out the slow cognitive habits that judgment depends on. Lasting clarity comes not from smoothing away every difficulty, but from illuminating a text's load-bearing joints.",
    readingTips: [
      "Watch how light, understated verbs pair with heavy consequences (e.g., quietly hollowed out, papers over) to build dry editorial irony.",
      "In Section 2, notice how corporate euphemism (directionally encouraging) contrasts with exact register distinctions (suggests vs. demonstrates)."
    ],
    glossary: [
      { term: "frictionless convenience", zh: "effortless, zero-resistance UX", note: "Design philosophy that removes every pause or cognitive hurdle." },
      { term: "cognitive guardrails", zh: "mental checkpoints", note: "Slow-thinking habits that keep hasty judgment from drifting off course." },
      { term: "productive halt", zh: "useful pause", note: "A brief stop over dense prose that forces rereading and genuine comprehension." },
      { term: "load-bearing joints", zh: "structural pivots", note: "Key verbs, inversions, and metaphors carrying a sentence's logical weight." }
    ]
  };

  const BUILTIN_SAMPLE_BLOCKS_EN = [
    {
      kind: "docBlock",
      translation: "",
      focusSentence: {
        en: "Yet what seemed like a modest concession to speed at first glance has quietly hollowed out the very cognitive guardrails that deep judgment relies upon.",
        why: "Opens with a concessive nominal clause (What seemed like...) that lowers expectations, then pivots sharply on 'quietly hollowed out' into a weighty closing relative clause."
      },
      notes: [
        { term: "unalloyed evil", pos: "phr.", inContextZh: "pure, unmixed evil", nuance: "From metallurgy (alloy): sharper and drier than 'pure evil', echoing Silicon Valley's absolutism.", chunk: "treat <X> as an unalloyed evil" },
        { term: "hollowed out", pos: "v.", inContextZh: "emptied from within", nuance: "Paired with 'quietly', it pictures an intact shell whose inner structure has been silently carved away.", chunk: "quietly hollow out <guardrails>" },
        { term: "cognitive guardrails", pos: "n.", inContextZh: "thinking safeguards", nuance: "Highway-barrier metaphor for the reflective pauses that stop snap judgments." },
        { term: "productive halt", pos: "n.", inContextZh: "fruitful pause", nuance: "Deliberate tension: speed culture treats stopping as waste, yet stopping is where real reading begins." },
        { term: "papers over", pos: "phr.", inContextZh: "glosses over; hides", nuance: "From 'paper over the cracks' — implies summaries conceal ambiguity instead of resolving it.", chunk: "paper over <ambiguity / cracks>" }
      ],
      simplifiedText: "For the past decade, Silicon Valley has treated friction as an unalloyed evil. Every tap removed from a checkout flow, every paragraph shortened into three bullet points, and every awkward pause smoothed over by an autocomplete prompt has been celebrated as a clear victory of design. Yet what seemed like a small give-in to speed at first glance has quietly hollowed out the very cognitive guardrails that deep judgment relies upon.\n\nConsider how an ordinary reader now encounters a difficult text. Not long ago, running into an unfamiliar idiom or a hard-to-read policy clause forced a brief, productive halt. You had to re-read the earlier sentence, weigh the author's tone, and piece together the hidden argument before moving on. Today, a single hover brings up an instant summary that papers over confusion before you even notice it was there. The result is a misleading sense of fluency: readers glide easily across the surface of an argument while missing the deeper currents entirely.",
      replacements: [
        { simplified: "a clear victory", original: "an unambiguous triumph", note: "More elevated and faintly ironic than 'clear victory'." },
        { simplified: "small give-in", original: "modest concession", note: "Standard diplomatic and editorial register." },
        { simplified: "brings up", original: "summons", note: "Makes an algorithmic pop-up feel almost conjured like a spell." },
        { simplified: "misleading", original: "deceptive", note: "Suggests a polished surface that actively lulls the reader." }
      ]
    },
    {
      kind: "docBlock",
      translation: "",
      focusSentence: {
        en: "Strip away those subtle qualifiers in the name of efficiency, and you are left with prose that sounds authoritative precisely because it has been scrubbed clean of nuance.",
        why: "Imperative + 'and' sets up a brisk cause-and-effect cadence, while 'scrubbed clean of nuance' undercuts 'authoritative' with biting irony."
      },
      notes: [
        { term: "telling enthusiasm", pos: "phr.", inContextZh: "revealing eagerness", nuance: "'Telling' means revealing something unintended — hinting at self-interest behind executive praise.", chunk: "a telling <detail / reaction>" },
        { term: "hedged his endorsement", pos: "phr.", inContextZh: "qualified his praise cautiously", nuance: "From financial hedging: backing a product publicly while leaving a legal escape hatch.", chunk: "hedge one's <endorsement / bets>" },
        { term: "directionally encouraging", pos: "adj.", inContextZh: "vaguely positive without hard proof", nuance: "Classic corporate euphemism used when audited metrics aren't ready to be quoted." },
        { term: "flatten register", pos: "v.", inContextZh: "level out tone and formality", nuance: "'Register' is how prose shifts with context; 'flatten' shows summaries ironing everything into one bland voice.", chunk: "flatten <register / nuance>" },
        { term: "scrubbed clean", pos: "phr.", inContextZh: "scoured free of detail", nuance: "Carries a harsh, mechanical force — over-cleaned prose sounds sure only because complexity was erased.", chunk: "scrub <prose> clean of nuance" }
      ]
    },
    {
      kind: "docBlock",
      translation: "",
      focusSentence: {
        en: "Beneath the brisk civility of our productivity dashboards lingers a quiet reckoning that software makers have barely begun to name.",
        why: "Fronted prepositional phrase triggers subject-verb inversion, delaying 'a quiet reckoning' until the end for resonant emphasis."
      },
      notes: [
        { term: "conveyor belt", pos: "n.", inContextZh: "assembly-line workflow", nuance: "Critiques treating quick lookups and deep essays as identical factory tasks." },
        { term: "brisk civility", pos: "phr.", inContextZh: "crisp, impersonal politeness", nuance: "'Brisk' is swift and efficient; 'civility' is cool courtesy — together they capture sleek, detached software UX." },
        { term: "quiet reckoning", pos: "n.", inContextZh: "unspoken day of account", nuance: "'Reckoning' means settling an overdue bill; paired with 'quiet', it points to a deferred cognitive cost." },
        { term: "load-bearing joints", pos: "n.", inContextZh: "key structural hinges", nuance: "Architectural metaphor for the clauses and word choices holding a paragraph's argument upright." },
        { term: "shifts its allegiance", pos: "phr.", inContextZh: "quietly changes meaning in context", nuance: "Personifies a familiar word pivoting away from its everyday sense into a new rhetorical role." }
      ]
    }
  ];

  /* ---------- Utilities ---------- */
  function isPureEn() {
    return Boolean(window.TALK_I18N?.isPureEnglish);
  }

  function isEnUi() {
    return Boolean(window.TALK_I18N?.isEnglish);
  }

  function hasCjk(str) {
    return /[\u3400-\u9fff]/.test(String(str || ""));
  }

  function pureClean(str) {
    const s = String(str ?? "").trim();
    if (!s) return "";
    if (isPureEn() && hasCjk(s)) return "";
    return s;
  }

  function distinctGloss(term, rawGloss) {
    const g = isPureEn() ? pureClean(rawGloss) : String(rawGloss ?? "").trim();
    if (!g) return "";
    const norm = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
    if (norm(term) && norm(g) === norm(term)) return "";
    return g;
  }

  function readerLangDirective(kind) {
    if (!isEnUi()) return "";
    if (isPureEn()) {
      if (kind === "docBlock") {
        return "\n\nCRITICAL — PURE ENGLISH IMMERSION MODE: Output MUST be 100% English with ZERO Chinese characters anywhere. Set \"translation\" to \"\" (empty string — do NOT translate to Chinese). Write focusSentence.why, every notes[].inContextZh (concise 2–8 word contextual English gloss — never repeat notes[].term), notes[].nuance (1 crisp English sentence), and replacements[].note (short English nuance) purely in idiomatic English.";
      }
      if (kind === "docMarksExplain") {
        return "\n\nCRITICAL — PURE ENGLISH IMMERSION MODE: Output MUST be 100% English with ZERO Chinese characters anywhere. Set \"sentenceGloss\" to a concise 1-line English paraphrase (or empty string if self-evident). Write every terms[].meaning (concise 3–12 word contextual English gloss — never merely repeat term) and terms[].explain (1 crisp editorial English sentence on its role/nuance in this sentence) purely in idiomatic English.";
      }
      return "\n\nCRITICAL — PURE ENGLISH IMMERSION MODE: Output MUST be 100% English with ZERO Chinese characters anywhere. Write titleZh (keep or polish the English title), subtitle, genre, tone, summary, readingTips, glossary[].zh (concise 2–6 word English gloss — never repeat glossary[].term itself), glossary[].note, inContextZh (concise contextual English gloss), and nuance purely in crisp, editorial English.";
    }
    if (kind === "docMarksExplain") {
      return "\n\nIMPORTANT: The interface language is English. Write sentenceGloss, every terms[].meaning, and every terms[].explain in clear, concise editorial English with no Chinese characters.";
    }
    return "\n\nIMPORTANT: The interface language is English. Write all commentary, glosses, nuances, summaries, and reading tips in clear English with no Chinese characters.";
  }

  function readerLangKey() {
    return isPureEn() ? "pure-en" : isEnUi() ? "en" : "zh";
  }

  function readerBlockCacheHash(docHash) {
    return isPureEn() ? `${docHash}::pure-en` : isEnUi() ? `${docHash}::en` : docHash;
  }

  function getDocOverviewForLang(doc) {
    if (!doc || typeof doc !== "object") return null;
    const lang = readerLangKey();
    if (doc.overviews && typeof doc.overviews === "object" && doc.overviews[lang]) {
      return doc.overviews[lang];
    }
    if (lang === "zh" && doc.overview) return doc.overview;
    return null;
  }

  function withDocOverviewForLang(doc, ov) {
    const lang = readerLangKey();
    const overviews = { ...(doc?.overviews && typeof doc.overviews === "object" ? doc.overviews : {}) };
    if (doc?.overview && !overviews.zh) overviews.zh = doc.overview;
    if (ov) overviews[lang] = ov;
    return {
      ...doc,
      overviews,
      overview: overviews.zh || (lang === "zh" ? ov : doc?.overview || null)
    };
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shorten(str, max = 120) {
    const s = String(str ?? "").replace(/\s+/g, " ").trim();
    return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
  }

  function escapeRegex(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function isValidEnglishSimplified(text) {
    const s = String(text || "").trim();
    if (!s) return false;
    const cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    const latin = (s.match(/[A-Za-z]/g) || []).length;
    return latin >= 20 && cjk <= Math.max(2, Math.floor(latin * 0.05));
  }

  function isValidEnglishTerm(text) {
    const s = String(text || "").trim();
    return /[A-Za-z]/.test(s) && !/[\u4e00-\u9fff]/.test(s);
  }

  function preserveParagraphStructure(sourceText, simplifiedText) {
    const simp = String(simplifiedText || "").trim();
    if (!simp) return simp;
    const srcParas = String(sourceText || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (srcParas.length <= 1) return simp;
    const simpParas = simp.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (simpParas.length >= srcParas.length) return simpParas.join("\n\n");
    const splitSents = (txt) => txt.split(/(?<=[.!?]["”’')\]]?)\s+/).map((s) => s.trim()).filter(Boolean);
    const simpSents = splitSents(simpParas.join(" "));
    if (simpSents.length < srcParas.length) return simp;
    const srcCounts = srcParas.map((p) => Math.max(1, splitSents(p).length));
    const totalSrc = srcCounts.reduce((a, b) => a + b, 0);
    const out = [];
    let cursor = 0;
    for (let i = 0; i < srcParas.length; i++) {
      const remainingParas = srcParas.length - i;
      const remainingSents = simpSents.length - cursor;
      const take = i === srcParas.length - 1
        ? remainingSents
        : Math.max(1, Math.min(remainingSents - (remainingParas - 1), Math.round((srcCounts[i] / totalSrc) * simpSents.length)));
      out.push(simpSents.slice(cursor, cursor + take).join(" "));
      cursor += take;
    }
    return out.filter(Boolean).join("\n\n");
  }

  function sanitizeBlockData(data, { allowSimplified = true, sourceText = "" } = {}) {
    if (!data || typeof data !== "object") return data;
    if (!allowSimplified) {
      delete data.simplifiedText;
      delete data.replacements;
    } else if (data.simplifiedText && !isValidEnglishSimplified(data.simplifiedText)) {
      delete data.simplifiedText;
      delete data.replacements;
    } else {
      if (data.simplifiedText && sourceText) {
        data.simplifiedText = preserveParagraphStructure(sourceText, data.simplifiedText);
      }
      if (Array.isArray(data.replacements)) {
        data.replacements = data.replacements.filter(
          (r) => r && isValidEnglishTerm(r.simplified) && isValidEnglishTerm(r.original)
        );
        if (!data.replacements.length) delete data.replacements;
      }
    }
    return data;
  }

  function wrapClickableWords(paraHtml) {
    let wi = 0;
    const parts = String(paraHtml || "").split(/(<[^>]+>|&[a-zA-Z0-9#]+;)/g);
    let insideSup = false;
    return parts.map((seg) => {
      if (!seg) return "";
      if (seg.startsWith("<")) {
        if (/^<sup\b/i.test(seg)) insideSup = true;
        else if (/^<\/sup>/i.test(seg)) insideSup = false;
        return seg;
      }
      if (seg.startsWith("&") && seg.endsWith(";")) return seg;
      if (insideSup) return seg;
      return seg.replace(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g, (w) => {
        const idx = wi++;
        return `<span class="pdf-w" data-wi="${idx}">${w}</span>`;
      });
    }).join("");
  }

  function extractSentenceForWord(paraEl, targetWord, anchorEl = null) {
    if (!paraEl) return String(targetWord || "").trim();
    // Collect clean paragraph text while skipping <sup> footnote numbers and tracking anchorEl's exact offset
    let text = "";
    let anchorPos = -1;
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 1) {
        if (node.tagName === "SUP") return;
        if (anchorEl && node === anchorEl && anchorPos === -1) {
          anchorPos = text.length;
        }
        for (const child of node.childNodes) walk(child);
      } else if (node.nodeType === 3) {
        text += node.nodeValue || "";
      }
    };
    walk(paraEl);
    if (!text.trim()) return String(targetWord || "").trim();

    if (anchorPos === -1 && targetWord) {
      const idx = text.toLowerCase().indexOf(String(targetWord).trim().toLowerCase());
      anchorPos = idx >= 0 ? idx : 0;
    }

    const isAbbrev = (str, dotIdx) => {
      const before = str.slice(Math.max(0, dotIdx - 8), dotIdx + 1);
      return /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|Inc|Ltd|Co|Fig|No|[A-Z])\.$/i.test(before);
    };

    // Scan backward to sentence start
    let start = 0;
    for (let i = Math.min(anchorPos - 1, text.length - 1); i >= 0; i--) {
      const ch = text[i];
      if ((ch === "." || ch === "!" || ch === "?" || ch === "。" || ch === "！" || ch === "？") && !isAbbrev(text, i)) {
        let j = i + 1;
        while (j < text.length && /["”'’)\]]/.test(text[j])) j++;
        if (j <= anchorPos && (j >= text.length || /\s/.test(text[j]))) {
          start = j;
          break;
        }
      }
    }

    // Scan forward to sentence end
    let end = text.length;
    const scanFrom = Math.max(anchorPos, start);
    for (let i = scanFrom; i < text.length; i++) {
      const ch = text[i];
      if ((ch === "." || ch === "!" || ch === "?" || ch === "。" || ch === "！" || ch === "？") && !isAbbrev(text, i)) {
        let j = i + 1;
        while (j < text.length && /["”'’)\]]/.test(text[j])) j++;
        if (j >= text.length || /\s/.test(text[j])) {
          end = j;
          break;
        }
      }
    }

    return text.slice(start, end).replace(/\s+/g, " ").trim() || String(targetWord || "").trim();
  }

  function cleanChunkForLookup(raw) {
    return String(raw || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function bridge() {
    return window.__TALK_BRIDGE__ || null;
  }

  function currentThemeTag() {
    const id = document.documentElement.getAttribute("data-theme") || "paper";
    const map = {
      "paper": "PAPER",
      "constructivist": "CONSTRUCTIVIST",
      "swiss-lab": "SWISS LAB",
      "topo-acid": "TOPO ACID",
      "archive-grid": "ARCHIVE GRID",
      "retro-stub": "RETRO STUB"
    };
    return `${map[id] || id.toUpperCase()} · 精读本`;
  }

  /* ---------- IndexedDB (talk.docs.v1) ---------- */
  function openDb() {
    if (dbPromise) return dbPromise;
    if (!window.idb || !window.indexedDB) return Promise.resolve(null);
    dbPromise = window.idb.openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("docs")) {
          db.createObjectStore("docs", { keyPath: "docHash" });
        }
        if (!db.objectStoreNames.contains("blocks")) {
          db.createObjectStore("blocks", { keyPath: "cacheKey" });
        }
      }
    }).catch(() => null);
    return dbPromise;
  }

  async function dbGetDoc(docHash) {
    const db = await openDb();
    if (!db) return memDocs.get(docHash) || null;
    try { return (await db.get("docs", docHash)) || null; } catch (_) { return memDocs.get(docHash) || null; }
  }

  async function dbPutDoc(record) {
    memDocs.set(record.docHash, record);
    const db = await openDb();
    if (!db) return;
    try {
      await db.put("docs", record);
    } catch (_) {}
  }

  async function dbListDocs() {
    const db = await openDb();
    if (!db) return [...memDocs.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    try {
      const all = await db.getAll("docs");
      return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch (_) {
      return [...memDocs.values()];
    }
  }

  async function dbDeleteDoc(docHash) {
    if (!docHash) return;
    memDocs.delete(docHash);
    for (const k of [...memBlocks.keys()]) {
      if (k.startsWith(`${docHash}:`)) memBlocks.delete(k);
    }
    const db = await openDb();
    if (!db) return;
    try {
      await db.delete("docs", docHash);
      const allBlocks = await db.getAll("blocks");
      for (const blk of allBlocks) {
        if (blk && (blk.docHash === docHash || String(blk.cacheKey || "").startsWith(`${docHash}:`))) {
          await db.delete("blocks", blk.cacheKey);
        }
      }
    } catch (_) {}
  }

  async function dbClearDocs() {
    memDocs.clear();
    memBlocks.clear();
    const db = await openDb();
    if (!db) return;
    try {
      await db.clear("docs");
      await db.clear("blocks");
    } catch (_) {}
  }

  async function dbGetBlock(docHash, blockHash) {
    const key = `${docHash}:${blockHash}`;
    const db = await openDb();
    if (!db) return memBlocks.get(key) || null;
    try { return (await db.get("blocks", key)) || null; } catch (_) { return memBlocks.get(key) || null; }
  }

  async function dbPutBlock(docHash, blockHash, blockIndex, data) {
    const rec = { cacheKey: `${docHash}:${blockHash}`, docHash, blockIndex, status: "done", data, updatedAt: Date.now() };
    memBlocks.set(rec.cacheKey, rec);
    const db = await openDb();
    if (!db) return;
    try { await db.put("blocks", rec); } catch (_) {}
  }

  /* ---------- Strict Ascending Offset Footnote Annotator ---------- */
  function annotatePassageText(text, rawNotes) {
    const notes = Array.isArray(rawNotes) ? rawNotes : [];
    const matched = [];

    for (const note of notes) {
      const term = String(note?.term || "").trim();
      if (!term) continue;
      const exactRe = new RegExp(`(?<![A-Za-z0-9])${escapeRegex(term)}(?![A-Za-z0-9])`, "i");
      let m = exactRe.exec(text);
      if (!m && typeof window !== "undefined" && window.TALK_INFLECT?.buildTermPattern) {
        const kind = /\s/.test(term) ? "chunk" : "word";
        const inflectRe = window.TALK_INFLECT.buildTermPattern(term, kind);
        if (inflectRe) m = inflectRe.exec(text);
      }
      if (m) {
        matched.push({
          start: m.index,
          end: m.index + m[0].length,
          matchedText: m[0],
          note
        });
      }
    }

    // Sort strictly by character position ascending
    matched.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));

    // Filter out overlapping spans and assign sequential 1..N numbers
    const clean = [];
    let cursor = 0;
    for (const item of matched) {
      if (item.start < cursor) continue;
      item.num = clean.length + 1;
      clean.push(item);
      cursor = item.end;
    }

    // Build HTML paragraph by paragraph without breaking \n\n structure
    let html = "";
    let pos = 0;
    for (const item of clean) {
      html += esc(text.slice(pos, item.start));
      html += `<span class="pdf-term" data-note-ref="n-${item.note._sec}-${item.num}">${esc(item.matchedText)}<sup class="pdf-sup">${item.num}</sup></span>`;
      pos = item.end;
    }
    html += esc(text.slice(pos));

    const paraHtml = html
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${wrapClickableWords(p)}</p>`)
      .join("");

    return { paraHtml, orderedNotes: clean };
  }

  /* ---------- Rendering ---------- */
  const WB_LEVELS = [
    ["zhongkao", "中考"],
    ["gaokao", "高考"],
    ["cet4", "四级"],
    ["cet6", "六级"],
    ["kaoyan", "考研"],
    ["ielts", "雅思"],
    ["toefl", "托福"]
  ];

  const WB_LENGTHS = [
    ["short", "约 150 词"],
    ["medium", "约 300 词"],
    ["long", "约 500 词"]
  ];

  function renderWordbookGeneratorHtml() {
    const wb = window.TALK_WORDBOOKS;
    if (!wb) return "";
    const books = wb.listBooks();
    const st = wb.stats();
    const nonEmpty = books.filter((b) => b.items.length > 0);

    // Quiet single-row entry card on the Reader home screen
    const entryMeta = !nonEmpty.length
      ? "暂无词条"
      : books.length > 1
        ? `${books.length} 本分册 · ${st.uniqueWords} 词`
        : `${nonEmpty[0].name} · ${nonEmpty[0].items.length} 词`;

    const entryAction = nonEmpty.length ? "wb-open-modal" : "wb-open-sheet";
    const entryArrow = readerState.wbGenerating ? "正在生成…" : nonEmpty.length ? "挑词生成 →" : "打开书库 →";

    const entryHtml = `
      <button type="button" class="reader-wb-entry" data-reader-action="${entryAction}" ${readerState.wbGenerating ? "disabled" : ""}>
        <span class="reader-wb-entry-left">
          <span class="reader-wb-entry-title">从词汇书库生成精读</span>
          <span class="reader-wb-entry-meta">${esc(entryMeta)}</span>
        </span>
        <span class="reader-wb-entry-arrow">${entryArrow}</span>
      </button>`;

    if (!readerState.wbSheetOpen || !nonEmpty.length) {
      return entryHtml;
    }

    const activeBook = nonEmpty.find((b) => b.id === readerState.wbBookId) || nonEmpty[0];
    readerState.wbBookId = activeBook.id;
    const validTerms = new Set(activeBook.items.map((it) => it.term));
    for (const t of [...readerState.wbSelected]) {
      if (!validTerms.has(t)) readerState.wbSelected.delete(t);
    }
    const levelId = readerState.wbLevel || bridge()?.getSentenceLevel?.() || "cet6";
    readerState.wbLevel = levelId;
    const levelLabel = (WB_LEVELS.find(([id]) => id === levelId) || WB_LEVELS[3])[1];
    const lenLabel = (WB_LENGTHS.find(([id]) => id === readerState.wbLength) || WB_LENGTHS[1])[1];
    const pickedCount = readerState.wbSelected.size;

    const modalHtml = `
      <div class="reader-wb-backdrop" data-reader-action="wb-close-modal">
        <div class="reader-wb-sheet" role="dialog" aria-modal="true" aria-label="从词汇书库生成精读">
          <div class="reader-wb-sheet-head">
            <strong>从词汇书库生成精读</strong>
            <button type="button" class="reader-wb-close" data-reader-action="wb-close-modal" aria-label="关闭">×</button>
          </div>

          <div class="reader-wb-sheet-body">
            <div class="reader-wb-select-wrap">
              <select id="reader-wb-book-select" class="reader-wb-select" aria-label="选择词汇书">
                ${nonEmpty.map((b) => `<option value="${esc(b.id)}" ${b.id === activeBook.id ? "selected" : ""}>${esc(b.name)}（${b.items.length} 词）</option>`).join("")}
              </select>
              <span class="reader-wb-select-caret" aria-hidden="true">▾</span>
            </div>

            <div class="reader-wb-pick-bar">
              <span class="reader-wb-count">已选 <strong>${pickedCount}</strong> / 20</span>
              <div class="reader-wb-quick">
                <button type="button" class="reader-wb-text-btn" data-reader-action="wb-pick-random" data-count="8">随机 8 词</button>
                <button type="button" class="reader-wb-text-btn" data-reader-action="wb-pick-uncached">未查词</button>
                ${pickedCount ? `<button type="button" class="reader-wb-text-btn" data-reader-action="wb-pick-clear">清空</button>` : ""}
              </div>
            </div>

            <div class="reader-wb-words">
              ${activeBook.items.slice(0, 80).map((it) => {
                const on = readerState.wbSelected.has(it.term);
                const cached = bridge()?.isWordCached?.(it.term);
                return `<button type="button" class="reader-wb-word${on ? " is-picked" : ""}" data-reader-action="wb-toggle-word" data-term="${esc(it.term)}" aria-pressed="${on}">
                  <span class="wb-cache-dot ${cached ? "is-cached" : ""}"></span>
                  <span class="notranslate" translate="no" lang="en">${esc(it.term)}</span>
                </button>`;
              }).join("")}
            </div>

            <button type="button" class="reader-wb-smart-row${readerState.wbSmartFilter ? " is-on" : ""}" data-reader-action="wb-toggle-smart" aria-pressed="${readerState.wbSmartFilter}">
              <span class="reader-wb-check">${readerState.wbSmartFilter ? "✓" : ""}</span>
              <span>允许略过离群词</span>
            </button>
          </div>

          <div class="reader-wb-sheet-foot">
            <div class="reader-wb-cycle-group">
              <button type="button" class="reader-wb-cycle" data-reader-action="wb-cycle-level" title="点击切换难度">${esc(levelLabel)}</button>
              <button type="button" class="reader-wb-cycle" data-reader-action="wb-cycle-length" title="点击切换篇幅">${esc(lenLabel)}</button>
            </div>
            <button type="button" class="reader-primary-btn" data-reader-action="wb-generate-reader" ${(!pickedCount || readerState.wbGenerating) ? "disabled" : ""}>${readerState.wbGenerating ? "生成中…" : (pickedCount ? `生成精读 (${pickedCount})` : "生成精读")}</button>
          </div>
        </div>
      </div>`;

    return entryHtml + modalHtml;
  }

  function setRecentDocs(docs) {
    readerState.recentDocs = Array.isArray(docs) ? docs : [];
    try { window.dispatchEvent(new CustomEvent("talk:reader-docs-changed")); } catch (_) { /* no-op */ }
    return readerState.recentDocs;
  }

  function renderRssReaderBarHtml() {
    const feeds = bridge()?.getRssFeeds?.() || [];
    if (!feeds.length) return "";
    const allArticles = bridge()?.getAllRssArticles?.({ feedId: "all" }) || [];
    const activeFilter = readerState.rssFeedFilter !== "all" && feeds.some((f) => f.id === readerState.rssFeedFilter)
      ? readerState.rssFeedFilter
      : "all";
    readerState.rssFeedFilter = activeFilter;

    const entryMeta = allArticles.length
      ? `${feeds.length} 个订阅源 · 共 ${allArticles.length} 篇文章`
      : `${feeds.length} 个订阅源 · 暂无缓存文章`;

    const entryHtml = `
      <button type="button" class="reader-wb-entry reader-rss-entry" data-reader-action="rss-open-modal">
        <span class="reader-wb-entry-left">
          <span class="reader-wb-entry-title">RSS 订阅文章</span>
          <span class="reader-wb-entry-meta">${esc(entryMeta)}</span>
        </span>
        <span class="reader-wb-entry-arrow">${allArticles.length ? "查看全部 →" : "去刷新 →"}</span>
      </button>`;

    if (!readerState.rssSheetOpen) {
      return entryHtml;
    }

    const visibleArticles = activeFilter === "all"
      ? allArticles
      : allArticles.filter((art) => art.feedId === activeFilter);
    const fmtDate = (ts) => bridge()?.formatRssDate?.(ts) || "";

    const modalHtml = `
      <div class="reader-wb-backdrop" data-reader-action="rss-close-modal">
        <div class="reader-wb-sheet reader-rss-sheet" role="dialog" aria-modal="true" aria-label="RSS 订阅文章">
          <div class="reader-wb-sheet-head">
            <div class="reader-rss-head-left">
              <strong>RSS 订阅文章</strong>
              <span class="reader-rss-head-sub">${allArticles.length} 篇</span>
            </div>
            <div class="reader-rss-head-actions">
              <button type="button" class="reader-wb-text-btn" data-reader-action="rss-refresh-all" ${readerState.rssRefreshing ? "disabled" : ""}>${readerState.rssRefreshing ? "刷新中…" : "刷新全部"}</button>
              <button type="button" class="reader-wb-close" data-reader-action="rss-close-modal" aria-label="关闭">×</button>
            </div>
          </div>

          <div class="reader-wb-sheet-body reader-rss-sheet-body">
            ${feeds.length > 1 ? `
              <div class="reader-rss-filters" role="tablist" aria-label="按订阅源筛选">
                <button type="button" class="reader-rss-filter${activeFilter === "all" ? " is-active" : ""}" data-reader-action="rss-filter-feed" data-feed-id="all" role="tab" aria-selected="${activeFilter === "all"}">全部 (${allArticles.length})</button>
                ${feeds.map((f) => `
                  <button type="button" class="reader-rss-filter${activeFilter === f.id ? " is-active" : ""}" data-reader-action="rss-filter-feed" data-feed-id="${esc(f.id)}" role="tab" aria-selected="${activeFilter === f.id}">${esc(f.displayTitle)} (${f.items.length})</button>
                `).join("")}
              </div>` : ""}

            ${visibleArticles.length ? `
              <div class="reader-rss-list" role="list">
                ${visibleArticles.map((art) => {
                  const dateLabel = fmtDate(art.publishedAt);
                  const byline = [art.author ? `By ${art.author}` : "", art.feedHost || ""].filter(Boolean).join(" · ");
                  const ctaLabel = art.fullContent
                    ? "全文已就绪 · 进入精读 →"
                    : (bridge()?.getRssAutoFetchFull?.() !== false && bridge()?.isRssSummaryOnly?.(art))
                      ? "抓取全文并精读 →"
                      : "进入精读 →";
                  return `
                    <button type="button" class="reader-rss-article" role="listitem" data-reader-action="rss-read-article" data-feed-id="${esc(art.feedId)}" data-article-id="${esc(art.id)}">
                      <span class="reader-rss-article-top">
                        <span class="reader-rss-article-feed">${esc(art.feedTitle)}</span>
                        ${dateLabel ? `<span class="reader-rss-article-date">${esc(dateLabel)}</span>` : ""}
                      </span>
                      <span class="reader-rss-article-title notranslate" translate="no" lang="en">${esc(art.title)}</span>
                      ${byline ? `<span class="reader-rss-article-byline">${esc(byline)}</span>` : ""}
                      ${art.summary ? `<span class="reader-rss-article-summary notranslate" translate="no" lang="en">${esc(art.summary)}</span>` : ""}
                      <span class="reader-rss-article-cta">${ctaLabel}</span>
                    </button>`;
                }).join("")}
              </div>` : `
              <div class="reader-rss-empty">
                <p>该订阅源暂未拉取到文章。</p>
                <button type="button" class="reader-ghost-btn" data-reader-action="rss-refresh-all" ${readerState.rssRefreshing ? "disabled" : ""}>${readerState.rssRefreshing ? "正在刷新…" : "立即刷新订阅"}</button>
              </div>`}
          </div>
        </div>
      </div>`;

    return entryHtml + modalHtml;
  }

  function setRecentDocs(docs) {
    readerState.recentDocs = Array.isArray(docs) ? docs : [];
    try { window.dispatchEvent(new CustomEvent("talk:reader-docs-changed")); } catch (_) { /* no-op */ }
    return readerState.recentDocs;
  }

  function renderRecentDocsHtml() {
    if (!readerState.recentDocs.length) return "";
    return `<div class="reader-recent">
          <div class="pdf-sec-bar" style="margin-top:0;">
            <span class="pdf-sec-num">库</span>
            <span class="pdf-sec-title">本地已精读</span>
            <span class="pdf-sec-rule"></span>
            <span class="pdf-sec-sub">${readerState.recentDocs.length} 篇缓存</span>
            ${readerState.recentDocs.length > 1 ? `<button type="button" class="reader-recent-clear" data-reader-action="clear-recent">清空</button>` : ""}
          </div>
          <div class="reader-recent-list">
            ${readerState.recentDocs.map((d) => `
              <div class="reader-recent-row">
                <button type="button" class="reader-recent-item" data-reader-action="open-recent" data-doc-hash="${esc(d.docHash)}">
                  <span class="reader-recent-title">${esc(isPureEn() ? (pureClean(d.title) || pureClean(d.overview?.titleZh) || "Untitled Article") : (d.overview?.titleZh || d.title))}</span>
                  <span class="reader-recent-meta">${d.wordCount} 词 · ${d.passageCount} 节</span>
                </button>
                <button type="button" class="reader-recent-del" title="删除这篇缓存" aria-label="删除" data-reader-action="delete-recent" data-doc-hash="${esc(d.docHash)}">×</button>
              </div>
            `).join("")}
          </div>
        </div>`;
  }

  function renderInputPage() {
    return `
      ${bridge()?.homeTopbar?.() || ""}
      <section class="reader-page">
        <div class="reader-hero">
          <div class="reader-eyebrow">INTENSIVE READER · 精读本</div>
          <h1 class="reader-title">长文进，<em>精读本</em>出。</h1>
          <p class="reader-lede">导入 .md / .txt 或直接粘贴整篇英文，按自然段并发精读并导出当前主题风格的满出血 A4 矢量 PDF。</p>
        </div>

        <div class="reader-input-shell">
          <div class="reader-input-head">
            <label class="reader-upload-btn">
              <span>+ 选择 .md / .txt 文件</span>
              <input type="file" id="reader-file-input" accept=".md,.markdown,.txt,text/plain,text/markdown" hidden />
            </label>
            <div style="display:inline-flex; align-items:center; gap:8px;">
              <button type="button" class="reader-simplify-toggle ${readerState.simplifyOnInput ? "active" : ""}" data-reader-action="toggle-simplify-input" title="文章过难时将多余超纲词降阶为低阶表达，文末附原词对照表">${readerState.simplifyOnInput ? "✓ 自动降阶替换" : "自动降阶替换"}</button>
              <span class="reader-word-stat" id="reader-word-stat">0 词</span>
            </div>
          </div>
          <textarea id="reader-textarea" class="reader-textarea" placeholder="粘贴整篇英文外刊、论文节选或标准文档（支持 Markdown # / ## 标题）…"></textarea>
          <div class="reader-input-foot">
            <button type="button" class="reader-ghost-btn" data-reader-action="load-sample">载入外刊示例（免 Key）</button>
            <button type="button" class="reader-primary-btn" data-reader-action="start-read">开始精读</button>
          </div>
        </div>
        <div id="reader-wb-slot">${renderWordbookGeneratorHtml()}</div>
        <div id="reader-rss-slot">${renderRssReaderBarHtml()}</div>
        <div id="reader-recent-slot">${renderRecentDocsHtml()}</div>
      </section>
    `;
  }

  function renderDocView() {
    const doc = readerState.doc;
    if (!doc) return renderInputPage();

    const passages = doc.blocks.filter((b) => b.type === "passage");
    let doneCount = 0;
    for (const p of passages) {
      if (readerState.blockResults.get(p.index)?.status === "done") doneCount++;
    }
    const pct = passages.length ? Math.round((doneCount / passages.length) * 100) : 0;
    const themeTag = currentThemeTag();
    const levelLabel = bridge()?.getSentenceLevelLabel?.() || "CET-6";

    // Pair headings with their following passage blocks into clean sheets
    const sections = [];
    let pendingHeading = null;
    for (const b of doc.blocks) {
      if (b.type === "heading") {
        pendingHeading = b.text;
      } else if (b.type === "passage") {
        sections.push({
          secNum: sections.length + 1,
          heading: pendingHeading,
          block: b
        });
        pendingHeading = null;
      }
    }

    // Collect all ordered notes across sections for Appendix + Active Recall Cloze
    const allIndexTerms = [];
    const seenTerms = new Set();
    const clozeBySec = new Map();
    const allReplacements = [];

    const sectionSheetsHtml = sections.map((sec) => {
      const res = readerState.blockResults.get(sec.block.index) || { status: "loading" };
      let spreadHtml = "";
      let studySheetHtml = "";

      if (res.status === "done" && res.data) {
        const useSimp = readerState.showSimplified && isValidEnglishSimplified(res.data.simplifiedText);
        const displaySourceText = useSimp ? res.data.simplifiedText : sec.block.text;
        const notesWithSec = (res.data.notes || []).slice(0, 6).map((n) => ({ ...n, _sec: sec.secNum }));
        let { paraHtml, orderedNotes } = annotatePassageText(displaySourceText, notesWithSec);
        if (useSimp && Array.isArray(res.data.replacements)) {
          for (const rep of res.data.replacements) {
            if (isValidEnglishTerm(rep.simplified) && isValidEnglishTerm(rep.original)) {
              allReplacements.push({ sec: sec.secNum, ...rep });
              const safeSimp = esc(rep.simplified);
              const repRe = new RegExp(`(?<!<[^>]*)\\b${escapeRegex(safeSimp)}\\b`, "i");
              paraHtml = paraHtml.replace(repRe, `<span class="pdf-simplified" title="原文：${esc(rep.original)}">${safeSimp}</span>`);
            }
          }
        }

        for (const item of orderedNotes) {
          const key = item.note.term.toLowerCase();
          if (!seenTerms.has(key)) {
            seenTerms.add(key);
            allIndexTerms.push({ sec: sec.secNum, ...item.note });
          }
          if (item.note.inContextZh) {
            const sentenceMatch = sec.block.text
              .split(/(?<=[.!?]["”']?)\s+/)
              .find((s) => s.toLowerCase().includes(item.matchedText.toLowerCase()));
            if (sentenceMatch && sentenceMatch.length <= 210) {
              if (!clozeBySec.has(sec.secNum)) clozeBySec.set(sec.secNum, []);
              clozeBySec.get(sec.secNum).push({
                sentence: sentenceMatch,
                answer: item.matchedText,
                hint: item.note.inContextZh
              });
            }
          }
        }

        const pureEn = isPureEn();
        const rawTrans = pureEn ? pureClean(res.data.translation) : String(res.data.translation || "");
        const transParas = rawTrans
          .split(/\n+/)
          .filter(Boolean)
          .map((p) => `<p>${esc(p.trim())}</p>`)
          .join("");

        const transHtml = !pureEn && readerState.opts.translation && transParas
          ? `<div class="pdf-zh-card" data-reader-action="toggle-reveal">
              <span class="pdf-card-kicker">“ 整段意译</span>
              <div class="pdf-zh-body">${transParas}</div>
            </div>`
          : "";

        const focusWhy = pureEn ? pureClean(res.data.focusSentence?.why) : (res.data.focusSentence?.why || "");
        const focusHtml = readerState.opts.focus && res.data.focusSentence?.en
          ? `<div class="pdf-focus-card">
              <span class="pdf-card-kicker">焦点难句 · 信息结构</span>
              <p class="pdf-focus-en notranslate" translate="no" lang="en">${esc(res.data.focusSentence.en)}</p>
              ${focusWhy ? `<p class="pdf-focus-why">${esc(focusWhy)}</p>` : ""}
              <div class="pdf-focus-actions">
                <button type="button" class="pdf-link-chip" data-reader-action="lookup-sentence" data-sentence="${esc(res.data.focusSentence.en)}">句子深拆 ↗</button>
                <button type="button" class="pdf-link-chip" data-reader-action="lookup-translate" data-sentence="${esc(res.data.focusSentence.en)}">多风格精翻 ↗</button>
              </div>
            </div>`
          : "";

        const sidenotesHtml = readerState.opts.notes && orderedNotes.length
          ? `<aside class="pdf-sidenotes">
              ${orderedNotes.map((item) => {
                const isSaved = bridge()?.isWordSaved?.(item.note.term);
                const noteGloss = distinctGloss(item.note.term, item.note.inContextZh);
                const noteNuance = pureEn ? pureClean(item.note.nuance) : (item.note.nuance || "");
                return `
                <div class="pdf-note-item" data-note-ref="n-${sec.secNum}-${item.num}" data-reader-action="toggle-note-reveal">
                  <span class="pdf-note-num">${item.num}</span>
                  <div class="pdf-note-head">
                    <button type="button" class="pdf-note-term pdf-note-term-btn" data-reader-action="lookup-note-term" data-term="${esc(item.note.term)}" title="在 talk. 中深入解析">${esc(item.note.term)}</button>
                    ${item.note.pos ? `<span class="pdf-note-pos">${esc(item.note.pos)}</span>` : ""}
                    ${noteGloss ? `<span class="pdf-note-zh">${esc(noteGloss)}</span>` : ""}
                    <button type="button" class="pdf-note-save ${isSaved ? "saved" : ""}" data-reader-action="save-term" data-term="${esc(item.note.term)}" title="${isSaved ? "移出词册" : "收入 talk. 词册"}">${isSaved ? "✓ 已收" : "+ 词册"}</button>
                  </div>
                  ${noteNuance ? `<p class="pdf-note-nuance">${esc(noteNuance)}</p>` : ""}
                  ${item.note.chunk ? `<button type="button" class="pdf-note-chunk pdf-note-chunk-btn" data-reader-action="lookup-chunk" data-chunk="${esc(item.note.chunk)}" title="打开意群解析">${esc(item.note.chunk)}</button>` : ""}
                </div>
              `;
              }).join("")}
            </aside>`
          : "";

        spreadHtml = `
          <div class="pdf-spread">
            <div>
              ${sec.heading ? `<h2 class="pdf-heading">${esc(sec.heading)}</h2>` : ""}
              <div class="pdf-en-prose notranslate" translate="no" lang="en">${paraHtml}</div>
            </div>
            ${sidenotesHtml}
          </div>
        `;
        if (transHtml || focusHtml) {
          studySheetHtml = `
            <article class="pdf-sheet pdf-sheet--study" data-study-sheet="${sec.block.index}">
              <header class="pdf-masthead">
                <span class="pdf-brand">talk.</span>
                <span class="pdf-masthead-tag">${esc(themeTag)}</span>
              </header>
              <div class="pdf-sec-bar" style="margin-top:0;">
                <span class="pdf-sec-num">§${sec.secNum} 精析</span>
                <span class="pdf-sec-title">${esc(sec.heading || `第 ${sec.secNum} 节`)}</span>
                <span class="pdf-sec-rule"></span>
                <span class="pdf-sec-sub">TRANSLATION &amp; FOCUS</span>
              </div>
              <div class="pdf-study-stack">
                ${transHtml}
                ${focusHtml}
              </div>
              <footer class="pdf-foot">
                <span>把词，看透。</span>
                <span class="pdf-foot-right">
                  <button type="button" class="pdf-jump-btn" data-reader-action="jump-sheet" data-jump-target="text-${sec.block.index}">回正文 ↑</button>
                  <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · §${sec.secNum} 精析</span>
                </span>
              </footer>
            </article>
          `;
        }
      } else if (res.status === "error") {
        spreadHtml = `
          ${sec.heading ? `<h2 class="pdf-heading">${esc(sec.heading)}</h2>` : ""}
          <div class="pdf-en-prose notranslate" translate="no" lang="en">${sec.block.text.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
          <div class="pdf-block-state" style="margin-top:12px;">
            <span>本段精读失败：${esc(res.error || "网络或模型错误")}</span>
            <button type="button" class="reader-mini-btn reader-retry-btn" data-reader-action="retry-block" data-block-index="${sec.block.index}">重试本段</button>
          </div>
        `;
      } else {
        spreadHtml = `
          ${sec.heading ? `<h2 class="pdf-heading">${esc(sec.heading)}</h2>` : ""}
          <div class="pdf-en-prose notranslate" translate="no" lang="en">${sec.block.text.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
          <div class="pdf-block-state" style="margin-top:12px;">
            <span>正在结合全文语境精读本段…</span>
          </div>
        `;
      }

      const textSheetHtml = `
        <article class="pdf-sheet pdf-sheet--text" data-block-sheet="${sec.block.index}">
          <header class="pdf-masthead">
            <span class="pdf-brand">talk.</span>
            <span class="pdf-masthead-tag">${esc(themeTag)}</span>
          </header>
          <div class="pdf-sec-bar" style="margin-top:0;">
            <span class="pdf-sec-num">§${sec.secNum}</span>
            <span class="pdf-sec-title">${esc(sec.heading || `第 ${sec.secNum} 节`)}</span>
            <span class="pdf-sec-rule"></span>
            <button type="button" class="pdf-speak-btn" data-reader-action="speak-section" data-block-index="${sec.block.index}" aria-label="朗读本段英文" title="朗读本段英文">🔊 朗读</button>
            <span class="pdf-sec-sub">${sec.block.wordCount} WORDS</span>
          </div>
          ${spreadHtml}
          <footer class="pdf-foot">
            <span>把词，看透。</span>
            <span class="pdf-foot-right">
              ${studySheetHtml ? `<button type="button" class="pdf-jump-btn" data-reader-action="jump-sheet" data-jump-target="study-${sec.block.index}">本段精析 ↓</button>` : ""}
              <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · §${sec.secNum} 正文</span>
            </span>
          </footer>
        </article>
      `;
      return `${textSheetHtml}${studySheetHtml}`;
    }).join("");

    // Round-robin pick up to 3 cloze questions across sections for balanced recall
    const clozeCandidates = [];
    const secBuckets = [...clozeBySec.keys()].sort((a, b) => a - b).map((k) => clozeBySec.get(k));
    const usedSentences = new Set();
    let round = 0;
    while (clozeCandidates.length < 3 && secBuckets.some((b) => round < b.length)) {
      for (const bucket of secBuckets) {
        if (clozeCandidates.length >= 3) break;
        if (round < bucket.length) {
          const cand = bucket[round];
          if (!usedSentences.has(cand.sentence)) {
            usedSentences.add(cand.sentence);
            clozeCandidates.push(cand);
          }
        }
      }
      round += 1;
    }

    // Cover Sheet
    const ov = readerState.overview;
    const LEVEL_SWPM = {
      zhongkao: 38,
      gaokao: 44,
      cet4: 48,
      cet6: 55,
      kaoyan: 58,
      ielts: 68,
      toefl: 74
    };
    const levelId = bridge()?.getSentenceLevel?.() || doc.level || "cet6";
    const swpm = LEVEL_SWPM[levelId] || 55;
    const totalChars = passages.reduce((sum, p) => sum + String(p.text || "").length, 0);
    const stdWords = totalChars > 0 ? totalChars / 6 : doc.wordCount;
    const noteCount = readerState.opts.notes ? (allIndexTerms.length || sections.length * 4) : 0;
    const studyMin = (readerState.opts.translation || readerState.opts.focus) ? sections.length * 1.0 : 0;
    const recallMin = readerState.opts.appendix ? 1.5 : 0;
    const estMin = Math.max(4, Math.round(stdWords / swpm + noteCount * 0.35 + studyMin + recallMin));
    const pureEnDoc = isPureEn();
    const covGenre = ov ? (pureEnDoc ? [pureClean(ov.genre) || "Editorial", pureClean(ov.tone)].filter(Boolean).join(" · ") : `${ov.genre || "外刊精读"} · ${ov.tone || ""}`) : "全文导读生成中…";
    const covSubtitle = pureEnDoc ? pureClean(ov?.subtitle) : (ov?.subtitle || "");
    const covSummary = pureEnDoc ? (pureClean(ov?.summary) || "Distilling the main argument and key vocabulary…") : (ov?.summary || "正在提炼全文主旨与跨段术语表…");
    const covTips = (ov?.readingTips || []).map((t) => (pureEnDoc ? pureClean(t) : t)).filter(Boolean);
    const covGlossary = (ov?.glossary || []).slice(0, 6).map((g) => ({
      term: g.term,
      zh: distinctGloss(g.term, g.zh),
      note: pureEnDoc ? pureClean(g.note) : g.note
    })).filter((g) => g.term);
    const coverHtml = readerState.opts.cover
      ? `<article class="pdf-sheet pdf-cover">
          <header class="pdf-masthead">
            <span class="pdf-brand">talk.</span>
            <span class="pdf-masthead-tag">${esc(themeTag)}</span>
          </header>
          <div class="pdf-cover-genre">${esc(covGenre)}</div>
          ${pureEnDoc
            ? `<h1 class="pdf-cover-title-en pdf-cover-title-en--primary notranslate" translate="no" lang="en">${esc(doc.title)}</h1>`
            : `<h1 class="pdf-cover-title-zh">${esc(ov?.titleZh || doc.title)}</h1>
          <p class="pdf-cover-title-en notranslate" translate="no" lang="en">${esc(doc.title)}</p>`}
          ${covSubtitle ? `<p class="pdf-cover-subtitle">${esc(covSubtitle)}</p>` : ""}
          <p class="pdf-cover-meta">${doc.wordCount} 词 · ${sections.length} 节 · 约 ${estMin} 分钟精读 · 按 ${esc(levelLabel)} 取词</p>
          <div class="pdf-cover-actions">
            <button type="button" class="reader-mini-btn pdf-cover-readmode" data-reader-action="toggle-reading-mode">进入阅读模式</button>
          </div>

          <div class="pdf-sec-bar">
            <span class="pdf-sec-num">01</span>
            <span class="pdf-sec-title">导读概览</span>
            <span class="pdf-sec-rule"></span>
            <span class="pdf-sec-sub">PRE-READING</span>
          </div>
          <div class="pdf-card">
            <span class="pdf-card-kicker">“ 整篇主旨</span>
            ${readerState.overviewState === "error" ? `<div class="pdf-block-state"><span>导读生成失败：${esc(readerState.overviewError)}</span><button type="button" class="reader-mini-btn reader-retry-btn" data-reader-action="retry-overview">重试导读</button></div>` : `<p class="pdf-summary-text">${esc(covSummary)}</p>`}
          </div>

          ${covTips.length ? `
            <div class="pdf-sec-bar">
              <span class="pdf-sec-num">02</span>
              <span class="pdf-sec-title">精读前提示</span>
              <span class="pdf-sec-rule"></span>
              <span class="pdf-sec-sub">NOTICING CUES</span>
            </div>
            <ul class="pdf-tips">${covTips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
          ` : ""}

          ${covGlossary.length ? `
            <div class="pdf-sec-bar">
              <span class="pdf-sec-num">03</span>
              <span class="pdf-sec-title">全篇统一术语</span>
              <span class="pdf-sec-rule"></span>
              <span class="pdf-sec-sub">GLOBAL GLOSSARY</span>
            </div>
            <div class="pdf-glossary-grid">
              ${covGlossary.map((g) => `
                <div class="pdf-glossary-item">
                  <div class="pdf-glossary-head">
                    <span class="pdf-glossary-en">${esc(g.term)}</span>
                    ${g.zh ? `<span class="pdf-glossary-zh">${esc(g.zh)}</span>` : ""}
                  </div>
                  ${g.note ? `<p class="pdf-glossary-note">${esc(g.note)}</p>` : ""}
                </div>
              `).join("")}
            </div>
          ` : ""}

          <footer class="pdf-foot">
            <span>把词，看透。</span>
            <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · 导读</span>
          </footer>
        </article>`
      : "";

    // Post-Reading Sheets: (1) Lexical Index + Simplification Map, (2) Active Recall + Cornell Summary
    const appendixHtml = readerState.opts.appendix && allIndexTerms.length
      ? `<article class="pdf-sheet pdf-appendix pdf-appendix--index">
          <header class="pdf-masthead">
            <span class="pdf-brand">talk.</span>
            <span class="pdf-masthead-tag">${esc(themeTag)}</span>
          </header>

          <div class="pdf-sec-bar" style="margin-top:0;">
            <span class="pdf-sec-num">04</span>
            <span class="pdf-sec-title">全篇语块与词眼总表</span>
            <span class="pdf-sec-rule"></span>
            <span class="pdf-sec-sub">LEXICAL INDEX</span>
          </div>
          <div class="pdf-appendix-list">
            ${allIndexTerms.map((item) => `
              <div class="pdf-appendix-item">
                <div class="pdf-appendix-top">
                  <span class="pdf-appendix-term">${esc(item.term)}</span>
                  <span class="pdf-appendix-sec">§${item.sec}</span>
                </div>
                <div class="pdf-appendix-zh">${esc(distinctGloss(item.term, item.inContextZh))}</div>
                ${item.chunk ? `<div class="pdf-appendix-chunk">${esc(item.chunk)}</div>` : ""}
              </div>
            `).join("")}
          </div>

          ${allReplacements.length ? `
            <div class="pdf-sec-bar">
              <span class="pdf-sec-num">原</span>
              <span class="pdf-sec-title">降阶原词还原表</span>
              <span class="pdf-sec-rule"></span>
              <span class="pdf-sec-sub">SIMPLIFICATION MAP</span>
            </div>
            <div class="pdf-appendix-list">
              ${allReplacements.map((rep) => `
                <div class="pdf-appendix-item">
                  <div class="pdf-appendix-top">
                    <span class="pdf-appendix-term">${esc(rep.simplified)}<span class="pdf-replace-arrow">→</span>${esc(rep.original)}</span>
                    <span class="pdf-appendix-sec">§${rep.sec}</span>
                  </div>
                  ${rep.note ? `<div class="pdf-appendix-chunk">${esc(rep.note)}</div>` : ""}
                </div>
              `).join("")}
            </div>
          ` : ""}

          <footer class="pdf-foot">
            <span>把词，看透。</span>
            <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · 词表</span>
          </footer>
        </article>
        <article class="pdf-sheet pdf-appendix pdf-appendix--recall">
          <header class="pdf-masthead">
            <span class="pdf-brand">talk.</span>
            <span class="pdf-masthead-tag">${esc(themeTag)}</span>
          </header>

          ${clozeCandidates.length ? `
            <div class="pdf-sec-bar" style="margin-top:0;">
              <span class="pdf-sec-num">05</span>
              <span class="pdf-sec-title">30 秒语块回放自测</span>
              <span class="pdf-sec-rule"></span>
              <span class="pdf-sec-sub">ACTIVE RECALL</span>
            </div>
            <div class="pdf-cloze-list">
              ${clozeCandidates.map((c, idx) => {
                const blanked = esc(c.sentence).replace(
                  new RegExp(escapeRegex(esc(c.answer)), "i"),
                  `<span class="pdf-cloze-blank" data-reader-action="toggle-cloze" data-answer="${esc(c.answer)}" data-open="0">________</span>`
                );
                return `
                  <div class="pdf-cloze-item">
                    <p class="pdf-cloze-en">${idx + 1}. ${blanked}</p>
                    <div class="pdf-cloze-foot">
                      <span>提示：${esc(c.hint)}</span>
                      <button type="button" class="reader-mini-btn pdf-cloze-reveal" data-reader-action="toggle-cloze-btn" data-answer="${esc(c.answer)}">核对答案</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : ""}

          <div class="pdf-sec-bar" ${clozeCandidates.length ? "" : 'style="margin-top:0;"'}>
            <span class="pdf-sec-num">06</span>
            <span class="pdf-sec-title">我的一句话笔记</span>
            <span class="pdf-sec-rule"></span>
            <span class="pdf-sec-sub">CORNELL SUMMARY</span>
          </div>
          ${allIndexTerms.length >= 2 ? `<p class="pdf-cornell-prompt">微型仿写：试着用本篇任意 2 个词眼（如 <strong>${allIndexTerms.slice(0, 3).map((t) => esc(t.term)).join("</strong> · <strong>")}</strong>）用英文写一句总结或造句。</p>` : ""}
          <div class="pdf-cornell-lines" aria-hidden="true">
            <div class="pdf-cornell-line"></div>
            <div class="pdf-cornell-line"></div>
            <div class="pdf-cornell-line"></div>
          </div>
          ${clozeCandidates.length ? `<div class="pdf-print-key">KEY: ${clozeCandidates.map((c, i) => `${i + 1}. ${esc(c.answer)}`).join(" · ")}</div>` : ""}

          <footer class="pdf-foot">
            <span>把词，看透。</span>
            <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · 自测与笔记</span>
          </footer>
        </article>`
      : "";

    const hasAnySimplified = [...readerState.blockResults.values()].some((v) => isValidEnglishSimplified(v?.data?.simplifiedText));
    const modalHtml = `
      <div class="reader-modal-backdrop" id="reader-export-modal" ${readerState.modalOpen ? "" : "hidden"}>
        <div class="reader-modal-sheet" role="dialog" aria-modal="true" aria-label="导出精读本选项">
          <div class="reader-modal-head">
            <span class="reader-modal-title">导出精读本（A4 矢量 PDF）</span>
            <button type="button" class="reader-back-btn" data-reader-action="close-modal">关闭</button>
          </div>
          <div class="reader-pill-grid">
            <button type="button" class="reader-opt-pill ${readerState.opts.cover ? "active" : ""}" data-reader-action="toggle-opt" data-opt="cover">封面导读</button>
            ${pureEnDoc ? "" : `<button type="button" class="reader-opt-pill ${readerState.opts.translation ? "active" : ""}" data-reader-action="toggle-opt" data-opt="translation">整段意译</button>`}
            <button type="button" class="reader-opt-pill ${readerState.opts.focus ? "active" : ""}" data-reader-action="toggle-opt" data-opt="focus">焦点难句</button>
            <button type="button" class="reader-opt-pill ${readerState.opts.notes ? "active" : ""}" data-reader-action="toggle-opt" data-opt="notes">侧边词注</button>
            <button type="button" class="reader-opt-pill ${readerState.opts.appendix ? "active" : ""}" data-reader-action="toggle-opt" data-opt="appendix">自测与总表</button>
            <button type="button" class="reader-opt-pill ${readerState.opts.bindingMargin ? "active" : ""}" data-reader-action="toggle-opt" data-opt="bindingMargin">左侧装订边</button>
          </div>
          <p class="reader-modal-hint">打印弹窗中请勾选「背景图形」，即可完整保留当前主题（${esc(themeTag.split(" · ")[0])}）的纸底与高亮。</p>
          <div class="reader-modal-actions">
            <button type="button" class="reader-ghost-btn" data-reader-action="rerun-doc">重新精读</button>
            <button type="button" class="reader-primary-btn" data-reader-action="do-print">打印 / 存为 PDF</button>
          </div>
        </div>
      </div>
    `;

    return `
      <div class="reader-chrome">
        <div class="reader-topbar">
          <div class="reader-topbar-left">
            <button type="button" class="reader-back-btn" data-reader-action="back-input">← 换一篇</button>
            <span class="reader-progress-chip" title="${doneCount < passages.length ? "精读分析进度" : "阅读进度"}">${doneCount < passages.length ? `${doneCount} / ${passages.length}` : `<span data-read-pct>0%</span>`}</span>
          </div>
          <div class="reader-topbar-right">
            <button type="button" class="reader-mini-btn reader-typo-btn" data-reader-action="typo-toggle" aria-label="阅读排版与批注" aria-haspopup="dialog" aria-expanded="false">Aa</button>
            <button type="button" class="reader-mini-btn reader-mode-btn ${readerState.readingMode ? "active" : ""}" data-reader-action="toggle-reading-mode" aria-pressed="${readerState.readingMode}">${readerState.readingMode ? "阅读中" : "阅读模式"}</button>
            ${hasAnySimplified ? `<button type="button" class="reader-mini-btn ${readerState.showSimplified ? "active" : ""}" data-reader-action="toggle-show-simplified">${readerState.showSimplified ? "降阶版" : "原文版"}</button>` : ""}
            ${pureEnDoc ? "" : `<button type="button" class="reader-mini-btn ${readerState.focusEn ? "active" : ""}" data-reader-action="toggle-focus-en">${readerState.focusEn ? "已遮译文" : "专注英文"}</button>`}
            <button type="button" class="reader-export-btn" data-reader-action="open-modal">导出 PDF</button>
          </div>
        </div>
        ${pct < 100 ? `<div class="reader-progress-bar"><div class="reader-progress-fill" style="width:${pct}%"></div></div>` : ""}
        <div class="reader-read-bar" aria-hidden="true"><i class="reader-read-fill"></i></div>
      </div>
      <section class="reader-doc-wrap ${readerState.focusEn ? "reader-focus-en" : ""} ${readerState.opts.bindingMargin ? "reader-binding-margin" : ""}">
        <div class="pdf-root">
          <header class="pdf-reading-header">
            <h1 class="pdf-reading-title notranslate" translate="no" lang="en">${esc(doc.title)}</h1>
          </header>
          ${coverHtml}
          ${sectionSheetsHtml}
          <div id="reader-mark-digest-slot">${renderMarkDigestHtml()}</div>
          ${appendixHtml}
          <div class="pdf-reading-finish" id="reader-reading-finish">
            <p class="pdf-reading-finish-sub"></p>
            <button type="button" class="reader-primary-btn pdf-reading-finish-btn" data-reader-action="finish-reading-mode">完成阅读</button>
          </div>
        </div>
        <footer class="pdf-print-running-foot" aria-hidden="true">
          <span>把词，看透。</span>
          <span class="pdf-foot-mono">WUNDERMIKU.GITHUB.IO/TALK · ${esc(themeTag)}</span>
        </footer>
        ${modalHtml}
      </section>
      <div class="reader-lookup-dock" id="reader-lookup-dock" hidden role="region" aria-label="划词与点词联动栏" data-detent="compact">
        <div class="reader-dock-handle" id="reader-dock-handle" role="separator" aria-orientation="horizontal" aria-label="上拉进入完整词卡抽屉，下拉收起" title="上拉进入完整词卡抽屉，下拉收起">
          <span class="reader-dock-grip" aria-hidden="true"></span>
          <span class="reader-dock-pull-hint" id="reader-dock-pull-hint" aria-hidden="true">↑ 松手拉起完整词条</span>
        </div>
        <div class="reader-dock-bar">
          <div class="reader-dock-left">
            <button type="button" class="reader-dock-step" data-reader-action="dock-expand-left" title="向左扩选一个词" aria-label="向左扩选一个词">←</button>
            <span class="reader-dock-phrase notranslate" id="reader-dock-phrase" translate="no" lang="en"></span>
            <button type="button" class="reader-dock-step" data-reader-action="dock-expand-right" title="向右扩选一个词" aria-label="向右扩选一个词">→</button>
          </div>
          <button type="button" class="reader-dock-close" data-reader-action="dock-close" aria-label="关闭">×</button>
        </div>
        <div class="reader-dock-body" id="reader-dock-body">
          <div class="reader-dock-gloss" id="reader-dock-gloss" hidden></div>
          <div class="reader-dock-expanded" id="reader-dock-expanded" hidden></div>
        </div>
        <div class="reader-dock-actions">
          <button type="button" class="reader-dock-btn is-primary" data-reader-action="dock-word">查词</button>
          <button type="button" class="reader-dock-btn" data-reader-action="dock-chunk">意群</button>
          <button type="button" class="reader-dock-btn" data-reader-action="dock-sentence">拆这句</button>
          <button type="button" class="reader-dock-btn reader-dock-mark" data-reader-action="dock-mark">划线</button>
        </div>
      </div>
    `;
  }

  let readerWorkspaceCloseTimer = 0;

  function getReaderWorkspace() {
    return document.querySelector("#workspace-root .reader-workspace:not(.is-closing)");
  }

  function getReaderScrollHost(root) {
    return root?.querySelector?.(".reader-workspace-scroll") || root || null;
  }

  function ensureReaderStyles() {
    const link = document.querySelector('link[href^="css/print-reader.css"]');
    if (link && link.media !== "all") link.media = "all";
  }

  /* ---------- Reading preferences (Aa panel) ----------
     Screen-only typography knobs stored in localStorage and applied as
     data-attributes + CSS variables on .reader-workspace (never in theme files). */
  const PREFS_KEY = "talk.readerPrefs.v1";
  const FS_STEPS = [14.5, 16, 18, 20, 22];
  const LH_STEPS = [1.62, 1.78, 1.95];
  const LH_LABELS = ["紧凑", "标准", "舒展"];
  const FONT_CHOICES = [["auto", "跟随主题"], ["sans", "无衬线"], ["serif", "衬线"]];

  function loadReaderPrefs() {
    const base = { fs: null, lh: null, font: "auto", narrow: false };
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      if (!raw || typeof raw !== "object") return base;
      const int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
      return {
        fs: int(raw.fs, FS_STEPS.length - 1),
        lh: int(raw.lh, LH_STEPS.length - 1),
        font: ["sans", "serif"].includes(raw.font) ? raw.font : "auto",
        narrow: Boolean(raw.narrow)
      };
    } catch (_) {
      return base;
    }
  }

  const readerPrefs = loadReaderPrefs();

  function saveReaderPrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(readerPrefs)); } catch (_) { /* no-op */ }
  }

  function effectiveFsIndex() {
    return readerPrefs.fs ?? (isPureEn() ? 2 : 1);
  }

  function ensureSerifStyles() {
    const link = document.querySelector('link[href^="css/pure-en-serif.css"]');
    if (link && link.media !== "all") link.media = "all";
  }

  function applyReaderPrefs(ws) {
    if (!ws) return;
    const set = (name, on, value) => {
      if (on) ws.dataset[name] = value;
      else delete ws.dataset[name];
    };
    set("rpFs", readerPrefs.fs !== null, String(readerPrefs.fs));
    set("rpLh", readerPrefs.lh !== null, String(readerPrefs.lh));
    set("rpFont", readerPrefs.font !== "auto", readerPrefs.font);
    set("rpNarrow", readerPrefs.narrow, "1");
    if (readerPrefs.fs !== null) ws.style.setProperty("--reader-fs", `${FS_STEPS[readerPrefs.fs]}px`);
    else ws.style.removeProperty("--reader-fs");
    if (readerPrefs.lh !== null) ws.style.setProperty("--reader-lh", String(LH_STEPS[readerPrefs.lh]));
    else ws.style.removeProperty("--reader-lh");
    if (readerPrefs.font === "serif") ensureSerifStyles();
  }

  function typoPanelHtml() {
    const fsIdx = effectiveFsIndex();
    const lhIdx = readerPrefs.lh ?? 1;
    const dots = FS_STEPS.map((_, i) => `<i class="${i === fsIdx ? "on" : ""}"></i>`).join("");
    const pills = (action, items, activeKey) => items.map(([key, label]) =>
      `<button type="button" class="reader-typo-pill${String(key) === String(activeKey) ? " active" : ""}" data-reader-action="${action}" data-val="${key}" aria-pressed="${String(key) === String(activeKey)}">${label}</button>`
    ).join("");
    const markCount = activeMarks().length;
    return `
      <div class="reader-typo-row">
        <span class="reader-typo-label">模式</span>
        <div class="reader-typo-pills">
          <button type="button" class="reader-typo-pill${readerState.readingMode ? " active" : ""}" data-reader-action="toggle-reading-mode" aria-pressed="${readerState.readingMode}">${readerState.readingMode ? "退出阅读模式" : "纯读模式（仅正文）"}</button>
        </div>
      </div>
      <div class="reader-typo-row">
        <span class="reader-typo-label">字号</span>
        <div class="reader-typo-size">
          <button type="button" class="reader-typo-step" data-reader-action="typo-fs" data-val="-1" aria-label="减小字号"${fsIdx <= 0 ? " disabled" : ""}><span style="font-size:12px">A</span></button>
          <span class="reader-typo-dots" aria-hidden="true">${dots}</span>
          <button type="button" class="reader-typo-step" data-reader-action="typo-fs" data-val="1" aria-label="增大字号"${fsIdx >= FS_STEPS.length - 1 ? " disabled" : ""}><span style="font-size:18px">A</span></button>
        </div>
      </div>
      <div class="reader-typo-row">
        <span class="reader-typo-label">行距</span>
        <div class="reader-typo-pills">${pills("typo-lh", LH_LABELS.map((l, i) => [i, l]), lhIdx)}</div>
      </div>
      <div class="reader-typo-row">
        <span class="reader-typo-label">字体</span>
        <div class="reader-typo-pills">${pills("typo-font", FONT_CHOICES, readerPrefs.font)}</div>
      </div>
      <div class="reader-typo-row reader-typo-row--wide">
        <span class="reader-typo-label">版心</span>
        <div class="reader-typo-pills">${pills("typo-width", [["0", "标准"], ["1", "窄栏"]], readerPrefs.narrow ? "1" : "0")}</div>
      </div>
      <div class="reader-typo-foot">
        <button type="button" class="reader-typo-link" data-reader-action="marks-open">我的批注 · ${markCount} 条</button>
        <button type="button" class="reader-typo-link" data-reader-action="typo-reset">恢复默认</button>
      </div>`;
  }

  function closeTypoPanel(root) {
    const panel = root?.querySelector?.(".reader-typo-panel");
    if (!panel) return false;
    panel.remove();
    root.querySelector('[data-reader-action="typo-toggle"]')?.setAttribute("aria-expanded", "false");
    return true;
  }

  function renderTypoPanel(ws) {
    let panel = ws.querySelector(".reader-typo-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.className = "reader-typo-panel";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "阅读排版");
      ws.appendChild(panel);
    }
    panel.innerHTML = typoPanelHtml();
    if (isEnUi()) window.TALK_I18N.apply(panel);
    const btn = ws.querySelector('[data-reader-action="typo-toggle"]');
    btn?.setAttribute("aria-expanded", "true");
    if (btn) {
      const wsRect = ws.getBoundingClientRect();
      panel.style.top = `${Math.round(btn.getBoundingClientRect().bottom - wsRect.top + 8)}px`;
    }
  }

  function toggleTypoPanel(ws) {
    if (!closeTypoPanel(ws)) renderTypoPanel(ws);
  }

  /* ---------- Highlights & notes (per-document marks) ----------
     A mark = { id, b: passage index, p: paragraph index, s/e: word-index range,
     q: quoted text (used to re-anchor when simplified/original text differs),
     c: colour 0..2, n: note, at, del? }. Stored on the doc record (synced). */
  const MARK_LABELS = ["琥珀", "苔绿", "绯红"];
  let docExtrasTimer = 0;

  function activeMarks() {
    return (Array.isArray(readerState.doc?.marks) ? readerState.doc.marks : []).filter((m) => m && !m.del);
  }

  function scheduleDocExtrasSave() {
    window.clearTimeout(docExtrasTimer);
    docExtrasTimer = window.setTimeout(() => { flushDocExtras(); }, 700);
  }

  /* Persist marks + reading position without touching updatedAt (keeps recent ordering). */
  async function flushDocExtras() {
    window.clearTimeout(docExtrasTimer);
    docExtrasTimer = 0;
    const doc = readerState.doc;
    if (!doc?.docHash || readerState.isBuiltinSample) return;
    const rec = await dbGetDoc(doc.docHash);
    if (!rec) return;
    if (Array.isArray(doc.marks)) rec.marks = doc.marks;
    if (doc.readPos) rec.readPos = doc.readPos;
    if (doc.markDigest && typeof doc.markDigest === "object") rec.markDigest = doc.markDigest;
    await dbPutDoc(rec);
  }

  function markWordsOf(mark, root) {
    const sheet = root.querySelector(`[data-block-sheet="${mark.b}"]`);
    const para = sheet?.querySelectorAll(".pdf-en-prose p")[mark.p];
    if (!para) return [];
    const words = [...para.querySelectorAll(".pdf-w")];
    const text = (list) => list.map((w) => w.textContent.trim().toLowerCase()).join(" ");
    const want = String(mark.q || "").trim().toLowerCase();
    const direct = words.filter((w) => {
      const i = Number(w.dataset.wi);
      return i >= mark.s && i <= mark.e;
    });
    if (!want || text(direct) === want) return direct;
    const n = want.split(/\s+/).length;
    for (let i = 0; i + n <= words.length; i += 1) {
      if (text(words.slice(i, i + n)) === want) return words.slice(i, i + n);
    }
    return [];
  }

  function applyMarksDom(root) {
    if (!root) return;
    const touchedParas = new Set();
    root.querySelectorAll(".pdf-mark-gap").forEach((gap) => {
      const p = gap.closest("p");
      if (p) touchedParas.add(p);
      gap.replaceWith(...gap.childNodes);
    });
    touchedParas.forEach((p) => p.normalize());

    root.querySelectorAll(".pdf-w.pdf-mark").forEach((w) => {
      w.classList.remove("pdf-mark", "mc-0", "mc-1", "mc-2", "is-mark-start", "is-mark-end", "has-note");
      delete w.dataset.mark;
    });
    for (const mark of activeMarks()) {
      const words = markWordsOf(mark, root);
      const mc = `mc-${mark.c || 0}`;
      words.forEach((w, i) => {
        w.classList.add("pdf-mark", mc);
        w.dataset.mark = mark.id;
        if (i === 0) w.classList.add("is-mark-start");
        if (i === words.length - 1) {
          w.classList.add("is-mark-end");
          if (mark.n) w.classList.add("has-note");
        }
      });
      // Wrap exact inter-word text nodes inside the same multi-word mark so the stroke is
      // continuous without any semi-transparent box-shadow bleeding onto adjacent words.
      for (let i = 0; i + 1 < words.length; i += 1) {
        const a = words[i];
        const b = words[i + 1];
        const para = a.closest("p");
        if (!para || b.closest("p") !== para) continue;
        let left = a;
        let right = b;
        if (left.parentNode !== para && !left.nextSibling) left = left.parentNode;
        if (right.parentNode !== para && !right.previousSibling) right = right.parentNode;
        if (!left || !right || left.parentNode !== right.parentNode) continue;
        const between = [];
        for (let cur = left.nextSibling; cur && cur !== right; cur = cur.nextSibling) {
          if (cur.nodeType === 3 && cur.nodeValue) between.push(cur);
        }
        for (const txt of between) {
          const span = document.createElement("span");
          span.className = `pdf-mark-gap ${mc}`;
          span.dataset.mark = mark.id;
          txt.parentNode.insertBefore(span, txt);
          span.appendChild(txt);
        }
      }
    }
    refreshMarkDigestDom(root);
  }

  function markRangeFromDock() {
    const para = dockState.paraEl;
    if (!para || dockState.startIdx < 0) return null;
    const sheet = para.closest("[data-block-sheet]");
    const prose = para.closest(".pdf-en-prose");
    if (!sheet || !prose) return null;
    const words = [...para.querySelectorAll(".pdf-w")].filter((w) => {
      const i = Number(w.dataset.wi);
      return i >= dockState.startIdx && i <= dockState.endIdx;
    });
    if (!words.length) return null;
    return {
      b: Number(sheet.dataset.blockSheet),
      p: [...prose.querySelectorAll("p")].indexOf(para),
      s: dockState.startIdx,
      e: dockState.endIdx,
      q: words.map((w) => w.textContent.trim()).join(" ")
    };
  }

  function overlappingMarks(range) {
    return activeMarks().filter((m) => m.b === range.b && m.p === range.p && m.s <= range.e && m.e >= range.s);
  }

  function upsertMark(range, color) {
    const doc = readerState.doc;
    if (!doc) return null;
    if (!Array.isArray(doc.marks)) doc.marks = [];
    const hits = overlappingMarks(range);
    const note = hits.map((m) => m.n).filter(Boolean).join("\n");
    const now = Date.now();
    for (const m of hits) { m.del = true; m.at = now; }
    const mark = {
      id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      ...range,
      c: color,
      n: note,
      at: now
    };
    doc.marks.push(mark);
    scheduleDocExtrasSave();
    return mark;
  }

  function patchMark(id, patch) {
    const mark = (readerState.doc?.marks || []).find((m) => m.id === id);
    if (!mark) return null;
    Object.assign(mark, patch, { at: Date.now() });
    scheduleDocExtrasSave();
    return mark;
  }

  let markDigestBusy = false;
  let markDigestError = "";
  let markDigestAbort = null;

  function splitParagraphSentenceSpans(paraText) {
    const text = String(paraText || "");
    if (!text.trim()) return [];
    const ABBR = /^(mr|mrs|ms|dr|prof|st|jr|sr|vs|etc|fig|no|approx|dept|est|al|e\.g|i\.e|u\.s|u\.k)$/i;
    const spans = [];
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (ch !== "." && ch !== "!" && ch !== "?") continue;
      if (ch === ".") {
        if (i > 0 && i + 1 < text.length && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1])) continue;
        const tail = text.slice(Math.max(start, i - 10), i);
        const lastTok = (tail.split(/[\s("“‘(\[]/).pop() || "").toLowerCase();
        if (ABBR.test(lastTok) || /^[a-z]$/i.test(lastTok)) continue;
      }
      let end = i + 1;
      while (end < text.length && /["”’')\]»]/.test(text[end])) end += 1;
      if (end < text.length && !/\s/.test(text[end])) continue;
      const raw = text.slice(start, end);
      const lead = raw.length - raw.trimStart().length;
      const trimmed = raw.trim();
      if (trimmed) {
        spans.push({ start: start + lead, end: start + lead + trimmed.length, text: trimmed });
      }
      start = end;
      while (start < text.length && /\s/.test(text[start])) start += 1;
      i = start - 1;
    }
    if (start < text.length) {
      const raw = text.slice(start);
      const lead = raw.length - raw.trimStart().length;
      const trimmed = raw.trim();
      if (trimmed) spans.push({ start: start + lead, end: start + lead + trimmed.length, text: trimmed });
    }
    return spans;
  }

  /* Group active marks by their exact enclosing sentence so multiple highlights
     inside the same sentence stay together in natural reading order. */
  function groupMarksBySentence(doc = readerState.doc) {
    const marks = (Array.isArray(doc?.marks) ? doc.marks : []).filter((m) => m && !m.del);
    if (!marks.length || !Array.isArray(doc?.blocks)) return [];

    const passageOrder = new Map();
    const blockByIdx = new Map();
    let secNum = 0;
    for (const blk of doc.blocks) {
      if (!blk || blk.type !== "passage") continue;
      secNum += 1;
      passageOrder.set(blk.index, secNum);
      blockByIdx.set(blk.index, blk);
    }

    const groups = new Map();
    const sorted = [...marks].sort((a, b) => a.b - b.b || a.p - b.p || a.s - b.s);

    for (const m of sorted) {
      const blk = blockByIdx.get(m.b);
      if (!blk?.text) continue;
      const res = readerState.doc === doc ? readerState.blockResults.get(blk.index) : null;
      const useSimp = readerState.doc === doc && readerState.showSimplified && isValidEnglishSimplified(res?.data?.simplifiedText);
      const rawBlockText = useSimp ? res.data.simplifiedText : blk.text;
      const paras = String(rawBlockText || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
      const paraText = paras[m.p] || paras.find((p) => m.q && p.toLowerCase().includes(String(m.q).toLowerCase())) || "";
      if (!paraText) continue;

      const tokens = [...paraText.matchAll(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)];
      let charStart = -1;
      let charEnd = -1;
      const want = String(m.q || "").trim().toLowerCase();
      if (tokens[m.s] && tokens[m.e]) {
        const directText = tokens.slice(m.s, m.e + 1).map((t) => t[0].toLowerCase()).join(" ");
        if (!want || directText === want) {
          charStart = tokens[m.s].index;
          charEnd = tokens[m.e].index + tokens[m.e][0].length;
        }
      }
      if (charStart < 0 && want) {
        const idx = paraText.toLowerCase().indexOf(want);
        if (idx >= 0) {
          charStart = idx;
          charEnd = idx + want.length;
        }
      }
      if (charStart < 0) continue;

      const sSpans = splitParagraphSentenceSpans(paraText);
      let sIdx = sSpans.findIndex((sp) => charStart >= sp.start && charStart < sp.end);
      if (sIdx < 0) sIdx = 0;
      const span = sSpans[sIdx] || { start: 0, end: paraText.length, text: paraText };
      const key = `${m.b}:${m.p}:${sIdx}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          b: m.b,
          p: m.p,
          sIdx,
          sectionNum: passageOrder.get(m.b) || 1,
          sentence: span.text,
          marks: []
        });
      }
      const g = groups.get(key);
      g.marks.push({
        id: m.id,
        q: String(m.q || paraText.slice(charStart, charEnd)).trim(),
        c: m.c || 0,
        n: String(m.n || "").trim(),
        s: m.s,
        e: m.e,
        relStart: Math.max(0, charStart - span.start),
        relEnd: Math.min(span.text.length, charEnd - span.start)
      });
    }

    return [...groups.values()].map((g, idx) => {
      g.id = `g${idx}`;
      g.marks.sort((a, b) => a.relStart - b.relStart || a.s - b.s);
      return g;
    });
  }

  function markDigestSignature(groups) {
    return groups.map((g) => `${g.key}|${g.marks.map((m) => `${m.q.toLowerCase()}:${m.n}`).join(",")}`).join(";");
  }

  function renderDigestSentenceWithMarks(group) {
    const text = group.sentence;
    let out = "";
    let pos = 0;
    for (const m of group.marks) {
      const start = Math.max(pos, m.relStart);
      const end = Math.min(text.length, m.relEnd);
      if (end <= start) continue;
      if (start > pos) out += esc(text.slice(pos, start));
      out += `<mark class="pdf-digest-hit mc-${m.c}">${esc(text.slice(start, end))}</mark>`;
      pos = end;
    }
    if (pos < text.length) out += esc(text.slice(pos));
    return out;
  }

  function getSavedMarkDigest() {
    const doc = readerState.doc;
    if (!doc?.markDigest || typeof doc.markDigest !== "object") return null;
    return doc.markDigest[readerLangKey()] || null;
  }

  function renderMarkDigestHtml() {
    const groups = groupMarksBySentence(readerState.doc);
    if (!groups.length) return "";
    const sig = markDigestSignature(groups);
    const saved = getSavedMarkDigest();
    const hasSaved = Boolean(saved && Array.isArray(saved.items) && saved.items.length);
    const isFresh = Boolean(hasSaved && saved.sig === sig);
    const pureEnDoc = isPureEn();
    const totalMarks = groups.reduce((acc, g) => acc + g.marks.length, 0);

    const byKey = new Map();
    if (hasSaved) {
      for (const item of saved.items) {
        if (item?.key) byKey.set(item.key, item);
        else if (item?.id) byKey.set(item.id, item);
      }
    }

    const btnLabel = markDigestBusy
      ? "正在理解…"
      : (hasSaved ? (isFresh ? "重新理解" : "更新理解") : "一键理解划线词");
    const btnCls = hasSaved && isFresh ? "reader-ghost-btn pdf-digest-btn" : "reader-primary-btn pdf-digest-btn";

    const entriesHtml = groups.map((g) => {
      const exp = byKey.get(g.key) || byKey.get(g.id) || null;
      const notesLines = g.marks.filter((m) => m.n).map((m) =>
        `<p class="pdf-digest-usernote"><span class="pdf-digest-dot mc-${m.c}" aria-hidden="true"></span>${esc(m.q)}：${esc(m.n)}</p>`
      ).join("");

      const expTerms = Array.isArray(exp?.terms) ? exp.terms : [];
      const findTermExp = (q) => {
        const want = String(q || "").trim().toLowerCase();
        return expTerms.find((t) => String(t?.term || "").trim().toLowerCase() === want) || null;
      };

      const glossText = exp?.sentenceGloss
        ? (pureEnDoc ? pureClean(exp.sentenceGloss) : String(exp.sentenceGloss).trim())
        : "";

      const termsHtml = expTerms.length
        ? `<ul class="pdf-digest-terms">
            ${g.marks.map((m) => {
              const te = findTermExp(m.q);
              if (!te) return "";
              const meaning = pureEnDoc ? pureClean(te.meaning) : String(te.meaning || "").trim();
              const explain = pureEnDoc ? pureClean(te.explain) : String(te.explain || "").trim();
              if (!meaning && !explain) return "";
              return `
                <li class="pdf-digest-term-row">
                  <div class="pdf-digest-term-head">
                    <span class="pdf-digest-dot mc-${m.c}" aria-hidden="true"></span>
                    <button type="button" class="pdf-digest-term-btn notranslate" translate="no" lang="en" data-reader-action="digest-term" data-term="${esc(m.q)}">${esc(m.q)}</button>
                    ${meaning ? `<span class="pdf-digest-term-meaning">${esc(meaning)}</span>` : ""}
                  </div>
                  ${explain ? `<p class="pdf-digest-term-explain">${esc(explain)}</p>` : ""}
                </li>`;
            }).join("")}
          </ul>`
        : "";

      const primaryMarkId = g.marks[0]?.id || "";
      return `
        <article class="pdf-digest-entry">
          <div class="pdf-digest-entry-head">
            <button type="button" class="pdf-digest-loc" data-reader-action="digest-locate" data-mark-id="${esc(primaryMarkId)}">§${g.sectionNum} · 定位原文</button>
            ${g.marks.length > 1 ? `<span class="pdf-digest-multi">${g.marks.length} 处划线</span>` : ""}
          </div>
          <p class="pdf-digest-sent notranslate" translate="no" lang="en">${renderDigestSentenceWithMarks(g)}</p>
          ${glossText ? `<p class="pdf-digest-gloss">${esc(glossText)}</p>` : ""}
          ${notesLines}
          ${termsHtml}
        </article>`;
    }).join("");

    return `
      <article class="pdf-sheet pdf-mark-digest" id="reader-mark-digest" aria-label="划线词句精解">
        <div class="pdf-sec-bar" style="margin-top:0;">
          <span class="pdf-sec-num">✎</span>
          <span class="pdf-sec-title">划线词句精解</span>
          <span class="pdf-sec-rule"></span>
          <span class="pdf-sec-sub">${groups.length} 句 · ${totalMarks} 处</span>
        </div>
        <div class="pdf-digest-bar">
          <p class="pdf-digest-lede">${hasSaved ? (isFresh ? "已按所在句子整理并解析文中全部划线表达。" : "文中有新增或修改的划线，可按需更新解析。") : "已按原句归并你的划线词；读完后若有兴趣，可一键结合语境解释。"}</p>
          <button type="button" class="${btnCls}" data-reader-action="explain-marks" ${markDigestBusy ? "disabled" : ""}>${btnLabel}</button>
        </div>
        ${markDigestError ? `<p class="pdf-digest-err" role="alert">${esc(markDigestError)}</p>` : ""}
        <div class="pdf-digest-list">${entriesHtml}</div>
      </article>`;
  }

  function syncReadingFinishCopy(root) {
    const sub = root?.querySelector?.("#reader-reading-finish .pdf-reading-finish-sub");
    if (!sub) return;
    const count = activeMarks().length;
    sub.textContent = count > 0
      ? `已高亮 ${count} 处表达，点击完成阅读后可在文末一键结合句子理解。`
      : "已读到文末；点击完成阅读退出纯读模式，展开导读与精析。";
    if (isEnUi()) window.TALK_I18N.apply(sub);
  }

  function applyReadingModeDom(root) {
    if (!root) return;
    const on = Boolean(readerState.readingMode);
    root.classList.toggle("is-reading-mode", on);
    const btn = root.querySelector('.reader-topbar .reader-mode-btn');
    if (btn) {
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "阅读中" : "阅读模式";
      if (isEnUi()) window.TALK_I18N.apply(btn);
    }
    if (on) {
      hideLookupDock(root);
      root.querySelectorAll(".linked").forEach((el) => el.classList.remove("linked"));
    }
    syncReadingFinishCopy(root);
  }

  function commitReadingModeRange(root) {
    const range = markRangeFromDock();
    clearPickedWords(root);
    dockState.paraEl = null;
    dockState.startIdx = -1;
    dockState.endIdx = -1;
    if (!range) return null;
    const mark = upsertMark(range, readerState.lastMarkColor || 0);
    if (mark) {
      applyMarksDom(root);
      hapticTick(10);
    }
    return mark;
  }

  function refreshMarkDigestDom(root) {
    const slot = root?.querySelector?.("#reader-mark-digest-slot");
    if (slot) {
      slot.innerHTML = renderMarkDigestHtml();
      if (isEnUi()) window.TALK_I18N.apply(slot);
    }
    syncReadingFinishCopy(root);
  }

  async function runMarksExplain(root) {
    if (markDigestBusy) return;
    const b = bridge();
    if (!b?.hasModelConfig?.()) {
      b?.toast?.("请先在设置中配置模型 API Key");
      return;
    }
    const groups = groupMarksBySentence(readerState.doc);
    if (!groups.length) return;
    markDigestAbort?.abort();
    const ac = new AbortController();
    markDigestAbort = ac;
    markDigestBusy = true;
    markDigestError = "";
    refreshMarkDigestDom(root);

    const payloadItems = groups.slice(0, 24).map((g) => ({
      id: g.id,
      sentence: g.sentence,
      highlights: g.marks.map((m) => (m.n ? { term: m.q, note: m.n } : { term: m.q }))
    }));

    try {
      const data = await b.callModelJSON(
        window.TALK_PROMPTS.docMarksExplain + readerLangDirective("docMarksExplain"),
        {
          task: "docMarksExplain",
          title: readerState.doc?.title || "",
          items: payloadItems
        },
        { signal: ac.signal, maxTokens: 2600, temperature: 0.25 }
      );
      if (ac.signal.aborted) return;
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const groupById = new Map(groups.map((g) => [g.id, g]));
      const mapped = rawItems.map((it, idx) => {
        const g = groupById.get(it?.id) || groups[idx];
        return {
          id: g?.id || String(it?.id || `g${idx}`),
          key: g?.key || "",
          sentenceGloss: String(it?.sentenceGloss || "").trim(),
          terms: Array.isArray(it?.terms) ? it.terms.map((t) => ({
            term: String(t?.term || "").trim(),
            meaning: String(t?.meaning || "").trim(),
            explain: String(t?.explain || "").trim()
          })).filter((t) => t.term && (t.meaning || t.explain)) : []
        };
      });
      if (!mapped.length) throw new Error("模型未返回有效划线解析");
      const doc = readerState.doc;
      if (doc) {
        if (!doc.markDigest || typeof doc.markDigest !== "object") doc.markDigest = {};
        doc.markDigest[readerLangKey()] = {
          sig: markDigestSignature(groups),
          updatedAt: Date.now(),
          items: mapped
        };
        await flushDocExtras();
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        markDigestError = String(err?.message || "划线解析失败，请稍后重试");
      }
    } finally {
      markDigestBusy = false;
      refreshMarkDigestDom(root);
    }
  }

  function closeMarkEditor(root) {
    const pop = root?.querySelector?.(".reader-mark-pop");
    if (!pop) return false;
    const ta = pop.querySelector("textarea");
    const id = pop.dataset.markId;
    if (ta && id) {
      const mark = (readerState.doc?.marks || []).find((m) => m.id === id);
      const next = ta.value.trim().slice(0, 600);
      if (mark && !mark.del && (mark.n || "") !== next) {
        patchMark(id, { n: next });
        applyMarksDom(root);
      }
    }
    pop.remove();
    return true;
  }

  function openMarkEditor(root, id) {
    const mark = (readerState.doc?.marks || []).find((m) => m.id === id && !m.del);
    if (!mark) return;
    closeMarkEditor(root);
    hideLookupDock(root);
    const pop = document.createElement("div");
    pop.className = "reader-mark-pop";
    pop.dataset.markId = id;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "划线与批注");
    pop.innerHTML = `
      <div class="reader-mark-quote mc-${mark.c || 0}"><span class="notranslate" translate="no" lang="en">${esc(shorten(mark.q, 140))}</span></div>
      <div class="reader-mark-colors" role="group" aria-label="划线颜色">
        ${MARK_LABELS.map((label, i) => `<button type="button" class="reader-mark-dot mc-${i}${(mark.c || 0) === i ? " active" : ""}" data-reader-action="mark-color" data-val="${i}" aria-label="${label}" aria-pressed="${(mark.c || 0) === i}"></button>`).join("")}
        <span class="reader-mark-spacer"></span>
        <button type="button" class="reader-typo-link is-danger" data-reader-action="mark-delete">删除划线</button>
      </div>
      <textarea class="reader-mark-note" rows="3" maxlength="600" placeholder="写点批注（可留空）"></textarea>
      <div class="reader-mark-actions">
        <button type="button" class="reader-primary-btn" data-reader-action="mark-done">完成</button>
      </div>`;
    pop.querySelector("textarea").value = mark.n || "";
    root.appendChild(pop);
    if (isEnUi()) window.TALK_I18N.apply(pop);
  }

  function locateMark(root, id) {
    const el = root.querySelector(`.pdf-w[data-mark="${id}"]`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    root.querySelectorAll(".pdf-w.is-mark-flash").forEach((n) => n.classList.remove("is-mark-flash"));
    root.querySelectorAll(`.pdf-w[data-mark="${id}"]`).forEach((n) => n.classList.add("is-mark-flash"));
    window.setTimeout(() => {
      root.querySelectorAll(".pdf-w.is-mark-flash").forEach((n) => n.classList.remove("is-mark-flash"));
    }, 1200);
    return true;
  }

  function sectionLabel(root, b) {
    const txt = root?.querySelector?.(`[data-block-sheet="${b}"] .pdf-sec-num`)?.textContent?.trim();
    return txt || "本文";
  }

  function marksSheetHtml(root) {
    const marks = activeMarks().sort((a, b) => a.b - b.b || a.p - b.p || a.s - b.s);
    const body = marks.length
      ? marks.map((m) => `
        <div class="reader-marks-item">
          <button type="button" class="reader-marks-quote mc-${m.c || 0}" data-reader-action="marks-locate" data-mark-id="${esc(m.id)}"><span class="notranslate" translate="no" lang="en">${esc(shorten(m.q, 160))}</span></button>
          ${m.n ? `<p class="reader-marks-note">${esc(m.n)}</p>` : ""}
          <div class="reader-marks-tools">
            <span class="reader-marks-meta">${esc(sectionLabel(root, m.b))}</span>
            <button type="button" class="reader-typo-link" data-reader-action="marks-edit" data-mark-id="${esc(m.id)}">${m.n ? "编辑" : "加批注"}</button>
            <button type="button" class="reader-typo-link is-danger" data-reader-action="marks-remove" data-mark-id="${esc(m.id)}">删除</button>
          </div>
        </div>`).join("")
      : `<p class="reader-marks-empty">还没有划线。长按选中文中的词或短语，在底部浮坞点「划线」即可。</p>`;
    return `
      <div class="reader-marks-head">
        <strong>我的批注 <span class="reader-marks-count">${marks.length}</span></strong>
        <button type="button" class="reader-dock-close" data-reader-action="marks-close" aria-label="关闭">×</button>
      </div>
      <div class="reader-marks-body">${body}</div>`;
  }

  function renderMarksSheet(root) {
    closeTypoPanel(root);
    let sheet = root.querySelector(".reader-marks-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.className = "reader-marks-sheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", "我的批注");
      root.appendChild(sheet);
    }
    sheet.innerHTML = marksSheetHtml(root);
    if (isEnUi()) window.TALK_I18N.apply(sheet);
  }

  /* ---------- Reading progress & position memory ----------
     The thin bar under the top bar tracks how far the READER has scrolled
     (analysis progress keeps its own bar/chip). The position is stored as
     "passage index + relative offset inside it" so it survives re-layout. */
  let readProgressRaf = 0;
  let readPosTimer = 0;
  const RESTORE_WINDOW_MS = 8000;

  function readerChromeBottom(ws) {
    const chrome = ws.querySelector(".reader-chrome");
    return chrome ? chrome.getBoundingClientRect().bottom : 0;
  }

  function updateReadProgress(ws) {
    const host = getReaderScrollHost(ws);
    if (!host) return 0;
    const max = host.scrollHeight - host.clientHeight;
    const ratio = max > 8 ? Math.min(1, Math.max(0, host.scrollTop / max)) : 0;
    const fill = ws.querySelector(".reader-read-fill");
    if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    const label = ws.querySelector("[data-read-pct]");
    if (label) label.textContent = `${Math.round(ratio * 100)}%`;
    return ratio;
  }

  function captureReadPos(ws) {
    const ratio = updateReadProgress(ws);
    const probe = readerChromeBottom(ws) + 12;
    let hit = null;
    for (const sheet of ws.querySelectorAll("[data-block-sheet]")) {
      const rect = sheet.getBoundingClientRect();
      if (rect.top <= probe) hit = { sheet, rect };
      else break;
    }
    if (!hit) return { b: -1, o: 0, pct: Number(ratio.toFixed(3)), at: Date.now() };
    const o = Math.min(1, Math.max(0, (probe - hit.rect.top) / Math.max(1, hit.rect.height)));
    return {
      b: Number(hit.sheet.dataset.blockSheet),
      o: Number(o.toFixed(3)),
      pct: Number(ratio.toFixed(3)),
      at: Date.now()
    };
  }

  function onReaderScroll(ws) {
    if (!readProgressRaf) {
      readProgressRaf = window.requestAnimationFrame(() => {
        readProgressRaf = 0;
        updateReadProgress(ws);
      });
    }
    if (readerState.restorePos || !readerState.doc) return;
    window.clearTimeout(readPosTimer);
    readPosTimer = window.setTimeout(() => {
      if (readerState.view !== "doc" || !readerState.doc || !ws.isConnected) return;
      readerState.doc.readPos = captureReadPos(ws);
      scheduleDocExtrasSave();
    }, 900);
  }

  function bindReaderScroll(ws) {
    const host = getReaderScrollHost(ws);
    if (!host || host.dataset.readScrollBound === "1") return;
    host.dataset.readScrollBound = "1";
    host.addEventListener("scroll", () => onReaderScroll(ws), { passive: true });
    const release = () => { readerState.restorePos = null; };
    ["touchstart", "wheel", "keydown", "pointerdown"].forEach((evt) => host.addEventListener(evt, release, { passive: true }));
  }

  function pickRestorePos(doc) {
    const pos = doc?.readPos;
    if (!pos || !Number.isFinite(pos.b) || pos.b < 0 || !(pos.pct > 0.02)) return null;
    return { b: pos.b, o: Number(pos.o) || 0, until: Date.now() + RESTORE_WINDOW_MS, notified: false };
  }

  function applyRestorePos(ws) {
    const pos = readerState.restorePos;
    if (!pos) return;
    if (Date.now() > pos.until) { readerState.restorePos = null; return; }
    const host = getReaderScrollHost(ws);
    const sheet = ws.querySelector(`[data-block-sheet="${pos.b}"]`);
    if (!host || !sheet) return;
    const rect = sheet.getBoundingClientRect();
    const probe = readerChromeBottom(ws) + 12;
    host.scrollTop += rect.top + pos.o * rect.height - probe;
    if (!pos.notified) {
      pos.notified = true;
      bridge()?.toast?.(`已回到上次读到的位置 · ${sectionLabel(ws, pos.b)}`);
    }
  }

  /* Run a layout-changing callback while keeping the same passage under the top bar. */
  function withReadingAnchor(ws, fn) {
    const pos = captureReadPos(ws);
    fn();
    if (pos.b >= 0) {
      readerState.restorePos = { b: pos.b, o: pos.o, until: Date.now() + 500, notified: true };
      applyRestorePos(ws);
      readerState.restorePos = null;
    }
    updateReadProgress(ws);
  }

  function syncReaderDocChrome() {
    ensureReaderStyles();
    const appEl = document.getElementById("app");
    const inDoc = Boolean(readerState.view === "doc");
    const screenPage = document.getElementById("screen")?.dataset?.page;
    const hasL0Modal = Boolean(!inDoc && screenPage === "reader" && (readerState.wbSheetOpen || readerState.rssSheetOpen));
    appEl?.classList.toggle("is-reader-doc", inDoc);
    appEl?.classList.toggle("has-reader-modal", hasL0Modal);
    bridge()?.updateScrollLock?.();
  }

  function attachReaderEdgeBack(ws) {
    if (!ws || ws.dataset.edgeSwipeBound === "1") return;
    ws.dataset.edgeSwipeBound = "1";
    const EDGE_BAND = 28;
    let tracking = false;
    let lockedX = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let startAt = 0;
    let width = 390;

    const resetVisual = () => {
      ws.classList.remove("is-dragging");
      ws.style.transform = "";
    };

    ws.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const rect = ws.getBoundingClientRect();
      if (t.clientX - rect.left > EDGE_BAND) return;
      if (e.target?.closest?.(".reader-lookup-dock, [data-swipe-lock]")) return;
      tracking = true;
      lockedX = false;
      startX = t.clientX;
      startY = t.clientY;
      lastDx = 0;
      startAt = Date.now();
      width = Math.max(260, rect.width || window.innerWidth || 390);
    }, { passive: true });

    ws.addEventListener("touchmove", (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (!lockedX) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          tracking = false;
          return;
        }
        if (dx > 8) {
          lockedX = true;
          ws.classList.add("is-dragging");
        } else {
          return;
        }
      }
      if (dx <= 0) {
        lastDx = 0;
        ws.style.transform = "translate3d(0, 0, 0)";
        return;
      }
      e.preventDefault();
      lastDx = Math.min(width, dx);
      ws.style.transform = `translate3d(${Math.round(lastDx)}px, 0, 0)`;
    }, { passive: false });

    const finish = (cancelled) => {
      if (!tracking) return;
      const elapsed = Math.max(1, Date.now() - startAt);
      const velocity = lastDx / elapsed;
      const shouldPop = !cancelled && lockedX && (lastDx > width * 0.32 || velocity > 0.45);
      tracking = false;
      lockedX = false;
      if (!shouldPop) {
        resetVisual();
        return;
      }
      resetVisual();
      closeReaderDoc();
    };

    ws.addEventListener("touchend", () => finish(false), { passive: true });
    ws.addEventListener("touchcancel", () => finish(true), { passive: true });
  }

  function renderDocWorkspace({ immediate = false } = {}) {
    const workspaceRoot = document.getElementById("workspace-root");
    if (!workspaceRoot) return;
    bridge()?.closeTranslationWorkspace?.({ immediate: true });
    if (readerWorkspaceCloseTimer) {
      window.clearTimeout(readerWorkspaceCloseTimer);
      readerWorkspaceCloseTimer = 0;
    }
    workspaceRoot.querySelectorAll(".reader-workspace.is-closing").forEach((el) => el.remove());

    let ws = workspaceRoot.querySelector(".reader-workspace");
    const isNew = !ws;
    if (!ws) {
      ws = document.createElement("div");
      ws.className = "reader-workspace";
      ws.dataset.page = "reader";
      ws.setAttribute("role", "dialog");
      ws.setAttribute("aria-label", "精读文章");
      ws.innerHTML = '<div class="reader-workspace-scroll"></div>';
      workspaceRoot.appendChild(ws);
      attachReaderEdgeBack(ws);
      applyReaderPrefs(ws);
    }

    const scrollHost = getReaderScrollHost(ws);
    const prevScrollTop = isNew ? 0 : (scrollHost?.scrollTop || 0);
    if (scrollHost) {
      scrollHost.innerHTML = renderDocView();
      scrollHost.scrollTop = readerState.docScrollTop > 0 ? readerState.docScrollTop : prevScrollTop;
      if (readerState.docScrollTop > 0) readerState.docScrollTop = 0;
    }

    syncReaderDocChrome();
    bindReaderDom(ws);
    bindReaderScroll(ws);
    applyMarksDom(ws);
    applyReadingModeDom(ws);
    applyRestorePos(ws);
    updateReadProgress(ws);
    if (ws.querySelector(".reader-typo-panel")) {
      ws.querySelector('[data-reader-action="typo-toggle"]')?.setAttribute("aria-expanded", "true");
    }
    if (isEnUi()) window.TALK_I18N.apply(ws);

    if (isNew) {
      if (immediate) {
        ws.classList.add("show");
      } else {
        ws.getBoundingClientRect();
        ws.classList.add("show");
      }
    }
  }

  function closeReaderDoc({ immediate = false } = {}) {
    const leavingWs = document.querySelector("#workspace-root .reader-workspace");
    if (leavingWs && readerState.doc && readerState.view === "doc" && !readerState.restorePos) {
      closeMarkEditor(leavingWs);
      readerState.doc.readPos = captureReadPos(leavingWs);
    }
    readerState.restorePos = null;
    markDigestAbort?.abort();
    markDigestBusy = false;
    markDigestError = "";
    flushDocExtras();
    readerState.abortController?.abort();
    readerState.runSeq += 1;
    readerState.view = "input";
    readerState.readingMode = false;
    readerState.modalOpen = false;
    readerState.docScrollTop = 0;
    syncReaderDocChrome();

    const ws = document.querySelector("#workspace-root .reader-workspace");
    if (ws) {
      ws._cleanupResize?.();
      hideLookupDock(ws);
      if (readerWorkspaceCloseTimer) {
        window.clearTimeout(readerWorkspaceCloseTimer);
        readerWorkspaceCloseTimer = 0;
      }
      if (immediate) {
        ws.remove();
      } else {
        ws.classList.add("is-closing");
        ws.classList.remove("show", "is-dragging");
        ws.style.transform = "";
        readerWorkspaceCloseTimer = window.setTimeout(() => {
          readerWorkspaceCloseTimer = 0;
          ws.remove();
        }, 360);
      }
    }

    void dbListDocs().then((docs) => {
      setRecentDocs(docs);
      const screen = document.getElementById("screen");
      const slot = screen?.dataset?.page === "reader" ? screen.querySelector("#reader-recent-slot") : null;
      if (slot) {
        slot.innerHTML = renderRecentDocsHtml();
        if (isEnUi()) window.TALK_I18N.apply(slot);
      }
    });
  }

  function renderLandingScreen() {
    const screen = document.getElementById("screen");
    if (!screen || screen.dataset.page !== "reader") return;
    const prevDraft = screen.querySelector("#reader-textarea")?.value || "";
    const prevScroll = screen.scrollTop || 0;
    screen.innerHTML = renderInputPage();
    if (prevDraft) {
      const ta = screen.querySelector("#reader-textarea");
      const stat = screen.querySelector("#reader-word-stat");
      if (ta) ta.value = prevDraft;
      if (stat) stat.textContent = `${window.TALK_DOC_PARSER.countWords(prevDraft)} 词`;
    }
    syncReaderDocChrome();
    bindReaderDom(screen);
    if (isEnUi()) window.TALK_I18N.apply(screen);
    if (prevScroll > 0) screen.scrollTop = prevScroll;
  }

  function renderIntoScreen({ immediate = false } = {}) {
    if (readerState.view === "doc") {
      renderDocWorkspace({ immediate });
      return;
    }
    renderLandingScreen();
  }

  async function openRssArticle(article) {
    if (!article || typeof article !== "object") return;
    const b = bridge();
    let active = article;

    const shouldAutoFetch = Boolean(
      b?.getRssAutoFetchFull?.() !== false
      && b?.isRssSummaryOnly?.(active)
      && active.feedId
      && active.id
      && active.link
      && typeof b?.fetchRssArticleFull === "function"
    );

    if (shouldAutoFetch) {
      b?.toast?.("正在自动抓取原文正文…");
      const fetched = await b.fetchRssArticleFull(active.feedId, active.id);
      if (fetched?.ok && fetched.article?.fullContent) {
        active = fetched.article;
        if (fetched.extracted) {
          b?.toast?.("已抓取完整正文，正在进入精读…");
        }
      } else if (fetched?.error) {
        b?.toast?.(`未抓到网页正文，已改用 RSS 摘要（${fetched.error}）`);
      }
    }

    const title = String(active.title || "Untitled Article").trim();
    const body = String(active.fullContent || active.content || active.summary || "").trim();
    const rawMd = body ? `# ${title}\n\n${body}` : `# ${title}\n\n${title}`;
    const level = b?.getSentenceLevel?.() || "cet6";
    let doc;
    try {
      doc = window.TALK_DOC_PARSER.parseText(rawMd, { level });
    } catch (err) {
      b?.toast?.(err?.message || "文章解析失败");
      return;
    }

    readerState.rssSheetOpen = false;
    readerState.wbSheetOpen = false;
    document.querySelectorAll("#screen .reader-wb-backdrop").forEach((el) => el.remove());
    syncReaderDocChrome();

    if (b?.hasModelConfig?.()) {
      await runDocPipeline(doc);
      return;
    }

    // Without API key: still open directly into the Intensive Reading document view
    // so users can read the full editorial layout and tap/select any word or phrase to look up.
    readerState.abortController?.abort();
    markDigestAbort?.abort();
    markDigestBusy = false;
    markDigestError = "";
    readerState.runSeq += 1;
    readerState.isBuiltinSample = false;
    readerState.doc = doc;
    readerState.view = "doc";
    readerState.docScrollTop = 0;
    const byline = [active.author ? `By ${active.author}` : "", active.feedHost || ""].filter(Boolean).join(" · ");
    readerState.overview = {
      kind: "docOverview",
      titleZh: active.feedTitle ? `${active.feedTitle} · 原文精读` : "RSS 原文精读",
      subtitle: byline || "点击任意单词或划选短语即可查词",
      genre: active.feedTitle || "RSS 订阅",
      tone: active.fullContent ? "网页全文直读 · 配置 API 可开启全篇 AI 译注" : "原文直读 · 配置 API 可开启全篇 AI 译注",
      summary: active.summary || "当前为原文直读模式：可直接点选正文中的单词、短语或长句进行解析；在设置中配置模型 API 后即可生成全篇导读、双语意译与边注。",
      readingTips: [],
      glossary: []
    };
    readerState.overviewState = "done";
    readerState.overviewError = "";
    readerState.blockResults = new Map();
    for (const blk of doc.blocks) {
      if (blk.type === "passage") {
        readerState.blockResults.set(blk.index, {
          status: "done",
          data: { kind: "docBlock", translation: "", focusSentence: null, notes: [] }
        });
      }
    }
    renderIntoScreen();
  }

  /* ---------- Two-Stage Pipeline & Concurrency Pool ---------- */
  async function runDocPipeline(doc, { force = false } = {}) {
    const b = bridge();
    if (!b || !b.hasModelConfig()) {
      b?.toast?.("请先在设置中配置模型 API Key，或点「载入外刊示例」离线体验");
      return;
    }

    const prevDocHash = readerState.doc?.docHash || "";
    const wasInDoc = readerState.view === "doc";
    readerState.abortController?.abort();
    const ac = new AbortController();
    readerState.abortController = ac;
    const seq = ++readerState.runSeq;
    const level = b.getSentenceLevel?.() || "cet6";

    readerState.isBuiltinSample = false;
    readerState.doc = doc;
    readerState.view = "doc";
    if (!wasInDoc || prevDocHash !== doc.docHash) readerState.docScrollTop = 0;
    readerState.overview = null;
    readerState.overviewState = "loading";
    readerState.overviewError = "";
    readerState.blockResults = new Map();

    // Stage A: Overview (check per-language cache first)
    const storedDoc = await dbGetDoc(doc.docHash);
    const cachedDoc = force ? null : storedDoc;
    if (!wasInDoc || prevDocHash !== doc.docHash) readerState.restorePos = pickRestorePos(storedDoc || doc);
    if (storedDoc && !doc.marks && Array.isArray(storedDoc.marks)) doc.marks = storedDoc.marks;
    if (storedDoc && !doc.readPos && storedDoc.readPos) doc.readPos = storedDoc.readPos;
    const cachedOverview = getDocOverviewForLang(cachedDoc);
    if (cachedOverview) {
      readerState.overview = cachedOverview;
      readerState.overviewState = "done";
    }

    const passages = doc.blocks.filter((blk) => blk.type === "passage");
    for (const p of passages) {
      const cachedBlk = force ? null : await dbGetBlock(readerBlockCacheHash(doc.docHash), p.hash);
      if (cachedBlk?.data) {
        readerState.blockResults.set(p.index, { status: "done", data: cachedBlk.data });
      } else {
        readerState.blockResults.set(p.index, { status: "loading" });
      }
    }
    if (seq !== readerState.runSeq || readerState.view !== "doc") return;
    renderIntoScreen();

    if (readerState.overviewState !== "done") {
      try {
        const allText = passages.map((p) => p.text).join("\n\n");
        const words = allText.split(/\s+/);
        const excerpt = words.length > 2400
          ? `${words.slice(0, 1700).join(" ")}\n\n[...]\n\n${words.slice(-700).join(" ")}`
          : allText;

        const ov = await b.callModelJSON(
          window.TALK_PROMPTS.docOverview + readerLangDirective("docOverview"),
          { task: "docOverview", title: doc.title, excerpt },
          { signal: ac.signal, maxTokens: 2600 }
        );
        if (seq !== readerState.runSeq || readerState.view !== "doc") return;
        readerState.overview = ov;
        readerState.overviewState = "done";
        await dbPutDoc(withDocOverviewForLang({ ...(cachedDoc || doc), ...doc, level, updatedAt: Date.now() }, ov));
        setRecentDocs(await dbListDocs());
        renderIntoScreen();
      } catch (err) {
        if (err?.name === "AbortError" || seq !== readerState.runSeq || readerState.view !== "doc") return;
        readerState.overviewState = "error";
        readerState.overviewError = err?.message || "请求失败";
        renderIntoScreen();
      }
    } else {
      await dbPutDoc(withDocOverviewForLang({ ...(cachedDoc || doc), ...doc, level, updatedAt: Date.now() }, readerState.overview));
      setRecentDocs(await dbListDocs());
    }

    // Stage B: Concurrent block processing (MAX_CONCURRENCY = 3)
    const pending = passages.filter((p) => readerState.blockResults.get(p.index)?.status !== "done");
    let cursor = 0;

    const worker = async () => {
      while (cursor < pending.length) {
        if (seq !== readerState.runSeq || ac.signal.aborted || readerState.view !== "doc") return;
        const blk = pending[cursor++];
        await processSingleBlock(doc, blk, level, seq, ac.signal);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENCY, pending.length) }, () => worker())
    );
  }

  async function processSingleBlock(doc, blk, level, seq, signal) {
    const b = bridge();
    const globalContext = {
      tone: readerState.overview?.tone || "",
      glossary: (readerState.overview?.glossary || []).map((g) => ({ term: g.term, zh: g.zh }))
    };
    try {
      const payload = {
        task: "docBlock",
        level,
        simplify: readerState.simplifyOnInput,
        ...(readerState.simplifyOnInput ? { simplifyLanguageRule: "simplifiedText MUST stay strictly in English (never translate to Chinese); only replace a few hard English words with simpler English equivalents." } : {}),
        globalContext,
        text: blk.text
      };
      const rawData = await b.callModelJSON(
        window.TALK_PROMPTS.docBlock + readerLangDirective("docBlock"),
        payload,
        { signal, maxTokens: 4096 }
      );
      if (seq !== readerState.runSeq || readerState.view !== "doc") return;
      const data = sanitizeBlockData(rawData, {
        allowSimplified: Boolean(readerState.simplifyOnInput),
        sourceText: blk.text
      });
      readerState.blockResults.set(blk.index, { status: "done", data });
      await dbPutBlock(readerBlockCacheHash(doc.docHash), blk.hash, blk.index, data);
      renderIntoScreen();
    } catch (err) {
      if (err?.name === "AbortError" || seq !== readerState.runSeq || readerState.view !== "doc") return;
      readerState.blockResults.set(blk.index, { status: "error", error: err?.message || "请求失败" });
      renderIntoScreen();
    }
  }

  async function loadBuiltinSample() {
    const level = bridge()?.getSentenceLevel?.() || "cet6";
    const doc = window.TALK_DOC_PARSER.parseText(BUILTIN_SAMPLE_RAW, { titleHint: "The Quiet Architecture of Frictionless Convenience", level });
    readerState.abortController?.abort();
    readerState.runSeq += 1;
    readerState.doc = doc;
    readerState.isBuiltinSample = true;
    const pureEn = isPureEn();
    readerState.overview = pureEn ? BUILTIN_SAMPLE_OVERVIEW_EN : BUILTIN_SAMPLE_OVERVIEW;
    readerState.overviewState = "done";
    readerState.blockResults = new Map();
    const passages = doc.blocks.filter((b) => b.type === "passage");
    const sampleBlocks = pureEn ? BUILTIN_SAMPLE_BLOCKS_EN : BUILTIN_SAMPLE_BLOCKS;
    passages.forEach((p, idx) => {
      const sampleData = sampleBlocks[idx];
      if (sampleData) readerState.blockResults.set(p.index, { status: "done", data: sampleData });
    });
    readerState.view = "doc";
    readerState.docScrollTop = 0;
    renderIntoScreen();
    bridge()?.toast?.("已载入外刊精读示例（免 API Key）");
  }

  async function openRecentDoc(docHash, { fallbackDoc = null } = {}) {
    const stored = (docHash ? await dbGetDoc(docHash) : null) || fallbackDoc;
    if (!stored) return;
    readerState.abortController?.abort();
    markDigestAbort?.abort();
    markDigestBusy = false;
    markDigestError = "";
    readerState.runSeq += 1;
    readerState.isBuiltinSample = false;
    readerState.doc = stored;
    readerState.restorePos = pickRestorePos(stored);
    const langOv = getDocOverviewForLang(stored);
    readerState.overview = langOv;
    readerState.overviewState = langOv ? "done" : "idle";
    readerState.blockResults = new Map();
    const passages = (stored.blocks || []).filter((b) => b.type === "passage");
    let hasMissing = false;
    for (const p of passages) {
      const blk = await dbGetBlock(readerBlockCacheHash(stored.docHash), p.hash);
      if (blk?.data) readerState.blockResults.set(p.index, { status: "done", data: blk.data });
      else {
        hasMissing = true;
        readerState.blockResults.set(p.index, { status: "error", error: "尚未生成，点击重试" });
      }
    }
    if (bridge()?.hasModelConfig?.() && (!langOv || hasMissing)) {
      await runDocPipeline(stored, { force: false });
      return;
    }
    if (readerState.view !== "doc") readerState.docScrollTop = 0;
    readerState.view = "doc";
    renderIntoScreen();
  }

  /* ---------- DOM Binding inside #screen ---------- */
  const quickGlossCache = new Map();
  const dockState = {
    paraEl: null,
    startIdx: -1,
    endIdx: -1,
    phrase: "",
    sentence: "",
    glossMode: "word",
    glossSeq: 0,
    glossAbort: null
  };

  function clearPickedWords(root) {
    root.querySelectorAll(".pdf-w.is-picked").forEach((el) => el.classList.remove("is-picked"));
  }

  function hideLookupDock(root) {
    clearPickedWords(root);
    dockState.glossAbort?.abort();
    dockState.glossAbort = null;
    dockState.paraEl = null;
    dockState.startIdx = -1;
    dockState.endIdx = -1;
    dockState.phrase = "";
    dockState.sentence = "";
    const dock = root.querySelector("#reader-lookup-dock");
    const gloss = root.querySelector("#reader-dock-gloss");
    if (gloss) { gloss.hidden = true; gloss.replaceChildren(); }
    const exp = root.querySelector("#reader-dock-expanded");
    if (exp) { exp.hidden = true; exp.replaceChildren(); exp.dataset.loadedKey = ""; }
    if (dock) {
      dock.hidden = true;
      dock.dataset.detent = "compact";
      dock.style.height = "";
      dock.classList.remove("is-dragging", "is-pull-armed", "is-handoff");
      dock.style.transform = "";
      const gEl = root.querySelector("#reader-dock-gloss");
      if (gEl) gEl.style.opacity = "";
      dockState.lastGloss = null;
      const exp = root.querySelector("#reader-dock-expanded");
      if (exp) { exp.hidden = true; exp.replaceChildren(); exp.dataset.loadedKey = ""; }
    }
  }

  function findLocalContextualGloss(phrase) {
    const target = String(phrase || "").trim().toLowerCase();
    if (!target) return null;
    for (const res of readerState.blockResults.values()) {
      for (const n of (res?.data?.notes || [])) {
        const nt = String(n.term || "").trim().toLowerCase();
        if (nt === target || nt.includes(target) || target.includes(nt)) {
          return { pos: n.pos || "", inContextZh: n.inContextZh || "", nuance: n.nuance || "", chunk: n.chunk || "" };
        }
      }
    }
    for (const g of (readerState.overview?.glossary || [])) {
      const gt = String(g.term || "").trim().toLowerCase();
      if (gt === target || gt.includes(target)) {
        return { pos: "term", inContextZh: g.zh || "", nuance: g.note || "", chunk: "" };
      }
    }
    return null;
  }

  function renderDockGlossCard(root, { phrase, mode, status, data, error }) {
    const box = root.querySelector("#reader-dock-gloss");
    if (!box) return;
    const dockEl = root.querySelector("#reader-lookup-dock");
    if (dockEl && dockEl.dataset.detent === "compact") {
      dockEl.dataset.detent = "half";
      dockEl.style.height = "";
    }
    box.style.opacity = "";
    box.hidden = false;
    if (status === "loading") {
      const loadingMsg = typeof window !== "undefined" && window.TALK_I18N?.t
        ? window.TALK_I18N.t(`正在结合本句语境速查「${phrase}」…`)
        : `正在结合本句语境速查「${phrase}」…`;
      box.innerHTML = `<div class="reader-dock-gloss-loading">${esc(loadingMsg)}</div>`;
      syncDockGeometry(root);
      return;
    }
    if (status === "error") {
      box.innerHTML = `
        <div class="reader-dock-gloss-head">
          <span class="reader-dock-gloss-err">${esc(error || "语境速查失败")}</span>
          <button type="button" class="reader-dock-deep" data-reader-action="dock-deep">深入解析 ↗</button>
        </div>
      `;
      syncDockGeometry(root);
      return;
    }
    dockState.lastGloss = data || null;
    const isSaved = bridge()?.isWordSaved?.(phrase);
    const pureEnDock = isPureEn();
    const dockGloss = pureEnDock ? pureClean(data.inContextZh) : (data.inContextZh || "");
    const dockNuance = pureEnDock ? pureClean(data.nuance) : (data.nuance || "");
    box.innerHTML = `
      <div class="reader-dock-gloss-head">
        <div class="reader-dock-gloss-main">
          <span class="reader-dock-gloss-term notranslate" translate="no" lang="en">${esc(phrase)}</span>
          ${data.pos ? `<span class="pdf-note-pos">${esc(data.pos)}</span>` : ""}
          ${dockGloss ? `<span class="reader-dock-gloss-zh">${esc(dockGloss)}</span>` : ""}
        </div>
        <div class="reader-dock-gloss-tools">
          <button type="button" class="pdf-note-save ${isSaved ? "saved" : ""}" data-reader-action="save-term" data-term="${esc(phrase)}">${isSaved ? "✓ 已收" : "+ 词册"}</button>
          <button type="button" class="reader-dock-deep" data-reader-action="dock-deep">${mode === "chunk" || phrase.includes(" ") ? "完整意群 ↗" : "完整词条 ↗"}</button>
        </div>
      </div>
      ${(dockNuance || data.chunk) ? `
        <div class="reader-dock-gloss-sub">
          ${dockNuance ? `<span class="reader-dock-gloss-nuance">${esc(dockNuance)}</span>` : ""}
          ${data.chunk ? `<span class="reader-dock-gloss-chunk notranslate" translate="no" lang="en">${esc(data.chunk)}</span>` : ""}
        </div>
      ` : ""}
    `;
    if (isEnUi()) window.TALK_I18N.apply(box);
    syncDockGeometry(root);
  }

  async function runDockQuickGloss(root, mode) {
    const phrase = dockState.phrase;
    const sentence = dockState.sentence || phrase;
    if (!phrase) return;
    dockState.glossMode = mode;
    const cacheKey = `${isPureEn() ? "p" : isEnUi() ? "e" : "z"}|${mode}|${phrase.toLowerCase()}|${sentence.slice(0, 120)}`;
    if (quickGlossCache.has(cacheKey)) {
      renderDockGlossCard(root, { phrase, mode, status: "done", data: quickGlossCache.get(cacheKey) });
      return;
    }
    const b = bridge();
    if (!b?.hasModelConfig?.()) {
      const localHit = findLocalContextualGloss(phrase);
      if (localHit) {
        quickGlossCache.set(cacheKey, localHit);
        renderDockGlossCard(root, { phrase, mode, status: "done", data: localHit });
      } else {
        renderDockGlossCard(root, { phrase, mode, status: "error", error: "尚未配置模型 API，可点右侧打开内置词库" });
      }
      return;
    }
    dockState.glossAbort?.abort();
    const ac = new AbortController();
    dockState.glossAbort = ac;
    const seq = ++dockState.glossSeq;
    renderDockGlossCard(root, { phrase, mode, status: "loading" });
    try {
      const data = await b.callModelJSON(
        window.TALK_PROMPTS.docQuickGloss + readerLangDirective("docQuickGloss"),
        { task: "docQuickGloss", mode, term: phrase, sentence },
        { signal: ac.signal, maxTokens: 360 }
      );
      if (seq !== dockState.glossSeq) return;
      quickGlossCache.set(cacheKey, data);
      renderDockGlossCard(root, { phrase, mode, status: "done", data });
    } catch (err) {
      if (err?.name === "AbortError" || seq !== dockState.glossSeq) return;
      const raw = String(err?.message || "");
      const friendly = /HTTP\s*\d{3}/.test(raw)
        ? "语境速查暂时失败，可点「深入解析」查看完整词条。"
        : (raw || "速查请求失败");
      renderDockGlossCard(root, { phrase, mode, status: "error", error: friendly });
    }
  }

  function syncDockGeometry(root) {
    const dock = root?.querySelector("#reader-lookup-dock");
    if (!dock || dock.hidden) return;
    const rect = root.getBoundingClientRect();
    const hasTransform = typeof getComputedStyle === "function" && getComputedStyle(root).transform !== "none";
    dock.style.left = hasTransform ? "0px" : `${Math.max(0, Math.round(rect.left))}px`;
    dock.style.width = `${Math.round(rect.width)}px`;
  }

  function updateLookupDock(root, { phrase, sentence, anchorEl } = {}) {
    const dock = root.querySelector("#reader-lookup-dock");
    const label = root.querySelector("#reader-dock-phrase");
    if (!dock || !label || !phrase) return;
    dockState.phrase = phrase;
    dockState.sentence = sentence || phrase;
    dockState.lastGloss = null;
    label.textContent = phrase;
    const gloss = root.querySelector("#reader-dock-gloss");
    if (gloss) { gloss.hidden = true; gloss.style.opacity = ""; gloss.replaceChildren(); }
    dock.dataset.detent = "compact";
    dock.style.height = "";
    dock.hidden = false;
    syncDockGeometry(root);

    if (anchorEl && typeof anchorEl.getBoundingClientRect === "function") {
      const rect = anchorEl.getBoundingClientRect();
      const safeBottom = window.innerHeight - 78;
      if (rect.bottom > safeBottom) {
        const delta = rect.bottom - (window.innerHeight - 104);
        const scrollHost = getReaderScrollHost(root);
        if (typeof scrollHost?.scrollBy === "function") {
          scrollHost.scrollBy({ top: delta, behavior: "smooth" });
        }
      }
    }
  }

  let lastHapticAt = 0;
  // A short tick whenever the selection grows or shrinks by a word.
  function hapticTick(ms = 8) {
    const now = Date.now();
    if (now - lastHapticAt < 35) return;
    lastHapticAt = now;
    try {
      if (window.TalkHaptics?.tick) window.TalkHaptics.tick(ms);
      else navigator.vibrate?.(ms);
    } catch (_) { /* ignore */ }
  }

  function applyWordRangeSelection(root) {
    clearPickedWords(root);
    if (!dockState.paraEl || dockState.startIdx < 0) return;
    const words = [...dockState.paraEl.querySelectorAll(".pdf-w")];
    const picked = [];
    let anchor = null;
    for (const w of words) {
      const idx = Number(w.dataset.wi);
      if (idx >= dockState.startIdx && idx <= dockState.endIdx) {
        w.classList.add("is-picked");
        picked.push(w.textContent.trim());
        anchor = w;
      }
    }
    const phrase = picked.join(" ").trim();
    if (!phrase) return;
    // In Reading Mode, selecting words only previews the highlight stroke — never opens lookup dock.
    if (readerState.readingMode) return;
    const sentence = extractSentenceForWord(dockState.paraEl, phrase, anchor);
    updateLookupDock(root, { phrase, sentence, anchorEl: anchor });
    const markBtn = root.querySelector(".reader-dock-mark");
    if (markBtn) {
      const range = markRangeFromDock();
      markBtn.textContent = range && overlappingMarks(range).length ? "批注" : "划线";
    }
  }

  function bindReaderDom(root) {
    const ta = root.querySelector("#reader-textarea");
    const stat = root.querySelector("#reader-word-stat");
    if (ta && stat && ta.dataset.bound !== "1") {
      ta.dataset.bound = "1";
      ta.addEventListener("input", () => {
        stat.textContent = `${window.TALK_DOC_PARSER.countWords(ta.value)} 词`;
      });
    }

    const wbSelect = root.querySelector("#reader-wb-book-select");
    if (wbSelect && wbSelect.dataset.bound !== "1") {
      wbSelect.dataset.bound = "1";
      wbSelect.addEventListener("change", () => {
        readerState.wbBookId = wbSelect.value || "";
        readerState.wbSelected.clear();
        const b = window.TALK_WORDBOOKS?.getBook(readerState.wbBookId);
        if (b) b.items.slice(0, 8).forEach((it) => readerState.wbSelected.add(it.term));
        renderIntoScreen();
      });
    }

    const fileInput = root.querySelector("#reader-file-input");
    if (fileInput && fileInput.dataset.bound !== "1") {
      fileInput.dataset.bound = "1";
      fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
          const level = bridge()?.getSentenceLevel?.() || "cet6";
          const doc = await window.TALK_DOC_PARSER.parseFile(file, { level });
          await runDocPipeline(doc);
        } catch (err) {
          bridge()?.toast?.(err?.message || "文件读取失败");
        }
      });
    }

    // Cross-highlighting between English term & right-column sidenote
    const setLinked = (ref) => {
      root.querySelectorAll(".linked").forEach((el) => el.classList.remove("linked"));
      if (!ref) return;
      root.querySelectorAll(`[data-note-ref="${ref}"]`).forEach((el) => el.classList.add("linked"));
    };
    root.querySelectorAll("[data-note-ref]").forEach((el) => {
      el.addEventListener("mouseenter", () => { if (!readerState.readingMode) setLinked(el.dataset.noteRef); });
      el.addEventListener("mouseleave", () => { if (!readerState.readingMode) setLinked(null); });
      el.addEventListener("click", () => {
        if (readerState.readingMode) return;
        const already = el.classList.contains("linked");
        setLinked(already ? null : el.dataset.noteRef);
      });
    });

    if (root.dataset.readerClickBound === "1") return;
    root.dataset.readerClickBound = "1";

    /* --- 1. Long-press (220ms) + Slide-to-Select across .pdf-en-prose .pdf-w --- */
    let swipeTimer = 0;
    let swiping = false;
    let swipeAnchorEl = null;
    let swipeParaEl = null;
    let swipeAnchorIdx = -1;
    let swipeStartX = 0;
    let swipeStartY = 0;
    let lastSwipeEndAt = 0;

    function cancelSwipeTimer() {
      if (swipeTimer) {
        window.clearTimeout(swipeTimer);
        swipeTimer = 0;
      }
    }

    function updateSwipeAtPoint(clientX, clientY) {
      if (!swiping || !swipeParaEl) return;
      const el = document.elementFromPoint(clientX, clientY);
      const wordEl = el?.closest?.(".pdf-en-prose .pdf-w");
      if (!wordEl || wordEl.closest("p") !== swipeParaEl) return;
      const wi = Number(wordEl.dataset.wi);
      if (!Number.isFinite(wi)) return;
      const nextStart = Math.min(swipeAnchorIdx, wi);
      const nextEnd = Math.max(swipeAnchorIdx, wi);
      if (nextStart !== dockState.startIdx || nextEnd !== dockState.endIdx) {
        const grew = nextEnd - nextStart !== dockState.endIdx - dockState.startIdx;
        dockState.paraEl = swipeParaEl;
        dockState.startIdx = nextStart;
        dockState.endIdx = nextEnd;
        applyWordRangeSelection(root);
        if (grew) hapticTick();
      }
    }

    function finishSwipe() {
      cancelSwipeTimer();
      if (!swiping) return;
      swiping = false;
      lastSwipeEndAt = Date.now();
      root.classList.remove("is-swipe-selecting");
      swipeAnchorEl = null;
      swipeParaEl = null;
      swipeAnchorIdx = -1;
      if (readerState.readingMode) {
        commitReadingModeRange(root);
        return;
      }
      // Leave the lookup dock open without auto-translating so the reader can freely
      // choose Highlight, Lookup, Chunk, or Sentence without unwanted model calls.
    }

    root.addEventListener("touchstart", (e) => {
      if (root.dataset.page !== "reader" || e.touches.length !== 1) return;
      const wordEl = e.target.closest(".pdf-en-prose .pdf-w");
      if (!wordEl) return;
      const paraEl = wordEl.closest("p");
      const wi = Number(wordEl.dataset.wi);
      if (!paraEl || !Number.isFinite(wi)) return;
      const t = e.touches[0];
      swipeStartX = t.clientX;
      swipeStartY = t.clientY;
      swipeAnchorEl = wordEl;
      swipeParaEl = paraEl;
      swipeAnchorIdx = wi;
      cancelSwipeTimer();
      swipeTimer = window.setTimeout(() => {
        swiping = true;
        root.classList.add("is-swipe-selecting");
        try { navigator.vibrate?.(12); } catch (_) { /* ignore */ }
        dockState.paraEl = swipeParaEl;
        dockState.startIdx = swipeAnchorIdx;
        dockState.endIdx = swipeAnchorIdx;
        applyWordRangeSelection(root);
      }, 220);
    }, { passive: true });

    root.addEventListener("touchmove", (e) => {
      if (root.dataset.page !== "reader" || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (!swiping) {
        if (swipeTimer && (Math.hypot(t.clientX - swipeStartX, t.clientY - swipeStartY) > 10)) {
          cancelSwipeTimer();
        }
        return;
      }
      e.preventDefault();
      updateSwipeAtPoint(t.clientX, t.clientY);
    }, { passive: false });

    root.addEventListener("touchend", finishSwipe, { passive: true });
    root.addEventListener("touchcancel", () => {
      cancelSwipeTimer();
      swiping = false;
      root.classList.remove("is-swipe-selecting");
    }, { passive: true });

    root.addEventListener("contextmenu", (e) => {
      if (swiping || Date.now() - lastSwipeEndAt < 450) {
        if (e.target.closest(".pdf-en-prose")) e.preventDefault();
      }
    });

    /* --- 2. Pull-Up Handoff to Native .word-layer Drawer (#reader-lookup-dock) --- */
    const PULL_THRESHOLD = 68;
    let draggingDock = false;
    let dragStartY = 0;
    let dragStartH = 0;
    let pullArmed = false;
    let lastHandleTap = 0;

    function handoffDockToLayer(dock) {
      const phrase = dockState.phrase;
      const gloss = dockState.lastGloss;
      if (!phrase) {
        hideLookupDock(root);
        return;
      }
      const isChunk = phrase.includes(" ");
      dock.classList.remove("is-dragging", "is-pull-armed");
      dock.classList.add("is-handoff");
      const glossEl = root.querySelector("#reader-dock-gloss");
      if (glossEl) glossEl.style.opacity = "0";
      window.setTimeout(() => hideLookupDock(root), 180);
      if (isChunk) {
        bridge()?.openChunk?.(phrase);
      } else {
        const ctx = gloss && (gloss.inContextZh || gloss.nuance)
          ? { meaningZh: gloss.inContextZh || "", why: gloss.nuance || "" }
          : null;
        bridge()?.openWord?.(phrase, { relation: "精读选词", origin: "精读本", ...(ctx ? { context: ctx } : {}) });
      }
    }

    root.addEventListener("pointerdown", (e) => {
      if (root.dataset.page !== "reader") return;
      const handle = e.target.closest("#reader-dock-handle");
      if (!handle) return;
      const dock = root.querySelector("#reader-lookup-dock");
      if (!dock || dock.hidden) return;
      const now = Date.now();
      if (now - lastHandleTap < 300) {
        lastHandleTap = 0;
        handoffDockToLayer(dock);
        return;
      }
      lastHandleTap = now;
      draggingDock = true;
      pullArmed = false;
      dragStartY = e.clientY;
      dragStartH = dock.getBoundingClientRect().height;
      dock.classList.add("is-dragging");
      const hint = root.querySelector("#reader-dock-pull-hint");
      if (hint) hint.textContent = dockState.phrase?.includes(" ") ? "↑ 松手拉起完整意群" : "↑ 松手拉起完整词条";
      try { handle.setPointerCapture?.(e.pointerId); } catch (_) { /* ignore */ }
      e.preventDefault();
    });

    root.addEventListener("pointermove", (e) => {
      if (!draggingDock) return;
      const dock = root.querySelector("#reader-lookup-dock");
      if (!dock) return;
      const glossEl = root.querySelector("#reader-dock-gloss");
      const dy = e.clientY - dragStartY;
      if (dy < 0) {
        // Elastic upward stretch + smoothly fade out the brief gloss as user approaches threshold
        const pull = Math.min(130, -dy);
        const progress = Math.min(1, pull / PULL_THRESHOLD);
        const elastic = Math.round(pull * 0.62);
        dock.style.height = `${Math.round(dragStartH + elastic)}px`;
        dock.style.transform = "";
        if (glossEl && !glossEl.hidden) {
          glossEl.style.opacity = String(Math.max(0.08, 1 - progress * 0.92).toFixed(2));
        }
        const nowArmed = pull >= PULL_THRESHOLD;
        if (nowArmed !== pullArmed) {
          pullArmed = nowArmed;
          dock.classList.toggle("is-pull-armed", pullArmed);
          if (pullArmed) {
            try {
              if (window.TalkHaptics?.tick) window.TalkHaptics.tick(14);
              else navigator.vibrate?.(14);
            } catch (_) { /* ignore */ }
          }
        }
      } else {
        // Downward drag to dismiss
        if (pullArmed) {
          pullArmed = false;
          dock.classList.remove("is-pull-armed");
        }
        dock.style.height = "";
        dock.style.transform = `translateY(${Math.min(120, Math.round(dy * 0.85))}px)`;
        if (glossEl && !glossEl.hidden) glossEl.style.opacity = "";
      }
      e.preventDefault();
    });

    const endDockDrag = (e) => {
      if (!draggingDock) return;
      draggingDock = false;
      const dock = root.querySelector("#reader-lookup-dock");
      if (!dock) return;
      const glossEl = root.querySelector("#reader-dock-gloss");
      const dy = (e?.clientY ?? dragStartY) - dragStartY;
      if (pullArmed || dy <= -PULL_THRESHOLD) {
        pullArmed = false;
        handoffDockToLayer(dock);
        return;
      }
      dock.classList.remove("is-dragging", "is-pull-armed");
      dock.style.height = "";
      dock.style.transform = "";
      if (glossEl) glossEl.style.opacity = "";
      if (dy > 64) {
        hideLookupDock(root);
      }
    };
    root.addEventListener("pointerup", endDockDrag);
    root.addEventListener("pointercancel", endDockDrag);
    let printingLock = false;
    root.addEventListener("click", async (e) => {
      if (root.dataset.page !== "reader") return;
      const target = e.target.closest("[data-reader-action]");
      if (!target) {
        if (!e.target.closest(".reader-typo-panel")) closeTypoPanel(root);
        if (!e.target.closest(".reader-mark-pop, .reader-marks-sheet")) closeMarkEditor(root);
        if (e.target.id === "reader-export-modal") {
          readerState.modalOpen = false;
          renderIntoScreen();
          return;
        }
        const wordEl = e.target.closest(".pdf-en-prose .pdf-w");
        if (wordEl) {
          if (Date.now() - lastSwipeEndAt < 380) return;
          const paraEl = wordEl.closest("p");
          const wi = Number(wordEl.dataset.wi);
          if (paraEl && Number.isFinite(wi)) {
            if (readerState.readingMode) {
              if (wordEl.dataset.mark) {
                openMarkEditor(root, wordEl.dataset.mark);
              } else {
                dockState.paraEl = paraEl;
                dockState.startIdx = wi;
                dockState.endIdx = wi;
                commitReadingModeRange(root);
              }
              return;
            }
            dockState.paraEl = paraEl;
            dockState.startIdx = wi;
            dockState.endIdx = wi;
            applyWordRangeSelection(root);
          }
          return;
        }
        if (Date.now() - lastSwipeEndAt < 380 && e.target.closest(".pdf-en-prose")) return;
        if (!e.target.closest("#reader-lookup-dock")) {
          hideLookupDock(root);
        }
        return;
      }
      const act = target.dataset.readerAction;
      if (act === "wb-open-sheet") {
        bridge()?.openWordbooksSheet?.();
      } else if (act === "wb-open-modal") {
        const wb = window.TALK_WORDBOOKS;
        const nonEmpty = wb ? wb.listBooks().filter((b) => b.items.length > 0) : [];
        if (!nonEmpty.length) {
          bridge()?.openWordbooksSheet?.();
          return;
        }
        const active = nonEmpty.find((b) => b.id === readerState.wbBookId) || nonEmpty[0];
        readerState.wbBookId = active.id;
        if (!readerState.wbSelected.size) {
          active.items.slice(0, 8).forEach((it) => readerState.wbSelected.add(it.term));
        }
        readerState.wbSheetOpen = true;
        renderIntoScreen();
      } else if (act === "wb-close-modal") {
        if (e.target !== target && target.classList.contains("reader-wb-backdrop")) return;
        readerState.wbSheetOpen = false;
        renderIntoScreen();
      } else if (act === "wb-toggle-word") {
        const term = target.dataset.term || "";
        if (!term) return;
        if (readerState.wbSelected.has(term)) {
          readerState.wbSelected.delete(term);
        } else {
          if (readerState.wbSelected.size >= 20) {
            bridge()?.toast?.("单篇文章最多选 20 个词，保证自然流畅");
            return;
          }
          readerState.wbSelected.add(term);
        }
        renderIntoScreen();
      } else if (act === "wb-pick-random") {
        const count = Math.min(20, Number(target.dataset.count) || 8);
        const book = window.TALK_WORDBOOKS?.getBook(readerState.wbBookId);
        if (!book) return;
        const pool = [...book.items.map((it) => it.term)];
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        readerState.wbSelected = new Set(pool.slice(0, count));
        renderIntoScreen();
      } else if (act === "wb-pick-uncached") {
        const book = window.TALK_WORDBOOKS?.getBook(readerState.wbBookId);
        if (!book) return;
        const uncached = book.items.map((it) => it.term).filter((t) => !bridge()?.isWordCached?.(t));
        if (!uncached.length) {
          bridge()?.toast?.("这本词册里的词都已查过缓存了");
          return;
        }
        readerState.wbSelected = new Set(uncached.slice(0, 12));
        renderIntoScreen();
      } else if (act === "wb-pick-clear") {
        readerState.wbSelected.clear();
        renderIntoScreen();
      } else if (act === "wb-cycle-level") {
        const cur = readerState.wbLevel || bridge()?.getSentenceLevel?.() || "cet6";
        const idx = WB_LEVELS.findIndex(([id]) => id === cur);
        readerState.wbLevel = WB_LEVELS[(idx + 1 + WB_LEVELS.length) % WB_LEVELS.length][0];
        renderIntoScreen();
      } else if (act === "wb-cycle-length") {
        const idx = WB_LENGTHS.findIndex(([id]) => id === readerState.wbLength);
        readerState.wbLength = WB_LENGTHS[(idx + 1 + WB_LENGTHS.length) % WB_LENGTHS.length][0];
        renderIntoScreen();
      } else if (act === "wb-toggle-smart") {
        readerState.wbSmartFilter = !readerState.wbSmartFilter;
        renderIntoScreen();
      } else if (act === "wb-generate-reader") {
        if (readerState.wbGenerating) return;
        const words = [...readerState.wbSelected];
        if (!words.length) {
          bridge()?.toast?.("先勾选几个想练的词，或点「随机 8 词」");
          return;
        }
        if (!bridge()?.hasModelConfig?.()) {
          bridge()?.toast?.("请先在右上角设置中配置模型 API");
          return;
        }
        readerState.wbSheetOpen = false;
        readerState.wbGenerating = true;
        renderIntoScreen();
        bridge()?.toast?.(`正在用 ${words.length} 个词生成英文文章并进入精读…`);
        try {
          const res = await bridge().callWordbookAi("article", {
            words,
            level: readerState.wbLevel || "cet6",
            length: readerState.wbLength || "medium",
            smartFilter: Boolean(readerState.wbSmartFilter)
          });
          const title = String(res?.title || "Vocabulary Intensive Reading").trim();
          const body = String(res?.article || "").trim();
          if (!body) throw new Error("模型没有返回有效正文");
          const skipped = Array.isArray(res?.skippedWords) ? res.skippedWords.filter(Boolean) : [];
          if (skipped.length) {
            bridge()?.toast?.(`已自然织入 ${(res?.usedWords || []).length || (words.length - skipped.length)} 词；离群词留待下篇：${skipped.join(", ")}`);
          }
          const md = `# ${title}\n\n${body}`;
          const doc = window.TALK_DOC_PARSER.parseText(md, { level: readerState.wbLevel || "cet6" });
          readerState.wbGenerating = false;
          renderLandingScreen();
          await runDocPipeline(doc);
        } catch (err) {
          readerState.wbGenerating = false;
          renderIntoScreen();
          bridge()?.toast?.(err?.message || "生成文章失败，请重试");
        }
      } else if (act === "rss-open-modal") {
        readerState.rssSheetOpen = true;
        renderIntoScreen();
      } else if (act === "rss-close-modal") {
        if (e.target !== target && target.classList.contains("reader-wb-backdrop")) return;
        readerState.rssSheetOpen = false;
        renderIntoScreen();
      } else if (act === "rss-filter-feed") {
        readerState.rssFeedFilter = target.dataset.feedId || "all";
        renderIntoScreen();
      } else if (act === "rss-refresh-all") {
        if (readerState.rssRefreshing) return;
        readerState.rssRefreshing = true;
        renderIntoScreen();
        try {
          const res = await bridge()?.refreshAllRss?.();
          if (res) {
            bridge()?.toast?.(res.fail ? `刷新完成：${res.ok} 成功，${res.fail} 失败` : `已刷新全部 ${res.ok} 个订阅源`);
          }
        } finally {
          readerState.rssRefreshing = false;
          renderIntoScreen();
        }
      } else if (act === "rss-read-article") {
        const feedId = target.dataset.feedId || "";
        const articleId = target.dataset.articleId || "";
        const all = bridge()?.getAllRssArticles?.({ feedId: feedId || "all" }) || [];
        const art = all.find((item) => item.id === articleId && (!feedId || item.feedId === feedId)) || all[0];
        if (!art) {
          bridge()?.toast?.("未找到该篇文章，请刷新订阅重试");
          return;
        }
        await openRssArticle(art);
      } else if (act === "load-sample") {
        await loadBuiltinSample();
      } else if (act === "start-read") {
        const field = root.querySelector("#reader-textarea");
        const raw = field ? field.value.trim() : "";
        if (!raw) {
          bridge()?.toast?.("先粘贴英文文章，或点「载入外刊示例」");
          return;
        }
        try {
          const level = bridge()?.getSentenceLevel?.() || "cet6";
          const doc = window.TALK_DOC_PARSER.parseText(raw, { level });
          await runDocPipeline(doc);
        } catch (err) {
          bridge()?.toast?.(err?.message || "解析失败");
        }
      } else if (act === "open-recent") {
        await openRecentDoc(target.dataset.docHash);
      } else if (act === "delete-recent") {
        const hash = target.dataset.docHash;
        await dbDeleteDoc(hash);
        if (readerState.doc?.docHash === hash) {
          readerState.doc = null;
          readerState.overview = null;
          readerState.blockResults.clear();
        }
        setRecentDocs(await dbListDocs());
        renderIntoScreen();
        bridge()?.toast?.("已删除该篇精读缓存");
      } else if (act === "clear-recent") {
        await dbClearDocs();
        readerState.doc = null;
        readerState.overview = null;
        readerState.blockResults.clear();
        setRecentDocs([]);
        renderIntoScreen();
        bridge()?.toast?.("已清空本地精读库");
      } else if (act === "back-input") {
        closeReaderDoc();
      } else if (act === "toggle-simplify-input") {
        readerState.simplifyOnInput = !readerState.simplifyOnInput;
        renderIntoScreen();
      } else if (act === "toggle-show-simplified") {
        readerState.showSimplified = !readerState.showSimplified;
        renderIntoScreen();
      } else if (act === "toggle-focus-en") {
        readerState.focusEn = !readerState.focusEn;
        renderIntoScreen();
      } else if (act === "toggle-reveal" || act === "toggle-note-reveal") {
        if (readerState.focusEn) target.classList.toggle("revealed");
      } else if (act === "save-term") {
        e.stopPropagation();
        const term = target.dataset.term || "";
        const saved = bridge()?.toggleSaveWord?.(term);
        target.classList.toggle("saved", Boolean(saved));
        const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
        target.textContent = i18nT(saved ? "✓ 已收" : "+ 词册");
        target.title = i18nT(saved ? "移出词册" : "收入 talk. 词册");
        bridge()?.toast?.(saved ? `已收入词册：${term}` : `已移出词册：${term}`);
      } else if (act === "speak-section") {
        const idx = Number(target.dataset.blockIndex);
        const blk = readerState.doc?.blocks?.find((x) => x.index === idx);
        if (blk) {
          const res = readerState.blockResults.get(idx);
          const useSimp = readerState.showSimplified && isValidEnglishSimplified(res?.data?.simplifiedText);
          const speakContent = (useSimp ? res.data.simplifiedText : blk.text || "").replace(/\s+/g, " ").trim();
          if (speakContent) {
            bridge()?.speakText?.(speakContent, target);
          }
        }
      } else if (act === "jump-sheet") {
        const key = target.dataset.jumpTarget || "";
        const [kind, idx] = key.split("-");
        const sel = kind === "study" ? `[data-study-sheet="${idx}"]` : `[data-block-sheet="${idx}"]`;
        const el = root.querySelector(sel);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (act === "lookup-note-term") {
        e.stopPropagation();
        const t = (target.dataset.term || "").trim();
        if (!t) return;
        if (t.includes(" ")) bridge()?.openChunk?.(t);
        else bridge()?.openWord?.(t);
      } else if (act === "lookup-chunk") {
        e.stopPropagation();
        const c = cleanChunkForLookup(target.dataset.chunk || "");
        if (c) bridge()?.openChunk?.(c);
      } else if (act === "lookup-sentence") {
        const s = (target.dataset.sentence || "").trim();
        if (s) bridge()?.openSentence?.(s);
      } else if (act === "lookup-translate") {
        const s = (target.dataset.sentence || "").trim();
        if (s) bridge()?.openTranslator?.(s);
      } else if (act === "dock-expand-left") {
        if (dockState.paraEl && dockState.startIdx > 0 && (dockState.endIdx - dockState.startIdx) < 6) {
          dockState.startIdx -= 1;
          applyWordRangeSelection(root);
          hapticTick();
        }
      } else if (act === "dock-expand-right") {
        if (dockState.paraEl && (dockState.endIdx - dockState.startIdx) < 6) {
          const allW = dockState.paraEl.querySelectorAll(".pdf-w");
          const maxIdx = allW.length ? Number(allW[allW.length - 1].dataset.wi) : dockState.endIdx;
          if (dockState.endIdx < maxIdx) {
            dockState.endIdx += 1;
            applyWordRangeSelection(root);
            hapticTick();
          }
        }
      } else if (act === "dock-word") {
        await runDockQuickGloss(root, "word");
      } else if (act === "dock-chunk") {
        await runDockQuickGloss(root, "chunk");
      } else if (act === "dock-deep") {
        if (dockState.phrase) {
          const phrase = dockState.phrase;
          const mode = dockState.glossMode;
          hideLookupDock(root);
          if (mode === "chunk" || phrase.includes(" ")) bridge()?.openChunk?.(phrase);
          else bridge()?.openWord?.(phrase);
        }
      } else if (act === "dock-sentence") {
        if (dockState.sentence) {
          const sentence = dockState.sentence;
          hideLookupDock(root);
          bridge()?.openSentence?.(sentence);
        }
      } else if (act === "dock-close") {
        hideLookupDock(root);
      } else if (act === "typo-toggle") {
        closeMarkEditor(root);
        toggleTypoPanel(root);
      } else if (act === "typo-fs" || act === "typo-lh" || act === "typo-font" || act === "typo-width" || act === "typo-reset") {
        const val = target.dataset.val || "";
        withReadingAnchor(root, () => {
          if (act === "typo-fs") {
            readerPrefs.fs = Math.min(FS_STEPS.length - 1, Math.max(0, effectiveFsIndex() + Number(val || 0)));
          } else if (act === "typo-lh") {
            readerPrefs.lh = Math.min(LH_STEPS.length - 1, Math.max(0, Number(val) || 0));
          } else if (act === "typo-font") {
            readerPrefs.font = ["sans", "serif"].includes(val) ? val : "auto";
          } else if (act === "typo-width") {
            readerPrefs.narrow = val === "1";
          } else {
            Object.assign(readerPrefs, { fs: null, lh: null, font: "auto", narrow: false });
          }
          saveReaderPrefs();
          applyReaderPrefs(root);
        });
        renderTypoPanel(root);
      } else if (act === "marks-open") {
        renderMarksSheet(root);
      } else if (act === "marks-close") {
        root.querySelector(".reader-marks-sheet")?.remove();
      } else if (act === "marks-locate") {
        root.querySelector(".reader-marks-sheet")?.remove();
        locateMark(root, target.dataset.markId || "");
      } else if (act === "marks-edit") {
        root.querySelector(".reader-marks-sheet")?.remove();
        openMarkEditor(root, target.dataset.markId || "");
      } else if (act === "marks-remove") {
        patchMark(target.dataset.markId || "", { del: true });
        applyMarksDom(root);
        renderMarksSheet(root);
      } else if (act === "dock-mark") {
        const range = markRangeFromDock();
        if (!range) return;
        const hits = overlappingMarks(range);
        const mark = hits[0] || upsertMark(range, readerState.lastMarkColor || 0);
        if (!mark) return;
        applyMarksDom(root);
        openMarkEditor(root, mark.id);
      } else if (act === "mark-color") {
        const pop = target.closest(".reader-mark-pop");
        const id = pop?.dataset.markId || "";
        const c = Math.min(2, Math.max(0, Number(target.dataset.val) || 0));
        readerState.lastMarkColor = c;
        if (patchMark(id, { c })) {
          pop.querySelectorAll(".reader-mark-dot").forEach((d) => {
            const on = Number(d.dataset.val) === c;
            d.classList.toggle("active", on);
            d.setAttribute("aria-pressed", String(on));
          });
          pop.querySelector(".reader-mark-quote").className = `reader-mark-quote mc-${c}`;
          applyMarksDom(root);
        }
      } else if (act === "mark-delete") {
        const id = target.closest(".reader-mark-pop")?.dataset.markId || "";
        patchMark(id, { del: true });
        closeMarkEditor(root);
        applyMarksDom(root);
        bridge()?.toast?.("已删除划线");
      } else if (act === "mark-done") {
        closeMarkEditor(root);
      } else if (act === "toggle-reading-mode") {
        withReadingAnchor(root, () => {
          readerState.readingMode = !readerState.readingMode;
          closeTypoPanel(root);
          closeMarkEditor(root);
          applyReadingModeDom(root);
          if (!readerState.readingMode) refreshMarkDigestDom(root);
        });
      } else if (act === "finish-reading-mode") {
        readerState.readingMode = false;
        closeTypoPanel(root);
        closeMarkEditor(root);
        applyReadingModeDom(root);
        refreshMarkDigestDom(root);
        updateReadProgress(root);
        const digest = root.querySelector("#reader-mark-digest");
        if (digest) {
          window.requestAnimationFrame(() => {
            digest.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        } else {
          bridge()?.toast?.("已完成阅读，已恢复完整精读视图");
        }
      } else if (act === "explain-marks") {
        void runMarksExplain(root);
      } else if (act === "digest-locate") {
        locateMark(root, target.dataset.markId || "");
      } else if (act === "digest-term") {
        const term = String(target.dataset.term || "").trim();
        if (term) {
          if (term.includes(" ")) bridge()?.openChunk?.(term);
          else bridge()?.openWord?.(term, { relation: "划线精解", origin: "精读本" });
        }
      } else if (act === "open-modal") {
        readerState.modalOpen = true;
        renderIntoScreen();
      } else if (act === "close-modal") {
        readerState.modalOpen = false;
        renderIntoScreen();
      } else if (act === "toggle-opt") {
        const opt = target.dataset.opt;
        if (opt in readerState.opts) {
          readerState.opts[opt] = !readerState.opts[opt];
          renderIntoScreen();
        }
      } else if (act === "rerun-doc") {
        readerState.modalOpen = false;
        if (readerState.doc) await runDocPipeline(readerState.doc, { force: true });
      } else if (act === "do-print") {
        if (printingLock) return;
        printingLock = true;
        readerState.modalOpen = false;
        renderIntoScreen();
        const prevTitle = document.title;
        const rawDocTitle = (readerState.doc?.title || readerState.overview?.titleZh || (isEnUi() ? "Article" : "长文")).trim();
        const cleanedTitle = rawDocTitle.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
        const safePdfTitle = cleanedTitle.length <= 120
          ? cleanedTitle
          : cleanedTitle.slice(0, 120).replace(/\s+\S*$/, "").trim() || cleanedTitle.slice(0, 120);
        const pdfSuffix = isEnUi() ? "-Reader" : "-精读";
        document.title = `${safePdfTitle}${pdfSuffix}`;
        const restoreTitle = () => {
          if (document.title === `${safePdfTitle}${pdfSuffix}`) document.title = prevTitle;
        };
        window.addEventListener("afterprint", restoreTitle, { once: true });
        window.setTimeout(() => {
          try { if (!window.TALK_NATIVE_PRINT?.(safePdfTitle)) window.print(); } finally {
            window.setTimeout(() => {
              printingLock = false;
              restoreTitle();
            }, 2500);
          }
        }, 120);
      } else if (act === "retry-overview") {
        if (readerState.doc) await runDocPipeline(readerState.doc, { force: false });
      } else if (act === "retry-block") {
        const idx = Number(target.dataset.blockIndex);
        const blk = readerState.doc?.blocks?.find((x) => x.index === idx);
        if (blk) {
          const level = bridge()?.getSentenceLevel?.() || "cet6";
          readerState.blockResults.set(idx, { status: "loading" });
          renderIntoScreen();
          const ac = new AbortController();
          await processSingleBlock(readerState.doc, blk, level, readerState.runSeq, ac.signal);
        }
      } else if (act === "toggle-cloze") {
        const open = target.dataset.open === "1";
        target.dataset.open = open ? "0" : "1";
        target.textContent = open ? "________" : target.dataset.answer;
        const btn = target.closest(".pdf-cloze-item")?.querySelector('[data-reader-action="toggle-cloze-btn"]');
        if (btn) {
          const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
          btn.textContent = i18nT(open ? "核对答案" : "隐藏答案");
        }
      } else if (act === "toggle-cloze-btn") {
        const item = target.closest(".pdf-cloze-item");
        const slot = item?.querySelector(".pdf-cloze-blank");
        if (slot) {
          const open = slot.dataset.open === "1";
          slot.dataset.open = open ? "0" : "1";
          slot.textContent = open ? "________" : slot.dataset.answer;
          const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
        target.textContent = i18nT(open ? "核对答案" : "隐藏答案");
        }
      }
    });

    root.addEventListener("mouseup", (e) => {
      if (!e.target.closest(".pdf-en-prose")) return;
      const sel = window.getSelection?.();
      const text = sel ? sel.toString().replace(/\s+/g, " ").trim() : "";
      if (!text || text.length < 2 || !/[A-Za-z]/.test(text)) return;
      const paraEl = e.target.closest(".pdf-en-prose p");
      if (!paraEl) return;
      const sentence = extractSentenceForWord(paraEl, text);
      let sIdx = -1;
      let eIdx = -1;
      try {
        const range = sel.rangeCount ? sel.getRangeAt(0) : null;
        if (range) {
          for (const w of paraEl.querySelectorAll(".pdf-w")) {
            if (range.intersectsNode(w)) {
              const wi = Number(w.dataset.wi);
              if (Number.isFinite(wi)) {
                if (sIdx < 0 || wi < sIdx) sIdx = wi;
                if (wi > eIdx) eIdx = wi;
              }
            }
          }
        }
      } catch (_) {}
      dockState.paraEl = paraEl;
      dockState.startIdx = sIdx;
      dockState.endIdx = eIdx;
      if (readerState.readingMode) {
        if (sIdx >= 0 && eIdx >= sIdx) {
          lastSwipeEndAt = Date.now();
          try { sel?.removeAllRanges?.(); } catch (_) {}
          commitReadingModeRange(root);
        }
        return;
      }
      lastSwipeEndAt = Date.now();
      if (sIdx >= 0 && eIdx >= sIdx) {
        applyWordRangeSelection(root);
      } else {
        updateLookupDock(root, { phrase: text.slice(0, 80), sentence });
      }
    });

    const onResize = () => syncDockGeometry(root);
    window.addEventListener("resize", onResize);
    root._cleanupResize = () => {
      window.removeEventListener("resize", onResize);
      root._cleanupResize = null;
    };
  }

  function activeDocRoot() {
    return document.querySelector("#workspace-root .reader-workspace") || document.getElementById("screen");
  }

  function isLookupDockOpen() {
    const dock = document.querySelector("#workspace-root #reader-lookup-dock, #screen #reader-lookup-dock");
    return Boolean(dock && !dock.hidden);
  }

  function hasOpenReaderModal() {
    const docRoot = activeDocRoot();
    const hasSubOverlay = Boolean(
      docRoot?.querySelector?.(".reader-mark-pop, .reader-marks-sheet, .reader-typo-panel")
    );
    return Boolean(readerState.modalOpen || readerState.wbSheetOpen || readerState.rssSheetOpen || hasSubOverlay || isLookupDockOpen());
  }

  function closeAllReaderModals() {
    let changed = false;
    if (readerState.modalOpen) { readerState.modalOpen = false; changed = true; }
    if (readerState.wbSheetOpen) { readerState.wbSheetOpen = false; changed = true; }
    if (readerState.rssSheetOpen) { readerState.rssSheetOpen = false; changed = true; }
    const docRoot = activeDocRoot();
    if (docRoot) {
      closeMarkEditor(docRoot);
      docRoot.querySelector(".reader-marks-sheet")?.remove();
      closeTypoPanel(docRoot);
      if (isLookupDockOpen()) hideLookupDock(docRoot);
    }
    syncReaderDocChrome();
    if (changed) renderIntoScreen();
  }

  function unwindReaderBack() {
    if (readerState.modalOpen) {
      readerState.modalOpen = false;
      renderIntoScreen();
      return true;
    }
    if (readerState.wbSheetOpen) {
      readerState.wbSheetOpen = false;
      renderIntoScreen();
      return true;
    }
    if (readerState.rssSheetOpen) {
      readerState.rssSheetOpen = false;
      renderIntoScreen();
      return true;
    }
    const docRoot = activeDocRoot();
    if (docRoot?.querySelector?.(".reader-mark-pop")) {
      closeMarkEditor(docRoot);
      return true;
    }
    if (docRoot?.querySelector?.(".reader-marks-sheet")) {
      docRoot.querySelector(".reader-marks-sheet")?.remove();
      return true;
    }
    if (closeTypoPanel(docRoot)) {
      return true;
    }
    if (isLookupDockOpen()) {
      if (docRoot) hideLookupDock(docRoot);
      return true;
    }
    if (readerState.view === "doc") {
      closeReaderDoc();
      return true;
    }
    return false;
  }

  /* ---------- Public Hooks for app.js ---------- */
  window.TALK_READER = {
    getDocCount: () => (Array.isArray(readerState.recentDocs) ? readerState.recentDocs.length : 0),
    refreshDocCount: async () => setRecentDocs(await dbListDocs()).length,
    isDocOpen: () => readerState.view === "doc",
    hasOpenModal: () => hasOpenReaderModal(),
    closeAllModals: () => closeAllReaderModals(),
    unwindBack: () => unwindReaderBack(),
    closeDoc: (opts = {}) => closeReaderDoc(opts),
    selectWordbook: (bookId) => {
      closeReaderDoc({ immediate: true });
      readerState.doc = null;
      readerState.overview = null;
      readerState.wbBookId = bookId || "";
      readerState.wbSelected.clear();
      const b = window.TALK_WORDBOOKS?.getBook(readerState.wbBookId);
      if (b) b.items.slice(0, 8).forEach((it) => readerState.wbSelected.add(it.term));
      readerState.wbSheetOpen = true;
      renderLandingScreen();
    },
    openArticle: (article) => openRssArticle(article),
    refreshRss: () => {
      if (readerState.view === "input") {
        renderLandingScreen();
      }
    },
    pageHtml() {
      return renderInputPage();
    },
    onBeforeLeave() {
      if (readerState.view === "doc") {
        closeReaderDoc({ immediate: true });
      }
      const appEl = document.getElementById("app");
      appEl?.classList.remove("is-reader-doc", "has-reader-modal");
    },
    async onMount(screen, { keptAlive = false } = {}) {
      syncReaderDocChrome();
      if (keptAlive && screen?.dataset?.page === "reader") {
        const wbSlot = screen.querySelector("#reader-wb-slot");
        if (wbSlot) {
          wbSlot.innerHTML = renderWordbookGeneratorHtml();
          if (isEnUi()) window.TALK_I18N.apply(wbSlot);
        }
        const rssSlot = screen.querySelector("#reader-rss-slot");
        if (rssSlot) {
          rssSlot.innerHTML = renderRssReaderBarHtml();
          if (isEnUi()) window.TALK_I18N.apply(rssSlot);
        }
      }
      bindReaderDom(screen);
      const prevSig = readerState.recentDocs
        .map((d) => `${d.docHash}:${d.updatedAt || 0}:${d.wordCount || 0}:${d.overview?.titleZh || d.title || ""}`)
        .join("|");
      const docs = await dbListDocs();
      setRecentDocs(docs);
      const nextSig = docs
        .map((d) => `${d.docHash}:${d.updatedAt || 0}:${d.wordCount || 0}:${d.overview?.titleZh || d.title || ""}`)
        .join("|");
      if (nextSig !== prevSig && screen?.dataset?.page === "reader") {
        const slot = screen.querySelector("#reader-recent-slot");
        if (slot) {
          slot.innerHTML = renderRecentDocsHtml();
          if (isEnUi()) window.TALK_I18N.apply(slot);
        }
      }
    },
    refreshTheme() {
      renderLandingScreen();
      if (readerState.view === "doc") renderDocWorkspace({ immediate: true });
    },
    groupMarksBySentence(doc) {
      return groupMarksBySentence(doc || readerState.doc);
    },
    async exportSyncData() {
      const docs = await dbListDocs();
      let blocks = [];
      const db = await openDb();
      if (db) {
        try { blocks = await db.getAll("blocks"); } catch (_) { blocks = [...memBlocks.values()]; }
      } else {
        blocks = [...memBlocks.values()];
      }
      return {
        docs: (Array.isArray(docs) ? docs : []).filter((d) => d && d.docHash),
        blocks: (Array.isArray(blocks) ? blocks : []).filter((b) => b && b.cacheKey && b.data)
      };
    },
    async importSyncData(payload, { mode = "merge" } = {}) {
      const docs = Array.isArray(payload?.docs) ? payload.docs : [];
      const blocks = Array.isArray(payload?.blocks) ? payload.blocks : [];
      if (mode === "overwrite") {
        await dbClearDocs();
      }
      for (const doc of docs) {
        if (doc && doc.docHash) await dbPutDoc(doc);
      }
      const db = await openDb();
      for (const blk of blocks) {
        if (!blk || !blk.cacheKey || !blk.data) continue;
        memBlocks.set(blk.cacheKey, blk);
        if (db) {
          try { await db.put("blocks", blk); } catch (_) { /* no-op */ }
        }
      }
      setRecentDocs(await dbListDocs());
      renderIntoScreen();
      return { docs: docs.length, blocks: blocks.length };
    },
    async onLangChange() {
      quickGlossCache.clear();
      renderLandingScreen();
      if (readerState.isBuiltinSample && readerState.doc) {
        const pureEn = isPureEn();
        readerState.overview = pureEn ? BUILTIN_SAMPLE_OVERVIEW_EN : BUILTIN_SAMPLE_OVERVIEW;
        const passages = readerState.doc.blocks.filter((b) => b.type === "passage");
        const sampleBlocks = pureEn ? BUILTIN_SAMPLE_BLOCKS_EN : BUILTIN_SAMPLE_BLOCKS;
        passages.forEach((p, idx) => {
          const sampleData = sampleBlocks[idx];
          if (sampleData) readerState.blockResults.set(p.index, { status: "done", data: sampleData });
        });
        renderIntoScreen({ immediate: true });
        return;
      }
      if (readerState.view === "doc" && readerState.doc) {
        const curDoc = readerState.doc;
        if (curDoc.docHash) {
          await openRecentDoc(curDoc.docHash, { fallbackDoc: curDoc });
          return;
        }
        if (bridge()?.hasModelConfig?.()) {
          await runDocPipeline(curDoc, { force: false });
          return;
        }
      }
      renderIntoScreen({ immediate: true });
    }
  };
})();
