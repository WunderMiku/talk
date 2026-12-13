/* ============================================================
   talk. — Reverse search (context → candidates) thread view & store
   ============================================================ */

import { $, esc, attr, shorten, tapFeedback, copyText, isPureEnglish } from "../core/utils.js";
import { icon } from "../core/icons.js";
import {
  REVERSE_ANCHOR_RE,
  cleanBracketExpr,
  classifyAnchorType,
  ensureMarkdownAnchors,
  stripReverseAnchors,
  markdownLite
} from "../model/markdown.js";

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeLocalJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* storage can be full */ }
}

function reverseThreadTitle(thread) {
  const first = (thread || []).find((turn) => turn.role === "user" && turn.content);
  return String(first?.content || "语境寻词").replace(/\s+/g, " ").trim().slice(0, 60);
}

const FOLLOWUP_LINE_RE = /^\s*(?:>{3}\s*(.*)|(?:FOLLOW-?UPS?|NEXT\s+QUESTIONS?|追问建议|延伸追问|推荐追问)\s*[:：]\s*(.*))$/i;
const STREAM_PARTIAL_FOLLOWUP_RE = /^\s*(?:>{1,3}\s*$|>{3}\s*.*|(?:FOLLOW-?UPS?|NEXT\s+QUESTIONS?|追问建议|延伸追问|推荐追问)\s*[:：]?.*)$/i;
const CJK_RE = /[\u3400-\u9fff]/;

