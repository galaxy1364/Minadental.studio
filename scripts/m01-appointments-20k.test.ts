import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkAppointmentDomainRules,
  isAppointmentActiveStatus,
  isLeapJalaliYearPure,
  isValidJalaliDateKeyPure,
  normalizeJalaliDateKey,
  normalizePersianTextPure,
  parseTimeToMinutesPure,
  toAsciiDigitsPure,
  validateAppointmentMandatoryFields,
} from '../src/domain/clinicRules.ts';
import {
  buildMultiSessionPlan,
  inferRecommendedProtocolForReason,
  type MultiSessionProtocolId,
} from '../src/utils/multiSessionPlanner.ts';
import type { Appointment, DoctorIntradayBlock, DoctorShiftSchedule } from '../src/types/clinic.ts';

const SEED = Number(process.env.TEST_SEED || '14050101') >>> 0;

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toPersianDigitsLocal(str: string): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/\d/g, (d) => map[Number(d)] ?? d);
}

function toArabicDigitsLocal(str: string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return str.replace(/\d/g, (d) => map[Number(d)] ?? d);
}

function formatHHMM(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function clampDur(raw?: number): number {
  const n = Number(raw);
  return Math.max(15, Math.min(240, Math.round(Number.isFinite(n) && n > 0 ? n : 45)));
}

const SYNTHETIC_PATIENTS = [
  { id: 'syn-p1', fa: 'سارا محمدی‌زاده', ar: 'سارا محمدي\u200cزاده', ph: '09990000101' },
  { id: 'syn-p2', fa: 'امیرعلی کاظمی', ar: 'اميرعلي كاظمي', ph: '09990000102' },
  { id: 'syn-p3', fa: 'نگار کریمی', ar: 'نگار كريمي', ph: '09990000103' },
  { id: 'syn-p4', fa: 'رضا یوسفی', ar: 'رضا يوسفي', ph: '09990000104' },
  { id: 'syn-p5', fa: 'مینا جلالی', ar: 'مينا جلالي', ph: '09990000105' },
  { id: 'syn-p6', fa: 'کیان رحیمی', ar: 'كيان رحيمي', ph: '09990000106' },
];

const DOCTORS = [
  { fa: 'دکتر آرش کریمی', ar: 'دكتر آرش كريمي' },
  { fa: 'دکتر لیلا یوسفی', ar: 'دكتر ليلا يوسفي' },
  { fa: 'دکتر مهدی کاظمی', ar: 'دكتر مهدي كاظمي' },
];

const UNITS = [
  { fa: 'یونیت ۱', ar: 'يونيت ١' },
  { fa: 'یونیت ۲', ar: 'يونيت ٢' },
  { fa: 'یونیت ۳', ar: 'يونيت ٣' },
];

const STATUSES = ['scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show', 'waitlist'] as const;

const PROTOCOLS: MultiSessionProtocolId[] = [
  'endo_crown',
  'implant_full',
  'prosthesis_crown',
  'ortho_monthly',
  'custom_interval',
];

const REASONS = [
  'عصب‌کشی دندان آسیاب',
  'کاشت ایمپلنت فک بالا',
  'تراش و قالب‌گیری روکش زیرکونیا',
  'تنظیم ماهانه ارتودنسی',
  'جرم‌گیری و بروساژ دوره‌ای',
];

const STANDARD_SLOTS = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
  '17:00', '17:30', '18:00', '18:30', '19:00',
];

