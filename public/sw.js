// Service worker for the installed phone app. It keeps a copy of the app and of the last data it loaded,
// so the app opens without a connection and shows when that data was saved.
// Everything is fetched live; the saved copy is used only when the computer can't be reached,
// so app updates show at once and the app still opens offline.
const SHELL = 'uwu-shell-v2';
const DATA = 'uwu-data-v1';
const SHELL_FILES = [
  '/', '/styles.css', '/manifest.webmanifest', '/icon.png', '/icon-192.png',
  '/vendor/leaflet.min.css', '/vendor/leaflet.min.js', '/vendor/chart.umd.min.js', '/vendor/marked.min.js', '/vendor/purify.min.js',
  ...['common', 'news', 'overview', 'briefing', 'mapstyle', 'front', 'alerts', 'losses', 'humanitarian', 'justice', 'router', 'pwa'].map(n => `/js/${n}.js`),
];
// Data worth keeping for offline use (not settings, sign-in or anything that changes state).
const KEEP = new Set(['/api/news', '/api/front', '/api/losses', '/api/humanitarian', '/api/estimates', '/api/briefing', '/api/alerts', '/api/client']);
const API_TIMEOUT = 15e3, SHELL_TIMEOUT = 5e3;

self.addEventListener('install', e => {
  // If the phone isn't signed in yet the files answer 401; install anyway and cache as pages load.
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(SHELL_FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // map tiles, POSTs: straight to the network
  if (url.pathname.startsWith('/api/')) {
    if (KEEP.has(url.pathname) && !url.searchParams.has('force')) e.respondWith(networkFirst(req));
    return;
  }
  if (url.pathname === '/login.html' || url.pathname === '/sw.js') return;
  e.respondWith(networkFirst(req, SHELL, SHELL_TIMEOUT, req.mode === 'navigate' ? '/' : req));
});

// Signed-out answers (401, the sign-in page) are passed on but never saved.
async function networkFirst(req, cacheName = DATA, timeout = API_TIMEOUT, key = req) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req, { signal: AbortSignal.timeout(timeout) });
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key, { ignoreSearch: cacheName === SHELL });
    if (!hit) throw err;
    if (cacheName === SHELL) return hit;
    // Mark the saved copy so the page can say it is offline.
    const headers = new Headers(hit.headers);
    headers.set('X-UWU-Offline', '1');
    return new Response(await hit.blob(), { status: 200, headers });
  }
}

// Tapping a notification opens its story, or the app.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = e.notification.data?.link;
  e.waitUntil(link ? self.clients.openWindow(link) : self.clients.matchAll({ type: 'window' }).then(list =>
    list[0] ? list[0].focus() : self.clients.openWindow('/#alerts')));
});
