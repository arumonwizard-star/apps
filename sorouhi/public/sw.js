// 保存した画面ですぐ表示し、裏で新しい版を取りに行く
const C = "sorouhi";
const SHELL = ["/", "/app.js", "/logic.js", "/ical.js", "/style.css", "/manifest.webmanifest", "/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data === "refresh") e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => e.source.postMessage("ready")).catch(() => {}));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const key = e.request.mode === "navigate" ? "/" : u.pathname;
  e.respondWith(caches.open(C).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
