// Service worker: makes the app installable and lets it open offline.
// Data itself is cached by Firestore (IndexedDB), not here.
const CACHE = 'fin-tracker-v3';
const INDEX = './index.html';
const STATIC = ['./manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

const isAsset = (url) => new URL(url, self.location.href).pathname.includes('/assets/');

/**
 * Make `res` (a fresh index.html) the offline shell — but only once every asset it references is cached.
 * If any download fails, the previous shell and its assets stay as they are, so the app keeps opening offline.
 * Then hashed assets no longer referenced by the shell are dropped.
 */
async function updateShell(cache, res) {
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => new URL(m[1], self.location.href).href);
  const missing = [];
  for (const url of assets) if (!(await cache.match(url))) missing.push(url);
  const fetched = await Promise.all(
    missing.map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url + ': ' + r.status);
      return [url, r];
    }),
  );
  for (const [url, r] of fetched) await cache.put(url, r);
  await cache.put(INDEX, res);
  const keep = new Set(assets);
  for (const req of await cache.keys()) if (isAsset(req.url) && !keep.has(req.url)) await cache.delete(req);
}

/** Fetch the current index.html and everything it references, so the very first install works offline. */
async function cacheShell(cache) {
  const res = await fetch('./', { cache: 'no-store' });
  if (!res.ok) throw new Error('index.html: ' + res.status);
  await cache.addAll(STATIC);
  await updateShell(cache, res);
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
            // Not awaited by the page; a failed update leaves the old offline shell in place.
            event.waitUntil(caches.open(CACHE).then((c) => updateShell(c, copy)).catch(() => {}));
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
          fetch(request)
            .then((res) => {
              if (res.ok) {
                const copy = res.clone();
                caches.open(CACHE).then((c) => c.put(request, copy));
              }
              return res;
            })
            .catch(offline),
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
