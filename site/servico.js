// Abre o site sem internet. A rede vem sempre primeiro: a copia so entra quando ela falha
const COPIA = 'mural-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const copia = await caches.open(COPIA);
    try {
      const r = await fetch(e.request);
      if (r.ok) await copia.put(e.request, r.clone());
      return r;
    } catch (x) {
      const r = await copia.match(e.request, { ignoreSearch: true });
      if (r) return r;
      throw x;
    }
  })());
});
