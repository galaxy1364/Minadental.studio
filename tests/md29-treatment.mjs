import test from 'node:test';
import assert from 'node:assert/strict';
import {syncTreatmentVisit} from '../src/domain/treatmentVisit.ts';

const link={id:'a',patientId:'p',doctorName:'doctor',dateKey:'1405-10-10',time:'10:00'};
const current={...link,status:'arrived'};
const saved={patientId:'p',doctorName:'doctor',dateKey:link.dateKey,status:'completed'};

test('a plan never finishes a visit, in-progress and completed are separate',async()=>{
  const writes=[];
  for (const status of ['planned','in_progress','completed']){
    await syncTreatmentVisit(link,current,{...saved,status},true,async row=>writes.push(row.status));
  }
  assert.deepEqual(writes,['in_progress','completed']);
});
test('changed identity, slot or inactive visit cannot be overwritten',async()=>{
  let writes=0;
  const save=async()=>{writes++};
  for(const patch of [{id:'b'},{patientId:'other'},{time:'11:00'},{doctorName:'other'},
    {dateKey:'1405-10-12'},{status:'no_show'},{status:'cancelled'},{status:'waitlist'}])
    assert.equal(await syncTreatmentVisit(link,{...current,...patch},saved,true,save),'review');
  for(const patch of [{patientId:'other'},{doctorName:'other'},{dateKey:'1405-10-12'}])
    assert.equal(await syncTreatmentVisit(link,current,{...saved,...patch},true,save),'review');
  assert.equal(await syncTreatmentVisit(link,undefined,saved,true,save),'review');
  assert.equal(await syncTreatmentVisit(link,current,saved,false,save),'review');
  assert.equal(await syncTreatmentVisit(null,current,saved,true,save),'unchanged');
  assert.equal(await syncTreatmentVisit(link,{...current,status:'completed'},saved,true,save),'unchanged');
  assert.equal(writes,0);
});
test('calendar write failure is a review outcome, no automatic retry',async()=>{
  let attempts=0;
  const outcome=await syncTreatmentVisit(link,current,saved,true,async()=>{attempts++;throw Error('CONFLICT_STALE_VERSION')});
  assert.equal(outcome,'review');
  assert.equal(attempts,1);
});
