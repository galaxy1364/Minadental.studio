import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateImplantDomainRules,
  validatePatientDomainRules,
} from '../src/domain/clinicRules.ts';

test('MD-DOM-PAT-01: accepts valid Iranian patient with Persian digits and valid national ID checksum', () => {
  const validRes = validatePatientDomainRules({
    fullName: 'مریم رضایی',
    phone: '۰۹۱۲۱۲۳۴۵۶۷',
    nationalId: '0013520849',
  });
  assert.equal(validRes.ok, true);
});

test('MD-DOM-PAT-02: rejects missing name, invalid mobile, repeated or bad-checksum national ID', () => {
  assert.equal(validatePatientDomainRules({ fullName: 'ا', phone: '09121234567' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: 'علی محمدی', phone: '02112345678' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: 'علی محمدی', phone: '0912123' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: 'علی محمدی', phone: '09121234567', nationalId: '1111111111' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: 'علی محمدی', phone: '09121234567', nationalId: '12345' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: 'علی محمدی', phone: '09121234567', nationalId: '0013520840' }).ok, false);
});

test('MD-DOM-IMP-01: accepts valid implant case with exact patient identity, brand, Jalali date, and integer Toman cost', () => {
  const res = validateImplantDomainRules({
    patientId: 'pat-101',
    patientName: 'سارا کریمی',
    brand: 'Straumann',
    placementDateKey: '1405-09-15',
    totalCost: 25000000,
  });
  assert.equal(res.ok, true);
});

test('MD-DOM-IMP-02: rejects missing patientId, missing brand, invalid Jalali date, negative or fractional cost', () => {
  assert.equal(
    validateImplantDomainRules({ patientId: '', patientName: 'سارا', brand: 'Straumann' }).ok,
    false
  );
  assert.equal(
    validateImplantDomainRules({ patientId: 'pat-1', patientName: 'سارا', brand: '' }).ok,
    false
  );
  assert.equal(
    validateImplantDomainRules({ patientId: 'pat-1', patientName: 'سارا', brand: 'Osstem', placementDateKey: '1405-13-40' }).ok,
    false
  );
  assert.equal(
    validateImplantDomainRules({ patientId: 'pat-1', patientName: 'سارا', brand: 'Osstem', totalCost: -100 }).ok,
    false
  );
  assert.equal(
    validateImplantDomainRules({ patientId: 'pat-1', patientName: 'سارا', brand: 'Osstem', totalCost: 1250.5 }).ok,
    false
  );
});
