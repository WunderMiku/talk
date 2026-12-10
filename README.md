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

<img src="docs/screenshots/showcase-hero.jpg" width="900" alt="talk. 编辑部总览：宽屏词条排版与英伦辞书主题长按语境气泡">

</div>

---

## 核心特性

`talk.` 是一个纯前端静态应用（原生 HTML / CSS / ESM JS），**没有构建步骤、没有服务端代理、没有内置大模型权重**。静态外壳不足 1 MB，浏览器直连你自己配置的模型接口，所有学习记录、词条缓存、精读文章与生词书库全部保存在本机 7 个域隔离 IndexedDB 中，断网也能离线查阅。

| 模块 | 能力一览 |
| :--- | :--- |
| **词典 · 单词与意群** | 音标、多词性分栏义项、词源时间轴、同根词、近反义词、常见搭配抽屉、主题例句、记忆法，遵循模型自然英文大小写；支持**双语/纯英单一统一缓存（切语言增量补全）**、**先英后中**、**试写一句（母语编辑输出诊脉）**、**问 AI 页内浮层**，以及无限下钻的**多层探索抽屉（返回逐层原位退回）** |
| **全局长按语境气泡** | 在除精读页外的任意英文句中长按单词，原地浮现克制的语境释义与可选搭配结构；句内自动匹配含屈折与断续槽位的伴随词并**同行合并为单条连续胶囊**，轻点搭配灰条直接以意群下钻，支持 L2-First 与 Pure English |
| **词典 · 句子拆解** | **三视角可视化阅读**（原句 / 意群切分 / 信息焦点）、编号信息推进流、语气与句式拆解、最小内核对照，并按学习阶段（中考 → 托福）动态标出重点词 |
| **词典 · 语境寻词** | 用中文描述语境或语气，AI 流式输出自然 Markdown 讲解与 `[[...]]` 行内可点锚点（按词/意群/句精确分流）、上下文递进追问（`>>>`）、**可选联网搜索与实时检索来源卡片**、多轮上下文持久化与删除 5 秒撤销 |
| **多风格翻译** | 一句话一次并行产出最多 5 种语域（极简口语 / 地道习语 / 书面正式 / 网络流行 / 优雅文句），按需勾选省 token，支持自动 / 中→英 / 英→英与本地缓存 |
| **长文精读本** | 粘贴长文 / Markdown 或从 **RSS 订阅源**直达独立精读子页面；全篇概览 + 逐段精读与降阶对照 + 语言切换自动补全缺失译注；句内轻点呼出**底部伴读速查浮坞**、一键入词册与**经典外刊 A4 可装订 PDF** 导出 |
| **零丢失词汇书库** | 历史与书库收拢于时钟抽屉（记忆顶栏 Tab，打开条目后返回自动还原原抽屉），支持 13 域规范 **AI 自动归类（零丢失审计）**、全内联新建/重命名/换册/删册、后台并发批量预加载、手势阻尼速刷与 `.txt` / CSV / JSON 导入导出 |
| **主题沙龙 & RSS 来信** | 极简每日一词（自动过滤贬义词 + 东西方节日彩蛋）、首页固定 **RSS 编辑部来信**，以及 AI 策展「主题词展」（优先联动词册未展词汇且跨版去重、每天自动印一版、仅按用户意愿手动翻版）与 1080px 分享长图 |
| **八套编辑部主题** | Paper、Still、Constructivist、Swiss Lab、Topo Acid、Archive Grid、Retro Stub、Folio Press，惰性按需激活、零改动核心网格，配中文 / English / **Pure English（自托管 Fraunces + Newsreader 衬线排版）** 三档语言模式 |
| **多协议与双端原生** | 原生直连 **OpenAI 兼容**、**Anthropic (Claude Messages API)**、**Google Gemini**（AES-GCM 密钥封存）；支持 PWA 离线与 Capacitor **Android APK（多步 L1 推入栈、左边缘右滑返回、统一逐层回退中枢与云同步）** |

---

## 核心使用动线与三大工作区

### 动线一 · 查词、句中长按与意群下钻

顶部单输入框自动判断单词、固定搭配、长句或中文语境。阅读任意英文例句或释义时，**长按某个单词**即可在原地浮出语境气泡并合并高亮句中搭配，轻点搭配灰条直接叠加意群探索层，按返回键逐层回到原位：