test('M01-REG-001: prevents Arabic ي/ك and ZWNJ bypass on patient, doctor, and unit conflict checks', () => {
  const existing = {
    id: 'apt-ex-1',
    patientId: 'p-100',
    patientName: 'امیرعلی کاظمی',
    patientPhone: '09991112233',
    doctorName: 'دکتر آرش کریمی',
    unitName: 'یونیت ۱',
    dateKey: '1405-02-10',
    time: '10:00',
    durationMin: 45,
    status: 'scheduled',
  };

  // Same patient using Arabic ي/ك & different ID/phone must still trigger CONFLICT_PATIENT_SAME_DAY
  const samePatientArabic = checkAppointmentDomainRules(
    {
      id: 'apt-new-1',
      patientName: 'اميرعلي كاظمي',
      patientPhone: '',
      doctorName: 'دکتر لیلا یوسفی',
      unitName: 'یونیت ۲',
      dateKey: '۱۴۰۵/۰۲/۱۰',
      time: '۱۵:۰۰',
      durationMin: 30,
      status: 'scheduled',
    },
    [existing]
  );
  assert.equal(samePatientArabic.ok, false);
  if (!samePatientArabic.ok) assert.equal(samePatientArabic.code, 'CONFLICT_PATIENT_SAME_DAY');

  // Same doctor using Arabic ك/ي at overlapping minute must trigger CONFLICT_DOCTOR_OVERLAP
  const sameDocArabic = checkAppointmentDomainRules(
    {
      id: 'apt-new-2',
      patientId: 'p-200',
      patientName: 'بیمار آزمایشی دوم',
      patientPhone: '09994445566',
      doctorName: 'دكتر آرش كريمي',
      unitName: 'یونیت ۲',
      dateKey: '1405-02-10',
      time: '10:44',
      durationMin: 30,
      status: 'scheduled',
    },
    [existing]
  );
  assert.equal(sameDocArabic.ok, false);
  if (!sameDocArabic.ok) assert.equal(sameDocArabic.code, 'CONFLICT_DOCTOR_OVERLAP');

  // Same unit using Arabic ي & digit at overlapping minute must trigger CONFLICT_UNIT_OVERLAP
  const sameUnitArabic = checkAppointmentDomainRules(
    {
      id: 'apt-new-3',
      patientId: 'p-300',
      patientName: 'بیمار آزمایشی سوم',
      patientPhone: '09997778899',
      doctorName: 'دکتر لیلا یوسفی',
      unitName: 'يونيت ١',
      dateKey: '1405-02-10',
      time: '10:30',
      durationMin: 30,
      status: 'scheduled',
    },
    [existing]
  );
  assert.equal(sameUnitArabic.ok, false);
  if (!sameUnitArabic.ok) assert.equal(sameUnitArabic.code, 'CONFLICT_UNIT_OVERLAP');

  // Exact boundary touch (end === start) must be ALLOWED
  const touchingBoundary = checkAppointmentDomainRules(
    {
      id: 'apt-new-4',
      patientId: 'p-400',
      patientName: 'بیمار آزمایشی چهارم',
      patientPhone: '09990001122',
      doctorName: 'دکتر آرش کریمی',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-10',
      time: '10:45',
      durationMin: 30,
      status: 'scheduled',
    },
    [existing]
  );
  assert.equal(touchingBoundary.ok, true);

  // Abnormal existing duration (NaN or 999) must clamp safely to 45 or 240
  const abnormalExisting = { ...existing, durationMin: 999 };
  const afterClamp = checkAppointmentDomainRules(
    {
      id: 'apt-new-5',
      patientId: 'p-500',
      patientName: 'بیمار آزمایشی پنجم',
      patientPhone: '09990003344',
      doctorName: 'دکتر آرش کریمی',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-10',
      time: '14:00',
      durationMin: 30,
      status: 'scheduled',
    },
    [abnormalExisting]
  );
  assert.equal(afterClamp.ok, true);
});

test('M01-REG-002: leap years and Jalali boundaries (1403-12-30 valid, 1404-12-30 invalid, 1405-01-01 valid)', () => {
  assert.equal(isLeapJalaliYearPure(1399), true);
  assert.equal(isLeapJalaliYearPure(1403), true);
  assert.equal(isLeapJalaliYearPure(1404), false);
  assert.equal(isLeapJalaliYearPure(1405), false);
  assert.equal(isValidJalaliDateKeyPure('1403-12-30'), true);
  assert.equal(isValidJalaliDateKeyPure('۱۴۰۳/۱۲/۳۰'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-12-30'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-12-29'), true);
  assert.equal(isValidJalaliDateKeyPure('1405-01-01'), true);
  assert.equal(isValidJalaliDateKeyPure('1405-07-31'), false);
  assert.equal(isValidJalaliDateKeyPure('1405-06-31'), true);
  assert.equal(isValidJalaliDateKeyPure('1405-13-01'), false);
});

