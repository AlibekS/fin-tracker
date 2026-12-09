// Service worker: makes the app installable and lets it open offline.
// Data itself is cached by Firestore (IndexedDB), not here.
const CACHE = 'fin-tracker-v2';
const INDEX = './index.html';
const STATIC = ['./manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

/** Fetch the current index.html and everything it references, so the very first install works offline. */
async function cacheShell(cache) {
  const res = await fetch('./', { cache: 'no-store' });
  if (!res.ok) throw new Error('index.html: ' + res.status);
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.put(INDEX, res);
  await cache.addAll([...STATIC, ...assets]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cacheShell).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const offline = () => new Response('', { status: 503, statusText: 'Offline' });

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Never touch Firebase / Google requests.
  if (url.origin !== self.location.origin) return;

  // Pages: network-first, always stored under one key (query strings ignored),
  // so the offline copy is the latest index.html with the latest asset hashes.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(INDEX, copy));
          }
          return res;
        })
        .catch(() => caches.match(INDEX, { ignoreVary: true }).then((hit) => hit || offline())),
    );
    return;
  }

  // Hashed build assets never change: cache-first.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Other files (manifest, icons): network-first with cache fallback.
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || offline())),
  );
});
