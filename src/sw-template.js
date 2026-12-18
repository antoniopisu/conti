/* Service worker di Conti: tiene l'app disponibile offline.
   Generato in fase di build da vite.config.ts (VERSION e ASSETS vengono sostituiti).
   Non tocca mai i dati: quelli sono in IndexedDB. */
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const CACHE = 'conti-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('conti-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const opts = { ignoreVary: true };
        return (await cache.match('./index.html', opts)) || (await cache.match('./', opts)) || fetch(req);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(req, { ignoreSearch: true, ignoreVary: true })) || fetch(req);
    })(),
  );
});
