-- BUG-P1-007 Dry-Run Proposal (DO NOT RUN ON PRODUCTION WITHOUT BACKUP + OWNER APPROVAL)
-- Converts financial_installment_settlements.amount from integer (max ~2.14B) to bigint.
-- Verified on isolated PG16 clone (md_p1_007_dryrun); treatments/financial_items/lab_orders/ledger_entries
-- are already bigint in migrated databases.

BEGIN;

ALTER TABLE financial_installment_settlements
  ALTER COLUMN amount TYPE bigint USING amount::bigint;

COMMIT;
