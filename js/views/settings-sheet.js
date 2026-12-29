/* ============================================================
   talk. — Settings sheet, provider/channel editor & preferences
   ============================================================ */

import { $, $$, esc, attr, shorten, tapFeedback } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { DIAG_KEY, clearAllDiagnostics } from "../core/diagnostics.js";
import { HOME_WIDGETS_ENABLED } from "../features/widget-snapshot.js";
import {
  DEFAULT_QWEN_TTS_MODEL,
  DEFAULT_QWEN_TTS_VOICE,
  QWEN_TTS_ACCENTS,
  QWEN_TTS_PRESETS,
  allQwenTtsPresets,
  normalizeCustomTtsPresets,
  normalizeQwenVoice,
  qwenTtsPresetById,
  qwenTtsProfile,
  qwenTtsEndpoint
} from "../features/tts.js";
import {
  normalizeCloudSyncConfig,
  isCloudSyncConfigured,
  isGdriveTokenFresh,
  isTalkCloudSessionFresh,
  hasTalkCloudDriveRefresh,
  effectiveGdriveClientId,
  buildLocalSyncBundle,
  parseLocalSyncBundle,
  computeSyncPlan,
  testCloudConnection,
  pullCloudSnapshot,
  pushCloudSnapshot,
  buildGdriveAuthUrl,
  buildTalkCloudGoogleAuthUrl,
  cloudRunCheckOAuthCapabilities,
  cloudRunExchangeIdTokenForSession,
  renewGdriveTokenViaTalkCloud,
  cloudRunLogout,
  requestGdriveTokenViaGis,
  requestGoogleIdTokenViaGis,
  cloudRunListVaultProfiles,
  cloudRunSaveVaultProfile,
  cloudRunDeleteVaultProfile,
  isNativeApp,
  getNativeAppScheme,
  currentRedirectUri,
  GITHUB_TOKEN_CREATE_URL,
  GDRIVE_ENABLE_API_URL,
  GDRIVE_CREDENTIALS_URL
} from "../storage/cloud-sync.js";

const PROTOCOL_OPTIONS = [
  { id: "openai", label: "OpenAI 兼容" },
  { id: "anthropic", label: "Anthropic (Claude)" },
  { id: "google", label: "Google Gemini" }
];

const PROTOCOL_DEFAULT_URLS = {
  google: "https://generativelanguage.googleapis.com/v1beta",
  anthropic: "https://api.anthropic.com/v1",
  openai: ""
};

const CHANNEL_PICKS = {
  google: ["gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-pro"],
  anthropic: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-5", "claude-3-7-sonnet-latest"],
  openai: ["deepseek-chat", "gpt-4o-mini", "qwen3.7-flash", "moonshot-v1-8k"]
};

function protocolBadge(protocol) {
  if (protocol === "google") return "Gemini";
  if (protocol === "anthropic") return "Anthropic";
  return "OpenAI 兼容";
}

