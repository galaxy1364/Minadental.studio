/**
 * Ultra-Fast Native Node.js TypeScript Mutant-Killing Suite for Stryker (T-UNI-008)
 * Zero external transpile overhead — runs directly under Node 22 native TypeScript stripping!
 * Targets core appointment & financial domain modules:
 * - src/domain/stateMachines.ts (full 201-edge Cartesian FSM matrix across all 5 clinical/financial domains)
 * - src/domain/clinicRules.ts (appointment scheduling conflicts, treatment pricing/discount, financial/Sayadi, BigInt, installments, inventory, lab, idempotency)
 */
import assert from 'node:assert/strict';
import { isLeapJalaaliYear } from 'jalaali-js';
import {
  addMoneyBigInt,
  checkAppointmentDomainRules,
  isAppointmentActiveStatus,
  isLeapJalaliYearPure,
  isSamePatientIdentity,
  isValidJalaliDateKeyPure,
  MAX_CLINICAL_TEXT_LENGTH,
  MAX_POSTGRES_BIGINT,
  normalizeClinicPhoneSuffix,
  normalizeIdempotencyKey,
  normalizeJalaliDateKey,
  parseTimeToMinutesPure,
  splitInstallmentsExact,
  toAsciiDigitsPure,
  validateBigIntMoneyAmount,
  validateFinancialDomainRules,
  validateInventoryDomainRules,
  validateLabOrderDomainRules,
  validateTreatmentDomainRules,
} from '../../src/domain/clinicRules.ts';
import {
  validateStateTransition,
  type FsmEntityDomain,
} from '../../src/domain/stateMachines.ts';

