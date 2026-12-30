// CacheStorage also contains disaster recovery archives. Never clear by default.
export function isReplaceableAppCache(name) {
  return typeof name === 'string' && (
    name.startsWith('workbox-precache-') ||
    ['manifest-runtime-cache', 'google-fonts-cache', 'gstatic-fonts-cache'].includes(name)
  );
}
