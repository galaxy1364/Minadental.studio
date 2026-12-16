import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyAllUpMigrations,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

type RoleKey = 'admin' | 'doctor' | 'secretary' | 'patient';
type OpKey = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

interface TableRlsSpec {
  table: string;
  pkCol: string;
  existingPkSql: string;
  insertSql: string;
  updateSql: string;
  deleteSql: string;
  matrix: Record<RoleKey, Record<OpKey, boolean>>;
}

const ROLES: Array<{ key: RoleKey; pgRole: string; fa: string }> = [
  { key: 'admin', pgRole: 'md_role_admin', fa: 'مدیر' },
  { key: 'doctor', pgRole: 'md_role_doctor', fa: 'پزشک' },
  { key: 'secretary', pgRole: 'md_role_secretary', fa: 'منشی' },
  { key: 'patient', pgRole: 'md_role_patient', fa: 'بیمار' },
];

const OPS: OpKey[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

function perm(s: boolean, i: boolean, u: boolean, d: boolean): Record<OpKey, boolean> {
  return { SELECT: s, INSERT: i, UPDATE: u, DELETE: d };
}

// Authoritative 23 tables x 4 roles x 4 ops = 368-cell RBAC + RLS matrix (0 empty cells)
const RLS_MATRIX_SPECS: TableRlsSpec[] = [
  {
    table: 'schema_migrations',
    pkCol: 'version',
    existingPkSql: "'0001'",
    insertSql: "INSERT INTO schema_migrations (version) VALUES ('9999')",
    updateSql: "UPDATE schema_migrations SET applied_at = NOW() WHERE version = '0001'",
    deleteSql: "DELETE FROM schema_migrations WHERE version = '0001'",
    matrix: {
      admin: perm(true, false, false, false),
      doctor: perm(false, false, false, false),
      secretary: perm(false, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'users',
    pkCol: 'uid',
    existingPkSql: "'uid-pat-a1'",
    insertSql: "INSERT INTO users (uid, clinic_id, email, display_name) VALUES ('uid-new-test', 'clinic-a', 'new@a.local', 'کاربر تست')",
    updateSql: "UPDATE users SET display_name = 'ویرایش شد' WHERE uid = 'uid-pat-a1'",
    deleteSql: "DELETE FROM users WHERE uid = 'uid-pat-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, false, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'clinics',
    pkCol: 'clinic_id',
    existingPkSql: "'clinic-a'",
    insertSql: "INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-a-sub', 'کلینیک فرعی', 'sub@a.local')",
    updateSql: "UPDATE clinics SET clinic_name = 'کلینیک الف ویرایش' WHERE clinic_id = 'clinic-a'",
    deleteSql: "DELETE FROM clinics WHERE clinic_id = 'clinic-a'",
    // Note: INSERT checks clinic_id = md_current_clinic_id(), so admin INSERT uses clinic-a after deleting or tested via unique temp row? Wait: clinics.clinic_id is UNIQUE! Let's handle clinics INSERT cleanly in SQL block below.
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'staff_members',
    pkCol: 'id',
    existingPkSql: "'staff-a1'",
    insertSql: "INSERT INTO staff_members (id, clinic_id, name, email, role, share_model) VALUES ('staff-new', 'clinic-a', 'پرسنل جدید', 'staffnew@a.local', 'secretary', 'fixed')",
    updateSql: "UPDATE staff_members SET name = 'دکتر ویرایش' WHERE id = 'staff-a1'",
    deleteSql: "DELETE FROM staff_members WHERE id = 'staff-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'patients',
    pkCol: 'id',
    existingPkSql: "'pat-a1'",
    insertSql: "INSERT INTO patients (id, clinic_id, file_number, full_name, phone) VALUES ('pat-new', 'clinic-a', '9001', 'بیمار جدید', '09121112233')",
    updateSql: "UPDATE patients SET notes = 'یادداشت جدید' WHERE id = 'pat-a1'",
    deleteSql: "DELETE FROM patients WHERE id = 'pat-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, true, false),
      secretary: perm(true, true, true, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'appointments',
    pkCol: 'id',
    existingPkSql: "'apt-a1'",
    insertSql:
      "INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at) VALUES ('apt-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'یونیت ۱', '1405-09-20', '14:00', 30, '2026-12-11 14:00:00+03:30', '2026-12-11 14:30:00+03:30')",
    updateSql: "UPDATE appointments SET status = 'confirmed' WHERE id = 'apt-a1'",
    deleteSql: "DELETE FROM appointments WHERE id = 'apt-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, true, false),
      secretary: perm(true, true, true, true),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'treatments',
    pkCol: 'id',
    existingPkSql: "'tr-a1'",
    insertSql: "INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key) VALUES ('tr-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'ترمیم', 1000000, 0, 1000000, '1405-09-20')",
    updateSql: "UPDATE treatments SET notes = 'توضیح درمان' WHERE id = 'tr-a1'",
    deleteSql: "DELETE FROM treatments WHERE id = 'tr-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, false, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'lab_orders',
    pkCol: 'id',
    existingPkSql: "'lab-a1'",
    insertSql: "INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, doctor_name, lab_name, work_type, send_date_key, due_date_key) VALUES ('lab-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'لابراتوار پارس', 'زیرکونیا', '1405-09-20', '1405-09-25')",
    updateSql: "UPDATE lab_orders SET stage = 'received' WHERE id = 'lab-a1'",
    deleteSql: "DELETE FROM lab_orders WHERE id = 'lab-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, true, true, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'implant_cases',
    pkCol: 'id',
    existingPkSql: "'imp-a1'",
    insertSql: "INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key) VALUES ('imp-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'Straumann', '1405-09-20', '1405-11-20', '1405-12-01', '1405-12-05', '1405-12-15')",
    updateSql: "UPDATE implant_cases SET stage = 'healing' WHERE id = 'imp-a1'",
    deleteSql: "DELETE FROM implant_cases WHERE id = 'imp-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, false, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'financial_items',
    pkCol: 'id',
    existingPkSql: "'fin-a1'",
    insertSql: "INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status) VALUES ('fin-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'installment', 'قسط ۲', 5000000, '1405-10-01', 'pending')",
    updateSql: "UPDATE financial_items SET notes = 'یادآوری ارسال شد' WHERE id = 'fin-a1'",
    deleteSql: "DELETE FROM financial_items WHERE id = 'fin-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, true, true, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'ledger_entries',
    pkCol: 'transaction_id',
    existingPkSql: "'tx-a1'",
    insertSql: "INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, account_code, entry_type, debit_rial, credit_rial, actor_uid) VALUES ('clinic-a', 'tx-new', 'pat-a1', '1010', 'debit', 5000000, 0, 'uid-admin-a')",
    updateSql: "UPDATE ledger_entries SET debit_rial = 1 WHERE transaction_id = 'tx-a1'",
    deleteSql: "DELETE FROM ledger_entries WHERE transaction_id = 'tx-a1'",
    matrix: {
      admin: perm(true, true, false, false),
      doctor: perm(true, false, false, false),
      secretary: perm(true, true, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'inventory_items',
    pkCol: 'id',
    existingPkSql: "'inv-a1'",
    insertSql: "INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity) VALUES ('inv-new', 'clinic-a', 'دستکش نیتریل', 'مصرفی', 50, 10)",
    updateSql: "UPDATE inventory_items SET quantity = 25 WHERE id = 'inv-a1'",
    deleteSql: "DELETE FROM inventory_items WHERE id = 'inv-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, true, true, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'reminders',
    pkCol: 'id',
    existingPkSql: "'rem-a1'",
    insertSql: "INSERT INTO reminders (id, clinic_id, title, due_date_key) VALUES ('rem-new', 'clinic-a', 'پیگیری بیمار', '1405-09-22')",
    updateSql: "UPDATE reminders SET done = true WHERE id = 'rem-a1'",
    deleteSql: "DELETE FROM reminders WHERE id = 'rem-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, true, true, true),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'clinic_messages',
    pkCol: 'id',
    existingPkSql: "'msg-a1'",
    insertSql: "INSERT INTO clinic_messages (id, clinic_id, target_name, title, body, sent_date_key) VALUES ('msg-new', 'clinic-a', 'بیمار الف', 'یادآوری', 'نوبت فردا', '1405-09-20')",
    updateSql: "UPDATE clinic_messages SET status = 'delivered' WHERE id = 'msg-a1'",
    deleteSql: "DELETE FROM clinic_messages WHERE id = 'msg-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, true, true, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'clinic_backups',
    pkCol: 'id',
    existingPkSql: "'bkp-a1'",
    insertSql: "INSERT INTO clinic_backups (id, clinic_id, label, jalali_date_key, jalali_time, created_by, payload_json) VALUES ('bkp-new', 'clinic-a', 'بکاپ روزانه', '1405-09-20', '12:00', 'admin@a.local', '{}')",
    updateSql: "UPDATE clinic_backups SET label = 'بکاپ تأییدشده' WHERE id = 'bkp-a1'",
    deleteSql: "DELETE FROM clinic_backups WHERE id = 'bkp-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(false, false, false, false),
      secretary: perm(false, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'audit_logs',
    pkCol: 'entity_id',
    existingPkSql: "'seed-a1'",
    insertSql: "INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id) VALUES ('clinic-a', 'uid-test', 'test@a.local', 'READ', 'patients', 'pat-a1')",
    updateSql: "UPDATE audit_logs SET action = 'TAMPERED' WHERE entity_id = 'seed-a1'",
    deleteSql: "DELETE FROM audit_logs WHERE entity_id = 'seed-a1'",
    matrix: {
      admin: perm(true, true, false, false),
      doctor: perm(false, true, false, false),
      secretary: perm(false, true, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'audit_hash_chain',
    pkCol: 'entity_id',
    existingPkSql: "'chain-a1'",
    insertSql: "INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso) VALUES ('clinic-a', 'uid-admin-a', 'admin@a.local', 'CREATE', 'patients', 'pat-new', 'a1', 'prev1', 'hash-new-001', '2026-12-14T10:00:00Z')",
    updateSql: "UPDATE audit_hash_chain SET action = 'TAMPERED' WHERE entity_id = 'chain-a1'",
    deleteSql: "DELETE FROM audit_hash_chain WHERE entity_id = 'chain-a1'",
    matrix: {
      admin: perm(true, true, false, false),
      doctor: perm(false, false, false, false),
      secretary: perm(false, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'patient_attachments',
    pkCol: 'id',
    existingPkSql: "'att-a1'",
    insertSql: "INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, title, date_key, data_url, created_at_iso) VALUES ('att-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'OPG', '1405-09-20', 'data:image/png;base64,AA==', '2026-12-14T10:00:00Z')",
    updateSql: "UPDATE patient_attachments SET notes = 'توضیح تصویر' WHERE id = 'att-a1'",
    deleteSql: "DELETE FROM patient_attachments WHERE id = 'att-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, true, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'storage_objects',
    pkCol: 'id',
    existingPkSql: "'obj-a1'",
    insertSql: "INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid) VALUES ('obj-new', 'clinic-a', 'clinic-media', 'clinic-a/opg/new.jpg', 'pat-a1', 'image/jpeg', 12345, 'deadbeef', 'uid-admin-a')",
    updateSql: "UPDATE storage_objects SET mime_type = 'image/png' WHERE id = 'obj-a1'",
    deleteSql: "DELETE FROM storage_objects WHERE id = 'obj-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, false, false),
      secretary: perm(true, true, false, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'patient_consents',
    pkCol: 'id',
    existingPkSql: "'con-a1'",
    insertSql: "INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, title, token, expires_at_iso, created_at_iso, created_date_key) VALUES ('con-new', 'clinic-a', 'pat-a1', 'بیمار الف', 'رضایت‌نامه ایمپلنت', 'tok-con-new', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z', '1405-09-23')",
    updateSql: "UPDATE patient_consents SET status = 'signed' WHERE id = 'con-a1'",
    deleteSql: "DELETE FROM patient_consents WHERE id = 'con-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, true, false),
      secretary: perm(true, true, true, false),
      patient: perm(true, false, false, false),
    },
  },
  {
    table: 'patient_intakes',
    pkCol: 'id',
    existingPkSql: "'int-a1'",
    insertSql: "INSERT INTO patient_intakes (id, clinic_id, token, expires_at_iso, created_at_iso) VALUES ('int-new', 'clinic-a', 'tok-int-new', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z')",
    updateSql: "UPDATE patient_intakes SET status = 'submitted' WHERE id = 'int-a1'",
    deleteSql: "DELETE FROM patient_intakes WHERE id = 'int-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, false, false, false),
      secretary: perm(true, true, true, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'idempotency_keys',
    pkCol: 'scope_key',
    existingPkSql: "'idem-a1'",
    insertSql: "INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, response_json, expires_at) VALUES ('idem-new', 'clinic-a', 'uid-admin-a', 'patients', '{}', NOW() + INTERVAL '1 hour')",
    updateSql: "UPDATE idempotency_keys SET status_code = 201 WHERE scope_key = 'idem-a1'",
    deleteSql: "DELETE FROM idempotency_keys WHERE scope_key = 'idem-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(true, true, false, false),
      secretary: perm(true, true, false, false),
      patient: perm(false, false, false, false),
    },
  },
  {
    table: 'rate_limits',
    pkCol: 'scope_key',
    existingPkSql: "'rl-a1'",
    insertSql: "INSERT INTO rate_limits (scope_key, clinic_id, hits, reset_at) VALUES ('rl-new', 'clinic-a', 1, NOW() + INTERVAL '5 minutes')",
    updateSql: "UPDATE rate_limits SET hits = 2 WHERE scope_key = 'rl-a1'",
    deleteSql: "DELETE FROM rate_limits WHERE scope_key = 'rl-a1'",
    matrix: {
      admin: perm(true, true, true, true),
      doctor: perm(false, false, false, false),
      secretary: perm(false, false, false, false),
      patient: perm(false, false, false, false),
    },
  },
];

function escapeDollar(sqlStr: string): string {
  return `$q$${sqlStr}$q$`;
}

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db003_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);

    // Install real pgTAP 1.2.0 extension!
    runPsqlSql(dbName, 'CREATE EXTENSION IF NOT EXISTS pgtap;');

    // Seed baseline rows for clinic-a across all 23 tables (as postgres owner before role testing)
    const seedSql = `
INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-a', 'کلینیک الف', 'admin@a.local');
INSERT INTO users (uid, clinic_id, email, display_name) VALUES ('uid-pat-a1', 'clinic-a', 'pat@a.local', 'بیمار الف');
INSERT INTO staff_members (id, clinic_id, name, email, role, share_model) VALUES ('staff-a1', 'clinic-a', 'دکتر الف', 'doc@a.local', 'doctor', 'percent');
INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id) VALUES ('pat-a1', 'clinic-a', '1001', 'بیمار الف', '09120000001', '0012345679');
INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at)
  VALUES ('apt-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'یونیت ۱', '1405-09-20', '10:00', 30, '2026-12-11 10:00:00+03:30', '2026-12-11 10:30:00+03:30');
INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key)
  VALUES ('tr-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'عصب‌کشی', 50000000, 0, 50000000, '1405-09-20');
INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, doctor_name, lab_name, work_type, send_date_key, due_date_key)
  VALUES ('lab-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'لابراتوار پارس', 'روکش', '1405-09-20', '1405-09-25');
INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key)
  VALUES ('imp-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'دکتر الف', 'Osstem', '1405-09-20', '1405-11-20', '1405-12-01', '1405-12-05', '1405-12-15');
INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
  VALUES ('fin-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'installment', 'قسط ۱', 10000000, '1405-09-28', 'pending');
INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, account_code, entry_type, debit_rial, credit_rial, actor_uid)
  VALUES ('clinic-a', 'tx-a1', 'pat-a1', '1010', 'debit', 10000000, 0, 'uid-admin-a');
INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity)
  VALUES ('inv-a1', 'clinic-a', 'کامپوزیت A2', 'مواد', 20, 5);
INSERT INTO reminders (id, clinic_id, title, due_date_key) VALUES ('rem-a1', 'clinic-a', 'تماس با بیمار', '1405-09-21');
INSERT INTO clinic_messages (id, clinic_id, target_name, title, body, sent_date_key) VALUES ('msg-a1', 'clinic-a', 'بیمار الف', 'خوش‌آمد', 'متن پیام', '1405-09-20');
INSERT INTO clinic_backups (id, clinic_id, label, jalali_date_key, jalali_time, created_by, payload_json) VALUES ('bkp-a1', 'clinic-a', 'بکاپ پایه', '1405-09-20', '09:00', 'admin@a.local', '{}');
INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id) VALUES ('clinic-a', 'uid-admin-a', 'admin@a.local', 'SEED', 'patients', 'seed-a1');
INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso)
  VALUES ('clinic-a', 'uid-admin-a', 'admin@a.local', 'SEED', 'patients', 'chain-a1', 'h0', 'GENESIS', 'entry-hash-a1', '2026-12-14T08:00:00Z');
INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, title, date_key, data_url, created_at_iso)
  VALUES ('att-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'OPG پایه', '1405-09-20', 'data:image/png;base64,AA==', '2026-12-14T08:00:00Z');
INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid)
  VALUES ('obj-a1', 'clinic-a', 'clinic-media', 'clinic-a/opg/a1.jpg', 'pat-a1', 'image/jpeg', 4096, 'abc123', 'uid-admin-a');
INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, title, token, expires_at_iso, created_at_iso, created_date_key)
  VALUES ('con-a1', 'clinic-a', 'pat-a1', 'بیمار الف', 'رضایت‌نامه عمومی', 'tok-con-a1', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z', '1405-09-20');
INSERT INTO patient_intakes (id, clinic_id, token, expires_at_iso, created_at_iso)
  VALUES ('int-a1', 'clinic-a', 'tok-int-a1', '2026-12-20T00:00:00Z', '2026-12-14T00:00:00Z');
INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, response_json, expires_at)
  VALUES ('idem-a1', 'clinic-a', 'uid-admin-a', 'patients', '{}', NOW() + INTERVAL '1 hour');
INSERT INTO rate_limits (scope_key, clinic_id, hits, reset_at)
  VALUES ('rl-a1', 'clinic-a', 1, NOW() + INTERVAL '5 minutes');
`;
    runPsqlSql(dbName, seedSql);

    // RED PROOF: Temporarily create a table without RLS inside a rolled-back transaction and verify pgTAP detects it!
    const redPgTap = runPsqlSql(
      dbName,
      `BEGIN;
SELECT plan(1);
CREATE TABLE public.rogue_unprotected_table (id INT);
SELECT is(
  (SELECT count(*)::INT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)),
  0,
  'Red proof: table without RLS MUST fail pgTAP check'
);
ROLLBACK;`
    );
    assert.match(redPgTap.stdout, /not ok 1 - Red proof: table without RLS MUST fail pgTAP check/);
    redProofLines.push('[RED_PROOF T-DB-003] pgTAP caught an unprotected table without RLS:');
    redProofLines.push(redPgTap.stdout.trim());

    // Verify our spec list covers 100% of tables in public (zero missing tables!)
    const dbTablesRes = runPsqlSql(
      dbName,
      "SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname = 'public';"
    );
    const dbTablesLine = dbTablesRes.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.includes('appointments') && l.includes('patients'));
    assert.ok(dbTablesLine, 'Failed to enumerate public tables');
    const actualTables = dbTablesLine.split(',').sort();
    const specTables = RLS_MATRIX_SPECS.map((s) => s.table).sort();
    assert.deepEqual(specTables, actualTables, 'RLS matrix spec must cover 100% of public tables with zero gaps');

    // Build real pgTAP test script covering:
    //  - 1 assertion: zero tables without forced RLS
    //  - 1 assertion: exact table count = 23
    //  - 23 tables x 4 roles x 4 ops = 368 cell assertions (each running live SQL under SET LOCAL ROLE inside an isolated subtransaction!)
    const totalTests = 2 + RLS_MATRIX_SPECS.length * ROLES.length * OPS.length;
    const tapLines: string[] = [];

    tapLines.push('BEGIN;');
    tapLines.push(`SELECT plan(${totalTests});`);
    tapLines.push(`
SELECT is(
  (SELECT count(*)::INT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)),
  0,
  'Zero public tables without ENABLE + FORCE ROW LEVEL SECURITY'
);
SELECT is(
  (SELECT count(*)::INT FROM pg_tables WHERE schemaname = 'public'),
  ${RLS_MATRIX_SPECS.length},
  'All ${RLS_MATRIX_SPECS.length} public tables present and accounted for in RLS matrix'
);
`);

    // Helper PL/pgSQL function to execute any cell under a role inside an isolated subtransaction (auto-rolled-back via custom sentinel exception so data stays pristine across all 368 tests!)
    tapLines.push(`
CREATE OR REPLACE FUNCTION pg_temp.eval_rls_cell(
  p_role TEXT,
  p_clinic_id TEXT,
  p_user_uid TEXT,
  p_patient_id TEXT,
  p_op TEXT,
  p_table TEXT,
  p_sql TEXT
) RETURNS TEXT
LANGUAGE plpgsql
AS $fn$
DECLARE
  v_cnt INT := 0;
  v_rows INT := 0;
  v_outcome TEXT := 'UNKNOWN';
BEGIN
  BEGIN
    PERFORM set_config('app.clinic_id', p_clinic_id, true);
    PERFORM set_config('app.user_uid', p_user_uid, true);
    PERFORM set_config('app.patient_id', p_patient_id, true);
    EXECUTE format('SET LOCAL ROLE %I', p_role);

    IF p_op = 'SELECT' THEN
      EXECUTE p_sql INTO v_cnt;
      IF v_cnt > 0 THEN
        v_outcome := 'ALLOW';
      ELSE
        v_outcome := 'DENY';
      END IF;
    ELSE
      IF p_table = 'clinics' AND p_op = 'INSERT' THEN
        -- clinics.clinic_id is unique; delete own clinic first inside this rolled-back subtransaction so admin INSERT tests RLS policy cleanly
        BEGIN
          DELETE FROM clinics WHERE clinic_id = p_clinic_id;
        EXCEPTION WHEN insufficient_privilege THEN
          NULL;
        END;
      END IF;
      EXECUTE p_sql;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows > 0 THEN
        v_outcome := 'ALLOW';
      ELSE
        v_outcome := 'DENY';
      END IF;
    END IF;

    -- Always rollback mutations inside subtransaction so subsequent matrix cells see identical clean state
    RAISE EXCEPTION '__MD_CELL_SENTINEL__:%', v_outcome USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM LIKE '__MD_CELL_SENTINEL__:%' THEN
        RETURN substring(SQLERRM FROM length('__MD_CELL_SENTINEL__:') + 1);
      END IF;
      RAISE;
    WHEN insufficient_privilege THEN
      RETURN 'DENY';
  END;
END;
$fn$;
`);

    const matrixMdLines: string[] = [
      '# MinaDental Phase 3 — Complete PostgreSQL pgTAP RLS Matrix',
      '',
      `- Tables covered: **${RLS_MATRIX_SPECS.length} / ${RLS_MATRIX_SPECS.length} (100%)**`,
      `- Tables without RLS: **0**`,
      `- Matrix cells tested: **${RLS_MATRIX_SPECS.length * 4 * 4} (0 empty cells)**`,
      '',
      '| Table | admin (S/I/U/D) | doctor (S/I/U/D) | secretary (S/I/U/D) | patient (S/I/U/D) |',
      '|---|---|---|---|---|',
    ];

    for (const spec of RLS_MATRIX_SPECS) {
      const rowCells: string[] = [`\`${spec.table}\``];
      for (const role of ROLES) {
        const flags: string[] = [];
        for (const op of OPS) {
          const allowed = spec.matrix[role.key][op];
          flags.push(allowed ? 'ALLOW' : 'DENY');
          const expected = allowed ? 'ALLOW' : 'DENY';
          let stmt: string;
          if (op === 'SELECT') {
            stmt = `SELECT count(*)::INT FROM ${spec.table}`;
          } else if (op === 'INSERT') {
            stmt =
              spec.table === 'clinics'
                ? "INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-a', 'کلینیک الف مجدد', 'admin@a.local')"
                : spec.insertSql;
          } else if (op === 'UPDATE') {
            stmt = spec.updateSql;
          } else {
            stmt = spec.deleteSql;
          }

          const desc = `[RLS] ${spec.table} x ${role.key}(${role.fa}) x ${op} => ${expected}`;
          tapLines.push(
            `SELECT is(pg_temp.eval_rls_cell('${role.pgRole}', 'clinic-a', 'uid-pat-a1', 'pat-a1', '${op}', '${spec.table}', ${escapeDollar(stmt)}), '${expected}', ${escapeDollar(desc)});`
          );
        }
        rowCells.push(flags.join(' / '));
      }
      matrixMdLines.push(`| ${rowCells.join(' | ')} |`);
    }

    tapLines.push('SELECT * FROM finish();');
    tapLines.push('ROLLBACK;');

    const tapSql = tapLines.join('\n');
    const tapRes = runPsqlSql(dbName, tapSql);

    // Assert ZERO "not ok" lines and exact plan completion!
    const notOkMatches = tapRes.stdout.match(/^not ok /gm) || [];
    const okMatches = tapRes.stdout.match(/^\s*ok \d+ -/gm) || [];

    assert.equal(
      notOkMatches.length,
      0,
      `pgTAP RLS matrix had ${notOkMatches.length} failures:\n${tapRes.stdout.split('\n').filter((l) => l.includes('not ok') || l.includes('#')).join('\n')}`
    );
    assert.equal(
      okMatches.length,
      totalTests,
      `Expected ${totalTests} pgTAP ok assertions, got ${okMatches.length}`
    );

    // Save durable RLS matrix doc + run artifacts
    const docsDbDir = path.resolve(process.cwd(), 'docs/db');
    fs.mkdirSync(docsDbDir, { recursive: true });
    fs.writeFileSync(path.join(docsDbDir, 'rls-matrix.md'), matrixMdLines.join('\n') + '\n', 'utf8');

    writeArtifact('rls_matrix.txt', matrixMdLines.join('\n') + '\n');
    writeArtifact('psql_output.txt', `=== RAW pgTAP RLS OUTPUT (${totalTests}/${totalTests} OK) ===\n${tapRes.stdout}\n\n=== RLS MATRIX SUMMARY ===\n${matrixMdLines.join('\n')}\n`);
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-003 PASS_CANDIDATE: pgTAP RLS matrix 100% verified — ${RLS_MATRIX_SPECS.length} tables x 4 roles x 4 ops = ${RLS_MATRIX_SPECS.length * 16} cells (${totalTests}/${totalTests} pgTAP ok, 0 empty cells, 0 tables without RLS, seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-003 FAILED:', err);
  process.exit(1);
});
