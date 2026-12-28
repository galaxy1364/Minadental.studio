import {
  ImplantCase,
  ImplantCollaboratorMode,
  ImplantCollaboratorRole,
  ImplantStage,
  ImplantSurgeryItem,
  LabOrder,
  ShareModel,
  StaffMember,
  Treatment,
} from '../types/clinic';
import { normalizePersianTextPure } from '../domain/clinicRules';

function nonNegFinite(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export interface ImplantItemDoctorAllocationShare {
  id: string;
  doctorName: string;
  role: ImplantCollaboratorRole;
  roleLabel: string;
  mode: ImplantCollaboratorMode;
  isLead: boolean;
  requestedShare: number;
  doctorShare: number;
  projectedDoctorShareWhenDone: number;
  wasClamped: boolean;
  formulaLabel: string;
}

export interface ImplantItemShareRow {
  item: ImplantSurgeryItem;
  itemId: string;
  title: string;
  category: ImplantSurgeryItem['category'];
  stageTag: ImplantStage;
  doctorName: string;
  dateKey: string;
  /** آیا این جراحی/مرحله عملاً انجام شده است؟ (فقط کارهای انجام‌شده در سهم قطعی پزشک محاسبه می‌شوند) */
  done: boolean;
  isPerformed: boolean;
  /** آیا چند پزشک به‌صورت همزمان روی این مرحله مشارکت دارند؟ */
  isMultiDoctor: boolean;
  /** سهم تفکیک‌شده هر پزشک مشارکت‌کننده روی این مرحله */
  doctorShares: ImplantItemDoctorAllocationShare[];
  /** مجموع سهم درخواستی پزشکان پیش از سقف‌گذاری روی netAfterLab */
  totalRequestedDoctorsShare: number;
  /** میزان سرریز سهم درخواستی نسبت به خالص مرحله (در صورت وجود) */
  allocationOverflowAmount: number;
  /** مبلغ تعرفه بیمار برای این جراحی/مرحله */
  patientFee: number;
  /** هزینه خرید فیکسچر که ۱۰۰٪ با مطب/مالک (مهدی امیری) است و فقط روی ردیف کاشت فیکسچر لحاظ می‌شود */
  ownerFixtureOrMaterialCost: number;
  fixtureOwnerCost: number;
  /** هزینه لابراتوار این مرحله (کسر از کارکرد مرحله پروتز قبل از تقسیم سهم) */
  labCost: number;
  /** خالص مرحله پس از کسر لابراتوار (پایه محاسبه سهم پزشک) */
  netAfterLab: number;
  /** سهم قطعی پزشک(ها) از کار انجام‌شده (اگر هنوز انجام نشده باشد ۰ است؛ مستقل از بدهی/چک/اقساط بیمار) */
  doctorShare: number;
  /** سهم برآوردی پزشک(ها) پس از انجام این مرحله (برای نمایش مراحل آتی) */
  projectedDoctorShareWhenDone: number;
  /** سهم ناخالص مالک پیش از کسر فیکسچر */
  ownerShareBeforeFixture: number;
  /** سهم خالص مطب/مالک (مهدی امیری) از کار انجام‌شده پس از کسر هزینه فیکسچر */
  ownerNetShareAfterFixture: number;
  ownerNetShare: number;
  /** باقی‌مانده تخصیص‌نیافته مطب پس از کسر سهم همه پزشکان و هزینه فیکسچر (برای جلوگیری از دوباره‌شماری مالک) */
  clinicUnallocatedRemainderAfterFixture: number;
  formulaLabel: string;
}

export interface ImplantDoctorBreakdown {
  doctorName: string;
  itemsCount: number;
  performedItemsCount: number;
  pendingItemsCount: number;
  performedCount: number;
  pendingCount: number;
  /** کل کارکرد انجام‌شده این پزشک (مبنای قطعی سهم پزشک — مستقل از بدهی/چک/اقساط بیمار) */
  grossPatientFee: number;
  grossRevenue: number;
  /** مبلغ مراحل آتی این پزشک که هنوز انجام نشده‌اند */
  pendingPlannedRevenue: number;
  labCostAssigned: number;
  labDeduction: number;
  /** سهم قطعی پزشک فقط از روی کارهای انجام‌شده */
  doctorShareTotal: number;
  doctorShare: number;
  /** سهم آتی در صورت تکمیل مراحل باقی‌مانده */
  projectedPendingShare: number;
  ownerFixtureCostBorne: number;
  ownerNetFromThisDoctorStages: number;
  stagesSummary: string[];
  items: ImplantItemShareRow[];
}

export interface ImplantCaseEconomics {
  caseId: string;
  patientName: string;
  toothPalmer: string;
  brand: string;
  /** جمع کل تعرفه پرونده ایمپلنت بیمار (انجام‌شده + مراحل آتی) */
  totalPatientFee: number;
  /** جمع کارکرد مراحل انجام‌شده تا این لحظه (مبنای محاسبه سهم پزشکان) */
  performedPatientFee: number;
  /** جمع مراحل آتی که هنوز انجام نشده‌اند */
  pendingPlannedPatientFee: number;
  performedItemsCount: number;
  pendingItemsCount: number;
  /** مجموع دریافتی‌های ثبت‌شده مطب از بیمار (مجزا از سهم پزشک — مطب طرف حساب بیمار است) */
  totalPaidByPatient: number;
  /** مانده بدهی بیمار به مطب (ربطی به سهم کار انجام‌شده پزشک ندارد) */
  remainingPatientBalance: number;
  /** هزینه خرید فیکسچر بر عهده مطب/مالک (مهدی امیری) */
  totalOwnerFixtureCost: number;
  totalFixtureOwnerCost: number;
  /** هزینه لابراتوار روکش ایمپلنت */
  totalLabCost: number;
  /** مجموع سهم قطعی پزشک(ها) فقط از مراحل انجام‌شده */
  totalDoctorsShare: number;
  /** سهم خالص مطب/مالک (مهدی امیری) از مراحل انجام‌شده پس از کسر هزینه فیکسچر و سهم پزشکان و لابراتوار */
  totalOwnerNetShare: number;
  itemRows: ImplantItemShareRow[];
  byDoctor: ImplantDoctorBreakdown[];
  perDoctor: Record<string, ImplantDoctorBreakdown>;
}

const STAGE_ORDER: Record<ImplantStage, number> = {
  planned: 0,
  surgery: 1,
  osseointegration: 2,
  healing: 3,
  impression: 4,
  lab: 5,
  delivered: 6,
};

export function isImplantItemPerformed(item: ImplantSurgeryItem, caseStage: ImplantStage): boolean {
  if (typeof item.done === 'boolean') {
    return item.done;
  }
  const itemStage = item.stageTag || item.stage || 'surgery';
  return STAGE_ORDER[caseStage] >= STAGE_ORDER[itemStage];
}

/**
 * اگر پرونده ایمپلنت قدیمی لیست `surgeryItems` نداشته باشد،
 * یک لیست استاندارد شامل جراحی فیکسچر، هیلینگ و مرحله پروتز/روکش از روی فیلدهای پرونده می‌سازد.
 */
export function ensureImplantSurgeryItems(im: ImplantCase): ImplantSurgeryItem[] {
  if (Array.isArray(im.surgeryItems) && im.surgeryItems.length > 0) {
    return im.surgeryItems.map((it) => {
      const resolvedStage = it.stageTag || it.stage || 'surgery';
      const isFixtureRow = it.category === 'fixture_surgery';
      return {
        ...it,
        stageTag: resolvedStage,
        stage: resolvedStage,
        // طبق دستور صریح مالک: فقط هزینه فیکسچر با مطب است؛ سایر ردیف‌ها هزینه فیکسچر ندارند
        materialOwnerCost: isFixtureRow ? nonNegFinite(it.materialOwnerCost) : 0,
        brandOrDetail: it.brandOrDetail ?? it.brandOrSpec,
        brandOrSpec: it.brandOrSpec ?? it.brandOrDetail,
        quantity: it.quantity ?? 1,
        unit: it.unit ?? 'واحد',
        done: isImplantItemPerformed(it, im.stage),
      };
    });
  }

  const total = Math.max(0, im.totalCost ?? 22000000);
  const fixtureCost = Math.max(0, im.fixtureCost ?? 4800000);
  const labCost = Math.max(0, im.labCost ?? 2400000);
  const surgeryDoctor = im.stageDoctors?.surgery || im.doctorName || 'دکتر مهدی امیری';
  const prosthoDoctor =
    im.stageDoctors?.impression ||
    im.stageDoctors?.lab ||
    im.stageDoctors?.delivered ||
    im.doctorName ||
    'دکتر مهدی امیری';
  const healingDoctor = im.stageDoctors?.healing || prosthoDoctor;

  const crownFee = Math.max(0, Math.round(total * 0.35));
  const packageFee = Math.max(0, total - crownFee);

  return [
    {
      id: `${im.id}-auto-srg`,
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `پکیج کامل ایمپلنت (${im.brand || 'ایمپلنت'}) — فیکسچر + هیلینگ + اباتمنت`,
      brandOrSpec: im.implantSize || 'استاندارد',
      brandOrDetail: im.implantSize || 'استاندارد',
      quantity: 1,
      unit: 'واحد',
      patientFee: packageFee,
      originalFee: packageFee,
      discountAmount: 0,
      materialOwnerCost: fixtureCost,
      labCost: 0,
      doctorName: surgeryDoctor,
      dateKey: im.surgeryDateKey,
      stageTag: 'surgery',
      stage: 'surgery',
      done: im.stage !== 'planned',
    },
    {
      id: `${im.id}-auto-hlg`,
      presetId: 'healing_stage2',
      category: 'healing_stage',
      title: 'مرحله دوم و بستن هیلینگ (شامل پکیج پایه)',
      brandOrSpec: 'شامل پکیج ۰ تا ۱۰۰ ایمپلنت',
      brandOrDetail: 'شامل پکیج ۰ تا ۱۰۰ ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: 0,
      originalFee: 0,
      discountAmount: 0,
      includedInPackage: true,
      materialOwnerCost: 0,
      labCost: 0,
      doctorName: healingDoctor,
      dateKey: im.healingDateKey || im.surgeryDateKey,
      stageTag: 'healing',
      stage: 'healing',
      done:
        im.stage === 'healing' ||
        im.stage === 'impression' ||
        im.stage === 'lab' ||
        im.stage === 'delivered',
    },
    {
      id: `${im.id}-auto-crn`,
      presetId: 'crown_screw_zirconia',
      category: 'prosthetic_stage',
      title: 'روکش ایمپلنت (قیمت جداگانه)',
      brandOrSpec: im.crownMaterial || 'روکش زیرکونیا ایمپلنت',
      brandOrDetail: im.crownMaterial || 'روکش زیرکونیا ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: crownFee,
      originalFee: crownFee,
      discountAmount: 0,
      materialOwnerCost: 0,
      labCost,
      doctorName: prosthoDoctor,
      dateKey: im.impressionDateKey || im.deliveryDateKey || im.surgeryDateKey,
      stageTag: 'impression',
      stage: 'impression',
      done: im.stage === 'impression' || im.stage === 'lab' || im.stage === 'delivered',
    },
  ];
}

export function isImplantCrownItem(item: ImplantSurgeryItem): boolean {
  return item.category === 'prosthetic_stage' || item.category === 'prosthetic_crown';
}

export interface ImplantPricingBreakdown {
  /** پکیج کامل ایمپلنت (فیکسچر + هیلینگ + اباتمنت) */
  packageBaseFee: number;
  fixtureItemsCount: number;
  /** کشیدن همزمان */
  hasExtraction: boolean;
  extractionOriginalFee: number;
  extractionDiscountAmount: number;
  extractionNetFee: number;
  /** جراحی‌های تکمیلی (پودر استخوان، ممبران، سینوس‌لیفت، ریج اسپلیت...) */
  adjunctsFee: number;
  adjunctsCount: number;
  /** روکش ایمپلنت (قیمت جداگانه در مرحله روکش) */
  crownFee: number;
  crownLabCost: number;
  crownItemsCount: number;
  crownDone: boolean;
  /** جمع کل بدون روکش (پکیج ایمپلنت + کشیدن خالص + جراحی تکمیلی) */
  totalWithoutCrown: number;
  /** جمع کل با روکش (شامل روکش جداگانه) */
  totalWithCrown: number;
  /** مجموع تخفیف‌های ثبت‌شده */
  totalDiscount: number;
  /** هزینه فیکسچر مالک (فقط روی ردیف fixture_surgery) */
  totalFixtureOwnerCost: number;
  /** مجموع هزینه لابراتوار */
  totalLabCost: number;
}

export function computeImplantPricingBreakdown(
  items: ImplantSurgeryItem[]
): ImplantPricingBreakdown {
  const safe = Array.isArray(items) ? items : [];
  let packageBaseFee = 0;
  let fixtureItemsCount = 0;
  let hasExtraction = false;
  let extractionOriginalFee = 0;
  let extractionDiscountAmount = 0;
  let extractionNetFee = 0;
  let adjunctsFee = 0;
  let adjunctsCount = 0;
  let crownFee = 0;
  let crownLabCost = 0;
  let crownItemsCount = 0;
  let crownDoneCount = 0;
  let totalDiscount = 0;
  let totalFixtureOwnerCost = 0;
  let totalLabCost = 0;

  for (const it of safe) {
    const netFee = Math.max(0, Math.round(Number(it.patientFee || 0)));
    const disc = Math.max(0, Math.round(Number(it.discountAmount || 0)));
    const orig =
      typeof it.originalFee === 'number' && Number.isFinite(it.originalFee)
        ? Math.max(0, Math.round(it.originalFee))
        : netFee + disc;
    const lab = Math.max(0, Math.round(Number(it.labCost || 0)));

    totalDiscount += disc;
    totalLabCost += lab;

    if (it.category === 'fixture_surgery') {
      packageBaseFee += netFee;
      fixtureItemsCount += Math.max(1, Number(it.quantity || 1));
      totalFixtureOwnerCost += Math.max(0, Math.round(Number(it.materialOwnerCost || 0)));
    } else if (it.category === 'healing_stage' || it.category === 'healing_uncover') {
      packageBaseFee += netFee;
    } else if (it.category === 'immediate_extraction') {
      hasExtraction = true;
      extractionOriginalFee += orig;
      extractionDiscountAmount += disc;
      extractionNetFee += netFee;
    } else if (isImplantCrownItem(it)) {
      crownFee += netFee;
      crownLabCost += lab;
      crownItemsCount += 1;
      if (it.done !== false) crownDoneCount += 1;
    } else {
      adjunctsFee += netFee;
      adjunctsCount += 1;
    }
  }

  const totalWithoutCrown = packageBaseFee + extractionNetFee + adjunctsFee;
  const totalWithCrown = totalWithoutCrown + crownFee;

  return {
    packageBaseFee,
    fixtureItemsCount,
    hasExtraction,
    extractionOriginalFee,
    extractionDiscountAmount,
    extractionNetFee,
    adjunctsFee,
    adjunctsCount,
    crownFee,
    crownLabCost,
    crownItemsCount,
    crownDone: crownItemsCount > 0 && crownDoneCount === crownItemsCount,
    totalWithoutCrown,
    totalWithCrown,
    totalDiscount,
    totalFixtureOwnerCost,
    totalLabCost,
  };
}

/**
 * توزیع دقیق یک قیمت جمعی دستی بین چند ردیف (مثلاً کاشت همزمان چند دندان در یک جلسه)
 * بدون ایجاد هیچ‌گونه خطای گردکردن (باقی‌مانده ریالی/تومانی روی ردیف اول اعمال می‌شود).
 */
export function distributeCombinedFeeAcrossItems(
  items: ImplantSurgeryItem[],
  predicate: (item: ImplantSurgeryItem) => boolean,
  targetTotal: number
): ImplantSurgeryItem[] {
  const safeTarget = Math.max(0, Math.round(Number(targetTotal || 0)));
  const matchedIndices = items
    .map((it, idx) => (predicate(it) ? idx : -1))
    .filter((idx) => idx >= 0);

  if (matchedIndices.length === 0) return items;

  if (matchedIndices.length === 1) {
    const idx = matchedIndices[0];
    return items.map((it, i) =>
      i === idx
        ? {
            ...it,
            patientFee: safeTarget,
            originalFee: safeTarget + Math.max(0, Math.round(Number(it.discountAmount || 0))),
          }
        : it
    );
  }

  const weights = matchedIndices.map((idx) => {
    const current = Math.max(0, Math.round(Number(items[idx].patientFee || 0)));
    return current > 0 ? current : Math.max(1, Number(items[idx].quantity || 1));
  });
  const sumWeights = weights.reduce((s, w) => s + w, 0);

  const allocations = new Map<number, number>();
  let allocatedSum = 0;
  matchedIndices.forEach((idx, pos) => {
    if (pos === 0) return;
    const share =
      sumWeights > 0
        ? Math.floor((safeTarget * weights[pos]) / sumWeights)
        : Math.floor(safeTarget / matchedIndices.length);
    allocations.set(idx, share);
    allocatedSum += share;
  });
  // Exact remainder on the first matched item so sum ALWAYS equals safeTarget
  allocations.set(matchedIndices[0], Math.max(0, safeTarget - allocatedSum));

  return items.map((it, idx) => {
    if (!allocations.has(idx)) return it;
    const nextFee = allocations.get(idx) ?? 0;
    return {
      ...it,
      patientFee: nextFee,
      originalFee: nextFee + Math.max(0, Math.round(Number(it.discountAmount || 0))),
    };
  });
}

const COLLAB_ROLE_LABELS: Record<ImplantCollaboratorRole, string> = {
  lead_surgeon: 'جراح اصلی',
  co_surgeon: 'جراح همکار',
  assistant: 'دستیار جراحی',
  prosthodontist: 'متخصص پروتز',
  other: 'پزشک همکار',
};

function findStaffForDoctor(docName: string, safeStaff: StaffMember[]): StaffMember | undefined {
  const normDoc = normalizePersianTextPure(docName);
  if (!normDoc) return undefined;
  return safeStaff.find((s) => {
    const normStaff = normalizePersianTextPure(s.name);
    return normStaff.length > 0 && (normStaff === normDoc || normDoc.includes(normStaff));
  });
}

function isOwnerStaffMember(member: StaffMember | undefined): boolean {
  if (!member) return false;
  if (member.shareModel === 'owner_full') return true;
  if (member.shareModel === 'net_half' || member.shareModel === 'percent' || member.shareModel === 'fixed') {
    return false;
  }
  return member.role === 'admin';
}

export function computeSingleImplantItemShare(
  item: ImplantSurgeryItem,
  staffList: StaffMember[]
): ImplantItemShareRow {
  const docName = (item.doctorName || 'دکتر مهدی امیری').trim();
  const safeStaff = Array.isArray(staffList) ? staffList : [];
  const staffMember = findStaffForDoctor(docName, safeStaff);

  const patientFee = nonNegFinite(item.patientFee);
  // طبق دستور صریح مالک: «فقط فیکسچر با من یعنی مطب است»
  const isFixtureRow = item.category === 'fixture_surgery';
  const ownerFixtureOrMaterialCost = isFixtureRow
    ? nonNegFinite(item.materialOwnerCost)
    : 0;
  const labCost = nonNegFinite(item.labCost);
  // هزینه فیکسچر با مطب (مهدی امیری) است و از پایه کارکرد پزشک کسر نمی‌شود؛
  // فقط هزینه لابراتوار (در مرحله پروتز/روکش) مثل قبل از کارکرد کسر می‌گردد.
  const netAfterLab = Math.max(0, patientFee - labCost);
  const isPerformed = item.done !== false;
  const resolvedStage = item.stageTag || item.stage || 'surgery';

  const normalizedItem: ImplantSurgeryItem = {
    ...item,
    doctorName: docName,
    materialOwnerCost: ownerFixtureOrMaterialCost,
    stageTag: resolvedStage,
    stage: resolvedStage,
    done: isPerformed,
    brandOrDetail: item.brandOrDetail ?? item.brandOrSpec,
    brandOrSpec: item.brandOrSpec ?? item.brandOrDetail,
  };

  const validAllocations = Array.isArray(item.doctorAllocations)
    ? item.doctorAllocations.filter((a) => a && String(a.doctorName || '').trim().length > 0)
    : [];

  if (validAllocations.length >= 2) {
    // ── مسیر چندپزشکی (مشارکت ۲+ پزشک روی همین جراحی/مرحله) ──
    const preEvaluated = validAllocations.map((alloc, idx) => {
      const aName = alloc.doctorName.trim();
      const member = findStaffForDoctor(aName, safeStaff);
      const isOwnerFormula = alloc.mode === 'formula' && isOwnerStaffMember(member);
      const roleLabel = COLLAB_ROLE_LABELS[alloc.role] || 'پزشک همکار';
      let requested = 0;
      let label = '';

      if (alloc.mode === 'fixed') {
        requested = Math.round(nonNegFinite(alloc.fixedAmount));
        label = `دستمزد ثابت توافقی (${roleLabel})`;
      } else if (alloc.mode === 'percent') {
        const pct = Math.min(100, nonNegFinite(alloc.percent));
        requested = Math.round((netAfterLab * pct) / 100);
        label = `${pct}٪ خالص مرحله (${roleLabel})`;
      } else if (!isOwnerFormula) {
        if (member?.shareModel === 'net_half') {
          requested = Math.round(netAfterLab / 2);
          label = `۵۰٪ خالص مرحله (${roleLabel})`;
        } else if (member?.shareModel === 'percent') {
          const pct = Math.min(100, nonNegFinite(member.sharePercent ?? 50));
          requested = Math.round((netAfterLab * pct) / 100);
          label = `${pct}٪ قراردادی (${roleLabel})`;
        } else if (member?.shareModel === 'fixed') {
          requested = Math.round(nonNegFinite(member.fixedSurgeryFee));
          label = `دستمزد ثابت قراردادی (${roleLabel})`;
        }
      }

      return {
        alloc,
        idx,
        aName,
        member,
        isOwnerFormula,
        roleLabel,
        requested,
        label,
      };
    });

    const nonOwnerFormulaSum = preEvaluated
      .filter((x) => !x.isOwnerFormula)
      .reduce((s, x) => s + x.requested, 0);
    const ownerFormulaEntries = preEvaluated.filter((x) => x.isOwnerFormula);

    if (ownerFormulaEntries.length > 0) {
      const residualForOwner = Math.max(
        0,
        netAfterLab - nonOwnerFormulaSum - ownerFixtureOrMaterialCost
      );
      let distributed = 0;
      ownerFormulaEntries.forEach((entry, pos) => {
        const part =
          pos === ownerFormulaEntries.length - 1
            ? Math.max(0, residualForOwner - distributed)
            : Math.floor(residualForOwner / ownerFormulaEntries.length);
        distributed += part;
        entry.requested = part;
        entry.label =
          ownerFixtureOrMaterialCost > 0
            ? `سهم مالک پس از همکار و فیکسچر (${entry.roleLabel})`
            : `سهم مالک پس از کسر همکار (${entry.roleLabel})`;
      });
    }

    const totalRequestedDoctorsShare = preEvaluated.reduce((s, x) => s + x.requested, 0);
    const allocationOverflowAmount = Math.max(0, totalRequestedDoctorsShare - netAfterLab);

    let remainingBudget = netAfterLab;
    const doctorShares: ImplantItemDoctorAllocationShare[] = preEvaluated.map((entry, idx) => {
      const projected = Math.min(remainingBudget, entry.requested);
      const wasClamped = projected < entry.requested;
      remainingBudget = Math.max(0, remainingBudget - projected);
      const isLead =
        entry.alloc.role === 'lead_surgeon' ||
        (idx === 0 && !preEvaluated.some((p) => p.alloc.role === 'lead_surgeon'));

      return {
        id: entry.alloc.id || `${item.id}-alloc-${idx}`,
        doctorName: entry.aName,
        role: entry.alloc.role,
        roleLabel: entry.roleLabel,
        mode: entry.alloc.mode,
        isLead,
        requestedShare: entry.requested,
        doctorShare: isPerformed ? projected : 0,
        projectedDoctorShareWhenDone: projected,
        wasClamped,
        formulaLabel: wasClamped ? `${entry.label} (سقف‌گذاری‌شده)` : entry.label,
      };
    });

    const projectedTotal = doctorShares.reduce((s, d) => s + d.projectedDoctorShareWhenDone, 0);
    const doctorShare = isPerformed ? projectedTotal : 0;
    const clinicUnallocatedRemainderAfterFixture = isPerformed
      ? Math.max(0, netAfterLab - doctorShare - ownerFixtureOrMaterialCost)
      : 0;
    const ownerShareBeforeFixture = isPerformed ? Math.max(0, netAfterLab - doctorShare) : 0;
    const ownerNetShareAfterFixture = clinicUnallocatedRemainderAfterFixture;
    const leadDocName =
      doctorShares.find((d) => d.isLead)?.doctorName || doctorShares[0]?.doctorName || docName;

    return {
      item: { ...normalizedItem, doctorName: leadDocName },
      itemId: item.id,
      title: item.title,
      category: item.category,
      stageTag: resolvedStage,
      doctorName: leadDocName,
      dateKey: item.dateKey,
      done: isPerformed,
      isPerformed,
      isMultiDoctor: true,
      doctorShares,
      totalRequestedDoctorsShare,
      allocationOverflowAmount,
      patientFee,
      ownerFixtureOrMaterialCost,
      fixtureOwnerCost: ownerFixtureOrMaterialCost,
      labCost,
      netAfterLab,
      doctorShare,
      projectedDoctorShareWhenDone: projectedTotal,
      ownerShareBeforeFixture,
      ownerNetShareAfterFixture,
      ownerNetShare: ownerNetShareAfterFixture,
      clinicUnallocatedRemainderAfterFixture,
      formulaLabel: `مشارکت ${doctorShares.length} پزشک`,
    };
  }

  // ── مسیر تک‌پزشکی استاندارد (سازگاری ۱۰۰٪ با پرونده‌های قبلی) ──
  let rawShareWhenDone = 0;
  let formulaLabel = '';

  if (typeof item.fixedDoctorFeeOverride === 'number' && Number.isFinite(item.fixedDoctorFeeOverride) && item.fixedDoctorFeeOverride > 0) {
    rawShareWhenDone = Math.min(netAfterLab, item.fixedDoctorFeeOverride);
    formulaLabel = 'دستمزد دستی توافقی مرحله';
  } else if (isOwnerStaffMember(staffMember)) {
    rawShareWhenDone = Math.max(0, netAfterLab - ownerFixtureOrMaterialCost);
    formulaLabel = isFixtureRow
      ? '۱۰۰٪ مالک (کسر هزینه فیکسچر از مطب)'
      : '۱۰۰٪ مالک کلینیک';
  } else if (staffMember?.shareModel === 'net_half') {
    rawShareWhenDone = Math.round(netAfterLab / 2);
    formulaLabel = isFixtureRow
      ? '۵۰٪ کارکرد کاشت (هزینه فیکسچر با مطب)'
      : labCost > 0
      ? '(تعرفه پروتز − هزینه لابراتوار) ÷ ۲'
      : '۵۰٪ کارکرد جراحی انجام‌شده';
  } else if (staffMember?.shareModel === 'percent') {
    const pct = Math.min(100, nonNegFinite(staffMember.sharePercent ?? 50));
    rawShareWhenDone = Math.round((netAfterLab * pct) / 100);
    formulaLabel = `${pct}٪ خالص کار انجام‌شده${isFixtureRow ? ' (فیکسچر با مطب)' : ''}`;
  } else if (staffMember?.shareModel === 'fixed') {
    rawShareWhenDone = Math.min(netAfterLab, nonNegFinite(staffMember.fixedSurgeryFee));
    formulaLabel = 'دستمزد ثابت جراحی پزشک';
  }

  const isOwnerDoctor = isOwnerStaffMember(staffMember);

  // مهم: کارکرد و سهم پزشک فقط از روی کار انجام‌شده (done === true) محاسبه می‌شود!
  const doctorShare = isPerformed ? rawShareWhenDone : 0;

  const ownerShareBeforeFixture = isPerformed
    ? isOwnerDoctor
      ? netAfterLab
      : Math.max(0, netAfterLab - doctorShare)
    : 0;

  const ownerNetShareAfterFixture = isPerformed
    ? isOwnerDoctor
      ? Math.max(0, netAfterLab - ownerFixtureOrMaterialCost)
      : Math.max(0, ownerShareBeforeFixture - ownerFixtureOrMaterialCost)
    : 0;

  const clinicUnallocatedRemainderAfterFixture = isPerformed
    ? Math.max(0, netAfterLab - doctorShare - ownerFixtureOrMaterialCost)
    : 0;

  const singleAllocMode: ImplantCollaboratorMode =
    typeof item.fixedDoctorFeeOverride === 'number' && item.fixedDoctorFeeOverride > 0
      ? 'fixed'
      : 'formula';

  const singleDoctorShares: ImplantItemDoctorAllocationShare[] = [
    {
      id: `${item.id}-lead`,
      doctorName: docName,
      role: 'lead_surgeon',
      roleLabel: COLLAB_ROLE_LABELS.lead_surgeon,
      mode: singleAllocMode,
      isLead: true,
      requestedShare: rawShareWhenDone,
      doctorShare,
      projectedDoctorShareWhenDone: rawShareWhenDone,
      wasClamped: false,
      formulaLabel,
    },
  ];

  return {
    item: normalizedItem,
    itemId: item.id,
    title: item.title,
    category: item.category,
    stageTag: resolvedStage,
    doctorName: docName,
    dateKey: item.dateKey,
    done: isPerformed,
    isPerformed,
    isMultiDoctor: false,
    doctorShares: singleDoctorShares,
    totalRequestedDoctorsShare: rawShareWhenDone,
    allocationOverflowAmount: 0,
    patientFee,
    ownerFixtureOrMaterialCost,
    fixtureOwnerCost: ownerFixtureOrMaterialCost,
    labCost,
    netAfterLab,
    doctorShare,
    projectedDoctorShareWhenDone: rawShareWhenDone,
    ownerShareBeforeFixture,
    ownerNetShareAfterFixture,
    ownerNetShare: ownerNetShareAfterFixture,
    clinicUnallocatedRemainderAfterFixture,
    formulaLabel,
  };
}

export function computeImplantCaseEconomics(
  im: ImplantCase,
  staffList: StaffMember[]
): ImplantCaseEconomics {
  const items = ensureImplantSurgeryItems(im);
  const itemRows = items.map((it) => computeSingleImplantItemShare(it, staffList));

  const sumItemsPatientFee = itemRows.reduce((s, r) => s + r.patientFee, 0);
  const totalPatientFee =
    Array.isArray(im.surgeryItems) && im.surgeryItems.length > 0
      ? sumItemsPatientFee
      : Math.max(sumItemsPatientFee, im.totalCost || 0);

  const performedPatientFee = itemRows
    .filter((r) => r.done)
    .reduce((s, r) => s + r.patientFee, 0);
  const pendingPlannedPatientFee = itemRows
    .filter((r) => !r.done)
    .reduce((s, r) => s + r.patientFee, 0);
  const performedItemsCount = itemRows.filter((r) => r.done).length;
  const pendingItemsCount = itemRows.filter((r) => !r.done).length;

  const sessionPaidSum = Array.isArray(im.sessionPayments)
    ? im.sessionPayments.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
    : 0;
  const totalPaidByPatient = Math.max(Number(im.paidAmount || 0), sessionPaidSum);
  const remainingPatientBalance = Math.max(0, totalPatientFee - totalPaidByPatient);

  const totalOwnerFixtureCost = itemRows.reduce((s, r) => s + r.ownerFixtureOrMaterialCost, 0);
  const totalLabCost = itemRows.reduce((s, r) => s + r.labCost, 0);

  const byDoctorMap = new Map<string, ImplantDoctorBreakdown>();
  itemRows.forEach((row) => {
    const shares = row.doctorShares.length > 0 ? row.doctorShares : [];
    shares.forEach((ds) => {
      const existing = byDoctorMap.get(ds.doctorName) || {
        doctorName: ds.doctorName,
        itemsCount: 0,
        performedItemsCount: 0,
        pendingItemsCount: 0,
        performedCount: 0,
        pendingCount: 0,
        grossPatientFee: 0,
        grossRevenue: 0,
        pendingPlannedRevenue: 0,
        labCostAssigned: 0,
        labDeduction: 0,
        doctorShareTotal: 0,
        doctorShare: 0,
        projectedPendingShare: 0,
        ownerFixtureCostBorne: 0,
        ownerNetFromThisDoctorStages: 0,
        stagesSummary: [],
        items: [],
      };
      existing.itemsCount += 1;
      if (row.done) {
        existing.performedItemsCount += 1;
        existing.performedCount += 1;
        if (ds.isLead) {
          existing.grossPatientFee += row.patientFee;
          existing.grossRevenue += row.patientFee;
          existing.labCostAssigned += row.labCost;
          existing.labDeduction += row.labCost;
          existing.ownerFixtureCostBorne += row.ownerFixtureOrMaterialCost;
          existing.ownerNetFromThisDoctorStages += row.ownerNetShareAfterFixture;
        }
        existing.doctorShareTotal += ds.doctorShare;
        existing.doctorShare += ds.doctorShare;
      } else {
        existing.pendingItemsCount += 1;
        existing.pendingCount += 1;
        if (ds.isLead) {
          existing.pendingPlannedRevenue += row.patientFee;
        }
        existing.projectedPendingShare += ds.projectedDoctorShareWhenDone;
      }
      existing.items.push(row);
      if (!existing.stagesSummary.includes(row.title)) {
        existing.stagesSummary.push(row.title);
      }
      byDoctorMap.set(ds.doctorName, existing);
    });
  });

  const totalDoctorsShare = itemRows.reduce((s, r) => s + r.doctorShare, 0);
  const totalOwnerNetShare = itemRows.reduce((s, r) => s + r.ownerNetShareAfterFixture, 0);

  const byDoctor = Array.from(byDoctorMap.values());
  const perDoctor: Record<string, ImplantDoctorBreakdown> = {};
  byDoctor.forEach((d) => {
    perDoctor[d.doctorName] = d;
  });

  return {
    caseId: im.id,
    patientName: im.patientName,
    toothPalmer: im.toothPalmer,
    brand: im.brand,
    totalPatientFee,
    performedPatientFee,
    pendingPlannedPatientFee,
    performedItemsCount,
    pendingItemsCount,
    totalPaidByPatient,
    remainingPatientBalance,
    totalOwnerFixtureCost,
    totalFixtureOwnerCost: totalOwnerFixtureCost,
    totalLabCost,
    totalDoctorsShare,
    totalOwnerNetShare,
    itemRows,
    byDoctor,
    perDoctor,
  };
}

export interface DoctorLabLedgerEntry {
  id: string;
  source: 'lab_order' | 'implant_lab' | 'treatment_lab';
  patientName: string;
  toothPalmer: string;
  labName: string;
  workType: string;
  dateKey: string;
  stageLabel: string;
  /** هزینه تسویه مطب با لابراتوار */
  labSettlementCost: number;
  /** تعرفه پروتز برای بیمار (کاملاً مجزا از هزینه لابراتوار) */
  patientProstheticCharge: number;
  paymentStatus: 'paid' | 'unpaid';
  /** میزان کسر این هزینه لابراتوار از سهم پزشک */
  doctorDeductionImpact: number;
  /** میزان کسر این هزینه لابراتوار از سهم مالک (مهدی امیری) */
  ownerDeductionImpact: number;
}

export interface DoctorImplantLabSummaryItem {
  caseId: string;
  patientName: string;
  title: string;
  toothPalmer: string;
  labName: string;
  dateKey: string;
  labCost: number;
  patientFee: number;
  done: boolean;
}

export interface DoctorLabLedgerSummary {
  doctorName: string;
  roleLabel: string;
  model: ShareModel;
  percent: number;
  shareModelLabel: string;
  ordersCount: number;
  /** جمع کل هزینه لابراتوار این پزشک (برای تسویه با لابراتوار) */
  totalLabSettlementCost: number;
  paidLabCost: number;
  paidToLab: number;
  unpaidLabCost: number;
  unpaidToLab: number;
  /** جمع کل تعرفه پروتز/روکش دریافتی از بیمار (مجزا از هزینه لابراتوار) */
  totalPatientProstheticCharge: number;
  /** تاثیر کل هزینه لابراتوار بر کاهش سهم این پزشک */
  totalDoctorDeductionImpact: number;
  doctorShareDeductionImpact: number;
  /** تاثیر کل هزینه لابراتوار این پزشک بر سهم مالک (مهدی امیری) */
  totalOwnerDeductionImpact: number;
  ownerShareDeductionImpact: number;
  orders: LabOrder[];
  implantLabItems: DoctorImplantLabSummaryItem[];
  entries: DoctorLabLedgerEntry[];
}

export function computePerDoctorLabLedger(
  labOrders: LabOrder[],
  implants: ImplantCase[],
  treatmentsOrStaff: Treatment[] | StaffMember[],
  optionalStaffList?: StaffMember[]
): DoctorLabLedgerSummary[] {
  const treatments: Treatment[] = Array.isArray(optionalStaffList)
    ? (treatmentsOrStaff as Treatment[])
    : [];
  const staffList: StaffMember[] = Array.isArray(optionalStaffList)
    ? optionalStaffList
    : (treatmentsOrStaff as StaffMember[]);

  const doctorCanonicalMap = new Map<string, string>();
  const registerDoctorName = (raw?: string) => {
    const trimmed = String(raw || '').trim();
    const norm = normalizePersianTextPure(trimmed);
    if (norm && !doctorCanonicalMap.has(norm)) {
      doctorCanonicalMap.set(norm, trimmed);
    }
  };
  staffList
    .filter((s) => s.role === 'admin' || s.role === 'doctor')
    .forEach((s) => registerDoctorName(s.name));
  labOrders.forEach((l) => registerDoctorName(l.doctorName));
  implants.forEach((im) => {
    const prosthoDoc =
      im.stageDoctors?.impression ||
      im.stageDoctors?.lab ||
      im.stageDoctors?.delivered ||
      im.doctorName;
    registerDoctorName(prosthoDoc);
    ensureImplantSurgeryItems(im).forEach((it) => registerDoctorName(it.doctorName));
  });

  const calcDeductionSplit = (rawLabCost: number, docName: string) => {
    const labCost = nonNegFinite(rawLabCost);
    const member = findStaffForDoctor(docName, staffList);
    if (isOwnerStaffMember(member)) {
      return {
        model: 'owner_full' as ShareModel,
        percent: 100,
        docImpact: labCost,
        ownerImpact: labCost,
        roleLabel: 'مدیر و جراح مالک',
        shareModelLabel: '۱۰۰٪ مالک (کسر کامل لابراتوار از مالک)',
      };
    }
    if (!member || member.shareModel === 'net_half') {
      const half = Math.round(labCost / 2);
      return {
        model: 'net_half' as ShareModel,
        percent: 50,
        docImpact: half,
        ownerImpact: labCost - half,
        roleLabel: 'پزشک مطب',
        shareModelLabel: 'نصف خالص (۵۰٪ هزینه لابراتوار از پزشک · ۵۰٪ از مالک)',
      };
    }
    if (member.shareModel === 'percent') {
      const pct = Math.min(100, nonNegFinite(member.sharePercent ?? 50));
      const docPart = Math.round((labCost * pct) / 100);
      return {
        model: 'percent' as ShareModel,
        percent: pct,
        docImpact: docPart,
        ownerImpact: labCost - docPart,
        roleLabel: 'پزشک مطب',
        shareModelLabel: `درصدی (${pct}٪ هزینه لابراتوار از پزشک · ${100 - pct}٪ از مالک)`,
      };
    }
    return {
      model: 'fixed' as ShareModel,
      percent: 0,
      docImpact: 0,
      ownerImpact: labCost,
      roleLabel: 'پزشک (دستمزد ثابت)',
      shareModelLabel: 'دستمزد ثابت (۱۰۰٪ هزینه لابراتوار بر عهده مالک)',
    };
  };

  const stageMap: Record<LabOrder['stage'], string> = {
    impression: 'قالب‌گیری',
    sent: 'ارسال به لابراتوار',
    try_in: 'پرو / امتحان فریم',
    received: 'دریافت از لابراتوار',
    delivered: 'تحویل به بیمار',
  };

  const summaries: DoctorLabLedgerSummary[] = [];

  doctorCanonicalMap.forEach((docName, normDocKey) => {
    const splitMeta = calcDeductionSplit(0, docName);
    const entries: DoctorLabLedgerEntry[] = [];
    const docOrders: LabOrder[] = [];
    const docImplantLabItems: DoctorImplantLabSummaryItem[] = [];

    // ۱. سفارش‌های مستقیم ماژول لابراتوار
    labOrders
      .filter((l) => normalizePersianTextPure(l.doctorName) === normDocKey)
      .forEach((l) => {
        const orderCost = nonNegFinite(l.cost);
        const split = calcDeductionSplit(orderCost, docName);
        const linkedTrt = treatments.find(
          (t) =>
            t.id === l.linkedTreatmentId ||
            (t.patientId === l.patientId &&
              normalizePersianTextPure(t.toothPalmer) === normalizePersianTextPure(l.toothPalmer) &&
              t.labCost > 0)
        );
        const patientCharge =
          typeof l.patientCharge === 'number' && Number.isFinite(l.patientCharge) && l.patientCharge > 0
            ? l.patientCharge
            : nonNegFinite(linkedTrt?.finalPrice);

        docOrders.push({
          ...l,
          cost: orderCost,
          patientCharge: patientCharge || l.patientCharge,
        });

        entries.push({
          id: l.id,
          source: 'lab_order',
          patientName: l.patientName,
          toothPalmer: l.toothPalmer,
          labName: l.labName,
          workType: `${l.workType}${l.unitCount && l.unitCount > 1 ? ` (${l.unitCount} واحد)` : ''}`,
          dateKey: l.sendDateKey || l.dueDateKey,
          stageLabel: stageMap[l.stage] || l.stage,
          labSettlementCost: orderCost,
          patientProstheticCharge: patientCharge,
          paymentStatus: l.paymentStatus === 'paid' ? 'paid' : 'unpaid',
          doctorDeductionImpact: split.docImpact,
          ownerDeductionImpact: split.ownerImpact,
        });
      });

    // ۲. هزینه لابراتوار روکش ایمپلنت‌هایی که هنوز سفارش مجزا در جدول labOrders ندارند
    implants.forEach((im) => {
      const items = ensureImplantSurgeryItems(im);
      const imToothNorm = normalizePersianTextPure(im.toothPalmer);
      items
        .filter(
          (it) =>
            nonNegFinite(it.labCost) > 0 &&
            normalizePersianTextPure(it.doctorName || im.doctorName) === normDocKey
        )
        .forEach((it) => {
          const itemLabCost = nonNegFinite(it.labCost);
          const alreadyInLabOrders = labOrders.some(
            (l) =>
              String(l.stage || '').toLowerCase() !== 'cancelled' &&
              l.patientId === im.patientId &&
              normalizePersianTextPure(l.toothPalmer) === imToothNorm &&
              Math.abs(nonNegFinite(l.cost) - itemLabCost) < 1000
          );
          if (alreadyInLabOrders) return;
          const labCost = itemLabCost;
          const isDone = it.done !== false;
          const split = calcDeductionSplit(isDone ? labCost : 0, docName);

          docImplantLabItems.push({
            caseId: im.id,
            patientName: im.patientName,
            title: it.title,
            toothPalmer: im.toothPalmer,
            labName: im.labName || 'لابراتوار تخصصی ایمپلنت',
            dateKey: it.dateKey || im.impressionDateKey || im.surgeryDateKey,
            labCost,
            patientFee: it.patientFee,
            done: isDone,
          });

          if (isDone) {
            entries.push({
              id: `${im.id}-${it.id}`,
              source: 'implant_lab',
              patientName: im.patientName,
              toothPalmer: im.toothPalmer,
              labName: im.labName || 'لابراتوار تخصصی ایمپلنت',
              workType: `پروتز ایمپلنت (${it.title})`,
              dateKey: it.dateKey || im.impressionDateKey || im.surgeryDateKey,
              stageLabel: im.stage === 'delivered' ? 'تحویل به بیمار' : 'مرحله پروتز ایمپلنت',
              labSettlementCost: labCost,
              patientProstheticCharge: it.patientFee,
              paymentStatus: im.stage === 'delivered' ? 'paid' : 'unpaid',
              doctorDeductionImpact: split.docImpact,
              ownerDeductionImpact: split.ownerImpact,
            });
          }
        });
    });

    const totalLabSettlementCost = entries.reduce((s, e) => s + e.labSettlementCost, 0);
    const paidLabCost = entries
      .filter((e) => e.paymentStatus === 'paid')
      .reduce((s, e) => s + e.labSettlementCost, 0);
    const unpaidLabCost = Math.max(0, totalLabSettlementCost - paidLabCost);
    const totalPatientProstheticCharge = entries.reduce(
      (s, e) => s + e.patientProstheticCharge,
      0
    );
    const totalDoctorDeductionImpact = entries.reduce(
      (s, e) => s + e.doctorDeductionImpact,
      0
    );
    const totalOwnerDeductionImpact = entries.reduce(
      (s, e) => s + e.ownerDeductionImpact,
      0
    );

    summaries.push({
      doctorName: docName,
      roleLabel: splitMeta.roleLabel,
      model: splitMeta.model,
      percent: splitMeta.percent,
      shareModelLabel: splitMeta.shareModelLabel,
      ordersCount: entries.length,
      totalLabSettlementCost,
      paidLabCost,
      paidToLab: paidLabCost,
      unpaidLabCost,
      unpaidToLab: unpaidLabCost,
      totalPatientProstheticCharge,
      totalDoctorDeductionImpact,
      doctorShareDeductionImpact: totalDoctorDeductionImpact,
      totalOwnerDeductionImpact,
      ownerShareDeductionImpact: totalOwnerDeductionImpact,
      orders: docOrders,
      implantLabItems: docImplantLabItems,
      entries,
    });
  });

  return summaries;
}
