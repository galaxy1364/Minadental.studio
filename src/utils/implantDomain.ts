import type { FinancialItem, ImplantStage, ImplantSurgeryItem, ImplantCase, Treatment } from '../types/clinic';
import {
  getAllImplantAdjunctPresets,
  type ImplantAdjunctPriceOverrideMap,
} from '../data/implantCatalog';
import { normalizePersianTextPure } from '../domain/clinicRules';
import { distributeCombinedFeeAcrossItems } from './implantShareCalc';
import { securePrefixedId } from './secureId';

/**
 * Single Source of Truth — Implant Domain Engine
 * - Official 7-stage clinical state machine
 * - Unified mandatory validation (zero duplicated field lists)
 * - Canonical item builders with zero-drift fee distribution & owner fixture cost isolation
 * - Zero hardcoded prices, doctor names, or raw Date.now() IDs
 */

export const IMPLANT_STAGE_ORDER: readonly ImplantStage[] = [
  'planned',
  'surgery',
  'osseointegration',
  'healing',
  'impression',
  'lab',
  'delivered',
] as const;

export function getImplantStageIndex(stage: ImplantStage): number {
  const idx = IMPLANT_STAGE_ORDER.indexOf(stage);
  return idx >= 0 ? idx : 0;
}

export function isCrownPhaseStage(stage: ImplantStage): boolean {
  return stage === 'impression' || stage === 'lab' || stage === 'delivered';
}

export function requiresNonZeroCrownFee(stage: ImplantStage): boolean {
  return stage === 'lab' || stage === 'delivered';
}

export function resolveEffectiveSaveStage(params: {
  selectedStage: ImplantStage;
  isEditing: boolean;
  allowPartial: boolean;
}): ImplantStage {
  // Never silently rewind an existing case back to 'planned' on partial save
  if (params.allowPartial && !params.isEditing) {
    return 'planned';
  }
  return params.selectedStage;
}

export interface ImplantDraftValidationInput {
  hasPatient: boolean;
  toothPalmer: string;
  brand: string;
  doctorName: string;
  surgeryDateKey: string;
  stage: ImplantStage;
  packageBaseFee: number;
  fixtureOwnerCost: number;
  crownFee: number;
  warrantyStatus?: ImplantCase['warrantyStatus'];
}

export interface ImplantDraftValidationResult {
  valid: boolean;
  missingLabels: string[];
  summaryMessage: string;
}

/**
 * Canonical mandatory validation for Implant registration & editing.
 * Reused across ImplantOrderFormSheet, LabAndImplantModule, and PatientDetailSheet.
 */
export function validateImplantDraft(
  input: ImplantDraftValidationInput
): ImplantDraftValidationResult {
  const isWarrantyReimplant = input.warrantyStatus === 'reimplanted_warranty';
  const missingLabels: string[] = [];

  if (!input.hasPatient) missingLabels.push('بیمار');
  if (!input.toothPalmer.trim()) missingLabels.push('پایه کاشت');
  if (!input.brand.trim()) missingLabels.push('برند');
  if (!input.doctorName.trim()) missingLabels.push('پزشک');
  if (!input.surgeryDateKey.trim()) missingLabels.push('تاریخ جراحی');

  if (!isWarrantyReimplant) {
    if (Math.round(Number(input.packageBaseFee || 0)) <= 0) {
      missingLabels.push('قیمت پکیج');
    }
    if (Math.round(Number(input.fixtureOwnerCost || 0)) <= 0) {
      missingLabels.push('هزینه فیکسچر مطب');
    }
  }

  if (requiresNonZeroCrownFee(input.stage) && Math.round(Number(input.crownFee || 0)) <= 0) {
    missingLabels.push('قیمت روکش');
  }

  return {
    valid: missingLabels.length === 0,
    missingLabels,
    summaryMessage:
      missingLabels.length > 0 ? `الزامی: ${missingLabels.join(' · ')}` : '',
  };
}

export function validateCrownStageTransition(params: {
  targetStage: ImplantStage;
  crownTotalFee: number;
}): { valid: boolean; message: string } {
  if (
    requiresNonZeroCrownFee(params.targetStage) &&
    Math.round(Number(params.crownTotalFee || 0)) <= 0
  ) {
    return {
      valid: false,
      message: 'برای انتقال به لابراتوار یا تحویل روکش، قیمت روکش باید بیشتر از ۰ تومان باشد.',
    };
  }
  return { valid: true, message: '' };
}

export function getDefaultExtractionFeeFromCatalog(
  overrides?: ImplantAdjunctPriceOverrideMap
): number {
  const preset = getAllImplantAdjunctPresets(overrides).find(
    (p) => p.category === 'immediate_extraction'
  );
  return Math.max(0, Math.round(preset?.defaultPatientFee ?? 0));
}

