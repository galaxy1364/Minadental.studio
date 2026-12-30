// Node 22.18+ or node --import tsx --test. WebCrypto is real.
// Only the asynchronous IndexedDB calls used by the backup store are simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/utils/clinicIndexedDb.ts';
import { makeClinicCacheScope } from '../src/lib/clinicCacheScope.mjs';

const records = new Map();
function transaction(store) {
  const keyOf = key => JSON.stringify([store, key]);
  const put = (value, key) => records.set(keyOf(key), structuredClone(value));
  const tx = {
    objectStore: () => ({
      add: put, put,
      get(key) {
        const request = { result: structuredClone(records.get(keyOf(key))) };
        queueMicrotask(() => request.onsuccess());
        return request;
      }
    })
  };
  setImmediate(() => tx.oncomplete?.());
  return tx;
}
globalThis.indexedDB = {
  open() {
    const request = { result: { transaction } };
    queueMicrotask(() => request.onsuccess());
    return request;
  }
};
const scope = uid => makeClinicCacheScope(uid, {
  id: uid, role: 'secretary', active: true, permissions: []
});
function login(uid) {
  db.clearClinicCacheScope();
  db.setOutboxActiveOwnerUid(uid);
  db.activateClinicCacheScope(uid, scope(uid));
}
const original = [{ id: 'original' }];
const stale = [{ id: 'stale' }];
test.beforeEach(async () => {
  login('A');
  assert.equal(await db.idbWriteBackups(original), true);
});
test('round trip and isolation across users', async () => {
  login('B');
  assert.equal(await db.idbReadBackups('A'), null);
  assert.equal(await db.idbWriteBackups(stale, 'A'), false);
  login('A');
  assert.deepEqual(await db.idbReadBackups(), original);
});
test('lock blocks writes and reads', async () => {
  db.clearClinicCacheScope(scope('A'));
  assert.equal(await db.idbWriteBackups(stale), false);
  assert.equal(await db.idbReadBackups(), null);
});
test('late cleanup of A preserves B', async () => {
  login('B');
  db.clearClinicCacheScope(scope('A'));
  assert.equal(await db.idbWriteBackups(original), true);
  assert.deepEqual(await db.idbReadBackups(), original);
});
test('old write cannot replace backups after A signs in again', async () => {
  const pending = db.idbWriteBackups(stale, 'A');
  login('A');
  const result = await pending;
  assert.deepEqual(await db.idbReadBackups(), original);
  assert.equal(result, false);
});
test('old read cannot return data after A to B to A', async () => {
  const pending = db.idbReadBackups('A');
  login('B');
  login('A');
  assert.equal(await pending, null);
});
test('write interrupted by logout fails', async () => {
  const pending = db.idbWriteBackups(stale);
  db.clearClinicCacheScope();
  assert.equal(await pending, false);
});
test('expired lease blocks backup access without waiting for a UI tick', async t => {
  const future = Date.now() + 16 * 60_000;
  t.mock.method(Date, 'now', () => future);
  assert.equal(await db.idbReadBackups(), null);
  assert.equal(await db.idbWriteBackups(stale, 'A'), false);
});
test('a device-only session also invalidates work on logout and relogin', async () => {
  db.clearClinicCacheScope();
  db.setDeviceCacheActor('A');
  const pending = db.idbWriteBackups(stale);
  db.setDeviceCacheActor(null);
  db.setDeviceCacheActor('A');
  assert.equal(await pending, false);
  assert.deepEqual(await db.idbReadBackups(), original);
});
test('renewing the same lease retains valid pending work', async () => {
  const pending = db.idbWriteBackups([{ id: 'fresh' }]);
  assert.equal(db.renewClinicCacheScope('A', scope('A')), true);
  assert.equal(await pending, true);
  assert.deepEqual(await db.idbReadBackups(), [{ id: 'fresh' }]);
});
