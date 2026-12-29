# 现代原生 Android 与 Google Cloud Run / Firestore 架构指南

本分支（`feat/modern-android-cloud`）基于云端最新 **`origin/master`（Build 408 / `2a56b92`）** 构建，在**完全兼容现有零构建 Web PWA 与 20 组离线测试**的基础上，新增了面向现代工具链与 Google Cloud 免费层的全栈升级：

```mermaid
flowchart LR
  subgraph Clients["多端客户端"]
    NATIVE["android-native/\nKotlin 2.0 · Compose M3 · Room WAL\n120Hz graphicsLayer 原生动效 · Glance Widget"]
    WEB["Web PWA / Capacitor (Build 409)\nTalk Cloud (GCP) · GitHub · Google Drive"]
  end

  subgraph GCP["Google Cloud 免费层（Cloud Run + Firestore Native）"]
    RUN["talk-cloud (Hono + TypeScript)\n压缩 · ETag 304 · SingleFlight LRU\nSSE 透传 · SSRF 安全 RSS 正文代理"]
    FS["Cloud Firestore Native\n分片快照 (≤ ~5 读/次) + 增量 rev 索引"]
  end

  LLM["OpenAI 兼容 · Anthropic Claude · Google Gemini"]

  NATIVE <-->|HTTP/2 · REST · SSE| RUN
  WEB <-->|HTTPS · ETag 304 · AES-GCM Token| RUN
  RUN <--> FS
  NATIVE -->|BYOK 直连或代理| LLM
  RUN -->|零缓冲 SSE 透传| LLM
```

---

## 1. 核心性能优化清单

| 层级 | 优化手段 | 收益 |
| :--- | :--- | :--- |
| **原生 Android (`android-native/`)** | Kotlin 2.0.21 Compose **Strong Skipping Mode**、全 GPU `Modifier.graphicsLayer` 逐字活版动画（单词 + 意群共用）与非线性物理滑卡（零逐帧重组） | 稳定贴近 120Hz，避免 WebView 主线程/IPC 卡顿 |
| **原生存储 & 网络** | **L1 `LruCache` → L2 Room SQLite (WAL) → L3 OkHttp 单例 HTTP/2 连接池**；`TextToSpeech` 惰性初始化不阻塞 `onCreate` | 冷启动零阻塞，写入同步时并发读取不卡帧 |
| **构建与体积** | Gradle Kotlin DSL + Version Catalog + `enableR8.fullMode=true` + `isShrinkResources=true` + `resourceConfigurations("en", "zh")` + `ProfileInstaller` | 极致压缩 Release APK，启动路径自动预热 Baseline Profile |
| **Cloud Run 后端 (`cloud/`)** | `hono/compress` 压缩 + 不可变静态缓存 (`?v=` / `fonts/` `max-age=31536000, immutable`) + 1-Read `If-None-Match` **`304 Not Modified`** | 极大减少重复拉取与流量消耗 |
| **Firestore 免费层预算** | 全量快照按 ~650KB 分片写入 `users/{uid}/sync_chunks/*`，拉取仅需 **≤ ~5 次读取**；安卓增量同步走 `users/{uid}/words` `rev` 索引 | 轻松控制在每天 50k 读取 / 20k 写入免费额度内 |
| **代理防护 & 防雪崩** | `LruCache` + `singleFlight` 并发去重（防 RSS/API 缓存击穿）、严格 **SSRF 拦截**（屏蔽私网段与 `169.254.169.254` 元数据）、每 IP 滑动窗口限流 | 256 MiB 免费容器下内存稳定可控、安全防刷 |

---

## 2. 本地开发与验证命令

### A. Cloud Run 后端 (`cloud/`)

```bash
npm --prefix cloud install
npm --prefix cloud test        # 单元 + HTTP 全链路集成测试（含 304 / SSE / RSS / SSRF）
npm --prefix cloud run build   # 编译 TypeScript 至 cloud/dist/
npm --prefix cloud run dev     # 本地热重载（默认 file 后端存于 cloud/.data/）
```

