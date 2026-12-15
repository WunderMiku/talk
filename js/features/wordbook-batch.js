/* ============================================================
   talk. — Wordbook background batch loader (rate-limited
   concurrency pool, live progress & failure retry)
   ============================================================ */

import { buildMissingSenseBatches, countMissingSenseExamples } from "../model/sense-examples.js";

const DEFAULT_CONCURRENCY = 2;
const DEFAULT_PACE_MS = 120;
const MIN_AUTO_SENSE_BATCH_WORDS = 2;

export function createWordbookBatchLoader({
  state,
  parseSavedEntry,
  isTermLocallyCached,
  getCachedWordEntry = null,
  hasModelConfig,
  activeProfile,
  applyProfileToSettings,
  lookupWordDeduped,
  modelLookup,
  fillWordbookSenseExamplesBatch = null,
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

  function missingSenseWordsForBook(book) {
    if (!book || !Array.isArray(book.items) || book.id === "sentence-vault" || typeof getCachedWordEntry !== "function") {
      return [];
    }
    const seen = new Set();
    const out = [];
    for (const item of book.items) {
      const term = String(item?.term || "").trim();
      if (!term) continue;
      const entry = parseSavedEntry(term);
      if (!entry.text || entry.kind === "chunk" || entry.kind === "sentence") continue;
      const key = entry.text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const cached = getCachedWordEntry(entry.text);
      if (cached && countMissingSenseExamples(cached) > 0) {
        out.push(cached);
      }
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

  function startBook(book, { termsOverride = null, sensesOnly = false } = {}) {
    if (!book?.id) return null;
    if (!hasModelConfig()) return null;
    const bookId = String(book.id);
    const existing = jobs.get(bookId);
    if (existing && existing.status === "running") return existing;

    const terms = sensesOnly
      ? []
      : (Array.isArray(termsOverride)
          ? termsOverride.filter((t) => t && !isTermLocallyCached(t))
          : uncachedTermsForBook(book));

    const initialMissingSenses = !termsOverride ? missingSenseWordsForBook(book) : [];
    const willRunInitialSenses = typeof fillWordbookSenseExamplesBatch === "function"
      && bookId !== "sentence-vault"
      && (sensesOnly ? initialMissingSenses.length >= 1 : initialMissingSenses.length >= MIN_AUTO_SENSE_BATCH_WORDS);

    if (!terms.length && !willRunInitialSenses) {
      const doneJob = {
        bookId,
        bookName: book.name || "",
        runId: ++runSeq,
        status: "done",
        phase: sensesOnly ? "senses" : "words",
        total: 0,
        succeeded: 0,
        failed: 0,
        sensesOnly: Boolean(sensesOnly),
        senseBatchesTotal: 0,
        senseBatchesDone: 0,
        senseFilledCount: 0,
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

    const initialSenseBatches = sensesOnly ? buildMissingSenseBatches(initialMissingSenses).length : 0;
    const runId = ++runSeq;
    const job = {
      bookId,
      bookName: book.name || "",
      runId,
      status: "running",
      phase: sensesOnly ? "senses" : "words",
      total: sensesOnly ? initialSenseBatches : terms.length,
      succeeded: 0,
      failed: 0,
      sensesOnly: Boolean(sensesOnly),
      senseBatchesTotal: initialSenseBatches,
      senseBatchesDone: 0,
      senseFilledCount: 0,
      failedItems: [],
      activeTerms: [],
      cancelled: false,
      startedAt: Date.now(),
      finishedAt: 0
    };
    jobs.set(bookId, job);
    notify(bookId);

    const queue = [...terms];
    const workerCount = queue.length
      ? Math.max(1, Math.min(Number(concurrency) || DEFAULT_CONCURRENCY, queue.length))
      : 0;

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

    const runPipeline = async () => {
      if (workerCount > 0) {
        await Promise.all(Array.from({ length: workerCount }, () => worker()));
      }
      if (job.runId !== runId) return;

      // Phase 2: micro-batched sense examples for cached words missing them
      // (strictly isolated batches of <= 4 words / <= 12 senses; skips single stray words).
      if (!job.cancelled && !termsOverride && typeof fillWordbookSenseExamplesBatch === "function" && bookId !== "sentence-vault") {
        const missingWords = missingSenseWordsForBook(book);
        const minRequired = sensesOnly ? 1 : MIN_AUTO_SENSE_BATCH_WORDS;
        if (missingWords.length >= minRequired) {
          const batches = buildMissingSenseBatches(missingWords);
          job.phase = "senses";
          job.senseBatchesTotal = batches.length;
          job.senseBatchesDone = 0;
          if (sensesOnly) job.total = batches.length;
          notify(bookId);
          try {
            const res = await fillWordbookSenseExamplesBatch(missingWords, {
              shouldCancel: () => job.cancelled || job.runId !== runId,
              onBatchProgress: ({ batchIndex, batchTotal, activeWords }) => {
                if (job.runId !== runId) return;
                job.senseBatchesTotal = batchTotal;
                job.senseBatchesDone = Math.min(batchTotal, batchIndex);
                if (sensesOnly) job.succeeded = job.senseBatchesDone;
                job.activeTerms = Array.isArray(activeWords) ? activeWords.slice(0, 3) : [];
                notify(bookId);
              }
            });
            if (job.runId !== runId) return;
            job.senseFilledCount += Number(res?.filledSenses) || 0;
            job.senseBatchesDone = job.senseBatchesTotal;
            if (sensesOnly) job.succeeded = job.senseBatchesTotal;
            refreshCacheBorders?.();
          } catch (err) {
            if (job.runId !== runId) return;
            if (sensesOnly) {
              job.failed = Math.max(1, job.total - job.succeeded);
              job.failedItems.push({
                term: book.name || bookId,
                label: "义项例句批处理",
                reason: String(err?.message || "补全失败").slice(0, 120)
              });
            }
          }
        }
      }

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
    };

    void runPipeline();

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
    missingSenseWordsForBook,
    startBook,
    stopBook,
    retryFailed,
    dismissJob
  };
}
