-- Migration 0003 DOWN: Rollback all immutability and audit triggers and functions

DROP TRIGGER IF EXISTS trg_audit_ledger_entries ON ledger_entries;
DROP TRIGGER IF EXISTS trg_audit_financial_items ON financial_items;
DROP TRIGGER IF EXISTS trg_audit_treatments ON treatments;
DROP TRIGGER IF EXISTS trg_audit_appointments ON appointments;
DROP TRIGGER IF EXISTS trg_audit_patients ON patients;
DROP FUNCTION IF EXISTS fn_capture_audit_log();

DROP TRIGGER IF EXISTS trg_financial_items_payment_immutable ON financial_items;
DROP FUNCTION IF EXISTS fn_block_payment_mutation();

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;
DROP FUNCTION IF EXISTS fn_block_ledger_mutation();

DROP TRIGGER IF EXISTS trg_audit_hash_chain_immutable ON audit_hash_chain;
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP FUNCTION IF EXISTS fn_block_audit_mutation();

DELETE FROM schema_migrations WHERE version = '0003';
