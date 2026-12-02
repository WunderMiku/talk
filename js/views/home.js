/* ============================================================
   talk. — Home screen view, daily entry, moods & input-mode helper
   ============================================================ */

import { $, esc, attr, shorten, posLabel } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { pickDailyWord } from "../features/daily-word.js";
import { formatRssDate } from "../features/rss.js";

export function dayNumber(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date - start) / 86400000);
}

/* Phones pick a keyboard from inputmode. Use standard inputmode="text"
   (non-standard "latin" confuses Android WebView IMEs) and never mutate
   attributes on an actively focused input, which forces Chromium/Android
   ImeAdapter to restart input and breaks mid-text cursor insertion. */
export function inputModeFor(lang) {
  if (lang === "zh") return { inputmode: "text", lang: "zh-CN", autocapitalize: "off" };
  return { inputmode: "text", lang: "en", autocapitalize: "none" };
}

export function applyInputMode(target, lang, { force = false } = {}) {
  if (!target) return;
  if (!force && document.activeElement === target) return;
  const mode = inputModeFor(lang);
  if (target.getAttribute("inputmode") !== mode.inputmode) target.setAttribute("inputmode", mode.inputmode);
  if (target.getAttribute("lang") !== mode.lang) target.setAttribute("lang", mode.lang);
  if (target.getAttribute("autocapitalize") !== mode.autocapitalize) target.setAttribute("autocapitalize", mode.autocapitalize);
}

