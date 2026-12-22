/* ПАТИССЕРИ — сервис-воркер: после первого открытия весь тренажёр доступен офлайн.
   При обновлении сайта поднимите версию CACHE (например, v2-2027-01-10). */
const CACHE = 'patisserie-v7-2026-12-22';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './app.js',
  './manifest.webmanifest',
  './assets/favicon.svg',
  './assets/fonts/unbounded-cyr.woff2',
  './assets/fonts/unbounded-lat.woff2',
  './assets/fonts/onest-cyr.woff2',
  './assets/fonts/onest-lat.woff2',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache: 'reload' — чтобы новая версия не собралась из старого HTTP-кэша браузера
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('patisserie-') && key !== CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html')
        .then((cached) => cached || fetch(req))
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.ok && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return resp;
      });
    }).catch(() => new Response('Офлайн: файл ещё не сохранён', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    }))
  );
});
