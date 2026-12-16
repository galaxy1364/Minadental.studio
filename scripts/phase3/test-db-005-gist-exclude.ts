import assert from 'node:assert/strict';
import {
  applyAllUpMigrations,
  createLocalPool,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

const CONCURRENT_BOOKERS = 50;
const REPETITIONS = 100;

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db005_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const pool = createLocalPool(dbName, 65);
  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);

    // Seed baseline clinic & 50 patients
    await pool.query("INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-gist', 'کلینیک تداخل', 'admin@gist.local')");
    for (let i = 1; i <= CONCURRENT_BOOKERS; i += 1) {
      await pool.query(
        'INSERT INTO patients (id, clinic_id, file_number, full_name, phone) VALUES ($1, $2, $3, $4, $5)',
        [`pat-${i}`, 'clinic-gist', String(2000 + i), `بیمار ${i}`, `0912000${String(i).padStart(4, '0')}`]
      );
    }

    // 1. 50 concurrent bookings on the exact same slot x 100 repetitions (5,000 real concurrent INSERTs!)
    const startBench = performance.now();
    let totalSucceeded = 0;
    let totalExclusionViolations = 0;
    let totalOtherErrors = 0;

    const baseEpochMs = Date.parse('2026-12-15T06:00:00Z'); // 09:30 Asia/Tehran

    for (let iter = 0; iter < REPETITIONS; iter += 1) {
      const slotStartIso = new Date(baseEpochMs + iter * 60 * 60 * 1000).toISOString();
      const slotEndIso = new Date(baseEpochMs + iter * 60 * 60 * 1000 + 30 * 60 * 1000).toISOString();

      const tasks = Array.from({ length: CONCURRENT_BOOKERS }, (_, idx) => {
        const b = idx + 1;
        return pool.query(
          `INSERT INTO appointments (
            id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
            date_key, time, duration_min, start_at, end_at, status
          ) VALUES ($1, 'clinic-gist', $2, $3, 'دکتر جراح اصلی', $4, '1405-09-24', '09:30', 30, $5::timestamptz, $6::timestamptz, 'scheduled')`,
          [`apt-r${iter}-b${b}`, `pat-${b}`, `بیمار ${b}`, `یونیت ${b}`, slotStartIso, slotEndIso]
        );
      });

      const results = await Promise.allSettled(tasks);
      let iterSuccess = 0;
      let iterExcl = 0;
      let iterOther = 0;
      for (const r of results) {
        if (r.status === 'fulfilled') {
          iterSuccess += 1;
        } else {
          const pgErr = r.reason as { code?: string; message?: string };
          if (pgErr?.code === '23P01') {
            iterExcl += 1;
          } else {
            iterOther += 1;
            console.error(`Unexpected error in iter=${iter}:`, pgErr?.code, pgErr?.message);
          }
        }
      }

      assert.equal(iterSuccess, 1, `Iteration ${iter}: expected EXACTLY 1 booking to win, got ${iterSuccess}`);
      assert.equal(
        iterExcl,
        CONCURRENT_BOOKERS - 1,
        `Iteration ${iter}: expected ${CONCURRENT_BOOKERS - 1} SQLSTATE 23P01 rejections, got ${iterExcl}`
      );
      assert.equal(iterOther, 0, `Iteration ${iter}: expected 0 unexpected errors, got ${iterOther}`);

      totalSucceeded += iterSuccess;
      totalExclusionViolations += iterExcl;
      totalOtherErrors += iterOther;
    }

    const benchMs = Math.round(performance.now() - startBench);
    assert.equal(totalSucceeded, REPETITIONS);
    assert.equal(totalExclusionViolations, REPETITIONS * (CONCURRENT_BOOKERS - 1));
    assert.equal(totalOtherErrors, 0);

    // 2. Boundary Tests:
    //  2A: Back-to-back (end == next_start) MUST BE ALLOWED!
    await pool.query(
      `INSERT INTO appointments (
        id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
        date_key, time, duration_min, start_at, end_at, status
      ) VALUES
        ('apt-edge-1', 'clinic-gist', 'pat-1', 'بیمار 1', 'دکتر مرز', 'یونیت مرز', '1405-09-25', '10:00', 30, '2026-12-20T10:00:00+03:30', '2026-12-20T10:30:00+03:30', 'scheduled'),
        ('apt-edge-2', 'clinic-gist', 'pat-1', 'بیمار 1', 'دکتر مرز', 'یونیت مرز', '1405-09-25', '10:30', 30, '2026-12-20T10:30:00+03:30', '2026-12-20T11:00:00+03:30', 'scheduled')`
    );

    //  2B: 1-minute overlap MUST BE REJECTED (SQLSTATE 23P01)!
    let oneMinOverlapCode = '';
    try {
      await pool.query(
        `INSERT INTO appointments (
          id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
          date_key, time, duration_min, start_at, end_at, status
        ) VALUES ('apt-1min-overlap', 'clinic-gist', 'pat-2', 'بیمار 2', 'دکتر مرز', 'یونیت دیگر', '1405-09-25', '10:29', 30, '2026-12-20T10:29:00+03:30', '2026-12-20T10:59:00+03:30', 'scheduled')`
      );
    } catch (err) {
      oneMinOverlapCode = (err as { code?: string }).code || '';
      redProofLines.push(`[RED_PROOF T-DB-005-A] 1-minute doctor overlap rejected with SQLSTATE ${oneMinOverlapCode}: ${(err as Error).message}`);
    }
    assert.equal(oneMinOverlapCode, '23P01', '1-minute overlap MUST fail with 23P01 exclusion_violation');

    //  2C: Same unit overlap with different doctor MUST BE REJECTED (23P01)!
    let unitOverlapCode = '';
    try {
      await pool.query(
        `INSERT INTO appointments (
          id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
          date_key, time, duration_min, start_at, end_at, status
        ) VALUES ('apt-unit-overlap', 'clinic-gist', 'pat-3', 'بیمار 3', 'دکتر دیگر', 'یونیت مرز', '1405-09-25', '10:15', 15, '2026-12-20T10:15:00+03:30', '2026-12-20T10:30:00+03:30', 'scheduled')`
      );
    } catch (err) {
      unitOverlapCode = (err as { code?: string }).code || '';
      redProofLines.push(`[RED_PROOF T-DB-005-B] Same-unit overlap rejected with SQLSTATE ${unitOverlapCode}`);
    }
    assert.equal(unitOverlapCode, '23P01', 'Same-unit overlap MUST fail with 23P01');

    //  2D: Same patient with two different doctors simultaneously MUST BE REJECTED (23P01)!
    let patientOverlapCode = '';
    try {
      await pool.query(
        `INSERT INTO appointments (
          id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
          date_key, time, duration_min, start_at, end_at, status
        ) VALUES ('apt-pat-overlap', 'clinic-gist', 'pat-1', 'بیمار 1', 'دکتر سوم', 'یونیت سوم', '1405-09-25', '10:05', 20, '2026-12-20T10:05:00+03:30', '2026-12-20T10:25:00+03:30', 'scheduled')`
      );
    } catch (err) {
      patientOverlapCode = (err as { code?: string }).code || '';
      redProofLines.push(`[RED_PROOF T-DB-005-C] Same-patient simultaneous overlap rejected with SQLSTATE ${patientOverlapCode}`);
    }
    assert.equal(patientOverlapCode, '23P01', 'Same-patient overlap MUST fail with 23P01');

    //  2E: Cancelled slot CAN be re-booked!
    await pool.query("UPDATE appointments SET status = 'cancelled' WHERE id = 'apt-edge-1'");
    await pool.query(
      `INSERT INTO appointments (
        id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
        date_key, time, duration_min, start_at, end_at, status
      ) VALUES ('apt-rebooked', 'clinic-gist', 'pat-4', 'بیمار 4', 'دکتر مرز', 'یونیت مرز', '1405-09-25', '10:00', 30, '2026-12-20T10:00:00+03:30', '2026-12-20T10:30:00+03:30', 'scheduled')`
    );

    // Produce raw psql verification output
    const psqlSummary = runPsqlSql(
      dbName,
      `SELECT conname, pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
  WHERE conrelid = 'appointments'::regclass AND contype = 'x'
  ORDER BY conname;
SELECT count(*) AS total_race_winners FROM appointments WHERE id LIKE 'apt-r%';
SELECT id, status, slot_range FROM appointments WHERE id IN ('apt-edge-1', 'apt-edge-2', 'apt-rebooked') ORDER BY id;`
    );

    const report = [
      '=== T-DB-005 GiST EXCLUDE CONCURRENCY & BOUNDARY REPORT ===',
      `Concurrent bookers per iteration: ${CONCURRENT_BOOKERS}`,
      `Repetitions: ${REPETITIONS}`,
      `Total concurrent INSERT attempts: ${CONCURRENT_BOOKERS * REPETITIONS}`,
      `Exact winners: ${totalSucceeded} (1 per iteration, 0 flakiness)`,
      `Exact 23P01 exclusion violations: ${totalExclusionViolations}`,
      `Unexpected errors: ${totalOtherErrors}`,
      `Total elapsed time: ${benchMs}ms`,
      'Boundary [10:00,10:30) + [10:30,11:00) (end == next_start): ALLOWED',
      'Boundary 1-minute overlap [10:29,10:59): REJECTED (23P01)',
      'Boundary same-unit overlap: REJECTED (23P01)',
      'Boundary same-patient overlap: REJECTED (23P01)',
      'Re-booking cancelled slot: ALLOWED',
      '',
      '=== RAW PSQL CONSTRAINT & ROW VERIFICATION ===',
      psqlSummary.stdout,
    ].join('\n');

    writeArtifact('psql_output.txt', report + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-005 PASS_CANDIDATE: ${CONCURRENT_BOOKERS} concurrent bookings x ${REPETITIONS} iterations = ${totalSucceeded} winners / ${totalExclusionViolations} 23P01 rejections in ${benchMs}ms (0 flakiness); end=start allowed, 1-min overlap rejected (seed=${seed})`
    );
  } finally {
    await pool.end();
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-005 FAILED:', err);
  process.exit(1);
});
