// Bump VERSION whenever files change.
const VERSION = 'shopcalc-v15';
const FILES = ['./', 'index.html', 'styles.css', 'units.js', 'app.js', 'tabs.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first: with signal you always get the newest version.
// With no signal (or a slow one, after 3s) it falls back to the saved copy.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) cache.put(e.request, res.clone());
      return res;
    });
    const timeout = new Promise((r) => setTimeout(r, 3000));
    try {
      const res = await Promise.race([net, timeout]);
      if (res) return res;
    } catch {}
    const hit = await cache.match(e.request, { ignoreSearch: true });
    return hit || net;
  })());
});
