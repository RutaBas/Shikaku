/* Shikaku service worker — cache-first app shell. Bump CACHE_NAME each deploy. */
const CACHE_NAME = "shikaku-v1";
const ASSETS = [
  ".",
  "index.html",
  "css/styles.css",
  "js/rng.js",
  "js/board.js",
  "js/solver.js",
  "js/difficulty.js",
  "js/generator.js",
  "js/storage.js",
  "js/ui.js",
  "js/board-ui.js",
  "js/main.js",
  "manifest.json",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
      // Runtime-cache same-origin GETs so first-visit assets persist offline.
      const copy = resp.clone();
      caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
      return resp;
    }).catch(() => r))
  );
});
