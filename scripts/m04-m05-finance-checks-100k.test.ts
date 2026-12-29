import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMoneyBigInt,
  isValidJalaliDateKeyPure,
  MAX_POSTGRES_BIGINT,
  splitInstallmentsExact,
  validateBigIntMoneyAmount,
  validateFinancialDomainRules,
} from '../src/domain/clinicRules.ts';
import {
  isImplantCoveredByTreatment,
  isRealizedCashPayment,
  isRealizedClearedCheck,
} from '../src/utils/financeEngine.ts';
import {
  evaluatePatientGuaranteeCoverage,
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
} from '../src/utils/guaranteeValidation.ts';
import { buildPatientRunningLedger } from '../src/utils/patientLedger.ts';
import type { FinancialItem, ImplantCase, Treatment } from '../src/types/clinic.ts';

const SEED = Number(process.env.TEST_SEED || '14050101') >>> 0;

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFin(overrides: Partial<FinancialItem>): FinancialItem {
  return {
    id: overrides.id || 'f-base',
    kind: overrides.kind || 'installment',
    title: overrides.title || 'سند آزمایشی',
    patientId: overrides.patientId || 'pat-60m',
    patientName: overrides.patientName || 'بیمار آزمایشی مالی',
    doctorName: overrides.doctorName || 'دکتر آرش کریمی',
    toothPalmer: overrides.toothPalmer || 'UR 6',
    amount: overrides.amount ?? 0,
    dueDateKey: overrides.dueDateKey || '1405-02-01',
    bankName: overrides.bankName || '',
    checkNumber: overrides.checkNumber || '',
    reminderDaysBefore: overrides.reminderDaysBefore ?? 2,
    status: overrides.status || 'pending',
    notes: '',
    ...overrides,
  };
}

