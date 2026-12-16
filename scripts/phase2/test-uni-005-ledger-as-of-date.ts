/**
 * T-UNI-005: Point-in-Time Patient Debt from Ledger (بدهی تا تاریخ از دفتر کل)
 * Covers: late/backdated payments, overdue installments, debit/credit adjustments, refunds,
 * and exact Asia/Tehran (+03:30) midnight boundary.
 */
import assert from 'node:assert/strict';
import {
  buildPatientRunningLedger,
  computePatientDebtAsOfDate,
} from '../../src/utils/patientLedger.ts';
import type { FinancialItem, Treatment } from '../../src/types/clinic.ts';
import { Phase2TestRunner } from './junitHelper.ts';

function baseTreatment(overrides: Partial<Treatment>): Treatment {
  return {
    id: 'trt-1',
    patientId: 'pat-1',
    patientName: 'زهرا کریمی',
    doctorId: 'doc-1',
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: 'UR6',
    serviceId: 'srv-rct',
    title: 'درمان ریشه',
    basePrice: 5_000_000,
    discount: 0,
    finalPrice: 5_000_000,
    paidAmount: 0,
    labCost: 0,
    dateKey: '1405-02-01',
    status: 'completed',
    priceLocked: true,
    notes: '',
    ...overrides,
  };
}

function baseFinancial(overrides: Partial<FinancialItem>): FinancialItem {
  return {
    id: 'fin-1',
    patientId: 'pat-1',
    patientName: 'زهرا کریمی',
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: 'UR6',
    kind: 'payment',
    subType: 'standard',
    title: 'پرداخت',
    amount: 1_000_000,
    dueDateKey: '1405-02-05',
    status: 'paid',
    paymentMethod: 'pos',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    notes: '',
    ...overrides,
  };
}

