// The service worker: a small script the browser keeps running for our site.
// It opens the app without internet, and shows wicket alerts when it is closed.

const FILES = __FILES__; // the build fills this in, see vite.config.js
const CACHE = 'gamepulse-__VERSION__';
const SLOW_NETWORK_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(saveFiles().then(() => self.skipWaiting()));
});

async function saveFiles() {
  const cache = await caches.open(CACHE);
  // "reload" skips the browser's own cache, so we never save an old file.
  await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(removeOldCaches().then(() => self.clients.claim()));
});

async function removeOldCaches() {
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith('gamepulse-') && name !== CACHE);
  await Promise.all(old.map((name) => caches.delete(name)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // The API is on another address. Never store its answers here.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else event.respondWith(getSaved(request).then((saved) => saved ?? fetch(request)));
});

// Match by address only. Servers add a "Vary" header that would hide our copy.
const getSaved = (request) => caches.match(request, { ignoreVary: true });

// The newest page if the network is good, otherwise the saved one.
async function openPage(request) {
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(SLOW_NETWORK_MS) });
    if (response.ok) return response;
  } catch {
    // No internet, or too slow.
  }
  return (await getSaved('/')) ?? Response.error();
}

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      tag: 'wicket', // a new wicket replaces the last one, so they never pile up
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp());
});

async function openApp() {
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return open ? open.focus() : self.clients.openWindow('/');
}
