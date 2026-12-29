-- MinaDental — Complete Supabase PostgreSQL Bootstrap (0001..0005 + 014..019)
-- Paste into Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe for a fresh empty Supabase project (do NOT run on a DB with real patient data without a backup).

-- =============================================================
-- BEGIN: migrations/0001_extensions_and_core_tables.up.sql
-- =============================================================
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
-- END: migrations/0001_extensions_and_core_tables.up.sql

-- =============================================================
-- BEGIN: migrations/0002_indexes_and_constraints.up.sql
-- =============================================================
-- Migration 0002 UP: Performance Indexes, Partial Unique Constraints, CHECK Constraints, and GiST EXCLUDE Appointment Locks
-- Reversible via 0002_indexes_and_constraints.down.sql

-- Staff uniqueness per clinic
CREATE UNIQUE INDEX IF NOT EXISTS staff_clinic_email_idx
  ON staff_members (clinic_id, email);

-- Patients high-scale B-tree + GIN trigram indexes + Partial UNIQUE(clinic_id, national_id)
CREATE INDEX IF NOT EXISTS patients_clinic_updated_idx ON patients (clinic_id, updated_at);
CREATE INDEX IF NOT EXISTS patients_clinic_archived_updated_idx ON patients (clinic_id, archived_at, updated_at, id);
CREATE INDEX IF NOT EXISTS patients_clinic_file_idx ON patients (clinic_id, file_number);
CREATE INDEX IF NOT EXISTS patients_clinic_phone_idx ON patients (clinic_id, phone);
CREATE INDEX IF NOT EXISTS patients_clinic_sec_phone_idx ON patients (clinic_id, secondary_phone);
CREATE INDEX IF NOT EXISTS patients_clinic_national_idx ON patients (clinic_id, national_id);
CREATE INDEX IF NOT EXISTS patients_clinic_name_idx ON patients (clinic_id, full_name);

