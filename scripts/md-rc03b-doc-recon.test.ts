/**
 * MD-RC03-B Document-Level Reconciliation Test Suite (B-D01 .. B-D10)
 *
 * Runs against isolated local PostgreSQL (minadental_audit) using synthetic IDs
 * with prefix 'rc03b_' and cleans up only those synthetic rows in finally().
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pool } from '../src/db/index.ts';
import {
  reconcileDueDocumentsSql,
  upsertEntitySql,
} from '../src/db/clinicRepo.ts';

const CLINIC = 'minadental_main';
const D1 = '1405-05-01';
const D2 = '1405-05-02';
const D_EMPTY = '1405-09-19';
const M = 1_000_000;

const ctx = { isOwner: true, staff: { role: 'admin', permissions: [] } } as const;

const assertIsolatedTestDb = async () => {
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = rows[0]?.db ?? '';
  assert.match(dbName, /(_iso|_synthetic|_tmp)$/, `Refusing destructive tamper simulation on non-isolated DB: ${dbName}`);
};

async function withLedgerTamperAllowed<T>(fn: () => Promise<T>): Promise<T> {
  await assertIsolatedTestDb();
  await pool.query('ALTER TABLE ledger_entries DISABLE TRIGGER USER');
  await pool.query('ALTER TABLE financial_items DISABLE TRIGGER USER');
  try {
    return await fn();
  } finally {
    await pool.query('ALTER TABLE financial_items ENABLE TRIGGER USER');
    await pool.query('ALTER TABLE ledger_entries ENABLE TRIGGER USER');
  }
}

async function cleanup() {
  await withLedgerTamperAllowed(async () => {
    await pool.query("DELETE FROM ledger_entries WHERE clinic_id = $1 AND (transaction_id LIKE 'rc03b_%' OR financial_item_id LIKE 'rc03b_%' OR patient_id LIKE 'rc03b_%')", [CLINIC]);
    await pool.query("DELETE FROM financial_items WHERE clinic_id = $1 AND id LIKE 'rc03b_%'", [CLINIC]);
    await pool.query("DELETE FROM patients WHERE clinic_id = $1 AND id LIKE 'rc03b_%'", [CLINIC]);
  });
}

async function seedPatients() {
  await pool.query(
    `INSERT INTO patients (id, clinic_id, full_name, phone, file_number)
     VALUES ('rc03b_A', $1, 'بیمار الف', '', 'RC03B-1'),
            ('rc03b_B', $1, 'بیمار ب', '', 'RC03B-2')
     ON CONFLICT (id) DO NOTHING`,
    [CLINIC]
  );
}

async function saveFin(record: Record<string, unknown>, expectedUpdatedAt?: string) {
  return upsertEntitySql({
    entityType: 'financial',
    record,
    expectedUpdatedAt,
    ctx: ctx as unknown as Parameters<typeof upsertEntitySql>[0]['ctx'],
    actorUid: 'rc03b-tester',
    actorEmail: 'rc03b@example.invalid',
  });
}

test('MD-RC03-B: B-D01 through B-D10 document-level reconciliation on live PG16', async () => {
  const prevUnit = process.env.MD_VERIFIED_STORAGE_UNIT;
  process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';
  await cleanup();
  try {
    await seedPatients();

    // B-D02: Day with zero documents -> NOT_COMPARED
    const emptyRes = await reconcileDueDocumentsSql(D_EMPTY);
    assert.equal(emptyRes.scope, 'FINANCIAL_DOCUMENT_DUE_DATE');
    assert.equal(emptyRes.status, 'NOT_COMPARED');
    assert.equal(emptyRes.documentCount, '0');

    // B-D04: Invalid Jalali date -> throws INVALID_REPORT_DATE
    await assert.rejects(() => reconcileDueDocumentsSql('1405-12-31'), /INVALID_REPORT_DATE/);

    // B-D05: Unknown storage unit -> throws UNVERIFIED_STORAGE_UNIT
    delete process.env.MD_VERIFIED_STORAGE_UNIT;
    await assert.rejects(() => reconcileDueDocumentsSql(D1), /UNVERIFIED_STORAGE_UNIT/);
    process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';

    // B-D01: Multiple payment channels, expense, and refund on D1
    await saveFin({ id: 'rc03b_cash', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'payment', status: 'paid', paymentMethod: 'cash', amount: 5 * M, dueDateKey: D1, title: 'نقدی' });
    await saveFin({ id: 'rc03b_pos', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'payment', status: 'paid', paymentMethod: 'pos', amount: 4 * M, dueDateKey: D1, title: 'کارت‌خوان' });
    await saveFin({ id: 'rc03b_trf', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'payment', status: 'paid', paymentMethod: 'transfer', amount: 3 * M, dueDateKey: D1, title: 'انتقال' });
    await saveFin({ id: 'rc03b_exp', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'expense', status: 'paid', paymentMethod: 'cash', amount: 2 * M, dueDateKey: D1, title: 'هزینه' });
    await saveFin({ id: 'rc03b_ref', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'payment', subType: 'refund', status: 'paid', paymentMethod: 'cash', amount: 1 * M, dueDateKey: D1, title: 'استرداد' });

    const r1 = await reconcileDueDocumentsSql(D1);
    assert.equal(r1.status, 'MATCHED_DOCUMENTS', `B-D01 expected MATCHED_DOCUMENTS, got ${JSON.stringify(r1)}`);
    assert.equal(r1.documentCount, '5');
    assert.equal(r1.mismatchCount, '0');
    assert.equal(r1.expectedRial, String(9 * M * 10)); // (5+4+3-2-1)M * 10 IRR
    assert.equal(r1.actualRial, String(9 * M * 10));
    assert.equal(r1.differenceRial, '0');

    // B-D03: Persian digit date filter
    const rFa = await reconcileDueDocumentsSql('۱۴۰۵-۰۵-۰۱');
    assert.equal(rFa.dateKey, D1);
    assert.equal(rFa.status, 'MATCHED_DOCUMENTS');

    // B-D06: Separate dates isolated
    await saveFin({ id: 'rc03b_d2', patientId: 'rc03b_A', patientName: 'بیمار الف', kind: 'payment', status: 'paid', paymentMethod: 'cash', amount: 6 * M, dueDateKey: D2, title: 'روز دوم' });
    const rD1Again = await reconcileDueDocumentsSql(D1);
    const rD2 = await reconcileDueDocumentsSql(D2);
    assert.equal(rD1Again.documentCount, '5');
    assert.equal(rD2.documentCount, '1');
    assert.equal(rD2.expectedRial, String(6 * M * 10));

    // B-D07: Equal and opposite errors (+500k on cash, -500k on pos) -> aggregate sum cancels, doc-level catches BOTH!
    await withLedgerTamperAllowed(async () => {
      await pool.query("UPDATE financial_items SET amount = amount + 500000 WHERE id = 'rc03b_cash'");
      await pool.query("UPDATE financial_items SET amount = amount - 500000 WHERE id = 'rc03b_pos'");
    });
    const rCancel = await reconcileDueDocumentsSql(D1);
    assert.equal(rCancel.status, 'MISMATCH');
    assert.equal(rCancel.mismatchCount, '2');
    assert.equal(rCancel.differenceRial, '0');
    assert.deepEqual(rCancel.mismatchIds, ['rc03b_cash', 'rc03b_pos']);
    // Restore amounts for subsequent checks
    await withLedgerTamperAllowed(async () => {
      await pool.query("UPDATE financial_items SET amount = amount - 500000 WHERE id = 'rc03b_cash'");
      await pool.query("UPDATE financial_items SET amount = amount + 500000 WHERE id = 'rc03b_pos'");
    });

    // B-D08: Wrong patient_id on ledger line
    await withLedgerTamperAllowed(() =>
      pool.query("UPDATE ledger_entries SET patient_id = 'rc03b_B' WHERE clinic_id = $1 AND financial_item_id = 'rc03b_trf'", [CLINIC])
    );
    const rWrongPat = await reconcileDueDocumentsSql(D1);
    assert.equal(rWrongPat.status, 'MISMATCH');
    assert.ok(rWrongPat.mismatchIds.includes('rc03b_trf'));
    await withLedgerTamperAllowed(() =>
      pool.query("UPDATE ledger_entries SET patient_id = 'rc03b_A' WHERE clinic_id = $1 AND financial_item_id = 'rc03b_trf'", [CLINIC])
    );

    // B-D09: Unlinked cash (1010) ledger line with no valid financial_items row
    await pool.query(
      `INSERT INTO ledger_entries (clinic_id, transaction_id, account_code, entry_type, debit_rial, credit_rial, patient_id, financial_item_id, actor_uid, description)
       VALUES ($1, 'rc03b_orphan_tx', '1010', 'debit', 1000, 0, 'rc03b_A', 'rc03b_missing_doc', 'rc03b-tester', 'B-D09 synthetic orphan'),
              ($1, 'rc03b_orphan_tx', '1200', 'credit', 0, 1000, 'rc03b_A', 'rc03b_missing_doc', 'rc03b-tester', 'B-D09 synthetic orphan')`,
      [CLINIC]
    );
    const rOrphan = await reconcileDueDocumentsSql(D1);
    assert.equal(rOrphan.status, 'NOT_COMPARED');
    assert.ok(Number(rOrphan.unresolvedClinicCashLines) >= 1);
    await withLedgerTamperAllowed(() =>
      pool.query("DELETE FROM ledger_entries WHERE clinic_id = $1 AND transaction_id = 'rc03b_orphan_tx'", [CLINIC])
    );

    // B-D10: Paid financial document missing ledger entries
    await withLedgerTamperAllowed(() =>
      pool.query("DELETE FROM ledger_entries WHERE clinic_id = $1 AND financial_item_id = 'rc03b_d2'", [CLINIC])
    );
    const rMissing = await reconcileDueDocumentsSql(D2);
    assert.equal(rMissing.status, 'MISMATCH');
    assert.equal(rMissing.mismatchCount, '1');
    assert.deepEqual(rMissing.mismatchIds, ['rc03b_d2']);
    assert.equal(rMissing.differenceRial, String(6 * M * 10));
  } finally {
    await cleanup();
    if (prevUnit === undefined) delete process.env.MD_VERIFIED_STORAGE_UNIT;
    else process.env.MD_VERIFIED_STORAGE_UNIT = prevUnit;
  }
});