export function getDefaultCrownLabCostFromCatalog(
  overrides?: ImplantAdjunctPriceOverrideMap
): number {
  const preset = getAllImplantAdjunctPresets(overrides).find(
    (p) => p.category === 'prosthetic_stage'
  );
  return Math.max(0, Math.round(preset?.defaultLabCost ?? 0));
}

export interface FixtureUnitSpec {
  id?: string;
  toothPalmer: string;
  brand: string;
}

/**
 * Builds consolidated 0-to-100 fixture rows (fixture + healing + abutment).
 * Strictly isolates materialOwnerCost onto index 0 only so clinic cost is never double-counted.
 */
export function buildConsolidatedFixtureRows(params: {
  units: FixtureUnitSpec[];
  combinedPackageFee: number;
  combinedFixtureOwnerCost: number;
  doctorName: string;
  surgeryDateKey: string;
  formatToothLabel?: (toothPalmer: string) => string;
}): ImplantSurgeryItem[] {
  const ownerCost = Math.max(0, Math.round(params.combinedFixtureOwnerCost));
  const labelTooth = params.formatToothLabel ?? ((raw: string) => raw.trim());
  const rawRows: ImplantSurgeryItem[] = params.units.map((spec, idx) => ({
    id:
      idx === 0
        ? securePrefixedId('fix')
        : spec.id
        ? `srg-${spec.id}`
        : securePrefixedId('srg'),
    category: 'fixture_surgery',
    title: `پکیج کامل دندان ${labelTooth(spec.toothPalmer)} (${spec.brand}) — فیکسچر + هیلینگ + اباتمنت`,
    doctorName: params.doctorName,
    patientFee: 0,
    originalFee: 0,
    discountAmount: 0,
    materialOwnerCost: idx === 0 ? ownerCost : 0,
    labCost: 0,
    dateKey: params.surgeryDateKey,
    stageTag: 'surgery',
    done: true,
  }));

  return distributeCombinedFeeAcrossItems(
    rawRows,
    (it) => it.category === 'fixture_surgery',
    Math.max(0, Math.round(params.combinedPackageFee))
  );
}

export function buildHealingPackageRow(params: {
  unitCount: number;
  doctorName: string;
  healingDateKey: string;
}): ImplantSurgeryItem {
  return {
    id: securePrefixedId('heal'),
    category: 'healing_stage',
    title: 'مرحله دوم و بستن هیلینگ (شامل پکیج پایه)',
    brandOrSpec: 'شامل پکیج ۰ تا ۱۰۰ ایمپلنت',
    quantity: Math.max(1, params.unitCount),
    unit: 'واحد',
    patientFee: 0,
    originalFee: 0,
    discountAmount: 0,
    includedInPackage: true,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: params.doctorName,
    dateKey: params.healingDateKey,
    stageTag: 'healing',
    done: false,
  };
}

export function buildImmediateExtractionRow(params: {
  originalFee: number;
  discountAmount: number;
  doctorName: string;
  surgeryDateKey: string;
}): ImplantSurgeryItem {
  const safeOrig = Math.max(0, Math.round(params.originalFee));
  const safeDisc = Math.min(Math.max(0, Math.round(params.discountAmount)), safeOrig);
  const netFee = Math.max(0, safeOrig - safeDisc);
  return {
    id: securePrefixedId('ext'),
    category: 'immediate_extraction',
    title: 'کشیدن همزمان دندان',
    brandOrSpec: 'قابل تخفیف یا رایگان',
    quantity: 1,
    unit: 'دندان',
    patientFee: netFee,
    originalFee: safeOrig,
    discountAmount: safeDisc,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: params.doctorName,
    dateKey: params.surgeryDateKey,
    stageTag: 'surgery',
    done: true,
  };
}

export function buildSeparateCrownRow(params: {
  unitCount: number;
  crownFee: number;
  crownLabCost: number;
  doctorName: string;
  dateKey: string;
  materialLabel?: string;
  stage?: ImplantStage;
  done?: boolean;
}): ImplantSurgeryItem {
  const safeFee = Math.max(0, Math.round(params.crownFee));
  const safeLab = Math.max(0, Math.round(params.crownLabCost));
  return {
    id: securePrefixedId('crn'),
    category: 'prosthetic_stage',
    title: 'روکش ایمپلنت (قیمت جداگانه)',
    brandOrSpec: params.materialLabel || 'لحاظ در مرحله روکش',
    quantity: Math.max(1, params.unitCount),
    unit: 'واحد',
    patientFee: safeFee,
    originalFee: safeFee,
    discountAmount: 0,
    materialOwnerCost: 0,
    labCost: safeLab,
    doctorName: params.doctorName,
    dateKey: params.dateKey,
    stageTag: 'impression',
    stage: params.stage,
    done: Boolean(params.done),
  };
}

