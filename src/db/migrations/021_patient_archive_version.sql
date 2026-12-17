-- QA candidate: per-row archive generation changes on every insert/update.
-- Apply only in reviewed isolated environments until release gates permit migration.
BEGIN;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS archive_version uuid NOT NULL DEFAULT gen_random_uuid();
-- NULL preserves the historical fact that older operations had no supplied version.
ALTER TABLE patient_archive_receipts ADD COLUMN IF NOT EXISTS expected_patient_version uuid;
CREATE OR REPLACE FUNCTION md_rotate_patient_archive_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.archive_version := gen_random_uuid();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS md_patient_archive_version_rotate ON patients;
CREATE TRIGGER md_patient_archive_version_rotate BEFORE INSERT OR UPDATE ON patients
FOR EACH ROW EXECUTE FUNCTION md_rotate_patient_archive_version();
COMMIT;
-- Backup/restore and old-client policy still require separate acceptance.
