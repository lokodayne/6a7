/* 6A7 service worker — offline shell + cache-first static assets + cached media */
const CACHE_NAME = "6a7-v7";
const MEDIA_CACHE = "6a7-media-v1";
const STATIC_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/assets/favicon.png",
  "/assets/header-avatar.jpg",
  "/assets/class-6a7.jpg",
  "/assets/memory-2.jpg",
  "/assets/donate-qr.png",
  "/assets/pwa-192.png"
];
const SPA_SECTIONS = [
  "chat", "dashboard", "about", "members", "memories", "albums", "events",
  "timeline", "guestbook", "games", "yearbook", "settings", "admin", "offline"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MEDIA_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function isSpaRoute(pathname) {
  if (pathname === "/") return true;
  const first = pathname.replace(/^\/+/, "").split("/")[0].toLowerCase();
  return SPA_SECTIONS.includes(first);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* Uploaded media is immutable: cache-first, bounded */
  if (url.pathname.startsWith("/api/v2/media/")) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.status === 200 && !req.headers.get("range")) {
          cache.put(req, res.clone()).catch(() => {});
          cache.keys().then((keys) => { if (keys.length > 160) cache.delete(keys[0]); });
        }
        return res;
      })
    );
    return;
  }

  if (url.pathname.startsWith("/api/")) return;
  const spa = isSpaRoute(url.pathname);
  if (!spa && /^\/[^/.]+$/.test(url.pathname)) return;

  /* Hashed build assets never change: cache-first */
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  /* Pages: network-first, fall back to cached shell when offline */
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(spa ? "/" : req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(spa ? "/" : req))
  );
});
