/**
 * MD-RC03-D Direct Atomic Receipts & Permanent Idempotency Test Suite (D01 .. D22)
 *
 * Runs strictly on an isolated throwaway PostgreSQL clone (*_iso/*_synthetic/*_tmp)
 * with supabase/proposals/rc03d_md_receipt_events.sql applied only inside that clone.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pool } from '../src/db/index.ts';
import {
  directReceiptsByDaySql,
  upsertEntitySql,
} from '../src/db/clinicRepo.ts';

const CLINIC = 'minadental_main';
const D = '1405-01-01';
const M = 1_000_000;
const ctx = { isOwner: true, staff: { role: 'admin', permissions: [] } } as const;

async function assertIsolatedDb() {
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = rows[0]?.db ?? '';
  assert.match(dbName, /(_iso|_synthetic|_tmp)$/, `Refusing test on non-isolated DB: ${dbName}`);
}

const makeReceipt = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  patientId: 'rc03d_A',
  patientName: 'بیمار آزمون D',
  doctorName: 'پزشک نمونه',
  toothPalmer: '',
  kind: 'payment',
  status: 'paid',
  paymentMethod: 'cash',
  amount: 5 * M,
  dueDateKey: D,
  title: 'دریافت مستقیم',
  occurredAtIso: '2026-03-21T10:00:00.000Z',
  ...extra,
});

async function submitDirect(
  opId: string,
  record: Record<string, unknown>,
  overrideCtx = ctx
) {
  return upsertEntitySql({
    entityType: 'financial',
    record,
    receiptOperation: { id: opId },
    ctx: overrideCtx as unknown as Parameters<typeof upsertEntitySql>[0]['ctx'],
    actorUid: 'rc03d-tester',
    actorEmail: 'rc03d@example.invalid',
  });
}

test('MD-RC03-D: D01 through D16 atomic direct receipts on live isolated PG16', async () => {
  await assertIsolatedDb();
  const prevUnit = process.env.MD_VERIFIED_STORAGE_UNIT;
  process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';
  try {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/proposals/rc03d_md_receipt_events.sql'),
      'utf8'
    );
    await pool.query(migrationSql);
    await pool.query(
      fs.readFileSync(
        path.join(process.cwd(), 'supabase/proposals/rc03e_md_receipt_adjustments.sql'),
        'utf8'
      )
    );
    await pool.query(
      `INSERT INTO patients (id, clinic_id, full_name, phone, file_number)
       VALUES ('rc03d_A', $1, 'بیمار آزمون D', '', 'RC03D-1'),
              ('rc03d_B', $1, 'بیمار آزمون D', '', 'RC03D-2')
       ON CONFLICT (id) DO NOTHING`,
      [CLINIC]
    );

    // D01: Two simultaneous identical calls -> 1 commit, 1 replay, 1 event row
    const d01 = await Promise.all([
      submitDirect('op-d01-0001', makeReceipt('rc03d_doc01')),
      submitDirect('op-d01-0001', makeReceipt('rc03d_doc01')),
    ]);
    assert.equal(d01.filter((r) => r.receiptReplayed).length, 1);
    assert.equal(d01.filter((r) => !r.receiptReplayed).length, 1);
    const ev01 = await pool.query("SELECT count(*)::int AS c FROM md_receipt_events WHERE operation_id='op-d01-0001'");
    assert.equal(ev01.rows[0].c, 1);

    // D02: Same operation, different document ID -> CONFLICT_RECEIPT_OPERATION
    await assert.rejects(
      () => submitDirect('op-d01-0001', makeReceipt('rc03d_doc02_diff')),
      /CONFLICT_RECEIPT_OPERATION/
    );

    // D03: Same operation, changed amount -> CONFLICT_RECEIPT_OPERATION
    await assert.rejects(
      () => submitDirect('op-d01-0001', makeReceipt('rc03d_doc01', { amount: 6 * M })),
      /CONFLICT_RECEIPT_OPERATION/
    );

    // D04: Same operation, changed patient -> CONFLICT_RECEIPT_OPERATION
    await assert.rejects(
      () => submitDirect('op-d01-0001', makeReceipt('rc03d_doc01', { patientId: 'rc03d_B' })),
      /CONFLICT_RECEIPT_OPERATION/
    );

    // D05: New operation targeting existing document ID -> CONFLICT_RECEIPT_DOCUMENT
    await assert.rejects(
      () => submitDirect('op-d05-0001', makeReceipt('rc03d_doc01')),
      /CONFLICT_RECEIPT_DOCUMENT/
    );

    // D06: Two independent legal cash receipts with the same amount -> both succeed
    const d06a = await submitDirect('op-d06-000a', makeReceipt('rc03d_doc06a', { amount: 2 * M }));
    const d06b = await submitDirect('op-d06-000b', makeReceipt('rc03d_doc06b', { amount: 2 * M }));
    assert.equal(d06a.receiptReplayed, false);
    assert.equal(d06b.receiptReplayed, false);

    // D07: Duplicate bank reference rolls back completely
    await submitDirect(
      'op-d07-0001',
      makeReceipt('rc03d_doc07a', { paymentMethod: 'transfer', bankAccountId: 'acct-1', transferRef: 'REF-1001' })
    );
    await assert.rejects(
      () =>
        submitDirect(
          'op-d07-0002',
          makeReceipt('rc03d_doc07b', { paymentMethod: 'transfer', bankAccountId: 'acct-1', transferRef: 'REF-1001' })
        ),
      /CONFLICT_RECEIPT_REFERENCE/
    );
    const fin07b = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03d_doc07b'");
    assert.equal(fin07b.rows[0].c, 0);

    // D08: Transfer without valid bank ref -> INVALID_RECEIPT_OPERATION
    await assert.rejects(
      () => submitDirect('op-d08-0001', makeReceipt('rc03d_doc08', { paymentMethod: 'transfer', bankAccountId: 'acct-1' })),
      /INVALID_RECEIPT_OPERATION/
    );

    // D09: Missing occurredAtIso -> INVALID_RECEIPT_OPERATION
    await assert.rejects(
      () => submitDirect('op-d09-0001', makeReceipt('rc03d_doc09', { occurredAtIso: '' })),
      /INVALID_RECEIPT_OPERATION/
    );

    // D10: Missing patient -> INVALID_RECEIPT_PATIENT
    await assert.rejects(
      () => submitDirect('op-d10-0001', makeReceipt('rc03d_doc10', { patientId: 'no_such_pat' })),
      /INVALID_RECEIPT_PATIENT/
    );

    // D11: Tehran local midnight boundary (UTC+03:30: 2026-03-21T20:29:59.999Z -> 1405-01-01, 20:30:00.000Z -> 1405-01-02)
    await submitDirect('op-d11-0001', makeReceipt('rc03d_d11a', { amount: 1 * M, occurredAtIso: '2026-03-21T20:29:59.999Z' }));
    await submitDirect('op-d11-0002', makeReceipt('rc03d_d11b', { amount: 3 * M, occurredAtIso: '2026-03-21T20:30:00.000Z' }));
    const day1 = await directReceiptsByDaySql('1405-01-01');
    const day2 = await directReceiptsByDaySql('1405-01-02');
    assert.equal(day1.scope, 'DIRECT_RECEIPTS_GROSS_ONLY');
    assert.equal(day1.currency, 'IRR');
    assert.equal(day1.cashboxClosed, false);
    assert.equal(day2.cashRial, String(3 * M * 10));
    assert.equal(day2.count, '1');

    // D12: Unset storage unit fails closed (sanitized by C09 catch block -> DB_WRITE_FAILED, 0 rows written)
    delete process.env.MD_VERIFIED_STORAGE_UNIT;
    await assert.rejects(
      () => submitDirect('op-d12-0001', makeReceipt('rc03d_doc12')),
      /خطا در ذخیره اطلاعات در پایگاه داده ابری|UNVERIFIED_STORAGE_UNIT/
    );
    const d12Rows = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03d_doc12'");
    assert.equal(d12Rows.rows[0].c, 0);
    process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';

    // D13: Two competing document IDs for one operation -> 1 succeeds, 1 conflicts
    const d13 = await Promise.allSettled([
      submitDirect('op-d13-0001', makeReceipt('rc03d_d13a')),
      submitDirect('op-d13-0001', makeReceipt('rc03d_d13b')),
    ]);
    assert.equal(d13.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(d13.filter((r) => r.status === 'rejected').length, 1);

    // D14: Two concurrent operations with the same bank ref -> 1 succeeds, 1 gets CONFLICT_RECEIPT_REFERENCE
    const d14 = await Promise.allSettled([
      submitDirect('op-d14-0001', makeReceipt('rc03d_d14a', { paymentMethod: 'pos', bankAccountId: 'acct-2', transferRef: 'POS-999' })),
      submitDirect('op-d14-0002', makeReceipt('rc03d_d14b', { paymentMethod: 'pos', bankAccountId: 'acct-2', transferRef: 'POS-999' })),
    ]);
    assert.equal(d14.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(d14.filter((r) => r.status === 'rejected').length, 1);

    // D15: Event insert failure triggers full atomic rollback
    await pool.query("ALTER TABLE md_receipt_events ADD CONSTRAINT rc03d_fail_d15 CHECK (document_id <> 'rc03d_d15')");
    try {
      await assert.rejects(() => submitDirect('op-d15-0001', makeReceipt('rc03d_d15')));
      const f15 = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03d_d15'");
      const l15 = await pool.query("SELECT count(*)::int AS c FROM ledger_entries WHERE financial_item_id='rc03d_d15'");
      assert.equal(f15.rows[0].c, 0);
      assert.equal(l15.rows[0].c, 0);
    } finally {
      await pool.query('ALTER TABLE md_receipt_events DROP CONSTRAINT IF EXISTS rc03d_fail_d15');
    }

    // D16: Replay returns stored version without side effects
    const d16 = await submitDirect('op-d01-0001', makeReceipt('rc03d_doc01'));
    assert.equal(d16.receiptReplayed, true);
  } finally {
    if (prevUnit === undefined) delete process.env.MD_VERIFIED_STORAGE_UNIT;
    else process.env.MD_VERIFIED_STORAGE_UNIT = prevUnit;
  }
});

test('MD-RC03-D: D17-D22 server.ts direct-v1 route contract guards', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(src.includes("req.header('x-md-receipt-mode')"), 'Must inspect x-md-receipt-mode header');
  assert.ok(src.includes("process.env.MD_DIRECT_RECEIPTS !== 'enabled'"), 'Must be disabled by default (D17)');
  assert.ok(src.includes("code: 'RECEIPTS_DISABLED'"), 'Must return 503 RECEIPTS_DISABLED when disabled (D17)');
  assert.ok(src.includes("code: 'INVALID_RECEIPT_REQUEST'"), 'Must reject malformed/mismatched headers (D18)');
  assert.ok(src.includes('receiptOperation: { id: idemKey, adjustment }'), 'Must route directly to upsertEntitySql bypassing response cache (D20/D22)');
  assert.ok(src.includes("res.setHeader('X-Idempotent-Replayed', 'true')"), 'Must mark replayed responses (D21)');
});
