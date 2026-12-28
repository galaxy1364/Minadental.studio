import { normalizePersianTextPure } from '../domain/clinicRules';
import { FinancialItem, ImplantCase, Treatment } from '../types/clinic';
import { formatToman } from './jalali';

export const GUARANTEE_MULTIPLIER = 1.2;

export function requiredGuaranteeForAmount(workAmount: number): number {
  const safe = Math.max(0, Math.round(Number.isFinite(workAmount) ? workAmount : 0));
  return Math.round(safe * GUARANTEE_MULTIPLIER);
}

export function maxWorkCeilingForGuarantee(guaranteeAmount: number): number {
  const safe = Math.max(0, Math.round(Number.isFinite(guaranteeAmount) ? guaranteeAmount : 0));
  return Math.floor(safe / GUARANTEE_MULTIPLIER);
}

/**
 * Computes true remaining balance for an installment item, handling both
 * per-month plan rows (installmentPlanId set) and legacy single-row multi-step records
 * (whether or not older mutations decremented `amount`).
 */
export function getInstallmentRemainingAmount(f: FinancialItem): number {
  if (f.kind !== 'installment') return Math.max(0, f.amount || 0);
  if (f.status === 'paid' || f.status === 'returned' || f.sayadiStatus === 'replaced') return 0;
  if (f.installmentPlanId) return Math.max(0, f.amount || 0);
  const totalSteps = Math.max(1, f.installmentTotalCount || 1);
  const paidSteps = Math.min(totalSteps, Math.max(0, f.installmentPaidCount || 0));
  if (totalSteps <= 1 || paidSteps === 0) return Math.max(0, f.amount || 0);
  const amt = Math.max(0, f.amount || 0);
  const each = Math.max(0, f.installmentAmountEach || 0);
  if (each > 0 && amt <= each * (totalSteps - paidSteps) + 1000) {
    return amt;
  }
  const deducted = Math.round((paidSteps / totalSteps) * amt);
  return Math.max(0, amt - deducted);
}

export interface PatientGuaranteeCoverage {
  heldGuarantees: FinancialItem[];
  heldGuaranteeTotal: number;
  maxCoveredPrincipal: number;
  unpaidTreatmentDebt: number;
  openInstallmentTotal: number;
  pendingSpendableChecksTotal: number;
  bouncedTotal: number;
  activeCommitment: number;
  isExceeded: boolean;
  excessAmount: number;
  requiredGuaranteeForCurrent: number;
  shortfallGuarantee: number;
  canReturnGuarantee: boolean;
}

