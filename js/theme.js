/* talk. — theme registry.
 *
 * One entry per theme (9 total: 8 light + Nocturne dark), with dual-track light/dark
 * scheme preference persisted in talk.colorScheme.v1 / talk.theme.v1 / talk.darkTheme.v1.
 * Everything the app needs to know about a theme lives here: label, mode ("light"|"dark"),
 * chrome colour, stylesheet for lazy activation, and copy key.
 *
 * Adding a theme:
 *   1. create css/themes/<id>.css with a [data-theme="<id>"] block
 *   2. add css/themes/<id>.css to index.html (with media="not all": theme.js flips the
 *      active theme's link to media="all") and to the SHELL list in sw.js
 *   3. register the entry below (mode + css + copyKey + label + accent)
 *   4. add a TALK_CONTENT.themeCopy[<id>] block when it needs its own voice
 */
(function () {
  const STORAGE_KEY = "talk.theme.v1";
  const DARK_STORAGE_KEY = "talk.darkTheme.v1";
  const SCHEME_STORAGE_KEY = "talk.colorScheme.v1";
  const DEFAULT_THEME = "paper";
  const DEFAULT_DARK_THEME = "nocturne";

  const themes = {
    still: {
      id: "still",
      label: "Still",
      themeColor: "#fafaf9",
      accent: "#141414",
      accentFill: "#141414",
      css: "css/themes/still.css",
      copyKey: null,
      description: "极简现代：留白、单一墨色与柔和阴影",
      exampleStyle: "简洁克制的现代书面英语"
    },
    paper: {
      id: "paper",
      label: "Paper",
      themeColor: "#f3f0e7",
      accent: "#557000",
      accentFill: "#d9ff6b",
      // Paper is the base token set in theme.css, so it ships no own file.
      css: null,
      copyKey: null,
      description: "现代海报：米白纸面",
      exampleStyle: "干净利落的现代书面英语"
    },
    constructivist: {
      id: "constructivist",
      label: "Constructivist",
      themeColor: "#d23b2f",
      accent: "#9e1f18",
      accentFill: "#d23b2f",
      css: "css/themes/constructivist.css",
      copyKey: "constructivist",
      description: "构成主义：粗斜切块与几何标语",
      exampleStyle: "口号式、短促有力的英语"
    },
    "swiss-lab": {
      id: "swiss-lab",
      label: "Swiss Lab",
      themeColor: "#e7e3da",
      accent: "#8f451f",
      accentFill: "#c46a3b",
      css: "css/themes/swiss-lab.css",
      copyKey: "swiss-lab",
      description: "安静的实验室：细线、刻度与观察记录",
      exampleStyle: "冷静、精确的观察记录式英语"
    },
    "topo-acid": {
      id: "topo-acid",
      label: "Topo Acid",
      themeColor: "#f4f4f2",
      accent: "#6f6100",
      accentFill: "#fffa00",
      css: "css/themes/topo-acid.css",
      copyKey: "topo-acid",
      description: "工业终端：纸白底、切角与唯一一种信号黄",
      exampleStyle: "工程说明与现场记录式英语"
    },
    "archive-grid": {
      id: "archive-grid",
      label: "Archive Grid",
      themeColor: "#f2f0ea",
      accent: "#4f6500",
      accentFill: "#c8f000",
      css: "css/themes/archive-grid.css",
      copyKey: "archive-grid",
      description: "实验记录终端：纸白、细线窗口与唯一一种酸性绿",
      exampleStyle: "实验室运行记录式英语"
    },
    "retro-stub": {
      id: "retro-stub",
      label: "Retro Stub",
      themeColor: "#f1e6cb",
      accent: "#2f6f6a",
      accentFill: "#be3a28",
      css: "css/themes/retro-stub.css",
      copyKey: "retro-stub",
      description: "票根拼贴：米纸、墨线、检票章与一条虚线路线",
      exampleStyle: "旅途与票根口吻的英语"
    },
    "folio-press": {
      id: "folio-press",
      label: "Folio Press",
      mode: "light",
      themeColor: "#f6f1e6",
      accent: "#1c4a38",
      accentFill: "#1c4a38",
      css: "css/themes/folio-press.css",
      copyKey: "folio-press",
      description: "英伦辞书：温润书纸、英国赛车绿与经典衬线排印",
      exampleStyle: "克制优雅、注重措辞分寸的英式书面英语"
    },
    nocturne: {
      id: "nocturne",
      label: "Nocturne",
      mode: "dark",
      themeColor: "#121412",
      accent: "#7ecba5",
      accentFill: "#4e9a76",
      css: "css/themes/nocturne.css",
      copyKey: "nocturne",
      description: "深夜书房：温润暗炭纸、暖米白字与夜松绿点缀",
      exampleStyle: "沉静、从容、适合夜读的现代书面英语"
    }
  };

  function isDarkThemeId(id) {
    return themes[id]?.mode === "dark";
  }

  function list() {
    return Object.values(themes);
  }

  function lightThemes() {
    return Object.values(themes).filter((t) => t.mode !== "dark");
  }

  function darkThemes() {
    return Object.values(themes).filter((t) => t.mode === "dark");
  }

  function systemPrefersDark() {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    } catch (_) {
      return false;
    }
  }

  function getColorScheme() {
    try {
      const saved = localStorage.getItem(SCHEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (_) { /* ignore */ }
    return "system";
  }

  function isDark() {
    const scheme = getColorScheme();
    return scheme === "dark" || (scheme === "system" && systemPrefersDark());
  }

  function selectedLightTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && themes[saved] && !isDarkThemeId(saved)) return saved;
    } catch (_) { /* ignore */ }
    return DEFAULT_THEME;
  }

  function selectedDarkTheme() {
    try {
      const saved = localStorage.getItem(DARK_STORAGE_KEY);
      if (saved && themes[saved] && isDarkThemeId(saved)) return saved;
    } catch (_) { /* ignore */ }
    return DEFAULT_DARK_THEME;
  }

  function metaOf(id) {
    return themes[id] || themes[DEFAULT_THEME];
  }

  function current() {
    return metaOf(document.documentElement.dataset.theme);
  }

  // Guard against a registry entry whose stylesheet was never linked from
  // index.html: inject it once instead of silently losing its overrides.
  function ensureStyles(theme) {
    if (!theme.css) return;
    const href = theme.css;
    const linked = Array.prototype.some.call(
      document.querySelectorAll('link[rel="stylesheet"]'),
      (link) => (link.getAttribute("href") || "").split("?")[0] === href
    );
    if (linked) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.themeStyles = theme.id;
    document.head.appendChild(link);
  }

  // Lazy theme CSS: every css/themes/*.css <link> ships with media="not all" so the
  // browser never matches the unused themes' selectors. Only the active theme's
  // sheet is flipped to media="all"; the rest stay parked.
  function syncThemeStyles(theme) {
    Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"]'), (link) => {
      const href = (link.getAttribute("href") || "").split("?")[0];
      if (href.indexOf("css/themes/") !== 0 || !/\.css$/.test(href)) return;
      const active = Boolean(theme.css) && href === theme.css;
      const next = active ? "all" : "not all";
      if (link.media !== next) link.media = next;
    });
  }

  const schemeListeners = new Set();

  function emitThemeChange(theme) {
    const detail = { theme, scheme: getColorScheme(), isDark: theme.mode === "dark" };
    schemeListeners.forEach((fn) => {
      try { fn(detail); } catch (_) { /* ignore */ }
    });
    try {
      window.dispatchEvent(new CustomEvent("talk:theme-change", { detail }));
    } catch (_) { /* ignore */ }
  }

  function syncColorSchemeMeta(scheme, darkActive) {
    const metaCs = document.querySelector('meta[name="color-scheme"]');
    if (metaCs) metaCs.setAttribute("content", scheme === "system" ? "light dark" : scheme);
    document.documentElement.dataset.colorScheme = darkActive ? "dark" : "light";
  }

  function activateTheme(id) {
    const theme = metaOf(id);
    ensureStyles(theme);
    syncThemeStyles(theme);
    document.documentElement.dataset.theme = theme.id;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.themeColor);
    syncColorSchemeMeta(getColorScheme(), theme.mode === "dark");
    emitThemeChange(theme);
    return theme;
  }

  function apply(id, { syncScheme = true } = {}) {
    const theme = metaOf(id);
    const dark = theme.mode === "dark";
    try {
      if (dark) localStorage.setItem(DARK_STORAGE_KEY, theme.id);
      else localStorage.setItem(STORAGE_KEY, theme.id);
      if (syncScheme) {
        const curScheme = getColorScheme();
        if (dark && !isDark()) {
          localStorage.setItem(SCHEME_STORAGE_KEY, "dark");
        } else if (!dark && isDark()) {
          localStorage.setItem(SCHEME_STORAGE_KEY, "light");
        } else if (curScheme === "light" && dark) {
          localStorage.setItem(SCHEME_STORAGE_KEY, "dark");
        } else if (curScheme === "dark" && !dark) {
          localStorage.setItem(SCHEME_STORAGE_KEY, "light");
        }
      }
    } catch (_) { /* no-op */ }
    return activateTheme(theme.id);
  }

  function setColorScheme(next) {
    const scheme = next === "light" || next === "dark" ? next : "system";
    try {
      if (scheme === "system") localStorage.removeItem(SCHEME_STORAGE_KEY);
      else localStorage.setItem(SCHEME_STORAGE_KEY, scheme);
    } catch (_) { /* no-op */ }
    const dark = scheme === "dark" || (scheme === "system" && systemPrefersDark());
    return activateTheme(dark ? selectedDarkTheme() : selectedLightTheme());
  }

  function syncFromState() {
    const dark = isDark();
    return activateTheme(dark ? selectedDarkTheme() : selectedLightTheme());
  }

  function onSchemeChange(fn) {
    if (typeof fn !== "function") return () => {};
    schemeListeners.add(fn);
    return () => schemeListeners.delete(fn);
  }

  try {
    syncFromState();
  } catch (_) { /* no-op */ }

  try {
    const mql = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
    if (mql) {
      const onMediaChange = () => {
        if (getColorScheme() === "system") syncFromState();
      };
      if (typeof mql.addEventListener === "function") mql.addEventListener("change", onMediaChange);
      else if (typeof mql.addListener === "function") mql.addListener(onMediaChange);
    }
    window.addEventListener("storage", (e) => {
      if (e.key === SCHEME_STORAGE_KEY || e.key === STORAGE_KEY || e.key === DARK_STORAGE_KEY) {
        syncFromState();
      }
    });
  } catch (_) { /* ignore */ }

  window.TALK_THEME = {
    themes,
    list,
    lightThemes,
    darkThemes,
    metaOf,
    current,
    apply,
    getColorScheme,
    setColorScheme,
    isDark,
    systemPrefersDark,
    selectedLightTheme,
    selectedDarkTheme,
    onSchemeChange,
    DEFAULT_THEME,
    DEFAULT_DARK_THEME
  };
})();
