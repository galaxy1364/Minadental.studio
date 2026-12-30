import test from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/utils/clinicIndexedDb.ts';

const a = 'minadental_cache_v4:fixture-a';
const b = 'minadental_cache_v4:fixture-b';

test('lock releases the matching outbox owner before switching without a reader', () => {
  db.activateClinicCacheScope('a', a);
  db.clearClinicCacheScope(a);
  assert.equal(db.getOutboxActiveOwnerUid(), null);
  db.activateClinicCacheScope('b', b);
  assert.equal(db.getClinicCacheScope(), b);
  db.clearClinicCacheScope(a);
  assert.equal(db.getOutboxActiveOwnerUid(), 'b');
  db.clearClinicCacheScope(b);
});

test('a late lock preserves a newer outbox owner', () => {
  db.setOutboxActiveOwnerUid(null);
  db.activateClinicCacheScope('a', a);
  db.setOutboxActiveOwnerUid('b');
  db.clearClinicCacheScope(a);
  assert.equal(db.getOutboxActiveOwnerUid(), 'b');
  db.setOutboxActiveOwnerUid(null);
});

test('a registered actor still prevents a mismatched activation', () => {
  db.registerClinicActorReader(() => 'a');
  try {
    assert.throws(() => db.activateClinicCacheScope('b', b), /CACHE_SCOPE_DENIED/);
  } finally {
    db.registerClinicActorReader(null);
  }
});
