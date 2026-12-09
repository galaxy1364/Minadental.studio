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
