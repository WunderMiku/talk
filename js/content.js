/* talk. — interface copy and style metadata. Keep product copy here; prompts live in prompts.js. */
window.TALK_CONTENT = {
  modules: {
    dictionary: "词典",
    translator: "翻译",
      reader: "精读"
  },
  home: {
    eyebrow: "英语 · 在语境中理解",
    titleLead: "把词，",
    titleAccent: "看透。",
    lede: "不只告诉你词义，更让你看见一个词<strong>怎么活</strong>。",
    searchKicker: "查一查",
    searchPlaceholder: "输入一个单词，或一整句话…",
    recentLabel: "最近",
    modes: {
      auto: "自动",
      word: "单词",
      chunk: "意群",
      sentence: "句子"
    },
    dailySectionKicker: "每天一个小仪式",
    dailySectionTitle: "今日一词",
    moodSectionKicker: "跟着感觉走",
    moodSectionTitle: "按心情漫游",
    footerLeft: "为好奇的人而做",
    footerRight: "随时接入模型"
  },
  settings: {
    kicker: "偏好与连接",
    title: "设置",
    tabs: [
      ["model", "模型"],
      ["reading", "阅读"],
      ["appearance", "外观"],
      ["data", "数据"]
    ]
  },
  translator: {
    kicker: "多风格翻译 · 中文 / English",
    titleLead: "一句话，",
    titleAccent: "五种说法。",
    lede: "中文翻译成英文，或把英文换一种说法。原意不变，只换语气、场合和锋芒。",
    inputPlaceholder: "输入中文或英文…",
    empty: "输入中文或英文。保留原意，换成不同语气的英文。",
    samples: [
      ["今天有点累，但我还是想出去走走。", "中文示例"],
      ["I’m not upset. I’m just tired of explaining myself.", "English 示例"]
    ],
    samplesPureEn: [
      ["I’m not upset. I’m just tired of explaining myself.", "Everyday · Nuance"],
      ["We should revisit the launch timeline before committing publicly.", "Work · Tact"]
    ],
    modes: [
      ["auto", "自动"],
      ["zh", "中 → 英"],
      ["en", "英 → 英"]
    ],
    styles: [
      { id: "minimal", name: "极简口语", emoji: "icons/style/minimal.svg", tone: "yellow", hint: "短、直接，像日常对话" },
      { id: "idiom", name: "地道习语", emoji: "icons/style/idiom.svg", tone: "sage", hint: "像母语者会脱口而出的说法" },
      { id: "formal", name: "书面正式", emoji: "icons/style/formal.svg", tone: "sky", hint: "邮件、报告、正式场合" },
      { id: "slang", name: "网络流行", emoji: "icons/style/slang.svg", tone: "coral", hint: "社交媒体、轻松俚语" },
      { id: "elegant", name: "优雅文句", emoji: "icons/style/elegant.svg", tone: "lavender", hint: "有节奏和文学感" }
    ]
  },
  chunk: {
    label: "意群",
    kicker: "意群 · 多词表达",
    backLabel: "意群解析",
    forms: {
      idiom: "习语",
      "phrasal-verb": "动词短语",
      collocation: "固定搭配",
      "chunk-skeleton": "词块骨架"
    },
    sections: {
      senses: ["整体意思", "先记整体，再拆局部"],
      keyWords: ["词眼", "点开看单词"],
      slots: ["句法槽位", "可以往里填什么"],
      variants: ["变形与替换", "换一种说法"],
      origin: ["来历", "这个说法从哪来"],
      examples: ["例句", "拿去就能用"]
    },
    emptyOrigin: "",
    copy: "复制意群",
    bookmark: "收藏意群"
  },
  reverse: {
    label: "语境寻词",
    masthead: "编辑部",
    desk: "WORD DESK",
    backLabel: "选词手记",
    overviewLabel: "编辑总述",
    candidatesLabel: "候选表达",
    paradigms: { word: "词", chunk: "意群", sentence: "句" },
    retry: "换个说法再问",
    empty: "没找到贴切的表达，换个更具体的场景再试。",
    copy: "复制手记"
  }
};
/* Per-theme voice. Missing keys fall back to the base copy above. */
window.TALK_CONTENT.themeCopy = {
  constructivist: {
    modules: {
      dictionary: "词库",
      translator: "译场",
      reader: "精读"
    },
    home: {
      eyebrow: "ЯЗЫК · 语言前线",
      titleLead: "把词，",
      titleAccent: "握紧。",
      lede: "语言不是装饰。它是武器，是旗帜，是把人聚在一起的声音。",
      manifesto: {
        ru: "СЛОВО — ЭТО ОРУЖИЕ",
        zh: "词语就是武器"
      },
      searchKicker: "输入目标",
      searchPlaceholder: "输入一个词，或一句要夺回的话…",
      recentLabel: "近线",
      modes: {
        auto: "侦测",
        word: "词",
        sentence: "句"
      },
      dailySectionKicker: "每天一次点名",
      dailySectionTitle: "今日一词",
      moodSectionKicker: "按情绪编队",
      moodSectionTitle: "按心情漫游",
      footerLeft: "语言属于每一个人",
      footerRight: "把词握在手里"
    },
    translator: {
      kicker: "语言前线 · 中 / EN",
      titleLead: "一句，",
      titleAccent: "五种火力。",
      lede: "同一句话，五种语气。不是修饰，是选择站在哪个位置说话。",
      inputPlaceholder: "把你要说的话，放进来…",
      empty: "它会锻成五种说法。",
      workspaceKicker: "语言前线",
      workspaceTitle: "译场"
    },
    themeSalon: {
      kicker: "主题展 · 语言前线",
      brand: "СЛОВО",
      masthead: "ТЕМАТИЧЕСКИЙ ВЫПУСК",
      editionLabel: "主题词展",
      leadLabel: "ПЕРЕДОВАЯ",
      cta: "换一张",
      singleCta: "再印一版",
      pickerCta: "选一版",
      pickerKicker: "主题档案",
      pickerTitle: "从主题库里挑一版",
      printing: "正在印",
      cacheUnit: "版在展览",
      libraryLabel: "库中",
      libraryUnit: "版",
      noCache: "常设版",
      loading: "正在排版…",
      local: "常设展",
      sceneLabel: "现场",
    },
    settings: {
      kicker: "指挥台",
      title: "指挥台",
      tabs: [
        ["model", "配置"],
        ["reading", "研读"],
        ["appearance", "版式"],
        ["data", "档案"]
      ]
    }
  }
};

