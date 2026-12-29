# 现代原生 Android 与 Talk Cloud（Cloudflare Workers + D1 免绑卡 / 可选 Cloud Run）架构指南

本分支（`feat/modern-android-cloud`）基于云端最新 **`origin/master`（Build 408 / `2a56b92`）** 构建。后端 `cloud/` 采用**零 `node:*` 依赖的 Web Standards 核心（Hono + Zod + Web Crypto）**，默认推荐 **Cloudflare Workers + D1 SQLite 免绑卡免费层**（无信用卡门槛、超额硬停零账单），同时完整保留 **Google Cloud Run + Firestore Native** 部署路径。

```mermaid
flowchart LR
  subgraph Clients["多端客户端"]
    NATIVE["android-native/\nKotlin 2.0 · Compose M3 · Room WAL\n120Hz graphicsLayer 原生动效 · Glance Widget"]
    WEB["Web PWA / Capacitor (Build 411)\nTalk Cloud · GitHub · Google Drive"]
  end

  subgraph CF["推荐：Cloudflare Workers + D1（免绑卡免费层）"]
    ASSETS["Workers Static Assets\n无限免费静态分发 · _headers 强缓存"]
    WORKER["talk-cloud Worker (Hono · 57 KiB gzip)\nETag 304 · SingleFlight LRU · SSE 透传\nWeb Crypto RS256 & AES-256-GCM Vault"]
    D1["Cloudflare D1 (SQLite)\n450 KB 分片 · (uid, rev) 索引 · 7 天 Time Travel"]
    SECRETS["Workers Secrets\nTALK_VAULT_MASTER_KEY"]
  end

  subgraph GCP["可选：Google Cloud Run + Firestore（需绑结算账号）"]
    RUN["talk-cloud 容器 (Dockerfile)"]
    FS["Firestore Native + Secret Manager"]
  end

  LLM["OpenAI 兼容 · Anthropic Claude · Google Gemini"]

  NATIVE <-->|HTTP/2 · REST · SSE| WORKER
  WEB <-->|静态资源直出| ASSETS
  WEB <-->|HTTPS · ETag 304 · Google ID Token| WORKER
  WORKER <--> D1
  SECRETS -.-> WORKER
  WORKER -->|零缓冲 SSE 透传| LLM
  RUN <--> FS
```

---

## 1. 两个云端部署方案对比

