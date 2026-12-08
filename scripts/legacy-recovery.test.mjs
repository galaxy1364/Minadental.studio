import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryArchive,inspectRecoveryArchive,summarizeRecovery} from '../src/lib/legacyRecoveryArchive.mjs';
const phrase='test-only-legacy-recovery-strong';
const rows=[{source:'legacy-v3',store:'sync_outbox',rows:[{key:'mutation:1',value:{patient:'بیمار آزمایشی',phone:'9121234567',amount:42}}]},{source:'legacy-localStorage',store:'localStorage',rows:[{key:'minadental_clinic_state_v1',value:'{"test":true}'}]}];
const serialized=await createRecoveryArchive(phrase,rows);
test('portable archive exposes no patient data or source inventory before unlock',()=>{
 assert.ok(!serialized.includes('9121234567'));assert.ok(!serialized.includes('بیمار آزمایشی'));assert.ok(!serialized.includes('sync_outbox'));assert.ok(!serialized.includes(phrase));
});
test('correct archive passphrase verifies source counts without returning records',async()=>{
 const result=await inspectRecoveryArchive(phrase,serialized);
 assert.deepEqual(result.summary,summarizeRecovery(rows));assert.ok(!Object.hasOwn(result,'entries'));
});
test('incorrect archive passphrase fails closed',async()=>{
 await assert.rejects(inspectRecoveryArchive('wrong-test-recovery-password',serialized));
});
test('modified archive identifier or ciphertext is rejected',async()=>{
 const a=JSON.parse(serialized);a.archiveId='00000000-0000-0000-0000-000000000000';
 await assert.rejects(inspectRecoveryArchive(phrase,JSON.stringify(a)));
 const b=JSON.parse(serialized);b.sealed.cipher=(b.sealed.cipher[0]==='A'?'B':'A')+b.sealed.cipher.slice(1);
 await assert.rejects(inspectRecoveryArchive(phrase,JSON.stringify(b)));
});
test('invalid sources, rows and short passphrases fail before archive creation',async()=>{
 await assert.rejects(createRecoveryArchive(phrase,[{source:'other',store:'clinic_kv',rows:[]}]));
 await assert.rejects(createRecoveryArchive(phrase,[{source:'legacy-v3',store:'clinic_kv',rows:[{key:'x'}]}]));
 await assert.rejects(createRecoveryArchive('short',rows));
});
test('non recovery input is rejected without restoring any data',async()=>{
 await assert.rejects(inspectRecoveryArchive(phrase,'{"format":"other","version":1}'));
});
