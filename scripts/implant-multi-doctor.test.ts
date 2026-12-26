import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeImplantCaseEconomics,
  computeSingleImplantItemShare,
} from '../src/utils/implantShareCalc.ts';
import { computeDoctorSharesReport } from '../src/utils/financeEngine.ts';
import type { ImplantCase, ImplantSurgeryItem, StaffMember } from '../src/types/clinic.ts';

const STAFF: StaffMember[] = [
  {
    id: 'doc-owner',
    name: 'دکتر مهدی امیری',
    email: 'owner@minadental.ir',
    phone: '09120000001',
    role: 'admin',
    shareModel: 'owner_full',
    sharePercent: 100,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'doc-rad',
    name: 'دکتر سارا راد',
    email: 'rad@minadental.ir',
    phone: '09120000002',
    role: 'doctor',
    shareModel: 'net_half',
    sharePercent: 50,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
  {
    id: 'doc-karimi',
    name: 'دکتر ناهید کریمی',
    email: 'karimi@minadental.ir',
    phone: '09120000003',
    role: 'doctor',
    shareModel: 'percent',
    sharePercent: 40,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
  },
];

function makeBaseCase(items: ImplantSurgeryItem[]): ImplantCase {
  return {
    id: 'imp-test-1',
    patientId: 'pat-1',
    patientName: 'علی رضایی',
    toothPalmer: 'UR 6',
    doctorName: 'دکتر مهدی امیری',
    brand: 'Straumann',
    surgeryDateKey: '1405-03-10',
    healingDateKey: '1405-07-10',
    impressionDateKey: '1405-08-10',
    labOrderDateKey: '1405-08-12',
    deliveryDateKey: '1405-08-25',
    stage: 'surgery',
    reminderDaysBefore: 2,
    notes: '',
    surgeryItems: items,
  };
}

test('single-doctor legacy item keeps 100% backward compatibility', () => {
  const item: ImplantSurgeryItem = {
    id: 's1',
    category: 'fixture_surgery',
    title: 'جراحی کاشت فیکسچر',
    patientFee: 20_000_000,
    materialOwnerCost: 5_000_000,
    labCost: 0,
    doctorName: 'دکتر سارا راد',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
  };

  const row = computeSingleImplantItemShare(item, STAFF);
  assert.equal(row.isMultiDoctor, false);
  assert.equal(row.doctorShares.length, 1);
  assert.equal(row.doctorShare, 10_000_000);
  assert.equal(row.ownerNetShareAfterFixture, 5_000_000);
  assert.equal(row.clinicUnallocatedRemainderAfterFixture, 5_000_000);
});

test('owner (formula) + assistant (fixed wage) on Sinus Lift', () => {
  const sinusLift: ImplantSurgeryItem = {
    id: 'sinus-1',
    category: 'sinus_lift',
    title: 'سینوس‌لیفت باز',
    patientFee: 12_000_000,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: 'دکتر مهدی امیری',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      { id: 'a1', doctorName: 'دکتر مهدی امیری', role: 'lead_surgeon', mode: 'formula' },
      {
        id: 'a2',
        doctorName: 'دکتر سارا راد',
        role: 'assistant',
        mode: 'fixed',
        fixedAmount: 2_000_000,
      },
    ],
  };

  const row = computeSingleImplantItemShare(sinusLift, STAFF);
  assert.equal(row.isMultiDoctor, true);
  assert.equal(row.allocationOverflowAmount, 0);
  assert.equal(row.doctorShares[0].doctorShare, 10_000_000);
  assert.equal(row.doctorShares[1].doctorShare, 2_000_000);
  assert.equal(row.doctorShare, 12_000_000);
  assert.equal(row.clinicUnallocatedRemainderAfterFixture, 0);

  const report = computeDoctorSharesReport({
    staff: STAFF,
    treatments: [],
    implants: [makeBaseCase([sinusLift])],
    labOrders: [],
    financials: [],
    scope: 'all',
    perfYear: 1405,
    perfMonth: 3,
  });

  const ownerRow = report.find((r) => r.doc.id === 'doc-owner')!;
  const radRow = report.find((r) => r.doc.id === 'doc-rad')!;
  assert.equal(ownerRow.implantDoctorShare, 10_000_000);
  assert.equal(ownerRow.ownerShareFromAssociateImplants, 0);
  assert.equal(radRow.implantDoctorShare, 2_000_000);
  assert.equal(ownerRow.doctorShare + radRow.doctorShare, 12_000_000);
});

