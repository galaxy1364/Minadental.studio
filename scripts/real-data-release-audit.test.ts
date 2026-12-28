import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import {
  computeClinicCashflowSummary,
  computeClinicPnLReport,
  computeDailyCashRegister,
  computeDoctorSharesReport,
  computePosLedgerSummary,
  computeQuarterlyTaxReport,
} from '../src/utils/financeEngine.ts';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
  computeSingleImplantItemShare,
} from '../src/utils/implantShareCalc.ts';
import { buildPatientRunningLedger } from '../src/utils/patientLedger.ts';
import {
  evaluatePatientGuaranteeCoverage,
  maxWorkCeilingForGuarantee,
  validateNewCommitmentAgainstGuarantee,
} from '../src/utils/guaranteeValidation.ts';
import { validateAndBuildMoadianPayload } from '../src/domain/taxInvoice.ts';
import { parseRealMedicalBarcode } from '../src/utils/medicalBarcodeParser.ts';
import { addJalaliMonths } from '../src/utils/jalali.ts';
import type {
  ClinicBankAccount,
  FinancialItem,
  ImplantCase,
  ImplantSurgeryItem,
  LabOrder,
  StaffMember,
  Treatment,
} from '../src/types/clinic.ts';

function createDeterministicRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REAL_CLINIC_STAFF: StaffMember[] = [
  {
    id: 'st-owner-amiri',
    name: 'دکتر مهدی امیری',
    email: 'owner@minadental.ir',
    phone: '09001000001',
    role: 'admin',
    shareModel: 'owner_full',
    sharePercent: 100,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-admin-partner',
    name: 'دکتر کاوه تهرانی',
    email: 'tehrani@minadental.ir',
    phone: '09001000002',
    role: 'admin',
    shareModel: 'percent',
    sharePercent: 45,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-surgeon-rad',
    name: 'دکتر سارا راد',
    email: 'rad@minadental.ir',
    phone: '09001000003',
    role: 'doctor',
    shareModel: 'net_half',
    sharePercent: 50,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-prostho-karimi',
    name: 'دکتر ناهید کریمی',
    email: 'karimi@minadental.ir',
    phone: '09001000004',
    role: 'doctor',
    shareModel: 'percent',
    sharePercent: 40,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-sec-1',
    name: 'خانم رضایی (پذیرش)',
    email: 'sec@minadental.ir',
    phone: '09001000005',
    role: 'secretary',
    shareModel: 'percent',
    sharePercent: 0,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
];

test('MD-REAL-01: Two co-owners on formula mode split remaining net AFTER deducting fixture cost ONCE (zero double fixture deduction)', () => {
  const coOwnerStaff: StaffMember[] = [
    {
      id: 'co-1',
      name: 'دکتر مهدی امیری',
      email: 'co1@minadental.ir',
      phone: '09001000011',
      role: 'admin',
      shareModel: 'owner_full',
      sharePercent: 100,
      fixedSurgeryFee: 0,
      permissions: [],
      active: true,
    },
    {
      id: 'co-2',
      name: 'دکتر آرش امیری',
      email: 'co2@minadental.ir',
      phone: '09001000012',
      role: 'admin',
      shareModel: 'owner_full',
      sharePercent: 100,
      fixedSurgeryFee: 0,
      permissions: [],
      active: true,
    },
    REAL_CLINIC_STAFF[2],
  ];

  const fixtureSurgery: ImplantSurgeryItem = {
    id: 'srg-coowner-1',
    category: 'fixture_surgery',
    title: 'جراحی کاشت فیکسچر اشترومن ۲ جراح شریک + دستیار دستمزدی',
    patientFee: 27_000_000,
    materialOwnerCost: 5_000_000,
    labCost: 0,
    doctorName: 'دکتر مهدی امیری',
    dateKey: '1405-04-15',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      { id: 'al-1', doctorName: 'دکتر مهدی امیری', role: 'lead_surgeon', mode: 'formula' },
      { id: 'al-2', doctorName: 'دکتر آرش امیری', role: 'co_surgeon', mode: 'formula' },
      {
        id: 'al-3',
        doctorName: 'دکتر سارا راد',
        role: 'assistant',
        mode: 'fixed',
        fixedAmount: 2_000_000,
      },
    ],
  };

  // Gross 27M - 2M fixed assistant = 25M pre-fixture pool; minus ONE 5M fixture = 20M split 10M + 10M
  const row = computeSingleImplantItemShare(fixtureSurgery, coOwnerStaff);
  assert.equal(row.fixtureOwnerCost, 5_000_000);
  assert.equal(row.doctorShares[2].doctorShare, 2_000_000);
  assert.equal(row.doctorShares[0].doctorShare, 10_000_000);
  assert.equal(row.doctorShares[1].doctorShare, 10_000_000);
  assert.equal(row.doctorShare, 22_000_000);
  assert.equal(row.clinicUnallocatedRemainderAfterFixture, 0);

  // Also verify clinic remainder from an associate-only case is NOT doubled across 2 co-owners
  const assocCase: ImplantCase = {
    id: 'imp-assoc-coowner',
    patientId: 'pat-co-1',
    patientName: 'بهرام کاظمی',
    toothPalmer: 'UL 6',
    doctorName: 'دکتر سارا راد',
    brand: 'Biotem',
    surgeryDateKey: '1405-04-16',
    healingDateKey: '1405-07-16',
    impressionDateKey: '1405-08-16',
    labOrderDateKey: '1405-08-18',
    deliveryDateKey: '1405-08-28',
    stage: 'surgery',
    reminderDaysBefore: 2,
    notes: '',
    surgeryItems: [
      {
        id: 'srg-assoc-only',
        category: 'fixture_surgery',
        title: 'کاشت فیکسچر توسط همکار ۵۰٪',
        patientFee: 20_000_000,
        materialOwnerCost: 4_000_000,
        labCost: 0,
        doctorName: 'دکتر سارا راد',
        dateKey: '1405-04-16',
        stageTag: 'surgery',
        done: true,
      },
    ],
  };

  // Associate gets 10M (50% of 20M); clinic remainder after 4M fixture = 6M total (split 3M + 3M, NEVER 6M + 6M)
  const report = computeDoctorSharesReport({
    staff: coOwnerStaff,
    treatments: [],
    implants: [assocCase],
    labOrders: [],
    financials: [],
    scope: 'month',
    perfYear: 1405,
    perfMonth: 4,
  });

  const sumAllDoctorShares = report.reduce((s, r) => s + r.doctorShare, 0);
  const sumAllFixtureBorne = report.reduce((s, r) => s + r.ownerFixtureCostBorne, 0);
  assert.equal(sumAllFixtureBorne, 4_000_000, 'Fixture cost borne must sum to exact 4M across co-owners');
  assert.equal(sumAllDoctorShares, 16_000_000, 'Total distributed shares must equal exact 20M - 4M fixture = 16M');
});

