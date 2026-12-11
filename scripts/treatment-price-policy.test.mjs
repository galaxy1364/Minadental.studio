import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTreatmentPricePolicy } from '../src/lib/treatmentPricePolicy.mjs';
const locked = { basePrice: 1000, discount: 100, finalPrice: 900, priceLocked: true };
const attempted = { basePrice: 1, discount: 0, finalPrice: 1, priceLocked: false };
test('locked price and lock cannot be overridden by unauthorized staff', () => {
  assert.deepEqual(resolveTreatmentPricePolicy(attempted, locked, false), locked);
});
test('repeated requests cannot bypass price lock', () => {
  const first = resolveTreatmentPricePolicy(attempted, locked, false);
  assert.deepEqual(resolveTreatmentPricePolicy(attempted, first, false), locked);
});
test('new records are locked by default without price lock permission', () => {
  assert.deepEqual(resolveTreatmentPricePolicy(attempted, undefined, false), { ...attempted, priceLocked: true });
});
test('authorized price changes remain possible', () => {
  assert.deepEqual(resolveTreatmentPricePolicy(attempted, locked, true), attempted);
});
test('editing an unlocked price does not silently change its lock', () => {
  assert.deepEqual(resolveTreatmentPricePolicy({ ...attempted, priceLocked: true }, { ...locked, priceLocked: false }, false), attempted);
});
test('authorized edit without lock field preserves existing lock state', () => {
  const { priceLocked, ...incoming } = attempted;
  assert.equal(resolveTreatmentPricePolicy(incoming, { ...locked, priceLocked: false }, true).priceLocked, false);
});
