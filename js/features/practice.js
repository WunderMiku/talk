/* ============================================================
   talk. — Pushed-output sentence practice & micro-diagnosis
   (Swain Output Hypothesis + Nation Productive Dimension)
   ============================================================ */

import { $, esc, attr, blockHead, isPureEnglish } from "../core/utils.js";
import { icon } from "../core/icons.js";

const PRACTICE_KV_KEY = "talk.practice.v1";

function practiceKey(kind, term) {
  const normKind = kind === "chunk" ? "chunk" : "word";
  const normTerm = String(term || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!normTerm) return "";
  const lang = typeof window !== "undefined" ? (window.TALK_I18N?.lang || "zh") : "zh";
  const suffix = lang === "pure-en" ? "::pure-en" : lang === "en" ? "::en" : "";
  return `${normKind}:${normTerm}${suffix}`;
}

function normalizeVerdict(raw) {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "natural" || v === "almost" || v === "off") return v;
  return "almost";
}

function defaultVerdictLabel(verdict) {
  if (verdict === "natural") return "地道自然";
  if (verdict === "off") return "建议调整";
  return "意思通 · 略有缝隙";
}

function normalizePracticeFeedback(raw, attempt) {
  const data = raw && typeof raw === "object" ? raw : {};
  const verdict = normalizeVerdict(data.verdict);
  const verdictLabel = String(data.verdictLabel || "").trim() || defaultVerdictLabel(verdict);
  const worked = String(data.worked || "").trim();
  const gap = String(data.gap || "").trim();
  const natural = String(data.natural || "").trim();
  let alt = null;
  if (data.alt && typeof data.alt === "object") {
    const en = String(data.alt.en || "").trim();
    const label = String(data.alt.label || "另一语气").trim();
    if (en) alt = { label, en };
  }
  return {
    attempt: String(attempt || "").trim(),
    verdict,
    verdictLabel,
    worked,
    gap,
    natural,
    alt,
    demo: Boolean(data.demo),
    at: Date.now()
  };
}

function demoPracticeFeedback({ kind, term, attempt }) {
  const cleanTerm = String(term || "").trim();
  const cleanAttempt = String(attempt || "").trim();
  const lowerAttempt = cleanAttempt.toLowerCase();
  const lowerTerm = cleanTerm.toLowerCase();
  const headToken = lowerTerm.split(/\s+/)[0] || lowerTerm;
  const stem = headToken.length > 4 ? headToken.slice(0, headToken.length - 1) : headToken;
  const hasTerm = Boolean(lowerTerm && (lowerAttempt.includes(lowerTerm) || (stem && lowerAttempt.includes(stem))));
  const hasChinese = /[\u3400-\u9fff]/.test(cleanAttempt);
  const pureEn = isPureEnglish();

  if (!hasTerm) {
    return normalizePracticeFeedback({
      verdict: "off",
      verdictLabel: pureEn ? "Offline demo · Target term missing" : "离线演练 · 未检测到目标表达",
      worked: pureEn
        ? "Good start — putting your own sentence together is the fastest way to lock a word in."
        : "你已经迈出了主动造句的第一步，句子结构本身很清晰。",
      gap: pureEn
        ? `Offline demo did not detect "${cleanTerm}" (or its inflected form) in your sentence. Connect a model for native-level collocation and register feedback.`
        : `离线演示模式检测到句中尚未包含「${cleanTerm}」（或其词形变化）。连接模型后可针对任意中英混写给出母语级搭配与语域诊脉。`,
      natural: kind === "chunk"
        ? `In everyday speech, try anchoring your thought around "${cleanTerm}" right where the key action sits.`
        : `Try weaving "${cleanTerm}" directly into the sentence so its natural collocation carries the meaning.`,
      demo: true
    }, cleanAttempt);
  }

  return normalizePracticeFeedback({
    verdict: hasChinese ? "almost" : "natural",
    verdictLabel: pureEn
      ? "Offline demo · Term in context"
      : (hasChinese ? "离线演练 · 中英混写已捕获" : "离线演练 · 表达已入句"),
    worked: pureEn
      ? `Nice — you put "${cleanTerm}" to work in a real sentence.`
      : `成功把「${cleanTerm}」放进了真实语境里，完成了从查懂到主动产出的第一步。`,
    gap: pureEn
      ? "Running in offline demo mode. Connect an AI model for native-editor feedback on collocations, articles, and register."
      : (hasChinese
        ? "当前为离线演示模式；连接 AI 模型后，会把你的中英混写无缝转成母语地道句，并逐词指出介词、搭配和语域差异。"
        : "当前为离线演示模式；连接 AI 模型后，会从母语编辑视角检查动词搭配、冠词与语域是否完全自然。"),
    natural: cleanAttempt,
    demo: true
  }, cleanAttempt);
}

