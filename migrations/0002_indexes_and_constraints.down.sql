-- Migration 0002 DOWN: Rollback all indexes and constraints added in 0002

DROP INDEX IF EXISTS rate_limits_reset_at_idx;
DROP INDEX IF EXISTS audit_chain_entry_hash_idx;
DROP INDEX IF EXISTS audit_chain_clinic_seq_idx;
DROP INDEX IF EXISTS idempotency_clinic_created_idx;
DROP INDEX IF EXISTS idempotency_expires_idx;
DROP INDEX IF EXISTS pat_intake_clinic_status_idx;
DROP INDEX IF EXISTS pat_intake_token_idx;
DROP INDEX IF EXISTS pat_con_tracking_idx;
DROP INDEX IF EXISTS pat_con_token_idx;
DROP INDEX IF EXISTS pat_con_clinic_patient_idx;
DROP INDEX IF EXISTS storage_clinic_patient_idx;
DROP INDEX IF EXISTS storage_bucket_path_unique;
DROP INDEX IF EXISTS pat_att_clinic_patient_idx;
DROP INDEX IF EXISTS audit_logs_clinic_id_idx;
DROP INDEX IF EXISTS audit_logs_clinic_created_idx;
DROP INDEX IF EXISTS messages_clinic_phone_idx;
DROP INDEX IF EXISTS messages_clinic_updated_idx;
DROP INDEX IF EXISTS reminders_pat_name_trgm_idx;
DROP INDEX IF EXISTS reminders_title_trgm_idx;
DROP INDEX IF EXISTS reminders_clinic_updated_idx;
DROP INDEX IF EXISTS reminders_clinic_patient_idx;
DROP INDEX IF EXISTS reminders_clinic_staff_done_idx;
DROP INDEX IF EXISTS reminders_clinic_cat_due_idx;
DROP INDEX IF EXISTS reminders_clinic_done_due_idx;

ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_non_negative_qty_chk;
DROP INDEX IF EXISTS inventory_clinic_updated_idx;

ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_valid_amounts_chk;
DROP INDEX IF EXISTS ledger_clinic_tx_idx;
DROP INDEX IF EXISTS ledger_clinic_patient_idx;

ALTER TABLE financial_items DROP CONSTRAINT IF EXISTS financial_items_non_negative_amount_chk;
DROP INDEX IF EXISTS financials_clinic_updated_idx;
DROP INDEX IF EXISTS financials_clinic_kind_status_idx;
DROP INDEX IF EXISTS financials_clinic_patient_idx;
DROP INDEX IF EXISTS financials_clinic_status_due_idx;

DROP INDEX IF EXISTS implant_cases_clinic_updated_idx;
DROP INDEX IF EXISTS implant_cases_clinic_patient_idx;
DROP INDEX IF EXISTS lab_orders_clinic_updated_idx;
DROP INDEX IF EXISTS lab_orders_clinic_patient_idx;
DROP INDEX IF EXISTS lab_orders_clinic_due_idx;

ALTER TABLE treatments DROP CONSTRAINT IF EXISTS treatments_non_negative_prices_chk;
DROP INDEX IF EXISTS treatments_clinic_updated_idx;
DROP INDEX IF EXISTS treatments_clinic_doctor_idx;
DROP INDEX IF EXISTS treatments_clinic_date_idx;
DROP INDEX IF EXISTS treatments_clinic_patient_idx;

ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_no_patient_overlap;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_no_unit_overlap;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_no_doctor_overlap;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_valid_duration_chk;
DROP INDEX IF EXISTS appointments_patient_idx;
DROP INDEX IF EXISTS appointments_clinic_updated_idx;
DROP INDEX IF EXISTS appointments_clinic_doctor_date_idx;
DROP INDEX IF EXISTS appointments_clinic_date_idx;

DROP INDEX IF EXISTS patients_national_trgm_idx;
DROP INDEX IF EXISTS patients_file_trgm_idx;
DROP INDEX IF EXISTS patients_sec_phone_trgm_idx;
DROP INDEX IF EXISTS patients_phone_trgm_idx;
DROP INDEX IF EXISTS patients_name_trgm_idx;
DROP INDEX IF EXISTS patients_clinic_national_id_unique;
DROP INDEX IF EXISTS patients_clinic_name_idx;
DROP INDEX IF EXISTS patients_clinic_national_idx;
DROP INDEX IF EXISTS patients_clinic_sec_phone_idx;
DROP INDEX IF EXISTS patients_clinic_phone_idx;
DROP INDEX IF EXISTS patients_clinic_file_idx;
DROP INDEX IF EXISTS patients_clinic_archived_updated_idx;
DROP INDEX IF EXISTS patients_clinic_updated_idx;
DROP INDEX IF EXISTS staff_clinic_email_idx;

DELETE FROM schema_migrations WHERE version = '0002';