| 维度 | Cloudflare Workers + D1（**推荐·免绑卡**） | Google Cloud Run + Firestore（可选） |
| :--- | :--- | :--- |
| **是否需要绑卡** | **不需要信用卡** | 需要绑定 Cloud Billing 结算账号 |
| **超额计费风险** | **零风险**：到日限额自动暂停至次日 00:00 UTC | 升级付费结算账号后超额按量计费 |
| **免费额度** | 静态资源**无限免费** · Worker **10 万次/天**（CPU ≤ 10 ms）· D1 **5 GB 存储 / 500 万读行/天 / 10 万写行/天** | Cloud Run 200 万请求/月 · Firestore 5 万读/天、2 万写/天 |
| **主密钥托管** | **Workers Secrets**（`TALK_VAULT_MASTER_KEY`） | GCP **Secret Manager**（`talk-vault-master-key`） |
| **自动推送 CI** | [`.github/workflows/deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml) | [`.github/workflows/deploy-cloud-run.yml`](../.github/workflows/deploy-cloud-run.yml) |

> **安全边界**：本方案**只使用** Cloudflare Workers + D1 + Workers Secrets + Static Assets，完全不涉及需要绑卡的 R2 或 Zero Trust。

---

## 2. 核心性能优化清单

| 层级 | 优化手段 | 收益 |
| :--- | :--- | :--- |
| **原生 Android (`android-native/`)** | Kotlin 2.0.21 Compose **Strong Skipping Mode**、全 GPU `Modifier.graphicsLayer` 逐字活版动画（单词 + 意群共用）与非线性物理滑卡（零逐帧重组） | 稳定贴近 120Hz，避免 WebView 主线程/IPC 卡顿 |
| **原生存储 & 网络** | **L1 `LruCache` → L2 Room SQLite (WAL) → L3 OkHttp 单例 HTTP/2 连接池**；`TextToSpeech` 惰性初始化不阻塞 `onCreate` | 冷启动零阻塞，写入同步时并发读取不卡帧 |
| **构建与体积** | Gradle Kotlin DSL + Version Catalog + `enableR8.fullMode=true` + `isShrinkResources=true` + `resourceConfigurations("en", "zh")` + `ProfileInstaller` | 极致压缩 Release APK，启动路径自动预热 Baseline Profile |
| **Workers 边缘架构 (`cloud/`)** | `run_worker_first: ["/api/*", "/healthz"]` 让 HTML/JS/CSS/字体直走边缘静态分发（不消耗 10 万次/天 Worker 额度）；Worker 仅 **57.7 KiB gzip**，关闭 JS 层重复压缩（交由边缘自动 gzip/brotli），`computeWeakEtag` 采用无分配混合哈希，远离 10 ms CPU 限制 | 极速冷启动、静态零额度开销 |
| **D1 SQLite 免费层预算** | 全量快照按 **450 KB** 分片写入 `sync_chunks`（远低于 D1 单行 2 MB 上限）；`If-None-Match` **`304 Not Modified`** 仅读 **1 行**主键；增量同步 `delta_words` 使用复合 `(uid, rev)` 索引与原子 `RETURNING rev` 区间预留（零全表扫描） | 个人日常使用仅消耗免费额度 < 1% |
| **代理防护 & 防雪崩** | `LruCache` + `singleFlight` 并发去重（防 RSS/API 缓存击穿）、纯 JS **SSRF 拦截**（屏蔽私网段、IPv6 loopback/mapped 与元数据 IP）、每 IP 滑动窗口限流 | 跨运行时安全防刷、防雪崩 |

---

## 3. Cloudflare Workers + D1 一键部署（免绑卡）

### 前置条件（免费注册，无需填信用卡）
1. 注册一个免费 Cloudflare 账号（`https://dash.cloudflare.com/sign-up`）。
2. 本机终端登录一次 Wrangler（或准备好 Cloudflare API Token，权限仅需 `Workers Scripts: Edit` + `D1: Edit`）：
   ```bash
   npx --yes wrangler@4 login
   ```

### 方式一：本地 / 终端一键初始化并部署（推荐首次执行）

```bash
ALLOWED_GOOGLE_EMAILS=<你的邮箱@gmail.com> ./cloud/deploy-cloudflare.sh
```

脚本会自动完成全部 5 步：
1. 运行 `cloud/scripts/prepare-cf-assets.mjs`，打包 `dist/` 至 `cloud/public/` 并生成 `_headers` 强缓存规则；
2. 自动检查或创建名为 `talk-cloud-db` 的 D1 SQLite 数据库；
3. 生成被 `.gitignore` 忽略的 `cloud/wrangler.deploy.jsonc`（含数据库 UUID 与邮箱白名单）；
4. 执行 `cloud/schema.sql` 建表建索引，并先部署 Worker + 静态资源；
5. 自动生成 256-bit 随机 `TALK_VAULT_MASTER_KEY` 写入 **Cloudflare Workers Secrets**（全程不落盘、不打印），并输出 `https://talk-cloud.<你的子域>.workers.dev`。

### 方式二：GitHub Actions 推送自动部署

把脚本末尾打印的 4 个值填入 GitHub 仓库 **Settings → Secrets and variables → Actions**：
- **Variables**：`CLOUDFLARE_ACCOUNT_ID`、`CF_D1_DATABASE_ID`、`ALLOWED_GOOGLE_EMAILS`（可选还有 `CF_WORKER_NAME`、`CF_D1_DB_NAME`）
- **Secrets**：`CLOUDFLARE_API_TOKEN`（权限：`Workers Scripts: Edit`、`D1: Edit`）

> 首次部署时记得确保 Workers Secrets 里已存入 `TALK_VAULT_MASTER_KEY`（运行一次 `deploy-cloudflare.sh` 或 `npx wrangler secret put TALK_VAULT_MASTER_KEY`）。此后每次推送到分支，[`.github/workflows/deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml) 都会自动跑测试、执行 schema 迁移并发布。

### 最后一步：授权 Google 登录来源
拿到 `https://talk-cloud.<你的子域>.workers.dev` 地址后，在 Google Cloud Console（OAuth 客户端凭据免费，无需绑卡）将该网址添加到「已获授权的 JavaScript 来源」即可一键 Google 登录并启用云端加密密钥库。

---

## 4. 本地开发与验证命令

### A. 后端单元测试 & Wrangler 打包预检 (`cloud/`)

```bash
npm --prefix cloud install
npm --prefix cloud test        # 8 组全量测试：Web Crypto / SSRF / RS256 / 真实 SQLite D1 / worker.ts / 零 node:* 校验
npm --prefix cloud run build   # 编译 TypeScript 至 cloud/dist/
npm --prefix cloud run cf:assets # 打包静态资源至 cloud/public/ 并生成 _headers
```

### B. 现代原生 Android (`android-native/`)

```bash
cd android-native
./gradlew testDebugUnitTest assembleDebug assembleRelease --no-daemon
```

产物位置：
- Debug APK: `android-native/app/build/outputs/apk/debug/app-debug.apk`
- R8 Release APK: `android-native/app/build/outputs/apk/release/app-release.apk`

> 如环境访问 `repo1.maven.org` 触发 HTTP 429，`android-native/settings.gradle.kts` 已内置 Google Maven Central 镜像优先策略。

### C. 可选：Google Cloud Run + Firestore（需绑结算账号）

如未来需要迁移到 Google Cloud Run，可直接运行 [cloud/setup-gcp-wif.sh](../cloud/setup-gcp-wif.sh)（WIF + Secret Manager）或 [cloud/deploy-gcp.sh](../cloud/deploy-gcp.sh)，详见该脚本头部注释。

---

## 5. 安全机制说明（端侧零明文 API Key）

- **Google 账号绑定与邮箱白名单锁死**：后端采用纯 **Web Crypto RS256** 校验 Google Sign-In ID Token（`https://www.googleapis.com/oauth2/v3/certs`）；一旦配置了 `ALLOWED_GOOGLE_EMAILS`，默认同时关闭空间口令旁路（除非显式设置 `ALLOW_SPACE_TOKEN_FALLBACK=true`），非白名单账号返回 `403`。
- **服务端 AES-256-GCM 密钥库（`/api/v1/vault/profiles`）**：所有 LLM API Key 以用户 `uid` 作为 AAD、用 **Workers Secrets**（或 GCP Secret Manager）托管的 `TALK_VAULT_MASTER_KEY` 加密存进 D1（或 Firestore），密文格式 `enc:v1:<iv>.<tag>.<ct>` 跨运行时 100% 互通；接口仅返回脱敏尾号（如 `sk-••••4f9a`），**明文永不下发回 Web 或 Android 客户端**。
- **鉴权 LLM 代理（`/api/v1/llm/chat` · `/models` · `/ping`）**：Web（`js/llm-client.js`）与原生 Android（`LlmClient.kt`）只需传 `profileId` + Google Bearer ID Token，后端解密后实时零缓冲透传 SSE 流。
