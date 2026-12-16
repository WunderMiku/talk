/* ============================================================
   talk. — Redacted client-side diagnostics trail
   Keep a small, redacted trail of what the model layer actually
   did so a reader can paste it back when something breaks.
   Never store prompts whole: only shapes, sizes and error text.
   ============================================================ */

export const DIAG_KEY = "talk.diagnostics.v1";
export const PERF_KEY = "talk.perf.v1";
export const DIAG_LIMIT = 500;

const PERF_RING_LIMIT = 400;
const PERF_PERSIST_LIMIT = 260;
const LONG_TASK_LIMIT = 60;
const perfRing = [];
const longTaskRing = [];
let perfHydrated = false;
let perfPersistTimer = 0;
let perfObserverInstalled = false;
let activePerfTag = "init";
let lastLongTaskLogAt = 0;

function hydratePerfRing() {
  if (perfHydrated || typeof localStorage === "undefined") return;
  perfHydrated = true;
  try {
    const saved = JSON.parse(localStorage.getItem(PERF_KEY) || "[]");
    if (Array.isArray(saved) && saved.length) {
      for (const item of saved.slice(-PERF_PERSIST_LIMIT)) {
        if (item && typeof item === "object") perfRing.push(item);
      }
      while (perfRing.length > PERF_RING_LIMIT) perfRing.shift();
    }
  } catch (_) { /* ignore */ }
}

function schedulePerfPersist() {
  if (typeof localStorage === "undefined") return;
  const write = () => {
    perfPersistTimer = 0;
    try {
      const slice = perfRing.slice(-PERF_PERSIST_LIMIT);
      localStorage.setItem(PERF_KEY, JSON.stringify(slice));
    } catch (_) { /* quota full */ }
  };
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    if (perfPersistTimer) return;
    perfPersistTimer = window.setTimeout(write, 500);
  } else {
    write();
  }
}

export function setPerfContextTag(tag) {
  const clean = String(tag || "").trim().slice(0, 48);
  if (clean) activePerfTag = clean;
}

export function getPerfContextTag() {
  return activePerfTag;
}

export function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function roundMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
}

function describeElement(el) {
  if (!el || typeof el !== "object") return "";
  const tag = String(el.tagName || "").toLowerCase();
  if (!tag) return "";
  const id = el.id ? `#${el.id}` : "";
  const act = el.dataset?.action ? `[${el.dataset.action}]` : "";
  const cls = typeof el.className === "string"
    ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join("")
    : "";
  return `${tag}${id}${cls}${act}`.slice(0, 48);
}

export function wordPerfShape(word, cachedBytes = 0) {
  if (!word || typeof word !== "object") return null;
  const groups = Array.isArray(word.posGroups) && word.posGroups.length
    ? word.posGroups
    : (Array.isArray(word.senses) ? [{ pos: word.pos || "", senses: word.senses }] : []);
  let senses = 0;
  let sEx = 0;
  for (const g of groups) {
    const list = Array.isArray(g?.senses) ? g.senses : [];
    senses += list.length;
    for (const s of list) {
      if (s?.example?.en) sEx += 1;
    }
  }
  const exThemes = word.examplesByTheme && typeof word.examplesByTheme === "object"
    ? Object.keys(word.examplesByTheme).length
    : 0;
  let exTotal = Array.isArray(word.examples) ? word.examples.length : 0;
  if (exThemes) {
    for (const list of Object.values(word.examplesByTheme)) {
      if (Array.isArray(list)) exTotal += list.length;
    }
  }
  const orig = word.origin || null;
  return {
    kb: cachedBytes > 0 ? Math.round((cachedBytes / 1024) * 10) / 10 : 0,
    posG: groups.length,
    senses,
    sEx,
    ex: exTotal,
    exT: exThemes,
    fam: Array.isArray(word.family) ? word.family.length : 0,
    syn: Array.isArray(word.synonyms) ? word.synonyms.length : 0,
    ant: Array.isArray(word.antonyms) ? word.antonyms.length : 0,
    col: Array.isArray(word.collocations) ? word.collocations.length : 0,
    rel: Array.isArray(word.related) ? word.related.length : 0,
    origSt: Array.isArray(orig?.stages) ? orig.stages.length : 0,
    storyLen: String(orig?.story || "").length,
    noteLen: String(word.note || "").length,
    memLen: String(word.memory || "").length,
    ipaLen: String(word.phonetic || "").length,
    spell: word.spelling ? 1 : 0,
    src: String(word.source || (word.cached ? "cache" : ""))
  };
}

