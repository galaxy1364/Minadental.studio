import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeOutboxItems, type OutboxMutation } from '../src/utils/clinicIndexedDb.ts';

test('MD-OUTBOX-01: classifies pending, blocked, and unassigned outbox entries accurately', () => {
  const items: OutboxMutation[] = [
    { id: '1', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 1 },
    { id: '2', method: 'UPSERT', entityType: 'appointment', payload: {}, createdAt: 2, ownerUid: 'st-admin' },
    { id: '3', method: 'DELETE', entityType: 'patient', payload: {}, createdAt: 3, blockedReason: 'delete_locked', blockedAt: 10 },
    { id: '4', method: 'UPSERT', entityType: 'financial', payload: {}, createdAt: 4, blockedReason: 'forbidden', blockedAt: 20 },
    { id: '5', method: 'UPSERT', entityType: 'treatment', payload: {}, createdAt: 5, ownerUid: null },
    { id: '6', method: 'UPSERT', entityType: 'implant', payload: {}, createdAt: 6, ownerUid: null, blockedReason: 'invalid', blockedAt: 30 },
  ];

  const result = summarizeOutboxItems(items);
  assert.deepEqual(result, { pending: 2, blocked: 3, unassigned: 1 });
});

test('MD-OUTBOX-02: returns zero counts for empty outbox queue', () => {
  assert.deepEqual(summarizeOutboxItems([]), { pending: 0, blocked: 0, unassigned: 0 });
});
