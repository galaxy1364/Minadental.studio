import { Treatment } from '../types/clinic';

const TRT_META_MARKER = '\n[MINADENTAL_TRT_META]:';

interface TreatmentPackedMeta {
  diagnosis?: string;
  treatmentPlan?: string;
  planScenario?: Treatment['planScenario'];
  insuranceShare?: number;
  insuranceClaimStatus?: Treatment['insuranceClaimStatus'];
  materialCost?: number;
  otherCost?: number;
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
  if (typeof t.materialCost === 'number' && t.materialCost > 0) meta.materialCost = t.materialCost;
  if (typeof t.otherCost === 'number' && t.otherCost > 0) meta.otherCost = t.otherCost;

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
    materialCost: row.materialCost ?? parsed.materialCost,
    otherCost: row.otherCost ?? parsed.otherCost,
    notes: cleanNotes,
  };
}
