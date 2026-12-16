/* talk. — interface language.
 *
 * The product copy lives in Chinese across a lot of hand-written markup, and
 * the model writes in Chinese too. Rather than fork every template, this layer
 * translates the chrome by exact match: only known interface strings are
 * swapped, prose and model output are left alone. English → Chinese uses the
 * same table reversed, so switching back restores the original wording.
 */
(function () {
  const STORAGE_KEY = "talk.lang.v1";
  const DEFAULT_LANG = "zh";

  const DICT = {
    "词典": "Dictionary",
    "翻译": "Translate",
    "设置": "Settings",
    "模型": "Model",
    "阅读": "Reading",
    "外观": "Look",
    "研读": "Study",
    "版式": "Style",
    "界面": "Look",
    "版面": "Style",
    "接口": "Model",
    "配置": "Model",
    "音频": "Audio",
    "数据": "Data",
    "档案": "Archive",
    "存档": "Data",
    "票册": "Archive",
    "完成": "Done",
    "返回": "Back",
    "返回设置": "Settings",
    "关闭": "Close",
    "查一查": "Look up",
    "查词与拆句": "Search & parse",
    "词 · 意群 · 句子 · 语境": "Word · Chunk · Sentence · Context",
    "搜索": "Search",
    "清空": "Clear",
    "自动": "Auto",
    "单词": "Word",
    "意群": "Chunk",
    "句子": "Sentence",
    "近期": "Recent",
    "每天一个小仪式": "A small daily ritual",
    "今日一词": "Word of the day",
    "今日词条": "Today’s entry",
    "词册回顾": "From wordbook",
    "温故知新": "From cache",
    "词册收藏": "Saved term",
    "来自你的词汇书库 · 点击深入看透": "From your wordbook · tap to explore",
    "后台加载": "Batch load",
    "暂停加载": "Pause",
    "继续加载": "Resume",
    "暂停": "Pause",
    "收起": "Hide",
    "已是词册首词": "First item in book",
    "已是词册末词": "Last item in book",
    "内置词条": "Built-in",
    "本机缓存": "Cached",
    "本次生成": "Generated",
    "核心义": "Core sense",
    "词义": "Senses",
    "同根词": "Family",
    "近义与反义": "Synonyms & antonyms",
    "例句": "Examples",
    "常见搭配": "Collocations",
    "搭配与知识点": "Usage notes",
    "发音": "Pronounce",
    "朗读发音": "Speech",
    "朗读": "Read aloud",
    "复制": "Copy",
    "收藏单词": "Bookmark word",
    "收藏意群": "Bookmark chunk",
    "收藏句子": "Bookmark sentence",
    "分享": "Share",
    "重新生成词条": "Regenerate entry",
    "重生成语音": "Regenerate TTS",
    "跳过语音缓存，重新生成一次朗读": "Bypass audio cache and regenerate TTS once",
    "重新生成分析": "Regenerate analysis",
    "重新生成意群": "Regenerate chunk",
    "换个说法": "Try another way",
    "重新生成": "Regenerate",
    "删除缓存": "Delete cache",
    "偏好与连接": "Preferences",
    "可用模型": "Models",
    "模型渠道": "Model channels",
    "连接与安全": "Connection & safety",
    "查词与解析": "Lookup & analysis",
    "高级生成选项": "Advanced generation",
    "界面细节": "Display details",
    "本机存储": "Local storage",
    "按类清理": "Clear by type",
    "运行诊断": "Diagnostics",
    "添加模型": "Add model",
    "获取模型": "Fetch models",
    "测试当前模型": "Test current model",
    "测试连通": "Test",
    "保存": "Save",
    "删除这个模型": "Delete this model",
    "名称": "Name",
    "协议": "Protocol",
    "外观主题": "Themes",
    "明暗模式": "Color scheme",
    "浅色与深夜主题分开配置 · 当前系统：浅色": "Separate light & dark themes · System: Light",
    "浅色与深夜主题分开配置 · 当前系统：深色": "Separate light & dark themes · System: Dark",
    "跟随系统": "System",
    "浅色": "Light",
    "深夜": "Dark",
    "浅色主题": "Light themes",
    "深夜主题": "Dark themes",
    "日间使用": "Daytime",
    "夜读低眩光": "Low-glare night",
    "日间默认": "Day",
    "深夜默认": "Night",
    "深夜书房：温润暗炭纸、暖米白字与夜松绿点缀": "Midnight study: warm charcoal paper, parchment ink & sage green",
    "夜读，": "Read softly,",
    "静思。": "at night.",
    "夜色安静，词义清晰": "Quiet dark paper, crisp meaning",
    "深夜书房 · 低眩光排印": "Midnight study · Low-glare type",
    "学习阶段": "Study level",
    "语境寻词长度": "Reply budget",
    "生成信息": "Generation info",
    "显示": "Show",
    "隐藏": "Hide",
    "例句风格": "Example voice",
    "恢复默认风格": "Reset example voice",
    "界面语言": "Language",
    "中文": "中文",
    "语境寻词": "Find the wording",
    "多风格翻译": "Multi-style translation",
    "翻译结果": "Results",
    "开始翻译": "Translate",
    "当它是": "Treat as",
    "新对话": "New chat",
    "只给结论": "Verdict only",
    "分块讲解": "Guided blocks",
    "成句拆解": "Full sentences",
    "使用这套主题": "Use this theme",
    "当前正在使用": "In use",
    "使用中": "In use",
    "生成中": "Generating",
    "正在组织语言…": "Drafting…",
    "点画线的片段，看语气判断；↗ 进完整档案。": "Tap an underlined span for the judgement; ↗ opens the full entry.",
    "长按英文可加入下方输入框。": "Long-press English to add it below.",
    "输入英文句子，或继续追问语气、搭配…": "Type a sentence, or ask about tone and collocation…",
    "输入一个单词，或一整句话…": "Type a word, or a whole sentence…",
    "只影响句子模式": "Affects sentence mode only",
    "一本活的词典 · 交互原型 01": "A living dictionary · prototype 01",
    "把词，": "Take a word,",
    "看透。": "see through it.",
    "握紧。": "hold it.",
    "校准。": "calibrate it.",
    "拆开。": "take it apart.",
    "摊开。": "lay it out.",
    "归档。": "file it.",
    "最近": "Recent",
    "近线": "Front line",
    "近次记录": "Recent records",
    "最近检票": "Recent tickets",
    "最近调阅": "Recent files",
    "输入目标": "Target",
    "输入样本": "Sample",
    "检索": "Search",
    "查票": "Check a ticket",
    "输入一个词，或一句要夺回的话…": "A word, or a sentence worth reclaiming…",
    "输入一个词，或一句话…": "A word, or a sentence…",
    "输入词，或一整句话…": "A word, or a whole sentence…",
    "输入一个词，或一整句要查的话…": "A word, or a whole sentence to check…",
    "输入一个词，或一整段记录…": "A word, or a passage to file…",
    "词语就是武器": "Words are weapons",
    "不只告诉你词义，更让你看见一个词": "Not just what it means — see how a word",
    "怎么活": " lives",
    "。": ".",
    "观察 / 记录 / 理解": "Observe / record / understand",
    "现场记录": "Field record",
    "每一张票，都有去处": "Every ticket goes somewhere",
    "每一份记录，都可追溯": "Every record can be traced",
    "词": "Word",
    "句": "Sentence",
    "段": "Passage",
    "侦测": "Detect",
    "派生词": "Derivatives",
    "固定说法": "Set phrases",
    "点击继续查": "Tap to look up",
    "近义词": "Synonyms",
    "反义词": "Antonyms",
    "在设备内滚动": "Scroll inside the device",
    "点击高亮词，继续往里看": "Tap a highlighted word to go deeper",
    "常用": "Common",
    "场景": "Scene",
    "选一版": "Pick a version",
    "再印一版": "Print another",
    "本地版": "Local edition",
    "每日一条": "One a day",
    "每日一词": "Word of the day",
    "每日票根": "Ticket of the day",
    "今日样本": "Today’s sample",
    "词源": "Origin",
    "记忆钩子": "Memory hook",
    "文化背景": "Culture",
    "常见错误": "Common mistakes",
    "变体": "Variants",
    "用法": "Usage",
    "收藏": "Bookmark",
    "已收藏": "Saved",
    "更多": "More",
    "换一批": "Another batch",
    "重试": "Retry",
    "在线": "Online",
    "离线": "Offline",
    "生成失败": "Generation failed",
    "连接模型": "Connect a model",
    "极简口语": "Plain talk",
    "地道习语": "Idiomatic",
    "书面正式": "Formal writing",
    "网络流行": "Internet slang",
    "优雅文句": "Literary",
    "今日": "Today",
    "英语 · 在语境中理解": "ENGLISH · IN CONTEXT",
    "自动 · 单词": "Auto · Word",
    "自动 · 意群": "Auto · Chunk",
    "自动 · 句子": "Auto · Sentence",
    "只影响之后生成的例句": "Affects later examples only",
    "现代海报：米白纸面": "Modern poster: warm paper",
    "构成主义：粗斜切块与几何标语": "Constructivism: diagonal cuts and slogans",
    "安静的实验室：细线、刻度与观察记录": "Quiet lab: hairlines, scales, observation notes",
    "工业终端：纸白底、切角与唯一一种信号黄": "Industrial terminal: paper, cut corners, one signal yellow",
    "实验记录终端：纸白、细线窗口与唯一一种酸性绿": "Lab terminal: paper, hairline windows, one acid green",
    "票根拼贴：米纸、墨线、检票章与一条虚线路线": "Ticket collage: cream, ink rules, stamps, one dashed route",
    "英伦辞书：温润书纸、英国赛车绿与经典衬线排印": "British dictionary press: warm rag paper, racing green & literary serifs",
    "辞典": "Lexicon",
    "译稿": "Folio",
    "细读。": "read closely.",
    "从词源、语域到分寸——像翻开一页精装英伦辞书，把每个词放回它的句子里。": "Etymology, register, and nuance — like opening a bound British dictionary and placing every word back into its sentence.",
    "检字": "Index",
    "查一个词、一句英伦短语，或想表达的语境…": "Look up a word, phrase, or nuance you wish to express…",
    "案头近阅": "Recent leaves",
    "今日一页": "Today's leaf",
    "每日选词": "Word of the Day",
    "按语境翻阅": "Browse by register",
    "随卷漫游": "Wander the shelf",
    "字句有分寸，语境见真意": "Precision in phrasing, clarity in context",
    "精装印本 · 英伦排印": "Folio Press · Bound edition",
    "装帧与偏好": "Binding & preferences",
    "装帧": "Binding",
    "典藏": "Archive",
    "多语域改写 · 中 / EN": "MULTI-REGISTER REWRITER · ZH / EN",
    "一意，": "One thought,",
    "五种格调。": "five registers.",
    "不改原意，只调措辞、分寸与修辞——从书信口吻到专栏笔调。": "Keep the sense; adjust only diction, measure, and tone — from epistolary prose to editorial column.",
    "写下一句想推敲的中文或英文…": "Write a Chinese or English sentence to refine…",
    "它会排印出五种不同语域的版本。": "It will typeset five register editions.",
    "译稿工作台": "Folio desk",
    "印本 · 主题沙龙": "FOLIO · THEME SALON",
    "选刊特辑": "Folio edition",
    "换一页": "Next leaf",
    "另印一版": "Print edition",
    "书架": "Shelf",
    "选刊书架": "Folio shelf",
    "从书架抽出一页": "Draw a leaf from the shelf",
    "正在排印": "Typesetting",
    "页在册": "leaves bound",
    "藏页": "Shelf",
    "页": "leaves",
    "本地书页": "Local leaves",
    "正在排印…": "Typesetting…",
    "案头常备": "Desk edition",
    "语境": "Context",
    "先英后中": "L2 first",
    "先英后中 · 概念直连": "L2 first · Direct concept",
    "词条、意群与句子页优先呈现英文，全部中文释义与解析默认遮盖，轻点即可掀开": "Lead with English across words, chunks & sentences; veil all L1 glosses until tapped",
    "刷词自动发音": "Auto-speak in deck",
    "在词汇书速刷中滑动或切入新词时自动朗读当前词条": "Automatically pronounce each word when swiping or stepping in wordbook deck",
    "进入单词页自动发音": "Auto-pronounce words on open",
    "开启后，无论查词、点词条还是词册刷词，进入单词页都会自动朗读当前单词": "Automatically speaks the headword whenever you enter a word page—from search, links, or wordbook deck",
    "语境刷词答对自动切下一词": "Auto-advance on correct answer",
    "默认关闭，选对后停留在当前页看解析；开启后答对约 0.9 秒自动切入下一词": "Off by default so you can inspect the context note; when on, steps to the next word ~0.9s after a right choice",
    "语境刷词 · AI 精准出题": "AI-crafted context quiz",
    "默认关闭（0 Token 纯本地检索）；开启后结合当前句子由 AI 生成更精准的双语释义与高区分度干扰项，自动缓存复用并预取下一词": "Off by default (0-token local lookup); when on, AI crafts contextual bilingual choices & distractors with caching and lookahead",
    "AI 精编中…": "AI crafting…",
    "AI 精编 · 选出最相近的意思": "AI · Closest meaning",
    "AI 语境短句": "AI context line",
    "已开启 AI 精准出题（自动缓存）": "AI context quiz enabled (cached)",
    "已切回 0 Token 本地出题": "Switched back to 0-token local quiz",
    "语境刷词": "Context quiz",
    "词卡": "Card",
    "回测验": "Quiz",
    "选出最相近的意思": "Closest meaning",
    "答对了": "Correct",
    "再看一眼": "Review closely",
    "即将切下一词…": "Next word…",
    "下一词 →": "Next →",
    "查看本轮小结": "View summary",
    "看完整词条": "Full entry",
    "答对自动切词": "Auto-next",
    "不认识 · 看词条": "Don't know · Card",
    "展开整段": "Expand paragraph",
    "收起短文": "Collapse",
    "本地无语境短文 · 词义快测": "Quick meaning check",
    "精读文档与本地缓存中暂未命中该词短文，直接选出最接近的意思。": "No local passage found in Reader or cache — choose the closest meaning directly.",
    "该词条尚未在本地缓存释义": "Not cached locally yet",
    "语境刷词默认 0 Token 运行，不会自动调用模型。可点下方查词并写入本地缓存，或直接跳过下一词。": "Context quiz runs at 0 tokens by default without calling the model. Load the entry to cache it, or skip to the next word.",
    "查看并加载词条": "Open & cache entry",
    "跳过 →": "Skip →",
    "完成本轮": "Finish",
    "本轮小结": "Session summary",
    "0 Token · 语境刷词完成": "0-Token context quiz complete",
    "本轮词数": "Total",
    "一次选对": "Correct",
    "待重刷": "To review",
    "再刷一轮": "Quiz again",
    "全部重刷": "Quiz all",
    "返回书库": "Back to book",
    "已开启：答对自动切下一词": "Auto-advance enabled",
    "已关闭：答对停留当前页": "Auto-advance off",
    "词条例句": "Entry example",
    "句本缓存": "Sentence cache",
    "划线词句精解": "Highlight notes",
    "一键理解划线词": "Explain highlights",
    "重新理解": "Re-explain",
    "更新理解": "Update notes",
    "正在理解…": "Explaining…",
    "已按原句归并你的划线词；读完后若有兴趣，可一键结合语境解释。": "Your highlights are grouped by sentence. Tap to explain them in context whenever you finish reading.",
    "已按所在句子整理并解析文中全部划线表达。": "All highlighted expressions have been explained in the context of their sentences.",
    "文中有新增或修改的划线，可按需更新解析。": "You updated your highlights — refresh the explanations if needed.",
    "阅读模式": "Read mode",
    "进入阅读模式": "Enter read mode",
    "纯读模式（仅正文）": "Read mode (text only)",
    "退出阅读模式": "Exit read mode",
    "模式": "Mode",
    "阅读中": "Reading",
    "完成阅读": "Finish reading",
    "已读到文末；点击完成阅读退出纯读模式，展开导读与精析。": "End of article. Tap Finish reading to exit Read mode and reveal study notes.",
    "已完成阅读，已恢复完整精读视图": "Finished reading — full study view restored",
    "试写一句": "Try a line",
    "输出诊脉": "Output coach",
    "诊脉": "Review",
    "继续打磨": "Refine",
    "你的句子": "Your line",
    "用对了": "Landed",
    "语境缝隙": "Gap",
    "更进一步": "Next level",
    "母语顺手说": "Native recast",
    "母语编辑视角 · 校验搭配、语域与中式直译": "Native editor review · collocation, register & phrasing",
    "RSS 订阅": "RSS feeds",
    "外刊与博客": "Journals & blogs",
    "刷新全部": "Refresh all",
    "添加": "Add",
    "固定首页": "Pin to home",
    "取消固定": "Unpin",
    "首页固定": "Pinned",
    "RSS DISPATCH · 订阅来信": "RSS DISPATCH",
    "最新一篇": "Latest",
    "进入精读": "Intensive read",
    "进入精读 →": "Intensive read →",
    "阅读原文 ↗": "Original ↗",
    "RSS 订阅文章": "RSS articles",
    "查看全部 →": "Browse all →",
    "去刷新 →": "Refresh →",
    "自动抓取网页正文": "Auto-fetch full web article",
    "全文已就绪 · 进入精读 →": "Full text ready · Read →",
    "抓取全文并精读 →": "Fetch full text & read →",
    "网页 CORS 代理前缀（可选）": "Web CORS proxy prefix (optional)",
    // --- Navigation, topbar & theme-specific voices ---
    "精读": "Reader",
    "词库": "Lexicon",
    "译场": "Desk",
    "索引": "Index",
    "转译": "Render",
    "词条": "Entries",
    "词册": "Booklet",
    "译站": "Station",
    "模块切换": "Switch workspace",
    "模块": "Workspace",
    "缓存状态": "Cache status",
    "最近查询": "Recent lookups",
    "取消收藏": "Remove bookmark",
    "分享这一页": "Share this page",
    "返回上一层": "Back a layer",
    "Talk 首页": "Talk home",
    "查询模式": "Lookup mode",
    "单词或句子": "Word or sentence",
    "查询": "Search",
    "自动 · 语境寻词": "Auto · Find wording",
    "单词模式": "Word mode",
    "意群模式": "Chunk mode",
    "句子模式": "Sentence mode",
    "语境寻词模式": "Context search mode",
    "粘贴一句想读懂的英文…": "Paste an English sentence to unpack…",
    "输入一个想查的单词…": "Type an English word to look up…",
    "输入一个搭配或短语，例如 take off…": "Type a phrase or collocation, e.g. take off…",
    "输入一个单词、一个搭配，或一句中文…": "Type a word, a phrase, or describe it in Chinese…",
    "跟着感觉走": "Follow a mood",
    "按心情漫游": "Browse by mood",
    "为好奇的人而做": "Made for curious minds",
    "随时接入模型": "Connect a model anytime",
    "极简现代：留白、单一墨色与柔和阴影": "Minimal modern: generous whitespace, single ink & soft shadows",
    "ЯЗЫК · 语言前线": "ЯЗЫК · LANGUAGE FRONT",
    "语言不是装饰。它是武器，是旗帜，是把人聚在一起的声音。": "Language is not ornament. It is a tool, a banner, and a voice that brings people together.",
    "每天一次点名": "Daily roll call",
    "按情绪编队": "Grouped by mood",
    "语言属于每一个人": "Language belongs to everyone",
    "把词握在手里": "Keep words in hand",
    "语言前线 · 中 / EN": "LANGUAGE FRONT · ZH / EN",
    "一句，": "One line,",
    "五种火力。": "five registers.",
    "同一句话，五种语气。不是修饰，是选择站在哪个位置说话。": "One sentence, five voices. Tone isn't polish — it's where you choose to stand.",
    "把你要说的话，放进来…": "Drop the line you want to say…",
    "它会锻成五种说法。": "It will be forged into five versions.",
    "语言前线": "Language front",
    "主题展 · 语言前线": "EXHIBITION · LANGUAGE FRONT",
    "主题词展": "Theme exhibition",
    "主题策展": "Theme curation",
    "换一张": "Next card",
    "换一张海报": "Next poster",
    "换一份": "Next dossier",
    "主题档案": "Theme archive",
    "主题档案库": "Theme archive",
    "语言档案": "Language archive",
    "票册库": "Ticket archive",
    "从主题库里挑一版": "Pick an edition from the archive",
    "从主题索引里挑一版": "Pick an edition from the index",
    "从档案库里调一版": "Pull an edition from the archive",
    "从票册里挑一张": "Pick a ticket from the booklet",
    "正在印": "Printing",
    "正在采样": "Sampling",
    "正在归档": "Filing",
    "正在印刷": "Printing",
    "正在排版…": "Typesetting…",
    "正在布展…": "Curating…",
    "正在采样…": "Sampling…",
    "正在归档…": "Filing…",
    "正在印刷…": "Printing…",
    "常设版": "Permanent",
    "常设展": "Permanent",
    "本地主题": "Local deck",
    "本地样本": "Local sample",
    "常设样本": "Permanent sample",
    "本地档案": "Local archive",
    "常设档案": "Permanent archive",
    "本地票根": "Local stub",
    "常设票册": "Permanent booklet",
    "指挥台": "Command",
    "控制台": "Console",
    "登记处": "Registry",
    "LEXICON LAB · 语言观察站": "LEXICON LAB · OBSERVATORY",
    "语言是信息。拆开它的结构，记录它的温度，再把它放回": "Language is signal. Unpack its structure, log its tone, and return it to ",
    "真实语境": "real context",
    "里。": ".",
    "每日样本": "Daily sample",
    "今日记录": "Today's record",
    "主题索引": "Theme index",
    "为观察语言的人而做": "Made for observers of language",
    "记录每一次理解": "Log every insight",
    "LEXICON LAB · 语言转译站": "LEXICON LAB · RENDERER",
    "多种输出。": "multiple outputs.",
    "保留原意，只改变语气、场合与力度。让同一句话在不同语境里成立。": "Keep the core meaning; shift only register, setting, and force.",
    "把要转译的句子放进来…": "Drop a sentence to render…",
    "系统会给出几种可用的英文输出。": "The system will produce several usable English renderings.",
    "转译结果": "Rendered outputs",
    "主题档案 · 语言观察": "ARCHIVE · OBSERVATION",
    "再采样一版": "Sample another",
    "记录": "Note",
    "FIELD TERMINAL · 语言终端": "FIELD TERMINAL · LEXICON",
    "每个词都是一份现场记录。": "Every word is a field record.",
    "按主题归档": "Filed by theme",
    "主题巡览": "Theme tour",
    "语言是工具，也是现场": "Language is both tool and field",
    "逐条记录，逐条拆解": "Log item by item, unpack piece by piece",
    "转译台 · 中 / EN": "RENDER DESK · ZH / EN",
    "五种语气。": "five tones.",
    "同一句话，五种说法。语气不是修饰，是选择站在哪个位置说话。": "One sentence, five versions. Tone isn't decoration — it's stance.",
    "它会转译成五种说法。": "It will render into five versions.",
    "转译台": "Render desk",
    "主题档案 · 现场记录": "ARCHIVE · FIELD NOTES",
    "再记一版": "Log another",
    "调档": "Archive",
    "LEXICON STUB · 词义票根": "LEXICON STUB · WORD TICKETS",
    "每个词都是一张票根：从哪来、经过谁、能换到什么。": "Every word is a stub: where it came from, who carried it, what it trades for.",
    "每日一张": "One ticket a day",
    "今日票根": "Today's stub",
    "按主题装订": "Bound by theme",
    "票册巡览": "Booklet tour",
    "语言是一张票，不是一堵墙": "Language is a ticket, not a wall",
    "逐张检票，逐页归档": "Punch each ticket, file each page",
    "译站 · 中 / EN": "STATION · ZH / EN",
    "五种口吻。": "five voices.",
    "同一句话，五种说法。语气不是装饰，是你选择站在哪个检票口说话。": "One sentence, five voices — pick which gate you speak from.",
    "把要换一种说法的句子放进来…": "Drop a sentence to rephrase…",
    "它会换到五种口吻。": "It will recast into five voices.",
    "主题档案 · 票册": "ARCHIVE · BOOKLET",
    "票册": "Booklet",
    "翻册": "Browse",
    "每个词都是一份现场记录：来源、结构、用法与被引用过的位置。": "Every word is a field record: origin, structure, usage, and citations.",
    "按主题归类": "Filed by theme",
    "档案架": "Archive shelf",
    "语言是可以被记录的现场": "Language is a recordable field",
    "逐条归档，逐层追溯": "File entry by entry, trace layer by layer",
    "转译终端 · 中 / EN": "RENDER TERMINAL · ZH / EN",
    "五种记录。": "five records.",
    "同一句话，五种说法。语气不是包装，是记录它站在哪个位置。": "One sentence, five records — capture where it stands.",
    "它会转译成五种记录。": "It will render into five records.",
    "转译终端": "Render terminal",
    "档案 · 主题记录": "ARCHIVE · THEME LOGS",
    // --- Home RSS, Daily word & Theme Salon ---
    "订阅来信": "RSS dispatch",
    "刷新订阅": "Refresh feed",
    "每日": "Daily",
    "主题展": "Theme Salon",
    "给词语一个可以站立的地方。": "Give words a place to stand.",
    "先把一组词放进同一个世界，再让它们彼此照亮。": "Place a set of words in the same world and let them illuminate each other.",
    "缓存内切换": "Switch cached editions",
    "上一版": "Previous edition",
    "下一版": "Next edition",
    "无副标题": "No subtitle",
    "主题库暂时无法读取。": "Theme archive is temporarily unavailable.",
    "今日特刊": "Daily Edition",
    "词册联动": "Wordbook",
    "每日主题沙龙": "Daily Theme Salon",
    "今日主题特刊已印好": "Today's Salon edition is ready",
    "主题沙龙每日一印": "Daily Theme Salon edition",
    "每天首次打开时优先结合词册未展词汇自动印一版新特刊（去重），仍可随时手动「再印一版」": "Automatically prints one deduplicated edition daily prioritizing unused wordbook words; you can still print manually anytime.",
    // --- Word, Chunk, Sentence & Practice ---
    "拼写": "Spelling",
    "拼写校正": "Spelling suggestion",
    "本次生成：耗时 · 模型 · token": "Generation: time · model · tokens",
    "隐藏生成信息": "Hide generation info",
    "关闭生成信息": "Hide generation info",
    "词性": "Part of speech",
    "上一组词义": "Previous POS senses",
    "下一组词义": "Next POS senses",
    "朗读例句": "Read example aloud",
    "复制例句": "Copy example",
    "换一批例句": "Refresh examples",
    "词义探索": "Word entry",
    "跳过语音缓存，重新生成": "Bypass audio cache & regenerate",
    "复制单词": "Copy word",
    "复制意群": "Copy chunk",
    "复制句子": "Copy sentence",
    "先英后中：优先看英文概念，轻点显露中文": "L2 first: lead with English concepts, tap to reveal Chinese",
    "先英后中：隐藏全部中文译文与解析，轻点显露": "L2 first: hide all Chinese glosses & notes, tap to reveal",
    "在本句中": "In this sentence",
    "记法": "Mnemonic",
    "一个记忆钩子": "A memory hook",
    "顺着这根线": "Follow this thread",
    "词源与演变": "Origin & evolution",
    "从词根看": "From the roots",
    "最初的意思": "Original meaning",
    "继续漫游": "Keep exploring",
    "下一组词": "Next words",
    "向 AI 提问": "Ask AI",
    "内置意群": "Built-in chunk",
    "意群 · 多词表达": "Chunk · Multi-word expression",
    "意群解析": "Chunk breakdown",
    "习语": "Idiom",
    "动词短语": "Phrasal verb",
    "固定搭配": "Collocation",
    "词块骨架": "Chunk frame",
    "整体意思": "Whole meaning",
    "先记整体，再拆局部": "Learn the whole first",
    "词眼": "Key words",
    "点开看单词": "Tap for full word",
    "句法槽位": "Grammar slots",
    "可以往里填什么": "What fits inside",
    "变形与替换": "Variants & swaps",
    "换一种说法": "Another way to say it",
    "来历": "Origin",
    "这个说法从哪来": "Where it comes from",
    "拿去就能用": "Ready to use",
    "通用": "Neutral",
    "口语": "Spoken",
    "俚语": "Slang",
    "正式": "Formal",
    "书面": "Literary",
    "专业": "Technical",
    "最常用": "Most common",
    "第二义": "Second sense",
    "字面义": "Literal",
    "比喻义": "Figurative",
    "动作": "Action",
    "思绪": "Mind",
    "不可数": "Uncountable",
    "多句": "Multi-sentence",
    "句子显示方式": "Sentence view",
    "原句": "Original",
    "意群切分": "Chunks",
    "信息焦点": "Info focus",
    "— 重点词（点击查词）": "— key words (tap to look up)",
    "01–04 阅读意群边界（编号对应下方信息推进） · ↗ 可点进意群页": "01–04 reading chunks (numbered below) · ↗ opens chunk page",
    "深色：信息起点与末端焦点　浅色：修饰背景（已降噪）": "Dark: topic & end-focus  Light: modifiers (dimmed)",
    "整句意译": "Sentence translation",
    "整段意译": "Passage translation",
    "中文翻译": "Chinese translation",
    "整句理解": "Full sentence",
    "整段理解": "Full passage",
    "连接模型后生成翻译。": "Connect a model to generate a translation.",
    "语气": "Tone",
    "句式": "Syntax",
    "信息推进": "Information flow",
    "从起点到焦点": "From theme to focus",
    "句中构式": "Constructions",
    "点开看意群": "Tap for chunk",
    "看意群卡片": "Open chunk card",
    "结构对照": "Structure contrast",
    "整段主旨": "Passage summary",
    "一句话记住": "One-line takeaway",
    "值得注意的词": "Notable words",
    "点击展开": "Tap to expand",
    "为什么重要：": "Why it matters:",
    "查看完整词条": "View full entry",
    "去查这个词": "Look up this word",
    "分析": "Analysis",
    "作用": "Role",
    "大意": "Meaning",
    "阅读提示": "Reading note",
    "里面还有": "Nested inside",
    "主干": "Main clause",
    "从句": "Clause",
    "短语": "Phrase",
    "修饰": "Modifier",
    "结构": "Structure",
    "起点": "Theme",
    "推进": "Rheme",
    "焦点": "Focus",
    "背景": "Modifier",
    "这一段在做什么": "What this segment does",
    "这一层在做什么": "What this layer does",
    "这段在下方「02 信息推进」里对应该编号；可复用的搭配会单独收进意群页。": "Matches its number in “02 Information flow” below; reusable collocations open as chunk cards.",
    "展开这一层": "Expand this layer",
    "展开这层修饰": "Toggle modifier",
    "模型把这几句并成了一段，这一句没有单独分析；重试或逐句查询即可。": "The model merged these sentences; retry or look up this sentence on its own.",
    "地道自然": "Natural & idiomatic",
    "建议调整": "Needs adjustment",
    "意思通 · 略有缝隙": "Clear · small gap",
    "另一语气": "Another register",
    "演示诊脉": "Demo review",
    "诊脉中…": "Reviewing…",
    "正在以母语编辑视角检查搭配与语域…": "Reviewing collocation and register…",
    "朗读改写句": "Read recast aloud",
    "复制改写句": "Copy recast",
    "朗读变体": "Read variant aloud",
    "离线演练 · 未检测到目标表达": "Offline demo · target expression not found",
    "离线演练 · 中英混写已捕获": "Offline demo · mixed-language draft captured",
    "离线演练 · 表达已入句": "Offline demo · target expression used",
    // --- Reverse search ---
    "编辑部": "Editorial desk",
    "选词手记": "Wording notes",
    "编辑总述": "Editor's note",
    "候选表达": "Candidates",
    "换个说法再问": "Rephrase & ask again",
    "没找到贴切的表达，换个更具体的场景再试。": "No fitting expression found — try a more specific context.",
    "复制手记": "Copy notes",
    "历史对话": "Chat history",
    "发送": "Send",
    "停止生成": "Stop generating",
    "模型思考": "Model reasoning",
    "正在组织语言": "Drafting reply",
    "点击高亮表达看完整词条，长按可填入下方追问框。": "Tap a highlighted expression for its full entry; long-press to insert below.",
    "继续追问：换语气、辨析差异、造句，或贴入英文让我润色…": "Follow up: shift tone, compare nuances, make examples, or paste English to polish…",
    "追问这句的语法、语气或更地道改写…": "Ask about grammar, tone, or a more natural recast…",
    "把这句改得更自然口语": "Make this more conversational",
    "换成书面/邮件语气怎么写": "Rewrite in a formal / email tone",
    "再地道/简短一点怎么说": "Make it shorter and more idiomatic",
    "换成正式写作语气怎么改": "Rewrite for formal writing",
    "已停止生成，可点击重试继续。": "Generation stopped. Tap Retry to continue.",
    "这次没有写完，再试一次。": "Reply did not finish — try again.",
    // --- Translator ---
    "多风格翻译 · 中文 / English": "MULTI-STYLE TRANSLATOR · ZH / EN",
    "一句话，": "One sentence,",
    "五种说法。": "five ways to say it.",
    "中文翻译成英文，或把英文换一种说法。原意不变，只换语气、场合和锋芒。": "Translate Chinese into English, or recast English in a new voice. Same meaning, different register.",
    "输入中文或英文…": "Type Chinese or English…",
    "输入中文或英文。保留原意，换成不同语气的英文。": "Enter Chinese or English. Keep the meaning, shift the tone.",
    "中文示例": "Chinese sample",
    "English 示例": "English sample",
    "中 → 英": "ZH → EN",
    "英 → 英": "EN → EN",
    "自动 · 中 → 英": "Auto · ZH → EN",
    "自动 · 英 → 英": "Auto · EN → EN",
    "自动识别": "Auto-detect",
    "原文": "Source",
    "翻译方向": "Direction",
    "待翻译文本": "Text to translate",
    "生成选中的风格": "Generate selected styles",
    "重新翻译": "Translate again",
    "短、直接，像日常对话": "Short, direct, everyday speech",
    "像母语者会脱口而出的说法": "Natural phrasing a native speaker reaches for",
    "邮件、报告、正式场合": "Emails, reports, formal settings",
    "社交媒体、轻松俚语": "Social media & casual slang",
    "有节奏和文学感": "Rhythmic and literary",
    "翻译需要模型。先连接一个 OpenAI 兼容服务，再回来输入。": "Translation requires a model. Connect an API in Settings first.",
    "先看一段示例": "Try a sample",
    "复制这个版本": "Copy this version",
    "知识点": "Notes",
    "这次没返回，重新生成试试。": "Not returned this time — try regenerating.",
    "风格拆解": "Style breakdown",
    "关闭翻译结果": "Close results",
    "示例": "Sample",
    // --- Intensive Reader ---
    "INTENSIVE READER · 精读本": "INTENSIVE READER · BOOKLET",
    "长文进，": "Long texts in, ",
    "精读本": "study booklets",
    "出。": " out.",
    "导入 .md / .txt 或直接粘贴整篇英文，按自然段并发精读并导出当前主题风格的满出血 A4 矢量 PDF。": "Import .md / .txt or paste any English article for parallel paragraph-by-paragraph notes and themed A4 vector PDF export.",
    "+ 选择 .md / .txt 文件": "+ Choose .md / .txt file",
    "自动降阶替换": "Auto-simplify",
    "✓ 自动降阶替换": "✓ Auto-simplify",
    "文章过难时将多余超纲词降阶为低阶表达，文末附原词对照表": "Simplify extra advanced words when a passage is tough, with an appendix mapping back to originals",
    "粘贴整篇英文外刊、论文节选或标准文档（支持 Markdown # / ## 标题）…": "Paste an English article, paper excerpt, or document (supports Markdown # / ## headings)…",
    "载入外刊示例（免 Key）": "Load sample article (no key)",
    "开始精读": "Start reading",
    "从词汇书库生成精读": "Generate article from wordbook",
    "挑词生成 →": "Pick words →",
    "打开书库 →": "Open wordbooks →",
    "正在生成…": "Generating…",
    "生成中…": "Generating…",
    "暂无词条": "No terms yet",
    "选择词汇书": "Choose wordbook",
    "已选": "Selected",
    "随机 8 词": "Random 8",
    "未查词": "Uncached",
    "允许略过离群词": "Allow skipping outlier words",
    "点击切换难度": "Tap to switch level",
    "点击切换篇幅": "Tap to switch length",
    "生成精读": "Generate reader",
    "约 150 词": "~150 words",
    "约 300 词": "~300 words",
    "约 500 词": "~500 words",
    "刷新中…": "Refreshing…",
    "正在刷新…": "Refreshing…",
    "按订阅源筛选": "Filter by feed",
    "该订阅源暂未拉取到文章。": "No articles fetched for this feed yet.",
    "立即刷新订阅": "Refresh feeds now",
    "库": "LIB",
    "本地已精读": "Saved booklets",
    "删除这篇缓存": "Delete cached booklet",
    "删除": "Delete",
    "← 换一篇": "← Another text",
    "降阶版": "Simplified",
    "原文版": "Original",
    "已遮译文": "Gloss veiled",
    "专注英文": "English focus",
    "导出 PDF": "Export PDF",
    "导读概览": "Overview",
    "“ 整篇主旨": "“ Main takeaway",
    "精读前提示": "Before you read",
    "全篇统一术语": "Consistent glossary",
    "全文导读生成中…": "Generating overview…",
    "正在提炼全文主旨与跨段术语表…": "Extracting main thesis & glossary…",
    "“ 整段意译": "“ Paragraph translation",
    "焦点难句 · 信息结构": "Focus sentence · Structure",
    "句子深拆 ↗": "Sentence breakdown ↗",
    "多风格精翻 ↗": "Multi-style translate ↗",
    "在 talk. 中深入解析": "Explore in talk.",
    "打开意群解析": "Open chunk breakdown",
    "✓ 已收": "✓ Saved",
    "+ 词册": "+ Save",
    "移出词册": "Remove from wordbook",
    "收入 talk. 词册": "Save to talk. wordbook",
    "回正文 ↑": "Back to text ↑",
    "本段精析 ↓": "Notes ↓",
    "🔊 朗读": "🔊 Listen",
    "朗读本段英文": "Read this section aloud",
    "重试本段": "Retry section",
    "重试导读": "Retry overview",
    "正在结合全文语境精读本段…": "Analyzing this section in full context…",
    "全篇语块与词眼总表": "Glossary & key expressions",
    "原": "ORIG",
    "降阶原词还原表": "Simplified-to-original map",
    "30 秒语块回放自测": "30-second recall quiz",
    "核对答案": "Show answer",
    "隐藏答案": "Hide answer",
    "我的一句话笔记": "My one-line note",
    "微型仿写：试着用本篇任意 2 个词眼（如": "Mini-writing: try using any 2 key terms (e.g.",
    "）用英文写一句总结或造句。": ") in a short English summary or sentence.",
    "导出精读本选项": "Export booklet options",
    "导出精读本（A4 矢量 PDF）": "Export booklet (A4 vector PDF)",
    "封面导读": "Cover & overview",
    "焦点难句": "Focus sentences",
    "侧边词注": "Margin notes",
    "自测与总表": "Quiz & index",
    "左侧装订边": "Left binding margin",
    "重新精读": "Re-analyze",
    "打印 / 存为 PDF": "Print / Save PDF",
    "划词与点词联动栏": "Word lookup dock",
    "上拉进入完整词卡抽屉，下拉收起": "Drag up for full entry, down to close",
    "↑ 松手拉起完整词条": "↑ Release for full word entry",
    "↑ 松手拉起完整意群": "↑ Release for full chunk entry",
    "向左扩选一个词": "Expand left one word",
    "向右扩选一个词": "Expand right one word",
    "查词": "Word",
    "拆这句": "Parse sentence",
    "划线": "Highlight",
    "批注": "Note",
    "我的批注": "My notes",
    "加批注": "Add note",
    "删除划线": "Remove highlight",
    "写点批注（可留空）": "Add a note (optional)",
    "阅读排版": "Reading type",
    "阅读排版与批注": "Reading type & notes",
    "字号": "Text size",
    "行距": "Line spacing",
    "字体": "Font",
    "版心": "Column",
    "紧凑": "Compact",
    "舒展": "Airy",
    "跟随主题": "Theme default",
    "无衬线": "Sans",
    "衬线": "Serif",
    "窄栏": "Narrow",
    "恢复默认": "Reset",
    "已删除划线": "Highlight removed",
    "已回到上次读到的位置": "Back where you left off",
    "还没有划线。长按选中文中的词或短语，在底部浮坞点「划线」即可。": "No highlights yet. Long-press a word or phrase, then tap Highlight in the bottom dock.",
    "深入解析 ↗": "Full entry ↗",
    "完整意群 ↗": "Full chunk ↗",
    "完整词条 ↗": "Full word ↗",
    "把词，看透。": "See through every word.",
    "RSS 原文精读": "RSS direct read",
    "点击任意单词或划选短语即可查词": "Tap any word or drag-select a phrase to look up",
    "网页全文直读 · 配置 API 可开启全篇 AI 译注": "Full web article · add an API key for full AI notes",
    "原文直读 · 配置 API 可开启全篇 AI 译注": "Direct read · add an API key for full AI notes",
    "当前为原文直读模式：可直接点选正文中的单词、短语或长句进行解析；在设置中配置模型 API 后即可生成全篇导读、双语意译与边注。": "Direct reading mode: tap any word, phrase, or sentence to inspect it. Configure an API key in Settings to generate a full overview, translation, and margin notes.",
    // --- Settings, Providers, TTS & RSS ---
    "OpenAI 兼容": "OpenAI-compatible",
    "未填地址": "No URL set",
    "选择供应商": "Choose provider",
    "自行填写地址": "Enter URL manually",
    "例如 DeepSeek 主力": "e.g. DeepSeek primary",
    "先获取，或手动填写": "Fetch models, or type manually",
    "填好地址与密钥后点「获取模型」": "Enter Base URL & API key, then tap Fetch models",
    "可选模型": "Available models",
    "先获取模型，再点测试确认能连通。": "Fetch models first, then tap Test to verify.",
    "测试": "Test",
    "编辑模型": "Edit model",
    "+ 添加模型": "+ Add model",
    "编辑": "Edit",
    "未选模型": "No model selected",
    "未命名": "Untitled",
    "还没有可用的模型。点下面添加一个，填好密钥就能查词。": "No model configured yet. Add one below with an API key to look up any word.",
    "演示模式 · 无需密钥": "Demo mode · no key needed",
    "开启深度思考": "Enable extended thinking",
    "允许模型先推理再输出，复杂句子更细致但耗时更长。": "Let the model reason before replying — richer on complex sentences, slower overall.",
    "思考预算（tokens，0 为自动）": "Thinking budget (tokens, 0 = auto)",
    "在这台设备上记住密钥": "Remember API key on this device",
    "仅保存在当前浏览器本机存储，公共设备建议关闭。": "Stored locally in this browser only; turn off on shared devices.",
    "网页直连与 CORS 说明": "Direct browser requests & CORS",
    "部分服务商会用 CORS 拦截网页直连，测试失败不代表密钥有误。把地址换成自建代理可以绕开，也能把真实密钥留在服务端。": "Some providers block direct browser requests via CORS; a failed test may not mean a bad key. Point Base URL to your own proxy to bypass CORS and keep keys server-side.",
    "添加英文外刊或博客 RSS / Atom 订阅源；可固定其中一个到首页展示最新一篇文章，并在「精读」页查看全部文章。": "Add English journal or blog RSS / Atom feeds. Pin one to Home for its latest post, and browse all articles in Reader.",
    "名称（可选）": "Name (optional)",
    "RSS 订阅地址": "RSS feed URL",
    "订阅源名称": "Feed name",
    "已添加的 RSS 订阅源": "Subscribed RSS feeds",
    "刷新": "Refresh",
    "刷新中": "Refreshing",
    "拉取中…": "Fetching…",
    "尚未添加订阅源。未固定或源内暂无文章时，首页不会显示 RSS 栏目。": "No feeds added yet. Home hides the RSS section until a feed is pinned and has articles.",
    "当订阅源只给简短摘要（如 BBC / 外刊源）时，进入精读前自动抓取并提取网页完整正文": "When a feed only includes a short summary (e.g. BBC / journals), auto-fetch the full web article before opening Reader",
    "部分外刊源在浏览器端受 CORS 限制（Android App 端原生直连不受影响）。可填入自建代理前缀，例如": "Some feeds are blocked by browser CORS (the Android app connects directly). Optionally set your proxy prefix, e.g.",
    "或使用": "or use",
    "占位。": "placeholder.",
    "留空表示直接请求": "Leave blank for direct fetch",
    "RSS CORS 代理前缀": "RSS CORS proxy prefix",
    "生成深度": "Entry depth",
    "决定词条释义与搭配详略": "Controls detail of senses & collocations",
    "快速": "Fast",
    "标准": "Standard",
    "深入": "Deep",
    "用于句子拆解与重点标注": "Used for sentence breakdown & key-word picks",
    "中考": "Junior",
    "高考": "Gaokao",
    "四级": "CET-4",
    "六级": "CET-6",
    "考研": "Grad",
    "雅思": "IELTS",
    "托福": "TOEFL",
    "基础词与固定搭配优先": "Core vocabulary & common collocations first",
    "常见高频词与基本句型": "High-frequency words & core patterns",
    "四级核心词与常见从句": "CET-4 vocabulary & common clauses",
    "六级词与复杂修饰": "CET-6 vocabulary & complex modifiers",
    "考研长难句与学术表达": "Long academic sentences & formal phrasing",
    "雅思阅读句式与同义替换": "IELTS reading structures & paraphrases",
    "托福学术句与抽象概念": "TOEFL academic prose & abstract terms",
    "语境寻词输出上限": "Context search output budget",
    "发音引擎": "Speech engine",
    "系统原生": "System native",
    "Qwen 语音": "Qwen TTS",
    "试听": "Test voice",
    "密钥已就绪": "API key ready",
    "需要先配置 Qwen 密钥": "Qwen API key required",
    "还没有可用的 Qwen 密钥。请先在「模型」里填写 Qwen 的 API 密钥。": "No Qwen API key found. Add a Qwen channel in the Model tab first.",
    "密钥只保存在本机；语音请求由浏览器直接发往 Qwen。": "Key stays on this device; speech requests go directly from browser to Qwen.",
    "调用系统朗读，点击即读、无需额外额度": "Uses your device's built-in speech — instant and free",
    "Qwen TTS 模型": "Qwen TTS model",
    "Qwen TTS 音色": "Qwen TTS voice",
    "Qwen TTS 语气指令": "Qwen TTS instruction",
    "全部场景": "All scenes",
    "美式发音": "US English",
    "英式发音": "UK English",
    "中英双语": "Bilingual",
    "默认 · 美音": "Default · US",
    "刷词 · 美音": "Deck · US",
    "口语 · 美音": "Chat · US",
    "职场 · 美音": "Work · US",
    "讲解 · 美音": "Talk · US",
    "故事 · 美音": "Story · US",
    "精读 · 英音": "Read · UK",
    "新闻 · 英音": "News · UK",
    "随笔 · 英音": "Essay · UK",
    "思辨 · 英音": "Debate · UK",
    "双语 · 通用": "Bilingual",
    "Cindy · 亲切陪学": "Cindy · Companion",
    "Cindy · 刷词跟读": "Cindy · Flashcard",
    "Abby · 日常美语": "Abby · Everyday US",
    "Brian · 商务沟通": "Brian · Workplace",
    "David · 公开课讲解": "David · Lecture",
    "Donna · 舒缓夜读": "Donna · Bedtime",
    "Emily · 英伦精读": "Emily · UK Reader",
    "Eric · 新闻播报": "Eric · UK News",
    "Luna · 伦敦随笔": "Luna · London Essay",
    "Luca · 学院思辨": "Luca · UK Debate",
    "龙安欢 · 中英双语": "Longanhuan · Bilingual",
    "美式女声 · 温和清亮，查词与日常例句首选": "US female · warm & clear default for lookup & examples",
    "美式女声 · 咬字干脆利落，适合词册速刷": "US female · crisp articulation for fast deck review",
    "美式女声 · 自然松弛，适合习语与日常对话": "US female · relaxed everyday tone for idioms & chat",
    "美式男声 · 沉稳得体，适合邮件与会议表达": "US male · polished & confident for business & emails",
    "美式男声 · 条理分明，适合长难句与科普": "US male · clear lecture cadence for complex sentences",
    "美式女声 · 柔和沉静，语速略缓适合文学细读": "US female · gentle, unhurried pace for story reading",
    "英式女声 · 从容典雅，贴合外刊长文与书评": "UK female (RP) · poised cadence for intensive reading",
    "英式男声 · 干练客观，贴近 BBC / 经济学人": "UK male (RP) · crisp newsreader delivery",
    "英式女声 · 轻盈知性，适合散文与书信句子": "UK female (RP) · refined literary clarity",
    "英式男声 · 清朗克制，适合观点阐述与长句": "UK male (RP) · measured academic delivery",
    "双语混排自然切换，兼顾中文释义与英文发音": "Smooth bilingual Chinese–English transitions",
    "单词与短语会自动强化音节与重音准确度，不因场景风格而吞音。": "Words & chunks auto-enforce crisp dictionary-grade pronunciation in every scene.",
    "微调模型、音色与语气指令": "Customize model, voice & tone instruction",
    "发音口音筛选": "Voice accent filter",
    "场景语音预设": "Scene voice presets",
    "自定义语音方案名称": "Custom voice preset name",
    "起个名字，存为我的配套方案…": "Name this setup to save as your preset…",
    "存为我的方案": "Save preset",
    "更新方案": "Update preset",
    "删除这个自定义方案": "Delete custom preset",
    "我的 · 美音": "Mine · US",
    "我的 · 英音": "Mine · UK",
    "我的 · 双语": "Mine · Bi",
    "我的 · 自定义": "Mine · Custom",
    "Qwen 语音失败，已回退系统语音：": "Qwen TTS failed; fell back to system speech: ",
    "未知错误": "Unknown error",
    "语境寻词联网搜索": "Web search in Find the Wording",
    "当前模型暂不支持内置联网 · 仅适用于 Qwen（3.7/3.8-flash 等）、DeepSeek（deepseek-flash / v4）、Gemini 与 Claude": "Not supported on current model · works with Qwen (3.7/3.8-flash, etc.), DeepSeek (deepseek-flash / v4), Gemini & Claude",
    "当前模型暂不支持内置联网搜索": "Built-in web search is not supported on this model",
    "开启联网搜索": "Enable web search",
    "关闭联网搜索": "Disable web search",
    "已关闭联网搜索": "Web search disabled",
    "千问联网搜索 (enable_search)": "Qwen Web Search (enable_search)",
    "DeepSeek 联网搜索 (deepseek_web_search)": "DeepSeek Web Search (deepseek_web_search)",
    "Gemini 联网搜索 (google_search)": "Gemini Web Search (google_search)",
    "Claude 联网搜索 (web_search)": "Claude Web Search (web_search)",
    "正在联网检索…": "Searching the web…",
    "正在思考…": "Thinking…",
    "深度思考中…": "Thinking deeply…",
    "正在联网检索最新语境与用法…": "Searching the web for up-to-date usage & context…",
    "正在联网查证并深度思考…": "Searching the web & reasoning…",
    "模型正在深度思考…": "Model is thinking…",
    "当前网关不支持联网参数，已回退普通模式…": "Gateway rejected web search; continuing normally…",
    "思考过程": "Thinking",
    "已联网": "Web searched",
    "未触发联网": "No web search",
    "预加载 · 例句风格": "Prefetch · Example voice",
    "预加载二级词条": "Prefetch related words",
    "仅切换界面文字，词条解析保持双语": "Switches UI chrome only; entries stay bilingual",
    "点选即切换": "Tap to switch",
    "词条底部显示模型与耗时脚注": "Show model & timing footer on entries",
    "缓存提示方式": "Cache indicator",
    "虚线未缓存 · 实线已缓存": "Dashed = uncached · Solid = cached",
    "边框": "Borders",
    "三角标": "Corner badge",
    "永久保留": "Kept indefinitely",
    "主题库": "Themes",
    "缓存管理": "Manage cache",
    "导出 JSON": "Export JSON",
    "导入 JSON": "Import JSON",
    "句子分析缓存": "Sentence analysis cache",
    "清空句子": "Clear sentences",
    "主题词展库": "Theme salon archive",
    "清空主题库": "Clear themes",
    "脱敏日志 · 排障用": "Redacted log · for debugging",
    "只记录请求类型、字符数与错误文本；密钥、令牌和长串已脱敏。出问题时复制它发给开发者。": "Logs request types, sizes, and errors only; API keys and tokens are redacted.",
    "记录全量性能打点（含打开词条、滑词、长任务与输入延迟）、请求类型与错误；密钥和令牌已脱敏。排障时可直接导出完整日志文件。": "Logs full performance traces (word opens, deck swipes, long tasks, input delay), request types, and errors; API keys and tokens are redacted. Export the full log file for troubleshooting.",
    "导出全量日志": "Export full log",
    "导出失败，请改用复制诊断": "Export failed — try Copy diagnostics instead",
    "清空日志": "Clear log",
    "安装到主屏幕": "Install to Home Screen",
    "设置分类": "Settings tabs",
    "· 更改自动保存": "· Changes save automatically",
    "· 正在保存…": "· Saving…",
    "更改自动保存": "Changes save automatically",
    "正在保存…": "Saving…",
    "已自动保存": "Saved",
    "自定义": "Custom",
    "自定义（OpenAI 兼容）": "Custom (OpenAI-compatible)",
    "我的配置": "My profile",
    // --- History, Wordbooks, Cache, Share & Status ---
    "历史与书库": "History & Wordbooks",
    "最近翻译": "Recent translations",
    "清空翻译记录": "Clear translations",
    "清空词典记录": "Clear lookups",
    "清空寻词记录": "Clear chat history",
    "还没有翻译记录。": "No translations yet.",
    "译一句，它会在这里等你。": "Translate a line and it will appear here.",
    "还没有查询记录。": "No lookup history yet.",
    "查一个词，它会在这里等你。": "Look up a word and it will appear here.",
    "还没有语境寻词记录。": "No context search threads yet.",
    "问一次 AI，对话会自动留在这里。": "Ask AI once and the thread will be saved here.",
    "删除对话": "Delete thread",
    "语境速查": "In context",
    "正在结合语境速查…": "Checking in context…",
    "搭配": "Pattern",
    "句中长按": "In context",
    "句中搭配": "Pattern",
    "查看意群": "View chunk",
    "查看完整词条": "Full entry",
    "语境气泡暂时加载失败": "Quick gloss failed",
    "未配置模型，已显示本地释义": "Local gloss (no API configured)",
    "未配置模型 API，可点右上角查看词条": "No API configured — tap top-right for full entry",
    "撤销": "Undo",
    "已恢复这条寻词记录": "Thread restored",
    "已恢复寻词记录": "Chat history restored",
    "新建主题词汇书": "New wordbook",
    "例如：科技与产品、外刊高频": "e.g. Tech & Product, Press Picks",
    "创建分册": "Create",
    "重命名分册": "Rename wordbook",
    "保存名称": "Save",
    "请输入分册名称": "Enter a book name",
    "确认删除": "Delete",
    "确认归回": "Reset all",
    "词汇书库模块未加载。": "Wordbooks module not loaded.",
    "句本": "Sentences",
    "词册": "Wordbooks",
    "还没有收藏的句子。": "No saved sentences yet.",
    "在句子拆解页点书签，它们会收拢在这里。": "Bookmark any sentence analysis to collect it here.",
    "移出句本": "Remove from sentences",
    "本机已有句子分析缓存": "Sentence analysis cached locally",
    "未分析（点开按需解析）": "Not analyzed yet (tap to analyze)",
    "密集书库": "Core Wordbook",
    "导入分册": "Imported Book",
    "+ 新建": "+ New",
    "批量导入": "Batch import",
    "未分类": "Default",
    "AI 分册": "AI sort",
    "分册中…": "Sorting…",
    "导入词条": "Import terms",
    "导出 .txt": "Export .txt",
    "重命名": "Rename",
    "删除分册": "Delete book",
    "换册": "Move",
    "移到其他分册": "Move to another book",
    "移出本册": "Remove from book",
    "本机已有词条缓存": "Cached locally",
    "未查词（点开按需查询）": "Not cached yet (fetches on tap)",
    "取消": "Cancel",
    "关闭导入": "Close import",
    "每行一词，或粘贴 CSV / JSON 备份": "One term per line, or paste CSV / JSON backup",
    "选择文件": "Choose file",
    "AI 提取": "AI extract",
    "提取中…": "Extracting…",
    "导入": "Import",
    "知道了": "Got it",
    "本册词条已全部缓存": "All terms in this book are cached",
    "正在加载：": "Loading: ",
    "失败词条：": "Failed: ",
    "词册批量加载进度": "Wordbook batch load progress",
    "本机数据": "Local data",
    "缓存与空间": "Cache & storage",
    "语音": "Audio",
    "合计": "Total",
    "已缓存词条": "Cached entries",
    "只存本机 IndexedDB；导出不含音频。": "Stored locally in IndexedDB; exports exclude audio.",
    "还没有缓存词条。查一个模型词条后，它会出现在这里。": "No cached entries yet. Look up a word with a model to see it here.",
    "清空词条": "Clear entries",
    "清空语音": "Clear audio",
    "单词详解": "Word detail",
    "词义速览": "Quick gloss",
    "这个词来自当前词条的关联词。": "Related to the current entry.",
    "演示词条。连接模型后可补全。": "Demo entry. Connect a model for the full breakdown.",
    "挑几段放进图片；标题和释义始终保留。": "Choose sections to include; headword and gloss are always kept.",
    "生成分享图": "Generate share image",
    "正在排版分享图…": "Composing share card…",
    "保存图片": "Save image",
    "系统分享": "System share",
    "调整内容": "Adjust sections",
    "这一页暂时生成不了分享图": "Unable to generate a share card for this page.",
    "分享图预览": "Share image preview",
    "搭配": "Collocations",
    "同根": "Family",
    "改判颗粒度": "Switch lookup type",
    "寻词": "Context",
    "正在整理": "Preparing",
    "正在理解句子": "Analyzing sentence",
    "正在辨认意群": "Analyzing chunk",
    "正在挑选说法": "Finding wording",
    "正在查询单词": "Looking up word",
    "正在读这句话": "Reading the sentence",
    "找出真正重要的词": "Spotting key words",
    "整理语气与含义": "Unpacking tone & meaning",
    "正在辨认这个意群": "Identifying the chunk",
    "拆开它的槽位": "Mapping its slots",
    "找出关键的那个词": "Finding the key word",
    "正在读你描述的场景": "Reading your context",
    "翻找贴切的表达": "Searching natural phrasings",
    "把候选写进手记": "Drafting candidates",
    "正在理解词义": "Understanding senses",
    "收集同根词": "Gathering word family",
    "寻找自然例句": "Finding natural examples",
    "离线演示": "Offline demo",
    "单词尚未收录": "Word not in demo",
    "意群尚未收录": "Chunk not in demo",
    "句子尚未收录": "Sentence not in demo",
    "还没连上模型": "No model connected",
    "离线词库还没收录。": "Not in the offline demo.",
    "离线词库很小。连接模型后，可以查任何单词，连带近义词、反义和例句。也可以先看下面的示例。": "The offline demo is small. Connect a model to look up any word with synonyms, antonyms, and examples — or try a sample below.",
    "离线词库很小。连接模型后，可以拆开任何固定搭配，看它的槽位与来历。也可以先看下面的示例。": "The offline demo is small. Connect a model to unpack any phrase's slots and origin — or try a sample below.",
    "离线词库很小。连接模型后，可以把任何句子拆成重点词，读懂语气与结构。也可以先看下面的示例。": "The offline demo is small. Connect a model to break down any sentence's structure and tone — or try a sample below.",
    "离线词库很小。连接模型后，可以用一句中文描述，找到最贴切的英文说法。也可以先看下面的示例。": "The offline demo is small. Connect a model to find the exact English phrasing for any context — or try a sample below.",
    "先看示例": "Try a sample",
    "模型请求": "Model request",
    "请求中断": "Request interrupted",
    "这次没接住。": "That request didn't come through.",
    "模型请求没有完整返回。浏览器直连常会被 CORS 拦截；可以把 API 地址换成你自己的代理。": "The model response was interrupted. Browser requests are often blocked by CORS — try pointing Base URL to your own proxy.",
    "模型请求没有完整返回。请检查接口地址、模型名和密钥，然后再试一次。": "The model response was interrupted. Check your Base URL, model name, and API key, then retry.",
    "模型设置": "Model settings",
    "复制诊断": "Copy diagnostics",
    "使用演示词条": "Use demo entry",
    "正在生成完整词条": "Generating full entry",
    "正在生成本层词条": "Generating entry layer",
    "本层词条未缓存": "Layer not cached",
    "词册速刷": "Wordbook deck",
    "词汇书库": "Wordbook library",
    "正在排版分享图…": "Composing share card…",
    "还没生成过这个词。": "This word hasn't been generated yet.",
    "Talk 的词义由模型实时生成。连接模型后，": "Talk generates entries live with a model. Once connected, ",
    "会补全中文释义、音标、同根词、近反义词和词源。": " will load with senses, phonetics, word family, synonyms, antonyms, and origin.",
    "这一层没生成出来。": "This layer didn't finish loading.",
    "模型没有完成这个子词条。可以重试，或检查模型设置。": "The model couldn't complete this nested entry. Retry or check your model settings.",
    "重试这一层": "Retry this layer",
    "正在分段返回": "Streaming response",
    "正在整理译文…": "Drafting translation…",
    "正在整理第一段…": "Drafting first section…",
    "上一个词": "Previous term",
    "下一个词": "Next term",
    // --- Toasts, confirms & status notices ---
    "已复制": "Copied",
    "这个浏览器不允许复制": "Clipboard copy blocked by this browser",
    "正文已复制": "Reply copied",
    "已复制这个版本": "Version copied",
    "复制失败": "Copy failed",
    "已开启先英后中 · 轻点中文可掀开": "L2-first enabled · tap veiled glosses to reveal",
    "已恢复常规双语显示": "Standard bilingual view restored",
    "先输入一个单词或一句话": "Enter a word or sentence first",
    "已移出词汇书库": "Removed from wordbooks",
    "已收入「密集书库」": "Saved to Core Wordbook",
    "已安装到主屏幕": "Installed to Home Screen",
    "已加入输入框": "Inserted into input",
    "未找到该篇文章，请先刷新订阅": "Article not found — refresh feeds first",
    "刷新失败": "Refresh failed",
    "设置已保存": "Settings saved",
    "已切换到演示模式": "Switched to demo mode",
    "先填 Base URL": "Enter Base URL first",
    "地址与模型都要填": "Enter both Base URL and model",
    "模型已保存": "Model saved",
    "已恢复默认例句风格": "Example voice reset to defaults",
    "诊断日志已复制（已脱敏）": "Diagnostics copied (redacted)",
    "复制失败，可在设置里手动查看": "Copy failed — view in Settings manually",
    "运行日志已清空": "Diagnostics log cleared",
    "请用浏览器菜单安装到主屏幕": "Use your browser menu to install",
    "请输入 RSS 订阅地址": "Enter an RSS feed URL",
    "添加失败": "Failed to add feed",
    "已固定到首页（有文章时自动展示）": "Pinned to Home (shown when articles load)",
    "已取消首页固定": "Unpinned from Home",
    "正在刷新全部 RSS 订阅…": "Refreshing all RSS feeds…",
    "已删除该订阅源": "Feed removed",
    "已保存 RSS 代理前缀": "RSS proxy prefix saved",
    "已清空 RSS 代理前缀": "RSS proxy prefix cleared",
    "已开启自动抓取网页正文": "Auto-fetch full web article enabled",
    "已关闭自动抓取，仅使用 RSS 原文/摘要": "Auto-fetch disabled — using RSS feed text only",
    "先连接模型，才能按主题换例句。": "Connect a model to refresh themed examples.",
    "已按当前主题换了一批例句": "Examples refreshed for current theme",
    "删除这个词的本地缓存？相关拼写也会一起删除。": "Delete the local cache for this word? Related spelling variants will also be removed.",
    "已删除这条缓存": "Cached entry deleted",
    "没有找到对应缓存": "No matching cache found",
    "已删除这份意群缓存": "Cached chunk deleted",
    "已删除这条句子缓存": "Cached sentence deleted",
    "句子缓存已清除": "Sentence cache cleared",
    "词条缓存已清除": "Entry cache cleared",
    "清空所有已生成的语音缓存？": "Clear all cached TTS audio?",
    "语音缓存已清空": "Audio cache cleared",
    "主题库已清空": "Theme archive cleared",
    "未连接模型，先在设置里接入模型": "No model connected — configure one in Settings",
    "已印好一版，存入主题库": "New edition created & archived",
    "主题库里还没有缓存": "No archived themes yet",
    "先输入一句中文或英文": "Enter a sentence first",
    "至少选择一个风格": "Select at least one style",
    "上一条还在生成中，点右侧方块可停止": "Still generating — tap the stop button on the right",
    "已删除这条寻词记录": "Thread deleted",
    "已清空寻词记录": "Chat history cleared",
    "先试着写半句话，哪怕中英混写也行": "Try writing a line first — mixed languages are fine",
    "这一页还没有可分享的内容": "Nothing to share on this page yet",
    "这台设备不支持系统分享，请用「保存图片」": "System share unavailable — use Save image instead",
    "分享没有完成，可以保存图片再发": "Share cancelled — you can save the image instead",
    "图片已保存到相册": "Image saved to gallery",
    "保存图片失败，请重试": "Could not save image — please try again",
    "还没有可导出的词条缓存": "No cached entries to export yet",
    "已移出本册": "Removed from book",
    "已重命名": "Renamed",
    "新建主题词汇书名称（如：科技与产品、外刊高频）": "New wordbook name (e.g. Tech & Product, Journals)",
    "重命名词汇书": "Rename wordbook",
    "请先粘贴词表或选择文件": "Paste a word list or choose a file first",
    "请先粘贴一段包含英文词句的文本": "Paste text containing English words first",
    "请先在设置中配置模型 API": "Configure a model API in Settings first",
    "未从文本中提取到可收录的英文词条": "No English vocabulary terms found in text",
    "这本词册为空": "This wordbook is empty",
    "分册完成 · 0 丢失": "Sorted · 0 lost",
    "已暂停后台加载": "Batch loading paused",
    "正在重试失败词条": "Retrying failed terms",
    "已移出收藏词册": "Removed from bookmarks",
    "收藏词册为空": "No bookmarks yet",
    "收藏词册已清空": "Bookmarks cleared",
    "记录已清空": "History cleared",
    "翻译记录已清空": "Translation history cleared",
    "词典记录已清空": "Dictionary history cleared",
    "正在自动抓取原文正文…": "Fetching full web article…",
    "已抓取完整正文，正在进入精读…": "Full article fetched — opening Reader…",
    "请先在设置中配置模型 API Key，或点「载入外刊示例」离线体验": "Add a model API key in Settings, or load the sample article offline",
    "已载入外刊精读示例（免 API Key）": "Sample article loaded (no API key needed)",
    "单篇文章最多选 20 个词，保证自然流畅": "Pick up to 20 words per article for natural flow",
    "这本词册里的词都已查过缓存了": "All terms in this book are already cached",
    "先勾选几个想练的词，或点「随机 8 词」": "Select a few words first, or tap Random 8",
    "请先在右上角设置中配置模型 API": "Configure a model API in Settings first",
    "未找到该篇文章，请刷新订阅重试": "Article not found — refresh feeds and retry",
    "先粘贴英文文章，或点「载入外刊示例」": "Paste an English article or load the sample first",
    "已删除该篇精读缓存": "Cached booklet deleted",
    "已清空本地精读库": "Local booklet library cleared",
    "尚未配置模型 API，可点右侧打开内置词库": "No model API set — tap the right button for built-in entries",
    "语境速查暂时失败，可点「深入解析」查看完整词条。": "Quick gloss failed — tap Full entry for the complete breakdown.",
    "当前环境无法加密存储，密钥仅保留在本次会话": "Encrypted storage unavailable — API key kept for this session only",
    "填入密钥，或把地址指向本地服务。": "Enter an API key or point Base URL to a local server.",
    "正在获取模型…": "Fetching models…",
    "没有取到模型；可以手动填写模型名。": "No models returned — you can type a model ID manually.",
    "正在测试…": "Testing…",
    "正在请求 Qwen 语音…": "Requesting Qwen TTS…",
    "正在使用设备系统语音": "Using device system speech",
    "Qwen 语音已就绪": "Qwen TTS ready",
    "桌面小组件与早安推送": "Home widgets & morning push",
    "早安每日一词推送": "Morning daily word push",
    "APK · 离线": "APK · Offline",
    "每日一词早安推送": "Morning daily word notification",
    "默认关闭；开启后每天按设定时间发送本地通知，点通知直达词条（离线可用）": "Off by default; sends an offline local notification daily at your chosen time and opens the entry on tap",
    "推送时间": "Delivery time",
    "默认 08:00 · 到点推送当日词条与核心释义": "Default 08:00 · Sends today’s word and core gloss",
    "发送测试通知": "Send test notification",
    "桌面词册卡默认书库": "Default wordbook for widget",
    "新添加词册小组件（2×2 / 4×2）的默认书库；每个小组件可长按或点书名独立换册，并直接上下滑动翻词": "Default deck for new 2×2 / 4×2 wordbook widgets; long-press or tap the deck name on any widget to rebind, and swipe directly to flip words",
    "自动（首个非空词册）": "Auto (first non-empty deck)",
    "当前为网页环境：偏好会保存，安装 Android APK 后自动启用桌面小组件与本地早安通知。": "Web preview: preferences are saved; Android homescreen widgets and local morning notifications activate in the APK.",
    "当前为网页环境：偏好会保存，安装 Android APK 后自动启用本地早安通知。": "Web preview: preferences are saved; local morning notifications activate in the Android APK.",
    "已发送今日一词测试通知": "Test daily word notification sent",
    "请在系统弹窗中允许通知权限": "Please allow notifications in the system prompt",
    "请在系统设置中为 talk. 开启通知权限": "Please enable notifications for talk. in Android settings",
    "仅在 Android APK 中支持本地系统通知": "Local system notifications are only supported in the Android APK",
    "未在词库中找到该词册，已打开全部词册": "Deck not found — opened all wordbooks",
    "已开启每日一词通知权限": "Daily word notifications enabled",
    "小组件绑定词册": "Widget default wordbook",
    "快捷时间": "Quick delivery times",
    "早安推送时间": "Morning delivery time",
    "换模型或音色重新生成一次朗读": "Regenerate audio with an alternate model or voice",
    "朗读例句（长按可换模型/音色重生成）": "Read example aloud (long-press to regenerate with another model/voice)",
    "当前环境不支持系统语音，请切换 Qwen 语音。": "System speech is unavailable in this environment — switch to Qwen TTS.",
    "设备未就绪系统语音引擎，可在系统设置检查文字转语音或切换 Qwen 语音。": "System TTS engine is unavailable — check Text-to-Speech in Android settings or switch to Qwen TTS.",
    "正在为该词义生成例句…": "Generating example for this sense…",
    "连接模型后可点击生成该词义的专属例句。": "Connect a model to generate an example for this sense on demand.",
    "例句生成失败，请稍后重试。": "Could not generate an example — please try again.",
    "朗读义项例句": "Read sense example aloud",
    "复制义项例句": "Copy sense example",
    "补义项例句": "Fill sense examples",
    "正在补全：": "Filling: ",
    "义项例句补全失败": "Sense example batch failed",
    "本册义项例句已全部齐备": "All sense examples in this deck are ready",
    "义项例句批处理": "Sense examples batch"
  };

  // Reverse lookup is only a fallback for nodes that were never translated by
  // this instance; WeakMaps below restore the exact original Chinese wording.
  const EN_TO_ZH = {};
  for (const [zh, en] of Object.entries(DICT)) {
    if (!(en in EN_TO_ZH)) EN_TO_ZH[en] = zh;
  }

  const SKIP = [
    "input",
    "textarea",
    "[contenteditable]",
    ".reverse-markdown",
    ".reverse-bubble",
    ".sentence-stage",
    ".translation-text",
    ".sense-zh",
    ".sense-en",
    ".example-en",
    ".example-zh",
    ".example-source",
    ".word-gloss",
    ".word-short",
    ".hero-note",
    ".insight",
    ".summary-card",
    ".word-title",
    ".chunk-title",
    ".model-raw",
    ".practice-natural-en",
    ".practice-alt-en",
    ".practice-your-text",
    ".rss-dispatch-title",
    ".rss-dispatch-excerpt",
    ".reader-rss-article-title",
    ".reader-rss-article-summary",
    ".pdf-en-prose",
    ".pdf-zh-body",
    ".pdf-summary-text",
    ".pdf-note-zh",
    ".pdf-note-nuance",
    ".pdf-focus-en",
    ".pdf-focus-why",
    ".pdf-term-zh",
    ".pdf-term-note",
    ".pdf-orig-note",
    ".pdf-cloze-prompt",
    ".pdf-tip-list",
    ".reader-recent-title",
    ".wb-term-text",
    ".history-item-title",
    ".poster-title",
    ".poster-subtitle",
    ".poster-lead-gloss",
    ".poster-lead-why",
    ".poster-col-gloss",
    ".poster-col-why"
  ].join(", ");

  let lang = DEFAULT_LANG;
  let observer = null;
  let timer = 0;

  // Preserve exact original text/attributes per node so ZH -> EN -> ZH is 100%
  // lossless even when multiple Chinese labels share one English translation or
  // match dynamic regex PATTERNS.
  const origText = new WeakMap();
  const origAttrs = new WeakMap();

  const PATTERNS = [
    [/^(\d+) 个义项$/, "$1 senses"],
    [/^(\d+) 条例句$/, "$1 examples"],
    [/^(\d+) 条$/, "$1 entries"],
    [/^(\d+) 个字?$/, "$1 chars"],
    [/^(\d+) 字$/, "$1 chars"],
    [/^(\d+) 词$/, "$1 terms"],
    [/^(\d+) 句$/, "$1 sentences"],
    [/^(\d+) 句 · (\d+) 处$/, "$1 sentences · $2 marks"],
    [/^§(\d+) · 定位原文$/, "§$1 · Jump to passage"],
    [/^(\d+) 处划线$/, "$1 highlights"],
    [/^换一段 (\d+)\/(\d+)$/, "Passage $1/$2"],
    [/^已高亮 (\d+) 处表达，点击完成阅读后可在文末一键结合句子理解。$/, "$1 highlights saved. Tap Finish reading to explain them in context."],
    [/^(\d+) 篇$/, "$1 articles"],
    [/^(\d+) 节$/, "$1 sections"],
    [/^(\d+) 个$/, "$1 items"],
    [/^(\d+) 篇缓存$/, "$1 cached"],
    [/^(\d+) 个重点词$/, "$1 key words"],
    [/^(\d+) 个可用模型$/, "$1 models available"],
    [/^(\d+) 篇文章$/, "$1 articles"],
    [/^(\d+) 组词单$/, "$1 sets"],
    [/^刚刚$/, "just now"],
    [/^(\d+) 分钟前$/, "$1 min ago"],
    [/^(\d+) 小时前$/, "$1 h ago"],
    [/^(\d+) 天前$/, "$1 d ago"],
    [/^(\d+) · 日常$/, "$1 · everyday"],
    [/^(\d+) · 正式$/, "$1 · formal"],
    [/^(\d+) · 文学$/, "$1 · literary"],
    [/^(\d+) · 口语$/, "$1 · informal"],
    [/^(\d+) · 技术$/, "$1 · technical"],
    [/^(\d+) · 词册$/, "$1 · wordbook"],
    [/^(\d+) · 每日$/, "$1 · daily"],
    [/^(?:主题词展|主题索引|主题档案|票册|选刊特辑) · No\. (\d+) \/ (\d+)$/, "Theme salon · No. $1 / $2"],
    [/^(\d+) (?:版在展览|版在索引|份在档|张在册|页在册) · (?:库中|档案|库存|藏页) (\d+) [版份张页]$/, "$1 on display · $2 in archive"],
    [/^个主题 · 展览 (\d+) \/ (\d+)$/, "themes · on display $1 / $2"],
    [/^(\d+) 套主题 · 展览 (\d+)\/(\d+) · 共 (\d+) 词$/, "$1 decks · display $2/$3 · $4 words"],
    [/^共 (\d+) 个词。数据库保留全部主题；首页展览队列最多 (\d+) 版，换入新版只会移出最早一版，不删除数据库。$/, "$1 words total. All decks stay in IndexedDB; Home rotates up to $2 editions without deleting older ones."],
    [/^数据库共 (\d+) 版。选一个不在展览队列里的主题，会替换掉队列里最早的一版，但不会删除数据库。$/, "$1 editions in archive. Picking an off-display deck rotates it onto Home without deleting any."],
    [/^(\d+) 词 · (\d{2}-\d{2}) · 展览中$/, "$1 words · $2 · on display"],
    [/^(\d+) 词 · (\d{2}-\d{2})$/, "$1 words · $2"],
    [/^(\d+) 词 · 展览中$/, "$1 words · on display"],
    [/^(\d+) 词$/, "$1 words"],
    [/^单词 · (.+)$/, "Word · $1"],
    [/^意群 · (习语|动词短语|固定搭配|词块骨架)$/, (_, f) => `Chunk · ${DICT[f] || f}`],
    [/^意群 · (fast|standard|deep) · (.+)$/, "Chunk · $1 · $2"],
    [/^第 (\d+) 层 · 从「(.+)」 · (.+)$/, (_, d, o, r) => `Layer ${d} · from “${o}” · ${DICT[r] || r}`],
    [/^第 (\d+) 层 · 从「(.+)」$/, "Layer $1 · from “$2”"],
    [/^第 (\d+) 层$/, "Layer $1"],
    [/^句子 (\d+)$/, "Sentence $1"],
    [/^(主干|从句|短语|修饰|结构) · 第 (\d+) 层$/, (_, k, d) => `${DICT[k] || k} · Layer ${d}`],
    [/^(.+) 词条，第 (\d+) 层$/, "$1 entry, layer $2"],
    [/^(.+) 词册速刷，第 (\d+) 层$/, "$1 wordbook deck, layer $2"],
    [/^已主动用过 (\d+) 次$/, "Practiced $1×"],
    [/^用「(.+)」造半句你的话（可中英混写）…$/, "Write a line using “$1” (mixed languages OK)…"],
    [/^用 (.+) 造句$/, "Write a sentence with $1"],
    [/^打开 (.+)$/, "Open $1"],
    [/^查看 (.+)$/, "View $1"],
    [/^探索(.+)$/, "Explore $1"],
    [/^查看(.+)版本的搭配与知识点$/, (_, s) => `View ${DICT[s] || s} collocations & notes`],
    [/^历史记录 \((\d+)\)$/, "History ($1)"],
    [/^最近翻译 \((\d+)\)$/, "Translations ($1)"],
    [/^词汇书库 \((\d+)\)$/, "Wordbooks ($1)"],
    [/^词册 \((\d+)\)$/, "Words ($1)"],
    [/^句本 \((\d+)\)$/, "Sentences ($1)"],
    [/^(\d+) 句$/, "$1 sentences"],
    [/^最近查询 \((\d+)\)$/, "Recent ($1)"],
    [/^寻词记录 \((\d+)\)$/, "Context chats ($1)"],
    [/^(单词|句子|翻译) · (.+)$/, (_, k, rest) => `${DICT[k] || k} · ${swapToEn(rest)}`],
    [/^(\d+) 轮对话 · (.+) · 当前$/, (_, n, rest) => `${n} turns · ${swapToEn(rest)} · Current`],
    [/^(\d+) 轮对话 · (.+)$/, (_, n, rest) => `${n} turns · ${swapToEn(rest)}`],
    [/^(\d+) 本分册 · (\d+) 词$/, "$1 books · $2 terms"],
    [/^(.+) · (\d+) 词$/, (_, name, n) => `${DICT[name] || name} · ${n} terms`],
    [/^(.+)（(\d+) 词）$/, (_, name, n) => `${DICT[name] || name} (${n} terms)`],
    [/^已缓存 (\d+) 词$/, "$1 cached"],
    [/^加载中 (\d+)\/(\d+)$/, "Loading $1/$2"],
    [/^后台加载中 · (\d+)\/(\d+)$/, "Batch loading · $1/$2"],
    [/^已暂停 · 已完成 (\d+)\/(\d+)$/, "Paused · $1/$2 done"],
    [/^加载失败 · 0\/(\d+)$/, "Load failed · 0/$1"],
    [/^加载完成 · 成功 (\d+)，失败 (\d+)$/, "Done · $1 ok, $2 failed"],
    [/^加载完成 · 已缓存 (\d+)\/(\d+)$/, "Done · $1/$2 cached"],
    [/^失败 (\d+)$/, "$1 failed"],
    [/^重试失败 \((\d+)\)$/, "Retry failed ($1)"],
    [/^分批后台加载本册未缓存的 (\d+) 个词条$/, "Batch-load $1 uncached terms in the background"],
    [/^导入到「(.+)」$/, (_, n) => `Import to “${DICT[n] || n}”`],
    [/^「(.+)」暂无词条$/, (_, n) => `No terms in “${DICT[n] || n}” yet`],
    [/^已选 (\d+) \/ (\d+)$/, "Selected $1 / $2"],
    [/^正在写成 (\d+) 个英文版本…$/, "Drafting $1 English versions…"],
    [/^这次没有翻完：(.+)$/, "Translation failed: $1"],
    [/^(\d+) 词 · (\d+) 节$/, "$1 words · $2 sections"],
    [/^(\d+) 词 · (\d+) 节 · 约 (\d+) 分钟精读 · 按 (.+) 取词$/, (_, w, s, m, lvl) => `${w} words · ${s} sections · ~${m} min read · ${DICT[lvl] || lvl} level`],
    [/^生成精读 \((\d+)\)$/, "Generate reader ($1)"],
    [/^(\d+) 个订阅源 · 共 (\d+) 篇文章$/, "$1 feeds · $2 articles"],
    [/^(\d+) 个订阅源 · 暂无缓存文章$/, "$1 feeds · no cached articles"],
    [/^(\d+) 源 · (\d+) 篇$/, "$1 feeds · $2 articles"],
    [/^全部 \((\d+)\)$/, "All ($1)"],
    [/^(.+) · 精读本$/, "$1 · Reader"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · §(\d+) 精析$/, "WUNDERMIKU.GITHUB.IO/TALK · §$1 NOTES"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · §(\d+) 正文$/, "WUNDERMIKU.GITHUB.IO/TALK · §$1 TEXT"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · 导读$/, "WUNDERMIKU.GITHUB.IO/TALK · OVERVIEW"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · 词表$/, "WUNDERMIKU.GITHUB.IO/TALK · GLOSSARY"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · 自测与笔记$/, "WUNDERMIKU.GITHUB.IO/TALK · QUIZ & NOTES"],
    [/^WUNDERMIKU\.GITHUB\.IO\/TALK · (.+) · 精读本$/, "WUNDERMIKU.GITHUB.IO/TALK · $1 · READER"],
    [/^§(\d+) 精析$/, "§$1 Notes"],
    [/^第 (\d+) 节$/, "Section $1"],
    [/^提示：(.+)$/, "Hint: $1"],
    [/^原文：(.+)$/, "Original: $1"],
    [/^本段精读失败：(.+)$/, "Section failed: $1"],
    [/^导读生成失败：(.+)$/, "Overview failed: $1"],
    [/^正在结合本句语境速查「(.+)」…$/, "Looking up “$1” in context…"],
    [/^打印弹窗中请勾选「背景图形」，即可完整保留当前主题（(.+)）的纸底与高亮。$/, "Enable “Background graphics” in the print dialog to keep the $1 theme paper tint and highlights."],
    [/^(.+) · 原文精读$/, "$1 · Direct read"],
    [/^(.+) · 拉取中…$/, "$1 · Fetching…"],
    [/^(.+) · (\d+) 篇文章$/, "$1 · $2 articles"],
    [/^已配置(?:模型)? · (.+)$/, (_, m) => `Configured · ${DICT[m] || m}`],
    [/^(.+) · 推荐$/, "$1 · Recommended"],
    [/^(.+) 的例句风格$/, "$1 example voice"],
    [/^词页出现后，在后台生成最多 (\d+) 个相关词；会额外消耗模型额度。$/, "Prefetch up to $1 related words in the background; uses extra model tokens."],
    [/^当前 (\d+) 条，按原文、深度与水平区分$/, "$1 cached, keyed by text, depth, and level"],
    [/^(.+) · 永久保留$/, "$1 · kept indefinitely"],
    [/^本机可用配额 ([^；]+)；书库、词条、寻词与精读均存 IndexedDB。$/, (_, q) => `Available quota ${q.replace(" · 已开启持久化", " · persistent")}; wordbooks, entries, chats & booklets are stored in IndexedDB.`],
    [/^平均 ([^/]+)\/词条 · 词条、句子、寻词、翻译与精读均不限数量与时长，仅在手动清空时删除。$/, "Avg $1/entry · unlimited entries, sentences, chats, translations & booklets until cleared manually."],
    [/^只显示最近 (\d+) 条，共 (\d+) 条。$/, "Showing latest $1 of $2 entries."],
    [/^缓存状态：(.+)$/, (_, s) => `Cache status: ${swapToEn(s)}`],
    [/^本页 (\d+) 个相关词已缓存$/, "$1 related words cached"],
    [/^正在预加载 (\d+)\/(\d+) 个相关词$/, "Prefetching $1/$2 related words"],
    [/^预加载未完成 · (\d+)\/(\d+) 个相关词已缓存$/, "Prefetch incomplete · $1/$2 cached"],
    [/^预加载已关闭 · (\d+)\/(\d+) 个相关词已缓存$/, "Prefetch off · $1/$2 cached"],
    [/^正在分段返回 · 模型已返回 ([\d,]+) 字$/, "Streaming · $1 chars received"],
    [/^已丢弃跑偏词条「(.+)」，$/, "Discarded off-target entry “$1”, "],
    [/^正在重查「(.+)」…$/, "Re-checking “$1”…"],
    [/^整理前 (\d+) 词 · 正在分批归类（(\d+)\/(\d+)）…$/, "Before sorting: $1 words · classifying batch $2/$3…"],
    [/^整理前 (\d+) 词 · 正在分批归类（(\d+)\/(\d+)，共 (\d+) 词）…$/, "Before sorting: $1 words · batch $2/$3 ($4 words)…"],
    [/^(.+) 主题 · (单词|意群|句子)$/, (_, th, k) => `${th} theme · ${DICT[k] || k}`],
    [/^(.+) · (单词|意群|句子)$/, (_, th, k) => `${th} · ${DICT[k] || k}`],
    [/^talk\. · (.+)$/, (_, right) => `talk. · ${DICT[right] || right}`],
    [/^(.+) · (No\. \d+ \/ \d+)$/, (_, left, right) => `${DICT[left] || left} · ${right}`],
    [/^第 (\d+) 段$/, "Section $1"],
    [/^上一个：(.+)$/, "Previous: $1"],
    [/^下一个：(.+)$/, "Next: $1"],
    [/^对比「(.+)」和「(.+)」的语气差别$/, "Compare the tone of “$1” vs “$2”"],
    [/^「(.+)」更口语怎么说$/, "More casual way to say “$1”"],
    [/^用「(.+)」造 2 个真实场景例句$/, "Give 2 natural examples with “$1”"],
    [/^追问「(.+)」的用法、近义词或造句…$/, "Ask about “$1” usage, synonyms, or examples…"],
    [/^使用「(.+)」的 API 密钥 · (.+)$/, "Using API key from “$1” · $2"],
    [/^正在测试 (.+)…$/, "Testing $1…"],
    [/^已连接 (.+) · (\d+) ms$/, "Connected to $1 · $2 ms"],
    [/^找到 (\d+) 个模型，选一个再测试。$/, "Found $1 models — pick one and test."],
    [/^获取失败：(.+)$/, "Fetch failed: $1"],
    [/^连通 · (\d+) ms · 回复「(.+)」$/, "Connected · $1 ms · replied “$2”"],
    [/^失败 · (\d+) ms · (.+)$/, "Failed · $1 ms · $2"],
    [/^已切换到 (.+)$/, "Switched to $1"],
    [/^删除「(.+)」？里面的 (\d+) 个词会自动退回「密集书库」，不会丢失。$/, "Delete “$1”? Its $2 terms will safely move back to Core Wordbook."],
    [/^删除「(.+)」？$/, "Delete “$1”?"],
    [/^已新建「(.+)」$/, "Created “$1”"],
    [/^已移至「(.+)」$/, "Moved to “$1”"],
    [/^已导入 (\d+) 个?词条?$/, "Imported $1 terms"],
    [/^已导出 (\d+) 个词条$/, "Exported $1 entries"],
    [/^已导出「(.+)」(\d+) 词$/, "Exported “$1” ($2 terms)"],
    [/^已导出 (\d+) 本词汇书（共 (\d+) 词）$/, "Exported $1 wordbooks ($2 terms total)"],
    [/^已导出 (\d+) 条收藏$/, "Exported $1 bookmarks"],
    [/^已提取并导入 (\d+) 词$/, "Extracted & imported $1 terms"],
    [/^开始后台加载 (\d+) 个未缓存词条$/, "Batch-loading $1 uncached terms"],
    [/^已印好一版（联动 (\d+) 个词册词）$/, "Printed ($1 from your wordbook)"],
    [/^已刷新 · (\d+) 篇文章$/, "Refreshed · $1 articles"],
    [/^已刷新订阅源（(\d+) 篇）$/, "Feed refreshed ($1 articles)"],
    [/^已添加订阅源 · 获取到 (\d+) 篇文章$/, "Feed added · $1 articles fetched"],
    [/^刷新完成：(\d+) 成功，(\d+) 失败$/, "Refresh done: $1 ok, $2 failed"],
    [/^已刷新全部 (\d+) 个订阅源$/, "Refreshed all $1 feeds"],
    [/^当前模型已支持（(.+)）· 仅在语境寻词生效，会产生额外搜索费用，默认关闭$/, (_, label) => `Supported (${DICT[label] || label}) · Find the Wording only; extra search cost applies, off by default`],
    [/^已开启：(.+)$/, (_, label) => `Enabled: ${DICT[label] || label}`],
    [/^开启联网搜索（(.+)）$/, (_, label) => `Enable web search (${DICT[label] || label})`],
    [/^已开启联网搜索（(.+)）$/, (_, label) => `Web search enabled (${DICT[label] || label})`],
    [/^已联网 · (\d+) 条来源$/, "Web · $1 sources"],
    [/^参考来源 \((\d+)\)$/, "Sources ($1)"],
    [/^已检索 (\d+) 条来源$/, "$1 sources found"],
    [/^已获取 (\d+) 条网页参考，正在整理回答…$/, "Found $1 web sources, drafting answer…"],
    [/^检索：(.+)$/, "Search: $1"],
    [/^正在联网检索「(.+)」…$/, "Searching “$1”…"],
    [/^已收入词册：(.+)$/, "Saved to wordbook: $1"],
    [/^已换用 (.+) · (.+) 重新生成$/, "Regenerated with $1 · $2"],
    [/^批量补全义项例句 · (\d+)\/(\d+) 批$/, "Batch-filling sense examples · $1/$2"],
    [/^义项例句已补全 · (\d+) 条$/, "Sense examples filled · $1"],
    [/^加载完成 · 已缓存 (\d+)\/(\d+)，补全 (\d+) 条义项例句$/, "Loaded · $1/$2 cached, $3 sense examples filled"],
    [/^开始批量补全 (\d+) 个词的义项例句$/, "Batch-filling sense examples for $1 words"],
    [/^分小批补全本册 (\d+) 个词的义项例句$/, "Batch-fill sense examples for $1 cached words in isolated micro-batches"],
    [/^已移出词册：(.+)$/, "Removed from wordbook: $1"],
    [/^正在用 (\d+) 个词生成英文文章并进入精读…$/, "Generating English article with $1 words…"],
    [/^最近错误：(.+)$/, "Last error: $1"],
    [/^自定义 · (.+)$/, "Custom · $1"],
    [/^删除方案 (.+)$/, "Delete preset $1"],
    [/^已保存语音方案「(.+)」$/, "Saved voice preset “$1”"],
    [/^已更新语音方案「(.+)」$/, "Updated voice preset “$1”"],
    [/^已删除语音方案「(.+)」$/, "Deleted voice preset “$1”"],
    [/^使用「(.+)」的 API 密钥 · (.+)$/, "Using “$1” API key · $2"],
    [/^诊脉失败：(.+)$/, "Review failed: $1"],
    [/^导入失败：(.+)$/, "Import failed: $1"],
    [/^主题生成失败：(.+)$/, "Theme generation failed: $1"],
    [/^密集书库 \((\d+)\)$/, "Core Wordbook ($1)"]
  ];

  const PURE_EN_DICT = {
    "中文": "Chinese",
    "翻译": "Rewrite",
    "输入一个单词、一个搭配，或一句中文…": "Type a word, a phrase, or describe a nuance in English…",
    "仅切换界面文字，词条解析保持双语": "Zero Chinese · literary serif immersion (Fraunces + Newsreader)",
    "多风格翻译 · 中文 / English": "MULTI-REGISTER REWRITER · ENGLISH",
    "语言前线 · 中 / EN": "LANGUAGE FRONT · ENGLISH",
    "转译台 · 中 / EN": "REWRITE DESK · ENGLISH",
    "中 / EN · 剧场换声": "ENGLISH · VOICE RECAST",
    "中 / EN · 换声台": "ENGLISH · REWRITER",
    "多语域改写 · 中 / EN": "MULTI-REGISTER REWRITER · ENGLISH",
    "写下一句想推敲的中文或英文…": "Write an English sentence to refine…",
    "中文翻译成英文，或把英文换一种说法。原意不变，只换语气、场合和锋芒。": "Recast any English sentence across five registers. Same meaning — sharper tone, voice, and edge.",
    "输入中文或英文…": "Type or paste an English sentence…",
    "输入中文或英文。保留原意，换成不同语气的英文。": "Enter an English sentence to recast it across different tones and registers.",
    "先输入一句中文或英文": "Enter an English sentence first",
    "先试着写半句话，哪怕中英混写也行": "Try writing an English sentence first",
    "整句意译": "Plain-English paraphrase",
    "整段意译": "Plain-English paraphrase",
    "中文翻译": "Paraphrase",
    "整句理解": "Plain-English reading",
    "整段理解": "Plain-English reading",
    "连接模型后生成翻译。": "Connect a model to generate a plain-English paraphrase.",
    "多风格精翻 ↗": "Rewrite tones ↗",
    "自动识别": "English",
    "英 → 英": "Rewrite",
    "自动 · 英 → 英": "English · Rewrite",
    "离线演练 · 中英混写已捕获": "Offline demo · draft captured",
    "继续追问：换语气、辨析差异、造句，或贴入英文让我润色…": "Ask a follow-up: compare nuances, shift tone, get examples, or polish a line…",
    "点击高亮表达看完整词条，长按可填入下方追问框。": "Tap any highlighted expression for its full entry; long-press to quote it below."
  };

  const EXTRA_EN_DICT = {
    // Daily word festivals & badges
    "来自你的词汇书库 · 点击深入看透": "From your wordbook · Tap to explore",
    "春节 · 新岁": "Lunar New Year",
    "新春彩蛋": "Spring Festival",
    "元宵 · 上元": "Lantern Festival",
    "上元彩蛋": "Lantern Festival",
    "端午 · 仲夏": "Dragon Boat",
    "端午彩蛋": "Dragon Boat",
    "七夕 · 乞巧": "Qixi Festival",
    "七夕彩蛋": "Qixi Festival",
    "中秋 · 望月": "Mid-Autumn",
    "中秋彩蛋": "Mid-Autumn",
    "重阳 · 登高": "Double Ninth",
    "重阳彩蛋": "Double Ninth",
    "腊八 · 岁暮": "Laba Festival",
    "腊八彩蛋": "Laba Festival",
    "除夕 · 守岁": "Lunar New Year's Eve",
    "除夕彩蛋": "New Year's Eve",
    "元旦 · 新年": "New Year's Day",
    "元旦彩蛋": "New Year",
    "情人节 · 彩蛋": "Valentine's Day",
    "情人节": "Valentine's Day",
    "愚人节 · 彩蛋": "April Fools'",
    "愚人节": "April Fools'",
    "读书日 · 彩蛋": "World Book Day",
    "世界读书日": "World Book Day",
    "劳动节 · 致敬": "Labour Day",
    "劳动节": "Labour Day",
    "1024 · 彩蛋": "Programmers' Day",
    "程序员节": "Programmers' Day",
    "万圣节 · 彩蛋": "Halloween",
    "万圣夜": "Halloween",
    "平安夜 · 静夜": "Christmas Eve",
    "平安夜": "Christmas Eve",
    "圣诞节 · 彩蛋": "Christmas",
    "圣诞节": "Christmas",
    "跨年夜 · 终章": "New Year's Eve",
    "跨年夜": "New Year's Eve",
    "复活节 · 春生": "Easter",
    "复活节彩蛋": "Easter",
    "感恩节 · 丰收": "Thanksgiving",
    "感恩节彩蛋": "Thanksgiving",
    "清明 · 踏青": "Qingming",
    "清明节气": "Qingming",
    "夏至 · 盛夏": "Summer Solstice",
    "夏至节气": "Summer Solstice",
    "冬至 · 一阳生": "Winter Solstice",
    "冬至节气": "Winter Solstice",
    // Built-in moods & demo example sources
    "01 · 光": "01 · LIGHT",
    "轻柔而明亮": "Soft & Luminous",
    "02 · 精确": "02 · PRECISION",
    "锋利而精确": "Sharp & Exact",
    "03 · 漂移": "03 · DRIFT",
    "安静地好奇": "Quietly Curious",
    "04 · 恢复": "04 · RECOVERY",
    "温柔地恢复": "Gentle Resilience",
    "05 · 远行": "05 · ROAM",
    "走到很远": "Far Afield",
    "06 · 留白": "06 · STILLNESS",
    "慢一点说": "Unrushed Words",
    "07 · 清醒": "07 · CLARITY",
    "锋利而温柔": "Clear & Kind",
    "08 · 微光": "08 · GLOW",
    "把光留住": "Holding the Light",
    "Talk 示例 · 日常": "Talk sample · Everyday",
    "Talk 示例 · 科学": "Talk sample · Science",
    "Talk 示例 · 文学": "Talk sample · Literary",
    "Talk 示例 · 心理": "Talk sample · Psychology",
    "Talk 示例 · 随笔": "Talk sample · Essay",
    "Talk 示例 · 对话": "Talk sample · Dialogue",
    "Talk 示例 · 职场": "Talk sample · Work",
    "Talk 示例 · 媒体": "Talk sample · Press",
    "Talk 示例 · 书信": "Talk sample · Letters",
    "Talk 示例 · 叙事": "Talk sample · Narrative",
    "主题库里还没有缓存": "No saved themes in library yet",
    "无副标题": "No subtitle",
    "主题库暂时无法读取。": "Theme library is temporarily unavailable.",
    "现场": "Scene",
    "常设": "Permanent",
    "底票": "Stub",
    "编目样本": "Catalog sample",
    "现场档案": "Field archive",
    // Cloud Sync & Canonical Taxonomy
    "全部归回密集书库": "Reset all to Core Wordbook",
    "已全部归回密集书库 · 0 丢失": "Reset all to Core Wordbook · 0 lost",
    "云同步": "Cloud Sync",
    "免绑卡 · 二次确认": "0 billing · 2-step confirm",
    "云同步渠道": "Cloud sync provider",
    "0 绑卡、Web 与 Android 通用。去 GitHub 生成仅勾选 gist 权限的 Token，词册与缓存存在私密 Gist（自带版本历史），Token 经 AES-GCM 加密存本机。": "No billing card needed · Works on Web & Android. Create a GitHub token with the `gist` scope; wordbooks & caches sync to a private Gist with full revision history, and your token is sealed locally via AES-GCM.",
    "Gist ID（留空自动创建）": "Gist ID (leave blank to auto-create)",
    "留空首次推送自动建私密 Gist": "Auto-creates a private Gist on first push",
    "0 绑卡 · 存在你的 Google Drive 隐藏应用空间（appDataFolder），不污染网盘根目录。填写 GCP OAuth Client ID 后可跳转外部浏览器授权，或直接粘贴 Access Token。": "No billing card needed · Stored in your hidden Google Drive appDataFolder without cluttering My Drive. Enter your OAuth Client ID to authorize in your browser, or paste an Access Token.",
    "去浏览器授权 Google Drive": "Authorize Google Drive in browser",
    "Access Token（授权后自动填入）": "Access Token (auto-filled after sign-in)",
    "本机设备名": "Device name",
    "如 MacBook / 手机": "e.g. MacBook / Phone",
    "同步精读文档与段落精析缓存（可选）": "Include Intensive Reader docs & block analyses (optional)",
    "测试连接": "Test",
    "推到云端 ↑": "Push to Cloud ↑",
    "下载到本地 ↓": "Pull to Device ↓",
    "尚未同步": "Not synced yet",
    "正在测试云端连接…": "Testing cloud connection…",
    "云同步连接成功": "Cloud sync connected",
    "正在预检云端快照与合并差异…": "Pre-checking remote snapshot & merge diff…",
    "正在下载云端快照预检差异…": "Fetching remote snapshot to preview diff…",
    "云端尚无快照，请先在已有数据的设备上执行「推到云端」": "No remote snapshot yet — push from a device with data first",
    "云端尚无快照（确认后将首次创建）": "No remote snapshot yet (will be created on confirm)",
    "本机 → 云端": "Device → Cloud",
    "云端 → 本机": "Cloud → Device",
    "二次确认：推送到云端": "Confirm Push to Cloud",
    "二次确认：下载到本地": "Confirm Pull to Device",
    "同步方式": "Sync mode",
    "互补无损": "Lossless merge",
    "覆盖模式": "Overwrite mode",
    "互补合并（推荐）": "Complementary merge (Recommended)",
    "强制覆盖": "Force overwrite",
    "双端词表取并集，自动用一端已有缓存填补另一端有词无缓存的空白项，深档位覆盖浅档位，并互补合并各主题例句。": "Unions wordbooks across devices, hydrates uncached words from the other side's cache, keeps deeper entries, and merges themed examples.",
    "强制用本机数据替换云端快照，云端独有的词条与缓存将被覆盖。": "Replaces the cloud snapshot with this device's data. Cloud-only terms and caches will be overwritten.",
    "强制用云端快照替换本机数据，本机独有的词条与缓存将被移除（执行前会自动保留本机急救备份）。": "Replaces local data with the cloud snapshot. Device-only terms and caches will be removed (a local safety backup is saved first).",
    "变更预览（尚未写入）": "Change preview (nothing written yet)",
    "词册词条": "Wordbooks",
    "缓存填充": "Cache hydration",
    "精读文档": "Reader docs",
    "预计移除": "Removals",
    "0 条": "0 items",
    "安全无损": "Safe & lossless",
    "仅在强制覆盖时发生": "Only in overwrite mode",
    "确认推送到云端": "Confirm Push to Cloud",
    "确认下载到本地": "Confirm Pull to Device",
    "正在同步…": "Syncing…",
    "已推送到云端": "Pushed to cloud",
    "已从云端同步到本地": "Synced from cloud",
    "请先勾选强制覆盖风险确认": "Please check the overwrite confirmation box first",
    "请先填写 Google OAuth Client ID": "Enter your Google OAuth Client ID first",
    "已在新窗口打开 Google 授权页；授权返回后将自动填入令牌": "Opened Google authorization in browser — token will auto-fill on return",
    "已完成 Google Drive 授权，可前往「设置 → 数据」同步": "Google Drive authorized — open Settings → Data to sync",
    "同步将包含精读文档与段落缓存": "Sync will include Intensive Reader docs & blocks",
    "同步仅包含词册与词条缓存": "Sync will cover wordbooks & word/chunk caches only",
    "修改配置": "Settings",
    "免费 · 2 步完成": "Free · 2 steps",
    "GitHub（推荐）": "GitHub (Recommended)",
    "同时同步精读文档": "Include Intensive Reader docs",
    "打开 GitHub，滑到底部点绿色按钮生成钥匙": "Open GitHub, scroll down and tap Generate token",
    "前往 GitHub 获取钥匙": "Open GitHub to create key",
    "粘贴刚才复制的钥匙": "Paste the key you copied",
    "粘贴 GitHub 钥匙…": "Paste GitHub key…",
    "连接云同步": "Connect Cloud Sync",
    "连接中…": "Connecting…",
    "更多选项": "More options",
    "已有 Gist ID（选填）": "Existing Gist ID (optional)",
    "留空自动创建": "Auto-created if blank",
    "设备名称": "Device name",
    "打开谷歌云盘接口页，点「启用」": "Open Google Drive API page and click Enable",
    "前往启用接口": "Enable Drive API",
    "创建 Web 应用凭据，把下面网址填进重定向 URI": "Create a Web OAuth client and paste this redirect URI",
    "去创建凭据": "Create credentials",
    "复制当前网址": "Copy redirect URL",
    "已复制当前网址": "Redirect URL copied",
    "粘贴客户端 ID，去浏览器登录授权": "Paste Client ID, then sign in via browser",
    "粘贴客户端 ID…": "Paste Client ID…",
    "去谷歌登录并连接": "Sign in with Google",
    "手动粘贴令牌（选填）": "Paste Access Token manually (optional)",
    "已授权时会自动填入": "Auto-filled after sign-in",
    "测试令牌": "Test token",
    "请先粘贴客户端 ID": "Paste your Client ID first",
    "已打开谷歌登录页，授权后将自动返回连接": "Opened Google sign-in — will connect automatically on return",
    "正在连接…": "Connecting…",
    "云同步已连接": "Cloud sync connected",
    "已连接 · GitHub": "Connected · GitHub",
    "已连接 · Google Drive": "Connected · Google Drive",
    "同步将包含精读文档": "Sync will include Intensive Reader docs",
    "仅同步词册与缓存": "Syncing wordbooks & caches only",
    "跨设备同步": "Sync Across Devices",
    "切换方式": "Change",
    "词册 + 缓存互补": "Wordbooks + Caches",
    "合并包互传": "Offline Merge Bundle",
    "免账号 · 微信/隔空投送": "No account · Share file",
    "导出合并包": "Export Bundle",
    "导入合并包": "Import Bundle",
    "同时包含精读文档": "Include Intensive Reader docs",
    "在线云同步": "Cloud Sync",
    "点开链接，拉到底点绿色按钮生成钥匙": "Open link, scroll down & tap Generate token",
    "把复制的钥匙粘进来": "Paste the key you copied",
    "创建 Web 凭据，把下方网址粘进重定向 URI": "Create a Web OAuth client with this redirect URL",
    "粘入客户端 ID，点登录授权": "Paste Client ID, then sign in",
    "使用 Google 账号登录": "Sign in with Google",
    "本地合并包": "Local Merge Bundle",
    "云同步状态": "Cloud sync status",
    "云同步就绪 · GitHub": "Cloud sync ready · GitHub",
    "云同步在线 · Google Drive": "Cloud sync active · Google Drive",
    "云同步已暂停 · 点此 1 秒续期": "Google token expired · Tap to renew in 1s",
    "令牌已过期": "Token expired",
    "1 秒续期": "Renew (1s)",
    "正在通过 Google 授权…": "Signing in with Google…",
    "正在自动续期 Google 令牌…": "Renewing Google token…",
    "Google 云同步已连接": "Google Drive sync connected",
    "Google 云同步已续期": "Google Drive sync renewed"
  };
  Object.assign(DICT, EXTRA_EN_DICT);

  function isEnglishLang(code) {
    return code === "en" || code === "pure-en";
  }

  const CJK_RE = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
  const swapCache = new Map();
  let swapCacheLang = "";

  function swapToEn(text) {
    const raw = String(text ?? "");
    const trimmed = raw.trim();
    if (!trimmed) return raw;
    if (swapCacheLang !== lang) {
      swapCache.clear();
      swapCacheLang = lang;
    }
    const cached = swapCache.get(trimmed);
    if (cached !== undefined) {
      return cached === trimmed ? raw : raw.replace(trimmed, cached);
    }
    let out = trimmed;
    if (lang === "pure-en") {
      if (PURE_EN_DICT[trimmed]) out = PURE_EN_DICT[trimmed];
      else if (/^用「(.+)」造半句你的话（可中英混写）…$/.test(trimmed)) {
        out = trimmed.replace(/^用「(.+)」造半句你的话（可中英混写）…$/, "Write a sentence using “$1” in English…");
      } else if (trimmed.charCodeAt(0) === 0x2726) {
        const inner = trimmed.replace(/^✦\s*/, "");
        const mapped = PURE_EN_DICT[inner] || DICT[inner];
        if (mapped) out = `✦ ${mapped}`;
      }
    }
    if (out === trimmed) {
      const hit = DICT[trimmed];
      if (hit) {
        out = hit;
      } else if (trimmed.charCodeAt(0) === 0x2726) {
        const inner = trimmed.replace(/^✦\s*/, "");
        const mapped = DICT[inner];
        if (mapped) out = `✦ ${mapped}`;
      } else if (CJK_RE.test(trimmed)) {
        // Fast-path: all PATTERNS only transform strings containing CJK,
        // so pure-ASCII English text skips the regex table completely.
        for (const [pattern, replacement] of PATTERNS) {
          if (pattern.test(trimmed)) {
            out = trimmed.replace(pattern, replacement);
            break;
          }
        }
      }
    }
    if (swapCache.size < 2000) swapCache.set(trimmed, out);
    return out === trimmed ? raw : raw.replace(trimmed, out);
  }

  function t(text) {
    const raw = String(text ?? "");
    if (!isEnglishLang(lang)) return raw;
    return swapToEn(raw);
  }

  let pureEnFontPromise = null;

  function syncCjkFallback(el, text) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    if (lang !== "pure-en") {
      if (el.dataset.cjkFallback) el.removeAttribute("data-cjk-fallback");
      return;
    }
    const sample = String(text ?? "");
    if (CJK_RE.test(sample)) {
      if (el.dataset.cjkFallback !== "1") el.dataset.cjkFallback = "1";
    } else if (el.dataset.cjkFallback === "1") {
      const full = (el.tagName === "INPUT" || el.tagName === "TEXTAREA")
        ? (el.value || "")
        : (el.textContent || "");
      if (!CJK_RE.test(full)) el.removeAttribute("data-cjk-fallback");
    }
  }

  function clearCjkFallbacks() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-cjk-fallback]").forEach((el) => {
      el.removeAttribute("data-cjk-fallback");
    });
  }

  function markCjkFallback(root = document.body) {
    if (!root) return;
    if (lang !== "pure-en") {
      clearCjkFallbacks();
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE && (root.tagName === "INPUT" || root.tagName === "TEXTAREA")) {
      syncCjkFallback(root, root.value || "");
      return;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node = walker.currentNode;
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (parent && !parent.closest("script, style")) syncCjkFallback(parent, node.nodeValue);
      } else if (node.nodeType === Node.ELEMENT_NODE && (node.tagName === "INPUT" || node.tagName === "TEXTAREA")) {
        syncCjkFallback(node, node.value || "");
      }
      node = walker.nextNode();
    }
  }

  function ensurePureEnFonts() {
    if (typeof document === "undefined") return Promise.resolve("fallback");
    const root = document.documentElement;
    if (lang !== "pure-en") {
      delete root.dataset.pureEnFonts;
      return Promise.resolve("inactive");
    }
    if (!document.fonts || typeof document.fonts.load !== "function") {
      root.dataset.pureEnFonts = "fallback";
      return Promise.resolve("fallback");
    }
    if (root.dataset.pureEnFonts === "ready" && pureEnFontPromise) return pureEnFontPromise;
    if (pureEnFontPromise && root.dataset.pureEnFonts === "loading") return pureEnFontPromise;

    root.dataset.pureEnFonts = "loading";
    pureEnFontPromise = Promise.all([
      document.fonts.load('500 1em "TalkFraunces"', "Aa"),
      document.fonts.load('italic 400 1em "TalkFraunces"', "Aa"),
      document.fonts.load('400 1em "TalkNewsreader"', "Aa"),
      document.fonts.load('italic 400 1em "TalkNewsreader"', "Aa")
    ]).then((groups) => {
      const ok = groups.every((list) => Array.isArray(list) && list.some((face) => face.status === "loaded"));
      const status = ok ? "ready" : "fallback";
      if (lang === "pure-en") root.dataset.pureEnFonts = status;
      else delete root.dataset.pureEnFonts;
      if (!ok) pureEnFontPromise = null;
      return status;
    }).catch(() => {
      pureEnFontPromise = null;
      if (lang === "pure-en") root.dataset.pureEnFonts = "fallback";
      else delete root.dataset.pureEnFonts;
      return "fallback";
    });
    return pureEnFontPromise;
  }

  function translateTextNode(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest("script, style")) return;
    if (parent.closest(SKIP) || (parent.closest(".poster-scene") && parent.tagName === "P")) {
      if (lang === "pure-en") syncCjkFallback(parent, node.nodeValue);
      return;
    }
    const cur = node.nodeValue;
    const saved = origText.get(node);
    if (isEnglishLang(lang)) {
      const base = (saved && cur === saved.en) ? saved.zh : cur;
      const next = swapToEn(base);
      if (next !== cur) {
        origText.set(node, { zh: base, en: next });
        node.nodeValue = next;
      } else if (saved && cur === saved.en && next !== saved.en) {
        origText.set(node, { zh: base, en: next });
      }
      if (lang === "pure-en") syncCjkFallback(parent, node.nodeValue);
      return;
    }
    if (saved && cur === saved.en) {
      node.nodeValue = saved.zh;
      origText.delete(node);
      return;
    }
    const trimmed = cur.trim();
    const back = trimmed && EN_TO_ZH[trimmed];
    if (back) node.nodeValue = cur.replace(trimmed, back);
  }

  function translateAttr(el, name) {
    const cur = el.getAttribute(name);
    if (!cur) return;
    let map = origAttrs.get(el);
    const saved = map?.[name];
    if (isEnglishLang(lang)) {
      const base = (saved && cur === saved.en) ? saved.zh : cur;
      const next = swapToEn(base);
      if (next !== cur) {
        if (!map) {
          map = {};
          origAttrs.set(el, map);
        }
        map[name] = { zh: base, en: next };
        el.setAttribute(name, next);
      }
      return;
    }
    if (saved && cur === saved.en) {
      el.setAttribute(name, saved.zh);
      delete map[name];
      return;
    }
    const trimmed = cur.trim();
    const back = trimmed && EN_TO_ZH[trimmed];
    if (back) el.setAttribute(name, cur.replace(trimmed, back));
  }

  function translateNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      translateTextNode(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.closest("script, style")) return;
    if (lang === "pure-en" && (node.tagName === "INPUT" || node.tagName === "TEXTAREA")) {
      syncCjkFallback(node, node.value || "");
    }
    if (node === document.activeElement && node.matches("input, textarea, [contenteditable]")) return;
    ["placeholder", "title", "aria-label"].forEach((name) => translateAttr(node, name));
  }

  function walk(root) {
    if (!root || !root.childNodes) return;
    if (root.nodeType === Node.ELEMENT_NODE && root.closest(SKIP)) {
      if (lang === "pure-en") markCjkFallback(root);
      return;
    }
    translateNode(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      translateNode(node);
      node = walker.nextNode();
    }
  }

  /* Incremental observer (perf): only childList insertions are watched, and only
     the *added* subtrees are translated. Explicit apply(root) prunes already-queued
     descendants so innerHTML + apply() never walks the same subtree twice. */
  const pendingRoots = new Set();
  let everTranslatedEn = false;

  function prunePendingWithin(root) {
    if (!pendingRoots.size || !root) return;
    for (const node of pendingRoots) {
      if (node === root || (root.contains && root.contains(node))) {
        pendingRoots.delete(node);
      }
    }
  }

  function apply(root = document.body) {
    if (!root) return;
    if (isEnglishLang(lang)) {
      everTranslatedEn = true;
    } else if (!everTranslatedEn) {
      return;
    }
    prunePendingWithin(root);
    walk(root);
    // Drain synchronous records caused by our own walk inside `root`, while
    // keeping any pending mutations outside `root` (e.g. sheet header / tabs).
    if (observer && typeof observer.takeRecords === "function") {
      const records = observer.takeRecords();
      for (const record of records) {
        const target = record.target;
        const insideRoot = target === root || (root.contains && root.contains(target));
        if (insideRoot) continue;
        record.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) pendingRoots.add(node);
        });
      }
      if (pendingRoots.size && !timer) {
        timer = window.setTimeout(flushPending, 60);
      }
    }
  }

  function flushPending() {
    timer = 0;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (const root of roots) {
      if (!root.isConnected) continue;
      // Skip if an ancestor is also in this batch
      let covered = false;
      for (const other of roots) {
        if (other !== root && other.contains && other.contains(root)) {
          covered = true;
          break;
        }
      }
      if (!covered) walk(root);
    }
  }

  function applyTo(root) {
    if (!root) return;
    walk(root);
  }

  function observe() {
    if (observer) observer.disconnect();
    pendingRoots.clear();
    window.clearTimeout(timer);
    timer = 0;
    if (!isEnglishLang(lang)) return;
    observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) pendingRoots.add(node);
        });
      }
      if (!pendingRoots.size || timer) return;
      timer = window.setTimeout(flushPending, 60);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function syncPureEnStylesheet() {
    if (typeof document === "undefined" || !document.querySelector) return;
    const link = document.querySelector('link[href^="css/pure-en-serif.css"]');
    if (!link) return;
    const next = lang === "pure-en" ? "all" : "not all";
    if (link.media !== next) link.media = next;
  }

  function syncHtmlLang() {
    document.documentElement.lang = isEnglishLang(lang) ? "en" : "zh-Hans";
    document.documentElement.dataset.langMode = lang;
    syncPureEnStylesheet();
    void ensurePureEnFonts();
  }

  function set(next) {
    lang = (next === "pure-en" || next === "en") ? next : "zh";
    syncHtmlLang();
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) { /* no-op */ }
    if (lang !== "pure-en") clearCjkFallbacks();
    if (lang === "zh") {
      if (everTranslatedEn) apply(document.body);
      everTranslatedEn = false;
    } else {
      everTranslatedEn = true;
      apply(document.body);
    }
    observe();
    try {
      window.dispatchEvent(new CustomEvent("talk:lang-change", { detail: { lang } }));
    } catch (_) { /* no-op */ }
    return lang;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("input", (event) => {
      if (lang !== "pure-en") return;
      const target = event.target;
      if (target && target.matches && target.matches("input, textarea, [contenteditable]")) {
        const val = target.isContentEditable ? (target.textContent || "") : (target.value || "");
        syncCjkFallback(target, val);
      }
    }, { passive: true });
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "pure-en" || saved === "en" || saved === "zh") lang = saved;
  } catch (_) { /* no-op */ }
  syncHtmlLang();

  if (isEnglishLang(lang)) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => { apply(document.body); observe(); });
    } else {
      apply(document.body);
      observe();
    }
  }

  window.TALK_I18N = {
    get lang() { return lang; },
    get isEnglish() { return isEnglishLang(lang); },
    get isPureEnglish() { return lang === "pure-en"; },
    set,
    apply,
    applyTo,
    t,
    ensurePureEnFonts,
    markCjkFallback,
    DICT
  };
})();
