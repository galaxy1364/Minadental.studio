// Clean pass-through Service Worker for PWA installability & real native OS/Phone Notifications.
// Never intercepts or caches navigation/auth requests so Preview, Dev, and Cloud Run work reliably.

try {
  importScripts('./sw-notifications.js');
} catch {
  // sw-notifications.js optional fallback
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Pass-through: browser handles all network requests natively with full cookies and redirects.
});
