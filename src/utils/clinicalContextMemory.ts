import {
  FIXED_WORK_OPTIONS,
  LabPipelineId,
  LabWorkOption,
  MOBILE_WORK_OPTIONS,
} from '../data/labCatalog';
import { normalizePersianSearch } from './persianNlp';

export interface ActiveClinicalContext {
  patientId: string;
  patientName: string;
  patientPhone?: string;
  toothPalmer?: string;
  doctorId?: string;
  doctorName?: string;
  treatmentId?: string;
  treatmentTitle?: string;
  procedureShort?: string;
  requiresLab?: boolean;
  labWorkType?: string;
  labType?: 'fixed' | 'mobile';
  labCost?: number;
  labOrderId?: string;
  treatmentFee?: number;
  paidAmount?: number;
  remainingAmount?: number;
  diagnosis?: string;
  status?: 'planned' | 'in_progress' | 'completed';
  dateKey?: string;
  updatedAtIso: string;
}

export interface DetectedLabRequirement {
  requiresLab: boolean;
  reason: string;
  labType: 'fixed' | 'mobile';
  workType: string;
  defaultMaterial: string;
  defaultLabCost: number;
  defaultPatientCharge: number;
  defaultDays: number;
  pipelineId: LabPipelineId;
  needsGumShade: boolean;
}

export interface NextClinicalSuggestion {
  primaryLabel: string;
  presetShortLabel: string;
  options: Array<{ label: string; presetShortLabel: string }>;
  reasonText: string;
}

const CTX_STORAGE_KEY = 'minadental_active_clinical_ctx_v1';

interface ClinicalContextStore {
  latestPatientId: string;
  byPatientId: Record<string, ActiveClinicalContext>;
}

const ALL_WORK_OPTIONS: LabWorkOption[] = [...FIXED_WORK_OPTIONS, ...MOBILE_WORK_OPTIONS];

function findWorkOptionById(id: string): LabWorkOption {
  return ALL_WORK_OPTIONS.find((w) => w.id === id) || FIXED_WORK_OPTIONS[0];
}

function buildLabResult(opt: LabWorkOption, reason: string): DetectedLabRequirement {
  return {
    requiresLab: true,
    reason,
    labType: opt.category,
    workType: opt.label,
    defaultMaterial: opt.defaultMaterial,
    defaultLabCost: opt.defaultUnitCost,
    defaultPatientCharge: opt.defaultPatientUnitCharge,
    defaultDays: opt.defaultDays,
    pipelineId: opt.pipelineId,
    needsGumShade: Boolean(opt.needsGumShade),
  };
}

/**
 * Determines deterministically whether a clinical treatment requires a lab order
 * (e.g., Post & Core, Crown, Bridge, Laminate, Flipper, Denture, Night Guard)
 * vs purely chairside treatment (Root Canal / Endo, Composite Filling, Scaling, Extraction).
 */
