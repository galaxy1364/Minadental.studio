// Clean pass-through Service Worker for PWA installability.
// Never intercepts or caches navigation/auth requests so AI Studio Preview and Cloud Run redirects always work reliably.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', () => {
  // Pass-through: do not call event.respondWith() so the browser handles all requests natively with full cookies and redirects.
});
