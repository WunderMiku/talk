/* ============================================================
   talk. — Full-Screen Context-First Deck Quiz View
   Renders the immersive passage-first recall card, bilingual
   (ZH / EN) meaning choices, feedback bar, and session summary.
   ============================================================ */

import { esc, attr } from "../core/utils.js";
import { icon } from "../core/icons.js";

const OPT_LETTERS = ["A", "B", "C", "D"];

function renderHighlightedPassage(ctx, expanded = false) {
  if (!ctx) return "";
  const text = expanded ? (ctx.fullText || ctx.excerpt || "") : (ctx.excerpt || "");
  if (!text) return "";

  let start = -1;
  let end = -1;
  if (!expanded && ctx.match && ctx.match.start >= 0 && ctx.match.end <= text.length) {
    start = ctx.match.start;
    end = ctx.match.end;
  } else if (ctx.match?.matchedText) {
    const idx = text.toLowerCase().indexOf(ctx.match.matchedText.toLowerCase());
    if (idx >= 0) {
      start = idx;
      end = idx + ctx.match.matchedText.length;
    }
  }

  const prefix = !expanded && ctx.trimmedStart ? `<span class="dq-ellipsis" aria-hidden="true">… </span>` : "";
  const suffix = !expanded && ctx.trimmedEnd ? `<span class="dq-ellipsis" aria-hidden="true"> …</span>` : "";

  if (start < 0 || end <= start) {
    return `${prefix}${esc(text)}${suffix}`;
  }

  const before = text.slice(0, start);
  const hit = text.slice(start, end);
  const after = text.slice(end);
  return `${prefix}${esc(before)}<button type="button" class="dq-hit" data-action="deck-quiz-speak-word" aria-label="朗读 ${attr(hit)}">${esc(hit)}</button>${esc(after)}${suffix}`;
}

function sourceToneClass(sourceKind) {
  if (sourceKind === "reader-mark" || sourceKind === "reader-note" || sourceKind === "reader") return "is-reader";
  if (sourceKind === "sentence") return "is-sentence";
  if (sourceKind === "cross-cache") return "is-cache";
  return "is-own";
}

function optionText(opt, quizLang) {
  if (quizLang === "en") return opt.en || opt.zh || "";
  return opt.zh || opt.en || "";
}

function complementText(opt, quizLang) {
  if (!opt) return "";
  if (quizLang === "en") return opt.zh && opt.zh !== opt.en ? opt.zh : "";
  return opt.en && opt.en !== opt.zh ? opt.en : "";
}

