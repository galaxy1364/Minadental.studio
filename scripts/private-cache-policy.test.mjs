import test from 'node:test';
import assert from 'node:assert/strict';
import { createVaultHeader, deriveVaultIndexKey, privateIndexToken, sealVaultRecord, openVaultRecord } from '../src/lib/clinicVault.mjs';
import { mergeByStableId, privateRowRevision, phoneBucketAfterUpdate, isPrivateRow } from '../src/lib/privateCachePolicy.mjs';
const phrase = 'test-only-private-index-passphrase';
const { header, key } = await createVaultHeader(phrase, 'scope-a');
const indexKey = await deriveVaultIndexKey(phrase, header.salt);
test('phone index token contains no raw phone and is deterministic', async () => {
  const token = await privateIndexToken(indexKey, 'scope-a', 'phone', '9121234567');
  assert.match(token, /^[a-f0-9]{64}$/); assert.ok(!token.includes('9121234567'));
  assert.equal(token, await privateIndexToken(indexKey, 'scope-a', 'phone', '9121234567'));
  assert.equal(indexKey.extractable, false);
});
test('index namespaces cannot be substituted across accounts or data kinds', async () => {
  const a = await privateIndexToken(indexKey, 'scope-a', 'phone', 'same');
  assert.notEqual(a, await privateIndexToken(indexKey, 'scope-b', 'phone', 'same'));
  assert.notEqual(a, await privateIndexToken(indexKey, 'scope-a', 'patient', 'same'));
});
test('wrong passphrase produces different index token', async () => {
  const other = await deriveVaultIndexKey('different-test-passphrase', header.salt);
  assert.notEqual(await privateIndexToken(indexKey, 'scope-a', 'phone', '1234567890'), await privateIndexToken(other, 'scope-a', 'phone', '1234567890'));
});
test('updates retain other patients sharing a phone', () => {
  assert.deepEqual(mergeByStableId([{id:'a',name:'old'},{id:'b',name:'B'}],[{id:'a',name:'new'}]), [{id:'a',name:'new'},{id:'b',name:'B'}]);
});
test('changed phone removes outdated membership while retaining relatives', () => {
  const old = [{id:'a',phone:'1'},{id:'b',phone:'1'}];
  assert.deepEqual(phoneBucketAfterUpdate(old,[{id:'a',phone:'2'}],'1',p=>[p.phone]), [{id:'b',phone:'1'}]);
});
test('encrypted call row cannot be opened under a different row key', async () => {
  const payload = {id:'call-a',phone:'9121234567',matchedPatientName:'بیمار آزمایشی'};
  const enc = await sealVaultRecord(key,'scope-a','calls:token-a',payload);
  assert.deepEqual(await openVaultRecord(key,'scope-a','calls:token-a',enc),payload);
  await assert.rejects(openVaultRecord(key,'scope-a','calls:token-b',enc));
  assert.ok(!JSON.stringify(enc).includes(payload.phone));
});
test('revision comparison detects stale, missing and malformed rows', () => {
  assert.equal(privateRowRevision(undefined),null);
  assert.equal(privateRowRevision({revision:'r1'}),'r1');
  assert.notEqual(privateRowRevision({revision:'r2'}),'r1');
  assert.equal(privateRowRevision({phone:'raw'}),'invalid');
  assert.equal(isPrivateRow({id:'token',revision:'r',encrypted:{format:'minadental-vault'}}),true);
  assert.equal(isPrivateRow({id:'token',revision:'r',phone:'raw'}),false);
});
