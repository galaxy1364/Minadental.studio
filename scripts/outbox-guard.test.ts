import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeOutboxGeneration,
  computeOutboxRetryDecision,
  encryptLocalRecordAesGcm,
  partitionFlushableOutboxItems,
  summarizeOutboxItems,
  type OutboxMutation,
} from '../src/utils/clinicIndexedDb.ts';
import {
  decryptBackupPayloadFromCloud,
  encryptBackupPayloadForCloud,
  isEncryptedCloudBackupEnvelope,
} from '../src/utils/googleDriveBackup.ts';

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

test('MD-OUTBOX-03: computeOutboxGeneration detects content replacement with identical queue length', () => {
  assert.equal(computeOutboxGeneration([]), null);
  const g1 = computeOutboxGeneration([
    { id: 'mut-a', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 100, idempotencyKey: 'k1' },
  ]);
  const g2 = computeOutboxGeneration([
    { id: 'mut-b', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 100, idempotencyKey: 'k2' },
  ]);
  const g1Again = computeOutboxGeneration([
    { id: 'mut-a', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 100, idempotencyKey: 'k1' },
  ]);
  const g1Blocked = computeOutboxGeneration([
    { id: 'mut-a', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 100, idempotencyKey: 'k1', blockedReason: 'forbidden' },
  ]);
  assert.ok(g1 && g2 && g1Blocked);
  assert.equal(g1, g1Again);
  assert.notEqual(g1, g2);
  assert.notEqual(g1, g1Blocked);
});

test('MD-OUTBOX-04: partitionFlushableOutboxItems skips blocked/unassigned/backoff and orders non-DELETE before DELETE', () => {
  const now = 10_000;
  const items: OutboxMutation[] = [
    { id: 'del-1', method: 'DELETE', entityType: 'patient', entityId: 'p1', payload: {}, createdAt: 1, ownerUid: 'u1' },
    { id: 'blk-1', method: 'UPSERT', entityType: 'financial', payload: {}, createdAt: 2, ownerUid: 'u1', blockedReason: 'forbidden', blockedAt: 99 },
    { id: 'una-1', method: 'UPSERT', entityType: 'treatment', payload: {}, createdAt: 3, ownerUid: null },
    { id: 'bak-1', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 4, ownerUid: 'u1', attempts: 1, nextRetryAt: 15_000 },
    { id: 'rdy-1', method: 'UPSERT', entityType: 'patient', payload: {}, createdAt: 5, ownerUid: 'u1', attempts: 1, nextRetryAt: 9_000 },
    { id: 'ups-2', method: 'UPSERT', entityType: 'appointment', payload: {}, createdAt: 20, ownerUid: 'u1' },
    { id: 'ups-1', method: 'CATALOGS', payload: {}, createdAt: 10, ownerUid: 'u1' },
  ];
  const { flushable, skippedBlocked, skippedUnassigned, skippedBackoff } = partitionFlushableOutboxItems(items, now);
  assert.deepEqual(flushable.map((x) => x.id), ['rdy-1', 'ups-1', 'ups-2', 'del-1']);
  assert.deepEqual(skippedBlocked.map((x) => x.id), ['blk-1']);
  assert.deepEqual(skippedUnassigned.map((x) => x.id), ['una-1']);
  assert.deepEqual(skippedBackoff.map((x) => x.id), ['bak-1']);
});

test('MD-OUTBOX-05: encryptLocalRecordAesGcm refuses to mint an unsaved ephemeral key when device key is uninitialized', async () => {
  await assert.rejects(
    () => encryptLocalRecordAesGcm({ patient: 'synthetic-test' }),
    /DEVICE_KEY_NOT_INITIALIZED/
  );
});

test('MD-OUTBOX-06: computeOutboxRetryDecision separates auth/network halt, permanent 4xx quarantine, and exponential backoff', () => {
  const base: OutboxMutation = { id: 'm1', method: 'UPSERT', entityType: 'appointment', payload: {}, createdAt: 500 };

  assert.equal(computeOutboxRetryDecision(base, { status: 401, message: 'Unauthorized' }, 1000).action, 'halt_queue');
  assert.equal(computeOutboxRetryDecision(base, { message: 'Failed to fetch' }, 1000).action, 'halt_queue');
  assert.equal(computeOutboxRetryDecision(base, { status: 400, message: 'Bad payload' }, 1000).action, 'block_invalid');
  assert.equal(computeOutboxRetryDecision(base, { status: 422, message: 'Invalid field' }, 1000).action, 'block_invalid');

  const r1 = computeOutboxRetryDecision(base, { status: 503, message: 'Service unavailable' }, 1000);
  assert.equal(r1.action, 'schedule_retry');
  assert.equal(r1.nextAttempts, 1);
  assert.ok((r1.delayMs ?? 0) >= 1500 && (r1.nextRetryAt ?? 0) === 1000 + (r1.delayMs ?? 0));

  const rMax = computeOutboxRetryDecision({ ...base, attempts: 7 }, { status: 500, message: 'Internal error' }, 1000, 8);
  assert.equal(rMax.action, 'block_invalid');
  assert.equal(rMax.nextAttempts, 8);
});

test('MD-BACKUP-ENC-01: PBKDF2 + AES-256-GCM cloud backup round-trips Persian JSON and rejects wrong/short passphrases', async () => {
  const sample = JSON.stringify({ clinicName: 'کلینیک آزمایشی مینادنتال', amount: 60_000_000, note: 'چک صیادی ۱۶ رقمی' });
  await assert.rejects(() => encryptBackupPayloadForCloud(sample, 'short'), /BACKUP_PASSPHRASE_TOO_SHORT/);

  const encrypted = await encryptBackupPayloadForCloud(sample, 'MinaDental-Test-Pass#1405');
  assert.equal(isEncryptedCloudBackupEnvelope(encrypted), true);
  assert.equal(encrypted.includes('کلینیک آزمایشی'), false);

  await assert.rejects(() => decryptBackupPayloadFromCloud(encrypted, ''), /BACKUP_PASSPHRASE_REQUIRED/);
  await assert.rejects(() => decryptBackupPayloadFromCloud(encrypted, 'Wrong-Passphrase-999'));

  const decrypted = await decryptBackupPayloadFromCloud(encrypted, 'MinaDental-Test-Pass#1405');
  assert.equal(decrypted, sample);

  // Backward compatibility with legacy plaintext JSON backups
  assert.equal(isEncryptedCloudBackupEnvelope(sample), false);
  assert.equal(await decryptBackupPayloadFromCloud(sample), sample);
});
