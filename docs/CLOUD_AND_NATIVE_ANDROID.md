# 现代原生 Android 与 Talk Cloud（Cloudflare Workers + D1 免绑卡）架构指南

本分支（`feat/modern-android-cloud`）基于云端最新 **`origin/master`（Build 408 / `2a56b92`）** 构建。后端 `cloud/` 采用**零 `node:*` 依赖的 Web Standards 核心（Hono + Zod + Web Crypto）**，纯跑在 **Cloudflare Workers + D1 SQLite 免绑卡免费层**上（无信用卡门槛、超额硬停零账单）。

```mermaid
flowchart LR
  subgraph Clients["多端客户端"]
    NATIVE["android-native/\nKotlin 2.0 · Compose M3 · Room WAL\n120Hz graphicsLayer 原生动效 · Glance Widget"]
    WEB["Web PWA / Capacitor (Build 412)\nTalk Cloud · GitHub · Google Drive"]
  end

  subgraph CF["Cloudflare Workers + D1（免绑卡免费层）"]
    ASSETS["Workers Static Assets\n无限免费静态分发 · _headers 强缓存"]
    WORKER["talk-cloud Worker (Hono · ~58 KiB gzip)\nETag 304 · SingleFlight LRU · SSE 透传\nWeb Crypto RS256 & AES-256-GCM Vault"]
    D1["Cloudflare D1 (SQLite)\n450 KB 分片 · (uid, rev) 索引 · 7 天 Time Travel"]
    SECRETS["Workers Secrets\nTALK_VAULT_MASTER_KEY"]
  end

  LLM["OpenAI 兼容 · Anthropic Claude · Google Gemini"]

  NATIVE <-->|HTTP/2 · REST · SSE| WORKER
  WEB <-->|静态资源直出| ASSETS
  WEB <-->|HTTPS · ETag 304 · Google ID Token| WORKER
  WORKER <--> D1
  SECRETS -.-> WORKER
  WORKER -->|零缓冲 SSE 透传| LLM
```

---

## 1. 免费额度与成本边界

| 资源 | 免费额度 | 超额行为 |
| :--- | :--- | :--- |
| **Workers Static Assets**（HTML/JS/CSS/字体） | **无限免费**（不计入 Worker 次数） | 无超额 |
| **Cloudflare Workers**（`/api/*` 与 `/healthz`） | **10 万次请求/天**（单次 CPU ≤ 10 ms） | 暂停至次日 00:00 UTC，**不扣费** |
| **Cloudflare D1 (SQLite)** | **5 GB 存储**（单库 500 MB）· **500 万读行/天** · **10 万写行/天** · 7 天 Time Travel | 暂停至次日 00:00 UTC，**不扣费** |
| **Workers Secrets** | 加密托管 `TALK_VAULT_MASTER_KEY` | 免费 |

> **安全边界**：本方案**不需要绑信用卡**，只用 Workers + D1 + Workers Secrets + Static Assets（不涉及需要绑卡的 R2 / Zero Trust）。唯一可选沾边 Google 的地方，是**免费的 Google 登录 OAuth 客户端 ID**（仅用于签发「你是谁」的身份令牌）。

---

## 2. 核心性能优化清单

| 层级 | 优化手段 | 收益 |
| :--- | :--- | :--- |
| **原生 Android (`android-native/`)** | Kotlin 2.0.21 Compose **Strong Skipping Mode**、全 GPU `Modifier.graphicsLayer` 逐字活版动画（单词 + 意群共用）与非线性物理滑卡（零逐帧重组） | 稳定贴近 120Hz，避免 WebView 主线程/IPC 卡顿 |
| **原生存储 & 网络** | **L1 `LruCache` → L2 Room SQLite (WAL) → L3 OkHttp 单例 HTTP/2 连接池**；`TextToSpeech` 惰性初始化不阻塞 `onCreate` | 冷启动零阻塞，写入同步时并发读取不卡帧 |
| **构建与体积** | Gradle Kotlin DSL + Version Catalog + `enableR8.fullMode=true` + `isShrinkResources=true` + `resourceConfigurations("en", "zh")` + `ProfileInstaller` | 极致压缩 Release APK，启动路径自动预热 Baseline Profile |
| **Workers 边缘架构 (`cloud/`)** | `run_worker_first: ["/api/*", "/healthz"]` 让静态文件直走边缘分发（零 Worker 次数消耗）；关闭 JS 层重复压缩（交由边缘自动 gzip/brotli），`computeWeakEtag` 采用无分配混合哈希，远离 10 ms CPU 限制 | 极速冷启动、静态零额度开销 |
| **D1 SQLite 免费层预算** | 全量快照按 **450 KB** 分片写入 `sync_chunks`（远低于 D1 单行 2 MB 上限）；`If-None-Match` **`304 Not Modified`** 仅读 **1 行**主键；增量同步 `delta_words` 使用复合 `(uid, rev)` 索引与原子 `RETURNING rev` 区间预留（零全表扫描） | 个人日常使用仅消耗免费额度 < 1% |
| **代理防护 & 防雪崩** | `LruCache` + `singleFlight` 并发去重（防 RSS/API 缓存击穿）、纯 JS **SSRF 拦截**（屏蔽私网段、IPv6 loopback/mapped 与元数据 IP）、每 IP 滑动窗口限流 | 安全防刷、防雪崩 |

---

## 3. 从零部署步骤（免绑卡）

### 第 1 步：免费注册 Cloudflare 账号
打开 `https://dash.cloudflare.com/sign-up`，用邮箱免费注册并验证（**全程无需填信用卡**）。

