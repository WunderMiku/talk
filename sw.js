/* talk. service worker — app shell only; model/audio caches stay in IndexedDB. */
const SHELL_CACHE = "talk-shell-v407";
const SHELL = [
  "./",
  "./index.html",
  "./css/styles.css?v=407",
  "./css/theme.css?v=407",
  "./css/print-reader.css?v=407",
  "./css/pure-en-serif.css?v=407",
  "./css/native-app.css?v=407",
  "./css/themes/still.css?v=407",
  "./css/themes/constructivist.css?v=407",
  "./css/themes/swiss-lab.css?v=407",
  "./css/themes/archive-grid.css?v=407",
  "./css/themes/topo-acid.css?v=407",
  "./css/themes/retro-stub.css?v=407",
  "./css/themes/folio-press.css?v=407",
  "./css/themes/nocturne.css?v=407",
  "./css/themes/constructivist-statue.svg?v=407",
  "./js/theme.js?v=407",
  "./js/content.js?v=407",
  "./js/prompts.js?v=407",
  "./js/llm-client.js?v=407",
  "./js/data.js?v=407",
  "./js/i18n.js?v=407",
  "./js/wordbooks.js?v=407",
  "./js/doc-parser.js?v=407",
  "./js/doc-reader.js?v=407",
  "./js/native-bridge.js?v=407",
  "./js/app.js?v=407",
  // @shell-esm-start
  "./js/core/actions.js",
  "./js/core/diagnostics.js",
  "./js/core/icons.js",
  "./js/core/inflect.js",
  "./js/core/utils.js",
  "./js/features/context-bubble.js",
  "./js/features/daily-word.js",
  "./js/features/deck-quiz.js",
  "./js/features/practice.js",
  "./js/features/rss.js",
  "./js/features/share.js",
  "./js/features/theme-salon.js",
  "./js/features/tts.js",
  "./js/features/widget-snapshot.js",
  "./js/features/wordbook-batch.js",
  "./js/features/wordbook-deck.js",
  "./js/model/lookup.js",
  "./js/model/markdown.js",
  "./js/model/normalize.js",
  "./js/model/sense-examples.js",
  "./js/model/stream-preview.js",
  "./js/storage/cloud-sync.js",
  "./js/storage/idb-kv.js",
  "./js/storage/settings.js",
  "./js/storage/vault.js",
  "./js/storage/word-cache.js",
  "./js/views/chunk.js",
  "./js/views/deck-quiz-view.js",
  "./js/views/history-sheet.js",
  "./js/views/home.js",
  "./js/views/layers.js",
  "./js/views/reverse.js",
  "./js/views/sentence.js",
  "./js/views/settings-sheet.js",
  "./js/views/sheets.js",
  "./js/views/status.js",
  "./js/views/translator.js",
  "./js/views/word.js",
  // @shell-esm-end
  "./vendor/idb.js",
  "./vendor/html-to-image.js?v=407",
  "./vendor/lenis.min.js?v=407",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/style/minimal.svg",
  "./icons/style/idiom.svg",
  "./icons/style/formal.svg",
  "./icons/style/slang.svg",
  "./icons/style/elegant.svg",
  "./fonts/fraunces-latin-full-normal.woff2",
  "./fonts/fraunces-latin-full-italic.woff2",
  "./fonts/newsreader-latin-opsz-normal.woff2",
  "./fonts/newsreader-latin-opsz-italic.woff2"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      // Only clean up this project's own old shell caches; the origin may be
      // shared with other PWAs (e.g. *.github.io), whose caches must survive.
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("talk-shell-") && key !== SHELL_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || caches.match("./index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
