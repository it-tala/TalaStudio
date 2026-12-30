// Lets the QC app start without internet: the page comes from the network when there is one, its files (named by their content) from the tablet.
const KEEP = 'tala-qc-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const page = e.request.mode === 'navigate' && u.origin === location.origin && u.pathname.startsWith('/qc');
  const file = (u.origin === location.origin && /^\/(_astro|logo-mark|favicon|qc\/)/.test(u.pathname)) || /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (page) e.respondWith(fetch(e.request).then(async (r) => { if (r.ok) (await caches.open(KEEP)).put('/qc/', r.clone()); return r; }).catch(async () => (await caches.match('/qc/', { ignoreVary: true })) ?? Response.error()));
  else if (file) e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit ?? fetch(e.request).then(async (r) => { if (r.ok || r.type === 'opaque') (await caches.open(KEEP)).put(e.request, r.clone()); return r; })));
});
// the first visit loads its files before this worker is there: the page sends their addresses
self.addEventListener('message', (e) => { if (Array.isArray(e.data)) e.waitUntil(caches.open(KEEP).then((c) => Promise.all(e.data.map((u) => c.match(u, { ignoreVary: true }).then((hit) => hit ?? c.add(u).catch(() => {})))))); });
