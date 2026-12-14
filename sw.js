// Service worker: guarda o app no celular pra ele abrir mesmo sem internet.
const CACHE_NAME = 'bebediario-v3';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './config.js',
  './js/app.js',
  './js/drive.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' ignora o cache HTTP do GitHub Pages (10 min), senão uma versão nova
    // do app poderia guardar arquivos antigos até a próxima troca de versão
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // nunca guarda em cache chamadas pro Google (login/Drive) — isso precisa ser sempre fresco
  if (url.origin.includes('google')) return;
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp && resp.ok && url.origin === self.location.origin) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      }).catch(() => cached);
    })
  );
});
