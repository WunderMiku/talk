/* ============================================================
   talk. — Bottom sheet shell, word quick sheet & cache dashboard
   ============================================================ */

import {
  $,
  esc,
  attr,
  rich,
  normalizeWord,
  highlightPlain,
  posAbbr,
  posLabel,
  isPureEnglish,
  pureEnText
} from "../core/utils.js";
import { icon } from "../core/icons.js";
import { relationGloss } from "./word.js";
import { bilingualText } from "../model/normalize.js";

export function createSheetController({
  state,
  overlayRoot,
  data: DATA,
  reduceMotion,
  updateScrollLock,
  flushSettingsDraft,
  onSheetClose = () => {},
  renderSettingsContent,
  wordCacheStats,
  wordCacheEstimate,
  getAudioStats,
  getStorageEstimate,
  formatBytes,
  clearWordStore,
  clearAudioCache,
  exportWordCache,
  refreshCacheBorders,
  activeWordData,
  schedulePrefetch,
  toast
}) {
  let sheetAnimToken = 0;

  function renderSheetBackMarkup(backAction, backLabel) {
    if (!backAction) return "";
    return `<button class="sheet-head-back" type="button" data-action="${attr(backAction)}" aria-label="${attr(backLabel)}">${icon("arrowLeft")}<span>${esc(backLabel)}</span></button>`;
  }

  function syncSheetHead(sheet, { kicker, title, backAction, backLabel }) {
    sheet.setAttribute("aria-label", title);
    const kickerEl = $(".sheet-head .mono", sheet);
    if (kickerEl) kickerEl.textContent = kicker;
    const titleEl = $(".sheet-title", sheet);
    if (titleEl) titleEl.textContent = title;
    const head = $(".sheet-head", sheet);
    if (!head) return;
    const oldBack = $(".sheet-head-back", head);
    if (backAction) {
      if (oldBack) {
        oldBack.dataset.action = backAction;
        oldBack.setAttribute("aria-label", backLabel);
        const span = $("span", oldBack);
        if (span) span.textContent = backLabel;
      } else {
        head.insertAdjacentHTML("afterbegin", renderSheetBackMarkup(backAction, backLabel));
      }
    } else if (oldBack) {
      oldBack.remove();
    }
  }

  // The shell (.sheet-backdrop + .sheet) is created once and parked (hidden)
  // between uses; only #sheet-scroll content is rebuilt on every open.
  function openSheetShell({ kicker, title, reuse = false, backAction = "", backLabel = "返回" }) {
    state.sheetOpenedAt = performance.now();
    if (state.sheetCloseTimer) {
      window.clearTimeout(state.sheetCloseTimer);
      state.sheetCloseTimer = null;
    }
    let backdropEl = $(".sheet-backdrop", overlayRoot);
    let sheetEl = $(".sheet", overlayRoot);
    const hasShell = Boolean(backdropEl && sheetEl && $("#sheet-scroll", overlayRoot));
    const parked = hasShell && sheetEl.hidden;

    if (hasShell && !parked) {
      // Visible (or mid-close) shell: keep it in place, never replay the entry animation.
      sheetAnimToken += 1;
      syncSheetHead(sheetEl, { kicker, title, backAction, backLabel });
      if (!reuse) resetSheetBody(sheetEl);
      if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(sheetEl);
      state.sheetOpen = true;
      updateScrollLock();
      backdropEl.classList.add("show");
      sheetEl.classList.add("show");
      return;
    }

    const token = ++sheetAnimToken;
    if (!hasShell) {
      overlayRoot.innerHTML = `
      <div class="sheet-backdrop" data-action="close-sheet"></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="${attr(title)}" tabindex="-1">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-head">
          ${renderSheetBackMarkup(backAction, backLabel)}
          <div class="sheet-head-left">
            <span class="mono">${esc(kicker)}</span>
            <h2 class="sheet-title">${esc(title)}</h2>
          </div>
          <button class="sheet-close" type="button" data-action="close-sheet" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="sheet-scroll" id="sheet-scroll" data-lenis-prevent></div>
      </section>`;
      backdropEl = $(".sheet-backdrop", overlayRoot);
      sheetEl = $(".sheet", overlayRoot);
      bindSheetDragDismiss(sheetEl, backdropEl);
    } else {
      syncSheetHead(sheetEl, { kicker, title, backAction, backLabel });
      resetSheetBody(sheetEl);
      backdropEl.hidden = false;
      sheetEl.hidden = false;
    }
    if (window.TALK_I18N?.isEnglish && sheetEl) window.TALK_I18N.apply(sheetEl);

    state.sheetOpen = true;
    updateScrollLock();
    requestAnimationFrame(() => {
      if (token !== sheetAnimToken) return;
      requestAnimationFrame(() => {
        if (token !== sheetAnimToken) return;
        backdropEl?.classList.add("show");
        sheetEl?.classList.add("show");
        sheetEl?.focus({ preventScroll: true });
      });
    });
  }

  function resetSheetBody(sheet) {
    // Per-use modifier classes (tone-*, translation-detail-sheet, ...) never leak between uses.
    sheet.className = sheet.classList.contains("show") ? "sheet show" : "sheet";
    const scroller = $("#sheet-scroll", sheet);
    if (scroller) {
      scroller.replaceChildren();
      scroller.scrollTop = 0;
    }
  }

  function parkSheetShell() {
    const backdrop = $(".sheet-backdrop", overlayRoot);
    const sheet = $(".sheet", overlayRoot);
    if (!backdrop || !sheet) {
      overlayRoot.replaceChildren();
      return;
    }
    backdrop.classList.remove("show");
    sheet.className = "sheet";
    sheet.style.transform = "";
    backdrop.style.opacity = "";
    const scroller = $("#sheet-scroll", sheet);
    if (scroller) scroller.replaceChildren();
    backdrop.hidden = true;
    sheet.hidden = true;
  }

  function bindSheetDragDismiss(sheet, backdrop) {
    if (!sheet || sheet.dataset.dragBound === "1") return;
    sheet.dataset.dragBound = "1";
    let activePointerId = null;
    let startY = 0;
    let startX = 0;
    let startAt = 0;
    let dragging = false;
    let lastDy = 0;
    let sheetHeight = 400; // cached once per gesture; pointermove never reads layout
    let rafId = 0;

    // One write per frame: translate + scrim opacity are coalesced into a single rAF.
    const paint = () => {
      rafId = 0;
      const y = lastDy >= 0 ? lastDy : -Math.min(28, Math.abs(lastDy) * 0.18);
      sheet.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      if (backdrop && lastDy >= 0) {
        const progress = Math.min(1, lastDy / (sheetHeight * 0.85));
        backdrop.style.opacity = String(Math.max(0.15, 1 - progress * 0.85));
      }
    };

    const cancelPaint = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const resetTransform = () => {
      cancelPaint();
      sheet.classList.remove("is-dragging");
      sheet.style.transform = "";
      if (backdrop) backdrop.style.opacity = "";
    };

    sheet.addEventListener("pointerdown", (e) => {
      if (activePointerId !== null) return; // multi-touch guard
      if (e.button && e.button !== 0) return;
      if (e.target.closest("button, a, input, textarea, select, label, summary, [contenteditable]")) return;
      const inHeader = Boolean(e.target.closest(".sheet-handle, .sheet-head"));
      const scroller = $("#sheet-scroll", sheet);
      const atTop = !scroller || scroller.scrollTop <= 0;
      if (!inHeader && !atTop) return;
      activePointerId = e.pointerId;
      startY = e.clientY;
      startX = e.clientX;
      startAt = performance.now();
      dragging = false;
      lastDy = 0;
      sheetHeight = Math.max(240, sheet.offsetHeight || 400);
    });

    sheet.addEventListener("pointermove", (e) => {
      if (e.pointerId !== activePointerId) return;
      const dy = e.clientY - startY;
      const dx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(dy) < 7) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          activePointerId = null;
          return;
        }
        const inHeader = Boolean(e.target.closest?.(".sheet-handle, .sheet-head"));
        if (dy < 0 && !inHeader) {
          // Let inner scroll container scroll downward naturally.
          activePointerId = null;
          return;
        }
        dragging = true;
        sheet.classList.add("is-dragging");
        try { sheet.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      }
      // Downward tracks 1:1; upward past rest applies rubber-band damping (friction over hard stop).
      lastDy = dy;
      if (!rafId) rafId = window.requestAnimationFrame(paint);
    });

    const finishDrag = (e, canceled = false) => {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (!dragging) return;
      dragging = false;
      try { sheet.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      const elapsed = Math.max(16, performance.now() - startAt);
      const velocity = lastDy / elapsed; // px/ms
      const shouldDismiss = !canceled && (lastDy > Math.min(140, sheetHeight * 0.28) || (lastDy > 48 && velocity > 0.45));
      if (shouldDismiss) {
        // Hand over from the dragged position: flush the last offset, restore the
        // transition and let closeSheet() glide to the closed state (no snap-back).
        cancelPaint();
        paint();
        sheet.classList.remove("is-dragging");
        closeSheet({ fromDrag: true });
        return;
      }
      resetTransform();
    };

    sheet.addEventListener("pointerup", (e) => finishDrag(e, false));
    sheet.addEventListener("pointercancel", (e) => finishDrag(e, true));
  }

  function closeSheet({ immediate = false, fromDrag = false } = {}) {
    const shellEl = $(".sheet", overlayRoot);
    if (!state.sheetOpen && (!shellEl || shellEl.hidden)) return;
    sheetAnimToken += 1;
    if (state.settingsOpen) flushSettingsDraft();
    state.settingsOpen = false;
    state.settingsSubView = "";
    state.providerDraft = null;
    state.providerStatus = null;
    onSheetClose?.();
    state.sheetOpen = false;
    state.sheetStack = [];
    updateScrollLock();
    const backdrop = $(".sheet-backdrop", overlayRoot);
    const sheet = $(".sheet", overlayRoot);
    if (immediate) {
      if (state.sheetCloseTimer) {
        window.clearTimeout(state.sheetCloseTimer);
        state.sheetCloseTimer = null;
      }
      parkSheetShell();
      return;
    }
    backdrop?.classList.remove("show");
    sheet?.classList.remove("show");
    if (fromDrag) {
      // Inline drag offsets would pin the sheet; release them so the CSS
      // transition carries it from the finger position to the closed state.
      if (sheet) sheet.style.transform = "";
      if (backdrop) backdrop.style.opacity = "";
    }
    if (state.sheetCloseTimer) window.clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = window.setTimeout(() => {
      parkSheetShell();
      state.sheetCloseTimer = null;
    }, 300);
  }

  function sheetBackButton() {
    if (state.sheetStack.length <= 1) return "";
    return `<button class="sheet-back" type="button" data-action="sheet-back">${icon("arrowLeft")} 返回</button>`;
  }

  function wordSheetContent(payload) {
    const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    const pureEn = mode === "pure-en";
    const entry = payload.entry || null;
    const context = payload.context || null;
    const word = payload.word || entry?.word || "";
    const ipa = payload.ipa || entry?.phonetic || "";
    const pos = payload.pos || entry?.pos || "";
    const rawShort = context?.meaning || entry?.short || payload.gloss || "这个词来自当前词条的关联词。";
    const short = pureEn ? (pureEnText(context?.meaning) || pureEnText(entry?.short) || pureEnText(payload.gloss) || "Related word from the current entry.") : rawShort;
    const translation = pureEn ? pureEnText(entry?.translation) : (entry?.translation || "");
    const family = payload.family || context?.family || entry?.family || [];
    const synonyms = payload.synonyms || context?.synonyms || entry?.synonyms || [];
    const antonyms = payload.antonyms || context?.antonyms || entry?.antonyms || [];
    const example = context?.example || (entry?.examples && entry.examples[0]) || null;
    const isStub = !entry && !context;
    const canOpen = entry || context;

    const relGroup = (label, items) => items.length ? `
      <div class="sheet-section">
        <span class="sheet-section-label">${esc(label)}</span>
        <div class="sheet-rel-row">
          ${items.map((item) => {
            const g = relationGloss(item, DATA);
            const showG = mode === "zh" ? (item.gloss || g) : g;
            return `
            <button class="sheet-rel" type="button" data-action="sheet-word" data-word="${attr(item.word)}" data-gloss="${attr(g)}" data-pos="${attr(posAbbr(item.pos))}">
              ${esc(item.word)} ${showG ? `<small${pureEn ? "" : " data-l2-mask"}>${esc(showG)}</small>` : ""}
            </button>`;
          }).join("")}
        </div>
      </div>` : "";
    const ctxText = context ? (pureEn ? (pureEnText(context.meaning) || pureEnText(context.meaningZh) || short) : (context.meaningZh || context.meaning || short)) : "";
    const ctxWhy = context ? bilingualText(context.why, context.whyEn, mode) : "";
    const entryNote = entry ? bilingualText(entry.note, entry.noteEn, mode) : "";
    const exZh = pureEn ? "" : (example?.zh || "");

    return `
      <div class="sheet-content">
        ${sheetBackButton()}
        <div class="sheet-word-head">
          <div>
            <h3 class="sheet-word">${esc(word)}</h3>
            <div class="sheet-sub">
              ${ipa ? `<span class="ipa">${esc(ipa)}</span>` : ""}
              ${pos ? `<span class="pos-pill">${esc(posLabel(pos))}</span>` : ""}
            </div>
          </div>
          <button class="speak-btn" type="button" data-action="speak" data-text="${attr(word)}">${icon("volume")}</button>
        </div>
        ${context ? "" : `<p class="sheet-definition"${!pureEn && translation && short ? " data-l2-mask" : ""}>${esc(pureEn ? (short || translation) : (translation || short))}</p>`}
        ${!pureEn && translation && short && !context ? `<p class="sheet-translation">${esc(short)}</p>` : ""}
        ${context ? `
          <div class="sheet-context">
            <span class="mono">在本句中</span>
            <p${pureEn ? "" : " data-l2-mask"}>${esc(ctxText)}</p>
            ${!pureEn && context.meaningZh && context.meaning ? `<span class="sheet-context-en">${esc(context.meaning)}</span>` : ""}
            ${ctxWhy ? `<span class="sheet-context-why"${pureEn ? "" : " data-l2-mask"}>${esc(ctxWhy)}</span>` : ""}
          </div>` : ""}
        ${relGroup("同根词", family)}
        ${relGroup("近义词", synonyms)}
        ${relGroup("反义词", antonyms)}
        ${example?.en ? `
          <div class="sheet-section">
            <span class="sheet-section-label">例句</span>
            <div class="sheet-example">
              <p>${highlightPlain(example.en, word)}</p>
              ${exZh ? `<span data-l2-mask>${esc(exZh)}</span>` : ""}
            </div>
          </div>` : ""}
        ${isStub ? `<div class="sheet-note">${icon("info")}<span>演示词条。连接模型后可补全。</span></div>` : ""}
        ${entryNote && !context ? `<div class="sheet-note"${pureEn ? "" : " data-l2-mask"}>${icon("sparkle")}<span>${rich(entryNote)}</span></div>` : ""}
        <div class="sheet-actions">
          <button class="btn btn-primary" type="button" data-action="full-entry" data-word="${attr(word)}">${icon("arrowUpRight")} ${canOpen ? "查看完整词条" : "去查这个词"}</button>
          <button class="btn btn-secondary" type="button" data-action="close-sheet">关闭</button>
        </div>
      </div>`;
  }

  function renderSheetContent() {
    const holder = $("#sheet-scroll");
    if (!holder) return;
    const payload = state.sheetStack[state.sheetStack.length - 1];
    if (!payload) return;
    holder.innerHTML = wordSheetContent(payload);
    holder.scrollTop = 0;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(holder);
    const content = $(".sheet-content", holder);
    if (content && !reduceMotion) {
      content.animate(
        [
          { opacity: 0, transform: "translateY(12px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 360, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
    }
  }

  function openWordSheet(word, options = {}) {
    const key = normalizeWord(word);
    const entry = DATA.words[key] || null;
    const stub = !entry ? DATA.lexicon[key] : null;
    const payload = {
      word,
      entry: entry || (stub ? { word, ...stub } : null),
      gloss: options.gloss || "",
      pos: options.pos || "",
      ipa: options.ipa || "",
      context: options.context || null
    };
    state.sheetStack = [payload];
    openSheetShell({ kicker: "单词详解", title: "词义速览" });
    renderSheetContent();
  }

  function pushSheetWord(button) {
    const word = button.dataset.word || "";
    if (!word) return;
    const key = normalizeWord(word);
    const entry = DATA.words[key] || null;
    const stub = !entry ? DATA.lexicon[key] : null;
    state.sheetStack.push({
      word,
      entry: entry || (stub ? { word, ...stub } : null),
      gloss: button.dataset.gloss || "",
      pos: button.dataset.pos || "",
      ipa: "",
      context: null
    });
    renderSheetContent();
  }

  function goBackInSheet() {
    if (state.sheetStack.length > 1) {
      state.sheetStack.pop();
      renderSheetContent();
    }
  }

  async function renderCacheContent() {
    const holder = $("#sheet-scroll");
    if (!holder) return;
    const token = sheetAnimToken;
    const words = wordCacheStats({ limit: 24 });
    const average = words.count ? words.bytes / words.count : 2600;
    const recent = words.entries;
    const [audio, quotaEst] = await Promise.all([
      getAudioStats(),
      getStorageEstimate ? getStorageEstimate() : Promise.resolve({ usage: 0, quota: 0, persisted: false })
    ]);
    if (token !== sheetAnimToken || !state.sheetOpen || !holder.isConnected) return;
    const dateLocale = window.TALK_I18N?.isEnglish ? "en-US" : "zh-CN";
    const totalBytes = words.bytes + audio.bytes;
    const quotaText = quotaEst.quota > 0
      ? `本机可用配额 ${formatBytes(quotaEst.quota)}${quotaEst.persisted ? " · 已开启持久化" : ""}；书库、词条、寻词与精读均存 IndexedDB。`
      : "只存本机 IndexedDB；导出不含音频。";
    holder.innerHTML = `
      <div class="sheet-content" id="cache-dashboard">
        <p class="settings-intro">${quotaText}</p>
        <div class="cache-summary-grid">
          <div class="cache-summary-card">
            <span class="cache-summary-label">词条</span>
            <strong>${words.count}</strong>
            <span>${formatBytes(words.bytes)} · 永久保留</span>
          </div>
          <div class="cache-summary-card">
            <span class="cache-summary-label">语音</span>
            <strong>${audio.count}</strong>
            <span>${formatBytes(audio.bytes)}</span>
          </div>
          <div class="cache-summary-card accent">
            <span class="cache-summary-label">合计</span>
            <strong>${formatBytes(totalBytes)}</strong>
            <span>${words.backend}</span>
          </div>
        </div>
        <p class="cache-estimate" id="cache-estimate">平均 ${formatBytes(average)}/词条 · 词条、句子、寻词、翻译与精读均不限数量与时长，仅在手动清空时删除。</p>
        <div class="cache-list-head">
          <span class="settings-subhead">已缓存词条</span>
          <span class="mono">${words.count} 条</span>
        </div>
        ${recent.length ? `<div class="cache-word-list">
          ${recent.map((entry) => entry.kind === "chunk"
            ? `<button class="cache-word-item" type="button" data-action="lookup" data-type="chunk" data-query="${attr(entry.word)}">
                <span><strong>${esc(entry.word)}</strong><small>意群 · ${esc(entry.detail)} · ${formatBytes(entry.bytes)}</small></span>
                <span class="cache-word-date">${entry.at ? new Date(entry.at).toLocaleDateString(dateLocale, { month: "numeric", day: "numeric" }) : "—"}</span>
              </button>`
            : `<button class="cache-word-item" type="button" data-action="word" data-word="${attr(entry.word)}">
                <span><strong>${esc(entry.word)}</strong><small>${esc(entry.detail)} · ${formatBytes(entry.bytes)}</small></span>
                <span class="cache-word-date">${entry.at ? new Date(entry.at).toLocaleDateString(dateLocale, { month: "numeric", day: "numeric" }) : "—"}</span>
              </button>`).join("")}
        </div>` : `<p class="field-hint">还没有缓存词条。查一个模型词条后，它会出现在这里。</p>`}
        ${words.count > recent.length ? `<p class="field-hint">只显示最近 ${recent.length} 条，共 ${words.count} 条。</p>` : ""}
        <div class="cache-actions">
          <button class="btn btn-secondary cache-action-btn" type="button" data-action="export-word-cache">导出 JSON</button>
          <button class="btn btn-secondary cache-action-btn" type="button" data-action="import-word-cache">导入 JSON</button>
          <button class="link-btn" type="button" data-action="clear-word-cache">清空词条</button>
          <button class="link-btn" type="button" data-action="clear-sentence-cache">清空句子</button>
          <button class="link-btn" type="button" data-action="clear-audio-cache">清空语音</button>
          <input id="word-cache-file" type="file" accept="application/json,.json" hidden />
        </div>
      </div>`;
    holder.scrollTop = 0;
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(holder);
  }

  function refreshCacheUi() {
    if ($("#cache-dashboard")) {
      void renderCacheContent();
    } else if (state.sheetOpen && $("#sheet-scroll .settings-sheet")) {
      renderSettingsContent();
    }
  }

  function openCacheSheet() {
    const fromSettings = Boolean(state.settingsOpen);
    if (fromSettings) state.settingsSubView = "cache";
    openSheetShell({
      kicker: "本机数据",
      title: "缓存与空间",
      reuse: Boolean(state.sheetOpen),
      backAction: fromSettings ? "settings-back" : "",
      backLabel: "返回设置"
    });
    void renderCacheContent();
  }

  const actions = {
    "sheet-back"({ event }) {
      event.preventDefault();
      goBackInSheet();
    },
    "close-sheet"({ event, target }) {
      event.preventDefault();
      if (target.classList.contains("sheet-backdrop") && performance.now() - state.sheetOpenedAt < 480) return;
      closeSheet();
    },
    "open-cache"({ event }) {
      event.preventDefault();
      openCacheSheet();
    },
    async "clear-word-cache"({ event }) {
      event.preventDefault();
      await clearWordStore();
      refreshCacheBorders();
      const active = activeWordData();
      if (active) schedulePrefetch(active);
      refreshCacheUi();
      toast("词条缓存已清除");
    },
    "export-word-cache"({ event }) {
      event.preventDefault();
      exportWordCache();
    },
    "import-word-cache"({ event }) {
      event.preventDefault();
      $("#word-cache-file")?.click();
    },
    async "clear-audio-cache"({ event }) {
      event.preventDefault();
      const msg = window.TALK_I18N?.t ? window.TALK_I18N.t("清空所有已生成的语音缓存？") : "清空所有已生成的语音缓存？";
      if (!window.confirm(msg)) return;
      await clearAudioCache();
      refreshCacheUi();
      toast("语音缓存已清空");
    }
  };

  return {
    openSheetShell,
    closeSheet,
    openWordSheet,
    pushSheetWord,
    goBackInSheet,
    openCacheSheet,
    renderCacheContent,
    refreshCacheUi,
    actions
  };
}
