/* ============================================================
   talk. — Word entry view, POS pager, theme examples & actions
   ============================================================ */

import {
  $,
  $$,
  esc,
  attr,
  rich,
  normalizeWord,
  blockHead,
  letterTitle,
  highlightPlain,
  registerLabel,
  posLabel,
  tagLabel,
  tapFeedback,
  hasCJK,
  isPureEnglish,
  pureEnText
} from "../core/utils.js";
import { icon } from "../core/icons.js";
import { reclassifyRow } from "./status.js";
import { bilingualText } from "../model/normalize.js";

export function spellingBanner(spelling) {
  const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
  const tip = bilingualText(spelling.note, spelling.noteEn, mode);
  return `
      <aside class="spelling-banner reveal" style="--d:0" aria-label="拼写校正" title="${attr(tip)}">
        <span class="spelling-label">拼写</span>
        <span class="spelling-wrong">${esc(spelling.input)}</span>
        <span class="spelling-arrow" aria-hidden="true">→</span>
        <span class="spelling-right">${esc(spelling.corrected)}</span>
      </aside>`;
}

/* Relation cards pick Chinese in zh mode, English (or bilingual fallback) in en mode, and English-only in Pure English mode. */
export function relationGloss(item, data = window.TALK_DATA) {
  const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
  const key = normalizeWord(item?.word || "");
  const stub = data?.lexicon?.[key];
  const entry = data?.words?.[key];
  const enCandidate = String(item?.glossEn || "").trim()
    || (!hasCJK(item?.gloss) ? String(item?.gloss || "").trim() : "")
    || (!hasCJK(stub?.gloss) ? String(stub?.gloss || "").trim() : "")
    || (!hasCJK(entry?.short) ? String(entry?.short || "").trim() : "")
    || (!hasCJK(item?.zh) ? String(item?.zh || "").trim() : "");
  const zhCandidate = (hasCJK(item?.zh) ? String(item.zh).trim() : "")
    || String(stub?.zh || "").trim()
    || (hasCJK(entry?.translation) ? String(entry.translation).trim() : "")
    || (hasCJK(item?.gloss) ? String(item.gloss).trim() : "");
  if (mode === "pure-en") return enCandidate;
  if (mode === "en") return enCandidate || zhCandidate;
  return zhCandidate || enCandidate;
}

export function wordPosGroups(word) {
  const groups = Array.isArray(word.posGroups) ? word.posGroups.filter((group) => group && group.senses?.length) : [];
  return groups.length ? groups : [{ pos: word.pos || "", senses: word.senses || [] }];
}

export function genMetaText(gen) {
  const parts = [];
  const ms = Number(gen?.ms || 0);
  if (ms > 0) parts.push(`${Math.round(ms)} ms`);
  if (gen?.model) parts.push(String(gen.model));
  if (gen?.tokens != null && Number(gen.tokens) > 0) {
    const loc = typeof window !== "undefined" && window.TALK_I18N?.isEnglish ? "en-US" : "zh-CN";
    parts.push(`${Number(gen.tokens).toLocaleString(loc)} tok`);
  }
  return parts.join(" · ");
}

export function genMetaChipHtml(gen) {
  const text = genMetaText(gen);
  if (!text) return "";
  return `<span class="gen-meta" title="本次生成：耗时 · 模型 · token">${esc(text)}<button class="gen-meta-close" type="button" data-action="hide-gen-meta" aria-label="隐藏生成信息" title="关闭生成信息">×</button></span>`;
}

