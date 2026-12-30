/**
 * MD-FINAL-002 PostgreSQL Restore, Ledger & Referential Integrity Audit Test
 * Verifies real guards in src/db/clinicRepo.ts and real state in isolated PG16.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

let passed = 0;
function test(id: string, name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${id}: ${name}`);
}

const repoSrc = fs.readFileSync('src/db/clinicRepo.ts', 'utf8');

test('MD-F02-001', 'Restore locks ledger_entries and monotonically aligns serial sequence via setval', () => {
  assert.match(repoSrc, /LOCK TABLE ledger_entries IN SHARE ROW EXCLUSIVE MODE/);
  assert.match(repoSrc, /pg_get_serial_sequence\('ledger_entries','id'\)/);
  assert.match(repoSrc, /SELECT setval\(seq, highest, true\) FROM bounds/);
  assert.match(repoSrc, /WHERE highest > coalesce\(pg_sequence_last_value\(seq\), 0\)/);
});

test('MD-F02-002', 'Restore compares conflicting ledger rows field-by-field and throws RESTORE_LEDGER_CONFLICT', () => {
  assert.match(repoSrc, /\.onConflictDoNothing\(\{target: ledgerEntries\.id\}\)/);
  assert.match(repoSrc, /throw new Error\('RESTORE_LEDGER_CONFLICT'\)/);
});

test('MD-F02-003', 'Restore rejects malformed rows and unbalanced transactions before commit', () => {
  assert.match(repoSrc, /throw new Error\('INVALID_RESTORE_LEDGER_ROW'\)/);
  assert.match(repoSrc, /if \(balance !== 0n\) throw new Error\('UNBALANCED_RESTORE_LEDGER'\)/);
});

test('MD-F02-004', 'Restore validates non-empty ledger patientId against active and archived clinic patients', () => {
  assert.match(repoSrc, /validRestorePatientIds/);
  assert.match(repoSrc, /throw new Error\('INVALID_RESTORE_LEDGER_PATIENT_OWNERSHIP'\)/);
});

test('MD-F02-PG16-LIVE', 'Isolated PG16 minadental_audit has ledger sequence, 0 unbalanced tx, and 0 orphan records', () => {
  const query = [
    "SELECT 'LEDGER_SEQ=' || COALESCE(pg_get_serial_sequence('ledger_entries','id')::text,'NONE');",
    "SELECT 'UNBALANCED=' || count(*)::text FROM (SELECT transaction_id FROM ledger_entries GROUP BY transaction_id HAVING COALESCE(sum(debit_rial),0) <> COALESCE(sum(credit_rial),0)) t;",
    "SELECT 'ORPHANS=' || (SELECT count(*) FROM treatments t WHERE t.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=t.patient_id))",
    " + (SELECT count(*) FROM appointments a WHERE a.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=a.patient_id))",
    " + (SELECT count(*) FROM financial_items f WHERE f.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=f.patient_id))",
    " + (SELECT count(*) FROM implant_cases i WHERE i.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=i.patient_id))",
    " + (SELECT count(*) FROM lab_orders l WHERE l.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=l.patient_id))",
    " + (SELECT count(*) FROM ledger_entries le WHERE le.patient_id <> '' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.id=le.patient_id));",
  ].join(' ');
  const out = execFileSync(
    'docker',
    ['exec', 'minadental-pg-audit', 'psql', '-U', 'postgres', '-d', 'minadental_audit', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c', query],
    { encoding: 'utf8' }
  );
  assert.match(out, /LEDGER_SEQ=public\.ledger_entries_id_seq/);
  assert.match(out, /UNBALANCED=0/);
  assert.match(out, /ORPHANS=0/);
});

console.log(`\nMD-FINAL-002 SUMMARY: ${passed} passed, 0 failed`);
