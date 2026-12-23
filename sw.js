// 앱 파일만 오프라인용으로 저장한다. 온라인이면 새 파일을 먼저 쓴다.
const VERSION = '1.3.0'; // app.js의 APP_VERSION과 같게
const CACHE = 'fitmatch-' + VERSION;
const TOOL = 'fitmatch-mp-1.5.0'; // 몸 위치 찾기 도구(약 20MB). 처음 쓸 때 한 번만 받는다
const FILES = ['./', 'index.html', 'core.js', 'fit.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fitmatch-') && n !== CACHE && n !== TOOL).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.includes('/mp/')) return e.respondWith(caches.open(TOOL).then(async c => { const old = await c.match(e.request.url); if (old) return old; const r = await fetch(e.request.url); if (r.ok) await c.put(e.request.url, r.clone()); return r; }));
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
