/* ============================================================
   talk. — Global Long-Press Contextual Gloss Bubble
   Long-press any English word inside prose/examples/descriptions
   to summon a restrained, fast contextual popover right below it.
   ============================================================ */

import { esc, attr, normalizeWord, posAbbr, tapFeedback, isPureEnglish, pureEnText } from "../core/utils.js";
import { icon } from "../core/icons.js";

const HOLD_VISUAL_MS = 135;
const HOLD_TRIGGER_MS = 400;
const MOVE_CANCEL_PX = 10;
const CACHE_LIMIT = 80;
const EMPTY_PLACEHOLDER_RE = /^(?:无|暂无|没有|none|n\/a|null|undefined|-+|—+)$/i;
const ABBREV_RE = /(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|vs|etc|e\.g|i\.e|U\.S|U\.K)\.$/i;
const WORD_CHAR_RE = /[A-Za-z'’-]/;
const EXCLUDE_SELECTOR = [
  "button",
  "a",
  "input",
  "textarea",
  "select",
  "label",
  "summary",
  "[contenteditable]",
  "[data-action]",
  "[data-reader-action]",
  ".rev-compare-card",
  ".rev-anchor",
  ".reader-page",
  ".reader-workspace",
  ".reader-wb-backdrop",
  ".reader-modal-sheet",
  ".reader-lookup-dock",
  ".pdf-en-prose",
  "#context-gloss-bubble",
  ".topbar",
  ".module-bar",
  ".sheet-handle",
  ".sheet-head",
  ".toast"
].join(", ");
const BLOCK_SELECTOR = [
  "p",
  "li",
  "blockquote",
  "dd",
  "dt",
  "figcaption",
  "h1",
  "h2",
  "h3",
  "h4",
  ".example-en",
  ".meaning-en",
  ".sense-en",
  ".origin-story",
  ".rss-dispatch-excerpt",
  ".rss-dispatch-title",
  ".sentence-text",
  ".translation-text"
].join(", ");

/**
 * Extract the single English sentence surrounding [wordStart, wordEnd] within a text block.
 * Preserves common abbreviations (Mr., e.g., U.S.) and caps very long paragraphs around the word.
 */
export function extractSentenceAtOffset(rawBlock, wordStart, wordEnd) {
  const text = String(rawBlock || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const len = text.length;
  const startPos = Math.max(0, Math.min(len, Number(wordStart) || 0));
  const endPos = Math.max(startPos, Math.min(len, Number(wordEnd) || startPos));

  const isBoundary = (idx) => {
    const ch = text[idx];
    if (ch === "\n" || ch === "。" || ch === "！" || ch === "？" || ch === "!" || ch === "?") return true;
    if (ch === ".") {
      const next = text[idx + 1] || "";
      if (next && !/[\s"'”’)\]]/.test(next)) return false;
      const before = text.slice(Math.max(0, idx - 8), idx + 1);
      if (ABBREV_RE.test(before)) return false;
      return true;
    }
    return false;
  };

  let left = startPos;
  while (left > 0) {
    if (isBoundary(left - 1)) break;
    left -= 1;
  }
  while (left < startPos && /[\s"'“‘(\[]/.test(text[left])) left += 1;

  let right = endPos;
  while (right < len) {
    if (isBoundary(right)) {
      right += 1;
      break;
    }
    right += 1;
  }

  let sentence = text.slice(left, right).trim();
  if (sentence.length > 220) {
    const relStart = Math.max(0, startPos - left);
    let winL = Math.max(0, relStart - 95);
    let winR = Math.min(sentence.length, relStart + 125);
    if (winL > 0) {
      const sp = sentence.indexOf(" ", winL);
      if (sp > winL && sp < relStart) winL = sp + 1;
    }
    if (winR < sentence.length) {
      const sp = sentence.lastIndexOf(" ", winR);
      if (sp > relStart) winR = sp;
    }
    sentence = sentence.slice(winL, winR).trim();
  }
  return sentence;
}

/**
 * Normalize model JSON for the contextual bubble.
 * Enforces strictly optional collocation/note: empty placeholders or bare-word echoes are dropped.
 */
export function normalizeBubblePayload(raw, fallbackWord = "", { pureEn = false } = {}) {
  const cleanStr = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const word = cleanStr(raw?.word) || cleanStr(fallbackWord);
  const pos = posAbbr(cleanStr(raw?.pos));
  let meaning = cleanStr(raw?.meaning || raw?.gloss || raw?.translation);
  let meaningEn = cleanStr(raw?.meaningEn || raw?.meaning_en || raw?.glossEn || raw?.gloss_en);
  let collocation = cleanStr(raw?.collocation || raw?.pattern || raw?.structure);
  let note = cleanStr(raw?.note || raw?.usage || raw?.nuance);
  let noteEn = cleanStr(raw?.noteEn || raw?.note_en || raw?.usageEn || raw?.nuanceEn);

  if (EMPTY_PLACEHOLDER_RE.test(collocation)) collocation = "";
  if (collocation && normalizeWord(collocation) === normalizeWord(word)) collocation = "";
  if (EMPTY_PLACEHOLDER_RE.test(note)) note = "";
  if (EMPTY_PLACEHOLDER_RE.test(noteEn)) noteEn = "";

  meaningEn = pureEnText(meaningEn);
  noteEn = pureEnText(noteEn);

  if (pureEn) {
    meaning = meaningEn || pureEnText(meaning);
    meaningEn = meaning;
    collocation = pureEnText(collocation);
    note = noteEn || pureEnText(note);
    noteEn = note;
  }

  return { word, pos, meaning, meaningEn, collocation, note, noteEn };
}

function caretTextPoint(x, y) {
  if (typeof document.caretRangeFromPoint === "function") {
    const range = document.caretRangeFromPoint(x, y);
    if (range) return { node: range.startContainer, offset: range.startOffset };
  }
  if (typeof document.caretPositionFromPoint === "function") {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) return { node: pos.offsetNode, offset: pos.offset };
  }
  return null;
}

function measureBlockOffset(blockEl, targetNode, targetOffset) {
  let raw = "";
  let foundOffset = -1;
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const val = node.nodeValue || "";
    if (node === targetNode) {
      foundOffset = raw.length + Math.min(Math.max(0, targetOffset), val.length);
    }
    raw += val;
    node = walker.nextNode();
  }
  if (foundOffset < 0) return { text: raw.replace(/\s+/g, " ").trim(), offset: 0 };
  const prefixNorm = raw.slice(0, foundOffset).replace(/\s+/g, " ").replace(/^\s+/, "");
  return {
    text: raw.replace(/\s+/g, " ").trim(),
    offset: prefixNorm.length
  };
}

function resolveEnglishWordHit(target, clientX, clientY) {
  const el = target instanceof Element ? target : target?.parentElement;
  if (!el || el.closest(EXCLUDE_SELECTOR)) return null;

  const pt = caretTextPoint(clientX, clientY);
  if (!pt || pt.node?.nodeType !== 3) return null;
  const hostEl = pt.node.parentElement;
  if (!hostEl || hostEl.closest(EXCLUDE_SELECTOR)) return null;

  const raw = pt.node.nodeValue || "";
  if (!raw || !/[A-Za-z]/.test(raw)) return null;

  let idx = Math.min(Math.max(0, pt.offset), Math.max(0, raw.length - 1));
  if (!WORD_CHAR_RE.test(raw[idx]) && idx > 0 && WORD_CHAR_RE.test(raw[idx - 1])) idx -= 1;
  if (!WORD_CHAR_RE.test(raw[idx])) return null;

  let start = idx;
  let end = idx + 1;
  while (start > 0 && WORD_CHAR_RE.test(raw[start - 1])) start -= 1;
  while (end < raw.length && WORD_CHAR_RE.test(raw[end])) end += 1;
  while (start < end && !/[A-Za-z]/.test(raw[start])) start += 1;
  while (end > start && !/[A-Za-z]/.test(raw[end - 1])) end -= 1;

  const word = raw.slice(start, end).trim();
  const letters = (word.match(/[A-Za-z]/g) || []).length;
  if (!word || letters < 2 || word.length > 36) return null;

  const range = document.createRange();
  range.setStart(pt.node, start);
  range.setEnd(pt.node, end);
  const rect = range.getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height)) return null;
  if (
    clientX < rect.left - 18
    || clientX > rect.right + 18
    || clientY < rect.top - 16
    || clientY > rect.bottom + 16
  ) {
    return null;
  }

  const blockEl = hostEl.closest(BLOCK_SELECTOR) || hostEl;
  const measured = measureBlockOffset(blockEl, pt.node, start);
  const sentence = extractSentenceAtOffset(measured.text, measured.offset, measured.offset + word.length) || word;

  return { word, sentence, rect };
}

export function createContextBubble({
  state,
  data: DATA,
  llm,
  activeProfile,
  applyProfileToSettings,
  hasModelConfig,
  cacheGetWord,
  speakText,
  openWordLayer,
  onSuppressClick = () => {}
}) {
  const cache = new Map();
  let bubbleEl = null;
  let highlightEl = null;
  let activeAbort = null;
  let activeSeq = 0;
  let closeTimer = 0;
  let suppressContextUntil = 0;
  let press = null;
  let currentHit = null;
  let isBubbleVisible = false;

  const supportsPopover = () => typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";

  function cachePut(key, value) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    if (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }

  function ensureElements() {
    if (!highlightEl || !highlightEl.isConnected) {
      highlightEl = document.createElement("div");
      highlightEl.id = "context-gloss-highlight";
      highlightEl.className = "ctx-word-highlight";
      highlightEl.setAttribute("aria-hidden", "true");
      document.body.appendChild(highlightEl);
    }
    if (!bubbleEl || !bubbleEl.isConnected) {
      bubbleEl = document.createElement("div");
      bubbleEl.id = "context-gloss-bubble";
      bubbleEl.className = "ctx-bubble";
      bubbleEl.setAttribute("role", "dialog");
      bubbleEl.setAttribute("aria-label", "语境速查");
      if (supportsPopover()) bubbleEl.setAttribute("popover", "manual");
      document.body.appendChild(bubbleEl);

      bubbleEl.addEventListener("click", (event) => {
        const btn = event.target instanceof Element ? event.target.closest("[data-ctx-action]") : null;
        if (!btn) return;
        event.preventDefault();
        event.stopPropagation();
        const act = btn.dataset.ctxAction;
        if (act === "speak") {
          const w = btn.dataset.word || currentHit?.word || "";
          if (w) speakText?.(w);
        } else if (act === "open-word") {
          const w = btn.dataset.word || currentHit?.word || "";
          close({ immediate: true });
          if (w) openWordLayer?.(w, { relation: "语境速查", origin: "句中长按" });
        } else if (act === "retry") {
          if (currentHit) void fetchAndRender(currentHit, { skipCache: true });
        }
      });
    }
  }

  function showHighlight(rect, { pressing = false } = {}) {
    ensureElements();
    highlightEl.style.left = `${Math.round(rect.left - 4)}px`;
    highlightEl.style.top = `${Math.round(rect.top - 2)}px`;
    highlightEl.style.width = `${Math.round(rect.width + 8)}px`;
    highlightEl.style.height = `${Math.round(rect.height + 4)}px`;
    highlightEl.classList.toggle("is-pressing", Boolean(pressing));
    highlightEl.classList.add("is-visible");
  }

  function hideHighlight() {
    if (!highlightEl) return;
    highlightEl.classList.remove("is-visible", "is-pressing");
  }

  function positionBubble(rect) {
    if (!bubbleEl || !rect) return;
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const pad = 14;
    const maxW = Math.min(308, vw - pad * 2);
    bubbleEl.style.maxWidth = `${maxW}px`;

    const measuredH = Math.max(108, bubbleEl.offsetHeight || 136);
    const measuredW = Math.min(maxW, Math.max(216, bubbleEl.offsetWidth || maxW));
    const spaceBelow = vh - rect.bottom - 14;
    const placeTop = spaceBelow < measuredH + 12 && rect.top > measuredH + 22;

    const anchorCenterX = rect.left + rect.width / 2;
    let left = Math.round(anchorCenterX - measuredW / 2);
    left = Math.max(pad, Math.min(vw - measuredW - pad, left));
    const top = placeTop
      ? Math.max(pad, Math.round(rect.top - measuredH - 11))
      : Math.min(vh - measuredH - pad, Math.round(rect.bottom + 11));

    const caretX = Math.max(20, Math.min(measuredW - 20, Math.round(anchorCenterX - left)));
    bubbleEl.dataset.placement = placeTop ? "top" : "bottom";
    bubbleEl.style.left = `${left}px`;
    bubbleEl.style.top = `${top}px`;
    bubbleEl.style.setProperty("--caret-x", `${caretX}px`);
  }

  function renderBubbleContent({ status = "loading", word = "", data = null, error = "" }) {
    if (!bubbleEl) return;
    const tr = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    const displayWord = data?.word || word;
    const pos = data?.pos || "";

    const headHtml = `
      <div class="ctx-bubble-head">
        <div class="ctx-bubble-title">
          <strong class="ctx-bubble-word notranslate" translate="no" lang="en">${esc(displayWord)}</strong>
          ${pos ? `<span class="ctx-bubble-pos notranslate" translate="no" lang="en">${esc(pos)}</span>` : ""}
        </div>
        <div class="ctx-bubble-tools">
          <button class="ctx-tool-btn" type="button" data-ctx-action="speak" data-word="${attr(displayWord)}" aria-label="${attr(tr("朗读"))}" title="${attr(tr("朗读"))}">${icon("volume")}</button>
          <button class="ctx-tool-btn" type="button" data-ctx-action="open-word" data-word="${attr(displayWord)}" aria-label="${attr(tr("查看完整词条"))}" title="${attr(tr("查看完整词条"))}">${icon("arrowUpRight")}</button>
        </div>
      </div>`;

    let bodyHtml = "";
    if (status === "loading") {
      bodyHtml = `
        <div class="ctx-bubble-loading" role="status">
          <span class="ctx-pulse-dot" aria-hidden="true"></span>
          <span>${esc(tr("正在结合语境速查…"))}</span>
        </div>`;
    } else if (status === "error") {
      bodyHtml = `
        <p class="ctx-bubble-error">${esc(error || tr("语境气泡暂时加载失败"))}</p>
        <div class="ctx-bubble-foot">
          <button class="ctx-retry-btn" type="button" data-ctx-action="retry">${esc(tr("重试"))}</button>
        </div>`;
    } else if (data) {
      const pureEn = isPureEnglish();
      const useEnglish = pureEn || Boolean(state.settings?.l2First);
      const meaning = useEnglish
        ? (data.meaningEn || pureEnText(data.meaning) || (pureEn ? "" : data.meaning) || tr("查看完整词条"))
        : (data.meaning || data.meaningEn || tr("查看完整词条"));
      const note = useEnglish
        ? (data.noteEn || (pureEn ? pureEnText(data.note) : ""))
        : (data.note || "");
      bodyHtml = `
        <p class="ctx-bubble-meaning${useEnglish ? " is-en" : ""}"${useEnglish ? ' lang="en"' : ""}>${esc(meaning)}</p>
        ${data.collocation ? `<div class="ctx-bubble-pattern"><span class="ctx-pattern-text notranslate" translate="no" lang="en">${esc(data.collocation)}</span></div>` : ""}
        ${note ? `<p class="ctx-bubble-note"${useEnglish ? ' lang="en"' : ""}>${esc(note)}</p>` : ""}`;
    }

    bubbleEl.innerHTML = `<div class="ctx-bubble-inner">${headHtml}${bodyHtml}</div>`;
    if (currentHit?.rect) positionBubble(currentHit.rect);
  }

  function findLocalFallback(word) {
    const key = normalizeWord(word);
    const entry = cacheGetWord?.(key) || DATA?.words?.[key] || DATA?.lexicon?.[key] || null;
    if (!entry) return null;
    const pureEn = isPureEnglish();
    const meaningZh = String(entry.translation || "").trim();
    const meaningEn = pureEnText(entry.short || entry.translation || "");
    if (!meaningZh && !meaningEn) return null;
    return normalizeBubblePayload({
      word: entry.word || word,
      pos: entry.pos || "",
      meaning: meaningZh || meaningEn,
      meaningEn,
      collocation: "",
      note: pureEn ? "" : "未配置模型，已显示本地释义",
      noteEn: ""
    }, word, { pureEn });
  }

  async function fetchAndRender(hit, { skipCache = false } = {}) {
    const pureEn = isPureEnglish();
    const cacheKey = `${pureEn ? "p" : "b"}|${normalizeWord(hit.word)}|${hit.sentence.slice(0, 140)}`;
    if (!skipCache && cache.has(cacheKey)) {
      renderBubbleContent({ status: "done", word: hit.word, data: cache.get(cacheKey) });
      return;
    }

    if (!hasModelConfig?.()) {
      const local = findLocalFallback(hit.word);
      if (local) {
        cachePut(cacheKey, local);
        renderBubbleContent({ status: "done", word: hit.word, data: local });
      } else {
        renderBubbleContent({ status: "error", word: hit.word, error: "未配置模型 API，可点右上角查看词条" });
      }
      return;
    }

    activeAbort?.abort();
    const ac = new AbortController();
    activeAbort = ac;
    const seq = ++activeSeq;
    renderBubbleContent({ status: "loading", word: hit.word });

    try {
      const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
      const system = pureEn
        ? window.TALK_PROMPTS.contextBubblePureEn
        : window.TALK_PROMPTS.contextBubble;
      const raw = await llm.requestJson({
        settings: cfg,
        system,
        user: { task: "contextBubble", word: hit.word, sentence: hit.sentence },
        maxTokens: 260,
        timeoutMs: 25_000,
        signal: ac.signal,
        label: "语境气泡",
        disableThinking: true,
        temperature: 0.2,
        retries: 0
      });
      if (seq !== activeSeq || !isBubbleVisible) return;
      const normalized = normalizeBubblePayload(raw, hit.word, { pureEn });
      cachePut(cacheKey, normalized);
      renderBubbleContent({ status: "done", word: hit.word, data: normalized });
    } catch (err) {
      if (err?.name === "AbortError" || seq !== activeSeq || !isBubbleVisible) return;
      const fallback = findLocalFallback(hit.word);
      if (fallback) {
        renderBubbleContent({ status: "done", word: hit.word, data: fallback });
        return;
      }
      renderBubbleContent({ status: "error", word: hit.word, error: "语境气泡暂时加载失败" });
    }
  }

  function open(hit) {
    ensureElements();
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
    currentHit = hit;
    isBubbleVisible = true;
    showHighlight(hit.rect, { pressing: false });

    bubbleEl.removeAttribute("data-closing");
    renderBubbleContent({ status: "loading", word: hit.word });

    if (supportsPopover()) {
      try {
        if (!bubbleEl.matches(":popover-open")) bubbleEl.showPopover();
      } catch (_) {
        bubbleEl.classList.add("is-fallback-open");
      }
    } else {
      bubbleEl.classList.add("is-fallback-open");
    }

    positionBubble(hit.rect);
    window.requestAnimationFrame(() => {
      if (!isBubbleVisible || !bubbleEl) return;
      bubbleEl.dataset.open = "1";
      positionBubble(hit.rect);
    });

    void fetchAndRender(hit);
  }

  function close({ immediate = false } = {}) {
    activeAbort?.abort();
    activeAbort = null;
    activeSeq += 1;
    currentHit = null;
    hideHighlight();
    if (!bubbleEl || !isBubbleVisible) return false;
    isBubbleVisible = false;
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
    delete bubbleEl.dataset.open;
    const finishHide = () => {
      closeTimer = 0;
      if (!bubbleEl || isBubbleVisible) return;
      bubbleEl.removeAttribute("data-closing");
      bubbleEl.classList.remove("is-fallback-open");
      if (supportsPopover()) {
        try {
          if (bubbleEl.matches(":popover-open")) bubbleEl.hidePopover();
        } catch (_) { /* ignore */ }
      }
    };
    if (immediate) {
      finishHide();
    } else {
      bubbleEl.setAttribute("data-closing", "");
      closeTimer = window.setTimeout(finishHide, 190);
    }
    return true;
  }

  function clearPress() {
    if (!press) return;
    if (press.visualTimer) window.clearTimeout(press.visualTimer);
    if (press.triggerTimer) window.clearTimeout(press.triggerTimer);
    if (!isBubbleVisible) hideHighlight();
    press = null;
  }

  const onPointerDown = (event) => {
    if (event.button && event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (isBubbleVisible) {
      if (target && bubbleEl?.contains(target)) return;
      close();
    }
    clearPress();
    const hit = resolveEnglishWordHit(event.target, event.clientX, event.clientY);
    if (!hit) return;

    const p = {
      hit,
      x: event.clientX,
      y: event.clientY,
      visualTimer: 0,
      triggerTimer: 0
    };
    press = p;

    p.visualTimer = window.setTimeout(() => {
      if (press !== p) return;
      showHighlight(hit.rect, { pressing: true });
    }, HOLD_VISUAL_MS);

    p.triggerTimer = window.setTimeout(() => {
      if (press !== p) return;
      press = null;
      suppressContextUntil = Date.now() + 750;
      onSuppressClick(700);
      try { window.getSelection?.()?.removeAllRanges?.(); } catch (_) { /* ignore */ }
      tapFeedback();
      open(hit);
    }, HOLD_TRIGGER_MS);
  };

  const onPointerMove = (event) => {
    if (!press) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_CANCEL_PX) {
      clearPress();
    }
  };

  const onPointerEnd = () => {
    clearPress();
  };

  const onContextMenu = (event) => {
    if (press || Date.now() < suppressContextUntil) {
      event.preventDefault();
    }
  };

  const onScroll = (event) => {
    if (press) clearPress();
    if (!isBubbleVisible) return;
    if (event.target instanceof Element && bubbleEl?.contains(event.target)) return;
    close();
  };

  document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  document.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
  document.addEventListener("pointerup", onPointerEnd, { capture: true, passive: true });
  document.addEventListener("pointercancel", onPointerEnd, { capture: true, passive: true });
  document.addEventListener("contextmenu", onContextMenu, { capture: true });
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });

  return {
    isOpen: () => isBubbleVisible,
    open,
    close,
    destroy() {
      clearPress();
      close({ immediate: true });
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("pointermove", onPointerMove, { capture: true });
      document.removeEventListener("pointerup", onPointerEnd, { capture: true });
      document.removeEventListener("pointercancel", onPointerEnd, { capture: true });
      document.removeEventListener("contextmenu", onContextMenu, { capture: true });
      document.removeEventListener("scroll", onScroll, { capture: true });
    }
  };
}