test('M01-REG-003: multiSessionPlanner detects Arabic/ZWNJ patient & doctor conflicts accurately', () => {
  const existingApt: Appointment = {
    id: 'apt-ms-1',
    patientId: 'syn-ms-1',
    patientName: 'سارا محمدی‌زاده',
    patientPhone: '09991234567',
    doctorName: 'دکتر آرش کریمی',
    unitName: 'یونیت ۱',
    dateKey: '1405-02-12',
    time: '09:00',
    durationMin: 60,
    reason: 'معاینه',
    status: 'scheduled',
    reminderDaysBefore: 1,
    notes: '',
  };
  const plan = buildMultiSessionPlan({
    protocolId: 'prosthesis_crown',
    baseDateKey: '1405-02-12',
    baseTime: '09:00',
    baseDurationMin: 45,
    baseReason: 'قالب‌گیری روکش',
    recurringCount: 3,
    recurringIntervalDays: 7,
    extraAddedSessions: 0,
    allowHolidayOverride: false,
    doctorName: 'دكتر آرش كريمي',
    unitName: 'يونيت ١',
    patientName: 'سارا محمدي زاده',
    patientPhone: '+989991234567',
    appointments: [existingApt],
    intradayBlocks: [],
    doctorShifts: [],
    clinicUnitOptions: ['یونیت ۱', 'یونیت ۲'],
    standardSlots: STANDARD_SLOTS,
    overrides: {},
  });
  assert.equal(plan.length, 3);
  assert.equal(plan[0].hasPatientSameDayConflict, true);
  assert.equal(plan[0].hasResourceConflict, true);
});

