import {
  ImplantCase,
  ImplantCollaboratorMode,
  ImplantCollaboratorRole,
  ImplantDoctorShareAllocation,
  ImplantStage,
  ImplantSurgeryItem,
  LabOrder,
  ShareModel,
  StaffMember,
  Treatment,
} from '../types/clinic';

export const IMPLANT_COLLABORATOR_ROLE_LABELS: Record<ImplantCollaboratorRole, string> = {
  lead_surgeon: 'جراح اصلی',
  assistant: 'دستیار جراح',
  co_surgeon: 'پزشک همکار / جراح دوم',
  prosthodontist: 'متخصص پروتز',
  other: 'سایر همکاران',
};

export const IMPLANT_COLLABORATOR_MODE_LABELS: Record<ImplantCollaboratorMode, string> = {
  formula: 'فرمولی (قرارداد)',
  fixed: 'دستمزدی (ثابت)',
  percent: 'درصد دلخواه',
};

export interface ImplantItemDoctorShareDetail {
  id: string;
  doctorName: string;
  role: ImplantCollaboratorRole;
  roleLabel: string;
  mode: ImplantCollaboratorMode;
  isOwnerDoctor: boolean;
  isLead: boolean;
  /** سهم قطعی پزشک از کار انجام‌شده (اگر هنوز انجام نشده باشد ۰ است) */
  doctorShare: number;
  /** سهم برآوردی پزشک پس از انجام این مرحله */
  projectedDoctorShareWhenDone: number;
  /** مبلغ خام درخواستی پیش از سقف‌گذاری به باقی‌مانده خالص مرحله */
  rawRequestedShare: number;
  /** آیا سهم به‌دلیل تجاوز مجموع تخصیص‌ها از خالص مرحله محدود شد؟ */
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
  /** مبلغ تعرفه بیمار برای این جراحی/مرحله */
  patientFee: number;
  /** هزینه خرید فیکسچر که ۱۰۰٪ با مطب/مالک (مهدی امیری) است و فقط روی ردیف کاشت فیکسچر لحاظ می‌شود */
  ownerFixtureOrMaterialCost: number;
  fixtureOwnerCost: number;
  /** هزینه لابراتوار این مرحله (کسر از کارکرد مرحله پروتز قبل از تقسیم سهم) */
  labCost: number;
  /** خالص مرحله پس از کسر لابراتوار (پایه محاسبه سهم پزشک) */
  netAfterLab: number;
  /** سهم قطعی کل پزشک(ها) از کار انجام‌شده (اگر هنوز انجام نشده باشد ۰ است؛ مستقل از بدهی/چک/اقساط بیمار) */
  doctorShare: number;
  /** سهم برآوردی کل پزشک(ها) پس از انجام این مرحله (برای نمایش مراحل آتی) */
  projectedDoctorShareWhenDone: number;
  /** سهم ناخالص مالک پیش از کسر فیکسچر */
  ownerShareBeforeFixture: number;
  /** سهم خالص مطب/مالک (مهدی امیری) از کار انجام‌شده پس از کسر هزینه فیکسچر */
  ownerNetShareAfterFixture: number;
  ownerNetShare: number;
  /** سود خالص باقیمانده مطب پس از پرداخت تمام تخصیص‌های پزشکان و کسر فیکسچر (برای مواردی که مالک دستمزدی/درصدی است یا شریک نشده) */
  clinicUnallocatedRemainderAfterFixture: number;
  /** آیا این ردیف به‌صورت چندپزشکی (۲ یا ۳+ پزشک) تعریف شده است؟ */
  isMultiDoctor: boolean;
  /** تفکیک دقیق سهم هر پزشک همکار در این مرحله */
  doctorShares: ImplantItemDoctorShareDetail[];
  /** مجموع مبالغ خام درخواستی پزشکان پیش از سقف‌گذاری به خالص مرحله */
  totalRequestedDoctorsShare: number;
  /** مبلغ سرریز تخصیص در صورت بیشتر بودن مجموع سهم‌ها از خالص مرحله */
  allocationOverflowAmount: number;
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
        materialOwnerCost: isFixtureRow ? Math.max(0, Number(it.materialOwnerCost || 0)) : 0,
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

