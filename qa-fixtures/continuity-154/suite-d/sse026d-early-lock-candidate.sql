-- SSE-026D fixture-only experiment. Load AFTER SSE-026B candidate in a fresh DB.
-- Never install on clinical tables. All writers must acquire the gate BEFORE domain locks.
BEGIN;
DO $$ BEGIN IF current_database() <> 'minadental_test_sync_feed' THEN RAISE EXCEPTION 'FIXTURE_ONLY'; END IF; END $$;
CREATE FUNCTION md_sync_candidate.lock_clinic_writer(p_clinic text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF p_clinic IS NULL OR p_clinic = '' THEN RAISE EXCEPTION 'INVALID_CLINIC'; END IF;
  PERFORM pg_advisory_xact_lock(1296323408, hashtext(p_clinic));
END $$;
CREATE FUNCTION md_sync_candidate.require_clinic_writer(p_clinic text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF p_clinic IS NULL OR p_clinic = '' OR NOT EXISTS (
    SELECT 1 FROM pg_locks
    WHERE locktype='advisory' AND pid=pg_backend_pid() AND granted
      AND mode='ExclusiveLock' AND objsubid=2
      AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND classid::bigint=1296323408
      AND objid::bigint=(hashtext(p_clinic)::bigint & 4294967295::bigint)
  ) THEN RAISE EXCEPTION 'CLINIC_WRITER_GATE_REQUIRED'; END IF;
END $$;
-- pg_locks cannot distinguish a session lock from a transaction lock; controlled
-- fixtures only, not a security boundary or proof that lock was acquired first.
CREATE OR REPLACE FUNCTION md_sync_candidate.append_change(p_clinic text,p_type text,p_id text,p_operation text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_seq bigint;
BEGIN
  PERFORM md_sync_candidate.require_clinic_writer(p_clinic);
  IF p_type IS NULL OR p_type='' OR p_id IS NULL OR p_id='' OR p_operation IS NULL OR p_operation NOT IN ('invalidate','delete') THEN
    RAISE EXCEPTION 'INVALID_CHANGE';
  END IF;
  INSERT INTO md_sync_candidate.clinic_clock AS c(clinic_id,last_seq) VALUES(p_clinic,1)
    ON CONFLICT(clinic_id) DO UPDATE SET last_seq=c.last_seq+1 RETURNING last_seq INTO v_seq;
  INSERT INTO md_sync_candidate.change_log VALUES(p_clinic,v_seq,p_type,p_id,p_operation);
  RETURN v_seq;
END $$;
CREATE OR REPLACE FUNCTION md_sync_candidate.capture_row()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_NARGS <> 1 THEN RAISE EXCEPTION 'INVALID_TRIGGER_CONFIG'; END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM md_sync_candidate.require_clinic_writer(OLD.clinic_id::text);
    PERFORM md_sync_candidate.append_change(OLD.clinic_id::text,TG_ARGV[0],OLD.id::text,'delete'); RETURN OLD;
  END IF;
  PERFORM md_sync_candidate.require_clinic_writer(NEW.clinic_id::text);
  IF TG_OP = 'UPDATE' THEN
    IF OLD.clinic_id IS DISTINCT FROM NEW.clinic_id OR OLD.id IS DISTINCT FROM NEW.id THEN RAISE EXCEPTION 'CHANGE_IDENTITY_IMMUTABLE'; END IF;
    IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  END IF;
  PERFORM md_sync_candidate.append_change(NEW.clinic_id::text,TG_ARGV[0],NEW.id::text,'invalidate'); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION md_sync_candidate.lock_clinic_writer(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION md_sync_candidate.require_clinic_writer(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION md_sync_candidate.append_change(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION md_sync_candidate.capture_row() FROM PUBLIC;
COMMIT;
