import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateAppointmentMandatoryFields,
  validateImplantDomainRules,
  validateInventoryDomainRules,
  validateLabOrderDomainRules,
  validatePatientDomainRules,
  validateTreatmentDomainRules,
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

test('MD-DOM-APT-01: accepts valid active appointment with Persian digits and mandatory patient/doctor/unit', () => {
  const res = validateAppointmentMandatoryFields({
    patientName: 'رضا احمدی',
    doctorName: 'دکتر کریمی',
    unitName: 'یونیت ۱',
    dateKey: '۱۴۰۵-۱۰-۰۴',
    time: '۱۰:۳۰',
    status: 'scheduled',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.normalizedDateKey, '1405-10-04');
    assert.equal(res.normalizedTime, '10:30');
  }
});

test('MD-DOM-APT-02: rejects active appointment missing patient/doctor/unit while allowing cancelled status without chair', () => {
  assert.equal(
    validateAppointmentMandatoryFields({
      patientName: '',
      doctorName: 'دکتر کریمی',
      unitName: 'یونیت ۱',
      dateKey: '1405-10-04',
      time: '10:30',
      status: 'scheduled',
    }).ok,
    false
  );
  assert.equal(
    validateAppointmentMandatoryFields({
      patientName: 'رضا احمدی',
      doctorName: '',
      unitName: 'یونیت ۱',
      dateKey: '1405-10-04',
      time: '10:30',
      status: 'scheduled',
    }).ok,
    false
  );
  assert.equal(
    validateAppointmentMandatoryFields({
      patientName: 'رضا احمدی',
      doctorName: 'دکتر کریمی',
      unitName: '',
      dateKey: '1405-10-04',
      time: '10:30',
      status: 'scheduled',
    }).ok,
    false
  );
  assert.equal(
    validateAppointmentMandatoryFields({
      patientName: '',
      doctorName: '',
      unitName: '',
      dateKey: '1405-10-04',
      time: '10:30',
      status: 'cancelled',
    }).ok,
    true
  );
});

test('MD-DOM-TRT-01: accepts valid treatment and computes gross/final price', () => {
  const res = validateTreatmentDomainRules(
    {
      patientName: 'مریم رضایی',
      doctorName: 'دکتر کریمی',
      title: 'ترمیم کامپوزیت',
      dateKey: '1405-10-04',
      basePrice: 3000000,
      discount: 200000,
      finalPrice: 2800000,
      paidAmount: 1000000,
    },
    { isAdmin: false, maxSecretaryDiscountPercent: 10 }
  );
  assert.equal(res.ok, true);
});

test('MD-DOM-TRT-02: rejects missing required fields and excessive secretary discount', () => {
  assert.equal(
    validateTreatmentDomainRules(
      { patientName: '', doctorName: 'دکتر کریمی', title: 'عصب‌کشی', basePrice: 1000000 },
      { isAdmin: true }
    ).ok,
    false
  );
  const badDisc = validateTreatmentDomainRules(
    {
      patientName: 'رضا احمدی',
      doctorName: 'دکتر کریمی',
      title: 'ایمپلنت',
      dateKey: '1405-10-04',
      basePrice: 10000000,
      discount: 3000000,
      finalPrice: 7000000,
    },
    { isAdmin: false, maxSecretaryDiscountPercent: 10 }
  );
  assert.equal(badDisc.ok, false);
  if (!badDisc.ok) assert.equal(badDisc.code, 'FORBIDDEN_DISCOUNT_LIMIT');
});

test('MD-DOM-INV-01: accepts valid inventory item with non-negative stock and Jalali expiry', () => {
  assert.equal(
    validateInventoryDomainRules({
      name: 'کامپوزیت A2',
      quantity: 12,
      minQuantity: 3,
      expiryKey: '1407-06-15',
    }).ok,
    true
  );
});

test('MD-DOM-INV-02: rejects missing item name, negative quantity, or invalid Jalali expiry', () => {
  assert.equal(validateInventoryDomainRules({ name: '', quantity: 5, minQuantity: 1 }).ok, false);
  assert.equal(validateInventoryDomainRules({ name: 'گاز استریل', quantity: -1, minQuantity: 2 }).ok, false);
  assert.equal(
    validateInventoryDomainRules({ name: 'لیدوکائین', quantity: 10, minQuantity: 2, expiryKey: '1406-13-45' }).ok,
    false
  );
});

test('MD-DOM-LAB-01: accepts valid lab order with required patient/workType and valid Jalali dates', () => {
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'سارا کریمی',
      workType: 'روکش زیرکونیا',
      cost: 4500000,
      sendDateKey: '1405-10-01',
      dueDateKey: '1405-10-08',
    }).ok,
    true
  );
});

test('MD-DOM-LAB-02: rejects missing workType, negative cost, or invalid Jalali date', () => {
  assert.equal(validateLabOrderDomainRules({ patientName: 'سارا کریمی', workType: '' }).ok, false);
  assert.equal(validateLabOrderDomainRules({ patientName: 'سارا کریمی', workType: 'روکش', cost: -500 }).ok, false);
  assert.equal(
    validateLabOrderDomainRules({
      patientName: 'سارا کریمی',
      workType: 'روکش',
      dueDateKey: '1405-15-99',
    }).ok,
    false
  );
});
