import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAppointmentRadiographyRequirement,
  evaluateRadiographyReminderQueue,
  computeRadiographyReminderSchedule,
} from '../src/domain/radiographyReminders.ts';
import {
  isNotificationDueForGlobalDispatch,
  isWithinQuietHours,
} from '../src/utils/globalReminders.ts';
import {
  addInventoryLot,
  deductInventoryFefo,
  transferInventoryBetweenUnits,
  computeInventoryValuation,
  syncInventoryWithLots,
} from '../src/utils/inventoryEngine.ts';
import { validateInventoryDomainRules } from '../src/domain/clinicRules.ts';
import { parseRealMedicalBarcode, resolveGs1Country } from '../src/utils/medicalBarcodeParser.ts';
import { addDaysToJalaliKey } from '../src/utils/jalali.ts';
import type {
  Appointment,
  ClinicNotification,
  ImplantCase,
  InventoryItem,
} from '../src/types/clinic.ts';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const SEED = Number.parseInt(process.env.TEST_SEED || '14050101', 10) || 14050101;

test('M08-REG-001: Radiography matching handles Arabic ي/ك/ZWNJ and skips invalid Jalali dateKey (BUG-M08-001)', () => {
  const implant: Pick<ImplantCase, 'patientId' | 'patientName' | 'surgeryDateKey' | 'healingDateKey'> = {
    patientId: '',
    patientName: 'کیمیا یزدی',
    surgeryDateKey: '1405-10-08',
    healingDateKey: '1405-12-10',
  };
  const healingReq = detectAppointmentRadiographyRequirement(
    {
      patientId: '',
      patientName: 'كيميا\u200cيزدي',
      dateKey: '1405-12-10',
      reason: 'ویزیت بررسی',
      sessionStep: '',
      notes: '',
    },
    [implant]
  );
  assert.equal(healingReq?.kind, 'opg', 'Arabic/ZWNJ name match must trigger OPG healing milestone');

  const surgeryReq = detectAppointmentRadiographyRequirement(
    {
      patientId: '',
      patientName: 'كيميا يزدي',
      dateKey: '1405-10-08',
      reason: 'ویزیت بیمار',
      sessionStep: '',
      notes: '',
    },
    [implant]
  );
  assert.equal(surgeryReq?.kind, 'cbct', 'Arabic/ZWNJ name match must trigger CBCT surgery milestone');

  // Invalid Jalali dateKey skipped safely
  const queue = evaluateRadiographyReminderQueue({
    appointments: [
      {
        id: 'apt-bad',
        patientId: 'p1',
        patientName: 'بیمار تست',
        patientPhone: '09121112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-12-30',
        time: '10:00',
        durationMin: 45,
        reason: 'کاشت ایمپلنت',
        status: 'scheduled',
        reminderDaysBefore: 1,
        notes: '',
      },
    ],
    implants: [],
    todayKey: '1405-12-28',
    nowTimeHHMM: '10:00',
  });
  assert.equal(queue.allDueItems.length, 0);
});

test('M08-REG-002: Global dispatch ignores NaN daysLeft and quiet hours normalize out-of-range hours (BUG-M08-002)', () => {
  const notif: ClinicNotification = {
    id: 'n-nan',
    category: 'check',
    title: 'چک',
    subtitle: '',
    dueDateKey: '1405-10-10',
    daysLeft: Number.NaN,
    reminderDaysBefore: 2,
    urgency: 'urgent',
    targetModule: 'finance',
  };
  assert.equal(isNotificationDueForGlobalDispatch(notif), false);

  // Valid lead window
  assert.equal(isNotificationDueForGlobalDispatch({ ...notif, daysLeft: 2 }), true);
  assert.equal(isNotificationDueForGlobalDispatch({ ...notif, daysLeft: 3 }), false);

  // Quiet hours disabled always returns false; same normalized hours (e.g. 24 == 0) returns false
  assert.equal(isWithinQuietHours({ quietHoursEnabled: false, quietStartHour: 0, quietEndHour: 23 }), false);
  assert.equal(isWithinQuietHours({ quietHoursEnabled: true, quietStartHour: 24, quietEndHour: 0 }), false);
  assert.equal(typeof isWithinQuietHours({ quietHoursEnabled: true, quietStartHour: -2, quietEndHour: 30 }), 'boolean');
});

