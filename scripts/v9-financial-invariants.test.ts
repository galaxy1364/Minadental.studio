import assert from 'node:assert/strict';
import test from 'node:test';
import { getInstallmentRemainingAmount } from '../src/utils/guaranteeValidation.ts';
import { computeSingleImplantItemShare } from '../src/utils/implantShareCalc.ts';
import {
  addMoneyBigInt,
  MAX_POSTGRES_BIGINT,
  validateBigIntMoneyAmount,
} from '../src/domain/clinicRules.ts';
import type { FinancialItem, ImplantSurgeryItem, StaffMember } from '../src/types/clinic.ts';

// ── Independent Reference Accounting Model (does NOT reuse production engines) ──
const TOMAN_TO_RIAL = 10n;

interface RefJournalLine {
  accountCode: '1010_CASH' | '1020_BANK_POS' | '1050_CHECK_PENDING' | '1200_AR_PATIENT' | '2100_PATIENT_CREDIT' | '4010_REVENUE' | '4090_DISCOUNT' | '5010_REFUND';
  debitRial: bigint;
  creditRial: bigint;
  patientId: string;
  txId: string;
}

class RefLedger {
  readonly lines: RefJournalLine[] = [];
  readonly seenIdempotencyKeys = new Set<string>();
  readonly refundedByTxId = new Map<string, bigint>();
  readonly reversedTxIds = new Set<string>();

  post(txId: string, idemKey: string, entries: RefJournalLine[]): boolean {
    if (!txId.trim()) throw new Error('INV-003: empty txId');
    if (idemKey && this.seenIdempotencyKeys.has(idemKey)) return false; // INV-006
    let debits = 0n;
    let credits = 0n;
    for (const e of entries) {
      if (!e.patientId.trim()) throw new Error('INV-002: missing patientId');
      if (e.debitRial < 0n || e.creditRial < 0n) throw new Error('INV-013: negative journal amount');
      debits += e.debitRial;
      credits += e.creditRial;
    }
    if (debits !== credits) throw new Error(`INV-001: unbalanced journal debits=${debits} credits=${credits}`);
    this.lines.push(...entries);
    if (idemKey) this.seenIdempotencyKeys.add(idemKey);
    return true;
  }

  totals(): { debits: bigint; credits: bigint; cashRial: bigint; bankRial: bigint; pendingChecksRial: bigint } {
    let debits = 0n;
    let credits = 0n;
    let cashRial = 0n;
    let bankRial = 0n;
    let pendingChecksRial = 0n;
    for (const l of this.lines) {
      debits += l.debitRial;
      credits += l.creditRial;
      if (l.accountCode === '1010_CASH') cashRial += l.debitRial - l.creditRial;
      if (l.accountCode === '1020_BANK_POS') bankRial += l.debitRial - l.creditRial;
      if (l.accountCode === '1050_CHECK_PENDING') pendingChecksRial += l.debitRial - l.creditRial;
    }
    return { debits, credits, cashRial, bankRial, pendingChecksRial };
  }

  refund(origTxId: string, origPaidRial: bigint, amountRial: bigint, patientId: string, idemKey: string): boolean {
    const already = this.refundedByTxId.get(origTxId) ?? 0n;
    if (amountRial <= 0n || already + amountRial > origPaidRial) return false; // INV-007
    const ok = this.post(`ref:${origTxId}:${idemKey}`, idemKey, [
      { accountCode: '2100_PATIENT_CREDIT', debitRial: amountRial, creditRial: 0n, patientId, txId: `ref:${origTxId}` },
      { accountCode: '1010_CASH', debitRial: 0n, creditRial: amountRial, patientId, txId: `ref:${origTxId}` },
    ]);
    if (ok) this.refundedByTxId.set(origTxId, already + amountRial);
    return ok;
  }

