-- Candidate: disposable fixture only until explicitly approved.
BEGIN;
CREATE TABLE IF NOT EXISTS financial_installment_settlements (
 source_id text PRIMARY KEY, payment_id text NOT NULL UNIQUE,
 clinic_id text NOT NULL, actor_uid text NOT NULL,
 amount integer NOT NULL CHECK (amount > 0), settled_date_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- Retain settlement links: removing them permits duplicate semantic settlement.