test('M10-REG-001: Inventory engine prevents negative lots, cross-unit overwrite, unitStock drift, and NaN transfers (BUG-M10-001)', () => {
  const base: InventoryItem = {
    id: 'inv-1',
    name: 'کامپوزیت A2',
    category: 'ترمیمی',
    quantity: 0,
    minQuantity: 2,
    unit: 'سرنگ',
    expiryKey: '1407-01-01',
    supplier: 'پارس دنتال',
    location: 'انبار مرکزی',
  };

  // Negative/NaN lot ignored
  assert.equal(
    addInventoryLot(base, { lotNumber: 'NEG', expiryKey: '1407-01-01', quantity: -5, unitName: 'انبار مرکزی' }).quantity,
    0
  );
  assert.equal(
    addInventoryLot(base, { lotNumber: 'NAN', expiryKey: '1407-01-01', quantity: Number.NaN, unitName: 'انبار مرکزی' }).quantity,
    0
  );

  // Same lot in two different units must keep separate unit locations
  let item = addInventoryLot(base, {
    lotNumber: 'LOT-SHARED',
    expiryKey: '1406-05-01',
    quantity: 3,
    unitCost: 1_000_000,
    unitName: 'انبار مرکزی',
  });
  item = addInventoryLot(item, {
    lotNumber: 'LOT-SHARED',
    expiryKey: '1406-05-01',
    quantity: 2,
    unitCost: 1_000_000,
    unitName: 'یونیت ۱',
  });
  assert.equal(item.quantity, 5);
  assert.equal(item.lots?.length, 2, 'Same lot in different units must stay separated per unit');
  assert.equal(item.unitStock?.['انبار مرکزی'], 3);
  assert.equal(item.unitStock?.['یونیت ۱'], 2);

  // FEFO deduct spanning two units updates BOTH unitStock buckets accurately
  const ded = deductInventoryFefo(item, { quantity: 4, unitName: 'انبار مرکزی' });
  assert.equal(ded.updatedItem.quantity, 1);
  assert.equal(ded.updatedItem.unitStock?.['انبار مرکزی'], 0);
  assert.equal(ded.updatedItem.unitStock?.['یونیت ۱'], 1);
  assert.equal(ded.shortfall, 0);

  // NaN / Infinity transfer rejected cleanly
  assert.equal(transferInventoryBetweenUnits(item, 'انبار مرکزی', 'یونیت ۲', Number.NaN).ok, false);
  assert.equal(transferInventoryBetweenUnits(item, 'انبار مرکزی', 'یونیت ۲', Number.POSITIVE_INFINITY).ok, false);
  assert.equal(transferInventoryBetweenUnits(item, ' ', 'یونیت ۲', 1).ok, false);

  // Valuation ignores negative/NaN cost
  const val = computeInventoryValuation([
    { ...item, unitCost: undefined, lots: [{ id: 'l1', lotNumber: 'A', expiryKey: '1406-05-01', quantity: 2, unitCost: Number.NaN }] },
  ]);
  assert.equal(Number.isFinite(val.totalStockValueToman), true);
  assert.equal(val.totalStockValueToman, 0);
});