test('MD-REAL-02: Admin-role doctor on explicit percent contract (45%) uses their 45% contract and never hijacks clinic remainder', () => {
  const implantCase: ImplantCase = {
    id: 'imp-admin-pct',
    patientId: 'pat-ap-1',
    patientName: 'سمیرا نادری',
    toothPalmer: 'LR 6',
    doctorName: 'دکتر کاوه تهرانی',
    brand: 'Osstem',
    surgeryDateKey: '1405-04-18',
    healingDateKey: '1405-07-18',
    impressionDateKey: '1405-08-18',
    labOrderDateKey: '1405-08-20',
    deliveryDateKey: '1405-09-01',
    stage: 'surgery',
    reminderDaysBefore: 2,
    notes: '',
    surgeryItems: [
      {
        id: 'srg-ap-1',
        category: 'sinus_lift',
        title: 'سینوس‌لیفت و GBR توسط مدیر درمانی ۴۵٪ + دستیار ثابت',
        patientFee: 20_000_000,
        materialOwnerCost: 0,
        labCost: 0,
        doctorName: 'دکتر کاوه تهرانی',
        dateKey: '1405-04-18',
        stageTag: 'surgery',
        done: true,
        doctorAllocations: [
          { id: 'ap-a1', doctorName: 'دکتر کاوه تهرانی', role: 'lead_surgeon', mode: 'formula' },
          {
            id: 'ap-a2',
            doctorName: 'دکتر سارا راد',
            role: 'assistant',
            mode: 'fixed',
            fixedAmount: 2_000_000,
          },
        ],
      },
    ],
  };

  const trtByAdminPartner: Treatment = {
    id: 'trt-ap-1',
    patientId: 'pat-ap-1',
    patientName: 'سمیرا نادری',
    doctorId: 'st-admin-partner',
    doctorName: 'دکتر کاوه تهرانی',
    toothPalmer: 'LR 5',
    serviceId: 'srv-crown',
    title: 'روکش زیرکونیا',
    basePrice: 10_000_000,
    discount: 0,
    finalPrice: 10_000_000,
    paidAmount: 4_000_000,
    labCost: 2_000_000,
    dateKey: '1405-04-18',
    status: 'completed',
    priceLocked: true,
    notes: '',
  };

  // Sinus lift: Rad fixed 2M, Tehrani formula 45% of 20M = 9M, Clinic owner remainder = 9M (total = 20M)
  // Treatment: 10M - 2M lab = 8M net -> Tehrani 45% = 3.6M, Clinic owner retains 4.4M in P&L
  const report = computeDoctorSharesReport({
    staff: REAL_CLINIC_STAFF,
    treatments: [trtByAdminPartner],
    implants: [implantCase],
    labOrders: [],
    financials: [],
    scope: 'month',
    perfYear: 1405,
    perfMonth: 4,
  });

  const owner = report.find((r) => r.doc.id === 'st-owner-amiri')!;
  const tehrani = report.find((r) => r.doc.id === 'st-admin-partner')!;
  const rad = report.find((r) => r.doc.id === 'st-surgeon-rad')!;

  assert.equal(rad.implantDoctorShare, 2_000_000);
  assert.equal(tehrani.implantDoctorShare, 9_000_000);
  assert.equal(tehrani.ownerShareFromAssociateImplants, 0, 'Associate admin must NOT receive clinic equity remainder');
  assert.equal(tehrani.doctorShare, 12_600_000); // 9M implant + 3.6M treatment
  assert.equal(owner.ownerShareFromAssociateImplants, 9_000_000, 'Primary equity owner receives exact 9M remainder');
  assert.equal(owner.doctorShare, 9_000_000);

  const labOrderForTehrani = {
    id: 'lab-ap-1',
    patientId: 'pat-ap-1',
    patientName: 'سمیرا نادری',
    doctorName: 'دکتر کاوه تهرانی',
    toothPalmer: 'LR 5',
    labName: 'لابراتوار پارس',
    labType: 'fixed' as const,
    workType: 'روکش زیرکونیا',
    shade: 'A2',
    stage: 'sent' as const,
    sendDateKey: '1405-04-18',
    dueDateKey: '1405-04-25',
    receivedDateKey: '',
    cost: 2_000_000,
    patientCharge: 10_000_000,
    paymentStatus: 'unpaid' as const,
    linkedTreatmentId: trtByAdminPartner.id,
    reminderDaysBefore: 1,
    notes: '',
  };
  const labLedger = computePerDoctorLabLedger([labOrderForTehrani], [], [trtByAdminPartner], REAL_CLINIC_STAFF);
  const tehraniLab = labLedger.find((r) => r.doctorName === 'دکتر کاوه تهرانی')!;
  assert.equal(tehraniLab.model, 'percent');
  assert.equal(tehraniLab.totalDoctorDeductionImpact, 900_000);
  assert.equal(tehraniLab.totalOwnerDeductionImpact, 1_100_000);

  const pnl = computeClinicPnLReport({
    periodMode: 'month',
    jy: 1405,
    jm: 4,
    jq: 2,
    periodLabel: 'تیر ۱۴۰۵',
    treatments: [trtByAdminPartner],
    implants: [implantCase],
    labOrders: [],
    financials: [],
    staff: REAL_CLINIC_STAFF,
  });
  // Associate shares in P&L must include Tehrani (12.6M) + Rad (2M) = 14.6M
  assert.equal(pnl.associateDoctorShares, 14_600_000);
});

