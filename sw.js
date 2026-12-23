/* Yemen Tourism App — service worker.
   Makes the site installable on Android (PWA) and fast/offline-capable.
   Update strategy: pages and data/places.json are network-first (fresh
   content wins whenever online, cache is only an offline fallback), static
   assets are stale-while-revalidate, and Wikimedia images are cache-first.
   Bump CACHE_VERSION when the shell changes; old caches are deleted on
   activate so users are never stuck on an old version. */

const CACHE_VERSION = "v51";
const SHELL_CACHE = "yemen-tourism-shell-" + CACHE_VERSION;
const IMAGE_CACHE = "yemen-tourism-images-" + CACHE_VERSION;

const APP_SHELL = [
  "./",
  "index.html",
  "admin.html",
  "css/style.css",
  "js/data-store.js",
  "js/app.js",
  "js/drawer.js",
  "js/admin.js",
  "js/auth-config.js",
  "js/auth.js",
  "js/source-badges.js",
  "js/comments.js",
  "js/governorates.js",
  "js/features.js",
  "js/visitor.js",
  "js/pwa.js",
  "manifest.webmanifest",
  "admin.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "data/places.json",
  "data/governorates.json",
  "audio/index.json",
  /* Hisn Hub gallery thumbnails (small); full photos cache on first view. */
  "images/hisn-hub/thumbs/hisn-hub-1.jpg",
  "images/hisn-hub/thumbs/hisn-hub-2.jpg",
  "images/hisn-hub/thumbs/hisn-hub-3.jpg",
  "images/hisn-hub/thumbs/hisn-hub-4.jpg",
  "images/hisn-hub/thumbs/hisn-hub-5.jpg",
  "images/hisn-hub/thumbs/hisn-hub-6.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== IMAGE_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isDataRequest(url) {
  return url.pathname.endsWith("/data/places.json") ||
    url.pathname.endsWith("/data/governorates.json");
}

/* JS/CSS are network-first too: stale-while-revalidate served the old
   shell for one whole visit, which left users on outdated rendering
   (e.g. the old big sources list) after an update was published. */
function isCodeRequest(url) {
  return /\.(?:js|css)$/.test(url.pathname);
}

function isPageRequest(request, url) {
  return request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/");
}

/* Network-first: fresh pages/data when online, cached copy when offline. */
async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const fallback = await cache.match("index.html");
      if (fallback) return fallback;
    }
    throw err;
  }
}

/* Stale-while-revalidate for same-origin CSS/JS/icons/manifest. */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

/* Cache-first for Wikimedia landmark photos (they rarely change). */
async function imageCacheFirst(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === "opaque")) {
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (!sameOrigin) {
    if (request.destination === "image" ||
        /(^|\.)wikimedia\.org$/.test(url.hostname)) {
      event.respondWith(imageCacheFirst(request));
    }
    return;
  }

  /* Audio sprites use HTTP range requests for seeking; let the
     browser handle them directly instead of caching partials. */
  if (/\/audio\/[^/]+\.mp3$/.test(url.pathname)) return;

  if (isPageRequest(request, url) || isDataRequest(url) || isCodeRequest(url)) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});

/* Tapping a what's-new notification opens/focuses the app. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("./");
    })
  );
});
