import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRecoveryCandidates,validateRecoveryBatch,classifyRecoveryBatch,summarizeRecoveryPlan} from '../src/lib/recoveryPatientPlan.mjs';
const a={id:'a',fileNumber:'F1',nationalId:'N1'}, b={id:'b',fileNumber:'F2',nationalId:'N2'};
const entry=(rows,store='patients_idx')=>({source:'legacy-v3',store,rows:rows.map((value,i)=>({key:String(i),value}))});
test('same identity occurrences are counted, not treated as identical clinical content',()=>{
 const n=normalizeRecoveryCandidates([entry([a,{...a,notes:'different'},b])]);
 assert.equal(n.candidates.length,2);assert.equal(n.candidates[0].occurrences,2);
});
test('file or national identity collisions inside archive require manual review',()=>{
 const n=normalizeRecoveryCandidates([entry([a,{...b,fileNumber:'F1'},{...b,nationalId:'N1'}])]);
 assert.ok(n.candidates.every(c=>c.archiveConflict));
});
test('snapshot patients extracted but other collections excluded',()=>{
 const n=normalizeRecoveryCandidates([{store:'clinic_kv',rows:[{key:'snapshot_v3',value:{patients:[a],treatments:[{id:'t'}]}}]}]);
 assert.equal(n.candidates.length,1);assert.equal(n.excluded,1);
});
test('malformed records and unrecognized stores never become candidates',()=>{
 const n=normalizeRecoveryCandidates([entry([{id:'',fileNumber:'F1'},null]),entry([a],'sync_outbox')]);
 assert.equal(n.invalid,2);assert.equal(n.excluded,1);assert.equal(n.candidates.length,0);
});
test('exact id/file/national match is identity-only, not clinical equality',()=>{
 assert.deepEqual(classifyRecoveryBatch([a],[{...a,notes:'different'}]),[{status:'same_identity',matches:1}]);
});
test('same file number but different id is conflict; archived rows block automatic recovery',()=>{
 assert.equal(classifyRecoveryBatch([a],[{...b,fileNumber:'F1'}])[0].status,'conflict');
 assert.equal(classifyRecoveryBatch([a],[{...a,archivedAt:'2026-01-01'}])[0].status,'archived_or_conflict');
});
test('shared phone alone is never used as identity',()=>{
 assert.equal(classifyRecoveryBatch([{...a,phone:'123'}],[{...b,phone:'123'}])[0].status,'no_exact_match');
});
test('multiple database matches cannot be automatically reconciled',()=>{
 assert.equal(classifyRecoveryBatch([a],[a,{...b,nationalId:'N1'}])[0].status,'conflict');
});
test('blank national identifiers do not match unrelated patients',()=>{
 assert.equal(classifyRecoveryBatch([{...a,nationalId:''}],[{...b,nationalId:''}])[0].status,'no_exact_match');
});
test('invalid or oversized batches and incomplete response are rejected',()=>{
 assert.equal(validateRecoveryBatch([]),false);assert.equal(validateRecoveryBatch(Array(101).fill(a)),false);
 assert.equal(validateRecoveryBatch([{...a,id:' a'}]),false);
 assert.throws(()=>summarizeRecoveryPlan(normalizeRecoveryCandidates([entry([a])]),[]));
});
test('summary counts partition identity candidates without calling any candidate safe to import',()=>{
 const n=normalizeRecoveryCandidates([entry([a,a,b])]);
 const s=summarizeRecoveryPlan(n,classifyRecoveryBatch(n.candidates,[a]));
 assert.equal(s.sameIdentity,1);assert.equal(s.noExactMatch,1);assert.equal(s.duplicateOccurrences,1);
 assert.equal(s.total,2);
});
