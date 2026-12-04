/* 6A7 service worker — offline shell + cache-first static assets + cached media */
const CACHE_NAME = "6a7-v17";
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
  "timeline", "guestbook", "games", "yearbook", "settings", "admin", "offline", "download"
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

/* ---------- Web Push: new chat messages and incoming calls ---------- */
const IS_IOS = /iPhone|iPad|iPod/i.test(self.navigator.userAgent) || (self.navigator.platform === "MacIntel" && self.navigator.maxTouchPoints > 1);

self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    p = { title: "6A7", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const focused = wins.find((c) => c.focused && c.visibilityState === "visible");
    /* 6A7 is open and in front: let the page show it in-app instead of a system banner.
       iOS requires a visible notification for every push, so it always gets one. */
    if (focused) focused.postMessage({ type: "push", payload: p });
    if (focused && !IS_IOS) return;
    const isCall = p.type === "call";
    await self.registration.showNotification(p.title || "6A7", {
      body: p.body || "",
      icon: "/assets/pwa-192.png",
      badge: "/assets/favicon.png",
      tag: p.tag || (isCall ? "call" : "chat"),
      renotify: true,
      requireInteraction: isCall,
      vibrate: isCall ? [300, 150, 300, 150, 300] : [120],
      data: { url: p.url || "/chat" },
      actions: isCall ? [{ action: "join", title: "Tham gia" }, { action: "dismiss", title: "Bỏ qua" }] : []
    });
    if (self.navigator.setAppBadge && !isCall) self.navigator.setAppBadge().catch(() => {});
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") return;
  const url = (event.notification.data && event.notification.data.url) || "/chat";
  event.waitUntil((async () => {
    if (self.navigator.clearAppBadge) self.navigator.clearAppBadge().catch(() => {});
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const win = wins.find((c) => new URL(c.url).origin === self.location.origin);
    if (win) {
      win.postMessage({ type: "open", url });
      return win.focus();
    }
    return self.clients.openWindow(url);
  })());
});

self.addEventListener("pushsubscriptionchange", (event) => {
  /* the page re-subscribes on next open (ensurePushSubscription) */
  event.waitUntil(Promise.resolve());
});
