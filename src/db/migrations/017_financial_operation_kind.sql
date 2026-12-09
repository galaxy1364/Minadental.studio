-- Candidate migration; disposable fixture only until explicit approval.
BEGIN;
ALTER TABLE financial_operation_receipts ADD COLUMN IF NOT EXISTS operation_kind text NOT NULL DEFAULT 'upsert';
COMMIT;
-- Existing receipts are upserts. Do not remove historical receipts.
