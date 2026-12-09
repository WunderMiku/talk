# talk.

<div align="center">

**一本活的英语词典、多风格翻译台与外刊精读本。**

不只告诉你词义，更让你看见一个词在真实语境里怎么活。  
查单词、拆意群、读长句、语境寻词、多风格翻译、长文精读——全都在一个无构建、无后端的纯静态应用里完成。

[在线体验](https://wundermiku.github.io/talk/) · [下载 Android APK](https://github.com/WunderMiku/talk/releases) · [实现说明](docs/ARCHITECTURE.md) · [主题开发](THEME.md) · [更新日志](https://github.com/WunderMiku/talk/commits/master)

![build](https://img.shields.io/badge/build-none-2ea44f)
![backend](https://img.shields.io/badge/backend-none-0969da)
![protocols](https://img.shields.io/badge/API-OpenAI%20%7C%20Claude%20%7C%20Gemini-111111)
![platform](https://img.shields.io/badge/platform-PWA%20%2B%20Android-8250df)
![license](https://img.shields.io/badge/license-MIT-000000)

<br>

<img src="docs/screenshots/word-wide-paper.jpg" width="880" alt="talk. 宽屏词条页：左侧三模式切换栏，主区词头与词义并排">

</div>

---

## 核心特性

`talk.` 是一个纯前端静态应用（原生 HTML / CSS / ESM JS），**没有构建步骤、没有服务端代理、没有内置大模型权重**。静态外壳不足 1 MB，浏览器直连你自己配置的模型接口，所有学习记录、词条缓存、精读文章与生词书库全部保存在本机 IndexedDB 中，断网也能离线查阅。

| 模块 | 能力一览 |
| :--- | :--- |
| **词典 · 单词** | 音标、多词性分栏义项、词源时间轴、同根词、近反义词、常见搭配抽屉、主题例句、记忆法；支持**双语/纯英单一统一缓存（切语言增量补全）**、**先英后中（概念直连，轻点掀开中文）**、**试写一句（母语编辑输出诊脉）**、**问 AI 页内浮层**以及点任意关联词叠出的**二级词层抽屉** |
| **词典 · 意群** | 自动识别固定搭配 / 短语动词 / 习语，先讲整体意思与使用场景，拆出可点击的**词眼**、句法槽位与替换例句，同样支持先英后中、造句诊脉与双语单缓存补全 |
| **词典 · 句子** | **三视角可视化阅读**（原句 / 意群切分 / 信息焦点）、编号信息推进流、语气与句式拆解、按考试阶段（中考 → 托福）动态标出重点词 |
| **词典 · 语境寻词** | 用中文描述想表达的感觉或场景，AI 给出带 `[[...]]` 行内标注的 3–5 个英文表达，对比表格支持**长按缓慢上浮进入词卡抽屉**，支持**多轮追问（刷新不丢上下文）** |
| **多风格翻译** | 一句话一次生成最多 5 种语气（极简口语 / 地道习语 / 书面正式 / 网络流行 / 优雅文句），按需勾选省 token，支持自动 / 中→英 / 英→英 |
| **长文精读本** | 粘贴或导入英文长文 / Markdown，或直接从 **RSS 订阅源**点开文章进入独立精读子页面（切出再切回自动归位入口页并保留草稿）；自动生成全文导读、精读前提示、逐段精读与降阶版对照，**切换语言后自动按需补全缺失译注**；行内点词底部速查、一键收藏、导出**经典外刊版式可装订 PDF** |
| **词汇书库** | 历史与收藏统一收进时钟抽屉，内置「密集书库」与自定义分册，支持 **AI 自动归类（13 域规范分类 · 零丢失审计）**、后台并发批量预加载、词册左右滑动速刷以及 `.txt` / CSV / JSON 导入导出 |
| **主题沙龙 & RSS 来信** | 首页每日一词（自动过滤贬义词 + 东西方节日彩蛋）、支持固定一个 **RSS 订阅源**展示编辑部风格最新文章，以及 AI 策展「主题词展」（优先自然联动词册未展词汇且跨版去重、每天自动印一版新特刊、保留手动「再印一版」、每次返回主页随机换展已有版面）与 1080px 分享长图 |
| **八套完整主题** | Paper、Still、Constructivist、Swiss Lab、Topo Acid、Archive Grid、Retro Stub、Folio Press，支持惰性按需激活、一键切换、**各主题专属平板顶部装饰纹样**与中文 / English / Pure English 三档语言模式 |
| **三大原生模型协议** | 原生支持 **OpenAI 兼容**、**Anthropic (Claude Messages API)**、**Google Gemini**，支持拉取模型列表、扩展思考配置与一键连通测试 |
| **多端与离线** | PWA 离线可用 + Capacitor 打包 **Android 原生 APK**（**L1 右侧推入栈、左边缘跟手右滑返回、平板横屏左侧导航栏与安全区适配**）；全量 IndexedDB 永久缓存，支持 JSON 备份恢复 |

---

## 三大工作区

### 1. 词典：单词 · 意群 · 句子 · 语境寻词

顶部输入栏自动判断你输入的是单词、固定搭配、英文长句还是中文描述（也可以手动指定模式）：

<p align="center">
  <img src="docs/screenshots/word-paper.jpg" width="270" alt="单词页">
  <img src="docs/screenshots/chunk.jpg" width="270" alt="意群搭配页">
  <img src="docs/screenshots/sentence.jpg" width="270" alt="句子三视角意群切分">
</p>

- **单词页**：三档生成深度（快速 / 标准 / 深入）控制释义与搭配详略，仅作用于新生成词条，已缓存词条按统一双语/纯英记录复用、切换语言按需增量补全；支持 **先英后中（概念直连）**、页尾 **试写一句 · 输出诊脉**、页内「问 AI」浮层（不离开当前词页）；点击常见搭配打开**搭配抽屉**，点击同根词或例句高亮词自底向上叠开**多层词义抽屉**。
- **意群页**：针对 `formal inquiry`、`take off`、`by the way` 这类多词表达，先交代整体语义、语体与适用场景，再把核心词眼、句法槽位拆出来供点击深入，同样支持先英后中与造句诊脉。
- **句子页**：支持单句与多句段落，在 **原句 / 意群切分 / 信息焦点** 三个视角之间无跳动切换，配合下方编号「信息推进」看清句子的主干与节奏；按你在设置里选定的学习阶段（中考 / 高考 / CET-4 / CET-6 / 考研 / 雅思 / 托福）动态调整重点词深度。
- **语境寻词**：直接用中文描述你想说的话（如「一种荒诞里透出一点线索的感觉」），AI 用自然段落讲解并用 `[[...]]` 行内标注出可替换表达；对比表格中**长按单词卡片缓慢上浮进入完整词卡**；底部支持持续追问，整条对话链保存在本地 IndexedDB，刷新后完整恢复。

<p align="center">
  <img src="docs/screenshots/reverse.jpg" width="320" alt="语境寻词">
  <img src="docs/screenshots/theme-salon.jpg" width="320" alt="首页主题词展">
</p>

---

### 2. 翻译：五种语气的平行表达

同一句话，在一次模型请求里并行产出多种语域：**极简口语 · 地道习语 · 书面正式 · 网络流行 · 优雅文句**。

- 风格按钮可自由多选，未勾选的风格不会写进提示词，实打实省 token。
- 支持 `自动 / 中 → 英 / 英 → 英` 三种方向，结果自动缓存在本地 IndexedDB。

<p align="center">
  <img src="docs/screenshots/translator.jpg" width="320" alt="多风格翻译">
</p>

---

### 3. 精读：长文导读、双版对照与 PDF 打印本

切换到顶部 **精读** 模式，粘贴英文文章、导入 Markdown / 纯文本，或直接从 **RSS 订阅文章**栏挑选已订阅外刊文章，把一篇长文变成一份可交互的精读小册子（内置免 API Key 的离线示例文章可直接体验）：

- **结构化导读与独立子页面**：精读正文以**子页面工作区**滑入打开（底层保留精读入口与草稿；切到其他模块或点击「换一篇」/ 返回键 / 左边缘右滑即关闭归位）；自动提炼主旨、观察提示（Noticing Cues）与分节脉络，**切换 UI 语言或 Pure English 时自动并发补全目标语言的缺失译注**，无需手动重试。
- **RSS 订阅联动**：在 **设置 → 阅读** 添加多个 RSS / Atom 订阅源，可固定其中一个到首页展示编辑部风格最新一篇文章，并在精读页浏览全部订阅文章、一键跳转进入精读；对仅提供摘要的外刊源（如 BBC News）默认开启**自动抓取网页完整正文**（提取正文与小标题并缓存至本地）。
- **双模式阅读**：支持原文 / 降阶版切换与「专注英文」模糊遮罩（点击单段揭示中文释义）。
- **行内速查与书库联动**：点击文中任意英文词，底部 Dock 即刻弹出结合当前上下文的速查释义，可上拉拉起完整词条抽屉（层叠位于工作区之上）或一键收入生词书库。
- **经典外刊 A4 打印版式**：支持导出带报头刊名、分栏精读注记与词汇附录的矢量 PDF 精读本，并可开启**左侧装订边距**方便打印装订。

<p align="center">
  <img src="docs/screenshots/reader.jpg" width="320" alt="长文精读本">
</p>

---

## 八套主题与四分类设置

八套主题不只是换颜色，还自带独立的文案语气、边框几何、字重比例与排版性格：

| 主题 | 视觉性格 |
| :--- | :--- |
| **Paper**（默认） | 现代海报：温润米白纸面与荧光黄绿点缀 |
| **Still** | 极简现代：克制留白、单一墨色与柔和阴影 |
| **Constructivist** | 构成主义：红黑粗斜切块与海报标语 |
| **Swiss Lab** | 安静的实验室：细线网格、刻度与观察记录 |
| **Topo Acid** | 工业终端：纸白切角面板与唯一信号黄 |
| **Archive Grid** | 实验记录终端：细线窗口与酸性绿高亮 |
| **Retro Stub** | 票根拼贴：米纸、墨线、检票章与虚线路线 |
| **Folio Press** | 英伦辞书：温润书纸、英国赛车绿、勃艮第酒红与经典衬线排印（专为 Pure English 细读打磨） |

<p align="center">
  <img src="docs/screenshots/home-paper.jpg" width="265" alt="Paper 主题">
  <img src="docs/screenshots/word-constructivist.jpg" width="265" alt="Constructivist 主题">
  <img src="docs/screenshots/word-topo-acid.jpg" width="265" alt="Topo Acid 主题">
</p>

设置面板按使用心智分为 **模型 / 阅读 / 外观 / 数据** 四页，所有修改自动保存：

- **模型**：多渠道列表（显示协议标签与主机）、一键连通测试、深度思考开关与预算、本机加密记住密钥。
- **阅读**：生成深度、学习阶段、语境寻词输出上限滑块、**语境寻词可选联网搜索开关**（默认关闭，适配 Qwen `3.7/3.8-flash` 等、DeepSeek `deepseek-flash/v4`、Gemini 与 Claude）、朗读发音（系统原生 / Qwen 语音与试听），以及折叠收纳的高级选项（二级词条预加载、各主题例句风格）。
- **外观**：中文 / English / **Pure English（零中文沉浸 + 自托管 Fraunces / Newsreader 英文衬线排版与五层防方框中文回落）**三档语言切换、双列双色预览卡**点一下即切主题**、生成脚注与缓存提示样式。
- **数据**：词条 / 句子 / 主题库三项存储总览、缓存管理明细页、JSON 导入导出备份、**免绑卡云同步（GitHub Private Gist / Google Drive `appDataFolder` 双渠道、词册与缓存互补填充、可选同步精读文档、推/拉强制预检差异与二次确认防误覆盖）**、按类清理，以及折叠收纳的脱敏运行诊断日志。

<p align="center">
  <img src="docs/screenshots/settings-appearance.jpg" width="320" alt="设置 · 外观页">
  <img src="docs/screenshots/settings-data.jpg" width="320" alt="设置 · 数据页">
</p>

---

## 快速开始

### 本地运行（零构建）

仓库已包含 `vendor/` 运行依赖，不需要 Node 打包，任意静态文件服务器即可启动：

```bash
python3 -m http.server 8080
```

浏览器打开 <http://127.0.0.1:8080/>，进入 **设置 → 模型** 添加一个模型渠道即可开始使用。未配置模型时也能完整体验内置词条、主题切换与离线精读示例。

> 局域网非 `localhost` 的 HTTP 地址缺少浏览器安全上下文（`crypto.subtle` 与 Service Worker 不可用）；手机浏览器或正式使用建议走 HTTPS，或直接安装 Android APK。

### 模型协议与接入

在 **设置 → 模型 → + 添加模型** 中，可从模板（DeepSeek、OpenAI、Anthropic Claude、Google Gemini、Qwen、Kimi、GLM、OpenRouter、自定义）快速创建并管理多套渠道配置：

| 协议 | 原生端点与特性 |
| :--- | :--- |
| **OpenAI 兼容** | `/chat/completions` + `/models`，流式 SSE、推理字段识别、不兼容网关自动降级重试 |
| **Anthropic (Claude)** | 原生 `/v1/messages` + `/v1/models`，自动附带 `x-api-key`、`anthropic-version`、`anthropic-dangerous-direct-browser-access` 请求头，支持扩展思考（`thinking`）与原生 SSE 流 |
| **Google Gemini** | 原生 `/v1beta/models/...:streamGenerateContent` 与模型发现接口，支持 `thinkingBudget` |

- **密钥存储**：默认仅在当前会话生效，勾选「在这台设备上记住密钥」后经 Web Crypto API（AES-GCM + IndexedDB 内不可导出的 `CryptoKey`）封存到本机存储。纯前端无法隔离同源脚本，建议配合带额度上限的 API Key 或自建代理使用。
- **朗读发音**：默认使用系统原生 `speechSynthesis`（离线零费用）；也可在 **设置 → 阅读** 切换为 **Qwen 语音**（默认 `qwen-audio-3.1-tts-flash` + 美式女声 `Cindy_v3.1`，内置美式 / 英式 / 双语共 11 套多场景整组预设并支持保存个人配套方案，单词与短语自动强化词典级准确发音，自动复用 Qwen 渠道密钥并缓存进 IndexedDB，失败自动回退原生语音）。

---

## Android APK 与部署

### GitHub Pages 自动发布

仓库自带 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)，推送到 `master` / `main` 即通过 `scripts/build-web.mjs` 组装纯静态产物并自动发布到 GitHub Pages。

### Android 原生包（Capacitor）

- **自动构建**：仓库内置 [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml)，可直接在 GitHub Actions 构建并发布 Android APK（在 [Releases](https://github.com/WunderMiku/talk/releases) 下载）。
- **本地准备**：
  ```bash
  npm install
  npm run android:prepare   # 组装 dist/、初始化 Capacitor Android 工程并注入原生适配
  npm run android:sync      # 前端改动后同步到 Android 工程
  ```

---

## 项目结构

```text
index.html                单页入口、静态资源版本参数与构建号
css/theme.css             基础设计 token（Paper）
css/styles.css            核心布局、排版 token（--lh-display*）、组件与响应式规则
css/print-reader.css      长文精读本与 PDF 打印装订样式
css/pure-en-serif.css     Pure English 文艺衬线字体系统（Fraunces + Newsreader）与防方框中文回落
css/native-app.css        Capacitor Android 原生壳层样式（X 风格极简底栏、平板横屏左侧栏、字号底线与安全区适配）
css/themes/               其余七套主题覆盖（still / constructivist / swiss-lab / topo-acid / archive-grid / retro-stub / folio-press）
fonts/                    自托管 SIL OFL-1.1 可变衬线字体（Fraunces + Newsreader WOFF2）与开源许可
js/llm-client.js          统一模型传输层（OpenAI / Anthropic Claude / Gemini 流式、重试与探测）
js/app.js                 应用入口：依赖装配、L0 三 Tab 保活路由、L1 推入详情栈与 __TALK_BRIDGE__
js/content.js             基础文案与各主题语气改写
js/prompts.js             静态系统提示词（最大化供应商前缀缓存命中）
js/data.js                内置离线示例词条
js/theme.js               八套主题注册表与惰性 CSS 激活
js/i18n.js                中文 / English / Pure English 三档语言映射与沉浸模式
js/wordbooks.js           词汇书库引擎（多书库、AI 零丢失分册、导入导出）
js/doc-parser.js          长文精读解析器（Markdown / 纯文本）
js/doc-reader.js          长文精读子页面工作区、多语言缺失译注自动补全、行内速查 Dock 与 PDF 导出
js/native-bridge.js       Capacitor Android 原生返回键、状态栏与恢复重绘桥接
js/core/                  通用工具、图标、脱敏诊断日志与 data-action 分发器
js/storage/               AES-GCM 密钥封存、设置/历史、通用 IndexedDB KV 与词条/句子缓存
js/model/                 流式 JSON 预览、行内锚点、数据归一化与查询编排
js/features/              朗读（原生 / Qwen）、主题词展沙龙与 1080px 分享图合成
js/views/                 首页、单词/意群/句子/寻词/翻译视图、多层抽屉栈、历史书库与四页签设置
sw.js                     PWA App-Shell Service Worker（自动预缓存全部 ESM 子模块）
vendor/                   随仓库提交的运行依赖（idb、Lenis、html-to-image）
scripts/                  build-web.mjs / bump-build.mjs / setup-android-native.mjs / screenshots.mjs
tests/                    单元测试 + Playwright 离线端到端测试套件（内置本地 Mock 模型服务）
docs/ARCHITECTURE.md      架构细节、提示词设计与存储表说明
docs/TESTING.md           测试运行与编写指南
```

---

## 开发与测试

站点本身零构建；`package.json` 仅用于离线测试、构建号同步与 Android 打包：

```bash
npm install
npx playwright install chromium

npm test               # 运行全部单元测试 + Playwright 离线端到端测试
npm test -- sentence   # 仅运行匹配名称的测试套件
npm run test:list      # 列出全部测试套件与用例
npm run check:shell    # 校验构建号同步、SW 预缓存清单完整性与 JS 语法
npm run bump           # 递增构建号并自动同步 index.html / sw.js / js/app.js
```

所有端到端测试均直连内置同源 Mock 服务（`/__mock`），无需真实 API Key。仓库同时配置了 [`.github/workflows/test.yml`](.github/workflows/test.yml) 持续运行自动化回归。

---

## 许可

[MIT](LICENSE)。风格图标使用的 Twemoji SVG 许可见 [`icons/style/LICENSE.txt`](icons/style/LICENSE.txt)；Pure English 自托管衬线字体 Fraunces 与 Newsreader 均采用 **SIL Open Font License 1.1**（[`fonts/OFL-Fraunces.txt`](fonts/OFL-Fraunces.txt)、[`fonts/OFL-Newsreader.txt`](fonts/OFL-Newsreader.txt)）。

---

## English Summary

**talk.** is a zero-build, backend-free English–Chinese AI dictionary, multi-style translator, and intensive reading booklet that runs as both a static PWA and a Capacitor Android app.

- **Three integrated workspaces**: **Dictionary** (living word entries with unified bilingual/Pure-English single-record caching, in-page Ask AI overlay, collocation drawers, 3-view sentence segmentation, and multi-turn context word search), **Translator** (up to 5 English registers in one call), and **Reader** (pushed `.reader-workspace` sub-page keeping Reader landing draft intact, automatic per-language re-generation on language switch, inline contextual lookup dock, wordbook sync, and classic literary-periodical A4 PDF export).
- **Native multi-protocol LLM client**: speaks **OpenAI-compatible**, **Anthropic (Claude Messages API)**, and **Google Gemini** natively from the browser, with model discovery, extended thinking controls, connectivity tests, and AES-GCM sealed local key storage.
- **Local-first & themeable**: unlimited IndexedDB persistence for words, chunks, sentences, reverse threads, translations, wordbooks, reader booklets, and cached TTS audio; **8 full design themes** with themed tablet header folio ornaments, one-tap switching, and Chinese / English / Pure English (zero-Chinese immersion with self-hosted SIL OFL-1.1 Fraunces + Newsreader literary serif pairing and anti-tofu CJK/IPA fallback) modes.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for implementation details and [docs/TESTING.md](docs/TESTING.md) for the offline test suite.
