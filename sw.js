// Service worker de Nous deux : appli disponible même avec un réseau faible, et notifications push.
const CACHE = "nous-deux-v13";
const FILES = ["./", "index.html", "manifest.webmanifest", "js/config.js", "icons/icon-180.png", "icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Réseau d'abord ; la copie locale seulement hors ligne.
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.endsWith("/version.json")) return; // toujours en direct
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
// Notification affichée même appli fermée et écran verrouillé, avec la pastille sur l'icône (iOS 16.4+).
self.addEventListener("push", (e) => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch { n = { title: "Nounou&Nouna", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(n.title || "Nounou&Nouna", { body: n.body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: n.tag, data: { url: n.url || "#accueil" } }),
    typeof n.badge === "number" && self.navigator.setAppBadge ? self.navigator.setAppBadge(n.badge).catch(() => {}) : null,
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const hash = e.notification.data?.url || "#accueil";
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const w = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (w) { w.postMessage({ type: "open", hash }); return w.focus(); }
    return self.clients.openWindow(new URL("./" + hash, self.registration.scope).href);
  })());
});
