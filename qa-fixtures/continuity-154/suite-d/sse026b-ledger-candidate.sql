-- SSE-026B research candidate, NOT a production migration.
-- Run ONLY in a fresh disposable PostgreSQL database named minadental_test_sync_feed.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'minadental_test_sync_feed' THEN
    RAISE EXCEPTION 'ISOLATED_FIXTURE_DATABASE_REQUIRED';
  END IF;
END $$;
CREATE SCHEMA md_sync_candidate;
REVOKE ALL ON SCHEMA md_sync_candidate FROM PUBLIC;
CREATE TABLE md_sync_candidate.clinic_clock (
  clinic_id text PRIMARY KEY CHECK (length(clinic_id) > 0),
  last_seq bigint NOT NULL CHECK (last_seq > 0)
);
CREATE TABLE md_sync_candidate.change_log (
  clinic_id text NOT NULL,
  seq bigint NOT NULL CHECK (seq > 0),
  entity_type text NOT NULL CHECK (length(entity_type) > 0),
  entity_id text NOT NULL CHECK (length(entity_id) > 0),
  operation text NOT NULL CHECK (operation IN ('invalidate','delete')),
  PRIMARY KEY (clinic_id, seq),
  FOREIGN KEY (clinic_id) REFERENCES md_sync_candidate.clinic_clock(clinic_id)
);
REVOKE ALL ON ALL TABLES IN SCHEMA md_sync_candidate FROM PUBLIC;
-- This function must execute inside the same transaction as the clinical write.
-- The row lock is held until commit/rollback. Never call in a separate transaction.
CREATE FUNCTION md_sync_candidate.append_change(p_clinic text,p_type text,p_id text,p_operation text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE v_seq bigint;
BEGIN
  IF p_clinic IS NULL OR p_clinic = '' OR p_type IS NULL OR p_type = '' OR p_id IS NULL OR p_id = ''
    OR p_operation IS NULL OR p_operation NOT IN ('invalidate','delete') THEN
    RAISE EXCEPTION 'INVALID_CHANGE';
  END IF;
  INSERT INTO md_sync_candidate.clinic_clock AS c(clinic_id,last_seq)
    VALUES(p_clinic,1)
    ON CONFLICT(clinic_id) DO UPDATE SET last_seq=c.last_seq+1
    RETURNING last_seq INTO v_seq;
  INSERT INTO md_sync_candidate.change_log(clinic_id,seq,entity_type,entity_id,operation)
    VALUES(p_clinic,v_seq,p_type,p_id,p_operation);
  RETURN v_seq;
END $$;
REVOKE ALL ON FUNCTION md_sync_candidate.append_change(text,text,text,text) FROM PUBLIC;
-- Only attach after coverage/lock-order audit; fixture table in separate test SQL.
-- For soft archive/restore, invalidate means re-read authorized current state.
-- No clinical payload, no direct client read privilege, no HTTP endpoint yet.
CREATE FUNCTION md_sync_candidate.capture_row()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_NARGS <> 1 THEN RAISE EXCEPTION 'INVALID_TRIGGER_CONFIG'; END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM md_sync_candidate.append_change(OLD.clinic_id::text,TG_ARGV[0],OLD.id::text,'delete');
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.clinic_id IS DISTINCT FROM NEW.clinic_id OR OLD.id IS DISTINCT FROM NEW.id THEN
      RAISE EXCEPTION 'CHANGE_IDENTITY_IMMUTABLE';
    END IF;
    IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  END IF;
  PERFORM md_sync_candidate.append_change(NEW.clinic_id::text,TG_ARGV[0],NEW.id::text,'invalidate');
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION md_sync_candidate.capture_row() FROM PUBLIC;
COMMIT;
