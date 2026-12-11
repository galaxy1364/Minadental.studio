import test from 'node:test';
import assert from 'node:assert/strict';
import { outboxStorageKey, prepareOutboxRecord, outboxStatus, replayableOutbox, matchesOutboxRevision } from '../src/lib/offlineOutboxPolicy.mjs';
const item = { id: 'treatment:t1', method: 'UPSERT', entityType: 'treatment', payload: { id: 't1', doctorId: 'd1', title: 'Clinical', paidAmount: 100 }, createdAt: 1 };
const first = prepareOutboxRecord(item, 'owner-a', 'rev-1');
test('same logical record has separate storage keys per account', () => {
  assert.notEqual(first.id, outboxStorageKey('owner-b', item.id, 'rev-2'));
  assert.equal(first.id, outboxStorageKey('owner-a', item.id, 'rev-2'));
});
test('only active account records are replayed; legacy and unassigned are retained outside replay', () => {
  const other = prepareOutboxRecord(item, 'owner-b', 'rev-2');
  const anonymous = prepareOutboxRecord(item, null, 'rev-3');
  const legacy = { ...item };
  const rows = [first, other, anonymous, legacy];
  assert.deepEqual(replayableOutbox(rows, 'owner-a').map(r => r.revision), ['rev-1']);
  assert.deepEqual(replayableOutbox(rows, null), []);
  assert.deepEqual(outboxStatus(rows, 'owner-a'), { pending: 1, blocked: 0, unassigned: 2 });
});
test('a later partial treatment update retains the unsynced original record', () => {
  const next = prepareOutboxRecord({ ...item, payload: { id: 't1', paidAmount: 150 } }, 'owner-a', 'rev-2', first);
  assert.deepEqual(next.payload, { ...item.payload, paidAmount: 150 });
  assert.equal(next.revision, 'rev-2');
});
test('catalog patches merge only defined values', () => {
  const old = prepareOutboxRecord({ ...item, id: 'catalogs:main', method: 'CATALOGS', payload: { clinicName: 'Clinic', services: [] } }, 'owner-a', 'rev-1');
  const next = prepareOutboxRecord({ ...item, id: 'catalogs:main', method: 'CATALOGS', payload: { clinicName: undefined, reminderPrefs: { autoBackupDaily: false } } }, 'owner-a', 'rev-2', old);
  assert.deepEqual(next.payload, { clinicName: 'Clinic', services: [], reminderPrefs: { autoBackupDaily: false } });
});
test('acknowledging a prior revision cannot remove a newer unsynced edit', () => {
  const queued = replayableOutbox([first], 'owner-a')[0];
  const next = prepareOutboxRecord(item, 'owner-a', 'rev-2', first);
  assert.equal(matchesOutboxRevision(first, queued), true);
  assert.equal(matchesOutboxRevision(next, queued), false);
  assert.equal(matchesOutboxRevision(prepareOutboxRecord(item, 'owner-b', 'rev-1'), queued), false);
});
test('permission-blocked records are retained but are not automatically replayed', () => {
  const blocked = { ...first, blockedReason: 'forbidden' };
  assert.deepEqual(replayableOutbox([blocked], 'owner-a'), []);
  assert.deepEqual(outboxStatus([blocked], 'owner-a'), { pending: 0, blocked: 1, unassigned: 0 });
  assert.equal(prepareOutboxRecord(item, 'owner-a', 'rev-2', blocked).blockedReason, undefined);
});
test('anonymous edits cannot overwrite each other or be adopted by a later login', () => {
  const a = prepareOutboxRecord(item, null, 'anon-a');
  const b = prepareOutboxRecord(item, null, 'anon-b', a);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(replayableOutbox([a,b], 'owner-a'), []);
});
test('malformed owner metadata cannot authorize legacy replay', () => {
  const forged = { ...item, ownerUid: 'owner-a', logicalId: item.id, revision: 'rev-x' };
  assert.deepEqual(replayableOutbox([forged], 'owner-a'), []);
  assert.equal(outboxStatus([forged], 'owner-a').unassigned, 1);
});
