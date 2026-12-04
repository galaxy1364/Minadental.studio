import {
  ImplantCase,
  ImplantStage,
  ImplantSurgeryItem,
  LabOrder,
  StaffMember,
  Treatment,
} from '../types/clinic';

export interface ImplantItemShareRow {
  itemId: string;
  title: string;
  category: ImplantSurgeryItem['category'];
  stageTag: ImplantStage;
  doctorName: string;
  dateKey: string;
  done: boolean;
  /** مبلغ دریافتی/تعرفه بیمار برای این مرحله */
  patientFee: number;
  /** هزینه فیکسچر/مواد که بر عهده مالک (مهدی امیری) است و از سهم پزشک کسر نمی‌شود */
  ownerFixtureOrMaterialCost: number;
  /** هزینه لابراتوار این مرحله (کسر از کارکرد قبل از تقسیم سهم) */
  labCost: number;
  /** خالص مرحله پس از کسر لابراتوار (پایه محاسبه سهم پزشک) */
  netAfterLab: number;
  /** سهم پزشک انجام‌دهنده این مرحله */
  doctorShare: number;
  /** سهم ناخالص مالک پیش از کسر فیکسچر */
  ownerShareBeforeFixture: number;
  /** سهم خالص مالک (مهدی امیری) پس از کسر هزینه فیکسچر/مواد مالک */
  ownerNetShareAfterFixture: number;
  formulaLabel: string;
}

export interface ImplantDoctorBreakdown {
  doctorName: string;
  itemsCount: number;
  grossPatientFee: number;
  labCostAssigned: number;
  doctorShareTotal: number;
  ownerFixtureCostBorne: number;
  ownerNetFromThisDoctorStages: number;
  stagesSummary: string[];
}

export interface ImplantCaseEconomics {
  caseId: string;
  patientName: string;
  toothPalmer: string;
  brand: string;
  /** جمع کل تعرفه بیمار (تمامی مراحل و جراحی‌های جانبی) */
  totalPatientFee: number;
  /** مجموع دریافتی‌های ثبت‌شده از بیمار در جلسات */
  totalPaidByPatient: number;
  /** مانده بدهی بیمار */
  remainingPatientBalance: number;
  /** هزینه خرید فیکسچر و بیومواد بر عهده مالک (مهدی امیری) */
  totalOwnerFixtureCost: number;
  /** هزینه لابراتوار روکش ایمپلنت */
  totalLabCost: number;
  /** مجموع سهم پزشک(ها) در تمامی مراحل این ایمپلنت */
  totalDoctorsShare: number;
  /** سهم خالص مالک (مهدی امیری) پس از کسر هزینه فیکسچر و سهم پزشکان و لابراتوار */
  totalOwnerNetShare: number;
  itemRows: ImplantItemShareRow[];
  byDoctor: ImplantDoctorBreakdown[];
}

/**
 * اگر پرونده ایمپلنت قدیمی لیست `surgeryItems` نداشته باشد،
 * یک لیست استاندارد شامل جراحی فیکسچر و مرحله پروتز/روکش از روی فیلدهای پرونده می‌سازد.
 */
export function ensureImplantSurgeryItems(im: ImplantCase): ImplantSurgeryItem[] {
  if (Array.isArray(im.surgeryItems) && im.surgeryItems.length > 0) {
    return im.surgeryItems;
  }

  const total = Math.max(0, im.totalCost ?? 22000000);
  const fixtureCost = Math.max(0, im.fixtureCost ?? 3500000);
  const labCost = Math.max(0, im.labCost ?? 3200000);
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
      quantity: 1,
      unit: 'واحد',
      patientFee: surgeryFee,
      materialOwnerCost: fixtureCost,
      labCost: 0,
      doctorName: surgeryDoctor,
      dateKey: im.surgeryDateKey,
      stageTag: 'surgery',
      done: im.stage !== 'planned',
    },
    {
      id: `${im.id}-auto-hlg`,
      presetId: 'adj-healing-stage2',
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
      done:
        im.stage === 'healing' ||
        im.stage === 'impression' ||
        im.stage === 'lab' ||
        im.stage === 'delivered',
    },
    {
      id: `${im.id}-auto-crn`,
      presetId: 'adj-prosthetic-crown',
      category: 'prosthetic_stage',
      title: 'قالب‌گیری و روکش ایمپلنت',
      brandOrSpec: im.crownMaterial || 'روکش زیرکونیا ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: crownFee,
      materialOwnerCost: 0,
      labCost,
      doctorName: prosthoDoctor,
      dateKey: im.impressionDateKey || im.deliveryDateKey || im.surgeryDateKey,
      stageTag: 'impression',
      done: im.stage === 'lab' || im.stage === 'delivered',
    },
  ];
}

