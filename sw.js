// sw.js — taiwan-talk service worker.
// Lesson from bahasa-cards v12: a SW that falls through to the HTTP cache
// can serve stale .mjs modules against a fresh index.html, leaving new
// buttons dead. So HTML/CSS/JS are always fetched with cache: "no-store"
// (network-first), and the cache is only a *fallback for offline* use.

const VERSION = 20;
const CACHE_PREFIX = `taiwan-talk:${self.registration.scope}:`;
const CACHE = CACHE_PREFIX + VERSION;
const MODULES = [
  "app", "chat", "connection-config", "flashcards", "hanzi", "i18n",
  "mistral", "personas", "pinyin", "pitch", "review", "speech", "store",
  "tonelab-ui", "tonelab", "wordlist",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll([
        "./", "./index.html", "./manifest.webmanifest", `./css/style.css?v=${VERSION}`,
        ...MODULES.map((name) => `./js/${name}.mjs?v=${VERSION}`),
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (!url.href.startsWith(self.registration.scope) || req.headers.has("Authorization")) return;
  const asset = /\.(mjs|css|html|webmanifest|png|woff2?)$/.test(url.pathname);
  if (!asset && req.mode !== "navigate") return;

  e.respondWith(
    fetch(req, { cache: "no-store" })
      .then((res) => {
        if (res.status === 200 && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.open(CACHE).then(async (cache) => {
          const hit = await cache.match(req);
          if (hit) return hit;
          // offline fallback for navigation: cached shell
          if (req.mode === "navigate") return cache.match("./index.html");
          return new Response("offline", { status: 503 });
        })
      )
  );
});
