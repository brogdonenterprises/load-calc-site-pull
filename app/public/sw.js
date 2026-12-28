// Lets the app open with no signal. Only the app's own files are kept here, never a house.
const NAME = 'lc-shell-2';
const FILES = ['/', '/app.js', '/lists.js', '/style.css', '/icon.png', '/manifest.webmanifest', '/vendor/leaflet.js', '/vendor/leaflet.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/cdn-cgi/')) return;
  const nav = e.request.mode === 'navigate', key = nav ? '/' : u.pathname;
  if (!FILES.includes(key)) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME), had = await c.match(key);
    // Newest first, so a sign-in screen can appear. The saved copy is for no signal, or a signal too weak to answer.
    const net = fetch(e.request).then(r => { if (r.ok && r.type === 'basic' && !r.redirected) c.put(key, r.clone()); return r; });
    if (!had) return net;
    net.catch(() => {});
    return Promise.race([net.then(r => (r.status >= 500 && r.status !== 503 ? had : r)).catch(() => had), new Promise(r => setTimeout(() => r(had), nav ? 6000 : 4000))]);
  })());
});