export function evaluatePatientGuaranteeCoverage(params: {
  patientId: string;
  patientName?: string;
  financials: FinancialItem[];
  treatments: Treatment[];
  implants?: ImplantCase[];
  excludeTreatmentId?: string;
}): PatientGuaranteeCoverage {
  const {
    patientId,
    patientName = '',
    financials,
    treatments,
    implants = [],
    excludeTreatmentId,
  } = params;
  const normName = normalizePersianTextPure(patientName);
  const matchPatient = (pid?: string, pname?: string) =>
    (Boolean(patientId) && pid === patientId) ||
    (normName.length >= 2 && typeof pname === 'string' && normalizePersianTextPure(pname) === normName);

  const pFinancials = financials.filter((f) => matchPatient(f.patientId, f.patientName));
  const pAllTreatments = treatments.filter(
    (t) => t.id !== excludeTreatmentId && matchPatient(t.patientId, t.patientName)
  );
  const pTreatments = pAllTreatments.filter((t) => t.status !== 'planned');
  const pStandaloneImplants = implants.filter(
    (im) =>
      im.stage !== 'planned' &&
      matchPatient(im.patientId, im.patientName) &&
      !pAllTreatments.some(
        (t) =>
          t.toothPalmer === im.toothPalmer &&
          (String(t.title || '').includes('ایمپلنت') || String(t.serviceId || '').includes('imp'))
      )
  );

  const heldGuarantees = pFinancials.filter(
    (f) => f.kind === 'guarantee_check' && f.status === 'pending' && f.sayadiStatus !== 'replaced'
  );
  const heldGuaranteeTotal = heldGuarantees.reduce((s, f) => s + Math.max(0, f.amount), 0);
  const maxCoveredPrincipal = maxWorkCeilingForGuarantee(heldGuaranteeTotal);

  const totalImplantPrice = pStandaloneImplants.reduce((s, im) => {
    const itemsSum = (im.surgeryItems || []).reduce((acc, it) => acc + (it.patientFee || 0), 0);
    return s + Math.max(itemsSum, Math.max(0, im.totalCost || 0));
  }, 0);
  const linkedImplantFinIds = new Set<string>();
  const paidFromImplants = pStandaloneImplants.reduce((s, im) => {
    const sessionSum = (im.sessionPayments || []).reduce((acc, sp) => {
      if (sp.linkedFinancialId) linkedImplantFinIds.add(sp.linkedFinancialId);
      return acc + (sp.amount || 0);
    }, 0);
    return s + Math.max(im.paidAmount || 0, sessionSum);
  }, 0);

  const totalTreatmentPrice =
    pTreatments.reduce((s, t) => {
      const gross = Math.max(0, t.finalPrice);
      const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
      return s + Math.max(0, gross - ins);
    }, 0) + totalImplantPrice;
  const paidFromTreatments =
    pTreatments.reduce((s, t) => s + Math.max(0, t.paidAmount), 0) + paidFromImplants;
  const paidFromReceipts = pFinancials
    .filter(
      (f) =>
        f.kind === 'payment' &&
        f.status === 'paid' &&
        f.subType !== 'credit_usage' &&
        f.subType !== 'shift_close' &&
        f.subType !== 'insurance_settlement' &&
        f.subType !== 'adjustment_credit' &&
        f.subType !== 'adjustment_debit' &&
        f.subType !== 'refund' &&
        f.subType !== 'pos_transfer' &&
        !linkedImplantFinIds.has(f.id)
    )
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const paidFromClearedChecks = pFinancials
    .filter(
      (f) =>
        f.kind === 'check' &&
        f.status === 'paid' &&
        f.sayadiStatus !== 'bounced' &&
        f.sayadiStatus !== 'replaced' &&
        !linkedImplantFinIds.has(f.id)
    )
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const refundedToPatient = pFinancials
    .filter((f) => f.subType === 'refund' && f.status === 'paid')
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const totalPaidForGuarantee = Math.max(
    0,
    paidFromTreatments + paidFromReceipts + paidFromClearedChecks - refundedToPatient
  );
  const unpaidTreatmentDebt = Math.max(0, totalTreatmentPrice - totalPaidForGuarantee);
  const openInstallmentTotal = pFinancials
    .filter(
      (f) =>
        f.kind === 'installment' &&
        f.sayadiStatus !== 'replaced' &&
        (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + getInstallmentRemainingAmount(f), 0);
  const pendingSpendableChecksTotal = pFinancials
    .filter((f) => f.kind === 'check' && f.sayadiStatus !== 'replaced' && f.status === 'pending')
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const bouncedTotal = pFinancials
    .filter((f) => f.status === 'bounced' && f.sayadiStatus !== 'replaced')
    .reduce((s, f) => s + Math.max(0, f.amount), 0);

  const activeCommitment = Math.max(unpaidTreatmentDebt, openInstallmentTotal);
  const isExceeded = heldGuaranteeTotal > 0 && activeCommitment > maxCoveredPrincipal;
  const excessAmount = heldGuaranteeTotal > 0 ? Math.max(0, activeCommitment - maxCoveredPrincipal) : 0;
  const requiredGuaranteeForCurrent = requiredGuaranteeForAmount(activeCommitment);
  const shortfallGuarantee =
    heldGuaranteeTotal > 0 ? Math.max(0, requiredGuaranteeForCurrent - heldGuaranteeTotal) : 0;

  const canReturnGuarantee =
    unpaidTreatmentDebt <= 0 &&
    openInstallmentTotal <= 0 &&
    pendingSpendableChecksTotal <= 0 &&
    bouncedTotal <= 0;

  return {
    heldGuarantees,
    heldGuaranteeTotal,
    maxCoveredPrincipal,
    unpaidTreatmentDebt,
    openInstallmentTotal,
    pendingSpendableChecksTotal,
    bouncedTotal,
    activeCommitment,
    isExceeded,
    excessAmount,
    requiredGuaranteeForCurrent,
    shortfallGuarantee,
    canReturnGuarantee,
  };
}

export function formatGuaranteeReturnBlockers(cov: PatientGuaranteeCoverage): string {
  const reasons: string[] = [];
  if (cov.unpaidTreatmentDebt > 0) {
    reasons.push(`بدهی درمان ${formatToman(cov.unpaidTreatmentDebt)}`);
  }
  if (cov.openInstallmentTotal > 0) {
    reasons.push(`اقساط باز ${formatToman(cov.openInstallmentTotal)}`);
  }
  if (cov.pendingSpendableChecksTotal > 0) {
    reasons.push(`چک در جریان ${formatToman(cov.pendingSpendableChecksTotal)}`);
  }
  if (cov.bouncedTotal > 0) {
    reasons.push(`چک برگشتی ${formatToman(cov.bouncedTotal)}`);
  }
  return reasons.length > 0 ? reasons.join(' · ') : 'بدهی تسویه‌نشده';
}

export function validateNewCommitmentAgainstGuarantee(params: {
  coverage: PatientGuaranteeCoverage;
  addedDebtOrInstallment: number;
  requireGuarantee?: boolean;
}): { ok: true } | { ok: false; error: string } {
  const { coverage, addedDebtOrInstallment, requireGuarantee = false } = params;
  const added = Math.max(0, Math.round(addedDebtOrInstallment));
  if (added <= 0) return { ok: true };

  const projectedOpenInstallment = coverage.openInstallmentTotal + added;
  const projectedTotal = Math.max(
    coverage.unpaidTreatmentDebt + added,
    projectedOpenInstallment
  );

  if (coverage.heldGuaranteeTotal <= 0) {
    if (!requireGuarantee) return { ok: true };
    const needed = requiredGuaranteeForAmount(projectedTotal);
    return {
      ok: false,
      error: `چک ضمانت برای بیمار ثبت نشده است. حداقل چک ضمانت الزامی (۱۲۰٪ مبلغ کار): ${formatToman(needed)}.`,
    };
  }

  if (projectedTotal > coverage.maxCoveredPrincipal) {
    const neededTotal = requiredGuaranteeForAmount(projectedTotal);
    const shortfall = Math.max(0, neededTotal - coverage.heldGuaranteeTotal);
    return {
      ok: false,
      error: `خطای سقف چک ضمانت: مبلغ (${formatToman(projectedTotal)}) از سقف مجاز چک ضمانت (${formatToman(coverage.maxCoveredPrincipal)} — معادل ۱۲۰٪ برای ${formatToman(coverage.heldGuaranteeTotal)}) بیشتر است. کسری چک ضمانت: ${formatToman(shortfall)}.`,
    };
  }

  return { ok: true };
}
