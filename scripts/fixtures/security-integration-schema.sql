-- Minimal disposable synthetic schema for the GATE 000 session/catalog suite.
-- It is intentionally not a production schema migration or a full schema parity test.
CREATE TABLE users (
 id serial PRIMARY KEY, uid text NOT NULL UNIQUE, email text NOT NULL,
 display_name text NOT NULL DEFAULT '', created_at timestamp NOT NULL DEFAULT now(),
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE clinics (
 id serial PRIMARY KEY, clinic_id text NOT NULL UNIQUE, clinic_name text NOT NULL,
 owner_email text NOT NULL, services_json text NOT NULL DEFAULT '[]', labs_json text NOT NULL DEFAULT '[]',
 reminder_prefs_json text NOT NULL DEFAULT '{}', next_file_number integer NOT NULL DEFAULT 1050,
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE staff_members (
 id text PRIMARY KEY, clinic_id text NOT NULL, name text NOT NULL, email text NOT NULL,
 phone text NOT NULL DEFAULT '', role text NOT NULL, share_model text NOT NULL,
 share_percent integer NOT NULL DEFAULT 50, fixed_surgery_fee integer NOT NULL DEFAULT 0,
 permissions_json text NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true,
 updated_at timestamp NOT NULL DEFAULT now(), UNIQUE (clinic_id,email)
);
CREATE TABLE audit_logs (
 id serial PRIMARY KEY, clinic_id text NOT NULL, actor_uid text NOT NULL, actor_email text NOT NULL,
 action text NOT NULL, entity_type text NOT NULL, entity_id text NOT NULL,
 created_at timestamp NOT NULL DEFAULT now()
);

-- Synthetic financial guard fixture; no real records.
CREATE TABLE patients (
 id text PRIMARY KEY, clinic_id text NOT NULL, file_number text NOT NULL, full_name text NOT NULL,
 phone text NOT NULL DEFAULT '', archived_at timestamp, updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE financial_items (
 id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL, patient_name text NOT NULL,
 doctor_name text NOT NULL DEFAULT '', tooth_palmer text NOT NULL DEFAULT '', kind text NOT NULL,
 title text NOT NULL, amount integer NOT NULL DEFAULT 0, due_date_key text NOT NULL, status text NOT NULL DEFAULT 'pending',
 bank_name text NOT NULL DEFAULT '', check_number text NOT NULL DEFAULT '', reminder_days_before integer NOT NULL DEFAULT 3,
 notes text NOT NULL DEFAULT '', updated_at timestamp NOT NULL DEFAULT now()
);

-- Identity-audit projection only; not a full clinical schema parity fixture.
CREATE TABLE treatments (
 id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL
);
CREATE TABLE implant_cases (
 id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL
);

-- Minimal lab ownership projection only.
CREATE TABLE lab_orders (
 id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL
);

-- Patient-only snapshot restore checkpoint fixture; mirrors the relevant production table fields.
CREATE TABLE clinic_backups (
 id text PRIMARY KEY, clinic_id text NOT NULL, label text NOT NULL, jalali_date_key text NOT NULL,
 jalali_time text NOT NULL, created_by text NOT NULL, summary text NOT NULL DEFAULT '',
 drive_file_id text NOT NULL DEFAULT '', payload_json text NOT NULL, created_at timestamp NOT NULL DEFAULT now()
);