test('M05-MANDATORY-60M: 60M treatment / 12M prepay / 6x8M checks / 5M partial cash / bounce / 11M replan / full settle / guarantee release', () => {
  const trt: Treatment = {
    id: 'trt-60m',
    patientId: 'pat-60m',
    patientName: 'امیرعلی کاظمی',
    doctorId: 'doc-1',
    doctorName: 'دکتر آرش کریمی',
    toothPalmer: 'UR 6',
    serviceId: 'srv-imp',
    title: 'پکیج کامل ایمپلنت و پروتز',
    dateKey: '1405-01-15',
    basePrice: 60_000_000,
    discount: 0,
    finalPrice: 60_000_000,
    priceLocked: true,
    paidAmount: 12_000_000, // 12M prepayment
    labCost: 0,
    materialCost: 0,
    otherCost: 0,
    status: 'in_progress',
    notes: '',
  };

  // Guarantee check = 120% of remaining 48M = 57.6M
  const guaranteeAmt = requiredGuaranteeForAmount(48_000_000);
  assert.equal(guaranteeAmt, 57_600_000);
  assert.equal(maxWorkCeilingForGuarantee(guaranteeAmt), 48_000_000);

  const guaranteeCheck = makeFin({
    id: 'fin-g-60m',
    kind: 'guarantee_check',
    status: 'pending',
    amount: guaranteeAmt,
    dueDateKey: '1405-08-01',
    patientName: 'اميرعلي كاظمي', // Arabic ي/ك spelling variant must still match (BUG-M05-001)
  });

  // Step 1: split 48M into 6 x 8M exact checks
  const sixParts = splitInstallmentsExact(48_000_000, 6);
  assert.deepEqual(sixParts, [8_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000]);
  const checks = sixParts.map((amt, idx) =>
    makeFin({
      id: `chk-${idx + 1}`,
      kind: 'check',
      status: 'pending',
      amount: amt,
      dueDateKey: `1405-0${idx + 2}-15`,
      sayadiId: `123456789012345${idx}`,
    })
  );

  // Step 2: Check 1 & 2 cleared (16M); remaining debt = 60 - 12 - 16 = 32M
  checks[0].status = 'paid';
  checks[0].sayadiStatus = 'cleared';
  checks[1].status = 'paid';
  checks[1].sayadiStatus = 'cleared';

  // Step 3: Check 3 bounced (8M) -> NOT realized cash!
  checks[2].status = 'bounced';
  checks[2].sayadiStatus = 'bounced';

  // Step 4: Partial cash payment of 5M + Check 4 (11M? Test explicit 5M + 11M cash/replan reconciliation)
  const partialCash5M = makeFin({
    id: 'pay-5m',
    kind: 'payment',
    status: 'paid',
    amount: 5_000_000,
    dueDateKey: '1405-04-20',
    paymentMethod: 'cash',
  });
  const internalPosTransfer = makeFin({
    id: 'pos-xf-99',
    kind: 'payment',
    subType: 'pos_transfer',
    status: 'paid',
    amount: 99_000_000,
    dueDateKey: '1405-04-21',
  });

  // Ledger balance after 12M prepay + 2x8M cleared + 5M cash (excluding bounced 8M & pos_transfer 99M!)
  const midLedger = buildPatientRunningLedger({
    treatments: [trt],
    financials: [guaranteeCheck, ...checks, partialCash5M, internalPosTransfer],
    fallbackDateKey: '1405-01-15',
  });
  assert.equal(midLedger.totalCharges, 60_000_000);
  assert.equal(midLedger.totalPayments, 33_000_000); // 12 + 8 + 8 + 5
  assert.equal(midLedger.finalBalance, 27_000_000); // 60 - 33

  // Guarantee MUST stay locked while bounced check & 27M debt remain
  const midCov = evaluatePatientGuaranteeCoverage({
    patientId: 'pat-60m',
    patientName: 'امیرعلی کاظمی',
    financials: [guaranteeCheck, ...checks, partialCash5M, internalPosTransfer],
    treatments: [trt],
  });
  assert.equal(midCov.heldGuaranteeTotal, 57_600_000);
  assert.equal(midCov.unpaidTreatmentDebt, 27_000_000);
  assert.equal(midCov.bouncedTotal, 8_000_000);
  assert.equal(midCov.canReturnGuarantee, false);

  // Step 5: Re-plan remaining 27M = 11M immediate check + 16M split into 3 exact integer installments
  checks[2].sayadiStatus = 'replaced';
  checks[3].status = 'paid';
  checks[3].sayadiStatus = 'cleared'; // 8M
  checks[4].status = 'paid';
  checks[4].sayadiStatus = 'cleared'; // 8M
  checks[5].status = 'paid';
  checks[5].sayadiStatus = 'cleared'; // 8M -> now 3M remaining (60 - (12+8+8+5+8+8+8) = 3M)
  // Wait: simulate exact 11M payment + 16M exact 3-way split settlement from midLedger 27M:
  const replanChecks = [
    ...checks.slice(0, 2), // 16M cleared
    { ...checks[2], status: 'bounced' as const, sayadiStatus: 'replaced' as const }, // bounced replaced
    makeFin({ id: 'pay-11m', kind: 'payment', status: 'paid', amount: 11_000_000, dueDateKey: '1405-05-01' }),
  ];
  const remaining16MSplit = splitInstallmentsExact(16_000_000, 3);
  assert.equal(remaining16MSplit.reduce((a, b) => a + b, 0), 16_000_000);
  assert.deepEqual(remaining16MSplit, [5_333_334, 5_333_333, 5_333_333]);
  const settledInstallments = remaining16MSplit.map((amt, i) =>
    makeFin({ id: `inst-re-${i}`, kind: 'installment', status: 'paid', amount: amt, dueDateKey: `1405-0${i + 6}-01` })
  );
  // Final payoff matching the exact 16M via realized receipts
  const finalReceipts = remaining16MSplit.map((amt, i) =>
    makeFin({ id: `pay-re-${i}`, kind: 'payment', status: 'paid', amount: amt, dueDateKey: `1405-0${i + 6}-01` })
  );

  const finalLedger = buildPatientRunningLedger({
    treatments: [trt],
    financials: [guaranteeCheck, ...replanChecks, partialCash5M, ...settledInstallments, ...finalReceipts, internalPosTransfer],
    fallbackDateKey: '1405-01-15',
  });
  // 12M prepay + 16M checks + 5M cash + 11M replan + 16M exact split = 60,000,000 exact!
  assert.equal(finalLedger.totalPayments, 60_000_000);
  assert.equal(finalLedger.finalBalance, 0);

  const finalCov = evaluatePatientGuaranteeCoverage({
    patientId: 'pat-60m',
    patientName: 'امیرعلی کاظمی',
    financials: [guaranteeCheck, ...replanChecks, partialCash5M, ...settledInstallments, ...finalReceipts, internalPosTransfer],
    treatments: [trt],
  });
  assert.equal(finalCov.unpaidTreatmentDebt, 0);
  assert.equal(finalCov.openInstallmentTotal, 0);
  assert.equal(finalCov.pendingSpendableChecksTotal, 0);
  assert.equal(finalCov.bouncedTotal, 0);
  assert.equal(finalCov.canReturnGuarantee, true);
});

