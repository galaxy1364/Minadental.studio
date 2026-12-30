import assert from 'node:assert/strict';
import { isReplaceableAppCache } from '../src/lib/appCachePolicy.mjs';
for (const name of ['minadental-daily-encrypted-v1','minadental-daily-encrypted-v2','custom-backups','other']) {
  assert.equal(isReplaceableAppCache(name),false);
}
for (const name of ['workbox-precache-v2-https://test.invalid/', 'manifest-runtime-cache','google-fonts-cache','gstatic-fonts-cache']) {
  assert.equal(isReplaceableAppCache(name),true);
}
console.log('Cache policy passed');
