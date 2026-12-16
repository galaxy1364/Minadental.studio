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
