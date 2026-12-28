import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateImplantDomainRules,
  validateLabOrderDomainRules,
  normalizePersianTextPure,
} from '../src/domain/clinicRules.ts';
import { validateStateTransition } from '../src/domain/stateMachines.ts';
import {
  IMPLANT_STAGE_ORDER,
  buildConsolidatedFixtureRows,
  validateImplantDraft,
  validateCrownStageTransition,
} from '../src/utils/implantDomain.ts';
import {
  computeSingleImplantItemShare,
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
  computeImplantPricingBreakdown,
  distributeCombinedFeeAcrossItems,
} from '../src/utils/implantShareCalc.ts';
import type {
  ImplantCase,
  ImplantStage,
  ImplantSurgeryItem,
  LabOrder,
  LabStage,
  StaffMember,
} from '../src/types/clinic.ts';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const SEED = Number.parseInt(process.env.TEST_SEED || '14050101', 10) || 14050101;

const BASE_STAFF: StaffMember[] = [
  {
    id: 'st-owner',
    name: 'دکتر مهدی امیری',
    email: 'owner@minadental.local',
    phone: '09121112233',
    role: 'admin',
    shareModel: 'owner_full',
    sharePercent: 100,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-doc-half',
    name: 'دکتر کیمیا یزدی',
    email: 'kimia@minadental.local',
    phone: '09122223344',
    role: 'doctor',
    shareModel: 'net_half',
    sharePercent: 50,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-doc-pct',
    name: 'دکتر علی کریمی',
    email: 'ali@minadental.local',
    phone: '09123334455',
    role: 'doctor',
    shareModel: 'percent',
    sharePercent: 40,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'st-doc-fixed',
    name: 'دکتر سارا نادری',
    email: 'sara@minadental.local',
    phone: '09124445566',
    role: 'doctor',
    shareModel: 'fixed',
    sharePercent: 0,
    fixedSurgeryFee: 4_000_000,
    permissions: [],
    active: true,
  },
];

test('M06-REG-001: Arabic ي/ك/ZWNJ doctor names never misclassify associate as owner_full (BUG-M06-001)', () => {
  const item: ImplantSurgeryItem = {
    id: 'imp-it-arabic-1',
    category: 'fixture_surgery',
    title: 'پکیج کامل ایمپلنت استراومن',
    doctorName: 'دكتر\u200cكيميا\u200cيزدي',
    patientFee: 18_000_000,
    materialOwnerCost: 5_000_000,
    labCost: 0,
    dateKey: '1405-10-08',
    stageTag: 'surgery',
    done: true,
  };
  const row = computeSingleImplantItemShare(item, BASE_STAFF);
  assert.equal(row.doctorShare, 9_000_000, 'Associate net_half must get 50% (9M), NOT owner 100%-fixture (13M)');
  assert.equal(row.ownerFixtureOrMaterialCost, 5_000_000, 'Fixture cost stays 100% on clinic/owner');
  assert.equal(row.ownerNetShareAfterFixture, 4_000_000, 'Owner net = 18M - 9M - 5M = 4M');

  const nanRow = computeSingleImplantItemShare(
    {
      ...item,
      materialOwnerCost: Number.NaN,
      labCost: Number.POSITIVE_INFINITY,
    },
    BASE_STAFF
  );
  assert.equal(Number.isFinite(nanRow.ownerFixtureOrMaterialCost), true);
  assert.equal(Number.isFinite(nanRow.ownerNetShareAfterFixture), true);
  assert.equal(Number.isFinite(nanRow.doctorShare), true);
});

test('M06-REG-002: All 7 official ImplantStage and 5 LabStage values work in FSM (BUG-M06-002)', () => {
  for (let i = 0; i < IMPLANT_STAGE_ORDER.length; i += 1) {
    const cur = IMPLANT_STAGE_ORDER[i];
    assert.equal(validateStateTransition('implant', cur, cur).ok, true, `Self transition ${cur}`);
    if (i + 1 < IMPLANT_STAGE_ORDER.length) {
      const next = IMPLANT_STAGE_ORDER[i + 1];
      assert.equal(
        validateStateTransition('implant', cur, next).ok,
        true,
        `Forward transition ${cur} -> ${next}`
      );
    }
  }
  assert.equal(validateStateTransition('implant', 'delivered', 'planned').ok, false);
  assert.equal(validateStateTransition('implant', 'surgery', 'osseointegration').ok, true);
  assert.equal(validateStateTransition('implant', 'impression', 'lab').ok, true);
  assert.equal(validateStateTransition('implant', 'lab', 'delivered').ok, true);

  const labStages: LabStage[] = ['impression', 'sent', 'try_in', 'received', 'delivered'];
  for (let i = 0; i < labStages.length - 1; i += 1) {
    assert.equal(
      validateStateTransition('labOrder', labStages[i], labStages[i + 1]).ok,
      true,
      `Lab forward ${labStages[i]} -> ${labStages[i + 1]}`
    );
  }
  assert.equal(validateStateTransition('labOrder', 'delivered', 'cancelled').ok, false);
});

