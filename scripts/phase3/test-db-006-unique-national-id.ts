import assert from 'node:assert/strict';
import {
  applyAllUpMigrations,
  createLocalPool,
  dropDatabase,
  ensureLocalPostgresRunning,
  generateValidNationalId,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db006_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const pool = createLocalPool(dbName, 30);
  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);

    await pool.query(
      "INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-a', 'کلینیک الف', 'a@local'), ('clinic-b', 'کلینیک ب', 'b@local')"
    );

    // 1. Concurrent race test: 25 iterations of 10 concurrent INSERTs with the exact same valid national_id in clinic-a -> EXACTLY 1 succeeds, 9 fail with 23505
    const RACES = 25;
    const WORKERS = 10;
    let raceWinners = 0;
    let raceUniqueRejections = 0;

    for (let r = 0; r < RACES; r += 1) {
      const nid = generateValidNationalId(seed + r * 37);
      const tasks = Array.from({ length: WORKERS }, (_, w) =>
        pool.query(
          'INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES ($1, $2, $3, $4, $5, $6)',
          [`pat-r${r}-w${w}`, 'clinic-a', `F-${r}-${w}`, `بیمار همزمان ${r}-${w}`, '09121111111', nid]
        )
      );
      const settled = await Promise.allSettled(tasks);
      let okCnt = 0;
      let dupCnt = 0;
      for (const s of settled) {
        if (s.status === 'fulfilled') {
          okCnt += 1;
        } else {
          const code = (s.reason as { code?: string }).code;
          assert.equal(code, '23505', `Expected SQLSTATE 23505 unique_violation, got ${code}`);
          dupCnt += 1;
          if (r === 0 && dupCnt === 1) {
            redProofLines.push(`[RED_PROOF T-DB-006] Concurrent duplicate national_id rejected with SQLSTATE ${code}: ${(s.reason as Error).message}`);
          }
        }
      }
      assert.equal(okCnt, 1, `Race ${r}: expected exactly 1 winner, got ${okCnt}`);
      assert.equal(dupCnt, WORKERS - 1, `Race ${r}: expected ${WORKERS - 1} unique violations, got ${dupCnt}`);
      raceWinners += okCnt;
      raceUniqueRejections += dupCnt;
    }

    // 2. Partial index rule A: Multiple children/patients with empty national_id ('') in the SAME clinic MUST SUCCEED
    await pool.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES
        ('pat-child-1', 'clinic-a', 'C-1', 'کودک یک', '09123334444', ''),
        ('pat-child-2', 'clinic-a', 'C-2', 'کودک دو', '09123334444', '')`
    );

    // 3. Partial index rule B: Same national_id in DIFFERENT clinics (clinic-a vs clinic-b) MUST SUCCEED
    const sharedNid = generateValidNationalId(seed + 9999);
    await pool.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES
        ('pat-cross-a', 'clinic-a', 'X-1', 'بیمار در الف', '09125550001', $1),
        ('pat-cross-b', 'clinic-b', 'X-2', 'بیمار در ب', '09125550001', $1)`,
      [sharedNid]
    );

    // 4. Partial index rule C: Archived patient + new active patient with same national_id MUST SUCCEED
    const archivedNid = generateValidNationalId(seed + 8888);
    await pool.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, archived_at)
       VALUES ('pat-arch-1', 'clinic-a', 'AR-1', 'پرونده بایگانی', '09126660001', $1, NOW())`,
      [archivedNid]
    );
    await pool.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id)
       VALUES ('pat-active-2', 'clinic-a', 'AR-2', 'پرونده فعال جدید', '09126660001', $1)`,
      [archivedNid]
    );

    const psqlOut = runPsqlSql(
      dbName,
      `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'patients' AND indexname = 'patients_clinic_national_id_unique';
SELECT clinic_id, count(*) AS total_patients, count(*) FILTER (WHERE national_id = '') AS without_national_id
  FROM patients GROUP BY clinic_id ORDER BY clinic_id;`
    );

    const report = [
      '=== T-DB-006 PARTIAL UNIQUE(clinic_id, national_id) CONCURRENCY REPORT ===',
      `Concurrent races: ${RACES} x ${WORKERS} parallel requests = ${RACES * WORKERS} total attempts`,
      `Exact winners: ${raceWinners} (1 per race)`,
      `Exact SQLSTATE 23505 rejections: ${raceUniqueRejections}`,
      'Multiple empty national_id (children) in same clinic: ALLOWED (2 inserted)',
      'Same national_id across clinic-a and clinic-b: ALLOWED',
      'Archived + new active patient with same national_id: ALLOWED',
      '',
      '=== RAW PSQL INDEX & COUNTS ===',
      psqlOut.stdout,
    ].join('\n');

    writeArtifact('psql_output.txt', report + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-006 PASS_CANDIDATE: Partial UNIQUE(clinic_id, national_id) verified — ${RACES} concurrent races (${raceWinners} winners / ${raceUniqueRejections} 23505 rejections); empty national_id, cross-clinic, and archived semantics passed (seed=${seed})`
    );
  } finally {
    await pool.end();
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-006 FAILED:', err);
  process.exit(1);
});