/* Curated fallback decks for the theme salon. The model can generate more. */
window.TALK_CONTENT.themeSalon = {
  kicker: "主题策展",
  brand: "TALK",
  masthead: "THEME SALON",
  editionLabel: "主题词展",
  leadLabel: "LEAD",
  cta: "换一张海报",
  singleCta: "再印一版",
  pickerCta: "选一版",
  pickerKicker: "主题档案",
  pickerTitle: "从主题库里挑一版",
  printing: "正在印",
  cacheUnit: "版在展览",
  libraryLabel: "库中",
  libraryUnit: "版",
  noCache: "本地版",
  loading: "正在布展…",
  local: "本地主题",
  sceneLabel: "场景",
};

window.TALK_CONTENT.themeDecksEn = [
  {
    id: "midnight-observatory-en",
    title: "Midnight Observatory",
    subtitle: "Low clouds, open dome, a quiet watch above the timberline.",
    scene: "Only rain, brass gears, and one warm pool of lamplight remain on the ridge. Someone keeps the shutter open for a star that wasn't on the chart.",
    lang: "pure-en",
    words: [
      { word: "observatory", pos: "noun", gloss: "a domed station built to watch the night sky", why: "Holds both the architecture and the patience of watching in one word." },
      { word: "nebula", pos: "noun", gloss: "a luminous cloud of interstellar dust and gas", why: "Not a star itself, but the mist where stars are born and scatter." },
      { word: "luminous", pos: "adj.", gloss: "quietly radiating soft, steady light", why: "Calmer than bright — light that seems to glow from within." },
      { word: "solitude", pos: "noun", gloss: "chosen, restorative aloneness", why: "Unlike loneliness, it names space you kept on purpose." },
      { word: "orbit", pos: "verb / noun", gloss: "a curved path traced patiently around a center", why: "Even waiting in the rain follows a quiet gravity of its own." }
    ]
  },
  {
    id: "last-letter-bookshop-en",
    title: "The Last Letter in an Old Bookshop",
    subtitle: "Yellowed margins, ink still warm to the touch.",
    scene: "Closing week at a corner bookshop. Under the counter rests an unsent envelope whose reader left only a small pencil question mark in the margin.",
    lang: "pure-en",
    words: [
      { word: "ephemeral", pos: "adj.", gloss: "lasting only a brief, fleeting moment", why: "Paper yellows fast, yet a good line tries to outlive it." },
      { word: "marginalia", pos: "noun", gloss: "notes and marks written in a book's margins", why: "The quiet second book that attentive readers leave in the white space." },
      { word: "inkling", pos: "noun", gloss: "a slight, early suspicion or quiet hint", why: "An idea not yet spoken aloud, already beginning to glow." },
      { word: "brittle", pos: "adj.", gloss: "hard yet liable to snap cleanly under strain", why: "Fits dry paper — and a sentence held together for too long." },
      { word: "postscript", pos: "noun", gloss: "an afterthought added below a signature", why: "Often where the real point finally slips out once the letter is done." }
    ]
  },
  {
    id: "steam-train-wasteland-en",
    title: "Steam Train Across the Steppe",
    subtitle: "Two iron rails stitching the horizon shut.",
    scene: "Coal dust gathers on the glass with no platform in sight. The train keeps rolling, the flatlands refuse to end, and only the whistle marks the hours.",
    lang: "pure-en",
    words: [
      { word: "locomotive", pos: "noun", gloss: "the powered engine pulling a train", why: "One of industrial English's heaviest, most kinetic nouns." },
      { word: "soot", pos: "noun", gloss: "fine black carbon left behind by smoke", why: "Settles on shirt collars and across the whole mood of the journey." },
      { word: "horizon", pos: "noun", gloss: "the line where earth and sky seem to meet", why: "A boundary you can always see and never quite step onto." },
      { word: "transient", pos: "adj.", gloss: "passing through; impermanent", why: "Applies equally to the scenery outside the window and the riders inside." },
      { word: "whistle", pos: "noun / verb", gloss: "a clear, high blast of steam or breath", why: "One sharp note that fills an empty landscape at once." }
    ]
  }
];

