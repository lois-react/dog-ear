// Pagecove service worker. Its jobs: make the app installable, show a simple
// offline page instead of the browser's error screen, and show push notifications.
// It never caches your data: pages and books always come fresh from the server.
// The app's own code is kept, so it opens fast from the home
// screen. Those files have their version in their name, so updates still arrive.
// Book covers are kept too (a cover at a given address never changes), so a
// cover seen once shows instantly after that.
const CACHE = "dogear-v4";
const STATIC = "dogear-static-v1";
const COVERS = "pagecove-covers-v1";
const OFFLINE = "/offline.html";
const KEEP = [/^\/_next\/static\//];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== STATIC && k !== COVERS).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/api/cover") {
    event.respondWith(
      caches.open(COVERS).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone()).then(() => trim(cache, 600));
              return res;
            }),
        ),
      ),
    );
    return;
  }
  if (!KEEP.some((r) => r.test(url.pathname))) return;
  // Kept files: answer from the phone, fetch and keep them the first time.
  event.respondWith(
    caches.open(STATIC).then((cache) =>
      cache.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) cache.put(req, res.clone()).then(() => trim(cache));
            return res;
          }),
      ),
    ),
  );
});

// Push notifications: replies, likes, invites and buddy read reminders.
// The message only ever holds names and book titles, never note text.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Pagecove", {
      body: data.body || "",
      icon: "/brand/pagecove-icon-black-192.png",
      badge: "/brand/pagecove-icon-black-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

// Tapping a notification opens the app on the right page.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

// Old versions pile up after updates; keep the newest files (250 app files, 600 covers).
async function trim(cache, max = 250) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}
