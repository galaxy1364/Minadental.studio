-- Candidate migration: isolated synthetic validation only; do not backfill guessed operation IDs.
BEGIN;
CREATE TABLE IF NOT EXISTS patient_archive_receipts (
  operation_id text PRIMARY KEY,
  clinic_id text NOT NULL,
  actor_uid text NOT NULL,
  patient_id text NOT NULL,
  committed_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- Historical receipts intentionally survive patient restoration. Backup/restore preservation remains a release gate.
