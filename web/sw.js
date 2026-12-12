/**
 * sw.js — the broadcast keeps playing when the network does not.
 *
 * The app already knows how to work offline (demo data), but it needed the
 * *files* first. This service worker stores the shell on install and every asset
 * the show actually uses as it is used, so a second visit works with no network
 * at all — the way a launcher-installed app is expected to behave.
 *
 * Three rules:
 *   1. A new build is a new cache name. Old caches are deleted on activate, so
 *      nobody has to be told to "clear the cache" to see an update.
 *   2. Weather calls (`/api/*`) are never served stale: a forecast from an hour
 *      ago is worse than an honest failure that falls back to demo data.
 *   3. Anything else is served from cache immediately and refreshed in the
 *      background, so the first screen appears instantly on a slow link.
 */

const VERSION = '1.24.0';
const CACHE = `intellistar-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'css/text.css',
  'js/app.js',
  'js/i18n.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

/** Never cached: a stale forecast is a wrong forecast. */
const UNSTABLE = /\/api\//;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // One missing file must not fail the whole install.
      await Promise.all(
        SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('intellistar-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (UNSTABLE.test(url.pathname)) return;

  // A navigation goes to the shell first, so the app opens even on a dead link.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE);
          cache.put('index.html', response.clone());
          return response;
        } catch {
          const cache = await caches.open(CACHE);
          return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => null);
      // Cache first, but never leave a broken image in place forever.
      return hit || (await network) || new Response('', { status: 504 });
    })(),
  );
});

/** Let the page ask which build is cached (useful when debugging a stale tab). */
self.addEventListener('message', (event) => {
  if (event.data === 'version') {
    event.source?.postMessage({ version: VERSION, cache: CACHE });
  }
});