<p align="center">
  <img src="docs/screenshots/flow-word-dive.jpg" width="900" alt="动线一：首页单框智能分流 → 句中长按语境气泡与合并搭配高亮 → 点击搭配直钻意群浮层">
</p>

- **单词与意群**：三档生成深度（快速 / 标准 / 深入）共用同一双语统一缓存；支持 **先英后中（概念直连）**、页尾 **试写一句 · 输出诊脉**、顶栏 **问 AI 页内浮层**；任意关联词与搭配均可层叠下钻，标题栏清爽标注 `第 N 层` / `Layer N`。
- **全局长按语境气泡**：覆盖词条、意群、句子、寻词与首页沙龙等全部英文文本区（与精读区的单点浮坞严格隔离）；句中存在搭配时才展示中性灰底胶囊并可直钻意群，无搭配时干净留白；内置 80 条内存 LRU 缓存，轻点外部、滚动或按返回键即时收起。

---

### 动线二 · 语境寻词 → 拆句 → 多风格译稿

当你只记得一种模糊的感觉或中文表达，直接写进搜索框进入**语境寻词**；点击候选里的任意 `[[锚点]]` 即可无损跳转查词或**三视角拆句**，再切到**翻译工作台**并行打磨多套语域：

<p align="center">
  <img src="docs/screenshots/flow-reverse-and-sentence.jpg" width="900" alt="动线二：语境寻词与锚点追问 → 三视角长难句解剖 → 多风格译稿与语域微调">
</p>

- **语境寻词**：流式 Markdown 拆解 + `[[...]]` 词/意群/句三层精准锚点 + 模型上下文递进追问（`>>>` 尾标实时隐藏并随对话持久化，无推荐时静默不展示兜底）；顶栏提供**一键联网核查开关**（默认关闭，适配 Qwen `3.7/3.8-flash`、DeepSeek、Gemini 与 Claude，实时展示检索进度与参考来源）；多轮上下文跨刷新保留，误删线程支持 5 秒撤销。
- **三视角句子页**：在 **原句 / 意群切分 / 信息焦点** 之间无布局位移切换，配合编号「信息推进」与「最小内核对照」，并按学习阶段（中考 → 托福）动态调整重点词。
- **多风格翻译**：一次请求并行生成最多 5 种语气（极简口语 / 地道习语 / 书面正式 / 网络流行 / 优雅文句），未勾选风格不入提示词，实打实省 token，结果落入 IndexedDB 缓存。

---

### 动线三 · 外刊精读 → 伴读速查 → 零丢失书库

粘贴英文文章、导入 Markdown，或从 **RSS 订阅源**一键拉取外刊全文，进入独立精读册子；阅读中点词不跳页，通过底部浮坞速查并一键沉淀到词汇书库：

<p align="center">
  <img src="docs/screenshots/flow-reader-to-wordbook.jpg" width="900" alt="动线三：外刊与 RSS 册子化精读 → 底部伴读速查浮坞 → 零丢失词汇书库沉淀">
</p>

- **册子化精读与 RSS 联动**：独立子页面滑入展开（底层保活入口草稿），提供全篇概览、观察提示、原文 / 降阶对照与「专注英文」遮罩；切换语言自动并发补全缺失译注；对摘要型 RSS 源默认自动抓取正文与小标题；支持导出带左侧装订边距的**经典外刊 A4 矢量 PDF**。
- **底部伴读速查浮坞**：轻点文中生词即在底坞展示结合当前句的速查释义，可一键收入书库或向上拉起完整词条抽屉（按返回键逐层关闭浮坞与抽屉，绝不丢失阅读进度）。
- **零丢失词汇书库与全内联管理**：支持 13 域规范 AI 自动分册、内联新建/重命名/胶囊换册/删除确认（零阻塞式系统弹窗）、后台并发批量预加载、阻尼手势速刷，以及从书库打开词条后按返回键**原位重开书库抽屉**。

---

## 八套主题与四分类设置

八套主题严守设计令牌边界，只切换纸面质感、配色、字重比例、边框几何与文案声口，从不破坏核心页面网格：

<p align="center">
  <img src="docs/screenshots/showcase-themes.jpg" width="900" alt="talk. 八套编辑部主题展示：Paper、Folio Press、Constructivist、Topo Acid、Still 及更多主题">
</p>

