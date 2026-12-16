import assert from 'node:assert/strict';
import {
  applyAllUpMigrations,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db008_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);
    runPsqlSql(dbName, 'CREATE EXTENSION IF NOT EXISTS pgtap;');

    // Seed clinic, patient, balanced double-entry ledger rows (BIGINT Rials), and a recorded payment
    runPsqlSql(
      dbName,
      `INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-fin', 'کلینیک مالی', 'admin@fin.local');
INSERT INTO patients (id, clinic_id, file_number, full_name, phone) VALUES ('pat-fin-1', 'clinic-fin', '6001', 'بیمار مالی', '09128880001');

BEGIN;
SET LOCAL app.clinic_id = 'clinic-fin';
SET LOCAL app.user_uid = 'uid-sec-1';
SET LOCAL app.user_email = 'sec@fin.local';
SET LOCAL ROLE md_role_secretary;

-- Record balanced double-entry invoice + payment (50,000,000 Rials)
INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, description, actor_uid)
VALUES
  ('clinic-fin', 'tx-pay-1', 'pat-fin-1', 'pay-1', '1010-CASH', 'debit', 50000000, 0, 'دریافت کارتخوان', 'uid-sec-1'),
  ('clinic-fin', 'tx-pay-1', 'pat-fin-1', 'pay-1', '1200-AR',   'credit', 0, 50000000, 'تسویه بدهی بیمار', 'uid-sec-1');

INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
VALUES ('pay-1', 'clinic-fin', 'pat-fin-1', 'بیمار مالی', 'payment', 'پرداخت کارتخوان', 50000000, '1405-09-23', 'paid');
COMMIT;`
    );

    // RED PROOF: Direct UPDATE/DELETE on ledger_entries & recorded payment MUST fail cleanly!
    const redLedgerUpd = runPsqlSql(dbName, "UPDATE ledger_entries SET debit_rial = 1 WHERE transaction_id = 'tx-pay-1';", true);
    assert.notEqual(redLedgerUpd.status, 0, 'Red proof: UPDATE on ledger_entries MUST fail');
    assert.match(redLedgerUpd.stderr, /financial ledger is strictly append-only/i);

    const redPayUpd = runPsqlSql(dbName, "UPDATE financial_items SET amount = 100 WHERE id = 'pay-1';", true);
    assert.notEqual(redPayUpd.status, 0, 'Red proof: Direct UPDATE on recorded payment MUST fail');
    assert.match(redPayUpd.stderr, /direct UPDATE of recorded payment/i);

    redProofLines.push('[RED_PROOF T-DB-008-A] Direct UPDATE on ledger_entries rejected:');
    redProofLines.push(redLedgerUpd.stderr.trim());
    redProofLines.push('[RED_PROOF T-DB-008-B] Direct UPDATE on recorded financial payment rejected:');
    redProofLines.push(redPayUpd.stderr.trim());

    // pgTAP comprehensive append-only verification
    const tapSql = `
BEGIN;
SELECT plan(12);

-- 1. Superuser direct mutations on ledger_entries & paid financial_items MUST be rejected
SELECT throws_ok(
  $q$UPDATE ledger_entries SET credit_rial = 0 WHERE transaction_id = 'tx-pay-1'$q$,
  '42501', NULL, 'Direct UPDATE on ledger_entries rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM ledger_entries WHERE transaction_id = 'tx-pay-1'$q$,
  '42501', NULL, 'Direct DELETE on ledger_entries rejected with 42501'
);
SELECT throws_ok(
  $q$UPDATE financial_items SET amount = 1 WHERE id = 'pay-1'$q$,
  '42501', NULL, 'Direct UPDATE on recorded payment in financial_items rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM financial_items WHERE id = 'pay-1'$q$,
  '42501', NULL, 'Direct DELETE on recorded payment in financial_items rejected with 42501'
);

-- 2. Admin role ALSO blocked from direct edit/delete of recorded payment or ledger_entries
SET LOCAL app.clinic_id = 'clinic-fin';
SET LOCAL app.user_uid = 'uid-admin-fin';
SET LOCAL app.user_email = 'admin@fin.local';
SET LOCAL ROLE md_role_admin;

SELECT throws_ok(
  $q$UPDATE ledger_entries SET description = 'تغییر غیرمجاز' WHERE transaction_id = 'tx-pay-1'$q$,
  '42501', NULL, 'Admin UPDATE on ledger_entries rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM ledger_entries WHERE transaction_id = 'tx-pay-1'$q$,
  '42501', NULL, 'Admin DELETE on ledger_entries rejected with 42501'
);
SELECT throws_ok(
  $q$UPDATE financial_items SET amount = 25000000 WHERE id = 'pay-1'$q$,
  '42501', NULL, 'Admin direct UPDATE of payment amount rejected with 42501'
);
SELECT throws_ok(
  $q$DELETE FROM financial_items WHERE id = 'pay-1'$q$,
  '42501', NULL, 'Admin direct DELETE of recorded payment rejected with 42501'
);

-- 3. Compensating adjustment entry (append-only reversal) SUCCEEDS and keeps original row intact + balanced!
SELECT lives_ok(
  $q$INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
     VALUES ('adj-1', 'clinic-fin', 'pat-fin-1', 'بیمار مالی', 'adjustment_debit', 'سند تعدیل اصلاح مبلغ', 10000000, '1405-09-23', 'paid')$q$,
  'Compensating adjustment_debit INSERT succeeds'
);
SELECT lives_ok(
  $q$INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, description, actor_uid)
     VALUES
       ('clinic-fin', 'tx-adj-1', 'pat-fin-1', 'adj-1', '1200-AR',   'debit',  10000000, 0, 'اصلاح بستانکاری', 'uid-admin-fin'),
       ('clinic-fin', 'tx-adj-1', 'pat-fin-1', 'adj-1', '1010-CASH', 'credit', 0, 10000000, 'استرداد جزئی', 'uid-admin-fin')$q$,
  'Compensating double-entry ledger_entries INSERT succeeds'
);

-- 4. Verify double-entry balance (SUM(debit_rial) == SUM(credit_rial)) AND original payment untouched!
SELECT is(
  (SELECT (SUM(debit_rial) - SUM(credit_rial))::BIGINT FROM ledger_entries WHERE clinic_id = 'clinic-fin'),
  0::BIGINT,
  'Double-entry ledger remains perfectly balanced (SUM(debit) == SUM(credit), error = 0 Rials)'
);
SELECT is(
  (SELECT amount FROM financial_items WHERE id = 'pay-1'),
  50000000::BIGINT,
  'Original payment row remains completely intact after rejected edits and compensating adjustment'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
`;
    const tapRes = runPsqlSql(dbName, tapSql);
    const notOk = tapRes.stdout.match(/^not ok /gm) || [];
    const ok = tapRes.stdout.match(/^\s*ok \d+ -/gm) || [];
    assert.equal(notOk.length, 0, `T-DB-008 pgTAP failures:\n${tapRes.stdout}`);
    assert.equal(ok.length, 12, `Expected 12 pgTAP ok assertions, got ${ok.length}`);

    const summarySql = runPsqlSql(
      dbName,
      'SELECT transaction_id, account_code, entry_type, debit_rial, credit_rial FROM ledger_entries ORDER BY id;'
    );

    writeArtifact(
      'psql_output.txt',
      `=== T-DB-008 APPEND-ONLY LEDGER & PAYMENT IMMUTABILITY (12/12 pgTAP OK) ===\n${tapRes.stdout}\n\n=== LEDGER ENTRIES ===\n${summarySql.stdout}\n`
    );
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-008 PASS_CANDIDATE: Double-entry ledger_entries & recorded payments strictly append-only; direct UPDATE/DELETE rejected (42501); compensating adjustment keeps 0-Rial balance (12/12 pgTAP ok, seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-008 FAILED:', err);
  process.exit(1);
});
