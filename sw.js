// 앱 파일만 오프라인용으로 저장한다. 온라인이면 새 파일을 먼저 쓴다.
const VERSION = '1.5.1'; // app.js의 APP_VERSION과 같게
const CACHE = 'fitmatch-' + VERSION;
const TOOL = 'fitmatch-mp-2'; // 몸 위치와 옷 윤곽을 찾는 도구(약 22MB). 처음 쓸 때 한 번만 받는다
const FILES = ['./', 'index.html', 'core.js', 'fit.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fitmatch-') && n !== CACHE && n !== TOOL).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.includes('/mp/')) return e.respondWith(caches.open(TOOL).then(async c => { const old = await c.match(e.request.url); if (old) return old; const r = await fetch(e.request.url); if (r.ok) await c.put(e.request.url, r.clone()); return r; }));
  // 온라인에서 받은 파일은 캐시에 섞지 않는다. 캐시에는 설치할 때 받은 한 버전만 둔다
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).catch(async x => { const r = await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true }); if (r) return r; throw x; }));
});
self.addEventListener('message', e => { if (e.data === 'version') e.ports[0]?.postMessage(VERSION); });
