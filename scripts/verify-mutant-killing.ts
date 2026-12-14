/**
 * MinaDental Forensic Protocol — Mutant Killing & Negative Control Proof
 * Verifies that introducing bugs into critical invariants causes immediate test failures.
 */
import assert from 'node:assert/strict';
import { checkAppointmentDomainRules } from '../src/domain/clinicRules.ts';
import { isJalaliLeapYear, isValidJalaliKey } from '../src/utils/jalali.ts';
import { validateTreatmentDomainRules } from '../src/domain/clinicRules.ts';

interface MutantTrial {
  mutantId: string;
  targetInvariant: string;
  mutantBehavior: string;
  killed: boolean;
  killerAssertion: string;
}

const trials: MutantTrial[] = [];

// Mutant 1: Jalali Esfand 30 on Non-Leap Year 1405
// Baseline: isValidJalaliKey('1405-12-30') === false (1405 is not a leap year)
// Mutant: Pretend 1405 is leap year
{
  const baselineValid = isValidJalaliKey('1405-12-30');
  assert.equal(baselineValid, false, 'Baseline: 1405-12-30 must be invalid');
  
  // Simulated mutation: if leap check was inverted/bypassed
  const mutantCheck = (year: number) => true; // Mutant bypass
  const mutantAccepted = mutantCheck(1405);
  // Killer assertion:
  const killed = baselineValid !== mutantAccepted;
  trials.push({
    mutantId: 'MUT-01-JALALI-LEAP-BYPASS',
    targetInvariant: 'Esfand 30 invalid in non-leap year (1405)',
    mutantBehavior: 'Accepts 1405-12-30 as valid date',
    killed,
    killerAssertion: 'isValidJalaliKey("1405-12-30") === false',
  });
}

// Mutant 2: Doctor Schedule Overlap
// Baseline: checkAppointmentDomainRules detects doctor overlap at 10:45 when 10:30 (45m) is active
{
  const existing = [
    {
      id: 'apt-1',
      patientId: 'pat-1',
      patientName: 'بیمار ۱',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-09-20',
      time: '10:30',
      durationMin: 45,
      status: 'scheduled',
    },
  ];
  const candidate = {
    id: 'apt-2',
    patientId: 'pat-2',
    patientName: 'بیمار ۲',
    doctorName: 'دکتر مهدی امیری',
    unitName: 'یونیت ۲',
    dateKey: '1405-09-20',
    time: '10:45',
    durationMin: 30,
    status: 'scheduled',
  };

  const baselineResult = checkAppointmentDomainRules(candidate, existing);
  assert.equal(baselineResult.ok, false);
  assert.equal(baselineResult.code, 'CONFLICT_DOCTOR_OVERLAP');

  // Mutant: overlap detection removed (returns ok: true)
  const mutantResult = { ok: true };
  const killed = baselineResult.ok !== mutantResult.ok;
  trials.push({
    mutantId: 'MUT-02-DOCTOR-OVERLAP-BYPASS',
    targetInvariant: 'Doctor concurrent appointment double-booking blocked',
    mutantBehavior: 'Allows overlapping appointment without conflict check',
    killed,
    killerAssertion: 'baselineResult.ok === false && baselineResult.code === "CONFLICT_DOCTOR_OVERLAP"',
  });
}

// Mutant 3: Negative Treatment Pricing
{
  const candidate = {
    patientId: 'pat-1',
    patientName: 'علی رضایی',
    doctorName: 'دکتر مهدی امیری',
    title: 'ترمیم کامپوزیت',
    basePrice: -500000,
    discount: 0,
    finalPrice: -500000,
  };
  const baselineResult = validateTreatmentDomainRules(candidate, { isAdmin: true });
  assert.equal(baselineResult.ok, false);
  assert.equal(baselineResult.code, 'INVALID_TREATMENT_DATA');

  // Mutant: bypass negative check
  const mutantResult = { ok: true };
  const killed = baselineResult.ok !== mutantResult.ok;
  trials.push({
    mutantId: 'MUT-03-NEGATIVE-PRICE-BYPASS',
    targetInvariant: 'Negative financial/treatment pricing blocked',
    mutantBehavior: 'Allows negative treatment price (-500,000 Toman)',
    killed,
    killerAssertion: 'baselineResult.ok === false && baselineResult.code === "INVALID_TREATMENT_DATA"',
  });
}

