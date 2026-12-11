-- Candidate: isolated synthetic fixture only. Never assign a guessed key to old settlements.
BEGIN;
ALTER TABLE financial_installment_settlements ADD COLUMN IF NOT EXISTS operation_id text REFERENCES financial_operation_receipts(operation_id);
CREATE UNIQUE INDEX IF NOT EXISTS financial_installment_settlements_operation_id_key ON financial_installment_settlements(operation_id);
COMMIT;
-- Historical null operation IDs remain historical, not recoverable by guessing.
