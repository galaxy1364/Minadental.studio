// Disposable PostgreSQL only. Real Express HTTP route, staff cookie auth,
// atomic variable installment plan collection, negative matrix, and separate-DB restore.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const env = process.env;
assert.equal(env.MD_DISPOSABLE_QA, 'yes');
assert.equal(env.SQL_HOST, '127.0.0.1');
assert.ok(['md_qa_varpay', 'md_qa_varpay_restore'].includes(env.SQL_DB_NAME));
assert.equal(env.SQL_PASSWORD, 'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START, '1');

const { pool } = await import('../src/db/index.ts');
const {
  CLINIC_ID,
  setStaffPasswordSql,
  upsertEntitySql,
  exportFullClinicSnapshotSql,
  restoreSnapshotSql,
} = await import('../src/db/clinicRepo.ts');
const { unpackFinancialItem } = await import('../src/utils/financialMeta.ts');
const { createClinicApiApp } = await import('../server.ts');
const { getInstallmentPaidAmount, sortPlanInstallments } = await import('../src/domain/variableCollection.ts');

const snapshotFile = join(env.RUNNER_TEMP || '/tmp', 'md-varpay-snapshot.json');
const ownerActor = {
  actorUid: 'qa-owner',
  actorEmail: 'owner@example.invalid',
  ctx: { isOwner: true, staff: { role: 'admin', permissions: [] } },
};

const rows = async (sqlText) => (await pool.query(sqlText)).rows;
const dbState = async () => ({
  items: await rows(
    "select id, patient_id, amount, status, kind, notes from financial_items order by id"
  ),
  ledger: await rows(
    "select transaction_id, financial_item_id, account_code, debit_rial::text, credit_rial::text from ledger_entries order by id"
  ),
});

function checkLedgerBalanced(ledgerRows) {
  let dr = 0n;
  let cr = 0n;
  for (const r of ledgerRows) {
    dr += BigInt(r.debit_rial);
    cr += BigInt(r.credit_rial);
  }
  assert.equal(dr, cr, `Unbalanced ledger: debit=${dr} credit=${cr}`);
  return { debit: dr, credit: cr };
}

try {
  assert.equal((await pool.query('select 1 from clinics')).rowCount, 0);
  await pool.query(
    "insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA VarPay','owner@example.invalid',$2)",
    [CLINIC_ID, JSON.stringify({ securityLock: { strictAdminOnlyEdit: false } })]
  );

  if (env.SQL_DB_NAME === 'md_qa_varpay') {
    const password = randomUUID();
    for (const [role, perms] of [
      ['accountant', ['finance_manage']],
      ['secretary', ['patients_write', 'appointments_write']],
    ]) {
      await pool.query(
        "insert into staff_members(id,clinic_id,name,email,role,share_model,share_percent,permissions_json) values($1,$2,$1,$3,$1,'percent',0,$4)",
        [role, CLINIC_ID, `${role}@example.invalid`, JSON.stringify(perms)]
      );
      await setStaffPasswordSql({
        staffId: role,
        newPassword: password,
        actorUid: 'qa-owner',
        actorEmail: 'owner@example.invalid',
        ctx: ownerActor.ctx,
      });
    }

    const app = await createClinicApiApp();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function login(role) {
      const r = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: `${role}@example.invalid`, password }),
      });
      assert.equal(r.status, 200, `${role} login failed: ${r.status}`);
      const setCookie = r.headers.getSetCookie?.() ?? [r.headers.get('set-cookie')].filter(Boolean);
      return setCookie.map((c) => c.split(';')[0]).join('; ');
    }

    try {
      const acctCookie = await login('accountant');
      const secCookie = await login('secretary');

      const postVarPay = async (cookie, body, idemHeader) => {
        const res = await fetch(`${baseUrl}/api/sql/collect-installment-plan`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            Cookie: cookie,
            ...(idemHeader ? { 'X-Idempotency-Key': idemHeader } : {}),
          },
          body: JSON.stringify(body),
        });
        const json = await res.json();
        return { status: res.status, replayed: res.headers.get('x-idempotent-replayed'), json };
      };

      // Seed patients and the locked 60M / 12M deposit / 48M plan (6 x 8M)
      const p1 = { id: 'vp-p1', fullName: 'بیمار اصلی اقساط', phone: '09000000101', fileNumber: '3001' };
      const p2 = { id: 'vp-p2', fullName: 'بیمار دیگر', phone: '09000000102', fileNumber: '3002' };
      await upsertEntitySql({ ...ownerActor, entityType: 'patient', record: p1 });
      await upsertEntitySql({ ...ownerActor, entityType: 'patient', record: p2 });

      const planId = 'plan-60m';
      const dates = ['1405-01-15', '1405-02-15', '1405-03-15', '1405-04-15', '1405-05-15', '1405-06-15'];
      for (let i = 0; i < dates.length; i++) {
        await upsertEntitySql({
          ...ownerActor,
          entityType: 'financial',
          record: {
            id: `vp-inst-${i + 1}`,
            patientId: p1.id,
            patientName: p1.fullName,
            doctorName: 'دکتر آزمون',
            toothPalmer: 'UR 6',
            kind: 'installment',
            title: `قسط ${i + 1}`,
            amount: 8_000_000,
            dueDateKey: dates[i],
            status: 'pending',
            installmentPlanId: planId,
            installmentTotalCount: 6,
            installmentPaidCount: 0,
            reminderDaysBefore: 3,
            notes: '',
          },
        });
      }

      const payments = [5_000_000, 11_000_000, 8_000_000, 4_000_000, 12_000_000, 8_000_000];
      const expectedBalances = [43_000_000, 32_000_000, 24_000_000, 20_000_000, 8_000_000, 0];
      const expectedRemainingRows = [
        [3_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000],
        [0, 0, 8_000_000, 8_000_000, 8_000_000, 8_000_000],
        [0, 0, 0, 8_000_000, 8_000_000, 8_000_000],
        [0, 0, 0, 4_000_000, 8_000_000, 8_000_000],
        [0, 0, 0, 0, 0, 8_000_000],
        [0, 0, 0, 0, 0, 0],
      ];

      let lastRev;
      const receiptIds = [];

      for (let i = 0; i < payments.length; i++) {
        const key = `vp-seq-${i + 1}`;
        const res = await postVarPay(
          acctCookie,
          {
            patientId: p1.id,
            planId,
            amount: payments[i],
            currencyUnit: 'TOMAN',
            paymentMethod: i % 2 === 0 ? 'cash' : 'pos',
            paidDateKey: '1405-10-08',
            notes: `پرداخت آزمایشی شماره ${i + 1}`,
            expectedPlanRevision: lastRev,
          },
          key
        );
        assert.equal(res.status, 200, `Payment ${i + 1} failed: ${JSON.stringify(res.json)}`);
        assert.equal(res.json.ok, true);
        assert.equal(res.json.outstandingAfter, expectedBalances[i]);
        assert.equal(res.json.excessCredit, 0);
        assert.equal(res.json.currencyUnit, 'TOMAN');
        lastRev = res.json.planRevision;
        receiptIds.push(res.json.receiptId);

        // Read committed PostgreSQL state independently after every payment
        const dbInsts = (await rows(
          "select * from financial_items where kind='installment' order by id"
        )).map((r) => unpackFinancialItem({ ...r, dueDateKey: r.due_date_key, patientId: r.patient_id }));
        const ordered = sortPlanInstallments(dbInsts);
        const rem = ordered.map((x) => x.amount - getInstallmentPaidAmount(x));
        assert.deepEqual(rem, expectedRemainingRows[i], `After payment ${i + 1} remaining mismatch`);

        const led = await rows('select debit_rial::text, credit_rial::text from ledger_entries');
        checkLedgerBalanced(led);
      }

      // Verify exact final state
      assert.equal(new Set(receiptIds).size, 6);
      console.log('six-payment variable fixture [5M,11M,8M,4M,12M,8M] -> [43M,32M,24M,20M,8M,0] passed');

      // T02: Duplicate network retry with identical payload -> exact replay, zero duplicate receipt/ledger
      const retry = await postVarPay(
        acctCookie,
        {
          patientId: p1.id,
          planId,
          amount: payments[5],
          currencyUnit: 'TOMAN',
          paymentMethod: 'pos',
          paidDateKey: '1405-10-08',
        },
        'vp-seq-6'
      );
      assert.equal(retry.status, 200);
      assert.equal(retry.replayed, 'true');
      assert.equal(retry.json.receiptId, receiptIds[5]);

      // T03: Reused idempotency key with changed amount -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH
      const mismatch = await postVarPay(
        acctCookie,
        {
          patientId: p1.id,
          planId,
          amount: 1_000_000,
          currencyUnit: 'TOMAN',
          paymentMethod: 'pos',
          paidDateKey: '1405-10-08',
        },
        'vp-seq-6'
      );
      assert.equal(mismatch.status, 409);
      assert.equal(mismatch.json.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');

      // T06: Unauthorized staff (secretary without finance_manage) -> 403
      const unauth = await postVarPay(
        secCookie,
        { patientId: p1.id, planId, amount: 1_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' },
        'vp-unauth'
      );
      assert.equal(unauth.status, 403);

      // T07: Wrong patient -> 409
      const wrongPat = await postVarPay(
        acctCookie,
        { patientId: p2.id, planId, amount: 1_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' },
        'vp-wrong-pat'
      );
      assert.equal(wrongPat.status, 409);

      // T08: Wrong clinic -> 403
      const wrongClinic = await postVarPay(
        acctCookie,
        { clinicId: 'other-clinic', patientId: p1.id, planId, amount: 1_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' },
        'vp-wrong-clinic'
      );
      assert.equal(wrongClinic.status, 403);

      // T09..T12: Invalid plan, negative, zero, unsafe integer
      assert.equal((await postVarPay(acctCookie, { patientId: p1.id, planId: 'missing-plan', amount: 1000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-bad-plan')).status, 400);
      assert.equal((await postVarPay(acctCookie, { patientId: p1.id, planId, amount: -500, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-neg')).status, 400);
      assert.equal((await postVarPay(acctCookie, { patientId: p1.id, planId, amount: 0, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-zero')).status, 400);
      assert.equal((await postVarPay(acctCookie, { patientId: p1.id, planId, amount: Number.MAX_SAFE_INTEGER + 10, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-overflow')).status, 400);

      // T05 & T13: Excess credit plan with two simultaneous receptionists
      const plan2 = 'plan-excess';
      await upsertEntitySql({
        ...ownerActor,
        entityType: 'financial',
        record: {
          id: 'vp-ex-1',
          patientId: p1.id,
          patientName: p1.fullName,
          doctorName: 'دکتر آزمون',
          toothPalmer: 'UL 4',
          kind: 'installment',
          title: 'قسط تکی',
          amount: 5_000_000,
          dueDateKey: '1405-07-01',
          status: 'pending',
          installmentPlanId: plan2,
          installmentTotalCount: 1,
          installmentPaidCount: 0,
          reminderDaysBefore: 3,
          notes: '',
        },
      });
      const race = await Promise.all([
        postVarPay(acctCookie, { patientId: p1.id, planId: plan2, amount: 7_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-race-1'),
        postVarPay(acctCookie, { patientId: p1.id, planId: plan2, amount: 7_000_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' }, 'vp-race-2'),
      ]);
      assert.ok(race.every((r) => r.status === 200));
      const totalExcess = race.reduce((s, r) => s + r.json.excessCredit, 0);
      const totalApplied = race.reduce((s, r) => s + r.json.appliedTotal, 0);
      assert.equal(totalApplied, 5_000_000);
      assert.equal(totalExcess, 9_000_000);
      const acct2100 = await rows("select sum(credit_rial)::text as cr from ledger_entries where account_code='2100'");
      assert.equal(acct2100[0].cr, '9000000');

      // T18: Stale plan revision -> 409
      const stale = await postVarPay(
        acctCookie,
        {
          patientId: p1.id,
          planId: plan2,
          amount: 100_000,
          currencyUnit: 'TOMAN',
          paymentMethod: 'cash',
          paidDateKey: '1405-10-08',
          expectedPlanRevision: 'stale-rev-000',
        },
        'vp-stale-rev'
      );
      assert.equal(stale.status, 409);
      assert.equal(stale.json.code, 'CONFLICT_STALE_PLAN_REVISION');

      // T19: Server failure during ledger insert rolls back receipt + installment update completely
      const beforeFault = await dbState();
      await pool.query(`
        create function vp_fail() returns trigger language plpgsql as $$
        begin raise exception 'vp injected ledger fault'; end; $$;
        create trigger vp_block before insert on ledger_entries for each row execute function vp_fail();
      `);
      const faultRes = await postVarPay(
        acctCookie,
        { patientId: p1.id, planId: plan2, amount: 500_000, currencyUnit: 'TOMAN', paymentMethod: 'cash', paidDateKey: '1405-10-08' },
        'vp-ledger-fault'
      );
      assert.equal(faultRes.status, 500);
      assert.deepEqual(await dbState(), beforeFault);
      await pool.query('drop trigger vp_block on ledger_entries; drop function vp_fail();');

      // Export snapshot for separate-database restore check (T20)
      const finalLedger = checkLedgerBalanced(beforeFault.ledger);
      const payload = await exportFullClinicSnapshotSql();
      writeFileSync(snapshotFile, JSON.stringify({ payload, expected: beforeFault, totals: { debit: finalLedger.debit.toString(), credit: finalLedger.credit.toString() } }), { mode: 0o600 });
      console.log('negative tests T02,T03,T05,T06,T07,T08,T09,T10,T11,T12,T13,T18,T19 passed');
      console.log('Passed md_qa_varpay');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  } else {
    // T20: Restore into separate empty database md_qa_varpay_restore and reconcile
    const { payload, expected, totals } = JSON.parse(readFileSync(snapshotFile, 'utf8'));
    const preRestoreBackup = {
      id: 'vp-checkpoint',
      label: 'vp-qa',
      jalaliDateKey: '1405-10-08',
      jalaliTime: '10:00',
      summary: 'QA VarPay restore',
      createdBy: 'qa-owner',
      payloadJson: JSON.stringify(await exportFullClinicSnapshotSql()),
    };
    await restoreSnapshotSql({ ...ownerActor, payload, preRestoreBackup });
    const restored = await dbState();
    assert.deepEqual(restored, expected);
    const bal = checkLedgerBalanced(restored.ledger);
    assert.equal(bal.debit.toString(), totals.debit);
    assert.equal(bal.credit.toString(), totals.credit);
    console.log('T20 separate-database restore and reconciliation passed');
    console.log('Passed md_qa_varpay_restore');
  }
} finally {
  await pool.end();
}
