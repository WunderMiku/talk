/* ============================================================
   talk. — Wordbook background batch loader (rate-limited
   concurrency pool, live progress & failure retry)
   ============================================================ */

const DEFAULT_CONCURRENCY = 2;
const DEFAULT_PACE_MS = 120;

export function createWordbookBatchLoader({
  state,
  parseSavedEntry,
  isTermLocallyCached,
  hasModelConfig,
  activeProfile,
  applyProfileToSettings,
  lookupWordDeduped,
  modelLookup,
  refreshCacheBorders,
  onUpdate = () => {},
  concurrency = DEFAULT_CONCURRENCY,
  paceMs = DEFAULT_PACE_MS
}) {
  /** @type {Map<string, object>} */
  const jobs = new Map();
  let runSeq = 0;

  function getJob(bookId) {
    return jobs.get(String(bookId || "")) || null;
  }

  function isRunning(bookId) {
    const job = getJob(bookId);
    return Boolean(job && job.status === "running");
  }

  function uncachedTermsForBook(book) {
    if (!book || !Array.isArray(book.items)) return [];
    const seen = new Set();
    const out = [];
    for (const item of book.items) {
      const term = String(item?.term || "").trim();
      if (!term) continue;
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (!isTermLocallyCached(term)) out.push(term);
    }
    return out;
  }

  async function fetchSingleTerm(term) {
    const entry = parseSavedEntry(term);
    if (!entry.text) throw new Error("词条为空");
    if (isTermLocallyCached(term)) return { skipped: true };
    const cfg = applyProfileToSettings(state.settings, activeProfile(state.settings));
    if (!hasModelConfig(cfg)) throw new Error("未配置模型 API");
    if (entry.kind === "chunk") {
      await modelLookup(entry.text, "chunk", cfg);
    } else if (entry.kind === "sentence") {
      await modelLookup(entry.text, "sentence", cfg);
    } else {
      await lookupWordDeduped(entry.text);
    }
    return { skipped: false };
  }

  function notify(bookId) {
    try {
      onUpdate(bookId, getJob(bookId));
    } catch (_) {
      // UI listener is best-effort.
    }
  }

  function startBook(book, { termsOverride = null } = {}) {
    if (!book?.id) return null;
    if (!hasModelConfig()) return null;
    const bookId = String(book.id);
    const existing = jobs.get(bookId);
    if (existing && existing.status === "running") return existing;

    const terms = Array.isArray(termsOverride)
      ? termsOverride.filter((t) => t && !isTermLocallyCached(t))
      : uncachedTermsForBook(book);

    if (!terms.length) {
      const doneJob = {
        bookId,
        bookName: book.name || "",
        runId: ++runSeq,
        status: "done",
        total: 0,
        succeeded: 0,
        failed: 0,
        failedItems: [],
        activeTerms: [],
        cancelled: false,
        startedAt: Date.now(),
        finishedAt: Date.now()
      };
      jobs.set(bookId, doneJob);
      notify(bookId);
      return doneJob;
    }

    const runId = ++runSeq;
    const job = {
      bookId,
      bookName: book.name || "",
      runId,
      status: "running",
      total: terms.length,
      succeeded: 0,
      failed: 0,
      failedItems: [],
      activeTerms: [],
      cancelled: false,
      startedAt: Date.now(),
      finishedAt: 0
    };
    jobs.set(bookId, job);
    notify(bookId);

    const queue = [...terms];
    const workerCount = Math.max(1, Math.min(Number(concurrency) || DEFAULT_CONCURRENCY, queue.length));

    const worker = async () => {
      while (queue.length) {
        if (job.cancelled || job.runId !== runId) return;
        const term = queue.shift();
        if (!term) continue;
        const label = parseSavedEntry(term).label || term;
        job.activeTerms.push(label);
        notify(bookId);

        try {
          await fetchSingleTerm(term);
          if (job.runId !== runId) return;
          job.succeeded += 1;
          refreshCacheBorders?.();
        } catch (err) {
          if (job.runId !== runId) return;
          job.failed += 1;
          job.failedItems.push({
            term,
            label,
            reason: String(err?.message || "加载失败").slice(0, 120)
          });
        } finally {
          const idx = job.activeTerms.indexOf(label);
          if (idx >= 0) job.activeTerms.splice(idx, 1);
          notify(bookId);
        }

        if (queue.length && !job.cancelled && paceMs > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, paceMs));
        }
      }
    };

    Promise.all(Array.from({ length: workerCount }, () => worker())).then(() => {
      if (job.runId !== runId) return;
      job.activeTerms = [];
      job.finishedAt = Date.now();
      if (job.cancelled) {
        job.status = "paused";
      } else if (job.failed > 0 && job.succeeded === 0) {
        job.status = "error";
      } else {
        job.status = "done";
      }
      notify(bookId);
    });

    return job;
  }

  function stopBook(bookId) {
    const job = getJob(bookId);
    if (!job || job.status !== "running") return false;
    job.cancelled = true;
    job.status = "paused";
    job.activeTerms = [];
    job.finishedAt = Date.now();
    notify(bookId);
    return true;
  }

  function retryFailed(book) {
    if (!book?.id) return null;
    const job = getJob(book.id);
    if (!job || !job.failedItems?.length) return startBook(book);
    const failedTerms = job.failedItems.map((it) => it.term);
    return startBook(book, { termsOverride: failedTerms });
  }

  function dismissJob(bookId) {
    const job = getJob(bookId);
    if (!job || job.status === "running") return false;
    jobs.delete(String(bookId || ""));
    notify(bookId);
    return true;
  }

  return {
    getJob,
    isRunning,
    uncachedTermsForBook,
    startBook,
    stopBook,
    retryFailed,
    dismissJob
  };
}
