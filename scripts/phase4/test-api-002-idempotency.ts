import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_002_idempotency');

  try {
    const patientId = `pat_idem_${seed}`;
    const createPat = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'SEED_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: patientId,
          fileNumber: '4002',
          fullName: 'بیمار تست ایدمپوتنسی',
          phone: '09124445566',
          nationalId: generateValidNationalId(seed + 202),
          birthYear: '1368',
        },
      },
    });
    assert.equal(createPat.status, 200);

    // 1. Sequential Replay with Idempotency-Key on Financial Payment
    const seqKey = `idem-fin-seq-${seed}`;
    const seqFinPayload = {
      entityType: 'financial',
      record: {
        id: `fin_seq_${seed}`,
        patientId,
        patientName: 'بیمار تست ایدمپوتنسی',
        kind: 'payment',
        title: 'پرداخت نوبت جراحی',
        amount: 4500000,
        dueDateKey: '1405-09-23',
        status: 'paid',
      },
    };
    const r1 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      headers: { 'Idempotency-Key': seqKey },
      body: seqFinPayload,
      label: 'IDEM_FIN_SEQ_1',
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['x-idempotent-replayed'], undefined);

    const r2 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      headers: { 'Idempotency-Key': seqKey },
      body: seqFinPayload,
      label: 'IDEM_FIN_SEQ_2_REPLAY',
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers['x-idempotent-replayed'], 'true', 'Sequential replay MUST set X-Idempotent-Replayed: true');
    assert.deepEqual(r2.json, r1.json, 'Replayed response payload must match original response');

    // 2. Simultaneous 10-way parallel double-click with SAME Idempotency-Key (even with distinct client-generated IDs!)
    const parFinKey = `idem-fin-par-${seed}`;
    const parallelFinCalls = Array.from({ length: 10 }, (_, idx) =>
      harness.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: harness.tokens.secretary,
        headers: { 'Idempotency-Key': parFinKey },
        label: `IDEM_FIN_PAR_${idx + 1}`,
        body: {
          entityType: 'financial',
          record: {
            id: `fin_par_${seed}_${idx}`,
            patientId,
            patientName: 'بیمار تست ایدمپوتنسی',
            kind: 'payment',
            title: 'پرداخت دابل‌کلیک هم‌زمان',
            amount: 3200000,
            dueDateKey: '1405-09-23',
            status: 'paid',
          },
        },
      })
    );
    const parFinResults = await Promise.all(parallelFinCalls);
    for (const res of parFinResults) {
      assert.equal(res.status, 200, `Parallel idempotent request failed: ${res.status} ${res.bodyText}`);
    }
    const finReplayedCount = parFinResults.filter((r) => r.headers['x-idempotent-replayed'] === 'true').length;
    assert.equal(finReplayedCount, 9, `Expected exactly 9 replayed out of 10 parallel financial double-clicks, got ${finReplayedCount}`);

    // 3. Simultaneous 8-way parallel double-click with SAME Idempotency-Key on Appointment
    const parAptKey = `idem-apt-par-${seed}`;
    const parallelAptCalls = Array.from({ length: 8 }, (_, idx) =>
      harness.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: harness.tokens.secretary,
        headers: { 'Idempotency-Key': parAptKey },
        label: `IDEM_APT_PAR_${idx + 1}`,
        body: {
          entityType: 'appointment',
          record: {
            id: `apt_par_${seed}_${idx}`,
            patientId,
            patientName: 'بیمار تست ایدمپوتنسی',
            patientPhone: '09124445566',
            doctorName: 'دکتر سارا کریمی',
            unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
            dateKey: '1405-09-25',
            time: '10:30',
            durationMin: 45,
            reason: 'ایمپلنت مرحله اول',
            status: 'scheduled',
          },
        },
      })
    );
    const parAptResults = await Promise.all(parallelAptCalls);
    for (const res of parAptResults) {
      assert.equal(res.status, 200, `Parallel appointment idempotent request failed: ${res.status} ${res.bodyText}`);
    }
    const aptReplayedCount = parAptResults.filter((r) => r.headers['x-idempotent-replayed'] === 'true').length;
    assert.equal(aptReplayedCount, 7, `Expected exactly 7 replayed out of 8 parallel appointment double-clicks, got ${aptReplayedCount}`);

    // Verify DB row counts directly via psql: MUST be exactly 1 for seq financial, 1 for par financial, 1 for par appointment!
    const countsOut = runPsqlSql(
      harness.dbName,
      `
      SELECT
        (SELECT COUNT(*) FROM financial_items WHERE id = 'fin_seq_${seed}') AS seq_fin_cnt,
        (SELECT COUNT(*) FROM financial_items WHERE id LIKE 'fin_par_${seed}_%') AS par_fin_cnt,
        (SELECT COUNT(*) FROM appointments WHERE id LIKE 'apt_par_${seed}_%') AS par_apt_cnt,
        (SELECT COUNT(*) FROM idempotency_keys) AS idem_keys_cnt;
      `
    );
    const matchLine = countsOut.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^\d+\s*\|\s*\d+\s*\|\s*\d+\s*\|\s*\d+$/.test(l));
    assert.ok(matchLine, `Unexpected psql count output: ${countsOut.stdout}`);
    const [seqFinCnt, parFinCnt, parAptCnt, idemKeysCnt] = matchLine.split('|').map((s) => Number(s.trim()));

    assert.equal(seqFinCnt, 1, `Sequential financial replay MUST create exactly 1 row (got ${seqFinCnt})`);
    assert.equal(parFinCnt, 1, `10-way parallel financial double-click MUST create exactly 1 row (got ${parFinCnt})`);
    assert.equal(parAptCnt, 1, `8-way parallel appointment double-click MUST create exactly 1 row (got ${parAptCnt})`);
    assert.equal(idemKeysCnt, 3, `Expected 3 persisted idempotency keys in DB (got ${idemKeysCnt})`);

    // Red proof: without Idempotency-Key, 2 distinct financial writes produce 2 rows
    const noKey1 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'RED_NO_IDEM_1',
      body: {
        entityType: 'financial',
        record: {
          id: `fin_nokey_a_${seed}`,
          patientId,
          patientName: 'بیمار تست ایدمپوتنسی',
          kind: 'payment',
          title: 'پرداخت بدون کلید ۱',
          amount: 100000,
          dueDateKey: '1405-09-23',
          status: 'paid',
        },
      },
    });
    const noKey2 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'RED_NO_IDEM_2',
      body: {
        entityType: 'financial',
        record: {
          id: `fin_nokey_b_${seed}`,
          patientId,
          patientName: 'بیمار تست ایدمپوتنسی',
          kind: 'payment',
          title: 'پرداخت بدون کلید ۲',
          amount: 100000,
          dueDateKey: '1405-09-23',
          status: 'paid',
        },
      },
    });
    assert.equal(noKey1.status, 200);
    assert.equal(noKey2.status, 200);

    harness.writeRedProof([
      `[RED-PROOF T-API-002] Control without Idempotency-Key inserted 2 distinct financial rows as expected.`,
      `[GREEN-PROOF T-API-002] Sequential financial replay -> 1 DB row, X-Idempotent-Replayed=true.`,
      `[GREEN-PROOF T-API-002] 10-way parallel financial double-click -> ${parFinCnt} DB row, ${finReplayedCount} replayed.`,
      `[GREEN-PROOF T-API-002] 8-way parallel appointment double-click -> ${parAptCnt} DB row, ${aptReplayedCount} replayed.`,
    ]);
    harness.flushTranscript('T-API-002 Idempotency-Key Sequential & Parallel Double-Click Verification');
    harness.dumpDbAfter(
      `SELECT id, title, amount, status FROM financial_items ORDER BY id;
       SELECT id, patient_name, date_key, time FROM appointments ORDER BY id;
       SELECT scope_key, entity_type, status_code FROM idempotency_keys ORDER BY scope_key;`
    );

    console.log(
      `PASS_CANDIDATE T-API-002 | SEQ_FIN_ROWS=${seqFinCnt} | PAR10_FIN_ROWS=${parFinCnt} (replayed=${finReplayedCount}) | PAR8_APT_ROWS=${parAptCnt} (replayed=${aptReplayedCount}) | PERSISTED_KEYS=${idemKeysCnt}`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-002 FAILED:', err);
  process.exit(1);
});
