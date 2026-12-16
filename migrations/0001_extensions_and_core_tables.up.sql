-- Migration 0001 UP: Extensions and Core MinaDental Tables
-- Reversible via 0001_extensions_and_core_tables.down.sql

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  clinic_id TEXT NOT NULL DEFAULT 'default-clinic',
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinics (
  id SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL UNIQUE,
  clinic_name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  services_json TEXT NOT NULL DEFAULT '[]',
  labs_json TEXT NOT NULL DEFAULT '[]',
  reminder_prefs_json TEXT NOT NULL DEFAULT '{}',
  next_file_number INTEGER NOT NULL DEFAULT 1050,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_members (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  share_model TEXT NOT NULL,
  share_percent INTEGER NOT NULL DEFAULT 50,
  fixed_surgery_fee BIGINT NOT NULL DEFAULT 0,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patients (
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
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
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
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  slot_range TSTZRANGE GENERATED ALWAYS AS (tstzrange(start_at, end_at, '[)')) STORED,
  reason TEXT NOT NULL DEFAULT '',
  tooth_palmer TEXT NOT NULL DEFAULT '',
  session_step TEXT NOT NULL DEFAULT '',
  estimated_cost BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled',
  reminder_days_before INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treatments (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  doctor_id TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL,
  tooth_palmer TEXT NOT NULL DEFAULT '',
  service_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  base_price BIGINT NOT NULL DEFAULT 0,
  discount BIGINT NOT NULL DEFAULT 0,
  final_price BIGINT NOT NULL DEFAULT 0,
  paid_amount BIGINT NOT NULL DEFAULT 0,
  lab_cost BIGINT NOT NULL DEFAULT 0,
  date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  price_locked BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_orders (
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
  cost BIGINT NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'sent',
  reminder_days_before INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS implant_cases (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_items (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  doctor_name TEXT NOT NULL DEFAULT '',
  tooth_palmer TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  amount BIGINT NOT NULL DEFAULT 0,
  due_date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  bank_name TEXT NOT NULL DEFAULT '',
  check_number TEXT NOT NULL DEFAULT '',
  reminder_days_before INTEGER NOT NULL DEFAULT 3,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ledger_entries (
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
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  min_quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'عدد',
  expiry_key TEXT NOT NULL DEFAULT '',
  supplier TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reminders (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinic_messages (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  target_phone TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'sms',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinic_backups (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  label TEXT NOT NULL,
  jalali_date_key TEXT NOT NULL,
  jalali_time TEXT NOT NULL,
  created_by TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  drive_file_id TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patient_attachments (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS storage_objects (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  bucket_id TEXT NOT NULL DEFAULT 'clinic-media',
  object_path TEXT NOT NULL,
  patient_id TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL DEFAULT 0,
  sha256_hex TEXT NOT NULL,
  uploaded_by_uid TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patient_consents (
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
  estimated_cost BIGINT NOT NULL DEFAULT 0,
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patient_intakes (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope_key TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 200,
  response_json TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_hash_chain (
  seq SERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at_iso TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limits (
  scope_key TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL DEFAULT 'default-clinic',
  hits INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (version) VALUES ('0001') ON CONFLICT (version) DO NOTHING;
