# 测试

仓库里的 `tests/` 是一套**离线**的端到端测试：静态页面 + 一个可编排的假模型，跑在同一个本地源上。不需要 API key，也不访问外网。

```bash
npm install          # 装 Playwright 与 Capacitor Android 打包依赖；站点本身零构建步骤
npx playwright install chromium
npm test             # 全部套件
npm test -- chunk    # 只跑文件名/标题匹配的套件
npm test -- --list   # 列出套件与用例
npm test -- --filter cache   # 只跑名字匹配的用例
npm test -- --headed         # 开窗口看过程
```

## 为什么是一个自定义 harness

站点是纯静态的：没有 bundler、没有运行时依赖，也不该为了测试把 Vitest/Jest 拉进来。`tests/lib/harness.mjs` 实现了一个约 300 行的 runner（`suite` / `test` / `expect` / `runSuite`），断言覆盖常用形状；错误输出会指回 `tests/` 里的行。

## 一个源上的假模型

`tests/lib/server.mjs` 同时提供：

- 静态文件服务（就是仓库根目录，带 `cache-control: no-store`）；
- `POST /__mock/*` 的模型端点，按请求体里的 `task` 分派。

页面把 `baseUrl` 指到 `${origin}/__mock`，于是请求天然同源：没有 CORS 预检，也没有跨协议改写。响应可以按 task 排队、按 query 精确匹配，也可以模拟截断、500、挂起和 SSE 分块。

```js
server.mock.setFallback("word", { fixture: "word-min" });   // 该 task 的默认响应
server.mock.on({ task: "word", query: "take" }, { fixture: "word-take" });
server.mock.queue({ task: "word" }, [{ status: 500 }, { fixture: "word-min" }]);
server.mock.requestsOf("word");   // 抓到的请求，用来断言"没有重复请求"
```

`tests/lib/browser.mjs` 负责浏览器：每个用例一个 context（`serviceWorkers: "block"`，避免 SW 缓存干扰），预置 `talk.model.v1` 指向 `__mock`，并收集 `pageerror` / console error。`config: null` 就是"没连模型"的离线场景。

## 桩数据

`tests/fixtures/*.json` 是模型会返回的 JSON 本体，不是包裹层：

| 文件 | 用途 |
| --- | --- |
| `word-min` / `word-take` / `word-obfuscate` | 单词页响应、嵌套词层点开的 `take`、防幻觉/缓存校验样本 |
| `chunk-takeoff` / `chunk-bytheway` | 意群页完整响应（多义、词眼、槽位、变形、来历、例句） |
| `sentence-min` / `sentence-two` / `sentence-copula` / `sentence-legacy` | 单句 / 多句意群切分、孤立系动词合并与旧版无 `segments` 降级 |
| `reverse-arrive` | 语境寻词兜底响应 |
| `reader-overview` / `reader-block` / `reader-quick-gloss` | 长文精读概览、分段解析与行内速查响应 |
| `theme-min` / `translator-min` | 主题例句补全与多风格翻译兜底 |

加一个场景 = 加一个 fixture，或在套件里用 `{ content: "..." }` 直接给字符串。

## 套件（共 20 组 155 例）

