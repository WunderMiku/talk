/* ============================================================
   talk. — History, Reverse Threads & Wordbooks drawer sheet
   ============================================================ */

import {
  $,
  esc,
  attr,
  shorten,
  normalizeWord,
  chunkSlug,
  timeAgo,
  tapFeedback
} from "../core/utils.js";
import { icon } from "../core/icons.js";

function downloadTextFile(text, filename, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createHistorySheet({
  state,
  data: DATA,
  openSheetShell,
  closeSheet,
  listReverseThreads,
  syncSavedFromWordbooks,
  parseSavedEntry,
  findSavedIndex,
  persistSaved,
  persistHistory,
  cacheGetWord,
  cacheGetChunk,
  cacheFindSentenceByText = () => null,
  cacheHasSentenceText = () => false,
  hasModelConfig,
  callWordbookAi,
  batchLoader,
  openWordbookDeck,
  navigate,
  runSearch,
  openWordLayer,
  restoreSheetOrigin,
  toast
}) {
  let historySheetTab = "history"; // "history" | "wordbooks"
  let historyTabRemembered = false;
  let historySubTab = "recent";    // "recent" | "reverse"
  let wordbookSubTab = "books";    // "books" | "sentences"
  let activeWordbookId = null;     // null = shelf list, string = book detail
  let wordbookImportOpen = false;
  let wordbookMenuOpen = false;
  let wbInlinePanel = null;        // { type: "create"|"rename"|"move"|"delete-book"|"reset-dense", ... }
  let wordbookAuditNote = "";
  let wordbookSorting = false;
  let wordbookExtracting = false;
  // Long lists render in batches (first paint stays light); "加载更多" extends the window.
  const LIST_PAGE = 30;
  let listLimit = LIST_PAGE;
  let listViewKey = "";

  function moreRowHtml(total) {
    if (total <= listLimit) return "";
    return `<div class="history-more"><button class="wb-text-btn" type="button" data-action="history-more">加载更多（${listLimit}/${total}）</button></div>`;
  }

  function historyForCurrentModule() {
    const translating = state.module === "translator";
    return state.history.filter((item) =>
      translating ? item.type === "translation" : item.type !== "translation"
    );
  }

  function isTermLocallyCached(term) {
    const entry = parseSavedEntry(term);
    if (!entry.text) return false;
    if (entry.kind === "chunk") return Boolean(cacheGetChunk(entry.text) || DATA.chunks?.[chunkSlug(entry.text)]);
    if (entry.kind === "word") return Boolean(cacheGetWord(entry.text) || DATA.words?.[normalizeWord(entry.text)]);
    if (entry.kind === "sentence") return Boolean(cacheHasSentenceText(entry.text));
    return false;
  }

  function batchProgressCardHtml(book, job) {
    if (!job || !book || job.bookId !== book.id) return "";
    const total = Math.max(0, Number(job.total) || 0);
    const ok = Math.max(0, Number(job.succeeded) || 0);
    const fail = Math.max(0, Number(job.failed) || 0);
    const done = Math.min(total, ok + fail);
    const okPct = total ? Math.min(100, (ok / total) * 100) : 100;
    const failPct = total ? Math.min(100 - okPct, (fail / total) * 100) : 0;
    const running = job.status === "running";
    const paused = job.status === "paused";
    const uncachedRemaining = batchLoader ? batchLoader.uncachedTermsForBook(book).length : 0;

    const isSensePhase = job.phase === "senses";
    const senseTotal = Math.max(0, Number(job.senseBatchesTotal) || 0);
    const senseDone = Math.max(0, Number(job.senseBatchesDone) || 0);
    const senseFilled = Math.max(0, Number(job.senseFilledCount) || 0);
    let statusText = "";
    if (running && isSensePhase) {
      statusText = `批量补全义项例句 · ${senseDone}/${senseTotal} 批`;
    } else if (running) {
      statusText = `后台加载中 · ${done}/${total}`;
    } else if (paused) {
      statusText = `已暂停 · 已完成 ${done}/${total}`;
    } else if (job.sensesOnly) {
      statusText = fail > 0 && ok === 0
        ? "义项例句补全失败"
        : `义项例句已补全 · ${senseFilled} 条`;
    } else if (total === 0) {
      statusText = "本册词条已全部缓存";
    } else if (fail > 0 && ok === 0) {
      statusText = `加载失败 · 0/${total}`;
    } else if (fail > 0) {
      statusText = `加载完成 · 成功 ${ok}，失败 ${fail}`;
    } else if (senseFilled > 0) {
      statusText = `加载完成 · 已缓存 ${ok}/${total}，补全 ${senseFilled} 条义项例句`;
    } else {
      statusText = `加载完成 · 已缓存 ${ok}/${total}`;
    }

    const loadingPrefix = window.TALK_I18N?.t
      ? window.TALK_I18N.t(isSensePhase ? "正在补全：" : "正在加载：")
      : (isSensePhase ? "正在补全：" : "正在加载：");
    const activeLine = running && job.activeTerms?.length
      ? `<p class="wb-batch-sub">${esc(loadingPrefix)}<span class="notranslate" translate="no" lang="en">${esc(job.activeTerms.slice(0, 2).join(" · "))}</span></p>`
      : "";

    const failedPreview = fail > 0 && job.failedItems?.length
      ? `<p class="wb-batch-fail-note">失败词条：${job.failedItems.slice(0, 3).map((it) => `<span class="notranslate" translate="no" lang="en">${esc(it.label)}</span>`).join("、")}${job.failedItems.length > 3 ? ` 等 ${job.failedItems.length} 词` : ""}${job.failedItems[0]?.reason ? `（${esc(shorten(job.failedItems[0].reason, 48))}）` : ""}</p>`
      : "";

    return `
      <div class="wb-batch-card${running ? " is-running" : ""}${fail > 0 ? " has-failures" : ""}" id="wb-batch-card" data-book-id="${attr(book.id)}">
        <div class="wb-batch-head">
          <span class="wb-batch-status">${esc(statusText)}${fail > 0 && running ? ` <strong class="wb-batch-fail-pill">失败 ${fail}</strong>` : ""}</span>
          <div class="wb-text-actions">
            ${running ? `<button class="wb-text-btn" type="button" data-action="wb-batch-stop" data-book-id="${attr(book.id)}">暂停</button>` : ""}
            ${!running && fail > 0 && hasModelConfig() ? `<button class="wb-text-btn is-accent" type="button" data-action="wb-batch-retry" data-book-id="${attr(book.id)}">重试失败 (${fail})</button>` : ""}
            ${!running && paused && uncachedRemaining > 0 && hasModelConfig() ? `<button class="wb-text-btn is-accent" type="button" data-action="wb-batch-start" data-book-id="${attr(book.id)}">继续加载</button>` : ""}
            ${!running ? `<button class="wb-text-btn" type="button" data-action="wb-batch-dismiss" data-book-id="${attr(book.id)}">收起</button>` : ""}
          </div>
        </div>
        <div class="wb-batch-track" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="词册批量加载进度">
          <div class="wb-batch-fill is-ok" style="width:${okPct.toFixed(2)}%"></div>
          ${fail > 0 ? `<div class="wb-batch-fill is-fail" style="width:${failPct.toFixed(2)}%"></div>` : ""}
        </div>
        ${activeLine}
        ${failedPreview}
      </div>`;
  }

  function renderSentencesVaultPanel(wb) {
    const sentenceBook = wb.getSentenceBook ? wb.getSentenceBook() : null;
    const items = sentenceBook?.items || [];
    const bookId = sentenceBook?.id || wb.SENTENCE_BOOK_ID || "sentence-vault";
    const job = sentenceBook ? (batchLoader?.getJob?.(bookId) || null) : null;
    const isBatchRunning = Boolean(job && job.status === "running");
    const uncachedCount = sentenceBook && batchLoader ? batchLoader.uncachedTermsForBook(sentenceBook).length : 0;
    const canBatchLoad = Boolean(sentenceBook) && hasModelConfig() && Boolean(batchLoader) && (isBatchRunning || uncachedCount > 0);
    const batchBtnHtml = canBatchLoad
      ? (isBatchRunning
          ? `<button class="wb-text-btn is-accent" type="button" data-action="wb-batch-stop" data-book-id="${attr(bookId)}">暂停加载</button>`
          : `<button class="wb-text-btn" type="button" data-action="wb-batch-start" data-book-id="${attr(bookId)}" title="分批后台解析本册未缓存的 ${uncachedCount} 个句子">后台加载</button>`)
      : "";
    const pureEn = typeof window !== "undefined" && window.TALK_I18N?.lang === "pure-en";

    return `
      <div class="wb-list-header">
        <span class="wb-list-meta">${items.length} 句</span>
        <div class="wb-text-actions">
          ${batchBtnHtml}
        </div>
      </div>
      ${sentenceBook ? batchProgressCardHtml(sentenceBook, job) : ""}
      ${items.length ? `
        <div class="wb-editorial-list">
          ${items.slice(0, listLimit).map((item, idx) => {
            const entry = parseSavedEntry(item.term);
            const cachedRec = cacheFindSentenceByText(entry.text);
            const cached = Boolean(cachedRec);
            const glossRaw = cachedRec
              ? (pureEn ? (cachedRec.summaryEn || cachedRec.toneEn || "") : (cachedRec.translation || cachedRec.summary || ""))
              : "";
            return `
              <div class="wb-list-row wb-word-item wb-sentence-item">
                <button class="wb-word-trigger wb-sentence-trigger" type="button" data-action="saved-item" data-term="${attr(item.term)}" data-book-id="${attr(bookId)}" data-book-index="${idx}">
                  <span class="wb-cache-dot ${cached ? "is-cached" : ""}" title="${cached ? "本机已有句子分析缓存" : "未分析（点开按需解析）"}"></span>
                  <span class="wb-sentence-copy">
                    <strong class="wb-row-title wb-sentence-text notranslate" translate="no" lang="en">${esc(entry.label)}</strong>
                    ${glossRaw ? `<span class="wb-sentence-gloss">${esc(shorten(glossRaw, 64))}</span>` : ""}
                  </span>
                </button>
                <span class="wb-row-right">
                  <button class="wb-text-btn wb-mini-del" type="button" data-action="wb-remove-term" data-term="${attr(item.term)}" data-book-id="${attr(bookId)}" aria-label="移出句本" title="移出句本">×</button>
                </span>
              </div>`;
          }).join("")}
        </div>${moreRowHtml(items.length)}` : `
        <div class="history-empty">还没有收藏的句子。<br />在句子拆解页点书签，它们会收拢在这里。</div>`}`;
  }

  function renderWordbooksPanel() {
    const wb = window.TALK_WORDBOOKS;
    if (!wb) return '<div class="history-empty">词汇书库模块未加载。</div>';
    wb.loadStore(state.saved);
    const books = wb.listBooks();
    const st = wb.stats();
    const subTab = wordbookSubTab === "sentences" ? "sentences" : "books";
    const subPills = `
      <div class="wb-sub-pills" role="tablist">
        <button class="wb-sub-pill${subTab === "books" ? " active" : ""}" type="button" data-action="wb-subtab" data-subtab="books">词册 (${st.uniqueWords})</button>
        <button class="wb-sub-pill${subTab === "sentences" ? " active" : ""}" type="button" data-action="wb-subtab" data-subtab="sentences">句本 (${st.sentenceCount || 0})</button>
      </div>`;
    if (subTab === "sentences") {
      return `${subPills}${renderSentencesVaultPanel(wb)}`;
    }

    const importBox = wordbookImportOpen ? `
      <div class="wb-import-box" data-surface="inset">
        <div class="wb-import-head">
          <span>导入到「${esc(wb.getBook(activeWordbookId)?.name || wb.DEFAULT_BOOK_NAME)}」</span>
          <button class="wb-text-btn" type="button" data-action="wb-import-close" aria-label="关闭导入">取消</button>
        </div>
        <textarea id="wb-import-textarea" class="wb-import-ta" rows="3" placeholder="每行一词，或粘贴 CSV / JSON 备份"></textarea>
        <p class="wb-import-hint" id="wb-import-hint" role="status"></p>
        <div class="wb-import-actions">
          <label class="wb-text-btn wb-file-btn">
            选择文件
            <input id="wb-import-file" type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" hidden />
          </label>
          <div class="wb-text-actions">
            ${hasModelConfig() ? `<button class="wb-text-btn" type="button" data-action="wb-import-extract" ${wordbookExtracting ? "disabled" : ""}>${wordbookExtracting ? "提取中…" : "AI 提取"}</button>` : ""}
            <button class="wb-text-btn is-accent" type="button" data-action="wb-import-submit" ${wordbookExtracting ? "disabled" : ""}>导入</button>
          </div>
        </div>
      </div>` : "";

    const auditBanner = wordbookAuditNote ? `
      <div class="wb-audit-strip">
        <span>${esc(wordbookAuditNote)}</span>
        <button class="wb-text-btn" type="button" data-action="wb-dismiss-audit">知道了</button>
      </div>` : "";

    const inlinePanel = (() => {
      if (!wbInlinePanel) return "";
      if (wbInlinePanel.type === "create") {
        return `
          <div class="wb-inline-panel" data-surface="inset" data-inline-type="create">
            <div class="wb-import-head">
              <span>新建主题词汇书</span>
              <button class="wb-text-btn" type="button" data-action="wb-inline-cancel">取消</button>
            </div>
            <input id="wb-inline-name" class="wb-inline-input" type="text" maxlength="40" placeholder="例如：科技与产品、外刊高频" value="" />
            <div class="wb-inline-actions">
              <button class="wb-text-btn is-accent" type="button" data-action="wb-inline-submit">创建分册</button>
            </div>
          </div>`;
      }
      if (wbInlinePanel.type === "rename") {
        const targetBook = wb.getBook(wbInlinePanel.bookId);
        if (!targetBook || targetBook.system) return "";
        return `
          <div class="wb-inline-panel" data-surface="inset" data-inline-type="rename">
            <div class="wb-import-head">
              <span>重命名分册</span>
              <button class="wb-text-btn" type="button" data-action="wb-inline-cancel">取消</button>
            </div>
            <input id="wb-inline-name" class="wb-inline-input" type="text" maxlength="40" value="${attr(targetBook.name)}" />
            <div class="wb-inline-actions">
              <button class="wb-text-btn is-accent" type="button" data-action="wb-inline-submit">保存名称</button>
            </div>
          </div>`;
      }
      if (wbInlinePanel.type === "move") {
        const targets = books.filter((b) => b.id !== wbInlinePanel.fromBookId);
        if (!targets.length) return "";
        const entry = parseSavedEntry(wbInlinePanel.term);
        return `
          <div class="wb-inline-panel" data-surface="inset" data-inline-type="move">
            <div class="wb-import-head">
              <span>将「<strong class="notranslate" translate="no" lang="en">${esc(shorten(entry.label || wbInlinePanel.term, 24))}</strong>」移至</span>
              <button class="wb-text-btn" type="button" data-action="wb-inline-cancel">取消</button>
            </div>
            <div class="wb-move-grid">
              ${targets.map((b) => `<button class="wb-move-chip" type="button" data-action="wb-move-confirm" data-to-book-id="${attr(b.id)}">${esc(wb.displayBookName ? wb.displayBookName(b) : b.name)} <small>${b.items.length}</small></button>`).join("")}
            </div>
          </div>`;
      }
      if (wbInlinePanel.type === "delete-book") {
        const targetBook = wb.getBook(wbInlinePanel.bookId);
        if (!targetBook || targetBook.system) return "";
        return `
          <div class="wb-inline-panel is-danger" data-surface="inset" data-inline-type="delete-book">
            <p class="wb-inline-copy">删除「${esc(targetBook.name)}」？里面的 ${targetBook.items.length} 个词会自动退回「密集书库」，不会丢失。</p>
            <div class="wb-inline-actions">
              <button class="wb-text-btn" type="button" data-action="wb-inline-cancel">取消</button>
              <button class="wb-text-btn wb-inline-danger-btn" type="button" data-action="wb-delete-confirm" data-book-id="${attr(targetBook.id)}">确认删除</button>
            </div>
          </div>`;
      }
      if (wbInlinePanel.type === "reset-dense") {
        const customCount = books.filter((b) => !b.system).length;
        if (!customCount) return "";
        return `
          <div class="wb-inline-panel is-danger" data-surface="inset" data-inline-type="reset-dense">
            <p class="wb-inline-copy">将 ${customCount} 本分册中的所有词条无损归回「密集书库」并移除旧分册？（0 丢失，方便重新整理）</p>
            <div class="wb-inline-actions">
              <button class="wb-text-btn" type="button" data-action="wb-inline-cancel">取消</button>
              <button class="wb-text-btn wb-inline-danger-btn" type="button" data-action="wb-reset-confirm">确认归回</button>
            </div>
          </div>`;
      }
      return "";
    })();

    // View A: Quiet editorial vertical list of books
    if (!activeWordbookId) {
      return `
        ${subPills}
        ${auditBanner}
        <div class="wb-list-header">
          <span class="wb-list-meta">${st.bookCount} 本分册 · ${st.uniqueWords} 词</span>
          <div class="wb-text-actions">
            <button class="wb-text-btn" type="button" data-action="wb-create-book">+ 新建</button>
            <div class="wb-menu-wrap">
              <button class="wb-text-btn" type="button" data-action="wb-toggle-menu" aria-expanded="${wordbookMenuOpen}">···</button>
              ${wordbookMenuOpen ? `
                <div class="wb-pop-menu" role="menu">
                  <button class="wb-pop-item" type="button" data-action="wb-import-open">批量导入</button>
                  <button class="wb-pop-item" type="button" data-action="wb-export-json">导出 JSON</button>
                  ${books.length > 1 ? `<button class="wb-pop-item" type="button" data-action="wb-reset-all-dense">全部归回密集书库</button>` : ""}
                </div>` : ""}
            </div>
          </div>
        </div>
        ${inlinePanel}
        ${importBox}
        <div class="wb-editorial-list">
          ${books.slice(0, listLimit).map((book) => {
            const cachedCount = book.items.filter((it) => isTermLocallyCached(it.term)).length;
            const job = batchLoader?.getJob?.(book.id) || null;
            const runningLabel = job?.status === "running"
              ? (window.TALK_I18N?.t
                ? window.TALK_I18N.t(`加载中 ${job.succeeded + job.failed}/${job.total}`)
                : `加载中 ${job.succeeded + job.failed}/${job.total}`)
              : "";
            const runningTag = runningLabel
              ? `<span class="wb-pin-tag wb-loading-tag">${esc(runningLabel)}</span>`
              : "";
            return `
              <button class="wb-list-row" type="button" data-action="wb-open-book" data-book-id="${attr(book.id)}">
                <span class="wb-row-main">
                  <strong class="wb-row-title">${esc(wb.displayBookName ? wb.displayBookName(book) : book.name)}</strong>
                  ${book.system ? '<span class="wb-pin-tag">未分类</span>' : ""}
                  ${runningTag}
                </span>
                <span class="wb-row-right" title="已缓存 ${cachedCount} 词">
                  <span>${book.items.length} 词</span>
                  <span aria-hidden="true">›</span>
                </span>
              </button>`;
          }).join("")}
        </div>${moreRowHtml(books.length)}`;
    }

    // View B: Clean single-book detail with 后台加载 + AI 分册 + ··· menu
    const book = wb.getBook(activeWordbookId) || books[0];
    if (!book) {
      activeWordbookId = null;
      return renderWordbooksPanel();
    }
    const otherBooks = books.filter((b) => b.id !== book.id);
    const job = batchLoader?.getJob?.(book.id) || null;
    const isBatchRunning = Boolean(job && job.status === "running");
    const uncachedCount = batchLoader ? batchLoader.uncachedTermsForBook(book).length : 0;
    const missingSenseCount = batchLoader?.missingSenseWordsForBook ? batchLoader.missingSenseWordsForBook(book).length : 0;
    const canBatchLoad = hasModelConfig() && Boolean(batchLoader) && (isBatchRunning || uncachedCount > 0);
    const canBatchSenses = !canBatchLoad && hasModelConfig() && Boolean(batchLoader) && missingSenseCount >= 2;
    const batchBtnHtml = canBatchLoad
      ? (isBatchRunning
          ? `<button class="wb-text-btn is-accent" type="button" data-action="wb-batch-stop" data-book-id="${attr(book.id)}">暂停加载</button>`
          : `<button class="wb-text-btn" type="button" data-action="wb-batch-start" data-book-id="${attr(book.id)}" title="分批后台加载本册未缓存的 ${uncachedCount} 个词条">后台加载</button>`)
      : (canBatchSenses
          ? `<button class="wb-text-btn" type="button" data-action="wb-batch-senses" data-book-id="${attr(book.id)}" title="分小批补全本册 ${missingSenseCount} 个词的义项例句">补义项例句</button>`
          : "");

    return `
      ${auditBanner}
      <div class="wb-list-header">
        <button class="wb-text-btn wb-back-link" type="button" data-action="wb-back-shelf">← ${esc(wb.displayBookName ? wb.displayBookName(book) : book.name)} <span class="wb-list-meta">${book.items.length}</span></button>
        <div class="wb-text-actions">
          ${book.items.length >= 1 ? `<button class="wb-text-btn is-quiz" type="button" data-action="wb-context-quiz" data-book-id="${attr(book.id)}">语境刷词</button>` : ""}
          ${batchBtnHtml}
          ${book.items.length >= 2 && hasModelConfig() ? `<button class="wb-text-btn is-accent" type="button" data-action="wb-ai-sort" data-book-id="${attr(book.id)}" ${wordbookSorting ? "disabled" : ""}>${wordbookSorting ? "分册中…" : "AI 分册"}</button>` : ""}
          <div class="wb-menu-wrap">
            <button class="wb-text-btn" type="button" data-action="wb-toggle-menu" aria-expanded="${wordbookMenuOpen}">···</button>
            ${wordbookMenuOpen ? `
              <div class="wb-pop-menu" role="menu">
                ${book.items.length >= 1 ? `<button class="wb-pop-item" type="button" data-action="wb-to-reader" data-book-id="${attr(book.id)}">生成精读</button>` : ""}
                <button class="wb-pop-item" type="button" data-action="wb-import-open">导入词条</button>
                ${book.items.length ? `<button class="wb-pop-item" type="button" data-action="wb-export-txt" data-book-id="${attr(book.id)}">导出 .txt</button>` : ""}
                ${!book.system ? `<button class="wb-pop-item" type="button" data-action="wb-rename-book" data-book-id="${attr(book.id)}">重命名</button>` : ""}
                ${!book.system ? `<button class="wb-pop-item is-danger" type="button" data-action="wb-delete-book" data-book-id="${attr(book.id)}">删除分册</button>` : ""}
              </div>` : ""}
          </div>
        </div>
      </div>
      ${batchProgressCardHtml(book, job)}
      ${inlinePanel}
      ${importBox}
      ${book.items.length ? `
        <div class="wb-editorial-list">
          ${book.items.slice(0, listLimit).map((item, idx) => {
            const entry = parseSavedEntry(item.term);
            const cached = isTermLocallyCached(item.term);
            return `
              <div class="wb-list-row wb-word-item">
                <button class="wb-word-trigger" type="button" data-action="saved-item" data-term="${attr(item.term)}" data-book-id="${attr(book.id)}" data-book-index="${idx}">
                  <span class="wb-cache-dot ${cached ? "is-cached" : ""}" title="${cached ? "本机已有词条缓存" : "未查词（点开按需查询）"}"></span>
                  <strong class="wb-row-title notranslate" translate="no" lang="en">${esc(shorten(entry.label, 42))}</strong>
                </button>
                <span class="wb-row-right">
                  ${otherBooks.length ? `<button class="wb-text-btn wb-mini-act" type="button" data-action="wb-move-term" data-term="${attr(item.term)}" data-book-id="${attr(book.id)}" title="移到其他分册">换册</button>` : ""}
                  <button class="wb-text-btn wb-mini-del" type="button" data-action="wb-remove-term" data-term="${attr(item.term)}" data-book-id="${attr(book.id)}" aria-label="移出本册" title="移出本册">×</button>
                </span>
              </div>`;
          }).join("")}
        </div>${moreRowHtml(book.items.length)}` : `
        <div class="history-empty">「${esc(book.name)}」暂无词条</div>`}`;
  }

  function isHistorySheetMounted() {
    if (!state.sheetOpen) return false;
    const holder = $("#sheet-scroll");
    return Boolean(holder && $(".history-tabs", holder));
  }

  function renderHistoryContent({ preserveScroll = true } = {}) {
    const holder = $("#sheet-scroll");
    if (!holder) return;
    const prevScroll = preserveScroll ? holder.scrollTop : 0;
    const items = historyForCurrentModule();
    const translating = state.module === "translator";
    const revThreads = listReverseThreads();
    const wbStats = window.TALK_WORDBOOKS ? window.TALK_WORDBOOKS.stats() : { uniqueWords: state.saved.length, sentenceCount: 0, totalSaved: state.saved.length };
    const topTab = historySheetTab === "wordbooks" ? "wordbooks" : "history";
    const subTab = historySubTab === "reverse" ? "reverse" : "recent";
    const wbSub = wordbookSubTab === "sentences" ? "sentences" : "books";
    const viewKey = `${topTab}|${subTab}|${wbSub}|${activeWordbookId || ""}`;
    if (viewKey !== listViewKey) {
      listViewKey = viewKey;
      listLimit = LIST_PAGE;
    }

    const topTabsHtml = `
      <div class="history-tabs" role="tablist">
        <button class="history-tab ${topTab === "history" ? "active" : ""}" type="button" role="tab" aria-selected="${topTab === "history"}" data-action="history-tab" data-tab="history">${translating ? `最近翻译 (${items.length})` : `历史记录 (${items.length + revThreads.length})`}</button>
        <button class="history-tab ${topTab === "wordbooks" ? "active" : ""}" type="button" role="tab" aria-selected="${topTab === "wordbooks"}" data-action="history-tab" data-tab="wordbooks">词汇书库 (${wbStats.totalSaved ?? wbStats.uniqueWords})</button>
      </div>`;

    let bodyHtml = "";
    if (topTab === "wordbooks") {
      bodyHtml = renderWordbooksPanel();
    } else {
      const subPills = !translating ? `
        <div class="wb-sub-pills" role="tablist">
          <button class="wb-sub-pill${subTab === "recent" ? " active" : ""}" type="button" data-action="history-subtab" data-subtab="recent">最近查询 (${items.length})</button>
          <button class="wb-sub-pill${subTab === "reverse" ? " active" : ""}" type="button" data-action="history-subtab" data-subtab="reverse">寻词记录 (${revThreads.length})</button>
        </div>` : "";

      const recentBody = items.length ? `
        <div class="history-list">
          ${items.slice(0, listLimit).map((item) => `
            <button class="history-item" type="button" data-action="history-item" data-query="${attr(item.query)}" data-type="${attr(item.type)}">
              <span class="history-icon ${item.type === "sentence" ? "sentence" : item.type === "translation" ? "translation" : ""}">${item.type === "sentence" ? icon("sentence") : item.type === "translation" ? icon("sparkle") : icon("book")}</span>
              <span class="history-copy">
                <strong>${esc(shorten(item.query, 44))}</strong>
                <span>${item.type === "sentence" ? "句子" : item.type === "translation" ? "翻译" : "单词"} · ${esc(timeAgo(item.at))}</span>
              </span>
            </button>`).join("")}
        </div>
        ${moreRowHtml(items.length)}
        <div class="settings-actions">
          <button class="btn btn-secondary" type="button" data-action="clear-history" data-scope="${translating ? "translation" : "dictionary"}">${icon("trash")} ${translating ? "清空翻译记录" : "清空词典记录"}</button>
        </div>` : `
        <div class="history-empty">${translating ? "还没有翻译记录。<br />译一句，它会在这里等你。" : "还没有查询记录。<br />查一个词，它会在这里等你。"}</div>`;

      const reverseBody = revThreads.length ? `
        <div class="history-list">
          ${revThreads.slice(0, listLimit).map((entry) => {
            const turns = Math.max(1, Math.ceil((entry.messages?.length || 0) / 2));
            const isCurrent = state.route?.name === "reverse" && state.reverseThreadId === entry.id;
            return `
              <div class="saved-row">
                <button class="history-item saved-item-btn${isCurrent ? " is-current" : ""}" type="button" data-action="reverse-open-thread" data-id="${attr(entry.id)}">
                  <span class="history-icon">${icon("sparkle")}</span>
                  <span class="history-copy">
                    <strong>${esc(shorten(entry.title || "语境寻词", 44))}</strong>
                    <span>${turns} 轮对话 · ${esc(timeAgo(entry.updatedAt || Date.now()))}${isCurrent ? " · 当前" : ""}</span>
                  </span>
                </button>
                <button class="saved-remove-btn" type="button" data-action="reverse-delete-thread" data-id="${attr(entry.id)}" aria-label="删除对话" title="删除对话">×</button>
              </div>`;
          }).join("")}
        </div>
        ${moreRowHtml(revThreads.length)}
        <div class="settings-actions">
          <button class="btn btn-secondary" type="button" data-action="clear-reverse-threads">${icon("trash")} 清空寻词记录</button>
        </div>` : `
        <div class="history-empty">还没有语境寻词记录。<br />问一次 AI，对话会自动留在这里。</div>`;

      bodyHtml = `${subPills}${subTab === "reverse" && !translating ? reverseBody : recentBody}`;
    }

    holder.innerHTML = `<div class="sheet-content">${topTabsHtml}${bodyHtml}</div>`;
    holder.scrollTop = prevScroll;
    window.TALK_I18N?.apply(holder);
    const inlineInput = $("#wb-inline-name", holder);
    if (inlineInput) {
      inlineInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const btn = $('[data-action="wb-inline-submit"]', holder);
          btn?.click();
        }
      });
      if (window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches) {
        window.requestAnimationFrame(() => {
          if (inlineInput.isConnected) {
            inlineInput.focus({ preventScroll: true });
            inlineInput.select?.();
          }
        });
      }
    }
    const fileInput = $("#wb-import-file", holder);
    if (fileInput) {
      fileInput.addEventListener("change", async () => {
        const f = fileInput.files?.[0];
        if (!f || !window.TALK_WORDBOOKS) return;
        try {
          const text = await f.text();
          const res = window.TALK_WORDBOOKS.importData(text, activeWordbookId || window.TALK_WORDBOOKS.DEFAULT_BOOK_ID);
          syncSavedFromWordbooks();
          wordbookImportOpen = false;
          wordbookAuditNote = `导入核对：导入前 ${res.before.uniqueWords} 词 → 导入后 ${res.after.uniqueWords} 词（新增 ${res.added}，去重跳过 ${res.skipped}）`;
          renderHistoryContent();
          toast(`已导入 ${res.added} 词`);
        } catch (err) {
          toast(err?.message || "文件读取失败");
        }
      });
    }
  }

  function openHistorySheet(defaultTab) {
    syncSavedFromWordbooks();
    const translating = state.module === "translator";
    if (defaultTab === "saved" || defaultTab === "wordbooks") {
      historySheetTab = "wordbooks";
      historyTabRemembered = true;
    } else if (defaultTab === "reverse") {
      historySheetTab = "history";
      historySubTab = "reverse";
      historyTabRemembered = true;
    } else if (defaultTab === "recent" || defaultTab === "history") {
      historySheetTab = "history";
      historySubTab = "recent";
      historyTabRemembered = true;
    } else if (translating) {
      historySheetTab = "history";
    } else if (!historyTabRemembered) {
      historySheetTab = (state.module === "reader" && state.saved.length) ? "wordbooks" : "history";
    }
    wordbookImportOpen = false;
    wordbookMenuOpen = false;
    wbInlinePanel = null;
    openSheetShell({
      kicker: translating ? "TRANSLATION" : "ARCHIVE",
      title: translating ? "最近翻译" : "历史与书库"
    });
    renderHistoryContent();
  }

  function captureSheetOrigin() {
    if (!isHistorySheetMounted()) return null;
    const holder = $("#sheet-scroll");
    return {
      type: "history",
      tab: historySheetTab,
      subTab: historySubTab,
      wordbookSubTab,
      bookId: activeWordbookId,
      scrollTop: holder ? holder.scrollTop : 0,
      listLimit
    };
  }

  function restoreSheetOrigin(origin) {
    if (!origin || origin.type !== "history") return;
    syncSavedFromWordbooks();
    const translating = state.module === "translator";
    historySheetTab = origin.tab === "wordbooks" ? "wordbooks" : "history";
    historyTabRemembered = true;
    historySubTab = origin.subTab === "reverse" ? "reverse" : "recent";
    wordbookSubTab = origin.wordbookSubTab === "sentences" ? "sentences" : "books";
    activeWordbookId = origin.bookId || null;
    if (Number.isFinite(origin.listLimit) && origin.listLimit > LIST_PAGE) {
      listLimit = origin.listLimit;
    }
    wordbookImportOpen = false;
    wordbookMenuOpen = false;
    wbInlinePanel = null;
    openSheetShell({
      kicker: translating ? "TRANSLATION" : "ARCHIVE",
      title: translating ? "最近翻译" : "历史与书库"
    });
    renderHistoryContent({ preserveScroll: false });
    if (Number.isFinite(origin.scrollTop) && origin.scrollTop > 0) {
      window.requestAnimationFrame(() => {
        const holder = $("#sheet-scroll");
        if (holder) holder.scrollTop = origin.scrollTop;
      });
    }
  }

  function closeInlinePanel() {
    if (!isHistorySheetMounted()) return false;
    if (wbInlinePanel) {
      wbInlinePanel = null;
      renderHistoryContent({ preserveScroll: true });
      return true;
    }
    if (wordbookImportOpen) {
      wordbookImportOpen = false;
      renderHistoryContent({ preserveScroll: true });
      return true;
    }
    return false;
  }

  function updateWordbookImportHint() {
    const field = $("#wb-import-textarea");
    const hint = $("#wb-import-hint");
    if (!field || !hint) return;
    const length = field.value.length;
    if (length <= 6000) {
      hint.textContent = "";
      hint.hidden = true;
      return;
    }
    hint.hidden = false;
    hint.textContent = `AI 提取只读前 6,000 字：将截断 ${(length - 6000).toLocaleString()} 字（其余内容仍会导入）。`;
  }

  const actions = {
    history({ event }) {
      event.preventDefault();
      tapFeedback();
      openHistorySheet();
    },
    "history-item"({ event, target }) {
      event.preventDefault();
      const returnSheet = captureSheetOrigin();
      closeSheet({ immediate: true });
      if (target.dataset.type === "translation") {
        const text = String(target.dataset.query || "").trim();
        navigate({ name: "translator", text });
        return;
      }
      runSearch(target.dataset.query || "", target.dataset.type || "auto", returnSheet ? { returnSheet } : {});
    },
    "history-more"({ event }) {
      event.preventDefault();
      listLimit += LIST_PAGE;
      renderHistoryContent();
    },
    "history-tab"({ event, target }) {
      event.preventDefault();
      historySheetTab = target.dataset.tab === "wordbooks" ? "wordbooks" : "history";
      historyTabRemembered = true;
      wordbookAuditNote = "";
      wordbookMenuOpen = false;
      wbInlinePanel = null;
      renderHistoryContent({ preserveScroll: false });
    },
    "history-subtab"({ event, target }) {
      event.preventDefault();
      historySubTab = target.dataset.subtab === "reverse" ? "reverse" : "recent";
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-subtab"({ event, target }) {
      event.preventDefault();
      wordbookSubTab = target.dataset.subtab === "sentences" ? "sentences" : "books";
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      wbInlinePanel = null;
      wordbookAuditNote = "";
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-toggle-menu"({ event }) {
      event.preventDefault();
      wordbookMenuOpen = !wordbookMenuOpen;
      renderHistoryContent();
    },
    "wb-dismiss-audit"({ event }) {
      event.preventDefault();
      wordbookAuditNote = "";
      renderHistoryContent();
    },
    "wb-open-book"({ event, target }) {
      event.preventDefault();
      activeWordbookId = target.dataset.bookId || window.TALK_WORDBOOKS?.DEFAULT_BOOK_ID || null;
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      wbInlinePanel = null;
      wordbookAuditNote = "";
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-back-shelf"({ event }) {
      event.preventDefault();
      activeWordbookId = null;
      wordbookImportOpen = false;
      wordbookMenuOpen = false;
      wbInlinePanel = null;
      wordbookAuditNote = "";
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-inline-cancel"({ event }) {
      event.preventDefault();
      wbInlinePanel = null;
      renderHistoryContent({ preserveScroll: true });
    },
    "wb-inline-submit"({ event }) {
      event.preventDefault();
      const wb = window.TALK_WORDBOOKS;
      if (!wb || !wbInlinePanel) return;
      const input = $("#wb-inline-name");
      const val = String(input?.value || "").trim();
      if (!val) {
        toast("请输入分册名称");
        input?.focus?.();
        return;
      }
      if (wbInlinePanel.type === "create") {
        const created = wb.createBook(val);
        if (created) {
          wbInlinePanel = null;
          activeWordbookId = created.id;
          renderHistoryContent({ preserveScroll: false });
          toast(`已新建「${created.name}」`);
        }
      } else if (wbInlinePanel.type === "rename") {
        const bid = wbInlinePanel.bookId;
        if (wb.renameBook(bid, val)) {
          wbInlinePanel = null;
          renderHistoryContent({ preserveScroll: true });
          toast("已重命名");
        }
      }
    },
    "wb-create-book"({ event }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      wbInlinePanel = wbInlinePanel?.type === "create" ? null : { type: "create" };
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-rename-book"({ event, target }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      const bid = target.dataset.bookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book || book.system) return;
      wbInlinePanel = { type: "rename", bookId: bid };
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-delete-book"({ event, target }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      const bid = target.dataset.bookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book || book.system) return;
      wbInlinePanel = { type: "delete-book", bookId: bid };
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-delete-confirm"({ event, target }) {
      event.preventDefault();
      const bid = target.dataset.bookId || wbInlinePanel?.bookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book || book.system) return;
      const res = window.TALK_WORDBOOKS.deleteBook(bid, { rescueToDense: true });
      if (res.ok) {
        syncSavedFromWordbooks();
        wbInlinePanel = null;
        activeWordbookId = null;
        wordbookAuditNote = `已删除分册，${res.rescued} 个词已安全退回「密集书库」（0 丢失）`;
        renderHistoryContent({ preserveScroll: false });
      }
    },
    "wb-import-open"({ event }) {
      event.preventDefault();
      wordbookImportOpen = true;
      wordbookMenuOpen = false;
      renderHistoryContent();
    },
    "wb-import-close"({ event }) {
      event.preventDefault();
      wordbookImportOpen = false;
      renderHistoryContent();
    },
    "wb-import-submit"({ event }) {
      event.preventDefault();
      const ta = $("#wb-import-textarea");
      const raw = ta ? ta.value : "";
      if (!raw.trim() || !window.TALK_WORDBOOKS) {
        toast("请先粘贴词表或选择文件");
        return;
      }
      const res = window.TALK_WORDBOOKS.importData(raw, activeWordbookId || window.TALK_WORDBOOKS.DEFAULT_BOOK_ID);
      if (res?.storageFull) {
        toast("存储空间不够导入这些词：先导出 JSON 备份，再删掉一些词条。");
        return;
      }
      syncSavedFromWordbooks();
      wordbookImportOpen = false;
      wordbookAuditNote = `导入核对：导入前 ${res.before.uniqueWords} 词 → 导入后 ${res.after.uniqueWords} 词（新增 ${res.added}，去重跳过 ${res.skipped}）`;
      renderHistoryContent();
      toast(`已导入 ${res.added} 词`);
    },
    async "wb-import-extract"({ event }) {
      event.preventDefault();
      if (wordbookExtracting) return;
      const ta = $("#wb-import-textarea");
      const raw = ta ? ta.value.trim() : "";
      if (!raw || !window.TALK_WORDBOOKS) {
        toast("请先粘贴一段包含英文词句的文本");
        return;
      }
      if (!hasModelConfig()) {
        toast("请先在设置中配置模型 API");
        return;
      }
      wordbookExtracting = true;
      renderHistoryContent();
      const draftBusyTa = $("#wb-import-textarea");
      if (draftBusyTa && wordbookImportOpen) draftBusyTa.value = raw;
      try {
        const aiRes = await callWordbookAi("extract", { text: raw.slice(0, 6000) });
        const extracted = Array.isArray(aiRes?.words)
          ? aiRes.words.map((w) => String(w || "").trim()).filter(Boolean)
          : [];
        if (!extracted.length) {
          toast("未从文本中提取到可收录的英文词条");
        } else {
          const res = window.TALK_WORDBOOKS.importData(
            extracted.join("\n"),
            activeWordbookId || window.TALK_WORDBOOKS.DEFAULT_BOOK_ID
          );
          if (res?.storageFull) {
            toast("存储空间不够导入这些词：先导出 JSON 备份，再删掉一些词条。");
            return;
          }
          syncSavedFromWordbooks();
          wordbookImportOpen = false;
          const truncated = Math.max(0, raw.length - 6000);
          wordbookAuditNote = `AI 提取核对：导入前 ${res.before.uniqueWords} 词 → 导入后 ${res.after.uniqueWords} 词（提取 ${extracted.length}，新增 ${res.added}，去重跳过 ${res.skipped}）${truncated ? `；已按前 6,000 字提取，截断 ${truncated.toLocaleString()} 字` : ""}`;
          toast(`已提取并导入 ${res.added} 词`);
        }
      } catch (err) {
        toast(err?.message || "AI 提取失败，请重试");
      } finally {
        wordbookExtracting = false;
        if (isHistorySheetMounted()) {
          renderHistoryContent({ preserveScroll: true });
          const draftRestoreTa = $("#wb-import-textarea");
          if (draftRestoreTa && wordbookImportOpen && !draftRestoreTa.value) {
            draftRestoreTa.value = raw;
          }
        }
      }
    },
    "wb-export-txt"({ event, target }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      const bid = target.dataset.bookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book || !book.items.length) { toast("这本词册为空"); return; }
      downloadTextFile(window.TALK_WORDBOOKS.exportBookTxt(bid), `talk-${book.name}.txt`);
      toast(`已导出「${book.name}」${book.items.length} 词`);
    },
    "wb-export-json"({ event }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      if (!window.TALK_WORDBOOKS) return;
      const json = window.TALK_WORDBOOKS.exportAllJson();
      const st = window.TALK_WORDBOOKS.stats();
      downloadTextFile(json, "talk-wordbooks-backup.json", "application/json;charset=utf-8");
      toast(`已导出 ${st.bookCount} 本词汇书（共 ${st.uniqueWords} 词）`);
    },
    "wb-remove-term"({ event, target }) {
      event.preventDefault();
      const term = target.dataset.term || "";
      const bid = target.dataset.bookId || "";
      if (!term || !window.TALK_WORDBOOKS) return;
      window.TALK_WORDBOOKS.removeTerm(term, bid || null);
      syncSavedFromWordbooks();
      renderHistoryContent();
      toast("已移出本册");
    },
    "wb-move-term"({ event, target }) {
      event.preventDefault();
      const term = target.dataset.term || "";
      const fromId = target.dataset.bookId || "";
      const wb = window.TALK_WORDBOOKS;
      if (!term || !fromId || !wb) return;
      const others = wb.listBooks().filter((b) => b.id !== fromId);
      if (!others.length) return;
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      wbInlinePanel = { type: "move", term, fromBookId: fromId };
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-move-confirm"({ event, target }) {
      event.preventDefault();
      const wb = window.TALK_WORDBOOKS;
      const toId = target.dataset.toBookId || "";
      if (!wb || !toId || wbInlinePanel?.type !== "move") return;
      const dest = wb.getBook(toId);
      if (!dest) return;
      wb.moveTerm(wbInlinePanel.term, wbInlinePanel.fromBookId, toId);
      wbInlinePanel = null;
      syncSavedFromWordbooks();
      renderHistoryContent({ preserveScroll: true });
      toast(`已移至「${dest.name}」`);
    },
    "wb-reset-all-dense"({ event }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      wordbookImportOpen = false;
      const wb = window.TALK_WORDBOOKS;
      if (!wb?.resetAllToDense) return;
      const customBooks = wb.listBooks().filter((b) => !b.system);
      if (!customBooks.length) return;
      wbInlinePanel = { type: "reset-dense" };
      renderHistoryContent({ preserveScroll: false });
    },
    "wb-reset-confirm"({ event }) {
      event.preventDefault();
      const wb = window.TALK_WORDBOOKS;
      if (!wb?.resetAllToDense) return;
      const res = wb.resetAllToDense({ removeEmptyBooks: true });
      syncSavedFromWordbooks();
      wbInlinePanel = null;
      activeWordbookId = null;
      wordbookAuditNote = `已归回密集书库：${res.before.uniqueWords} 词 → ${res.after.uniqueWords} 词（归回 ${res.moved} 词，清理 ${res.removedBooks} 本旧册，丢失 ${res.lost}）`;
      renderHistoryContent({ preserveScroll: false });
      toast("已全部归回密集书库 · 0 丢失");
    },
    async "wb-ai-sort"({ event, target }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      const bid = target.dataset.bookId;
      const wb = window.TALK_WORDBOOKS;
      const book = wb?.getBook(bid);
      if (!book || book.items.length < 2 || wordbookSorting) return;
      wordbookSorting = true;
      const beforeTotal = wb.stats().uniqueWords;
      const allWords = book.items.map((it) => it.term);
      const BATCH_SIZE = 60;
      const totalBatches = Math.ceil(allWords.length / BATCH_SIZE);
      let totalMoved = 0;
      const createdAll = new Set();
      wordbookAuditNote = `整理前 ${beforeTotal} 词 · 正在分批归类（1/${totalBatches}）…`;
      renderHistoryContent();
      try {
        for (let i = 0; i < totalBatches; i++) {
          const batchWords = allWords.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
          if (totalBatches > 1) {
            wordbookAuditNote = `整理前 ${beforeTotal} 词 · 正在分批归类（${i + 1}/${totalBatches}，共 ${allWords.length} 词）…`;
            if (isHistorySheetMounted()) renderHistoryContent({ preserveScroll: true });
          }
          const existingBooks = wb.listBooks().filter((b) => !b.system).map((b) => b.name);
          const aiRes = await callWordbookAi("classify", { existingBooks, words: batchWords });
          const audit = wb.applyAiClassification(bid, aiRes?.groups || []);
          totalMoved += audit.moved;
          audit.createdBooks.forEach((n) => createdAll.add(n));
          syncSavedFromWordbooks();
        }
        const afterTotal = wb.stats().uniqueWords;
        const remaining = wb.getBook(bid)?.items.length || 0;
        const lost = Math.max(0, beforeTotal - afterTotal);
        const createdList = [...createdAll];
        const newInfo = createdList.length ? ` · 新建「${createdList.slice(0, 6).join(" / ")}${createdList.length > 6 ? "…" : ""}」` : "";
        wordbookAuditNote = `整理核对：整理前 ${beforeTotal} 词 → 整理后 ${afterTotal} 词（归类 ${totalMoved}，留守 ${remaining}，丢失 ${lost}）${newInfo}`;
        toast("分册完成 · 0 丢失");
      } catch (err) {
        const afterTotal = wb.stats().uniqueWords;
        wordbookAuditNote = `分册中断（已完成部分已保存，当前全库 ${afterTotal}/${beforeTotal} 词）：${err?.message || "请求失败"}`;
      } finally {
        wordbookSorting = false;
        if (isHistorySheetMounted()) renderHistoryContent({ preserveScroll: true });
      }
    },
    "wb-batch-start"({ event, target }) {
      event.preventDefault();
      if (!batchLoader || !hasModelConfig()) return;
      const bid = target.dataset.bookId || activeWordbookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book) return;
      const uncached = batchLoader.uncachedTermsForBook(book);
      if (!uncached.length) {
        toast("本册词条已全部缓存");
        renderHistoryContent();
        return;
      }
      batchLoader.startBook(book);
      renderHistoryContent();
      toast(`开始后台加载 ${uncached.length} 个未缓存词条`);
    },
    "wb-batch-senses"({ event, target }) {
      event.preventDefault();
      if (!batchLoader || !hasModelConfig()) return;
      const bid = target.dataset.bookId || activeWordbookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book) return;
      const missing = batchLoader.missingSenseWordsForBook?.(book) || [];
      if (!missing.length) {
        toast("本册义项例句已全部齐备");
        renderHistoryContent();
        return;
      }
      batchLoader.startBook(book, { sensesOnly: true });
      renderHistoryContent();
      toast(`开始批量补全 ${missing.length} 个词的义项例句`);
    },
    "wb-batch-stop"({ event, target }) {
      event.preventDefault();
      const bid = target.dataset.bookId || activeWordbookId;
      if (batchLoader?.stopBook(bid)) {
        renderHistoryContent();
        toast("已暂停后台加载");
      }
    },
    "wb-batch-retry"({ event, target }) {
      event.preventDefault();
      if (!batchLoader || !hasModelConfig()) return;
      const bid = target.dataset.bookId || activeWordbookId;
      const book = window.TALK_WORDBOOKS?.getBook(bid);
      if (!book) return;
      batchLoader.retryFailed(book);
      renderHistoryContent();
      toast("正在重试失败词条");
    },
    "wb-batch-dismiss"({ event, target }) {
      event.preventDefault();
      const bid = target.dataset.bookId || activeWordbookId;
      batchLoader?.dismissJob(bid);
      renderHistoryContent();
    },
    "wb-to-reader"({ event, target }) {
      event.preventDefault();
      wordbookMenuOpen = false;
      const bid = target.dataset.bookId || "";
      window.__TALK_BRIDGE__?.openReaderWithBook?.(bid);
    },
    "wb-context-quiz"({ event, target }) {
      event.preventDefault();
      tapFeedback();
      const bid = String(target.dataset.bookId || activeWordbookId || "").trim();
      const book = bid ? window.TALK_WORDBOOKS?.getBook(bid) : null;
      if (!book || !Array.isArray(book.items) || !book.items.length || !openWordbookDeck) return;
      const returnSheet = captureSheetOrigin();
      const onPopRestore = returnSheet
        ? () => {
            window.setTimeout(() => {
              if (!state.sheetOpen) restoreSheetOrigin?.(returnSheet);
            }, 40);
          }
        : null;
      closeSheet({ immediate: true });
      void openWordbookDeck({
        bookId: book.id,
        bookName: window.TALK_WORDBOOKS?.displayBookName ? window.TALK_WORDBOOKS.displayBookName(book) : book.name,
        items: book.items.map((it) => it.term),
        index: 0,
        mode: "quiz",
        onPop: onPopRestore
      });
    },
    "saved-item"({ event, target }) {
      event.preventDefault();
      const raw = String(target.dataset.term || "").trim();
      if (!raw) return;
      const returnSheet = captureSheetOrigin();
      const onPopRestore = returnSheet
        ? () => {
            window.setTimeout(() => {
              if (!state.sheetOpen) restoreSheetOrigin?.(returnSheet);
            }, 40);
          }
        : null;
      const bid = String(target.dataset.bookId || "").trim();
      const isSentenceVault = bid === (window.TALK_WORDBOOKS?.SENTENCE_BOOK_ID || "sentence-vault");
      const book = bid ? window.TALK_WORDBOOKS?.getBook(bid) : null;
      if (!isSentenceVault && book && Array.isArray(book.items) && book.items.length && openWordbookDeck) {
        const idxAttr = Number(target.dataset.bookIndex);
        const index = Number.isInteger(idxAttr) && idxAttr >= 0 && idxAttr < book.items.length
          ? idxAttr
          : Math.max(0, book.items.findIndex((it) => String(it.term || "").toLowerCase() === raw.toLowerCase()));
        closeSheet({ immediate: true });
        void openWordbookDeck({
          bookId: book.id,
          bookName: window.TALK_WORDBOOKS?.displayBookName ? window.TALK_WORDBOOKS.displayBookName(book) : book.name,
          items: book.items.map((it) => it.term),
          index,
          onPop: onPopRestore
        });
        return;
      }
      const entry = parseSavedEntry(raw);
      if (!entry.text) return;
      closeSheet({ immediate: true });
      if (entry.kind === "sentence") runSearch(entry.text, "sentence", returnSheet ? { returnSheet } : {});
      else if (entry.kind === "chunk") runSearch(entry.text, "chunk", returnSheet ? { returnSheet } : {});
      else openWordLayer(entry.text, { relation: "收藏词册", origin: "收藏", ...(onPopRestore ? { onPop: onPopRestore } : {}) });
    },
    "remove-saved"({ event, target }) {
      event.preventDefault();
      const raw = String(target.dataset.term || "").trim();
      const idx = findSavedIndex(raw);
      if (idx >= 0) {
        state.saved.splice(idx, 1);
      } else {
        const lower = raw.toLowerCase();
        state.saved = state.saved.filter((w) => String(w).toLowerCase() !== lower);
      }
      persistSaved();
      renderHistoryContent();
      if (state.route.name === "reader" && window.TALK_READER?.refreshTheme) {
        window.TALK_READER.refreshTheme();
      }
      toast("已移出收藏词册");
    },
    "export-saved"({ event }) {
      event.preventDefault();
      if (!state.saved.length) {
        toast("收藏词册为空");
        return;
      }
      downloadTextFile(
        state.saved.map((item) => parseSavedEntry(item).label).join("\n") + "\n",
        "talk-saved-words.txt"
      );
      toast(`已导出 ${state.saved.length} 条收藏`);
    },
    "clear-saved"({ event }) {
      event.preventDefault();
      state.saved = [];
      persistSaved();
      renderHistoryContent();
      if (state.route.name === "reader" && window.TALK_READER?.refreshTheme) {
        window.TALK_READER.refreshTheme();
      }
      toast("收藏词册已清空");
    },
    "clear-history"({ event, target }) {
      event.preventDefault();
      const scope = target.dataset.scope || "all";
      if (scope === "all") {
        state.history = [];
        toast("记录已清空");
      } else if (scope === "translation") {
        state.history = state.history.filter((item) => item.type !== "translation");
        toast("翻译记录已清空");
      } else {
        state.history = state.history.filter((item) => item.type === "translation");
        toast("词典记录已清空");
      }
      persistHistory();
      renderHistoryContent();
    }
  };

  function refreshBatchProgress(bookId) {
    if (historySheetTab !== "wordbooks" || !isHistorySheetMounted()) return;
    // Update live if currently viewing this book or the shelf list, preserving scroll cleanly.
    if (!activeWordbookId || activeWordbookId === bookId) {
      // Never nuke an active import textarea or focused inline book-name input while typing.
      if ((activeWordbookId === bookId && wordbookImportOpen) || document.activeElement?.id === "wb-inline-name") {
        const holder = $("#sheet-scroll");
        const existingCard = holder ? $("#wb-batch-card", holder) : null;
        const book = window.TALK_WORDBOOKS?.getBook?.(bookId);
        const job = batchLoader?.getJob?.(bookId) || null;
        if (existingCard && book) {
          const nextMarkup = batchProgressCardHtml(book, job);
          if (nextMarkup) {
            const temp = document.createElement("div");
            temp.innerHTML = nextMarkup;
            const nextCard = temp.firstElementChild;
            if (nextCard) {
              existingCard.replaceWith(nextCard);
              if (window.TALK_I18N?.isEnglish) window.TALK_I18N.apply(nextCard);
            }
          } else {
            existingCard.remove();
          }
        }
        return;
      }
      renderHistoryContent({ preserveScroll: true });
    }
  }

  return {
    openHistorySheet,
    captureSheetOrigin,
    restoreSheetOrigin,
    closeInlinePanel,
    renderHistoryContent,
    refreshBatchProgress,
    isTermLocallyCached,
    updateWordbookImportHint,
    actions
  };
}