export function deckQuizPageHtml({
  origin = "词汇书库",
  relation = "1 / 1",
  quiz,
  quizState = {},
  quizLang = "zh",
  autoAdvance = false,
  aiEnabled = false,
  aiLoading = false,
  isLast = false
}) {
  const contexts = Array.isArray(quiz?.contexts) ? quiz.contexts : [];
  const ctxIdx = Math.max(0, Math.min(Math.max(0, contexts.length - 1), Number(quizState.activeContextIdx) || 0));
  const ctx = contexts[ctxIdx] || null;
  const expanded = Boolean(quizState.expanded);
  const chosenId = quizState.chosenId || null;
  const answered = Boolean(chosenId);
  const chosenOpt = answered ? quiz.options.find((o) => o.id === chosenId) || null : null;
  const correctOpt = quiz?.options?.find((o) => o.correct) || null;
  const isCorrect = Boolean(chosenOpt?.correct);
  const isEnOpts = quizLang === "en";

  const topbar = `
    <header class="topbar dq-topbar">
      <button class="icon-btn" type="button" data-action="layer-back" aria-label="返回上一层">${icon("arrowLeft")}</button>
      <div class="topbar-context">
        <span class="mono">${esc(origin)} · ${esc(relation)}</span>
        <strong>语境刷词</strong>
      </div>
      <div class="top-actions dq-top-actions">
        <button class="dq-pill-btn dq-ai-btn${aiEnabled ? " is-active" : ""}" type="button" data-action="deck-quiz-toggle-ai" aria-pressed="${aiEnabled}" title="${aiEnabled ? "AI 精准出题已开启（点此切回 0 Token）" : "当前 0 Token · 点此开启 AI 精准出题"}">
          <span class="notranslate" translate="no">AI</span>
        </button>
        <button class="dq-pill-btn${isEnOpts ? " is-active" : ""}" type="button" data-action="deck-quiz-lang" aria-pressed="${isEnOpts}" title="切换中/英选项">
          <span class="notranslate" translate="no">${isEnOpts ? "EN" : "中"}</span>
        </button>
        <button class="dq-pill-btn" type="button" data-action="deck-toggle-mode" title="切换直看词卡模式">词卡</button>
      </div>
    </header>`;

  const metaRow = ctx
    ? `
      <div class="dq-meta-row">
        <span class="dq-source-pill ${sourceToneClass(ctx.sourceKind)}">${esc(ctx.sourceLabel)}</span>
        <div class="dq-meta-tools">
          ${contexts.length > 1
            ? `<button class="dq-mini-btn" type="button" data-action="deck-quiz-cycle-ctx" aria-label="换一段语境">换一段 ${ctxIdx + 1}/${contexts.length}</button>`
            : ""}
          <button class="dq-mini-btn dq-speak-btn" type="button" data-action="deck-quiz-speak" aria-label="朗读短文" title="朗读短文">${icon("volume")}</button>
        </div>
      </div>`
    : `
      <div class="dq-meta-row">
        <span class="dq-source-pill is-fallback">本地无语境短文 · 词义快测</span>
        <div class="dq-meta-tools">
          <button class="dq-mini-btn dq-speak-btn" type="button" data-action="deck-quiz-speak-word" aria-label="朗读单词" title="朗读单词">${icon("volume")}</button>
        </div>
      </div>`;

  const passageBlock = ctx
    ? `
      <div class="dq-passage-card">
        <p class="dq-passage notranslate" translate="no" lang="en">${renderHighlightedPassage(ctx, expanded)}</p>
        ${ctx.isTrimmed
          ? `<button class="dq-expand-btn" type="button" data-action="deck-quiz-expand" aria-expanded="${expanded}">${expanded ? "收起短文" : "展开整段"}</button>`
          : ""}
      </div>`
    : `
      <div class="dq-passage-card is-word-only">
        <button type="button" class="dq-solo-word notranslate" translate="no" lang="en" data-action="deck-quiz-speak-word">${esc(quiz?.displayTerm || "")}</button>
        <p class="dq-solo-hint">精读文档与本地缓存中暂未命中该词短文，直接选出最接近的意思。</p>
      </div>`;

  const cueRow = `
    <div class="dq-cue-row">
      <div class="dq-target-chip">
        <button type="button" class="dq-target-word notranslate" translate="no" lang="en" data-action="deck-quiz-speak-word">${esc(quiz?.displayTerm || "")}</button>
        ${quiz?.phonetic ? `<span class="dq-target-phonetic notranslate" translate="no">${esc(quiz.phonetic)}</span>` : ""}
        ${quiz?.pos ? `<span class="dq-target-pos notranslate" translate="no">${esc(quiz.pos)}</span>` : ""}
      </div>
      <span class="dq-prompt-label">${aiLoading ? "AI 精编中…" : (quiz?.aiEnhanced ? (isEnOpts ? "AI · Closest meaning" : "AI 精编 · 选出最相近的意思") : (isEnOpts ? "Closest meaning" : "选出最相近的意思"))}</span>
    </div>`;

  let bodyInteractive = "";
  if (!quiz?.hasMeaning) {
    bodyInteractive = `
      <div class="dq-uncached-box" role="status">
        <p class="dq-uncached-title">该词条尚未在本地缓存释义</p>
        <p class="dq-uncached-sub">${aiLoading ? "正在用 AI 生成语境短句与双语选项…" : "语境刷词默认 0 Token 运行，不会自动调用模型。可点顶部「AI」即时出题、下方加载词条，或直接跳过下一词。"}</p>
        <div class="dq-action-row">
          <button class="dq-btn dq-btn-primary" type="button" data-action="deck-quiz-reveal">查看并加载词条</button>
          <button class="dq-btn dq-btn-secondary" type="button" data-action="deck-quiz-next">${isLast ? "完成本轮" : "跳过 →"}</button>
        </div>
      </div>`;
  } else {
    const optionsHtml = quiz.options.map((opt, idx) => {
      const letter = OPT_LETTERS[idx] || String(idx + 1);
      const label = optionText(opt, quizLang);
      const states = [];
      if (answered) {
        if (opt.correct) states.push("is-correct");
        else if (opt.id === chosenId) states.push("is-wrong");
        else states.push("is-dimmed");
      }
      const revealMeta = answered && !opt.correct && opt.sourceWord
        ? `<span class="dq-opt-origin notranslate" translate="no">${opt.tag ? `${esc(opt.tag)} · ` : ""}${esc(opt.sourceWord)}</span>`
        : "";
      const mark = answered
        ? (opt.correct ? `<span class="dq-opt-mark" aria-hidden="true">✓</span>` : (opt.id === chosenId ? `<span class="dq-opt-mark" aria-hidden="true">×</span>` : ""))
        : "";
      return `
        <button
          class="dq-opt ${states.join(" ")}"
          type="button"
          data-action="deck-quiz-pick"
          data-opt-id="${attr(opt.id)}"
          aria-pressed="${opt.id === chosenId}"
          ${answered ? "aria-disabled=\"true\"" : ""}
        >
          <span class="dq-opt-key" aria-hidden="true">${letter}</span>
          <span class="dq-opt-copy">
            <span class="dq-opt-text"${isEnOpts ? ' lang="en"' : ""}>${esc(label)}</span>
            ${revealMeta}
          </span>
          ${mark}
        </button>`;
    }).join("");

    const complement = answered && correctOpt ? complementText(correctOpt, quizLang) : "";
    const ctxNote = answered ? (ctx?.contextNote || (isEnOpts ? quiz.explanation?.en : quiz.explanation?.zh) || "") : "";
    const showNote = ctxNote && ctxNote !== optionText(correctOpt || {}, quizLang) && ctxNote !== complement;

    const feedbackHtml = answered
      ? `
        <div class="dq-feedback ${isCorrect ? "is-correct" : "is-wrong"}" role="status" aria-live="polite">
          <div class="dq-verdict-head">
            <strong class="dq-verdict-title">${isCorrect ? "答对了" : "再看一眼"}</strong>
            ${isCorrect && autoAdvance ? `<span class="dq-auto-hint">即将切下一词…</span>` : ""}
          </div>
          ${complement ? `<p class="dq-verdict-comp">${esc(complement)}</p>` : ""}
          ${showNote ? `<p class="dq-verdict-note">${esc(ctxNote)}</p>` : ""}
          <div class="dq-action-row">
            ${isCorrect
              ? `
                <button class="dq-btn dq-btn-primary" type="button" data-action="deck-quiz-next">${isLast ? "查看本轮小结" : "下一词 →"}</button>
                <button class="dq-btn dq-btn-secondary" type="button" data-action="deck-quiz-reveal">看完整词条</button>`
              : `
                <button class="dq-btn dq-btn-primary" type="button" data-action="deck-quiz-reveal">看完整词条</button>
                <button class="dq-btn dq-btn-secondary" type="button" data-action="deck-quiz-next">${isLast ? "查看本轮小结" : "下一词 →"}</button>`}
          </div>
        </div>`
      : `
        <div class="dq-footer-bar">
          <button class="dq-auto-toggle${autoAdvance ? " is-on" : ""}" type="button" data-action="deck-quiz-toggle-auto" aria-pressed="${autoAdvance}">
            <span class="dq-auto-dot" aria-hidden="true"></span>
            <span>答对自动切词</span>
          </button>
          <button class="dq-skip-link" type="button" data-action="deck-quiz-reveal">不认识 · 看词条</button>
        </div>`;

    bodyInteractive = `
      <div class="dq-options" role="group" aria-label="词义选项">${optionsHtml}</div>
      ${feedbackHtml}`;
  }

  return `
    <div class="deck-quiz-screen" data-quiz-lang="${attr(quizLang)}">
      ${topbar}
      <div class="dq-stage">
        <div class="dq-hero">
          ${metaRow}
          ${passageBlock}
          ${cueRow}
        </div>
        <div class="dq-panel">
          ${bodyInteractive}
        </div>
      </div>
    </div>`;
}

