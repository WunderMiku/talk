/* ============================================================
   talk. — Nested exploration layers, native L1 push stack, wordbook rapid swipe deck
   & full-screen context-first deck quiz (0-token 1-sentence default + opt-in AI quiz)
   ============================================================ */

import {
  $,
  $$,
  esc,
  attr,
  shorten,
  normalizeWord,
  chunkSlug,
  tapFeedback
} from "../core/utils.js";
import { icon } from "../core/icons.js";
import {
  nowMs,
  roundMs,
  recentLongTasks,
  recordPerfTrace,
  setPerfContextTag,
  wordPerfShape
} from "../core/diagnostics.js";
import { ensureWord, ensureChunk, missingCacheLang } from "../model/normalize.js";
import { attachDeckSwipeGesture } from "../features/wordbook-deck.js";
import { buildDeckQuizQuestion, aiQuizCacheKey, applyAiQuizPayload } from "../features/deck-quiz.js";
import { deckQuizPageHtml, deckQuizSummaryHtml } from "./deck-quiz-view.js";

export function uniqueWords(items, exclude = "") {
  const skip = normalizeWord(exclude);
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const word = typeof item === "string" ? item : item?.word;
    const key = normalizeWord(word);
    if (!key || key === skip || seen.has(key)) continue;
    seen.add(key);
    out.push(String(word));
  }
  return out;
}

function siblingsFor(data, exclude = "") {
  if (!data) return [];
  return uniqueWords([
    ...(data.family || []),
    ...(data.synonyms || []),
    ...(data.antonyms || []),
    ...(data.related || [])
  ], exclude).slice(0, 8);
}

