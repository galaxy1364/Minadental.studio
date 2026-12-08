import test from 'node:test';
import assert from 'node:assert/strict';
import {createVaultHeader,deriveVaultIndexKey} from '../src/lib/clinicVault.mjs';
import {encodeQueuedRow,decodeQueuedRow,replayEncryptedRows,legacyRecoveryCount,encodeExistingQueuedRow} from '../src/lib/encryptedOutboxPolicy.mjs';
const phrase='test-only-strong-outbox-passphrase';
const {header,key}=await createVaultHeader(phrase,'scope-a');
const grant={scope:'scope-a',key,indexKey:await deriveVaultIndexKey(phrase,header.salt)};
const actor='actor-a';
const item={id:'patient:p1',method:'UPSERT',entityType:'patient',entityId:'p1',payload:{id:'p1',name:'بیمار آزمایشی',phone:'9121234567'},createdAt:1};
test('queue metadata and payload are encrypted; logical id is not a storage key',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 assert.deepEqual(Object.keys(row).sort(),['encrypted','id','revision']);
 assert.match(row.id,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(row).includes(item.payload.phone));
 assert.deepEqual((await decodeQueuedRow(grant,actor,row)).payload,item.payload);
});
test('wrong actor and wrong permission scope are rejected',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 await assert.rejects(decodeQueuedRow(grant,'actor-b',row));
 await assert.rejects(decodeQueuedRow({...grant,scope:'scope-b'},actor,row));
});
test('coalescing preserves earlier partial fields',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 const prior=await decodeQueuedRow(grant,actor,row);
 const next=await encodeQueuedRow(grant,actor,{...item,payload:{name:'Updated'}},'r2',prior);
 assert.equal(row.id,next.id);assert.equal((await decodeQueuedRow(grant,actor,next)).payload.phone,item.payload.phone);
});
test('revision and ciphertext substitution are detected',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 await assert.rejects(decodeQueuedRow(grant,actor,{...row,revision:'r2'}));
 await assert.rejects(decodeQueuedRow(grant,actor,{...row,id:'other'}));
});
test('blocked records are retained but not replayed',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 const rec=await decodeQueuedRow(grant,actor,row);
 const blocked=await encodeExistingQueuedRow(grant,row.id,{...rec,revision:'r2',blockedReason:'forbidden'});
 assert.deepEqual(await replayEncryptedRows(grant,actor,[blocked]),[]);
 assert.equal((await decodeQueuedRow(grant,actor,blocked)).blockedReason,'forbidden');
});
test('queued replay carries originating vault scope',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');
 const [replay]=await replayEncryptedRows(grant,actor,[row]);
 assert.equal(replay.vaultScope,grant.scope);assert.equal(replay.id,item.id);assert.equal(replay.ownerUid,actor);
});
test('old records count for recovery without adopting another actor',()=>{
 assert.equal(legacyRecoveryCount([{ownerUid:'actor-b'},{ownerUid:'actor-a'},{id:'legacy'}],actor),2);
});
test('tampered queue fails closed rather than returning an empty successful queue',async()=>{
 const row=await encodeQueuedRow(grant,actor,item,'r1');row.encrypted.cipher[0]^=1;
 await assert.rejects(replayEncryptedRows(grant,actor,[row]));
});