test('M07-REG-001: Lab order validation rejects chronological reversals, decimals, and oversized text (BUG-M07-001)', () => {
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'زهرا محمدی',
      workType: 'روکش زیرکونیا',
      cost: 2_500_000,
      sendDateKey: '1405-10-10',
      dueDateKey: '1405-10-08',
    }).ok,
    false
  );
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'زهرا محمدی',
      workType: 'روکش زیرکونیا',
      cost: 2_500_000,
      sendDateKey: '1405-10-10',
      receivedDateKey: '1405-10-09',
    }).ok,
    false
  );
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'زهرا محمدی',
      workType: 'روکش زیرکونیا',
      cost: 2_500_000.5,
      sendDateKey: '1405-10-10',
      dueDateKey: '1405-10-15',
    }).ok,
    false
  );
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'زهرا محمدی',
      workType: 'روکش زیرکونیا',
      cost: 2_500_000,
      sendDateKey: '1405-10-10',
      dueDateKey: '1405-10-10',
      receivedDateKey: '1405-10-14',
    }).ok,
    true
  );

  // Per-doctor lab ledger merges Arabic ي/ك doctor spellings into 1 entry
  const ledgers = computePerDoctorLabLedger(
    [
      {
        id: 'lab-1',
        patientId: 'p-1',
        patientName: 'علی رضایی',
        toothPalmer: 'UR6',
        doctorName: 'دکتر کیمیا یزدی',
        labName: 'لابراتوار پارس',
        labType: 'fixed',
        workType: 'روکش زیرکونیا',
        shade: 'A2',
        sendDateKey: '1405-10-05',
        dueDateKey: '1405-10-12',
        receivedDateKey: '',
        cost: 2_400_000,
        stage: 'sent',
        reminderDaysBefore: 1,
        notes: '',
      },
      {
        id: 'lab-2',
        patientId: 'p-2',
        patientName: 'مینا سعیدی',
        toothPalmer: 'UL4',
        doctorName: 'دكتر كيميا يزدي',
        labName: 'لابراتوار پارس',
        labType: 'fixed',
        workType: 'اباتمنت کاستوم',
        shade: 'A1',
        sendDateKey: '1405-10-06',
        dueDateKey: '1405-10-13',
        receivedDateKey: '',
        cost: 1_600_000,
        stage: 'try_in',
        reminderDaysBefore: 1,
        notes: '',
      },
    ],
    [],
    BASE_STAFF
  );
  const kimiaEntries = ledgers.filter(
    (s) => normalizePersianTextPure(s.doctorName) === normalizePersianTextPure('دکتر کیمیا یزدی')
  );
  assert.equal(kimiaEntries.length, 1, 'Arabic & Persian doctor spellings must merge into 1 ledger');
  assert.equal(kimiaEntries[0].totalLabSettlementCost, 4_000_000);
  assert.equal(kimiaEntries[0].totalDoctorDeductionImpact, 2_000_000);
});

