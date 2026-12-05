const V = "0.1";
const C = "w-" + V;
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(C).then((c) => c.addAll(["/", "/app.js", "/style.css", "/manifest.webmanifest", "/icon-192.png"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("w-") && k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(r).then((x) => { const cp = x.clone(); caches.open(C).then((c) => c.put(r, cp)); return x; }).catch(() => caches.match(r, { ignoreSearch: true }))
  );
});
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let body = "確認", nid = "";
    try {
      const c = await caches.open("auth");
      const t = await (await c.match("/t")).text();
      const x = await fetch("/api/latest", { headers: { authorization: "Bearer " + t } });
      if (x.ok) { const j = await x.json(); if (j.body) body = j.body; nid = j.nid || ""; }
    } catch (err) {}
    await self.registration.showNotification("ワスレナイ", { body, tag: "w", renotify: true, icon: "/icon-192.png", data: { nid } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const nid = (e.notification.data && e.notification.data.nid) || "";
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) {
        await c.focus();
        c.navigate("/?n=" + encodeURIComponent(nid));
        return;
      }
    }
    await clients.openWindow("/?n=" + encodeURIComponent(nid));
  })());
});