| 主题 | 视觉性格 |
| :--- | :--- |
| **Paper**（默认） | 现代海报：温润米白纸面与荧光黄绿点缀 |
| **Still** | 极简现代：克制留白、单一墨色与柔和阴影 |
| **Constructivist** | 构成主义：红黑粗斜切块与海报标语（保留词汇自然大小写） |
| **Swiss Lab** | 安静的实验室：细线网格、刻度与观察记录 |
| **Topo Acid** | 工业终端：纸白切角面板与唯一信号黄 |
| **Archive Grid** | 实验记录终端：细线窗口与酸性绿高亮 |
| **Retro Stub** | 票根拼贴：米纸、墨线、检票章与虚线路线 |
| **Folio Press** | 英伦辞书：温润书纸、英国赛车绿、勃艮第酒红与经典衬线排印（专为 Pure English 细读打磨） |

设置面板按心智分为 **模型 / 阅读 / 外观 / 数据** 四页，所有修改自动保存、切页零卡顿：

- **模型**：多渠道管理（显示协议与主机）、拉取模型列表、一键连通测试、深度思考开关与预算、本机 AES-GCM 加密记住密钥。
- **阅读**：生成深度、学习阶段、语境寻词输出上限、**语境寻词可选联网搜索开关**、朗读发音（系统原生 / Qwen 11 套预设语音与自定义方案）、RSS 订阅管理，以及折叠收纳的高级选项（二级词条预加载、各主题例句风格）。
- **外观**：中文 / English / **Pure English（零中文沉浸 + 自托管 Fraunces / Newsreader 英文衬线排版与五层防方框中文回落）**三档语言、双列双色预览卡**点一下即切主题**、生成脚注与缓存提示样式。
- **数据**：词条 / 句子 / 主题库毫秒级存储总览、缓存管理明细、JSON 全量导入导出、**免绑卡云同步（GitHub Private Gist / Google Drive `appDataFolder` 双渠道、词册与缓存互补填充、强制覆盖预检差异与本机预备份）**、按类清理，以及折叠收纳的脱敏诊断日志。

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
js/storage/               AES-GCM 密钥封存、设置/历史、通用 IndexedDB KV、词条/句子统一双语缓存与云同步引擎
js/model/                 流式 JSON 预览、行内锚点、数据归一化与查询编排
js/features/              朗读（原生 / Qwen）、主题词展、每日一词、RSS 订阅、造句诊脉、词册速刷、全局长按语境气泡与 1080px 分享图
js/views/                 首页、单词/意群/句子/寻词/翻译视图、多层探索栈、历史书库（内联管理）与四页签设置
sw.js                     PWA App-Shell Service Worker（自动预缓存全部 ESM 子模块）
vendor/                   随仓库提交的运行依赖（idb、Lenis、html-to-image）
scripts/                  build-web.mjs / bump-build.mjs / setup-android-native.mjs / screenshots.mjs
tests/                    单元测试 + Playwright 离线端到端测试套件（18 组 121 例，内置同源 Mock 模型服务）
docs/ARCHITECTURE.md      分层架构、导航回退栈、7-IndexedDB 缓存与数据结构设计说明
docs/TESTING.md           测试套件清单与编写指南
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

- **Seamless user-flow workspaces**: **Dictionary** (living word & chunk entries preserving natural English casing, unified bilingual/Pure-English single-record caching, global long-press contextual gloss bubble with merged same-line collocation highlights & clickable chunk drill-down, 3-view sentence anatomy, multi-turn reverse context search with `[[anchors]]`, dynamic `>>>` progressive follow-ups & opt-in web search), **Translator** (up to 5 English registers in one call), and **Reader** (pushed `.reader-workspace` sub-page with RSS full-text fetch, inline lookup dock, zero-loss wordbooks, and A4 literary-periodical PDF export).
- **Predictable layered navigation**: keep-alive L0 tabs, multi-step native L1 push stack, drawer origin restore, unified back-unwind (`window.__TALK_UNWIND_BACK__`), inline wordbook controls, and 5-second undo delete.
- **Native multi-protocol LLM client & 7-IDB local-first storage**: speaks **OpenAI-compatible**, **Anthropic (Claude Messages API)**, and **Google Gemini** natively from the browser with AES-256-GCM sealed key storage, optional GitHub Gist / Google Drive cloud sync, and **8 full editorial design themes** + Chinese / English / Pure English (self-hosted Fraunces + Newsreader literary serif pairing) modes.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layered architecture & cache/data-structure design, and [docs/TESTING.md](docs/TESTING.md) for the 18-suite (121-test) offline test harness.