export function detectTreatmentLabRequirement(
  title: string,
  explicitLabCost = 0
): DetectedLabRequirement {
  const n = normalizePersianSearch(title);
  const safeCost = Number.isFinite(explicitLabCost) ? Math.max(0, explicitLabCost) : 0;

  if (n.includes('پست') || n.includes('post')) {
    return buildLabResult(findWorkOptionById('fx_post_core'), 'درمان پست و کور نیازمند ساخت در لابراتوار است');
  }
  if (n.includes('اباتمنت') || n.includes('abutment')) {
    return buildLabResult(findWorkOptionById('fx_custom_abutment'), 'ساخت اباتمنت اختصاصی نیازمند ارسال به لابراتوار است');
  }
  if ((n.includes('روکش') || n.includes('پروتز')) && n.includes('ایمپلنت')) {
    const id = n.includes('پیچ') || n.includes('screw') ? 'fx_imp_screw' : 'fx_imp_cement';
    return buildLabResult(findWorkOptionById(id), 'پروتز نهایی ایمپلنت نیازمند سفارش لابراتوار است');
  }
  if (n.includes('اوردنچر') || n.includes('overdenture')) {
    return buildLabResult(findWorkOptionById('mb_overdenture'), 'ساخت اوردنچر نیازمند سفارش لابراتوار است');
  }
  if (n.includes('بریج') || n.includes('bridge')) {
    return buildLabResult(
      findWorkOptionById(n.includes('ماریلند') ? 'fx_maryland' : 'fx_bridge'),
      'بریج ثابت نیازمند ساخت فریم و سرامیک در لابراتوار است'
    );
  }
  if (n.includes('لمینت') || n.includes('ونیر') || n.includes('laminate') || n.includes('veneer')) {
    return buildLabResult(findWorkOptionById('fx_laminate'), 'لمینت سرامیکی نیازمند ساخت لابراتواری است');
  }
  if (n.includes('اینله') || n.includes('آنله') || n.includes('اورله') || n.includes('inlay') || n.includes('onlay')) {
    return buildLabResult(findWorkOptionById('fx_inlay'), 'اینله/آنله سرامیکی در لابراتوار ساخته می‌شود');
  }
  if (n.includes('روکش موقت') && !n.includes('تراش')) {
    return buildLabResult(findWorkOptionById('fx_temp_pmma'), 'روکش موقت آزمایشگاهی نیاز به سفارش لابراتوار دارد');
  }
  if (
    n.includes('روکش') ||
    n.includes('زیرکونیا') ||
    n.includes('ایمکس') ||
    n.includes('emax') ||
    n.includes('pfm') ||
    n.includes('crown') ||
    n.includes('امتحان فریم') ||
    n.includes('بیسکویت') ||
    n.includes('بیسکوئیت')
  ) {
    return buildLabResult(findWorkOptionById('fx_crown'), 'روکش ثابت نیازمند ثبت و پیگیری در لابراتوار است');
  }
  if (n.includes('فلیپر') || n.includes('flipper')) {
    return buildLabResult(findWorkOptionById('mb_partial_acrylic'), 'فلیپر پروتز متحرک لابراتواری است');
  }
  if (n.includes('کروم') || n.includes('کبالت') || n.includes('اسکلت فلزی')) {
    return buildLabResult(findWorkOptionById('mb_rpd_cc'), 'پارسیل کروم‌کبالت نیازمند طراحی فریم لابراتوار است');
  }
  if (n.includes('فلکسیبل') || n.includes('ژله')) {
    return buildLabResult(findWorkOptionById('mb_flexible'), 'پارسیل ژله‌ای نیازمند ساخت لابراتواری است');
  }
  if (n.includes('دست دندان') || n.includes('دنچر') || n.includes('پروتز کامل')) {
    const id = n.includes('بالا و پایین')
      ? 'mb_full_both'
      : n.includes('پایین')
      ? 'mb_full_lower'
      : n.includes('بالا')
      ? 'mb_full_upper'
      : 'mb_full_both';
    return buildLabResult(findWorkOptionById(id), 'پروتز متحرک کامل نیازمند مراحل لابراتواری است');
  }
  if (n.includes('نایت گارد') || n.includes('night guard')) {
    return buildLabResult(findWorkOptionById('mb_nightguard'), 'نایت‌گارد در لابراتوار ساخته می‌شود');
  }
  if (n.includes('اسپلینت') || n.includes('splint')) {
    return buildLabResult(findWorkOptionById('mb_splint'), 'اسپلینت اکلوزالی نیاز به لابراتوار دارد');
  }
  if (n.includes('ریتینر') || n.includes('retainer')) {
    return buildLabResult(findWorkOptionById('mb_retainer'), 'ریتینر در لابراتوار ساخته می‌شود');
  }
  if (n.includes('فضانگهدار') || n.includes('space maintainer')) {
    return buildLabResult(findWorkOptionById('mb_space_maintainer'), 'پلاک فضانگهدار در لابراتوار ساخته می‌شود');
  }
  if (n.includes('وکس اپ') || n.includes('ماک اپ') || n.includes('wax')) {
    return buildLabResult(findWorkOptionById('fx_waxup'), 'وکس‌آپ تشخیصی در لابراتوار انجام می‌شود');
  }
  if (n.includes('پروتز') || n.includes('قالب گیری نهایی') || n.includes('قالبگیری نهایی')) {
    return buildLabResult(findWorkOptionById('fx_crown'), 'کار پروتزی نیازمند ثبت سفارش لابراتوار است');
  }

  if (safeCost > 0) {
    return buildLabResult(findWorkOptionById('fx_crown'), 'به‌دلیل ثبت هزینه لابراتوار، نیاز به پیگیری لابراتوار دارد');
  }

  return {
    requiresLab: false,
    reason: 'درمان داخل مطب (بدون نیاز به لابراتوار)',
    labType: 'fixed',
    workType: 'روکش تکی',
    defaultMaterial: 'زیرکونیا مولتی‌لیر',
    defaultLabCost: 0,
    defaultPatientCharge: 0,
    defaultDays: 5,
    pipelineId: 'fixed_standard',
    needsGumShade: false,
  };
}

/**
 * Infers the clinically standard next treatment step on the same tooth.
 * Example: After Root Canal (عصب‌کشی) -> Post & Core (پست و کور) / Crown (روکش Z) / Composite.
 * After Post & Core -> Crown (روکش Z).
 */
