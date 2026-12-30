/**
 * MD-RC03-E Refund, Reversal, Immutability & Direct Flow Test Suite (E01 .. E31)
 *
 * Runs strictly on an isolated throwaway PostgreSQL clone (*_iso/*_synthetic/*_tmp)
 * with rc03d_md_receipt_events.sql + rc03e_md_receipt_adjustments.sql applied only inside that clone.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pool } from '../src/db/index.ts';
import {
  directFlowByDaySql,
  directReceiptsByDaySql,
  upsertEntitySql,
} from '../src/db/clinicRepo.ts';

const CLINIC = 'minadental_main';
const DAY1 = '1405-02-10';
const DAY2 = '1405-02-11';
const T1 = '2026-04-30T10:00:00.000Z'; // 1405-02-10 Asia/Tehran
const T2 = '2026-05-01T10:00:00.000Z'; // 1405-02-11 Asia/Tehran
const M = 1_000_000;

const adminCtx = { isOwner: true, staff: { role: 'admin', permissions: ['finance_manage'] } } as const;
const staffCtx = { isOwner: false, staff: { role: 'receptionist', permissions: ['finance_manage'] } } as const;

async function assertIsolatedDb() {
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = rows[0]?.db ?? '';
  assert.match(dbName, /(_iso|_synthetic|_tmp)$/, `Refusing test on non-isolated DB: ${dbName}`);
}

const receiptDoc = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  patientId: 'rc03e_A',
  patientName: 'بیمار استرداد',
  doctorName: 'پزشک نمونه',
  toothPalmer: '',
  kind: 'payment',
  status: 'paid',
  paymentMethod: 'cash',
  amount: 10 * M,
  dueDateKey: DAY1,
  title: 'دریافت اولیه',
  occurredAtIso: T1,
  ...extra,
});

const refundDoc = (id: string, amount: number, extra: Record<string, unknown> = {}) =>
  receiptDoc(id, {
    subType: 'refund',
    amount,
    dueDateKey: DAY2,
    occurredAtIso: T2,
    title: 'استرداد',
    ...extra,
  });

async function submit(
  opId: string,
  record: Record<string, unknown>,
  adjustment?: { kind: 'refund' | 'reversal'; originalId: string; reason: string },
  ctx: unknown = adminCtx,
  actorUid = 'rc03e-admin'
) {
  return upsertEntitySql({
    entityType: 'financial',
    record,
    receiptOperation: { id: opId, ...(adjustment ? { adjustment } : {}) },
    ctx: ctx as Parameters<typeof upsertEntitySql>[0]['ctx'],
    actorUid,
    actorEmail: `${actorUid}@example.invalid`,
  });
}

test('MD-RC03-E: E01 through E25 & E30-E31 refund, reversal, immutability, concurrency, and daily flow on PG16', async () => {
  await assertIsolatedDb();
  const prevUnit = process.env.MD_VERIFIED_STORAGE_UNIT;
  const prevDirect = process.env.MD_DIRECT_RECEIPTS;
  process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';
  process.env.MD_DIRECT_RECEIPTS = 'enabled';
  try {
    await pool.query(
      fs.readFileSync(path.join(process.cwd(), 'supabase/proposals/rc03d_md_receipt_events.sql'), 'utf8')
    );
    await pool.query(
      fs.readFileSync(path.join(process.cwd(), 'supabase/proposals/rc03e_md_receipt_adjustments.sql'), 'utf8')
    );
    await pool.query(
      `INSERT INTO patients (id, clinic_id, full_name, phone, file_number)
       VALUES ('rc03e_A', $1, 'بیمار استرداد', '', 'RC03E-1'),
              ('rc03e_B', $1, 'بیمار دیگر', '', 'RC03E-2')
       ON CONFLICT (id) DO NOTHING`,
      [CLINIC]
    );

    // Seed 10M receipt on DAY1
    await submit('op-e-src-1', receiptDoc('rc03e_src1', { amount: 10 * M }));

    // E01: Partial refund 2M on DAY2
    const e01 = await submit('op-e-ref-1', refundDoc('rc03e_ref1', 2 * M), {
      kind: 'refund',
      originalId: 'rc03e_src1',
      reason: 'لغو بخشی از درمان',
    });
    assert.equal(e01.receiptReplayed, false);

    // E02: Exact replay returns replayed=true without extra row
    const e02 = await submit('op-e-ref-1', refundDoc('rc03e_ref1', 2 * M), {
      kind: 'refund',
      originalId: 'rc03e_src1',
      reason: 'لغو بخشی از درمان',
    });
    assert.equal(e02.receiptReplayed, true);

    // E03: Same op, changed reason -> CONFLICT_RECEIPT_OPERATION
    await assert.rejects(
      () =>
        submit('op-e-ref-1', refundDoc('rc03e_ref1', 2 * M), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: 'علت متفاوت',
        }),
      /CONFLICT_RECEIPT_OPERATION/
    );

    // E04: Wrong patient -> CONFLICT_RECEIPT_ORIGIN
    await assert.rejects(
      () =>
        submit('op-e-ref-badpat', refundDoc('rc03e_badpat', 1 * M, { patientId: 'rc03e_B' }), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: 'تست بیمار اشتباه',
        }),
      /CONFLICT_RECEIPT_ORIGIN/
    );

    // E05: Nonexistent source -> CONFLICT_RECEIPT_ORIGIN
    await assert.rejects(
      () =>
        submit('op-e-ref-nosrc', refundDoc('rc03e_nosrc', 1 * M), {
          kind: 'refund',
          originalId: 'rc03e_missing',
          reason: 'تست ناموجود',
        }),
      /CONFLICT_RECEIPT_ORIGIN/
    );

    // E06: Refund of refund -> CONFLICT_RECEIPT_ORIGIN
    await assert.rejects(
      () =>
        submit('op-e-ref-nested', refundDoc('rc03e_nested', 1 * M), {
          kind: 'refund',
          originalId: 'rc03e_ref1',
          reason: 'استرداد از استرداد',
        }),
      /CONFLICT_RECEIPT_ORIGIN/
    );

    // E07: Refund before receipt timestamp -> CONFLICT_RECEIPT_ORIGIN
    await assert.rejects(
      () =>
        submit('op-e-ref-early', refundDoc('rc03e_early', 1 * M, { occurredAtIso: '2026-04-29T10:00:00.000Z' }), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: 'پیش از دریافت',
        }),
      /CONFLICT_RECEIPT_ORIGIN/
    );

    // E08: Wrong payment method -> CONFLICT_RECEIPT_ORIGIN
    await assert.rejects(
      () =>
        submit(
          'op-e-ref-chan',
          refundDoc('rc03e_chan', 1 * M, { paymentMethod: 'transfer', bankAccountId: 'a1', transferRef: 'r1' }),
          { kind: 'refund', originalId: 'rc03e_src1', reason: 'روش اشتباه' }
        ),
      /CONFLICT_RECEIPT_ORIGIN/
    );

    // E09: Second refund 3M leaves 5M; request 5,000,001 -> CONFLICT_RECEIPT_LIMIT
    await submit('op-e-ref-2', refundDoc('rc03e_ref2', 3 * M), {
      kind: 'refund',
      originalId: 'rc03e_src1',
      reason: 'استرداد دوم',
    });
    await assert.rejects(
      () =>
        submit('op-e-ref-over', refundDoc('rc03e_over', 5 * M + 1), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: 'بیش از مانده',
        }),
      /CONFLICT_RECEIPT_LIMIT/
    );

    // E10: Blank reason -> INVALID_RECEIPT_ADJUSTMENT
    await assert.rejects(
      () =>
        submit('op-e-ref-noreason', refundDoc('rc03e_noreason', 1 * M), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: '   ',
        }),
      /INVALID_RECEIPT_ADJUSTMENT/
    );

    // E11: Non-admin staff denied -> FORBIDDEN_RECEIPT_ADJUSTMENT
    await assert.rejects(
      () =>
        submit(
          'op-e-ref-noadmin',
          refundDoc('rc03e_noadmin', 1 * M),
          { kind: 'refund', originalId: 'rc03e_src1', reason: 'عدم دسترسی' },
          staffCtx
        ),
      /FORBIDDEN_RECEIPT_ADJUSTMENT/
    );

    // E12: Cannot reverse partially refunded receipt -> CONFLICT_RECEIPT_LIMIT
    await assert.rejects(
      () =>
        submit('op-e-rev-partial', refundDoc('rc03e_revp', 10 * M), {
          kind: 'reversal',
          originalId: 'rc03e_src1',
          reason: 'ابطال ناقص ممنوع',
        }),
      /CONFLICT_RECEIPT_LIMIT/
    );

    // E13: Unlinked refund rejected when MD_DIRECT_RECEIPTS=enabled
    await assert.rejects(
      () =>
        upsertEntitySql({
          entityType: 'financial',
          record: refundDoc('rc03e_unlinked', 1 * M),
          ctx: adminCtx as unknown as Parameters<typeof upsertEntitySql>[0]['ctx'],
          actorUid: 'rc03e-admin',
          actorEmail: 'rc03e-admin@example.invalid',
        }),
      /INVALID_RECEIPT_ORIGIN_REQUIRED/
    );

    // E14 & E20 & E21: Posted document and event rows are strictly immutable
    await assert.rejects(() =>
      pool.query("UPDATE financial_items SET amount = 1 WHERE id = 'rc03e_src1'")
    );
    await assert.rejects(() =>
      pool.query("DELETE FROM financial_items WHERE id = 'rc03e_src1'")
    );
    await assert.rejects(() =>
      pool.query("UPDATE md_receipt_events SET amount_rial = 1 WHERE document_id = 'rc03e_src1'")
    );
    await assert.rejects(() =>
      pool.query("DELETE FROM md_receipt_events WHERE document_id = 'rc03e_src1'")
    );

    // E15 & E31: Concurrent 1.5M vs 1.5M refunds on 2M remaining balance -> exactly 1 wins, 500k left
    await submit('op-e-src-race', receiptDoc('rc03e_race', { amount: 2 * M }));
    const race = await Promise.allSettled([
      submit('op-e-race-a', refundDoc('rc03e_race_a', 1_500_000), { kind: 'refund', originalId: 'rc03e_race', reason: 'رقابت الف' }, adminCtx, 'admin-a'),
      submit('op-e-race-b', refundDoc('rc03e_race_b', 1_500_000), { kind: 'refund', originalId: 'rc03e_race', reason: 'رقابت ب' }, adminCtx, 'admin-b'),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(race.filter((r) => r.status === 'rejected').length, 1);
    const raceUsed = await pool.query(
      "SELECT COALESCE(SUM(amount_rial),0)::text AS u FROM md_receipt_events WHERE clinic_id=$1 AND original_document='rc03e_race'",
      [CLINIC]
    );
    assert.equal(raceUsed.rows[0].u, String(1_500_000 * 10));

    // E16 & E17: Exhaust remaining 500k, then reject 1 more toman
    await submit('op-e-race-final', refundDoc('rc03e_race_final', 500_000), {
      kind: 'refund',
      originalId: 'rc03e_race',
      reason: 'تسویه کامل استرداد',
    });
    await assert.rejects(
      () =>
        submit('op-e-race-zero', refundDoc('rc03e_race_zero', 1), {
          kind: 'refund',
          originalId: 'rc03e_race',
          reason: 'پس از اتمام مانده',
        }),
      /CONFLICT_RECEIPT_LIMIT/
    );

    // E18 & E19 & E30: Day 1 gross preserved (12M), Day 2 shows negative net flow (-7M cash)
    const grossDay1 = await directReceiptsByDaySql(DAY1);
    assert.equal(grossDay1.cashRial, String(12 * M * 10));
    const flowDay2 = await directFlowByDaySql(DAY2);
    assert.equal(flowDay2.scope, 'DIRECT_EVENTS_ONLY');
    assert.equal(flowDay2.currency, 'IRR');
    assert.equal(flowDay2.cashboxClosed, false);
    assert.equal(flowDay2.netRial, String(-7 * M * 10));
    const cashCh = flowDay2.channels.find((c) => c.method === 'cash');
    assert.equal(cashCh?.net, String(-7 * M * 10));

    // E22, E23, E24: Partial reversal rejected, full reversal succeeds & prevents later refund
    await submit('op-e-src-rev', receiptDoc('rc03e_srev', { amount: 4 * M }));
    await assert.rejects(
      () =>
        submit('op-e-rev-short', refundDoc('rc03e_rshort', 1 * M), {
          kind: 'reversal',
          originalId: 'rc03e_srev',
          reason: 'ابطال جزئی غیرمجاز',
        }),
      /CONFLICT_RECEIPT_LIMIT/
    );
    await submit('op-e-rev-full', refundDoc('rc03e_rfull', 4 * M), {
      kind: 'reversal',
      originalId: 'rc03e_srev',
      reason: 'ابطال کامل',
    });
    await assert.rejects(
      () =>
        submit('op-e-rev-later-ref', refundDoc('rc03e_rlater', 1 * M), {
          kind: 'refund',
          originalId: 'rc03e_srev',
          reason: 'استرداد پس از ابطال',
        }),
      /CONFLICT_RECEIPT_LIMIT/
    );

    // E25: Failed event insert rolls back financial_items & ledger_entries atomically
    await pool.query("ALTER TABLE md_receipt_events ADD CONSTRAINT rc03e_fail_e25 CHECK (document_id <> 'rc03e_e25')");
    try {
      await assert.rejects(() =>
        submit('op-e-e25', refundDoc('rc03e_e25', 1 * M), {
          kind: 'refund',
          originalId: 'rc03e_src1',
          reason: 'آزمون Rollback',
        })
      );
      const fin25 = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03e_e25'");
      const led25 = await pool.query("SELECT count(*)::int AS c FROM ledger_entries WHERE financial_item_id='rc03e_e25'");
      assert.equal(fin25.rows[0].c, 0);
      assert.equal(led25.rows[0].c, 0);
    } finally {
      await pool.query('ALTER TABLE md_receipt_events DROP CONSTRAINT IF EXISTS rc03e_fail_e25');
    }
  } finally {
    if (prevUnit === undefined) delete process.env.MD_VERIFIED_STORAGE_UNIT;
    else process.env.MD_VERIFIED_STORAGE_UNIT = prevUnit;
    if (prevDirect === undefined) delete process.env.MD_DIRECT_RECEIPTS;
    else process.env.MD_DIRECT_RECEIPTS = prevDirect;
  }
});

test('MD-RC03-E: E26-E29 server.ts adjustment-v1 route & DirectFlow UI contract guards', () => {
  const srv = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  const ui = fs.readFileSync(path.join(process.cwd(), 'src/modules/DirectFlow.tsx'), 'utf8');
  assert.ok(srv.includes("'adjustment-v1'"), 'server.ts must accept adjustment-v1 header');
  assert.ok(srv.includes("code: 'INVALID_RECEIPT_ADJUSTMENT'"), 'server.ts must reject missing/unexpected adjustment');
  assert.ok(srv.includes("app.get('/api/sql/direct-flow'"), 'server.ts must expose /api/sql/direct-flow');
  assert.ok(ui.includes('DIRECT_EVENTS_ONLY'), 'DirectFlow must verify partial scope');
  assert.ok(ui.includes('UNIT_MISMATCH'), 'DirectFlow must guard IRR->Toman exact division');
  assert.ok(ui.includes('#16A34A') && ui.includes('#166534'), 'DirectFlow must use locked Finance brand colors');
});
