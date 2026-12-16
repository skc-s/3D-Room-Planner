// Service worker for 3Dルームプランナー.
//
// Standing rule: NETWORK-FIRST for navigation/page loads with a short
// timeout (~4s) falling back to cache — never pure cache-first, so an
// installed home-screen app always picks up the new version.
// Cache name MUST be bumped (room-planner-v5 -> v4 ...) on every content
// push, otherwise the new service worker never takes over the old cache.
//
// Precache: app shell (HTML/JS/CSS/manifest/icons).
// Same-origin static assets (JS/CSS/icons): cache-first, safe because the
// cache name is versioned per push. Everything else: network, no caching.

const CACHE = "room-planner-v5";
const NAV_TIMEOUT_MS = 4000;

const PRECACHE = [
  "./",
  "./index.html",
  "./assets/app.js",
  "./assets/app.css",
  "./assets/manifest.webmanifest",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-512-maskable.png",
  "./assets/apple-touch-icon.png",
  "./assets/favicon.ico",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function networkWithTimeout(request, ms) {
  return Promise.race([
    fetch(request),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("network timeout")), ms),
    ),
  ]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // third-party: leave alone

  // Navigation / page load: network-first, cache fallback on timeout/offline.
  if (request.mode === "navigate") {
    event.respondWith(
      networkWithTimeout(request, NAV_TIMEOUT_MS)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }

  // Same-origin static assets: cache-first (versioned cache name),
  // refresh the cache in the background when online.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