export function suggestNextClinicalProcedure(lastTitle: string): NextClinicalSuggestion | null {
  const n = normalizePersianSearch(lastTitle);
  if (!n) return null;

  if (n.includes('عصب') || n.includes('اندو') || n.includes('ریشه') || n.includes('کانال') || n.includes('rct')) {
    return {
      primaryLabel: 'پست و کور',
      presetShortLabel: 'پست و کور',
      options: [
        { label: 'پست و کور (ادامه اندو)', presetShortLabel: 'پست و کور' },
        { label: 'روکش زیرکونیا', presetShortLabel: 'روکش Z' },
        { label: 'ترمیم کامپوزیت', presetShortLabel: 'کامپوزیت' },
      ],
      reasonText: 'پس از عصب‌کشی، گام معمول بازسازی با «پست و کور» یا «روکش» است.',
    };
  }

  if (n.includes('پست')) {
    return {
      primaryLabel: 'روکش زیرکونیا',
      presetShortLabel: 'روکش Z',
      options: [
        { label: 'روکش زیرکونیا', presetShortLabel: 'روکش Z' },
        { label: 'روکش PFM', presetShortLabel: 'روکش P' },
        { label: 'روکش ایمکس', presetShortLabel: 'ایمکس' },
      ],
      reasonText: 'پس از تحویل یا سمان پست و کور، مرحله بعدی ساخت روکش نهایی است.',
    };
  }

  if (n.includes('تراش') || n.includes('قالب')) {
    return {
      primaryLabel: 'امتحان فریم',
      presetShortLabel: 'امتحان فریم',
      options: [
        { label: 'امتحان فریم', presetShortLabel: 'امتحان فریم' },
        { label: 'سمان روکش', presetShortLabel: 'سمان روکش' },
      ],
      reasonText: 'پس از تراش و قالب‌گیری، نوبت بعدی امتحان فریم یا سمان روکش است.',
    };
  }

  if (n.includes('امتحان فریم') || n.includes('بیسکو')) {
    return {
      primaryLabel: 'سمان روکش',
      presetShortLabel: 'سمان روکش',
      options: [{ label: 'سمان روکش', presetShortLabel: 'سمان روکش' }],
      reasonText: 'مرحله بعدی پس از پرو فریم، تحویل و سمان دائم روکش است.',
    };
  }

  return null;
}

function readContextStore(): ClinicalContextStore {
  if (typeof window === 'undefined') return { latestPatientId: '', byPatientId: {} };
  try {
    const raw = window.localStorage.getItem(CTX_STORAGE_KEY);
    if (!raw) return { latestPatientId: '', byPatientId: {} };
    const parsed = JSON.parse(raw) as ClinicalContextStore;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.byPatientId !== 'object') {
      return { latestPatientId: '', byPatientId: {} };
    }
    return parsed;
  } catch {
    return { latestPatientId: '', byPatientId: {} };
  }
}

export function saveActiveClinicalContext(
  partial: Omit<ActiveClinicalContext, 'updatedAtIso'>
): ActiveClinicalContext {
  const store = readContextStore();
  const prev = partial.patientId ? store.byPatientId[partial.patientId] : undefined;
  const merged: ActiveClinicalContext = {
    ...(prev || {}),
    ...partial,
    patientId: partial.patientId || prev?.patientId || '',
    patientName: partial.patientName || prev?.patientName || '',
    toothPalmer: partial.toothPalmer || prev?.toothPalmer,
    doctorId: partial.doctorId || prev?.doctorId,
    doctorName: partial.doctorName || prev?.doctorName,
    updatedAtIso: new Date().toISOString(),
  };
  if (merged.patientId) {
    store.latestPatientId = merged.patientId;
    store.byPatientId[merged.patientId] = merged;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CTX_STORAGE_KEY, JSON.stringify(store));
      } catch {
        // Ignore storage errors
      }
    }
  }
  return merged;
}

export function getActiveClinicalContextForPatient(
  patientId?: string,
  patientName?: string
): ActiveClinicalContext | null {
  const store = readContextStore();
  if (patientId && store.byPatientId[patientId]) {
    return store.byPatientId[patientId];
  }
  if (patientName) {
    const clean = patientName.trim();
    const match = Object.values(store.byPatientId).find(
      (c) => c.patientName.trim() === clean
    );
    if (match) return match;
  }
  return null;
}

export function getLatestActiveClinicalContext(): ActiveClinicalContext | null {
  const store = readContextStore();
  if (store.latestPatientId && store.byPatientId[store.latestPatientId]) {
    return store.byPatientId[store.latestPatientId];
  }
  const all = Object.values(store.byPatientId).sort((a, b) =>
    b.updatedAtIso.localeCompare(a.updatedAtIso)
  );
  return all[0] || null;
}
