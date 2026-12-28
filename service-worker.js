// Keeps Sognare Sales working offline. Bump CACHE_VERSION on every change.
const CACHE_VERSION = "sales-v10";
const FILES = [
  "./", "./index.html", "./style.css", "./manifest.json",
  "./vendor/jsQR.js", "./vendor/qrcode.js",
  "./js/logic.js", "./js/store.js", "./js/sync.js", "./js/ui.js", "./js/scan.js", "./js/sell.js", "./js/day.js", "./js/products.js", "./js/settings.js", "./js/app.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// Gid's other apps can share this address, so only this app's own old caches are cleared.
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("sales-") && k !== CACHE_VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first, so an update shows up as soon as the tablet is online. The saved copy is used offline.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE_VERSION).then(async cache => {
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return await cache.match(e.request, { ignoreSearch: true }) || (e.request.mode === "navigate" ? cache.match("./index.html") : Response.error());
    }
  }));
});
