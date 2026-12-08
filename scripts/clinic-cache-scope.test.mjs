import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClinicCacheScope, cacheScopeForActor, canMountClinic } from '../src/lib/clinicCacheScope.mjs';
const staff = { id: 's1', active: true, role: 'doctor', permissions: ['finance_view', 'treatments_write'] };
const a = makeClinicCacheScope('actor-a', staff);
test('separate actor IDs cannot share a clinical cache namespace', () => {
  assert.notEqual(a, makeClinicCacheScope('actor-b', staff));
});
test('permission changes isolate old cache data', () => {
  assert.notEqual(a, makeClinicCacheScope('actor-a', { ...staff, permissions: ['treatments_write'] }));
  assert.notEqual(a, makeClinicCacheScope('actor-a', { ...staff, role: 'assistant' }));
  assert.notEqual(a, makeClinicCacheScope('actor-a', { ...staff, id: 's2' }));
});
test('permission order and duplicate permissions do not change namespace', () => {
  assert.equal(a, makeClinicCacheScope('actor-a', { ...staff, permissions: ['treatments_write', 'finance_view', 'finance_view'] }));
});
test('missing, inactive and malformed grants fail closed', () => {
  for (const [uid, member] of [[null, staff], ['a', null], ['a', { ...staff, active: false }], ['a', { ...staff, permissions: null }], ['a', { ...staff, role: 'unknown' }]]) assert.equal(makeClinicCacheScope(uid, member), null);
});
test('logout and changed identity cannot access prior authorized scope', () => {
  const grant = { actorUid: 'actor-a', scope: a };
  assert.equal(cacheScopeForActor(grant, 'actor-b'), null);
  assert.equal(cacheScopeForActor(grant, null), null);
  assert.equal(cacheScopeForActor(grant, 'actor-a'), a);
  assert.equal(canMountClinic(grant, 'actor-a', a), true);
  assert.equal(canMountClinic(grant, 'actor-b', a), false);
  assert.equal(canMountClinic(grant, 'actor-a', null), false);
});
test('new scope never aliases unassigned legacy database names', () => {
  assert.ok(a.startsWith('minadental_cache_v4:'));
  assert.notEqual(a, 'minadental_idb_v2');
  assert.notEqual(a, 'minadental_idb_v3');
});
