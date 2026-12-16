/* ============================================================
   talk. — Speech synthesis (System native + Qwen TTS) & audio cache
   ============================================================ */

import { $, $$, detectSourceLanguage, secureRemoteUrl } from "../core/utils.js";

const SILENT_AUDIO = "data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const AUDIO_DB_NAME = "talk.audio.v1";
const AUDIO_DB_STORE = "audio";
const AUDIO_CACHE_VERSION = "v4";

export const DEFAULT_QWEN_TTS_MODEL = "qwen-audio-3.1-tts-flash";
export const DEFAULT_QWEN_TTS_VOICE = "Cindy_v3.1";
export const DEFAULT_QWEN_TTS_PRESET = "cindy-companion";

const KNOWN_V31_VOICES = {
  cindy: "Cindy_v3.1",
  abby: "Abby_v3.1",
  annie: "Annie_v3.1",
  ava: "Ava_v3.1",
  beth: "Beth_v3.1",
  betty: "Betty_v3.1",
  cally: "Cally_v3.1",
  donna: "Donna_v3.1",
  andy: "Andy_v3.1",
  brian: "Brian_v3.1",
  david: "David_v3.1",
  emily: "Emily_v3.1",
  luna: "Luna_v3.1",
  eric: "Eric_v3.1",
  luca: "Luca_v3.1",
  longanhuan: "longanhuan_v3.1",
  longanlingxin: "longanlingxin_v3.1"
};

const BRITISH_VOICE_RE = /^(Emily|Luna|Eric|Luca)(_v3\.1)?$/i;
const AMERICAN_VOICE_RE = /^(Cindy|Abby|Annie|Ava|Beth|Betty|Cally|Donna|Andy|Brian|David)(_v3\.1)?$/i;

export const QWEN_TTS_ACCENTS = [
  { id: "all", label: "全部场景" },
  { id: "us", label: "美式发音" },
  { id: "uk", label: "英式发音" },
  { id: "bilingual", label: "中英双语" }
];

// Complete, zero-guesswork scene bundles (model + voice + tone instruction).
// Every preset pairs clear articulation with its scene mood; short words and
// chunks additionally receive a strict pronunciation accuracy guard at runtime.
export const QWEN_TTS_PRESETS = [
  {
    id: "cindy-companion",
    name: "Cindy · 亲切陪学",
    accent: "us",
    badge: "默认 · 美音",
    summary: "美式女声 · 温和清亮，查词与日常例句首选",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Cindy_v3.1",
    instruction: "Speak as a warm, approachable American English study partner with crisp, accurate pronunciation, steady natural pacing, and clear articulation."
  },
  {
    id: "cindy-flashcard",
    name: "Cindy · 刷词跟读",
    accent: "us",
    badge: "刷词 · 美音",
    summary: "美式女声 · 咬字干脆利落，适合词册速刷",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Cindy_v3.1",
    instruction: "Speak in bright, crisp American English with clean syllable separation, well-defined consonant endings, and clear phrasing ideal for vocabulary shadowing."
  },
  {
    id: "abby-chat",
    name: "Abby · 日常美语",
    accent: "us",
    badge: "口语 · 美音",
    summary: "美式女声 · 自然松弛，适合习语与日常对话",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Abby_v3.1",
    instruction: "Speak in relaxed, friendly everyday American English with natural conversational warmth while keeping every word clearly and accurately pronounced."
  },
  {
    id: "brian-workplace",
    name: "Brian · 商务沟通",
    accent: "us",
    badge: "职场 · 美音",
    summary: "美式男声 · 沉稳得体，适合邮件与会议表达",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Brian_v3.1",
    instruction: "Speak in a confident, polished American professional voice, calm and trustworthy, with balanced pacing and crisp articulation for workplace communication."
  },
  {
    id: "david-lecture",
    name: "David · 公开课讲解",
    accent: "us",
    badge: "讲解 · 美音",
    summary: "美式男声 · 条理分明，适合长难句与科普",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "David_v3.1",
    instruction: "Speak like a clear, engaging American university lecturer with thoughtful emphasis, steady rhythm, and accurate standard pronunciation."
  },
  {
    id: "donna-story",
    name: "Donna · 舒缓夜读",
    accent: "us",
    badge: "故事 · 美音",
    summary: "美式女声 · 柔和沉静，语速略缓适合文学细读",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Donna_v3.1",
    instruction: "Speak in a gentle, soothing American storytelling tone at a slightly slower, unhurried pace while maintaining clean, accurate pronunciation on every word."
  },
  {
    id: "emily-reader",
    name: "Emily · 英伦精读",
    accent: "uk",
    badge: "精读 · 英音",
    summary: "英式女声 · 从容典雅，贴合外刊长文与书评",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Emily_v3.1",
    instruction: "Speak in poised, articulate British English (Received Pronunciation) with unhurried literary cadence and precise diction suited for close reading."
  },
  {
    id: "eric-news",
    name: "Eric · 新闻播报",
    accent: "uk",
    badge: "新闻 · 英音",
    summary: "英式男声 · 干练客观，贴近 BBC / 经济学人",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Eric_v3.1",
    instruction: "Deliver in a composed, authoritative British newsreader voice with crisp consonants, even rhythm, and accurate standard Received Pronunciation."
  },
  {
    id: "luna-essay",
    name: "Luna · 伦敦随笔",
    accent: "uk",
    badge: "随笔 · 英音",
    summary: "英式女声 · 轻盈知性，适合散文与书信句子",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Luna_v3.1",
    instruction: "Speak in warm, expressive British English with refined clarity, gentle cadence, and accurate Received Pronunciation."
  },
  {
    id: "luca-debate",
    name: "Luca · 学院思辨",
    accent: "uk",
    badge: "思辨 · 英音",
    summary: "英式男声 · 清朗克制，适合观点阐述与长句",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "Luca_v3.1",
    instruction: "Speak in a crisp, thoughtful British academic voice with clear clause phrasing, measured pacing, and accurate Received Pronunciation."
  },
  {
    id: "longanhuan-bilingual",
    name: "龙安欢 · 中英双语",
    accent: "bilingual",
    badge: "双语 · 通用",
    summary: "双语混排自然切换，兼顾中文释义与英文发音",
    model: DEFAULT_QWEN_TTS_MODEL,
    voice: "longanhuan_v3.1",
    instruction: "Speak clearly and naturally across bilingual Chinese-English text, keeping accurate standard English pronunciation on every English word and phrase."
  }
];