### 第 2 步：在本机终端登录并运行一次初始化脚本
```bash
git clone -b feat/modern-android-cloud https://github.com/WunderMiku/talk.git
cd talk
npx --yes wrangler@4 login
ALLOWED_GOOGLE_EMAILS=<你的Gmail邮箱> ./cloud/deploy-cloudflare.sh
```

脚本会自动完成全部 5 步：
1. 运行 `cloud/scripts/prepare-cf-assets.mjs`，打包 `dist/` 至 `cloud/public/` 并生成 `_headers` 强缓存规则；
2. 自动检查或创建名为 `talk-cloud-db` 的 D1 SQLite 数据库；
3. 生成被 `.gitignore` 忽略的 `cloud/wrangler.deploy.jsonc`（含数据库 UUID 与邮箱白名单）；
4. 执行 `cloud/schema.sql` 建表建索引，并先部署 Worker + 静态资源；
5. 自动生成 256-bit 随机 `TALK_VAULT_MASTER_KEY` 写入 **Cloudflare Workers Secrets**（全程不落盘、不打印），并输出 `https://talk-cloud.<你的子域>.workers.dev`。

### 第 3 步：配置 GitHub Actions 自动推送部署（以后改代码自动上线）
1. 在 Cloudflare 控制台右上角头像 → **My Profile → API Tokens → Create Token**，创建一个自定义 Token，权限勾选：
   - **Account → Workers Scripts → Edit**
   - **Account → D1 → Edit**
   - （可选：如果你的 Token 需要读取资产或子域，勾选 **Account → Account Settings → Read**）
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 添加：
   - **Variables**：
     - `CLOUDFLARE_ACCOUNT_ID`（Cloudflare 右侧栏里的 Account ID）
     - `CF_D1_DATABASE_ID`（脚本最后打印的那串 UUID）
     - `ALLOWED_GOOGLE_EMAILS`（你的 Gmail 邮箱，多个用逗号分隔）
   - **Secrets**：
     - `CLOUDFLARE_API_TOKEN`（刚才创建的 Token）
3. 此后每次推送到 `feat/modern-android-cloud`，[`.github/workflows/deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml) 都会自动跑测试、迁移 schema 并部署。

### 第 4 步：放行 Google 登录来源与回调地址（免绑卡、免费）
拿到 `https://talk-cloud.<你的子域>.workers.dev` 地址后，去 Google Cloud Console → **API 和服务 → 凭据** → 打开仓库对应的 OAuth 2.0 客户端 ID：
1. 在 **「已获授权的 JavaScript 来源」** 添加：`https://talk-cloud.<你的子域>.workers.dev`
2. 在 **「已获授权的重定向 URI」** 添加：`https://talk-cloud.<你的子域>.workers.dev/api/v1/auth/google/callback`
3. 复制右侧的 **客户端密钥（Client Secret，`GOCSPX-...`）**，执行一行命令加密存入 Cloudflare Workers Secrets（不进仓库）：
   ```bash
   npx --yes wrangler@4 secret put GOOGLE_OAUTH_CLIENT_SECRET -c cloud/wrangler.deploy.jsonc
   ```
4. 确认 OAuth 同意屏幕发布状态为 **「生产环境 (In production)」**（测试模式会导致 Google `refresh_token` 每 7 天失效；生产环境下长期有效且 `drive.appdata` 属非敏感权限，个人自用免费免审计）。

> **如果连 Google OAuth 控制台都不想开**：也可以在 `ALLOWED_GOOGLE_EMAILS` 留空并设置环境变量 `ALLOW_SPACE_TOKEN_FALLBACK=true`，客户端填入自设长口令（≥ 8 位）即可使用，但安全性与跨端绑定不如 Google 邮箱白名单锁。

---

## 4. 本地开发与验证命令

### A. 后端单元测试 & Wrangler 打包预检 (`cloud/`)

```bash
npm --prefix cloud install
npm --prefix cloud test          # 9 组全量测试：Web Crypto / SSRF / RS256 / OAuth Code Flow / 90 天会话 / Drive 自动续期 / 真实 SQLite D1 / 零 node:* 校验
npm --prefix cloud run build     # 编译 TypeScript 至 cloud/dist/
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

---

## 5. 安全机制说明（端侧零明文 API Key · 告别 1 小时重登）

- **Google 账号绑定 + 90 天可吊销会话**：后端通过 Web Crypto RS256 校验 Google ID Token + `ALLOWED_GOOGLE_EMAILS` 邮箱白名单锁死后，签发 256-bit 随机长期会话（`tks_...`，默认 90 天滑动续期，D1 `auth_sessions` 仅存 SHA-256 哈希，支持一键退出吊销）。
- **Google Drive 后台静默自动续期（`/api/v1/auth/gdrive-token`）**：走标准 Authorization Code Flow 获取的 `refresh_token` 以用户 `uid` 为 AAD、经 AES-256-GCM 加密存进 D1 `oauth_tokens`；前端与原生 Android 同步 Google Drive 时后台自动换取新的 1 小时 `access_token`，不再弹窗重登，且**原有 Google Drive 词册与缓存无需迁移**。
- **服务端 AES-256-GCM 密钥库（`/api/v1/vault/profiles`）**：所有 LLM API Key 以用户 `uid` 作为 AAD、用 **Workers Secrets** 托管的 `TALK_VAULT_MASTER_KEY` 加密存进 D1，密文格式 `enc:v1:<iv>.<tag>.<ct>`；接口仅返回脱敏尾号（如 `sk-••••4f9a`），**明文永不下发回 Web 或 Android 客户端**。
- **鉴权 LLM 代理（`/api/v1/llm/chat` · `/models` · `/ping`）**：Web（`js/llm-client.js`）与原生 Android（`LlmClient.kt`）只需传 `profileId` + 90 天会话令牌，后端解密后实时零缓冲透传 SSE 流。
