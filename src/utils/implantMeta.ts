import {
  ImplantCase,
  ImplantExtraUnit,
  ImplantPreOpChecklist,
  ImplantSessionPayment,
  ImplantStage,
  ImplantStageHistoryEntry,
  ImplantSurgeryItem,
  InventoryItem,
  InventoryLotBatch,
} from '../types/clinic';

const META_MARKER = '\n[MINADENTAL_IMPLANT_META]:';
const INV_META_MARKER = '\n[MINADENTAL_INV_META]:';

interface ImplantPackedMeta {
  implantSize?: string;
  fixtureBarcode?: string;
  fixtureRefCode?: string;
  fixtureLotNumber?: string;
  barcodeCheckedOut?: boolean;
  barcodeCheckedOutAt?: string;
  barcodeCheckedOutBy?: string;
  linkedInventoryId?: string;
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
  boneDensity?: ImplantCase['boneDensity'];
  insertionTorqueNcm?: number;
  isqValue?: number;
  loadingProtocol?: ImplantCase['loadingProtocol'];
  sutureRemovalDateKey?: string;
  sutureRemoved?: boolean;
  healingCuffSpec?: string;
  impressionTechnique?: ImplantCase['impressionTechnique'];
  crownRetentionType?: ImplantCase['crownRetentionType'];
  linkedLabOrderId?: string;
  bridgeSpanTeeth?: string;
  extraUnits?: ImplantExtraUnit[];
  warrantyStatus?: ImplantCase['warrantyStatus'];
  failureReason?: string;
  replacedFixtureBarcode?: string;
  replacedFixtureLot?: string;
  reimplantDateKey?: string;
  preOpChecklist?: ImplantPreOpChecklist;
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
  if (imp.fixtureBarcode) meta.fixtureBarcode = imp.fixtureBarcode;
  if (imp.fixtureRefCode) meta.fixtureRefCode = imp.fixtureRefCode;
  if (imp.fixtureLotNumber) meta.fixtureLotNumber = imp.fixtureLotNumber;
  if (typeof imp.barcodeCheckedOut === 'boolean') meta.barcodeCheckedOut = imp.barcodeCheckedOut;
  if (imp.barcodeCheckedOutAt) meta.barcodeCheckedOutAt = imp.barcodeCheckedOutAt;
  if (imp.barcodeCheckedOutBy) meta.barcodeCheckedOutBy = imp.barcodeCheckedOutBy;
  if (imp.linkedInventoryId) meta.linkedInventoryId = imp.linkedInventoryId;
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
  if (imp.boneDensity) meta.boneDensity = imp.boneDensity;
  if (typeof imp.insertionTorqueNcm === 'number') meta.insertionTorqueNcm = imp.insertionTorqueNcm;
  if (typeof imp.isqValue === 'number') meta.isqValue = imp.isqValue;
  if (imp.loadingProtocol) meta.loadingProtocol = imp.loadingProtocol;
  if (imp.sutureRemovalDateKey) meta.sutureRemovalDateKey = imp.sutureRemovalDateKey;
  if (typeof imp.sutureRemoved === 'boolean') meta.sutureRemoved = imp.sutureRemoved;
  if (imp.healingCuffSpec) meta.healingCuffSpec = imp.healingCuffSpec;
  if (imp.impressionTechnique) meta.impressionTechnique = imp.impressionTechnique;
  if (imp.crownRetentionType) meta.crownRetentionType = imp.crownRetentionType;
  if (imp.linkedLabOrderId) meta.linkedLabOrderId = imp.linkedLabOrderId;
  if (imp.bridgeSpanTeeth) meta.bridgeSpanTeeth = imp.bridgeSpanTeeth;
  if (Array.isArray(imp.extraUnits) && imp.extraUnits.length > 0) {
    meta.extraUnits = imp.extraUnits;
  }
  if (imp.warrantyStatus) meta.warrantyStatus = imp.warrantyStatus;
  if (imp.failureReason) meta.failureReason = imp.failureReason;
  if (imp.replacedFixtureBarcode) meta.replacedFixtureBarcode = imp.replacedFixtureBarcode;
  if (imp.replacedFixtureLot) meta.replacedFixtureLot = imp.replacedFixtureLot;
  if (imp.reimplantDateKey) meta.reimplantDateKey = imp.reimplantDateKey;
  if (imp.preOpChecklist) meta.preOpChecklist = imp.preOpChecklist;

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
    fixtureBarcode: row.fixtureBarcode ?? parsed.fixtureBarcode,
    fixtureRefCode: row.fixtureRefCode ?? parsed.fixtureRefCode,
    fixtureLotNumber: row.fixtureLotNumber ?? parsed.fixtureLotNumber,
    barcodeCheckedOut: row.barcodeCheckedOut ?? parsed.barcodeCheckedOut,
    barcodeCheckedOutAt: row.barcodeCheckedOutAt ?? parsed.barcodeCheckedOutAt,
    barcodeCheckedOutBy: row.barcodeCheckedOutBy ?? parsed.barcodeCheckedOutBy,
    linkedInventoryId: row.linkedInventoryId ?? parsed.linkedInventoryId,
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
    boneDensity: row.boneDensity ?? parsed.boneDensity,
    insertionTorqueNcm: row.insertionTorqueNcm ?? parsed.insertionTorqueNcm,
    isqValue: row.isqValue ?? parsed.isqValue,
    loadingProtocol: row.loadingProtocol ?? parsed.loadingProtocol,
    sutureRemovalDateKey: row.sutureRemovalDateKey ?? parsed.sutureRemovalDateKey,
    sutureRemoved: row.sutureRemoved ?? parsed.sutureRemoved,
    healingCuffSpec: row.healingCuffSpec ?? parsed.healingCuffSpec,
    impressionTechnique: row.impressionTechnique ?? parsed.impressionTechnique,
    crownRetentionType: row.crownRetentionType ?? parsed.crownRetentionType,
    linkedLabOrderId: row.linkedLabOrderId ?? parsed.linkedLabOrderId,
    bridgeSpanTeeth: row.bridgeSpanTeeth ?? parsed.bridgeSpanTeeth,
    extraUnits: row.extraUnits ?? parsed.extraUnits,
    warrantyStatus: row.warrantyStatus ?? parsed.warrantyStatus,
    failureReason: row.failureReason ?? parsed.failureReason,
    replacedFixtureBarcode: row.replacedFixtureBarcode ?? parsed.replacedFixtureBarcode,
    replacedFixtureLot: row.replacedFixtureLot ?? parsed.replacedFixtureLot,
    reimplantDateKey: row.reimplantDateKey ?? parsed.reimplantDateKey,
    preOpChecklist: row.preOpChecklist ?? parsed.preOpChecklist,
    notes: cleanNotes,
  };
}

