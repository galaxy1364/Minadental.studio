import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOutboxRetryDecision,
  computeOutboxGeneration,
  partitionFlushableOutboxItems,
  summarizeOutboxItems,
  MAX_OUTBOX_RETRIES,
  type OutboxMutation,
} from '../src/utils/clinicIndexedDb.ts';
import {
  mergePrescriptionHistories,
  mergeRecordColorTags,
  mergeSentReminderIds,
  mergeImplantAdjunctOverrides,
} from '../src/utils/clinicSyncHelpers.ts';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const SEED = Number.parseInt(process.env.TEST_SEED || '14050101', 10) || 14050101;

test('M18-20K: 20,000 unique deterministic sync/outbox retry, generation, partition, and CRDT-like merge combinations', () => {
  const TARGET = 20_000;
  const rng = createRng(SEED ^ 0x1818);
  const seen = new Set<string>();
  const methods: OutboxMutation['method'][] = [
    'UPSERT',
    'DELETE',
    'CATALOGS',
    'INVENTORY_OPS',
    'EXTENDED_OPS',
    'ATTACHMENT_CREATE',
    'CONSENT_CREATE',
  ];
  const statuses: Array<number | undefined> = [
    undefined,
    400,
    401,
    404,
    405,
    408,
    413,
    415,
    422,
    429,
    500,
    502,
    503,
    504,
  ];
  const blockedOptions: Array<OutboxMutation['blockedReason']> = [
    undefined,
    'forbidden',
    'delete_locked',
    'invalid',
  ];
  const ownerOptions: Array<string | null | undefined> = ['uid-a', 'uid-b', null, undefined];
  const nowMs = 1798450000000;
  let count = 0;

  for (let seq = 0; count < TARGET; seq += 1) {
    const method = methods[seq % methods.length];
    const status = statuses[Math.floor(seq / methods.length) % statuses.length];
    const attempts = Math.floor(rng() * (MAX_OUTBOX_RETRIES + 2));
    const blockedReason = seq % 5 === 0 ? blockedOptions[1 + (seq % 3)] : undefined;
    const ownerUid = ownerOptions[seq % ownerOptions.length];
    const createdAt = nowMs - (seq % 1000) * 1000;
    const nextRetryAt = seq % 6 === 0 ? nowMs + 15_000 : seq % 6 === 1 ? nowMs - 5_000 : undefined;

    const sig = `${seq}|${method}|${status ?? 'undef'}|${attempts}|${blockedReason ?? 'none'}|${ownerUid ?? 'null'}|${nextRetryAt ?? 'none'}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const item: OutboxMutation = {
      id: `ob-${seq}`,
      idempotencyKey: `idem-${seq}`,
      method,
      entityType: 'appointment',
      entityId: `ent-${seq % 500}`,
      payload: { seq },
      createdAt,
      ownerUid,
      blockedReason,
      attempts,
      nextRetryAt,
    };

    // 1. Retry classification invariants
    const dec = computeOutboxRetryDecision(
      item,
      { status, message: status === undefined ? 'Failed to fetch' : `HTTP ${status}` },
      nowMs
    );
    if (status === undefined || status === 401) {
      assert.equal(dec.action, 'halt_queue');
      assert.equal(dec.nextAttempts, attempts, 'Queue-halting errors must NOT burn retry attempts');
    } else if ([400, 404, 405, 413, 415, 422].includes(status)) {
      assert.equal(dec.action, 'block_invalid', 'Permanent 4xx must quarantine single item immediately');
    } else if (attempts + 1 >= MAX_OUTBOX_RETRIES) {
      assert.equal(dec.action, 'block_invalid', 'Exhausted retries must quarantine item');
    } else {
      assert.equal(dec.action, 'schedule_retry');
      assert.ok(dec.delayMs !== undefined && dec.delayMs >= 1500);
      assert.ok(dec.nextRetryAt !== undefined && dec.nextRetryAt > nowMs);
      // Determinism: identical call returns identical jitter & retryAt
      const dec2 = computeOutboxRetryDecision(
        item,
        { status, message: `HTTP ${status}` },
        nowMs
      );
      assert.equal(dec2.nextRetryAt, dec.nextRetryAt);
    }

    // 2. Partition + ordering + summary conservation invariants
    const partner: OutboxMutation = {
      id: `ob-p-${seq}`,
      method: method === 'DELETE' ? 'UPSERT' : 'DELETE',
      payload: {},
      createdAt: createdAt - 100,
      ownerUid: 'uid-a',
    };
    const batch = [item, partner];
    const part = partitionFlushableOutboxItems(batch, nowMs);
    const totalOut =
      part.flushable.length +
      part.skippedBlocked.length +
      part.skippedUnassigned.length +
      part.skippedBackoff.length;
    assert.equal(totalOut, batch.length, 'Partition must neither drop nor duplicate any mutation');

    const sum = summarizeOutboxItems(batch);
    assert.equal(sum.blocked, part.skippedBlocked.length);
    assert.equal(sum.unassigned, part.skippedUnassigned.length);
    assert.equal(sum.pending, part.flushable.length + part.skippedBackoff.length);

    // Non-DELETE MUST precede DELETE inside flushable list
    let seenDelete = false;
    for (const f of part.flushable) {
      if (f.method === 'DELETE') seenDelete = true;
      else assert.equal(seenDelete, false, 'Non-DELETE mutation must always flush before DELETE');
    }

    // 3. Generation token sensitivity & order-independence
    const genA = computeOutboxGeneration([item, partner]);
    const genB = computeOutboxGeneration([partner, item]);
    const genMutated = computeOutboxGeneration([{ ...item, attempts: attempts + 1 }, partner]);
    assert.equal(genA, genB, 'Outbox generation hash must be order-independent');
    assert.notEqual(genA, genMutated, 'Mutating attempts must change generation token');

    // 4. Multi-device sync merge invariants (every 20th combination)
    if (seq % 20 === 0) {
      const todayKey = '1405-10-08';
      const mergedSent = mergeSentReminderIds(
        todayKey,
        { dateKey: todayKey, ids: [`r-${seq}`, 'shared-1'] },
        { dateKey: seq % 40 === 0 ? '1405-10-07' : todayKey, ids: ['shared-1', `l-${seq}`] }
      );
      assert.equal(mergedSent.dateKey, todayKey);
      assert.ok(mergedSent.ids.includes(`r-${seq}`));
      assert.equal(
        mergedSent.ids.filter((x) => x === 'shared-1').length,
        1,
        'Sent reminders must deduplicate IDs'
      );
      if (seq % 40 === 0) {
        assert.equal(mergedSent.ids.includes(`l-${seq}`), false, 'Stale day IDs must reset cleanly');
      } else {
        assert.ok(mergedSent.ids.includes(`l-${seq}`));
      }

      const tags = mergeRecordColorTags(
        { rec1: 'blue', rec2: 'red' },
        { rec2: 'none', rec3: 'green' }
      );
      assert.equal(tags.rec1, 'blue');
      assert.equal(tags.rec2, undefined, 'Local none must clear cloud color tag');
      assert.equal(tags.rec3, 'green');

      const ovr = mergeImplantAdjunctOverrides(
        { a: { defaultPatientFee: 1000, defaultLabCost: 500 } },
        { a: { defaultPatientFee: 2000 }, b: { defaultPatientFee: 3000 } }
      );
      assert.equal(ovr.a?.defaultPatientFee, 2000);
      assert.equal(ovr.b?.defaultPatientFee, 3000);

      const rx = mergePrescriptionHistories(
        {
          [`p-${seq}`]: [
            {
              id: `rx-${seq}`,
              createdAtIso: '2026-12-28T10:00:00.000Z',
              dateKey: todayKey,
              doctorName: 'دکتر مهدی امیری',
              medicationsText: 'آموکسی‌سیلین ۵۰۰',
              notes: '',
            } as any,
          ],
        },
        {
          [`p-${seq}`]: [
            {
              id: `rx-${seq}`,
              createdAtIso: '2026-12-28T09:00:00.000Z',
              dateKey: todayKey,
              doctorName: 'دکتر مهدی امیری',
              medicationsText: 'آموکسی‌سیلین ۵۰۰',
              notes: 'cloud',
            } as any,
            {
              id: `rx-old-${seq}`,
              createdAtIso: '2026-12-27T09:00:00.000Z',
              dateKey: '1405-10-07',
              doctorName: 'دکتر مهدی امیری',
              medicationsText: 'ایبوپروفن ۴۰۰',
              notes: '',
            } as any,
          ],
        }
      );
      assert.equal(rx[`p-${seq}`].length, 2, 'Rx history must deduplicate by ID across devices');
      assert.equal(rx[`p-${seq}`][0].id, `rx-${seq}`, 'Newest-first sorting preserved');
    }

    count += 1;
  }
  assert.equal(seen.size, TARGET);
});