window.TALK_CONTENT.themeDecks = [
  {
    id: "midnight-observatory",
    title: "雨夜的天文台",
    subtitle: "云层很低，望远镜仍然睁着眼。",
    scene: "山顶只剩雨声、齿轮和一小圈暖光。有人守着穹顶，等一颗不该出现的星。",
    words: [
      { word: "observatory", pos: "noun", gloss: "天文台；观测站", why: "整座建筑和它的职责，都在这一个词里。" },
      { word: "nebula", pos: "noun", gloss: "星云", why: "不是星星，是星星诞生与消散的雾。" },
      { word: "luminous", pos: "adj.", gloss: "发光的；明亮的", why: "比 bright 更安静，像光从内部透出来。" },
      { word: "solitude", pos: "noun", gloss: "独处；孤寂", why: "不是 loneliness，它更像主动留下的空间。" },
      { word: "orbit", pos: "verb / noun", gloss: "环绕；轨道", why: "雨夜里的等待也有自己的轨道。" }
    ]
  },
  {
    id: "last-letter-bookshop",
    title: "旧书店的最后一封信",
    subtitle: "纸页发黄，句子还热。",
    scene: "书店要关门了。柜台下压着一封没有寄出的信，收信人只在页边留下过一个铅笔问号。",
    words: [
      { word: "ephemeral", pos: "adj.", gloss: "短暂的；转瞬即逝的", why: "纸会旧，句子却想多活一会儿。" },
      { word: "marginalia", pos: "noun", gloss: "页边批注", why: "读书人留在空白处的第二本书。" },
      { word: "inkling", pos: "noun", gloss: "隐约的念头；暗示", why: "还没有说出口，但已经开始发光。" },
      { word: "brittle", pos: "adj.", gloss: "脆的；易碎的", why: "形容纸，也形容一句撑太久的话。" },
      { word: "postscript", pos: "noun", gloss: "附言；后记", why: "信写完了，真正想说的才刚开始。" }
    ]
  },
  {
    id: "steam-train-wasteland",
    title: "蒸汽列车穿过荒原",
    subtitle: "铁轨把地平线缝起来。",
    scene: "车窗上全是煤灰，远处没有站台。列车不停，荒原也不肯结束，只有汽笛替所有人报时。",
    words: [
      { word: "locomotive", pos: "noun", gloss: "机车；火车头", why: "工业时代最有力量感的名词之一。" },
      { word: "soot", pos: "noun", gloss: "煤烟；烟灰", why: "落在衣领上，也落在整段旅程里。" },
      { word: "horizon", pos: "noun", gloss: "地平线；视野", why: "看得见却到不了的边界。" },
      { word: "transient", pos: "adj.", gloss: "短暂的；路过的", why: "车窗外的风景和乘客都算。" },
      { word: "whistle", pos: "noun / verb", gloss: "汽笛；呼啸", why: "一声就把空旷填满。" }
    ]
  }
];

