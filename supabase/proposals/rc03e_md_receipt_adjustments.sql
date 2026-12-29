-- RC03-E PROPOSAL MIGRATION (TEST / REVIEW ONLY — DO NOT APPLY TO LIVE SUPABASE WITHOUT EXPLICIT OWNER APPROVAL)
-- Apply after supabase/proposals/rc03d_md_receipt_events.sql before enabling direct receipts.
-- Adds append-only refund/reversal linkage and immutability triggers.

ALTER TABLE md_receipt_events
  ADD COLUMN event_kind text NOT NULL DEFAULT 'receipt',
  ADD COLUMN original_document text,
  ADD COLUMN reason text,
  ADD CONSTRAINT md_origin_fk FOREIGN KEY (clinic_id, original_document)
    REFERENCES md_receipt_events (clinic_id, document_id),
  ADD CONSTRAINT md_event_shape CHECK (
    (event_kind = 'receipt' AND original_document IS NULL AND reason IS NULL)
    OR (
      event_kind IN ('refund', 'reversal')
      AND original_document IS NOT NULL
      AND original_document <> document_id
      AND reason IS NOT NULL
      AND length(btrim(reason)) BETWEEN 1 AND 240
    )
  );

CREATE INDEX IF NOT EXISTS md_origin_idx
  ON md_receipt_events (clinic_id, original_document);

CREATE OR REPLACE FUNCTION md_freeze_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'POSTED_RECEIPT_IMMUTABLE' USING ERRCODE = '23514';
END $$;

DROP TRIGGER IF EXISTS md_no_event_change ON md_receipt_events;
CREATE TRIGGER md_no_event_change
  BEFORE UPDATE OR DELETE ON md_receipt_events
  FOR EACH ROW EXECUTE FUNCTION md_freeze_event();

CREATE OR REPLACE FUNCTION md_guard_posted_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM md_receipt_events
    WHERE clinic_id = OLD.clinic_id AND document_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'POSTED_RECEIPT_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS md_no_posted_change ON financial_items;
CREATE TRIGGER md_no_posted_change
  BEFORE UPDATE OR DELETE ON financial_items
  FOR EACH ROW EXECUTE FUNCTION md_guard_posted_document();
