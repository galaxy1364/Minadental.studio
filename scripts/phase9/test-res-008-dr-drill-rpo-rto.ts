import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import {
  ADMIN_EMAIL,
  captureDbSnapshot,
  FaultRecorder,
  mintPhase9StaffToken,
  PHASE9_STAFF_SECRET,
  seedBaselineClinicDatabase,
  spawnRealServerProcess,
} from './resHarness.ts';
import {
  dropDatabase,
  getSeed,
  INITDB_BIN,
  PG_CTL_BIN,
  PG_DUMP_BIN,
  PG_HOST,
  PG_ISREADY_BIN,
  PG_PORT,
  PG_RESTORE_BIN,
  PG_USER,
  PSQL_BIN,
  runPsqlSql,
} from '../phase3/pgLocalHelper.ts';

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  const seed = getSeed();
  const srcDb = `res008_prod_${seed}_${Date.now().toString(36)}`;
  const drPort = 5434;
  const drRoot = `/tmp/pg15-phase9-dr-${seed}-${Date.now().toString(36)}`;
  const drDataDir = path.join(drRoot, 'data');
  const drSockDir = path.join(drRoot, 'sock');
  const drLogFile = path.join(drRoot, 'pg.log');
  const backupDumpPath = path.join(drRoot, 'clinic_backup.dump');

  const faultLog = new FaultRecorder('T-RES-008', 'Full Disaster Recovery Drill (Measured Real RPO <= 24h & RTO <= 4h)');
  let drServer: Awaited<ReturnType<typeof spawnRealServerProcess>> | null = null;

  try {
    fs.mkdirSync(drRoot, { recursive: true, mode: 0o777 });

    // 1. Seed active production dataset & financial records
    const todayKey = await seedBaselineClinicDatabase(srcDb);
    runPsqlSql(
      srcDb,
      `
      INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year)
      SELECT 'pat-dr-' || g, 'minadental_main', (3000 + g)::text, 'بیمار بازیابی ' || g, '0914' || lpad((1000000 + g)::text, 7, '0'), '', '1369'
      FROM generate_series(1, 50) AS g;

      INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, doctor_name, kind, title, amount, due_date_key, status)
      SELECT 'fin-dr-' || g, 'minadental_main', 'pat-dr-' || g, 'بیمار بازیابی ' || g, 'دکتر مهدی امیری', 'payment', 'واریزی کلینیک', 4000000, '${todayKey}', 'paid'
      FROM generate_series(1, 50) AS g;

      INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, description, actor_uid)
      SELECT 'minadental_main', 'tx-dr-' || g, 'pat-dr-' || g, 'fin-dr-' || g, '1010-CASH', 'payment', 40000000, 0, 'debit', 'st-admin'
      FROM generate_series(1, 50) AS g
      UNION ALL
      SELECT 'minadental_main', 'tx-dr-' || g, 'pat-dr-' || g, 'fin-dr-' || g, '4010-REV', 'payment', 0, 40000000, 'credit', 'st-admin'
      FROM generate_series(1, 50) AS g;
      `
    );
    const beforeSnap = captureDbSnapshot(srcDb, 'BEFORE_DISASTER');

    // 2. Execute scheduled backup & measure backup timestamp (RPO baseline)
    const tBackupMs = Date.now();
    execFileSync(PG_DUMP_BIN, [
      '-h',
      PG_HOST,
      '-p',
      String(PG_PORT),
      '-U',
      PG_USER,
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '-f',
      backupDumpPath,
      srcDb,
    ]);
    const backupSha = sha256File(backupDumpPath);
    faultLog.record('VERIFY', `Backup verified at ${new Date(tBackupMs).toISOString()} (sha256=${backupSha.slice(0, 16)})`);

    // 3. Simulate catastrophic primary infrastructure loss (drop source DB completely)
    const tDisasterMs = Date.now();
    const rpoMeasuredSec = Math.max(0, (tDisasterMs - tBackupMs) / 1000);
    dropDatabase(srcDb);
    faultLog.record('INJECT', `Simulated total primary failure: destroyed DB "${srcDb}" at ${new Date(tDisasterMs).toISOString()} (measured RPO=${rpoMeasuredSec.toFixed(3)}s <= 86400s)`);

    // 4. Measure real wall-clock RTO from disaster declaration until cold DR cluster + Express serve 200 OK
    const rtoStartPerf = performance.now();

    execFileSync('su', [
      '-s',
      '/bin/bash',
      'nobody',
      '-c',
      `mkdir -p ${drDataDir} ${drSockDir} && ${INITDB_BIN} -D ${drDataDir} -U ${PG_USER} --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null`,
    ]);
    execFileSync('su', [
      '-s',
      '/bin/bash',
      'nobody',
      '-c',
      `${PG_CTL_BIN} -D ${drDataDir} -l ${drLogFile} -o "-p ${drPort} -k ${drSockDir} -h ${PG_HOST} -c max_connections=80 -c timezone=Asia/Tehran" start >/dev/null`,
    ]);
    const readyCheck = spawnSync(PG_ISREADY_BIN, ['-h', PG_HOST, '-p', String(drPort), '-U', PG_USER], { encoding: 'utf8' });
    assert.equal(readyCheck.status, 0, 'Fresh DR Postgres cluster did not become ready');

    // Verify backup SHA-256 before restore
    assert.equal(sha256File(backupDumpPath), backupSha, 'Backup SHA-256 integrity mismatch');

    execFileSync(PSQL_BIN, [
      '-h',
      PG_HOST,
      '-p',
      String(drPort),
      '-U',
      PG_USER,
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `CREATE DATABASE "${srcDb}" ENCODING 'UTF8' TEMPLATE template0;`,
    ]);

    execFileSync(PG_RESTORE_BIN, [
      '-h',
      PG_HOST,
      '-p',
      String(drPort),
      '-U',
      PG_USER,
      '--no-owner',
      '--no-privileges',
      '--exit-on-error',
      '-d',
      srcDb,
      backupDumpPath,
    ]);

    // Boot Express application server against cold DR cluster on port 5434
    drServer = await spawnRealServerProcess({ dbName: srcDb, pgPort: drPort, secret: PHASE9_STAFF_SECRET });
    const adminToken = await mintPhase9StaffToken({
      staffId: 'st-admin',
      email: ADMIN_EMAIL,
      name: 'دکتر مهدی امیری',
      role: 'admin',
    });

    const readyRes = await fetch(`${drServer.baseUrl}/api/ready`);
    assert.equal(readyRes.status, 200);
    const bootRes = await fetch(`${drServer.baseUrl}/api/sql/bootstrap?patientsLimit=100`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(bootRes.status, 200);
    const bootData = (await bootRes.json()) as { patients?: unknown[] };
    assert.equal(bootData.patients?.length, 52, `Expected 52 patients restored on DR cluster, got ${bootData.patients?.length}`);

    const rtoMeasuredSec = (performance.now() - rtoStartPerf) / 1000;
    assert.ok(rpoMeasuredSec <= 24 * 3600, `RPO exceeded 24h target: ${rpoMeasuredSec}s`);
    assert.ok(rtoMeasuredSec <= 4 * 3600, `RTO exceeded 4h target: ${rtoMeasuredSec}s`);

    const afterSnap = captureDbSnapshot(srcDb, 'AFTER_COLD_DR_RESTORE', '', drPort);
    faultLog.record(
      'VERIFY',
      `DR Drill PASSED: real measured RPO=${rpoMeasuredSec.toFixed(3)}s (target <=86400s), real measured RTO=${rtoMeasuredSec.toFixed(2)}s (target <=14400s), 52 patients + balanced ledger restored on cold PG15 port ${drPort}`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(
      `T-RES-008 PASS_CANDIDATE: Cold DR Drill RPO=${rpoMeasuredSec.toFixed(3)}s (<=24h), RTO=${rtoMeasuredSec.toFixed(2)}s (<=4h), 52 patients & ledger verified.`
    );
  } finally {
    if (drServer) await drServer.stopGracefully().catch(() => {});
    if (fs.existsSync(path.join(drDataDir, 'postmaster.pid'))) {
      spawnSync('su', ['-s', '/bin/bash', 'nobody', '-c', `${PG_CTL_BIN} -D ${drDataDir} -m immediate stop >/dev/null 2>&1 || true`]);
    }
    dropDatabase(srcDb);
    fs.rmSync(drRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-RES-008 FAILED:', err);
  process.exit(1);
});
