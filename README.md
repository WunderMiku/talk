<div align="center">

# talk.

**把词，看透。**  
一本零构建、无后端的活英语词典、多风格翻译台与外刊精读本。

[在线体验](https://wundermiku.github.io/talk/) · [下载 Android APK](https://github.com/WunderMiku/talk/releases) · [架构与缓存设计](docs/ARCHITECTURE.md) · [主题系统](THEME.md) · [离线测试](docs/TESTING.md)

![build](https://img.shields.io/badge/build-none-2ea44f?style=flat-square)
![backend](https://img.shields.io/badge/backend-none-0969da?style=flat-square)
![protocols](https://img.shields.io/badge/API-OpenAI%20%7C%20Claude%20%7C%20Gemini-1b4332?style=flat-square)
![themes](https://img.shields.io/badge/themes-8%20light%20%2B%20Nocturne%20dark-171813?style=flat-square)
![tests](https://img.shields.io/badge/tests-20%20suites%20%C2%B7%20148%20offline-4c7a34?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-555555?style=flat-square)

<br>

<img src="docs/screenshots/hero-cover.jpg" width="920" alt="talk. 总览：宽屏词条排版与原生移动端首页">

</div>

<p align="center">
  <sub>
    <a href="#为什么选择-talk">为什么选择 talk.</a> &nbsp;·&nbsp;
    <a href="#核心优势一览">核心优势</a> &nbsp;·&nbsp;
    <a href="#原生单手探索动线">探索动线</a> &nbsp;·&nbsp;
    <a href="#外刊精读与多风格译稿">精读与译稿</a> &nbsp;·&nbsp;
    <a href="#九套编辑部主题">九套主题</a> &nbsp;·&nbsp;
    <a href="#本地优先架构与隐私">架构与隐私</a> &nbsp;·&nbsp;
    <a href="#快速开始">快速开始</a>
  </sub>
</p>

---

## 为什么选择 `talk.`

| 体验痛点 | 传统查词 App | 通用 AI 对话框 | **`talk.`** |
| :--- | :--- | :--- | :--- |
| **句中遇到生词与搭配** | 只能机械切词，查完还要切回原句 | 每次手打复制粘贴，破坏阅读流 | **全局 400ms 长按原地浮现语境气泡**，自动合并句中搭配高亮并一键下钻意群 |
| **想表达某种中文感觉** | 词典查不到地道口语与语域差异 | 聊天记录难以沉淀，无法直接点词深挖 | **语境寻词**流式 Markdown + `[[锚点]]` 直查 + `>>>` 递进追问 + 可选联网核查 |
| **外刊长文精读与复习** | 精读、翻译、词书分散在三四个软件 | 长文排版松散，无词册与打印装订 | **RSS 全文抓取 + 册子化精读（含纯读模式与文末划线精解）+ 伴读浮坞 + 零丢失 13 域词册 / 句本 + 全屏语境刷词 + A4 装订 PDF** |
| **部署、费用与数据主权** | 订阅锁死、广告、云端绑定 | 无结构化离线词库 | **0 构建 < 5 MB 纯静态**，用户自备 API Key 直连 OpenAI / Claude / Gemini，全量 7-IDB 本地永久存储 |

---

## 核心优势一览

<p align="center">
  <img src="docs/screenshots/bento-capabilities.jpg" width="920" alt="talk. 核心优势 Bento 视图：句中长按合并搭配气泡、零构建外壳、三大原生协议、三视角拆句、7 个域隔离 IndexedDB 与 140 离线测试">
</p>

---

## 原生单手探索动线

顶部单输入框自动分流 **单词 / 意群 / 句子 / 语境寻词**。无论是从中文语境找到地道表达，还是在例句中长按生词并沿着搭配无限下钻，每一步都叠加在当前视图之上——按返回键或左边缘右滑，通过统一回退中枢 `window.__TALK_UNWIND_BACK__()` 逐层精准回到原位，彻底告别「一按返回直接退回首页」的挫败感：

<p align="center">
  <img src="docs/screenshots/spotlight-flow.jpg" width="920" alt="talk. 原生移动端探索动线：语境寻词 → 句中长按语境气泡 → 意群层叠下钻与逐层原位回退">
</p>

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>01 · 语境寻词与可选联网</strong><br>
      <sub>用自然中文描述场景与语气，流式输出 <code>[[表达]]</code> 锚点（长按填入输入框）与上下文递进追问（<code>>>></code>）；支持为 Qwen 3.7/3.8-flash、DeepSeek（flash / v4）、Gemini、Claude 按需开启联网核查、实时思考过程与参考来源，删除线程支持 5 秒撤销。</sub>
    </td>
    <td width="33%" valign="top">
      <strong>02 · 长按语境气泡</strong><br>
      <sub>在除精读页外的任意英文句上长按，原地浮现克制释义；自动识别含屈折与断续槽位的伴随词并同行合并为单条胶囊，无搭配静默留白，原生支持 L2-First 与 Pure English。</sub>
    </td>
    <td width="34%" valign="top">
      <strong>03 · 零丢失书库、句本与语境刷词</strong><br>
      <sub>从历史/书库抽屉点开词条，按返回自动还原原抽屉并记住顶栏 Tab；词册新建、重命名、换册与删除全内联完成（零系统弹窗），13 域 AI 归类与独立「句本」零丢词审计；支持词册速刷与 0-Token 全屏语境刷词（优先取精读划线/句本/跨词缓存单句，支持中/英切换、可选自动切词与可选 AI 精准出题）。</sub>
    </td>
  </tr>
</table>

---

## 外刊精读与多风格译稿

<p align="center">
  <img src="docs/screenshots/spotlight-workspaces.jpg" width="920" alt="talk. 外刊精读伴读浮坞与多风格并行译稿工作区">
</p>

- **外刊精读本**：粘贴长文 / Markdown 或从 **RSS 订阅源**一键抓取全文，进入独立精读册子（支持原文/降阶对照、「专注英文」遮罩、切换语言自动并发补全缺失译注与 A4 装订 PDF 导出）；轻点生词唤起底部伴读浮坞（不自动打断阅读、可按需查词/收词/划线）；支持沉浸**纯读模式**（隐藏导读与侧边词注，只留正文与划线，文末「完成阅读」一键退出）；顶栏细进度条随滚动显示**阅读进度**、重新打开自动回到上次位置，**Aa 面板**可调字号 / 行距 / 字体（无衬线·衬线）/ 窄栏版心；3 色零重叠荧光笔与批注可在「我的批注」管理并在文末自动按句归并，支持**一键理解划线词**（按句持久化并随精读文档云同步）。
- **多风格翻译台**：一句话一次并行产出最多 5 种语域（极简口语 / 地道习语 / 书面正式 / 网络流行 / 优雅文句），未勾选风格不写入提示词，实打实省 Token，自动 / 中→英 / 英→英结果永久缓存本地。
- **首页轻仪式**：极简每日一词（自动屏蔽贬义词 + 东西方节日彩蛋）、首页固定 RSS 编辑部来信，以及 AI 策展「主题词展」（联动词册未展词汇且仅手动翻版）与 1080px 分享长图。

---

## 九套编辑部主题

共 **9 套主题（8 套浅色 + Nocturne 深夜模式）**：Paper 为基础令牌，其余 8 份全部以惰性按需 CSS 挂载，严守设计令牌边界——只切换纸面、配色、字重比例、边框几何与文案声口，零改动核心网格；**Pure English** 模式内置自托管 SIL OFL-1.1 可变衬线字体 `Fraunces` + `Newsreader` 与五层防方框中文回落：

<p align="center">
  <img src="docs/screenshots/gallery-themes.jpg" width="920" alt="talk. 编辑部主题展廊：8 套浅色主题（以 Folio Press Pure English 衬线排印为中心，配 Paper、Constructivist、Topo Acid、Retro Stub 等色卡），另配 Nocturne 深夜模式">
</p>

<details>
<summary><strong>展开查看全部 9 套主题（8 浅 + Nocturne 深夜）与四分类设置详情</strong></summary>

<br>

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
| **Nocturne**（深夜） | 深夜书房：温润暗炭纸（`#121412`）、暖米白字与夜松绿点缀，浅色与深夜主题分开配置并支持跟随系统 |

**设置面板（模型 / 阅读 / 外观 / 数据，四页自动保存、切页零卡顿）：**

- **模型**：多渠道管理（显示协议标签与主机）、模型拉取、一键连通测试、深度思考开关与预算、WebCrypto AES-256-GCM 加密记住密钥，以及折叠的**云端密钥库**（登录 Talk Cloud 后可一键把 Key 加密托管至 Cloudflare D1，换设备免填选用或删除）。
- **阅读**：生成深度、学习阶段（中考 → 托福）、语境寻词输出上限与**可选联网搜索开关**、先英后中（L2-First）、词册速刷自动发音、语境刷词「答对自动切下一词」与「AI 精准出题」开关（均默认关闭）、首页主题沙龙每日一印、朗读发音（系统原生 / Qwen 11 套预设与自定义方案）、RSS 订阅管理、二级预加载与各主题例句风格。
- **外观**：中文 / English / **Pure English** 三档语言切换、**明暗模式（跟随系统 / 浅色 / 深夜）与浅色/深夜主题分轨双卡预览切换**、生成脚注与缓存提示样式。
- **数据**：毫秒级存储总览与缓存管理；**云同步默认直连 Talk Cloud（Google 一键登录，90 天会话）**，展开「更多方式与离线备份」可切换 Google Drive / GitHub Private Gist 或导入导出免账号 `.talksync.json` 离线合并包；导入导出 JSON 与按类清理收拢在「备份与清理」折叠面板，另附脱敏运行诊断日志。

</details>

---

## 本地优先架构与隐私

```mermaid
flowchart LR
  UI["App Shell (< 5 MB 静态原生 ESM)"] --> LLM["llm-client.js<br/>OpenAI · Claude · Gemini"]
  UI --> MEM["L1 内存镜像 & 80-LRU<br/>O(1) WeakMap 字节统计"]
  MEM --> IDB["L2 7 个域隔离 IndexedDB<br/>words · kv · wordbooks · docs · audio · themeDecks · vault"]
  IDB <--> SYNC["可选云同步<br/>GitHub Private Gist · Google Drive"]
```

- **单条双语统一缓存（Schema v3）**：词条与意群在同一主键下合并保存中/英双语槽位与自然英文大小写，切换语言仅增量补全缺失侧，跨深度复用。
- **浏览器密钥金库**：所有 API Key 与云同步 Token 落盘前由 `talk.vault.v1` 中不可导出的 `AES-256-GCM` 根密钥封存为 `sealed:v1:<iv>.<ct>`。
- 完整分层架构图、导航回退栈与 7 个 IndexedDB Schema 字段表请查阅 [**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md)。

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
- **早安推送与可选桌面小组件**：支持在 **设置 → 阅读** 开启每日一词早安本地推送并自定义时间，点击通知直达对应词条（离线可用）。四款原生桌面小组件（`TalkDaily*WidgetProvider` / `TalkWordbook*WidgetProvider`）目前默认以开关屏蔽（`HOME_WIDGETS_ENABLED = false` / `TALK_ENABLE_WIDGETS=1` 可随时重新启用）。
- **本地准备**：
  ```bash
  npm install
  npm run android:prepare   # 组装 dist/、初始化 Capacitor Android 工程并注入原生适配
  npm run android:sync      # 前端改动后同步到 Android 工程
  ```

### 现代原生 Android 与 Talk Cloud（Cloudflare Workers + D1 免绑卡，`feat/modern-android-cloud`）

- **`android-native/`**：全新 **Kotlin 2.0 + Jetpack Compose Material 3 + Room SQLite (WAL) + OkHttp HTTP/2 + Glance Widget + R8 全量优化** 原生工程链，内置 120Hz `graphicsLayer` 逐字活版动效（单词与意群共用）与非线性物理滑卡。
- **`cloud/`**：运行环境无关的 **Hono + Zod + Web Crypto** 后端（零 `node:*` 共享核心），部署在 **Cloudflare Workers + D1 SQLite 免绑卡免费层**（静态资源无限免费、10 万 API/天、D1 5 GB / 500 万读行/天、Workers Secrets 托管 AES-256-GCM 主密钥、超额硬停零账单）。支持分片快照无损合并、`ETag 304`、增量 `rev` 同步、Google 登录 RS256 邮箱白名单锁死 + **90 天可吊销长期会话 + Google Drive 加密 `refresh_token` 后台静默自动续期**、零本地明文 Key 的 LLM SSE 代理及 SSRF 安全 RSS 全文抓取。
- **Web 同步集成**：**设置 → 数据 → 在线云同步** 新增 **Talk Cloud**（`cloudrun`）渠道，直连 Cloudflare Workers，Token 与 API Key 均经 AES-256-GCM 封存。
- 完整架构图与零门槛免卡部署步骤请见 [**docs/CLOUD_AND_NATIVE_ANDROID.md**](docs/CLOUD_AND_NATIVE_ANDROID.md)。

---

## 项目结构

<details>
<summary><strong>展开查看完整零构建目录结构</strong></summary>

<br>

```text
index.html                单页入口、静态资源版本参数与构建号
privacy.html              内置隐私政策页面（随静态发布包部署）
css/theme.css             基础设计 token（Paper）
css/styles.css            核心布局、排版 token（--lh-display*）、组件与响应式规则
css/print-reader.css      长文精读本与 PDF 打印装订样式（惰性按需加载）
css/pure-en-serif.css     Pure English 文艺衬线字体系统（Fraunces + Newsreader）与防方框中文回落
css/native-app.css        Capacitor Android 原生壳层样式（X 风格底栏、平板横屏左侧栏、字号底线与安全区适配）
css/themes/               其余八套主题覆盖（still / constructivist / swiss-lab / topo-acid / archive-grid / retro-stub / folio-press / nocturne）
fonts/                    自托管 SIL OFL-1.1 可变衬线字体（Fraunces + Newsreader WOFF2）与开源许可
js/llm-client.js          统一模型传输层（OpenAI / Anthropic Claude / Gemini 流式、联网搜索与探测）
js/app.js                 应用入口：依赖装配、L0 三 Tab 保活路由、L1 推入详情栈与 __TALK_UNWIND_BACK__
js/content.js             基础文案与各主题语气改写
js/prompts.js             静态系统提示词（最大化供应商前缀缓存命中）
js/data.js                内置离线示例词条
js/theme.js               九套主题（8 浅 + Nocturne 深夜）注册表、明暗分轨与惰性 CSS 激活
js/i18n.js                中文 / English / Pure English 三档语言映射与沉浸模式
js/wordbooks.js           词汇书库引擎（多书库、AI 零丢失分册、导入导出）
js/doc-parser.js          长文精读解析器（Markdown / 纯文本）
js/doc-reader.js          长文精读子页面工作区、纯读模式（仅正文与划线、文末完成阅读退出）、多语言缺失译注自动补全、行内速查 Dock、阅读进度与位置记忆、Aa 排版面板、零重叠划线批注、文末按句归并划线一键精解与 PDF 导出
js/native-bridge.js       Capacitor Android 原生返回键、状态栏与恢复重绘桥接
js/core/                  通用工具、图标、脱敏诊断日志与 data-action 分发器
js/storage/               AES-GCM 密钥封存、设置/历史、通用 IndexedDB KV、词条/句子统一双语缓存与云同步引擎
js/model/                 流式 JSON 预览、行内锚点、数据归一化与查询编排
js/features/              朗读（原生 / Qwen）、主题词展、每日一词、RSS 订阅、造句诊脉、词册速刷与 0-Token 语境刷词、全局长按语境气泡、Android 桌面小组件快照与 1080px 分享图
js/views/                 首页、单词/意群/句子/寻词/翻译/语境刷词视图、多层探索栈、历史书库（内联管理）与四页签设置
sw.js                     PWA App-Shell Service Worker（自动预缓存全部 ESM 子模块）
vendor/                   随仓库提交的运行依赖（idb、Lenis、html-to-image）
scripts/                  build-web.mjs / bump-build.mjs / setup-android-native.mjs / setup-android-widgets.mjs / gen-widget-previews.mjs / gen-native-floor.mjs / fetch-assets.sh / screenshots.mjs
tests/                    单元测试 + Playwright 离线端到端测试套件（20 组 152 例，内置同源 Mock 模型服务）
docs/ARCHITECTURE.md      分层架构、导航回退栈、7-IndexedDB 缓存与数据结构设计说明
docs/TESTING.md           测试套件清单与编写指南
```

</details>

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

- **Seamless user-flow workspaces**: **Dictionary** (living word & chunk entries preserving natural English casing, unified bilingual/Pure-English single-record caching, L2-first conceptual veil & Pushed Output practice coach, global long-press contextual gloss bubble with merged same-line collocation highlights & clickable chunk drill-down, 3-view sentence anatomy, multi-turn reverse context search with `[[anchors]]`, dynamic `>>>` progressive follow-ups, live thinking progress & opt-in web search), **Translator** (up to 5 English registers in one call), and **Reader** (pushed `.reader-workspace` sub-page with RSS full-text fetch, distraction-free Reading Mode, Aa typography panel, reading progress & position memory, zero-overlap 3-color highlights & grouped end-of-article highlight digest with one-click AI explain, inline lookup dock, and A4 literary-periodical PDF export).
- **Zero-loss Wordbooks & Context Quiz**: 13-domain taxonomy + dedicated Sentence Vault (`句本`), inline book management, throttled batch loader, rapid swipe deck, and **full-screen context quiz** (0-token 1-sentence default drawn from Reader highlights/sidenotes/passages → Sentence Vault → cross-word cache → own examples, instant ZH/EN toggle, optional auto-advance & opt-in AI quiz toggle).
- **Predictable layered navigation**: keep-alive L0 tabs, multi-step native L1 push stack, drawer origin restore, unified back-unwind (`window.__TALK_UNWIND_BACK__`), and 5-second undo delete.
- **Native multi-protocol LLM client, TTS & 7-IDB local-first storage**: speaks **OpenAI-compatible**, **Anthropic (Claude Messages API)**, and **Google Gemini** natively from the browser with AES-256-GCM sealed key storage, Qwen TTS (11 built-in presets + custom bundles), optional GitHub Gist / Google Drive cloud sync & offline `.talksync.json` merge bundles (wordbooks, Sentence Vault, word/sentence caches, optional Reader marks/readPos/markDigest), and **9 editorial themes (8 light + Nocturne dark mode with system/light/dark scheme tracks)** + Chinese / English / Pure English (self-hosted Fraunces + Newsreader literary serif pairing) modes.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layered architecture & cache/data-structure design, and [docs/TESTING.md](docs/TESTING.md) for the 19-suite (140-test) offline test harness.