function cleanFollowupCandidate(raw) {
  return String(raw || "")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/^[\s\-*•·\d.)、]+/, "")
    .replace(/^["'“”‘’「」《》]+|["'“”‘’「」《》]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strip any trailing follow-up trailer (including partial `>` / `>>` / `>>>` tokens)
 * during live streaming so raw protocol markers never flash in the visible reply body.
 */
export function stripStreamingFollowups(raw) {
  const text = String(raw || "");
  if (!text) return "";
  const lines = text.split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) {
    lines.pop();
  }
  let stripped = false;
  while (lines.length && STREAM_PARTIAL_FOLLOWUP_RE.test(lines[lines.length - 1])) {
    lines.pop();
    stripped = true;
    while (lines.length && !lines[lines.length - 1].trim()) {
      lines.pop();
    }
  }
  return stripped ? lines.join("\n").trimEnd() : text;
}

/**
 * Parse and strip model-generated contextual follow-ups from the tail of a reverse reply.
 * Supports single-line `>>> Q1 | Q2 | Q3`, consecutive `>>> Q` lines, and labeled `FOLLOWUPS:` lines.
 */
export function extractReverseFollowups(raw, { pureEn = false } = {}) {
  const text = String(raw || "").replace(/\r\n/g, "\n").trim();
  if (!text) return { content: "", followups: [] };
  const lines = text.split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();

  const rawChunks = [];
  while (lines.length) {
    const match = lines[lines.length - 1].match(FOLLOWUP_LINE_RE);
    if (!match) break;
    const payload = String(match[1] ?? match[2] ?? "").trim();
    if (payload) rawChunks.unshift(payload);
    lines.pop();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  }

  if (!rawChunks.length) {
    return { content: text, followups: [] };
  }

  const seen = new Set();
  const followups = [];
  for (const chunk of rawChunks) {
    const parts = chunk.split(/\s*[|｜]\s*/);
    for (const part of parts) {
      const cleaned = cleanFollowupCandidate(part);
      if (!cleaned || cleaned.length < 4 || cleaned.length > 96) continue;
      if (pureEn && CJK_RE.test(cleaned)) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      followups.push(cleaned);
      if (followups.length >= 3) break;
    }
    if (followups.length >= 3) break;
  }

  const cleanBody = lines.join("\n").trim();
  // Never wipe the entire reply if a model somehow emitted only a `>>>` line.
  if (!cleanBody) return { content: text, followups: [] };
  return { content: cleanBody, followups };
}

export function createReverseView({
  state,
  copyFor,
  uiLang,
  kvGet = readLocalJson,
  kvSet = writeLocalJson,
  reverseIdFor,
  reverseBudget,
  reverseStyleName,
  modelLookup,
  closeAllWordLayers,
  openReverseLayer,
  openWordLayer,
  openChunkLayer,
  openSentenceLayer,
  captureReturnOrigin,
  closeSheet,
  navigate,
  runSearch,
  openHistorySheet,
  captureHistorySheetOrigin,
  renderHistoryContent,
  clearReturnSheetOrigins,
  persistSettings = () => {},
  toast
}) {
  function reverseLangSuffix() {
    const cur = uiLang();
    if (cur === "pure-en") return ".pure-en";
    if (cur === "en") return ".en";
    return "";
  }

  function reverseThreadsKey() {
    return "talk.reverse.threads.v1" + reverseLangSuffix();
  }

  function reverseFirstKey() {
    return "talk.reverse.v2" + reverseLangSuffix();
  }

  function readStoreMap(key) {
    const raw = kvGet(key, {});
    return raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  }

  function loadReverseThreads() {
    return readStoreMap(reverseThreadsKey());
  }

  function saveReverseThreads(map) {
    const entries = Object.values(map).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    const kept = {};
    entries.forEach((entry) => { if (entry?.id) kept[entry.id] = entry; });
    kvSet(reverseThreadsKey(), kept);
  }

  function persistReverseThread() {
    const id = state.reverseThreadId;
    const thread = Array.isArray(state.reverseThread) ? state.reverseThread : [];
    if (!id || !thread.length) return;
    const messages = thread
      .filter((turn) => turn && !turn.pending)
      .map((turn) => ({
        role: turn.role === "assistant" ? "assistant" : "user",
        content: String(turn.content || ""),
        ...(turn.reasoning ? { reasoning: String(turn.reasoning) } : {}),
        ...(turn.webSearch ? { webSearch: true } : {}),
        ...(Array.isArray(turn.sources) && turn.sources.length ? { sources: turn.sources.slice(0, 8) } : {}),
        ...(Array.isArray(turn.followups) && turn.followups.length ? { followups: turn.followups.slice(0, 3) } : {})
      }))
      .filter((turn) => turn.content);
    if (!messages.length) return;
    const map = loadReverseThreads();
    const memOrigin = state.reverseReturnOrigins?.get?.(id);
    const existingReturnRoute = map[id]?.returnRoute || null;
    const compactReturnRoute = memOrigin?.route && memOrigin.route.name !== "home"
      ? {
          name: memOrigin.route.name,
          ...(memOrigin.route.word ? { word: memOrigin.route.word } : {}),
          ...(memOrigin.route.query ? { query: memOrigin.route.query } : {}),
          ...(memOrigin.route.id ? { id: memOrigin.route.id } : {})
        }
      : existingReturnRoute;
    map[id] = {
      id,
      title: reverseThreadTitle(thread),
      updatedAt: Date.now(),
      budget: Number(state.reverseBudget) || null,
      style: state.reverseStyle || "",
      ...(compactReturnRoute ? { returnRoute: compactReturnRoute } : {}),
      messages
    };
    saveReverseThreads(map);
  }

  function loadReverseThread(id) {
    if (!id) return null;
    return loadReverseThreads()[id] || null;
  }

  function listReverseThreads() {
    return Object.values(loadReverseThreads())
      .filter((entry) => entry && entry.id && Array.isArray(entry.messages) && entry.messages.length)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function deleteReverseThread(id) {
    if (!id) return;
    const map = loadReverseThreads();
    delete map[id];
    saveReverseThreads(map);
  }

  function clearReverseThreads() {
    kvSet(reverseThreadsKey(), {});
  }

  function currentReverseThread() {
    return Array.isArray(state.reverseThread) ? state.reverseThread : [];
  }

  function cacheGetReverseFirst(text) {
    return readStoreMap(reverseFirstKey())[reverseIdFor(text)] || null;
  }

  function cachePutReverseFirst(text, data) {
    const map = readStoreMap(reverseFirstKey());
    map[reverseIdFor(text)] = { ...data, at: Date.now() };
    kvSet(reverseFirstKey(), map);
  }

  let activeAbort = null;

  function isReverseBusy() {
    return currentReverseThread().some((turn) => turn && turn.pending);
  }

  function abortActiveReverse() {
    if (activeAbort) {
      try { activeAbort.abort(); } catch (_) { /* no-op */ }
      activeAbort = null;
    }
  }

  function reverseSuggestions() {
    const thread = currentReverseThread();
    const sent = new Set(thread.filter((turn) => turn.role === "user").map((turn) => String(turn.content || "").trim().toLowerCase()));
    const last = thread.findLast((turn) => turn.role === "assistant" && turn.content && !turn.error);
    if (!last) return [];
    const pureEn = isPureEnglish();

    // Only show contextual, progressive follow-ups returned by the model (or explicit turn followups).
    // If the model did not provide any, render nothing instead of stiff fallback templates.
    const storedFollowups = Array.isArray(last.followups) && last.followups.length
      ? last.followups
      : extractReverseFollowups(last.content || "", { pureEn }).followups;
    return [...new Set(storedFollowups)]
      .map((item) => cleanFollowupCandidate(item))
      .filter((item) => Boolean(item) && (!pureEn || !CJK_RE.test(item)) && !sent.has(item.toLowerCase()))
      .slice(0, 3);
  }

  function searchSourcesHtml(sources = []) {
    if (!Array.isArray(sources) || !sources.length) return "";
    return `<details class="rev-sources">
      <summary>${icon("globe")}<span>参考来源 (${sources.length})</span></summary>
      <ul class="rev-source-list">
        ${sources.slice(0, 8).map((src) => `<li><a href="${attr(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.title || src.url)}</a></li>`).join("")}
      </ul>
    </details>`;
  }

  function reverseTurnHtml(turn) {
    if (turn.role === "user") {
      return `<div class="reverse-turn-mine"><div class="reverse-bubble">${esc(turn.content)}</div></div>`;
    }
    if (turn.pending) {
      const searching = Boolean(turn.webSearch);
      const pillHtml = searching
        ? `<span class="rev-search-pill is-live" data-search-pill>${icon("globe")}<span>正在联网检索…</span></span>`
        : `<span class="rev-search-pill is-live" data-search-pill hidden>${icon("globe")}<span>正在思考…</span></span>`;
      const liveText = searching ? "正在联网检索最新语境与用法…" : "";
      return `<article class="reverse-turn is-pending${searching ? " is-searching" : ""}" data-surface="elevated">
        <div class="reverse-turn-head"><span class="reverse-turn-dot" aria-hidden="true"></span><span>talk.</span>${pillHtml}</div>
        <div class="rev-live-status" data-live-status${searching ? "" : " hidden"}>
          <span class="rev-live-pulse" aria-hidden="true"></span>
          <span class="rev-live-label" data-live-label>${esc(liveText)}</span>
        </div>
        <div class="rev-live-thinking" data-live-thinking hidden>
          <div class="rev-live-thinking-head">思考过程</div>
          <p class="rev-live-thinking-text" data-live-thinking-text></p>
        </div>
        <div class="reverse-typing" aria-label="正在组织语言"><i></i><i></i><i></i></div>
        <div class="typing-skeleton"><span></span><span></span><span></span></div>
        <div class="reverse-stream-body" id="reverse-stream"></div>
      </article>`;
    }
    if (turn.error) {
      return `<article class="reverse-turn is-error" data-surface="stamp">
        <p class="reverse-error">${esc(turn.error)}</p>
        <div class="reverse-actions">
          <button class="reverse-chip" type="button" data-action="reverse-regen">${icon("refresh")} 重试</button>
        </div>
      </article>`;
    }
    const displayContent = extractReverseFollowups(turn.content, { pureEn: isPureEnglish() }).content;
    const sources = Array.isArray(turn.sources) ? turn.sources : [];
    const donePill = turn.webSearch || sources.length
      ? `<span class="rev-search-pill is-done">${icon("globe")}<span>${sources.length ? `已联网 · ${sources.length} 条来源` : "已联网"}</span></span>`
      : turn.searchFallback
        ? `<span class="rev-search-pill is-fallback">${icon("globe")}<span>未触发联网</span></span>`
        : "";
    return `<article class="reverse-turn" data-surface="elevated">
      <div class="reverse-turn-head"><span class="reverse-turn-dot" aria-hidden="true"></span><span>talk.</span>${donePill}</div>
      <div class="reverse-markdown">${markdownLite(displayContent, true)}</div>
      ${searchSourcesHtml(sources)}
      ${turn.reasoning ? `<details class="rev-reasoning"><summary>模型思考</summary><p>${esc(String(turn.reasoning).slice(0, 4000))}</p></details>` : ""}
    </article>`;
  }

  function reverseScrollInnerHtml() {
    const thread = currentReverseThread();
    const chips = reverseSuggestions();
    const last = thread[thread.length - 1];
    const showActions = last && last.role === "assistant" && !last.pending && !last.error && last.content;
    return `
          ${thread.map(reverseTurnHtml).join("")}
          ${showActions ? `<div class="reverse-actions">
            ${chips.map((chip) => `<button class="reverse-chip" type="button" data-action="reverse-follow" data-prompt="${attr(chip)}">${esc(chip)}</button>`).join("")}
            <button class="reverse-chip" type="button" data-action="reverse-regen">${icon("refresh")} 重新生成</button>
            <button class="reverse-chip is-icon" type="button" data-action="reverse-copy" aria-label="复制">${icon("copy")}</button>
          </div>
          <p class="reverse-hint">点击高亮表达看完整词条，长按可填入下方追问框。</p>` : ""}`;
  }

  function syncComposerState(root = activeReverseHost() || document) {
    const sendBtn = $(".reverse-send", root);
    if (!sendBtn) return;
    const busy = isReverseBusy();
    sendBtn.classList.toggle("is-stop", busy);
    sendBtn.type = busy ? "button" : "submit";
    const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    if (busy) {
      sendBtn.dataset.action = "reverse-stop";
      sendBtn.setAttribute("aria-label", i18nT("停止生成"));
      sendBtn.title = i18nT("停止生成");
      sendBtn.innerHTML = `<span class="stop-square" aria-hidden="true"></span>`;
    } else {
      delete sendBtn.dataset.action;
      sendBtn.setAttribute("aria-label", i18nT("发送"));
      sendBtn.title = i18nT("发送");
      sendBtn.innerHTML = icon("arrowRight");
    }
  }

  function reverseWebSearchSpec() {
    return window.TALK_LLM?.webSearchSpec?.(state.settings) || { supported: false, provider: "", label: "", params: null };
  }

  function isReverseWebSearchActive() {
    return Boolean(state.settings?.reverseWebSearch && reverseWebSearchSpec().supported);
  }

  function reverseThreadHtml() {
    const copy = copyFor("reverse");
    const thread = currentReverseThread();
    const heading = shorten(state.reverseTitle || reverseThreadTitle(thread) || copy.title || "语境寻词", 26);
    const busy = isReverseBusy();
    const searchSpec = reverseWebSearchSpec();
    const searchOn = Boolean(searchSpec.supported && state.settings?.reverseWebSearch);
    const searchBtnHtml = searchSpec.supported
      ? `<button class="icon-btn reverse-search-btn${searchOn ? " is-search-on" : ""}" type="button" data-action="reverse-toggle-search" aria-pressed="${searchOn}" aria-label="${searchOn ? "关闭联网搜索" : "开启联网搜索"}" title="${searchOn ? `已开启：${searchSpec.label}` : `开启联网搜索（${searchSpec.label}）`}">${icon("globe")}</button>`
      : "";
    return `
      <header class="reverse-topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">${icon("arrowLeft")}</button>
        <div class="reverse-topbar-copy">
          <span class="reverse-kicker">${esc(copy.label || "语境寻词")}</span>
          <strong>${esc(heading)}</strong>
        </div>
        <div class="reverse-topbar-actions">
          ${searchBtnHtml}
          <button class="icon-btn reverse-hist-btn" type="button" data-action="reverse-history" aria-label="历史对话" title="历史对话">${icon("clock")}${(() => { const n = listReverseThreads().length; return n ? `<span class="reverse-hist-badge">${n}</span>` : ""; })()}</button>
          <button class="icon-btn reverse-new" type="button" data-action="reverse-new" aria-label="新对话" title="新对话"><span aria-hidden="true">+</span></button>
        </div>
      </header>
      <main class="reverse-page reverse-thread" data-lenis-prevent>
        <div class="reverse-scroll">${reverseScrollInnerHtml()}
        </div>
      </main>
      <div class="reverse-composer-halo" aria-hidden="true"></div>
      <form class="reverse-composer" autocomplete="off">
        <input id="reverse-input" type="text" name="q" placeholder="继续追问：换语气、辨析差异、造句，或贴入英文让我润色…" />
        <button class="reverse-send${busy ? " is-stop" : ""}" type="${busy ? "button" : "submit"}" ${busy ? 'data-action="reverse-stop" aria-label="停止生成" title="停止生成"' : 'aria-label="发送" title="发送"'}>${busy ? '<span class="stop-square" aria-hidden="true"></span>' : icon("arrowRight")}</button>
      </form>`;
  }

  function activeReverseHost() {
    const layers = document.querySelectorAll("#layer-root .word-layer:not(.is-closing)");
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const layer = layers[i];
      if (layer.classList.contains("is-reverse-layer") || layer.dataset.page === "reverse") {
        return layer.querySelector(".layer-scroll") || layer;
      }
    }
    return document.querySelector('.screen[data-page="reverse"]');
  }

  function reverseScrollToEnd() {
    const host = activeReverseHost() || document;
    const scroller = $(".reverse-page", host) || document.querySelector(".reverse-page");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function redrawReverse({ scrollToEnd = false } = {}) {
    const screenEl = activeReverseHost();
    if (!screenEl) return;
    const scroller = $(".reverse-page", screenEl);
    const prevScroll = scroller ? scroller.scrollTop : 0;
    const scrollBox = $(".reverse-scroll", screenEl);
    if (scrollBox) {
      scrollBox.innerHTML = reverseScrollInnerHtml();
      const histBtn = $(".reverse-hist-btn", screenEl);
      if (histBtn) {
        const count = listReverseThreads().length;
        const existingBadge = $(".reverse-hist-badge", histBtn);
        if (count) {
          if (existingBadge) existingBadge.textContent = String(count);
          else histBtn.insertAdjacentHTML("beforeend", `<span class="reverse-hist-badge">${count}</span>`);
        } else if (existingBadge) {
          existingBadge.remove();
        }
      }
      syncComposerState(screenEl);
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(scrollBox);
    } else {
      screenEl.innerHTML = reverseThreadHtml();
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(screenEl);
    }
    if (scrollToEnd) {
      reverseScrollToEnd();
    } else {
      const nextScroller = $(".reverse-page", screenEl);
      if (nextScroller) nextScroller.scrollTop = prevScroll;
    }
  }

  function reversePage(result = {}) {
    if (!currentReverseThread().length) {
      const stored = loadReverseThread(result.id || state.reverseThreadId);
      if (stored) {
        state.reverseThreadId = stored.id;
        state.reverseThread = stored.messages.map((turn) => ({ ...turn }));
        state.reverseTitle = stored.title || reverseThreadTitle(stored.messages);
        if (stored.budget) state.reverseBudget = Number(stored.budget);
        if (stored.style) state.reverseStyle = stored.style;
      }
    }
    state.reverse = null;
    return reverseThreadHtml();
  }

  function updateReverseLiveStatus({ searching = false, fallback = false, query = "", sourcesCount = 0, reasoning = "" } = {}) {
    const host = activeReverseHost() || document;
    const pending = $(".reverse-turn.is-pending", host);
    if (!pending) return;
    const tr = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    const pill = $("[data-search-pill]", pending);
    const statusRow = $("[data-live-status]", pending);
    const labelEl = $("[data-live-label]", pending);
    const thinkBox = $("[data-live-thinking]", pending);
    const thinkText = $("[data-live-thinking-text]", pending);

    if (fallback) {
      pending.classList.remove("is-searching");
      if (pill) {
        pill.hidden = false;
        pill.classList.remove("is-live");
        pill.classList.add("is-fallback");
        const span = $("span", pill);
        if (span) span.textContent = tr("未触发联网");
      }
      if (labelEl) labelEl.textContent = tr("当前网关不支持联网参数，已回退普通模式…");
      return;
    }

    if (pill && (searching || sourcesCount > 0 || reasoning)) {
      pill.hidden = false;
      const span = $("span", pill);
      if (span) {
        if (sourcesCount > 0) span.textContent = tr(`已检索 ${sourcesCount} 条来源`);
        else if (query) span.textContent = tr(`检索：${shorten(query, 20)}`);
        else if (searching) span.textContent = tr("正在联网检索…");
        else if (reasoning) span.textContent = tr("深度思考中…");
      }
    }

    if (statusRow && labelEl && (searching || sourcesCount > 0 || reasoning)) {
      statusRow.hidden = false;
      if (sourcesCount > 0) {
        labelEl.textContent = tr(`已获取 ${sourcesCount} 条网页参考，正在整理回答…`);
      } else if (query) {
        labelEl.textContent = tr(`正在联网检索「${shorten(query, 28)}」…`);
      } else if (searching && reasoning) {
        labelEl.textContent = tr("正在联网查证并深度思考…");
      } else if (searching) {
        labelEl.textContent = tr("正在联网检索最新语境与用法…");
      } else if (reasoning) {
        labelEl.textContent = tr("模型正在深度思考…");
      }
    }

    if (thinkBox && thinkText && reasoning) {
      const clean = String(reasoning).replace(/\s+/g, " ").trim();
      if (clean) {
        thinkBox.hidden = false;
        const tail = clean.length > 180 ? `…${clean.slice(-180)}` : clean;
        thinkText.textContent = tail;
      }
    }
  }

  function updateReverseStream(text) {
    const host = activeReverseHost() || document;
    const body = $(".reverse-turn.is-pending .reverse-stream-body", host);
    if (!body) return;
    const scroller = $(".reverse-page", host);
    const prevScroll = scroller ? scroller.scrollTop : 0;
    const visibleText = stripStreamingFollowups(text);
    body.innerHTML = markdownLite(visibleText, false);
    body.classList.add("has-text");
    const pending = body.closest(".is-pending");
    if (pending) {
      pending.classList.add("has-text");
      const pill = $("[data-search-pill]", pending);
      if (pill && !pill.hidden && pending.classList.contains("is-searching")) {
        pill.classList.remove("is-live");
        pill.classList.add("is-done");
      }
    }
    if (scroller && scroller.scrollTop !== prevScroll) scroller.scrollTop = prevScroll;
  }

  function openReverseForSubject(kind, rawSubject) {
    const subject = String(rawSubject || "").trim();
    if (!subject) return;
    const prevReverseSnapshot = (state.reverseThreadId || (Array.isArray(state.reverseThread) && state.reverseThread.length))
      ? {
          id: state.reverseThreadId,
          thread: Array.isArray(state.reverseThread) ? state.reverseThread.map((t) => ({ ...t })) : [],
          title: state.reverseTitle,
          budget: state.reverseBudget,
          style: state.reverseStyle
        }
      : null;
    abortActiveReverse();
    const id = `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    state.reverseBudget = reverseBudget();
    state.reverseStyle = reverseStyleName(state.reverseBudget);
    state.reverseThreadId = id;

    const pureEn = isPureEnglish();
    const kindLabel = pureEn
      ? (kind === "chunk" ? "chunk" : kind === "sentence" ? "sentence" : "word")
      : (kind === "chunk" ? "意群" : kind === "sentence" ? "句子" : "单词");
    const seedUser = pureEn
      ? (kind === "sentence"
        ? `I'd like to explore this English sentence:\n"${subject}"`
        : `I'd like to ask about the English ${kindLabel} "${subject}".`)
      : (kind === "sentence"
        ? `我想围绕这句英文向你提问：\n"${subject}"`
        : `我想围绕英文${kindLabel}「${subject}」向你提问。`);
    const seedAssistant = pureEn
      ? (kind === "sentence"
        ? `Loaded this sentence. Ask about its subtext, clause rhythm, register shifts, or ask for tighter rewrites.`
        : `Loaded [[${subject}]]. Ask about subtle synonyms, real-world examples, collocations, or common pitfalls.`)
      : (kind === "sentence"
        ? `已载入这句英文语境。你可以直接问我它的语气潜台词、长难句逻辑，或让我给出更地道的改写方案。`
        : `已载入${kindLabel} [[${subject}]]。你可以直接追问它的近义词区别、真实外刊造句、搭配限制或常见误用。`);

    const seedFollowups = pureEn
      ? (kind === "sentence"
        ? [
            "What subtext or tone sits underneath this sentence?",
            "How would a native speaker tighten this in speech?",
            "Which phrasing here carries the real rhetorical weight?"
          ]
        : [
            `What collocation or preposition traps come with "${subject}"?`,
            `When does "${subject}" sound natural vs. overly bookish?`,
            `How do natives drop "${subject}" into real conversation?`
          ])
      : (kind === "sentence"
        ? [
            "这句话背后的语气和潜台词是什么？",
            "如果口语自然说出口，可以怎么精简？",
            "句中哪个词或结构最撑得起画面感？"
          ]
        : [
            `用「${subject}」时最容易踩哪些搭配或介词坑？`,
            `「${subject}」和它最像的近义表达边界在哪？`,
            `真实对话或外刊里怎么自然带出「${subject}」？`
          ]);

    state.reverseTitle = shorten(subject, 28);
    state.reverseThread = [
      { role: "user", content: seedUser },
      { role: "assistant", content: seedAssistant, followups: seedFollowups }
    ];
    if (typeof captureReturnOrigin === "function") {
      const origin = captureReturnOrigin();
      if (origin) {
        if (!state.reverseReturnOrigins) state.reverseReturnOrigins = new Map();
        state.reverseReturnOrigins.set(id, origin);
      }
    }
    persistReverseThread();
    // Stay on the current word/chunk/sentence page or wordbook deck without unmounting it:
    // open Ask AI as an overlay layer right on top, so closing returns with 0ms redraw and zero flash.
    if (typeof openReverseLayer === "function") {
      const rec = openReverseLayer({
        title: state.reverseTitle,
        subject,
        content: reverseThreadHtml(),
        id,
        prevReverseSnapshot
      });
      const inp = rec?.el ? $("#reverse-input", rec.el) : document.querySelector("#reverse-input");
      if (inp) {
        const rawPh = kind === "sentence"
          ? "追问这句的语法、语气或更地道改写…"
          : `追问「${shorten(subject, 18)}」的用法、近义词或造句…`;
        inp.placeholder = window.TALK_I18N?.t ? window.TALK_I18N.t(rawPh) : rawPh;
        // Avoid popping mobile IME mid-transition; only auto-focus on fine-pointer desktops.
        if (window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches) {
          window.setTimeout(() => { if (inp.isConnected) inp.focus({ preventScroll: true }); }, 280);
        }
      }
      return;
    }
    closeAllWordLayers({ immediate: true });
    navigate({ name: "reverse", id }, { instant: true });
    window.requestAnimationFrame(() => {
      const inp = document.querySelector("#reverse-input");
      if (inp) {
        const rawPh = kind === "sentence"
          ? "追问这句的语法、语气或更地道改写…"
          : `追问「${shorten(subject, 18)}」的用法、近义词或造句…`;
        inp.placeholder = window.TALK_I18N?.t ? window.TALK_I18N.t(rawPh) : rawPh;
      }
    });
  }

  async function startReverse(query) {
    const text = String(query || "").trim();
    if (!text) return;
    abortActiveReverse();
    const useWebSearch = isReverseWebSearchActive();
    const cached = useWebSearch ? null : cacheGetReverseFirst(text);
    const id = `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    state.reverseBudget = reverseBudget();
    state.reverseStyle = reverseStyleName(state.reverseBudget);
    state.reverseThreadId = id;
    state.reverseTitle = reverseThreadTitle([{ role: "user", content: text }]);
    state.reverseThread = [{ role: "user", content: text }];
    if (cached?.content) {
      const parsedCached = extractReverseFollowups(String(cached.content), { pureEn: isPureEnglish() });
      const cachedFollowups = Array.isArray(cached.followups) && cached.followups.length
        ? cached.followups
        : parsedCached.followups;
      state.reverseThread.push({
        role: "assistant",
        content: parsedCached.content,
        reasoning: String(cached.reasoning || ""),
        ...(cachedFollowups.length ? { followups: cachedFollowups } : {})
      });
      persistReverseThread();
      navigate({ name: "reverse", id });
      return;
    }
    const placeholder = { role: "assistant", content: "", pending: true, webSearch: useWebSearch };
    state.reverseThread.push(placeholder);
    navigate({ name: "reverse", id });
    const owner = state.reverseThread;
    const alive = () => state.reverseThread === owner;
    const abort = new AbortController();
    activeAbort = abort;
    let partialStream = "";
    let liveSearchActive = useWebSearch;
    let liveSourcesCount = 0;
    try {
      const result = await modelLookup(text, "reverse", state.settings, {
        signal: abort.signal,
        reverseStyle: state.reverseStyle,
        reverseBudget: state.reverseBudget,
        onPreview: (preview) => {
          if (!alive() || !preview?.narrative) return;
          partialStream = String(preview.narrative);
          updateReverseStream(partialStream);
        },
        onReasoning: (fullReasoning) => {
          if (!alive()) return;
          updateReverseLiveStatus({ searching: liveSearchActive, sourcesCount: liveSourcesCount, reasoning: fullReasoning });
        },
        onSearch: (evt) => {
          if (!alive() || !evt) return;
          if (evt.phase === "fallback") {
            liveSearchActive = false;
            updateReverseLiveStatus({ fallback: true });
            return;
          }
          if (Array.isArray(evt.sources)) liveSourcesCount = evt.sources.length;
          updateReverseLiveStatus({
            searching: liveSearchActive || evt.phase === "searching",
            query: evt.query || "",
            sourcesCount: liveSourcesCount
          });
        }
      });
      const parsed = extractReverseFollowups(result?.data?.narrative || "", { pureEn: isPureEnglish() });
      placeholder.pending = false;
      placeholder.content = parsed.content;
      placeholder.reasoning = String(result?.data?.reasoning || "");
      placeholder.webSearch = Boolean(result?.data?.webSearch);
      placeholder.searchFallback = Boolean(result?.data?.searchFallback);
      if (Array.isArray(result?.data?.sources) && result.data.sources.length) placeholder.sources = result.data.sources;
      if (parsed.followups.length) placeholder.followups = parsed.followups;
      if (placeholder.content && !placeholder.webSearch) {
        cachePutReverseFirst(text, {
          content: placeholder.content,
          reasoning: placeholder.reasoning,
          ...(parsed.followups.length ? { followups: parsed.followups } : {})
        });
      }
      persistReverseThread();
      if (alive()) redrawReverse();
    } catch (error) {
      placeholder.pending = false;
      if (error?.userCancelled && partialStream.trim()) {
        const partial = extractReverseFollowups(partialStream, { pureEn: isPureEnglish() });
        placeholder.content = partial.content;
        if (partial.followups.length) placeholder.followups = partial.followups;
        persistReverseThread();
      } else {
        placeholder.error = error?.userCancelled ? "已停止生成，可点击重试继续。" : (error?.message || "这次没有写完，再试一次。");
      }
      if (alive()) redrawReverse();
    } finally {
      if (activeAbort === abort) activeAbort = null;
      if (alive()) syncComposerState();
    }
  }

  /**
   * Build clean alternating multi-turn history up to `endIndex` (exclusive).
   * - Preserves `[[...]]` markers in assistant messages so the model keeps
   *   emitting clickable inline anchors across follow-up turns!
   * - Drops pending, errored, and orphaned user turns whose reply failed.
   * - Caps to the latest 12 turns (6 full rounds) to stay within token budget.
   */
  function reverseHistory(endIndex = currentReverseThread().length) {
    const thread = currentReverseThread();
    const limit = Math.max(0, Math.min(Number(endIndex), thread.length));
    const pairs = [];
    for (let i = 0; i < limit; i++) {
      const turn = thread[i];
      if (!turn || turn.pending || turn.error || !turn.content) continue;
      const role = turn.role === "assistant" ? "assistant" : "user";
      const content = role === "assistant"
        ? extractReverseFollowups(String(turn.content), { pureEn: isPureEnglish() }).content
        : String(turn.content).trim();
      if (!content) continue;
      // Avoid dangling duplicate-role entries (e.g. an earlier user turn whose reply errored).
      if (pairs.length && pairs[pairs.length - 1].role === role) {
        pairs[pairs.length - 1] = { role, content };
      } else {
        pairs.push({ role, content });
      }
    }
    // Never end history on a dangling `user` message before we append the new `user` prompt.
    while (pairs.length && pairs[pairs.length - 1].role === "user") {
      pairs.pop();
    }
    return pairs.slice(-12);
  }

  async function askReverseFollowUp(text) {
    const query = String(text || "").trim();
    if (!query) return;
    if (isReverseBusy()) {
      toast("上一条还在生成中，点右侧方块可停止");
      return;
    }
    const thread = currentReverseThread();
    // If the previous turn ended in an error, remove the stale error bubble so the thread stays clean.
    if (thread.length && thread[thread.length - 1]?.error) {
      thread.pop();
    }
    const history = reverseHistory(thread.length);
    const useWebSearch = isReverseWebSearchActive();
    const placeholder = { role: "assistant", content: "", pending: true, webSearch: useWebSearch };
    state.reverseThread.push({ role: "user", content: query }, placeholder);
    persistReverseThread();
    redrawReverse({ scrollToEnd: true });
    const owner = state.reverseThread;
    const alive = () => state.reverseThread === owner;
    const abort = new AbortController();
    activeAbort = abort;
    let partialStream = "";
    let liveSearchActive = useWebSearch;
    let liveSourcesCount = 0;
    try {
      const result = await modelLookup(query, "reverse", state.settings, {
        signal: abort.signal,
        history,
        skipCache: true,
        reverseStyle: state.reverseStyle || reverseStyleName(),
        reverseBudget: state.reverseBudget || reverseBudget(),
        onPreview: (preview) => {
          if (!alive() || !preview?.narrative) return;
          partialStream = String(preview.narrative);
          updateReverseStream(partialStream);
        },
        onReasoning: (fullReasoning) => {
          if (!alive()) return;
          updateReverseLiveStatus({ searching: liveSearchActive, sourcesCount: liveSourcesCount, reasoning: fullReasoning });
        },
        onSearch: (evt) => {
          if (!alive() || !evt) return;
          if (evt.phase === "fallback") {
            liveSearchActive = false;
            updateReverseLiveStatus({ fallback: true });
            return;
          }
          if (Array.isArray(evt.sources)) liveSourcesCount = evt.sources.length;
          updateReverseLiveStatus({
            searching: liveSearchActive || evt.phase === "searching",
            query: evt.query || "",
            sourcesCount: liveSourcesCount
          });
        }
      });
      const parsed = extractReverseFollowups(result?.data?.narrative || "", { pureEn: isPureEnglish() });
      placeholder.pending = false;
      placeholder.content = parsed.content;
      placeholder.reasoning = String(result?.data?.reasoning || "");
      placeholder.webSearch = Boolean(result?.data?.webSearch);
      placeholder.searchFallback = Boolean(result?.data?.searchFallback);
      if (Array.isArray(result?.data?.sources) && result.data.sources.length) placeholder.sources = result.data.sources;
      if (parsed.followups.length) placeholder.followups = parsed.followups;
      persistReverseThread();
      if (alive()) redrawReverse();
    } catch (error) {
      placeholder.pending = false;
      if (error?.userCancelled && partialStream.trim()) {
        const partial = extractReverseFollowups(partialStream, { pureEn: isPureEnglish() });
        placeholder.content = partial.content;
        if (partial.followups.length) placeholder.followups = partial.followups;
        persistReverseThread();
      } else {
        placeholder.error = error?.userCancelled ? "已停止生成，可点击重试继续。" : (error?.message || "这次没有写完，再试一次。");
      }
      if (alive()) redrawReverse();
    } finally {
      if (activeAbort === abort) activeAbort = null;
      if (alive()) syncComposerState();
    }
  }

  async function regenerateReverse() {
    const thread = currentReverseThread();
    if (isReverseBusy()) return;
    const last = thread[thread.length - 1];
    if (!last || last.role !== "assistant" || last.pending) return;
    // Find the user turn directly preceding this assistant reply so we don't duplicate it in history!
    let lastUserIndex = -1;
    for (let i = thread.length - 2; i >= 0; i--) {
      if (thread[i]?.role === "user" && thread[i]?.content) {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex < 0) return;
    const prompt = String(thread[lastUserIndex].content).trim();
    if (!prompt) return;
    const history = reverseHistory(lastUserIndex);
    const useWebSearch = isReverseWebSearchActive();
    thread.pop();
    const placeholder = { role: "assistant", content: "", pending: true, webSearch: useWebSearch };
    thread.push(placeholder);
    redrawReverse({ scrollToEnd: true });
    const owner = thread;
    const alive = () => state.reverseThread === owner;
    const abort = new AbortController();
    activeAbort = abort;
    let partialStream = "";
    let liveSearchActive = useWebSearch;
    let liveSourcesCount = 0;
    try {
      const result = await modelLookup(prompt, "reverse", state.settings, {
        signal: abort.signal,
        history,
        skipCache: true,
        reverseStyle: state.reverseStyle || reverseStyleName(),
        reverseBudget: state.reverseBudget || reverseBudget(),
        onPreview: (preview) => {
          if (!alive() || !preview?.narrative) return;
          partialStream = String(preview.narrative);
          updateReverseStream(partialStream);
        },
        onReasoning: (fullReasoning) => {
          if (!alive()) return;
          updateReverseLiveStatus({ searching: liveSearchActive, sourcesCount: liveSourcesCount, reasoning: fullReasoning });
        },
        onSearch: (evt) => {
          if (!alive() || !evt) return;
          if (evt.phase === "fallback") {
            liveSearchActive = false;
            updateReverseLiveStatus({ fallback: true });
            return;
          }
          if (Array.isArray(evt.sources)) liveSourcesCount = evt.sources.length;
          updateReverseLiveStatus({
            searching: liveSearchActive || evt.phase === "searching",
            query: evt.query || "",
            sourcesCount: liveSourcesCount
          });
        }
      });
      const parsed = extractReverseFollowups(result?.data?.narrative || "", { pureEn: isPureEnglish() });
      placeholder.pending = false;
      placeholder.content = parsed.content;
      placeholder.reasoning = String(result?.data?.reasoning || "");
      placeholder.webSearch = Boolean(result?.data?.webSearch);
      placeholder.searchFallback = Boolean(result?.data?.searchFallback);
      if (Array.isArray(result?.data?.sources) && result.data.sources.length) placeholder.sources = result.data.sources;
      if (parsed.followups.length) placeholder.followups = parsed.followups;
      persistReverseThread();
      if (alive()) redrawReverse();
    } catch (error) {
      placeholder.pending = false;
      if (error?.userCancelled && partialStream.trim()) {
        const partial = extractReverseFollowups(partialStream, { pureEn: isPureEnglish() });
        placeholder.content = partial.content;
        if (partial.followups.length) placeholder.followups = partial.followups;
        persistReverseThread();
      } else {
        placeholder.error = error?.userCancelled ? "已停止生成，可点击重试继续。" : (error?.message || "这次没有写完，再试一次。");
      }
      if (alive()) redrawReverse();
    } finally {
      if (activeAbort === abort) activeAbort = null;
      if (alive()) syncComposerState();
    }
  }

  function submitReverseComposer() {
    if (isReverseBusy()) {
      toast("上一条还在生成中，点右侧方块可停止");
      return;
    }
    const host = activeReverseHost() || document;
    const field = $("#reverse-input", host);
    const text = String(field?.value || "").trim();
    if (!text) return;
    field.value = "";
    void askReverseFollowUp(text);
  }

  function gotoReverseAnchor(expression) {
    const text = cleanBracketExpr(expression);
    if (!text) return;
    const type = classifyAnchorType(text);
    if (!type) return;
    persistReverseThread();
    const inReverseOverlay = Boolean(document.querySelector("#layer-root .word-layer.is-reverse-layer:not(.is-closing)"));
    if (inReverseOverlay) {
      const origin = state.reverseTitle || "向 AI 提问";
      if (type === "word" && typeof openWordLayer === "function") {
        void openWordLayer(text, { relation: "AI 提及", origin });
        return;
      }
      if (type === "sentence" && typeof openSentenceLayer === "function") {
        void openSentenceLayer(text, { relation: "AI 提及", origin });
        return;
      }
      if (type === "chunk" && typeof openChunkLayer === "function") {
        void openChunkLayer(text, { relation: "AI 提及", origin });
        return;
      }
    }
    state.restoreScroll = activeReverseHost()?.querySelector?.(".reverse-page")?.scrollTop
      || document.querySelector(".reverse-page")?.scrollTop
      || document.querySelector(".screen")?.scrollTop
      || 0;
    runSearch(text, type);
  }

  function startNewReverseSession({ event }) {
    event.preventDefault();
    abortActiveReverse();
    clearReturnSheetOrigins?.();
    state.reverseThread = [];
    state.reverseThreadId = "";
    state.reverseTitle = "";
    navigate({ name: "home" });
    const field = $("#search-input");
    if (field) requestAnimationFrame(() => field.focus());
  }

  const actions = {
    "reverse-anchor"({ event, target }) {
      event.preventDefault();
      gotoReverseAnchor(target.dataset.text || "");
    },
    "reverse-again": startNewReverseSession,
    "reverse-new": startNewReverseSession,
    "reverse-stop"({ event }) {
      event.preventDefault();
      abortActiveReverse();
    },
    "reverse-regen"() {
      void regenerateReverse();
    },
    "reverse-toggle-search"({ event, target }) {
      event.preventDefault();
      const spec = reverseWebSearchSpec();
      if (!spec.supported) {
        toast("当前模型暂不支持内置联网搜索");
        return;
      }
      const next = !Boolean(state.settings?.reverseWebSearch);
      state.settings = { ...(state.settings || {}), reverseWebSearch: next };
      if (state.draft) state.draft.reverseWebSearch = next;
      persistSettings(state.settings);
      tapFeedback();
      const scope = activeReverseHost() || document;
      const btn = target?.closest?.('[data-action="reverse-toggle-search"]') || $('[data-action="reverse-toggle-search"]', scope);
      if (btn) {
        btn.classList.toggle("is-search-on", next);
        btn.setAttribute("aria-pressed", String(next));
        btn.setAttribute("aria-label", next ? "关闭联网搜索" : "开启联网搜索");
        btn.setAttribute("title", next ? `已开启：${spec.label}` : `开启联网搜索（${spec.label}）`);
        if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(btn);
      }
      toast(next ? `已开启联网搜索（${spec.label}）` : "已关闭联网搜索");
    },
    "ask-ai-about"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      openReverseForSubject(target.dataset.kind || "word", target.dataset.subject || "");
    },
    "reverse-follow"({ event, target }) {
      event.preventDefault();
      void askReverseFollowUp(target.dataset.prompt || "");
    },
    "reverse-copy"({ event }) {
      event.preventDefault();
      const thread = currentReverseThread();
      const last = thread.findLast((turn) => turn.role === "assistant" && turn.content);
      if (!last) return;
      void copyText(stripReverseAnchors(String(last.content)).trim()).then((copied) => {
        toast(copied ? "正文已复制" : "这个浏览器不允许复制");
      });
    },
    "reverse-history"({ event }) {
      event.preventDefault();
      tapFeedback();
      openHistorySheet("reverse");
    },
    "reverse-open-thread"({ event, target }) {
      event.preventDefault();
      const id = target.dataset.id || "";
      const stored = loadReverseThread(id);
      if (!stored) return;
      abortActiveReverse();
      tapFeedback();
      const returnSheet = captureHistorySheetOrigin?.() || null;
      closeSheet({ immediate: true });
      state.reverseThreadId = stored.id;
      state.reverseThread = stored.messages.map((turn) => ({ ...turn }));
      state.reverseTitle = stored.title || reverseThreadTitle(stored.messages);
      state.reverseBudget = Number(stored.budget) || state.reverseBudget;
      state.reverseStyle = stored.style || state.reverseStyle;
      navigate({ name: "reverse", id: stored.id }, { returnSheet });
    },
    "reverse-delete-thread"({ event, target }) {
      event.preventDefault();
      const id = target.dataset.id || "";
      if (!id) return;
      const snapshot = loadReverseThread(id);
      const wasActive = state.reverseThreadId === id;
      const prevActive = wasActive ? {
        id: state.reverseThreadId,
        thread: state.reverseThread.map((t) => ({ ...t })),
        title: state.reverseTitle
      } : null;
      deleteReverseThread(id);
      if (wasActive) {
        abortActiveReverse();
        state.reverseThread = [];
        state.reverseThreadId = "";
        state.reverseTitle = "";
      }
      renderHistoryContent();
      toast("已删除这条寻词记录", snapshot ? {
        actionLabel: "撤销",
        duration: 5200,
        onAction: () => {
          const all = loadReverseThreads();
          all[id] = snapshot;
          saveReverseThreads(all);
          if (prevActive && !state.reverseThreadId) {
            state.reverseThreadId = prevActive.id;
            state.reverseThread = prevActive.thread;
            state.reverseTitle = prevActive.title;
          }
          renderHistoryContent();
          toast("已恢复这条寻词记录");
        }
      } : null);
    },
    "clear-reverse-threads"({ event }) {
      event.preventDefault();
      const backupAll = loadReverseThreads();
      const backupKeys = Object.keys(backupAll);
      const prevActive = state.reverseThreadId ? {
        id: state.reverseThreadId,
        thread: state.reverseThread.map((t) => ({ ...t })),
        title: state.reverseTitle
      } : null;
      abortActiveReverse();
      clearReverseThreads();
      state.reverseThread = [];
      state.reverseThreadId = "";
      state.reverseTitle = "";
      renderHistoryContent();
      toast("已清空寻词记录", backupKeys.length ? {
        actionLabel: "撤销",
        duration: 5200,
        onAction: () => {
          saveReverseThreads({ ...backupAll, ...loadReverseThreads() });
          if (prevActive && !state.reverseThreadId) {
            state.reverseThreadId = prevActive.id;
            state.reverseThread = prevActive.thread;
            state.reverseTitle = prevActive.title;
          }
          renderHistoryContent();
          toast("已恢复寻词记录");
        }
      } : null);
    }
  };

  return {
    reverseThreadsKey,
    loadReverseThreads,
    saveReverseThreads,
    persistReverseThread,
    loadReverseThread,
    listReverseThreads,
    deleteReverseThread,
    clearReverseThreads,
    currentReverseThread,
    cacheGetReverseFirst,
    cachePutReverseFirst,
    reversePage,
    redrawReverse,
    updateReverseStream,
    activeReverseHost,
    abortReverseStream: abortActiveReverse,
    openReverseForSubject,
    startReverse,
    askReverseFollowUp,
    regenerateReverse,
    submitReverseComposer,
    gotoReverseAnchor,
    actions
  };
}
