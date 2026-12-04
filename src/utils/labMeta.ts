import { LabOrder, LabStageHistoryEntry } from '../types/clinic';

const META_MARKER = '\n[MINADENTAL_LAB_META]:';

interface LabPackedMeta {
  material?: string;
  shadeSystem?: string;
  translucency?: string;
  gumShade?: string;
  unitCount?: number;
  pipelineId?: string;
  subStepIndex?: number;
  trackingCode?: string;
  patientCharge?: number;
  patientPaidAmount?: number;
  paymentStatus?: 'unpaid' | 'paid';
  paidDateKey?: string;
  linkedFinancialId?: string;
  linkedTreatmentId?: string;
  remakeCount?: number;
  remakeReason?: string;
  courierName?: string;
  courierPhone?: string;
  courierSmsSentAt?: string;
  courierSmsCount?: number;
  stageHistory?: LabStageHistoryEntry[];
}

export function stripLabMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}

export function packLabNotesForSql(l: Partial<LabOrder>): string {
  const cleanNotes = stripLabMetaFromNotes(String(l.notes ?? ''));
  const meta: LabPackedMeta = {};

  if (l.material) meta.material = l.material;
  if (l.shadeSystem) meta.shadeSystem = l.shadeSystem;
  if (l.translucency) meta.translucency = l.translucency;
  if (l.gumShade) meta.gumShade = l.gumShade;
  if (typeof l.unitCount === 'number' && l.unitCount > 1) meta.unitCount = l.unitCount;
  if (l.pipelineId) meta.pipelineId = l.pipelineId;
  if (typeof l.subStepIndex === 'number') meta.subStepIndex = l.subStepIndex;
  if (l.trackingCode) meta.trackingCode = l.trackingCode;
  if (typeof l.patientCharge === 'number' && l.patientCharge > 0) {
    meta.patientCharge = l.patientCharge;
  }
  if (typeof l.patientPaidAmount === 'number' && l.patientPaidAmount > 0) {
    meta.patientPaidAmount = l.patientPaidAmount;
  }
  if (l.paymentStatus) meta.paymentStatus = l.paymentStatus;
  if (l.paidDateKey) meta.paidDateKey = l.paidDateKey;
  if (l.linkedFinancialId) meta.linkedFinancialId = l.linkedFinancialId;
  if (l.linkedTreatmentId) meta.linkedTreatmentId = l.linkedTreatmentId;
  if (typeof l.remakeCount === 'number' && l.remakeCount > 0) meta.remakeCount = l.remakeCount;
  if (l.remakeReason) meta.remakeReason = l.remakeReason;
  if (l.courierName) meta.courierName = l.courierName;
  if (l.courierPhone) meta.courierPhone = l.courierPhone;
  if (l.courierSmsSentAt) meta.courierSmsSentAt = l.courierSmsSentAt;
  if (typeof l.courierSmsCount === 'number' && l.courierSmsCount > 0) {
    meta.courierSmsCount = l.courierSmsCount;
  }
  if (Array.isArray(l.stageHistory) && l.stageHistory.length > 0) {
    meta.stageHistory = l.stageHistory.slice(-20);
  }

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${META_MARKER}${JSON.stringify(meta)}`;
}

export function unpackLabOrderItem<T extends Partial<LabOrder> & { notes?: string }>(row: T): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: LabPackedMeta = {};
  try {
    parsed = JSON.parse(rawNotes.slice(idx + META_MARKER.length)) as LabPackedMeta;
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    material: row.material ?? parsed.material,
    shadeSystem: row.shadeSystem ?? parsed.shadeSystem,
    translucency: row.translucency ?? parsed.translucency,
    gumShade: row.gumShade ?? parsed.gumShade,
    unitCount: row.unitCount ?? parsed.unitCount,
    pipelineId: row.pipelineId ?? parsed.pipelineId,
    subStepIndex: row.subStepIndex ?? parsed.subStepIndex,
    trackingCode: row.trackingCode ?? parsed.trackingCode,
    patientCharge: row.patientCharge ?? parsed.patientCharge,
    patientPaidAmount: row.patientPaidAmount ?? parsed.patientPaidAmount,
    paymentStatus: row.paymentStatus ?? parsed.paymentStatus,
    paidDateKey: row.paidDateKey ?? parsed.paidDateKey,
    linkedFinancialId: row.linkedFinancialId ?? parsed.linkedFinancialId,
    linkedTreatmentId: row.linkedTreatmentId ?? parsed.linkedTreatmentId,
    remakeCount: row.remakeCount ?? parsed.remakeCount,
    remakeReason: row.remakeReason ?? parsed.remakeReason,
    courierName: row.courierName ?? parsed.courierName,
    courierPhone: row.courierPhone ?? parsed.courierPhone,
    courierSmsSentAt: row.courierSmsSentAt ?? parsed.courierSmsSentAt,
    courierSmsCount: row.courierSmsCount ?? parsed.courierSmsCount,
    stageHistory: row.stageHistory ?? parsed.stageHistory,
    notes: cleanNotes,
  };
}