export function installPerfObserver() {
  hydratePerfRing();
  if (perfObserverInstalled || typeof PerformanceObserver === "undefined") return;
  perfObserverInstalled = true;
  const supported = Array.isArray(PerformanceObserver.supportedEntryTypes)
    ? PerformanceObserver.supportedEntryTypes
    : [];
  if (supported.includes("longtask")) {
    try {
      const obs = new PerformanceObserver((list) => {
        const now = nowMs();
        for (const entry of list.getEntries()) {
          if (!entry || entry.duration < 80) continue;
          const dur = Math.round(entry.duration);
          const name = String(entry.name || "self").slice(0, 20);
          const rec = {
            start: roundMs(entry.startTime),
            end: roundMs(entry.startTime + entry.duration),
            dur,
            name,
            tag: activePerfTag
          };
          longTaskRing.push(rec);
          while (longTaskRing.length > LONG_TASK_LIMIT) longTaskRing.shift();
          if (dur >= 220 && now - lastLongTaskLogAt > 400) {
            lastLongTaskLogAt = now;
            recordPerfTrace(
              "perf.lt",
              `${activePerfTag} longtask=${dur}ms@${name}`,
              { tag: activePerfTag, dur, name, start: rec.start },
              { warn: dur >= 350, delayMs: 600, toDiag: dur >= 350 }
            );
          }
        }
      });
      obs.observe({ entryTypes: ["longtask"] });
    } catch (_) { /* unsupported */ }
  }
  if (supported.includes("event")) {
    const TRACKED_EVENTS = new Set(["click", "pointerdown", "pointerup", "touchend", "keydown", "input", "submit"]);
    try {
      const evObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry || entry.duration < 120) continue;
          const name = String(entry.name || "");
          if (!TRACKED_EVENTS.has(name)) continue;
          const dur = Math.round(entry.duration);
          const inDelay = roundMs(entry.processingStart - entry.startTime);
          const proc = roundMs(entry.processingEnd - entry.processingStart);
          const paintDelay = roundMs(Math.max(0, entry.startTime + entry.duration - entry.processingEnd));
          const target = describeElement(entry.target);
          recordPerfTrace(
            "perf.inp",
            `${activePerfTag} ${name} dur=${dur}ms (in=${inDelay} proc=${proc} paint=${paintDelay}) ${target}`,
            { tag: activePerfTag, ev: name, dur, inDelay, proc, paintDelay, target },
            { warn: dur >= 250, delayMs: 550, toDiag: dur >= 200 }
          );
        }
      });
      evObs.observe({ type: "event", buffered: false, durationThreshold: 80 });
    } catch (_) { /* unsupported */ }
  }
}

export function recentLongTasks(windowMs = 4500, refNow = nowMs()) {
  const cutoff = refNow - windowMs;
  return longTaskRing
    .filter((item) => item.end >= cutoff)
    .map((item) => `${item.dur}ms@${item.name}`);
}

export function getPerfLogs() {
  hydratePerfRing();
  return perfRing.slice();
}

export function clearAllDiagnostics() {
  perfRing.length = 0;
  longTaskRing.length = 0;
  if (perfPersistTimer && typeof window !== "undefined") {
    window.clearTimeout(perfPersistTimer);
    perfPersistTimer = 0;
  }
  try { localStorage.removeItem(DIAG_KEY); } catch (_) { /* ignore */ }
  try { localStorage.removeItem(PERF_KEY); } catch (_) { /* ignore */ }
}