### B. Docker 容器化验证

```bash
docker build -t talk-cloud:local .
docker run --rm -p 8080:8080 -e STORAGE_BACKEND=memory talk-cloud:local
# 健康检查: http://127.0.0.1:8080/healthz
```

### C. 现代原生 Android (`android-native/`)

```bash
cd android-native
./gradlew testDebugUnitTest assembleDebug assembleRelease --no-daemon
```

产物位置：
- Debug APK: `android-native/app/build/outputs/apk/debug/app-debug.apk`
- R8 Release APK: `android-native/app/build/outputs/apk/release/app-release.apk`

> 如环境访问 `repo1.maven.org` 触发 HTTP 429，`android-native/settings.gradle.kts` 已内置 Google Maven Central 镜像优先策略。

---

## 3. Google Cloud Run + Firestore + Secret Manager 密钥库一键部署

### 方式一：一次性初始化 GitHub Actions 免密钥自动推送部署（推荐）

只需在 **Google Cloud Shell** 运行一次初始化脚本，即可启用全部 API、建好 Firestore、自动生成放进 **GCP Secret Manager** 的 `talk-vault-master-key`（AES-256-GCM 主密钥），并配好免私钥的 Workload Identity Federation：

```bash
GOOGLE_CLOUD_PROJECT=<你的-GCP-项目ID> \
ALLOWED_GOOGLE_EMAILS=<你的邮箱@gmail.com> \
  ./cloud/setup-gcp-wif.sh
```

脚本执行完毕后会直接打印出 5 个值，将其填入 GitHub 仓库的 **Settings → Secrets and variables → Actions**：
- **Variables**：`GCP_PROJECT_ID`、`GCP_REGION`、`ALLOWED_GOOGLE_EMAILS`
- **Secrets**：`GCP_WIF_PROVIDER`、`GCP_SERVICE_ACCOUNT`

配置完成后，**每次推送代码到分支，GitHub Actions（[`.github/workflows/deploy-cloud-run.yml`](../.github/workflows/deploy-cloud-run.yml)）都会全自动测试并部署到 Google Cloud Run**。

### 方式二：直接手动一键部署

```bash
GOOGLE_CLOUD_PROJECT=<你的-GCP-项目ID> \
ALLOWED_GOOGLE_EMAILS=<你的邮箱@gmail.com> \
  ./cloud/deploy-gcp.sh
```

### 安全机制说明（端侧零明文 API Key）

- **Google 账号绑定与邮箱白名单锁死**：后端原生 RS256 校验 Google Sign-In ID Token（`https://www.googleapis.com/oauth2/v3/certs`）；一旦配置了 `ALLOWED_GOOGLE_EMAILS`，默认同时关闭空间口令旁路（除非显式设置 `ALLOW_SPACE_TOKEN_FALLBACK=true`），非白名单账号返回 `403`。
- **服务端 AES-256-GCM 密钥库（`/api/v1/vault/profiles`）**：所有 LLM API Key 以用户 `uid` 作为 AAD、用 GCP Secret Manager 托管的 `TALK_VAULT_MASTER_KEY` 加密存进 Firestore，接口仅返回脱敏尾号（如 `sk-••••4f9a`），**明文永不下发回 Web 或 Android 客户端**。
- **鉴权 LLM 代理（`/api/v1/llm/chat` · `/models` · `/ping`）**：Web（`js/llm-client.js`）与原生 Android（`LlmClient.kt`）只需传 `profileId` + Google Bearer ID Token，后端解密后实时透传 SSE 流。
- **最后一步**：拿到 Cloud Run 输出的 `https://talk-cloud-xxxx.run.app` 网址后，在 Google Cloud Console → API 和服务 → 凭据 → OAuth 2.0 客户端 ID 里，将该网址添加到「已获授权的 JavaScript 来源」即可一键 Google 登录。
