-- RC03-D PROPOSAL MIGRATION (TEST / REVIEW ONLY — DO NOT APPLY TO LIVE SUPABASE WITHOUT EXPLICIT OWNER APPROVAL)
-- Append-only direct receipt event ledger for new direct-v1 receipts. No backfill of legacy rows.
-- Ensure pg_dump backup, preflight validation, and independent DBA review before any production execution.

CREATE TABLE IF NOT EXISTS md_receipt_events (
  clinic_id text NOT NULL,
  operation_id text NOT NULL,
  document_id text NOT NULL,
  actor_uid text NOT NULL,
  patient_id text NOT NULL,
  method text NOT NULL CHECK (method IN ('cash', 'pos', 'transfer')),
  account_id text NOT NULL,
  bank_ref text NOT NULL,
  amount_rial bigint NOT NULL CHECK (amount_rial > 0),
  paid_at timestamptz NOT NULL,
  paid_day text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ledger_tx text NOT NULL,
  document_version text NOT NULL,
  request_digest text NOT NULL,
  PRIMARY KEY (clinic_id, operation_id),
  UNIQUE (clinic_id, document_id),
  UNIQUE (clinic_id, ledger_tx),
  CHECK (
    (method = 'cash' AND account_id = '' AND bank_ref = '')
    OR (method <> 'cash' AND account_id <> '' AND bank_ref <> '')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS md_receipt_bank_ref
  ON md_receipt_events (clinic_id, account_id, bank_ref)
  WHERE method <> 'cash';

CREATE INDEX IF NOT EXISTS md_receipt_day
  ON md_receipt_events (clinic_id, paid_day);