export function createWordView({
  state,
  screen,
  data,
  reduceMotion,
  backTopbar,
  layerTopbar,
  isSavedKey,
  hasModelConfig,
  exampleForTheme,
  themesMissingExamples,
  fillThemeExamples,
  fillSenseExample = null,
  activeWordData,
  getActiveSurface,
  removeWordRecord,
  deleteWordCacheFor,
  hydrateLayerWithModel,
  runSearch,
  scrollScreenTo,
  applyCacheDisplay,
  refreshCacheBorders,
  persistSettings,
  refreshThemedPage,
  practiceBlockHtml,
  closeTopWordLayer,
  goBack,
  toast
}) {
  function wordPosSwitchHtml(groups) {
    return `<div class="pos-switch" role="tablist" aria-label="词性">
      ${groups.map((group, index) => `<button class="pos-tab pos-pill ${index === 0 ? "active" : ""}" type="button" role="tab" aria-selected="${index === 0}" data-action="word-pos" data-index="${index}" title="${attr(posLabel(group.pos))}">${esc(posLabel(group.pos))}</button>`).join("")}
    </div>`;
  }

  function senseExampleInnerHtml(sense, wordText, pureEn) {
    const ex = sense?.example;
    if (!ex?.en) return "";
    const showZh = !pureEn && ex.zh;
    const copyText = `${ex.en}${showZh ? `\n${ex.zh}` : ""}`;
    return `
      <div class="sense-example-card">
        <p class="sense-example-en">${highlightPlain(ex.en, wordText)}</p>
        ${showZh ? `<p class="sense-example-zh" data-l2-mask>${esc(ex.zh)}</p>` : ""}
        <div class="sense-example-tools">
          <button class="example-speak" type="button" data-action="speak" data-text="${attr(ex.en)}" aria-label="朗读义项例句" title="朗读例句（长按可换模型/音色重生成）">${icon("volume")}</button>
          <button class="example-speak example-copy" type="button" data-action="copy-text" data-copy-text="${attr(copyText)}" aria-label="复制义项例句" title="复制例句">${icon("copy")}</button>
        </div>
      </div>`;
  }

  function senseLoadingHtml() {
    const t = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    return `
      <div class="sense-example-card is-loading" role="status" aria-live="polite">
        <div class="sense-example-loading-head">
          <span class="sense-loading-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>${esc(t("正在为该词义生成例句…"))}</span>
        </div>
        <span class="sense-skeleton-line" aria-hidden="true"></span>
        <span class="sense-skeleton-line is-short" aria-hidden="true"></span>
      </div>`;
  }

  function wordSensesPagerHtml(groups, wordObj = null) {
    const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    const pureEn = mode === "pure-en";
    const wordText = String(wordObj?.word || "").trim();
    return `<div class="meaning-card meaning-pager" data-word-pos-index="0" data-pos-count="${groups.length}">
      <div class="meaning-track">
        ${groups.map((group, index) => `<section class="meaning-slide" data-pos="${attr(group.pos)}" data-pos-label="${attr(posLabel(group.pos))}" data-sense-count="${group.senses.length}" aria-hidden="${index === 0 ? "false" : "true"}">
          ${group.senses.map((sense, senseIndex) => {
            const pureSense = pureEn ? (pureEnText(sense.en) || pureEnText(sense.zh)) : "";
            const rawTagText = bilingualText(sense.tag, sense.tagEn, mode)
              || (pureEn && sense.tag ? pureEnText(tagLabel(sense.tag)) : "");
            const tagText = rawTagText ? tagLabel(rawTagText) : "";
            const hasExample = Boolean(sense?.example?.en);
            return `
            <details class="sense-item${hasExample ? " has-example" : ""}" data-sense-disclosure data-word="${attr(wordText)}" data-pos-index="${index}" data-sense-index="${senseIndex}">
              <summary class="sense sense-trigger">
                <span class="sense-num">${String(senseIndex + 1).padStart(2, "0")}</span>
                <div class="sense-body">
                  ${pureEn
                    ? `<p class="sense-en is-primary">${esc(pureSense)}</p>`
                    : `<p class="sense-zh"${sense.zh && sense.en ? " data-l2-mask" : ""}>${esc(sense.zh || sense.en)}</p>${sense.zh && sense.en ? `<p class="sense-en">${esc(sense.en)}</p>` : ""}`}
                  ${tagText ? `<span class="micro-tag">${esc(tagText)}</span>` : ""}
                </div>
                <span class="sense-chevron" aria-hidden="true">${icon("chevronDown")}</span>
              </summary>
              <div class="sense-example-drawer" data-sense-drawer>
                ${hasExample ? senseExampleInnerHtml(sense, wordText, pureEn) : ""}
              </div>
            </details>`;
          }).join("")}
        </section>`).join("")}
      </div>
      ${groups.length > 1 ? `<div class="meaning-pager-foot">
        <button class="meaning-pager-arrow" type="button" data-action="word-pos-prev" aria-label="上一组词义">‹</button>
        <span class="meaning-pager-dots" aria-hidden="true">${groups.map((_, index) => `<i class="${index === 0 ? "active" : ""}"></i>`).join("")}</span>
        <span class="meaning-pager-count" data-word-pos-label>1 / ${groups.length}</span>
        <button class="meaning-pager-arrow" type="button" data-action="word-pos-next" aria-label="下一组词义">›</button>
      </div>` : ""}
    </div>`;
  }

  function resolveSenseContext(details) {
    const posIndex = Number(details?.dataset?.posIndex) || 0;
    const senseIndex = Number(details?.dataset?.senseIndex) || 0;
    const wordData = activeWordData();
    const targetWord = String(details?.dataset?.word || wordData?.word || "").trim();
    const wordObj = wordData && (!targetWord || normalizeWord(wordData.word) === normalizeWord(targetWord))
      ? wordData
      : null;
    const groups = wordObj ? wordPosGroups(wordObj) : [];
    const sense = groups[posIndex]?.senses?.[senseIndex] || null;
    return { posIndex, senseIndex, wordObj, sense };
  }

  function hydrateSenseDrawerSync(details) {
    if (!details || !details.isConnected) return false;
    const drawer = $("[data-sense-drawer]", details);
    if (!drawer) return false;
    if (drawer.querySelector(".sense-example-card:not(.is-loading):not(.is-error):not(.is-empty)")) {
      details.classList.add("has-example");
      return true;
    }
    const { wordObj, sense } = resolveSenseContext(details);
    if (!wordObj || !sense?.example?.en) return false;
    drawer.innerHTML = senseExampleInnerHtml(sense, wordObj.word, isPureEnglish());
    details.classList.add("has-example");
    window.TALK_I18N?.apply?.(drawer);
    return true;
  }

  async function ensureSenseExampleLoaded(details) {
    if (!details || !details.isConnected || !details.open) return;
    const drawer = $("[data-sense-drawer]", details);
    if (!drawer) return;
    if (hydrateSenseDrawerSync(details)) return;
    const { posIndex, senseIndex, wordObj, sense } = resolveSenseContext(details);
    const pureEn = isPureEnglish();

    if (!hasModelConfig() || typeof fillSenseExample !== "function" || !wordObj || !sense) {
      const t = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
      drawer.innerHTML = `<div class="sense-example-card is-empty"><p class="sense-example-hint">${esc(t("连接模型后可点击生成该词义的专属例句。"))}</p></div>`;
      return;
    }

    if (details.dataset.senseLoading === "1") return;
    details.dataset.senseLoading = "1";
    drawer.innerHTML = senseLoadingHtml();
    try {
      const generated = await fillSenseExample(wordObj, posIndex, senseIndex);
      if (!details.isConnected) return;
      // Hydrate ALL sibling sense disclosures on this word page since one request fills all missing senses.
      const pageRoot = details.closest(".meaning-pager") || details.parentElement;
      const updatedGroups = wordPosGroups(wordObj);
      if (pageRoot) {
        $$("details[data-sense-disclosure]", pageRoot).forEach((el) => {
          const pi = Number(el.dataset.posIndex) || 0;
          const si = Number(el.dataset.senseIndex) || 0;
          const s = updatedGroups[pi]?.senses?.[si];
          const dr = $("[data-sense-drawer]", el);
          if (!s?.example?.en || !dr) return;
          if (!dr.querySelector(".sense-example-card:not(.is-loading):not(.is-error):not(.is-empty)")) {
            dr.innerHTML = senseExampleInnerHtml(s, wordObj.word, pureEn);
            el.classList.add("has-example");
            if (el === details) dr.querySelector(".sense-example-card")?.classList.add("is-just-filled");
            window.TALK_I18N?.apply?.(dr);
          }
        });
      }
      if (!generated?.en && !updatedGroups[posIndex]?.senses?.[senseIndex]?.example?.en) {
        throw new Error("empty");
      }
    } catch (_) {
      if (!details.isConnected) return;
      const t = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
      drawer.innerHTML = `<div class="sense-example-card is-error"><span>${esc(t("例句生成失败，请稍后重试。"))}</span><button class="link-btn" type="button" data-action="retry-sense-example">${esc(t("重试"))}</button></div>`;
    } finally {
      delete details.dataset.senseLoading;
    }
  }

  if (typeof document !== "undefined") {
    // Capture-phase toggle listener because HTML <details> toggle events do not bubble.
    document.addEventListener("toggle", (event) => {
      const details = event.target;
      if (!details?.matches?.("details[data-sense-disclosure]")) return;
      if (details.open) void ensureSenseExampleLoaded(details);
    }, { capture: true });

    // In L2-first mode, tapping a still-masked Chinese gloss reveals it without prematurely toggling the example.
    // Otherwise, pre-hydrate cached sense examples synchronously before <details> flips open to avoid a 1-frame empty flash
    // (HTML <details> toggle events fire asynchronously as a queued task).
    document.addEventListener("click", (event) => {
      if (event.target?.closest?.(".app.is-l2-first .sense-trigger [data-l2-mask]:not(.is-revealed)")) {
        event.preventDefault();
        return;
      }
      const trigger = event.target?.closest?.("details[data-sense-disclosure] > summary.sense-trigger");
      const details = trigger?.parentElement;
      if (details) {
        tapFeedback(7);
        if (!details.open) hydrateSenseDrawerSync(details);
      }
    });
  }

  function setWordPos(pager, index) {
    if (!pager) return;
    const slides = $$(".meaning-slide", pager);
    const count = slides.length;
    if (!count) return;
    const next = Math.max(0, Math.min(count - 1, Number(index) || 0));
    pager.dataset.wordPosIndex = String(next);
    const track = $(".meaning-track", pager);
    if (track) track.style.transform = `translateX(-${next * 100}%)`;
    slides.forEach((slide, slideIndex) => {
      slide.setAttribute("aria-hidden", slideIndex === next ? "false" : "true");
    });
    const page = pager.closest(".result-page");
    if (page) {
      $$(".pos-tab", page).forEach((tab) => {
        const active = Number(tab.dataset.index) === next;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
    }
    $$(".meaning-pager-dots i", pager).forEach((dot, dotIndex) => {
      dot.classList.toggle("active", dotIndex === next);
    });
    const label = $("[data-word-pos-label]", pager);
    if (label) label.textContent = `${next + 1} / ${count}`;
  }

  function moveWordPos(pager, delta) {
    if (!pager) return;
    const current = Number(pager.dataset.wordPosIndex) || 0;
    setWordPos(pager, current + Number(delta || 0));
  }

  function wordPagerForTarget(target) {
    const page = target?.closest?.(".result-page");
    return page ? $(".meaning-pager", page) : null;
  }

  function exampleBlockHtml(word, no) {
    const pureEn = isPureEnglish();
    const exampleTheme = window.TALK_THEME?.current?.() || { id: "paper", label: "Paper" };
    const themedExamples = exampleForTheme(word, exampleTheme.id);
    if (!themedExamples.length) return "";
    const i18nT = (s) => (window.TALK_I18N?.t ? window.TALK_I18N.t(s) : s);
    return `
        <section class="block word-example-block reveal" data-block-no="${attr(no)}" style="--d:2.4">
          ${blockHead(no, "例句", `${themedExamples.length} 条`)}
          ${themedExamples.map((example) => {
            const rawSource = example.source ? i18nT(example.source) : "";
            const displaySource = pureEn ? pureEnText(rawSource) : example.source;
            const showZh = !pureEn && example.zh;
            return `
            <div class="example-card">
              <span class="example-quote">“</span>
              <p class="example-en">${highlightPlain(example.en, word.word)}</p>
              ${showZh ? `<p class="example-zh" data-l2-mask>${esc(example.zh)}</p>` : ""}
              <div class="example-foot${displaySource ? "" : " is-solo"}">
                ${displaySource ? `<span class="example-source">${esc(displaySource)}</span>` : ""}
                <div class="example-actions">
                  <button class="example-speak" type="button" data-action="speak" data-text="${attr(example.en)}" aria-label="朗读例句" title="朗读例句（长按可换模型/音色重生成）">${icon("volume")}</button>
                  <button class="example-speak example-copy" type="button" data-action="copy-text" data-copy-text="${attr(`${example.en}${showZh ? `\n${example.zh}` : ""}`)}" aria-label="复制例句" title="复制例句">${icon("copy")}</button>
                  <button class="example-speak example-regen" type="button" data-action="regen-examples" data-word="${attr(word.word)}" aria-label="换一批例句" title="换一批例句">${icon("refresh")}</button>
                </div>
              </div>
            </div>`;
          }).join("")}
        </section>`;
  }

  function updateExamplesBlockInContainer(container, scrollEl, word) {
    if (!container) return false;
    const section = $(".word-example-block", container);
    const no = section?.dataset?.blockNo;
    if (!section || !no) return false;
    const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
    const html = exampleBlockHtml(word, no);
    if (!html) {
      section.remove();
    } else {
      const holder = document.createElement("div");
      holder.innerHTML = html;
      holder.querySelectorAll(".reveal, .reveal-item").forEach((node) => node.classList.add("is-in"));
      const next = holder.firstElementChild;
      if (next) section.replaceWith(next);
      else section.outerHTML = html;
    }
    if (scrollEl === screen) scrollScreenTo(scrollTop, true);
    else if (scrollEl) scrollEl.scrollTop = scrollTop;
    applyCacheDisplay();
    refreshCacheBorders(container);
    window.TALK_I18N?.apply(container);
    return true;
  }

  function updateExamplesBlock(word) {
    const targetKey = normalizeWord(word?.word || "");
    if (!targetKey) return false;
    let updated = false;
    document.querySelectorAll('#layer-root .word-layer:not(.is-closing)[data-page="word"]').forEach((layerEl) => {
      const layerTitle = layerEl.querySelector(".word-title")?.getAttribute("aria-label")
        || layerEl.querySelector(".word-title")?.textContent
        || "";
      if (normalizeWord(layerTitle) !== targetKey) return;
      const scrollEl = $(".layer-scroll", layerEl) || layerEl;
      if (updateExamplesBlockInContainer(layerEl, scrollEl, word)) updated = true;
    });
    if (screen && state.route?.name === "word" && normalizeWord(state.route.word) === targetKey) {
      if (updateExamplesBlockInContainer(screen, screen, word)) updated = true;
    }
    return updated;
  }

  function glossOf(item) {
    return relationGloss(item, data);
  }

  function wordPage(word, layer = null) {
    const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    const pureEn = mode === "pure-en";
    const showGen = state.settings?.showGenMeta !== false;
    const l2First = !pureEn && Boolean(state.settings?.l2First);
    const gen = word.gen || null;
    const genChip = showGen && gen && !word.cached ? genMetaChipHtml(gen) : "";
    const genFooter = showGen && gen && word.cached ? `<p class="page-gen-note">By ${esc(gen.model || "—")}</p>` : "";
    let blockNo = 0;
    const nextNo = () => String(++blockNo).padStart(2, "0");
    const bookmark = `word:${normalizeWord(word.word)}`;
    const aliasSet = new Set();
    const queried = layer ? layer.query : (state.route?.name === "word" ? state.route.query : "");
    if (queried && normalizeWord(queried) && normalizeWord(queried) !== normalizeWord(word.word)) {
      aliasSet.add(`word:${normalizeWord(queried)}`);
    }
    if (word.spelling?.input && normalizeWord(word.spelling.input) && normalizeWord(word.spelling.input) !== normalizeWord(word.word)) {
      aliasSet.add(`word:${normalizeWord(word.spelling.input)}`);
    }
    const bookmarkAliases = [...aliasSet];
    const heroNoteRaw = bilingualText(word.note, word.noteEn, mode);
    const heroNote = heroNoteRaw ? rich(heroNoteRaw) : "";
    const leadPure = pureEn ? (pureEnText(word.short) || pureEnText(word.translation)) : "";
    const memoryRaw = bilingualText(word.memory, word.memoryEn, mode);
    const rawOrigin = word.origin || null;
    const originObj = rawOrigin ? (() => {
      const root = bilingualText(rawOrigin.root, rawOrigin.rootEn, mode);
      const original = bilingualText(rawOrigin.original, rawOrigin.originalEn, mode);
      const story = bilingualText(rawOrigin.story, rawOrigin.storyEn, mode);
      const stages = (rawOrigin.stages || []).map((st) => ({
        when: bilingualText(st.when, st.whenEn, mode),
        label: bilingualText(st.label, st.labelEn, mode),
        text: bilingualText(st.text, st.textEn, mode)
      })).filter((st) => st.when || st.label || st.text);
      return (root || original || story || stages.length) ? { root, original, story, stages } : null;
    })() : null;
    const ctxMeaning = word.context
      ? (pureEn ? (pureEnText(word.context.meaning) || pureEnText(word.context.meaningZh)) : (word.context.meaningZh || word.context.meaning || ""))
      : "";
    const ctxWhy = word.context ? bilingualText(word.context.why, word.context.whyEn, mode) : "";
    const header = layer
      ? layerTopbar({
          label: "词义探索",
          title: word.word,
          bookmark,
          bookmarkAliases,
          origin: layer.origin,
          relation: layer.relation,
          depth: layer.depth,
          askAi: { kind: "word", subject: word.word }
        })
      : backTopbar({ label: `单词 · ${word.level}`, title: word.word, bookmark, bookmarkAliases, share: true, askAi: { kind: "word", subject: word.word } });
    return `
      ${header}
      <main class="result-page">
        <div class="hero-ornament" aria-hidden="true"><i class="ho-mark"></i><span class="ho-rule"></span><i class="ho-end"></i></div>
        <section class="result-hero">
          ${word.spelling ? spellingBanner(word.spelling) : ""}
          <div class="result-kicker reveal" style="--d:0">
            <span class="kicker-pill accent">单词</span>
            <span class="kicker-pill">${esc(word.level)}</span>
            <span class="kicker-pill">${esc(registerLabel(word.register))}</span>
            <span class="cache-state-pill ${word.source === "demo" ? "is-builtin" : word.cached ? "is-cached" : "is-generated"}">${word.source === "demo" ? "内置词条" : word.cached ? "本机缓存" : "本次生成"}</span>${genChip ? `
            ${genChip}` : ""}
            ${pureEn ? "" : `<button class="l2-toggle-pill${l2First ? " is-active" : ""}" type="button" data-action="toggle-l2-first" aria-pressed="${l2First}" title="先英后中：优先看英文概念，轻点显露中文">先英后中</button>`}
          </div>
          <h1 class="word-title" aria-label="${attr(word.word)}">${letterTitle(word.word)}</h1>
          <div class="word-subrow reveal" style="--d:1">
            <span class="ipa">${esc(word.phonetic || "—")}</span>
            <span class="dot-sep"></span>
            ${wordPosSwitchHtml(wordPosGroups(word))}
            <span class="subrow-tools">
              <button class="speak-btn" type="button" data-action="speak" data-text="${attr(word.word)}" aria-label="发音" title="发音">${icon("volume")}<span class="speak-label">发音</span></button>
              <button class="speak-btn speak-regen" type="button" data-action="regenerate-audio" data-text="${attr(word.word)}" aria-label="重生成语音" title="换模型或音色重新生成一次朗读">${icon("regenAudio")}</button>
              <button class="speak-btn word-copy" type="button" data-action="copy-text" data-copy-text="${attr(word.word)}" aria-label="复制单词" title="复制单词">${icon("copy")}</button>
            </span>
          </div>
          <div class="word-lead-stack">
            ${pureEn
              ? (leadPure ? `<p class="word-gloss word-gloss--pure reveal" style="--d:1.1">${esc(leadPure)}</p>` : "")
              : `<div class="word-gloss-row reveal" style="--d:1.1">
              <p class="word-gloss"${word.translation && word.short ? " data-l2-mask" : ""}>${esc(word.translation || word.short)}</p>
              <span class="word-gloss-tag">核心义</span>
            </div>
            ${word.translation && word.short ? `<p class="word-short reveal" style="--d:1.2">${esc(word.short)}</p>` : ""}`}
          </div>
          ${heroNote ? `<div class="hero-note reveal" style="--d:1.5"${pureEn ? "" : " data-l2-mask"}>
            ${icon("sparkle")}
            <span>${heroNote}</span>
          </div>` : ""}
          ${word.context && (ctxMeaning || ctxWhy) ? `<div class="context-note reveal" style="--d:1.7">
            <span class="mono">在本句中</span>
            ${ctxMeaning ? `<p${pureEn ? "" : " data-l2-mask"}>${esc(ctxMeaning)}</p>` : ""}
            ${!pureEn && word.context.meaningZh && word.context.meaning ? `<span class="context-note-en">${esc(word.context.meaning)}</span>` : ""}
            ${ctxWhy ? `<span class="context-note-why"${pureEn ? "" : " data-l2-mask"}>${esc(ctxWhy)}</span>` : ""}
          </div>` : ""}
        </section>

        <section class="block word-meaning-block reveal" style="--d:1.8">
          ${(() => {
            const groups = wordPosGroups(word);
            const totalSenses = groups.reduce((sum, group) => sum + group.senses.length, 0);
            return `${blockHead(nextNo(), "词义", `${totalSenses} 个义项`)}${wordSensesPagerHtml(groups, word)}`;
          })()}
        </section>

        ${word.family.length ? `
        <section class="block word-family-block reveal" style="--d:2">
          ${blockHead(nextNo(), "同根词", "派生词")}
          <div class="h-scroll">
            ${word.family.map((item) => `
              <button class="family-card" type="button" data-action="word-layer" data-word="${attr(item.word)}" data-cache-word="${attr(item.word)}" data-gloss="${attr(glossOf(item))}" data-pos="${attr(item.pos)}" data-relation="同根词">
                <span class="family-top">
                  <span class="family-pos">${esc(posLabel(item.pos))}</span>
                  ${icon("arrowUpRight", "family-arrow")}
                </span>
                <strong class="family-word">${esc(item.word)}</strong>
                <span class="family-gloss"${pureEn ? "" : " data-l2-mask"}>${esc(glossOf(item))}</span>
              </button>`).join("")}
          </div>
        </section>` : ""}

        ${(word.synonyms.length || word.antonyms.length) ? `
        <section class="block word-relation-block reveal" style="--d:2.2">
          ${blockHead(nextNo(), "近义与反义", "点击继续查")}
          <div class="relation-grid">
            <div class="relation-card syn">
              <div class="relation-head"><h3>近义词</h3><span class="relation-icon">+</span></div>
              <div class="rel-list">
                ${word.synonyms.map((item) => `
                  <button class="rel-chip" type="button" data-action="word-layer" data-word="${attr(item.word)}" data-cache-word="${attr(item.word)}" data-gloss="${attr(glossOf(item))}" data-pos="${attr(item.pos)}" data-relation="近义词">
                    <span class="rel-word">${esc(item.word)}</span>
                    <span class="rel-gloss"${pureEn ? "" : " data-l2-mask"}>${esc(glossOf(item))}</span>
                  </button>`).join("")}
              </div>
            </div>
            <div class="relation-card ant">
              <div class="relation-head"><h3>反义词</h3><span class="relation-icon">−</span></div>
              <div class="rel-list">
                ${word.antonyms.map((item) => `
                  <button class="rel-chip" type="button" data-action="word-layer" data-word="${attr(item.word)}" data-cache-word="${attr(item.word)}" data-gloss="${attr(glossOf(item))}" data-pos="${attr(item.pos)}" data-relation="反义词">
                    <span class="rel-word">${esc(item.word)}</span>
                    <span class="rel-gloss"${pureEn ? "" : " data-l2-mask"}>${esc(glossOf(item))}</span>
                  </button>`).join("")}
              </div>
            </div>
          </div>
        </section>` : ""}

        ${exampleBlockHtml(word, nextNo())}

        ${word.collocations.length ? `
        <section class="block word-collocation-block reveal" style="--d:2.6">
          ${blockHead(nextNo(), "常见搭配", "固定说法")}
          <div class="collocation-row">
            ${word.collocations.map((item) => `<button class="collocation" type="button" data-action="chunk-layer" data-query="${attr(item)}" data-relation="常见搭配">${esc(item)}</button>`).join("")}
          </div>
        </section>` : ""}

        ${memoryRaw ? `
        <section class="block word-memory-block reveal" style="--d:2.8">
          ${blockHead(nextNo(), "记法", "一个记忆钩子")}
          <div class="memory-card">
            <span class="memory-label">顺着这根线</span>
            <p class="memory-text"${pureEn ? "" : " data-l2-mask"}>${rich(memoryRaw)}</p>
          </div>
        </section>` : ""}

        ${originObj ? `
        <section class="block word-origin-block reveal" style="--d:3">
          ${blockHead(nextNo(), "词源与演变", "从词根看")}
          <div class="origin-card"${pureEn ? "" : " data-l2-mask"}>
            <span class="origin-root">${esc(originObj.root)}</span>
            <p class="origin-story">${rich(originObj.story)}</p>
            ${originObj.original ? `<p class="origin-original"><b>最初的意思</b> ${esc(originObj.original)}</p>` : ""}
          </div>
          ${originObj.stages.length ? `
          <div class="origin-timeline">
            ${originObj.stages.map((stage) => `
              <div class="origin-stage"${pureEn ? "" : " data-l2-mask"}>
                <span class="origin-when">${esc(stage.when)}</span>
                <div>
                  <strong class="origin-label">${esc(stage.label)}</strong>
                  <p class="origin-text">${esc(stage.text)}</p>
                </div>
              </div>`).join("")}
          </div>` : ""}
        </section>` : ""}

        ${word.related.length ? `
        <section class="block word-related-block reveal" style="--d:3.2">
          ${blockHead(nextNo(), "继续漫游", "下一组词")}
          <div class="related-row">
            ${word.related.map((item) => `
              <button class="related-pill" type="button" data-action="word-layer" data-word="${attr(item)}" data-cache-word="${attr(item)}" data-relation="相关词">
                ${esc(item)} <span>↗</span>
              </button>`).join("")}
          </div>
        </section>` : ""}

        ${practiceBlockHtml ? practiceBlockHtml({ kind: "word", term: word.word, gloss: word.translation || "", short: word.short || "", blockNo: nextNo() }) : ""}

        ${reclassifyRow("word")}
        ${(hasModelConfig() || word.source !== "demo") ? `
        <div class="page-actions reveal" style="--d:3.2">
          ${hasModelConfig() ? `<button class="btn btn-secondary" type="button" data-action="regenerate-word">${icon("refresh")} 重新生成词条</button>` : ""}
          ${word.source !== "demo" ? `<button class="btn btn-secondary word-delete" type="button" data-action="delete-word-cache" data-word="${attr(word.word)}">${icon("trash")} 删除缓存</button>` : ""}
        </div>` : ""}
        ${genFooter}
      </main>`;
  }

  const actions = {
    "word-pos"({ event, target }) {
      event.preventDefault();
      const pager = wordPagerForTarget(target);
      if (pager) {
        setWordPos(pager, Number(target.dataset.index) || 0);
        pager.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
      }
    },
    "word-pos-prev"({ event, target }) {
      event.preventDefault();
      moveWordPos(wordPagerForTarget(target), -1);
    },
    "word-pos-next"({ event, target }) {
      event.preventDefault();
      moveWordPos(wordPagerForTarget(target), 1);
    },
    "retry-sense-example"({ event, target }) {
      event.preventDefault();
      const details = target?.closest?.("details[data-sense-disclosure]");
      if (details) {
        details.open = true;
        void ensureSenseExampleLoaded(details);
      }
    },
    async "regen-examples"({ event, target }) {
      event.preventDefault();
      const active = activeWordData();
      if (!active) return;
      if (!hasModelConfig()) {
        toast("先连接模型，才能按主题换例句。");
        return;
      }
      const btn = target?.closest?.(".example-regen") || target;
      if (btn?.disabled) return;
      if (btn) {
        btn.disabled = true;
        btn.classList.add("is-spinning");
      }
      try {
        const themeId = window.TALK_THEME?.current?.().id || "paper";
        const needed = [themeId, ...themesMissingExamples(active).filter((id) => id !== themeId)];
        await fillThemeExamples(active, needed).catch(() => {});
        toast("已按当前主题换了一批例句");
      } finally {
        if (btn && btn.isConnected) {
          btn.disabled = false;
          btn.classList.remove("is-spinning");
        }
      }
    },
    async "regenerate-word"({ event }) {
      event.preventDefault();
      const surface = getActiveSurface();
      if (surface.kind !== "word" || !surface.query) return;
      const key = normalizeWord(surface.query);
      if (!key || !hasModelConfig()) return;
      await removeWordRecord(key);
      if (surface.isLayer) {
        surface.record.word = key;
        surface.record.data = null;
        await hydrateLayerWithModel(surface.record);
      } else {
        await runSearch(key, "word");
      }
    },
    async "delete-word-cache"({ event, target }) {
      event.preventDefault();
      const targetWord = target.dataset.word || "";
      if (!targetWord) return;
      const confirmMsg = window.TALK_I18N?.t
        ? window.TALK_I18N.t("删除这个词的本地缓存？相关拼写也会一起删除。")
        : "删除这个词的本地缓存？相关拼写也会一起删除。";
      if (!window.confirm(confirmMsg)) return;
      const removed = await deleteWordCacheFor(targetWord);
      toast(removed ? "已删除这条缓存" : "没有找到对应缓存");
      if (state.wordLayers.length) closeTopWordLayer();
      else goBack();
    },
    "hide-gen-meta"({ event }) {
      event.preventDefault();
      state.settings = { ...(state.settings || {}), showGenMeta: false };
      persistSettings(state.settings);
      refreshThemedPage();
    }
  };

  return {
    wordPosSwitchHtml,
    wordSensesPagerHtml,
    setWordPos,
    moveWordPos,
    wordPagerForTarget,
    exampleBlockHtml,
    updateExamplesBlock,
    wordPage,
    actions
  };
}