test('owner (fixed wage) + co-surgeon (formula 50%) on GBR', () => {
  const gbr: ImplantSurgeryItem = {
    id: 'gbr-1',
    category: 'gbr_block',
    title: 'جراحی GBR و گرفت استخوان',
    patientFee: 20_000_000,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: 'دکتر مهدی امیری',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      {
        id: 'b1',
        doctorName: 'دکتر مهدی امیری',
        role: 'assistant',
        mode: 'fixed',
        fixedAmount: 3_000_000,
      },
      { id: 'b2', doctorName: 'دکتر سارا راد', role: 'lead_surgeon', mode: 'formula' },
    ],
  };

  const row = computeSingleImplantItemShare(gbr, STAFF);
  assert.equal(row.doctorShares[0].doctorShare, 3_000_000);
  assert.equal(row.doctorShares[1].doctorShare, 10_000_000);
  assert.equal(row.clinicUnallocatedRemainderAfterFixture, 7_000_000);

  const report = computeDoctorSharesReport({
    staff: STAFF,
    treatments: [],
    implants: [makeBaseCase([gbr])],
    labOrders: [],
    financials: [],
    scope: 'all',
    perfYear: 1405,
    perfMonth: 3,
  });

  const ownerRow = report.find((r) => r.doc.id === 'doc-owner')!;
  const radRow = report.find((r) => r.doc.id === 'doc-rad')!;
  assert.equal(ownerRow.implantDoctorShare, 3_000_000);
  assert.equal(ownerRow.ownerShareFromAssociateImplants, 7_000_000);
  assert.equal(ownerRow.doctorShare, 10_000_000);
  assert.equal(radRow.doctorShare, 10_000_000);
  assert.equal(ownerRow.doctorShare + radRow.doctorShare, 20_000_000);
});

test('both doctors on formula (owner_full + associate net_half) split fairly without double counting', () => {
  const boneGraft: ImplantSurgeryItem = {
    id: 'graft-1',
    category: 'bone_graft',
    title: 'پیوند استخوان و ممبران',
    patientFee: 16_000_000,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: 'دکتر مهدی امیری',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      { id: 'c1', doctorName: 'دکتر مهدی امیری', role: 'lead_surgeon', mode: 'formula' },
      { id: 'c2', doctorName: 'دکتر سارا راد', role: 'co_surgeon', mode: 'formula' },
    ],
  };

  const row = computeSingleImplantItemShare(boneGraft, STAFF);
  assert.equal(row.doctorShares[0].doctorShare, 8_000_000);
  assert.equal(row.doctorShares[1].doctorShare, 8_000_000);
  assert.equal(row.allocationOverflowAmount, 0);
  assert.equal(row.clinicUnallocatedRemainderAfterFixture, 0);
});