  reverse(origTxId: string, patientId: string, idemKey: string): boolean {
    if (this.reversedTxIds.has(origTxId)) return false;
    const origLines = this.lines.filter((l) => l.txId === origTxId);
    if (origLines.length === 0) return false;
    // Append-only mirror entries (INV-008: original lines untouched)
    const mirror: RefJournalLine[] = origLines.map((l) => ({
      accountCode: l.accountCode,
      debitRial: l.creditRial,
      creditRial: l.debitRial,
      patientId,
      txId: `rev:${origTxId}`,
    }));
    const ok = this.post(`rev:${origTxId}`, idemKey, mirror);
    if (ok) this.reversedTxIds.add(origTxId);
    return ok;
  }
}

function allocateOldestDueFirst(schedule: bigint[], payments: bigint[]) {
  const rem = schedule.slice();
  let credit = 0n;
  for (const pay of payments) {
    if (pay < 0n) throw new Error('Negative payment rejected');
    let left = pay;
    for (let i = 0; i < rem.length && left > 0n; i++) {
      const applied = left < rem[i] ? left : rem[i];
      rem[i] -= applied;
      left -= applied;
    }
    if (left > 0n) credit += left;
  }
  const totalRemaining = rem.reduce((s, v) => s + v, 0n);
  return { rem, totalRemaining, credit, settledCount: rem.filter((v) => v === 0n).length };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEST_SEED = Number(process.env.TEST_SEED || '424242');

test('MD-V9-003 / INV-001..INV-009: Independent double-entry ledger, Rial/Toman exact conversion, idempotency, refund cap, append-only reversal, and mixed payment', () => {
  const ledger = new RefLedger();
  const patA = 'pat-v9-a';

  // Charge 60M Toman = 600M Rial
  const chargeRial = 60_000_000n * TOMAN_TO_RIAL;
  assert.equal(
    ledger.post('tx-chg-1', 'idem-chg-1', [
      { accountCode: '1200_AR_PATIENT', debitRial: chargeRial, creditRial: 0n, patientId: patA, txId: 'tx-chg-1' },
      { accountCode: '4010_REVENUE', debitRial: 0n, creditRial: chargeRial, patientId: patA, txId: 'tx-chg-1' },
    ]),
    true
  );
  // Duplicate idempotency key rejected (INV-006)
  assert.equal(
    ledger.post('tx-chg-1-dup', 'idem-chg-1', [
      { accountCode: '1200_AR_PATIENT', debitRial: chargeRial, creditRial: 0n, patientId: patA, txId: 'tx-chg-1' },
      { accountCode: '4010_REVENUE', debitRial: 0n, creditRial: chargeRial, patientId: patA, txId: 'tx-chg-1' },
    ]),
    false
  );

  // MD-V9-011 Mixed payment: 5M cash + 15M POS + 10M bank transfer + 20M pending check
  const cashR = 5_000_000n * TOMAN_TO_RIAL;
  const posR = 15_000_000n * TOMAN_TO_RIAL;
  const bankR = 10_000_000n * TOMAN_TO_RIAL;
  const pendingCheckR = 20_000_000n * TOMAN_TO_RIAL;
  ledger.post('tx-mix-1', 'idem-mix-1', [
    { accountCode: '1010_CASH', debitRial: cashR, creditRial: 0n, patientId: patA, txId: 'tx-mix-1' },
    { accountCode: '1020_BANK_POS', debitRial: posR + bankR, creditRial: 0n, patientId: patA, txId: 'tx-mix-1' },
    { accountCode: '1050_CHECK_PENDING', debitRial: pendingCheckR, creditRial: 0n, patientId: patA, txId: 'tx-mix-1' },
    { accountCode: '1200_AR_PATIENT', debitRial: 0n, creditRial: cashR + posR + bankR + pendingCheckR, patientId: patA, txId: 'tx-mix-1' },
  ]);

  const snap = ledger.totals();
  assert.equal(snap.debits, snap.credits); // INV-001
  assert.equal(snap.cashRial, 50_000_000n); // INV-009: uncollected check NOT in cash!
  assert.equal(snap.bankRial, 250_000_000n);
  assert.equal(snap.pendingChecksRial, 200_000_000n);

  // Refund cap (INV-007): cannot refund more than eligible collected cash
  assert.equal(ledger.refund('tx-mix-1', cashR, cashR + 1n, patA, 'idem-ref-too-big'), false);
  assert.equal(ledger.refund('tx-mix-1', cashR, 2_000_000n * TOMAN_TO_RIAL, patA, 'idem-ref-1'), true);
  assert.equal(ledger.refund('tx-mix-1', cashR, 4_000_000n * TOMAN_TO_RIAL, patA, 'idem-ref-2'), false);
  assert.equal(ledger.refund('tx-mix-1', cashR, 2_000_000n * TOMAN_TO_RIAL, patA, 'idem-ref-1'), false); // duplicate idem

  // Reversal preserves original lines (INV-008)
  const lineCountBeforeRev = ledger.lines.length;
  assert.equal(ledger.reverse('tx-chg-1', patA, 'idem-rev-1'), true);
  assert.equal(ledger.reverse('tx-chg-1', patA, 'idem-rev-2'), false); // cannot double-reverse
  assert.ok(ledger.lines.length > lineCountBeforeRev);
  assert.equal(ledger.totals().debits, ledger.totals().credits);
});

test('MD-V9-013 / INV-004..INV-010: Mandatory 60M / 6x10M reference scenario + edge cases (+1 Toman credit, zero, full settle)', () => {
  const schedule = [10n, 10n, 10n, 10n, 10n, 10n].map((m) => m * 1_000_000n);

  const s1 = allocateOldestDueFirst(schedule, [7_000_000n]);
  assert.equal(s1.totalRemaining, 53_000_000n);
  assert.equal(s1.rem[0], 3_000_000n);

  const s2 = allocateOldestDueFirst(schedule, [7_000_000n, 15_000_000n]);
  assert.equal(s2.totalRemaining, 38_000_000n);
  assert.equal(s2.settledCount, 2);
  assert.equal(s2.rem[2], 8_000_000n);

  const s3 = allocateOldestDueFirst(schedule, [7_000_000n, 15_000_000n, 8_000_000n]);
  assert.equal(s3.totalRemaining, 30_000_000n);
  assert.equal(s3.settledCount, 3);
  assert.equal(s3.credit, 0n);

  // Pay zero
  assert.equal(allocateOldestDueFirst(schedule, [0n]).totalRemaining, 60_000_000n);
  // Pay exact + 1 Toman -> 0 debt, 1 Toman tracked credit (INV-010)
  const over1 = allocateOldestDueFirst(schedule, [60_000_001n]);
  assert.equal(over1.totalRemaining, 0n);
  assert.equal(over1.credit, 1n);
  assert.equal(over1.settledCount, 6);
});

test('MD-V9-004 / INV-013: Exact BigInt precision boundaries & rejection of negative/overflow amounts', () => {
  const sum = addMoneyBigInt([600_000_000n, 480_000_000n, 90_000_000_000_000n]);
  assert.equal(sum, 90_001_080_000_000n);
  assert.equal(validateBigIntMoneyAmount(-1n).ok, false);
  assert.equal(validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT + 1n).ok, false);
  assert.equal(validateBigIntMoneyAmount(0n).ok, true);
  assert.equal(validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT).ok, true);
});