async function main() {
  const runner = new Phase2TestRunner('T-UNI-005', 'Point-in-Time Ledger Debt As-Of Date Suite');

  await runner.runCase('Excludes late payments made after asOfDateKey and includes backdated payments on/before cutoff', () => {
    const treatments = [baseTreatment({ id: 't1', dateKey: '1405-02-01', finalPrice: 5_000_000, paidAmount: 500_000 })];
    const financials: FinancialItem[] = [
      // Backdated / on-time payment on 1405-02-05
      baseFinancial({ id: 'p-early', amount: 1_500_000, dueDateKey: '1405-02-05' }),
      // Late payment on 1405-02-20 (must NOT reduce debt as of 1405-02-10!)
      baseFinancial({ id: 'p-late', amount: 3_000_000, dueDateKey: '1405-02-20' }),
    ];

    const asOf10 = computePatientDebtAsOfDate({
      treatments,
      financials,
      asOfDateKey: '1405-02-10',
    });
    assert.equal(asOf10.totalCharges, 5_000_000);
    assert.equal(asOf10.totalPayments, 2_000_000);
    assert.equal(asOf10.debtDue, 3_000_000);
    assert.equal(asOf10.creditSurplus, 0);

    const asOf20 = computePatientDebtAsOfDate({
      treatments,
      financials,
      asOfDateKey: '1405-02-20',
    });
    assert.equal(asOf20.totalPayments, 5_000_000);
    assert.equal(asOf20.debtDue, 0);
    assert.equal(asOf20.balance, 0);
  });

  await runner.runCase('Computes overdue installments accurately relative to asOfDateKey', () => {
    const treatments = [baseTreatment({ id: 't1', dateKey: '1405-02-01', finalPrice: 6_000_000 })];
    const financials: FinancialItem[] = [
      baseFinancial({ id: 'inst-1', kind: 'installment', status: 'pending', amount: 2_000_000, dueDateKey: '1405-02-10' }),
      baseFinancial({ id: 'inst-2', kind: 'installment', status: 'pending', amount: 2_000_000, dueDateKey: '1405-03-10' }),
      baseFinancial({ id: 'inst-3', kind: 'installment', status: 'paid', amount: 2_000_000, dueDateKey: '1405-02-02' }),
    ];

    const asOf15 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-15' });
    assert.equal(asOf15.overdueInstallmentsTotal, 2_000_000);

    const asOfNextMonth = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-03-15' });
    assert.equal(asOfNextMonth.overdueInstallmentsTotal, 4_000_000);
  });

  await runner.runCase('Applies debit adjustments, credit adjustments, and refunds in chronological order', () => {
    const treatments = [baseTreatment({ id: 't1', dateKey: '1405-02-01', finalPrice: 4_000_000, paidAmount: 4_000_000 })];
    const financials: FinancialItem[] = [
      // Debit adjustment (+600,000 surcharge) on 1405-02-05
      baseFinancial({ id: 'adj-d', kind: 'expense', subType: 'adjustment_debit', amount: 600_000, dueDateKey: '1405-02-05' }),
      // Credit adjustment (-250,000 courtesy write-off) on 1405-02-08
      baseFinancial({ id: 'adj-c', kind: 'payment', subType: 'adjustment_credit', amount: 250_000, dueDateKey: '1405-02-08' }),
      // Refund (+1,000,000 returned to patient) on 1405-02-12 -> increases balance by 1,000,000
      baseFinancial({ id: 'ref-1', kind: 'expense', subType: 'refund', amount: 1_000_000, dueDateKey: '1405-02-12' }),
    ];

    const asOf06 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-06' });
    assert.equal(asOf06.balance, 600_000);

    const asOf10 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-10' });
    assert.equal(asOf10.balance, 350_000);

    const asOf15 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-15' });
    assert.equal(asOf15.balance, 1_350_000);
    assert.equal(asOf15.debtDue, 1_350_000);
  });

  await runner.runCase('Handles advance overpayment credit surplus and subsequent refund accurately', () => {
    const treatments = [baseTreatment({ id: 't1', dateKey: '1405-02-01', finalPrice: 2_000_000 })];
    const financials: FinancialItem[] = [
      baseFinancial({ id: 'p-over', amount: 3_500_000, dueDateKey: '1405-02-02' }),
      baseFinancial({ id: 'ref-part', kind: 'expense', subType: 'refund', amount: 1_000_000, dueDateKey: '1405-02-10' }),
    ];

    const asOf05 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-05' });
    assert.equal(asOf05.balance, -1_500_000);
    assert.equal(asOf05.debtDue, 0);
    assert.equal(asOf05.creditSurplus, 1_500_000);

    const asOf10 = computePatientDebtAsOfDate({ treatments, financials, asOfDateKey: '1405-02-10' });
    assert.equal(asOf10.balance, -500_000);
    assert.equal(asOf10.creditSurplus, 500_000);
  });

  await runner.runCase('Enforces exact Asia/Tehran (+03:30) midnight boundary on Esfand -> Nowruz transition', () => {
    // 2026-03-20T20:29:59.999Z === 1404-12-29 23:59:59.999+03:30 (last millisecond of 1404)
    // 2026-03-20T20:30:00.000Z === 1405-01-01 00:00:00.000+03:30 (first millisecond of 1405)
    const treatments = [baseTreatment({ id: 't-ny', dateKey: '1404-12-28', finalPrice: 3_000_000 })];
    const financials: FinancialItem[] = [
      baseFinancial({
        id: 'p-before-midnight',
        amount: 1_000_000,
        dueDateKey: '1404-12-29',
        occurredAtIso: '2026-03-20T20:29:59.999Z',
      }),
      baseFinancial({
        id: 'p-at-midnight-next-day',
        amount: 2_000_000,
        dueDateKey: '1405-01-01',
        occurredAtIso: '2026-03-20T20:30:00.000Z',
      }),
    ];

    const endOf1404 = computePatientDebtAsOfDate({
      treatments,
      financials,
      asOfDateKey: '1404-12-29',
    });
    assert.equal(endOf1404.debtDue, 2_000_000);
    assert.equal(endOf1404.entryCount, 2); // treatment + before-midnight payment only

    const instantEndOf1404 = computePatientDebtAsOfDate({
      treatments,
      financials,
      asOfTimestampIso: '2026-03-20T20:29:59.999Z',
    });
    assert.equal(instantEndOf1404.asOfDateKey, '1404-12-29');
    assert.equal(instantEndOf1404.debtDue, 2_000_000);

    const startOf1405 = computePatientDebtAsOfDate({
      treatments,
      financials,
      asOfTimestampIso: '2026-03-20T20:30:00.000Z',
    });
    assert.equal(startOf1405.asOfDateKey, '1405-01-01');
    assert.equal(startOf1405.debtDue, 0);
    assert.equal(startOf1405.entryCount, 3);
  });

  await runner.runCase('Planned treatments never charge historical debt and invalid cutoff timestamp throws RangeError', () => {
    const planned = baseTreatment({ id: 't-plan', status: 'planned', dateKey: '1405-02-01', finalPrice: 9_000_000 });
    const ledger = buildPatientRunningLedger({
      treatments: [planned],
      financials: [],
      fallbackDateKey: '1405-02-10',
      asOfDateKey: '1405-02-10',
    });
    assert.equal(ledger.finalBalance, 0);
    assert.equal(ledger.plannedCount, 1);
    assert.equal(ledger.plannedEstimateTotal, 9_000_000);

    assert.throws(() => {
      buildPatientRunningLedger({
        treatments: [],
        financials: [],
        fallbackDateKey: '1405-02-10',
        asOfTimestampIso: 'not-a-timestamp',
      });
    }, RangeError);
  });

  await runner.verifyRedProof('Ledger ignoring asOfDateKey leaks future payment into historical balance', () => {
    const treatments = [baseTreatment({ id: 't1', dateKey: '1405-02-01', finalPrice: 5_000_000 })];
    const financials = [baseFinancial({ id: 'p-future', amount: 5_000_000, dueDateKey: '1405-02-28' })];
    const fullLedger = buildPatientRunningLedger({ treatments, financials, fallbackDateKey: '1405-02-28' });
    // As of 1405-02-10 debt MUST be 5,000,000, so fullLedger.finalBalance (0) fails historical check!
    assert.equal(fullLedger.finalBalance, 5_000_000);
  });

  runner.finish();
}

main();