CREATE UNIQUE INDEX IF NOT EXISTS patients_clinic_national_id_unique
  ON patients (clinic_id, national_id)
  WHERE national_id <> '' AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS patients_name_trgm_idx ON patients USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patients_phone_trgm_idx ON patients USING gin (phone gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patients_sec_phone_trgm_idx ON patients USING gin (secondary_phone gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patients_file_trgm_idx ON patients USING gin (file_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patients_national_trgm_idx ON patients USING gin (national_id gin_trgm_ops);

-- Appointments indexes + CHECK constraints + GiST EXCLUDE anti-overlap constraints
CREATE INDEX IF NOT EXISTS appointments_clinic_date_idx ON appointments (clinic_id, date_key);
CREATE INDEX IF NOT EXISTS appointments_clinic_doctor_date_idx ON appointments (clinic_id, doctor_name, date_key);
CREATE INDEX IF NOT EXISTS appointments_clinic_updated_idx ON appointments (clinic_id, updated_at);
CREATE INDEX IF NOT EXISTS appointments_patient_idx ON appointments (clinic_id, patient_id);

ALTER TABLE appointments
  ADD CONSTRAINT appointments_valid_duration_chk CHECK (duration_min > 0 AND end_at > start_at);

ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_doctor_overlap
  EXCLUDE USING gist (
    clinic_id WITH =,
    doctor_name WITH =,
    slot_range WITH &&
  ) WHERE (status NOT IN ('cancelled', 'no_show'));

ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_unit_overlap
  EXCLUDE USING gist (
    clinic_id WITH =,
    unit_name WITH =,
    slot_range WITH &&
  ) WHERE (status NOT IN ('cancelled', 'no_show'));

ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_patient_overlap
  EXCLUDE USING gist (
    clinic_id WITH =,
    patient_id WITH =,
    slot_range WITH &&
  ) WHERE (status NOT IN ('cancelled', 'no_show'));

-- Treatments indexes & monetary CHECK constraints
CREATE INDEX IF NOT EXISTS treatments_clinic_patient_idx ON treatments (clinic_id, patient_id);
CREATE INDEX IF NOT EXISTS treatments_clinic_date_idx ON treatments (clinic_id, date_key);
CREATE INDEX IF NOT EXISTS treatments_clinic_doctor_idx ON treatments (clinic_id, doctor_id);
CREATE INDEX IF NOT EXISTS treatments_clinic_updated_idx ON treatments (clinic_id, updated_at);

ALTER TABLE treatments
  ADD CONSTRAINT treatments_non_negative_prices_chk
  CHECK (base_price >= 0 AND discount >= 0 AND discount <= base_price AND final_price >= 0 AND paid_amount >= 0 AND lab_cost >= 0);

-- Lab Orders & Implant Cases indexes
CREATE INDEX IF NOT EXISTS lab_orders_clinic_due_idx ON lab_orders (clinic_id, due_date_key);
CREATE INDEX IF NOT EXISTS lab_orders_clinic_patient_idx ON lab_orders (clinic_id, patient_id);
CREATE INDEX IF NOT EXISTS lab_orders_clinic_updated_idx ON lab_orders (clinic_id, updated_at);

CREATE INDEX IF NOT EXISTS implant_cases_clinic_patient_idx ON implant_cases (clinic_id, patient_id);
CREATE INDEX IF NOT EXISTS implant_cases_clinic_updated_idx ON implant_cases (clinic_id, updated_at);

-- Financial Items & Ledger Entries indexes + CHECK constraints
CREATE INDEX IF NOT EXISTS financials_clinic_status_due_idx ON financial_items (clinic_id, status, due_date_key);
CREATE INDEX IF NOT EXISTS financials_clinic_patient_idx ON financial_items (clinic_id, patient_id);
CREATE INDEX IF NOT EXISTS financials_clinic_kind_status_idx ON financial_items (clinic_id, kind, status);
CREATE INDEX IF NOT EXISTS financials_clinic_updated_idx ON financial_items (clinic_id, updated_at);

ALTER TABLE financial_items
  ADD CONSTRAINT financial_items_non_negative_amount_chk CHECK (amount >= 0);

CREATE INDEX IF NOT EXISTS ledger_clinic_patient_idx ON ledger_entries (clinic_id, patient_id, occurred_at);
CREATE INDEX IF NOT EXISTS ledger_clinic_tx_idx ON ledger_entries (clinic_id, transaction_id);

ALTER TABLE ledger_entries
  ADD CONSTRAINT ledger_entries_valid_amounts_chk
  CHECK (debit_rial >= 0 AND credit_rial >= 0 AND NOT (debit_rial = 0 AND credit_rial = 0));

-- Inventory, Reminders, Messages, Audit, Attachments, Storage, Consents, Intakes, Idempotency, Rate Limits
CREATE INDEX IF NOT EXISTS inventory_clinic_updated_idx ON inventory_items (clinic_id, updated_at);
ALTER TABLE inventory_items
  ADD CONSTRAINT inventory_non_negative_qty_chk CHECK (quantity >= 0 AND min_quantity >= 0);

CREATE INDEX IF NOT EXISTS reminders_clinic_done_due_idx ON reminders (clinic_id, done, due_date_key, id);
CREATE INDEX IF NOT EXISTS reminders_clinic_cat_due_idx ON reminders (clinic_id, category, due_date_key);
CREATE INDEX IF NOT EXISTS reminders_clinic_staff_done_idx ON reminders (clinic_id, assigned_to_staff_id, done, due_date_key);
CREATE INDEX IF NOT EXISTS reminders_clinic_patient_idx ON reminders (clinic_id, patient_id);
CREATE INDEX IF NOT EXISTS reminders_clinic_updated_idx ON reminders (clinic_id, updated_at);
CREATE INDEX IF NOT EXISTS reminders_title_trgm_idx ON reminders USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS reminders_pat_name_trgm_idx ON reminders USING gin (patient_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS messages_clinic_updated_idx ON clinic_messages (clinic_id, updated_at);
CREATE INDEX IF NOT EXISTS messages_clinic_phone_idx ON clinic_messages (clinic_id, target_phone);

CREATE INDEX IF NOT EXISTS audit_logs_clinic_created_idx ON audit_logs (clinic_id, created_at);
CREATE INDEX IF NOT EXISTS audit_logs_clinic_id_idx ON audit_logs (clinic_id, id);

CREATE INDEX IF NOT EXISTS pat_att_clinic_patient_idx ON patient_attachments (clinic_id, patient_id);

CREATE UNIQUE INDEX IF NOT EXISTS storage_bucket_path_unique ON storage_objects (bucket_id, object_path);
CREATE INDEX IF NOT EXISTS storage_clinic_patient_idx ON storage_objects (clinic_id, patient_id);

CREATE INDEX IF NOT EXISTS pat_con_clinic_patient_idx ON patient_consents (clinic_id, patient_id);
CREATE UNIQUE INDEX IF NOT EXISTS pat_con_token_idx ON patient_consents (token);
CREATE INDEX IF NOT EXISTS pat_con_tracking_idx ON patient_consents (tracking_code);

CREATE UNIQUE INDEX IF NOT EXISTS pat_intake_token_idx ON patient_intakes (token);
CREATE INDEX IF NOT EXISTS pat_intake_clinic_status_idx ON patient_intakes (clinic_id, status);

CREATE INDEX IF NOT EXISTS idempotency_expires_idx ON idempotency_keys (expires_at);
CREATE INDEX IF NOT EXISTS idempotency_clinic_created_idx ON idempotency_keys (clinic_id, created_at);

CREATE INDEX IF NOT EXISTS audit_chain_clinic_seq_idx ON audit_hash_chain (clinic_id, seq);
CREATE UNIQUE INDEX IF NOT EXISTS audit_chain_entry_hash_idx ON audit_hash_chain (entry_hash);

CREATE INDEX IF NOT EXISTS rate_limits_reset_at_idx ON rate_limits (reset_at);

INSERT INTO schema_migrations (version) VALUES ('0002') ON CONFLICT (version) DO NOTHING;
-- END: migrations/0002_indexes_and_constraints.up.sql

-- =============================================================
-- BEGIN: migrations/0003_immutability_and_audit_triggers.up.sql
-- =============================================================
-- Migration 0003 UP: Append-Only Immutability Triggers (Audit Log + Financial Ledger/Payments) and Automatic Audit Capture
-- Reversible via 0003_immutability_and_audit_triggers.down.sql

-- 1. Strictly prohibit UPDATE or DELETE on audit_logs and audit_hash_chain (T-DB-007)
CREATE OR REPLACE FUNCTION fn_block_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is strictly append-only; % on % is forbidden', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_mutation();

DROP TRIGGER IF EXISTS trg_audit_hash_chain_immutable ON audit_hash_chain;
CREATE TRIGGER trg_audit_hash_chain_immutable
  BEFORE UPDATE OR DELETE ON audit_hash_chain
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_mutation();

-- 2. Strictly prohibit UPDATE or DELETE on double-entry ledger_entries (T-DB-008)
CREATE OR REPLACE FUNCTION fn_block_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'financial ledger is strictly append-only; % on ledger_entries is forbidden (insert a compensating adjustment entry instead)', TG_OP
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;
CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_ledger_mutation();

-- 3. Strictly prohibit direct UPDATE or DELETE of recorded financial payments/refunds/adjustments (T-DB-008)
CREATE OR REPLACE FUNCTION fn_block_payment_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.kind IN ('payment', 'refund', 'adjustment_debit', 'adjustment_credit') OR OLD.status = 'paid' THEN
    RAISE EXCEPTION 'direct % of recorded payment/ledger financial item (%) is forbidden; record a compensating adjustment entry', TG_OP, OLD.id
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_items_payment_immutable ON financial_items;
CREATE TRIGGER trg_financial_items_payment_immutable
  BEFORE UPDATE OR DELETE ON financial_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_payment_mutation();

-- 4. Automatic DB-level audit log capture on clinical and financial mutations (T-DB-007)
CREATE OR REPLACE FUNCTION fn_capture_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clinic_id TEXT;
  v_entity_id TEXT;
  v_actor_uid TEXT;
  v_actor_email TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_clinic_id := COALESCE(OLD.clinic_id, 'default-clinic');
    v_entity_id := OLD.id::TEXT;
  ELSE
    v_clinic_id := COALESCE(NEW.clinic_id, 'default-clinic');
    v_entity_id := NEW.id::TEXT;
  END IF;

  v_actor_uid := COALESCE(NULLIF(current_setting('app.user_uid', true), ''), current_user);
  v_actor_email := COALESCE(NULLIF(current_setting('app.user_email', true), ''), current_user || '@local');

  INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id)
  VALUES (v_clinic_id, v_actor_uid, v_actor_email, TG_OP, TG_TABLE_NAME, v_entity_id);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_patients ON patients;
CREATE TRIGGER trg_audit_patients
  AFTER INSERT OR UPDATE OR DELETE ON patients
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_appointments ON appointments;
CREATE TRIGGER trg_audit_appointments
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_treatments ON treatments;
CREATE TRIGGER trg_audit_treatments
  AFTER INSERT OR UPDATE OR DELETE ON treatments
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_financial_items ON financial_items;
CREATE TRIGGER trg_audit_financial_items
  AFTER INSERT OR UPDATE OR DELETE ON financial_items
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_ledger_entries ON ledger_entries;
CREATE TRIGGER trg_audit_ledger_entries
  AFTER INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

INSERT INTO schema_migrations (version) VALUES ('0003') ON CONFLICT (version) DO NOTHING;
-- END: migrations/0003_immutability_and_audit_triggers.up.sql

-- =============================================================
-- BEGIN: migrations/0004_rls_roles_and_policies.up.sql
-- =============================================================
-- Migration 0004 UP: Application Roles, Session Context Helpers, and 100% Mandatory RLS Policies on ALL public tables
-- Reversible via 0004_rls_roles_and_policies.down.sql

-- 1. Create non-superuser, NOBYPASSRLS application roles (idempotent for both standard Postgres and Supabase)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_admin') THEN
    CREATE ROLE md_role_admin NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_doctor') THEN
    CREATE ROLE md_role_doctor NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_secretary') THEN
    CREATE ROLE md_role_secretary NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_patient') THEN
    CREATE ROLE md_role_patient NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- 2. Session context accessor functions (fail-closed: empty/missing returns NULL so equality fails)
CREATE OR REPLACE FUNCTION md_current_clinic_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.clinic_id', true), '');
$$;

CREATE OR REPLACE FUNCTION md_current_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.user_uid', true), '');
$$;

CREATE OR REPLACE FUNCTION md_current_patient_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.patient_id', true), '');
$$;

-- 3. Schema & sequence usage for application roles
GRANT USAGE ON SCHEMA public TO md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO md_role_admin, md_role_doctor, md_role_secretary;
GRANT EXECUTE ON FUNCTION md_current_clinic_id(), md_current_uid(), md_current_patient_id()
  TO md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;

-- Revoke any default privileges on all public tables from app roles before applying exact RBAC matrix
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, md_role_admin, md_role_doctor, md_role_secretary, md_role_patient', r.tablename);
  END LOOP;
END
$$;

-- Record migration 0004 BEFORE enabling FORCE ROW LEVEL SECURITY on schema_migrations
INSERT INTO schema_migrations (version) VALUES ('0004') ON CONFLICT (version) DO NOTHING;

-- 4. Enable AND Force RLS on EVERY table in public (zero tables without RLS)
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$$;

-- 5. Exact Least-Privilege Grants & Tenant-Scoped RLS Policies (23 tables x 4 roles x 4 ops)

-- [1] schema_migrations: admin SELECT only
GRANT SELECT ON schema_migrations TO md_role_admin;
CREATE POLICY p_schema_migrations_admin_sel ON schema_migrations FOR SELECT TO md_role_admin USING (true);

-- [2] users: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient SELECT (own uid)
GRANT SELECT, INSERT, UPDATE, DELETE ON users TO md_role_admin;
GRANT SELECT ON users TO md_role_doctor, md_role_secretary, md_role_patient;
CREATE POLICY p_users_admin_all ON users FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_users_staff_sel ON users FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_users_patient_sel ON users FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND uid = md_current_uid());

-- [3] clinics: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON clinics TO md_role_admin;
GRANT SELECT ON clinics TO md_role_doctor, md_role_secretary;
CREATE POLICY p_clinics_admin_all ON clinics FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_clinics_staff_sel ON clinics FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());

-- [4] staff_members: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_members TO md_role_admin;
GRANT SELECT ON staff_members TO md_role_doctor, md_role_secretary;
CREATE POLICY p_staff_admin_all ON staff_members FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_staff_sel ON staff_members FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());

