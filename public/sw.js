'use strict';

const SW_VERSION = '0.7';
const CACHE_PREFIX = 'taquilab-touch:' + self.registration.scope + ':';
const CACHE = CACHE_PREFIX + SW_VERSION;
const ASSETS = [
  './index.html', './styles.css', './version.js', './library.js',
  './suggest.js', './assist.js', './storage.js', './pwa.js', './app.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './maskable-192.png',
  './maskable-512.png', './apple-touch-icon.png'
];
const urls = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(
    ASSETS.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))
  )));
  // Wait for the app to persist and verify its work. No forced activation.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
      // Exact legacy names only; the unscoped 0.6 cache must contain this app's URLs.
      if (key === 'taquilab-07-' + self.registration.scope) await caches.delete(key);
      if (key === 'taquilab-touch-v0.6-20261203') {
        const entries = await (await caches.open(key)).keys();
        if (entries.every(entry => entry.url.startsWith(self.registration.scope))) await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
  // Never open, modify or delete an IndexedDB database here.
});

self.addEventListener('message', event => {
  const reply = data => event.ports[0]?.postMessage(data);
  if (event.data?.type === 'CACHE_STATUS') {
    event.waitUntil(caches.open(CACHE).then(async cache => {
      const entries = await Promise.all(ASSETS.map(path => cache.match(new URL(path, self.registration.scope).href)));
      reply({ ok: entries.every(Boolean), version: SW_VERSION });
    }));
  }
  if (event.data?.type === 'ACTIVATE_SAVED_UPDATE') {
    event.waitUntil((async () => {
      if (!event.source?.url?.startsWith(self.registration.scope)) return reply({ ok: false, error: 'Origem da atualização inválida.' });
      const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
        .filter(client => client.url.startsWith(self.registration.scope));
      if (windows.length > 1) return reply({ ok: false, error: 'Feche as outras janelas do TaquiLab Touch e tente novamente. Seus dados foram mantidos.' });
      reply({ ok: true });await self.skipWaiting();
    })());
  }
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (event.request.mode === 'navigate') {
    const relative = url.pathname.slice(new URL(self.registration.scope).pathname.length);
    if (relative !== '' && relative !== 'index.html') return;
    event.respondWith(caches.open(CACHE).then(cache => cache.match(new URL('./index.html', self.registration.scope).href)).then(response => response || fetch(event.request)));
    return;
  }
  if (!urls.has(url.href)) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request)).then(response => response || fetch(event.request)));
});