| 套件 | 类型 | 覆盖 |
| --- | --- | --- |
| `core-and-normalize.spec.mjs` | 单元 | 工具函数、日志脱敏、action 分发、流式预览、自然英文大小写数据归一化防幻觉、义项例句微批次拆分与防跨词上下文污染校验、`>>>` 尾标与嵌套 `>` 引用解析，以及主题沙龙词册去重选词算法、每日一词（含非贬义过滤）、RSS/Atom 解析与网页正文抓取、词册速刷手势曲线 |
| `llm-client.spec.mjs` | 单元 | OpenAI 兼容 / Anthropic (Claude) / Google Gemini 协议、SSE 流式、可选联网搜索 `webSearchSpec` 与 HTTP 400 自动回退、**Talk Cloud 零本地 Key 云端密钥库代理（chat / SSE / models / ping）**、重试与扩展思考 |
| `reader-parser.spec.mjs` | 单元 | 长文解析、标题提取、SHA-1 hash 与 `registerParser` 扩展点 |
| `wordbooks.spec.mjs` | 单元 | 多书库迁移、导入导出、13 类学术文献标准分组归一、一键归回密集书库、独立「句本（`sentence-vault`）」自动分流迁移与 AI 零丢失分册不变式 |
| `cloud-sync.spec.mjs` | 单元 | 词册与句本（`sentence-vault`）并集及已分类优先合并、跨设备有词无缓存互补填充、深度升级与主题例句并集、句子分析缓存（`sentenceCache`）双语合并与合并包往返、精读文档可选合并及强制覆盖差异预检、精读划线批注按 id 并集合并（墓碑优先）、最新阅读位置保留，以及 **Talk Cloud（Cloudflare Workers + D1）配置归一、90 天会话与 Google Drive 后台静默续期、ETag 304 推拉** |
| `deck-quiz.spec.mjs` | 单元+E2E | 0-Token 语境刷词词形/可分短语匹配与单句精裁（保留「展开整段」）、精读划线/词注/正文 → 句本 → 跨词缓存 → 本词例句四级语境排序、反义词/同词性双语干扰项（排除近义词）、全屏语境刷词中/英实时切换、默认 0 Token 与可选顶部/设置「AI 精准出题」开关及缓存复用、默认答对不自动切词与可选自动切词开关、完整词卡往返与错词重刷 |
| `shell.spec.mjs` | 单元 | 构建号同步、`sw.js` 预缓存覆盖完整性、全量 JS 语法校验、文档同步防漂移与 Android IME/键盘 Insets 校验 |
| `widget.spec.mjs` | 单元+E2E | 14 天小组件快照构造与 9 套主题色板（含 Nocturne 深色与 `inkSoft` 层级）、4 款固定尺寸 Android 2×2/4×2 原生小组件及大字 `autoSizeTextType` 防断行/顶栏合并书名与 `01/24` 序号/满高单层无内框循环滑动 `RemoteViewsService`/透明点击路由 `TalkWordbookRouterActivity`/预览缩略图/词册独立配置页/早安通知幂等生成校验、设置开关与默认绑定词册持久化、深链直达词条/句子/词册及英文界面翻译 |
| `word.spec.mjs` | E2E | 查词、自然英文大小写呈现、义项与例句渲染、**点击词义动态展开/收起例句（含预生成、懒加载动画写回缓存与词册防污染批处理）**、全应用进入单词页自动发音、刷新命中缓存、同根词与常见搭配抽屉、切换语言保留复制按钮 SVG、长音标动态压缩与顶栏问 AI / 底栏精简、跨词形收藏态同步、**全局英文句长按语境气泡（含同行合并搭配高亮、意群直钻、无搭配静默隐藏与精读区隔离）**、生成脚注 |
| `chunk.spec.mjs` | E2E | 多词短语判为意群、全部区块渲染、刷新命中缓存、缓存仪表盘打开意群与重新生成/删除缓存 |
| `sentence.spec.mjs` | E2E | 三视角切换（原句 / 意群切分 / 按需展示信息焦点）、无 `modifier` 语段隐藏焦点按钮、行几何不变、点击意群、旧缓存降级，以及收藏句子自动落入「句本」并准确显示缓存实心圆点与译文预览 |
| `reverse.spec.mjs` | E2E | Markdown + `[[...]]` 行内锚点（单词 / 2 词意群 / 整句三层分流）、`>>>` 模型动态上下文追问（流式隐藏、持久化、无推荐不显示兜底）、可选联网搜索开关与实时检索进度/参考来源卡片、Pure English 与 English 模式提示词、中文首轮禁科普防线、多轮追问上下文保真、重生成去重、失败重试、刷新恢复、问 AI 返回原词页/词册词卡、原生推入/浮层/桌面端对话顺畅滚动与底部输入框固定，以及单词表格长按慢上浮进入 |
| `reader.spec.mjs` | E2E | 内置离线示例精读、AI 导读与分段管线、纯读模式（隐藏导读/侧边词注与查词浮坞、仅划线、文末「完成阅读」退出并衔接精解）、精读子页面叠层与词卡嵌套回退、切换语言自动重生成缺失精读内容、底部速查 Dock（拖拽划词不自动翻译）、PDF 装订边距与经典外刊 A4 打印版式、阅读进度条与全模式（含 Pure English）Aa 排版偏好持久化、零重叠多词划线批注、文末按句归并高亮词与一键语境精解持久化 |
| `cache.spec.mjs` | E2E | 词条缓存 JSON 导出、清空、导入与重新命中校验 |
| `salon.spec.mjs` | E2E | 首页主题沙龙词册优先选词与跨版去重、每日自动印一版防重复、手动「再印一版」保留，以及仅用户主动切换（返回主页不自动随机换展） |
| `tts.spec.mjs` | 单元+E2E | `qwen-audio-3.1-tts-flash` 默认 `Cindy_v3.1` 音色、美/英/双语 11 套多场景预设与一键换口音、个人自定义配套方案保存/持久化/删除、单词/意群词典级发音守卫、重生成语音自动轮换备选模型/音色并覆写主缓存、Android 原生 `TalkNativeTtsBridge` 系统语音桥接，以及 `SpeechSynthesizer` 请求与 `talk.audio.v1` 缓存隔离 |
| `share.spec.mjs` | E2E | 1080px 宽分享图合成 |
| `offline.spec.mjs` | E2E | 无 key 时的离线未收录页与改判行（不发请求） |
| `theme.spec.mjs` | E2E | Retro Stub 主题 token 生效与直角卡片；Nocturne 深夜模式浅/深主题分轨切换、日间主题无损还原，以及设置/首页/词条/翻译五语域/语境寻词/精读/历史书库全工作区零亮白/荧光色泄漏审计 |
| `ui-stability.spec.mjs` | E2E | 设置四页签与死设置清除、设置按钮幂等性、500 词条缓存性能、词头下伸间距与减弱动态可见性、平板词条顶部人体工程学留白、原生 L1 多步推入/骨架屏原地过渡/返回动效防闪烁、**浏览动线全链路回归（抽屉来源恢复、统一逐层回退、精读模态回退、重复点击激活 Tab 归位、寻词删除撤销 Toast、内联词册管理与历史抽屉首屏样式隔离）**、全 8 套浅色主题宽屏沙龙与三模式滑块对齐/防遮挡、Folio Press 无荧光色残留、输入框中段插入零属性抖动、先英后中直连与试写一句诊脉持久化、词册批量后台加载与词册速刷手势、RSS 订阅管理/首页固定来信与精读直达、抽屉下拉手势关闭、嵌套抽屉、Android 返回键、精读子页面随模块切换关闭归位、三模式切换与双语单缓存补全、Pure English 文艺衬线排版与防方框回落，以及 IDB 迁移 |

## 加用例

```js
import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";

suite("my feature", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
  });
  s.afterAll((state) => state.env.close());

  s.test("does the thing", async (state, t) => {
    const page = await state.env.newPage();
    await page.open("/");
    t.expect(state.env.server.mock.requestsOf("word").length).toBe(0);
  });
});
```

约定：断言页面行为，别断言实现细节；优先用 `page.waitForPage("word")` 等路由稳定，而不是 `waitForTimeout`。

## 排错

- **Chromium 起不来**：`npx playwright install --with-deps chromium`（Debian/Ubuntu）。
- **想看不发请求的断言**：`server.mock.reset()` 只清规则与请求记录，不清 fallback；需要重放规则就在 `beforeEach` 里重新 `on(...)`。
- **页面一直显示旧代码**：测试会屏蔽 Service Worker；手动打开预览时用 `127.0.0.1`（本地不注册 SW）。