-- [5] patients: admin CRUD, doctor S/U, secretary S/I/U, patient S own record
GRANT SELECT, INSERT, UPDATE, DELETE ON patients TO md_role_admin;
GRANT SELECT, UPDATE ON patients TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON patients TO md_role_secretary;
GRANT SELECT ON patients TO md_role_patient;
CREATE POLICY p_patients_admin_all ON patients FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_doctor_sel ON patients FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_doctor_upd ON patients FOR UPDATE TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_sel ON patients FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_ins ON patients FOR INSERT TO md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_upd ON patients FOR UPDATE TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_patient_sel ON patients FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND id = md_current_patient_id());

-- [6] appointments: admin CRUD, doctor S/U, secretary CRUD, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON appointments TO md_role_admin, md_role_secretary;
GRANT SELECT, UPDATE ON appointments TO md_role_doctor;
GRANT SELECT ON appointments TO md_role_patient;
CREATE POLICY p_appointments_admin_sec_all ON appointments FOR ALL TO md_role_admin, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_doctor_sel ON appointments FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_doctor_upd ON appointments FOR UPDATE TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_patient_sel ON appointments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [7] treatments: admin CRUD, doctor S/I/U, secretary S, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON treatments TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON treatments TO md_role_doctor;
GRANT SELECT ON treatments TO md_role_secretary, md_role_patient;
CREATE POLICY p_treatments_admin_all ON treatments FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_doctor_siu ON treatments FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_sec_sel ON treatments FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_patient_sel ON treatments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [8] lab_orders: admin CRUD, doctor S/I/U, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON lab_orders TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON lab_orders TO md_role_doctor, md_role_secretary;
GRANT SELECT ON lab_orders TO md_role_patient;
CREATE POLICY p_lab_orders_admin_all ON lab_orders FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_lab_orders_staff_siu ON lab_orders FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_lab_orders_patient_sel ON lab_orders FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [9] implant_cases: admin CRUD, doctor S/I/U, secretary S, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON implant_cases TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON implant_cases TO md_role_doctor;
GRANT SELECT ON implant_cases TO md_role_secretary, md_role_patient;
CREATE POLICY p_implant_admin_all ON implant_cases FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_doctor_siu ON implant_cases FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_sec_sel ON implant_cases FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_patient_sel ON implant_cases FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [10] financial_items: admin CRUD (paid/payments still blocked by immutability trigger), doctor S, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON financial_items TO md_role_admin;
GRANT SELECT ON financial_items TO md_role_doctor, md_role_patient;
GRANT SELECT, INSERT, UPDATE ON financial_items TO md_role_secretary;
CREATE POLICY p_fin_admin_all ON financial_items FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_doctor_sel ON financial_items FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_sec_siu ON financial_items FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_patient_sel ON financial_items FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [11] ledger_entries: STRICTLY APPEND-ONLY (U/D revoked & trigger-blocked for ALL roles)
GRANT SELECT, INSERT ON ledger_entries TO md_role_admin, md_role_secretary;
GRANT SELECT ON ledger_entries TO md_role_doctor, md_role_patient;
CREATE POLICY p_ledger_staff_sel ON ledger_entries FOR SELECT TO md_role_admin, md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_ledger_ins ON ledger_entries FOR INSERT TO md_role_admin, md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_ledger_patient_sel ON ledger_entries FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [12] inventory_items: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_items TO md_role_admin;
GRANT SELECT ON inventory_items TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON inventory_items TO md_role_secretary;
CREATE POLICY p_inv_admin_all ON inventory_items FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_inv_doctor_sel ON inventory_items FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_inv_sec_siu ON inventory_items FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [13] reminders: admin CRUD, doctor S/I/U, secretary CRUD, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO md_role_admin, md_role_secretary;
GRANT SELECT, INSERT, UPDATE ON reminders TO md_role_doctor;
CREATE POLICY p_rem_admin_sec_all ON reminders FOR ALL TO md_role_admin, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_rem_doctor_siu ON reminders FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [14] clinic_messages: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON clinic_messages TO md_role_admin;
GRANT SELECT ON clinic_messages TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON clinic_messages TO md_role_secretary;
CREATE POLICY p_msg_admin_all ON clinic_messages FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_msg_doctor_sel ON clinic_messages FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_msg_sec_siu ON clinic_messages FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [15] clinic_backups: admin CRUD ONLY
GRANT SELECT, INSERT, UPDATE, DELETE ON clinic_backups TO md_role_admin;
CREATE POLICY p_backups_admin_all ON clinic_backups FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [16] audit_logs: STRICTLY APPEND-ONLY (admin S/I, doctor/secretary I only, patient denied, U/D forbidden for ALL)
GRANT SELECT, INSERT ON audit_logs TO md_role_admin;
GRANT INSERT ON audit_logs TO md_role_doctor, md_role_secretary;
CREATE POLICY p_audit_admin_sel ON audit_logs FOR SELECT TO md_role_admin
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_audit_staff_ins ON audit_logs FOR INSERT TO md_role_admin, md_role_doctor, md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());