test('MD-REAL-03: Full multi-stage multi-doctor patient case (2 fixtures + Sinus Lift + GBR + Prosthetic Crown with Lab) reconciles to 1 Toman', () => {
  const fullCase: ImplantCase = {
    id: 'imp-full-real-1',
    patientId: 'pat-real-1',
    patientName: 'حمیدرضا شریفی',
    toothPalmer: 'UR 6، UR 7',
    doctorName: 'دکتر مهدی امیری',
    brand: 'Straumann BLX',
    implantSize: '4.5 × 10 mm',
    fixtureBarcode: '01076133521548291728123110LOT8842',
    stage: 'delivered',
    surgeryDateKey: '1405-01-20',
    healingDateKey: '1405-04-05',
    impressionDateKey: '1405-04-20',
    labOrderDateKey: '1405-04-22',
    deliveryDateKey: '1405-05-05',
    reminderDaysBefore: 2,
    paidAmount: 45_000_000,
    notes: 'جراحی کامل سینوس‌لیفت، GBR، دو فیکسچر اشترومن و روکش زیرکونیا پیچ‌شونده',
    surgeryItems: [
      {
        id: 'st-1-fixtures',
        category: 'fixture_surgery',
        title: 'کاشت ۲ واحد فیکسچر اشترومن BLX',
        patientFee: 44_000_000,
        materialOwnerCost: 11_000_000, // 2 × 5.5M Straumann fixtures paid by clinic owner
        labCost: 0,
        quantity: 2,
        doctorName: 'دکتر مهدی امیری',
        dateKey: '1405-01-20',
        stageTag: 'surgery',
        done: true,
        doctorAllocations: [
          { id: 'f1', doctorName: 'دکتر مهدی امیری', role: 'lead_surgeon', mode: 'formula' },
          { id: 'f2', doctorName: 'دکتر سارا راد', role: 'assistant', mode: 'fixed', fixedAmount: 3_500_000 },
        ],
      },
      {
        id: 'st-2-sinus-gbr',
        category: 'sinus_lift',
        title: 'سینوس‌لیفت باز + GBR + گرفت استخوان و ممبران',
        patientFee: 24_000_000,
        materialOwnerCost: 900_000, // Non-fixture material cost must be zeroed by rule ("فقط فیکسچر با مطب")
        labCost: 0,
        doctorName: 'دکتر سارا راد',
        dateKey: '1405-01-20',
        stageTag: 'surgery',
        done: true,
        doctorAllocations: [
          { id: 's1', doctorName: 'دکتر سارا راد', role: 'lead_surgeon', mode: 'formula' }, // 50% = 12M
          { id: 's2', doctorName: 'دکتر مهدی امیری', role: 'co_surgeon', mode: 'fixed', fixedAmount: 4_000_000 },
          { id: 's3', doctorName: 'دکتر ناهید کریمی', role: 'assistant', mode: 'percent', percent: 10 }, // 2.4M
        ],
      },
      {
        id: 'st-3-crown',
        category: 'prosthetic_crown',
        title: 'قالب‌گیری و تحویل ۲ واحد روکش زیرکونیا ایمپلنت',
        patientFee: 22_000_000,
        materialOwnerCost: 0,
        labCost: 6_000_000, // Net after lab = 16M
        quantity: 2,
        doctorName: 'دکتر ناهید کریمی',
        dateKey: '1405-05-05',
        stageTag: 'delivered',
        done: true,
        doctorAllocations: [
          { id: 'c1', doctorName: 'دکتر ناهید کریمی', role: 'prosthodontist', mode: 'formula' }, // 40% of 16M = 6.4M
          { id: 'c2', doctorName: 'دکتر سارا راد', role: 'assistant', mode: 'fixed', fixedAmount: 1_600_000 },
        ],
      },
    ],
  };

  const econ = computeImplantCaseEconomics(fullCase, REAL_CLINIC_STAFF);
  // Total patient fee = 44M + 24M + 22M = 90M; Paid = 45M -> Remaining patient debt = 45M
  assert.equal(econ.totalPatientFee, 90_000_000);
  assert.equal(econ.performedPatientFee, 90_000_000);
  assert.equal(econ.remainingPatientBalance, 45_000_000);
  assert.equal(econ.totalOwnerFixtureCost, 11_000_000);
  assert.equal(econ.totalLabCost, 6_000_000);

  const report = computeDoctorSharesReport({
    staff: REAL_CLINIC_STAFF,
    treatments: [],
    implants: [fullCase],
    labOrders: [],
    financials: [],
    scope: 'all',
    perfYear: 1405,
    perfMonth: 5,
  });

  // Distributable clinic net = 90M gross - 6M lab - 11M fixture = 73,000,000 exact!
  const totalDistributed = report.reduce((s, r) => s + r.doctorShare, 0);
  assert.equal(totalDistributed, 73_000_000);

  const amiri = report.find((r) => r.doc.id === 'st-owner-amiri')!;
  const rad = report.find((r) => r.doc.id === 'st-surgeon-rad')!;
  const karimi = report.find((r) => r.doc.id === 'st-prostho-karimi')!;

  // Rad: 3.5M (st-1) + 12M (st-2) + 1.6M (st-3) = 17,100,000
  assert.equal(rad.doctorShare, 17_100_000);
  // Karimi: 2.4M (st-2) + 6.4M (st-3) = 8,800,000
  assert.equal(karimi.doctorShare, 8_800_000);
  // Amiri: (44M - 3.5M - 11M fixture = 29.5M) + 4M fixed (st-2) + remainder of st-2 (24M - 18.4M = 5.6M) + remainder of st-3 (16M - 8M = 8M) = 47,100,000
  assert.equal(amiri.doctorShare, 47_100_000);
  assert.equal(amiri.doctorShare + rad.doctorShare + karimi.doctorShare, 73_000_000);
});