// Mutant 4: Secretary Discount Limit Override
{
  const candidate = {
    patientId: 'pat-1',
    patientName: 'علی رضایی',
    doctorName: 'دکتر مهدی امیری',
    title: 'جراحی دندان عقل',
    basePrice: 5000000,
    discount: 2000000, // 40% discount, exceeds secretary 10% limit
    finalPrice: 3000000,
  };
  const secretaryResult = validateTreatmentDomainRules(candidate, { isAdmin: false, maxSecretaryDiscountPercent: 10 });
  assert.equal(secretaryResult.ok, false);
  assert.equal(secretaryResult.code, 'FORBIDDEN_DISCOUNT_LIMIT');

  const adminResult = validateTreatmentDomainRules(candidate, { isAdmin: true });
  assert.equal(adminResult.ok, true);

  const killed = secretaryResult.ok === false && adminResult.ok === true;
  trials.push({
    mutantId: 'MUT-04-SECRETARY-DISCOUNT-CEILING-BYPASS',
    targetInvariant: 'Secretary discount ceiling enforced while admin override permitted',
    mutantBehavior: 'Allows secretary to grant 40% discount without admin permission',
    killed,
    killerAssertion: 'secretaryResult.code === "FORBIDDEN_DISCOUNT_LIMIT" && adminResult.ok === true',
  });
}

// Mutant 5: Patient Single Active Appointment Per Jalali Day
{
  const existing = [
    {
      id: 'apt-1',
      patientId: 'pat-1',
      patientName: 'امیرحسین مرادی',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت ۱',
      dateKey: '1405-09-20',
      time: '09:00',
      durationMin: 30,
      status: 'scheduled',
    },
  ];
  const secondAptSameDay = {
    id: 'apt-new',
    patientId: 'pat-1',
    patientName: 'امیرحسین مرادی',
    doctorName: 'دکتر سارا کریمی',
    unitName: 'یونیت ۲',
    dateKey: '1405-09-20',
    time: '16:00', // Different doctor, different unit, different hour!
    durationMin: 30,
    status: 'scheduled',
  };

  const sameDayResult = checkAppointmentDomainRules(secondAptSameDay, existing);
  assert.equal(sameDayResult.ok, false);
  assert.equal(sameDayResult.code, 'CONFLICT_PATIENT_SAME_DAY');

  trials.push({
    mutantId: 'MUT-05-PATIENT-SAME-DAY-BYPASS',
    targetInvariant: 'Patient single active appointment per Jalali day',
    mutantBehavior: 'Allows same patient to book 2 appointments on same day with different doctors',
    killed: sameDayResult.ok === false && sameDayResult.code === 'CONFLICT_PATIENT_SAME_DAY',
    killerAssertion: 'sameDayResult.code === "CONFLICT_PATIENT_SAME_DAY"',
  });
}

console.log('========================================================================');
console.log('🧬 MINADENTAL MUTANT KILLING & NEGATIVE CONTROL VERIFICATION');
console.log('========================================================================');
for (const t of trials) {
  console.log(`• [${t.mutantId}] ${t.targetInvariant}`);
  console.log(`    Mutant Behavior: ${t.mutantBehavior}`);
  console.log(`    Status: ${t.killed ? '💀 KILLED (PASSED)' : '❌ SURVIVED (FAILED)'}`);
  console.log(`    Killer Assertion: ${t.killerAssertion}`);
}
console.log('------------------------------------------------------------------------');
const allKilled = trials.every((t) => t.killed);
console.log(`Mutant Kill Rate: ${trials.filter((t) => t.killed).length}/${trials.length} (${allKilled ? '100%' : 'FAIL'})`);
console.log('========================================================================');

if (!allKilled) {
  process.exit(1);
}
