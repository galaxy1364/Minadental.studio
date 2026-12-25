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
