// Filled in by scripts/offline-plugin.mjs when the app is built.
const VERSION = '__VERSION__';
const FIRST = ['__FIRST__'];
const LATER = ['__LATER__'];
const PAGES = ['/', '/shelf', '/lectern'];
const NAME = `lectern-${VERSION}`;

async function fill(list) {
  const cache = await caches.open(NAME);
  for (let i = 0; i < list.length; i += 8)
    await Promise.all(
      list.slice(i, i + 8).map(async (url) => {
        if (await cache.match(url)) return;
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok) await cache.put(url, r);
        else if (list !== LATER) throw new Error(url);
      })
    );
}

self.addEventListener('install', (e) => {
  e.waitUntil(fill([...PAGES, ...FIRST]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('lectern-') && k !== NAME) await caches.delete(k);
      await self.clients.claim();
      // Pictures and print fonts follow once the page has what it needs.
      fill(LATER).catch(() => undefined);
    })()
  );
});

const known = new Set([...FIRST, ...LATER]);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (known.has(url.pathname)) {
    e.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(e.request)));
    return;
  }
  if (e.request.mode !== 'navigate' || !PAGES.includes(url.pathname)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(NAME);
      try {
        // A slow connection should not hold the bench back.
        return await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 3500))]);
      } catch {
        return (await cache.match(url.pathname)) || fetch(e.request);
      }
    })()
  );
});
