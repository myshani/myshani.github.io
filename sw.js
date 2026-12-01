/* Shani offline: app shell + Firebase scripts cached; page updates in the background */
const C = 'shani-v8';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore-compat.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).catch(() => {})); self.skipWaiting() });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin, lib = u.hostname === 'www.gstatic.com' || u.hostname.endsWith('fonts.googleapis.com') || u.hostname.endsWith('fonts.gstatic.com');
  if (!own && !lib) return;
  /* The page itself opens instantly from the saved copy; a fresh copy is fetched in the background.
     New versions arrive through a new sw.js, which the page applies by reloading itself. */
  if (e.request.mode === 'navigate' || (own && /(\/|index\.html)$/.test(u.pathname))) {
    e.respondWith(caches.open(C).then(async c => {
      const hit = await c.match('index.html');
      const net = fetch(u.origin + u.pathname, { cache: 'no-cache' }).then(r => { if (r && r.ok) c.put('index.html', r.clone()); return r });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit }
      return net;
    }));
    return;
  }
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: own });
    const net = fetch(e.request).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(e.request, r.clone()); return r }).catch(() => hit);
    return hit || net;
  }));
});