test('MD-REAL-04: 150 randomized multi-doctor implant property trials conserve exact money invariant without overflow or negative drift', () => {
  const rng = createDeterministicRng(14051226);
  const modes = ['formula', 'fixed', 'percent'] as const;
  const roles = ['lead_surgeon', 'co_surgeon', 'assistant', 'prosthodontist'] as const;
  const docPool = REAL_CLINIC_STAFF.slice(0, 4);

  for (let trial = 0; trial < 150; trial += 1) {
    const itemCount = 1 + Math.floor(rng() * 4);
    const items: ImplantSurgeryItem[] = [];
    let expectedDistributable = 0;

    for (let k = 0; k < itemCount; k += 1) {
      const isFixture = k === 0;
      const done = rng() > 0.2;
      const patientFee = (8 + Math.floor(rng() * 35)) * 1_000_000;
      const labCost = !isFixture && rng() > 0.5 ? (1 + Math.floor(rng() * 5)) * 1_000_000 : 0;
      const fixtureCost = isFixture ? (3 + Math.floor(rng() * 4)) * 1_000_000 : 500_000;
      const collabCount = 1 + Math.floor(rng() * 3);
      const shuffled = [...docPool].sort(() => rng() - 0.5).slice(0, collabCount);

      const doctorAllocations = shuffled.map((d, idx) => {
        const mode = modes[Math.floor(rng() * modes.length)];
        return {
          id: `t-${trial}-${k}-${idx}`,
          doctorName: d.name,
          role: roles[idx % roles.length],
          mode,
          fixedAmount: mode === 'fixed' ? (1 + Math.floor(rng() * 6)) * 500_000 : undefined,
          percent: mode === 'percent' ? 10 + Math.floor(rng() * 45) : undefined,
        };
      });

      items.push({
        id: `item-${trial}-${k}`,
        category: isFixture ? 'fixture_surgery' : 'gbr_block',
        title: `مرحله ${k + 1}`,
        patientFee,
        materialOwnerCost: fixtureCost,
        labCost,
        doctorName: shuffled[0].name,
        dateKey: '1405-05-10',
        stageTag: 'surgery',
        done,
        doctorAllocations,
      });

      if (done) {
        const netAfterLab = Math.max(0, patientFee - labCost);
        const effFixture = isFixture ? fixtureCost : 0;
        // Note: if non-owners consume > (netAfterLab - effFixture), owner absorbs the fixture excess, so total distributed = max(nonOwnerGranted, netAfterLab - effFixture)
        const row = computeSingleImplantItemShare(items[items.length - 1], REAL_CLINIC_STAFF);
        const isOwnerShare = (docName: string) => {
          const m = REAL_CLINIC_STAFF.find((s) => s.name === docName);
          return !!m && (m.shareModel === 'owner_full' || (m.role === 'admin' && m.shareModel !== 'percent' && m.shareModel !== 'net_half' && m.shareModel !== 'fixed'));
        };
        const nonOwnerGranted = row.doctorShares
          .filter((ds) => !isOwnerShare(ds.doctorName))
          .reduce((s, ds) => s + ds.doctorShare, 0);
        const ownerExplicitOrFormula = row.doctorShares
          .filter((ds) => isOwnerShare(ds.doctorName))
          .reduce((s, ds) => s + ds.doctorShare, 0);
        expectedDistributable +=
          nonOwnerGranted + ownerExplicitOrFormula + row.clinicUnallocatedRemainderAfterFixture;
        assert.ok(row.doctorShare <= netAfterLab, `Doctor share exceeded netAfterLab on trial ${trial}`);
        if (nonOwnerGranted + ownerExplicitOrFormula + effFixture <= netAfterLab) {
          assert.equal(
            nonOwnerGranted + ownerExplicitOrFormula + row.clinicUnallocatedRemainderAfterFixture,
            netAfterLab - effFixture,
            `Exact money conservation violated on trial ${trial} item ${k}`
          );
        }
      }
    }

    const imCase: ImplantCase = {
      id: `case-${trial}`,
      patientId: `pat-${trial}`,
      patientName: `بیمار ${trial}`,
      toothPalmer: 'UR 6',
      doctorName: items[0].doctorName,
      brand: 'Straumann',
      surgeryDateKey: '1405-05-10',
      healingDateKey: '1405-08-10',
      impressionDateKey: '1405-09-10',
      labOrderDateKey: '1405-09-12',
      deliveryDateKey: '1405-09-20',
      stage: 'surgery',
      reminderDaysBefore: 2,
      notes: '',
      surgeryItems: items,
    };

    const report = computeDoctorSharesReport({
      staff: REAL_CLINIC_STAFF,
      treatments: [],
      implants: [imCase],
      labOrders: [],
      financials: [],
      scope: 'all',
      perfYear: 1405,
      perfMonth: 5,
    });
    const reportSum = report.reduce((s, r) => s + r.doctorShare, 0);
    assert.equal(reportSum, expectedDistributable, `Report total mismatch on trial ${trial}`);
  }
});