test('M08-10K: 10,000 unique deterministic reminder & radiography combinations', () => {
  const TARGET = 10_000;
  const rng = createRng(SEED ^ 0x8080);
  const seen = new Set<string>();
  const todayKey = '1405-10-08';
  const reasons = [
    'کاشت ایمپلنت دندان ۶',
    'بستن هیلینگ ایمپلنت',
    'قالب‌گیری روکش ایمپلنت',
    'کشیدن بخیه جراحی',
    'درمان ریشه و ترمیم',
    'اسکن CBCT کنترل',
    'عکس OPG هیلینگ',
  ];
  const statuses: Appointment['status'][] = ['scheduled', 'confirmed', 'arrived', 'cancelled', 'no_show'];
  let count = 0;

  for (let seq = 0; count < TARGET; seq += 1) {
    const reason = reasons[seq % reasons.length];
    const status = statuses[Math.floor(seq / reasons.length) % statuses.length];
    const dayOffset = (seq % 7) - 2; // -2..+4
    const aptDateKey = addDaysToJalaliKey(todayKey, dayOffset);
    const leadDays = seq % 5;
    const reminderDaysLeft = Math.floor(rng() * 10) - 3;
    const startH = seq % 26; // tests out-of-range normalization too
    const endH = (seq * 3) % 26;
    const isConfirmed = seq % 4 === 0;

    const sig = `${seq}|${reason}|${status}|${aptDateKey}|${leadDays}|${reminderDaysLeft}|${startH}|${endH}|${isConfirmed}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const apt: Appointment = {
      id: `apt-r-${seq}`,
      patientId: `p-${seq % 200}`,
      patientName: seq % 2 === 0 ? 'کیمیا یزدی' : 'كيميا يزدي',
      patientPhone: '09121112233',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت ۱',
      dateKey: aptDateKey,
      time: '10:00',
      durationMin: 45,
      reason,
      status,
      reminderDaysBefore: leadDays,
      notes: '',
    };

    const req = detectAppointmentRadiographyRequirement(apt, []);
    if (reason === 'بستن هیلینگ ایمپلنت') {
      assert.equal(req?.kind, 'opg', 'Healing MUST precede general implant -> OPG');
    } else if (reason === 'قالب‌گیری روکش ایمپلنت' || reason === 'کشیدن بخیه جراحی' || reason === 'درمان ریشه و ترمیم') {
      assert.equal(req, null, 'Purely prosthetic/suture/non-implant skipped unless explicit OPG/CBCT');
    } else if (reason === 'کاشت ایمپلنت دندان ۶' || reason === 'اسکن CBCT کنترل') {
      assert.equal(req?.kind, 'cbct');
    }

    const sched = computeRadiographyReminderSchedule(aptDateKey);
    assert.ok(sched.twoDaysBeforeKey < sched.oneDayBeforeKey);
    assert.ok(sched.oneDayBeforeKey < aptDateKey);

    if (seq % 10 === 0) {
      const q = evaluateRadiographyReminderQueue({
        appointments: [apt],
        implants: [],
        radiographyChecks: isConfirmed
          ? {
              [apt.id]: {
                appointmentId: apt.id,
                appointmentDateKey: aptDateKey,
                kind: req?.kind || 'cbct',
                status: 'confirmed',
                updatedAtKey: '1405-10-08',
              },
            }
          : undefined,
        todayKey,
        nowTimeHHMM: '09:30',
      });
      if (isConfirmed) {
        assert.equal(q.pendingPopupItems.length, 0);
      }
      if (status === 'cancelled' || status === 'no_show' || dayOffset > 2 || dayOffset < -1) {
        assert.equal(q.allDueItems.length, 0);
      }
    }

    const notif: ClinicNotification = {
      id: `not-${seq}`,
      category: 'appointment',
      title: 'یادآور',
      subtitle: '',
      dueDateKey: aptDateKey,
      daysLeft: reminderDaysLeft,
      reminderDaysBefore: leadDays,
      urgency: reminderDaysLeft <= 0 ? 'urgent' : 'soon',
      targetModule: 'appointments',
    };
    assert.equal(isNotificationDueForGlobalDispatch(notif), reminderDaysLeft <= leadDays);
    assert.equal(
      typeof isWithinQuietHours({
        quietHoursEnabled: true,
        quietStartHour: startH,
        quietEndHour: endH,
      }),
      'boolean'
    );

    count += 1;
  }
  assert.equal(seen.size, TARGET);
});

test('M10-10K: 10,000 unique deterministic inventory FEFO, transfer, valuation, and GS1 barcode combinations', () => {
  const TARGET = 10_000;
  const rng = createRng(SEED ^ 0x1010);
  const seen = new Set<string>();
  const units = ['انبار مرکزی', 'یونیت ۱', 'یونیت ۲', 'یونیت ۳'];
  const gs1Prefixes = [
    { gtin: '08809412014010', country: 'کره جنوبی' },
    { gtin: '07612345678901', country: 'سوئیس' },
    { gtin: '06261234567890', country: 'ایران' },
    { gtin: '04001234567890', country: 'آلمان' },
  ];

  let count = 0;
  for (let seq = 0; count < TARGET; seq += 1) {
    const qtyA = 1 + (seq % 15);
    const qtyB = 1 + (Math.floor(seq / 15) % 12);
    const deductQty = 1 + Math.floor(rng() * (qtyA + qtyB + 3));
    const unitA = units[seq % units.length];
    const unitB = units[(seq + 1) % units.length];
    const costA = 50_000 + (seq % 50) * 10_000;
    const costB = 60_000 + (seq % 40) * 15_000;
    const expA = `1406-${String(1 + (seq % 12)).padStart(2, '0')}-01`;
    const expB = `1407-${String(1 + (seq % 12)).padStart(2, '0')}-01`;
    const badQty = seq % 80 === 0;
    const sig = `${seq}|${qtyA}|${qtyB}|${deductQty}|${unitA}|${unitB}|${costA}|${costB}|${expA}|${badQty}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const ruleRes = validateInventoryDomainRules({
      name: `ماده ${seq % 50}`,
      quantity: badQty ? -1 : qtyA,
      minQuantity: 2,
      expiryKey: seq % 150 === 0 ? '1405-12-30' : expA,
    });
    if (badQty || seq % 150 === 0) {
      assert.equal(ruleRes.ok, false);
    } else {
      assert.equal(ruleRes.ok, true);
    }

    let item: InventoryItem = {
      id: `iv-${seq}`,
      name: `فیکسچر/ماده ${seq % 20}`,
      category: 'مصرفی',
      quantity: 0,
      minQuantity: 2,
      unit: 'عدد',
      expiryKey: expA,
      supplier: 'تامین‌کننده',
      location: unitA,
    };
    item = addInventoryLot(item, {
      lotNumber: `LA-${seq}`,
      expiryKey: expA,
      quantity: qtyA,
      unitCost: costA,
      unitName: unitA,
    });
    item = addInventoryLot(item, {
      lotNumber: `LB-${seq}`,
      expiryKey: expB,
      quantity: qtyB,
      unitCost: costB,
      unitName: unitB,
    });

    const totalBefore = qtyA + qtyB;
    assert.equal(item.quantity, totalBefore);
    const synced = syncInventoryWithLots(item);
    assert.equal(synced.expiryKey, expA, 'Earliest expiry lot must surface first (FEFO)');

    // Transfer between distinct units preserves total quantity
    const xfer = transferInventoryBetweenUnits(item, unitA, unitB, Math.min(2, qtyA));
    assert.equal(xfer.ok, true);
    const sumUnitAfter = Object.values(xfer.updatedItem.unitStock || {}).reduce((s, n) => s + n, 0);
    assert.equal(sumUnitAfter, totalBefore);

    // FEFO deduct conserves stock: deducted + remaining === totalBefore & shortfall === max(0, req - totalBefore)
    const ded = deductInventoryFefo(item, deductQty);
    const sumDeducted = ded.deductedLots.reduce((s, l) => s + l.quantity, 0);
    assert.equal(sumDeducted + ded.updatedItem.quantity, totalBefore);
    assert.equal(ded.shortfall, Math.max(0, deductQty - totalBefore));
    assert.ok(ded.updatedItem.quantity >= 0);

    // Stock value exact check
    if (seq % 10 === 0) {
      const val = computeInventoryValuation([item]);
      assert.equal(val.totalStockValueToman, qtyA * costA + qtyB * costB);
      assert.equal(val.totalUnits, totalBefore);
    }

    // Periodic GS1 barcode check
    if (seq % 50 === 0) {
      const sample = gs1Prefixes[(seq / 50) % gs1Prefixes.length];
      const parsed = parseRealMedicalBarcode(`(01)${sample.gtin}(17)280600(10)LOT${seq}`);
      assert.equal(parsed.gtin, sample.gtin);
      assert.equal(parsed.lotNumber, `LOT${seq}`);
      assert.equal(parsed.expiryIso, '2028-06-30', 'GS1 day 00 must resolve to last day of month');
      assert.equal(resolveGs1Country(sample.gtin), sample.country);
    }

    count += 1;
  }
  assert.equal(seen.size, TARGET);
});