export function recordPerfTrace(code, summary, payload = {}, { warn = false, delayMs = 450, toDiag = true } = {}) {
  hydratePerfRing();
  const entry = {
    at: new Date().toISOString().slice(5, 23),
    code: String(code || "perf"),
    warn: Boolean(warn),
    summary: String(summary || ""),
    ...payload
  };
  perfRing.push(entry);
  while (perfRing.length > PERF_RING_LIMIT) perfRing.shift();
  schedulePerfPersist();
  if (toDiag) {
    const flush = () => {
      diagLog(warn ? "warn" : "info", entry.code, entry.summary, payload);
    };
    if (typeof window !== "undefined" && typeof window.setTimeout === "function" && delayMs > 0) {
      window.setTimeout(flush, delayMs);
    } else {
      flush();
    }
  }
  return entry;
}

export function redact(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value || "");
  text = String(text)
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, "sk-***")
    .replace(/Bearer\s+[A-Za-z0-9._-]{6,}/gi, "Bearer ***")
    .replace(/("?(?:apiKey|authorization|token)"?\s*[:=]\s*")([^"]{4,})(")/gi, "$1***$3")
    .replace(/[A-Za-z0-9_-]{32,}/g, "***");
  return text.length > 600 ? text.slice(0, 600) + "…" : text;
}

export function diagLog(level, code, message, meta = {}) {
  try {
    const entry = {
      at: new Date().toISOString().slice(5, 23),
      level,
      code,
      message: redact(String(message || "")).slice(0, 400),
      meta: redact(meta).slice(0, 600)
    };
    const list = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]");
    list.push(entry);
    while (list.length > DIAG_LIMIT) list.shift();
    localStorage.setItem(DIAG_KEY, JSON.stringify(list));
  } catch (_) { /* never let logging break the app */ }
}

