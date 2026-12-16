import assert from 'node:assert/strict';
import {
  applyAllUpMigrations,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db007_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);
    runPsqlSql(dbName, 'CREATE EXTENSION IF NOT EXISTS pgtap;');

    // Seed clinic & trigger real INSERT, UPDATE, DELETE across patients, appointments, treatments, financial_items
    runPsqlSql(
      dbName,
      `INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-aud', 'کلینیک ممیزی', 'admin@aud.local');

BEGIN;
SET LOCAL app.clinic_id = 'clinic-aud';
SET LOCAL app.user_uid = 'uid-admin-aud';
SET LOCAL app.user_email = 'admin@aud.local';
SET LOCAL ROLE md_role_admin;

INSERT INTO patients (id, clinic_id, file_number, full_name, phone)
  VALUES ('pat-aud-1', 'clinic-aud', '5001', 'بیمار ممیزی', '09127770001');
UPDATE patients SET notes = 'به‌روزرسانی پرونده' WHERE id = 'pat-aud-1';

INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at)
  VALUES ('apt-aud-1', 'clinic-aud', 'pat-aud-1', 'بیمار ممیزی', 'دکتر ممیزی', 'یونیت ۱', '1405-09-23', '11:00', 30, '2026-12-14 11:00:00+03:30', '2026-12-14 11:30:00+03:30');
UPDATE appointments SET status = 'confirmed' WHERE id = 'apt-aud-1';
DELETE FROM appointments WHERE id = 'apt-aud-1';

INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key)
  VALUES ('tr-aud-1', 'clinic-aud', 'pat-aud-1', 'بیمار ممیزی', 'دکتر ممیزی', 'جرم‌گیری', 15000000, 0, 15000000, '1405-09-23');

INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
  VALUES ('fin-aud-1', 'clinic-aud', 'pat-aud-1', 'بیمار ممیزی', 'installment', 'قسط ممیزی', 15000000, '1405-10-01', 'pending');

INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso)
  VALUES ('clinic-aud', 'uid-admin-aud', 'admin@aud.local', 'CREATE', 'patients', 'pat-aud-1', 'sha1', 'GENESIS', 'chain-hash-1', '2026-12-14T11:00:00Z');
COMMIT;`
    );

    // RED PROOF: Direct UPDATE and DELETE attempts on audit_logs & audit_hash_chain EVEN AS SUPERUSER (postgres) MUST BE REJECTED by immutability trigger!
    const redUpd = runPsqlSql(dbName, "UPDATE audit_logs SET action = 'FORGED' WHERE entity_id = 'pat-aud-1';", true);
    assert.notEqual(redUpd.status, 0, 'Red proof: UPDATE on audit_logs MUST fail even as superuser');
    assert.match(redUpd.stderr, /audit_log is strictly append-only/i);

    const redDel = runPsqlSql(dbName, "DELETE FROM audit_logs WHERE entity_id = 'pat-aud-1';", true);
    assert.notEqual(redDel.status, 0, 'Red proof: DELETE on audit_logs MUST fail even as superuser');
    assert.match(redDel.stderr, /audit_log is strictly append-only/i);

    redProofLines.push('[RED_PROOF T-DB-007-A] Direct UPDATE on audit_logs rejected:');
    redProofLines.push(redUpd.stderr.trim());
    redProofLines.push('[RED_PROOF T-DB-007-B] Direct DELETE on audit_logs rejected:');
    redProofLines.push(redDel.stderr.trim());

    // pgTAP verification of immutability & automatic capture
    const tapSql = `
BEGIN;
SELECT plan(11);

SELECT throws_ok(
  $q$UPDATE audit_logs SET action = 'TAMPERED' WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Superuser UPDATE on audit_logs rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM audit_logs WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Superuser DELETE on audit_logs rejected with 42501'
);
SELECT throws_ok(
  $q$UPDATE audit_hash_chain SET entry_hash = 'forged' WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Superuser UPDATE on audit_hash_chain rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM audit_hash_chain WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Superuser DELETE on audit_hash_chain rejected with 42501'
);

-- Verify as md_role_admin under RLS
SET LOCAL app.clinic_id = 'clinic-aud';
SET LOCAL app.user_uid = 'uid-admin-aud';
SET LOCAL ROLE md_role_admin;

SELECT throws_ok(
  $q$UPDATE audit_logs SET action = 'ADMIN_TAMPER' WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Admin role UPDATE on audit_logs rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM audit_logs WHERE entity_id = 'pat-aud-1'$q$,
  '42501', NULL,
  'Admin role DELETE on audit_logs rejected with 42501'
);

-- Verify EVERY clinical/financial mutation was automatically recorded with exact actor & entity metadata!
SELECT is(
  (SELECT count(*)::INT FROM audit_logs WHERE entity_type = 'patients' AND entity_id = 'pat-aud-1' AND action = 'INSERT' AND actor_uid = 'uid-admin-aud'),
  1, 'Patient INSERT automatically recorded in audit_logs'
);
SELECT is(
  (SELECT count(*)::INT FROM audit_logs WHERE entity_type = 'patients' AND entity_id = 'pat-aud-1' AND action = 'UPDATE' AND actor_uid = 'uid-admin-aud'),
  1, 'Patient UPDATE automatically recorded in audit_logs'
);
SELECT is(
  (SELECT count(*)::INT FROM audit_logs WHERE entity_type = 'appointments' AND entity_id = 'apt-aud-1' AND action IN ('INSERT','UPDATE','DELETE')),
  3, 'Appointment INSERT/UPDATE/DELETE lifecycle recorded (3 audit entries)'
);
SELECT is(
  (SELECT count(*)::INT FROM audit_logs WHERE entity_type = 'treatments' AND entity_id = 'tr-aud-1' AND action = 'INSERT'),
  1, 'Treatment INSERT automatically recorded in audit_logs'
);
SELECT is(
  (SELECT count(*)::INT FROM audit_logs WHERE entity_type = 'financial_items' AND entity_id = 'fin-aud-1' AND action = 'INSERT'),
  1, 'Financial item INSERT automatically recorded in audit_logs'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
`;
    const tapRes = runPsqlSql(dbName, tapSql);
    const notOk = tapRes.stdout.match(/^not ok /gm) || [];
    const ok = tapRes.stdout.match(/^\s*ok \d+ -/gm) || [];
    assert.equal(notOk.length, 0, `T-DB-007 pgTAP failures:\n${tapRes.stdout}`);
    assert.equal(ok.length, 11, `Expected 11 pgTAP ok assertions, got ${ok.length}`);

    const dumpAudit = runPsqlSql(
      dbName,
      'SELECT id, clinic_id, actor_uid, actor_email, action, entity_type, entity_id FROM audit_logs ORDER BY id;'
    );

    writeArtifact(
      'psql_output.txt',
      `=== T-DB-007 AUDIT LOG IMMUTABILITY & AUTO-CAPTURE (11/11 pgTAP OK) ===\n${tapRes.stdout}\n\n=== CAPTURED AUDIT TRAIL ===\n${dumpAudit.stdout}\n`
    );
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-007 PASS_CANDIDATE: audit_logs & audit_hash_chain UPDATE/DELETE rejected (42501) for both admin & superuser; all clinical/financial mutations automatically captured (11/11 pgTAP ok, seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-007 FAILED:', err);
  process.exit(1);
});