export function deckQuizSummaryHtml({ origin = "词汇书库", total = 0, answeredCount = 0, correctCount = 0, readerHits = 0, missedCount = 0 }) {
  const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  return `
    <div class="deck-quiz-screen is-summary">
      <header class="topbar dq-topbar">
        <button class="icon-btn" type="button" data-action="layer-back" aria-label="返回上一层">${icon("arrowLeft")}</button>
        <div class="topbar-context">
          <span class="mono">${esc(origin)}</span>
          <strong>本轮小结</strong>
        </div>
        <div class="top-actions dq-top-actions">
          <button class="dq-pill-btn" type="button" data-action="deck-toggle-mode">词卡</button>
        </div>
      </header>
      <div class="dq-summary-stage">
        <span class="dq-source-pill is-reader">0 Token · 语境刷词完成</span>
        <h2 class="dq-summary-title">${correctCount} / ${Math.max(answeredCount, total)}</h2>
        <p class="dq-summary-sub">正确率 ${accuracy}%${readerHits > 0 ? ` · 其中 ${readerHits} 词命中你的精读内容` : ""}</p>
        <div class="dq-summary-stats">
          <div class="dq-stat-cell">
            <strong>${total}</strong>
            <span>本轮词数</span>
          </div>
          <div class="dq-stat-cell">
            <strong>${correctCount}</strong>
            <span>一次选对</span>
          </div>
          <div class="dq-stat-cell">
            <strong>${missedCount}</strong>
            <span>待重刷</span>
          </div>
        </div>
        <div class="dq-action-row dq-summary-actions">
          ${missedCount > 0
            ? `<button class="dq-btn dq-btn-primary" type="button" data-action="deck-quiz-retry-missed">重刷待巩固 (${missedCount})</button>`
            : `<button class="dq-btn dq-btn-primary" type="button" data-action="deck-quiz-restart">再刷一轮</button>`}
          ${missedCount > 0
            ? `<button class="dq-btn dq-btn-secondary" type="button" data-action="deck-quiz-restart">全部重刷</button>`
            : ""}
          <button class="dq-btn dq-btn-secondary" type="button" data-action="layer-back">返回书库</button>
        </div>
      </div>
    </div>`;
}