test('MD-REAL-05: End-to-end Iranian patient financial lifecycle (planned exam -> insurance + discount -> 120% guarantee check -> 6-month installments -> Sayadi endorsement -> guarantee release)', () => {
  const patientId = 'pat-lifecycle-1';
  const patientName = 'فرهاد محمودی';

  // 1. Planned prosthodontics (8M) + Active completed Endo (10M gross - 1M discount = 9M final, 2M complementary insurance -> 7M patient payable, 1M paid on POS)
  // Plus active standalone implant (24M total, 6M paid on visit -> 18M remaining) => Total patient unpaid commitment = (7M - 1M) + 18M = 24M
  const treatments: Treatment[] = [
    {
      id: 'trt-planned-crown',
      patientId,
      patientName,
      doctorId: 'st-prostho-karimi',
      doctorName: 'دکتر ناهید کریمی',
      toothPalmer: 'UL 5',
      serviceId: 'srv-crown',
      title: 'طرح پیشنهادی روکش زیرکونیا',
      basePrice: 8_000_000,
      discount: 0,
      finalPrice: 8_000_000,
      paidAmount: 0,
      labCost: 2_000_000,
      dateKey: '1405-02-05',
      status: 'planned',
      priceLocked: false,
      notes: '',
    },
    {
      id: 'trt-active-endo',
      patientId,
      patientName,
      doctorId: 'st-surgeon-rad',
      doctorName: 'دکتر سارا راد',
      toothPalmer: 'UL 6',
      serviceId: 'srv-endo',
      title: 'عصب‌کشی تخصصی سه کاناله',
      basePrice: 10_000_000,
      discount: 1_000_000,
      finalPrice: 9_000_000,
      insuranceShare: 2_000_000,
      insuranceClaimStatus: 'pending',
      paidAmount: 1_000_000,
      labCost: 0,
      dateKey: '1405-02-05',
      status: 'completed',
      priceLocked: true,
      notes: '',
    },
  ];

  const implants: ImplantCase[] = [
    {
      id: 'imp-lc-1',
      patientId,
      patientName,
      toothPalmer: 'LR 6',
      doctorName: 'دکتر مهدی امیری',
      brand: 'AnyRidge',
      implantSize: '4.0 × 10 mm',
      surgeryDateKey: '1405-02-06',
      healingDateKey: '1405-05-06',
      impressionDateKey: '1405-06-06',
      labOrderDateKey: '1405-06-08',
      deliveryDateKey: '1405-06-20',
      stage: 'surgery',
      totalCost: 24_000_000,
      paidAmount: 6_000_000,
      reminderDaysBefore: 2,
      notes: '',
    },
  ];

  // 2. Patient provides a 30,000,000 Toman 120% Guarantee Check -> max work ceiling = 30M / 1.2 = 25,000,000 Toman
  assert.equal(maxWorkCeilingForGuarantee(30_000_000), 25_000_000);
  const guaranteeCheck: FinancialItem = {
    id: 'fin-guar-30m',
    patientId,
    patientName,
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: '',
    kind: 'guarantee_check',
    title: 'چک ضمانت ۱۲۰٪ بانک ملت',
    amount: 30_000_000,
    issueDateKey: '1405-02-06',
    dueDateKey: '1405-08-06',
    status: 'pending',
    bankName: 'ملت',
    checkNumber: '88442211',
    sayadiId: '1234567890123456',
    reminderDaysBefore: 5,
    notes: '',
  };

  // Current unpaid debt = 6M (endo) + 18M (implant) = 24M <= 25M ceiling!
  const covInitial = evaluatePatientGuaranteeCoverage({
    patientId,
    patientName,
    financials: [guaranteeCheck],
    treatments,
    implants,
  });
  assert.equal(covInitial.maxCoveredPrincipal, 25_000_000);
  assert.equal(covInitial.isExceeded, false);
  assert.equal(covInitial.canReturnGuarantee, false, 'Must block guarantee return while 24M debt is unpaid');

  // Trying to add an extra 5M commitment on top of 24M (29M > 25M ceiling) must be rejected by 120% guarantee rule!
  const overCheck = validateNewCommitmentAgainstGuarantee({
    coverage: covInitial,
    addedDebtOrInstallment: 5_000_000,
  });
  assert.equal(overCheck.ok, false);

  // 3. Convert 19,000,000 into a 6-month installment plan (19,000,000 / 6 -> 3,166,666 × 5 + first month 3,166,670 = exact 19,000,000)
  // and take a 5,000,000 spendable Sayadi check endorsed to Pars Lab!
  const planTotal = 19_000_000;
  const months = 6;
  const baseEach = Math.floor(planTotal / months);
  const rem = planTotal - baseEach * months;
  const installmentItems: FinancialItem[] = Array.from({ length: months }, (_, i) => ({
    id: `fin-inst-${i + 1}`,
    patientId,
    patientName,
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: '',
    kind: 'installment',
    installmentPlanId: 'plan-lc-6m',
    installmentTotalCount: months,
    installmentPaidCount: 0,
    installmentAmountEach: i === 0 ? baseEach + rem : baseEach,
    title: `قسط ${i + 1} از ${months}`,
    amount: i === 0 ? baseEach + rem : baseEach,
    issueDateKey: '1405-02-06',
    dueDateKey: addJalaliMonths('1405-03-06', i),
    status: 'pending',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 3,
    notes: '',
  }));
  assert.equal(installmentItems.reduce((s, x) => s + x.amount, 0), 19_000_000);
  assert.equal(installmentItems[5].dueDateKey, '1405-08-06');

  const spendableCheckCleared: FinancialItem = {
    id: 'fin-chk-5m',
    patientId,
    patientName,
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: 'LR 6',
    kind: 'check',
    title: 'چک صیادی خرج‌شده به لابراتوار پارس',
    amount: 5_000_000,
    issueDateKey: '1405-02-06',
    dueDateKey: '1405-03-01',
    spentDateKey: '1405-03-01',
    endorsedTo: 'لابراتوار پارس',
    status: 'paid',
    sayadiStatus: 'cleared',
    sayadiId: '6543210987654321',
    bankName: 'سامان',
    checkNumber: '771122',
    reminderDaysBefore: 3,
    notes: '',
  };

  // Ledger after 5M check clears: Total charges = 7M (endo patient share) + 24M (implant) = 31M; Paid = 1M + 6M + 5M = 12M -> Balance = 19M
  const ledgerMid = buildPatientRunningLedger({
    treatments,
    implants,
    financials: [guaranteeCheck, ...installmentItems, spendableCheckCleared],
    fallbackDateKey: '1405-03-02',
  });
  assert.equal(ledgerMid.plannedCount, 1);
  assert.equal(ledgerMid.plannedEstimateTotal, 8_000_000);
  assert.equal(ledgerMid.totalInsuranceShare, 2_000_000);
  assert.equal(ledgerMid.totalCharges, 31_000_000);
  assert.equal(ledgerMid.totalPayments, 12_000_000);
  assert.equal(ledgerMid.finalBalance, 19_000_000);

  // 4. All 6 installments are paid via receipts -> patient balance hits 0 -> 120% guarantee check is now eligible for return!
  const paidInstallments = installmentItems.map((it) => ({ ...it, status: 'paid' as const }));
  const installmentReceipts: FinancialItem[] = paidInstallments.map((it, i) => ({
    id: `fin-pay-inst-${i + 1}`,
    patientId,
    patientName,
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: '',
    kind: 'payment',
    paymentMethod: 'card',
    title: `دریافت ${it.title}`,
    amount: it.amount,
    issueDateKey: it.dueDateKey,
    dueDateKey: it.dueDateKey,
    status: 'paid',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    notes: '',
  }));

  const ledgerSettled = buildPatientRunningLedger({
    treatments,
    implants,
    financials: [guaranteeCheck, ...paidInstallments, ...installmentReceipts, spendableCheckCleared],
    fallbackDateKey: '1405-08-10',
  });
  assert.equal(ledgerSettled.finalBalance, 0);

  const covSettled = evaluatePatientGuaranteeCoverage({
    patientId,
    patientName,
    financials: [guaranteeCheck, ...paidInstallments, ...installmentReceipts, spendableCheckCleared],
    treatments,
    implants,
  });
  assert.equal(covSettled.canReturnGuarantee, true, 'Guarantee check must be releasable once debt and installments are 0');
});

