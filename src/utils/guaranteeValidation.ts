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
  const normName = patientName.trim();
  const matchPatient = (pid?: string, pname?: string) =>
    (Boolean(patientId) && pid === patientId) ||
    (Boolean(normName) && typeof pname === 'string' && pname.trim() === normName);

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
        !linkedImplantFinIds.has(f.id)
    )
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const paidFromClearedChecks = pFinancials
    .filter((f) => f.kind === 'check' && f.status === 'paid' && !linkedImplantFinIds.has(f.id))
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
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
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