-- [17] audit_hash_chain: STRICTLY APPEND-ONLY (admin S/I only; all other roles denied; U/D forbidden for ALL)
GRANT SELECT, INSERT ON audit_hash_chain TO md_role_admin;
CREATE POLICY p_hash_chain_admin_sel ON audit_hash_chain FOR SELECT TO md_role_admin
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_hash_chain_admin_ins ON audit_hash_chain FOR INSERT TO md_role_admin
  WITH CHECK (clinic_id = md_current_clinic_id());

-- [18] patient_attachments: admin CRUD, doctor S/I/U, secretary S/I, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_attachments TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON patient_attachments TO md_role_doctor;
GRANT SELECT, INSERT ON patient_attachments TO md_role_secretary;
GRANT SELECT ON patient_attachments TO md_role_patient;
CREATE POLICY p_att_admin_all ON patient_attachments FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_doctor_siu ON patient_attachments FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_sec_si ON patient_attachments FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_patient_sel ON patient_attachments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [19] storage_objects: admin CRUD, doctor S/I, secretary S/I, patient S own (strict clinic + path prefix isolation)
GRANT SELECT, INSERT, UPDATE, DELETE ON storage_objects TO md_role_admin;
GRANT SELECT, INSERT ON storage_objects TO md_role_doctor, md_role_secretary;
GRANT SELECT ON storage_objects TO md_role_patient;
CREATE POLICY p_storage_admin_all ON storage_objects FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%')
  WITH CHECK (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%');
CREATE POLICY p_storage_staff_si ON storage_objects FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%')
  WITH CHECK (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%');
CREATE POLICY p_storage_patient_sel ON storage_objects FOR SELECT TO md_role_patient
  USING (
    clinic_id = md_current_clinic_id()
    AND patient_id = md_current_patient_id()
    AND object_path LIKE md_current_clinic_id() || '/%'
  );

-- [20] patient_consents: admin CRUD, doctor S/I/U, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_consents TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON patient_consents TO md_role_doctor, md_role_secretary;
GRANT SELECT ON patient_consents TO md_role_patient;
CREATE POLICY p_consents_admin_all ON patient_consents FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_consents_staff_siu ON patient_consents FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_consents_patient_sel ON patient_consents FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [21] patient_intakes: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_intakes TO md_role_admin;
GRANT SELECT ON patient_intakes TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON patient_intakes TO md_role_secretary;
CREATE POLICY p_intakes_admin_all ON patient_intakes FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_intakes_doctor_sel ON patient_intakes FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_intakes_sec_siu ON patient_intakes FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [22] idempotency_keys: admin CRUD, doctor S/I, secretary S/I, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO md_role_admin;
GRANT SELECT, INSERT ON idempotency_keys TO md_role_doctor, md_role_secretary;
CREATE POLICY p_idem_admin_all ON idempotency_keys FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_idem_staff_si ON idempotency_keys FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [23] rate_limits: admin CRUD only
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO md_role_admin;
CREATE POLICY p_rate_admin_all ON rate_limits FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
-- END: migrations/0004_rls_roles_and_policies.up.sql

-- =============================================================
-- BEGIN: migrations/0005_soft_delete_and_50m_scale.up.sql
-- =============================================================
-- Migration 0005 (UP): Universal Soft-Delete Columns & 50M-Record Partial Keyset Indexes
-- Purpose:
--   1. Guarantee ultra-sensitive clinical, financial, lab, implant, inventory, reminder,
--      attachment, consent, and intake records can be soft-archived (never hard-deleted
--      by operational roles) with actor UID and mandatory audit reason metadata.
--   2. Provide partial composite keyset-pagination indexes (clinic_id, updated_at DESC, id DESC)
--      WHERE archived_at IS NULL so active queries stay fast at 50M+ row scale without OFFSET.
-- Safety:
--   * Idempotent (IF NOT EXISTS).
--   * Legacy-safe CHECK constraints (do not invalidate pre-existing archived patients rows).
--   * NOT applied to production automatically; test on disposable PostgreSQL first.

BEGIN;

-- 1) Extend patients (already has archived_at) with actor & reason metadata
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

-- 2) Universal soft-delete columns on all core operational tables
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE treatments
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE lab_orders
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE implant_cases
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE financial_items
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE reminders
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE clinic_messages
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE patient_attachments
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE patient_consents
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

