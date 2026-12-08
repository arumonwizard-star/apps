// ホーム画面に追加できるようにするための最小限のサービスワーカー。
// 画面のファイルだけキャッシュし、データ（/api）は常にネットから取ります。
<<<<<<< HEAD
const CACHE = 'x-file-v219';
=======
const CACHE = 'x-file-v217';
>>>>>>> d35afd2 (プレビュー下の台本/聞き取り切替ボタンを削除)
const SHELL = ['/', '/index.html', '/style.css', '/app.js', '/guide/guide.js', '/icon-192.png', '/favicon.png', '/manifest.webmanifest', '/art/ufo.svg', '/art/cow.png', '/art/sheep.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/oauth/')) return;
  // ネット優先、つながらない時だけキャッシュ
  // 電波が弱いときは1回やり直す。それでもだめなら、版の違う同じファイルでも手元にあるものを使う（見た目が崩れないように）
  const opt = SHELL.includes(url.pathname) ? { cache: url.pathname === '/' || url.pathname === '/index.html' ? 'no-store' : 'no-cache' } : undefined;
  const get = () => fetch(e.request, opt).then((res) => { if (!res.ok && res.status >= 500) throw new Error('server'); return res; });
  e.respondWith(
    get().catch(() => new Promise((ok) => setTimeout(ok, 800)).then(get))
      .then((res) => { if (res.ok && SHELL.includes(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; })
      .catch(async () => (await caches.match(e.request)) || (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error()))
  );
});

// ---- 通知（プッシュ通知） ----
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'X-FILE', {
    body: d.body || '新しい動きがあります',
    icon: d.icon || '/icon-192.png',
    badge: '/favicon.png',
    tag: d.tag || 'x-file',
    renotify: true,
    data: { url: d.url || '/' },
  }));
});
// 通知を押したら、その場所を開く（開いているアプリがあればそこで）
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (new URL(c.url).origin === location.origin) { c.postMessage({ type: 'go', url }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
