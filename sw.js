// Never intercept or store a private API response. Only cache this app's static files.
const assets = [
  './',
  'index.html',
  'motion.js',
  'listen.js',
  'listen.css',
  'collections.js',
  'collections.css',
  'theme.css',
  'store.js',
  'player.js',
  'soundstage.js',
  'visualizer.js',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'app.webmanifest'
];
const cacheName = 'quxu-listen-shell-v1.0.0-eq';
const files = new Set(assets.map((p) => new URL(p, self.registration.scope).href));
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(cacheName).then((cache) =>
    cache.addAll(assets.map((path) => new Request(path, { cache: 'reload' })))
  )
));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('quxu-listen-shell-') && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !files.has(e.request.url)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        const res = await fetch(e.request);
        if (res.ok && !res.redirected) await cache.put(e.request, res.clone());
        return res;
      } catch {
        return (await cache.match(e.request)) || Response.error();
      }
    })()
  );
});