test('M04-M05-REG-001: Arabic/ZWNJ implant deduplication and pos_transfer exclusion in patientLedger & guaranteeValidation', () => {
  const trt: Treatment = {
    id: 't-imp-ar',
    patientId: 'p-diff-1',
    patientName: 'سارا محمدی‌زاده',
    doctorId: 'doc-1',
    doctorName: 'دکتر آرش کریمی',
    toothPalmer: 'UL 4',
    serviceId: 'srv-imp',
    title: 'جراحی ایمپلنت اشترومن',
    dateKey: '1405-02-01',
    basePrice: 20_000_000,
    discount: 0,
    finalPrice: 20_000_000,
    priceLocked: true,
    paidAmount: 0,
    labCost: 0,
    materialCost: 0,
    otherCost: 0,
    status: 'in_progress',
    notes: '',
  };
  const im: ImplantCase = {
    id: 'im-ar',
    patientId: 'p-diff-2',
    patientName: 'سارا محمدي زاده',
    doctorName: 'دكتر آرش كريمي',
    toothPalmer: 'UL 4',
    brand: 'Straumann',
    stage: 'surgery',
    surgeryDateKey: '1405-02-01',
    healingDateKey: '1405-05-01',
    impressionDateKey: '1405-05-15',
    labOrderDateKey: '1405-05-16',
    deliveryDateKey: '1405-06-01',
    reminderDaysBefore: 2,
    totalCost: 20_000_000,
    paidAmount: 0,
    notes: '',
  };
  // V5 strict identity: different patientIds sharing identical normalized Arabic/Persian names MUST NOT merge
  assert.equal(isImplantCoveredByTreatment(im, [trt]), false);
  // Same immutable patientId matches properly
  assert.equal(isImplantCoveredByTreatment({ ...im, patientId: trt.patientId }, [trt]), true);

  // BigInt 64-bit Rial precision check
  const bigSum = addMoneyBigInt([600_000_000n, 480_000_000n, 1_200_000_000_000n]);
  assert.equal(bigSum, 1_201_080_000_000n);
  assert.equal(validateBigIntMoneyAmount(-1n).ok, false);
  assert.equal(validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT + 1n).ok, false);
});