test('M01-20K: deterministic 20,000 unique appointment combinations with full domain invariants', () => {
  const rand = createPrng(SEED);
  const seenSignatures = new Set<string>();
  let ruleCases = 0;
  let mandatoryCases = 0;
  let multiSessionCases = 0;

  // Part A: 10,000 unique checkAppointmentDomainRules combinations
  const datePool = [
    '1403-12-30', '1404-12-29', '1404-12-30', '1405-01-01', '1405-02-15',
    '1405-06-31', '1405-07-30', '1405-07-31', '1405-11-30', '1405-12-29',
    '1405-12-30', '1406-03-10', '1405-13-01', '1405-00-10',
  ];
  const rawDurations = [undefined, -10, 0, 10, 15, 20, 30, 45, 60, 90, 120, 240, 360, Number.NaN];

  let attempt = 0;
  while (ruleCases < 10_000) {
    attempt += 1;
    const baseDate = datePool[attempt % datePool.length];
    const exDate = rand() < 0.8 ? baseDate : datePool[(attempt + 3) % datePool.length];
    const pA = SYNTHETIC_PATIENTS[Math.floor(rand() * SYNTHETIC_PATIENTS.length)];
    const pB = SYNTHETIC_PATIENTS[Math.floor(rand() * SYNTHETIC_PATIENTS.length)];
    const dA = DOCTORS[Math.floor(rand() * DOCTORS.length)];
    const dB = DOCTORS[Math.floor(rand() * DOCTORS.length)];
    const uA = UNITS[Math.floor(rand() * UNITS.length)];
    const uB = UNITS[Math.floor(rand() * UNITS.length)];
    const stA = STATUSES[Math.floor(rand() * STATUSES.length)];
    const stB = STATUSES[Math.floor(rand() * STATUSES.length)];
    const durA = rawDurations[Math.floor(rand() * rawDurations.length)];
    const durB = rawDurations[Math.floor(rand() * rawDurations.length)];
    const startA = 8 * 60 + Math.floor(rand() * 900);
    const startB = rand() < 0.25 ? startA + clampDur(durB) : 8 * 60 + Math.floor(rand() * 900);
    const sameId = rand() < 0.05;
    const useArabic = rand() < 0.4;
    const usePersianDate = rand() < 0.25;
    const useArabicTime = rand() < 0.2;
    const phoneVariant = rand() < 0.33 ? `+98${pA.ph.slice(1)}` : rand() < 0.5 ? `0098${pA.ph.slice(1)}` : pA.ph;

    const candDateStr = usePersianDate ? toPersianDigitsLocal(baseDate.replace(/-/g, '/')) : baseDate;
    const candTimeStr = useArabicTime ? toArabicDigitsLocal(formatHHMM(startA)) : formatHHMM(startA);

    const sig = `R|${candDateStr}|${exDate}|${candTimeStr}|${startB}|${pA.id}|${pB.id}|${dA.fa}|${dB.fa}|${uA.fa}|${uB.fa}|${stA}|${stB}|${durA}|${durB}|${sameId}|${useArabic}`;
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    const cand = {
      id: sameId ? 'apt-same' : `apt-c-${ruleCases}`,
      patientId: useArabic ? '' : pA.id,
      patientName: useArabic ? pA.ar : pA.fa,
      patientPhone: useArabic ? '' : phoneVariant,
      doctorName: useArabic ? dA.ar : dA.fa,
      unitName: useArabic ? uA.ar : uA.fa,
      dateKey: candDateStr,
      time: candTimeStr,
      durationMin: durA,
      status: stA,
    };
    const existing = {
      id: sameId ? 'apt-same' : `apt-e-${ruleCases}`,
      patientId: pB.id,
      patientName: pB.fa,
      patientPhone: pB.ph,
      doctorName: dB.fa,
      unitName: uB.fa,
      dateKey: exDate,
      time: formatHHMM(startB),
      durationMin: durB,
      status: stB,
    };

    const res = checkAppointmentDomainRules(cand, [existing]);

    // Independent oracle verification
    const normDate = normalizeJalaliDateKey(cand.dateKey);
    const normTime = toAsciiDigitsPure(cand.time);
    const validDt = isValidJalaliDateKeyPure(normDate) && parseTimeToMinutesPure(normTime) >= 0;
    const expectedDur = clampDur(durA);

    if (!validDt) {
      assert.equal(res.ok, false, `Expected INVALID_APPOINTMENT_DATETIME for ${sig}`);
      if (!res.ok) assert.equal(res.code, 'INVALID_APPOINTMENT_DATETIME');
    } else if (!isAppointmentActiveStatus(stA) || sameId || normDate !== exDate || !isAppointmentActiveStatus(stB)) {
      assert.equal(res.ok, true, `Expected OK for inactive/self/cross-day ${sig}`);
      if (res.ok) assert.equal(res.durationMin, expectedDur);
    } else {
      const samePat =
        (cand.patientId && existing.patientId && cand.patientId === existing.patientId) ||
        (cand.patientPhone && existing.patientPhone && cand.patientPhone.slice(-10) === existing.patientPhone.slice(-10)) ||
        normalizePersianTextPure(cand.patientName) === normalizePersianTextPure(existing.patientName);

      if (samePat) {
        assert.equal(res.ok, false, `Expected CONFLICT_PATIENT_SAME_DAY for ${sig}`);
        if (!res.ok) assert.equal(res.code, 'CONFLICT_PATIENT_SAME_DAY');
      } else {
        const exDur = clampDur(durB);
        const overlaps = startA < startB + exDur && startA + expectedDur > startB;
        const sameDoc = normalizePersianTextPure(cand.doctorName) === normalizePersianTextPure(existing.doctorName);
        const sameUnit = normalizePersianTextPure(cand.unitName) === normalizePersianTextPure(existing.unitName);

        if (overlaps && sameDoc) {
          assert.equal(res.ok, false, `Expected CONFLICT_DOCTOR_OVERLAP for ${sig}`);
          if (!res.ok) assert.equal(res.code, 'CONFLICT_DOCTOR_OVERLAP');
        } else if (overlaps && sameUnit) {
          assert.equal(res.ok, false, `Expected CONFLICT_UNIT_OVERLAP for ${sig}`);
          if (!res.ok) assert.equal(res.code, 'CONFLICT_UNIT_OVERLAP');
        } else {
          assert.equal(res.ok, true, `Expected OK for non-overlapping ${sig}`);
          if (res.ok) assert.equal(res.durationMin, expectedDur);
        }
      }
    }
    ruleCases += 1;
  }

  // Part B: 4,000 unique validateAppointmentMandatoryFields combinations
  const nameOpts = ['', 'آ', 'بیمار آزمایشی', 'سارا محمدی'];
  const docOpts = ['', 'د', 'دکتر آرش کریمی'];
  const unitOpts = ['', 'ی', 'یونیت ۱'];
  const timeOpts = ['08:00', '14:30', '۲۳:۵۹', '24:00', 'bad', '09:60'];
  while (mandatoryCases < 4_000) {
    const dt = datePool[Math.floor(rand() * datePool.length)];
    const tm = timeOpts[Math.floor(rand() * timeOpts.length)];
    const nm = nameOpts[Math.floor(rand() * nameOpts.length)];
    const dc = docOpts[Math.floor(rand() * docOpts.length)];
    const un = unitOpts[Math.floor(rand() * unitOpts.length)];
    const st = STATUSES[Math.floor(rand() * STATUSES.length)];
    const idx = mandatoryCases;
    const useSlash = idx % 2 === 0;
    const finalDt = useSlash ? dt.replace(/-/g, '/') : dt;

    const sig = `M|${idx % 7}|${finalDt}|${tm}|${nm}|${dc}|${un}|${st}`;
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    const res = validateAppointmentMandatoryFields({
      dateKey: finalDt,
      time: tm,
      patientName: nm,
      doctorName: dc,
      unitName: un,
      status: st,
    });

    const validDt = isValidJalaliDateKeyPure(finalDt) && parseTimeToMinutesPure(tm) >= 0;
    const active = isAppointmentActiveStatus(st);
    const shouldOk = validDt && (!active || (nm.trim().length >= 2 && dc.trim().length >= 2 && un.trim().length >= 2));
    assert.equal(res.ok, shouldOk, `Mandatory field mismatch for ${sig}`);
    mandatoryCases += 1;
  }

  // Part C: 6,000 unique buildMultiSessionPlan combinations
  const baseDates = ['1403-12-28', '1404-12-26', '1405-01-05', '1405-02-10', '1405-04-15', '1405-07-01', '1405-10-12'];
  const shifts: DoctorShiftSchedule[] = [
    {
      doctorName: DOCTORS[0].fa,
      weekdays: [0, 1, 2, 3, 4, 5],
      startTime: '08:00',
      endTime: '17:00',
      preferredUnit: UNITS[0].fa,
      blockedDates: ['1405-02-17'],
    },
  ];
  const blocks: DoctorIntradayBlock[] = [
    {
      id: 'blk-1',
      doctorName: DOCTORS[0].fa,
      dateKey: '1405-02-10',
      startTime: '10:00',
      endTime: '11:30',
      reason: 'جلسه کلینیک',
    },
  ];

  while (multiSessionCases < 6_000) {
    const protocolId = PROTOCOLS[Math.floor(rand() * PROTOCOLS.length)];
    const baseDateKey = baseDates[Math.floor(rand() * baseDates.length)];
    const baseTime = STANDARD_SLOTS[Math.floor(rand() * STANDARD_SLOTS.length)];
    const baseDurationMin = [0, 20, 30, 45, 60, 90, 300][Math.floor(rand() * 7)];
    const reason = REASONS[Math.floor(rand() * REASONS.length)];
    const recurringCount = 1 + Math.floor(rand() * 10);
    const recurringIntervalDays = 1 + Math.floor(rand() * 45);
    const extraAddedSessions = Math.floor(rand() * 4);
    const allowHolidayOverride = rand() < 0.35;
    const doctor = DOCTORS[Math.floor(rand() * DOCTORS.length)];
    const unit = UNITS[Math.floor(rand() * UNITS.length)];
    const patient = SYNTHETIC_PATIENTS[Math.floor(rand() * SYNTHETIC_PATIENTS.length)];
    const useArabic = rand() < 0.4;
    const removeSecond = rand() < 0.15;

    const sig = `P|${protocolId}|${baseDateKey}|${baseTime}|${baseDurationMin}|${recurringCount}|${recurringIntervalDays}|${extraAddedSessions}|${allowHolidayOverride}|${doctor.fa}|${unit.fa}|${patient.id}|${useArabic}|${removeSecond}`;
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    const existingApt: Appointment = {
      id: `apt-ms-pool-${multiSessionCases}`,
      patientId: rand() < 0.3 ? patient.id : 'other-syn',
      patientName: rand() < 0.3 ? patient.fa : 'بیمار دیگر آزمایشی',
      patientPhone: '09998887766',
      doctorName: doctor.fa,
      unitName: unit.fa,
      dateKey: baseDateKey,
      time: baseTime,
      durationMin: 45,
      reason: 'نوبت پایه',
      status: rand() < 0.25 ? 'cancelled' : 'scheduled',
      reminderDaysBefore: 1,
      notes: '',
    };

    const secondKey = protocolId === 'custom_interval' ? 'custom-1' : `${protocolId}-1`;
    const plan = buildMultiSessionPlan({
      protocolId,
      baseDateKey,
      baseTime,
      baseDurationMin,
      baseReason: reason,
      recurringCount,
      recurringIntervalDays,
      extraAddedSessions,
      allowHolidayOverride,
      doctorName: useArabic ? doctor.ar : doctor.fa,
      unitName: useArabic ? unit.ar : unit.fa,
      patientName: useArabic ? patient.ar : patient.fa,
      patientPhone: patient.ph,
      appointments: [existingApt],
      intradayBlocks: blocks,
      doctorShifts: shifts,
      clinicUnitOptions: UNITS.map((u) => u.fa),
      standardSlots: STANDARD_SLOTS,
      overrides: removeSecond ? { [secondKey]: { removed: true } } : {},
    });

    // Real invariants on every generated multi-session plan
    assert.ok(plan.length >= 1 && plan.length <= 8, `Plan length out of bounds [1..8] for ${sig}`);
    const uniqueDates = new Set<string>();
    for (let i = 0; i < plan.length; i += 1) {
      const s = plan[i];
      assert.equal(s.sessionIndex, i + 1, `sessionIndex sequence broken for ${sig}`);
      assert.equal(isValidJalaliDateKeyPure(s.dateKey), true, `Invalid Jalali date ${s.dateKey} in ${sig}`);
      assert.ok(parseTimeToMinutesPure(s.time) >= 0, `Invalid time ${s.time} in ${sig}`);
      assert.ok(s.durationMin >= 15 && s.durationMin <= 240, `Duration not clamped for ${sig}`);
      assert.equal(uniqueDates.has(s.dateKey), false, `Duplicate session date ${s.dateKey} in ${sig}`);
      uniqueDates.add(s.dateKey);
    }

    // Also assert protocol inference helper produces a valid known protocol
    const inferred = inferRecommendedProtocolForReason(reason);
    assert.ok(PROTOCOLS.includes(inferred));

    multiSessionCases += 1;
  }

  const totalUnique = ruleCases + mandatoryCases + multiSessionCases;
  assert.equal(totalUnique, 20_000);
  console.log(
    JSON.stringify({
      suite: 'M01-appointments-20k',
      seed: SEED,
      tz: process.env.TZ || 'unset',
      ruleCases,
      mandatoryCases,
      multiSessionCases,
      totalUniqueCombinations: totalUnique,
      uniqueSignatures: seenSignatures.size,
    })
  );
});
