// Disposable PostgreSQL only. Tests mixed variable+ordinary collection safety (M01-M08),
// real Jalali calendar validation (P0-03), stale plan revision (P0-06), and fail-closed month locks (P0-07).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

const env = process.env;
assert.equal(env.MD_DISPOSABLE_QA, 'yes');
assert.equal(env.SQL_HOST, '127.0.0.1');
assert.equal(env.SQL_DB_NAME, 'md_qa_mixed');
assert.equal(env.SQL_PASSWORD, 'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START, '1');

const { validateVariableCollectionRequest, parseLockedFinanceMonths } = await import('../src/domain/variableCollection.ts');
const { installmentStep, applyCollection } = await import('../src/domain/collection.ts');
const { pool } = await import('../src/db/index.ts');
const { getFullReconciliationSql, CLINIC_ID, setStaffPasswordSql, upsertEntitySql, pruneExpiredOperationalTablesSql } = await import('../src/db/clinicRepo.ts');
const { createClinicApiApp } = await import('../server.ts');

// --- P0-03: Real Jalali calendar validation ---
for (const badDate of ['1405-07-31', '1405-08-31', '1405-11-31', '1405-13-01', '1405-12-30']) {
  assert.throws(
    () =>
      validateVariableCollectionRequest({
        patientId: 'p1',
        planId: 'pl1',
        amount: 1000,
        currencyUnit: 'TOMAN',
        paymentMethod: 'cash',
        paidDateKey: badDate,
        idempotencyKey: `bad-${badDate}`,
      }),
    /INVALID_DATE/,
    `Should reject invalid Jalali date ${badDate}`
  );
}
for (const goodDate of ['1405-01-31', '1405-02-31', '1405-03-31', '1405-04-31', '1405-05-31', '1405-06-31', '1403-12-30', '۱۴۰۵-۰۶-۳۱']) {
  const validated = validateVariableCollectionRequest({
    patientId: 'p1',
    planId: 'pl1',
    amount: 1000,
    currencyUnit: 'TOMAN',
    paymentMethod: 'cash',
    paidDateKey: goodDate,
    idempotencyKey: `ok-${goodDate}`,
  });
  assert.ok(validated.paidDateKey);
}
console.log('P0-03 real Jalali validation passed');

// --- P0-07 unit: fail-closed month lock parser ---
assert.deepEqual(parseLockedFinanceMonths(null), []);
assert.deepEqual(parseLockedFinanceMonths(''), []);
assert.deepEqual(parseLockedFinanceMonths('{"lockedFinanceMonths":["1405-09"]}'), ['1405-09']);
assert.throws(() => parseLockedFinanceMonths('{bad json'), /INVALID_FINANCIAL_DATA/);
assert.throws(() => parseLockedFinanceMonths('{"lockedFinanceMonths":"1405-09"}'), /INVALID_FINANCIAL_DATA/);
assert.throws(() => parseLockedFinanceMonths('{"lockedFinanceMonths":[123]}'), /INVALID_FINANCIAL_DATA/);
console.log('P0-07 fail-closed parseLockedFinanceMonths passed');

// --- P0-01 domain: partial allocated installmentStep + applyCollection ---
const partialInst = {
  id: 'i-partial',
  patientId: 'p1',
  patientName: 'تست',
  doctorName: 'دکتر',
  toothPalmer: 'UR 6',
  kind: 'installment',
  title: 'قسط ۱',
  amount: 8_000_000,
  dueDateKey: '1405-01-15',
  status: 'pending',
  installmentPlanId: 'pl',
  installmentAllocatedAmount: 5_000_000,
  installmentPaidCount: 0,
  reminderDaysBefore: 3,
  notes: '',
};
assert.equal(installmentStep(partialInst).amount, 3_000_000);
assert.throws(
  () =>
    applyCollection(
      partialInst,
      { ...partialInst, id: 'stale-8m', kind: 'payment', status: 'paid', amount: 8_000_000 },
      { id: partialInst.id, paidCount: 0, dueDateKey: partialInst.dueDateKey, amount: partialInst.amount, allocatedAmount: 0 }
    ),
  /INVALID_FINANCIAL_DATA/
);
const closed = applyCollection(
  partialInst,
  { ...partialInst, id: 'exact-3m', kind: 'payment', status: 'paid', amount: 3_000_000 },
  { id: partialInst.id, paidCount: 0, dueDateKey: partialInst.dueDateKey, amount: partialInst.amount, allocatedAmount: 5_000_000 }
);
assert.equal(closed.status, 'paid');
assert.equal(closed.installmentAllocatedAmount, 8_000_000);
console.log('P0-01 domain mixed collection safety passed');

// --- Live PostgreSQL + HTTP M01-M08, P0-06, P0-07 ---
const ownerActor = {
  actorUid: 'qa-owner',
  actorEmail: 'owner@example.invalid',
  ctx: { isOwner: true, staff: { role: 'admin', permissions: [] } },
};
const rows = async (sqlText) => (await pool.query(sqlText)).rows;
const checkBalanced = async () => {
  const led = await rows('select debit_rial::text, credit_rial::text from ledger_entries');
  let dr = 0n;
  let cr = 0n;
  for (const r of led) {
    dr += BigInt(r.debit_rial);
    cr += BigInt(r.credit_rial);
  }
  assert.equal(dr, cr, `Unbalanced ledger: ${dr} !== ${cr}`);
};

try {
  assert.equal((await pool.query('select 1 from clinics')).rowCount, 0);
  await pool.query(
    "insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA Mixed','owner@example.invalid',$2)",
    [CLINIC_ID, JSON.stringify({ securityLock: { strictAdminOnlyEdit: false }, lockedFinanceMonths: ['1405-01'] })]
  );
  const password = randomUUID();
  await pool.query(
    "insert into staff_members(id,clinic_id,name,email,role,share_model,share_percent,permissions_json) values('acct',$1,'acct','acct@example.invalid','accountant','percent',0,'[\"finance_manage\"]')",
    [CLINIC_ID]
  );
  await setStaffPasswordSql({ staffId: 'acct', newPassword: password, actorUid: 'qa-owner', actorEmail: 'owner@example.invalid', ctx: ownerActor.ctx });

  const app = await createClinicApiApp();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const lr = await fetch(`${baseUrl}/api/auth/staff-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'acct@example.invalid', password }),
    });
    assert.equal(lr.status, 200);
    const cookie = (lr.headers.getSetCookie?.() ?? [lr.headers.get('set-cookie')].filter(Boolean))
      .map((c) => c.split(';')[0])
      .join('; ');

    const getState = async (planId) => {
      const r = await fetch(`${baseUrl}/api/sql/plan-state/${encodeURIComponent(planId)}`, {
        headers: { Cookie: cookie },
      });
      return { status: r.status, json: await r.json() };
    };
    const varPay = async (body, key) => {
      const r = await fetch(`${baseUrl}/api/sql/collect-installment-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: cookie, 'X-Idempotency-Key': key },
        body: JSON.stringify(body),
      });
      return { status: r.status, json: await r.json() };
    };
    const ordPay = async (record, key) => {
      const r = await fetch(`${baseUrl}/api/sql/collect-installment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: cookie, 'X-Idempotency-Key': key },
        body: JSON.stringify({ entityType: 'financial', record }),
      });
      return { status: r.status, json: await r.json() };
    };

    const seedPlan = async (planId, count = 2) => {
      const ids = [];
      for (let i = 0; i < count; i++) {
        const id = `${planId}-i${i + 1}`;
        ids.push(id);
        await upsertEntitySql({
          ...ownerActor,
          entityType: 'financial',
          record: {
            id,
            patientId: 'mx-p1',
            patientName: 'بیمار ترکیبی',
            doctorName: 'دکتر',
            toothPalmer: 'UR 6',
            kind: 'installment',
            title: `قسط ${i + 1}`,
            amount: 8_000_000,
            dueDateKey: `1405-0${i + 2}-15`,
            status: 'pending',
            installmentPlanId: planId,
            installmentTotalCount: count,
            installmentPaidCount: 0,
            reminderDaysBefore: 3,
            notes: '',
          },
        });
      }
      return ids;
    };

    await upsertEntitySql({
      ...ownerActor,
      entityType: 'patient',
      record: { id: 'mx-p1', fullName: 'بیمار ترکیبی', phone: '09000000901', fileNumber: '4001' },
    });

    // M01 & M02: Variable 5M -> stale ordinary 8M REJECTED -> ordinary 3M SUCCEEDS
    const [m1i1] = await seedPlan('mx-m01', 1);
    const v5 = await varPay({ patientId: 'mx-p1', planId: 'mx-m01', amount: 5_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'mx-m01-v5');
    assert.equal(v5.status, 200);
    assert.equal(v5.json.outstandingAfter, 3_000_000);
    // Forget the HTTP result, expire the short-lived cache and retry from two connections.
    const key = 'mx-m01-v5';
    const original = {patientId:'mx-p1',planId:'mx-m01',amount:5_000_000,currencyUnit:'TOMAN',paymentMethod:'cash',paidDateKey:'1405-10-08'};
    const expired = await pool.query("update idempotency_keys set expires_at=now()-interval '2 days' where scope_key=$1", ['varplan:'+CLINIC_ID+':'+key]);
    assert.equal(expired.rowCount,1);
    await pruneExpiredOperationalTablesSql();
    const snapshot = async () => (await pool.query("select (select count(*) from financial_items where kind='payment') payments,count(*) entries,sum(debit_rial) debits,sum(credit_rial) credits from ledger_entries")).rows[0];
    const initial = await snapshot();
    for(const retry of await Promise.all([varPay(original,key),varPay(original,key)])){
      assert.equal(retry.status,200);
      assert.equal(retry.json.replayed,true);
      assert.equal(retry.json.receiptId,v5.json.receiptId);
      assert.equal(retry.json.outstandingAfter,3_000_000);
    }
    assert.equal((await varPay({...original,amount:4_000_000},key)).status,409);
    assert.deepEqual(await snapshot(), initial);
    console.log('MD13 delayed duplicate retries after cleanup: one receipt and unchanged ledger');

    // MD13: six installments, two lost responses, concurrent retries after expiry.
    await seedPlan('mx-delayed', 6);
    // This disposable fixture stores amounts in tomans, including legacy *_rial columns.
    env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';
    const before = await snapshot();
    const startLedger = (await getFullReconciliationSql()).ledger;
    assert.equal((await getState('mx-delayed')).json.outstandingTotal, 48_000_000);
    const receipts = new Set();
    for (const [amount, balance] of [[5_000_000, 43_000_000], [3_000_000, 40_000_000]]) {
      const body = { ...original, planId: 'mx-delayed', amount };
      const token = 'mx-delayed-' + amount;
      const paid = await varPay(body, token);
      assert.equal(paid.status, 200);
      assert.equal(paid.json.outstandingAfter, balance);
      assert.ok(paid.json.receiptId);
      receipts.add(paid.json.receiptId);
      const committed = await snapshot();
      const aged = await pool.query(
        "update idempotency_keys set created_at=now()-interval '48 hours', expires_at=now()-interval '24 hours' where scope_key=$1",
        ['varplan:' + CLINIC_ID + ':' + token]
      );
      assert.equal(aged.rowCount, 1);
      await pruneExpiredOperationalTablesSql();
      for (const replay of await Promise.all([varPay(body, token), varPay(body, token)])) {
        assert.equal(replay.status, 200);
        assert.equal(replay.json.replayed, true);
        assert.equal(replay.json.receiptId, paid.json.receiptId);
      }
      assert.deepEqual(await snapshot(), committed);
      assert.equal((await getState('mx-delayed')).json.outstandingTotal, balance);
    }
    assert.equal(receipts.size, 2);
    const after = await snapshot();
    assert.equal(Number(after.payments) - Number(before.payments), 2);
    assert.equal(BigInt(after.debits) - BigInt(before.debits), 8_000_000n);
    assert.equal(BigInt(after.credits) - BigInt(before.credits), 8_000_000n);
    const endLedger = (await getFullReconciliationSql()).ledger;
    for (const field of ['totalDebitRial', 'totalCreditRial']) {
      assert.equal(BigInt(endLedger[field]) - BigInt(startLedger[field]), 80_000_000n);
    }
    console.log('MD13 48M -> 43M -> 40M, two receipts, balanced ledger after delayed retries');

    // M02: stale ordinary 8M must be rejected
    const stale8 = await ordPay({
      id: 'mx-m01-stale8',
      patientId: 'mx-p1',
      patientName: 'بیمار ترکیبی',
      doctorName: 'دکتر',
      toothPalmer: 'UR 6',
      kind: 'payment',
      title: 'وصول اشتباه ۸M',
      amount: 8_000_000,
      dueDateKey: '1405-10-08',
      status: 'paid',
      reminderDaysBefore: 0,
      notes: '',
      collectionRequest: { id: m1i1, paidCount: 0, dueDateKey: '1405-02-15', amount: 8_000_000, allocatedAmount: 0 },
    }, 'mx-m01-stale8');
    assert.equal(stale8.status, 400);
    assert.equal((await getState('mx-m01')).json.outstandingTotal, 3_000_000);

    // M01: ordinary 3M succeeds
    const ord3 = await ordPay({
      id: 'mx-m01-ord3',
      patientId: 'mx-p1',
      patientName: 'بیمار ترکیبی',
      doctorName: 'دکتر',
      toothPalmer: 'UR 6',
      kind: 'payment',
      title: 'تسویه ۳M باقی‌مانده',
      amount: 3_000_000,
      dueDateKey: '1405-10-08',
      status: 'paid',
      reminderDaysBefore: 0,
      notes: '',
      collectionRequest: { id: m1i1, paidCount: 0, dueDateKey: '1405-02-15', amount: 8_000_000, allocatedAmount: 5_000_000 },
    }, 'mx-m01-ord3');
    assert.equal(ord3.status, 200);
    assert.equal((await getState('mx-m01')).json.outstandingTotal, 0);
    console.log('M01,M02 passed');

    // M03: Variable 5M then variable 3M -> settled, zero credit
    await seedPlan('mx-m03', 1);
    assert.equal((await varPay({ patientId: 'mx-p1', planId: 'mx-m03', amount: 5_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'mx-m03-1')).json.outstandingAfter, 3_000_000);
    const m3s = await varPay({ patientId: 'mx-p1', planId: 'mx-m03', amount: 3_000_000, currencyUnit: 'TOMAN', paymentMethod: 'pos', paidDateKey: '1405-10-08' }, 'mx-m03-2');
    assert.equal(m3s.json.outstandingAfter, 0);
    assert.equal(m3s.json.excessCredit, 0);
    console.log('M03 passed');

    // M04: Variable 5M then deliberate variable 11M -> closes 3M inst1 + 8M inst2
    await seedPlan('mx-m04', 2);
    assert.equal((await varPay({ patientId: 'mx-p1', planId: 'mx-m04', amount: 5_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'mx-m04-1')).json.outstandingAfter, 11_000_000);
    const m4s = await varPay({ patientId: 'mx-p1', planId: 'mx-m04', amount: 11_000_000, currencyUnit: 'TOMAN', paymentMethod: 'pos', paidDateKey: '1405-10-08' }, 'mx-m04-2');
    assert.equal(m4s.json.outstandingAfter, 0);
    assert.equal(m4s.json.excessCredit, 0);
    assert.deepEqual(m4s.json.allocations.map((a) => a.appliedAmount), [3_000_000, 8_000_000]);
    console.log('M04 passed');

    // M05: Ordinary 8M (inst1) then variable 5M -> inst2 remaining 3M
    const [m5i1] = await seedPlan('mx-m05', 2);
    assert.equal((await ordPay({
      id: 'mx-m05-ord8',
      patientId: 'mx-p1',
      patientName: 'بیمار ترکیبی',
      doctorName: 'دکتر',
      toothPalmer: 'UR 6',
      kind: 'payment',
      title: 'وصول قسط ۱',
      amount: 8_000_000,
      dueDateKey: '1405-10-08',
      status: 'paid',
      reminderDaysBefore: 0,
      notes: '',
      collectionRequest: { id: m5i1, paidCount: 0, dueDateKey: '1405-02-15', amount: 8_000_000, allocatedAmount: 0 },
    }, 'mx-m05-ord8')).status, 200);
    const m5v = await varPay({ patientId: 'mx-p1', planId: 'mx-m05', amount: 5_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'mx-m05-v5');
    assert.equal(m5v.json.outstandingAfter, 3_000_000);
    console.log('M05 passed');

    // M06/M07/M08: two simultaneous staff using SAME initial planRevision -> exactly 1 wins, 1 gets 409 CONFLICT_STALE_PLAN_REVISION
    const st5 = await getState('mx-m05');
    assert.equal(st5.status, 200);
    assert.equal(st5.json.outstandingTotal, 3_000_000);
    const race = await Promise.all([
      varPay({ patientId: 'mx-p1', planId: 'mx-m05', amount: 3_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08', expectedPlanRevision: st5.json.planRevision }, 'mx-m08-a'),
      varPay({ patientId: 'mx-p1', planId: 'mx-m05', amount: 3_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08', expectedPlanRevision: st5.json.planRevision }, 'mx-m08-b'),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    assert.equal(race.find((r) => r.status === 409).json.code, 'CONFLICT_STALE_PLAN_REVISION');
    console.log('M06,M07,M08 passed');

    // P0-07 live: locked month rejected + malformed prefs JSON rejected (fail-closed)
    const lockedRes = await varPay({ patientId: 'mx-p1', planId: 'mx-m05', amount: 1_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-01-20' }, 'mx-lock-1');
    assert.equal(lockedRes.status, 400);
    await pool.query("update clinics set reminder_prefs_json='{broken' where clinic_id=$1", [CLINIC_ID]);
    const malformedRes = await varPay({ patientId: 'mx-p1', planId: 'mx-m05', amount: 1_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'mx-lock-malformed');
    assert.equal(malformedRes.status, 400);
    console.log('P0-07 live locked month & malformed prefs passed');

    await checkBalanced();
    console.log('Passed md_qa_mixed');
  } finally {
    server.closeAllConnections();
    server.close();
  }
} finally {
  await pool.end();
}
