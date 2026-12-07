import {
  ToothEndoRecord,
  ToothSurfaceCondition,
  ToothSurfaceKey,
  Treatment,
  TreatmentConsumableUsage,
} from '../types/clinic';

const TRT_META_MARKER = '\n[MINADENTAL_TRT_META]:';

interface TreatmentPackedMeta {
  diagnosis?: string;
  treatmentPlan?: string;
  planScenario?: Treatment['planScenario'];
  insuranceShare?: number;
  insuranceClaimStatus?: Treatment['insuranceClaimStatus'];
  insurancePaidAmount?: number;
  insuranceDeduction?: number;
  insuranceBatchCode?: string;
  insuranceSettledDateKey?: string;
  materialCost?: number;
  otherCost?: number;
  consumedInventory?: TreatmentConsumableUsage[];
  surfaceConditions?: Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>;
  endoSnapshot?: ToothEndoRecord;
}

export function stripTreatmentMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(TRT_META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}

export function packTreatmentNotesForSql(t: Partial<Treatment>): string {
  const cleanNotes = stripTreatmentMetaFromNotes(String(t.notes ?? ''));
  const meta: TreatmentPackedMeta = {};
  if (t.diagnosis) meta.diagnosis = t.diagnosis;
  if (t.treatmentPlan) meta.treatmentPlan = t.treatmentPlan;
  if (t.planScenario) meta.planScenario = t.planScenario;
  if (typeof t.insuranceShare === 'number' && t.insuranceShare > 0) {
    meta.insuranceShare = t.insuranceShare;
  }
  if (t.insuranceClaimStatus && t.insuranceClaimStatus !== 'none') {
    meta.insuranceClaimStatus = t.insuranceClaimStatus;
  }
  if (typeof t.insurancePaidAmount === 'number' && t.insurancePaidAmount > 0) {
    meta.insurancePaidAmount = t.insurancePaidAmount;
  }
  if (typeof t.insuranceDeduction === 'number' && t.insuranceDeduction > 0) {
    meta.insuranceDeduction = t.insuranceDeduction;
  }
  if (t.insuranceBatchCode) meta.insuranceBatchCode = t.insuranceBatchCode;
  if (t.insuranceSettledDateKey) meta.insuranceSettledDateKey = t.insuranceSettledDateKey;
  if (typeof t.materialCost === 'number' && t.materialCost > 0) meta.materialCost = t.materialCost;
  if (typeof t.otherCost === 'number' && t.otherCost > 0) meta.otherCost = t.otherCost;
  if (Array.isArray(t.consumedInventory) && t.consumedInventory.length > 0) {
    meta.consumedInventory = t.consumedInventory;
  }
  if (t.surfaceConditions && Object.keys(t.surfaceConditions).length > 0) {
    meta.surfaceConditions = t.surfaceConditions;
  }
  if (t.endoSnapshot && Array.isArray(t.endoSnapshot.canals) && t.endoSnapshot.canals.length > 0) {
    meta.endoSnapshot = t.endoSnapshot;
  }

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${TRT_META_MARKER}${JSON.stringify(meta)}`;
}

export function unpackTreatmentItem<T extends Partial<Treatment> & { notes?: string }>(row: T): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(TRT_META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: TreatmentPackedMeta = {};
  try {
    parsed = JSON.parse(rawNotes.slice(idx + TRT_META_MARKER.length)) as TreatmentPackedMeta;
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    diagnosis: row.diagnosis ?? parsed.diagnosis,
    treatmentPlan: row.treatmentPlan ?? parsed.treatmentPlan,
    planScenario: row.planScenario ?? parsed.planScenario,
    insuranceShare: row.insuranceShare ?? parsed.insuranceShare,
    insuranceClaimStatus: row.insuranceClaimStatus ?? parsed.insuranceClaimStatus,
    insurancePaidAmount: row.insurancePaidAmount ?? parsed.insurancePaidAmount,
    insuranceDeduction: row.insuranceDeduction ?? parsed.insuranceDeduction,
    insuranceBatchCode: row.insuranceBatchCode ?? parsed.insuranceBatchCode,
    insuranceSettledDateKey: row.insuranceSettledDateKey ?? parsed.insuranceSettledDateKey,
    materialCost: row.materialCost ?? parsed.materialCost,
    otherCost: row.otherCost ?? parsed.otherCost,
    consumedInventory: row.consumedInventory ?? parsed.consumedInventory,
    surfaceConditions: row.surfaceConditions ?? parsed.surfaceConditions,
    endoSnapshot: row.endoSnapshot ?? parsed.endoSnapshot,
    notes: cleanNotes,
  };
}
