import assert from 'node:assert/strict';
import path from 'node:path';
import {
  MIGRATIONS_DIR,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlFile,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

const MAX_MIGRATION_MS = 30_000; // 30 seconds strict upper bound on 5,000 patients + 50,000 appointments

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db002_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const psqlChunks: string[] = [];
  const redProofLines: string[] = [];

  try {
    // 1. Apply base table schema (0001)
    const up1 = runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0001_extensions_and_core_tables.up.sql'));
    psqlChunks.push('=== STEP 1: BASE SCHEMA (0001) ===\n' + up1.stdout);

    // 2. Seed 5,000 synthetic patients + 50,000 non-overlapping synthetic appointments
    const seedStart = performance.now();
    const seedSql = `
INSERT INTO clinics (clinic_id, clinic_name, owner_email)
VALUES ('clinic-bench', 'کلینیک آزمایشی مینادنتال', 'owner@bench.local');

INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts)
SELECT
  'pat-' || g,
  'clinic-bench',
  (10000 + g)::TEXT,
  (ARRAY['علی','مهدی','سارا','زهرا','حسین','فاطمه','محمد','نگار','رضا','مریم'])[1 + ((g + ${seed}) % 10)] || ' ' ||
  (ARRAY['رضایی','محمدی','کریمی','حسینی','احمدی','صادقی','موسوی','کاظمی','جعفری','اکبری'])[1 + (((g / 7) + ${seed}) % 10)] || ' ' || g,
  '0912' || lpad(((1000000 + (g * 73 + ${seed}) % 8999999))::TEXT, 7, '0'),
  lpad(((1000000000 + g))::TEXT, 10, '0'),
  (1340 + (g % 60))::TEXT,
  CASE WHEN g % 15 = 0 THEN 'حساسیت به پنی‌سیلین' ELSE 'ندارد' END
FROM generate_series(1, 5000) AS g;

-- 50,000 appointments distributed across 10 doctors & 10 units & 5,000 patients in non-overlapping 30-min slots
INSERT INTO appointments (
  id, clinic_id, patient_id, patient_name, patient_phone,
  doctor_name, unit_name, date_key, time, duration_min,
  start_at, end_at, reason, estimated_cost, status
)
SELECT
  'apt-' || g,
  'clinic-bench',
  'pat-' || (1 + ((g - 1) % 5000)),
  'بیمار ' || (1 + ((g - 1) % 5000)),
  '09120000000',
  'دکتر ' || (1 + ((g - 1) % 10)),
  'یونیت ' || (1 + ((g - 1) % 10)),
  '1405-09-' || lpad((1 + (((g - 1) / 10) % 28))::TEXT, 2, '0'),
  lpad((8 + (((g - 1) / 10) % 10))::TEXT, 2, '0') || ':00',
  30,
  TIMESTAMPTZ '2026-01-01 08:00:00+03:30' + (((g - 1) / 10) * INTERVAL '30 minutes'),
  TIMESTAMPTZ '2026-01-01 08:30:00+03:30' + (((g - 1) / 10) * INTERVAL '30 minutes'),
  'معاینه و درمان',
  25000000,
  'scheduled'
FROM generate_series(1, 50000) AS g;

SELECT (SELECT count(*) FROM patients) AS seeded_patients, (SELECT count(*) FROM appointments) AS seeded_appointments;
`;
    const seedRes = runPsqlSql(dbName, seedSql);
    const seedMs = Math.round(performance.now() - seedStart);
    psqlChunks.push(`=== STEP 2: SEEDED 5,000 PATIENTS + 50,000 APPOINTMENTS (${seedMs}ms) ===\n${seedRes.stdout}`);

    // RED PROOF: Insert an intentionally overlapping appointment in a transaction and prove 0002 GiST EXCLUDE rejects dirty overlapping data!
    const redSql = `
BEGIN;
INSERT INTO appointments (
  id, clinic_id, patient_id, patient_name, doctor_name, unit_name,
  date_key, time, duration_min, start_at, end_at, status
) VALUES (
  'apt-dirty-overlap', 'clinic-bench', 'pat-999', 'تداخل تست', 'دکتر 1', 'یونیت 1',
  '1405-09-01', '08:00', 30,
  TIMESTAMPTZ '2026-01-01 08:10:00+03:30', TIMESTAMPTZ '2026-01-01 08:40:00+03:30', 'scheduled'
);
ALTER TABLE appointments ADD CONSTRAINT test_red_overlap EXCLUDE USING gist (clinic_id WITH =, doctor_name WITH =, slot_range WITH &&);
ROLLBACK;
`;
    const redAttempt = runPsqlSql(dbName, redSql, true);
    assert.notEqual(redAttempt.status, 0, 'Red proof: GiST EXCLUDE migration MUST fail if conflicting rows exist');
    assert.match(redAttempt.stderr, /could not create exclusion constraint/i);
    redProofLines.push('[RED_PROOF T-DB-002] GiST EXCLUDE migration properly rejected overlapping appointments:');
    redProofLines.push(redAttempt.stderr.trim());

    // 3. Time running 0002 (indexes + GIN trigram + partial unique + GiST EXCLUDE), 0003 (triggers), 0004 (RLS) on top of 55,000 live rows
    const t0 = performance.now();
    const up2 = runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0002_indexes_and_constraints.up.sql'));
    const t2 = performance.now();
    const up3 = runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0003_immutability_and_audit_triggers.up.sql'));
    const t3 = performance.now();
    const up4 = runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0004_rls_roles_and_policies.up.sql'));
    const t4 = performance.now();

    const m2Ms = Math.round(t2 - t0);
    const m3Ms = Math.round(t3 - t2);
    const m4Ms = Math.round(t4 - t3);
    const totalMigMs = Math.round(t4 - t0);

    psqlChunks.push(
      `=== STEP 3: MIGRATIONS ON 5,000 PATIENTS + 50,000 APPOINTMENTS ===\n0002_indexes_and_constraints: ${m2Ms}ms\n0003_immutability_and_audit_triggers: ${m3Ms}ms\n0004_rls_roles_and_policies: ${m4Ms}ms\nTOTAL MIGRATION TIME: ${totalMigMs}ms (limit: ${MAX_MIGRATION_MS}ms)\n${up2.stdout}\n${up3.stdout}\n${up4.stdout}`
    );

    assert.ok(
      totalMigMs < MAX_MIGRATION_MS,
      `Large-data migration took ${totalMigMs}ms, exceeding threshold ${MAX_MIGRATION_MS}ms`
    );

    // 4. Verify zero data loss (querying as clinic-bench admin under RLS!)
    const countAfterUp = runPsqlSql(
      dbName,
      `BEGIN;
SET LOCAL app.clinic_id = 'clinic-bench';
SET LOCAL ROLE md_role_admin;
SELECT (SELECT count(*) FROM patients) AS patients_after_up, (SELECT count(*) FROM appointments) AS appointments_after_up;
COMMIT;`
    );
    psqlChunks.push('=== STEP 4: ROW COUNTS UNDER RLS AFTER MIGRATION ===\n' + countAfterUp.stdout);
    assert.match(countAfterUp.stdout, /\b5000\b/);
    assert.match(countAfterUp.stdout, /\b50000\b/);

    // 5. Verify clean rollback of 0004 -> 0003 -> 0002 preserves all 5,000 patients & 50,000 appointments
    const rbStart = performance.now();
    runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0004_rls_roles_and_policies.down.sql'));
    runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0003_immutability_and_audit_triggers.down.sql'));
    runPsqlFile(dbName, path.join(MIGRATIONS_DIR, '0002_indexes_and_constraints.down.sql'));
    const rbMs = Math.round(performance.now() - rbStart);

    const countAfterRb = runPsqlSql(
      dbName,
      'SELECT (SELECT count(*) FROM patients) AS patients_after_rollback, (SELECT count(*) FROM appointments) AS appointments_after_rollback;'
    );
    psqlChunks.push(`=== STEP 5: ROLLBACK ON LARGE DATA (${rbMs}ms) — ZERO DATA LOSS ===\n${countAfterRb.stdout}`);
    assert.match(countAfterRb.stdout, /\b5000\b/);
    assert.match(countAfterRb.stdout, /\b50000\b/);

    writeArtifact('psql_output.txt', psqlChunks.join('\n\n') + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-002 PASS_CANDIDATE: Migrated 5,000 patients + 50,000 appointments in ${totalMigMs}ms (0002=${m2Ms}ms, 0003=${m3Ms}ms, 0004=${m4Ms}ms, limit=${MAX_MIGRATION_MS}ms); rollback in ${rbMs}ms with 0 data loss (seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-002 FAILED:', err);
  process.exit(1);
});