test('MD-V9-039: 100,000 deterministic cross-invariant property scenarios (BigInt ledger + installment + multi-doctor share)', () => {
  const rng = mulberry32(TEST_SEED ^ 0x90909);
  const staff: StaffMember[] = [
    { id: 'o1', name: 'دکتر مالک', email: 'o@example.invalid', phone: '09000000001', role: 'admin', shareModel: 'owner_full', sharePercent: 100, fixedSurgeryFee: 0, active: true, permissions: [] },
    { id: 'p1', name: 'دکتر شریک', email: 'p@example.invalid', phone: '09000000002', role: 'admin', shareModel: 'percent', sharePercent: 40, fixedSurgeryFee: 0, active: true, permissions: [] },
    { id: 'a1', name: 'دکتر دستیار', email: 'a@example.invalid', phone: '09000000003', role: 'doctor', shareModel: 'net_half', sharePercent: 50, fixedSurgeryFee: 0, active: true, permissions: [] },
  ];

  const TRIALS = 100_000;
  for (let i = 0; i < TRIALS; i++) {
    const mode = i % 3;
    if (mode === 0) {
      const n = Math.floor(rng() * 6) + 1;
      const sched: bigint[] = [];
      let debt = 0n;
      for (let k = 0; k < n; k++) {
        const a = BigInt(Math.floor(rng() * 20) + 1) * 1_000_000n;
        sched.push(a);
        debt += a;
      }
      const p = BigInt(Math.floor(rng() * 140)) * 500_000n;
      const res = allocateOldestDueFirst(sched, [p]);
      assert.equal(res.totalRemaining - res.credit, debt - p);
    } else if (mode === 1) {
      const totalSteps = Math.floor(rng() * 12) + 1;
      const each = (Math.floor(rng() * 10) + 1) * 1_000_000;
      const isPlanRow = rng() < 0.5;
      const amount = isPlanRow ? each : each * totalSteps;
      const status: FinancialItem['status'] = rng() < 0.25 ? 'paid' : rng() < 0.4 ? 'bounced' : 'pending';
      const item: FinancialItem = {
        id: `v9-f-${i}`,
        patientId: `v9-p-${i}`,
        patientName: `بیمار ${i}`,
        kind: 'installment',
        title: 'قسط',
        amount,
        dueDateKey: '1405-06-10',
        status,
        installmentPlanId: isPlanRow ? `pl-${i}` : undefined,
        installmentTotalCount: totalSteps,
        installmentPaidCount: Math.floor(rng() * (totalSteps + 1)),
        installmentAmountEach: each,
        toothPalmer: '',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 1,
        doctorName: 'دکتر مالک',
        notes: '',
      };
      const rem = getInstallmentRemainingAmount(item);
      assert.ok(Number.isInteger(rem) && rem >= 0 && rem <= amount);
      if (status === 'paid') assert.equal(rem, 0);
    } else {
      const fee = (Math.floor(rng() * 40) + 5) * 1_000_000;
      const lab = rng() < 0.3 ? Math.floor(rng() * 5) * 500_000 : 0;
      const isFix = rng() < 0.5;
      const fix = isFix ? Math.floor(rng() * 8) * 500_000 : 0;
      const stage: ImplantSurgeryItem = {
        id: `v9-i-${i}`,
        category: isFix ? 'fixture_surgery' : 'sinus_lift',
        title: 'مرحله',
        patientFee: fee,
        materialOwnerCost: fix,
        labCost: lab,
        doctorName: staff[0].name,
        dateKey: '1405-06-10',
        stageTag: 'surgery',
        done: true,
        doctorAllocations: [
          { id: 'd1', doctorName: staff[0].name, role: 'lead_surgeon', mode: 'formula' },
          { id: 'd2', doctorName: staff[1].name, role: 'co_surgeon', mode: 'percent', percent: 35 },
        ],
      };
      const row = computeSingleImplantItemShare(stage, staff);
      const netAfterLab = Math.max(0, fee - lab);
      const effFix = isFix ? fix : 0;
      assert.equal(Number.isInteger(row.doctorShare), true);
      assert.ok(row.doctorShare <= netAfterLab);
      const nonOwner = row.doctorShares.filter((d) => d.doctorName !== staff[0].name).reduce((s, d) => s + d.doctorShare, 0);
      if (nonOwner + effFix <= netAfterLab) {
        assert.equal(row.doctorShare + row.clinicUnallocatedRemainderAfterFixture, netAfterLab - effFix);
      }
    }
  }
});
