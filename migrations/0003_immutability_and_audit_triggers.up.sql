-- Migration 0003 UP: Append-Only Immutability Triggers (Audit Log + Financial Ledger/Payments) and Automatic Audit Capture
-- Reversible via 0003_immutability_and_audit_triggers.down.sql

-- 1. Strictly prohibit UPDATE or DELETE on audit_logs and audit_hash_chain (T-DB-007)
CREATE OR REPLACE FUNCTION fn_block_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is strictly append-only; % on % is forbidden', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_mutation();

DROP TRIGGER IF EXISTS trg_audit_hash_chain_immutable ON audit_hash_chain;
CREATE TRIGGER trg_audit_hash_chain_immutable
  BEFORE UPDATE OR DELETE ON audit_hash_chain
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_mutation();

-- 2. Strictly prohibit UPDATE or DELETE on double-entry ledger_entries (T-DB-008)
CREATE OR REPLACE FUNCTION fn_block_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'financial ledger is strictly append-only; % on ledger_entries is forbidden (insert a compensating adjustment entry instead)', TG_OP
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;
CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_ledger_mutation();

-- 3. Strictly prohibit direct UPDATE or DELETE of recorded financial payments/refunds/adjustments (T-DB-008)
CREATE OR REPLACE FUNCTION fn_block_payment_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.kind IN ('payment', 'refund', 'adjustment_debit', 'adjustment_credit') OR OLD.status = 'paid' THEN
    RAISE EXCEPTION 'direct % of recorded payment/ledger financial item (%) is forbidden; record a compensating adjustment entry', TG_OP, OLD.id
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_items_payment_immutable ON financial_items;
CREATE TRIGGER trg_financial_items_payment_immutable
  BEFORE UPDATE OR DELETE ON financial_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_payment_mutation();

-- 4. Automatic DB-level audit log capture on clinical and financial mutations (T-DB-007)
CREATE OR REPLACE FUNCTION fn_capture_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clinic_id TEXT;
  v_entity_id TEXT;
  v_actor_uid TEXT;
  v_actor_email TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_clinic_id := COALESCE(OLD.clinic_id, 'default-clinic');
    v_entity_id := OLD.id::TEXT;
  ELSE
    v_clinic_id := COALESCE(NEW.clinic_id, 'default-clinic');
    v_entity_id := NEW.id::TEXT;
  END IF;

  v_actor_uid := COALESCE(NULLIF(current_setting('app.user_uid', true), ''), current_user);
  v_actor_email := COALESCE(NULLIF(current_setting('app.user_email', true), ''), current_user || '@local');

  INSERT INTO audit_logs (clinic_id, actor_uid, actor_email, action, entity_type, entity_id)
  VALUES (v_clinic_id, v_actor_uid, v_actor_email, TG_OP, TG_TABLE_NAME, v_entity_id);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_patients ON patients;
CREATE TRIGGER trg_audit_patients
  AFTER INSERT OR UPDATE OR DELETE ON patients
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_appointments ON appointments;
CREATE TRIGGER trg_audit_appointments
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_treatments ON treatments;
CREATE TRIGGER trg_audit_treatments
  AFTER INSERT OR UPDATE OR DELETE ON treatments
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_financial_items ON financial_items;
CREATE TRIGGER trg_audit_financial_items
  AFTER INSERT OR UPDATE OR DELETE ON financial_items
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_audit_ledger_entries ON ledger_entries;
CREATE TRIGGER trg_audit_ledger_entries
  AFTER INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION fn_capture_audit_log();

INSERT INTO schema_migrations (version) VALUES ('0003') ON CONFLICT (version) DO NOTHING;
