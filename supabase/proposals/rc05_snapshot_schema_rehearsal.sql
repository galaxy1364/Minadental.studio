-- MinaDental RC05: isolated rehearsal only. Run with psql -v ON_ERROR_STOP=1.
-- Refuse existing objects. No patient data is needed. Rehearsal rolls back.
-- Match src/db/schema.ts. Review timezone and server permissions before promotion.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

CREATE TABLE public.tax_invoices (
  id text PRIMARY KEY,
  clinic_id text NOT NULL,
  patient_id text NOT NULL,
  treatment_id text NOT NULL DEFAULT '',
  tax_id text NOT NULL UNIQUE,
  reference_tax_id text NOT NULL DEFAULT '',
  invoice_type integer NOT NULL DEFAULT 1,
  subject integer NOT NULL DEFAULT 1,
  buyer_national_id text NOT NULL DEFAULT '',
  buyer_name text NOT NULL,
  service_code text NOT NULL,
  service_title text NOT NULL,
  gross_rial bigint NOT NULL DEFAULT 0,
  discount_rial bigint NOT NULL DEFAULT 0,
  net_rial bigint NOT NULL DEFAULT 0,
  vat_rate_pct integer NOT NULL DEFAULT 0,
  vat_rial bigint NOT NULL DEFAULT 0,
  total_bill_rial bigint NOT NULL DEFAULT 0,
  payload_json text NOT NULL,
  queue_status text NOT NULL DEFAULT 'queued',
  retry_count integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  moadian_ref_uid text NOT NULL DEFAULT '',
  issued_at_ms bigint NOT NULL DEFAULT 0,
  created_by_uid text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE public.tax_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_invoices FROM PUBLIC, anon, authenticated;
CREATE INDEX tax_invoices_clinic_status_idx ON public.tax_invoices (clinic_id, queue_status);
CREATE INDEX tax_invoices_clinic_patient_idx ON public.tax_invoices (clinic_id, patient_id);
CREATE INDEX tax_invoices_ref_idx ON public.tax_invoices (clinic_id, reference_tax_id);

CREATE TABLE public.sms_opt_outs (
  id text PRIMARY KEY,
  clinic_id text NOT NULL,
  phone_normalized text NOT NULL,
  status text NOT NULL DEFAULT 'opted_out',
  source_command text NOT NULL DEFAULT '11',
  reason text NOT NULL DEFAULT '',
  updated_at_iso text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE public.sms_opt_outs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sms_opt_outs FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX sms_opt_outs_clinic_phone_unique ON public.sms_opt_outs (clinic_id, phone_normalized);
CREATE INDEX sms_opt_outs_clinic_status_idx ON public.sms_opt_outs (clinic_id, status);

CREATE TABLE public.dsar_requests (
  id text PRIMARY KEY,
  clinic_id text NOT NULL,
  patient_id text NOT NULL,
  request_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_at_iso text NOT NULL,
  due_at_iso text NOT NULL,
  fulfilled_at_iso text NOT NULL DEFAULT '',
  export_sha256 text NOT NULL DEFAULT '',
  handled_by_uid text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE public.dsar_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dsar_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX dsar_clinic_patient_idx ON public.dsar_requests (clinic_id, patient_id);
CREATE INDEX dsar_clinic_status_idx ON public.dsar_requests (clinic_id, status);

SELECT table_name, count(*) AS columns FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('tax_invoices','sms_opt_outs','dsar_requests')
GROUP BY table_name ORDER BY table_name;
ROLLBACK;
