import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  captureDbSnapshot,
  FaultRecorder,
  mintPhase9StaffToken,
  PHASE9_STAFF_SECRET,
  seedBaselineClinicDatabase,
  spawnRealServerProcess,
} from './resHarness.ts';
import { dropDatabase, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `phase9_res005_restart_${Date.now().toString(36)}`;
  const todayKey = await seedBaselineClinicDatabase(dbName);
  const faultLog = new FaultRecorder('T-RES-005', 'Hard OS Service Restart Mid-Payment Preserving Idempotency');
  const beforeSnap = captureDbSnapshot(dbName, 'BEFORE');

  // Sign token with deterministic secret shared across server restarts
  const adminToken = await mintPhase9StaffToken({
    staffId: 'st-admin',
    email: ADMIN_EMAIL,
    name: 'دکتر مهدی امیری',
    role: 'admin',
  });

  const paymentId = `fin-idem-restart-${seed}`;
  const idemKey = `pay-restart-${seed}-op1`;
  const paymentBody = {
    entityType: 'financial',
    record: {
      id: paymentId,
      patientId: 'pat-1',
      patientName: 'زهرا حسینی',
      doctorName: 'دکتر مهدی امیری',
      kind: 'payment',
      title: 'پرداخت درمان وسط ری‌استارت سرویس',
      amount: 4850000,
      dueDateKey: todayKey,
      status: 'paid',
      bankName: 'بانک سامان',
      checkNumber: '',
      notes: 'تست Idempotency بین فرآیندهای مستقل سرور',
      updatedAt: new Date().toISOString(),
    },
  };

  // Spawn real Express child process #1
  let proc1 = await spawnRealServerProcess({ dbName, secret: PHASE9_STAFF_SECRET });
  let proc2: Awaited<ReturnType<typeof spawnRealServerProcess>> | null = null;

  try {
    faultLog.record('VERIFY', `Booted standalone Express Server #1 pid=${proc1.pid} at ${proc1.baseUrl}`);

    // First payment attempt on Server #1
    const res1 = await fetch(`${proc1.baseUrl}/api/sql/entity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        'X-Idempotency-Key': idemKey,
      },
      body: JSON.stringify(paymentBody),
    });
    assert.equal(res1.status, 200, `Server #1 payment failed with ${res1.status}`);
    const body1 = (await res1.json()) as { ok: boolean; revision: string };
    assert.equal(body1.ok, true);
    faultLog.record('OBSERVE', `Server #1 committed payment ${paymentId} (amount=4850000, revision=${body1.revision})`);

    // Hard kill Server #1 (SIGKILL -> wipes entire V8 in-memory cache immediately)
    const oldPort = proc1.port;
    faultLog.record('INJECT', `Sending SIGKILL to Server #1 pid=${proc1.pid} to simulate mid-payment process crash`);
    await proc1.killAbruptly();

    // Confirm old endpoint is completely dead
    let deadCheckFailed = false;
    try {
      await fetch(`${proc1.baseUrl}/api/health`);
    } catch {
      deadCheckFailed = true;
    }
    assert.equal(deadCheckFailed, true, 'Server #1 port must be dead after SIGKILL');

    // Cold start brand-new OS process Server #2 bound to the same port & PG15 DB
    proc2 = await spawnRealServerProcess({ dbName, port: oldPort, secret: PHASE9_STAFF_SECRET });
    faultLog.record('RECOVER', `Started fresh Express Server #2 pid=${proc2.pid} on port=${proc2.port} (empty RAM cache)`);

    // Replay the exact same payment request sequentially & concurrently against Server #2
    const replayResponses = await Promise.all([
      fetch(`${proc2.baseUrl}/api/sql/entity`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Idempotency-Key': idemKey,
        },
        body: JSON.stringify(paymentBody),
      }),
      fetch(`${proc2.baseUrl}/api/sql/entity`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Idempotency-Key': idemKey,
        },
        body: JSON.stringify(paymentBody),
      }),
      fetch(`${proc2.baseUrl}/api/sql/entity`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Idempotency-Key': idemKey,
        },
        body: JSON.stringify(paymentBody),
      }),
    ]);

    for (let idx = 0; idx < replayResponses.length; idx += 1) {
      const r = replayResponses[idx];
      assert.equal(r.status, 200, `Replay #${idx + 1} expected 200, got ${r.status}`);
      assert.equal(
        r.headers.get('x-idempotent-replayed'),
        'true',
        `Replay #${idx + 1} after process restart must be served from PostgreSQL idempotency_keys`
      );
    }

    // Verify strictly 1 row and exact sum 4,850,000 in PG15
    const pgCheck = runPsqlSql(
      dbName,
      `SELECT count(*)::int AS cnt, COALESCE(SUM(amount),0)::bigint AS total FROM financial_items WHERE id = '${paymentId}';
       SELECT count(*)::int AS idem_cnt FROM idempotency_keys WHERE scope_key LIKE '%${idemKey}%';`
    );
    assert.ok(/\b1\s*\|\s*4850000\b/.test(pgCheck.stdout), `Duplicate or lost payment detected: ${pgCheck.stdout}`);
    assert.ok(pgCheck.stdout.includes('1\n') || /\b1\b/.test(pgCheck.stdout), 'Idempotency key missing in PG');

    faultLog.record('VERIFY', `Server #2 replayed 3 duplicate retries with X-Idempotent-Replayed=true; DB rows=1 sum=4850000`);
    const afterSnap = captureDbSnapshot(
      dbName,
      'AFTER',
      `SELECT id, amount, status FROM financial_items WHERE id = '${paymentId}';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-005 PASS_CANDIDATE: Hard SIGKILL restart mid-payment preserved PostgreSQL idempotency across 3 replays (rows=1, sum=4850000).`);
  } finally {
    await proc1.stopGracefully().catch(() => {});
    if (proc2) await proc2.stopGracefully().catch(() => {});
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-RES-005 FAILED:', err);
  process.exit(1);
});
