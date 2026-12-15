// EXPOSA app shell: works offline for the page itself; scans and the live feed always come from the network.
const CACHE = 'exposa-v24'
const SHELL = ['/', '/manifest.webmanifest', '/assets/app.js?v=7', '/assets/anim.js?v=7', '/assets/dither.js?v=8', '/assets/herocards.js?v=5', '/assets/heroeye.js?v=8', '/assets/buy.js?v=5', '/assets/install.js?v=2', '/assets/qr.json', '/assets/app-192.png', '/assets/favicon-64.png']
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())) })
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/studio') || u.pathname.startsWith('/x/')) return
  if (e.request.mode === 'navigate') { // network first: always the newest page, the cached one when offline
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put('/', c)); return r }).catch(() => caches.match('/')))
    return
  }
  e.respondWith(caches.match(e.request).then((hit) => { const net = fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)) } return r }); return hit || net }))
})