/* Swiss Lab voice: technical, quiet, observational. */
window.TALK_CONTENT.themeCopy["swiss-lab"] = {
  modules: {
    dictionary: "索引",
    translator: "转译",
      reader: "精读"
  },
  home: {
    eyebrow: "LEXICON LAB · 语言观察站",
    titleLead: "把词，",
    titleAccent: "校准。",
    lede: "语言是信息。拆开它的结构，记录它的温度，再把它放回<strong>真实语境</strong>里。",
    manifesto: {
      ru: "OBSERVE / RECORD / UNDERSTAND",
      zh: "观察 / 记录 / 理解"
    },
    searchKicker: "输入样本",
    searchPlaceholder: "输入一个词，或一句话…",
    recentLabel: "近次记录",
    modes: {
      auto: "自动",
      word: "词",
      sentence: "句"
    },
    dailySectionKicker: "每日样本",
    dailySectionTitle: "今日记录",
    moodSectionKicker: "主题档案",
    moodSectionTitle: "主题索引",
    footerLeft: "为观察语言的人而做",
    footerRight: "记录每一次理解"
  },
  translator: {
    kicker: "LEXICON LAB · 语言转译站",
    titleLead: "一句，",
    titleAccent: "多种输出。",
    lede: "保留原意，只改变语气、场合与力度。让同一句话在不同语境里成立。",
    inputPlaceholder: "把要转译的句子放进来…",
    empty: "系统会给出几种可用的英文输出。",
    workspaceKicker: "LEXICON LAB / OUTPUT",
    workspaceTitle: "转译结果"
  },
  themeSalon: {
    kicker: "主题档案 · 语言观察",
    brand: "LEXICON",
    masthead: "LANGUAGE INDEX",
    editionLabel: "主题索引",
    leadLabel: "SAMPLE",
    cta: "换一张",
    singleCta: "再采样一版",
    pickerCta: "档案",
    pickerKicker: "语言档案",
    pickerTitle: "从主题索引里挑一版",
    printing: "正在采样",
    cacheUnit: "版在索引",
    libraryLabel: "档案",
    libraryUnit: "版",
    noCache: "本地样本",
    loading: "正在采样…",
    local: "常设样本",
    sceneLabel: "记录",
  },
  settings: {
    kicker: "LEXICON LAB / TERMINAL",
    title: "控制台",
    tabs: [
      ["model", "接口"],
      ["reading", "阅读"],
      ["appearance", "外观"],
      ["data", "数据"]
    ]
  }
};

/* Topo Acid voice: an industrial field terminal. Labelled, numbered, terse. */
window.TALK_CONTENT.themeCopy["topo-acid"] = {
  modules: {
    dictionary: "词条",
    translator: "转译",
      reader: "精读"
  },
  home: {
    eyebrow: "FIELD TERMINAL · 语言终端",
    titleLead: "把词，",
    titleAccent: "拆开。",
    lede: "每个词都是一份现场记录。",
    manifesto: {
      ru: "FIELD RECORD",
      zh: "现场记录"
    },
    searchKicker: "检索",
    searchPlaceholder: "输入词，或一整句话…",
    recentLabel: "近期",
    modes: {
      auto: "自动",
      word: "词",
      sentence: "句"
    },
    dailySectionKicker: "每日一条",
    dailySectionTitle: "今日记录",
    moodSectionKicker: "按主题归档",
    moodSectionTitle: "主题巡览",
    footerLeft: "语言是工具，也是现场",
    footerRight: "逐条记录，逐条拆解"
  },
  translator: {
    kicker: "转译台 · 中 / EN",
    titleLead: "一句，",
    titleAccent: "五种语气。",
    lede: "同一句话，五种说法。语气不是修饰，是选择站在哪个位置说话。",
    inputPlaceholder: "把要转译的句子放进来…",
    empty: "它会转译成五种说法。",
    workspaceKicker: "转译台",
    workspaceTitle: "转译"
  },
  themeSalon: {
    kicker: "主题档案 · 现场记录",
    brand: "TERMINAL",
    masthead: "THEME ARCHIVE",
    editionLabel: "主题档案",
    leadLabel: "LEAD",
    cta: "换一份",
    singleCta: "再记一版",
    pickerCta: "调档",
    pickerKicker: "主题档案库",
    pickerTitle: "从档案库里调一版",
    printing: "正在归档",
    cacheUnit: "份在档",
    libraryLabel: "库存",
    libraryUnit: "份",
    noCache: "本地档案",
    loading: "正在归档…",
    local: "常设档案",
    sceneLabel: "现场",
  },
  settings: {
    kicker: "TERMINAL / CONFIG",
    title: "控制台",
    tabs: [
      ["model", "接口"],
      ["reading", "阅读"],
      ["appearance", "界面"],
      ["data", "存档"]
    ]
  }
};