export function computeSingleImplantItemShare(
  item: ImplantSurgeryItem,
  staffList: StaffMember[]
): ImplantItemShareRow {
  const docName = (item.doctorName || 'دکتر مهدی امیری').trim();
  const staffMember = staffList.find(
    (s) => s.name.trim() === docName || docName.includes(s.name.trim())
  );

  const patientFee = Math.max(0, Number(item.patientFee || 0));
  const ownerFixtureOrMaterialCost = Math.max(0, Number(item.materialOwnerCost || 0));
  const labCost = Math.max(0, Number(item.labCost || 0));
  // طبق دستور مالک: هزینه فیکسچر با مالک (مهدی امیری) است و از پایه کارکرد پزشک کسر نمی‌شود؛
  // فقط هزینه لابراتوار (در مرحله روکش) مثل قبل از کارکرد کسر می‌گردد.
  const netAfterLab = Math.max(0, patientFee - labCost);

  let doctorShare = 0;
  let formulaLabel = '';

  if (typeof item.fixedDoctorFeeOverride === 'number' && item.fixedDoctorFeeOverride > 0) {
    doctorShare = Math.min(netAfterLab, item.fixedDoctorFeeOverride);
    formulaLabel = 'دستمزد دستی توافقی مرحله';
  } else if (!staffMember || staffMember.shareModel === 'owner_full' || staffMember.role === 'admin') {
    // اگر خود دکتر مهدی امیری (مالک) انجام داده باشد، کل خالص متعلق به مالک است و هزینه فیکسچر از آن کسر می‌شود
    doctorShare = Math.max(0, netAfterLab - ownerFixtureOrMaterialCost);
    formulaLabel = '۱۰۰٪ مالک (کسر فیکسچر از مالک)';
  } else if (staffMember.shareModel === 'net_half') {
    doctorShare = Math.round(netAfterLab / 2);
    formulaLabel = '(تعرفه مرحله − لب) ÷ ۲ (فیکسچر با مالک)';
  } else if (staffMember.shareModel === 'percent') {
    const pct = Math.min(100, Math.max(0, staffMember.sharePercent || 50));
    doctorShare = Math.round((netAfterLab * pct) / 100);
    formulaLabel = `${pct}٪ خالص پس از لب (فیکسچر با مالک)`;
  } else if (staffMember.shareModel === 'fixed') {
    doctorShare = Math.min(netAfterLab, Math.max(0, staffMember.fixedSurgeryFee || 0));
    formulaLabel = 'دستمزد ثابت جراحی پزشک';
  }

  const isOwnerDoctor =
    !staffMember || staffMember.shareModel === 'owner_full' || staffMember.role === 'admin';

  const ownerShareBeforeFixture = isOwnerDoctor
    ? netAfterLab
    : Math.max(0, netAfterLab - doctorShare);

  const ownerNetShareAfterFixture = isOwnerDoctor
    ? Math.max(0, netAfterLab - ownerFixtureOrMaterialCost)
    : Math.max(0, ownerShareBeforeFixture - ownerFixtureOrMaterialCost);

  return {
    itemId: item.id,
    title: item.title,
    category: item.category,
    stageTag: item.stageTag,
    doctorName: docName,
    dateKey: item.dateKey,
    done: item.done,
    patientFee,
    ownerFixtureOrMaterialCost,
    labCost,
    netAfterLab,
    doctorShare,
    ownerShareBeforeFixture,
    ownerNetShareAfterFixture,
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

  const sessionPaidSum = Array.isArray(im.sessionPayments)
    ? im.sessionPayments.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
    : 0;
  const totalPaidByPatient = Math.max(Number(im.paidAmount || 0), sessionPaidSum);
  const remainingPatientBalance = Math.max(0, totalPatientFee - totalPaidByPatient);

  const totalOwnerFixtureCost = itemRows.reduce((s, r) => s + r.ownerFixtureOrMaterialCost, 0);
  const totalLabCost = itemRows.reduce((s, r) => s + r.labCost, 0);

  const byDoctorMap = new Map<string, ImplantDoctorBreakdown>();
  itemRows.forEach((row) => {
    const existing = byDoctorMap.get(row.doctorName) || {
      doctorName: row.doctorName,
      itemsCount: 0,
      grossPatientFee: 0,
      labCostAssigned: 0,
      doctorShareTotal: 0,
      ownerFixtureCostBorne: 0,
      ownerNetFromThisDoctorStages: 0,
      stagesSummary: [],
    };
    existing.itemsCount += 1;
    existing.grossPatientFee += row.patientFee;
    existing.labCostAssigned += row.labCost;
    existing.doctorShareTotal += row.doctorShare;
    existing.ownerFixtureCostBorne += row.ownerFixtureOrMaterialCost;
    existing.ownerNetFromThisDoctorStages += row.ownerNetShareAfterFixture;
    if (!existing.stagesSummary.includes(row.title)) {
      existing.stagesSummary.push(row.title);
    }
    byDoctorMap.set(row.doctorName, existing);
  });

  const totalDoctorsShare = itemRows.reduce((s, r) => s + r.doctorShare, 0);
  const totalOwnerNetShare = itemRows.reduce((s, r) => s + r.ownerNetShareAfterFixture, 0);

  return {
    caseId: im.id,
    patientName: im.patientName,
    toothPalmer: im.toothPalmer,
    brand: im.brand,
    totalPatientFee,
    totalPaidByPatient,
    remainingPatientBalance,
    totalOwnerFixtureCost,
    totalLabCost,
    totalDoctorsShare,
    totalOwnerNetShare,
    itemRows,
    byDoctor: Array.from(byDoctorMap.values()),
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

export interface DoctorLabLedgerSummary {
  doctorName: string;
  roleLabel: string;
  shareModelLabel: string;
  ordersCount: number;
  /** جمع کل هزینه لابراتوار این پزشک (برای تسویه با لابراتوار) */
  totalLabSettlementCost: number;
  paidLabCost: number;
  unpaidLabCost: number;
  /** جمع کل تعرفه پروتز/روکش دریافتی از بیمار (مجزا از هزینه لابراتوار) */
  totalPatientProstheticCharge: number;
  /** تاثیر کل هزینه لابراتوار بر کاهش سهم این پزشک */
  totalDoctorDeductionImpact: number;
  /** تاثیر کل هزینه لابراتوار این پزشک بر سهم مالک (مهدی امیری) */
  totalOwnerDeductionImpact: number;
  entries: DoctorLabLedgerEntry[];
}

export function computePerDoctorLabLedger(
  labOrders: LabOrder[],
  implants: ImplantCase[],
  treatments: Treatment[],
  staffList: StaffMember[]
): DoctorLabLedgerSummary[] {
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
        docImpact: labCost,
        ownerImpact: labCost,
        roleLabel: 'مدیر و جراح مالک',
        shareModelLabel: '۱۰۰٪ مالک (کسر کامل لب از مالک)',
      };
    }
    if (member.shareModel === 'net_half') {
      const half = Math.round(labCost / 2);
      return {
        docImpact: half,
        ownerImpact: labCost - half,
        roleLabel: 'پزشک مطب',
        shareModelLabel: 'نصف خالص (۵۰٪ هزینه لب از پزشک · ۵۰٪ از مالک)',
      };
    }
    if (member.shareModel === 'percent') {
      const pct = Math.min(100, Math.max(0, member.sharePercent || 50));
      const docPart = Math.round((labCost * pct) / 100);
      return {
        docImpact: docPart,
        ownerImpact: labCost - docPart,
        roleLabel: 'پزشک مطب',
        shareModelLabel: `درصدی (${pct}٪ هزینه لب از پزشک · ${100 - pct}٪ از مالک)`,
      };
    }
    return {
      docImpact: 0,
      ownerImpact: labCost,
      roleLabel: 'پزشک (دستمزد ثابت)',
      shareModelLabel: 'دستمزد ثابت (۱۰۰٪ هزینه لب بر عهده مالک)',
    };
  };

  const stageMap: Record<LabOrder['stage'], string> = {
    impression: 'قالب‌گیری',
    sent: 'ارسال به لب',
    try_in: 'پرو (Try-in)',
    received: 'دریافت از لب',
    delivered: 'تحویل به بیمار',
  };

  const summaries: DoctorLabLedgerSummary[] = [];

  Array.from(doctorNames).forEach((docName) => {
    const splitMeta = calcDeductionSplit(0, docName);
    const entries: DoctorLabLedgerEntry[] = [];

    // ۱. سفارش‌های مستقیم ماژول لابراتوار
    labOrders
      .filter((l) => (l.doctorName || '').trim() === docName)
      .forEach((l) => {
        const split = calcDeductionSplit(l.cost, docName);
        // اگر تعرفه بیمار روی سفارش لب ثبت نشده بود، از درمان مرتبط یا برآورد استاندارد خوانده شود
        const linkedTrt = treatments.find(
          (t) =>
            t.id === l.linkedTreatmentId ||
            (t.patientId === l.patientId && t.toothPalmer === l.toothPalmer && t.labCost > 0)
        );
        const patientCharge =
          typeof l.patientCharge === 'number' && l.patientCharge > 0
            ? l.patientCharge
            : linkedTrt?.finalPrice || 0;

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
          const split = calcDeductionSplit(labCost, docName);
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
      shareModelLabel: splitMeta.shareModelLabel,
      ordersCount: entries.length,
      totalLabSettlementCost,
      paidLabCost,
      unpaidLabCost,
      totalPatientProstheticCharge,
      totalDoctorDeductionImpact,
      totalOwnerDeductionImpact,
      entries,
    });
  });

  return summaries;
}
