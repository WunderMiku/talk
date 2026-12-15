/* ============================================================
   talk. — Chunk (sense group) view & granularity actions
   ============================================================ */

import { esc, attr, rich, shorten, chunkSlug, blockHead, registerLabel, letterTitle, highlightPlain, hasCJK, isPureEnglish, pureEnText } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { reclassifyRow } from "./status.js";
import { bilingualText } from "../model/normalize.js";

export function createChunkView({
  state,
  copyFor,
  backTopbar,
  layerTopbar,
  isSavedKey,
  hasModelConfig,
  activeWordData,
  getActiveSurface,
  chunkCacheKey,
  removeWordRecord,
  hydrateChunkLayer,
  openSentenceLayer,
  runSearch,
  practiceBlockHtml,
  refreshCacheBorders,
  closeTopWordLayer,
  goBack,
  toast
}) {
  function currentLookupText() {
    const active = getActiveSurface?.();
    if (active?.query) return active.query;
    const route = state.route;
    if (route.name === "word") return activeWordData()?.word || route.word || "";
    if (route.name === "chunk") return route.result?.chunk || route.query || "";
    if (route.name === "sentence") return route.result?.text || route.query || "";
    if (route.name === "reverse") return route.result?.text || "";
    return route.query || "";
  }

  function chunkPage(chunk, layer = null) {
    const mode = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
    const pureEn = mode === "pure-en";
    let blockNo = 0;
    const nextNo = () => String(++blockNo).padStart(2, "0");
    const copy = copyFor("chunk");
    const sections = copy.sections || {};
    const formLabel = copy.forms?.[chunk.form] || "固定搭配";
    const bookmark = `chunk:${String(chunk.chunk || "").trim().replace(/\s+/g, " ")}`;
    const noteRaw = bilingualText(chunk.note, chunk.noteEn, mode);
    const note = noteRaw ? rich(noteRaw) : "";
    const l2First = !pureEn && Boolean(state.settings?.l2First);
    const cachePill = chunk.source === "demo"
      ? "内置意群"
      : chunk.cached
        ? "本机缓存"
        : "本次生成";
    const exampleRow = (item, index) => {
      const showZh = !pureEn && item.zh;
      return `
      <article class="chunk-example reveal" style="--d:0">
        <div class="chunk-example-head">
          <span class="chunk-example-index">${String(index + 1).padStart(2, "0")}</span>
          <p class="chunk-example-en"><span class="chunk-example-link" role="button" tabindex="0" data-action="example-lookup" data-text="${attr(item.en)}">${highlightPlain(item.en, chunk.chunk)}</span></p>
        </div>
        ${showZh ? `<p class="chunk-example-zh" data-l2-mask>${esc(item.zh)}</p>` : ""}
        <div class="example-actions">
          <button class="example-speak" type="button" data-action="speak" data-text="${attr(item.en)}" aria-label="朗读例句" title="朗读例句（长按可换模型/音色重生成）">${icon("volume")}</button>
          <button class="example-speak example-copy" type="button" data-action="copy-text" data-copy-text="${attr(`${item.en}${showZh ? `\n${item.zh}` : ""}`)}" aria-label="复制例句">${icon("copy")}</button>
        </div>
      </article>`;
    };
    const leadPure = pureEn ? (pureEnText(chunk.short) || pureEnText(chunk.translation) || chunk.chunk) : "";
    const rawOrigin = chunk.origin || null;
    const originObj = rawOrigin ? (() => {
      const story = bilingualText(rawOrigin.story, rawOrigin.storyEn, mode);
      const era = bilingualText(rawOrigin.era, rawOrigin.eraEn, mode);
      return (story || era) ? { story, era } : null;
    })() : null;

    return `
      ${layer
        ? layerTopbar({
            label: `${copy.label || "意群"} · ${formLabel}`,
            title: shorten(chunk.chunk, 26),
            bookmark,
            origin: layer.origin,
            relation: layer.relation,
            depth: layer.depth,
            askAi: { kind: "chunk", subject: chunk.chunk }
          })
        : backTopbar({ label: `${copy.label || "意群"} · ${formLabel}`, title: shorten(chunk.chunk, 26), bookmark, share: true, askAi: { kind: "chunk", subject: chunk.chunk } })}
      <main class="result-page chunk-page">
        <div class="hero-ornament" aria-hidden="true"><i class="ho-mark"></i><span class="ho-rule"></span><i class="ho-end"></i></div>
        <section class="result-hero chunk-hero">
          <div class="result-kicker reveal" style="--d:0">
            <span class="kicker-pill accent">${esc(copy.label || "意群")}</span>
            <span class="kicker-pill">${esc(formLabel)}</span>
            <span class="kicker-pill">${esc(registerLabel(chunk.register))}</span>
            <span class="cache-state-pill ${chunk.cached ? "is-cached" : "is-generated"}">${esc(cachePill)}</span>
            ${pureEn ? "" : `<button class="l2-toggle-pill${l2First ? " is-active" : ""}" type="button" data-action="toggle-l2-first" aria-pressed="${l2First}" title="先英后中：优先看英文概念，轻点显露中文">先英后中</button>`}
          </div>
          <h1 class="chunk-title" aria-label="${attr(chunk.chunk)}">${letterTitle(chunk.chunk)}</h1>
          <div class="word-subrow reveal" style="--d:1">
            <span class="ipa">${esc(chunk.phonetic || "—")}</span>
            <span class="dot-sep"></span>
            <span class="subrow-tools">
              <button class="speak-btn" type="button" data-action="speak" data-text="${attr(chunk.chunk)}" aria-label="发音" title="发音">${icon("volume")}<span class="speak-label">发音</span></button>
              <button class="speak-btn speak-regen" type="button" data-action="regenerate-audio" data-text="${attr(chunk.chunk)}" aria-label="重生成语音" title="换模型或音色重新生成一次朗读">${icon("regenAudio")}</button>
              <button class="speak-btn word-copy" type="button" data-action="copy-text" data-copy-text="${attr(chunk.chunk)}" aria-label="复制意群" title="复制意群">${icon("copy")}</button>
            </span>
          </div>
          <div class="word-lead-stack">
            ${pureEn
              ? `<p class="word-gloss word-gloss--pure reveal" style="--d:1.1">${esc(leadPure)}</p>`
              : `<div class="word-gloss-row reveal" style="--d:1.1">
              <p class="word-gloss"${chunk.translation && chunk.short ? " data-l2-mask" : ""}>${esc(chunk.translation || chunk.chunk)}</p>
            </div>
            ${chunk.short ? `<p class="word-short reveal" style="--d:1.2">${esc(chunk.short)}</p>` : ""}`}
          </div>
          ${note ? `<div class="hero-note reveal" style="--d:1.5"${pureEn ? "" : " data-l2-mask"}>${note}</div>` : ""}
        </section>

        ${chunk.senses.length ? `
        <section class="block chunk-senses reveal" style="--d:1.8">
          ${blockHead(nextNo(), sections.senses?.[0] || "整体意思", sections.senses?.[1] || "")}
          <div class="sense-list">
            ${chunk.senses.map((sense) => {
              const pureSense = pureEn ? (pureEnText(sense.en) || pureEnText(sense.zh)) : "";
              const whenText = bilingualText(sense.when, sense.whenEn, mode);
              return `
              <article class="sense-card">
                ${pureEn
                  ? (pureSense ? `<p class="sense-en is-primary">${esc(pureSense)}</p>` : "")
                  : `<p class="sense-zh"${sense.zh && sense.en ? " data-l2-mask" : ""}>${esc(sense.zh)}</p>${sense.en ? `<p class="sense-en">${esc(sense.en)}</p>` : ""}`}
                ${whenText ? `<p class="sense-when"${pureEn ? "" : " data-l2-mask"}>${esc(whenText)}</p>` : ""}
              </article>`;
            }).join("")}
          </div>
        </section>` : ""}

        ${chunk.keyWords.length ? `
        <section class="block chunk-keywords reveal" style="--d:2">
          ${blockHead(nextNo(), sections.keyWords?.[0] || "词眼", sections.keyWords?.[1] || "")}
          <div class="keyeye-row">
            ${chunk.keyWords.map((item) => {
              const itemGloss = bilingualText(item.zh || item.gloss, item.glossEn, mode);
              return `
              <button class="keyeye" type="button" data-action="word-layer"
                data-word="${attr(item.word)}" data-cache-word="${attr(item.word)}"
                data-gloss="${attr(itemGloss)}" data-pos="${attr(item.pos)}" data-relation="词眼">
                <span class="keyeye-word">${esc(item.word)}</span>
                <span class="keyeye-pos">${esc(item.pos || "—")}</span>
                ${itemGloss ? `<span class="keyeye-gloss"${pureEn ? "" : " data-l2-mask"}>${esc(itemGloss)}</span>` : ""}
                ${icon("arrowUpRight")}
              </button>`;
            }).join("")}
          </div>
        </section>` : ""}

        ${chunk.slots.length ? `
        <section class="block chunk-slots reveal" style="--d:2.2">
          ${blockHead(nextNo(), sections.slots?.[0] || "句法槽位", sections.slots?.[1] || "")}
          <div class="slot-list">
            ${chunk.slots.map((slot) => {
              const roleText = bilingualText(slot.role, slot.roleEn, mode);
              const exZh = pureEn ? "" : slot.example?.zh;
              return `
              <div class="slot-row">
                <code class="slot-code">${esc(slot.slot)}</code>
                ${roleText ? `<span class="slot-role"${pureEn ? "" : " data-l2-mask"}>${esc(roleText)}</span>` : ""}
                ${slot.example ? `<p class="slot-example"><span>${esc(slot.example.en)}</span>${exZh ? `<em data-l2-mask>${esc(exZh)}</em>` : ""}</p>` : ""}
              </div>`;
            }).join("")}
          </div>
        </section>` : ""}

        ${chunk.variants.length ? `
        <section class="block chunk-variants reveal" style="--d:2.4">
          ${blockHead(nextNo(), sections.variants?.[0] || "变形与替换", sections.variants?.[1] || "")}
          <div class="variant-list">
            ${chunk.variants.map((variant) => {
              const exZh = pureEn ? "" : variant.example?.zh;
              return `
              <div class="variant-row">
                <p class="variant-form">${esc(variant.form)}</p>
                ${variant.example ? `<p class="variant-example"><span>${esc(variant.example.en)}</span>${exZh ? `<em data-l2-mask>${esc(exZh)}</em>` : ""}</p>` : ""}
              </div>`;
            }).join("")}
          </div>
        </section>` : ""}

        ${originObj ? `
        <section class="block chunk-origin reveal" style="--d:2.6">
          ${blockHead(nextNo(), sections.origin?.[0] || "来历", sections.origin?.[1] || "")}
          <div class="origin-story"${pureEn ? "" : " data-l2-mask"}>
            ${originObj.era ? `<span class="origin-era">${esc(originObj.era)}</span>` : ""}
            <p>${esc(originObj.story)}</p>
          </div>
        </section>` : ""}

        ${chunk.examples.length ? `
        <section class="block chunk-examples reveal" style="--d:2.8">
          ${blockHead(nextNo(), sections.examples?.[0] || "例句", sections.examples?.[1] || "")}
          <div class="chunk-example-list">
            ${chunk.examples.map(exampleRow).join("")}
          </div>
        </section>` : ""}

        ${practiceBlockHtml ? practiceBlockHtml({ kind: "chunk", term: chunk.chunk, gloss: chunk.translation || "", short: chunk.short || "", blockNo: nextNo() }) : ""}

        ${reclassifyRow("chunk")}
        ${(hasModelConfig() || chunk.source !== "demo") ? `
        <div class="page-actions reveal" style="--d:3">
          ${hasModelConfig() ? `<button class="btn btn-secondary" type="button" data-action="regenerate-chunk">${icon("refresh")} 重新生成意群</button>` : ""}
          ${chunk.source !== "demo" ? `<button class="btn btn-secondary word-delete" type="button" data-action="delete-chunk-cache">${icon("trash")} 删除缓存</button>` : ""}
        </div>` : ""}
      </main>`;
  }

  const actions = {
    reclassify({ event, target }) {
      event.preventDefault();
      const paradigm = target.dataset.paradigm || "";
      const text = currentLookupText();
      if (!text || !paradigm) return;
      runSearch(text, paradigm);
    },
    async "regenerate-chunk"({ event }) {
      event.preventDefault();
      const surface = getActiveSurface();
      if (surface.kind !== "chunk" || !surface.query) return;
      await removeWordRecord(chunkCacheKey(surface.query));
      refreshCacheBorders?.();
      if (surface.isLayer) await hydrateChunkLayer(surface.record, surface.query);
      else runSearch(surface.query, "chunk", { skipCache: true });
    },
    async "delete-chunk-cache"({ event }) {
      event.preventDefault();
      const surface = getActiveSurface();
      if (surface.kind !== "chunk" || !surface.query) return;
      await removeWordRecord(chunkCacheKey(surface.query));
      refreshCacheBorders?.();
      toast("已删除这份意群缓存");
      if (surface.isLayer) closeTopWordLayer();
      else goBack?.();
    },
    "example-lookup"({ event, target }) {
      event.preventDefault();
      const text = String(target.dataset.text || "").trim();
      if (!text) return;
      const inNestedLayer = Boolean(target?.closest?.(".word-layer:not(.is-push-layer)"));
      if (inNestedLayer && typeof openSentenceLayer === "function") {
        const origin = getActiveSurface?.()?.query || "意群";
        void openSentenceLayer(text, { relation: "例句拆解", origin });
        return;
      }
      void runSearch(text, "sentence");
    }
  };

  return {
    currentLookupText,
    chunkPage,
    actions
  };
}
