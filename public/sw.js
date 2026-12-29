/**
 * Service worker (custom, no next-pwa dependency):
 *  - precache app shell on install
 *  - static assets + navigations: cache-first with network fallback (stale while revalidate for pages)
 *  - API GETs: cache-first with 24h TTL entry stamp
 *  - mutations (non-GET): network-only (never cached)
 * Bump CACHE_VERSION when the shell changes.
 */
const CACHE = "registrar-v1";
const SHELL = ["/my", "/offline", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // mutations: network-only
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/health")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          const stamp = Number(cached.headers.get("x-cached-at") ?? 0);
          if (Date.now() - stamp < 24 * 60 * 60 * 1000) return cached;
        }
        const res = await fetch(req);
        if (res.ok) {
          const clone = res.clone();
          const headers = new Headers(clone.headers);
          headers.set("x-cached-at", String(Date.now()));
          const stamped = new Response(clone.body, { status: clone.status, statusText: clone.statusText, headers });
          cache.put(req, stamped);
        }
        return res;
      }),
    );
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(async () => (await caches.match(req)) ?? (await caches.match("/offline"))),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((cached) => cached ?? fetch(req)),
  );
});

self.addEventListener("push", (event) => {
  let data = { title: "Registrar", body: "" };
  try { data = event.data ? event.data.json() : data; } catch { /* ignore */ }
  event.waitUntil(
    self.registration.showNotification(data.title, { body: data.body, icon: "/icons/icon-192.png" }),
  );
});
