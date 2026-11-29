// sw.js — taiwan-talk service worker.
// Lesson from bahasa-cards v12: a SW that falls through to the HTTP cache
// can serve stale .mjs modules against a fresh index.html, leaving new
// buttons dead. So HTML/CSS/JS are always fetched with cache: "no-store"
// (network-first), and the cache is only a *fallback for offline* use.

const CACHE = "taiwan-talk-v17";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll(["./", "./index.html", "./manifest.webmanifest", "./css/style.css?v=3", "./js/app.mjs?v=3"]).catch(() => {})
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept API calls or cross-origin CDN modules beyond a cache
  // fallback — always let the network handle them first.
  if (url.origin === self.location.origin) {
    const isAssetish = /\.(mjs|css|html|webmanifest|png|woff2?)$/.test(url.pathname) || req.mode === "navigate";
    if (!isAssetish) return; // let the browser do its thing (e.g. same-origin misc)
  }

  e.respondWith(
    fetch(req, { cache: "no-store" })
      .then((res) => {
        if (res && res.status === 200 && (url.origin === self.location.origin || res.type === "basic")) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          // offline fallback for navigation: cached shell
          if (req.mode === "navigate") return caches.match("./index.html");
          return new Response("offline", { status: 503 });
        })
      )
  );
});