test('three doctors on one fixture surgery: lead percent + co-surgeon percent + assistant fixed; fixture deducted once from owner', () => {
  const fixtureItem: ImplantSurgeryItem = {
    id: 'fix-3doc',
    category: 'fixture_surgery',
    title: 'کاشت فیکسچر + سینوس‌لیفت همزمان',
    patientFee: 30_000_000,
    materialOwnerCost: 5_000_000,
    labCost: 0,
    doctorName: 'دکتر مهدی امیری',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      {
        id: 'd1',
        doctorName: 'دکتر مهدی امیری',
        role: 'lead_surgeon',
        mode: 'percent',
        percent: 40,
      },
      {
        id: 'd2',
        doctorName: 'دکتر سارا راد',
        role: 'co_surgeon',
        mode: 'percent',
        percent: 25,
      },
      {
        id: 'd3',
        doctorName: 'دکتر ناهید کریمی',
        role: 'assistant',
        mode: 'fixed',
        fixedAmount: 2_500_000,
      },
    ],
  };

  const econ = computeImplantCaseEconomics(makeBaseCase([fixtureItem]), STAFF);
  assert.equal(econ.totalOwnerFixtureCost, 5_000_000);
  assert.equal(econ.perDoctor['دکتر مهدی امیری'].doctorShare, 12_000_000);
  assert.equal(econ.perDoctor['دکتر سارا راد'].doctorShare, 7_500_000);
  assert.equal(econ.perDoctor['دکتر ناهید کریمی'].doctorShare, 2_500_000);
  assert.equal(econ.itemRows[0].clinicUnallocatedRemainderAfterFixture, 3_000_000); // 30M - 22M - 5M fixture

  const report = computeDoctorSharesReport({
    staff: STAFF,
    treatments: [],
    implants: [makeBaseCase([fixtureItem])],
    labOrders: [],
    financials: [],
    scope: 'all',
    perfYear: 1405,
    perfMonth: 3,
  });

  const ownerRow = report.find((r) => r.doc.id === 'doc-owner')!;
  const radRow = report.find((r) => r.doc.id === 'doc-rad')!;
  const karimiRow = report.find((r) => r.doc.id === 'doc-karimi')!;

  assert.equal(ownerRow.ownerFixtureCostBorne, 5_000_000); // Never double-counted across 3 docs!
  assert.equal(ownerRow.doctorShare, 15_000_000); // 12M lead + 3M clinic remainder after fixture
  assert.equal(radRow.doctorShare, 7_500_000);
  assert.equal(karimiRow.doctorShare, 2_500_000);
  assert.equal(ownerRow.doctorShare + radRow.doctorShare + karimiRow.doctorShare, 25_000_000); // 30M - 5M fixture
});

test('pending stage (done: false) yields 0 confirmed share for all collaborators', () => {
  const crownPending: ImplantSurgeryItem = {
    id: 'crn-pending',
    category: 'prosthetic_crown',
    title: 'روکش نهایی ایمپلنت',
    patientFee: 14_000_000,
    materialOwnerCost: 0,
    labCost: 4_000_000,
    doctorName: 'دکتر سارا راد',
    dateKey: '1405-08-25',
    stageTag: 'delivered',
    done: false,
    doctorAllocations: [
      { id: 'p1', doctorName: 'دکتر سارا راد', role: 'prosthodontist', mode: 'formula' },
      {
        id: 'p2',
        doctorName: 'دکتر ناهید کریمی',
        role: 'assistant',
        mode: 'fixed',
        fixedAmount: 1_500_000,
      },
    ],
  };

  const row = computeSingleImplantItemShare(crownPending, STAFF);
  assert.equal(row.netAfterLab, 10_000_000);
  assert.equal(row.doctorShare, 0);
  assert.equal(row.doctorShares[0].doctorShare, 0);
  assert.equal(row.doctorShares[0].projectedDoctorShareWhenDone, 5_000_000);
  assert.equal(row.doctorShares[1].doctorShare, 0);
  assert.equal(row.doctorShares[1].projectedDoctorShareWhenDone, 1_500_000);
});

test('over-allocation clamps safely to netAfterLab and reports exact overflow amount', () => {
  const overAllocated: ImplantSurgeryItem = {
    id: 'over-1',
    category: 'sinus_lift',
    title: 'سینوس‌لیفت با سرریز تخصیص',
    patientFee: 10_000_000,
    materialOwnerCost: 0,
    labCost: 0,
    doctorName: 'دکتر سارا راد',
    dateKey: '1405-03-10',
    stageTag: 'surgery',
    done: true,
    doctorAllocations: [
      {
        id: 'o1',
        doctorName: 'دکتر سارا راد',
        role: 'lead_surgeon',
        mode: 'fixed',
        fixedAmount: 7_000_000,
      },
      {
        id: 'o2',
        doctorName: 'دکتر ناهید کریمی',
        role: 'co_surgeon',
        mode: 'fixed',
        fixedAmount: 5_000_000,
      },
    ],
  };

  const row = computeSingleImplantItemShare(overAllocated, STAFF);
  assert.equal(row.totalRequestedDoctorsShare, 12_000_000);
  assert.equal(row.allocationOverflowAmount, 2_000_000);
  assert.equal(row.doctorShares[0].doctorShare, 7_000_000);
  assert.equal(row.doctorShares[0].wasClamped, false);
  assert.equal(row.doctorShares[1].doctorShare, 3_000_000);
  assert.equal(row.doctorShares[1].wasClamped, true);
  assert.equal(row.doctorShare, 10_000_000);
});