window.TALK_CONTENT.themeCopy["retro-stub"] = {
  modules: {
    dictionary: "词册",
    translator: "译站",
      reader: "精读"
  },
  home: {
    eyebrow: "LEXICON STUB · 词义票根",
    titleLead: "把词，",
    titleAccent: "摊开。",
    lede: "每个词都是一张票根：从哪来、经过谁、能换到什么。",
    manifesto: {
      ru: "LEXICON TRANSIT NO. 44",
      zh: "每一张票，都有去处"
    },
    searchKicker: "查票",
    searchPlaceholder: "输入一个词，或一整句要查的话…",
    recentLabel: "最近检票",
    modes: {
      auto: "自动",
      word: "词",
      sentence: "句"
    },
    dailySectionKicker: "每日一张",
    dailySectionTitle: "今日票根",
    moodSectionKicker: "按主题装订",
    moodSectionTitle: "票册巡览",
    footerLeft: "语言是一张票，不是一堵墙",
    footerRight: "逐张检票，逐页归档"
  },
  translator: {
    kicker: "译站 · 中 / EN",
    titleLead: "一句，",
    titleAccent: "五种口吻。",
    lede: "同一句话，五种说法。语气不是装饰，是你选择站在哪个检票口说话。",
    inputPlaceholder: "把要换一种说法的句子放进来…",
    empty: "它会换到五种口吻。",
    workspaceKicker: "译站",
    workspaceTitle: "译站"
  },
  themeSalon: {
    kicker: "主题档案 · 票册",
    brand: "LEXICON",
    masthead: "TICKET ARCHIVE",
    editionLabel: "票册",
    leadLabel: "LEAD",
    cta: "换一张",
    singleCta: "再印一版",
    pickerCta: "翻册",
    pickerKicker: "票册库",
    pickerTitle: "从票册里挑一张",
    printing: "正在印刷",
    cacheUnit: "张在册",
    libraryLabel: "库存",
    libraryUnit: "张",
    noCache: "本地票根",
    loading: "正在印刷…",
    local: "常设票册",
    sceneLabel: "现场",
  },
  settings: {
    kicker: "LEXICON / DESK",
    title: "登记处",
    tabs: [
      ["model", "接口"],
      ["reading", "阅读"],
      ["appearance", "版面"],
      ["data", "票册"]
    ]
  }
};

window.TALK_CONTENT.themeCopy["archive-grid"] = {
  modules: {
    dictionary: "档案",
    translator: "转译",
      reader: "精读"
  },
  home: {
    eyebrow: "CORPUS LAB · ANALYSIS OS",
    titleLead: "把词，",
    titleAccent: "归档。",
    lede: "每个词都是一份现场记录：来源、结构、用法与被引用过的位置。",
    manifesto: {
      ru: "STRATEGIC INFORMATION",
      zh: "每一份记录，都可追溯"
    },
    searchKicker: "检索",
    searchPlaceholder: "输入一个词，或一整段记录…",
    recentLabel: "最近调阅",
    modes: {
      auto: "自动",
      word: "词",
      sentence: "段"
    },
    dailySectionKicker: "每日一条",
    dailySectionTitle: "今日样本",
    moodSectionKicker: "按主题归类",
    moodSectionTitle: "档案架",
    footerLeft: "语言是可以被记录的现场",
    footerRight: "逐条归档，逐层追溯"
  },
  translator: {
    kicker: "转译终端 · 中 / EN",
    titleLead: "一句，",
    titleAccent: "五种记录。",
    lede: "同一句话，五种说法。语气不是包装，是记录它站在哪个位置。",
    inputPlaceholder: "把要转译的句子放进来…",
    empty: "它会转译成五种记录。",
    workspaceKicker: "转译终端",
    workspaceTitle: "转译"
  },
  themeSalon: {
    kicker: "档案 · 主题记录",
    brand: "CORPUS LAB",
    masthead: "THEME ARCHIVE",
    editionLabel: "主题档案",
    leadLabel: "LEAD",
    cta: "换一份",
    singleCta: "再记一版",
    pickerCta: "调档",
    pickerKicker: "主题档案库",
    pickerTitle: "从档案库里调一版",
    printing: "正在归档",
    cacheUnit: "份在档",
    libraryLabel: "库存",
    libraryUnit: "份",
    noCache: "本地档案",
    loading: "正在归档…",
    local: "常设档案",
    sceneLabel: "现场",
  },
  settings: {
    kicker: "ANALYSIS OS / CONFIG",
    title: "控制台",
    tabs: [
      ["model", "接口"],
      ["reading", "阅读"],
      ["appearance", "界面"],
      ["data", "存档"]
    ]
  }
};

