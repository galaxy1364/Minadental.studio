import {
  ImplantCase,
  ImplantSessionPayment,
  ImplantStage,
  ImplantStageHistoryEntry,
  ImplantSurgeryItem,
} from '../types/clinic';

const META_MARKER = '\n[MINADENTAL_IMPLANT_META]:';

interface ImplantPackedMeta {
  implantSize?: string;
  totalCost?: number;
  paidAmount?: number;
  fixtureCost?: number;
  labCost?: number;
  labName?: string;
  osseoMonths?: number;
  protocolId?: string;
  abutmentType?: string;
  crownMaterial?: string;
  crownShade?: string;
  stageDoctors?: Partial<Record<ImplantStage, string>>;
  surgeryItems?: ImplantSurgeryItem[];
  sessionPayments?: ImplantSessionPayment[];
  stageHistory?: ImplantStageHistoryEntry[];
}

export function stripImplantMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}

export function packImplantNotesForSql(imp: Partial<ImplantCase>): string {
  const cleanNotes = stripImplantMetaFromNotes(String(imp.notes ?? ''));
  const meta: ImplantPackedMeta = {};

  if (imp.implantSize) meta.implantSize = imp.implantSize;
  if (typeof imp.totalCost === 'number') meta.totalCost = imp.totalCost;
  if (typeof imp.paidAmount === 'number') meta.paidAmount = imp.paidAmount;
  if (typeof imp.fixtureCost === 'number') meta.fixtureCost = imp.fixtureCost;
  if (typeof imp.labCost === 'number') meta.labCost = imp.labCost;
  if (imp.labName) meta.labName = imp.labName;
  if (typeof imp.osseoMonths === 'number') meta.osseoMonths = imp.osseoMonths;
  if (imp.protocolId) meta.protocolId = imp.protocolId;
  if (imp.abutmentType) meta.abutmentType = imp.abutmentType;
  if (imp.crownMaterial) meta.crownMaterial = imp.crownMaterial;
  if (imp.crownShade) meta.crownShade = imp.crownShade;
  if (imp.stageDoctors && Object.keys(imp.stageDoctors).length > 0) {
    meta.stageDoctors = imp.stageDoctors;
  }
  if (Array.isArray(imp.surgeryItems) && imp.surgeryItems.length > 0) {
    meta.surgeryItems = imp.surgeryItems;
  }
  if (Array.isArray(imp.sessionPayments) && imp.sessionPayments.length > 0) {
    meta.sessionPayments = imp.sessionPayments;
  }
  if (Array.isArray(imp.stageHistory) && imp.stageHistory.length > 0) {
    meta.stageHistory = imp.stageHistory.slice(-25);
  }

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${META_MARKER}${JSON.stringify(meta)}`;
}

export function unpackImplantCaseItem<T extends Partial<ImplantCase> & { notes?: string }>(
  row: T
): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: ImplantPackedMeta = {};
  try {
    parsed = JSON.parse(rawNotes.slice(idx + META_MARKER.length)) as ImplantPackedMeta;
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    implantSize: row.implantSize ?? parsed.implantSize,
    totalCost: row.totalCost ?? parsed.totalCost,
    paidAmount: row.paidAmount ?? parsed.paidAmount,
    fixtureCost: row.fixtureCost ?? parsed.fixtureCost,
    labCost: row.labCost ?? parsed.labCost,
    labName: row.labName ?? parsed.labName,
    osseoMonths: row.osseoMonths ?? parsed.osseoMonths,
    protocolId: row.protocolId ?? parsed.protocolId,
    abutmentType: row.abutmentType ?? parsed.abutmentType,
    crownMaterial: row.crownMaterial ?? parsed.crownMaterial,
    crownShade: row.crownShade ?? parsed.crownShade,
    stageDoctors: row.stageDoctors ?? parsed.stageDoctors,
    surgeryItems: row.surgeryItems ?? parsed.surgeryItems,
    sessionPayments: row.sessionPayments ?? parsed.sessionPayments,
    stageHistory: row.stageHistory ?? parsed.stageHistory,
    notes: cleanNotes,
  };
}
