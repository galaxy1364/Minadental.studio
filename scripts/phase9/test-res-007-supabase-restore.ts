import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
  PG_DUMP_BIN,
  PG_HOST,
  PG_PORT,
  PG_RESTORE_BIN,
  PG_USER,
  recreateDatabase,
  runPsqlSql,
} from '../phase3/pgLocalHelper.ts';

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  const seed = getSeed();
  const srcDb = `res007_supabase_src_${seed}_${Date.now().toString(36)}`;
  const targetDb = `res007_standalone_pg_${seed}_${Date.now().toString(36)}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-res007-'));
  const dumpFile = path.join(tmpDir, 'supabase_export.dump');

  const faultLog = new FaultRecorder('T-RES-007', 'Supabase Account Lockout/Closure -> Clean Restore to Independent PostgreSQL');

  let migratedServer: Awaited<ReturnType<typeof spawnRealServerProcess>> | null = null;

  try {
    const todayKey = await seedBaselineClinicDatabase(srcDb);
    // Populate multi-table clinical & financial dataset in simulated Supabase source DB
    runPsqlSql(
      srcDb,
      `
      INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year)
      SELECT 'pat-sb-' || g, 'minadental_main', (2000 + g)::text, 'بیمار انتقال ' || g, '0913' || lpad((1000000 + g)::text, 7, '0'), '', '1370'
      FROM generate_series(1, 25) AS g;

      INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, title, base_price, final_price, paid_amount, date_key, status)
      SELECT 'trt-sb-' || g, 'minadental_main', 'pat-sb-' || g, 'بیمار انتقال ' || g, 'st-admin', 'دکتر مهدی امیری', 'ترمیم', 3200000, 3200000, 3200000, '${todayKey}', 'completed'
      FROM generate_series(1, 25) AS g;

      INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, doctor_name, kind, title, amount, due_date_key, status)
      SELECT 'fin-sb-' || g, 'minadental_main', 'pat-sb-' || g, 'بیمار انتقال ' || g, 'دکتر مهدی امیری', 'payment', 'پرداخت ویزیت', 3200000, '${todayKey}', 'paid'
      FROM generate_series(1, 25) AS g;
      `
    );

    const beforeSnap = captureDbSnapshot(srcDb, 'BEFORE_SUPABASE_SHUTDOWN');
    faultLog.record('VERIFY', `Populated simulated Supabase DB "${srcDb}" (27 patients, 25 treatments, 25 payments)`);

    // Take portable PostgreSQL custom dump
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
      dumpFile,
      srcDb,
    ]);
    const dumpSha = sha256File(dumpFile);
    faultLog.record('OBSERVE', `Created portable pg_dump backup (${fs.statSync(dumpFile).size} bytes, sha256=${dumpSha.slice(0, 16)})`);

    // Simulate total Supabase account closure: revoke access and drop source database
    dropDatabase(srcDb);
    faultLog.record('INJECT', `Simulated Supabase lockout & closure: dropped "${srcDb}" completely`);

    // Provision fresh independent PostgreSQL database & restore
    recreateDatabase(targetDb);
    execFileSync(PG_RESTORE_BIN, [
      '-h',
      PG_HOST,
      '-p',
      String(PG_PORT),
      '-U',
      PG_USER,
      '--no-owner',
      '--no-privileges',
      '--exit-on-error',
      '-d',
      targetDb,
      dumpFile,
    ]);
    faultLog.record('RECOVER', `Restored dump into independent Postgres DB "${targetDb}" with zero restore errors`);

    const afterRestoreSnap = captureDbSnapshot(targetDb, 'AFTER_INDEPENDENT_RESTORE');
    // Compare financial sums & table counts between source and restored DB
    const sumOut = runPsqlSql(
      targetDb,
      `SELECT count(*)::int AS p_cnt, (SELECT COALESCE(SUM(amount),0)::bigint FROM financial_items) AS f_sum FROM patients;`
    );
    assert.ok(/\b27\s*\|\s*80000000\b/.test(sumOut.stdout), `Restored DB totals mismatch: ${sumOut.stdout}`);

    // Boot real Express server against the newly restored independent database
    migratedServer = await spawnRealServerProcess({ dbName: targetDb, secret: PHASE9_STAFF_SECRET });
    const adminToken = await mintPhase9StaffToken({
      staffId: 'st-admin',
      email: ADMIN_EMAIL,
      name: 'دکتر مهدی امیری',
      role: 'admin',
    });

    const bootRes = await fetch(`${migratedServer.baseUrl}/api/sql/bootstrap?patientsLimit=50`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(bootRes.status, 200);
    const bootJson = (await bootRes.json()) as { patients?: unknown[]; financials?: unknown[] };
    assert.equal(bootJson.patients?.length, 27, 'Expected 27 patients readable via API on independent Postgres');

    // Perform new post-migration write on independent Postgres
    const postWriteRes = await fetch(`${migratedServer.baseUrl}/api/sql/entity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        'X-Idempotency-Key': `res007-post-restore-${seed}`,
      },
      body: JSON.stringify({
        entityType: 'financial',
        record: {
          id: `fin-post-restore-${seed}`,
          patientId: 'pat-1',
          patientName: 'زهرا حسینی',
          kind: 'payment',
          title: 'ثبت اولین تراکنش روی دیتابیس مستقل',
          amount: 1000000,
          dueDateKey: todayKey,
          status: 'paid',
          updatedAt: new Date().toISOString(),
        },
      }),
    });
    assert.equal(postWriteRes.status, 200);
    faultLog.record('VERIFY', `Independent Postgres serving live API (27 patients, 80,000,000 Toman intact + new write OK)`);

    faultLog.flush(beforeSnap, afterRestoreSnap);
    console.log(`T-RES-007 PASS_CANDIDATE: Supabase closure simulated & restored cleanly to independent Postgres DB (${targetDb}).`);
  } finally {
    if (migratedServer) await migratedServer.stopGracefully().catch(() => {});
    dropDatabase(srcDb);
    dropDatabase(targetDb);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-RES-007 FAILED:', err);
  process.exit(1);
});