export function createLayerController({
  state,
  layerRoot,
  data: DATA,
  reduceMotion,
  modelTimeoutText,
  layerTopbar,
  loadingBody,
  wordPage,
  chunkPage,
  sentencePage,
  getWord,
  getSentence,
  cacheGetWord,
  cacheGetChunk,
  cacheGetSentence,
  readAllRecords,
  readAllSentenceRecords,
  exportAllRecords,
  exportAllSentenceRecords,
  persistSettings,
  sentenceLevelOf,
  sentenceKey,
  activeProfile,
  applyProfileToSettings,
  hasModelConfig,
  lookupWordDeduped,
  modelLookup,
  supplementEntryLang,
  parseSavedEntry,
  addHistory,
  closeSheet,
  enhanceWordColumns,
  syncWordSubrows,
  applyCacheDisplay,
  refreshCacheBorders,
  schedulePrefetch,
  updateCacheCorner,
  hideCacheCorner,
  updateScrollLock,
  syncAllSaveButtons = () => {},
  abortReverseStream = () => {},
  speakText,
  stopSpeech,
  toast
}) {
  let deckSpeakTimer = 0;

  function cancelDeckAutoSpeak() {
    if (deckSpeakTimer) {
      window.clearTimeout(deckSpeakTimer);
      deckSpeakTimer = 0;
    }
    stopSpeech?.();
  }

  function scheduleDeckAutoSpeak(record, text, { isSwipe = false } = {}) {
    cancelDeckAutoSpeak();
    const clean = String(text || "").trim();
    if (!clean || !state.settings?.deckAutoSpeak || typeof speakText !== "function") return;
    const expectedToken = record.deck?.token;
    const delayMs = isSwipe ? 420 : 240;
    deckSpeakTimer = window.setTimeout(() => {
      deckSpeakTimer = 0;
      if (!record?.el?.isConnected) return;
      if (state.wordLayers[state.wordLayers.length - 1] !== record) return;
      if (record.deck && record.deck.token !== expectedToken) return;
      if (!state.settings?.deckAutoSpeak) return;
      void speakText(clean, null, state.settings, { silent: true });
    }, delayMs);
  }

  function syncLayerStickyTitle(record) {
    if (!record?.el?.isConnected) return;
    const ctx = $(".topbar-context", record.el);
    if (!ctx) return;
    let sticky = $(".topbar-sticky-word", ctx);
    const label = String(record.word || record.query || "").trim();
    if (!sticky && label) {
      sticky = document.createElement("strong");
      sticky.className = "topbar-sticky-word";
      sticky.setAttribute("aria-hidden", "true");
      ctx.appendChild(sticky);
    }
    if (sticky && sticky.textContent !== label) sticky.textContent = label;
  }

  function attachLayerScrollTitle(scroll, layer, record) {
    let scrollRaf = 0;
    let wasPastHero = false;
    const update = () => {
      scrollRaf = 0;
      if (!layer.isConnected) return;
      const pastHero = scroll.scrollTop > 88;
      if (pastHero === wasPastHero) return;
      wasPastHero = pastHero;
      if (pastHero) syncLayerStickyTitle(record);
      layer.classList.toggle("is-scrolled", pastHero);
    };
    const onScroll = () => {
      if (!scrollRaf) scrollRaf = window.requestAnimationFrame(update);
    };
    scroll.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      scroll.removeEventListener("scroll", onScroll);
    };
  }

  function attachLayerEdgeBack(layer, record) {
    const EDGE_BAND = 28;
    const FLUID_CURVE = "cubic-bezier(0.32, 0.72, 0, 1)";
    let tracking = false;
    let lockedX = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let startAt = 0;
    let width = 390;
    let rafId = 0;
    let underEl = null;
    let underBar = null;

    const resolveUnderSurface = () => {
      const idx = state.wordLayers.indexOf(record);
      if (idx > 0) return state.wordLayers[idx - 1]?.el || null;
      if (record.push) return document.getElementById("screen");
      return null;
    };

    const resolveUnderBar = () => (record.push && state.wordLayers.indexOf(record) === 0 ? document.querySelector(".app > .module-bar") : null);

    const clearUnderStyle = (el, spring = false) => {
      if (!el) return;
      if (spring && !reduceMotion) {
        el.style.transition = `transform 300ms ${FLUID_CURVE}, filter 260ms ${FLUID_CURVE}`;
      } else {
        el.style.transition = "";
      }
      el.style.transform = "";
      el.style.filter = "";
      if (spring && !reduceMotion) {
        window.setTimeout(() => {
          if (el.isConnected && !tracking) el.style.transition = "";
        }, 320);
      }
    };

    const resetVisual = (spring = true) => {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      layer.classList.remove("is-edge-dragging");
      if (spring && !reduceMotion) {
        layer.style.transition = `transform 300ms ${FLUID_CURVE}`;
      } else {
        layer.style.transition = "none";
      }
      layer.style.transform = "";
      clearUnderStyle(underEl, spring);
      clearUnderStyle(underBar, spring);
      underEl = null;
      underBar = null;
      const scrim = $(".layer-scrim", layerRoot);
      if (scrim) scrim.style.opacity = "";
      if (spring && !reduceMotion) {
        window.setTimeout(() => {
          if (layer.isConnected && !tracking) layer.style.transition = "";
        }, 320);
      }
    };

    const onTouchStart = (event) => {
      if (record.deck || layer.classList.contains("is-closing")) return;
      if (state.wordLayers[state.wordLayers.length - 1] !== record) return;
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (touch.clientX > EDGE_BAND) return;
      tracking = true;
      lockedX = false;
      startX = touch.clientX;
      startY = touch.clientY;
      lastDx = 0;
      startAt = performance.now();
      width = layer.clientWidth || window.innerWidth || 390;
      underEl = resolveUnderSurface();
      underBar = resolveUnderBar();
    };

    const onTouchMove = (event) => {
      if (!tracking) return;
      if (event.touches.length !== 1) {
        tracking = false;
        resetVisual(true);
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!lockedX) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 7 && absY < 7) return;
        if (dx > 0 && absX > absY * 1.15) {
          lockedX = true;
          layer.classList.add("is-edge-dragging");
          layer.style.transition = "none";
          if (underEl) underEl.style.transition = "none";
          if (underBar) underBar.style.transition = "none";
        } else {
          tracking = false;
          underEl = null;
          underBar = null;
          return;
        }
      }
      if (event.cancelable) event.preventDefault();
      lastDx = Math.max(0, dx);
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!tracking || !lockedX) return;
          const progress = Math.min(1, lastDx / Math.max(240, width));
          layer.style.transform = `translate3d(${lastDx.toFixed(1)}px, 0, 0)`;
          if (underEl) {
            const parallax = (-26 * (1 - progress)).toFixed(2);
            const bright = (0.92 + 0.08 * progress).toFixed(3);
            underEl.style.transform = `translate3d(${parallax}%, 0, 0)`;
            underEl.style.filter = `brightness(${bright})`;
            if (underBar) {
              underBar.style.transform = `translate3d(${parallax}%, 0, 0)`;
              underBar.style.filter = `brightness(${bright})`;
            }
          }
          const scrim = $(".layer-scrim", layerRoot);
          if (scrim) scrim.style.opacity = Math.max(0, 1 - progress).toFixed(3);
        });
      }
    };

    const finish = (cancelled) => {
      if (!tracking) return;
      tracking = false;
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (!lockedX) {
        underEl = null;
        underBar = null;
        return;
      }
      lockedX = false;
      const dt = Math.max(16, performance.now() - startAt);
      const velocity = lastDx / dt;
      const shouldPop = !cancelled && (lastDx >= Math.min(110, width * 0.28) || (lastDx >= 42 && velocity >= 0.45));
      if (!shouldPop) {
        resetVisual(true);
        return;
      }
      const prevUnder = underEl;
      const prevBar = underBar;
      underEl = null;
      underBar = null;
      layer.classList.remove("is-edge-dragging");
      const scrim = $(".layer-scrim", layerRoot);
      if (scrim) scrim.style.opacity = "";
      try { window.TalkHaptics?.tick?.(8); } catch (_) { /* no-op */ }
      if (reduceMotion) {
        layer.style.transition = "none";
        layer.style.transform = "";
        clearUnderStyle(prevUnder, false);
        clearUnderStyle(prevBar, false);
        popWordLayer({ fromSwipe: true });
        return;
      }
      layer.style.transition = `transform 280ms ${FLUID_CURVE}`;
      layer.style.transform = `translate3d(${Math.round(width)}px, 0, 0)`;
      clearUnderStyle(prevUnder, true);
      clearUnderStyle(prevBar, true);
      popWordLayer({ fromSwipe: true });
    };

    const onTouchEnd = () => finish(false);
    const onTouchCancel = () => finish(true);

    layer.addEventListener("touchstart", onTouchStart, { passive: true });
    layer.addEventListener("touchmove", onTouchMove, { passive: false });
    layer.addEventListener("touchend", onTouchEnd, { passive: true });
    layer.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      layer.removeEventListener("touchstart", onTouchStart);
      layer.removeEventListener("touchmove", onTouchMove);
      layer.removeEventListener("touchend", onTouchEnd);
      layer.removeEventListener("touchcancel", onTouchCancel);
    };
  }
  function currentLayerData() {
    if (state.wordLayers.length) return state.wordLayers[state.wordLayers.length - 1].data;
    if (state.route.name === "word") return getWord(state.route);
    return null;
  }

  function currentLayerOrigin() {
    if (state.wordLayers.length) return state.wordLayers[state.wordLayers.length - 1].word;
    if (state.route.name === "word") return getWord(state.route)?.word || "当前词条";
    if (state.route.name === "sentence") return "句子";
    return "Talk";
  }

  function sentenceSiblings(exclude = "") {
    const sentence = getSentence(state.route);
    return uniqueWords(sentence?.keyWords?.map((item) => item.word) || [], exclude).slice(0, 8);
  }

  function makeMiniWord(word, options, origin, relation) {
    const key = normalizeWord(word);
    const stub = DATA.lexicon[key] || {};
    const gloss = options.gloss || stub.gloss || "";
    const zh = options.zh || stub.zh || "";
    const context = options.context || null;
    const siblings = options.siblings || [];
    const shortMeaning = context?.meaning || gloss || "";
    const chineseMeaning = context?.meaningZh || zh || "";
    if (!shortMeaning && !chineseMeaning) return null;
    return ensureWord({
      word,
      phonetic: options.ipa || stub.phonetic || "",
      pos: options.pos || stub.pos || "",
      level: "—",
      register: "common",
      short: shortMeaning,
      translation: chineseMeaning || shortMeaning,
      note: context?.why || "",
      noteEn: context?.whyEn || "",
      senses: [{
        zh: chineseMeaning || shortMeaning,
        en: shortMeaning,
        tag: "关联词"
      }],
      family: [],
      synonyms: [],
      antonyms: [],
      examples: [],
      collocations: [],
      related: siblings,
      origin: null,
      context
    });
  }

  function layerLoadingPage(word, origin, relation, depth) {
    return `
      ${layerTopbar({ title: word, origin, relation, depth })}
      ${loadingBody(word, "word", { statusText: "正在生成完整词条" })}`;
  }

  function layerConnectPage(word, origin, relation, depth) {
    return `
      ${layerTopbar({ title: word, origin, relation, depth })}
      <main class="result-page state-page layer-state">
        <div class="state-orb lavender reveal" style="--d:0">✦</div>
        <h1 class="state-title reveal" style="--d:0.3">还没生成过这个词。</h1>
        <p class="state-copy reveal" style="--d:0.5">Talk 的词义由模型实时生成。连接模型后，<b>${esc(word)}</b> 会补全中文释义、音标、同根词、近反义词和词源。</p>
        <span class="state-query reveal" style="--d:0.7">${esc(shorten(word, 70))}</span>
        <div class="state-actions reveal" style="--d:0.9">
          <button class="btn btn-primary" type="button" data-action="settings">${icon("wand")} 连接模型</button>
          <button class="btn btn-secondary" type="button" data-action="layer-back">返回</button>
        </div>
      </main>`;
  }

  function layerErrorPage(word, origin, relation, depth, message) {
    return `
      ${layerTopbar({ title: word, origin, relation, depth })}
      <main class="result-page state-page layer-state">
        <div class="state-orb coral reveal" style="--d:0">!</div>
        <h1 class="state-title reveal" style="--d:0.3">这一层没生成出来。</h1>
        <p class="state-copy reveal" style="--d:0.5">模型没有完成这个子词条。可以重试，或检查模型设置。</p>
        ${message ? `<div class="error-detail reveal" style="--d:0.7">${esc(shorten(message, 260))}</div>` : ""}
        <div class="state-actions reveal" style="--d:0.8">
          <button class="btn btn-primary" type="button" data-action="retry-layer">${icon("refresh")} 重试这一层</button>
          <button class="btn btn-secondary" type="button" data-action="settings">${icon("settings")} 模型设置</button>
        </div>
      </main>`;
  }

  let scrimRemoveTimer = 0;
  let clearAllLayersTimer = 0;

  function cancelLayerCleanupTimers() {
    if (scrimRemoveTimer) {
      window.clearTimeout(scrimRemoveTimer);
      scrimRemoveTimer = 0;
    }
    if (clearAllLayersTimer) {
      window.clearTimeout(clearAllLayersTimer);
      clearAllLayersTimer = 0;
    }
  }

  function ensureLayerScrim() {
    cancelLayerCleanupTimers();
    let scrim = $(".layer-scrim", layerRoot);
    if (!scrim) {
      scrim = document.createElement("div");
      scrim.className = "layer-scrim";
      layerRoot.appendChild(scrim);
      requestAnimationFrame(() => scrim.classList.add("show"));
    } else if (!scrim.classList.contains("show")) {
      requestAnimationFrame(() => scrim.classList.add("show"));
    }
    return scrim;
  }

  const pendingRevealRafs = new WeakMap();

  function cancelDeferredReveal(container) {
    const id = container ? pendingRevealRafs.get(container) : 0;
    if (id) {
      window.cancelAnimationFrame(id);
      pendingRevealRafs.delete(container);
    }
  }

  /**
   * Unified surface renderer shared by initial layer mount and async hydration.
   * Ensures data-page, reveal state, widescreen word columns, and cache borders
   * are always applied through one single code path.
   */
  function mountResultSurface(container, { kind = "word", content = "", animate = false, deferReveal = false, perf = null } = {}) {
    if (!container) return;
    cancelDeferredReveal(container);
    const t0 = perf ? nowMs() : 0;
    container.innerHTML = content;
    const t1 = perf ? nowMs() : 0;
    const revealNodes = container.querySelectorAll(".reveal, .reveal-item");
    if (!deferReveal || reduceMotion) {
      revealNodes.forEach((node) => {
        node.dataset.revealQueued = "1";
        node.classList.add("is-in");
      });
    } else {
      revealNodes.forEach((node) => {
        node.dataset.revealQueued = "1";
      });
      const raf1 = window.requestAnimationFrame(() => {
        if (!container.isConnected) {
          pendingRevealRafs.delete(container);
          return;
        }
        const raf2 = window.requestAnimationFrame(() => {
          pendingRevealRafs.delete(container);
          if (!container.isConnected) return;
          container.querySelectorAll(".reveal:not(.is-in), .reveal-item:not(.is-in)").forEach((node) => {
            node.classList.add("is-in");
          });
          syncWordSubrows(container);
        });
        pendingRevealRafs.set(container, raf2);
      });
      pendingRevealRafs.set(container, raf1);
    }
    const t2 = perf ? nowMs() : 0;
    enhanceWordColumns(container);
    const t3 = perf ? nowMs() : 0;
    applyCacheDisplay();
    refreshCacheBorders(container);
    const t4 = perf ? nowMs() : 0;
    if (container.isConnected && container.scrollTop !== 0) container.scrollTop = 0;
    if (perf) {
      perf.mParse = roundMs(t1 - t0);
      perf.mRev = roundMs(t2 - t1);
      perf.mCol = roundMs(t3 - t2);
      perf.mBdr = roundMs(t4 - t3);
      perf.hlen = Math.round((String(content || "").length / 1024) * 10) / 10;
      perf.nodes = container.getElementsByTagName("*").length;
    }
    const owner = (state.wordLayers || []).find((r) => r.el === container.parentElement);
    if (owner?.deck) syncDeckModePill(owner);
    if (animate && !reduceMotion) {
      const first = $(".sheet-content, .result-page", container);
      if (first) {
        first.animate(
          [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "translateY(0)" }
          ],
          { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
        );
      }
    }
  }

  /* Only the top layer is on screen; everything below it is a 14px strip of
     background. Emptying those pages keeps long "word chains" from piling up
     full entries in the document. The markup is kept on the record and put
     back when the user walks back up the stack. */
  function shelveLayersBelow() {
    if (!state.wordLayers.length) return;
    const top = state.wordLayers[state.wordLayers.length - 1];
    state.wordLayers.forEach((layer) => {
      if (layer === top || layer.shelved || layer.loading || !layer.data || layer.kind === "reverse") return;
      const scroll = $(".layer-scroll", layer.el);
      if (!scroll) return;
      layer.scrollTop = scroll.scrollTop;
      if (scroll.childElementCount) layer.content = scroll.innerHTML;
      scroll.replaceChildren();
      layer.shelved = true;
    });
  }

  function restoreLayerContent(record) {
    if (!record?.shelved) return;
    const scroll = $(".layer-scroll", record.el);
    if (!scroll) return;
    record.shelved = false;
    scroll.innerHTML = record.content || "";
    // The layer already played its entrance once; restoring it should not
    // replay a cascade the reader has already seen.
    scroll.querySelectorAll(".reveal, .reveal-item").forEach((element) => element.classList.add("is-in"));
    enhanceWordColumns(scroll);
    applyCacheDisplay();
    refreshCacheBorders(scroll);
    syncAllSaveButtons?.();
    const offset = record.scrollTop || 0;
    scroll.scrollTop = offset;
    requestAnimationFrame(() => {
      scroll.scrollTop = offset;
    });
  }

  function mountWordLayer({ word, query, data, origin, relation, depth, content, options = {}, kind = "word", immediate = false, push = false }) {
    cancelLayerCleanupTimers();
    const layerKind = kind || "word";
    const layer = document.createElement("section");
    layer.className = push ? "word-layer is-push-layer" : "word-layer";
    layer.dataset.page = layerKind;
    layer.dataset.layerKind = layerKind;
    layer.style.setProperty("--depth", String(depth));
    layer.style.zIndex = String(2 + depth);
    layer.tabIndex = -1;
    layer.setAttribute("role", "region");
    layer.setAttribute("aria-label", `${word} 词条，第 ${depth} 层`);
    const scroll = document.createElement("div");
    scroll.className = "layer-scroll";
    layer.appendChild(scroll);
    const shouldDeferReveal = !immediate && !reduceMotion && layerKind !== "loading";
    mountResultSurface(scroll, { kind: layerKind, content, animate: false, deferReveal: shouldDeferReveal, perf: options.perf || null });

    const tApp0 = options.perf ? nowMs() : 0;
    if (push) layerRoot.classList.add("has-push-layer");
    ensureLayerScrim();
    const previous = state.wordLayers[state.wordLayers.length - 1];
    if (previous) {
      previous.el.classList.add("is-behind");
      previous.el.setAttribute("aria-hidden", "true");
    }

    layerRoot.appendChild(layer);
    const tApp1 = options.perf ? nowMs() : 0;
    const record = {
      el: layer,
      kind: layerKind,
      word,
      query: query || word,
      content,
      data: data || null,
      origin,
      relation,
      depth,
      options,
      push: Boolean(push),
      loading: layerKind === "loading" || (!data && !push),
      error: null
    };
    record.destroyScrollTitle = attachLayerScrollTitle(scroll, layer, record);
    record.destroyEdgeBack = attachLayerEdgeBack(layer, record);
    syncLayerStickyTitle(record);
    state.wordLayers.push(record);
    shelveLayersBelow();
    updateScrollLock();
    if (options.perf) {
      options.perf.mApp = roundMs(tApp1 - tApp0);
      options.perf.mHook = roundMs(nowMs() - tApp1);
    }
    if (!push) {
      if (data && layerKind === "word") schedulePrefetch(data);
      else if (record.loading) updateCacheCorner(false, typeof window !== "undefined" && window.TALK_I18N?.t ? window.TALK_I18N.t("正在生成本层词条") : "正在生成本层词条");
    }

    if (immediate) {
      layer.classList.add("is-open");
      const tSub0 = options.perf ? nowMs() : 0;
      syncWordSubrows(layer);
      if (options.perf) options.perf.subrow = roundMs(nowMs() - tSub0);
      if (typeof options.onOpenStart === "function") {
        try { options.onOpenStart(record); } catch (_) { /* no-op */ }
      }
      if (typeof options.onPerfSettled === "function") {
        try { options.onPerfSettled(record); } catch (_) { /* no-op */ }
      }
    } else {
      // Let frame 1 paint the initial off-screen transform without forcing a synchronous
      // layout inside the click handler, then trigger the GPU slide-in on the next frame.
      requestAnimationFrame(() => {
        if (!layer.isConnected || layer.classList.contains("is-closing")) return;
        if (options.perf) options.perf.raf1 = roundMs(nowMs() - options.perf.tClick);
        requestAnimationFrame(() => {
          if (!layer.isConnected || layer.classList.contains("is-closing")) return;
          if (options.perf) options.perf.raf2 = roundMs(nowMs() - options.perf.tClick);
          layer.classList.add("is-open");
          if (typeof options.onOpenStart === "function") {
            try { options.onOpenStart(record); } catch (_) { /* no-op */ }
          }
          const tSub0 = options.perf ? nowMs() : 0;
          syncWordSubrows(layer);
          if (options.perf) options.perf.subrow = roundMs(nowMs() - tSub0);
          if (typeof options.onPerfSettled === "function") {
            window.setTimeout(() => {
              try { options.onPerfSettled(record); } catch (_) { /* no-op */ }
            }, 0);
          }
          window.setTimeout(() => {
            if (layer.isConnected && !layer.classList.contains("is-closing") && state.wordLayers[state.wordLayers.length - 1] === record) {
              layer.focus({ preventScroll: true });
            }
          }, 360);
        });
      });
    }
    return record;
  }

  function maybeSupplementLayer(record, kind, query, data) {
    if (!record || !data || data.source === "demo" || !hasModelConfig() || typeof supplementEntryLang !== "function") return;
    const lang = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    if (!missingCacheLang(kind, data, lang)) return;
    void supplementEntryLang(kind, query, data, lang)
      .then((enriched) => {
        if (!enriched || !record.el?.isConnected || record.el.classList.contains("is-closing") || !state.wordLayers.includes(record)) return;
        const next = kind === "word"
          ? { ...(ensureWord(enriched) || enriched), context: record.data?.context || data.context, related: (enriched.related?.length ? enriched.related : record.data?.related) }
          : kind === "chunk"
            ? (ensureChunk(enriched) || enriched)
            : enriched;
        record.data = next;
        const meta = { origin: record.origin, relation: record.relation, depth: record.depth, query: record.query };
        const html = kind === "word"
          ? wordPage(next, meta)
          : kind === "chunk"
            ? chunkPage(next, meta)
            : sentencePage(next, meta);
        replaceLayerContent(record, html);
      })
      .catch(() => {});
  }

  function replaceLayerContent(record, content) {
    if (!record?.el?.isConnected) return;
    const scroll = $(".layer-scroll", record.el);
    if (!scroll) return;
    record.content = content;
    record.shelved = false;
    mountResultSurface(scroll, {
      kind: record.kind || "word",
      content,
      animate: true,
      deferReveal: !reduceMotion && !record.loading
    });
  }

  async function hydrateLayerWithModel(record) {
    if (!record || !record.el.isConnected) return;
    const expectedToken = record.deck?.token;
    if (!hasModelConfig()) {
      replaceLayerContent(record, layerConnectPage(record.word, record.origin, record.relation, record.depth));
      return;
    }
    record.loading = true;
    record.error = null;
    replaceLayerContent(record, layerLoadingPage(record.word, record.origin, record.relation, record.depth));
    try {
      const result = await lookupWordDeduped(record.word);
      if (!record.el.isConnected || record.el.classList.contains("is-closing") || !state.wordLayers.includes(record) || record.deck?.token !== expectedToken) return;
      let data = ensureWord(result.data);
      if (!data) throw new Error("模型返回的词条为空。");
      if (record.options?.context) data = { ...data, context: record.options.context };
      if (!data.related?.length && record.options?.siblings?.length) {
        data.related = record.options.siblings.slice(0, 6);
      }
      record.data = data;
      record.word = data.word;
      record.loading = false;
      if (record.pushRoute) record.pushRoute.result = data;
      if (record.push && state.wordLayers[state.wordLayers.length - 1] === record && state.route) {
        state.route.result = data;
      }
      record.el.setAttribute("aria-label", `${data.word} 词条，第 ${record.depth} 层`);
      addHistory("word", data.word);
      const layerMeta = record.push ? null : {
        origin: record.origin,
        relation: record.relation,
        depth: record.depth,
        query: record.query
      };
      replaceLayerContent(record, wordPage(data, layerMeta));
      if (state.wordLayers[state.wordLayers.length - 1] === record) {
        schedulePrefetch(data);
        scheduleDeckAutoSpeak(record, data.word);
      }
    } catch (error) {
      if (!record.el.isConnected || record.el.classList.contains("is-closing") || !state.wordLayers.includes(record) || record.deck?.token !== expectedToken) return;
      const message = error?.name === "AbortError"
        ? `${modelTimeoutText}，已中断。`
        : String(error?.message || "模型请求失败。");
      record.loading = false;
      record.error = message;
      if (state.wordLayers[state.wordLayers.length - 1] === record) {
        updateCacheCorner(false, "本层词条未缓存");
      }
      replaceLayerContent(record, layerErrorPage(record.word, record.origin, record.relation, record.depth, message));
    }
  }

  async function openWordLayer(word, options = {}) {
    const key = normalizeWord(word);
    const displayWord = String(word || "").trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").replace(/[.,!?;:]+$/g, "").trim() || key;
    if (!key) return;
    if (state.sheetOpen) closeSheet({ immediate: true });

    const depth = state.wordLayers.length + 1;
    const origin = options.origin || currentLayerOrigin();
    const relation = options.relation || "相关词";
    const entry = DATA.words[key];
    const siblings = options.siblings !== undefined
      ? options.siblings
      : (state.route.name === "sentence" && !state.wordLayers.length
          ? sentenceSiblings(key)
          : siblingsFor(currentLayerData(), key));
    const layerOptions = { ...options, siblings };

    const tStart = nowMs();
    const tCache0 = nowMs();
    let data = entry ? ensureWord(entry) : null;
    if (!data) {
      const cached = cacheGetWord(key);
      if (cached) data = cached;
    }
    const cacheMs = roundMs(nowMs() - tCache0);
    if (data) {
      setPerfContextTag(`layer:${data.word}`);
      if (options.context) data = { ...data, context: options.context };
      if (!data.related?.length && siblings.length) data.related = siblings.slice(0, 6);
      addHistory("word", data.word);
      const tHtml0 = nowMs();
      const html = wordPage(data, { origin, relation, depth, query: key });
      const htmlMs = roundMs(nowMs() - tHtml0);
      const perf = {
        tClick: tStart,
        cache: cacheMs,
        html: htmlMs,
        mount: 0,
        raf1: 0,
        raf2: 0,
        subrow: 0
      };
      const shape = wordPerfShape(data);
      const tMount0 = nowMs();
      const rec = mountWordLayer({
        word: data.word,
        data,
        origin,
        relation,
        depth,
        options: {
          ...layerOptions,
          perf,
          onPerfSettled: () => {
            const total = roundMs(nowMs() - tStart);
            const slow = total >= 250 || perf.mount >= 100 || perf.raf1 >= 180;
            const lt = slow ? recentLongTasks(4500) : [];
            const mDetail = perf.nodes
              ? ` [p=${perf.mParse} r=${perf.mRev} c=${perf.mCol} b=${perf.mBdr} a=${perf.mApp} h=${perf.mHook} ${perf.hlen}k/${perf.nodes}n]`
              : "";
            recordPerfTrace(
              "perf.layer",
              `${data.word} [layer·${entry ? "builtin" : "cache"}·d${depth}] total=${total}ms sync=${perf.sync} (cache=${perf.cache} html=${perf.html} mount=${perf.mount}${mDetail}) raf1=${perf.raf1} raf2=${perf.raf2}${lt.length ? ` lt=${lt.slice(-3).join(",")}` : ""}`,
              { word: data.word, depth, relation, total, ...perf, shape, ...(lt.length ? { lt } : {}) },
              { warn: slow, delayMs: 450 }
            );
          }
        },
        content: html
      });
      perf.mount = roundMs(nowMs() - tMount0);
      perf.sync = roundMs(nowMs() - tStart);
      maybeSupplementLayer(rec, "word", data.word, data);
      scheduleDeckAutoSpeak(rec, data.word);
      return;
    }

    const hasLocalMini = Boolean(DATA.lexicon[key] || options.gloss || options.context?.meaning);
    if (!hasModelConfig()) {
      if (hasLocalMini) {
        const mini = makeMiniWord(word, { ...options, siblings }, origin, relation);
        if (mini) {
          const rec = mountWordLayer({
            word: mini.word,
            data: mini,
            origin,
            relation,
            depth,
            options: layerOptions,
            content: wordPage(mini, { origin, relation, depth })
          });
          scheduleDeckAutoSpeak(rec, mini.word);
          return;
        }
      }
      mountWordLayer({
        word: key,
        data: null,
        origin,
        relation,
        depth,
        options: layerOptions,
        content: layerConnectPage(key, origin, relation, depth)
      });
      return;
    }

    const record = mountWordLayer({
      word: displayWord,
      query: displayWord,
      data: null,
      origin,
      relation,
      depth,
      options: layerOptions,
      content: layerLoadingPage(displayWord, origin, relation, depth)
    });
    await hydrateLayerWithModel(record);
  }

  async function hydrateChunkLayer(record, phrase) {
    if (!record || !record.el?.isConnected) return;
    const expectedToken = record.deck?.token;
    const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
    if (!hasModelConfig(cfg)) {
      replaceLayerContent(record, layerConnectPage(phrase, record.origin, record.relation, record.depth));
      return;
    }
    record.loading = true;
    replaceLayerContent(record, layerLoadingPage(phrase, record.origin, record.relation, record.depth));
    try {
      const result = await modelLookup(phrase, "chunk", cfg);
      if (!state.wordLayers.includes(record) || record.el?.classList.contains("is-closing") || record.deck?.token !== expectedToken) return;
      const chunkData = ensureChunk(result.data);
      if (!chunkData) throw new Error("模型返回的意群为空");
      record.data = chunkData;
      record.word = chunkData.chunk;
      record.loading = false;
      if (record.pushRoute) record.pushRoute.result = chunkData;
      if (record.push && state.wordLayers[state.wordLayers.length - 1] === record && state.route) {
        state.route.result = chunkData;
      }
      addHistory("chunk", chunkData.chunk);
      const layerMeta = record.push ? null : { origin: record.origin, relation: record.relation, depth: record.depth };
      replaceLayerContent(record, chunkPage(chunkData, layerMeta));
    } catch (error) {
      if (!state.wordLayers.includes(record) || record.el?.classList.contains("is-closing") || record.deck?.token !== expectedToken) return;
      record.loading = false;
      replaceLayerContent(record, layerErrorPage(phrase, record.origin, record.relation, record.depth, error?.message || "意群加载失败"));
    }
  }

  async function openChunkLayer(phrase, options = {}) {
    const clean = String(phrase || "").trim();
    if (!clean) return;
    if (state.sheetOpen) closeSheet({ immediate: true });
    const depth = state.wordLayers.length + 1;
    const origin = options.origin || currentLayerOrigin();
    const relation = options.relation || "意群";
    const slug = chunkSlug(clean);
    let data = !options.skipCache && DATA.chunks?.[slug] ? ensureChunk(DATA.chunks[slug]) : null;
    if (!data && !options.skipCache) {
      const cached = cacheGetChunk(clean);
      if (cached) data = ensureChunk(cached);
    }
    if (data) {
      addHistory("chunk", data.chunk);
      const rec = mountWordLayer({
        word: data.chunk,
        kind: "chunk",
        data,
        origin,
        relation,
        depth,
        options,
        content: chunkPage(data, { origin, relation, depth })
      });
      maybeSupplementLayer(rec, "chunk", data.chunk, data);
      return;
    }
    const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
    if (!hasModelConfig(cfg)) {
      mountWordLayer({
        word: clean,
        kind: "chunk",
        data: null,
        origin,
        relation,
        depth,
        options,
        content: layerConnectPage(clean, origin, relation, depth)
      });
      return;
    }
    const record = mountWordLayer({
      word: clean,
      kind: "chunk",
      data: null,
      origin,
      relation,
      depth,
      options,
      content: layerLoadingPage(clean, origin, relation, depth)
    });
    await hydrateChunkLayer(record, clean);
  }

  async function hydrateSentenceLayer(record, clean) {
    if (!record || !record.el?.isConnected) return;
    const expectedToken = record.deck?.token;
    const titleShort = shorten(clean, 26);
    const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
    if (!hasModelConfig(cfg)) {
      replaceLayerContent(record, layerConnectPage(titleShort, record.origin, record.relation, record.depth));
      return;
    }
    record.loading = true;
    replaceLayerContent(record, layerLoadingPage(titleShort, record.origin, record.relation, record.depth));
    try {
      const result = await modelLookup(clean, "sentence", cfg);
      if (!state.wordLayers.includes(record) || record.el?.classList.contains("is-closing") || record.deck?.token !== expectedToken) return;
      const sentData = result.data;
      if (!sentData) throw new Error("模型返回的拆句为空");
      record.data = sentData;
      record.word = shorten(sentData?.text || clean, 26);
      record.loading = false;
      if (record.pushRoute) record.pushRoute.result = sentData;
      if (record.push && state.wordLayers[state.wordLayers.length - 1] === record && state.route) {
        state.route.result = sentData;
      }
      addHistory("sentence", sentData?.text || clean);
      const layerMeta = record.push ? null : { origin: record.origin, relation: record.relation, depth: record.depth };
      replaceLayerContent(record, sentencePage(sentData, layerMeta));
    } catch (error) {
      if (!state.wordLayers.includes(record) || record.el?.classList.contains("is-closing") || record.deck?.token !== expectedToken) return;
      record.loading = false;
      replaceLayerContent(record, layerErrorPage(titleShort, record.origin, record.relation, record.depth, error?.message || "拆句加载失败"));
    }
  }

  async function openSentenceLayer(text, options = {}) {
    const clean = String(text || "").trim();
    if (!clean) return;
    if (state.sheetOpen) closeSheet({ immediate: true });
    const depth = state.wordLayers.length + 1;
    const origin = options.origin || currentLayerOrigin();
    const relation = options.relation || "拆句";
    const titleShort = shorten(clean, 26);

    const localHit = !options.skipCache
      ? DATA.sentences?.find((item) => String(item.text || "").trim().toLowerCase() === clean.toLowerCase())
      : null;
    if (localHit) {
      addHistory("sentence", localHit.text || clean);
      mountWordLayer({
        word: titleShort,
        query: clean,
        kind: "sentence",
        data: localHit,
        origin,
        relation,
        depth,
        options,
        content: sentencePage(localHit, { origin, relation, depth })
      });
      return;
    }

    const detail = state.settings?.detailLevel || "standard";
    const sKey = await sentenceKey(clean, sentenceLevelOf(state.settings?.sentenceLevel).id, detail);
    const cached = !options.skipCache && sKey ? cacheGetSentence(sKey) : null;
    if (cached) {
      addHistory("sentence", cached.text || clean);
      const rec = mountWordLayer({
        word: titleShort,
        query: clean,
        kind: "sentence",
        data: cached,
        origin,
        relation,
        depth,
        options,
        content: sentencePage(cached, { origin, relation, depth })
      });
      maybeSupplementLayer(rec, "sentence", clean, cached);
      return;
    }

    const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
    if (!hasModelConfig(cfg)) {
      mountWordLayer({
        word: titleShort,
        query: clean,
        kind: "sentence",
        data: null,
        origin,
        relation,
        depth,
        options,
        content: layerConnectPage(titleShort, origin, relation, depth)
      });
      return;
    }

    const record = mountWordLayer({
      word: titleShort,
      query: clean,
      kind: "sentence",
      data: null,
      origin,
      relation,
      depth,
      options,
      content: layerLoadingPage(titleShort, origin, relation, depth)
    });
    await hydrateSentenceLayer(record, clean);
  }

  function hydrateLayer(record) {
    if (!record) return Promise.resolve();
    if (record.kind === "chunk") {
      return hydrateChunkLayer(record, record.query || record.word);
    }
    if (record.kind === "sentence") {
      return hydrateSentenceLayer(record, record.query || record.word);
    }
    return hydrateLayerWithModel(record);
  }

  function openWordLayerFromButton(button) {
    const word = button.dataset.word || "";
    if (!word) return;
    const relation = button.dataset.relation || "相关词";
    const origin = currentLayerOrigin();
    const contextLayer = state.wordLayers[state.wordLayers.length - 1];
    const siblings = state.route.name === "sentence" && !contextLayer
      ? sentenceSiblings(word)
      : siblingsFor(contextLayer?.data || (state.route.name === "word" ? getWord(state.route) : null), word);
    openWordLayer(word, {
      gloss: button.dataset.gloss || "",
      pos: button.dataset.pos || "",
      relation,
      origin,
      siblings
    });
  }

  function openKeyLayer(index, target = null) {
    const topSentenceLayer = [...(state.wordLayers || [])].reverse().find((rec) => rec?.kind === "sentence" && rec.data);
    const sentence = topSentenceLayer?.data || getSentence(state.route);
    if (!sentence) return;
    const wordHint = String(target?.dataset?.word || "").trim().toLowerCase();
    const allPartKws = Array.isArray(sentence.sentences)
      ? sentence.sentences.flatMap((p) => (Array.isArray(p?.keyWords) ? p.keyWords : []))
      : [];
    const partEl = target?.closest?.(".sentence-part");
    const partKws = partEl && Array.isArray(sentence.sentences)
      ? (() => {
          const parts = [...(partEl.parentElement?.querySelectorAll?.(":scope > .sentence-part") || [])];
          const pIdx = parts.indexOf(partEl);
          return Array.isArray(sentence.sentences[pIdx]?.keyWords) ? sentence.sentences[pIdx].keyWords : [];
        })()
      : null;
    const pool = partKws?.length
      ? partKws
      : (Array.isArray(sentence.keyWords) && sentence.keyWords.length ? sentence.keyWords : allPartKws);
    const keyWord = (wordHint && pool.find((item) => String(item?.word || "").toLowerCase() === wordHint))
      || pool[index]
      || sentence.keyWords?.[index]
      || (wordHint && allPartKws.find((item) => String(item?.word || "").toLowerCase() === wordHint));
    if (!keyWord) return;
    const siblingPool = pool.length ? pool : (sentence.keyWords || []);
    openWordLayer(keyWord.word, {
      context: keyWord,
      gloss: keyWord.meaning,
      zh: keyWord.meaningZh,
      ipa: keyWord.phonetic,
      pos: keyWord.pos,
      relation: "重点词",
      origin: "句子",
      siblings: uniqueWords(siblingPool.map((item) => item.word), keyWord.word)
    });
  }

  function resolveDeckEntry(rawTerm) {
    const parsed = parseSavedEntry ? parseSavedEntry(rawTerm) : { kind: "word", text: String(rawTerm || "").trim(), label: String(rawTerm || "").trim() };
    return {
      kind: parsed.kind || "word",
      text: String(parsed.text || "").trim(),
      label: String(parsed.label || parsed.text || "").trim()
    };
  }

  // Resolve the wordbook title for the *current* UI language at render time (by bookId),
  // so language switches and restored snapshots never keep a stale Chinese name.
  function deckDisplayName(deck, fallback = "词汇书库") {
    const tr = (text) => (window.TALK_I18N?.t ? window.TALK_I18N.t(text) : text);
    const wb = window.TALK_WORDBOOKS;
    const book = deck?.bookId && wb?.getBook ? wb.getBook(deck.bookId) : null;
    if (book && typeof wb.displayBookName === "function") return wb.displayBookName(book) || tr(fallback);
    return deck?.bookName ? tr(deck.bookName) : tr(fallback);
  }

  function updateDeckBar(record) {
    if (!record?.deck || !record.el?.isConnected) return;
    const bar = $(".wb-deck-bar", record.el);
    if (!bar) return;
    const { items, index } = record.deck;
    const total = items.length;
    const pct = total > 0 ? Math.round(((index + 1) / total) * 100) : 0;
    const fillEl = $(".wb-deck-progress-fill", bar);
    if (fillEl) fillEl.style.width = `${pct}%`;
    bar.setAttribute("aria-valuenow", String(index + 1));
    bar.setAttribute("aria-valuemax", String(Math.max(1, total)));
    bar.setAttribute("aria-valuetext", `${deckDisplayName(record.deck)} ${index + 1} / ${total}`);
    const syncOffset = () => {
      if (!record.el?.isConnected) return;
      const topbar = $(".topbar", record.el);
      const h = topbar ? Math.round(topbar.offsetHeight) : 0;
      if (h > 0) record.el.style.setProperty("--deck-topbar-h", `${h}px`);
    };
    syncOffset();
    window.requestAnimationFrame(syncOffset);
  }

  function clearDeckAutoAdvance(record) {
    if (record?.deck?.autoAdvanceTimer) {
      window.clearTimeout(record.deck.autoAdvanceTimer);
      record.deck.autoAdvanceTimer = 0;
    }
    if (record?.deck?.prewarmTimer) {
      window.clearTimeout(record.deck.prewarmTimer);
      record.deck.prewarmTimer = 0;
    }
  }

  const AI_QUIZ_CACHE_KEY = "talk.deckQuizAi.v1";
  const AI_QUIZ_CACHE_MAX = 120;
  let aiQuizCacheMem = null;
  const aiQuizInFlight = new Map();

  function loadAiQuizCache() {
    if (aiQuizCacheMem) return aiQuizCacheMem;
    aiQuizCacheMem = new Map();
    try {
      const raw = localStorage.getItem(AI_QUIZ_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        for (const [k, v] of parsed) {
          if (k && v && typeof v === "object") aiQuizCacheMem.set(k, v);
        }
      }
    } catch (_) { /* ignore */ }
    return aiQuizCacheMem;
  }

  function saveAiQuizCache(key, data) {
    const map = loadAiQuizCache();
    map.delete(key);
    map.set(key, data);
    while (map.size > AI_QUIZ_CACHE_MAX) {
      const first = map.keys().next().value;
      map.delete(first);
    }
    try {
      localStorage.setItem(AI_QUIZ_CACHE_KEY, JSON.stringify([...map.entries()]));
    } catch (_) { /* quota */ }
  }

  async function fetchAiQuizData(quiz, activeCtx) {
    const excerpt = activeCtx?.excerpt || "";
    const key = aiQuizCacheKey(quiz.term, excerpt);
    const cache = loadAiQuizCache();
    if (cache.has(key)) return cache.get(key);
    if (aiQuizInFlight.has(key)) return aiQuizInFlight.get(key);
    const callJson = window.__TALK_BRIDGE__?.callModelJSON;
    const prompt = window.TALK_PROMPTS?.deckQuiz;
    if (!hasModelConfig() || typeof callJson !== "function" || !prompt) return null;

    const correctOpt = (quiz.options || []).find((o) => o.correct) || null;
    const p = callJson(
      prompt,
      {
        task: "deckQuiz",
        term: quiz.term,
        kind: quiz.kind,
        pos: quiz.pos || "",
        sentence: excerpt,
        baseZh: correctOpt?.zh || "",
        baseEn: correctOpt?.en || ""
      },
      { maxTokens: 480, temperature: 0.35 }
    ).then((res) => {
      if (res && typeof res === "object" && (res.correct?.zh || res.correct?.en)) {
        saveAiQuizCache(key, res);
        return res;
      }
      return null;
    }).catch(() => null).finally(() => {
      aiQuizInFlight.delete(key);
    });
    aiQuizInFlight.set(key, p);
    return p;
  }

  function prefetchNextAiQuiz(record) {
    if (!record?.deck || !state.settings?.deckQuizAi || !hasModelConfig()) return;
    const nextIdx = record.deck.index + 1;
    if (nextIdx >= record.deck.items.length || !record.deck.corpus) return;
    const nextRaw = record.deck.items[nextIdx];
    const nextEntry = resolveDeckEntry(nextRaw);
    if (!nextEntry.text || nextEntry.kind === "sentence") return;
    const nextQuiz = buildDeckQuizQuestion({
      term: nextEntry.text,
      kind: nextEntry.kind,
      corpus: record.deck.corpus,
      bookItems: record.deck.items,
      lexicon: DATA.lexicon
    });
    void fetchAiQuizData(nextQuiz, nextQuiz.contexts?.[0] || null);
  }

  async function maybeEnhanceQuizWithAi(record) {
    if (!record?.deck || !record.deck.quiz || !state.settings?.deckQuizAi || !hasModelConfig()) return;
    const expectedToken = record.deck.token;
    const baseQuiz = record.deck.quiz;
    const activeCtx = baseQuiz.contexts?.[record.deck.quizState?.activeContextIdx || 0] || null;
    const key = aiQuizCacheKey(baseQuiz.term, activeCtx?.excerpt || "");
    const cached = loadAiQuizCache().get(key);
    if (cached) {
      const merged = applyAiQuizPayload(baseQuiz, cached);
      if (merged) {
        record.deck.quiz = merged;
        record.deck.quizState.aiLoading = false;
        paintDeckQuiz(record, { preserveScroll: true });
      }
      prefetchNextAiQuiz(record);
      return;
    }

    record.deck.quizState.aiLoading = true;
    paintDeckQuiz(record, { preserveScroll: true });
    const aiData = await fetchAiQuizData(baseQuiz, activeCtx);
    if (!record.el?.isConnected || record.el.classList.contains("is-closing") || record.deck?.token !== expectedToken) return;
    record.deck.quizState.aiLoading = false;
    if (aiData && !record.deck.quizState?.chosenId && !record.deck.revealedCard && !record.deck.quizState?.summaryOpen) {
      const merged = applyAiQuizPayload(baseQuiz, aiData);
      if (merged) record.deck.quiz = merged;
    }
    paintDeckQuiz(record, { preserveScroll: true });
    prefetchNextAiQuiz(record);
  }

  function defaultQuizLang() {
    const uiLang = window.TALK_I18N?.lang || "zh";
    return uiLang === "zh" ? "zh" : "en";
  }

  async function ensureDeckCorpus(record, { force = false } = {}) {
    if (!record?.deck) return { readerDocs: [], readerBlocks: [], sentenceRecords: [], wordRecords: [] };
    if (!force && record.deck.corpus) return record.deck.corpus;
    let readerDocs = [];
    let readerBlocks = [];
    try {
      const exported = await window.TALK_READER?.exportSyncData?.();
      readerDocs = Array.isArray(exported?.docs) ? exported.docs : [];
      readerBlocks = Array.isArray(exported?.blocks) ? exported.blocks : [];
    } catch (_) { /* reader unavailable */ }

    const wordMap = new Map();
    const putWordRec = (rec) => {
      const data = rec?.data || rec;
      const w = String(data?.chunk || data?.word || "").trim();
      if (!w) return;
      const k = `${data?.chunk ? "chunk" : "word"}:${w.toLowerCase()}`;
      if (!wordMap.has(k)) wordMap.set(k, { data });
    };
    const readWordRecs = typeof readAllRecords === "function"
      ? readAllRecords
      : (typeof exportAllRecords === "function" ? exportAllRecords : null);
    for (const rec of (readWordRecs ? readWordRecs() : [])) putWordRec(rec);
    for (const w of Object.values(DATA.words || {})) putWordRec({ data: ensureWord(w) });
    for (const c of Object.values(DATA.chunks || {})) putWordRec({ data: ensureChunk(c) });

    const readSentRecs = typeof readAllSentenceRecords === "function"
      ? readAllSentenceRecords
      : (typeof exportAllSentenceRecords === "function" ? exportAllSentenceRecords : null);
    const sentenceRecords = [
      ...(readSentRecs ? readSentRecs() : []),
      ...(Array.isArray(DATA.sentences) ? DATA.sentences.map((s) => ({ data: s })) : [])
    ];

    const corpus = {
      readerDocs,
      readerBlocks,
      sentenceRecords,
      wordRecords: [...wordMap.values()]
    };
    record.deck.corpus = corpus;
    return corpus;
  }

  function syncDeckModePill(record) {
    if (!record?.deck || !record.el?.isConnected) return;
    if (record.el.classList.contains("is-quiz-mode")) return;
    const actionsEl = $(".topbar .top-actions", record.el);
    if (!actionsEl) return;
    actionsEl.querySelectorAll(".dq-topbar-switch").forEach((el) => el.remove());
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dq-pill-btn dq-topbar-switch${record.deck.mode === "quiz" ? " is-active" : ""}`;
    if (record.deck.mode === "quiz") {
      btn.dataset.action = "deck-quiz-back";
      btn.title = "回到语境考题";
      btn.textContent = "回测验";
    } else {
      btn.dataset.action = "deck-toggle-mode";
      btn.title = "切换语境刷词模式";
      btn.textContent = "语境";
    }
    actionsEl.prepend(btn);
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(btn);
  }

  function paintDeckQuiz(record, { preserveScroll = false } = {}) {
    if (!record?.deck || !record.el?.isConnected) return;
    const scrollEl = $(".layer-scroll", record.el);
    if (!scrollEl) return;
    const prevScroll = preserveScroll ? scrollEl.scrollTop : 0;
    const origin = deckDisplayName(record.deck, "词册速刷");
    const total = record.deck.items.length;
    const idx = record.deck.index;
    const relation = `${idx + 1} / ${Math.max(1, total)}`;

    record.el.classList.add("is-quiz-mode");
    record.el.dataset.page = "deck-quiz";
    record.el.dataset.layerKind = "deck-quiz";

    let html = "";
    if (record.deck.quizState?.summaryOpen) {
      const answeredMap = record.deck.session?.answered || new Map();
      let correctCount = 0;
      let readerHits = 0;
      for (const item of answeredMap.values()) {
        if (item.correct) correctCount += 1;
        if (item.fromReader) readerHits += 1;
      }
      html = deckQuizSummaryHtml({
        origin,
        total,
        answeredCount: answeredMap.size,
        correctCount,
        readerHits,
        missedCount: record.deck.session?.missed?.size || 0
      });
    } else {
      html = deckQuizPageHtml({
        origin,
        relation,
        quiz: record.deck.quiz,
        quizState: record.deck.quizState || {},
        quizLang: record.deck.quizLang || defaultQuizLang(),
        autoAdvance: Boolean(state.settings?.deckQuizAutoAdvance),
        aiEnabled: Boolean(state.settings?.deckQuizAi),
        aiLoading: Boolean(record.deck.quizState?.aiLoading),
        isLast: idx >= total - 1
      });
    }
    scrollEl.innerHTML = html;

    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(scrollEl);
    scrollEl.scrollTop = preserveScroll ? prevScroll : 0;
    record.content = html;
    updateDeckBar(record);
  }

  async function renderDeckQuizIntoRecord(record, rawTerm) {
    if (!record?.deck || !record.el?.isConnected) return;
    clearDeckAutoAdvance(record);
    const entry = resolveDeckEntry(rawTerm);
    if (!entry.text || entry.kind === "sentence") {
      record.deck.revealedCard = true;
      await renderDeckCardIntoRecord(record, rawTerm, { animate: false });
      return;
    }

    const expectedToken = record.deck.token;
    const origin = deckDisplayName(record.deck, "词册速刷");
    const relation = `${(record.deck.index ?? 0) + 1} / ${record.deck.items.length || 1}`;
    record.kind = entry.kind;
    record.origin = origin;
    record.relation = relation;
    record.query = entry.text;
    record.word = entry.text;
    record.loading = false;
    record.deck.revealedCard = false;

    const corpus = await ensureDeckCorpus(record);
    if (!record.el.isConnected || record.el.classList.contains("is-closing") || !state.wordLayers.includes(record) || record.deck?.token !== expectedToken) {
      return;
    }

    const quiz = buildDeckQuizQuestion({
      term: entry.text,
      kind: entry.kind,
      corpus,
      bookItems: record.deck.items,
      lexicon: DATA.lexicon
    });
    record.deck.quiz = quiz;
    record.deck.quizState = {
      chosenId: null,
      expanded: false,
      activeContextIdx: 0,
      summaryOpen: false,
      aiLoading: false
    };
    scheduleDeckAutoSpeak(record, entry.text, { isSwipe: Boolean(record.deck?.lastFromSwipe) });
    paintDeckQuiz(record);
    if (state.settings?.deckQuizAi && hasModelConfig()) {
      void maybeEnhanceQuizWithAi(record);
    }
  }

  function deckRenderEnvSig() {
    const lang = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    const theme = typeof window !== "undefined" ? (window.TALK_THEME?.current?.()?.id || "paper") : "paper";
    const l2 = state.settings?.l2First ? "1" : "0";
    return `${lang}|${theme}|${l2}`;
  }

  function scheduleDeckPrewarm(record) {
    if (!record?.deck || !record.el?.isConnected) return;
    if (record.deck.prewarmTimer) {
      window.clearTimeout(record.deck.prewarmTimer);
      record.deck.prewarmTimer = 0;
    }
    const expectedToken = record.deck.token;
    record.deck.prewarmTimer = window.setTimeout(() => {
      record.deck.prewarmTimer = 0;
      if (!record.el?.isConnected || record.deck?.token !== expectedToken || record.deck.mode !== "card") return;
      const items = record.deck.items || [];
      const curIdx = record.deck.index ?? 0;
      const origin = deckDisplayName(record.deck, "词册速刷");
      const envSig = deckRenderEnvSig();
      if (!record.deck.htmlCache) record.deck.htmlCache = new Map();
      const cache = record.deck.htmlCache;
      for (const nIdx of [curIdx + 1, curIdx - 1]) {
        if (nIdx < 0 || nIdx >= items.length) continue;
        const entry = resolveDeckEntry(items[nIdx]);
        if (entry.kind !== "word" || !entry.text) continue;
        const key = normalizeWord(entry.text);
        if (!key) continue;
        const relation = `${nIdx + 1} / ${items.length}`;
        const cacheKey = `${key}|${relation}|${envSig}`;
        if (cache.has(cacheKey)) continue;
        const data = DATA.words[key] ? ensureWord(DATA.words[key]) : cacheGetWord(key);
        if (!data) continue;
        const html = wordPage(data, { origin, relation, depth: record.depth, query: entry.text });
        cache.set(cacheKey, { data, html });
        if (cache.size > 6) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
      }
    }, 90);
  }

  async function renderDeckItemIntoRecord(record, rawTerm, { animate = false, fromSwipe = false } = {}) {
    if (!record?.el?.isConnected) return;
    clearDeckAutoAdvance(record);
    if (record.deck) record.deck.lastFromSwipe = Boolean(fromSwipe);
    if (record.deck?.mode === "quiz" && !record.deck.revealedCard) {
      await renderDeckQuizIntoRecord(record, rawTerm);
      return;
    }
    await renderDeckCardIntoRecord(record, rawTerm, { animate, fromSwipe });
  }

  async function renderDeckCardIntoRecord(record, rawTerm, { animate = false, fromSwipe = false } = {}) {
    if (!record?.el?.isConnected) return;
    record.el.classList.remove("is-quiz-mode");
    const entry = resolveDeckEntry(rawTerm);
    if (!entry.text) return;
    const depth = record.depth;
    const origin = deckDisplayName(record.deck, "词册速刷");
    const relation = `${(record.deck?.index ?? 0) + 1} / ${record.deck?.items?.length || 1}`;
    const expectedToken = record.deck?.token;

    record.kind = entry.kind;
    record.origin = origin;
    record.relation = relation;
    record.query = entry.text;
    record.word = entry.kind === "sentence" ? shorten(entry.text, 26) : entry.text;
    record.data = null;
    record.error = null;
    record.el.dataset.page = entry.kind;
    record.el.dataset.layerKind = entry.kind;
    record.el.setAttribute("aria-label", `${entry.label} ${window.TALK_I18N?.t ? window.TALK_I18N.t("词册速刷") : "词册速刷"}, ${depth}`);
    updateDeckBar(record);
    scheduleDeckAutoSpeak(record, entry.text, { isSwipe: Boolean(fromSwipe) });

    if (entry.kind === "chunk") {
      const slug = chunkSlug(entry.text);
      let data = DATA.chunks?.[slug] ? ensureChunk(DATA.chunks[slug]) : null;
      if (!data) {
        const cached = cacheGetChunk(entry.text);
        if (cached) data = ensureChunk(cached);
      }
      if (data) {
        record.data = data;
        record.word = data.chunk;
        record.loading = false;
        addHistory("chunk", data.chunk);
        const html = chunkPage(data, { origin, relation, depth });
        mountResultSurface($(".layer-scroll", record.el), {
          kind: "chunk",
          content: html,
          animate,
          deferReveal: !reduceMotion
        });
        record.content = html;
        return;
      }
      await hydrateChunkLayer(record, entry.text);
      return;
    }

    if (entry.kind === "sentence") {
      const localHit = DATA.sentences?.find((item) => String(item.text || "").trim().toLowerCase() === entry.text.toLowerCase()) || null;
      let data = localHit;
      if (!data) {
        const detail = state.settings?.detailLevel || "standard";
        const sKey = await sentenceKey(entry.text, sentenceLevelOf(state.settings?.sentenceLevel).id, detail);
        if (!record.el.isConnected || record.el.classList.contains("is-closing") || !state.wordLayers.includes(record) || record.deck?.token !== expectedToken) return;
        if (sKey) data = cacheGetSentence(sKey);
      }
      if (data) {
        record.data = data;
        record.loading = false;
        addHistory("sentence", data.text || entry.text);
        const html = sentencePage(data, { origin, relation, depth });
        mountResultSurface($(".layer-scroll", record.el), {
          kind: "sentence",
          content: html,
          animate,
          deferReveal: !reduceMotion
        });
        record.content = html;
        return;
      }
      await hydrateSentenceLayer(record, entry.text);
      return;
    }

    // Default: word
    const tSwipe0 = nowMs();
    const key = normalizeWord(entry.text);
    const prewarmKey = `${key}|${relation}|${deckRenderEnvSig()}`;
    const prewarmed = record.deck?.htmlCache?.get(prewarmKey) || null;
    const tCache0 = nowMs();
    let data = prewarmed?.data || (DATA.words[key] ? ensureWord(DATA.words[key]) : null);
    if (!data) {
      const cached = cacheGetWord(key);
      if (cached) data = cached;
    }
    const cacheMs = roundMs(nowMs() - tCache0);
    if (data) {
      setPerfContextTag(`deck:${data.word}`);
      record.data = data;
      record.word = data.word;
      record.loading = false;
      addHistory("word", data.word);
      const tHtml0 = nowMs();
      const html = prewarmed?.html || wordPage(data, { origin, relation, depth, query: entry.text });
      const htmlMs = roundMs(nowMs() - tHtml0);
      const mPerf = {};
      const tMount0 = nowMs();
      mountResultSurface($(".layer-scroll", record.el), {
        kind: "word",
        content: html,
        animate,
        deferReveal: !reduceMotion,
        perf: mPerf
      });
      const mountMs = roundMs(nowMs() - tMount0);
      const syncMs = roundMs(nowMs() - tSwipe0);
      const shape = wordPerfShape(data);
      record.content = html;
      scheduleDeckPrewarm(record);
      requestAnimationFrame(() => {
        const raf1 = roundMs(nowMs() - tSwipe0);
        requestAnimationFrame(() => {
          const raf2 = roundMs(nowMs() - tSwipe0);
          const slow = raf2 >= 200 || raf1 >= 120 || syncMs >= 60;
          const lt = slow ? recentLongTasks(4500) : [];
          const mDetail = mPerf.nodes
            ? ` [p=${mPerf.mParse} r=${mPerf.mRev} c=${mPerf.mCol} b=${mPerf.mBdr} ${mPerf.hlen}k/${mPerf.nodes}n]`
            : "";
          recordPerfTrace(
            "perf.swipe",
            `${data.word} [deck·${prewarmed ? "prewarm" : "cache"}${fromSwipe ? "·swipe" : ""}] total=${raf2}ms sync=${syncMs} (cache=${cacheMs} html=${htmlMs} mount=${mountMs}${mDetail}) raf1=${raf1} raf2=${raf2}${lt.length ? ` lt=${lt.slice(-3).join(",")}` : ""}`,
            {
              word: data.word,
              prewarm: Boolean(prewarmed),
              fromSwipe: Boolean(fromSwipe),
              total: raf2,
              sync: syncMs,
              cache: cacheMs,
              html: htmlMs,
              mount: mountMs,
              ...mPerf,
              raf1,
              raf2,
              shape,
              ...(lt.length ? { lt } : {})
            },
            { warn: slow, delayMs: 420 }
          );
        });
      });
      return;
    }

    if (!hasModelConfig()) {
      const mini = makeMiniWord(entry.text, {}, origin, relation);
      if (mini) {
        record.data = mini;
        record.word = mini.word;
        record.loading = false;
        const html = wordPage(mini, { origin, relation, depth });
        mountResultSurface($(".layer-scroll", record.el), {
          kind: "word",
          content: html,
          animate,
          deferReveal: !reduceMotion
        });
        record.content = html;
        return;
      }
      record.loading = false;
      const html = layerConnectPage(entry.text, origin, relation, depth);
      mountResultSurface($(".layer-scroll", record.el), {
        kind: "word",
        content: html,
        animate,
        deferReveal: !reduceMotion
      });
      record.content = html;
      return;
    }

    await hydrateLayerWithModel(record);
  }

  function stepDeckRecord(record, delta, opts = {}) {
    if (!record?.deck || !record.el?.isConnected) return false;
    clearDeckAutoAdvance(record);
    const { items, index } = record.deck;
    const nextIndex = index + Number(delta || 0);
    if (nextIndex < 0) {
      record.deckGesture?.playBoundaryBounce?.("start");
      toast?.("已是词册首词");
      return false;
    }
    if (nextIndex >= items.length) {
      if (record.deck.mode === "quiz" && !record.deck.quizState?.summaryOpen) {
        record.deck.revealedCard = false;
        record.deck.quizState = { ...(record.deck.quizState || {}), summaryOpen: true };
        paintDeckQuiz(record);
        return true;
      }
      record.deckGesture?.playBoundaryBounce?.("end");
      toast?.("已是词册末词");
      return false;
    }
    record.deck.index = nextIndex;
    record.deck.token += 1;
    record.deck.revealedCard = false;
    const fromSwipe = Boolean(opts.fromSwipe);
    void renderDeckItemIntoRecord(record, items[nextIndex], { animate: !fromSwipe, fromSwipe });
    return true;
  }

  function stepActiveDeck(delta) {
    const top = state.wordLayers[state.wordLayers.length - 1];
    if (!top?.deck) return false;
    return stepDeckRecord(top, delta);
  }

  function topDeckRecord() {
    const top = state.wordLayers[state.wordLayers.length - 1];
    return top?.deck && top.el?.isConnected ? top : null;
  }

  function pickDeckQuizOption(record, optId) {
    if (!record?.deck || record.deck.mode !== "quiz" || record.deck.revealedCard) return;
    const quiz = record.deck.quiz;
    const qState = record.deck.quizState;
    if (!quiz || !qState || qState.chosenId || qState.summaryOpen) return;
    const chosen = (quiz.options || []).find((o) => o.id === optId);
    if (!chosen) return;
    clearDeckAutoAdvance(record);
    qState.chosenId = chosen.id;
    const rawTerm = record.deck.items[record.deck.index] || quiz.term;
    const activeCtx = quiz.contexts?.[qState.activeContextIdx || 0] || null;
    const fromReader = Boolean(activeCtx && String(activeCtx.sourceKind || "").startsWith("reader"));
    record.deck.session.answered.set(rawTerm, { correct: Boolean(chosen.correct), fromReader });
    if (chosen.correct) record.deck.session.missed.delete(rawTerm);
    else record.deck.session.missed.add(rawTerm);

    paintDeckQuiz(record, { preserveScroll: true });
    window.requestAnimationFrame(() => {
      const fb = $(".dq-feedback", record.el);
      fb?.scrollIntoView?.({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    });

    if (chosen.correct && state.settings?.deckQuizAutoAdvance) {
      const expectedToken = record.deck.token;
      record.deck.autoAdvanceTimer = window.setTimeout(() => {
        if (!record.el?.isConnected || record.deck?.token !== expectedToken) return;
        record.deck.autoAdvanceTimer = 0;
        stepDeckRecord(record, 1);
      }, 880);
    }
  }

  function handleDeckQuizKeydown(event) {
    const top = topDeckRecord();
    if (!top || top.deck.mode !== "quiz" || top.deck.revealedCard || top.deck.quizState?.summaryOpen) return false;
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    const key = event.key;
    if (key >= "1" && key <= "4") {
      const idx = Number(key) - 1;
      const opt = top.deck.quiz?.options?.[idx];
      if (opt && !top.deck.quizState?.chosenId) {
        event.preventDefault();
        pickDeckQuizOption(top, opt.id);
        return true;
      }
    }
    if (key === "Enter" && top.deck.quizState?.chosenId) {
      event.preventDefault();
      stepDeckRecord(top, 1);
      return true;
    }
    return false;
  }

  function attachDeckChrome(record, deckInfo) {
    if (!record?.el || !deckInfo) return;
    record.deck = {
      bookId: String(deckInfo.bookId || ""),
      bookName: String(deckInfo.bookName || "词汇书库"),
      items: [...(deckInfo.items || [])],
      allItems: [...(deckInfo.allItems || deckInfo.items || [])],
      index: Math.max(0, Math.min((deckInfo.items?.length || 1) - 1, Number(deckInfo.index) || 0)),
      token: Number(deckInfo.token) || 1,
      mode: deckInfo.mode === "quiz" ? "quiz" : "card",
      quizLang: deckInfo.quizLang === "en" || deckInfo.quizLang === "zh" ? deckInfo.quizLang : defaultQuizLang(),
      revealedCard: Boolean(deckInfo.revealedCard),
      corpus: deckInfo.corpus || null,
      quiz: null,
      quizState: { chosenId: null, expanded: false, activeContextIdx: 0, summaryOpen: false },
      session: { answered: new Map(), missed: new Set() },
      autoAdvanceTimer: 0
    };
    record.el.classList.add("has-deck");
    const bar = document.createElement("div");
    bar.className = "wb-deck-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "1");
    bar.innerHTML = `<div class="wb-deck-progress" aria-hidden="true"><div class="wb-deck-progress-fill"></div></div>`;
    record.el.appendChild(bar);

    const edgePill = document.createElement("div");
    edgePill.className = "wb-deck-edge-pill";
    edgePill.setAttribute("aria-hidden", "true");
    record.el.appendChild(edgePill);

    record.deckGesture = attachDeckSwipeGesture({
      layerEl: record.el,
      getDeck: () => record.deck,
      isTopLayer: () => state.wordLayers[state.wordLayers.length - 1] === record,
      getLabel: (raw) => shorten(resolveDeckEntry(raw).label, 22),
      onStep: (delta, opts) => stepDeckRecord(record, delta, opts),
      onSwipeStart: () => cancelDeckAutoSpeak(),
      onBoundary: (edge) => toast?.(edge === "start" ? "已是词册首词" : "已是词册末词"),
      reduceMotion
    });
    updateDeckBar(record);
  }

  async function openWordbookDeck({ bookId = "", bookName = "词汇书库", items = [], index = 0, mode = "card", onPop = null } = {}) {
    const cleanItems = (Array.isArray(items) ? items : [])
      .map((item) => String(typeof item === "string" ? item : item?.term || "").trim())
      .filter(Boolean);
    if (!cleanItems.length) return;
    if (state.sheetOpen) closeSheet({ immediate: true });

    const startIndex = Math.max(0, Math.min(cleanItems.length - 1, Number(index) || 0));
    const firstEntry = resolveDeckEntry(cleanItems[startIndex]);
    const depth = state.wordLayers.length + 1;
    const record = mountWordLayer({
      word: firstEntry.label,
      query: firstEntry.text,
      kind: firstEntry.kind,
      data: null,
      origin: deckDisplayName({ bookId, bookName }),
      relation: `${startIndex + 1} / ${cleanItems.length}`,
      depth,
      options: { fromWordbook: bookId, ...(typeof onPop === "function" ? { onPop } : {}) },
      content: ""
    });

    attachDeckChrome(record, {
      bookId,
      bookName,
      items: cleanItems,
      allItems: cleanItems,
      index: startIndex,
      token: 1,
      mode
    });

    await renderDeckItemIntoRecord(record, cleanItems[startIndex], { animate: false });
  }

  function openReverseLayer({ title = "向 AI 提问", subject = "", content = "", id = "", prevReverseSnapshot = null } = {}) {
    const depth = state.wordLayers.length + 1;
    const isNative = typeof document !== "undefined" && document.documentElement.classList.contains("is-native-app");
    const record = mountWordLayer({
      word: title,
      query: subject,
      data: { id, subject },
      origin: subject,
      relation: "向 AI 提问",
      depth,
      content,
      kind: "reverse",
      push: isNative,
      options: { isReverseOverlay: true }
    });
    record.el.classList.add("is-reverse-layer");
    record.reverseId = id;
    if (prevReverseSnapshot) record.prevReverseSnapshot = prevReverseSnapshot;
    window.TALK_I18N?.apply?.(record.el);
    return record;
  }

  function snapshotWordLayers() {
    return (state.wordLayers || []).map((rec) => ({
      word: rec.word,
      query: rec.query,
      kind: rec.kind || "word",
      data: rec.data || null,
      content: rec.content || $(".layer-scroll", rec.el)?.innerHTML || "",
      origin: rec.origin,
      relation: rec.relation,
      depth: rec.depth,
      options: rec.options || {},
      scrollTop: $(".layer-scroll", rec.el)?.scrollTop || rec.scrollTop || 0,
      deck: rec.deck
        ? {
            bookId: rec.deck.bookId,
            bookName: rec.deck.bookName,
            items: [...rec.deck.items],
            allItems: [...(rec.deck.allItems || rec.deck.items)],
            index: rec.deck.index,
            token: rec.deck.token,
            mode: rec.deck.mode,
            quizLang: rec.deck.quizLang,
            revealedCard: Boolean(rec.deck.revealedCard)
          }
        : null
    }));
  }

  function restoreWordLayers(snapshots = []) {
    if (!Array.isArray(snapshots) || !snapshots.length) return;
    closeAllWordLayers({ immediate: true });
    for (let i = 0; i < snapshots.length; i += 1) {
      const snap = snapshots[i];
      const depth = i + 1;
      const meta = { origin: snap.origin, relation: snap.relation, depth, query: snap.query };
      let html = snap.content || "";
      if (snap.data && snap.kind !== "reverse") {
        if (snap.kind === "chunk") html = chunkPage(snap.data, meta);
        else if (snap.kind === "sentence") html = sentencePage(snap.data, meta);
        else html = wordPage(snap.data, meta);
      }
      if (!html) continue;
      const rec = mountWordLayer({
        word: snap.word,
        query: snap.query,
        kind: snap.kind || "word",
        data: snap.data,
        origin: snap.origin,
        relation: snap.relation,
        depth,
        options: snap.options || {},
        content: html,
        immediate: true
      });
      if (snap.deck) {
        attachDeckChrome(rec, snap.deck);
        if (snap.deck.mode === "quiz" && !snap.deck.revealedCard) {
          void renderDeckQuizIntoRecord(rec, rec.deck.items[rec.deck.index]);
        } else {
          syncDeckModePill(rec);
        }
      }
      const scroll = $(".layer-scroll", rec.el);
      if (scroll && Number.isFinite(snap.scrollTop) && snap.scrollTop > 0) {
        scroll.scrollTop = snap.scrollTop;
        requestAnimationFrame(() => { scroll.scrollTop = snap.scrollTop; });
      }
      window.TALK_I18N?.apply?.(rec.el);
    }
    const scrim = $(".layer-scrim", layerRoot);
    if (scrim) scrim.classList.add("show");
    const top = state.wordLayers[state.wordLayers.length - 1];
    top?.el?.focus?.({ preventScroll: true });
  }

  function popWordLayer({ fromSwipe = false } = {}) {
    const item = state.wordLayers.pop();
    if (!item) return;
    if (item.deck) {
      clearDeckAutoAdvance(item);
      cancelDeckAutoSpeak();
    }
    if (item.kind === "reverse") {
      abortReverseStream?.();
      if (item.prevReverseSnapshot) {
        const snap = item.prevReverseSnapshot;
        state.reverseThreadId = snap.id;
        state.reverseThread = snap.thread;
        state.reverseTitle = snap.title;
        state.reverseBudget = snap.budget;
        state.reverseStyle = snap.style;
      }
    }
    item.deckGesture?.destroy?.();
    item.destroyEdgeBack?.();
    item.destroyScrollTitle?.();
    item.el.classList.remove("is-open");
    item.el.classList.add("is-closing");
    item.el.setAttribute("aria-hidden", "true");
    window.setTimeout(() => {
      item.el.remove();
      if (!state.wordLayers.some((r) => r.push)) layerRoot.classList.remove("has-push-layer");
    }, fromSwipe ? 260 : 540);
    if (typeof item.options?.onPop === "function") {
      try { item.options.onPop({ fromSwipe, record: item }); } catch (_) { /* no-op */ }
    }

    const previous = state.wordLayers[state.wordLayers.length - 1];
    if (previous) {
      previous.el.classList.remove("is-behind");
      previous.el.removeAttribute("aria-hidden");
      restoreLayerContent(previous);
      previous.el.focus({ preventScroll: true });
      refreshCacheBorders(previous.el);
      if (previous.data && previous.kind === "word") schedulePrefetch(previous.data);
    } else {
      const scrim = $(".layer-scrim", layerRoot);
      if (scrim) {
        scrim.classList.remove("show");
        if (scrimRemoveTimer) window.clearTimeout(scrimRemoveTimer);
        scrimRemoveTimer = window.setTimeout(() => {
          scrimRemoveTimer = 0;
          if (!state.wordLayers.length && scrim.isConnected) scrim.remove();
        }, 420);
      }
      if (state.route.name === "word") {
        const mainWord = getWord(state.route);
        if (mainWord) schedulePrefetch(mainWord);
        else hideCacheCorner();
      } else {
        hideCacheCorner();
      }
    }
    updateScrollLock();
  }

  function closeAllWordLayers({ immediate = false } = {}) {
    cancelLayerCleanupTimers();
    if (!state.wordLayers.length && !layerRoot.firstElementChild) return;
    cancelDeckAutoSpeak();
    state.wordLayers.forEach((item) => {
      clearDeckAutoAdvance(item);
      item.deckGesture?.destroy?.();
      item.destroyEdgeBack?.();
      item.destroyScrollTitle?.();
    });
    state.wordLayers = [];
    if (immediate) {
      layerRoot.replaceChildren();
      layerRoot.classList.remove("has-push-layer");
    } else {
      const closingLayers = $$(".word-layer", layerRoot);
      closingLayers.forEach((layer) => {
        layer.classList.remove("is-open");
        layer.classList.add("is-closing");
      });
      const scrim = $(".layer-scrim", layerRoot);
      if (scrim) scrim.classList.remove("show");
      clearAllLayersTimer = window.setTimeout(() => {
        clearAllLayersTimer = 0;
        if (!state.wordLayers.length) {
          layerRoot.replaceChildren();
          layerRoot.classList.remove("has-push-layer");
        } else {
          closingLayers.forEach((layer) => {
            if (layer.isConnected && layer.classList.contains("is-closing")) layer.remove();
          });
        }
      }, 540);
    }
    updateScrollLock();
  }

  const actions = {
    "layer-back"({ event }) {
      event.preventDefault();
      popWordLayer();
    },
    "deck-prev"({ event }) {
      event.preventDefault();
      tapFeedback();
      stepActiveDeck(-1);
    },
    "deck-next"({ event }) {
      event.preventDefault();
      tapFeedback();
      stepActiveDeck(1);
    },
    "deck-toggle-mode"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      clearDeckAutoAdvance(top);
      const nextMode = top.deck.mode === "quiz" ? "card" : "quiz";
      top.deck.mode = nextMode;
      top.deck.revealedCard = false;
      top.deck.token += 1;
      void renderDeckItemIntoRecord(top, top.deck.items[top.deck.index], { animate: nextMode === "card" });
    },
    "deck-quiz-back"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      top.deck.mode = "quiz";
      top.deck.revealedCard = false;
      if (top.deck.quiz) {
        paintDeckQuiz(top);
      } else {
        top.deck.token += 1;
        void renderDeckQuizIntoRecord(top, top.deck.items[top.deck.index]);
      }
    },
    "deck-quiz-lang"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top || top.deck.mode !== "quiz") return;
      top.deck.quizLang = top.deck.quizLang === "en" ? "zh" : "en";
      paintDeckQuiz(top, { preserveScroll: true });
    },
    "deck-quiz-pick"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      const optId = String(target.dataset.optId || "").trim();
      if (!top || !optId) return;
      pickDeckQuizOption(top, optId);
    },
    "deck-quiz-next"({ event }) {
      event.preventDefault();
      tapFeedback();
      stepActiveDeck(1);
    },
    "deck-quiz-reveal"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      clearDeckAutoAdvance(top);
      const rawTerm = top.deck.items[top.deck.index];
      if (!top.deck.quizState?.chosenId && rawTerm) {
        top.deck.session.missed.add(rawTerm);
      }
      top.deck.revealedCard = true;
      top.deck.corpus = null; // Invalidate corpus so newly fetched caches appear on later cards.
      top.deck.token += 1;
      void renderDeckCardIntoRecord(top, rawTerm, { animate: true });
    },
    "deck-quiz-cycle-ctx"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top?.deck?.quiz?.contexts?.length) return;
      const len = top.deck.quiz.contexts.length;
      top.deck.quizState.activeContextIdx = ((top.deck.quizState.activeContextIdx || 0) + 1) % len;
      top.deck.quizState.expanded = false;
      paintDeckQuiz(top, { preserveScroll: true });
    },
    "deck-quiz-expand"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top?.deck?.quizState) return;
      top.deck.quizState.expanded = !top.deck.quizState.expanded;
      paintDeckQuiz(top, { preserveScroll: true });
    },
    "deck-quiz-speak"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      const ctx = top?.deck?.quiz?.contexts?.[top.deck.quizState?.activeContextIdx || 0];
      const text = top?.deck?.quizState?.expanded ? (ctx?.fullText || ctx?.excerpt) : ctx?.excerpt;
      if (text) speakText?.(text, target);
    },
    "deck-quiz-speak-word"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      const term = top?.deck?.quiz?.displayTerm || top?.query || "";
      if (term) speakText?.(term, target);
    },
    "deck-quiz-toggle-auto"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      state.settings.deckQuizAutoAdvance = !state.settings.deckQuizAutoAdvance;
      persistSettings?.(state.settings);
      paintDeckQuiz(top, { preserveScroll: true });
      toast?.(state.settings.deckQuizAutoAdvance ? "已开启：答对自动切下一词" : "已关闭：答对停留当前页");
    },
    "deck-quiz-toggle-ai"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      if (!state.settings.deckQuizAi && !hasModelConfig()) {
        toast?.("请先在设置中配置模型 API Key");
        return;
      }
      state.settings.deckQuizAi = !state.settings.deckQuizAi;
      persistSettings?.(state.settings);
      if (state.settings.deckQuizAi) {
        toast?.("已开启 AI 精准出题（自动缓存）");
        void maybeEnhanceQuizWithAi(top);
      } else {
        toast?.("已切回 0 Token 本地出题");
        top.deck.token += 1;
        void renderDeckQuizIntoRecord(top, top.deck.items[top.deck.index]);
      }
    },
    "deck-quiz-retry-missed"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      const missed = [...(top.deck.session?.missed || [])];
      if (!missed.length) return;
      top.deck.items = missed;
      top.deck.index = 0;
      top.deck.token += 1;
      top.deck.revealedCard = false;
      top.deck.session = { answered: new Map(), missed: new Set() };
      void renderDeckQuizIntoRecord(top, missed[0]);
    },
    "deck-quiz-restart"({ event }) {
      event.preventDefault();
      tapFeedback();
      const top = topDeckRecord();
      if (!top) return;
      const all = [...(top.deck.allItems || top.deck.items || [])];
      if (!all.length) return;
      top.deck.items = all;
      top.deck.index = 0;
      top.deck.token += 1;
      top.deck.revealedCard = false;
      top.deck.session = { answered: new Map(), missed: new Set() };
      void renderDeckQuizIntoRecord(top, all[0]);
    },
    "retry-layer"({ event }) {
      event.preventDefault();
      tapFeedback();
      if (state.wordLayers.length) void hydrateLayer(state.wordLayers[state.wordLayers.length - 1]);
    },
    "open-key"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      openKeyLayer(Number(target.dataset.index || 0), target);
    },
    "word-layer"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      openWordLayerFromButton(target);
    },
    "chunk-layer"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const phrase = String(target.dataset.query || target.dataset.chunk || "").trim();
      if (!phrase) return;
      const relation = target.dataset.relation || "意群";
      const origin = currentLayerOrigin();
      const words = phrase.split(/\s+/).filter(Boolean);
      if (words.length <= 1) openWordLayer(phrase, { relation, origin });
      else openChunkLayer(phrase, { relation, origin });
    },
    "sheet-word"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      openWordLayerFromButton(target);
    },
    "full-entry"({ event, target }) {
      event.preventDefault();
      openWordLayerFromButton(target);
    }
  };

  return {
    mountWordLayer,
    mountResultSurface,
    replaceLayerContent,
    hydrateLayer,
    hydrateLayerWithModel,
    openWordLayer,
    hydrateChunkLayer,
    openChunkLayer,
    hydrateSentenceLayer,
    openSentenceLayer,
    openReverseLayer,
    openWordbookDeck,
    snapshotWordLayers,
    restoreWordLayers,
    stepActiveDeck,
    handleDeckQuizKeydown,
    openWordLayerFromButton,
    openKeyLayer,
    popWordLayer,
    closeAllWordLayers,
    actions
  };
}