export function sanitizeAdjunctSurgeryItems(
  items: ImplantSurgeryItem[]
): ImplantSurgeryItem[] {
  return items
    .filter((it) => it.category !== 'immediate_extraction')
    .map((it) => ({
      ...it,
      patientFee: Math.max(0, Math.round(Number(it.patientFee || 0))),
      originalFee: Math.max(0, Math.round(Number(it.patientFee || 0))),
      discountAmount: 0,
      materialOwnerCost: 0,
    }));
}

/**
 * Normalizes a Palmer tooth key for reliable cross-record comparison
 * (converts Persian/Arabic digits to ASCII and strips spaces/ZWNJ/control chars).
 */
export function normalizeToothPalmerKey(raw?: string): string {
  return normalizePersianTextPure(raw).replace(/\s+/g, '');
}

/**
 * Returns all normalized Palmer tooth keys covered by an implant case
 * (primary tooth + any extraUnits in a multi-unit surgical case).
 */
export function getImplantToothKeys(
  im: Pick<ImplantCase, 'toothPalmer' | 'extraUnits'>
): Set<string> {
  const keys = new Set<string>();
  const primary = normalizeToothPalmerKey(im.toothPalmer);
  if (primary) keys.add(primary);
  for (const unit of im.extraUnits || []) {
    const k = normalizeToothPalmerKey(unit.toothPalmer);
    if (k) keys.add(k);
  }
  return keys;
}

export function isImplantTreatmentRecord(
  t: Pick<Treatment, 'title' | 'serviceId'>
): boolean {
  const normTitle = normalizePersianTextPure(t.title);
  return normTitle.includes('ایمپلنت') || String(t.serviceId || '').toLowerCase().includes('imp');
}

/**
 * Unambiguously matches a patient financial record (check/installment/guarantee_check)
 * to a specific ImplantCase, preventing cross-contamination across multiple implant cases
 * belonging to the same patient or different patients sharing a name.
 */
export function matchesFinancialToImplantCase(
  fin: Pick<FinancialItem, 'patientId' | 'patientName' | 'toothPalmer' | 'title'>,
  im: Pick<ImplantCase, 'patientId' | 'patientName' | 'toothPalmer' | 'extraUnits'>,
  samePatientImplantCount: number
): boolean {
  if (fin.patientId) {
    if (!im.patientId || fin.patientId !== im.patientId) return false;
  } else {
    const finName = normalizePersianTextPure(fin.patientName);
    const impName = normalizePersianTextPure(im.patientName);
    if (!finName || !impName || finName !== impName) return false;
  }

  const finTooth = normalizeToothPalmerKey(fin.toothPalmer);
  if (finTooth) {
    return getImplantToothKeys(im).has(finTooth);
  }

  // No tooth tag on financial item: only attach when the patient has a single unambiguous implant case
  // and the title explicitly references an implant.
  return (
    samePatientImplantCount === 1 &&
    normalizePersianTextPure(fin.title).includes('ایمپلنت')
  );
}

/**
 * 1-to-1 matching between active (non-planned) implant treatments and ImplantCases.
 * Prevents:
 * - A `planned` treatment proposal from silently dropping an active surgical implant charge.
 * - Multiple distinct implants on the same tooth (e.g. re-implant) from both vanishing.
 * - Whitespace/digit formatting differences in Palmer keys from causing double-counts.
 */
export function partitionStandaloneImplants(
  implants: ImplantCase[],
  treatments: Treatment[]
): {
  matchedImplantByTreatmentId: Map<string, ImplantCase>;
  standaloneImplants: ImplantCase[];
} {
  const activeImplTreatments = treatments.filter(
    (t) => t.status !== 'planned' && isImplantTreatmentRecord(t)
  );
  const usedTreatmentIds = new Set<string>();
  const matchedImplantByTreatmentId = new Map<string, ImplantCase>();
  const standaloneImplants: ImplantCase[] = [];

  for (const im of implants) {
    const imKeys = getImplantToothKeys(im);
    const matchedTrt = activeImplTreatments.find((t) => {
      if (usedTreatmentIds.has(t.id)) return false;
      const trtTooth = normalizeToothPalmerKey(t.toothPalmer);
      return Boolean(trtTooth) && imKeys.has(trtTooth);
    });
    if (matchedTrt) {
      usedTreatmentIds.add(matchedTrt.id);
      matchedImplantByTreatmentId.set(matchedTrt.id, im);
    } else {
      standaloneImplants.push(im);
    }
  }

  return { matchedImplantByTreatmentId, standaloneImplants };
}