export function formatDiagText({ version = "?", model = "", baseUrl = "", lastModelRaw = null } = {}) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]"); } catch (_) { list = []; }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "node";
  const head = [
    `talk ${version} · ${ua}`,
    `time ${new Date().toISOString()}`,
    `model ${redact(model)} · ${redact(baseUrl)}`
  ].join("\n");
  const body = list
    .map((e) => `${e.at} ${e.level.toUpperCase()} ${e.code} · ${e.message}${e.meta && e.meta !== "{}" ? " · " + e.meta : ""}`)
    .join("\n");
  const rawBlock = lastModelRaw
    ? `\n\n--- last model reply (${lastModelRaw.type} · ${lastModelRaw.detail} · ${lastModelRaw.chars} chars${lastModelRaw.cut ? ", truncated" : ""}) ---\n${redact(lastModelRaw.text)}`
    : "";
  return head + "\n" + body + rawBlock;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function formatFullDiagExport({
  version = "?",
  model = "",
  baseUrl = "",
  theme = "",
  lang = "zh",
  nativeApp = false,
  counts = null,
  cacheTop = [],
  lastModelRaw = null
} = {}) {
  hydratePerfRing();
  let diagList = [];
  try { diagList = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]"); } catch (_) { diagList = []; }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "node";
  const mem = typeof performance !== "undefined" && performance.memory
    ? `jsHeap=${Math.round(performance.memory.usedJSHeapSize / 1048576)}/${Math.round(performance.memory.jsHeapSizeLimit / 1048576)}MB`
    : "";
  const vp = typeof window !== "undefined"
    ? `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}x`
    : "";
  const countStr = counts
    ? `words=${counts.cachedWords ?? "?"} saved=${counts.savedWords ?? "?"} sentences=${counts.cachedSentences ?? "?"} books=${counts.books ?? "?"} docs=${counts.docs ?? "?"}`
    : "";

  const sections = [];
  sections.push([
    `=== talk. Full Diagnostics & Performance Log ===`,
    `version: ${version} | native=${nativeApp ? 1 : 0} | theme=${theme || "?"} | lang=${lang || "zh"} | vp=${vp}${mem ? ` | ${mem}` : ""}`,
    `time: ${new Date().toISOString()}`,
    `ua: ${ua}`,
    `model: ${redact(model)} | baseUrl: ${redact(baseUrl)}`,
    countStr ? `store: ${countStr}` : ""
  ].filter(Boolean).join("\n"));

  // Performance summary & slowest word/layer/deck leaderboard
  const perfEntries = perfRing.slice();
  const timedNavs = perfEntries.filter((e) => e.code === "perf.open" || e.code === "perf.layer" || e.code === "perf.deck" || e.code === "perf.swipe");
  const totals = timedNavs.map((e) => Number(e.total ?? e.raf2 ?? e.raf1 ?? e.sync ?? 0)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const mounts = timedNavs.map((e) => Number(e.mount ?? 0)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const raf1s = timedNavs.map((e) => Number(e.raf1 ?? 0)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const slowTop = perfEntries
    .map((e) => ({ e, score: Number(e.total ?? e.dur ?? e.raf2 ?? e.raf1 ?? e.sync ?? 0) }))
    .filter((x) => x.score >= 80)
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);

  sections.push([
    `=== Performance Summary (perf=${perfEntries.length}, nav=${timedNavs.length}, diag=${diagList.length}) ===`,
    totals.length
      ? `total: p50=${percentile(totals, 50)}ms p95=${percentile(totals, 95)}ms max=${totals[totals.length - 1]}ms | mount p95=${percentile(mounts, 95)}ms | raf1 p95=${percentile(raf1s, 95)}ms`
      : `no word/deck navigation traces recorded yet`,
    slowTop.length
      ? "--- Top Slowest Events (>=80ms) ---\n" + slowTop.map(({ e }, idx) =>
          `${String(idx + 1).padStart(2, "0")}. ${e.at} [${e.code}] ${e.summary}${e.shape ? ` | shape=${JSON.stringify(e.shape)}` : ""}`
        ).join("\n")
      : ""
  ].filter(Boolean).join("\n"));

  if (Array.isArray(cacheTop) && cacheTop.length) {
    sections.push(
      "=== Largest Cached Words (by memoized bytes) ===\n" +
      cacheTop.map((item, idx) =>
        `${String(idx + 1).padStart(2, "0")}. ${item.key} · ${item.kb}KB · schema=${item.schema} · detail=${item.detail || "?"}${item.shape ? ` · ${JSON.stringify(item.shape)}` : ""}`
      ).join("\n")
    );
  }

  if (perfEntries.length) {
    sections.push(
      `=== Full Performance Timeline (${perfEntries.length} events) ===\n` +
      perfEntries.map((e) => {
        const { at, code, warn, summary, ...rest } = e;
        return `${at} ${warn ? "WARN" : "INFO"} ${code} · ${summary} · ${JSON.stringify(rest)}`;
      }).join("\n")
    );
  }

  sections.push(
    `=== Full Diagnostics Trail (${diagList.length} entries) ===\n` +
    (diagList.length
      ? diagList.map((e) => `${e.at} ${String(e.level || "info").toUpperCase()} ${e.code} · ${e.message}${e.meta && e.meta !== "{}" ? " · " + e.meta : ""}`).join("\n")
      : "(empty)")
  );

  if (lastModelRaw) {
    sections.push(
      `=== Last Model Reply (${lastModelRaw.type} · ${lastModelRaw.detail} · ${lastModelRaw.chars} chars${lastModelRaw.cut ? ", truncated" : ""}) ===\n` +
      redact(lastModelRaw.text)
    );
  }

  return sections.join("\n\n") + "\n";
}

export function installGlobalErrorLogging() {
  if (typeof window === "undefined") return;
  window.addEventListener("error", (event) =>
    diagLog("error", "window", event.message || "script error", { source: event.filename, line: event.lineno })
  );
  window.addEventListener("unhandledrejection", (event) => {
    const message = event.reason?.message || String(event.reason || "");
    // Starting a new view transition aborts the previous one; that rejection is
    // expected and would otherwise drown the diagnostics in noise.
    if (/Transition was (skipped|aborted)/i.test(message)) return;
    diagLog("error", "promise", message);
  });
}