interface InventoryPackedMeta {
  barcode?: string;
  refCode?: string;
  lotNumber?: string;
  brand?: string;
  sizeSpec?: string;
  packSize?: number;
  baseUnitName?: string;
  unitCost?: number;
  lots?: InventoryLotBatch[];
  unitStock?: Record<string, number>;
}

export function stripInventoryMetaFromSupplier(rawSupplier: string): string {
  const idx = rawSupplier.indexOf(INV_META_MARKER);
  if (idx === -1) return rawSupplier;
  return rawSupplier.slice(0, idx).trimEnd();
}

export function packInventorySupplierForSql(inv: Partial<InventoryItem>): string {
  const cleanSupplier = stripInventoryMetaFromSupplier(String(inv.supplier ?? ''));
  const meta: InventoryPackedMeta = {};
  if (inv.barcode) meta.barcode = inv.barcode;
  if (inv.refCode) meta.refCode = inv.refCode;
  if (inv.lotNumber) meta.lotNumber = inv.lotNumber;
  if (inv.brand) meta.brand = inv.brand;
  if (inv.sizeSpec) meta.sizeSpec = inv.sizeSpec;
  if (typeof inv.packSize === 'number' && inv.packSize > 1) meta.packSize = inv.packSize;
  if (inv.baseUnitName) meta.baseUnitName = inv.baseUnitName;
  if (typeof inv.unitCost === 'number' && inv.unitCost > 0) meta.unitCost = inv.unitCost;
  if (Array.isArray(inv.lots) && inv.lots.length > 0) meta.lots = inv.lots;
  if (inv.unitStock && Object.keys(inv.unitStock).length > 0) meta.unitStock = inv.unitStock;
  if (Object.keys(meta).length === 0) return cleanSupplier;
  return `${cleanSupplier}${INV_META_MARKER}${JSON.stringify(meta)}`;
}

export function unpackInventoryItem<T extends Partial<InventoryItem> & { supplier?: string }>(
  row: T
): T {
  const rawSupplier = String(row.supplier ?? '');
  const idx = rawSupplier.indexOf(INV_META_MARKER);
  if (idx === -1) return row;

  const cleanSupplier = rawSupplier.slice(0, idx).trimEnd();
  let parsed: InventoryPackedMeta = {};
  try {
    parsed = JSON.parse(rawSupplier.slice(idx + INV_META_MARKER.length)) as InventoryPackedMeta;
  } catch {
    return { ...row, supplier: cleanSupplier };
  }

  return {
    ...row,
    barcode: row.barcode ?? parsed.barcode,
    refCode: row.refCode ?? parsed.refCode,
    lotNumber: row.lotNumber ?? parsed.lotNumber,
    brand: row.brand ?? parsed.brand,
    sizeSpec: row.sizeSpec ?? parsed.sizeSpec,
    packSize: row.packSize ?? parsed.packSize,
    baseUnitName: row.baseUnitName ?? parsed.baseUnitName,
    unitCost: row.unitCost ?? parsed.unitCost,
    lots: row.lots ?? parsed.lots,
    unitStock: row.unitStock ?? parsed.unitStock,
    supplier: cleanSupplier,
  };
}