  const surgeryFee = Math.round(total * 0.58);
  const healingFee = Math.round(total * 0.07);
  const crownFee = Math.max(0, total - surgeryFee - healingFee);

  return [
    {
      id: `${im.id}-auto-srg`,
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `جراحی کاشت فیکسچر (${im.brand || 'ایمپلنت'})`,
      brandOrSpec: im.implantSize || 'استاندارد',
      brandOrDetail: im.implantSize || 'استاندارد',
      quantity: 1,
      unit: 'واحد',
      patientFee: surgeryFee,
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
      title: 'مرحله دوم جراحی و بستن هیلینگ (Healing)',
      quantity: 1,
      unit: 'واحد',
      patientFee: healingFee,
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
      title: 'قالب‌گیری و پروتز روکش ایمپلنت',
      brandOrSpec: im.crownMaterial || 'روکش زیرکونیا ایمپلنت',
      brandOrDetail: im.crownMaterial || 'روکش زیرکونیا ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: crownFee,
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

function findStaffByName(staffList: StaffMember[], docName: string): StaffMember | undefined {
  const trimmed = docName.trim();
  if (!trimmed) return undefined;
  return staffList.find((s) => s.name.trim() === trimmed || trimmed.includes(s.name.trim()));
}

function isOwnerStaffMember(staffMember: StaffMember | undefined): boolean {
  return !staffMember || staffMember.shareModel === 'owner_full' || staffMember.role === 'admin';
}

function computeFormulaRawShare(
  staffMember: StaffMember | undefined,
  netAfterLab: number,
  isFixtureRow: boolean,
  labCost: number
): { amount: number; label: string } {
  if (!staffMember || staffMember.shareModel === 'owner_full' || staffMember.role === 'admin') {
    return {
      amount: netAfterLab,
      label: isFixtureRow ? 'باقیمانده مالک (کسر فیکسچر از مطب)' : 'باقیمانده مالک کلینیک',
    };
  }
  if (staffMember.shareModel === 'net_half') {
    return {
      amount: Math.round(netAfterLab / 2),
      label: isFixtureRow
        ? '۵۰٪ کارکرد کاشت (فیکسچر با مطب)'
        : labCost > 0
        ? '(تعرفه پروتز − هزینه لابراتوار) ÷ ۲'
        : '۵۰٪ کارکرد جراحی انجام‌شده',
    };
  }
  if (staffMember.shareModel === 'percent') {
    const pct = Math.min(100, Math.max(0, staffMember.sharePercent ?? 50));
    return {
      amount: Math.round((netAfterLab * pct) / 100),
      label: `${pct}٪ خالص کار انجام‌شده${isFixtureRow ? ' (فیکسچر با مطب)' : ''}`,
    };
  }
  return {
    amount: Math.max(0, Math.round(staffMember.fixedSurgeryFee || 0)),
    label: 'دستمزد ثابت جراحی پزشک',
  };
}

export function computeSingleImplantItemShare(
  item: ImplantSurgeryItem,
  staffList: StaffMember[]
): ImplantItemShareRow {
  const safeStaff = Array.isArray(staffList) ? staffList : [];
  const patientFee = Math.max(0, Number(item.patientFee || 0));
  // طبق دستور صریح مالک: «فقط فیکسچر با من یعنی مطب است»
  const isFixtureRow = item.category === 'fixture_surgery';
  const ownerFixtureOrMaterialCost = isFixtureRow
    ? Math.max(0, Number(item.materialOwnerCost || 0))
    : 0;
  const labCost = Math.max(0, Number(item.labCost || 0));
  // هزینه فیکسچر با مطب (مهدی امیری) است و از پایه کارکرد پزشک کسر نمی‌شود؛
  // فقط هزینه لابراتوار (در مرحله پروتز/روکش) مثل قبل از کارکرد کسر می‌گردد.
  const netAfterLab = Math.max(0, patientFee - labCost);
  const isPerformed = item.done !== false;
  const resolvedStage = item.stageTag || item.stage || 'surgery';

  const validAllocations = Array.isArray(item.doctorAllocations)
    ? item.doctorAllocations.filter((a) => a && a.doctorName && a.doctorName.trim().length > 0)
    : [];

  // ==================== MULTI-DOCTOR ALLOCATION MODE ====================
  if (validAllocations.length > 0) {
    const isMultiDoctor = validAllocations.length > 1;
    const leadDocName = validAllocations[0].doctorName.trim();

    interface PendingAlloc {
      idx: number;
      alloc: ImplantDoctorShareAllocation;
      docName: string;
      staffMember: StaffMember | undefined;
      isOwnerDoc: boolean;
      role: ImplantCollaboratorRole;
      mode: ImplantCollaboratorMode;
      rawRequested: number;
      formulaLabel: string;
      allocatedBeforeFixture: number;
      finalProjectedShare: number;
      wasClamped: boolean;
    }

    const entries: PendingAlloc[] = validAllocations.map((alloc, idx) => {
      const docName = alloc.doctorName.trim();
      const staffMember = findStaffByName(safeStaff, docName);
      const isOwnerDoc = isOwnerStaffMember(staffMember);
      const role: ImplantCollaboratorRole = alloc.role || (idx === 0 ? 'lead_surgeon' : 'assistant');
      const mode: ImplantCollaboratorMode = alloc.mode || 'formula';

      let rawRequested = 0;
      let formulaLabel = '';

      if (mode === 'fixed') {
        rawRequested = Math.max(0, Math.round(Number(alloc.fixedAmount || 0)));
        formulaLabel = 'دستمزد ثابت توافقی';
      } else if (mode === 'percent') {
        const pct = Math.min(100, Math.max(0, Number(alloc.percent ?? 0)));
        rawRequested = Math.round((netAfterLab * pct) / 100);
        formulaLabel = `${pct}٪ خالص مرحله${isFixtureRow ? ' (فیکسچر با مطب)' : ''}`;
      } else {
        const f = computeFormulaRawShare(staffMember, netAfterLab, isFixtureRow, labCost);
        rawRequested = f.amount;
        formulaLabel = f.label;
      }

      return {
        idx,
        alloc,
        docName,
        staffMember,
        isOwnerDoc,
        role,
        mode,
        rawRequested,
        formulaLabel,
        allocatedBeforeFixture: 0,
        finalProjectedShare: 0,
        wasClamped: false,
      };
    });

    // تفکیک غیرمالک‌ها (یا مالک‌هایی که دستمزدی/درصدی صریح گرفته‌اند) از مالکِ فرمولی (دریافت‌کننده باقیمانده)
    const explicitFixed = entries.filter((e) => e.mode === 'fixed');
    const explicitPercent = entries.filter((e) => e.mode === 'percent');
    const nonOwnerFormula = entries.filter((e) => e.mode === 'formula' && !e.isOwnerDoc);
    const ownerFormula = entries.filter((e) => e.mode === 'formula' && e.isOwnerDoc);

    let remainingPool = netAfterLab;
    let totalRequestedDoctorsShare = 0;

    const allocateGroup = (group: PendingAlloc[]) => {
      for (const e of group) {
        totalRequestedDoctorsShare += e.rawRequested;
        const granted = Math.min(e.rawRequested, remainingPool);
        if (granted < e.rawRequested) e.wasClamped = true;
        e.allocatedBeforeFixture = granted;
        e.finalProjectedShare = granted;
        remainingPool = Math.max(0, remainingPool - granted);
      }
    };

    // ترتیب استاندارد حسابداری: ابتدا دستمزد ثابت، سپس درصد دلخواه، سپس فرمول همکاران غیرمالک
    allocateGroup(explicitFixed);
    allocateGroup(explicitPercent);
    allocateGroup(nonOwnerFormula);

    // مالک(های) با حالت فرمولی: باقیمانده خالص مرحله پس از پرداخت سایر همکاران، منهای هزینه فیکسچر
    let ownerFormulaPreFixtureSum = 0;
    if (ownerFormula.length > 0) {
      const shareEach = Math.floor(remainingPool / ownerFormula.length);
      let rem = remainingPool - shareEach * ownerFormula.length;
      for (const e of ownerFormula) {
        const preFixture = shareEach + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
        e.allocatedBeforeFixture = preFixture;
        e.rawRequested = preFixture;
        totalRequestedDoctorsShare += preFixture;
        ownerFormulaPreFixtureSum += preFixture;
        e.finalProjectedShare = Math.max(0, preFixture - ownerFixtureOrMaterialCost);
      }
      remainingPool = 0;
    }

    const totalAllocatedBeforeFixture = entries.reduce((s, e) => s + e.allocatedBeforeFixture, 0);
    const allocationOverflowAmount = Math.max(0, totalRequestedDoctorsShare - netAfterLab);

    const doctorShares: ImplantItemDoctorShareDetail[] = entries.map((e) => ({
      id: e.alloc.id,
      doctorName: e.docName,
      role: e.role,
      roleLabel: IMPLANT_COLLABORATOR_ROLE_LABELS[e.role] || 'همکار',
      mode: e.mode,
      isOwnerDoctor: e.isOwnerDoc,
      isLead: e.idx === 0,
      doctorShare: isPerformed ? e.finalProjectedShare : 0,
      projectedDoctorShareWhenDone: e.finalProjectedShare,
      rawRequestedShare: e.rawRequested,
      wasClamped: e.wasClamped,
      formulaLabel: e.formulaLabel,
    }));

    const projectedTotalDoctorsShare = doctorShares.reduce(
      (s, d) => s + d.projectedDoctorShareWhenDone,
      0
    );
    const doctorShare = isPerformed ? projectedTotalDoctorsShare : 0;

    // باقیمانده مطب پیش از کسر فیکسچر (فقط از محل مبالغی که به پزشکان غیرمالک یا مالک دستمزدی/درصدی اختصاص نیافته + سهم مالک فرمولی)
    const nonOwnerAllocated = entries
      .filter((e) => !e.isOwnerDoc)
      .reduce((s, e) => s + e.allocatedBeforeFixture, 0);
    const ownerShareBeforeFixture = isPerformed
      ? Math.max(0, netAfterLab - nonOwnerAllocated)
      : 0;
    const ownerNetShareAfterFixture = isPerformed
      ? Math.max(0, ownerShareBeforeFixture - ownerFixtureOrMaterialCost)
      : 0;

    // سود خالص مطب که هنوز در سهم هیچ تخصیصی (حتی مالک فرمولی) لحاظ نشده است
    const clinicUnallocatedRemainderAfterFixture = isPerformed
      ? ownerFormulaPreFixtureSum > 0
        ? 0
        : Math.max(0, netAfterLab - totalAllocatedBeforeFixture - ownerFixtureOrMaterialCost)
      : 0;

    const formulaLabel = isMultiDoctor
      ? `تیم ${validAllocations.length} پزشک (${entries
          .map((e) => `${e.docName}: ${IMPLANT_COLLABORATOR_MODE_LABELS[e.mode]}`)
          .join(' + ')})`
      : entries[0].formulaLabel;

    const normalizedItem: ImplantSurgeryItem = {
      ...item,
      doctorName: leadDocName,
      doctorAllocations: validAllocations.map((a) => ({ ...a, doctorName: a.doctorName.trim() })),
      materialOwnerCost: ownerFixtureOrMaterialCost,
      stageTag: resolvedStage,
      stage: resolvedStage,
      done: isPerformed,
      brandOrDetail: item.brandOrDetail ?? item.brandOrSpec,
      brandOrSpec: item.brandOrSpec ?? item.brandOrDetail,
    };

    return {
      item: normalizedItem,
      itemId: item.id,
      title: item.title,
      category: item.category,
      stageTag: resolvedStage,
      doctorName: leadDocName,
      dateKey: item.dateKey,
      done: isPerformed,
      isPerformed,
      patientFee,
      ownerFixtureOrMaterialCost,
      fixtureOwnerCost: ownerFixtureOrMaterialCost,
      labCost,
      netAfterLab,
      doctorShare,
      projectedDoctorShareWhenDone: projectedTotalDoctorsShare,
      ownerShareBeforeFixture,
      ownerNetShareAfterFixture,
      ownerNetShare: ownerNetShareAfterFixture,
      clinicUnallocatedRemainderAfterFixture,
      isMultiDoctor,
      doctorShares,
      totalRequestedDoctorsShare,
      allocationOverflowAmount,
      formulaLabel,
    };
  }

  // ==================== LEGACY SINGLE-DOCTOR MODE ====================
  const docName = (item.doctorName || 'دکتر مهدی امیری').trim();
  const staffMember = findStaffByName(safeStaff, docName);

  let rawShareWhenDone = 0;
  let formulaLabel = '';

  if (typeof item.fixedDoctorFeeOverride === 'number' && item.fixedDoctorFeeOverride > 0) {
    rawShareWhenDone = Math.min(netAfterLab, item.fixedDoctorFeeOverride);
    formulaLabel = 'دستمزد دستی توافقی مرحله';
  } else if (!staffMember || staffMember.shareModel === 'owner_full' || staffMember.role === 'admin') {
    rawShareWhenDone = Math.max(0, netAfterLab - ownerFixtureOrMaterialCost);
    formulaLabel = isFixtureRow
      ? '۱۰۰٪ مالک (کسر هزینه فیکسچر از مطب)'
      : '۱۰۰٪ مالک کلینیک';
  } else if (staffMember.shareModel === 'net_half') {
    rawShareWhenDone = Math.round(netAfterLab / 2);
    formulaLabel = isFixtureRow
      ? '۵۰٪ کارکرد کاشت (هزینه فیکسچر با مطب)'
      : labCost > 0
      ? '(تعرفه پروتز − هزینه لابراتوار) ÷ ۲'
      : '۵۰٪ کارکرد جراحی انجام‌شده';
  } else if (staffMember.shareModel === 'percent') {
    const pct = Math.min(100, Math.max(0, staffMember.sharePercent ?? 50));
    rawShareWhenDone = Math.round((netAfterLab * pct) / 100);
    formulaLabel = `${pct}٪ خالص کار انجام‌شده${isFixtureRow ? ' (فیکسچر با مطب)' : ''}`;
  } else if (staffMember.shareModel === 'fixed') {
    rawShareWhenDone = Math.min(netAfterLab, Math.max(0, staffMember.fixedSurgeryFee || 0));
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
    ? isOwnerDoctor
      ? 0
      : ownerNetShareAfterFixture
    : 0;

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

  const singleMode: ImplantCollaboratorMode =
    typeof item.fixedDoctorFeeOverride === 'number' && item.fixedDoctorFeeOverride > 0
      ? 'fixed'
      : 'formula';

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
    isMultiDoctor: false,
    doctorShares: [
      {
        id: `${item.id}-lead`,
        doctorName: docName,
        role: 'lead_surgeon',
        roleLabel: IMPLANT_COLLABORATOR_ROLE_LABELS.lead_surgeon,
        mode: singleMode,
        isOwnerDoctor,
        isLead: true,
        doctorShare,
        projectedDoctorShareWhenDone: rawShareWhenDone,
        rawRequestedShare: rawShareWhenDone,
        wasClamped: false,
        formulaLabel,
      },
    ],
    totalRequestedDoctorsShare: rawShareWhenDone,
    allocationOverflowAmount: 0,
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
      if (!existing.items.includes(row)) {
        existing.items.push(row);
      }
      const summaryLabel = row.isMultiDoctor ? `${row.title} (${ds.roleLabel})` : row.title;
      if (!existing.stagesSummary.includes(summaryLabel)) {
        existing.stagesSummary.push(summaryLabel);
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

  const doctorNames = new Set<string>();
  staffList
    .filter((s) => s.role === 'admin' || s.role === 'doctor')
    .forEach((s) => doctorNames.add(s.name.trim()));
  labOrders.forEach((l) => {
    if (l.doctorName?.trim()) doctorNames.add(l.doctorName.trim());
  });
  implants.forEach((im) => {
    const prosthoDoc =
      im.stageDoctors?.impression ||
      im.stageDoctors?.lab ||
      im.stageDoctors?.delivered ||
      im.doctorName;
    if (prosthoDoc?.trim()) doctorNames.add(prosthoDoc.trim());
  });

  const calcDeductionSplit = (labCost: number, docName: string) => {
    const member = staffList.find(
      (s) => s.name.trim() === docName || docName.includes(s.name.trim())
    );
    if (!member || member.shareModel === 'owner_full' || member.role === 'admin') {
      return {
        model: 'owner_full' as ShareModel,
        percent: 100,
        docImpact: labCost,
        ownerImpact: labCost,
        roleLabel: 'مدیر و جراح مالک',
        shareModelLabel: '۱۰۰٪ مالک (کسر کامل لابراتوار از مالک)',
      };
    }
    if (member.shareModel === 'net_half') {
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
      const pct = Math.min(100, Math.max(0, member.sharePercent ?? 50));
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

  Array.from(doctorNames).forEach((docName) => {
    const splitMeta = calcDeductionSplit(0, docName);
    const entries: DoctorLabLedgerEntry[] = [];
    const docOrders: LabOrder[] = [];
    const docImplantLabItems: DoctorImplantLabSummaryItem[] = [];

    // ۱. سفارش‌های مستقیم ماژول لابراتوار
    labOrders
      .filter((l) => (l.doctorName || '').trim() === docName)
      .forEach((l) => {
        const split = calcDeductionSplit(l.cost, docName);
        const linkedTrt = treatments.find(
          (t) =>
            t.id === l.linkedTreatmentId ||
            (t.patientId === l.patientId && t.toothPalmer === l.toothPalmer && t.labCost > 0)
        );
        const patientCharge =
          typeof l.patientCharge === 'number' && l.patientCharge > 0
            ? l.patientCharge
            : linkedTrt?.finalPrice || 0;

        docOrders.push({
          ...l,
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
          labSettlementCost: l.cost,
          patientProstheticCharge: patientCharge,
          paymentStatus: l.paymentStatus === 'paid' ? 'paid' : 'unpaid',
          doctorDeductionImpact: split.docImpact,
          ownerDeductionImpact: split.ownerImpact,
        });
      });

    // ۲. هزینه لابراتوار روکش ایمپلنت‌هایی که هنوز سفارش مجزا در جدول labOrders ندارند
    implants.forEach((im) => {
      const items = ensureImplantSurgeryItems(im);
      items
        .filter((it) => (it.labCost || 0) > 0 && (it.doctorName || im.doctorName).trim() === docName)
        .forEach((it) => {
          const alreadyInLabOrders = labOrders.some(
            (l) =>
              l.patientId === im.patientId &&
              l.toothPalmer === im.toothPalmer &&
              Math.abs(l.cost - (it.labCost || 0)) < 1000
          );
          if (alreadyInLabOrders) return;
          const labCost = it.labCost || 0;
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
