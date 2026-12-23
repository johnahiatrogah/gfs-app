/**
 * GFS service worker: makes the dashboard work offline (ADR-0007).
 *
 * Strategy: NETWORK FIRST, CACHE AS BACKUP, for everything we cache.
 *   - Online, every request goes to the server as usual, and a copy of the answer is kept.
 *     So nobody ever sees stale data while they have a connection, and Q1 timing is unchanged.
 *   - Offline, the kept copy is returned instead, marked with the time it was saved, so the page can
 *     say "You're offline. Showing data saved at 10:42."
 *
 * Not cached: sign-in, account administration, photos (large, and private), and anything that is not
 * a GET. Writes therefore fail offline with a clear message instead of being queued (see ADR-0007).
 *
 * On sign-out the page asks this worker to delete the saved case data, so the next person at a shared
 * computer at a ranger post cannot read it. Public news is kept, so the homepage still works offline.
 */
const SHELL_CACHE = 'gfs-shell-v1'; // the app itself: HTML, CSS, JavaScript, logo
const PUBLIC_CACHE = 'gfs-public-v1'; // public answers anyone may see: homepage news, ranger posts
const DATA_CACHE = 'gfs-data-v1';   // signed-in answers: reports, cases, sectors, rangers (cleared on sign-out)

const PUBLIC_API = [/^\/api\/v1\/news(\?|$)/, /^\/api\/v1\/posts$/];
// Signed-in reads that are useful offline. Everything else under /api/ goes straight to the network.
const CACHEABLE_API = [
  /^\/api\/v1\/sectors$/,
  /^\/api\/v1\/rangers$/,
  /^\/api\/v1\/incidents(\?|$)/,
  /^\/api\/v1\/incidents\/[^/]+$/,
  /^\/api\/v1\/incidents\/[^/]+\/possible-duplicates$/,
  /^\/api\/v1\/me\/(reports|assignments)(\?|$)/,
];

self.addEventListener('install', (event) => {
  // Save the page itself straight away, so the very next visit works offline.
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.add('./')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, PUBLIC_CACHE, DATA_CACHE];
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('gfs-') && !keep.includes(n)).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data === 'clear-data') {
    clearing = caches.delete(DATA_CACHE);
    event.waitUntil(clearing);
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // writes always go to the server
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    const path = url.pathname + url.search;
    if (PUBLIC_API.some((re) => re.test(path))) event.respondWith(networkFirst(request, PUBLIC_CACHE));
    else if (CACHEABLE_API.some((re) => re.test(path))) {
      event.respondWith(networkFirst(request, DATA_CACHE));
    }
    return;
  }
  // The app shell. Page navigations (#/... are all the same page) fall back to the saved index page.
  event.respondWith(networkFirst(request, SHELL_CACHE, request.mode === 'navigate' ? './' : null));
});

// The last "forget saved data" request. Saving waits for it, so an answer that arrives right after
// sign-in is not written into the cache that is being deleted (it would be lost).
let clearing = Promise.resolve();

async function save(cacheName, request, copy) {
  await clearing.catch(() => {});
  await (await caches.open(cacheName)).put(request, copy);
}

async function networkFirst(request, cacheName, fallbackKey = null) {
  try {
    const response = await fetch(request);
    if (response.ok) save(cacheName, request, await stamped(response.clone())).catch(() => {});
    return response;
  } catch {
    const cache = await caches.open(cacheName);
    const saved = (await cache.match(request)) || (fallbackKey && (await cache.match(fallbackKey)));
    if (saved) return saved;
    return new Response(JSON.stringify({ code: 'OFFLINE', message: 'You are offline and this page has not been saved on this device yet.' }),
      { status: 503, headers: { 'Content-Type': 'application/json', 'X-GFS-Offline': 'none' } });
  }
}

// Keeps the answer and adds the time it was saved. The header is only seen when the copy is served offline.
async function stamped(response) {
  const headers = new Headers(response.headers);
  headers.set('X-GFS-Offline', new Date().toISOString());
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers });
}