test('MD-REAL-06: Clinic Cashflow, Daily Cash Register, POS Ledger, Tax & Moadian wire payload reconcile with zero phantom inflation', () => {
  const posAccount: ClinicBankAccount = {
    id: 'pos-saman-1',
    label: 'کارتخوان سامان پذیرش',
    bankName: 'سامان',
    kind: 'pos',
    terminalId: '884411',
    active: true,
  };

  const treatments: Treatment[] = [
    {
      id: 't-cf-1',
      patientId: 'p-cf-1',
      patientName: 'مهدی رضوانی',
      doctorId: 'st-surgeon-rad',
      doctorName: 'دکتر سارا راد',
      toothPalmer: 'UR 4',
      serviceId: 'srv-endo',
      title: 'درمان ریشه و ترمیم',
      basePrice: 8_500_000,
      discount: 500_000,
      finalPrice: 8_000_000,
      insuranceShare: 1_500_000,
      insuranceClaimStatus: 'pending',
      paidAmount: 4_000_000,
      labCost: 0,
      dateKey: '1405-03-10',
      status: 'completed',
      priceLocked: true,
      notes: '',
    },
  ];

  const financials: FinancialItem[] = [
    {
      id: 'f-pos-pay',
      patientId: 'p-cf-1',
      patientName: 'مهدی رضوانی',
      doctorName: 'دکتر سارا راد',
      toothPalmer: 'UR 4',
      kind: 'payment',
      paymentMethod: 'pos',
      bankAccountId: posAccount.id,
      bankAccountName: posAccount.label,
      title: 'تسویه کارتخوان',
      amount: 2_500_000,
      issueDateKey: '1405-03-10',
      dueDateKey: '1405-03-10',
      status: 'paid',
      bankName: 'سامان',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: '',
    },
    {
      id: 'f-bounced-chk',
      patientId: 'p-cf-2',
      patientName: 'کیوان نادری',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      kind: 'check',
      title: 'چک برگشتی بیمار',
      amount: 9_000_000,
      issueDateKey: '1405-03-01',
      dueDateKey: '1405-03-10',
      status: 'bounced',
      sayadiStatus: 'bounced',
      bankName: 'ملی',
      checkNumber: '900112',
      reminderDaysBefore: 2,
      notes: '',
    },
    {
      id: 'f-guar-hold',
      patientId: 'p-cf-2',
      patientName: 'کیوان نادری',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      kind: 'guarantee_check',
      title: 'چک ضمانت نزد مطب',
      amount: 18_000_000,
      issueDateKey: '1405-03-01',
      dueDateKey: '1405-09-01',
      status: 'pending',
      bankName: 'پاسارگاد',
      checkNumber: '334455',
      reminderDaysBefore: 5,
      notes: '',
    },
    {
      id: 'f-pos-owner-sweep',
      patientId: '',
      patientName: 'حساب شخصی دکتر امیری',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      kind: 'expense',
      subType: 'pos_transfer',
      paymentMethod: 'transfer',
      bankAccountId: posAccount.id,
      bankAccountName: posAccount.label,
      transferToAccount: 'حساب شخصی ملت',
      title: 'انتقال موجودی پوز به حساب مالک',
      amount: 1_000_000,
      issueDateKey: '1405-03-10',
      dueDateKey: '1405-03-10',
      status: 'paid',
      bankName: 'سامان',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: '',
    },
    {
      id: 'f-rent-exp',
      patientId: '',
      patientName: 'اجاره مطب',
      doctorName: '',
      toothPalmer: '',
      kind: 'expense',
      expenseCategory: 'rent',
      paymentMethod: 'transfer',
      title: 'اجاره خرداد ۱۴۰۵',
      amount: 2_000_000,
      issueDateKey: '1405-03-10',
      dueDateKey: '1405-03-10',
      status: 'paid',
      bankName: 'ملت',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: '',
    },
  ];

  const cashflow = computeClinicCashflowSummary({
    treatments,
    implants: [],
    labOrders: [],
    financials,
    staff: REAL_CLINIC_STAFF,
    todayKey: '1405-03-10',
  });

  // Collected = 4M on-visit + 2.5M POS = 6.5M (bounced 9M & guarantee 18M strictly excluded!)
  assert.equal(cashflow.totalCollected, 6_500_000);
  assert.equal(cashflow.todayCollected, 6_500_000);
  assert.equal(cashflow.bouncedTotal, 9_000_000);
  assert.equal(cashflow.heldGuaranteesTotal, 18_000_000);
  // Expenses = 2M rent only (1M pos_transfer excluded!)
  assert.equal(cashflow.totalExpenses, 2_000_000);
  assert.equal(cashflow.netBalance, 4_500_000);
  // Insurance receivable = 1.5M; patient debt = 0 on settled treatment + 9M bounced patient check = 9M
  assert.equal(cashflow.totalInsuranceReceivable, 1_500_000);
  assert.equal(cashflow.totalPatientDebt, 9_000_000);

  const dailyReg = computeDailyCashRegister({
    dateKey: '1405-03-10',
    treatments,
    implants: [],
    financials,
  });
  assert.equal(dailyReg.allExpensesTotal, 2_000_000);

  const posSummary = computePosLedgerSummary({
    accounts: [posAccount],
    treatments: [],
    implants: [],
    financials,
    accountFilterId: posAccount.id,
    periodMode: 'all',
    dateKey: '1405-03-10',
    jy: 1405,
    jm: 3,
  });
  assert.equal(posSummary.totalPosInflowAllTime, 2_500_000);
  assert.equal(posSummary.totalTransferredOutAllTime, 1_000_000);
  assert.equal(posSummary.remainingPosBalanceAllTime, 1_500_000);

  const taxQ1 = computeQuarterlyTaxReport({
    treatments,
    implants: [],
    labOrders: [],
    financials,
    staff: REAL_CLINIC_STAFF,
    jy: 1405,
    quarter: 1,
  });
  assert.equal(taxQ1.grossSales, 8_500_000);
  assert.equal(taxQ1.totalDeductibleCosts, 6_000_000);
  assert.equal(taxQ1.deductibleAssociateShares + taxQ1.deductibleLabCosts + taxQ1.deductibleMaterialsAndFixtures + taxQ1.deductiblePayroll + taxQ1.deductibleRentUtilities + taxQ1.deductibleEquipmentAndTax + taxQ1.deductibleOther, taxQ1.totalDeductibleCosts);

  // Official Moadian Healthcare (0% VAT exempt medical service) payload check
  const moadian = validateAndBuildMoadianPayload({
    clinicMemoryId: 'A1B2C3',
    serialNumber: 1405001n,
    issuedAtMs: 1780315200000n,
    invoiceType: 1,
    subject: 1,
    buyerNationalId: '۰۰۱۳۵۴۲۴۱۹',
    buyerName: 'مهدی رضوانی',
    serviceCode: '۲۳۳۰۰۰۱۰۰۱۰۰۱',
    serviceTitle: 'درمان ریشه تخصصی دندان',
    grossRial: 85_000_000n, // 8.5M Toman = 85M Rial
    discountRial: 5_000_000n,
    vatRatePct: 0,
  });
  assert.equal(moadian.ok, true);
  if (moadian.ok) {
    assert.equal(moadian.netRial, 80_000_000n);
    assert.equal(moadian.vatRial, 0n);
    assert.equal(moadian.totalBillRial, 80_000_000n);
    assert.equal(moadian.payload.header.tinb, '0013542419');
  }
});