export const DEFAULT_QWEN_TTS_INSTRUCT = QWEN_TTS_PRESETS[0].instruction;

export function inferQwenVoiceAccent(voice = DEFAULT_QWEN_TTS_VOICE) {
  const clean = String(voice || "").trim();
  if (BRITISH_VOICE_RE.test(clean)) return "uk";
  if (AMERICAN_VOICE_RE.test(clean)) return "us";
  if (/^longan/i.test(clean)) return "bilingual";
  return "custom";
}

export function normalizeCustomTtsPresets(raw) {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set();
  const list = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim().slice(0, 32);
    const model = String(item.model || DEFAULT_QWEN_TTS_MODEL).trim() || DEFAULT_QWEN_TTS_MODEL;
    const voice = normalizeQwenVoice(item.voice, model);
    const instruction = String(item.instruction || "").trim().slice(0, 400);
    if (!name) continue;
    let id = String(item.id || "").trim();
    if (!id || seenIds.has(id) || QWEN_TTS_PRESETS.some((p) => p.id === id)) {
      id = `custom-${hashText(`${name}|${model}|${voice}|${list.length}`)}`;
    }
    seenIds.add(id);
    const accent = inferQwenVoiceAccent(voice);
    const accentTag = accent === "uk" ? "英音" : accent === "us" ? "美音" : accent === "bilingual" ? "双语" : "自定义";
    const badge = `我的 · ${accentTag}`;
    const summary = String(item.summary || "").trim()
      || `${voice}${instruction ? ` · ${instruction.slice(0, 38)}${instruction.length > 38 ? "…" : ""}` : ""}`;
    list.push({
      id,
      name,
      accent,
      badge,
      summary,
      model,
      voice,
      instruction,
      custom: true
    });
    if (list.length >= 24) break;
  }
  return list;
}

export function allQwenTtsPresets(customPresets = []) {
  return [...normalizeCustomTtsPresets(customPresets), ...QWEN_TTS_PRESETS];
}

export function qwenTtsPresetById(id, customPresets = []) {
  if (!id) return null;
  return allQwenTtsPresets(customPresets).find((preset) => preset.id === id) || null;
}

export function normalizeQwenVoice(voice, model = DEFAULT_QWEN_TTS_MODEL) {
  const raw = String(voice || "").trim();
  const isQwen3 = /^qwen3-tts/i.test(String(model || ""));
  if (isQwen3) {
    if (!raw || /_v3\.1$/i.test(raw)) return "Cherry";
    return raw;
  }
  if (!raw) return DEFAULT_QWEN_TTS_VOICE;
  const bare = raw.replace(/_v3\.1$/i, "").toLowerCase();
  return KNOWN_V31_VOICES[bare] || raw;
}