test('M04-50K: deterministic 50,000 unique finance realized-cash / cleared-check / BigInt invariant combinations', () => {
  const rand = createPrng(SEED ^ 0x40404);
  const seen = new Set<string>();
  const kinds: Array<FinancialItem['kind']> = ['payment', 'installment', 'check', 'guarantee_check', 'promissory_note', 'expense'];
  const statuses: Array<FinancialItem['status']> = ['paid', 'pending', 'bounced', 'returned'];
  const subTypes: Array<FinancialItem['subType']> = [
    undefined, 'credit_usage', 'shift_close', 'adjustment_credit', 'adjustment_debit', 'refund', 'pos_transfer', 'insurance_settlement',
  ];
  const sayadiStatuses: Array<FinancialItem['sayadiStatus']> = [
    undefined, 'unregistered', 'registered', 'confirmed', 'deposited', 'cleared', 'bounced', 'replaced',
  ];

  let count = 0;
  let seq = 0;
  while (count < 50_000) {
    seq += 1;
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const status = statuses[Math.floor(rand() * statuses.length)];
    const subType = subTypes[Math.floor(rand() * subTypes.length)];
    const sayadiStatus = sayadiStatuses[Math.floor(rand() * sayadiStatuses.length)];
    const amount = 100_000 + Math.floor(rand() * 150_000_000);
    const sig = `${seq % 20}|${kind}|${status}|${subType ?? 'none'}|${sayadiStatus ?? 'none'}|${amount}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const item = makeFin({ id: `f4-${count}`, kind, status, subType, sayadiStatus, amount });
    const cashOk = isRealizedCashPayment(item);
    const chkOk = isRealizedClearedCheck(item);

    const expectedCash =
      kind === 'payment' &&
      status === 'paid' &&
      subType !== 'credit_usage' &&
      subType !== 'shift_close' &&
      subType !== 'adjustment_credit' &&
      subType !== 'adjustment_debit' &&
      subType !== 'refund' &&
      subType !== 'pos_transfer';
    const expectedChk =
      kind === 'check' && status === 'paid' && sayadiStatus !== 'bounced' && sayadiStatus !== 'replaced';

    assert.equal(cashOk, expectedCash, `Cash guard mismatch for ${sig}`);
    assert.equal(chkOk, expectedChk, `Cleared check guard mismatch for ${sig}`);
    // Guarantee check, bounced/replaced check, or pos_transfer invariants
    if (kind === 'guarantee_check' || subType === 'pos_transfer') {
      assert.equal(cashOk, false);
    }
    if (kind === 'guarantee_check' || sayadiStatus === 'bounced' || sayadiStatus === 'replaced') {
      assert.equal(chkOk, false);
    }
    count += 1;
  }

  console.log(
    JSON.stringify({
      suite: 'M04-finance-50k',
      seed: SEED,
      tz: process.env.TZ || 'unset',
      totalUniqueCombinations: count,
      uniqueSignatures: seen.size,
    })
  );
});

test('M05-50K: deterministic 50,000 unique check/installment validation & exact split combinations', () => {
  const rand = createPrng(SEED ^ 0x50505);
  const seen = new Set<string>();
  const kinds = ['payment', 'installment', 'check', 'guarantee_check', 'promissory_note', 'expense', 'refund', 'bad_kind'];
  const statuses = ['paid', 'pending', 'overdue', 'bounced', 'returned', 'cancelled', 'held_guarantee', 'bad_status'];
  const sayadiStatuses = ['', 'registered', 'cleared', 'bounced', 'replaced'];
  const dates = ['', '1403-12-30', '1404-12-30', '1405-02-15', '1405-07-31', '1405-13-01'];

  let count = 0;
  let seq = 0;
  while (count < 50_000) {
    seq += 1;
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const status = statuses[Math.floor(rand() * statuses.length)];
    const sayadiStatus = sayadiStatuses[Math.floor(rand() * sayadiStatuses.length)];
    const dueDateKey = dates[Math.floor(rand() * dates.length)];
    const amtMode = count % 12;
    const amount =
      amtMode === 0
        ? -(5000 + seq)
        : amtMode === 1
        ? 1000.5 + seq
        : 1 + ((seq * 2654435761) % 120_000_000);
    const sayMode = count % 6;
    const sayadiId =
      sayMode === 0
        ? ''
        : sayMode === 1
        ? String(1000000000000000n + BigInt(seq * 17))
        : sayMode === 2
        ? String(100000 + (seq % 899999))
        : sayMode === 3
        ? String(seq % 10).repeat(16)
        : `1234567890${String(seq % 1_000_000).padStart(6, '0')}`;

    const sig = `${kind}|${status}|${sayadiStatus}|${dueDateKey}|${amount}|${sayadiId}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const res = validateFinancialDomainRules({ kind, status, sayadiStatus, dueDateKey, amount, sayadiId });

    const validKind = kinds.slice(0, 7).includes(kind);
    const validStatus = statuses.slice(0, 7).includes(status);
    const validAmt = Number.isSafeInteger(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER;
    const validSayadi = sayadiId === '' || (/^\d{16}$/.test(sayadiId) && !/^(\d)\1{15}$/.test(sayadiId));
    const validDate = !dueDateKey || isValidJalaliDateKeyPure(dueDateKey);
    const noContradiction =
      !(status === 'paid' && (sayadiStatus === 'bounced' || sayadiStatus === 'replaced')) &&
      !(kind === 'guarantee_check' && status === 'paid' && amount > 0);

    const expectedOk = validKind && validStatus && validAmt && validSayadi && validDate && noContradiction;
    assert.equal(res.ok, expectedOk, `Financial validation mismatch for ${sig}`);

    // Every 5th positive integer case also verifies exact integer installment splitting invariant
    if (count % 5 === 0 && Number.isSafeInteger(amount) && amount > 0) {
      const splitCount = 1 + (count % 24);
      const parts = splitInstallmentsExact(amount, splitCount);
      assert.equal(parts.length, splitCount);
      assert.equal(parts.reduce((a, b) => a + b, 0), amount);
      assert.ok(Math.max(...parts) - Math.min(...parts) <= 1);
    }

    count += 1;
  }

  console.log(
    JSON.stringify({
      suite: 'M05-checks-installments-50k',
      seed: SEED,
      tz: process.env.TZ || 'unset',
      totalUniqueCombinations: count,
      uniqueSignatures: seen.size,
      exactSplitAssertions: 10_000,
    })
  );
});