test('MD-REAL-07: Real GS1-128 / UDI implant fixture barcode parsing extracts GTIN, Jalali expiry, LOT, and REF accurately', () => {
  const parsed = parseRealMedicalBarcode('(01)08809275123454(17)280630(10)LOT9921(21)SN771');
  assert.equal(parsed.gtin, '08809275123454');
  assert.equal(parsed.lotNumber, 'LOT9921');
  assert.equal(parsed.expiryIso, '2028-06-30');
  assert.ok(
    parsed.expiryJalaliKey && parsed.expiryJalaliKey.startsWith('1407-04-'),
    `Unexpected Jalali expiry: ${parsed.expiryJalaliKey}`
  );
});

test('MD-REAL-08: High-volume production throughput benchmark (5,000 treatments + 1,200 multi-doctor implants + 8,000 financials + 2,500 lab orders) executes within strict SLA', () => {
  const rng = createDeterministicRng(20261226);
  const docPool = REAL_CLINIC_STAFF.slice(0, 4);

  const treatments: Treatment[] = Array.from({ length: 5_000 }, (_, i) => {
    const doc = docPool[i % docPool.length];
    const month = String(1 + (i % 12)).padStart(2, '0');
    const day = String(1 + (i % 28)).padStart(2, '0');
    const price = (2 + (i % 15)) * 1_000_000;
    return {
      id: `bench-trt-${i}`,
      patientId: `bench-pat-${i % 1500}`,
      patientName: `بیمار ${i % 1500}`,
      doctorId: doc.id,
      doctorName: doc.name,
      toothPalmer: `UR ${(i % 7) + 1}`,
      serviceId: 'srv-bench',
      title: i % 3 === 0 ? 'روکش زیرکونیا' : 'عصب‌کشی مولر',
      basePrice: price,
      discount: 0,
      finalPrice: price,
      paidAmount: i % 4 === 0 ? price : Math.round(price / 2),
      labCost: i % 3 === 0 ? 1_800_000 : 0,
      dateKey: `1405-${month}-${day}`,
      status: i % 10 === 0 ? 'planned' : 'completed',
      priceLocked: true,
      notes: '',
    };
  });

  const implants: ImplantCase[] = Array.from({ length: 1_200 }, (_, i) => {
    const lead = docPool[i % docPool.length];
    const asst = docPool[(i + 1) % docPool.length];
    const month = String(1 + (i % 12)).padStart(2, '0');
    const day = String(1 + (i % 28)).padStart(2, '0');
    const dk = `1405-${month}-${day}`;
    return {
      id: `bench-imp-${i}`,
      patientId: `bench-pat-${i % 1500}`,
      patientName: `بیمار ${i % 1500}`,
      toothPalmer: `LL ${(i % 7) + 1}`,
      doctorName: lead.name,
      brand: i % 2 === 0 ? 'Straumann' : 'Biotem',
      surgeryDateKey: dk,
      healingDateKey: dk,
      impressionDateKey: dk,
      labOrderDateKey: dk,
      deliveryDateKey: dk,
      stage: 'surgery',
      totalCost: 28_000_000,
      paidAmount: 14_000_000,
      reminderDaysBefore: 2,
      notes: '',
      surgeryItems: [
        {
          id: `bench-srg-${i}-1`,
          category: 'fixture_surgery',
          title: 'کاشت فیکسچر',
          patientFee: 20_000_000,
          materialOwnerCost: 4_500_000,
          labCost: 0,
          doctorName: lead.name,
          dateKey: dk,
          stageTag: 'surgery',
          done: true,
          doctorAllocations: [
            { id: `ba-${i}-1`, doctorName: lead.name, role: 'lead_surgeon', mode: 'formula' },
            { id: `ba-${i}-2`, doctorName: asst.name, role: 'assistant', mode: 'fixed', fixedAmount: 2_000_000 },
          ],
        },
        {
          id: `bench-srg-${i}-2`,
          category: 'sinus_lift',
          title: 'سینوس‌لیفت',
          patientFee: 8_000_000,
          materialOwnerCost: 0,
          labCost: 0,
          doctorName: asst.name,
          dateKey: dk,
          stageTag: 'surgery',
          done: rng() > 0.25,
        },
      ],
    };
  });

  const labOrders: LabOrder[] = Array.from({ length: 2_500 }, (_, i) => {
    const doc = docPool[i % docPool.length];
    const month = String(1 + (i % 12)).padStart(2, '0');
    return {
      id: `bench-lab-${i}`,
      patientId: `bench-pat-${i % 1500}`,
      patientName: `بیمار ${i % 1500}`,
      toothPalmer: `UL ${(i % 6) + 1}`,
      doctorName: doc.name,
      labName: 'لابراتوار پارس',
      labType: 'fixed',
      workType: 'روکش زیرکونیا',
      shade: 'A2',
      sendDateKey: `1405-${month}-05`,
      dueDateKey: `1405-${month}-12`,
      receivedDateKey: `1405-${month}-11`,
      cost: 1_800_000,
      stage: 'delivered',
      reminderDaysBefore: 1,
      notes: '',
    };
  });

  const financials: FinancialItem[] = Array.from({ length: 8_000 }, (_, i) => {
    const month = String(1 + (i % 12)).padStart(2, '0');
    const day = String(1 + (i % 28)).padStart(2, '0');
    const dk = `1405-${month}-${day}`;
    return {
      id: `bench-fin-${i}`,
      patientId: `bench-pat-${i % 1500}`,
      patientName: `بیمار ${i % 1500}`,
      doctorName: docPool[i % docPool.length].name,
      toothPalmer: '',
      kind: i % 5 === 0 ? 'expense' : i % 4 === 0 ? 'check' : 'payment',
      expenseCategory: i % 5 === 0 ? 'materials' : undefined,
      paymentMethod: 'card',
      title: `تراکنش ${i}`,
      amount: (1 + (i % 8)) * 500_000,
      issueDateKey: dk,
      dueDateKey: dk,
      status: 'paid',
      sayadiStatus: i % 4 === 0 ? 'cleared' : undefined,
      bankName: 'سامان',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: '',
    };
  });

  const t0 = performance.now();
  const cf = computeClinicCashflowSummary({
    treatments,
    implants,
    labOrders,
    financials,
    staff: REAL_CLINIC_STAFF,
    todayKey: '1405-06-15',
  });
  const cashflowMs = performance.now() - t0;

  const t1 = performance.now();
  const shares = computeDoctorSharesReport({
    staff: REAL_CLINIC_STAFF,
    treatments,
    implants,
    labOrders,
    financials,
    scope: 'month',
    perfYear: 1405,
    perfMonth: 6,
  });
  const sharesMs = performance.now() - t1;

  const t2 = performance.now();
  const pnl = computeClinicPnLReport({
    periodMode: 'quarter',
    jy: 1405,
    jm: 6,
    jq: 2,
    periodLabel: 'تابستان ۱۴۰۵',
    treatments,
    implants,
    labOrders,
    financials,
    staff: REAL_CLINIC_STAFF,
  });
  const pnlMs = performance.now() - t2;

  const t3 = performance.now();
  const patLedger = buildPatientRunningLedger({
    treatments: treatments.filter((x) => x.patientId === 'bench-pat-1'),
    implants: implants.filter((x) => x.patientId === 'bench-pat-1'),
    financials: financials.filter((x) => x.patientId === 'bench-pat-1'),
    fallbackDateKey: '1405-12-29',
  });
  const ledgerMs = performance.now() - t3;

  console.log(
    `[PERF-BENCHMARK] 16,700 records -> cashflow=${cashflowMs.toFixed(1)}ms, doctorShares=${sharesMs.toFixed(1)}ms, PnL(Q2)=${pnlMs.toFixed(1)}ms, patientLedger=${ledgerMs.toFixed(2)}ms`
  );

  assert.ok(cf.totalCollected > 0);
  assert.equal(shares.length, 4);
  assert.ok(pnl.totalRevenue > 0);
  assert.ok(patLedger.chronological.length > 0);
  assert.ok(cashflowMs < 500, `Cashflow SLA exceeded: ${cashflowMs.toFixed(1)}ms`);
  assert.ok(sharesMs < 500, `DoctorShares SLA exceeded: ${sharesMs.toFixed(1)}ms`);
  assert.ok(pnlMs < 800, `Quarterly PnL SLA exceeded: ${pnlMs.toFixed(1)}ms`);
  assert.ok(ledgerMs < 50, `PatientLedger SLA exceeded: ${ledgerMs.toFixed(2)}ms`);
});
