import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftWriteQueue,draftOperationAllowed,makeTreatmentCheckpoint} from '../src/lib/treatmentDraftPolicy.mjs';
const fields={patientId:'fixture',doctorId:'doctor',notes:'before'};
test('failed pre-submit checkpoint permits retry without a clinical write',async()=>{
 let count=0;const q=createDraftWriteQueue(async()=>{if(++count===1)throw Error('quota');});
 await assert.rejects(q.checkpoint(fields,'submission_started'));
 await q.checkpoint(fields,'submission_started');assert.equal(count,2);
 await assert.rejects(q.checkpoint(fields,'submission_started'));
});
test('submission reserves immediately and cannot race another submit or autosave',async()=>{
 let release;const q=createDraftWriteQueue(()=>new Promise(r=>release=r));
 const p=q.checkpoint(fields,'submission_started');
 await assert.rejects(q.checkpoint(fields,'submission_started'));await assert.rejects(q.checkpoint(fields,'editing'));
 release();await p;await assert.rejects(q.checkpoint(fields));
});
test('earlier edits persist in sequence before the submission marker',async()=>{
 const order=[];const q=createDraftWriteQueue(async(f,p)=>order.push([f.notes,p]));
 const a=q.checkpoint(fields);const b=q.checkpoint({...fields,notes:'later'},'submission_started');await Promise.all([a,b]);
 assert.deepEqual(order,[['before','editing'],['later','submission_started']]);
});
test('form data is captured before delayed asynchronous writes',async()=>{
 const f={...fields};let saved;const q=createDraftWriteQueue(async(v)=>{saved=v;});
 const p=q.checkpoint(f);f.notes='after';await p;assert.equal(saved.notes,'before');
});
test('persisted marker blocks retry even after an uncertain persistence error',async()=>{
 let durable;const q=createDraftWriteQueue(async(f,p)=>{durable=makeTreatmentCheckpoint(durable,f,p,1);throw Error('ack lost');});
 await assert.rejects(q.checkpoint(fields,'submission_started'));await assert.rejects(q.checkpoint(fields,'submission_started'),/DRAFT_RECONCILIATION_REQUIRED/);
});
test('failed autosave does not poison subsequent queue writes',async()=>{
 let count=0;const q=createDraftWriteQueue(async()=>{if(++count===1)throw Error('abort');});
 await assert.rejects(q.checkpoint(fields));await q.checkpoint(fields);assert.equal(count,2);
});
test('active closing, preparing and sending phases prevent new actions',()=>{
 for(const phase of ['closing','preparing','sending']) for(const action of ['submit','close','open','edit'])assert.equal(draftOperationAllowed(phase,action),false);
});
test('review permits explicit close but never edits or resubmission',()=>{
 assert.equal(draftOperationAllowed('review','close'),true);for(const action of ['submit','edit','open'])assert.equal(draftOperationAllowed('review',action),false);
 assert.equal(draftOperationAllowed('idle','submit'),true);assert.equal(draftOperationAllowed('idle','close'),true);
});
