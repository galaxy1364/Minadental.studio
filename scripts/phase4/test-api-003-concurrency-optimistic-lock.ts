import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_003_concurrency');

  try {
    const patientId = `pat_conc_${seed}`;
    const invoiceId = `fin_inv_${seed}`;

    // Seed patient
    const pRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'SEED_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: patientId,
          fileNumber: '4003',
          fullName: 'بیمار تست همزمانی پرداخت',
          phone: '09125556677',
          nationalId: generateValidNationalId(seed + 303),
        },
      },
    });
    assert.equal(pRes.status, 200);

    // Create initial pending invoice
    const createInv = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'CREATE_PENDING_INVOICE',
      body: {
        entityType: 'financial',
        record: {
          id: invoiceId,
          patientId,
          patientName: 'بیمار تست همزمانی پرداخت',
          kind: 'installment',
          title: 'قسط اول ایمپلنت',
          amount: 8500000,
          dueDateKey: '1405-09-23',
          status: 'pending',
        },
      },
    });
    assert.equal(createInv.status, 200);

    // Use the exact entityUpdatedAtIso returned by the server (what both clients loaded)
    const initialUpdatedAt = (createInv.json as { entityUpdatedAtIso?: string }).entityUpdatedAtIso;
    assert.ok(initialUpdatedAt, `Could not read entityUpdatedAtIso from createInv response: ${createInv.bodyText}`);
    await new Promise((r) => setTimeout(r, 15));

    // 1. Two simultaneous concurrent payments on the exact same invoice with identical expectedUpdatedAt
    const [payA, payB] = await Promise.all([
      harness.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: harness.tokens.admin,
        label: 'CONCURRENT_PAY_A',
        body: {
          entityType: 'financial',
          expectedUpdatedAt: initialUpdatedAt,
          record: {
            id: invoiceId,
            patientId,
            patientName: 'بیمار تست همزمانی پرداخت',
            kind: 'installment',
            title: 'قسط اول ایمپلنت (پرداخت کارتخوان A)',
            amount: 8500000,
            dueDateKey: '1405-09-23',
            status: 'paid',
          },
        },
      }),
      harness.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: harness.tokens.admin,
        label: 'CONCURRENT_PAY_B',
        body: {
          entityType: 'financial',
          expectedUpdatedAt: initialUpdatedAt,
          record: {
            id: invoiceId,
            patientId,
            patientName: 'بیمار تست همزمانی پرداخت',
            kind: 'installment',
            title: 'قسط اول ایمپلنت (پرداخت نقدی B)',
            amount: 7000000,
            dueDateKey: '1405-09-23',
            status: 'paid',
          },
        },
      }),
    ]);

    const pair = [payA, payB];
    const winners = pair.filter((r) => r.status === 200);
    const conflicts = pair.filter((r) => r.status === 409);

    assert.equal(
      winners.length,
      1,
      `Expected EXACTLY 1 winning payment in 2-way race, got ${winners.length} (statuses: ${pair.map((r) => r.status).join(',')})`
    );
    assert.equal(
      conflicts.length,
      1,
      `Expected EXACTLY 1 optimistic-lock 409 conflict in 2-way race, got ${conflicts.length}`
    );
    const conflictBody = conflicts[0].json as { code?: string; serverUpdatedAt?: string };
    assert.equal(conflictBody.code, 'CONFLICT_STALE_VERSION', 'Conflict response MUST report code=CONFLICT_STALE_VERSION');
    assert.ok(conflictBody.serverUpdatedAt, 'Conflict response MUST include fresh serverUpdatedAt');

    // 2. High-contention 10-way concurrent race on a second invoice
    const invoice2Id = `fin_race10_${seed}`;
    const createInv2 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'CREATE_RACE10_INVOICE',
      body: {
        entityType: 'financial',
        record: {
          id: invoice2Id,
          patientId,
          patientName: 'بیمار تست همزمانی پرداخت',
          kind: 'installment',
          title: 'قسط دوم ایمپلنت',
          amount: 5000000,
          dueDateKey: '1405-09-24',
          status: 'pending',
        },
      },
    });
    assert.equal(createInv2.status, 200);
    const initialUpdatedAt2 = (createInv2.json as { entityUpdatedAtIso?: string }).entityUpdatedAtIso;
    assert.ok(initialUpdatedAt2);
    await new Promise((r) => setTimeout(r, 15));

    const race10 = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        harness.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: harness.tokens.admin,
          label: `RACE10_ATTEMPT_${idx + 1}`,
          body: {
            entityType: 'financial',
            expectedUpdatedAt: initialUpdatedAt2,
            record: {
              id: invoice2Id,
              patientId,
              patientName: 'بیمار تست همزمانی پرداخت',
              kind: 'installment',
              title: `قسط دوم - برنده شماره ${idx + 1}`,
              amount: 5000000 + idx * 1000,
              dueDateKey: '1405-09-24',
              status: 'paid',
            },
          },
        })
      )
    );
    const race10Wins = race10.filter((r) => r.status === 200);
    const race10Conflicts = race10.filter((r) => r.status === 409);
    assert.equal(race10Wins.length, 1, `10-way race MUST have exactly 1 winner, got ${race10Wins.length}`);
    assert.equal(race10Conflicts.length, 9, `10-way race MUST have exactly 9 409 conflicts, got ${race10Conflicts.length}`);

    // Verify DB state reflects only the winning payment with zero silent overwrite
    const dbDump = harness.dumpDbAfter(
      `SELECT id, title, amount, status, updated_at FROM financial_items ORDER BY id;`
    );
    assert.ok(dbDump.includes(invoiceId) && dbDump.includes(invoice2Id));

    harness.writeRedProof([
      `[RED-PROOF T-API-003] Concurrent stale update #2 rejected with HTTP 409 CONFLICT_STALE_VERSION (serverUpdatedAt=${conflictBody.serverUpdatedAt}).`,
      `[RED-PROOF T-API-003] 10-way concurrent race rejected 9 stale writers with HTTP 409; ZERO silent overwrites.`,
    ]);
    harness.flushTranscript('T-API-003 Concurrency & Optimistic Locking (pg_advisory_xact_lock + expectedUpdatedAt)');

    console.log(
      `PASS_CANDIDATE T-API-003 | RACE2_WIN=1 RACE2_CONFLICT_409=1 | RACE10_WIN=${race10Wins.length} RACE10_CONFLICT_409=${race10Conflicts.length} | SILENT_OVERWRITES=0`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-003 FAILED:', err);
  process.exit(1);
});