const NO_OP_GAP_RE = /^(?:暂无|无|没有|无需修改|不需要修改|不用改|很自然|已经很自然|none|n\/a|no\s*(?:changes?|gap|gaps|issues?)\s*(?:needed)?)[。.!！\s]*$/i;

export function practiceGapRowHtml(fb) {
  const gap = String(fb?.gap || "").trim();
  if (!gap) return "";
  if (fb?.verdict === "natural") {
    if (NO_OP_GAP_RE.test(gap)) return "";
    return `<p class="practice-row"><span class="practice-row-tag is-polish">更进一步</span><span>${esc(gap)}</span></p>`;
  }
  return `<p class="practice-row"><span class="practice-row-tag is-gap">语境缝隙</span><span>${esc(gap)}</span></p>`;
}

export function createPracticeFeature({
  state,
  llm,
  kvGet,
  kvSet,
  hasModelConfig,
  englishDirective,
  toast
}) {
  function loadStore() {
    const raw = kvGet(PRACTICE_KV_KEY, {});
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  }

  function getRecord(kind, term) {
    const key = practiceKey(kind, term);
    if (!key) return null;
    const store = loadStore();
    return store[key] || null;
  }

  function saveAttempt(kind, term, feedback) {
    const key = practiceKey(kind, term);
    if (!key) return 0;
    const store = loadStore();
    const prev = store[key] || { count: 0, last: null };
    const nextCount = (Number(prev.count) || 0) + 1;
    const nextStore = {
      ...store,
      [key]: { count: nextCount, last: feedback }
    };
    kvSet(PRACTICE_KV_KEY, nextStore);
    return nextCount;
  }

  function practiceCountFor(kind, term) {
    const rec = getRecord(kind, term);
    return Number(rec?.count) || 0;
  }

  function feedbackCardHtml(fb) {
    if (!fb) return "";
    const toneClass = fb.verdict === "natural"
      ? "is-natural"
      : fb.verdict === "off"
        ? "is-off"
        : "is-almost";
    return `
      <div class="practice-result ${toneClass}">
        <div class="practice-result-head">
          <span class="practice-verdict-pill ${toneClass}">${esc(fb.verdictLabel)}</span>
          ${fb.demo ? `<span class="practice-demo-tag">演示诊脉</span>` : ""}
          <button class="link-btn practice-refine-btn" type="button" data-action="practice-again" data-attempt="${attr(fb.attempt)}">继续打磨</button>
        </div>
        ${fb.attempt ? `<p class="practice-your-line"><span class="practice-row-tag">你的句子</span><span class="practice-your-text">${esc(fb.attempt)}</span></p>` : ""}
        ${fb.worked ? `<p class="practice-row"><span class="practice-row-tag is-ok">用对了</span><span>${esc(fb.worked)}</span></p>` : ""}
        ${practiceGapRowHtml(fb)}
        ${fb.natural ? `
        <div class="practice-natural-box">
          <div class="practice-natural-head">
            <span class="practice-row-tag is-native">母语顺手说</span>
            <div class="practice-natural-actions">
              <button class="example-speak" type="button" data-action="speak" data-text="${attr(fb.natural)}" aria-label="朗读改写句">${icon("volume")}</button>
              <button class="example-speak" type="button" data-action="copy-text" data-copy-text="${attr(fb.natural)}" aria-label="复制改写句">${icon("copy")}</button>
            </div>
          </div>
          <p class="practice-natural-en">${esc(fb.natural)}</p>
        </div>` : ""}
        ${fb.alt?.en ? `
        <div class="practice-alt-row">
          <span class="practice-row-tag">${esc(fb.alt.label || "另一语气")}</span>
          <span class="practice-alt-en">${esc(fb.alt.en)}</span>
          <button class="example-speak" type="button" data-action="speak" data-text="${attr(fb.alt.en)}" aria-label="朗读变体">${icon("volume")}</button>
        </div>` : ""}
      </div>`;
  }

  function practiceBlockHtml({ kind = "word", term = "", gloss = "", short = "", blockNo = "08" }) {
    const cleanTerm = String(term || "").trim();
    if (!cleanTerm) return "";
    const rec = getRecord(kind, cleanTerm);
    const count = Number(rec?.count) || 0;
    const subLabel = count ? `已主动用过 ${count} 次` : "输出诊脉";
    return `
      <section class="block practice-block reveal" style="--d:3.1" data-practice-block data-practice-kind="${attr(kind)}" data-practice-term="${attr(cleanTerm)}">
        ${blockHead(blockNo, "试写一句", subLabel)}
        <div class="practice-card">
          <form class="practice-form" data-practice-kind="${attr(kind)}" data-practice-term="${attr(cleanTerm)}" data-practice-gloss="${attr(gloss || "")}" data-practice-short="${attr(short || "")}" novalidate>
            <textarea class="practice-input" rows="2" placeholder="用「${attr(cleanTerm)}」造半句你的话（可中英混写）…" aria-label="用 ${attr(cleanTerm)} 造句" spellcheck="false"></textarea>
            <div class="practice-form-foot">
              <span class="practice-hint">母语编辑视角 · 校验搭配、语域与中式直译</span>
              <button class="btn btn-primary practice-submit" type="submit">${icon("sparkle")} 诊脉</button>
            </div>
          </form>
          <div class="practice-feedback">${rec?.last ? feedbackCardHtml(rec.last) : ""}</div>
        </div>
      </section>`;
  }

  async function submitPracticeForm(form) {
    if (!form || form.dataset.busy === "1") return;
    const input = $(".practice-input", form);
    const submitBtn = $(".practice-submit", form);
    const block = form.closest("[data-practice-block]");
    const feedbackHost = block ? $(".practice-feedback", block) : null;
    const attempt = String(input?.value || "").trim();
    const kind = form.dataset.practiceKind === "chunk" ? "chunk" : "word";
    const term = String(form.dataset.practiceTerm || "").trim();
    const gloss = String(form.dataset.practiceGloss || "").trim();
    const short = String(form.dataset.practiceShort || "").trim();

    if (!attempt) {
      toast("先试着写半句话，哪怕中英混写也行");
      input?.focus();
      return;
    }

    form.dataset.busy = "1";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = window.TALK_I18N?.t ? window.TALK_I18N.t("诊脉中…") : "诊脉中…";
    }
    if (feedbackHost) {
      const msg = window.TALK_I18N?.t ? window.TALK_I18N.t("正在以母语编辑视角检查搭配与语域…") : "正在以母语编辑视角检查搭配与语域…";
      feedbackHost.innerHTML = `<div class="practice-loading"><span class="loading-dots"><i></i><i></i><i></i></span><span>${esc(msg)}</span></div>`;
    }

    try {
      let feedback;
      if (hasModelConfig()) {
        const promptBase = window.TALK_PROMPTS?.practice || "";
        const system = `${promptBase}${englishDirective ? englishDirective() : ""}`;
        const payload = JSON.stringify({ kind, term, gloss, short, attempt });
        const parsed = await llm.requestJson({
          settings: state.settings,
          system,
          user: payload,
          maxTokens: 700,
          temperature: 0.35,
          label: "输出诊脉"
        });
        feedback = normalizePracticeFeedback(parsed, attempt);
      } else {
        feedback = demoPracticeFeedback({ kind, term, attempt });
      }
      const nextCount = saveAttempt(kind, term, feedback);
      if (feedbackHost) {
        feedbackHost.innerHTML = feedbackCardHtml(feedback);
        if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(feedbackHost);
      }
      const subEl = block ? $(".block-note", block) : null;
      if (subEl) {
        const subText = `已主动用过 ${nextCount} 次`;
        subEl.textContent = window.TALK_I18N?.t ? window.TALK_I18N.t(subText) : subText;
      }
      if (input) input.value = "";
    } catch (error) {
      if (feedbackHost) {
        feedbackHost.innerHTML = `<div class="practice-error"><span>诊脉失败：${esc(String(error?.message || "请稍后再试"))}</span></div>`;
      }
    } finally {
      form.dataset.busy = "0";
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${icon("sparkle")} ${window.TALK_I18N?.t ? window.TALK_I18N.t("诊脉") : "诊脉"}`;
      }
    }
  }

  const actions = {
    "practice-again"({ event, target }) {
      event.preventDefault();
      const block = target.closest("[data-practice-block]");
      const input = block ? $(".practice-input", block) : null;
      if (!input) return;
      const prev = String(target.dataset.attempt || "").trim();
      if (prev && !input.value.trim()) input.value = prev;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  };

  return {
    practiceBlockHtml,
    practiceCountFor,
    submitPracticeForm,
    actions
  };
}