ALTER TABLE patient_intakes
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

-- 3) Partial composite keyset-pagination indexes for active records (50M-row scale)
CREATE INDEX IF NOT EXISTS patients_active_keyset_idx
  ON patients (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS appointments_active_keyset_idx
  ON appointments (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS treatments_active_keyset_idx
  ON treatments (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS lab_orders_active_keyset_idx
  ON lab_orders (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS implant_cases_active_keyset_idx
  ON implant_cases (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS financial_items_active_keyset_idx
  ON financial_items (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS inventory_items_active_keyset_idx
  ON inventory_items (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS reminders_active_keyset_idx
  ON reminders (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS clinic_messages_active_keyset_idx
  ON clinic_messages (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS patient_attachments_active_keyset_idx
  ON patient_attachments (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS patient_consents_active_keyset_idx
  ON patient_consents (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS patient_intakes_active_keyset_idx
  ON patient_intakes (clinic_id, updated_at DESC, id DESC)
  WHERE archived_at IS NULL;

-- 4) Partial index for admin-only archive review & restore views
CREATE INDEX IF NOT EXISTS patients_archived_review_idx
  ON patients (clinic_id, archived_at DESC)
  WHERE archived_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS financial_items_archived_review_idx
  ON financial_items (clinic_id, archived_at DESC)
  WHERE archived_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS treatments_archived_review_idx
  ON treatments (clinic_id, archived_at DESC)
  WHERE archived_at IS NOT NULL;

INSERT INTO schema_migrations (version)
VALUES ('0005_soft_delete_and_50m_scale')
ON CONFLICT (version) DO NOTHING;

COMMIT;
-- END: migrations/0005_soft_delete_and_50m_scale.up.sql

-- =============================================================
-- BEGIN: src/db/migrations/014_revoked_staff_sessions.sql
-- =============================================================
-- Apply only to an authorized isolated fixture database first.
-- Production application requires separate migration approval and backup.
BEGIN;
CREATE TABLE IF NOT EXISTS revoked_staff_sessions (
  session_id text PRIMARY KEY,
  staff_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS revoked_staff_sessions_expiry_idx ON revoked_staff_sessions (expires_at);
COMMIT;
-- Expired rows may later be removed by a separately reviewed retention job.
-- Never remove unexpired revocations: that can reactivate a stolen token.
-- END: src/db/migrations/014_revoked_staff_sessions.sql

-- =============================================================
-- BEGIN: src/db/migrations/015_financial_operation_receipts.sql
-- =============================================================
-- Reviewed migration candidate; apply only to isolated fixture until approved.
BEGIN;
CREATE TABLE IF NOT EXISTS financial_operation_receipts (
  operation_id text PRIMARY KEY,
  clinic_id text NOT NULL,
  actor_uid text NOT NULL,
  entity_id text NOT NULL,
  request_hash text NOT NULL,
  committed_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- Do not automatically purge receipts: deleting them permits replay.
-- END: src/db/migrations/015_financial_operation_receipts.sql

-- =============================================================
-- BEGIN: src/db/migrations/016_financial_operation_cancellations.sql
-- =============================================================
-- Candidate migration; only disposable integration DB until explicit approval.
BEGIN;
CREATE TABLE IF NOT EXISTS financial_operation_cancellations (
  operation_id text PRIMARY KEY,
  clinic_id text NOT NULL,
  actor_uid text NOT NULL,
  entity_id text NOT NULL,
  cancelled_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- A cancellation is a durable barrier for exactly this operation key, not a financial reversal.
-- No automatic cleanup: deleting the barrier permits delayed submissions.
-- END: src/db/migrations/016_financial_operation_cancellations.sql

-- =============================================================
-- BEGIN: src/db/migrations/017_financial_operation_kind.sql
-- =============================================================
-- Candidate migration; disposable fixture only until explicit approval.
BEGIN;
ALTER TABLE financial_operation_receipts ADD COLUMN IF NOT EXISTS operation_kind text NOT NULL DEFAULT 'upsert';
COMMIT;
-- Existing receipts are upserts. Do not remove historical receipts.
-- END: src/db/migrations/017_financial_operation_kind.sql

-- =============================================================
-- BEGIN: src/db/migrations/018_financial_installment_settlements.sql
-- =============================================================
-- Candidate: disposable fixture only until explicitly approved.
BEGIN;
CREATE TABLE IF NOT EXISTS financial_installment_settlements (
 source_id text PRIMARY KEY, payment_id text NOT NULL UNIQUE,
 clinic_id text NOT NULL, actor_uid text NOT NULL,
 amount integer NOT NULL CHECK (amount > 0), settled_date_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- Retain settlement links: removing them permits duplicate semantic settlement.
-- END: src/db/migrations/018_financial_installment_settlements.sql

-- =============================================================
-- BEGIN: src/db/migrations/019_settlement_operation_identity.sql
-- =============================================================
-- Candidate: isolated synthetic fixture only. Never assign a guessed key to old settlements.
BEGIN;
ALTER TABLE financial_installment_settlements ADD COLUMN IF NOT EXISTS operation_id text REFERENCES financial_operation_receipts(operation_id);
CREATE UNIQUE INDEX IF NOT EXISTS financial_installment_settlements_operation_id_key ON financial_installment_settlements(operation_id);
COMMIT;
-- Historical null operation IDs remain historical, not recoverable by guessing.
-- END: src/db/migrations/019_settlement_operation_identity.sql

-- =============================================================
-- VERIFICATION SUMMARY
-- =============================================================
SELECT
  (SELECT count(*) FILTER (WHERE rowsecurity) FROM pg_tables WHERE schemaname = 'public') AS rls_enabled_tables,
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') AS total_public_tables,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS active_triggers,
  (SELECT count(*) FROM pg_constraint WHERE contype = 'f') AS fk_constraints;
