import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewClinicFinance, canViewTreatmentFinance, projectTreatmentFinance, mergeTreatmentEdit } from '../src/lib/treatmentAccessPolicy.mjs';
const role = (role, id = 's1', permissions = []) => ({ isOwner: false, staff: { role, id, name: 'Same Name', permissions } });
const treatment = { id: 't1', patientId: 'p1', serviceId: 'service1', doctorId: 'd1', doctorName: 'Same Name', title: 'Clinical treatment', status: 'completed', dateKey: '1405-09-01', basePrice: 100, discount: 10, finalPrice: 90, paidAmount: 50, labCost: 15, insuranceShare: 20, insurancePaidAmount: 5, insuranceBatchCode: 'hidden', notes: 'Clinical note', serviceItems: [{ id: 'line', price: 100 }], consumedInventory: [{ itemId: 'i1', lotNumber: 'lot1', quantity: 1, unitCost: 12 }] };
test('finance permission, administrator and owner retain financial access', () => {
  for (const ctx of [role('secretary', 's1', ['finance_view']), role('secretary', 's1', ['finance_manage']), role('admin'), { ...role('secretary'), isOwner: true }]) {
    assert.equal(canViewClinicFinance(ctx), true);
    assert.deepEqual(projectTreatmentFinance(ctx, treatment), treatment);
  }
});
test('unprivileged secretary and assistant receive redacted amounts', () => {
  for (const ctx of [role('secretary'), role('assistant')]) {
    const safe = projectTreatmentFinance(ctx, treatment);
    assert.equal(safe.finalPrice, 0); assert.equal(safe.insuranceShare, 0);
    assert.equal(safe.insuranceBatchCode, undefined); assert.equal(safe.notes, treatment.notes);
    assert.equal(safe.serviceItems[0].price, 0); assert.equal(safe.consumedInventory[0].unitCost, undefined);
  }
});
test('own doctor access requires a matching stable identifier, not matching names', () => {
  assert.equal(canViewTreatmentFinance(role('doctor', 'd1'), treatment), true);
  assert.equal(canViewTreatmentFinance(role('doctor', 'd2'), treatment), false);
  assert.equal(canViewTreatmentFinance(role('doctor', 'd1'), { doctorName: 'Same Name' }), false);
});
test('projection does not mutate the source', () => {
  const snapshot = structuredClone(treatment); projectTreatmentFinance(role('assistant'), treatment);
  assert.deepEqual(treatment, snapshot);
});
test('partial authorized edit preserves omitted clinical and financial fields', () => {
  const merged = mergeTreatmentEdit({ id: 't1', notes: 'Updated' }, treatment, role('admin'));
  assert.deepEqual(merged, { ...treatment, notes: 'Updated' });
});
test('redacted copy cannot zero stored financial amounts or replace insurance data', () => {
  const ctx = role('assistant'); const safe = projectTreatmentFinance(ctx, treatment);
  const merged = mergeTreatmentEdit({ ...safe, notes: 'Updated', doctorId: 's1', insuranceBatchCode: 'forged' }, treatment, ctx);
  assert.equal(merged.finalPrice, 90); assert.equal(merged.paidAmount, 50); assert.equal(merged.insuranceBatchCode, 'hidden');
  assert.equal(merged.consumedInventory[0].unitCost, 12); assert.equal(merged.notes, 'Updated');
});
test('partial edit cannot silently change patient or service identity', () => {
  const merged = mergeTreatmentEdit({ id: 'other', patientId: 'p2', serviceId: 's2' }, treatment, role('admin'));
  assert.equal(merged.id, 't1'); assert.equal(merged.patientId, 'p1'); assert.equal(merged.serviceId, 'service1');
});
test('new records retain supplied fields, prior financial visibility does not grant global finance', () => {
  assert.deepEqual(mergeTreatmentEdit(treatment, undefined, role('assistant')), treatment);
  assert.equal(canViewClinicFinance(role('doctor', 'd1')), false);
});

test('a doctor cannot claim another doctor’s treatment to gain financial visibility', () => {
  const ctx = role('doctor', 'd2');
  const merged = mergeTreatmentEdit({ doctorId: 'd2', doctorName: 'New name', finalPrice: 1 }, treatment, ctx);
  assert.equal(merged.doctorId, 'd1'); assert.equal(merged.doctorName, treatment.doctorName);
  assert.equal(canViewTreatmentFinance(ctx, merged), false);
  assert.equal(merged.finalPrice, treatment.finalPrice);
});