export function createHomeView({
  state,
  data: DATA,
  copyFor,
  sanitizeHistory,
  homeTopbar,
  themeSalonMarkup,
  currentThemeDeck,
  cachedWordRecords = () => [],
  getWordbookTerms = () => [],
  getPinnedRssLatest = () => null
}) {
  function dailyEntry(date = new Date()) {
    return pickDailyWord({
      date,
      wordbookTerms: getWordbookTerms(),
      cachedWords: cachedWordRecords(),
      builtinWords: DATA.words || {},
      builtinDailyKeys: Array.isArray(DATA.dailyWords) ? DATA.dailyWords : []
    });
  }

  function visibleMoods() {
    const pool = Array.isArray(DATA.moods) ? DATA.moods : [];
    if (!pool.length) return [];
    const count = Math.min(3, pool.length);
    const start = (dayNumber() + state.moodOffset) % pool.length;
    return Array.from({ length: count }, (_, index) => pool[(start + index) % pool.length]);
  }

  function moodCardsMarkup(moods) {
    return moods.map((mood) => `
      <button class="mood-card ${mood.tone}" type="button" data-action="word" data-word="${attr(mood.target)}" aria-label="探索${attr(mood.title)}">
        <span class="mood-kicker"><span>${esc(mood.kicker)}</span><span>↗</span></span>
        <strong class="mood-title">${esc(mood.title)}</strong>
        <span class="mood-words">${esc(mood.words)}</span>
      </button>`).join("");
  }

  function renderMoods() {
    const container = $("#mood-scroll");
    if (!container) return;
    const moods = visibleMoods();
    container.innerHTML = moodCardsMarkup(moods);
    const count = $("#mood-count");
    if (count) count.textContent = `${String(moods.length).padStart(2, "0")} 组词单`;
    container.classList.remove("is-swapping");
    void container.offsetWidth;
    container.classList.add("is-swapping");
  }

  function homeRssMarkup() {
    const pinned = getPinnedRssLatest();
    if (!pinned || !pinned.feed || !pinned.item) return "";
    const { feed, item } = pinned;
    const dateLabel = formatRssDate(item.publishedAt);
    const bylineParts = [];
    if (item.author) bylineParts.push(`By ${item.author}`);
    if (feed.host) bylineParts.push(feed.host);
    const byline = bylineParts.join(" · ");
    return `
      <section class="section home-rss reveal is-in" id="home-rss" style="--d:2.2" aria-label="订阅来信">
        <div class="section-head">
          <div>
            <span class="section-kicker">RSS DISPATCH · 订阅来信</span>
            <h2>${esc(feed.displayTitle)}</h2>
          </div>
          <div class="rss-section-right">
            ${dateLabel ? `<span class="side-note">${esc(dateLabel)}</span>` : ""}
            <button class="rss-home-refresh" type="button" data-action="rss-refresh-home" title="刷新订阅" aria-label="刷新订阅">${icon("refresh")}</button>
          </div>
        </div>
        <article class="rss-dispatch">
          <div class="rss-dispatch-masthead">
            <span class="mono">${esc(feed.host || feed.displayTitle)}</span>
            <span class="rss-dispatch-badge"><i></i>最新一篇</span>
          </div>
          <h3 class="rss-dispatch-title notranslate" translate="no" lang="en">${esc(item.title)}</h3>
          ${byline ? `<div class="rss-dispatch-byline">${esc(byline)}</div>` : ""}
          ${item.summary ? `<p class="rss-dispatch-excerpt notranslate" translate="no" lang="en">${esc(item.summary)}</p>` : ""}
          <div class="rss-dispatch-foot">
            <button class="rss-dispatch-read-btn" type="button" data-action="rss-open-reader" data-feed-id="${attr(feed.id)}" data-article-id="${attr(item.id)}">
              <span>进入精读</span>
              <span class="rss-dispatch-arrow">${icon("arrowUpRight")}</span>
            </button>
            ${item.link ? `<a class="rss-dispatch-origin" href="${attr(item.link)}" target="_blank" rel="noopener noreferrer">阅读原文 ↗</a>` : ""}
          </div>
        </article>
      </section>`;
  }

  function refreshHomeRss() {
    const homeScreen = document.querySelector('.screen[data-page="home"]');
    if (!homeScreen) return;
    const existing = homeScreen.querySelector("#home-rss");
    const html = homeRssMarkup();
    if (!html) {
      if (existing) existing.remove();
      return;
    }
    const tpl = document.createElement("template");
    tpl.innerHTML = html.trim();
    const nextNode = tpl.content.firstElementChild;
    if (!nextNode) return;
    if (existing) {
      existing.replaceWith(nextNode);
    } else {
      const salon = homeScreen.querySelector("#theme-salon");
      if (salon) salon.before(nextNode);
      else homeScreen.appendChild(nextNode);
    }
    if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(nextNode);
  }

  function homePage() {
    const dictionaryHistory = state.history.filter((item) => item.type !== "translation");
    const recent = dictionaryHistory.length ? dictionaryHistory.slice(0, 3) : sanitizeHistory(DATA.recent);
    const daily = dailyEntry();
    const copy = copyFor("home");
    const registerLabels = { common: "日常", formal: "正式", literary: "文学", informal: "口语", technical: "技术" };
    const dailyKickerTag = daily?.dailyKickerLabel || (daily && registerLabels[daily.register]) || "每日";
    const dailyKicker = daily ? `${String(dayNumber()).padStart(3, "0")} · ${dailyKickerTag}` : "每日";
    const dailyBadge = daily?.dailyBadge || "今日词条";
    const dailyMeta = daily
      ? ([daily.phonetic || "", daily.pos ? posLabel(daily.pos) : ""].filter(Boolean).join(" · ")
        || (daily.dailySource === "wordbook" ? "词册收藏" : ""))
      : "";
    const pureEn = Boolean(window.TALK_I18N?.isPureEnglish);
    const hasCjk = (s) => /[\u3400-\u9fff]/.test(String(s || ""));
    const dailyMeaning = daily
      ? (pureEn
          ? (daily.short && !hasCjk(daily.short)
              ? daily.short
              : (!hasCjk(daily.translation) && daily.translation)
                ? daily.translation
                : "From your wordbook · Tap to explore")
          : (daily.translation || daily.short || ""))
      : "";
    return `
      ${homeTopbar()}
      <section class="home-hero">
        <div class="eyebrow reveal" style="--d:0"><span class="spark"></span>${esc(copy.eyebrow)}</div>
        <h1 class="home-title reveal" style="--d:0.5">${esc(copy.titleLead)}<em>${esc(copy.titleAccent)}</em></h1>
        <p class="home-lede reveal" style="--d:1">${copy.lede}</p>
      </section>
      ${copy.manifesto ? `<div class="theme-manifesto reveal" style="--d:1.2"><span class="manifesto-ru">${esc(copy.manifesto.ru)}</span>${pureEn ? "" : `<span class="manifesto-zh">${esc(copy.manifesto.zh)}</span>`}</div>` : ""}

      <div class="search-wrap reveal" style="--d:1.5">
        <div class="section-head search-section-head">
          <div>
            <span class="section-kicker">${esc(copy.searchSectionKicker || "词 · 意群 · 句子 · 语境")}</span>
            <h2>${esc(copy.searchSectionTitle || "查词与拆句")}</h2>
          </div>
          <span class="side-note">${esc(copy.searchSectionNote || "AUTO")}</span>
        </div>
        <form class="search-card" id="search-form" novalidate>
          <div class="search-top">
            <span class="mono">${esc(copy.searchKicker)}</span>
            <div class="mode-switch" role="group" aria-label="查询模式">
              <button class="mode-btn ${state.mode === "auto" ? "active" : ""}" type="button" data-action="mode" data-mode="auto" aria-pressed="${state.mode === "auto"}">${esc(copy.modes.auto)}</button>
              <button class="mode-btn ${state.mode === "word" ? "active" : ""}" type="button" data-action="mode" data-mode="word" aria-pressed="${state.mode === "word"}">${esc(copy.modes.word)}</button>
              <button class="mode-btn ${state.mode === "chunk" ? "active" : ""}" type="button" data-action="mode" data-mode="chunk" aria-pressed="${state.mode === "chunk"}">${esc(copy.modes.chunk || "意群")}</button>
              <button class="mode-btn ${state.mode === "sentence" ? "active" : ""}" type="button" data-action="mode" data-mode="sentence" aria-pressed="${state.mode === "sentence"}">${esc(copy.modes.sentence)}</button>
            </div>
          </div>
          <div class="search-row">
            <textarea class="search-input" id="search-input" rows="1" placeholder="${attr(copy.searchPlaceholder)}" aria-label="单词或句子" spellcheck="false"></textarea>
            <button class="search-submit" type="submit" aria-label="查询">${icon("arrowUpRight")}</button>
          </div>
          <div class="search-bottom">
            <span class="detected"><i></i><span id="detect-label">自动 · 单词</span></span>
            <span class="search-kbd"><span>↵</span> to search</span>
          </div>
        </form>
      </div>

      <div class="recent-row home-recent reveal" style="--d:1.75" aria-label="最近查询">
        <span class="recent-label">${esc(copy.recentLabel)}</span>
        ${recent.map((item) => `
          <button class="chip" type="button" data-action="lookup" data-query="${attr(item.query)}" data-type="${attr(item.type)}">
            ${item.type === "sentence" ? `<span class="quote-dot"></span>` : ""}
            ${esc(shorten(item.query, 34))}
          </button>`).join("")}
      </div>

      <section class="section daily-section reveal" style="--d:2">
        <div class="section-head">
          <div>
            <span class="section-kicker">${esc(copy.dailySectionKicker)}</span>
            <h2>${esc(copy.dailySectionTitle)}</h2>
          </div>
          <span class="side-note">N° ${String(dayNumber()).padStart(3, "0")}</span>
        </div>
        ${daily ? `<button class="daily${daily.isFestival ? " is-festival" : ""}" type="button" data-action="word" data-word="${attr(daily.word)}" data-initial="${attr(String(daily.word || "T").trim().charAt(0).toUpperCase())}" aria-label="打开 ${attr(daily.word)}">
          <div class="daily-top">
            <span class="mono">${esc(dailyKicker)}</span>
            <span class="daily-badge"><i></i>${esc(dailyBadge)}</span>
          </div>
          <div class="daily-main">
            <p class="daily-word">${esc(daily.word)}</p>
            <div class="daily-phonetic">${esc(dailyMeta)}</div>
          </div>
          <div class="daily-bottom">
            <p class="daily-meaning">${esc(dailyMeaning)}</p>
            <span class="daily-arrow">${icon("arrowUpRight")}</span>
          </div>
        </button>` : ""}
      </section>

      ${homeRssMarkup()}

      <section class="section theme-salon reveal" id="theme-salon" style="--d:2.5">
        ${themeSalonMarkup(currentThemeDeck())}
      </section>

      <footer class="home-footer">
        <span>${esc(copy.footerLeft)}</span><i></i><span>${esc(copy.footerRight)}</span>
      </footer>`;
  }

  return {
    dailyEntry,
    visibleMoods,
    renderMoods,
    refreshHomeRss,
    homePage
  };
}
