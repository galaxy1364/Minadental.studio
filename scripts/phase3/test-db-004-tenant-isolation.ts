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

const TENANT_TABLES = [
  'users',
  'clinics',
  'staff_members',
  'patients',
  'appointments',
  'treatments',
  'lab_orders',
  'implant_cases',
  'financial_items',
  'ledger_entries',
  'inventory_items',
  'reminders',
  'clinic_messages',
  'clinic_backups',
  'audit_logs',
  'audit_hash_chain',
  'patient_attachments',
  'storage_objects',
  'patient_consents',
  'patient_intakes',
  'idempotency_keys',
  'rate_limits',
] as const;

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db004_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);
    runPsqlSql(dbName, 'CREATE EXTENSION IF NOT EXISTS pgtap;');

    // Seed BOTH Clinic A and Clinic B across ALL 22 tenant-scoped tables (including Storage!)
    const seedDualClinics = `
-- CLINIC A
INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-A', 'کلینیک الف', 'admin@clinic-a.ir');
INSERT INTO users (uid, clinic_id, email, display_name) VALUES ('uid-A', 'clinic-A', 'admin@clinic-a.ir', 'مدیر الف');
INSERT INTO staff_members (id, clinic_id, name, email, role, share_model) VALUES ('st-A', 'clinic-A', 'دکتر الف', 'doc@a.ir', 'doctor', 'percent');
INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES ('pat-A', 'clinic-A', 'A-1001', 'بیمار کلینیک الف', '09121110001', '0012345679');
INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at)
  VALUES ('apt-A', 'clinic-A', 'pat-A', 'بیمار کلینیک الف', 'دکتر الف', 'یونیت ۱', '1405-09-20', '10:00', 30, '2026-12-11 10:00:00+03:30', '2026-12-11 10:30:00+03:30');
INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key)
  VALUES ('tr-A', 'clinic-A', 'pat-A', 'بیمار کلینیک الف', 'دکتر الف', 'ایمپلنت الف', 120000000, 0, 120000000, '1405-09-20');
INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, doctor_name, lab_name, work_type, send_date_key, due_date_key)
  VALUES ('lab-A', 'clinic-A', 'pat-A', 'بیمار کلینیک الف', 'دکتر الف', 'لابراتوار الف', 'روکش', '1405-09-20', '1405-09-25');
INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key)
  VALUES ('imp-A', 'clinic-A', 'pat-A', 'بیمار کلینیک الف', 'دکتر الف', 'Straumann', '1405-09-20', '1405-11-20', '1405-12-01', '1405-12-05', '1405-12-15');
INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
  VALUES ('fin-A', 'clinic-A', 'pat-A', 'بیمار کلینیک الف', 'installment', 'قسط الف', 20000000, '1405-10-01', 'pending');
INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, account_code, entry_type, debit_rial, credit_rial, actor_uid)
  VALUES ('clinic-A', 'tx-A', 'pat-A', '1010', 'debit', 20000000, 0, 'uid-A');
INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity) VALUES ('inv-A', 'clinic-A', 'ماده الف', 'مواد', 10, 2);
INSERT INTO reminders (id, clinic_id, title, due_date_key) VALUES ('rem-A', 'clinic-A', 'یادآور الف', '1405-09-21');
INSERT INTO clinic_messages (id, clinic_id, target_name, title, body, sent_date_key) VALUES ('msg-A', 'clinic-A', 'بیمار الف', 'پیام الف', 'متن الف', '1405-09-20');
INSERT INTO clinic_backups (id, clinic_id, label, jalali_date_key, jalali_time, created_by, payload_json) VALUES ('bkp-A', 'clinic-A', 'بکاپ الف', '1405-09-20', '09:00', 'admin@a.ir', '{}');
INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id) VALUES ('clinic-A', 'uid-A', 'admin@a.ir', 'SEED', 'patients', 'pat-A');
INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso)
  VALUES ('clinic-A', 'uid-A', 'admin@a.ir', 'SEED', 'patients', 'pat-A', 'hA', 'GENESIS', 'hash-A-1', '2026-12-14T08:00:00Z');
INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, title, date_key, data_url, created_at_iso)
  VALUES ('att-A', 'clinic-A', 'pat-A', 'بیمار الف', 'OPG-A', '1405-09-20', 'data:image/png;base64,AA==', '2026-12-14T08:00:00Z');
INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid)
  VALUES ('obj-A', 'clinic-A', 'clinic-media', 'clinic-A/opg/secret-a.jpg', 'pat-A', 'image/jpeg', 2048, 'shaA', 'uid-A');
INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, title, token, expires_at_iso, created_at_iso, created_date_key)
  VALUES ('con-A', 'clinic-A', 'pat-A', 'بیمار الف', 'رضایت الف', 'tok-con-A', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z', '1405-09-20');
INSERT INTO patient_intakes (id, clinic_id, token, expires_at_iso, created_at_iso) VALUES ('int-A', 'clinic-A', 'tok-int-A', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z');
INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, response_json, expires_at) VALUES ('idem-A', 'clinic-A', 'uid-A', 'patients', '{}', NOW() + INTERVAL '1 hour');
INSERT INTO rate_limits (scope_key, clinic_id, hits, reset_at) VALUES ('rl-A', 'clinic-A', 1, NOW() + INTERVAL '5 minutes');

-- CLINIC B (completely separate tenant!)
INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-B', 'کلینیک ب', 'admin@clinic-b.ir');
INSERT INTO users (uid, clinic_id, email, display_name) VALUES ('uid-B', 'clinic-B', 'admin@clinic-b.ir', 'مدیر ب');
INSERT INTO staff_members (id, clinic_id, name, email, role, share_model) VALUES ('st-B', 'clinic-B', 'دکتر ب', 'doc@b.ir', 'doctor', 'percent');
INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES ('pat-B', 'clinic-B', 'B-2001', 'بیمار محرمانه کلینیک ب', '09122220002', '0012345679');
INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at)
  VALUES ('apt-B', 'clinic-B', 'pat-B', 'بیمار کلینیک ب', 'دکتر ب', 'یونیت ۱', '1405-09-20', '10:00', 30, '2026-12-11 10:00:00+03:30', '2026-12-11 10:30:00+03:30');
INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key)
  VALUES ('tr-B', 'clinic-B', 'pat-B', 'بیمار کلینیک ب', 'دکتر ب', 'ایمپلنت ب', 150000000, 0, 150000000, '1405-09-20');
INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, doctor_name, lab_name, work_type, send_date_key, due_date_key)
  VALUES ('lab-B', 'clinic-B', 'pat-B', 'بیمار کلینیک ب', 'دکتر ب', 'لابراتوار ب', 'روکش', '1405-09-20', '1405-09-25');
INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key)
  VALUES ('imp-B', 'clinic-B', 'pat-B', 'بیمار کلینیک ب', 'دکتر ب', 'Nobel', '1405-09-20', '1405-11-20', '1405-12-01', '1405-12-05', '1405-12-15');
INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
  VALUES ('fin-B', 'clinic-B', 'pat-B', 'بیمار کلینیک ب', 'installment', 'قسط ب', 35000000, '1405-10-01', 'pending');
INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, account_code, entry_type, debit_rial, credit_rial, actor_uid)
  VALUES ('clinic-B', 'tx-B', 'pat-B', '1010', 'debit', 35000000, 0, 'uid-B');
INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity) VALUES ('inv-B', 'clinic-B', 'ماده ب', 'مواد', 15, 3);
INSERT INTO reminders (id, clinic_id, title, due_date_key) VALUES ('rem-B', 'clinic-B', 'یادآور ب', '1405-09-21');
INSERT INTO clinic_messages (id, clinic_id, target_name, title, body, sent_date_key) VALUES ('msg-B', 'clinic-B', 'بیمار ب', 'پیام ب', 'متن ب', '1405-09-20');
INSERT INTO clinic_backups (id, clinic_id, label, jalali_date_key, jalali_time, created_by, payload_json) VALUES ('bkp-B', 'clinic-B', 'بکاپ ب', '1405-09-20', '09:00', 'admin@b.ir', '{}');
INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id) VALUES ('clinic-B', 'uid-B', 'admin@b.ir', 'SEED', 'patients', 'pat-B');
INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso)
  VALUES ('clinic-B', 'uid-B', 'admin@b.ir', 'SEED', 'patients', 'pat-B', 'hB', 'GENESIS', 'hash-B-1', '2026-12-14T08:00:00Z');
INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, title, date_key, data_url, created_at_iso)
  VALUES ('att-B', 'clinic-B', 'pat-B', 'بیمار ب', 'OPG-B', '1405-09-20', 'data:image/png;base64,BB==', '2026-12-14T08:00:00Z');
INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid)
  VALUES ('obj-B', 'clinic-B', 'clinic-media', 'clinic-B/opg/secret-b.jpg', 'pat-B', 'image/jpeg', 4096, 'shaB', 'uid-B');
INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, title, token, expires_at_iso, created_at_iso, created_date_key)
  VALUES ('con-B', 'clinic-B', 'pat-B', 'بیمار ب', 'رضایت ب', 'tok-con-B', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z', '1405-09-20');
INSERT INTO patient_intakes (id, clinic_id, token, expires_at_iso, created_at_iso) VALUES ('int-B', 'clinic-B', 'tok-int-B', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z');
INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, response_json, expires_at) VALUES ('idem-B', 'clinic-B', 'uid-B', 'patients', '{}', NOW() + INTERVAL '1 hour');
INSERT INTO rate_limits (scope_key, clinic_id, hits, reset_at) VALUES ('rl-B', 'clinic-B', 1, NOW() + INTERVAL '5 minutes');
`;
    runPsqlSql(dbName, seedDualClinics);

    // RED PROOF: Without RLS (superuser postgres), both clinic-A and clinic-B rows exist in DB, proving isolation is genuinely enforced by RLS rather than missing data!
    const redSuper = runPsqlSql(dbName, "SELECT count(*) FROM patients WHERE clinic_id = 'clinic-B';");
    assert.match(redSuper.stdout, /\b1\b/);
    redProofLines.push('[RED_PROOF T-DB-004] Confirmed Clinic B data physically exists in DB before RLS check (count=1):');
    redProofLines.push(redSuper.stdout.trim());

    // Build pgTAP multi-tenant isolation test suite:
    //  - 22 tables: Clinic A admin sees 0 rows of Clinic B
    //  - 22 tables: Clinic B admin sees 0 rows of Clinic A
    //  - Cross-tenant write attacks: Clinic A cannot INSERT into Clinic B (patients + storage_objects), cannot UPDATE Clinic B patient/storage, cannot DELETE Clinic B patient/storage
    //  - Storage path-spoofing attack: Clinic A cannot INSERT storage_objects with clinic_id='clinic-A' and object_path='clinic-B/steal.jpg'!
    //  - Fail-closed test: missing app.clinic_id returns 0 rows!
    const totalAssertions = TENANT_TABLES.length * 2 + 8;
    const tapLines: string[] = ['BEGIN;', `SELECT plan(${totalAssertions});`];

    // 1. Clinic A admin cannot see ANY row of Clinic B across all 22 tables (including storage_objects)
    tapLines.push("SET LOCAL app.clinic_id = 'clinic-A';");
    tapLines.push("SET LOCAL app.user_uid = 'uid-A';");
    tapLines.push('SET LOCAL ROLE md_role_admin;');
    for (const tbl of TENANT_TABLES) {
      tapLines.push(
        `SELECT is((SELECT count(*)::INT FROM ${tbl} WHERE clinic_id = 'clinic-B'), 0, '[ISOLATION A->B] Clinic A sees 0 rows of Clinic B in ${tbl}');`
      );
    }

    // 2. Cross-tenant write & storage path-spoofing attacks from Clinic A
    tapLines.push(`
SELECT throws_ok(
  $q$INSERT INTO patients (id, clinic_id, file_number, full_name, phone) VALUES ('pat-evil', 'clinic-B', '999', 'نفوذ', '09120000000')$q$,
  '42501', NULL,
  '[ISOLATION A->B] Clinic A blocked from INSERT into Clinic B patients'
);
SELECT throws_ok(
  $q$INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid) VALUES ('obj-evil-1', 'clinic-B', 'clinic-media', 'clinic-B/opg/evil.jpg', 'pat-B', 'image/jpeg', 100, 'aa', 'uid-A')$q$,
  '42501', NULL,
  '[ISOLATION A->B] Clinic A blocked from INSERT into Clinic B storage_objects'
);
SELECT throws_ok(
  $q$INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid) VALUES ('obj-evil-2', 'clinic-A', 'clinic-media', 'clinic-B/opg/spoof.jpg', 'pat-A', 'image/jpeg', 100, 'aa', 'uid-A')$q$,
  '42501', NULL,
  '[ISOLATION STORAGE PATH] Clinic A blocked from path-spoofing clinic-B/ prefix in storage_objects'
);
WITH upd AS (UPDATE patients SET full_name = 'HACKED' WHERE id = 'pat-B' RETURNING id)
  SELECT is((SELECT count(*)::INT FROM upd), 0, '[ISOLATION A->B] Clinic A UPDATE on Clinic B patient affects 0 rows');
WITH del AS (DELETE FROM storage_objects WHERE id = 'obj-B' RETURNING id)
  SELECT is((SELECT count(*)::INT FROM del), 0, '[ISOLATION A->B] Clinic A DELETE on Clinic B storage_object affects 0 rows');
`);

    // 3. Switch to Clinic B admin -> sees 0 rows of Clinic A across all 22 tables, AND confirms Clinic B data is completely intact!
    tapLines.push('RESET ROLE;');
    tapLines.push("SET LOCAL app.clinic_id = 'clinic-B';");
    tapLines.push("SET LOCAL app.user_uid = 'uid-B';");
    tapLines.push('SET LOCAL ROLE md_role_admin;');
    for (const tbl of TENANT_TABLES) {
      tapLines.push(
        `SELECT is((SELECT count(*)::INT FROM ${tbl} WHERE clinic_id = 'clinic-A'), 0, '[ISOLATION B->A] Clinic B sees 0 rows of Clinic A in ${tbl}');`
      );
    }
    tapLines.push(`
SELECT is((SELECT full_name FROM patients WHERE id = 'pat-B'), 'بیمار محرمانه کلینیک ب', '[INTEGRITY] Clinic B patient untouched after Clinic A attack');
SELECT is((SELECT object_path FROM storage_objects WHERE id = 'obj-B'), 'clinic-B/opg/secret-b.jpg', '[INTEGRITY] Clinic B storage object untouched after Clinic A attack');
`);

    // 4. Fail-closed test: unset app.clinic_id -> sees 0 rows!
    tapLines.push("SET LOCAL app.clinic_id = '';");
    tapLines.push(
      "SELECT is((SELECT count(*)::INT FROM patients) + (SELECT count(*)::INT FROM storage_objects), 0, '[FAIL-CLOSED] Empty app.clinic_id returns 0 rows');"
    );

    tapLines.push('RESET ROLE;');
    tapLines.push('SELECT * FROM finish();');
    tapLines.push('ROLLBACK;');

    const tapRes = runPsqlSql(dbName, tapLines.join('\n'));
    const notOk = tapRes.stdout.match(/^not ok /gm) || [];
    const ok = tapRes.stdout.match(/^\s*ok \d+ -/gm) || [];

    assert.equal(notOk.length, 0, `Tenant isolation failures:\n${tapRes.stdout}`);
    assert.equal(ok.length, totalAssertions, `Expected ${totalAssertions} ok assertions, got ${ok.length}`);

    writeArtifact('psql_output.txt', `=== T-DB-004 MULTI-TENANT ISOLATION (TABLES + STORAGE) ===\n${tapRes.stdout}\n`);
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-004 PASS_CANDIDATE: Complete bidirectional Clinic A <-> Clinic B isolation verified across all ${TENANT_TABLES.length} tables + Storage path-prefix enforcement (${totalAssertions}/${totalAssertions} pgTAP ok, seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-004 FAILED:', err);
  process.exit(1);
});