function profileHost(profile) {
  try {
    return new URL(String(profile.baseUrl || "")).host;
  } catch (_) {
    return String(profile.baseUrl || "").replace(/^https?:\/\//, "").split("/")[0] || "未填地址";
  }
}

function readProviderForm(previous = {}) {
  const read = (name) => $(`[data-provider-field="${name}"]`)?.value;
  const baseUrl = String(read("baseUrl") ?? previous.baseUrl ?? "").trim();
  const name = String(read("name") ?? previous.name ?? "").trim();
  const protocol = previous.protocol || "openai";
  return {
    id: previous.id || `channel-${Date.now()}`,
    name,
    protocol,
    provider: previous.provider || (protocol === "google" ? "google" : protocol === "anthropic" ? "anthropic" : "custom"),
    baseUrl,
    model: String(read("model") ?? previous.model ?? "").trim(),
    apiKey: String(read("apiKey") ?? previous.apiKey ?? ""),
    models: previous.models || [],
    note: previous.note || "",
    thinkingCapable: Boolean(previous.thinkingCapable) || protocol === "anthropic",
    enableThinking: Boolean(previous.enableThinking),
    thinkingBudget: Number(previous.thinkingBudget) || 0,
    isNew: Boolean(previous.isNew)
  };
}

function channelPicks(profile, models) {
  const proto = profile.protocol || "openai";
  const picks = CHANNEL_PICKS[proto] || CHANNEL_PICKS.openai || [];
  return picks.filter((id) => models.includes(id));
}

export function createSettingsSheet({
  state,
  overlayRoot,
  llm: LLM,
  appVersion,
  appBuild,
  providerTemplates,
  customTemplate,
  detailLevels,
  sentenceLevels,
  prefetchLimit,
  sentenceCache,
  copyFor,
  openSheetShell,
  closeSheet,
  activeProfile,
  applyProfileToSettings,
  syncDraftProfile,
  profileSupportsThinking,
  hasModelConfig,
  persistSettings,
  applyCacheDisplay,
  refreshCacheBorders,
  activeWordData,
  schedulePrefetch,
  hydrateLayerWithModel,
  sentenceLevelOf,
  reverseZoneName,
  exampleStyleFor,
  saveExampleStyles,
  wordCacheSummary,
  wordCacheStats,
  exportAllRecords = () => [],
  applySyncedRecords = async () => 0,
  exportAllSentenceRecords = () => [],
  applySyncedSentenceRecords = async () => 0,
  syncSavedFromWordbooks = () => {},
  themeCacheStatsSync,
  formatBytes,
  diagText,
  fullDiagText = diagText,
  refreshTtsError,
  renderThemeCacheStats,
  applyContentCopy,
  refreshThemedPage,
  getWord,
  scheduleThemeExamples,
  rssService = null,
  onCloudSyncChanged = () => {},
  onLangChange = () => {},
  onSettingsCommitted = () => {},
  onDailyNotifyTest = () => {},
  toast
}) {
  const VALID_TABS = new Set(["model", "reading", "appearance", "data"]);

  function resolveTab(tab) {
    if (tab === "tts") return "reading";
    return VALID_TABS.has(tab) ? tab : "model";
  }

  function settingsStatus(text) {
    const target = $("#settings-save-status");
    if (target) target.textContent = window.TALK_I18N?.t ? window.TALK_I18N.t(text) : text;
  }

  function commitSettingsDraft() {
    if (!state.draft) return;
    if (state.settingsSaveTimer) {
      window.clearTimeout(state.settingsSaveTimer);
      state.settingsSaveTimer = null;
    }
    syncDraftProfile(state.draft);
    state.draft.apiKey = String(state.draft.apiKey || "").trim();
    state.draft.baseUrl = String(state.draft.baseUrl || "").trim();
    state.draft.model = String(state.draft.model || "").trim();
    state.settings = {
      ...state.draft,
      profiles: state.draft.profiles.map((profile) => ({ ...profile }))
    };
    persistSettings(state.settings);
    state.settingsDirty = false;
    applyCacheDisplay();
    refreshCacheBorders();
    const active = activeWordData();
    if (active) schedulePrefetch(active);
    onSettingsCommitted(state.settings);
    settingsStatus("已自动保存");
  }

  function scheduleSettingsCommit() {
    if (!state.draft) return;
    state.settingsDirty = true;
    settingsStatus("正在保存…");
    if (state.settingsSaveTimer) window.clearTimeout(state.settingsSaveTimer);
    state.settingsSaveTimer = window.setTimeout(commitSettingsDraft, 240);
  }

  function flushSettingsDraft() {
    if (!state.settingsDirty) return;
    commitSettingsDraft();
  }

  function fetchChannelModels(profile) {
    return LLM.listModels(profile, { timeoutMs: 15_000 });
  }

  function testChannel(profile) {
    return LLM.pingModel(profile, {
      timeoutMs: 20_000,
      prompt: "Reply with the single word: pong",
      maxTokens: 16
    });
  }

  function returnToSettingsRoot({ resetScroll = false } = {}) {
    state.settingsOpen = true;
    state.settingsSubView = "";
    state.providerDraft = null;
    state.providerStatus = null;
    const copy = copyFor("settings");
    openSheetShell({
      kicker: copy.kicker,
      title: copy.title,
      reuse: Boolean($(".sheet", overlayRoot) && $(".sheet-backdrop", overlayRoot)),
      backAction: ""
    });
    renderSettingsContent();
    if (resetScroll) $("#sheet-scroll")?.scrollTo({ top: 0 });
  }

  function openProviderPicker() {
    state.settingsSubView = "provider-picker";
    openSheetShell({
      kicker: "MODEL SETUP",
      title: "选择供应商",
      reuse: Boolean(state.sheetOpen),
      backAction: "settings-back",
      backLabel: "返回设置"
    });
    const body = $("#sheet-scroll", overlayRoot);
    if (!body) return;
    body.innerHTML = `
      <div class="template-list">
        ${providerTemplates.map((template) => `
          <button class="template-row" type="button" data-action="provider-template" data-template="${attr(template.id)}">
            <span class="template-head">
              <strong>${esc(template.name)}</strong>
              <span class="template-badge">${esc(protocolBadge(template.protocol || "openai"))}</span>
            </span>
            <span class="template-url mono">${esc(template.baseUrl || "自行填写地址")}</span>
            <span class="template-note">${esc(template.note || "")}</span>
          </button>`).join("")}
      </div>`;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(body);
    body.scrollTop = 0;
  }

  function renderProviderSheet() {
    const sheet = $("#sheet-scroll");
    const d = state.providerDraft;
    if (!sheet || !d) return;
    const status = state.providerStatus || {};
    const urlPlaceholder = d.protocol === "google"
      ? "https://generativelanguage.googleapis.com/v1beta"
      : d.protocol === "anthropic"
        ? "https://api.anthropic.com/v1"
        : "https://api.deepseek.com";
    const keyPlaceholder = d.protocol === "anthropic" ? "sk-ant-…" : "sk-…";
    sheet.innerHTML = `
      <div class="provider-form">
        <label class="provider-field"><span>名称</span>
          <input data-provider-field="name" value="${attr(d.name || "")}" placeholder="例如 DeepSeek 主力" autocomplete="off" spellcheck="false" />
        </label>
        <div class="provider-field"><span>协议</span>
          <div class="provider-protocols" role="group" aria-label="协议">
            ${PROTOCOL_OPTIONS.map((item) => `<button class="provider-protocol ${(d.protocol || "openai") === item.id ? "active" : ""}" type="button" data-action="provider-protocol" data-protocol="${item.id}" aria-pressed="${(d.protocol || "openai") === item.id}">${esc(item.label)}</button>`).join("")}
          </div>
        </div>
        <label class="provider-field"><span>Base URL</span>
          <input data-provider-field="baseUrl" value="${attr(d.baseUrl || "")}" inputmode="url" placeholder="${attr(urlPlaceholder)}" autocomplete="off" spellcheck="false" />
        </label>
        <label class="provider-field"><span>API Key</span>
          <input data-provider-field="apiKey" type="password" value="${attr(d.apiKey || "")}" placeholder="${attr(keyPlaceholder)}" autocomplete="off" />
        </label>
        <div class="provider-field"><span>模型</span>
          <div class="provider-model-row">
            <input data-provider-field="model" value="${attr(d.model || "")}" list="provider-model-options" placeholder="先获取，或手动填写" autocomplete="off" spellcheck="false" />
            <button class="btn btn-secondary" type="button" data-action="provider-fetch">获取模型</button>
          </div>
          <datalist id="provider-model-options">
            ${(d.models || []).map((id) => `<option value="${attr(id)}"></option>`).join("")}
          </datalist>
          <p class="provider-hint">${(d.models || []).length ? `${d.models.length} 个可用模型` : "填好地址与密钥后点「获取模型」"}</p>
          ${channelPicks(d, d.models || []).length ? `<div class="provider-picks">${channelPicks(d, d.models || []).map((id, index) => `<button class="provider-pick ${index === 0 ? "primary" : ""}" type="button" data-action="provider-pick" data-model="${attr(id)}">${esc(id)}${index === 0 ? " · 推荐" : ""}</button>`).join("")}</div>` : ""}
          ${(d.models || []).length ? `<div class="provider-models" role="listbox" aria-label="可选模型">
            ${d.models.map((id) => `<button class="provider-model-option ${id === d.model ? "is-current" : ""}" type="button" role="option" aria-selected="${id === d.model}" data-action="provider-pick" data-model="${attr(id)}">${esc(id)}</button>`).join("")}
          </div>` : ""}
        </div>
        <p class="provider-status ${status.tone || ""}">${esc(status.text || "先获取模型，再点测试确认能连通。")}</p>
        <div class="provider-actions">
          <button class="btn btn-secondary" type="button" data-action="provider-test">测试</button>
          <button class="btn btn-primary" type="button" data-action="provider-save">保存</button>
        </div>
        ${d.isNew ? "" : '<button class="link-btn provider-delete" type="button" data-action="provider-delete">删除这个模型</button>'}
      </div>`;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(sheet);
  }

  function openProviderSheet(profileId, template = null) {
    const draft = state.draft;
    if (!draft) return;
    const existing = profileId ? draft.profiles.find((item) => item.id === profileId) : null;
    state.providerDraft = existing
      ? { ...existing, isNew: false }
      : {
        id: `channel-${Date.now()}`,
        name: template?.name || "",
        protocol: template?.protocol || "openai",
        provider: template?.provider || "custom",
        baseUrl: template?.baseUrl || "",
        model: template?.model || "",
        apiKey: "",
        models: [],
        note: template?.note || "",
        thinkingCapable: Boolean(template?.thinkingCapable) || template?.protocol === "anthropic",
        enableThinking: Boolean(template?.enableThinking),
        thinkingBudget: Number(template?.thinkingBudget) || 0,
        isNew: true
      };
    state.providerStatus = null;
    state.settingsSubView = "provider-editor";
    openSheetShell({
      kicker: "MODEL",
      title: existing ? "编辑模型" : "添加模型",
      reuse: Boolean(state.sheetOpen),
      backAction: "settings-back",
      backLabel: "返回设置"
    });
    renderProviderSheet();
    $("#sheet-scroll")?.scrollTo({ top: 0 });
  }

  let ttsAccentFilter = "all";

  function resolveQwenPreset(draft) {
    const customList = draft.qwenTtsCustomPresets;
    const byId = qwenTtsPresetById(draft.qwenTtsPreset, customList);
    if (byId) return byId;
    const model = String(draft.qwenTtsModel || "").trim();
    const voice = String(draft.qwenTtsVoice || "").trim();
    const instr = String(draft.qwenTtsInstruct || "").trim();
    return allQwenTtsPresets(customList).find((p) => p.model === model && p.voice === voice && p.instruction === instr) || null;
  }

  function refreshTtsCardBody({ keepAdvancedOpen = true } = {}) {
    const body = $("#tts-card-body");
    if (!body || !state.draft) return false;
    const wasOpen = keepAdvancedOpen && Boolean($(".qwen-tts-advanced", body)?.open);
    body.innerHTML = ttsCardBodyHtml(state.draft);
    if (wasOpen) {
      const adv = $(".qwen-tts-advanced", body);
      if (adv) adv.open = true;
    }
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(body);
    requestAnimationFrame(refreshTtsError);
    return true;
  }

  function ttsCardBodyHtml(draft) {
    const engine = draft.ttsEngine === "qwen" ? "qwen" : "native";
    if (engine === "qwen") {
      const qwen = qwenTtsProfile(draft);
      const allPresets = allQwenTtsPresets(draft.qwenTtsCustomPresets);
      const activePreset = resolveQwenPreset(draft);
      const model = String(draft.qwenTtsModel || DEFAULT_QWEN_TTS_MODEL).trim();
      const voice = String(draft.qwenTtsVoice || DEFAULT_QWEN_TTS_VOICE).trim();
      const instruct = String(draft.qwenTtsInstruct ?? activePreset?.instruction ?? "");
      const visiblePresets = ttsAccentFilter === "all"
        ? allPresets
        : allPresets.filter((preset) => preset.accent === ttsAccentFilter);
      const activeSummary = activePreset
        ? `${activePreset.name} · ${activePreset.voice}`
        : `自定义 · ${voice || DEFAULT_QWEN_TTS_VOICE}`;
      return `<div class="qwen-tts-panel">
        <div class="qwen-tts-summary-bar">
          <div class="qwen-tts-current">
            <span class="qwen-tts-current-label" id="qwen-tts-active-label">${esc(activeSummary)}</span>
            <span class="tts-status" id="tts-test-status">${qwen ? "密钥已就绪" : "需要先配置 Qwen 密钥"}</span>
          </div>
          <button class="btn btn-secondary tts-test-btn" type="button" data-action="test-tts">${icon("volume")} 试听</button>
        </div>
        <div class="level-row compact qwen-tts-accents" role="group" aria-label="发音口音筛选">
          ${QWEN_TTS_ACCENTS.map((item) => `
            <button class="level-chip${ttsAccentFilter === item.id ? " active" : ""}" type="button"
              data-action="qwen-tts-accent" data-accent="${attr(item.id)}" aria-pressed="${ttsAccentFilter === item.id}">${esc(item.label)}</button>`).join("")}
        </div>
        <div class="qwen-tts-preset-grid" role="group" aria-label="场景语音预设">
          ${visiblePresets.map((preset) => {
            const isSelected = activePreset?.id === preset.id;
            const cardBtn = `
              <button class="qwen-tts-preset${preset.custom ? " is-custom" : ""}${isSelected ? " active" : ""}" type="button"
                data-action="qwen-tts-preset" data-preset="${attr(preset.id)}" aria-pressed="${isSelected}">
                <span class="qwen-tts-preset-head">
                  <strong>${esc(preset.name)}</strong>
                  <span class="qwen-tts-badge">${esc(preset.badge)}</span>
                </span>
                <span class="qwen-tts-preset-desc">${esc(preset.summary)}</span>
              </button>`;
            if (!preset.custom) return cardBtn;
            return `<div class="qwen-tts-preset-wrap">
              ${cardBtn}
              <button class="qwen-tts-preset-del" type="button" data-action="qwen-tts-delete-preset" data-preset="${attr(preset.id)}" aria-label="删除方案 ${attr(preset.name)}" title="删除这个自定义方案">×</button>
            </div>`;
          }).join("")}
        </div>
        <p class="tts-line qwen-tts-guard-note">单词与短语会自动强化音节与重音准确度，不因场景风格而吞音。</p>
        ${qwen ? "" : `<p class="tts-line tts-error">还没有可用的 Qwen 密钥。请先在「模型」里填写 Qwen 的 API 密钥。</p>`}
        <p class="tts-error" id="tts-error" hidden></p>
        <details class="settings-hint-disclosure qwen-tts-advanced">
          <summary>微调模型、音色与语气指令</summary>
          <div class="qwen-tts-advanced-body">
            <div class="tts-row">
              <input id="qwen-tts-model" type="text" data-setting="qwenTtsModel" value="${attr(model)}" placeholder="${attr(DEFAULT_QWEN_TTS_MODEL)}" spellcheck="false" aria-label="Qwen TTS 模型" />
              <input id="qwen-tts-voice" type="text" data-setting="qwenTtsVoice" value="${attr(voice)}" placeholder="${attr(DEFAULT_QWEN_TTS_VOICE)}" spellcheck="false" aria-label="Qwen TTS 音色" />
            </div>
            <textarea id="qwen-tts-instruct" class="qwen-tts-instruct-input" rows="2" data-setting="qwenTtsInstruct" placeholder="例如：Speak clearly and warmly in American English..." spellcheck="false" aria-label="Qwen TTS 语气指令">${esc(instruct)}</textarea>
            <div class="qwen-tts-save-row">
              <input id="qwen-tts-preset-name" type="text" maxlength="32" value="${attr(activePreset?.custom ? activePreset.name : "")}" placeholder="起个名字，存为我的配套方案…" spellcheck="false" aria-label="自定义语音方案名称" />
              <button class="btn btn-secondary tts-save-preset-btn" type="button" data-action="qwen-tts-save-preset">${activePreset?.custom ? "更新方案" : "存为我的方案"}</button>
            </div>
            ${qwen ? `<p class="tts-line" id="qwen-tts-endpoint">使用「${esc(qwen.name)}」的 API 密钥 · ${esc(qwenTtsEndpoint(qwen, model))}</p>` : ""}
            <p class="tts-line tts-https-warning">密钥只保存在本机；语音请求由浏览器直接发往 Qwen。</p>
          </div>
        </details>
      </div>`;
    }
    return `
      <div class="tts-row">
        <span class="tts-line">调用系统朗读，点击即读、无需额外额度</span>
        <button class="btn btn-secondary tts-test-btn" type="button" data-action="test-tts">${icon("volume")} 试听</button>
      </div>
      <span class="tts-status" id="tts-test-status"></span>
      <p class="tts-error" id="tts-error" hidden></p>`;
  }

  let vaultProfiles = [];
  let vaultLoaded = false;
  let vaultBusy = false;
  let vaultError = "";
  let vaultOpen = false;

  function currentSyncCfg(draft = state.draft) {
    return normalizeCloudSyncConfig(draft?.cloudSync || state.settings?.cloudSync);
  }

  function isVaultConnected(syncCfg = currentSyncCfg()) {
    const bearer = isTalkCloudSessionFresh(syncCfg)
      ? syncCfg.cloudRunSessionToken
      : (syncCfg.cloudRunIdToken || syncCfg.cloudRunToken || "");
    return Boolean(syncCfg.cloudRunUrl && String(bearer).trim().length >= 8);
  }

  function activeVaultLabel(syncCfg = currentSyncCfg()) {
    const id = String(syncCfg.cloudRunVaultProfileId || "").trim();
    if (!id) return "";
    const hit = vaultProfiles.find((item) => item.id === id);
    return hit ? `${hit.model} · ${hit.name}` : id;
  }

  function mapVaultProvider(profile) {
    const p = String(profile?.protocol || profile?.provider || "").toLowerCase();
    if (p === "anthropic" || p.includes("claude")) return "anthropic";
    if (p === "google" || p.includes("gemini")) return "google";
    return "openai";
  }

  function vaultCardHtml(draft) {
    const syncCfg = currentSyncCfg(draft);
    const connected = isVaultConnected(syncCfg);
    const activeId = String(syncCfg.cloudRunVaultProfileId || "").trim();
    const current = activeProfile(draft);
    const canUpload = Boolean(current && String(current.apiKey || "").trim() && String(current.model || "").trim());
    const hint = !connected
      ? "未连接"
      : activeId
        ? "已启用"
        : vaultLoaded
          ? `${vaultProfiles.length} 份`
          : "AES-256";
    const body = !connected
      ? `
        <p class="api-note" style="margin-top:0;padding-top:0;border-top:0">登录 Talk Cloud 后，可将模型 Key 加密托管在 Cloudflare，换设备免填。</p>
        <div class="cache-actions">
          <button class="btn btn-primary settings-compact-btn" type="button" data-action="vault-go-login">前往登录</button>
        </div>`
      : `
        <div class="settings-card-head" style="margin-bottom:8px">
          <span class="mono">${vaultBusy ? "同步中…" : vaultError ? esc(shorten(vaultError, 60)) : "AES-256-GCM 加密 · 不返回明文"}</span>
          <button class="link-btn" style="font-size:12px" type="button" data-action="vault-refresh" ${vaultBusy ? "disabled" : ""}>刷新</button>
        </div>
        ${canUpload ? `
        <div class="cache-actions" style="margin-bottom:10px">
          <button class="btn btn-primary cache-action-btn" type="button" data-action="vault-upload-current" ${vaultBusy ? "disabled" : ""}>${icon("shield")} 托管当前模型到云端</button>
        </div>` : ""}
        ${vaultProfiles.length ? `
        <div class="provider-list" role="list" aria-label="云端密钥库">
          ${vaultProfiles.map((vp) => {
            const isActive = vp.id === activeId;
            return `
            <div class="provider-row ${isActive ? "is-active" : ""}" role="listitem">
              <button class="provider-select" type="button" data-action="vault-use" data-vault-id="${attr(vp.id)}" aria-pressed="${isActive}" ${vaultBusy ? "disabled" : ""}>
                <span class="provider-row-copy">
                  <span class="provider-row-title">
                    <strong>${esc(vp.model || "未选模型")}</strong>
                    <span class="provider-proto-pill">${esc(protocolBadge(vp.provider || "openai"))}</span>
                  </span>
                  <small class="mono">${esc(vp.name || vp.id)} · ${esc(vp.keyMask || "已加密")}</small>
                </span>
                ${isActive ? '<i class="provider-dot" aria-hidden="true"></i>' : ""}
              </button>
              <button class="provider-edit" type="button" data-action="vault-use" data-vault-id="${attr(vp.id)}" ${vaultBusy ? "disabled" : ""}>${isActive ? "停用" : "选用"}</button>
              <button class="provider-edit" type="button" data-action="vault-delete" data-vault-id="${attr(vp.id)}" ${vaultBusy ? "disabled" : ""}>删除</button>
            </div>`;
          }).join("")}
        </div>` : `<p class="provider-empty">${vaultBusy ? "正在读取云端密钥…" : vaultLoaded ? "云端暂无托管密钥。" : "展开后自动读取云端密钥。"}</p>`}
        ${activeId ? `<p class="api-note">已启用云端密钥 <code>${esc(activeId)}</code>；查词时由 Worker 代理转发，本机无需保存明文 Key。</p>` : ""}`;
    return `
      <details class="settings-card settings-disclosure" id="cloud-vault-card"${vaultOpen ? " open" : ""}>
        <summary class="settings-disclosure-head" data-action="vault-toggle">
          <span class="settings-subhead">云端密钥库</span>
          <span class="settings-disclosure-hint">${esc(hint)}</span>
        </summary>
        <div class="settings-disclosure-body">
          ${body}
        </div>
      </details>`;
  }

  function refreshVaultCard() {
    const card = $("#cloud-vault-card", overlayRoot || document);
    if (!card || !state.draft) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = vaultCardHtml(state.draft).trim();
    const next = tpl.content.firstElementChild;
    if (next) {
      card.replaceWith(next);
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(next);
    }
    const status = $("#api-test-status", overlayRoot || document);
    const testBtn = $('[data-action="test-connection"]', overlayRoot || document);
    const syncCfg = currentSyncCfg(state.draft);
    const vaultReady = Boolean(syncCfg.cloudRunVaultProfileId && isVaultConnected(syncCfg));
    if (status) {
      const configured = hasModelConfig(state.draft);
      status.className = `key-status ${configured ? "" : "off"}`;
      if (vaultReady) {
        status.innerHTML = `${icon("shield")} <span>已配置 · 云端 · ${esc(activeVaultLabel(syncCfg))}</span>`;
      } else if (configured) {
        const cur = activeProfile(state.draft);
        status.innerHTML = `${icon("shield")} <span>已配置 · ${esc(cur?.name || state.draft.model || "自定义")}</span>`;
      } else {
        status.innerHTML = "<span>演示模式</span>";
      }
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(status);
    }
    if (testBtn) testBtn.disabled = !(state.draft.profiles.length || vaultReady);
  }

  async function loadVaultProfiles({ silent = false } = {}) {
    const syncCfg = currentSyncCfg();
    if (!isVaultConnected(syncCfg)) {
      vaultProfiles = [];
      vaultLoaded = false;
      vaultError = "";
      refreshVaultCard();
      return;
    }
    vaultBusy = true;
    vaultError = "";
    refreshVaultCard();
    try {
      vaultProfiles = await cloudRunListVaultProfiles(syncCfg);
      vaultLoaded = true;
    } catch (error) {
      vaultError = String(error?.message || error).slice(0, 100);
      if (!silent) toast(`读取云端密钥失败：${vaultError}`);
    } finally {
      vaultBusy = false;
      refreshVaultCard();
    }
  }

  function modelSettingsHtml(draft) {
    const current = activeProfile(draft);
    const syncCfg = currentSyncCfg(draft);
    const vaultReady = Boolean(syncCfg.cloudRunVaultProfileId && isVaultConnected(syncCfg));
    const configured = hasModelConfig(draft);
    return `
      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">模型渠道</span>
          <span class="mono">${draft.profiles.length} 个</span>
        </div>
        ${draft.profiles.length ? "" : '<p class="provider-empty">尚未添加模型，点下方添加即可查词。</p>'}
        <div class="provider-list" role="list" aria-label="模型渠道">
          ${draft.profiles.map((profile) => `
            <div class="provider-row ${profile.id === draft.activeProfileId ? "is-active" : ""}" role="listitem">
              <button class="provider-select" type="button" data-action="provider-select" data-profile="${attr(profile.id)}" aria-pressed="${profile.id === draft.activeProfileId}">
                <span class="provider-row-copy">
                  <span class="provider-row-title">
                    <strong>${esc(profile.model || "未选模型")}</strong>
                    <span class="provider-proto-pill">${esc(protocolBadge(profile.protocol || "openai"))}</span>
                  </span>
                  <small class="mono">${esc(profile.name || "未命名")} · ${esc(profileHost(profile))}</small>
                </span>
                ${profile.id === draft.activeProfileId ? '<i class="provider-dot" aria-hidden="true"></i>' : ""}
              </button>
              <button class="provider-edit" type="button" data-action="provider-edit" data-profile="${attr(profile.id)}">编辑</button>
            </div>`).join("")}
          <button class="provider-add" type="button" data-action="provider-new">+ 添加模型</button>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">连接与安全</span>
        </div>
        <div class="settings-status-row">
          <div class="key-status ${configured ? "" : "off"}" id="api-test-status">
            ${vaultReady
              ? `${icon("shield")} <span>已配置 · 云端 · ${esc(activeVaultLabel(syncCfg))}</span>`
              : configured
                ? `${icon("shield")} <span>已配置 · ${esc(current?.name || draft.model || "自定义")}</span>`
                : "<span>演示模式</span>"}
          </div>
          <button class="btn btn-secondary settings-test-btn" type="button" data-action="test-connection" ${(draft.profiles.length || vaultReady) ? "" : "disabled"}>${icon("sparkle")} 测试连通</button>
        </div>
        ${profileSupportsThinking(current) ? `
        <div class="settings-card-divider"></div>
        <div class="thinking-panel compact">
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>深度思考</strong>
              <span>先推理再输出，更细致</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-profile-option="enableThinking" ${draft.enableThinking ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="thinking-budget-row">
            <label for="thinking-budget">思考预算（0 为自动）</label>
            <input id="thinking-budget" type="number" min="0" max="262144" step="128" data-profile-option="thinkingBudget" value="${Number(draft.thinkingBudget) || 0}" inputmode="numeric" />
          </div>
        </div>` : ""}
        <div class="settings-card-divider"></div>
        <label class="pref-toggle inline-toggle">
          <span class="pref-copy">
            <strong>在本机记住密钥</strong>
            <span>仅存当前设备，公共设备建议关闭</span>
          </span>
          <span class="pref-switch">
            <input type="checkbox" data-setting="remember" ${draft.remember ? "checked" : ""} />
            <span class="pref-slider" aria-hidden="true"></span>
          </span>
        </label>
        <details class="settings-hint-disclosure">
          <summary>CORS 与代理说明</summary>
          <p class="api-note">部分服务商拦截网页直连，测试失败不代表密钥有误；换用自建代理可绕开。</p>
        </details>
      </section>

      ${vaultCardHtml(draft)}`;
  }

  function rssCardBodyHtml() {
    if (!rssService) return "";
    const feeds = rssService.listFeeds();
    const rssState = rssService.getState();
    const totalArticles = feeds.reduce((sum, f) => sum + (f.items?.length || 0), 0);
    return `
      <div class="settings-card-head">
        <span class="settings-subhead">RSS 订阅</span>
        <div class="rss-head-right">
          ${feeds.length ? `<span class="mono">${feeds.length} 源 · ${totalArticles} 篇</span>` : `<span class="mono">外刊与博客</span>`}
          ${feeds.length ? `<button class="link-btn rss-refresh-all-btn" type="button" data-action="rss-refresh-all">刷新全部</button>` : ""}
        </div>
      </div>
      <div class="rss-add-row">
        <input class="rss-input" id="rss-url-input" type="url" placeholder="https://aeon.co/feed.rss" spellcheck="false" autocomplete="off" aria-label="RSS 订阅地址" />
        <input class="rss-input rss-input-name" id="rss-name-input" type="text" placeholder="名称（可选）" spellcheck="false" autocomplete="off" aria-label="订阅源名称" />
        <button class="btn btn-primary settings-compact-btn rss-add-btn" type="button" data-action="rss-add">添加</button>
      </div>
      ${feeds.length
        ? `<div class="rss-feed-list" role="list" aria-label="已添加的 RSS 订阅源">
            ${feeds.map((feed) => `
              <div class="rss-feed-row${feed.isPinned ? " is-pinned" : ""}" role="listitem" data-feed-id="${attr(feed.id)}">
                <div class="rss-feed-info">
                  <div class="rss-feed-title-line">
                    <strong>${esc(feed.displayTitle)}</strong>
                    ${feed.isPinned ? `<span class="rss-pin-tag">首页固定</span>` : ""}
                  </div>
                  <span class="rss-feed-meta">
                    ${esc(feed.host || feed.url)} · ${feed.isRefreshing ? "拉取中…" : `${feed.items.length} 篇`}
                  </span>
                  ${feed.error ? `<span class="rss-feed-error">${esc(shorten(feed.error, 110))}</span>` : ""}
                </div>
                <div class="rss-feed-actions">
                  <button class="level-chip rss-action-chip${feed.isPinned ? " active" : ""}" type="button" data-action="rss-pin" data-feed-id="${attr(feed.id)}" aria-pressed="${feed.isPinned}">${feed.isPinned ? "取消固定" : "固定首页"}</button>
                  <button class="level-chip rss-action-chip" type="button" data-action="rss-refresh" data-feed-id="${attr(feed.id)}" ${feed.isRefreshing ? "disabled" : ""}>${feed.isRefreshing ? "刷新中" : "刷新"}</button>
                  <button class="level-chip rss-action-chip is-danger" type="button" data-action="rss-remove" data-feed-id="${attr(feed.id)}">删除</button>
                </div>
              </div>`).join("")}
          </div>`
        : `<p class="rss-empty-note">尚未添加订阅源；可固定一个到首页。</p>`}
      <details class="settings-hint-disclosure rss-proxy-disclosure"${rssState.proxyUrl ? " open" : ""}>
        <summary>抓取与代理选项</summary>
        <label class="pref-toggle inline-toggle" style="margin-top:8px">
          <span class="pref-copy">
            <strong>自动抓取网页正文</strong>
            <span>源只含摘要时自动提取全文</span>
          </span>
          <span class="pref-switch">
            <input type="checkbox" data-action="rss-toggle-autofetch" ${rssState.autoFetchFull !== false ? "checked" : ""} />
            <span class="pref-slider" aria-hidden="true"></span>
          </span>
        </label>
        <p class="api-note">受 CORS 限制时可填代理前缀，如 <code>https://your-proxy/?url=</code>。</p>
        <div class="rss-proxy-row">
          <input class="rss-input" id="rss-proxy-input" type="url" value="${attr(rssState.proxyUrl || "")}" placeholder="留空表示直接请求" spellcheck="false" autocomplete="off" aria-label="RSS CORS 代理前缀" />
          <button class="btn btn-secondary settings-compact-btn" type="button" data-action="rss-save-proxy">保存</button>
        </div>
      </details>`;
  }

  function refreshRssSettingsCard() {
    const card = $("#rss-settings-card", overlayRoot || document);
    if (!card || !rssService) return;
    // Preserve draft text in the URL/name inputs if the user is typing.
    const prevUrl = $("#rss-url-input", card)?.value || "";
    const prevName = $("#rss-name-input", card)?.value || "";
    card.innerHTML = rssCardBodyHtml();
    const urlInput = $("#rss-url-input", card);
    const nameInput = $("#rss-name-input", card);
    if (urlInput && prevUrl) urlInput.value = prevUrl;
    if (nameInput && prevName) nameInput.value = prevName;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(card);
  }

  function readingSettingsHtml(draft) {
    const engine = draft.ttsEngine === "qwen" ? "qwen" : "native";
    const budget = Number(draft.reverseMaxTokens) || 1500;
    const isNativeApp = Boolean(window.Capacitor?.isNativePlatform?.());
    const searchSpec = window.TALK_LLM?.webSearchSpec?.(draft) || { supported: false, label: "" };
    const searchHint = searchSpec.supported
      ? `已支持（${searchSpec.label}）· 仅语境寻词生效`
      : "当前模型暂不支持内置联网";
    const nativeDailyBody = `
        <label class="pref-toggle inline-toggle">
          <span class="pref-copy">
            <strong>每日一词早安推送</strong>
            <span>到点发送本地通知，离线可用</span>
          </span>
          <span class="pref-switch">
            <input type="checkbox" data-setting="dailyNotifyEnabled" ${draft.dailyNotifyEnabled ? "checked" : ""} />
            <span class="pref-slider" aria-hidden="true"></span>
          </span>
        </label>
        <div class="settings-card-divider"></div>
        <div class="daily-notify-row">
          <div class="settings-row-label">
            <strong>推送时间</strong>
            <span>默认 08:00</span>
          </div>
          <div class="daily-notify-controls">
            <div class="level-row compact" role="group" aria-label="快捷时间">
              ${["07:30", "08:00", "09:00"].map((t) => {
                const curTime = draft.dailyNotifyTime || "08:00";
                const active = curTime === t;
                return `<button class="level-chip${active ? " active" : ""}" type="button" data-action="daily-notify-time" data-time="${t}" aria-pressed="${active}">${t}</button>`;
              }).join("")}
            </div>
            <input id="daily-notify-time-input" class="daily-notify-time-input" type="time" data-setting="dailyNotifyTime" value="${attr(draft.dailyNotifyTime || "08:00")}" aria-label="早安推送时间" />
            <button class="btn settings-compact-btn" type="button" data-action="daily-notify-test">发送测试通知</button>
          </div>
        </div>
        ${HOME_WIDGETS_ENABLED ? `
        <div class="settings-card-divider"></div>
        <div class="daily-notify-row">
          <div class="settings-row-label">
            <strong>桌面词册卡默认书库</strong>
            <span>新添加小组件的默认书库</span>
          </div>
          <select id="widget-bound-book-select" class="widget-book-select" data-setting="widgetBoundBookId" aria-label="小组件绑定词册">
            <option value="" ${!draft.widgetBoundBookId ? "selected" : ""}>自动（首个非空词册）</option>
            ${(window.TALK_WORDBOOKS?.listBooks?.() || [])
              .filter((b) => b && b.id !== "sentence-vault" && Array.isArray(b.items) && b.items.length > 0)
              .map((b) => `<option value="${attr(b.id)}" ${draft.widgetBoundBookId === b.id ? "selected" : ""}>${esc(b.name)} (${b.items.length})</option>`)
              .join("")}
          </select>
        </div>` : ""}
        ${!isNativeApp ? `<p class="daily-notify-hint">网页端仅保存偏好，安装 APK 后生效。</p>` : ""}`;

    return `
      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">查词与解析</span>
        </div>
        <div class="settings-block">
          <div class="settings-row-label">
            <strong>生成深度</strong>
          </div>
          <div class="detail-switch" role="group" aria-label="生成深度">
            ${Object.entries(detailLevels).map(([id, item]) => `
              <button class="detail-btn ${(draft.detailLevel || "standard") === id ? "active" : ""}" type="button" data-action="detail-level" data-level="${id}" aria-pressed="${(draft.detailLevel || "standard") === id}">${item.label}</button>`).join("")}
          </div>
        </div>
        <div class="settings-card-divider"></div>
        <div class="settings-block">
          <div class="settings-row-label">
            <strong>学习阶段</strong>
          </div>
          <div class="level-row">
            ${sentenceLevels.map((level) => `
              <button class="level-chip${draft.sentenceLevel === level.id ? " active" : ""}" type="button"
                data-action="sentence-level" data-level="${attr(level.id)}" aria-pressed="${draft.sentenceLevel === level.id}"
                title="${attr(level.hint)}">${esc(level.label)}</button>`).join("")}
          </div>
        </div>
        <div class="settings-card-divider"></div>
        <label class="pref-toggle inline-toggle">
          <span class="pref-copy">
            <strong>先英后中</strong>
            <span>默认遮盖中文，轻点掀开</span>
          </span>
          <span class="pref-switch">
            <input type="checkbox" data-setting="l2First" ${draft.l2First ? "checked" : ""} />
            <span class="pref-slider" aria-hidden="true"></span>
          </span>
        </label>
        <div class="settings-card-divider"></div>
        <label class="pref-toggle inline-toggle">
          <span class="pref-copy">
            <strong>进入单词页自动发音</strong>
            <span>查词与刷词时自动朗读</span>
          </span>
          <span class="pref-switch">
            <input type="checkbox" data-setting="deckAutoSpeak" ${draft.deckAutoSpeak ? "checked" : ""} />
            <span class="pref-slider" aria-hidden="true"></span>
          </span>
        </label>
      </section>

      <section class="settings-card" id="tts-settings-card">
        <div class="tts-head">
          <span class="settings-subhead">朗读发音</span>
          <div class="tts-engine-switch" role="group" aria-label="发音引擎">
            <button class="tts-engine-btn ${engine === "native" ? "active" : ""}" type="button" data-action="tts-engine" data-engine="native" aria-pressed="${engine === "native"}">系统原生</button>
            <button class="tts-engine-btn ${engine === "qwen" ? "active" : ""}" type="button" data-action="tts-engine" data-engine="qwen" aria-pressed="${engine === "qwen"}">Qwen 语音</button>
          </div>
        </div>
        <div id="tts-card-body">${ttsCardBodyHtml(draft)}</div>
      </section>

      ${rssService ? `<section class="settings-card" id="rss-settings-card">${rssCardBodyHtml()}</section>` : ""}

      <details class="settings-card settings-disclosure">
        <summary class="settings-disclosure-head">
          <span class="settings-subhead">高级选项</span>
          <span class="settings-disclosure-hint">寻词 · 刷词 · 风格</span>
        </summary>
        <div class="settings-disclosure-body">
          <div class="settings-block">
            <div class="settings-row-label">
              <strong>语境寻词长度</strong>
              <span><span id="reverse-token-value">${budget}</span> tokens · <span id="reverse-token-zone">${reverseZoneName(budget)}</span></span>
            </div>
            <input class="setting-range" type="range" min="600" max="3000" step="100"
              value="${budget}" data-setting="reverseMaxTokens" aria-label="语境寻词输出上限" />
            <div class="token-scale" id="reverse-token-scale">
              <span class="token-zone${budget < 1000 ? " is-active" : ""}" style="flex:4">结论</span>
              <span class="token-zone${budget >= 1000 && budget < 2000 ? " is-active" : ""}" style="flex:10">分块</span>
              <span class="token-zone${budget >= 2000 ? " is-active" : ""}" style="flex:10">拆解</span>
            </div>
            <div class="token-ticks">
              <span style="left:0">600</span>
              <span style="left:16.7%">1000</span>
              <span style="left:58.3%">2000</span>
              <span style="left:100%">3000</span>
            </div>
          </div>
          <div class="settings-card-divider"></div>
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>语境寻词联网搜索</strong>
              <span id="reverse-web-search-hint">${esc(searchHint)}</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-setting="reverseWebSearch" ${draft.reverseWebSearch ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="settings-card-divider"></div>
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>刷词答对自动切下一词</strong>
              <span>答对约 0.9 秒后切入</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-setting="deckQuizAutoAdvance" ${draft.deckQuizAutoAdvance ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="settings-card-divider"></div>
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>刷词 · AI 精准出题</strong>
              <span>默认关闭以省 Token</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-setting="deckQuizAi" ${draft.deckQuizAi ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="settings-card-divider"></div>
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>主题沙龙每日一印</strong>
              <span>每日首次打开自动换新</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-setting="salonAutoDaily" ${draft.salonAutoDaily !== false ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="settings-card-divider"></div>
          <label class="pref-toggle inline-toggle">
            <span class="pref-copy">
              <strong>预加载二级词条</strong>
              <span>后台多生成最多 ${prefetchLimit} 个相关词</span>
            </span>
            <span class="pref-switch">
              <input type="checkbox" data-setting="prefetch" ${draft.prefetch ? "checked" : ""} />
              <span class="pref-slider" aria-hidden="true"></span>
            </span>
          </label>
          <div class="settings-card-divider"></div>
          <div class="settings-block">
            <div class="settings-row-label">
              <strong>例句风格</strong>
              <span>只影响新生成的例句</span>
            </div>
            <div class="example-style-list">
              ${(window.TALK_THEME?.list?.() || []).map((theme) => `
                <label class="example-style-row">
                  <span>${esc(theme.label)}</span>
                  <input type="text" data-example-style="${attr(theme.id)}" value="${attr(exampleStyleFor(theme.id))}" spellcheck="false" aria-label="${attr(theme.label)} 的例句风格" />
                </label>`).join("")}
            </div>
            <button class="link-btn" type="button" data-action="reset-example-styles">恢复默认风格</button>
          </div>
        </div>
      </details>

      ${isNativeApp
        ? `<section class="settings-card" id="native-daily-settings-card">
            <div class="settings-card-head">
              <span class="settings-subhead">${HOME_WIDGETS_ENABLED ? "桌面小组件与早安推送" : "早安每日一词推送"}</span>
              <span class="mono">离线可用</span>
            </div>
            ${nativeDailyBody}
          </section>`
        : `<details class="settings-card settings-disclosure" id="native-daily-settings-card">
            <summary class="settings-disclosure-head">
              <span class="settings-subhead">${HOME_WIDGETS_ENABLED ? "桌面小组件与早安推送" : "早安每日一词推送"}</span>
              <span class="settings-disclosure-hint">Android 专属</span>
            </summary>
            <div class="settings-disclosure-body">${nativeDailyBody}</div>
          </details>`}`;
  }

  function renderThemeCardHtml(theme, currentThemeId, savedLightId, savedDarkId) {
    const active = currentThemeId === theme.id;
    const isDarkCard = theme.mode === "dark";
    const standby = !active && (isDarkCard ? savedDarkId === theme.id : savedLightId === theme.id);
    const accentSwatch = theme.accentFill || theme.accent || "#171813";
    const baseSwatch = theme.themeColor && theme.themeColor !== accentSwatch ? theme.themeColor : "#efe5cf";
    const stateLabel = active ? "使用中" : (standby ? (isDarkCard ? "深夜默认" : "日间默认") : "");
    return `<button class="theme-card${active ? " is-active" : ""}${standby ? " is-standby" : ""}" type="button" role="listitem" data-action="theme" data-theme="${attr(theme.id)}" data-theme-mode="${isDarkCard ? "dark" : "light"}" aria-pressed="${active}">
      <span class="theme-card-bar" aria-hidden="true">
        <i class="bar-bg" style="background:${attr(baseSwatch)}"></i>
        <i class="bar-accent" style="background:${attr(accentSwatch)}"></i>
      </span>
      <span class="theme-card-head">
        <strong>${esc(theme.label)}</strong>
        <span class="theme-card-state">${esc(stateLabel)}</span>
      </span>
      <small>${esc(theme.description || "")}</small>
    </button>`;
  }

  function appearanceSettingsHtml(draft) {
    const lang = window.TALK_I18N?.lang || "zh";
    const themeApi = window.TALK_THEME;
    const currentThemeId = themeApi.current().id;
    const scheme = themeApi.getColorScheme ? themeApi.getColorScheme() : "system";
    const sysDark = themeApi.systemPrefersDark ? themeApi.systemPrefersDark() : false;
    const savedLightId = themeApi.selectedLightTheme ? themeApi.selectedLightTheme() : "paper";
    const savedDarkId = themeApi.selectedDarkTheme ? themeApi.selectedDarkTheme() : "nocturne";
    const lightList = themeApi.lightThemes ? themeApi.lightThemes() : Object.values(themeApi.themes);
    const darkList = themeApi.darkThemes ? themeApi.darkThemes() : [];
    const sysNote = sysDark ? "当前系统：深色" : "当前系统：浅色";
    return `
      <section class="settings-card">
        <div class="settings-block">
          <div class="settings-row-label">
            <strong>界面语言</strong>
          </div>
          <div class="level-row compact" role="group" aria-label="界面语言">
            <button class="level-chip${lang === "zh" ? " active" : ""}" type="button" data-action="lang" data-lang="zh" aria-pressed="${lang === "zh"}">中文</button>
            <button class="level-chip${lang === "en" ? " active" : ""}" type="button" data-action="lang" data-lang="en" aria-pressed="${lang === "en"}">English</button>
            <button class="level-chip${lang === "pure-en" ? " active" : ""}" type="button" data-action="lang" data-lang="pure-en" aria-pressed="${lang === "pure-en"}">Pure English</button>
          </div>
        </div>
        <div class="settings-card-divider"></div>
        <div class="settings-block">
          <div class="settings-row-label">
            <strong>明暗模式</strong>
            <span>${sysNote}</span>
          </div>
          <div class="level-row compact" role="group" aria-label="明暗模式">
            <button class="level-chip${scheme === "system" ? " active" : ""}" type="button" data-action="color-scheme" data-scheme="system" aria-pressed="${scheme === "system"}">跟随系统</button>
            <button class="level-chip${scheme === "light" ? " active" : ""}" type="button" data-action="color-scheme" data-scheme="light" aria-pressed="${scheme === "light"}">浅色</button>
            <button class="level-chip${scheme === "dark" ? " active" : ""}" type="button" data-action="color-scheme" data-scheme="dark" aria-pressed="${scheme === "dark"}">深夜</button>
          </div>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">浅色主题</span>
        </div>
        <div class="theme-grid" role="list" aria-label="浅色主题">
          ${lightList.map((theme) => renderThemeCardHtml(theme, currentThemeId, savedLightId, savedDarkId)).join("")}
        </div>
      </section>

      ${darkList.length ? `
      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">深夜主题</span>
        </div>
        <div class="theme-grid" role="list" aria-label="深夜主题">
          ${darkList.map((theme) => renderThemeCardHtml(theme, currentThemeId, savedLightId, savedDarkId)).join("")}
        </div>
      </section>` : ""}

      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">界面细节</span>
        </div>
        <div class="settings-inline-row">
          <div class="settings-row-label">
            <strong>生成信息</strong>
            <span>底部模型与耗时</span>
          </div>
          <div class="level-row compact" role="group" aria-label="生成信息">
            <button class="level-chip${draft.showGenMeta !== false ? " active" : ""}" type="button" data-action="gen-meta" data-on="1" aria-pressed="${draft.showGenMeta !== false}">显示</button>
            <button class="level-chip${draft.showGenMeta === false ? " active" : ""}" type="button" data-action="gen-meta" data-on="0" aria-pressed="${draft.showGenMeta === false}">隐藏</button>
          </div>
        </div>
        <div class="settings-card-divider"></div>
        <div class="settings-inline-row">
          <div class="settings-row-label">
            <strong>缓存提示</strong>
            <span>虚线未缓存 · 实线已缓存</span>
          </div>
          <div class="cache-display-switch" role="group" aria-label="缓存提示方式">
            <button class="cache-display-btn ${draft.cacheDisplay !== "corner" ? "active" : ""}" type="button" data-action="cache-display" data-display="borders" aria-pressed="${draft.cacheDisplay !== "corner"}">边框</button>
            <button class="cache-display-btn ${draft.cacheDisplay === "corner" ? "active" : ""}" type="button" data-action="cache-display" data-display="corner" aria-pressed="${draft.cacheDisplay === "corner"}">三角标</button>
          </div>
        </div>
      </section>`;
  }

  let syncPending = null; // { direction, mode, includeReader, local, remote, plan, confirmedDanger, busy }
  let syncBusy = false;
  let syncEditing = false;
  let syncMoreOpen = false;
  let syncStatusMessage = "";

  function readCloudSyncDraft() {
    const base = normalizeCloudSyncConfig(state.draft?.cloudSync || state.settings?.cloudSync);
    const root = overlayRoot || document;
    const ghToken = $("#sync-github-token", root);
    const ghGist = $("#sync-github-gist-id", root);
    const gdClient = $("#sync-gdrive-client-id", root);
    const gdToken = $("#sync-gdrive-token", root);
    const crUrl = $("#sync-cloudrun-url", root);
    const crToken = $("#sync-cloudrun-token", root);
    const crVaultProfile = $("#sync-cloudrun-vault-profile", root);
    const devName = $("#sync-device-name", root);
    const incReader = $("#sync-include-reader", root);
    const next = normalizeCloudSyncConfig({
      ...base,
      githubToken: ghToken ? ghToken.value.trim() : base.githubToken,
      githubGistId: ghGist ? ghGist.value.trim() : base.githubGistId,
      gdriveClientId: gdClient ? gdClient.value.trim() : base.gdriveClientId,
      gdriveAccessToken: gdToken ? gdToken.value.trim() : base.gdriveAccessToken,
      cloudRunUrl: crUrl ? crUrl.value.trim() : base.cloudRunUrl,
      cloudRunToken: crToken ? crToken.value.trim() : base.cloudRunToken,
      cloudRunVaultProfileId: crVaultProfile ? crVaultProfile.value.trim() : base.cloudRunVaultProfileId,
      deviceName: devName ? (devName.value.trim() || base.deviceName) : base.deviceName,
      includeReader: incReader ? Boolean(incReader.checked) : base.includeReader
    });
    if (state.draft) state.draft.cloudSync = next;
    state.settings.cloudSync = next;
    return next;
  }

  function cloudSyncCardHtml(draft) {
    const cfg = normalizeCloudSyncConfig(draft?.cloudSync || state.settings?.cloudSync);
    const isGithub = cfg.provider === "github";
    const isCloudRun = cfg.provider === "cloudrun";
    const isGdrive = cfg.provider === "gdrive";
    const configured = isCloudSyncConfigured(cfg);
    const showWizard = !configured || syncEditing;
    const providerLabel = isCloudRun ? "Talk Cloud" : isGithub ? "GitHub" : "Google Drive";
    const gdriveClientId = effectiveGdriveClientId(cfg);
    const hasBuiltinGoogle = Boolean(gdriveClientId) && !cfg.gdriveClientId;
    const lastText = cfg.lastSyncAt
      ? `${new Date(cfg.lastSyncAt).toLocaleString(window.TALK_I18N?.isEnglish ? "en-US" : "zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}${cfg.lastSyncSummary ? ` · ${cfg.lastSyncSummary}` : ""}`
      : "";

    const bundleBlock = `
        <div class="sync-bundle-bar">
          <div class="sync-bundle-head">
            <strong>离线合并包</strong>
            <span class="mono">免账号互传</span>
          </div>
          <div class="cache-actions">
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="sync-bundle-export" ${syncBusy ? "disabled" : ""}>导出合并包</button>
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="sync-bundle-import" ${syncBusy ? "disabled" : ""}>导入合并包</button>
            <input id="sync-bundle-file" type="file" accept=".json,.talksync.json,application/json" hidden />
          </div>
          <label class="sync-checkbox-row sync-bundle-opt">
            <input id="sync-include-reader" type="checkbox" data-action="sync-toggle-reader" ${cfg.includeReader ? "checked" : ""} />
            <span>包含精读文档</span>
          </label>
        </div>`;

    if (!showWizard) {
      const autoDriveRefresh = isGdrive && hasTalkCloudDriveRefresh(cfg);
      const sessionExpired = isCloudRun && Boolean(cfg.cloudRunSessionToken) && !isTalkCloudSessionFresh(cfg);
      const tokenExpired = (isGdrive && !autoDriveRefresh && !isGdriveTokenFresh(cfg)) || sessionExpired;
      const connectedLabel = autoDriveRefresh
        ? "已连接 · 自动续期"
        : (isCloudRun && isTalkCloudSessionFresh(cfg))
          ? `已连接 · ${cfg.cloudRunGoogleEmail || providerLabel}`
          : `已连接 · ${providerLabel}`;
      const hasActiveSession = Boolean(cfg.cloudRunUrl && isTalkCloudSessionFresh(cfg));
      return `
      <section class="settings-card cloud-sync-card" id="cloud-sync-card">
        <div class="settings-card-head">
          <span class="settings-subhead">云同步</span>
          <button class="link-btn" type="button" data-action="sync-edit-open">切换</button>
        </div>
        <div class="sync-connected-bar">
          <span class="sync-connected-pill${tokenExpired ? " is-expired" : ""}"><i aria-hidden="true"></i>${tokenExpired ? (sessionExpired ? "会话已过期" : "令牌已过期") : esc(connectedLabel)}</span>
          ${tokenExpired
            ? `<button class="link-btn" type="button" data-action="${sessionExpired ? "sync-cloudrun-google-auth" : "sync-gdrive-auth"}" ${syncBusy ? "disabled" : ""}>${sessionExpired ? "重新登录" : "续期"}</button>`
            : hasActiveSession
              ? `<button class="link-btn" type="button" data-action="sync-cloudrun-logout" ${syncBusy ? "disabled" : ""}>退出</button>`
              : `<span class="mono">${esc(cfg.deviceName)}</span>`}
        </div>
        <div class="cache-actions sync-actions-row">
          <button class="btn btn-primary cache-action-btn" type="button" data-action="cloud-sync-prepare" data-direction="push" ${syncBusy ? "disabled" : ""}>推到云端 ↑</button>
          <button class="btn btn-secondary cache-action-btn" type="button" data-action="cloud-sync-prepare" data-direction="pull" ${syncBusy ? "disabled" : ""}>下载到本地 ↓</button>
        </div>
        ${(syncStatusMessage || lastText) ? `<p class="sync-status-line" id="cloud-sync-status">${esc(syncStatusMessage || lastText)}</p>` : `<p class="sync-status-line" id="cloud-sync-status" hidden></p>`}
        <details class="sync-more">
          <summary>离线备份与更多</summary>
          <div class="sync-fields">${bundleBlock}</div>
        </details>
      </section>`;
    }

    const redirectUri = currentRedirectUri();
    const oneClickAction = isCloudRun && cfg.cloudRunUrl
      ? "sync-cloudrun-google-auth"
      : (hasBuiltinGoogle ? "sync-gdrive-auth" : "");
    const openMore = Boolean(syncMoreOpen || isGithub || (isCloudRun && !cfg.cloudRunUrl) || (isGdrive && !hasBuiltinGoogle));
    return `
      <section class="settings-card cloud-sync-card" id="cloud-sync-card">
        <div class="settings-card-head">
          <span class="settings-subhead">云同步</span>
          ${configured ? `<button class="link-btn" type="button" data-action="sync-edit-cancel">返回</button>` : ""}
        </div>
        ${oneClickAction ? `
          <div class="cache-actions sync-actions-row">
            <button class="btn btn-primary cache-action-btn" type="button" data-action="${oneClickAction}" ${syncBusy ? "disabled" : ""}>${icon("external")} 使用 Google 账号登录</button>
          </div>` : ""}
        ${syncStatusMessage ? `<p class="sync-status-line" id="cloud-sync-status">${esc(syncStatusMessage)}</p>` : `<p class="sync-status-line" id="cloud-sync-status" hidden></p>`}
        <details class="sync-more"${openMore ? " open" : ""}>
          <summary>更多方式与离线备份</summary>
          <div class="sync-fields">
            <div class="sync-cloud-head">
              <div class="level-row compact" role="group" aria-label="云同步渠道">
                <button class="level-chip${isGdrive ? " active" : ""}" type="button" data-action="sync-provider" data-provider="gdrive" aria-pressed="${isGdrive}">Google Drive</button>
                <button class="level-chip${isGithub ? " active" : ""}" type="button" data-action="sync-provider" data-provider="github" aria-pressed="${isGithub}">GitHub</button>
                <button class="level-chip${isCloudRun ? " active" : ""}" type="button" data-action="sync-provider" data-provider="cloudrun" aria-pressed="${isCloudRun}">Talk Cloud</button>
              </div>
            </div>

            ${isCloudRun ? `
              <label class="sync-field">
                <span>服务地址</span>
                <input id="sync-cloudrun-url" type="url" autocomplete="off" placeholder="https://talk-cloud.xxx.workers.dev" value="${attr(cfg.cloudRunUrl)}" />
              </label>
              <label class="sync-field">
                <span>备用口令（选填）</span>
                <input id="sync-cloudrun-token" type="password" autocomplete="off" placeholder="≥ 8 位" value="${attr(cfg.cloudRunToken)}" />
              </label>
              <label class="sync-field">
                <span>云端密钥 Profile ID（选填）</span>
                <input id="sync-cloudrun-vault-profile" type="text" autocomplete="off" placeholder="如 vp_main" value="${attr(cfg.cloudRunVaultProfileId)}" />
              </label>
              <label class="sync-field">
                <span>设备名称</span>
                <input id="sync-device-name" type="text" autocomplete="off" value="${attr(cfg.deviceName)}" />
              </label>
              <div class="cache-actions">
                ${!oneClickAction ? `<button class="btn btn-primary settings-compact-btn" type="button" data-action="sync-cloudrun-google-auth" ${syncBusy ? "disabled" : ""}>Google 登录</button>` : ""}
                <button class="btn btn-secondary settings-compact-btn" type="button" data-action="cloud-sync-test" ${syncBusy ? "disabled" : ""}>${syncBusy ? "连接中…" : "测试连接"}</button>
              </div>
            ` : isGithub ? `
              <ol class="sync-wizard">
                <li class="sync-step">
                  <span class="sync-step-num">1</span>
                  <div class="sync-step-body">
                    <strong>前往 GitHub 生成令牌</strong>
                    <a class="btn btn-secondary sync-step-btn" href="${attr(GITHUB_TOKEN_CREATE_URL)}" target="_blank" rel="noopener noreferrer">${icon("external")} 获取令牌</a>
                  </div>
                </li>
                <li class="sync-step">
                  <span class="sync-step-num">2</span>
                  <div class="sync-step-body">
                    <strong>粘贴令牌并连接</strong>
                    <input id="sync-github-token" type="password" autocomplete="off" placeholder="粘贴 GitHub 令牌…" value="${attr(cfg.githubToken)}" />
                  </div>
                </li>
              </ol>
              <div class="cache-actions sync-actions-row">
                <button class="btn btn-primary cache-action-btn" type="button" data-action="cloud-sync-test" ${syncBusy ? "disabled" : ""}>${syncBusy ? "连接中…" : "连接云同步"}</button>
              </div>
              <label class="sync-field">
                <span>已有 Gist ID（选填）</span>
                <input id="sync-github-gist-id" type="text" autocomplete="off" placeholder="留空自动创建" value="${attr(cfg.githubGistId)}" />
              </label>
              <label class="sync-field">
                <span>设备名称</span>
                <input id="sync-device-name" type="text" autocomplete="off" value="${attr(cfg.deviceName)}" />
              </label>
            ` : hasBuiltinGoogle ? `
              <div class="cache-actions">
                ${oneClickAction !== "sync-gdrive-auth" ? `<button class="btn btn-secondary settings-compact-btn" type="button" data-action="sync-gdrive-auth" ${syncBusy ? "disabled" : ""}>${icon("external")} 直接授权 Drive</button>` : ""}
              </div>
              <label class="sync-field">
                <span>Talk Cloud 地址（选填，启用自动续期）</span>
                <input id="sync-cloudrun-url" type="url" autocomplete="off" placeholder="https://talk-cloud.xxx.workers.dev" value="${attr(cfg.cloudRunUrl)}" />
              </label>
              <label class="sync-field">
                <span>云端密钥 Profile ID（选填）</span>
                <input id="sync-cloudrun-vault-profile" type="text" autocomplete="off" placeholder="如 vp_main" value="${attr(cfg.cloudRunVaultProfileId)}" />
              </label>
            ` : `
              <ol class="sync-wizard">
                <li class="sync-step">
                  <span class="sync-step-num">1</span>
                  <div class="sync-step-body">
                    <strong>启用 Google Drive API</strong>
                    <a class="btn btn-secondary sync-step-btn" href="${attr(GDRIVE_ENABLE_API_URL)}" target="_blank" rel="noopener noreferrer">${icon("external")} 前往启用</a>
                  </div>
                </li>
                <li class="sync-step">
                  <span class="sync-step-num">2</span>
                  <div class="sync-step-body">
                    <strong>创建凭据并填入回调地址</strong>
                    <div class="sync-step-row">
                      <a class="btn btn-secondary sync-step-btn" href="${attr(GDRIVE_CREDENTIALS_URL)}" target="_blank" rel="noopener noreferrer">${icon("external")} 创建凭据</a>
                      <button class="btn btn-secondary sync-step-btn" type="button" data-action="sync-copy-redirect" data-uri="${attr(redirectUri)}">${icon("copy")} 复制网址</button>
                    </div>
                  </div>
                </li>
                <li class="sync-step">
                  <span class="sync-step-num">3</span>
                  <div class="sync-step-body">
                    <strong>粘贴客户端 ID 并登录</strong>
                    <input id="sync-gdrive-client-id" type="text" autocomplete="off" placeholder="粘贴客户端 ID…" value="${attr(cfg.gdriveClientId)}" />
                  </div>
                </li>
              </ol>
              <div class="cache-actions sync-actions-row">
                <button class="btn btn-primary cache-action-btn" type="button" data-action="sync-gdrive-auth" ${syncBusy ? "disabled" : ""}>${icon("external")} 使用 Google 账号登录</button>
              </div>
              <label class="sync-field">
                <span>手动粘贴令牌（选填）</span>
                <input id="sync-gdrive-token" type="password" autocomplete="off" placeholder="已授权会自动填入" value="${attr(cfg.gdriveAccessToken)}" />
              </label>
              <label class="sync-field">
                <span>设备名称</span>
                <input id="sync-device-name" type="text" autocomplete="off" value="${attr(cfg.deviceName)}" />
              </label>
              <button class="btn btn-secondary settings-compact-btn" type="button" data-action="cloud-sync-test" ${syncBusy ? "disabled" : ""}>测试令牌</button>
            `}
            <div class="settings-card-divider"></div>
            ${bundleBlock}
          </div>
        </details>
      </section>`;
  }

  function cloudSyncConfirmHtml(pending) {
    const plan = pending.plan;
    const isPush = plan.direction === "push";
    const isOverwrite = plan.mode === "overwrite";
    const wb = plan.summary.wordbooks;
    const wc = plan.summary.wordCache;
    const sc = plan.summary.sentenceCache || { totalSentences: 0, sentencesAdded: 0, sentencesRemoved: 0, remoteSentencesAdded: 0, remoteSentencesRemoved: 0 };
    const rd = plan.summary.reader;
    const providerLabel = pending.provider === "bundle"
      ? "本地合并包"
      : pending.provider === "cloudrun"
        ? "Talk Cloud"
        : pending.provider === "gdrive"
          ? "Google Drive"
          : "GitHub";
    const remoteMeta = plan.remoteMeta;
    const remoteDesc = remoteMeta
      ? `${remoteMeta.deviceName || "Remote"} · ${new Date(remoteMeta.exportedAt).toLocaleString(window.TALK_I18N?.isEnglish ? "en-US" : "zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} · ${remoteMeta.wordCount || 0} 词 / ${remoteMeta.cacheCount || 0} 缓存`
      : "云端尚无快照（确认后将首次创建）";

    const addedWords = isPush ? wb.remoteWordsAdded : wb.wordsAdded;
    const removedWords = isPush ? wb.remoteWordsRemoved : wb.wordsRemoved;
    const addedCaches = (isPush ? wc.remoteCachesAdded : wc.cachesAdded) + (isPush ? sc.remoteSentencesAdded : sc.sentencesAdded);
    const removedCaches = (isPush ? wc.remoteCachesRemoved : wc.cachesRemoved) + (isPush ? sc.remoteSentencesRemoved : sc.sentencesRemoved);
    const addedSentences = isPush ? sc.remoteSentencesAdded : sc.sentencesAdded;
    const hydratedCount = isPush ? wc.hydratedRemoteTerms : wc.hydratedLocalTerms;
    const addedDocs = isPush ? rd.remoteDocsAdded : rd.docsAdded;
    const removedDocs = isPush ? rd.remoteDocsRemoved : rd.docsRemoved;
    const addedBlocks = isPush ? rd.remoteBlocksAdded : rd.blocksAdded;
    const needsDangerAck = isOverwrite && plan.summary.isDestructive;
    const commitDisabled = pending.busy || (needsDangerAck && !pending.confirmedDanger);

    return `
      <div class="sheet-content sync-confirm-sheet">
        <button class="sheet-back" type="button" data-action="cloud-sync-cancel">${icon("arrowLeft")} 返回设置</button>
        <div class="sync-confirm-banner ${isOverwrite ? "is-danger" : ""}">
          <span class="mono">${esc(providerLabel)} · ${isPush ? "本机 → 云端" : "云端 → 本机"}</span>
          <h3>${isPush ? "二次确认：推送到云端" : "二次确认：下载到本地"}</h3>
          <p class="api-note">云端现状：${esc(remoteDesc)}</p>
        </div>

        <div class="settings-card">
          <div class="settings-card-head">
            <span class="settings-subhead">同步方式</span>
            <span class="mono">${isOverwrite ? "覆盖模式" : "互补无损"}</span>
          </div>
          <div class="level-row compact" role="group" aria-label="同步方式">
            <button class="level-chip${!isOverwrite ? " active" : ""}" type="button" data-action="cloud-sync-mode" data-mode="merge" aria-pressed="${!isOverwrite}">互补合并（推荐）</button>
            <button class="level-chip${isOverwrite ? " active is-danger-chip" : ""}" type="button" data-action="cloud-sync-mode" data-mode="overwrite" aria-pressed="${isOverwrite}">强制覆盖</button>
          </div>
          <p class="api-note">${isOverwrite
            ? (isPush ? "强制用本机数据替换云端快照，云端独有的词条与缓存将被覆盖。" : "强制用云端快照替换本机数据，本机独有的词条与缓存将被移除（执行前会自动保留本机急救备份）。")
            : "双端词表取并集，自动用一端已有缓存填补另一端有词无缓存的空白项，深档位覆盖浅档位，并互补合并各主题例句。"}</p>
        </div>

        <div class="settings-card sync-diff-card">
          <div class="settings-card-head">
            <span class="settings-subhead">变更预览（尚未写入）</span>
            <span class="mono">${wb.totalWords} 词 · ${wc.totalCaches + sc.totalSentences} 缓存</span>
          </div>
          <div class="sync-diff-grid">
            <div class="sync-diff-item">
              <span class="sync-diff-label">词册词条</span>
              <strong>+${addedWords}</strong>
              <small>${wb.reclassified ? `归类更新 ${wb.reclassified}` : `共 ${wb.totalBooks} 册 / ${wb.totalWords} 词`}</small>
            </div>
            <div class="sync-diff-item is-accent">
              <span class="sync-diff-label">缓存填充</span>
              <strong>${hydratedCount} 空白补齐</strong>
              <small>词条 +${isPush ? wc.remoteCachesAdded : wc.cachesAdded}${addedSentences || sc.totalSentences ? ` · 句子 +${addedSentences}` : ""} · 升级 ${wc.cachesUpgraded}</small>
            </div>
            ${plan.includeReader ? `
            <div class="sync-diff-item">
              <span class="sync-diff-label">精读文档</span>
              <strong>+${addedDocs} 篇</strong>
              <small>补齐段落精析 +${addedBlocks} · 共 ${rd.totalDocs} 篇</small>
            </div>` : ""}
            <div class="sync-diff-item ${removedWords + removedCaches + removedDocs > 0 ? "is-warn" : ""}">
              <span class="sync-diff-label">预计移除</span>
              <strong>${removedWords + removedCaches + removedDocs > 0 ? `-${removedWords} 词 / -${removedCaches} 缓存` : "0 条"}</strong>
              <small>${removedWords + removedCaches + removedDocs > 0 ? (removedDocs ? `另含 -${removedDocs} 篇精读文档` : "仅在强制覆盖时发生") : "安全无损"}</small>
            </div>
          </div>
        </div>

        ${needsDangerAck ? `
          <label class="sync-danger-ack">
            <input id="sync-danger-ack" type="checkbox" data-action="cloud-sync-ack" ${pending.confirmedDanger ? "checked" : ""} />
            <span>我已知晓强制覆盖会移除目标端独有的 ${removedWords} 个词、${removedCaches} 份缓存${removedDocs ? `与 ${removedDocs} 篇精读` : ""}，确认继续</span>
          </label>` : ""}

        <div class="sheet-actions sync-confirm-actions">
          <button class="btn ${isOverwrite ? "btn-danger" : "btn-primary"}" type="button" data-action="cloud-sync-commit" ${commitDisabled ? "disabled" : ""}>
            ${pending.busy ? "正在同步…" : (isPush ? "确认推送到云端" : "确认下载到本地")}
          </button>
          <button class="btn btn-secondary" type="button" data-action="cloud-sync-cancel" ${pending.busy ? "disabled" : ""}>取消</button>
        </div>
      </div>`;
  }

  function dataSettingsHtml(draft) {
    const stats = wordCacheSummary ? wordCacheSummary() : wordCacheStats();
    const themeStats = themeCacheStatsSync
      ? themeCacheStatsSync()
      : { count: Array.isArray(state.themeDecks) ? state.themeDecks.length : 0, displayCount: Array.isArray(state.themeDisplay) ? state.themeDisplay.length : 0, max: 8, bytes: 0, words: 0 };
    return `
      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-subhead">本机存储</span>
          <span class="mono">${esc(stats.backend)}</span>
        </div>
        <div class="data-metrics-row">
          <div class="data-metric">
            <span class="data-metric-label">词条</span>
            <strong>${stats.count}</strong>
            <span class="mono">${formatBytes(stats.bytes)}</span>
          </div>
          <div class="data-metric">
            <span class="data-metric-label">句子</span>
            <strong>${sentenceCache.size}</strong>
            <span class="mono">永久保留</span>
          </div>
          <div class="data-metric">
            <span class="data-metric-label">主题库</span>
            <strong>${themeStats.count}</strong>
            <span class="mono">${formatBytes(themeStats.bytes)}</span>
          </div>
        </div>
        <div class="cache-actions data-primary-actions">
          <button class="btn btn-primary cache-action-btn" type="button" data-action="open-cache">${icon("archive")} 缓存管理</button>
        </div>
      </section>

      ${cloudSyncCardHtml(draft)}

      <details class="settings-card settings-disclosure">
        <summary class="settings-disclosure-head">
          <span class="settings-subhead">备份与清理</span>
          <span class="settings-disclosure-hint">导入导出 · 清理缓存</span>
        </summary>
        <div class="settings-disclosure-body">
          <div class="cache-actions">
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="export-word-cache">导出 JSON</button>
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="import-word-cache">导入 JSON</button>
            <input id="word-cache-file" type="file" accept="application/json,.json" hidden />
          </div>
          <div class="settings-card-divider"></div>
          <div class="settings-inline-row">
            <div class="settings-row-label">
              <strong>句子分析缓存</strong>
              <span>当前 ${sentenceCache.size} 条</span>
            </div>
            <button class="btn btn-secondary settings-compact-btn" type="button" data-action="clear-sentence-cache">清空句子</button>
          </div>
          <div class="settings-card-divider"></div>
          <div class="settings-inline-row">
            <div class="settings-row-label">
              <strong>主题词展库</strong>
              <span id="theme-cache-inline">${themeStats.count} 套 · ${themeStats.words} 词</span>
            </div>
            <button class="btn btn-secondary settings-compact-btn" type="button" data-action="clear-theme-cache">清空主题库</button>
          </div>
        </div>
      </details>

      <details class="settings-card settings-disclosure">
        <summary class="settings-disclosure-head">
          <span class="settings-subhead">运行诊断</span>
          <span class="settings-disclosure-hint">脱敏日志 · 排障用</span>
        </summary>
        <div class="settings-disclosure-body">
          <p class="api-note">记录性能打点与错误日志，密钥与令牌已自动脱敏。</p>
          <pre class="diag-preview" id="diag-preview">${esc(diagText().split("\n").slice(-16).join("\n"))}</pre>
          <div class="cache-actions">
            <button class="btn btn-primary cache-action-btn" type="button" data-action="export-diagnostics">${icon("share")} 导出全量日志</button>
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="copy-diagnostics">${icon("copy")} 复制诊断</button>
            <button class="btn btn-secondary cache-action-btn" type="button" data-action="clear-diagnostics">清空日志</button>
          </div>
        </div>
      </details>

      <button class="btn btn-secondary install-settings-btn" id="install-app" type="button" data-action="install-app" ${state.installPrompt ? "" : "hidden"}>${icon("external")} 安装到主屏幕</button>`;
  }

  function clearSyncPending() {
    if (syncPending) syncPending = null;
    if (state.settingsSubView === "sync-confirm") state.settingsSubView = "";
  }

  function renderSyncConfirmSheet() {
    const holder = $("#sheet-scroll");
    if (!holder || !syncPending) return;
    state.settingsSubView = "sync-confirm";
    holder.innerHTML = cloudSyncConfirmHtml(syncPending);
    holder.scrollTop = 0;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(holder);
  }

  function refreshCloudSyncCard() {
    const card = $("#cloud-sync-card", overlayRoot || document);
    if (!card || !state.draft) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = cloudSyncCardHtml(state.draft).trim();
    const next = tpl.content.firstElementChild;
    if (next) {
      card.replaceWith(next);
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(next);
    }
  }

  async function collectLocalSyncState(includeReader) {
    const wb = window.TALK_WORDBOOKS;
    const wordbooks = wb?.exportSnapshot ? wb.exportSnapshot() : { version: 1, books: [] };
    const wordCache = exportAllRecords ? exportAllRecords() : [];
    const sentenceCache = exportAllSentenceRecords ? exportAllSentenceRecords() : [];
    const reader = includeReader && window.TALK_READER?.exportSyncData
      ? await window.TALK_READER.exportSyncData()
      : { docs: [], blocks: [] };
    return { wordbooks, wordCache, sentenceCache, reader };
  }

  function saveLocalPreOverwriteBackup(local) {
    try {
      const backup = {
        at: new Date().toISOString(),
        wordbooks: local.wordbooks,
        wordCacheCount: (local.wordCache || []).length
      };
      localStorage.setItem("talk.cloudSync.preOverwriteBackup", JSON.stringify(backup));
    } catch (_) { /* ignore quota */ }
  }

  async function handleSyncBundleFile(file) {
    if (!file) return;
    const cfg = readCloudSyncDraft();
    try {
      const text = await file.text();
      const remote = parseLocalSyncBundle(text);
      const includeReader = Boolean(cfg.includeReader);
      const local = await collectLocalSyncState(includeReader);
      const plan = computeSyncPlan({
        direction: "pull",
        mode: "merge",
        local,
        remote,
        includeReader,
        deviceName: cfg.deviceName
      });
      syncPending = {
        provider: "bundle",
        direction: "pull",
        mode: "merge",
        includeReader,
        deviceName: cfg.deviceName,
        local,
        remote,
        plan,
        confirmedDanger: false,
        busy: false
      };
      renderSyncConfirmSheet();
    } catch (error) {
      toast(`合并包读取失败：${String(error?.message || error).slice(0, 100)}`);
    }
  }

  function renderSettingsContent() {
    if (syncPending) {
      renderSyncConfirmSheet();
      return;
    }
    const holder = $("#sheet-scroll");
    if (!holder || !state.draft) return;
    const prevScroll = holder.scrollTop;
    const draft = state.draft;
    const tab = resolveTab(state.settingsTab);
    state.settingsTab = tab;
    const settingsCopy = copyFor("settings");
    const tabs = settingsCopy.tabs;
    const sheetTitle = $(".sheet-title", overlayRoot);
    if (sheetTitle) sheetTitle.textContent = settingsCopy.title;
    const sheetKicker = $(".sheet-head .mono", overlayRoot);
    if (sheetKicker) sheetKicker.textContent = settingsCopy.kicker;
    const paneHtml = tab === "reading"
      ? readingSettingsHtml(draft)
      : tab === "appearance"
        ? appearanceSettingsHtml(draft)
        : tab === "data"
          ? dataSettingsHtml(draft)
          : modelSettingsHtml(draft);
    const existingSheet = $(".settings-sheet", holder);
    const existingPane = existingSheet ? $(".settings-pane", existingSheet) : null;
    if (existingSheet && existingPane) {
      // Reuse the mounted tabs & footer shell; only swap the active tab pane to avoid
      // full-sheet DOM teardown, synchronous scrollTop reflow, and redundant i18n walks.
      const tabButtons = existingSheet.querySelectorAll('[data-action="settings-tab"]');
      tabButtons.forEach((btn, idx) => {
        const entry = tabs[idx];
        const isActive = btn.dataset.tab === tab;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-selected", String(isActive));
        if (entry && btn.textContent !== entry[1]) btn.textContent = entry[1];
      });
      const tabChanged = existingPane.dataset.tabPane !== tab;
      existingPane.dataset.tabPane = tab;
      existingPane.innerHTML = paneHtml;
      if (tabChanged) {
        existingPane.classList.remove("is-entering");
        void existingPane.offsetWidth;
        existingPane.classList.add("is-entering");
      }
      if (prevScroll > 0) holder.scrollTop = prevScroll;
      if (window.TALK_I18N?.isEnglish) {
        window.TALK_I18N.apply(overlayRoot || document.body);
      }
    } else {
      holder.innerHTML = `
        <div class="sheet-content settings-sheet">
          <div class="settings-tabs" role="tablist" aria-label="设置分类">
            ${tabs.map(([id, label]) => `<button class="settings-tab ${tab === id ? "active" : ""}" type="button" role="tab" aria-selected="${tab === id}" data-action="settings-tab" data-tab="${id}">${label}</button>`).join("")}
          </div>
          <div class="settings-pane" role="tabpanel" data-tab-pane="${tab}">
            ${paneHtml}
          </div>
          <div class="settings-footer">
            <span id="settings-save-status"><span data-app-version>v${appVersion}</span> · build <span data-app-build>${appBuild}</span> · ${state.settingsDirty ? "正在保存…" : "更改自动保存"}</span>
            <button class="btn btn-primary" type="button" data-action="save-settings">完成</button>
          </div>
        </div>`;
      if (prevScroll > 0) holder.scrollTop = prevScroll;
      if (window.TALK_I18N?.isEnglish) {
        window.TALK_I18N.apply(overlayRoot || document.body);
      }
    }
    if (tab === "reading") requestAnimationFrame(refreshTtsError);
  }

  function openSettingsSheet() {
    // Idempotency guard: if the settings root sheet is already open and visible,
    // never tear down DOM, discard draft edits, replay animations, or reset scroll.
    const existingSettings = $("#sheet-scroll .settings-sheet", overlayRoot);
    if (state.settingsOpen && state.sheetOpen && !state.settingsSubView && !state.providerDraft && existingSettings) {
      if (state.sheetCloseTimer) {
        window.clearTimeout(state.sheetCloseTimer);
        state.sheetCloseTimer = null;
      }
      $(".sheet-backdrop", overlayRoot)?.classList.add("show");
      $(".sheet", overlayRoot)?.classList.add("show");
      return;
    }

    // If returning from a settings sub-sheet (provider picker/editor or cache dashboard),
    // preserve the live draft and smoothly reuse the existing sheet shell.
    if (state.settingsOpen && state.sheetOpen && state.draft) {
      flushSettingsDraft();
      returnToSettingsRoot({ resetScroll: true });
      return;
    }

    state.settingsOpen = true;
    state.settingsSubView = "";
    state.providerDraft = null;
    state.providerStatus = null;
    state.settingsDirty = false;
    state.settingsTab = resolveTab(state.settingsTab);
    state.draft = {
      ...state.settings,
      profiles: (state.settings.profiles || []).map((profile) => ({ ...profile }))
    };
    const copy = copyFor("settings");
    const canReuse = Boolean($(".sheet", overlayRoot) && $(".sheet-backdrop", overlayRoot));
    openSheetShell({ kicker: copy.kicker, title: copy.title, reuse: canReuse, backAction: "" });
    renderSettingsContent();
  }

  function saveSettings() {
    if (!state.draft) return;
    flushSettingsDraft();
    closeSheet();
    const topLayer = state.wordLayers[state.wordLayers.length - 1];
    if (topLayer && !topLayer.data) void hydrateLayerWithModel(topLayer);
    const active = activeWordData();
    if (active) schedulePrefetch(active);
    toast(hasModelConfig() ? "设置已保存" : "已切换到演示模式");
  }

  async function testConnection() {
    if (!state.draft) return;
    const status = $("#api-test-status");
    if (!status) return;
    if (!hasModelConfig(state.draft)) {
      status.className = "key-status off";
      status.innerHTML = "<span>填入密钥，或把地址指向本地服务。</span>";
      return;
    }
    const syncCfg = currentSyncCfg(state.draft);
    const label = (syncCfg.cloudRunVaultProfileId && isVaultConnected(syncCfg))
      ? (activeVaultLabel(syncCfg) || "云端模型")
      : (state.draft.model || "模型");
    status.className = "key-status";
    status.innerHTML = `<span>正在测试 ${esc(label)}…</span>`;
    const result = await LLM.pingModel(state.draft, {
      timeoutMs: 30_000,
      prompt: "Reply with exactly: OK",
      maxTokens: 16
    });
    if (result.ok) {
      status.className = "key-status";
      status.innerHTML = `${icon("check")} <span>已连接 ${esc(label)} · ${result.ms} ms</span>`;
    } else {
      status.className = "key-status off";
      status.innerHTML = `<span>${esc(shorten(result.text, 140))}</span>`;
    }
  }

  const actions = {
    settings({ event }) {
      event.preventDefault();
      tapFeedback();
      openSettingsSheet();
    },
    "settings-back"({ event }) {
      event.preventDefault();
      returnToSettingsRoot({ resetScroll: true });
    },
    "settings-tab"({ event, target }) {
      event.preventDefault();
      const nextTab = resolveTab(target.dataset.tab || "model");
      if (nextTab === state.settingsTab && $("#sheet-scroll .settings-pane", overlayRoot)) {
        return;
      }
      state.settingsTab = nextTab;
      renderSettingsContent();
      $("#sheet-scroll")?.scrollTo({ top: 0 });
    },
    "select-profile"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      syncDraftProfile(state.draft);
      const profile = state.draft.profiles.find((item) => item.id === target.dataset.profile);
      if (!profile) return;
      state.draft = applyProfileToSettings(state.draft, profile);
      scheduleSettingsCommit();
      renderSettingsContent();
    },
    "provider-new"({ event }) {
      event.preventDefault();
      if (!state.draft) return;
      syncDraftProfile(state.draft);
      openProviderPicker();
    },
    "provider-template"({ event, target }) {
      event.preventDefault();
      const template = providerTemplates.find((item) => item.id === target.dataset.template) || customTemplate;
      openProviderSheet(null, template);
    },
    "provider-select"({ event, target }) {
      event.preventDefault();
      const profile = state.draft?.profiles.find((item) => item.id === target.dataset.profile);
      if (!profile || profile.id === state.draft.activeProfileId) return;
      syncDraftProfile(state.draft);
      state.draft = applyProfileToSettings(state.draft, profile);
      commitSettingsDraft();
      renderSettingsContent();
      toast(`已切换到 ${profile.model || profile.name}`);
    },
    "provider-edit"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      syncDraftProfile(state.draft);
      openProviderSheet(target.dataset.profile || null);
    },
    "provider-protocol"({ event, target }) {
      event.preventDefault();
      const prevProto = state.providerDraft?.protocol || "openai";
      const next = readProviderForm(state.providerDraft);
      const nextProto = target.dataset.protocol || "openai";
      next.protocol = nextProto;
      if (nextProto === "google") next.provider = "google";
      else if (nextProto === "anthropic") next.provider = "anthropic";
      else if (next.provider === "google" || next.provider === "anthropic") next.provider = "custom";
      const prevDefault = PROTOCOL_DEFAULT_URLS[prevProto] || "";
      const nextDefault = PROTOCOL_DEFAULT_URLS[nextProto] || "";
      if (!next.baseUrl || (prevDefault && next.baseUrl === prevDefault)) {
        next.baseUrl = nextDefault;
      }
      next.thinkingCapable = nextProto === "anthropic" || Boolean(next.thinkingCapable);
      next.models = [];
      state.providerDraft = next;
      renderProviderSheet();
    },
    "provider-pick"({ event, target }) {
      event.preventDefault();
      if (state.providerDraft && target.dataset.model) {
        state.providerDraft.model = target.dataset.model;
        const input = $('[data-provider-field="model"]');
        if (input) input.value = target.dataset.model;
        $$('[data-action="provider-pick"]').forEach((btn) => {
          const picked = btn.dataset.model === target.dataset.model;
          btn.classList.toggle("is-current", picked);
          btn.setAttribute("aria-selected", String(picked));
        });
      }
    },
    async "provider-fetch"({ event }) {
      event.preventDefault();
      const profile = readProviderForm(state.providerDraft);
      if (!profile.baseUrl) { toast("先填 Base URL"); return; }
      state.providerDraft = profile;
      state.providerStatus = { tone: "", text: "正在获取模型…" };
      renderProviderSheet();
      try {
        const models = await fetchChannelModels(profile);
        if (!state.sheetOpen || state.settingsSubView !== "provider-editor" || state.providerDraft?.id !== profile.id) return;
        state.providerDraft = { ...profile, models, model: profile.model || models[0] || "" };
        state.providerStatus = models.length
          ? { tone: "ok", text: `找到 ${models.length} 个模型，选一个再测试。` }
          : { tone: "bad", text: "没有取到模型；可以手动填写模型名。" };
      } catch (error) {
        if (!state.sheetOpen || state.settingsSubView !== "provider-editor" || state.providerDraft?.id !== profile.id) return;
        state.providerStatus = { tone: "bad", text: `获取失败：${error.message}` };
      }
      renderProviderSheet();
    },
    async "provider-test"({ event }) {
      event.preventDefault();
      const profile = readProviderForm(state.providerDraft);
      if (!profile.baseUrl || !profile.model) { toast("地址与模型都要填"); return; }
      state.providerDraft = profile;
      state.providerStatus = { tone: "", text: "正在测试…" };
      renderProviderSheet();
      const result = await testChannel(profile);
      if (!state.sheetOpen || state.settingsSubView !== "provider-editor" || state.providerDraft?.id !== profile.id) return;
      state.providerStatus = result.ok
        ? { tone: "ok", text: `连通 · ${result.ms} ms · 回复「${result.text}」` }
        : { tone: "bad", text: `失败 · ${result.ms} ms · ${result.text}` };
      renderProviderSheet();
    },
    "provider-save"({ event }) {
      event.preventDefault();
      const profile = readProviderForm(state.providerDraft);
      if (!profile.baseUrl || !profile.model) { toast("地址与模型都要填"); return; }
      const clean = { ...profile };
      delete clean.isNew;
      if (!clean.name) clean.name = profileHost(clean);
      const draft = state.draft;
      const index = draft.profiles.findIndex((item) => item.id === clean.id);
      if (index >= 0) draft.profiles[index] = clean;
      else draft.profiles.push(clean);
      state.draft = applyProfileToSettings(draft, clean);
      commitSettingsDraft();
      returnToSettingsRoot({ resetScroll: true });
      toast("模型已保存");
    },
    "provider-delete"({ event }) {
      event.preventDefault();
      const profile = state.providerDraft;
      if (!profile || !state.draft) return;
      const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
      if (!window.confirm(i18nT(`删除「${profile.model || profile.name || "这个模型"}」？`))) return;
      state.draft.profiles = state.draft.profiles.filter((item) => item.id !== profile.id);
      state.draft = state.draft.profiles.length
        ? applyProfileToSettings(state.draft, state.draft.profiles[0])
        : { ...state.draft, activeProfileId: "", baseUrl: "", model: "", apiKey: "" };
      commitSettingsDraft();
      returnToSettingsRoot({ resetScroll: true });
    },
    "delete-profile"({ event }) {
      event.preventDefault();
      if (!state.draft || state.draft.profiles.length <= 1) return;
      const current = activeProfile(state.draft);
      if (!current) return;
      const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
      if (!window.confirm(i18nT(`删除「${current.name}」？`))) return;
      state.draft.profiles = state.draft.profiles.filter((item) => item.id !== current.id);
      const next = state.draft.profiles[0];
      state.draft = applyProfileToSettings(state.draft, next);
      scheduleSettingsCommit();
      renderSettingsContent();
    },
    "detail-level"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const next = target.dataset.level || "standard";
      if (state.draft.detailLevel === next) return;
      state.draft.detailLevel = next;
      scheduleSettingsCommit();
      $$('[data-action="detail-level"]').forEach((btn) => {
        const active = btn.dataset.level === next;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    },
    "tts-engine"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const next = target.dataset.engine === "qwen" ? "qwen" : "native";
      if ((state.draft.ttsEngine === "qwen" ? "qwen" : "native") === next) return;
      state.draft.ttsEngine = next;
      scheduleSettingsCommit();
      $$('[data-action="tts-engine"]').forEach((btn) => {
        const active = btn.dataset.engine === next;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (!refreshTtsCardBody({ keepAdvancedOpen: false })) {
        renderSettingsContent();
      }
    },
    "qwen-tts-accent"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const nextAccent = target.dataset.accent || "all";
      ttsAccentFilter = nextAccent;
      if (nextAccent !== "all") {
        const currentPreset = resolveQwenPreset(state.draft);
        if (!currentPreset || currentPreset.accent !== nextAccent) {
          const firstMatch = allQwenTtsPresets(state.draft.qwenTtsCustomPresets).find((p) => p.accent === nextAccent);
          if (firstMatch) {
            state.draft.qwenTtsPreset = firstMatch.id;
            state.draft.qwenTtsModel = firstMatch.model;
            state.draft.qwenTtsVoice = firstMatch.voice;
            state.draft.qwenTtsInstruct = firstMatch.instruction;
            scheduleSettingsCommit();
          }
        }
      }
      refreshTtsCardBody();
    },
    "qwen-tts-preset"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const preset = qwenTtsPresetById(target.dataset.preset || "", state.draft.qwenTtsCustomPresets);
      if (!preset) return;
      state.draft.qwenTtsPreset = preset.id;
      state.draft.qwenTtsModel = preset.model;
      state.draft.qwenTtsVoice = preset.voice;
      state.draft.qwenTtsInstruct = preset.instruction;
      scheduleSettingsCommit();
      refreshTtsCardBody();
    },
    "qwen-tts-save-preset"({ event }) {
      event.preventDefault();
      if (!state.draft) return;
      const model = String($("#qwen-tts-model")?.value ?? state.draft.qwenTtsModel ?? DEFAULT_QWEN_TTS_MODEL).trim() || DEFAULT_QWEN_TTS_MODEL;
      const rawVoice = String($("#qwen-tts-voice")?.value ?? state.draft.qwenTtsVoice ?? DEFAULT_QWEN_TTS_VOICE).trim();
      const voice = normalizeQwenVoice(rawVoice, model);
      const instruction = String($("#qwen-tts-instruct")?.value ?? state.draft.qwenTtsInstruct ?? "").trim();
      const existing = normalizeCustomTtsPresets(state.draft.qwenTtsCustomPresets);
      let name = String($("#qwen-tts-preset-name")?.value || "").trim().slice(0, 32);
      if (!name) {
        const baseVoice = voice.replace(/_v3\.1$/i, "");
        const candidate = `我的 ${baseVoice}`;
        if (!existing.some((item) => item.name.toLowerCase() === candidate.toLowerCase())) {
          name = candidate;
        } else {
          let seq = 2;
          while (existing.some((item) => item.name.toLowerCase() === `${candidate} ${seq}`.toLowerCase())) seq += 1;
          name = `${candidate} ${seq}`;
        }
      }
      const matched = existing.find((item) => item.name.toLowerCase() === name.toLowerCase());
      const nextId = matched?.id || `custom-${Date.now().toString(36)}`;
      const entry = { id: nextId, name, model, voice, instruction };
      const nextRaw = matched
        ? existing.map((item) => (item.id === matched.id ? entry : item))
        : [entry, ...existing];
      const normalized = normalizeCustomTtsPresets(nextRaw);
      const saved = normalized.find((item) => item.id === nextId) || normalized[0];
      state.draft.qwenTtsCustomPresets = normalized;
      state.draft.qwenTtsPreset = saved?.id || "custom";
      state.draft.qwenTtsModel = model;
      state.draft.qwenTtsVoice = voice;
      state.draft.qwenTtsInstruct = instruction;
      commitSettingsDraft();
      refreshTtsCardBody({ keepAdvancedOpen: true });
      toast(matched ? `已更新语音方案「${name}」` : `已保存语音方案「${name}」`);
    },
    "qwen-tts-delete-preset"({ event, target }) {
      event.preventDefault();
      event.stopPropagation();
      if (!state.draft) return;
      const presetId = target.dataset.preset || "";
      if (!presetId) return;
      const existing = normalizeCustomTtsPresets(state.draft.qwenTtsCustomPresets);
      const removed = existing.find((item) => item.id === presetId);
      if (!removed) return;
      state.draft.qwenTtsCustomPresets = existing.filter((item) => item.id !== presetId);
      if (state.draft.qwenTtsPreset === presetId) {
        state.draft.qwenTtsPreset = "custom";
      }
      commitSettingsDraft();
      refreshTtsCardBody({ keepAdvancedOpen: true });
      toast(`已删除语音方案「${removed.name}」`);
    },
    "cache-display"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const next = target.dataset.display === "corner" ? "corner" : "borders";
      state.draft.cacheDisplay = next;
      scheduleSettingsCommit();
      $$('[data-action="cache-display"]').forEach((btn) => {
        const active = btn.dataset.display === next;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    },
    "save-settings"({ event }) {
      event.preventDefault();
      saveSettings();
    },
    "test-connection"({ event }) {
      event.preventDefault();
      void testConnection();
    },
    "sentence-level"({ event, target }) {
      event.preventDefault();
      const level = sentenceLevelOf(target.dataset.level);
      if (state.draft) state.draft.sentenceLevel = level.id;
      scheduleSettingsCommit();
      $$('[data-action="sentence-level"]').forEach((chip) => {
        const active = chip.dataset.level === level.id;
        chip.classList.toggle("active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
    },
    "gen-meta"({ event, target }) {
      event.preventDefault();
      const on = target.dataset.on === "1";
      if (state.draft) state.draft.showGenMeta = on;
      scheduleSettingsCommit();
      $$('[data-action="gen-meta"]').forEach((chip) => {
        const active = (chip.dataset.on === "1") === on;
        chip.classList.toggle("active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
    },
    "daily-notify-time"({ event, target }) {
      event.preventDefault();
      if (!state.draft) return;
      const nextTime = target.dataset.time || "08:00";
      state.draft.dailyNotifyTime = nextTime;
      const input = $("#daily-notify-time-input");
      if (input) input.value = nextTime;
      $$('[data-action="daily-notify-time"]').forEach((btn) => {
        const active = btn.dataset.time === nextTime;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      commitSettingsDraft();
    },
    "daily-notify-test"({ event }) {
      event.preventDefault();
      commitSettingsDraft();
      onDailyNotifyTest();
    },
    "reset-example-styles"({ event }) {
      event.preventDefault();
      saveExampleStyles({});
      $$("[data-example-style]").forEach((input) => {
        input.value = exampleStyleFor(input.dataset.exampleStyle);
      });
      toast("已恢复默认例句风格");
    },
    lang({ event, target }) {
      event.preventDefault();
      const rawLang = target.dataset.lang;
      const next = (rawLang === "pure-en" || rawLang === "en") ? rawLang : "zh";
      if (window.TALK_I18N?.lang === next) return;
      window.TALK_I18N?.set(next);
      if (state.draft) state.draft.lang = next;
      renderSettingsContent();
      onLangChange(next);
      onSettingsCommitted(state.settings);
      window.TALK_I18N?.apply(document.body);
      toast(
        next === "pure-en"
          ? "Pure English enabled — zero Chinese"
          : next === "en"
            ? "Interface set to English"
            : "界面已切换为中文"
      );
    },
    "color-scheme"({ event, target }) {
      event.preventDefault();
      const next = target.dataset.scheme || "system";
      const themeApi = window.TALK_THEME;
      if (!themeApi?.setColorScheme) return;
      themeApi.setColorScheme(next);
      applyContentCopy();
      refreshThemedPage();
      if (state.route?.name === "word") {
        const current = getWord(state.route);
        if (current) scheduleThemeExamples(current);
      }
      const curId = themeApi.current().id;
      const curScheme = themeApi.getColorScheme();
      const savedLight = themeApi.selectedLightTheme?.() || "paper";
      const savedDark = themeApi.selectedDarkTheme?.() || "nocturne";
      const isEn = Boolean(window.TALK_I18N?.isEnglish);
      $$('[data-action="color-scheme"]', overlayRoot).forEach((btn) => {
        const on = btn.dataset.scheme === curScheme;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      $$('[data-action="theme"]', overlayRoot).forEach((card) => {
        const active = card.dataset.theme === curId;
        const isDarkCard = card.dataset.themeMode === "dark";
        const standby = !active && (isDarkCard ? savedDark === card.dataset.theme : savedLight === card.dataset.theme);
        card.classList.toggle("is-active", active);
        card.classList.toggle("is-standby", standby);
        card.setAttribute("aria-pressed", String(active));
        const badge = $(".theme-card-state", card);
        if (badge) {
          badge.textContent = active
            ? (isEn ? "In use" : "使用中")
            : standby
              ? (isDarkCard ? (isEn ? "Night" : "深夜默认") : (isEn ? "Day" : "日间默认"))
              : "";
        }
      });
      const settingsCopy = copyFor("settings");
      const sheetTitle = $(".sheet-title", overlayRoot);
      if (sheetTitle) sheetTitle.textContent = settingsCopy.title;
      const sheetKicker = $(".sheet-head .mono", overlayRoot);
      if (sheetKicker) sheetKicker.textContent = settingsCopy.kicker;
      const tabLabelMap = Object.fromEntries(settingsCopy.tabs || []);
      $$('[data-action="settings-tab"]', overlayRoot).forEach((btn) => {
        if (tabLabelMap[btn.dataset.tab]) btn.textContent = tabLabelMap[btn.dataset.tab];
      });
      if (isEn) window.TALK_I18N.apply(overlayRoot || document.body);
      onSettingsCommitted(state.settings);
    },
    theme({ event, target }) {
      event.preventDefault();
      const nextTheme = target.dataset.theme;
      if (!nextTheme || window.TALK_THEME.current().id === nextTheme) return;
      const themeApi = window.TALK_THEME;
      themeApi.apply(nextTheme);
      applyContentCopy();
      refreshThemedPage();
      if (state.route?.name === "word") {
        const current = getWord(state.route);
        if (current) scheduleThemeExamples(current);
      }
      const curScheme = themeApi.getColorScheme ? themeApi.getColorScheme() : "system";
      const savedLight = themeApi.selectedLightTheme ? themeApi.selectedLightTheme() : "paper";
      const savedDark = themeApi.selectedDarkTheme ? themeApi.selectedDarkTheme() : "nocturne";
      const isEn = Boolean(window.TALK_I18N?.isEnglish);
      // Update scheme pills, theme cards & sheet chrome in place so scroll position never jumps.
      $$('[data-action="color-scheme"]', overlayRoot).forEach((btn) => {
        const on = btn.dataset.scheme === curScheme;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      $$('[data-action="theme"]').forEach((card) => {
        const active = card.dataset.theme === nextTheme;
        const isDarkCard = card.dataset.themeMode === "dark";
        const standby = !active && (isDarkCard ? savedDark === card.dataset.theme : savedLight === card.dataset.theme);
        card.classList.toggle("is-active", active);
        card.classList.toggle("is-standby", standby);
        card.setAttribute("aria-pressed", String(active));
        const badge = $(".theme-card-state", card);
        if (badge) {
          badge.textContent = active
            ? (isEn ? "In use" : "使用中")
            : standby
              ? (isDarkCard ? (isEn ? "Night" : "深夜默认") : (isEn ? "Day" : "日间默认"))
              : "";
        }
      });
      const settingsCopy = copyFor("settings");
      const sheetTitle = $(".sheet-title", overlayRoot);
      if (sheetTitle) sheetTitle.textContent = settingsCopy.title;
      const sheetKicker = $(".sheet-head .mono", overlayRoot);
      if (sheetKicker) sheetKicker.textContent = settingsCopy.kicker;
      const tabLabelMap = Object.fromEntries(settingsCopy.tabs || []);
      $$('[data-action="settings-tab"]', overlayRoot).forEach((btn) => {
        if (tabLabelMap[btn.dataset.tab]) btn.textContent = tabLabelMap[btn.dataset.tab];
      });
      if (isEn) window.TALK_I18N.apply(overlayRoot || document.body);
      onSettingsCommitted(state.settings);
    },
    async "export-diagnostics"() {
      const text = typeof fullDiagText === "function" ? fullDiagText() : diagText();
      const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
      const filename = `talk-perf-${stamp}.txt`;
      const kb = Math.max(1, Math.round(text.length / 1024));
      if (window.TALK_NATIVE_FILE?.isAvailable?.()) {
        const res = window.TALK_NATIVE_FILE.exportTextFile(filename, text, "text/plain", true);
        if (res && res !== "error") {
          toast(`已导出全量日志（${kb} KB · ${res}）`);
          return;
        }
      }
      try {
        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast(`已导出全量日志（${kb} KB）`);
      } catch (_) {
        toast("导出失败，请改用复制诊断");
      }
    },
    async "copy-diagnostics"() {
      const text = diagText();
      try {
        await navigator.clipboard.writeText(text);
        toast("诊断日志已复制（已脱敏）");
      } catch (_) {
        toast("复制失败，可在设置里手动查看");
      }
    },
    "clear-diagnostics"() {
      clearAllDiagnostics();
      const pre = $("#diag-preview");
      if (pre) pre.textContent = diagText().split("\n").slice(-16).join("\n");
      toast("运行日志已清空");
    },
    async "install-app"({ event, target }) {
      event.preventDefault();
      if (!state.installPrompt) {
        toast("请用浏览器菜单安装到主屏幕");
        return;
      }
      state.installPrompt.prompt();
      await state.installPrompt.userChoice.catch(() => null);
      state.installPrompt = null;
      target.hidden = true;
    },
    async "rss-add"({ event }) {
      event.preventDefault();
      if (!rssService) return;
      const urlInput = $("#rss-url-input", overlayRoot || document);
      const nameInput = $("#rss-name-input", overlayRoot || document);
      const url = String(urlInput?.value || "").trim();
      const title = String(nameInput?.value || "").trim();
      if (!url) {
        toast("请输入 RSS 订阅地址");
        urlInput?.focus();
        return;
      }
      if (urlInput) urlInput.value = "";
      if (nameInput) nameInput.value = "";
      const res = await rssService.addFeed({ url, title });
      refreshRssSettingsCard();
      if (res.ok) {
        toast(res.duplicate ? `已刷新订阅源（${res.feed?.items?.length || 0} 篇）` : `已添加订阅源 · 获取到 ${res.count || 0} 篇文章`);
      } else {
        toast(res.error || "添加失败");
      }
    },
    "rss-pin"({ event, target }) {
      event.preventDefault();
      if (!rssService) return;
      const feedId = target.dataset.feedId || "";
      if (!feedId) return;
      const pinnedId = rssService.togglePinFeed(feedId);
      refreshRssSettingsCard();
      toast(pinnedId ? "已固定到首页（有文章时自动展示）" : "已取消首页固定");
    },
    async "rss-refresh"({ event, target }) {
      event.preventDefault();
      if (!rssService) return;
      const feedId = target.dataset.feedId || "";
      if (!feedId) return;
      const res = await rssService.refreshFeed(feedId);
      refreshRssSettingsCard();
      toast(res.ok ? `已刷新 · ${res.count || 0} 篇文章` : (res.error || "刷新失败"));
    },
    async "rss-refresh-all"({ event }) {
      event.preventDefault();
      if (!rssService) return;
      toast("正在刷新全部 RSS 订阅…");
      const res = await rssService.refreshAllFeeds();
      refreshRssSettingsCard();
      toast(res.fail ? `刷新完成：${res.ok} 成功，${res.fail} 失败` : `已刷新全部 ${res.ok} 个订阅源`);
    },
    "rss-remove"({ event, target }) {
      event.preventDefault();
      if (!rssService) return;
      const feedId = target.dataset.feedId || "";
      if (!feedId) return;
      rssService.removeFeed(feedId);
      refreshRssSettingsCard();
      toast("已删除该订阅源");
    },
    "rss-save-proxy"({ event }) {
      event.preventDefault();
      if (!rssService) return;
      const input = $("#rss-proxy-input", overlayRoot || document);
      const val = String(input?.value || "").trim();
      rssService.setProxyUrl(val);
      toast(val ? "已保存 RSS 代理前缀" : "已清空 RSS 代理前缀");
    },
    "rss-toggle-autofetch"({ target }) {
      if (!rssService) return;
      const on = Boolean(target.checked);
      rssService.setAutoFetchFull(on);
      toast(on ? "已开启自动抓取网页正文" : "已关闭自动抓取，仅使用 RSS 原文/摘要");
    },
    "sync-provider"({ event, target }) {
      event.preventDefault();
      const raw = target.dataset.provider;
      const nextProvider = raw === "gdrive" ? "gdrive" : raw === "cloudrun" ? "cloudrun" : "github";
      const cfg = readCloudSyncDraft();
      if (cfg.provider === nextProvider) return;
      cfg.provider = nextProvider;
      syncMoreOpen = true;
      syncStatusMessage = "";
      if (state.draft) state.draft.cloudSync = cfg;
      state.settings.cloudSync = cfg;
      persistSettings(state.settings);
      refreshCloudSyncCard();
    },
    "sync-edit-open"({ event }) {
      event.preventDefault();
      syncEditing = true;
      syncStatusMessage = "";
      refreshCloudSyncCard();
    },
    "sync-edit-cancel"({ event }) {
      event.preventDefault();
      syncEditing = false;
      syncMoreOpen = false;
      syncStatusMessage = "";
      refreshCloudSyncCard();
    },
    async "sync-copy-redirect"({ event, target }) {
      event.preventDefault();
      const uri = target.dataset.uri || currentRedirectUri();
      try {
        await navigator.clipboard.writeText(uri);
        toast("已复制当前网址");
      } catch (_) {
        toast(uri);
      }
    },
    "sync-toggle-reader"() {
      const cfg = readCloudSyncDraft();
      persistSettings(state.settings);
      toast(cfg.includeReader ? "同步将包含精读文档" : "仅同步词册与缓存");
    },
    async "sync-bundle-export"({ event }) {
      event.preventDefault();
      if (syncBusy) return;
      const cfg = readCloudSyncDraft();
      persistSettings(state.settings);
      try {
        const local = await collectLocalSyncState(cfg.includeReader);
        const bundle = buildLocalSyncBundle({
          local,
          includeReader: cfg.includeReader,
          deviceName: cfg.deviceName
        });
        const blob = new Blob([JSON.stringify(bundle)], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `talk-sync-${new Date().toISOString().slice(0, 10)}.talksync.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        const m = bundle.meta;
        toast(`已导出合并包（${m.wordCount} 词 · ${m.cacheCount} 缓存${cfg.includeReader ? ` · ${m.readerDocCount} 篇精读` : ""}）`);
      } catch (error) {
        toast(`导出失败：${String(error?.message || error).slice(0, 100)}`);
      }
    },
    "sync-bundle-import"({ event }) {
      event.preventDefault();
      $("#sync-bundle-file", overlayRoot || document)?.click();
    },
    async "sync-gdrive-auth"({ event }) {
      event.preventDefault();
      if (syncBusy) return;
      const cfg = readCloudSyncDraft();
      persistSettings(state.settings);
      const clientId = effectiveGdriveClientId(cfg);
      if (!clientId) {
        toast("请先粘贴客户端 ID");
        $("#sync-gdrive-client-id", overlayRoot || document)?.focus();
        return;
      }
      // Inside Android/Capacitor APK, open Google OAuth in the system browser and return via
      // the hosted HTTPS bridge page -> Android intent:// -> app.wundermiku.talk://oauth-callback.
      if (isNativeApp()) {
        window.location.href = buildGdriveAuthUrl(clientId, "", { silent: Boolean(cfg.gdriveAuthorized), nativeApk: true });
        return;
      }
      syncBusy = true;
      syncStatusMessage = "正在通过 Google 授权…";
      refreshCloudSyncCard();
      try {
        // Use official GIS with prompt: '' when previously authorized for ~1s silent renewal.
        const tokenRes = await requestGdriveTokenViaGis(clientId, { silent: Boolean(cfg.gdriveAuthorized) });
        cfg.provider = "gdrive";
        cfg.gdriveAccessToken = tokenRes.accessToken;
        cfg.gdriveTokenExpiresAt = tokenRes.expiresAt;
        cfg.gdriveAuthorized = true;
        if (state.draft) state.draft.cloudSync = cfg;
        state.settings.cloudSync = cfg;
        persistSettings(state.settings);
        syncEditing = false;
        syncStatusMessage = "已连接 · Google Drive";
        onCloudSyncChanged();
        toast("Google 云同步已连接");
      } catch (gisErr) {
        // Fallback to standard browser redirect if GIS script cannot load (e.g. restricted WebView).
        const msg = String(gisErr?.message || "");
        if (/无法加载|超时|不可用/.test(msg)) {
          const authUrl = buildGdriveAuthUrl(clientId, "", { silent: Boolean(cfg.gdriveAuthorized) });
          const win = window.open(authUrl, "_blank", "noopener");
          if (!win) window.location.href = authUrl;
          else toast("已打开谷歌登录页，授权后将自动返回连接");
        } else {
          syncStatusMessage = `Google 授权未完成：${msg.slice(0, 100)}`;
          toast(syncStatusMessage);
        }
      } finally {
        syncBusy = false;
        refreshCloudSyncCard();
      }
    },
    async "sync-cloudrun-google-auth"({ event }) {
      event.preventDefault();
      if (syncBusy) return;
      const cfg = readCloudSyncDraft();
      if (!cfg.cloudRunUrl) {
        syncStatusMessage = "请先填写 Talk Cloud 服务地址（https://...）";
        refreshCloudSyncCard();
        toast(syncStatusMessage);
        return;
      }
      syncBusy = true;
      syncEditing = true;
      syncStatusMessage = "正在通过 Google 账号验证身份…";
      refreshCloudSyncCard();
      try {
        const idToken = await requestGoogleIdTokenViaGis(effectiveGdriveClientId(cfg));
        cfg.provider = "cloudrun";
        cfg.cloudRunIdToken = idToken;
        const res = await testCloudConnection(cfg);
        if (res.email) cfg.cloudRunGoogleEmail = res.email;
        if (state.draft) state.draft.cloudSync = cfg;
        state.settings.cloudSync = cfg;
        persistSettings(state.settings);
        syncEditing = false;
        syncStatusMessage = `已登录 · ${res.account}`;
        onCloudSyncChanged();
        toast("Google 账号已连接 Talk Cloud");
      } catch (err) {
        syncStatusMessage = `登录失败：${String(err?.message || err).slice(0, 120)}`;
        toast(syncStatusMessage);
      } finally {
        syncBusy = false;
        refreshCloudSyncCard();
      }
    },
    async "cloud-sync-test"({ event }) {
      event.preventDefault();
      if (syncBusy) return;
      const cfg = readCloudSyncDraft();
      persistSettings(state.settings);
      syncBusy = true;
      syncEditing = true;
      syncStatusMessage = "正在连接…";
      refreshCloudSyncCard();
      try {
        const res = await testCloudConnection(cfg);
        if (res.email && cfg.provider === "cloudrun") {
          cfg.cloudRunGoogleEmail = res.email;
          persistSettings(state.settings);
        }
        if (res.gistId && !cfg.githubGistId) {
          cfg.githubGistId = res.gistId;
          persistSettings(state.settings);
        }
        syncEditing = false;
        const meta = res.remoteMeta;
        syncStatusMessage = meta
          ? `已连接（${res.account}）· 云端 ${meta.wordCount || 0} 词 / ${meta.cacheCount || 0} 缓存`
          : `已连接（${res.account}）· 可直接推送`;
        onCloudSyncChanged();
        toast("云同步已连接");
      } catch (error) {
        syncStatusMessage = `连接失败：${String(error?.message || error).slice(0, 120)}`;
        toast(syncStatusMessage);
      } finally {
        syncBusy = false;
        refreshCloudSyncCard();
      }
    },
    async "cloud-sync-prepare"({ event, target }) {
      event.preventDefault();
      if (syncBusy) return;
      const direction = target.dataset.direction === "push" ? "push" : "pull";
      const cfg = readCloudSyncDraft();
      persistSettings(state.settings);
      syncBusy = true;
      syncStatusMessage = direction === "push" ? "正在预检云端快照与合并差异…" : "正在下载云端快照预检差异…";
      refreshCloudSyncCard();
      try {
        // Silent 1s GIS renewal (`prompt: ""`) if Google Drive token has expired.
        if (cfg.provider === "gdrive" && !isGdriveTokenFresh(cfg)) {
          const clientId = effectiveGdriveClientId(cfg);
          if (clientId) {
            if (isNativeApp()) {
              window.location.href = buildGdriveAuthUrl(clientId, "", { silent: true, nativeApk: true });
              return;
            }
            syncStatusMessage = "正在自动续期 Google 令牌…";
            refreshCloudSyncCard();
            const renewed = await requestGdriveTokenViaGis(clientId, { silent: true });
            cfg.gdriveAccessToken = renewed.accessToken;
            cfg.gdriveTokenExpiresAt = renewed.expiresAt;
            cfg.gdriveAuthorized = true;
            if (state.draft) state.draft.cloudSync = cfg;
            state.settings.cloudSync = cfg;
            persistSettings(state.settings);
            onCloudSyncChanged();
          }
        }
        const [local, pulled] = await Promise.all([
          collectLocalSyncState(cfg.includeReader),
          pullCloudSnapshot(cfg)
        ]);
        if (pulled?.gistId && !cfg.githubGistId) {
          cfg.githubGistId = pulled.gistId;
          persistSettings(state.settings);
        }
        if (direction === "pull" && !pulled?.snapshot) {
          syncStatusMessage = "云端尚无快照，请先在已有数据的设备上执行「推到云端」";
          toast(syncStatusMessage);
          return;
        }
        const plan = computeSyncPlan({
          direction,
          mode: "merge",
          local,
          remote: pulled?.snapshot || null,
          includeReader: cfg.includeReader,
          deviceName: cfg.deviceName
        });
        syncPending = {
          provider: cfg.provider,
          direction,
          mode: "merge",
          includeReader: cfg.includeReader,
          deviceName: cfg.deviceName,
          local,
          remote: pulled?.snapshot || null,
          plan,
          confirmedDanger: false,
          busy: false
        };
        renderSyncConfirmSheet();
      } catch (error) {
        syncStatusMessage = `预检失败：${String(error?.message || error).slice(0, 120)}`;
        toast(syncStatusMessage);
      } finally {
        syncBusy = false;
        if (!syncPending) refreshCloudSyncCard();
      }
    },
    "cloud-sync-mode"({ event, target }) {
      event.preventDefault();
      if (!syncPending || syncPending.busy) return;
      const nextMode = target.dataset.mode === "overwrite" ? "overwrite" : "merge";
      if (syncPending.mode === nextMode) return;
      syncPending.mode = nextMode;
      syncPending.confirmedDanger = false;
      syncPending.plan = computeSyncPlan({
        direction: syncPending.direction,
        mode: nextMode,
        local: syncPending.local,
        remote: syncPending.remote,
        includeReader: syncPending.includeReader,
        deviceName: syncPending.deviceName
      });
      renderSyncConfirmSheet();
    },
    "cloud-sync-ack"({ target }) {
      if (!syncPending) return;
      syncPending.confirmedDanger = Boolean(target.checked);
      const commitBtn = $('[data-action="cloud-sync-commit"]', overlayRoot || document);
      if (commitBtn) {
        const needsDangerAck = syncPending.mode === "overwrite" && syncPending.plan.summary.isDestructive;
        commitBtn.disabled = syncPending.busy || (needsDangerAck && !syncPending.confirmedDanger);
      }
    },
    "cloud-sync-cancel"({ event }) {
      event.preventDefault();
      if (syncPending?.busy) return;
      clearSyncPending();
      renderSettingsContent();
    },
    async "cloud-sync-commit"({ event }) {
      event.preventDefault();
      if (!syncPending || syncPending.busy) return;
      const plan = syncPending.plan;
      const needsDangerAck = plan.mode === "overwrite" && plan.summary.isDestructive;
      if (needsDangerAck && !syncPending.confirmedDanger) {
        toast("请先勾选强制覆盖风险确认");
        return;
      }
      syncPending.busy = true;
      renderSyncConfirmSheet();
      const cfg = normalizeCloudSyncConfig(state.draft?.cloudSync || state.settings?.cloudSync);
      try {
        if (plan.direction === "push") {
          const res = await pushCloudSnapshot(cfg, plan.nextSnapshot);
          if (res?.gistId) cfg.githubGistId = res.gistId;
          // In merge mode, also hydrate local side with any remote caches/words pulled during merge!
          if (plan.mode === "merge" && syncPending.remote) {
            if (window.TALK_WORDBOOKS?.replaceStore) {
              window.TALK_WORDBOOKS.replaceStore(plan.nextSnapshot.wordbooks);
              syncSavedFromWordbooks();
            }
            await applySyncedRecords(plan.nextSnapshot.wordCache, { mode: "merge" });
            if (Array.isArray(plan.nextSnapshot.sentenceCache)) {
              await applySyncedSentenceRecords(plan.nextSnapshot.sentenceCache, { mode: "merge" });
            }
            if (plan.includeReader && window.TALK_READER?.importSyncData) {
              await window.TALK_READER.importSyncData(plan.nextSnapshot.reader, { mode: "merge" });
            }
          }
          cfg.lastSyncAt = Date.now();
          const sentMeta = plan.nextSnapshot.meta.sentenceCacheCount || 0;
          cfg.lastSyncSummary = `推送 ${plan.nextSnapshot.meta.wordCount} 词 / ${plan.nextSnapshot.meta.cacheCount + sentMeta} 缓存`;
          syncStatusMessage = `已推送到云端（${cfg.lastSyncSummary}）`;
          toast("已推送到云端");
        } else {
          if (plan.mode === "overwrite") saveLocalPreOverwriteBackup(syncPending.local);
          if (window.TALK_WORDBOOKS?.replaceStore) {
            window.TALK_WORDBOOKS.replaceStore(plan.nextSnapshot.wordbooks);
            syncSavedFromWordbooks();
          }
          await applySyncedRecords(plan.nextSnapshot.wordCache, { mode: plan.mode });
          if (Array.isArray(plan.nextSnapshot.sentenceCache)) {
            await applySyncedSentenceRecords(plan.nextSnapshot.sentenceCache, { mode: plan.mode });
          }
          if (plan.includeReader && window.TALK_READER?.importSyncData) {
            await window.TALK_READER.importSyncData(plan.nextSnapshot.reader, { mode: plan.mode });
          }
          const wc = plan.summary.wordCache;
          cfg.lastSyncAt = Date.now();
          cfg.lastSyncSummary = `下载 ${plan.nextSnapshot.meta.wordCount} 词 / 补齐 ${wc.hydratedLocalTerms} 缓存`;
          syncStatusMessage = `已下载到本地（${cfg.lastSyncSummary}）`;
          toast("已从云端同步到本地");
        }
        if (state.draft) state.draft.cloudSync = cfg;
        state.settings.cloudSync = cfg;
        persistSettings(state.settings);
        onCloudSyncChanged();
        clearSyncPending();
        renderSettingsContent();
      } catch (error) {
        if (syncPending) syncPending.busy = false;
        syncStatusMessage = `同步失败：${String(error?.message || error).slice(0, 120)}`;
        toast(syncStatusMessage);
        renderSyncConfirmSheet();
      }
    },
    "vault-toggle"({ event }) {
      event.preventDefault();
      vaultOpen = !vaultOpen;
      const card = $("#cloud-vault-card", overlayRoot || document);
      if (card) card.open = vaultOpen;
      if (vaultOpen && !vaultLoaded && !vaultBusy && isVaultConnected()) {
        void loadVaultProfiles({ silent: true });
      }
    },
    "vault-refresh"({ event }) {
      event.preventDefault();
      if (vaultBusy) return;
      void loadVaultProfiles();
    },
    "vault-go-login"({ event }) {
      event.preventDefault();
      state.settingsTab = "data";
      renderSettingsContent();
      const syncCard = $("#cloud-sync-card", overlayRoot || document);
      syncCard?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    },
    async "vault-upload-current"({ event }) {
      event.preventDefault();
      if (vaultBusy || !state.draft) return;
      const syncCfg = currentSyncCfg(state.draft);
      if (!isVaultConnected(syncCfg)) {
        toast("请先在「数据 → 云同步」登录 Talk Cloud");
        return;
      }
      const current = activeProfile(state.draft);
      const apiKey = String(current?.apiKey || "").trim();
      const model = String(current?.model || "").trim();
      if (!current || !apiKey || !model) {
        toast("当前模型缺少密钥或模型名");
        return;
      }
      const existing = vaultProfiles.find((vp) => vp.model === model && vp.provider === mapVaultProvider(current) && vp.baseUrl === String(current.baseUrl || "").trim());
      vaultBusy = true;
      vaultError = "";
      refreshVaultCard();
      try {
        const saved = await cloudRunSaveVaultProfile(syncCfg, {
          ...(existing?.id ? { id: existing.id } : {}),
          name: String(current.name || model).trim().slice(0, 80) || "Model",
          provider: mapVaultProvider(current),
          baseUrl: String(current.baseUrl || "").trim().slice(0, 300),
          model: model.slice(0, 160),
          apiKey: apiKey.slice(0, 512),
          enableThinking: Boolean(current.enableThinking),
          thinkingBudget: Math.max(0, Math.min(32768, Math.round(Number(current.thinkingBudget) || 0)))
        });
        vaultProfiles = [saved, ...vaultProfiles.filter((item) => item.id !== saved.id)];
        vaultLoaded = true;
        toast(`已加密托管到云端 · 点「选用」即可启用`);
      } catch (error) {
        vaultError = String(error?.message || error).slice(0, 100);
        toast(`托管失败：${vaultError}`);
      } finally {
        vaultBusy = false;
        refreshVaultCard();
      }
    },
    "vault-use"({ event, target }) {
      event.preventDefault();
      if (vaultBusy || !state.draft) return;
      const id = String(target.dataset.vaultId || "").trim();
      if (!id) return;
      const syncCfg = currentSyncCfg(state.draft);
      const nextId = syncCfg.cloudRunVaultProfileId === id ? "" : id;
      const nextSync = normalizeCloudSyncConfig({ ...syncCfg, cloudRunVaultProfileId: nextId });
      state.draft.cloudSync = nextSync;
      state.settings.cloudSync = nextSync;
      persistSettings(state.settings);
      refreshVaultCard();
      toast(nextId ? "已切换到云端密钥库代理" : "已停用云端密钥库代理");
    },
    async "vault-delete"({ event, target }) {
      event.preventDefault();
      if (vaultBusy || !state.draft) return;
      const id = String(target.dataset.vaultId || "").trim();
      if (!id) return;
      const hit = vaultProfiles.find((item) => item.id === id);
      const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
      if (!window.confirm(i18nT(`删除云端密钥「${hit?.model || hit?.name || id}」？`))) return;
      const syncCfg = currentSyncCfg(state.draft);
      vaultBusy = true;
      vaultError = "";
      refreshVaultCard();
      try {
        await cloudRunDeleteVaultProfile(syncCfg, id);
        vaultProfiles = vaultProfiles.filter((item) => item.id !== id);
        if (syncCfg.cloudRunVaultProfileId === id) {
          const nextSync = normalizeCloudSyncConfig({ ...syncCfg, cloudRunVaultProfileId: "" });
          state.draft.cloudSync = nextSync;
          state.settings.cloudSync = nextSync;
          persistSettings(state.settings);
        }
        toast("已删除云端密钥");
      } catch (error) {
        vaultError = String(error?.message || error).slice(0, 100);
        toast(`删除失败：${vaultError}`);
      } finally {
        vaultBusy = false;
        refreshVaultCard();
      }
    },
    async "sync-cloudrun-logout"({ event }) {
      event.preventDefault();
      if (syncBusy) return;
      const cfg = readCloudSyncDraft();
      syncBusy = true;
      refreshCloudSyncCard();
      try {
        await cloudRunLogout(cfg);
      } catch (_) {
        // Always clear local session even if server logout fails offline.
      } finally {
        cfg.cloudRunSessionToken = "";
        cfg.cloudRunSessionExpiresAt = 0;
        cfg.cloudRunIdToken = "";
        cfg.cloudRunGoogleEmail = "";
        cfg.cloudRunVaultProfileId = "";
        if (state.draft) state.draft.cloudSync = cfg;
        state.settings.cloudSync = cfg;
        persistSettings(state.settings);
        vaultProfiles = [];
        vaultLoaded = false;
        vaultError = "";
        syncBusy = false;
        syncEditing = false;
        syncStatusMessage = "已退出 Talk Cloud 登录";
        onCloudSyncChanged();
        refreshCloudSyncCard();
        toast(syncStatusMessage);
      }
    }
  };

  return {
    openSettingsSheet,
    renderSettingsContent,
    handleSyncBundleFile,
    clearSyncPending,
    refreshRssSettingsCard,
    refreshCloudSyncCard: () => {
      syncEditing = false;
      syncBusy = false;
      syncStatusMessage = "已连接 · Google Drive";
      refreshCloudSyncCard();
    },
    scheduleSettingsCommit,
    commitSettingsDraft,
    flushSettingsDraft,
    saveSettings,
    testConnection,
    actions
  };
}