test('M06-10K: 10,000 unique deterministic implant combinations (share, fixture isolation, multi-unit, validation)', () => {
  const TARGET = 10_000;
  const rng = createRng(SEED ^ 0x6060);
  const seen = new Set<string>();
  const brands = ['Straumann', 'Dentium', 'Osstem', 'Nobel', 'BioHorizons', 'DIO'];
  const doctorVariants = [
    'دکتر مهدی امیری',
    'دکتر کیمیا یزدی',
    'دكتر كيميا يزدي',
    'دکتر علی کریمی',
    'دکتر سارا نادری',
  ];
  const teeth = ['UR1', 'UR3', 'UR6', 'UL2', 'UL6', 'LR6', 'LL6', 'LR4'];
  const categories: ImplantSurgeryItem['category'][] = [
    'fixture_surgery',
    'healing_stage',
    'bone_graft',
    'sinus_lift',
    'prosthetic_stage',
  ];

  let count = 0;
  for (let seq = 0; count < TARGET; seq += 1) {
    const brand = brands[seq % brands.length];
    const stage = IMPLANT_STAGE_ORDER[Math.floor(seq / brands.length) % IMPLANT_STAGE_ORDER.length];
    const doc = doctorVariants[Math.floor(rng() * doctorVariants.length)];
    const tooth = teeth[Math.floor(rng() * teeth.length)];
    const unitCount = 1 + (seq % 4);
    const cat = categories[seq % categories.length];
    const pkgFee = seq % 50 === 0 ? 0 : 12_000_000 + (seq % 200) * 150_000;
    const fixtureCost = seq % 50 === 1 ? 0 : 3_500_000 + (seq % 120) * 50_000;
    const labCost = cat === 'prosthetic_stage' ? 1_800_000 + (seq % 50) * 40_000 : 0;
    const crownFee = stage === 'lab' || stage === 'delivered' ? (seq % 40 === 0 ? 0 : 6_000_000 + (seq % 30) * 200_000) : 0;
    const done = seq % 3 !== 0;

    const sig = `${seq}|${brand}|${stage}|${doc}|${tooth}|${unitCount}|${cat}|${pkgFee}|${fixtureCost}|${labCost}|${crownFee}|${done}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    // 1. Draft + domain validation
    const draft = validateImplantDraft({
      hasPatient: true,
      toothPalmer: tooth,
      brand,
      doctorName: doc,
      surgeryDateKey: '1405-10-08',
      stage,
      packageBaseFee: pkgFee,
      fixtureOwnerCost: fixtureCost,
      crownFee,
      warrantyStatus: seq % 90 === 0 ? 'reimplanted_warranty' : 'active',
    });
    if (seq % 90 !== 0 && (pkgFee <= 0 || fixtureCost <= 0)) {
      assert.equal(draft.valid, false);
    }
    if ((stage === 'lab' || stage === 'delivered') && crownFee <= 0) {
      assert.equal(draft.valid, false);
      assert.equal(validateCrownStageTransition({ targetStage: stage, crownTotalFee: crownFee }).valid, false);
    }

    const domRes = validateImplantDomainRules({
      patientId: `p-${seq % 500}`,
      patientName: `بیمار آزمایشی ${seq % 500}`,
      brand,
      toothPalmer: tooth,
      placementDateKey: seq % 200 === 0 ? '1405-12-30' : '1405-10-08', // 1405 is non-leap
      totalCost: pkgFee + crownFee,
    });
    if (seq % 200 === 0) {
      assert.equal(domRes.ok, false, '1405-12-30 invalid non-leap Jalali date must fail');
    } else {
      assert.equal(domRes.ok, true);
    }

    // 2. Consolidated fixture rows strictly isolate ownerFixtureCost on index 0
    const units = Array.from({ length: unitCount }, (_, idx) => ({
      toothPalmer: teeth[(idx + seq) % teeth.length],
      brand,
    }));
    const fixRows = buildConsolidatedFixtureRows({
      units,
      combinedPackageFee: pkgFee,
      combinedFixtureOwnerCost: fixtureCost,
      doctorName: doc,
      surgeryDateKey: '1405-10-08',
    });
    const sumFee = fixRows.reduce((s, r) => s + r.patientFee, 0);
    const sumOwnerCost = fixRows.reduce((s, r) => s + r.materialOwnerCost, 0);
    assert.equal(sumFee, pkgFee, 'Zero rounding drift on distributed package fee');
    assert.equal(sumOwnerCost, fixtureCost, 'Owner fixture cost must never double-count across multi-unit rows');
    for (let idx = 1; idx < fixRows.length; idx += 1) {
      assert.equal(fixRows[idx].materialOwnerCost, 0);
    }

    // 3. Share calculation invariants: no NaN, fixture isolated strictly to fixture_surgery, pending work = 0 share
    const singleItem: ImplantSurgeryItem = {
      id: `sit-${seq}`,
      category: cat,
      title: `مرحله ${cat}`,
      doctorName: doc,
      patientFee: pkgFee,
      materialOwnerCost: fixtureCost,
      labCost,
      dateKey: '1405-10-08',
      stageTag: stage,
      done,
    };
    const share = computeSingleImplantItemShare(singleItem, BASE_STAFF);
    assert.equal(Number.isFinite(share.doctorShare), true);
    assert.equal(Number.isFinite(share.ownerNetShareAfterFixture), true);
    if (!done) {
      assert.equal(share.doctorShare, 0, 'Pending unperformed item must never earn doctor share');
      assert.equal(share.ownerNetShareAfterFixture, 0);
    }
    if (cat !== 'fixture_surgery') {
      assert.equal(share.ownerFixtureOrMaterialCost, 0, 'Only fixture_surgery carries owner fixture cost');
    }

    // Periodic full case economics + distribute check
    if (seq % 20 === 0) {
      const distributed = distributeCombinedFeeAcrossItems(
        fixRows,
        (it) => it.category === 'fixture_surgery',
        pkgFee + 12345
      );
      assert.equal(
        distributed.reduce((s, r) => s + r.patientFee, 0),
        pkgFee + 12345
      );
      const breakdown = computeImplantPricingBreakdown(fixRows);
      assert.equal(breakdown.totalWithoutCrown, pkgFee);
      const imCase: ImplantCase = {
        id: `im-${seq}`,
        patientId: `p-${seq % 100}`,
        patientName: 'بیمار نمونه',
        toothPalmer: tooth,
        doctorName: doc,
        brand,
        surgeryDateKey: '1405-10-08',
        healingDateKey: '1406-01-10',
        impressionDateKey: '1406-01-20',
        labOrderDateKey: '1406-01-22',
        deliveryDateKey: '1406-01-30',
        surgeryItems: fixRows,
        stage: stage as ImplantStage,
        reminderDaysBefore: 2,
        notes: '',
      };
      const econ = computeImplantCaseEconomics(imCase, BASE_STAFF);
      assert.equal(econ.totalOwnerFixtureCost, fixtureCost);
      assert.equal(econ.totalPatientFee, pkgFee);
    }

    count += 1;
  }
  assert.equal(seen.size, TARGET);
});

test('M07-10K: 10,000 unique deterministic lab order combinations (dates, cost, FSM, doctor ledger)', () => {
  const TARGET = 10_000;
  const rng = createRng(SEED ^ 0x7070);
  const seen = new Set<string>();
  const labStages: Array<LabStage | 'remake' | 'cancelled'> = [
    'impression',
    'sent',
    'try_in',
    'received',
    'delivered',
    'remake',
    'cancelled',
  ];
  const workTypes = ['روکش زیرکونیا', 'پروتز متحرک', 'لمینت سرامیکی', 'اباتمنت کاستوم', 'نایت‌گارد'];
  const doctorVariants = ['دکتر مهدی امیری', 'دکتر کیمیا یزدی', 'دكتر كيميا يزدي', 'دکتر علی کریمی'];

  let count = 0;
  for (let seq = 0; count < TARGET; seq += 1) {
    const workType = workTypes[seq % workTypes.length];
    const fromStage = labStages[Math.floor(rng() * labStages.length)];
    const toStage = labStages[Math.floor(rng() * labStages.length)];
    const doc = doctorVariants[Math.floor(rng() * doctorVariants.length)];
    const sendDay = 1 + (seq % 28);
    const sendDateKey = `1405-10-${String(sendDay).padStart(2, '0')}`;
    const dueOffset = (seq % 10) - 2; // -2..-1 invalid due before send
    const dueDay = sendDay + dueOffset;
    const dueDateKey =
      dueDay >= 1 && dueDay <= 30 ? `1405-10-${String(dueDay).padStart(2, '0')}` : '1405-11-05';
    const costMode = seq % 50;
    const cost = costMode === 0 ? -100_000 : costMode === 1 ? 1_200_000.25 : 800_000 + (seq % 90) * 50_000;
    const patientName = costMode === 2 ? '' : `بیمار لاب ${seq % 400}`;

    const sig = `${seq}|${workType}|${fromStage}|${toStage}|${doc}|${sendDateKey}|${dueDateKey}|${cost}|${patientName}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const res = validateLabOrderDomainRules({
      patientName,
      workType,
      cost,
      sendDateKey,
      dueDateKey,
    });
    const expectedInvalid =
      !patientName ||
      cost < 0 ||
      !Number.isSafeInteger(cost) ||
      dueDateKey < sendDateKey;
    assert.equal(res.ok, !expectedInvalid, `Mismatch on seq=${seq} (${sig})`);

    const fsm = validateStateTransition('labOrder', fromStage, toStage);
    assert.equal(typeof fsm.ok, 'boolean');
    if (fromStage === 'delivered' && toStage === 'cancelled') {
      assert.equal(fsm.ok, false);
    }

    if (seq % 100 === 0 && res.ok && (fromStage === 'sent' || fromStage === 'received' || fromStage === 'delivered')) {
      const order: LabOrder = {
        id: `lo-${seq}`,
        patientId: `p-${seq}`,
        patientName,
        toothPalmer: 'UR6',
        doctorName: doc,
        labName: 'لابراتوار تهران',
        labType: 'fixed',
        workType,
        shade: 'A2',
        sendDateKey,
        dueDateKey,
        receivedDateKey: '',
        cost,
        stage: fromStage,
        reminderDaysBefore: 1,
        paymentStatus: seq % 200 === 0 ? 'paid' : 'unpaid',
        notes: '',
      };
      const ledger = computePerDoctorLabLedger([order], [], BASE_STAFF);
      const totalSettlement = ledger.reduce((s, d) => s + d.totalLabSettlementCost, 0);
      assert.equal(totalSettlement, cost);
    }

    count += 1;
  }
  assert.equal(seen.size, TARGET);
});
