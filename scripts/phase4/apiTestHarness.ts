import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  ensureLocalPostgresRunning,
  PG_HOST,
  PG_PORT,
  PG_USER,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from '../phase3/pgLocalHelper.ts';
import { signStaffSessionToken } from '../../src/lib/staffSession.ts';

export const APP_SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE clinics (
  id SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL UNIQUE,
  clinic_name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  services_json TEXT NOT NULL DEFAULT '[]',
  labs_json TEXT NOT NULL DEFAULT '[]',
  reminder_prefs_json TEXT NOT NULL DEFAULT '{}',
  next_file_number INTEGER NOT NULL DEFAULT 1050,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE staff_members (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  share_model TEXT NOT NULL,
  share_percent INTEGER NOT NULL DEFAULT 50,
  fixed_surgery_fee INTEGER NOT NULL DEFAULT 0,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX staff_clinic_email_idx ON staff_members (clinic_id, email);

CREATE TABLE patients (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  file_number TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  secondary_phone TEXT NOT NULL DEFAULT '',
  national_id TEXT NOT NULL DEFAULT '',
  birth_year TEXT NOT NULL DEFAULT '',
  medical_alerts TEXT NOT NULL DEFAULT 'ندارد',
  notes TEXT NOT NULL DEFAULT '',
  created_by_uid TEXT NOT NULL DEFAULT '',
  is_locked BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX patients_clinic_updated_idx ON patients (clinic_id, updated_at);
CREATE INDEX patients_clinic_archived_updated_idx ON patients (clinic_id, archived_at, updated_at, id);
CREATE INDEX patients_clinic_file_idx ON patients (clinic_id, file_number);
CREATE INDEX patients_clinic_phone_idx ON patients (clinic_id, phone);
CREATE INDEX patients_clinic_national_idx ON patients (clinic_id, national_id);
CREATE UNIQUE INDEX patients_clinic_national_id_unique ON patients (clinic_id, national_id)
  WHERE national_id <> '' AND archived_at IS NULL;
CREATE INDEX patients_name_trgm_idx ON patients USING gin (full_name gin_trgm_ops);
CREATE INDEX patients_phone_trgm_idx ON patients USING gin (phone gin_trgm_ops);

CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL,
  unit_name TEXT NOT NULL DEFAULT 'یونیت ۱ (جراحی و ایمپلنت)',
  date_key TEXT NOT NULL,
  time TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 45,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  reason TEXT NOT NULL DEFAULT '',
  tooth_palmer TEXT NOT NULL DEFAULT '',
  session_step TEXT NOT NULL DEFAULT '',
  estimated_cost INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled',
  reminder_days_before INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX appointments_clinic_date_idx ON appointments (clinic_id, date_key);
CREATE INDEX appointments_clinic_doctor_date_idx ON appointments (clinic_id, doctor_name, date_key);
CREATE INDEX appointments_clinic_updated_idx ON appointments (clinic_id, updated_at);
CREATE INDEX appointments_patient_idx ON appointments (clinic_id, patient_id);

CREATE TABLE treatments (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  doctor_id TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  service_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  base_price INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  final_price INTEGER NOT NULL DEFAULT 0,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  lab_cost INTEGER NOT NULL DEFAULT 0,
  date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  price_locked BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX treatments_clinic_patient_idx ON treatments (clinic_id, patient_id);
CREATE INDEX treatments_clinic_date_idx ON treatments (clinic_id, date_key);
CREATE INDEX treatments_clinic_updated_idx ON treatments (clinic_id, updated_at);

CREATE TABLE lab_orders (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL,
  lab_name TEXT NOT NULL,
  lab_type TEXT NOT NULL DEFAULT 'fixed',
  work_type TEXT NOT NULL,
  shade TEXT NOT NULL DEFAULT 'A2',
  send_date_key TEXT NOT NULL,
  due_date_key TEXT NOT NULL,
  received_date_key TEXT NOT NULL DEFAULT '',
  cost INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'sent',
  reminder_days_before INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE implant_cases (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL,
  brand TEXT NOT NULL,
  surgery_date_key TEXT NOT NULL,
  healing_date_key TEXT NOT NULL,
  impression_date_key TEXT NOT NULL,
  lab_order_date_key TEXT NOT NULL,
  delivery_date_key TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'surgery',
  reminder_days_before INTEGER NOT NULL DEFAULT 2,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE financial_items (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  doctor_name TEXT NOT NULL DEFAULT '',
  tooth_palmer TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  due_date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  bank_name TEXT NOT NULL DEFAULT '',
  check_number TEXT NOT NULL DEFAULT '',
  reminder_days_before INTEGER NOT NULL DEFAULT 3,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX financials_clinic_status_due_idx ON financial_items (clinic_id, status, due_date_key);
CREATE INDEX financials_clinic_patient_idx ON financial_items (clinic_id, patient_id);

CREATE TABLE inventory_items (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  min_quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'عدد',
  expiry_key TEXT NOT NULL DEFAULT '',
  supplier TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL DEFAULT '',
  due_date_key TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'appointment',
  priority TEXT NOT NULL DEFAULT 'medium',
  done BOOLEAN NOT NULL DEFAULT FALSE,
  recurrence TEXT NOT NULL DEFAULT 'none',
  assigned_to_staff_id TEXT NOT NULL DEFAULT '',
  assigned_to_name TEXT NOT NULL DEFAULT '',
  completed_at_key TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX reminders_title_trgm_idx ON reminders USING gin (title gin_trgm_ops);

CREATE TABLE clinic_messages (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  target_phone TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'sms',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE clinic_backups (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  label TEXT NOT NULL,
  jalali_date_key TEXT NOT NULL,
  jalali_time TEXT NOT NULL,
  created_by TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  drive_file_id TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE patient_attachments (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'opg',
  title TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  date_key TEXT NOT NULL,
  data_url TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by_email TEXT NOT NULL DEFAULT '',
  created_at_iso TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE patient_consents (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  file_number TEXT NOT NULL DEFAULT '',
  national_id TEXT NOT NULL DEFAULT '',
  patient_phone TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL DEFAULT '',
  medical_council_code TEXT NOT NULL DEFAULT '',
  template_id TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  treatment_title TEXT NOT NULL DEFAULT '',
  estimated_cost INTEGER NOT NULL DEFAULT 0,
  legal_clauses_json TEXT NOT NULL DEFAULT '[]',
  require_photo BOOLEAN NOT NULL DEFAULT TRUE,
  require_otp BOOLEAN NOT NULL DEFAULT TRUE,
  otp_code_hash TEXT NOT NULL DEFAULT '',
  otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  tracking_code TEXT NOT NULL DEFAULT '',
  document_sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  token TEXT NOT NULL UNIQUE,
  expires_at_iso TEXT NOT NULL,
  created_at_iso TEXT NOT NULL,
  created_date_key TEXT NOT NULL,
  signed_at_iso TEXT NOT NULL DEFAULT '',
  signed_date_key TEXT NOT NULL DEFAULT '',
  signed_time TEXT NOT NULL DEFAULT '',
  signing_mode TEXT NOT NULL DEFAULT '',
  signer_full_name TEXT NOT NULL DEFAULT '',
  signer_father_name TEXT NOT NULL DEFAULT '',
  signer_national_id TEXT NOT NULL DEFAULT '',
  signer_role TEXT NOT NULL DEFAULT 'patient',
  guardian_relation TEXT NOT NULL DEFAULT '',
  witness_name TEXT NOT NULL DEFAULT '',
  signature_data_url TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT NOT NULL DEFAULT '',
  signer_user_agent TEXT NOT NULL DEFAULT '',
  signer_ip_hash TEXT NOT NULL DEFAULT '',
  checkboxes_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  clinic_title_snapshot TEXT NOT NULL DEFAULT '',
  clinic_phone_snapshot TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE patient_intakes (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'new_patient',
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name_hint TEXT NOT NULL DEFAULT '',
  patient_phone_hint TEXT NOT NULL DEFAULT '',
  clinic_title_snapshot TEXT NOT NULL DEFAULT '',
  clinic_phone_snapshot TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at_iso TEXT NOT NULL,
  created_at_iso TEXT NOT NULL,
  created_by_email TEXT NOT NULL DEFAULT '',
  submitted_at_iso TEXT NOT NULL DEFAULT '',
  submitted_patient_id TEXT NOT NULL DEFAULT '',
  submitted_ip_hash TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE idempotency_keys (
  scope_key TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 200,
  response_json TEXT NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_hash_chain (
  seq SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL UNIQUE,
  created_at_iso TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE rate_limits (
  scope_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE ledger_entries (
  id SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  financial_item_id TEXT NOT NULL DEFAULT '',
  account_code TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  debit_rial BIGINT NOT NULL DEFAULT 0,
  credit_rial BIGINT NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  actor_uid TEXT NOT NULL,
  occurred_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE storage_objects (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  bucket_id TEXT NOT NULL DEFAULT 'clinic-media',
  object_path TEXT NOT NULL,
  patient_id TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL DEFAULT 0,
  sha256_hex TEXT NOT NULL,
  uploaded_by_uid TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE tax_invoices (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  treatment_id TEXT NOT NULL DEFAULT '',
  tax_id TEXT NOT NULL UNIQUE,
  reference_tax_id TEXT NOT NULL DEFAULT '',
  invoice_type INTEGER NOT NULL DEFAULT 1,
  subject INTEGER NOT NULL DEFAULT 1,
  buyer_national_id TEXT NOT NULL DEFAULT '',
  buyer_name TEXT NOT NULL,
  service_code TEXT NOT NULL,
  service_title TEXT NOT NULL,
  gross_rial BIGINT NOT NULL DEFAULT 0,
  discount_rial BIGINT NOT NULL DEFAULT 0,
  net_rial BIGINT NOT NULL DEFAULT 0,
  vat_rate_pct INTEGER NOT NULL DEFAULT 0,
  vat_rial BIGINT NOT NULL DEFAULT 0,
  total_bill_rial BIGINT NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  queue_status TEXT NOT NULL DEFAULT 'queued',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  moadian_ref_uid TEXT NOT NULL DEFAULT '',
  issued_at_ms BIGINT NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX tax_invoices_clinic_status_idx ON tax_invoices (clinic_id, queue_status);
CREATE INDEX tax_invoices_clinic_patient_idx ON tax_invoices (clinic_id, patient_id);
CREATE INDEX tax_invoices_ref_idx ON tax_invoices (clinic_id, reference_tax_id);

CREATE TABLE sms_opt_outs (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  phone_normalized TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'opted_out',
  source_command TEXT NOT NULL DEFAULT '11',
  reason TEXT NOT NULL DEFAULT '',
  updated_at_iso TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX sms_opt_outs_clinic_phone_unique ON sms_opt_outs (clinic_id, phone_normalized);
CREATE INDEX sms_opt_outs_clinic_status_idx ON sms_opt_outs (clinic_id, status);

CREATE TABLE dsar_requests (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  request_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_at_iso TEXT NOT NULL,
  due_at_iso TEXT NOT NULL,
  fulfilled_at_iso TEXT NOT NULL DEFAULT '',
  export_sha256 TEXT NOT NULL DEFAULT '',
  handled_by_uid TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX dsar_clinic_patient_idx ON dsar_requests (clinic_id, patient_id);
CREATE INDEX dsar_clinic_status_idx ON dsar_requests (clinic_id, status);
`;

export interface RoleTokens {
  admin: string;
  doctor: string;
  secretary: string;
  inactive: string;
  invalid: string;
}

export interface HttpResponseRecord {
  status: number;
  headers: Record<string, string>;
  bodyText: string;
  json: unknown;
  durationMs: number;
}

export interface Phase4Harness {
  dbName: string;
  baseUrl: string;
  app: express.Express;
  tokens: RoleTokens;
  httpCall: (opts: {
    method: string;
    path: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
    label?: string;
  }) => Promise<HttpResponseRecord>;
  flushTranscript: (summaryHeader: string) => void;
  dumpDbAfter: (extraSql?: string) => string;
  writeRedProof: (lines: string[]) => void;
  teardown: () => Promise<void>;
}

export async function bootPhase4ApiHarness(testSlug: string): Promise<Phase4Harness> {
  ensureLocalPostgresRunning();
  const safeSlug = testSlug.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const dbName = `phase4_${safeSlug}`;
  recreateDatabase(dbName);
  runPsqlSql(dbName, APP_SCHEMA_SQL);

  // Seed clinic & multi-role staff accounts (Admin, Doctor, Secretary, Inactive)
  const adminPerms = JSON.stringify([
    'patients_write',
    'appointments_write',
    'treatments_write',
    'lab_manage',
    'implant_manage',
    'finance_view',
    'finance_manage',
    'edit_locked_prices',
    'inventory_manage',
    'settings_manage',
    'backup_manage',
    'delete_records',
  ]);
  const doctorPerms = JSON.stringify([
    'patients_write',
    'appointments_write',
    'treatments_write',
    'lab_manage',
    'implant_manage',
  ]);
  const secretaryPerms = JSON.stringify([
    'patients_write',
    'appointments_write',
    'finance_view',
    'finance_manage',
  ]);

  runPsqlSql(
    dbName,
    `
    INSERT INTO clinics (clinic_id, clinic_name, owner_email, next_file_number)
    VALUES ('minadental_main', 'کلینیک دندانپزشکی مینادنتال', 'mehdi.amiri19851364@gmail.com', 1050);

    INSERT INTO staff_members (id, clinic_id, name, email, phone, role, share_model, share_percent, permissions_json, active)
    VALUES
      ('st_admin', 'minadental_main', 'دکتر مهدی امیری', 'mehdi.amiri19851364@gmail.com', '09120000001', 'admin', 'percentage', 100, '${adminPerms}', TRUE),
      ('st_doctor', 'minadental_main', 'دکتر سارا کریمی', 'doctor.phase4@minadental.local', '09120000002', 'doctor', 'percentage', 50, '${doctorPerms}', TRUE),
      ('st_secretary', 'minadental_main', 'مریم نادری', 'secretary.phase4@minadental.local', '09120000003', 'secretary', 'percentage', 0, '${secretaryPerms}', TRUE),
      ('st_inactive', 'minadental_main', 'کاربر غیرفعال', 'inactive.phase4@minadental.local', '09120000004', 'secretary', 'percentage', 0, '[]', FALSE);
    `
  );

  // Bind Express & Drizzle pg.Pool strictly to local PostgreSQL 15.20 (ZERO DB mocks!)
  process.env.SQL_HOST = PG_HOST;
  process.env.SQL_PORT = String(PG_PORT);
  process.env.SQL_USER = PG_USER;
  process.env.SQL_PASSWORD = '';
  process.env.SQL_DB_NAME = dbName;
  process.env.MINADENTAL_NO_AUTO_START = '1';
  process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX = '1';
  process.env.STAFF_SESSION_SECRET = 'phase4-deterministic-hmac-secret-key-2026';
  process.env.SMS_WEBHOOK_SECRET = 'phase4-deterministic-sms-webhook-secret';

  const { createClinicApiApp } = await import('../../server.ts');
  const { pool } = await import('../../src/db/index.ts');

  const app = await createClinicApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind local Express test server');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const tokens: RoleTokens = {
    admin: signStaffSessionToken({
      staffId: 'st_admin',
      email: 'mehdi.amiri19851364@gmail.com',
      name: 'دکتر مهدی امیری',
      role: 'admin',
    }).token,
    doctor: signStaffSessionToken({
      staffId: 'st_doctor',
      email: 'doctor.phase4@minadental.local',
      name: 'دکتر سارا کریمی',
      role: 'doctor',
    }).token,
    secretary: signStaffSessionToken({
      staffId: 'st_secretary',
      email: 'secretary.phase4@minadental.local',
      name: 'مریم نادری',
      role: 'secretary',
    }).token,
    inactive: signStaffSessionToken({
      staffId: 'st_inactive',
      email: 'inactive.phase4@minadental.local',
      name: 'کاربر غیرفعال',
      role: 'secretary',
    }).token,
    invalid: 'mdstaff.eyJzdGFmZklkIjoiZmFrZSJ9.invalid_signature',
  };

  const transcriptLines: string[] = [];

  async function httpCall(opts: {
    method: string;
    path: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
    label?: string;
  }): Promise<HttpResponseRecord> {
    const start = performance.now();
    const reqHeaders: Record<string, string> = {
      Accept: 'application/json',
      ...(opts.headers || {}),
    };
    if (opts.token) {
      reqHeaders.Authorization = `Bearer ${opts.token}`;
    }
    let bodyStr: string | undefined;
    if (opts.body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
      bodyStr = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    }

    const res = await fetch(`${baseUrl}${opts.path}`, {
      method: opts.method,
      headers: reqHeaders,
      body: bodyStr,
    });
    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    const bodyText = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(bodyText);
    } catch {
      json = null;
    }

    const resHeaders: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      resHeaders[k.toLowerCase()] = v;
    });

    const authTag = opts.token ? 'Bearer [REDACTED]' : 'none';
    const previewBody = bodyText.length > 360 ? `${bodyText.slice(0, 360)}...` : bodyText;
    transcriptLines.push(
      `[${opts.label || 'HTTP'}] ${opts.method} ${opts.path} (auth=${authTag}) -> HTTP ${res.status} (${durationMs}ms)` +
        (resHeaders['x-idempotent-replayed'] ? ` [X-Idempotent-Replayed=${resHeaders['x-idempotent-replayed']}]` : '') +
        (resHeaders['retry-after'] ? ` [Retry-After=${resHeaders['retry-after']}]` : '') +
        `\n  RES: ${previewBody}`
    );

    return {
      status: res.status,
      headers: resHeaders,
      bodyText,
      json,
      durationMs,
    };
  }

  function flushTranscript(summaryHeader: string): void {
    const content = [
      `# ${summaryHeader}`,
      `# BaseURL: ${baseUrl} | DB: ${PG_HOST}:${PG_PORT}/${dbName} | Seed: ${process.env.TEST_SEED || '20261214'}`,
      `# Total HTTP requests recorded: ${transcriptLines.length}`,
      '',
      ...transcriptLines,
      '',
    ].join('\n');
    writeArtifact('http_transcript.log', content);
  }

  function dumpDbAfter(extraSql?: string): string {
    const baseQuery = `
      SELECT current_database() AS db, inet_server_addr() AS pg_host, inet_server_port() AS pg_port, version() AS pg_version;
      SELECT table_name, (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM public.%I', table_name), false, true, '')))[1]::text::int AS row_count
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name;
      ${extraSql || ''}
    `;
    const out = runPsqlSql(dbName, baseQuery);
    writeArtifact('db_after.txt', out.stdout);
    return out.stdout;
  }

  function writeRedProof(lines: string[]): void {
    writeArtifact('red_proof.log', `${lines.join('\n')}\n`);
  }

  async function teardown(): Promise<void> {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    // Keep evidence directory clean; temporary files remain in root for run_test.sh pickup
    const staleTmp = path.resolve(process.cwd(), 'data/push-state.json');
    if (fs.existsSync(staleTmp)) {
      fs.rmSync(staleTmp, { force: true });
    }
  }

  return {
    dbName,
    baseUrl,
    app,
    tokens,
    httpCall,
    flushTranscript,
    dumpDbAfter,
    writeRedProof,
    teardown,
  };
}
