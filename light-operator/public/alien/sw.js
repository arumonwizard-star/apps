// Alien Lab Web版：オフラインでも開けるように。中身は常にネットの最新を優先し、つながらないときだけ保存した分を使う
const C = 'alienlab-web';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(['./', 'index.html', 'app.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']).catch(() => {}))); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;  // 問い合わせ（Mac への中継など）はそのまま
  e.respondWith((async () => {
    const key = u.pathname.endsWith('/') ? './' : u.pathname.replace(/^.*\//, '');
    try { const res = await fetch(r, { cache: 'no-store' }); if (res.ok && !u.search) { const c = await caches.open(C); c.put(key === './' ? './' : key, res.clone()); } return res; }
    catch (err) { const c = await caches.open(C); return (await c.match(key, { ignoreSearch: true })) || (await c.match('index.html')) || Response.error(); }
  })());
});
