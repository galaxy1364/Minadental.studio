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
