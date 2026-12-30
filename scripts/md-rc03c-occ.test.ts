/**
 * MD-RC03-C Optimistic Concurrency Control & Transaction Integrity Test Suite (C01 .. C13)
 *
 * Runs strictly on an isolated throwaway PostgreSQL clone (*_iso/*_synthetic/*_tmp)
 * with synthetic IDs prefixed 'rc03c_'.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pool } from '../src/db/index.ts';
import { upsertEntitySql } from '../src/db/clinicRepo.ts';

const CLINIC = 'minadental_main';
const OTHER_CLINIC = 'rc03c_other_clinic';
const D = '1405-06-01';
const M = 1_000_000;
const ctx = { isOwner: true, staff: { role: 'admin', permissions: [] } } as const;

async function assertIsolatedDb() {
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = rows[0]?.db ?? '';
  assert.match(dbName, /(_iso|_synthetic|_tmp)$/, `Refusing test on non-isolated DB: ${dbName}`);
}

async function saveFin(record: Record<string, unknown>, expectedUpdatedAt?: string) {
  return upsertEntitySql({
    entityType: 'financial',
    record,
    expectedUpdatedAt,
    ctx: ctx as unknown as Parameters<typeof upsertEntitySql>[0]['ctx'],
    actorUid: 'rc03c-tester',
    actorEmail: 'rc03c@example.invalid',
  });
}

const baseDoc = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  patientId: 'rc03c_A',
  patientName: 'بیمار آزمون',
  doctorName: 'پزشک نمونه',
  toothPalmer: '',
  kind: 'payment',
  status: 'paid',
  paymentMethod: 'cash',
  amount: 5 * M,
  dueDateKey: D,
  title: 'آزمون RC03-C',
  ...extra,
});

test('MD-RC03-C: C01 through C10 on live isolated PG16', async () => {
  await assertIsolatedDb();
  await pool.query(
    `INSERT INTO patients (id, clinic_id, full_name, phone, file_number)
     VALUES ('rc03c_A', $1, 'بیمار آزمون', '', 'RC03C-1')
     ON CONFLICT (id) DO NOTHING`,
    [CLINIC]
  );

  // C01: Identical replay preserves version, ledger, and audit without OCC warning
  const first = await saveFin(baseDoc('rc03c_c01'));
  const ledBefore = await pool.query("SELECT count(*)::int AS c FROM ledger_entries WHERE clinic_id=$1 AND financial_item_id='rc03c_c01'", [CLINIC]);
  const audBefore = await pool.query("SELECT count(*)::int AS c FROM audit_logs WHERE clinic_id=$1 AND entity_id='rc03c_c01'", [CLINIC]);
  const replay = await saveFin(baseDoc('rc03c_c01'));
  assert.equal(replay.entityUpdatedAtIso, first.entityUpdatedAtIso);
  assert.equal(replay.occWarning, false);
  const ledAfter = await pool.query("SELECT count(*)::int AS c FROM ledger_entries WHERE clinic_id=$1 AND financial_item_id='rc03c_c01'", [CLINIC]);
  const audAfter = await pool.query("SELECT count(*)::int AS c FROM audit_logs WHERE clinic_id=$1 AND entity_id='rc03c_c01'", [CLINIC]);
  assert.equal(ledAfter.rows[0].c, ledBefore.rows[0].c);
  assert.equal(audAfter.rows[0].c, audBefore.rows[0].c);

  // C02: Reject changed amount without version
  await assert.rejects(() => saveFin(baseDoc('rc03c_c01', { amount: 6 * M })), /CONFLICT_STALE_VERSION/);

  // C03: Reject changed paymentMethod without version
  await assert.rejects(() => saveFin(baseDoc('rc03c_c01', { paymentMethod: 'pos' })), /CONFLICT_STALE_VERSION/);

  // C04: Reject changed installmentPlanId without version
  await assert.rejects(() => saveFin(baseDoc('rc03c_c01', { installmentPlanId: 'plan-x' })), /CONFLICT_STALE_VERSION/);

  // C05: Reject versioned edit of nonexistent record (must not silently create)
  await assert.rejects(
    () => saveFin(baseDoc('rc03c_nonexistent'), new Date().toISOString()),
    /CONFLICT_FINANCIAL_MISSING/
  );
  const missingCheck = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03c_nonexistent'");
  assert.equal(missingCheck.rows[0].c, 0);

  // C06: Two concurrent edits with the same expectedUpdatedAt and different amounts -> exactly one succeeds
  const c06Init = await saveFin(baseDoc('rc03c_c06', { kind: 'installment', status: 'pending', amount: 1 * M }));
  const c06Results = await Promise.allSettled([
    saveFin(baseDoc('rc03c_c06', { kind: 'installment', status: 'pending', amount: 2 * M }), c06Init.entityUpdatedAtIso),
    saveFin(baseDoc('rc03c_c06', { kind: 'installment', status: 'pending', amount: 3 * M }), c06Init.entityUpdatedAtIso),
  ]);
  const fulfilled = c06Results.filter((r) => r.status === 'fulfilled');
  const rejected = c06Results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1, 'Exactly one concurrent edit may win');
  assert.equal(rejected.length, 1, 'Second concurrent edit must fail with CONFLICT_STALE_VERSION');
  assert.match(String((rejected[0] as PromiseRejectedResult).reason), /CONFLICT_STALE_VERSION/);

  // C07: Reject normal edit on archived financial document
  const c07Init = await saveFin(baseDoc('rc03c_c07', { kind: 'installment', status: 'pending' }));
  await pool.query("UPDATE financial_items SET archived_at = NOW() WHERE clinic_id=$1 AND id='rc03c_c07'", [CLINIC]);
  await assert.rejects(
    () => saveFin(baseDoc('rc03c_c07', { kind: 'installment', status: 'pending', amount: 9 * M }), c07Init.entityUpdatedAtIso),
    /CONFLICT_FINANCIAL_ARCHIVED/
  );

  // C08: Reject modifying same-ID record belonging to another clinic
  await pool.query(
    `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
     VALUES ('rc03c_other', $1, 'p_other', 'Other', 'payment', 'Other', 1000, $2, 'paid')`,
    [OTHER_CLINIC, D]
  );
  await assert.rejects(
    () => saveFin(baseDoc('rc03c_other', { amount: 9999 })),
    /CONFLICT_FINANCIAL_ID|CONFLICT_FINANCIAL_OWNER/
  );

  // C09: Controlled journal failure rolls back completely AND sanitizes error message (no SQL params/PII leaked)
  const origConsoleError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => logged.push(args.map(String).join(' '));
  try {
    // Negative debit or bad CHECK violation simulated via temporary CHECK constraint on ledger_entries
    await pool.query("ALTER TABLE ledger_entries ADD CONSTRAINT rc03c_fail_c09 CHECK (financial_item_id <> 'rc03c_c09')");
    await assert.rejects(
      () => saveFin(baseDoc('rc03c_c09', { amount: 7 * M, patientName: 'SECRET_PII_NAME' })),
      (err: Error) => !err.message.includes('SECRET_PII_NAME') && !('cause' in err && err.cause)
    );
    const c09Rows = await pool.query("SELECT count(*)::int AS c FROM financial_items WHERE id='rc03c_c09'");
    assert.equal(c09Rows.rows[0].c, 0, 'Transaction must roll back completely on ledger failure');
    assert.ok(logged.every((line) => !line.includes('SECRET_PII_NAME')), 'Error log must not leak PII or SQL parameters');
  } finally {
    console.error = origConsoleError;
    await pool.query('ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS rc03c_fail_c09');
  }

  // C10: Two concurrent creates with same ID and different amounts -> exactly one succeeds
  const c10Results = await Promise.allSettled([
    saveFin(baseDoc('rc03c_c10', { amount: 4 * M })),
    saveFin(baseDoc('rc03c_c10', { amount: 8 * M })),
  ]);
  const c10Ok = c10Results.filter((r) => r.status === 'fulfilled');
  const c10Fail = c10Results.filter((r) => r.status === 'rejected');
  assert.equal(c10Ok.length, 1);
  assert.equal(c10Fail.length, 1);
  assert.match(
    String((c10Fail[0] as PromiseRejectedResult).reason),
    /CONFLICT_FINANCIAL_ID|CONFLICT_STALE_VERSION/
  );
});

test('MD-RC03-C: C11-C13 client cache isolation and explicit expectedUpdatedAt propagation', () => {
  const ctxSrc = fs.readFileSync(path.join(process.cwd(), 'src/context/ClinicContext.tsx'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(process.cwd(), 'src/utils/sqlSyncClient.ts'), 'utf8');
  assert.ok(
    ctxSrc.includes("sqlType === 'financial' ? undefined : getRecordedEntityUpdatedAt(sqlType, id)"),
    'ClinicContext must not silently fall back to cached updatedAtIso for financial edits (C11)'
  );
  assert.ok(
    ctxSrc.includes('upsertSqlEntity(sqlType, { ...data, id }, operationKey, capturedExpectedUpdatedAt)'),
    'ClinicContext must pass capturedExpectedUpdatedAt explicitly (C12/C13)'
  );
  assert.ok(
    syncSrc.includes("entityType === 'financial' ? undefined : entityUpdatedAtCache.get"),
    'sqlSyncClient must not silently fall back to entityUpdatedAtCache for financial edits (C11)'
  );
});