function runExhaustiveStateMachineKillers() {
  const specs: Array<{
    domain: FsmEntityDomain;
    labelFa: string;
    states: readonly string[];
    legal: Record<string, readonly string[]>;
  }> = [
    {
      domain: 'appointment',
      labelFa: 'نوبت',
      states: ['waitlist', 'scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
      legal: {
        waitlist: ['waitlist', 'scheduled', 'confirmed', 'arrived', 'cancelled'],
        scheduled: ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show', 'waitlist'],
        confirmed: ['confirmed', 'scheduled', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
        arrived: ['arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
        in_progress: ['in_progress', 'completed', 'arrived', 'cancelled'],
        completed: ['completed', 'in_progress'],
        cancelled: ['cancelled', 'scheduled', 'confirmed', 'waitlist'],
        no_show: ['no_show', 'scheduled', 'confirmed', 'waitlist', 'cancelled'],
      },
    },
    {
      domain: 'financial',
      labelFa: 'سند مالی',
      states: ['pending', 'overdue', 'held_guarantee', 'bounced', 'paid', 'returned', 'cancelled'],
      legal: {
        pending: ['pending', 'paid', 'overdue', 'bounced', 'returned', 'cancelled', 'held_guarantee'],
        overdue: ['overdue', 'pending', 'paid', 'bounced', 'returned', 'cancelled'],
        held_guarantee: ['held_guarantee', 'pending', 'paid', 'returned', 'bounced', 'cancelled'],
        bounced: ['bounced', 'pending', 'overdue', 'returned', 'cancelled', 'paid'],
        paid: ['paid', 'returned'],
        returned: ['returned', 'cancelled'],
        cancelled: ['cancelled'],
      },
    },
    {
      domain: 'labOrder',
      labelFa: 'سفارش لابراتوار',
      states: ['sent', 'try_in', 'received', 'remake', 'delivered', 'cancelled'],
      legal: {
        sent: ['sent', 'try_in', 'received', 'delivered', 'remake', 'cancelled'],
        try_in: ['try_in', 'sent', 'received', 'delivered', 'remake', 'cancelled'],
        received: ['received', 'try_in', 'delivered', 'sent', 'remake'],
        remake: ['remake', 'sent', 'try_in', 'received', 'delivered', 'cancelled'],
        delivered: ['delivered', 'try_in', 'remake'],
        cancelled: ['cancelled', 'sent'],
      },
    },
    {
      domain: 'implant',
      labelFa: 'پرونده ایمپلنت',
      states: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
      legal: {
        planned: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
        surgery: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
        healing: ['surgery', 'healing', 'impression', 'lab_order', 'delivered'],
        impression: ['healing', 'impression', 'lab_order', 'delivered'],
        lab_order: ['impression', 'lab_order', 'delivered'],
        delivered: ['lab_order', 'delivered'],
      },
    },
    {
      domain: 'treatment',
      labelFa: 'درمان',
      states: ['planned', 'in_progress', 'completed', 'cancelled'],
      legal: {
        planned: ['planned', 'in_progress', 'completed', 'cancelled'],
        in_progress: ['in_progress', 'planned', 'completed', 'cancelled'],
        completed: ['completed', 'in_progress'],
        cancelled: ['cancelled', 'planned'],
      },
    },
  ];

  for (const spec of specs) {
    for (const from of spec.states) {
      const allowed = new Set(spec.legal[from]);
      for (const to of spec.states) {
        const expected = allowed.has(to);
        const res = validateStateTransition(spec.domain, from, to);
        assert.equal(res.ok, expected, `${spec.domain}: ${from} -> ${to}`);
        if (!expected) {
          assert.equal(res.code, 'INVALID_STATE_TRANSITION');
          assert.ok(res.message?.includes(spec.labelFa));
          assert.ok(res.message?.includes(from));
          assert.ok(res.message?.includes(to));
          assert.equal(validateStateTransition(spec.domain, from, to, { allowAdminOverride: true }).ok, true);
        }
      }
    }

    // Empty / whitespace / undefined / unknown target & source checks
    const emptyTarget = validateStateTransition(spec.domain, spec.states[0], '');
    assert.equal(emptyTarget.ok, false);
    assert.equal(emptyTarget.code, 'INVALID_STATE_TRANSITION');
    assert.ok(emptyTarget.message?.includes('خالی'));
    assert.ok(emptyTarget.message?.includes(spec.labelFa));

    const undefTarget = validateStateTransition(spec.domain, spec.states[0], undefined);
    assert.equal(undefTarget.ok, false);
    assert.ok(undefTarget.message?.includes('خالی'));

    const unknownTarget = validateStateTransition(spec.domain, spec.states[0], 'bogus_state');
    assert.equal(unknownTarget.ok, false);
    assert.ok(unknownTarget.message?.includes('bogus_state'));

    // Trimming & case folding on both fromState and toState
    assert.equal(
      validateStateTransition(spec.domain, `  ${spec.states[0].toUpperCase()}  `, `  ${spec.states[0].toUpperCase()}  `).ok,
      true
    );
    assert.equal(validateStateTransition(spec.domain, undefined, spec.states[0]).ok, true);
    assert.equal(validateStateTransition(spec.domain, 'unknown_prev', spec.states[0]).ok, true);
  }

  // Ensure whitespace-trimmed fromState actually rejects illegal edge (kills fromState.trim() removal mutant)
  assert.equal(validateStateTransition('financial', '  cancelled  ', 'paid').ok, false);
}

function runClinicRulesKillers() {
  // 1) Digits, phone suffix, date key, leap year parity across 401 years
  assert.equal(toAsciiDigitsPure('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'), '01234567890123456789');
  assert.equal(toAsciiDigitsPure(''), '');
  assert.equal(toAsciiDigitsPure('abc123'), 'abc123');
  assert.equal(normalizeClinicPhoneSuffix('09123456789'), '9123456789');
  assert.equal(normalizeClinicPhoneSuffix('+98 912-345-6789'), '9123456789');
  assert.equal(normalizeClinicPhoneSuffix('1234567890'), '1234567890');
  assert.equal(normalizeClinicPhoneSuffix('123456789'), '123456789');
  assert.equal(normalizeClinicPhoneSuffix(''), '');
  assert.equal(normalizeClinicPhoneSuffix(undefined), '');
  assert.equal(normalizeJalaliDateKey(' ۱۴۰۵/۰۲/۱۵ '), '1405-02-15');
  assert.equal(normalizeJalaliDateKey(''), '');

  // Full 1200..1600 leap year verification kills all arithmetic/break-table mutants in isLeapJalaliYearPure
  for (let jy = 1200; jy <= 1600; jy += 1) {
    assert.equal(isLeapJalaliYearPure(jy), isLeapJalaaliYear(jy), `Leap mismatch ${jy}`);
  }
  // Extra years covering break table boundaries (1635..2456)
  for (const jy of [1634, 1635, 2059, 2060, 2192, 2324, 2456]) {
    assert.equal(isLeapJalaliYearPure(jy), isLeapJalaaliYear(jy), `High leap mismatch ${jy}`);
  }

  assert.equal(isValidJalaliDateKeyPure('1403-12-30'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-12-30'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-12-29'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-06-31'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-07-31'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-07-30'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-11-30'), true);
  assert.equal(isValidJalaliDateKeyPure('1404-11-31'), false);
  assert.equal(isValidJalaliDateKeyPure('1299-01-01'), false);
  assert.equal(isValidJalaliDateKeyPure('1300-01-01'), true);
  assert.equal(isValidJalaliDateKeyPure('1500-01-01'), true);
  assert.equal(isValidJalaliDateKeyPure('1501-01-01'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-00-10'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-13-10'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-01-00'), false);
  assert.equal(isValidJalaliDateKeyPure('x1404-01-01'), false);
  assert.equal(isValidJalaliDateKeyPure('1404-01-01x'), false);

  // 2) Time parsing exact boundaries + anchor mutants
  assert.equal(parseTimeToMinutesPure('00:00'), 0);
  assert.equal(parseTimeToMinutesPure('23:59'), 1439);
  assert.equal(parseTimeToMinutesPure(' ۱۰:۳۰ '), 630);
  assert.equal(parseTimeToMinutesPure('24:00'), -1);
  assert.equal(parseTimeToMinutesPure('12:60'), -1);
  assert.equal(parseTimeToMinutesPure('9:00'), -1);
  assert.equal(parseTimeToMinutesPure('x10:00'), -1);
  assert.equal(parseTimeToMinutesPure('10:00x'), -1);
  assert.equal(parseTimeToMinutesPure(''), -1);

  // 3) Appointment status & patient identity exact boundaries
  assert.equal(isAppointmentActiveStatus('scheduled'), true);
  assert.equal(isAppointmentActiveStatus('  SCHEDULED  '), true);
  assert.equal(isAppointmentActiveStatus(undefined), true);
  assert.equal(isAppointmentActiveStatus(''), true);
  assert.equal(isAppointmentActiveStatus('cancelled'), false);
  assert.equal(isAppointmentActiveStatus('no_show'), false);
  assert.equal(isAppointmentActiveStatus('waitlist'), false);

  assert.equal(isSamePatientIdentity({ patientId: ' p1 ' }, { patientId: 'p1' }), true);
  assert.equal(isSamePatientIdentity({ patientId: 'p1' }, { patientId: '' }), false);
  assert.equal(isSamePatientIdentity({ patientId: '' }, { patientId: 'p1' }), false);
  assert.equal(isSamePatientIdentity({ patientPhone: '09121112233' }, { patientPhone: '+989121112233' }), true);
  assert.equal(isSamePatientIdentity({ patientPhone: '912111223' }, { patientPhone: '912111223' }), true); // exact 9 digits
  assert.equal(isSamePatientIdentity({ patientPhone: '12345678' }, { patientPhone: '12345678' }), false); // 8 digits rejected
  assert.equal(isSamePatientIdentity({ patientPhone: '09121112233' }, { patientPhone: '' }), false);
  assert.equal(isSamePatientIdentity({ patientName: '  سارا   احمدی  ' }, { patientName: 'سارا   احمدی' }), true);
  assert.equal(isSamePatientIdentity({ patientName: 'عل' }, { patientName: 'عل' }), true); // exact 2 chars
  assert.equal(isSamePatientIdentity({ patientName: 'ع' }, { patientName: 'ع' }), false); // 1 char rejected
  assert.equal(isSamePatientIdentity({ patientName: 'علی' }, { patientName: '' }), false);
  assert.equal(isSamePatientIdentity({}, {}), false);

  // 4) checkAppointmentDomainRules exhaustive conflict & boundary matrix
  const existing = [
    {
      id: 'a1',
      patientId: 'p1',
      patientName: 'سارا احمدی',
      patientPhone: '09123456789',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-15',
      time: '10:00',
      durationMin: 45,
      status: 'scheduled',
    },
    {
      id: 'a2',
      patientId: 'p2',
      patientName: 'علی رضایی',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-15',
      time: '11:00',
      durationMin: 30,
      status: 'cancelled',
    },
    {
      id: 'a3',
      patientId: 'p3',
      patientName: 'مریم',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-16',
      time: '10:00',
      durationMin: 45,
      status: 'scheduled',
    },
    {
      id: 'a4-midnight',
      patientId: 'p4',
      patientName: 'رضا',
      doctorName: 'دکتر شب',
      unitName: 'یونیت ۴',
      dateKey: '1405-02-15',
      time: '00:00',
      durationMin: 0,
      status: 'scheduled',
    },
    {
      id: 'a5-badtime',
      patientId: 'p5',
      patientName: 'بی‌ساعت',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-02-15',
      time: '99:99',
      status: 'scheduled',
    },
  ];

  // Exact 00:00 valid booking (kills newStart <= 0 mutant)
  const midnightOk = checkAppointmentDomainRules(
    { id: 'm-ok', patientId: 'p-mid', doctorName: 'دکتر آزاد', unitName: 'یونیت ۵', dateKey: '1405-02-15', time: ' 00:00 ', durationMin: 0 },
    existing
  );
  assert.equal(midnightOk.ok, true);
  if (midnightOk.ok) {
    assert.equal(midnightOk.normalizedTime, '00:00');
    assert.equal(midnightOk.durationMin, 45); // durationMin=0 falls back to 45
  }

  // Overlap with existing 00:00 appointment (kills exStart <= 0 and existing.durationMin || 45 mutants)
  const midnightDocConflict = checkAppointmentDomainRules(
    { id: 'm-clash', patientId: 'p-mid2', doctorName: 'دکتر شب', unitName: 'یونیت ۵', dateKey: '1405-02-15', time: '00:30', durationMin: 15 },
    existing
  );
  assert.equal(midnightDocConflict.ok, false);
  if (!midnightDocConflict.ok) assert.equal(midnightDocConflict.code, 'CONFLICT_DOCTOR_OVERLAP');

  const badDt = checkAppointmentDomainRules({ id: 'x', dateKey: '1405-12-30', time: '10:00' }, existing);
  assert.equal(badDt.ok, false);
  if (!badDt.ok) {
    assert.equal(badDt.code, 'INVALID_APPOINTMENT_DATETIME');
    assert.ok(badDt.message.length > 5);
  }

  const badTm = checkAppointmentDomainRules({ id: 'x', dateKey: '1405-02-15', time: '25:00' }, existing);
  assert.equal(badTm.ok, false);

  const inactiveOk = checkAppointmentDomainRules(
    { id: 'x', patientId: 'p1', dateKey: '1405-02-15', time: '10:00', status: 'cancelled', durationMin: 10 },
    existing
  );
  assert.equal(inactiveOk.ok, true);
  if (inactiveOk.ok) assert.equal(inactiveOk.durationMin, 15);

  const selfUpdate = checkAppointmentDomainRules({ ...existing[0], durationMin: 300 }, existing);
  assert.equal(selfUpdate.ok, true);
  if (selfUpdate.ok) assert.equal(selfUpdate.durationMin, 240);

  // Patient conflict on same day — verify conflictWith details & message
  const samePatient = checkAppointmentDomainRules(
    { id: 'n1', patientId: 'p1', doctorName: 'دکتر کریمی', unitName: 'یونیت ۲', dateKey: '1405-02-15', time: '14:00' },
    existing
  );
  assert.equal(samePatient.ok, false);
  if (!samePatient.ok) {
    assert.equal(samePatient.code, 'CONFLICT_PATIENT_SAME_DAY');
    assert.ok(samePatient.message.includes('سارا احمدی'));
    assert.equal(samePatient.conflictWith?.id, 'a1');
    assert.equal(samePatient.conflictWith?.patientName, 'سارا احمدی');
    assert.equal(samePatient.conflictWith?.doctorName, 'دکتر امیری');
    assert.equal(samePatient.conflictWith?.unitName, 'یونیت ۱');
    assert.equal(samePatient.conflictWith?.time, '10:00');
  }

  // Different day (1405-02-16) for p1 is allowed (kills Pass 1 dateKey filter mutant)
  assert.equal(
    checkAppointmentDomainRules(
      { id: 'n1-nextday', patientId: 'p1', doctorName: 'دکتر کریمی', unitName: 'یونیت ۲', dateKey: '1405-02-16', time: '14:00' },
      existing
    ).ok,
    true
  );

  // Cancelled same-day appointment for p2 allows rebook (kills Pass 1 & Pass 2 active-status filter mutants)
  assert.equal(
    checkAppointmentDomainRules(
      { id: 'n2-rebook', patientId: 'p2', doctorName: 'دکتر امیری', unitName: 'یونیت ۱', dateKey: '1405-02-15', time: '11:00', durationMin: 30 },
      existing
    ).ok,
    true
  );

  // Doctor overlap with trimmed doctor name — verify conflictWith & message
  const docOverlap = checkAppointmentDomainRules(
    { id: 'n2', patientId: 'p9', doctorName: ' دکتر امیری ', unitName: 'یونیت ۲', dateKey: '1405-02-15', time: '10:30', durationMin: 30 },
    existing
  );
  assert.equal(docOverlap.ok, false);
  if (!docOverlap.ok) {
    assert.equal(docOverlap.code, 'CONFLICT_DOCTOR_OVERLAP');
    assert.ok(docOverlap.message.includes('تداخل'));
    assert.equal(docOverlap.conflictWith?.id, 'a1');
    assert.equal(docOverlap.conflictWith?.patientName, 'سارا احمدی');
    assert.equal(docOverlap.conflictWith?.doctorName, 'دکتر امیری');
    assert.equal(docOverlap.conflictWith?.unitName, 'یونیت ۱');
  }

  // Unit overlap with trimmed unit name — verify conflictWith & message
  const unitOverlap = checkAppointmentDomainRules(
    { id: 'n3', patientId: 'p9', doctorName: 'دکتر کریمی', unitName: ' یونیت ۱ ', dateKey: '1405-02-15', time: '09:30', durationMin: 45 },
    existing
  );
  assert.equal(unitOverlap.ok, false);
  if (!unitOverlap.ok) {
    assert.equal(unitOverlap.code, 'CONFLICT_UNIT_OVERLAP');
    assert.ok(unitOverlap.message.includes('یونیت ۱'));
    assert.equal(unitOverlap.conflictWith?.id, 'a1');
    assert.equal(unitOverlap.conflictWith?.patientName, 'سارا احمدی');
    assert.equal(unitOverlap.conflictWith?.doctorName, 'دکتر امیری');
    assert.equal(unitOverlap.conflictWith?.unitName, 'یونیت ۱');
  }

  // Overlap with empty doctorName & empty unitName MUST pass (kills doctorVal/unitVal guard mutants)
  assert.equal(
    checkAppointmentDomainRules(
      { id: 'n-empty-res', patientId: 'p99', doctorName: '', unitName: '', dateKey: '1405-02-15', time: '10:15', durationMin: 30 },
      existing
    ).ok,
    true
  );

  // Exact back-to-back & preceding boundaries
  assert.equal(
    checkAppointmentDomainRules(
      { id: 'n4', patientId: 'p9', doctorName: 'دکتر امیری', unitName: 'یونیت ۱', dateKey: '1405-02-15', time: '10:45', durationMin: 30 },
      existing
    ).ok,
    true
  );
  assert.equal(
    checkAppointmentDomainRules(
      { id: 'n5', patientId: 'p9', doctorName: 'دکتر امیری', unitName: 'یونیت ۱', dateKey: '1405-02-15', time: '09:15', durationMin: 45 },
      existing
    ).ok,
    true
  );

  // 5) BigInt & exact installment splitter boundaries
  const bigOk0 = validateBigIntMoneyAmount(0n);
  assert.equal(bigOk0.ok, true);
  if (bigOk0.ok) assert.equal(bigOk0.amount, 0n);

  const bigOkMax = validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT);
  assert.equal(bigOkMax.ok, true);

  const bigNeg = validateBigIntMoneyAmount(-1n);
  assert.equal(bigNeg.ok, false);
  if (!bigNeg.ok) {
    assert.equal(bigNeg.code, 'INVALID_BIGINT_MONEY');
    assert.ok(bigNeg.message.length > 5);
  }

  const bigOver = validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT + 1n);
  assert.equal(bigOver.ok, false);

  const bigNonBig = validateBigIntMoneyAmount(100 as unknown as bigint);
  assert.equal(bigNonBig.ok, false);
  if (!bigNonBig.ok) {
    assert.equal(bigNonBig.code, 'INVALID_BIGINT_MONEY');
    assert.ok(bigNonBig.message.length > 5);
  }

  assert.equal(addMoneyBigInt([10n, 20n, 30n]), 60n);
  assert.equal(addMoneyBigInt([MAX_POSTGRES_BIGINT, 0n]), MAX_POSTGRES_BIGINT);
  assert.throws(() => addMoneyBigInt([MAX_POSTGRES_BIGINT, 1n]), /سرریز/);
  assert.throws(() => addMoneyBigInt([-5n]), /BIGINT/);

  assert.deepEqual(splitInstallmentsExact(100, 1), [100]);
  assert.deepEqual(splitInstallmentsExact(100, 3), [34, 33, 33]);
  assert.deepEqual(splitInstallmentsExact(120, 120).length, 120);
  assert.deepEqual(splitInstallmentsExact(0, 2), [0, 0]);
  assert.throws(() => splitInstallmentsExact(-1, 2), /مبلغ کل/);
  assert.throws(() => splitInstallmentsExact(100, 0), /تعداد اقساط/);
  assert.throws(() => splitInstallmentsExact(100, 121), /تعداد اقساط/);
  assert.throws(() => splitInstallmentsExact(10.5, 2), /مبلغ کل/);

  // 6) Treatment validation exact boundaries, codes, and messages
  const exact500 = 'ا'.repeat(MAX_CLINICAL_TEXT_LENGTH);
  const over501 = 'ا'.repeat(MAX_CLINICAL_TEXT_LENGTH + 1);

  assert.equal(validateTreatmentDomainRules({ title: exact500, patientName: exact500, doctorName: exact500, basePrice: 0 }, { isAdmin: false }).ok, true);

  for (const badField of [
    { title: '', patientName: 'a', doctorName: 'b' },
    { title: 'a', patientName: '', doctorName: 'b' },
    { title: 'a', patientName: 'b', doctorName: '' },
    { title: over501, patientName: 'a', doctorName: 'b' },
    { title: 'a', patientName: over501, doctorName: 'b' },
    { title: 'a', patientName: 'b', doctorName: over501 },
    { title: 'a', patientName: 'b', doctorName: 'c', dateKey: '1405-12-30' },
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: -1 },
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: Number.NaN },
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: Number.MAX_SAFE_INTEGER + 2 },
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: Number.MAX_SAFE_INTEGER, labCost: 5 },
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: 1000, discount: 1001 },
  ]) {
    const r = validateTreatmentDomainRules(badField, { isAdmin: true });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'INVALID_TREATMENT_DATA');
      assert.ok(r.message.length > 5);
    }
  }

  // Exact MAX_SAFE_INTEGER and exact 100% discount for admin
  assert.equal(
    validateTreatmentDomainRules({ title: 'a', patientName: 'b', doctorName: 'c', basePrice: Number.MAX_SAFE_INTEGER }, { isAdmin: true }).ok,
    true
  );
  const fullAdminDisc = validateTreatmentDomainRules(
    { title: 'a', patientName: 'b', doctorName: 'c', basePrice: 1000, discount: 1000 },
    { isAdmin: true }
  );
  assert.equal(fullAdminDisc.ok, true);
  if (fullAdminDisc.ok) assert.equal(fullAdminDisc.computedFinalPrice, 0);

  // Secretary default maxSecretaryDiscountPercent (10%): 10% allowed, 11% rejected
  assert.equal(
    validateTreatmentDomainRules(
      { title: 'ترمیم', patientName: 'علی', doctorName: 'دکتر', basePrice: 1000, labCost: 200, materialCost: 100, otherCost: 50, discount: 135 },
      { isAdmin: false }
    ).ok,
    true
  );
  assert.equal(
    validateTreatmentDomainRules(
      { title: 'ترمیم', patientName: 'علی', doctorName: 'دکتر', basePrice: 1000, discount: 0 },
      { isAdmin: false, maxSecretaryDiscountPercent: 0 }
    ).ok,
    true
  );
  const overSec = validateTreatmentDomainRules(
    { title: 'ترمیم', patientName: 'علی', doctorName: 'دکتر', basePrice: 1000, discount: 150 },
    { isAdmin: false }
  );
  assert.equal(overSec.ok, false);
  if (!overSec.ok) {
    assert.equal(overSec.code, 'FORBIDDEN_DISCOUNT_LIMIT');
    assert.ok(overSec.message.includes('10'));
  }

  // 7) Financial domain rules: all valid kinds & statuses + boundaries
  for (const kind of ['payment', 'installment', 'check', 'guarantee_check', 'promissory_note', 'expense', 'refund']) {
    assert.equal(validateFinancialDomainRules({ kind, status: 'paid', amount: 0 }).ok, true, `kind ${kind}`);
  }
  for (const status of ['paid', 'pending', 'overdue', 'bounced', 'returned', 'cancelled', 'held_guarantee']) {
    assert.equal(validateFinancialDomainRules({ kind: 'payment', status, amount: 0 }).ok, true, `status ${status}`);
  }
  assert.equal(validateFinancialDomainRules({ title: exact500, amount: Number.MAX_SAFE_INTEGER }).ok, true);
  assert.equal(validateFinancialDomainRules({ kind: ' check ', status: ' pending ', amount: 100, sayadiId: '  ' }).ok, true);
  assert.equal(validateFinancialDomainRules({ kind: 'check', status: 'pending', amount: 100, sayadiId: '1234567890123456' }).ok, true);

  for (const badFin of [
    { title: over501, amount: 100 },
    { kind: 'payment', status: 'paid', amount: -1 },
    { kind: 'payment', status: 'paid', amount: Number.MAX_SAFE_INTEGER + 2 },
    { kind: 'bad_kind', status: 'paid', amount: 100 },
    { kind: 'payment', status: 'bad_status', amount: 100 },
    { kind: 'payment', status: 'paid', amount: 100, dueDateKey: '1405-12-30' },
    { kind: 'check', status: 'pending', amount: 100, sayadiId: '12345' },
  ]) {
    const r = validateFinancialDomainRules(badFin);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'INVALID_FINANCIAL_DATA');
      assert.ok(r.message.length > 5);
    }
  }

  // 8) Inventory & LabOrder & Idempotency exact boundaries
  assert.equal(validateInventoryDomainRules({ name: '  گاز  ', quantity: 0, minQuantity: 0, expiryKey: '   ' }).ok, true);
  assert.equal(validateInventoryDomainRules({ name: 'گاز', quantity: 5, expiryKey: '1405-12-29' }).ok, true);
  for (const badInv of [
    { name: '   ' },
    { name: 'گاز', quantity: -1 },
    { name: 'گاز', quantity: 5, minQuantity: -1 },
    { name: 'گاز', quantity: 5, expiryKey: '1405-12-30' },
  ]) {
    const r = validateInventoryDomainRules(badInv);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'INVALID_INVENTORY_DATA');
      assert.ok(r.message.length > 5);
    }
  }

  assert.equal(validateLabOrderDomainRules({ patientName: ' علی ', workType: ' روکش ', cost: 0, sendDateKey: '   ', dueDateKey: '1405-12-29', receivedDateKey: '1405-12-29' }).ok, true);
  for (const badLab of [
    { patientName: '   ', workType: 'روکش' },
    { patientName: 'علی', workType: '   ' },
    { patientName: 'علی', workType: 'روکش', cost: -10 },
    { patientName: 'علی', workType: 'روکش', cost: 10, sendDateKey: '1405-12-30' },
    { patientName: 'علی', workType: 'روکش', cost: 10, dueDateKey: '1405-12-30' },
    { patientName: 'علی', workType: 'روکش', cost: 10, receivedDateKey: '1405-12-30' },
  ]) {
    const r = validateLabOrderDomainRules(badLab);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'INVALID_LAB_ORDER_DATA');
      assert.ok(r.message.length > 5);
    }
  }

  assert.equal(normalizeIdempotencyKey(''), null);
  assert.equal(normalizeIdempotencyKey(null), null);
  assert.equal(normalizeIdempotencyKey('1234567'), null);
  assert.equal(normalizeIdempotencyKey('  12345678  '), '12345678');
  assert.equal(normalizeIdempotencyKey('!12345678'), null);
  assert.equal(normalizeIdempotencyKey('12345678!'), null);
  assert.equal(normalizeIdempotencyKey('a'.repeat(128)), 'a'.repeat(128));
  assert.equal(normalizeIdempotencyKey('a'.repeat(129)), null);
}

runExhaustiveStateMachineKillers();
runClinicRulesKillers();
console.log('MUTATION_SUITE_PASS');
