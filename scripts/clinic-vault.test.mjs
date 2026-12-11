import test from 'node:test';
import assert from 'node:assert/strict';
import { createVaultHeader, unlockVaultHeader, sealVaultRecord, openVaultRecord, deriveVaultKey } from '../src/lib/clinicVault.mjs';
const scope = 'test-account-scope';
const phrase = 'test-only-strong-passphrase';
const { header, key } = await createVaultHeader(phrase, scope);
test('AES-GCM round trip preserves Persian clinical data and key is non-extractable', async () => {
  const value = { patient: 'بیمار آزمایشی', notes: 'یادداشت', amount: 150, documents: ['data:image/png;base64,abc'] };
  const enc = await sealVaultRecord(key, scope, 'snapshot', value);
  assert.deepEqual(await openVaultRecord(key, scope, 'snapshot', enc), value);
  assert.equal(key.extractable, false);
  assert.ok(!JSON.stringify(enc).includes(value.patient));
});
test('correct passphrase unlocks existing header', async () => {
  const unlocked = await unlockVaultHeader(phrase, scope, header);
  const enc = await sealVaultRecord(key, scope, 'backup', { test: true });
  assert.deepEqual(await openVaultRecord(unlocked, scope, 'backup', enc), { test: true });
});
test('incorrect passphrase and wrong scope cannot unlock', async () => {
  await assert.rejects(unlockVaultHeader('wrong-test-passphrase', scope, header));
  await assert.rejects(unlockVaultHeader(phrase, 'other-account', header));
});
test('ciphertext tampering fails authentication', async () => {
  const enc = await sealVaultRecord(key, scope, 'record', ['test']);
  enc.cipher[0] ^= 1;
  await assert.rejects(openVaultRecord(key, scope, 'record', enc));
});
test('swapped record keys and account scopes fail authentication', async () => {
  const enc = await sealVaultRecord(key, scope, 'attachments:p1', [1,2]);
  await assert.rejects(openVaultRecord(key, scope, 'attachments:p2', enc));
  await assert.rejects(openVaultRecord(key, 'other', 'attachments:p1', enc));
});
test('random IVs differ for repeated identical content', async () => {
  const a = await sealVaultRecord(key, scope, 'record', 'same');
  const b = await sealVaultRecord(key, scope, 'record', 'same');
  assert.notDeepEqual(a.iv, b.iv);
  assert.notDeepEqual(a.cipher, b.cipher);
});
test('short passphrase and unsupported formats are rejected', async () => {
  await assert.rejects(deriveVaultKey('short', header.salt));
  await assert.rejects(unlockVaultHeader(phrase, scope, { ...header, version: 99 }));
  await assert.rejects(openVaultRecord(key, scope, 'record', { version: 99 }));
});
test('vault header contains no passphrase or extractable key', () => {
  assert.deepEqual(Object.keys(header).sort(), ['iterations','salt','verifier','version']);
  assert.ok(!JSON.stringify(header).includes(phrase));
});