export function classifySpeechScope(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "empty";
  if (detectSourceLanguage(clean) === "zh") return "zh";
  const stripped = clean.replace(/^["'“”‘’「」(\[]+|["'“”‘’「」)\]]+$/g, "").trim();
  const words = stripped.split(/\s+/).filter(Boolean);
  const hasInternalBoundary = /[.!?]\s+[A-Za-z0-9"“'(]/.test(stripped);
  const endsWithSentenceMark = /[.!?]$/.test(stripped);
  if (words.length <= 1 && !hasInternalBoundary) return "word";
  if (words.length <= 5 && !endsWithSentenceMark && !hasInternalBoundary) return "chunk";
  return "sentence";
}

export function voiceAccentLabel(voice = DEFAULT_QWEN_TTS_VOICE) {
  const clean = String(voice || "").trim();
  if (BRITISH_VOICE_RE.test(clean)) return "British English (Received Pronunciation)";
  if (AMERICAN_VOICE_RE.test(clean)) return "American English";
  return "standard English";
}

export function supportsQwenInstruction(model = DEFAULT_QWEN_TTS_MODEL) {
  const m = String(model || "").trim();
  if (/^qwen3-tts/i.test(m)) return /instruct/i.test(m);
  return true;
}

export function buildQwenTtsInstruction({
  instruction = "",
  text = "",
  voice = DEFAULT_QWEN_TTS_VOICE,
  model = DEFAULT_QWEN_TTS_MODEL
} = {}) {
  if (!supportsQwenInstruction(model)) return "";
  const base = String(instruction || "").trim();
  // Legacy qwen-audio-3.1-tts-plus without an explicit instruction stays uninstructed
  // so switching back to pre-existing configs hits prior cached audio directly.
  if (!base && /^qwen-audio-3\.1-tts-plus$/i.test(String(model || "").trim())) return "";
  const scope = classifySpeechScope(text);
  if (scope === "word" || scope === "chunk") {
    const accent = voiceAccentLabel(voice);
    const kindLabel = scope === "word" ? "isolated English word" : "short English phrase";
    const accuracyRule = `For this ${kindLabel}, pronounce every syllable, primary stress, and consonant ending with dictionary-grade accuracy in ${accent} at a clear, unhurried pace; never slur, whisper, rush, or add extra sounds.`;
    return base ? `${base.replace(/[。.!！]+$/, "")}. ${accuracyRule}` : accuracyRule;
  }
  return base;
}

export function qwenAudioCacheKey({
  model = DEFAULT_QWEN_TTS_MODEL,
  voice = DEFAULT_QWEN_TTS_VOICE,
  instruction = "",
  text = ""
} = {}) {
  const m = String(model || DEFAULT_QWEN_TTS_MODEL).trim();
  const v = normalizeQwenVoice(voice, m);
  const instr = String(instruction || "").trim();
  return instr
    ? `qwen|${m}|${v}|${hashText(instr)}|${text}|${AUDIO_CACHE_VERSION}`
    : `qwen|${m}|${v}|${text}|${AUDIO_CACHE_VERSION}`;
}

const REGEN_V31_POOLS = {
  us: ["Cindy_v3.1", "David_v3.1", "Brian_v3.1", "Abby_v3.1", "Donna_v3.1"],
  uk: ["Emily_v3.1", "Eric_v3.1", "Luna_v3.1", "Luca_v3.1"],
  bilingual: ["longanhuan_v3.1", "Cindy_v3.1", "longanlingxin_v3.1", "David_v3.1"],
  custom: ["Cindy_v3.1", "David_v3.1", "Emily_v3.1", "Brian_v3.1"]
};
const REGEN_QWEN3_VOICES = ["Cherry", "Ethan", "Serena", "Jennifer", "Ryan"];

/**
 * Builds an ordered list of alternate (model, voice) candidates for audio
 * regeneration so retrying a mispronounced word or sentence switches away from
 * the exact model/voice combination that sounded off.
 */
export function buildRegenerateTtsCandidates({
  model = DEFAULT_QWEN_TTS_MODEL,
  voice = DEFAULT_QWEN_TTS_VOICE,
  instruction = ""
} = {}) {
  const primaryModel = String(model || DEFAULT_QWEN_TTS_MODEL).trim() || DEFAULT_QWEN_TTS_MODEL;
  const primaryVoice = normalizeQwenVoice(voice, primaryModel);
  const accent = inferQwenVoiceAccent(primaryVoice);
  const v31Pool = REGEN_V31_POOLS[accent] || REGEN_V31_POOLS.us;
  const altV31 = v31Pool.filter((v) => v.toLowerCase() !== primaryVoice.toLowerCase());
  const v31First = altV31[0] || "David_v3.1";
  const v31Second = altV31[1] || v31First;
  const altQ3 = REGEN_QWEN3_VOICES.filter((v) => v.toLowerCase() !== primaryVoice.toLowerCase());
  const q3First = altQ3[0] || "Cherry";
  const q3Second = altQ3[1] || "Ethan";
  const baseInstr = String(instruction || "").trim();

  const rawList = [];
  if (/^qwen-audio-3\.1-tts-flash$/i.test(primaryModel)) {
    rawList.push(
      { model: "qwen-audio-3.1-tts-plus", voice: v31First, instruction: baseInstr },
      { model: "qwen3-tts-instruct-flash", voice: q3First, instruction: baseInstr },
      { model: primaryModel, voice: v31Second, instruction: baseInstr },
      { model: "qwen3-tts-flash", voice: q3Second, instruction: "" },
      { model: "qwen-audio-3.1-tts-plus", voice: primaryVoice, instruction: baseInstr }
    );
  } else if (/^qwen-audio-3\.1-tts-plus$/i.test(primaryModel)) {
    rawList.push(
      { model: "qwen3-tts-instruct-flash", voice: q3First, instruction: baseInstr },
      { model: "qwen-audio-3.1-tts-flash", voice: v31First, instruction: baseInstr },
      { model: primaryModel, voice: v31First, instruction: baseInstr },
      { model: "qwen3-tts-flash", voice: q3Second, instruction: "" }
    );
  } else if (/^qwen3-tts/i.test(primaryModel)) {
    const v31Lead = accent === "uk" ? "Emily_v3.1" : "Cindy_v3.1";
    const v31Alt = accent === "uk" ? "Eric_v3.1" : "David_v3.1";
    const siblingQ3 = /instruct/i.test(primaryModel) ? "qwen3-tts-flash" : "qwen3-tts-instruct-flash";
    rawList.push(
      { model: "qwen-audio-3.1-tts-plus", voice: v31Lead, instruction: baseInstr },
      { model: "qwen-audio-3.1-tts-flash", voice: v31Alt, instruction: baseInstr },
      { model: primaryModel, voice: q3First, instruction: baseInstr },
      { model: siblingQ3, voice: q3Second, instruction: /instruct/i.test(siblingQ3) ? baseInstr : "" }
    );
  } else {
    rawList.push(
      { model: "qwen-audio-3.1-tts-plus", voice: v31First, instruction: baseInstr },
      { model: "qwen-audio-3.1-tts-flash", voice: v31First, instruction: baseInstr },
      { model: "qwen3-tts-instruct-flash", voice: q3First, instruction: baseInstr },
      { model: primaryModel, voice: v31Second, instruction: baseInstr }
    );
  }

  const primarySig = `${primaryModel.toLowerCase()}|${primaryVoice.toLowerCase()}`;
  const seen = new Set([primarySig]);
  const out = [];
  for (const item of rawList) {
    const m = String(item.model || "").trim();
    const v = normalizeQwenVoice(item.voice, m);
    const sig = `${m.toLowerCase()}|${v.toLowerCase()}`;
    if (!m || !v || seen.has(sig)) continue;
    seen.add(sig);
    out.push({ model: m, voice: v, instruction: String(item.instruction || "").trim() });
  }
  return out;
}

function hashText(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function isQwenProfile(profile = {}) {
  return profile.id === "qwen" || /qianwenaiapi|dashscope|qwencloudapi/i.test(profile.baseUrl || "");
}

export function qwenTtsProfile(cfg) {
  const profiles = (cfg?.profiles || []).filter((profile) => profile.apiKey && isQwenProfile(profile));
  if (!profiles.length) return null;
  return profiles.find((profile) => profile.id === cfg.activeProfileId)
    || profiles.find((profile) => profile.id === "qwen")
    || profiles[0];
}

export function qwenTtsEndpoint(profile, model = "") {
  const base = String(profile?.baseUrl || "").trim();
  if (!base) return "";
  try {
    const origin = secureRemoteUrl(new URL(base).origin);
    // Qwen3-TTS uses the multimodal generation route; Qwen-Audio-TTS uses
    // the dedicated non-realtime speech route.
    const path = /^qwen3-tts/i.test(String(model || ""))
      ? "/api/v1/services/aigc/multimodal-generation/generation"
      : "/api/v1/services/audio/tts/SpeechSynthesizer";
    return `${origin}${path}`;
  } catch (_) {
    return "";
  }
}

export function createTtsController({ state, usableApiKey, toast }) {
  let currentAudio = null;
  let ttsAudio = null;
  let lastTtsError = "";
  let speakSeq = 0;
  let activeFetchController = null;

  function primeAudio() {
    if (!ttsAudio) {
      ttsAudio = new Audio();
      ttsAudio.preload = "auto";
    }
    if (!ttsAudio.dataset.primed) {
      ttsAudio.dataset.primed = "1";
      ttsAudio.src = SILENT_AUDIO;
      const attempt = ttsAudio.play();
      if (attempt) attempt.catch(() => { /* The first click may be silent. */ });
    }
  }

  function stopSpeech() {
    speakSeq += 1;
    if (activeFetchController) {
      try { activeFetchController.abort(); } catch (_) { /* no-op */ }
      activeFetchController = null;
    }
    if (currentAudio) {
      const audio = currentAudio;
      currentAudio = null;
      try { audio.pause(); } catch (_) { /* no-op */ }
      if (audio.dataset.url) URL.revokeObjectURL(audio.dataset.url);
    }
    const hasNativeTts = Boolean(window.TALK_NATIVE_TTS?.isAvailable?.());
    if (!hasNativeTts && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
    }
    try { window.TALK_NATIVE_TTS?.stop?.(); } catch (_) { /* ignore */ }
    $$(".is-speaking, .speak-btn.is-loading, .example-speak.is-loading, [data-action='speak'].is-loading, [data-action='test-tts'].is-loading").forEach((item) => {
      item.classList.remove("is-speaking", "is-loading");
      item.removeAttribute("aria-busy");
    });
  }

  function setTtsLoading(button, loading) {
    if (!button) return;
    button.classList.toggle("is-loading", loading);
    if (loading) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  function preferredSystemLang(text, cfg = state.settings) {
    if (detectSourceLanguage(text) === "zh") return "zh-CN";
    const accent = inferQwenVoiceAccent(cfg?.qwenTtsVoice || "");
    if (accent === "uk") return "en-GB";
    return "en-US";
  }

  function pickSystemVoice(lang = "en-US") {
    if (!("speechSynthesis" in window)) return null;
    const all = window.speechSynthesis.getVoices() || [];
    if (lang.startsWith("zh")) {
      const zhVoices = all.filter((voice) => /^zh([-_]|$)/i.test(voice.lang) || /Chinese|Mandarin|中文|普通话/i.test(voice.name));
      return zhVoices.find((v) => /zh[-_]CN/i.test(v.lang)) || zhVoices[0] || null;
    }
    const voices = all.filter((voice) => /^en([-_]|$)/i.test(voice.lang) || /English/i.test(voice.name));
    const patterns = lang === "en-GB"
      ? [
          /Microsoft.*(Sonia|Libby|Ryan).*(Natural|Online)/i,
          /Google UK English/i,
          /Daniel|Serena|Martha/i,
          /en[-_]GB/i,
          /en[-_]US/i
        ]
      : [
          /Microsoft.*(Aria|Jenny|Guy|Sonia|Ryan).*(Natural|Online)/i,
          /Microsoft.*(Aria|Jenny|Guy|Sonia|Ryan)/i,
          /Google US English/i,
          /Samantha/i,
          /Ava/i,
          /Microsoft.*English/i,
          /en[-_]US/i
        ];
    for (const pattern of patterns) {
      const found = voices.find((voice) => pattern.test(voice.name) || pattern.test(voice.lang));
      if (found) return found;
    }
    return voices[0] || null;
  }

  function speakSystem(text, button, cfg = state.settings, { silent = false } = {}) {
    const lang = preferredSystemLang(text, cfg);
    const nativeTts = typeof window !== "undefined" ? window.TALK_NATIVE_TTS : null;
    if (nativeTts?.isAvailable?.()) {
      if (button) button.classList.add("is-speaking");
      const res = nativeTts.speak(text, {
        lang,
        rate: 0.94,
        onStart: () => { if (button) button.classList.add("is-speaking"); },
        onEnd: () => { if (button) button.classList.remove("is-speaking"); },
        onError: () => {
          if (button) button.classList.remove("is-speaking");
          if (!silent) toast("设备未就绪系统语音引擎，可在系统设置检查文字转语音或切换 Qwen 语音。");
        }
      });
      if (res === "ok" || res === "queued") return "system-native";
      if (button) button.classList.remove("is-speaking");
    }
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance !== "function") {
      if (!silent) toast("当前环境不支持系统语音，请切换 Qwen 语音。");
      return "system-unavailable";
    }
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    } catch (_) { /* ignore */ }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.92;
    utterance.pitch = 1;
    const voice = pickSystemVoice(lang);
    if (voice) utterance.voice = voice;
    if (button) {
      button.classList.add("is-speaking");
      utterance.onend = () => button.classList.remove("is-speaking");
      utterance.onerror = () => button.classList.remove("is-speaking");
    }
    window.speechSynthesis.speak(utterance);
    return "system";
  }

  async function playAudioBlob(blob, button) {
    if (!blob.size) throw new Error("语音接口返回了空音频。");
    const url = URL.createObjectURL(blob);
    const audio = ttsAudio || new Audio();
    ttsAudio = audio;
    try { audio.pause(); } catch (_) { /* no-op */ }
    if (audio.dataset.url) URL.revokeObjectURL(audio.dataset.url);
    audio.src = url;
    audio.dataset.url = url;
    currentAudio = audio;
    if (button) button.classList.add("is-speaking");
    const cleanup = () => {
      if (button) button.classList.remove("is-speaking");
      if (currentAudio === audio) currentAudio = null;
      URL.revokeObjectURL(url);
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    try {
      await audio.play();
    } catch (error) {
      cleanup();
      throw error;
    }
  }

  async function playAudioUrl(url, button) {
    if (!url) throw new Error("语音接口没有返回音频地址。");
    url = secureRemoteUrl(url);
    const audio = ttsAudio || new Audio();
    ttsAudio = audio;
    try { audio.pause(); } catch (_) { /* no-op */ }
    if (audio.dataset.url) {
      URL.revokeObjectURL(audio.dataset.url);
      delete audio.dataset.url;
    }
    audio.src = url;
    currentAudio = audio;
    if (button) button.classList.add("is-speaking");
    const cleanup = () => {
      if (button) button.classList.remove("is-speaking");
      if (currentAudio === audio) currentAudio = null;
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    try {
      await audio.play();
    } catch (error) {
      cleanup();
      throw error;
    }
    return "qwen-url";
  }

  function base64ToBlob(data, type = "audio/mpeg") {
    const raw = String(data || "").includes(",") ? String(data).split(",").pop() : String(data || "");
    const binary = atob(raw);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }

  let audioDbPromise = null;
  let audioStatsCache = null;

  function openAudioDb() {
    if (audioDbPromise) return audioDbPromise;
    audioDbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const request = indexedDB.open(AUDIO_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(AUDIO_DB_STORE)) db.createObjectStore(AUDIO_DB_STORE);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { audioDbPromise = null; };
        db.onversionchange = () => { db.close(); audioDbPromise = null; };
        resolve(db);
      };
      request.onerror = () => {
        audioDbPromise = null;
        reject(request.error);
      };
    });
    return audioDbPromise;
  }

  async function getCachedAudio(key) {
    try {
      const db = await openAudioDb();
      return await new Promise((resolve) => {
        const request = db.transaction(AUDIO_DB_STORE, "readonly").objectStore(AUDIO_DB_STORE).get(key);
        request.onsuccess = () => resolve(request.result?.blob || null);
        request.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function getAudioStats() {
    if (audioStatsCache) return audioStatsCache;
    try {
      const db = await openAudioDb();
      const records = await new Promise((resolve) => {
        const req = db.transaction(AUDIO_DB_STORE, "readonly").objectStore(AUDIO_DB_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      audioStatsCache = {
        count: records.length,
        bytes: records.reduce((sum, record) => sum + (record?.blob?.size || 0), 0),
        latest: records
          .filter((record) => record?.at)
          .sort((a, b) => Number(b.at) - Number(a.at))
          .slice(0, 8)
          .map((record) => ({ at: Number(record.at), bytes: record?.blob?.size || 0 }))
      };
      return audioStatsCache;
    } catch (_) {
      return { count: 0, bytes: 0, latest: [] };
    }
  }

  async function clearAudioCache() {
    audioStatsCache = { count: 0, bytes: 0, latest: [] };
    try {
      const db = await openAudioDb();
      await new Promise((resolve) => {
        const tx = db.transaction(AUDIO_DB_STORE, "readwrite");
        tx.objectStore(AUDIO_DB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {
      // Ignore unavailable storage.
    }
  }

  async function putCachedAudio(key, blob) {
    audioStatsCache = null;
    try {
      const db = await openAudioDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(AUDIO_DB_STORE, "readwrite");
        tx.objectStore(AUDIO_DB_STORE).put({ blob, at: Date.now() }, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      // Cache failures must never block playback.
    }
  }

  const regenAttemptByKey = new Map();

  async function requestQwenAudio({ profile, model, voice, rawInstruct, text, token }) {
    const endpoint = qwenTtsEndpoint(profile, model);
    if (!endpoint) throw new Error("Qwen API 地址为空，无法定位语音接口。");
    const isQwen3 = /^qwen3-tts/i.test(model);
    const effectiveInstruction = buildQwenTtsInstruction({
      instruction: rawInstruct,
      text,
      voice,
      model
    });
    const ttsTimeoutMs = 30_000;
    const controller = new AbortController();
    activeFetchController = controller;
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, ttsTimeoutMs);
    let response;
    let raw;
    try {
      const inputBody = isQwen3
        ? {
            text,
            voice,
            language_type: detectSourceLanguage(text) === "zh" ? "Chinese" : "English",
            ...(effectiveInstruction && /instruct/i.test(model) ? { instructions: effectiveInstruction } : {})
          }
        : {
            text,
            voice,
            format: "mp3",
            sample_rate: 24000,
            ...(effectiveInstruction ? { instruction: effectiveInstruction } : {})
          };
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${usableApiKey(profile.apiKey)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          input: inputBody
        }),
        signal: controller.signal
      });
      raw = await response.text();
    } catch (error) {
      if (error?.name === "AbortError") {
        if (!timedOut || token !== speakSeq) return { aborted: true };
        throw new Error(`Qwen 语音请求超过 ${ttsTimeoutMs / 1000} 秒，已中断。`);
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
      if (activeFetchController === controller) activeFetchController = null;
    }
    if (token !== speakSeq) return { aborted: true };
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch (_) { /* handled below */ }
    if (!response.ok || !payload) {
      const message = payload?.message || payload?.code || raw.slice(0, 180) || `HTTP ${response.status}`;
      throw new Error(`Qwen 语音失败：${message}`);
    }
    const audio = payload.output?.audio || payload.audio || payload.output || {};
    if (audio.data) {
      return { blob: base64ToBlob(audio.data, "audio/mpeg") };
    }
    if (audio.url) {
      const audioUrl = secureRemoteUrl(audio.url);
      try {
        const file = await fetch(audioUrl);
        if (token !== speakSeq) return { aborted: true };
        if (file.ok) {
          const blob = await file.blob();
          if (token !== speakSeq) return { aborted: true };
          if (blob.size) return { blob };
        }
      } catch (_) {
        // The signed OSS URL can still be played directly even when fetch is blocked.
      }
      if (token !== speakSeq) return { aborted: true };
      return { url: audioUrl };
    }
    throw new Error("Qwen 语音返回里没有 audio.url 或 audio.data。");
  }

  async function speakQwen(text, button, cfg, { bypassCache = false, rotateAlternate = false, silent = false, token = speakSeq } = {}) {
    const profile = qwenTtsProfile(cfg);
    if (!profile) throw new Error("还没有可用的 Qwen API 密钥，请先在模型设置里填写。");
    const model = String(cfg.qwenTtsModel || DEFAULT_QWEN_TTS_MODEL).trim();
    const voice = normalizeQwenVoice(cfg.qwenTtsVoice, model);
    const presetInstr = qwenTtsPresetById(cfg.qwenTtsPreset, cfg.qwenTtsCustomPresets)?.instruction || "";
    const rawInstruct = cfg.qwenTtsInstruct !== undefined
      ? String(cfg.qwenTtsInstruct || "")
      : (presetInstr || (model === DEFAULT_QWEN_TTS_MODEL && voice === DEFAULT_QWEN_TTS_VOICE ? DEFAULT_QWEN_TTS_INSTRUCT : ""));
    const effectiveInstruction = buildQwenTtsInstruction({
      instruction: rawInstruct,
      text,
      voice,
      model
    });
    const cacheKey = qwenAudioCacheKey({
      model,
      voice,
      instruction: effectiveInstruction,
      text
    });
    if (!bypassCache && !rotateAlternate) {
      const cached = await getCachedAudio(cacheKey);
      if (token !== speakSeq) return "aborted";
      if (cached) {
        await playAudioBlob(cached, button);
        return "qwen-cache";
      }
    }

    const attempts = [];
    if (rotateAlternate) {
      const alts = buildRegenerateTtsCandidates({ model, voice, instruction: rawInstruct });
      if (alts.length) {
        const start = regenAttemptByKey.get(cacheKey) || 0;
        for (let offset = 0; offset < alts.length; offset += 1) {
          const idx = (start + offset) % alts.length;
          attempts.push({ ...alts[idx], altIndex: idx, totalAlts: alts.length, isAlternate: true });
        }
      }
    }
    attempts.push({ model, voice, instruction: rawInstruct, isAlternate: false });

    let lastError = null;
    for (const attempt of attempts) {
      try {
        const res = await requestQwenAudio({
          profile,
          model: attempt.model,
          voice: attempt.voice,
          rawInstruct: attempt.instruction,
          text,
          token
        });
        if (res?.aborted || token !== speakSeq) return "aborted";
        if (attempt.isAlternate && attempt.totalAlts > 0) {
          regenAttemptByKey.set(cacheKey, (attempt.altIndex + 1) % attempt.totalAlts);
        }
        if (res.blob) {
          // Overwrite primary cacheKey so subsequent normal taps keep the improved pronunciation.
          await putCachedAudio(cacheKey, res.blob);
          if (token !== speakSeq) return "aborted";
          await playAudioBlob(res.blob, button);
          if (attempt.isAlternate && !silent) {
            toast(`已换用 ${attempt.model} · ${attempt.voice} 重新生成`);
          }
          return attempt.isAlternate ? "qwen-alt" : "qwen";
        }
        if (res.url) {
          const played = await playAudioUrl(res.url, button);
          if (attempt.isAlternate && !silent) {
            toast(`已换用 ${attempt.model} · ${attempt.voice} 重新生成`);
          }
          return played;
        }
      } catch (error) {
        if (token !== speakSeq) return "aborted";
        lastError = error;
        if (!attempt.isAlternate) throw error;
      }
    }
    throw lastError || new Error("Qwen 语音生成失败。");
  }

  function refreshTtsError() {
    const box = $("#tts-error");
    if (!box) return;
    box.hidden = !lastTtsError;
    box.textContent = lastTtsError ? `最近错误：${lastTtsError}` : "";
  }

  async function speakText(text, button = null, cfg = state.settings, options = {}) {
    const clean = String(text || "").trim();
    if (!clean) return null;
    const engine = cfg.ttsEngine === "qwen" ? "qwen" : "native";
    if (engine === "native") {
      stopSpeech();
      return speakSystem(clean, button, cfg, { silent: Boolean(options.silent) });
    }
    primeAudio();
    stopSpeech();
    const token = speakSeq;
    if (button) button.dataset.ttsToken = String(token);
    setTtsLoading(button, true);
    try {
      const result = await speakQwen(clean, button, cfg, { ...options, token });
      if (result === "aborted" || token !== speakSeq) return "aborted";
      lastTtsError = "";
      return result;
    } catch (error) {
      if (token !== speakSeq) return "aborted";
      lastTtsError = String(error?.message || error || "未知错误");
      refreshTtsError();
      if (!options.silent) toast(lastTtsError);
      console.warn("Qwen TTS failed; falling back to system speech.", error);
      return speakSystem(clean, button, cfg, { silent: true });
    } finally {
      if (button && (!button.dataset.ttsToken || button.dataset.ttsToken === String(token))) {
        delete button.dataset.ttsToken;
        setTtsLoading(button, false);
      }
    }
  }

  async function testTts(button) {
    const status = $("#tts-test-status");
    const selected = state.draft || state.settings;
    const engine = selected.ttsEngine === "qwen" ? "qwen" : "native";
    const i18nT = (msg) => (typeof window !== "undefined" && window.TALK_I18N?.t ? window.TALK_I18N.t(msg) : msg);
    if (status) {
      status.textContent = i18nT(engine === "qwen" ? "正在请求 Qwen 语音…" : "正在使用设备系统语音");
    }
    lastTtsError = "";
    const sample = "Talk is ready. Let's explore each word clearly in real context.";
    const result = await speakText(sample, button, selected, { bypassCache: true });
    if (engine === "native") {
      if (status && result === "system-unavailable") {
        status.textContent = i18nT("当前环境不支持系统语音，请切换 Qwen 语音。");
      }
      refreshTtsError();
      return;
    }
    if (result === "aborted") {
      refreshTtsError();
      return;
    }
    if (status) {
      status.textContent = String(result || "").startsWith("qwen")
        ? i18nT("Qwen 语音已就绪")
        : `${i18nT("Qwen 语音失败，已回退系统语音：")}${lastTtsError || i18nT("未知错误")}`;
    }
    refreshTtsError();
  }

  // Long-press any speak button (including example sentences) to regenerate with an alternate model/voice.
  let longPressTimer = 0;
  let longPressTarget = null;
  let longPressStartX = 0;
  let longPressStartY = 0;
  let suppressClickTarget = null;
  let suppressClickUntil = 0;

  function clearLongPress() {
    if (longPressTimer) {
      window.clearTimeout(longPressTimer);
      longPressTimer = 0;
    }
    longPressTarget = null;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("pointerdown", (event) => {
      if (event.button && event.button !== 0) return;
      if (state.settings?.ttsEngine !== "qwen") return;
      const btn = event.target?.closest?.('[data-action="speak"]');
      if (!btn || !btn.dataset.text) return;
      clearLongPress();
      longPressTarget = btn;
      longPressStartX = event.clientX || 0;
      longPressStartY = event.clientY || 0;
      longPressTimer = window.setTimeout(() => {
        const activeBtn = longPressTarget;
        clearLongPress();
        if (!activeBtn || !activeBtn.isConnected) return;
        suppressClickTarget = activeBtn;
        suppressClickUntil = Date.now() + 600;
        speakText(activeBtn.dataset.text || "", activeBtn, state.settings, { bypassCache: true, rotateAlternate: true });
      }, 480);
    }, { passive: true });
    document.addEventListener("pointermove", (event) => {
      if (!longPressTimer) return;
      const dx = (event.clientX || 0) - longPressStartX;
      const dy = (event.clientY || 0) - longPressStartY;
      if (dx * dx + dy * dy > 100) clearLongPress();
    }, { passive: true });
    document.addEventListener("pointerup", clearLongPress, { passive: true });
    document.addEventListener("pointercancel", clearLongPress, { passive: true });
  }

  const actions = {
    speak: ({ event, target }) => {
      event.preventDefault();
      if (target === suppressClickTarget && Date.now() < suppressClickUntil) {
        suppressClickTarget = null;
        return;
      }
      speakText(target.dataset.text || "", target);
    },
    "regenerate-audio": ({ event, target }) => {
      event.preventDefault();
      speakText(target.dataset.text || "", target, state.settings, { bypassCache: true, rotateAlternate: true });
    },
    "test-tts": ({ event, target }) => {
      event.preventDefault();
      testTts(target);
    }
  };

  return {
    stopSpeech,
    getAudioStats,
    clearAudioCache,
    refreshTtsError,
    speakText,
    testTts,
    actions
  };
}
