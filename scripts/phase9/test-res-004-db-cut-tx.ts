import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  bootPhase9Stack,
  captureDbSnapshot,
  FaultRecorder,
} from './resHarness.ts';
import {
  createLocalPool,
  ensureLocalPostgresRunning,
  getSeed,
  PG_CTL_BIN,
  PG_DATA_DIR,
  PG_HOST,
  PG_LOG_FILE,
  PG_PORT,
  PG_SOCK_DIR,
  runPsqlSql,
} from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const faultLog = new FaultRecorder('T-RES-004', 'Database Cut Mid-Write & Crash Recovery Atomicity');
  const stack = await bootPhase9Stack('res004_db_cut');
  const pool = createLocalPool(stack.dbName, 10);
  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');

  const abortedPatientId = `pat-aborted-${seed}`;
  const abortedFinId = `fin-aborted-${seed}`;
  const recoveryFinId = `fin-recovered-${seed}`;

  try {
    // Fault 1: Kill active transaction mid-flight with pg_terminate_backend
    const client = await pool.connect();
    let victimPid = 0;
    let txErrorMsg = '';
    try {
      await client.query('BEGIN');
      const pidRes = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      victimPid = pidRes.rows[0].pid;

      await client.query(
        `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes)
         VALUES ($1, 'minadental_main', $2, 'بیمار ناتمام', '09120009999', '', '1371', 'ندارد', 'should rollback')`,
        [abortedPatientId, `AB-${seed % 10000}`]
      );
      await client.query(
        `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, doctor_name, kind, title, amount, due_date_key, status)
         VALUES ($1, 'minadental_main', $2, 'بیمار ناتمام', 'دکتر امیری', 'payment', 'پرداخت ناتمام', 9000000, '1405-09-25', 'paid')`,
        [abortedFinId, abortedPatientId]
      );

      faultLog.record('INJECT', `Terminating PG backend pid=${victimPid} inside uncommitted multi-table BEGIN tx`);
      runPsqlSql('postgres', `SELECT pg_terminate_backend(${victimPid});`);

      await client.query(
        `INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, description, actor_uid)
         VALUES ('minadental_main', 'tx-aborted', $1, $2, '1010-CASH', 'payment', 90000000, 0, 'aborted', 'st-admin')`,
        [abortedPatientId, abortedFinId]
      );
      await client.query('COMMIT');
    } catch (err) {
      txErrorMsg = err instanceof Error ? err.message : String(err);
      faultLog.record('OBSERVE', `Mid-tx write aborted as expected: ${txErrorMsg}`);
    } finally {
      client.release(true);
    }

    assert.ok(txErrorMsg.length > 0, 'Killed backend transaction must fail cleanly');

    // Assert zero partial rows from the terminated transaction
    const partialCheck = runPsqlSql(
      stack.dbName,
      `SELECT
         (SELECT count(*)::int FROM patients WHERE id = '${abortedPatientId}') AS p_cnt,
         (SELECT count(*)::int FROM financial_items WHERE id = '${abortedFinId}') AS f_cnt,
         (SELECT count(*)::int FROM ledger_entries WHERE financial_item_id = '${abortedFinId}') AS l_cnt;`
    );
    assert.ok(
      partialCheck.stdout.includes('0 |     0 |     0') || /\b0\s*\|\s*0\s*\|\s*0\b/.test(partialCheck.stdout),
      `Half-written data leaked after DB backend termination: ${partialCheck.stdout}`
    );
    faultLog.record('VERIFY', 'Zero partial/half-written rows left across patients, financial_items, ledger_entries');

    // Fault 2: Hard PostgreSQL immediate crash stop while server is running
    faultLog.record('INJECT', 'Stopping PostgreSQL 15 immediately (pg_ctl -m immediate stop) to simulate sudden DB outage');
    execFileSync('su', [
      '-s',
      '/bin/bash',
      'nobody',
      '-c',
      `${PG_CTL_BIN} -D ${PG_DATA_DIR} -m immediate stop >/dev/null 2>&1`,
    ]);

    const readyDown = await fetch(`${stack.baseUrl}/api/ready`);
    assert.equal(readyDown.status, 503, `Expected /api/ready 503 during DB outage, got ${readyDown.status}`);

    const writeDuringOutage = await fetch(`${stack.baseUrl}/api/sql/entity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${stack.tokens.admin}`,
        'X-Idempotency-Key': `res004-outage-${seed}`,
      },
      body: JSON.stringify({
        entityType: 'financial',
        record: {
          id: `fin-outage-${seed}`,
          patientId: 'pat-1',
          patientName: 'زهرا حسینی',
          kind: 'payment',
          title: 'پرداخت حین قطع دیتابیس',
          amount: 2100000,
          dueDateKey: stack.todayKey,
          status: 'paid',
          updatedAt: new Date().toISOString(),
        },
      }),
    });
    assert.ok(writeDuringOutage.status >= 500, `Expected 5xx when DB is cut, got ${writeDuringOutage.status}`);
    faultLog.record('OBSERVE', `/api/ready=${readyDown.status}, writeDuringOutage=${writeDuringOutage.status}`);

    // Recover PostgreSQL 15 via crash recovery startup
    faultLog.record('RECOVER', 'Restarting PostgreSQL 15 cluster (WAL crash recovery)');
    spawnSync('su', ['-s', '/bin/bash', 'nobody', '-c', `mkdir -p ${PG_SOCK_DIR}`]);
    execFileSync('su', [
      '-s',
      '/bin/bash',
      'nobody',
      '-c',
      `${PG_CTL_BIN} -D ${PG_DATA_DIR} -l ${PG_LOG_FILE} -o "-p ${PG_PORT} -k ${PG_SOCK_DIR} -h ${PG_HOST} -c max_connections=150 -c shared_buffers=128MB -c work_mem=16MB -c timezone=Asia/Tehran" start >/dev/null`,
    ]);
    ensureLocalPostgresRunning();

    // Poll /api/ready until pool reconnects (<= 5s)
    let readyUpStatus = 503;
    for (let i = 0; i < 20; i += 1) {
      const r = await fetch(`${stack.baseUrl}/api/ready`);
      readyUpStatus = r.status;
      if (readyUpStatus === 200) break;
      await new Promise((res) => setTimeout(res, 250));
    }
    assert.equal(readyUpStatus, 200, `Expected /api/ready to recover to 200 after PG restart, got ${readyUpStatus}`);

    // Ensure the failed outage write never left a partial row
    const outageLeakCheck = runPsqlSql(
      stack.dbName,
      `SELECT count(*)::int FROM financial_items WHERE id = 'fin-outage-${seed}';`
    );
    assert.ok(/\b0\b/.test(outageLeakCheck.stdout), 'Outage write must not partially exist after crash recovery');

    // Clean recovery write after DB restart
    const recoveredRes = await fetch(`${stack.baseUrl}/api/sql/entity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${stack.tokens.admin}`,
        'X-Idempotency-Key': `res004-recovered-${seed}`,
      },
      body: JSON.stringify({
        entityType: 'financial',
        record: {
          id: recoveryFinId,
          patientId: 'pat-1',
          patientName: 'زهرا حسینی',
          kind: 'payment',
          title: 'پرداخت پس از بازیابی دیتابیس',
          amount: 2100000,
          dueDateKey: stack.todayKey,
          status: 'paid',
          updatedAt: new Date().toISOString(),
        },
      }),
    });
    assert.equal(recoveredRes.status, 200);
    faultLog.record('VERIFY', `/api/ready=200 recovered; post-crash write committed atomically (${recoveryFinId})`);

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT id, title, amount FROM financial_items ORDER BY id;`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log('T-RES-004 PASS_CANDIDATE: DB backend kill & immediate crash stop produced zero half-written data and recovered cleanly.');
  } finally {
    ensureLocalPostgresRunning();
    await pool.end().catch(() => {});
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-004 FAILED:', err);
  process.exit(1);
});