window.TALK_CONTENT.themeCopy["folio-press"] = {
  modules: {
    dictionary: "辞典",
    translator: "译稿",
    reader: "精读"
  },
  home: {
    eyebrow: "FOLIO PRESS · IN CONTEXT",
    titleLead: "把词，",
    titleAccent: "细读。",
    lede: "从词源、语域到分寸——像翻开一页精装英伦辞书，把每个词放回它的句子里。",
    searchKicker: "检字",
    searchPlaceholder: "查一个词、一句英伦短语，或想表达的语境…",
    recentLabel: "案头近阅",
    modes: {
      auto: "自动",
      word: "词",
      sentence: "句"
    },
    dailySectionKicker: "今日一页",
    dailySectionTitle: "每日选词",
    moodSectionKicker: "按语境翻阅",
    moodSectionTitle: "随卷漫游",
    footerLeft: "字句有分寸，语境见真意",
    footerRight: "精装印本 · 英伦排印"
  },
  translator: {
    kicker: "多语域改写 · 中 / EN",
    titleLead: "一意，",
    titleAccent: "五种格调。",
    lede: "不改原意，只调措辞、分寸与修辞——从书信口吻到专栏笔调。",
    inputPlaceholder: "写下一句想推敲的中文或英文…",
    empty: "它会排印出五种不同语域的版本。",
    workspaceKicker: "译稿工作台",
    workspaceTitle: "译稿"
  },
  themeSalon: {
    kicker: "印本 · 主题沙龙",
    brand: "FOLIO PRESS",
    masthead: "COMMONPLACE BOOK",
    editionLabel: "选刊特辑",
    leadLabel: "FOLIO",
    cta: "换一页",
    singleCta: "另印一版",
    pickerCta: "书架",
    pickerKicker: "选刊书架",
    pickerTitle: "从书架抽出一页",
    printing: "正在排印",
    cacheUnit: "页在册",
    libraryLabel: "藏页",
    libraryUnit: "页",
    noCache: "本地书页",
    loading: "正在排印…",
    local: "案头常备",
    sceneLabel: "语境"
  },
  settings: {
    kicker: "FOLIO PRESS / EDITION",
    title: "装帧与偏好",
    tabs: [
      ["model", "模型"],
      ["reading", "阅读"],
      ["appearance", "装帧"],
      ["data", "典藏"]
    ]
  }
};

window.TALK_CONTENT.themeCopy.nocturne = {
  home: {
    eyebrow: "NOCTURNE · NIGHT READING",
    titleLead: "夜读，",
    titleAccent: "静思。",
    lede: "调暗纸面、放轻对比——在安静的夜色里，把每个词和句子慢慢读透。",
    searchKicker: "夜览检字",
    searchPlaceholder: "查一个词、一句搭配，或此刻想表达的语境…",
    recentLabel: "灯下近阅",
    dailySectionKicker: "今夜一词",
    dailySectionTitle: "每日一词",
    moodSectionKicker: "按语境漫游",
    moodSectionTitle: "夜读词展",
    footerLeft: "夜色安静，词义清晰",
    footerRight: "深夜书房 · 低眩光排印"
  },
  translator: {
    kicker: "多语域改写 · 中 / EN",
    titleLead: "一句话，",
    titleAccent: "换种语调。",
    lede: "不打扰原意，只在克制与自然之间，找到最贴切的那一种说法。",
    inputPlaceholder: "写下一句想推敲的中文或英文…",
    empty: "它会安静排出五种不同语域的版本。"
  },
  themeSalon: {
    kicker: "夜读 · 主题沙龙",
    brand: "NOCTURNE",
    masthead: "NIGHT STUDY",
    editionLabel: "夜读特辑",
    leadLabel: "NOCTURNE"
  }
};
