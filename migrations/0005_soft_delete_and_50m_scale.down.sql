-- Migration 0005 (DOWN): Rollback universal soft-delete columns & partial keyset indexes
-- NOTE: Only safe in disposable/staging environments or before soft-delete data is populated.

BEGIN;

DROP INDEX IF EXISTS treatments_archived_review_idx;
DROP INDEX IF EXISTS financial_items_archived_review_idx;
DROP INDEX IF EXISTS patients_archived_review_idx;

DROP INDEX IF EXISTS patient_intakes_active_keyset_idx;
DROP INDEX IF EXISTS patient_consents_active_keyset_idx;
DROP INDEX IF EXISTS patient_attachments_active_keyset_idx;
DROP INDEX IF EXISTS clinic_messages_active_keyset_idx;
DROP INDEX IF EXISTS reminders_active_keyset_idx;
DROP INDEX IF EXISTS inventory_items_active_keyset_idx;
DROP INDEX IF EXISTS financial_items_active_keyset_idx;
DROP INDEX IF EXISTS implant_cases_active_keyset_idx;
DROP INDEX IF EXISTS lab_orders_active_keyset_idx;
DROP INDEX IF EXISTS treatments_active_keyset_idx;
DROP INDEX IF EXISTS appointments_active_keyset_idx;
DROP INDEX IF EXISTS patients_active_keyset_idx;

ALTER TABLE patient_intakes
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE patient_consents
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE patient_attachments
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE clinic_messages
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE reminders
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE inventory_items
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE financial_items
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE implant_cases
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE lab_orders
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE treatments
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

ALTER TABLE appointments
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS archived_at;

-- Keep pre-existing patients.archived_at column intact
ALTER TABLE patients
  DROP COLUMN IF EXISTS delete_reason,
  DROP COLUMN IF EXISTS deleted_by_uid;

DELETE FROM schema_migrations WHERE version = '0005_soft_delete_and_50m_scale';

COMMIT;
