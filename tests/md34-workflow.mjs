import test from 'node:test';
import assert from 'node:assert/strict';
import {labReviewIssues} from '../src/domain/labReview.ts';
import {triggerHaptic} from '../src/utils/haptics.ts';
const draft={labPatientId:'p',labType:'fixed',selectedLabName:'QA',labUnitCount:1,resolvedWorkType:'crown',resolvedMaterial:'m',labTooth:'UR 1',labDoctor:'doctor',sendDate:'1405-10-01',dueDate:'1405-10-05',labCourierPhone:'',labCost:0,labPatientCharge:0,labLinkedTreatmentId:'',treatments:[]};
for(const key of ['labPatientId','labType','selectedLabName','labUnitCount','resolvedWorkType','resolvedMaterial','labTooth','labDoctor','sendDate','dueDate']){
  test('required '+key,()=>assert.ok(labReviewIssues({...draft,[key]:key==='labUnitCount'?0:' '}).length));
}
test('optional fields and invalid values',()=>{
  assert.deepEqual(labReviewIssues(draft),[]);
  for (const patch of [{labTooth:'عمومی'},{labUnitCount:29},{labUnitCount:1.5},{sendDate:'1405-10-06'},{labPatientCharge:-1},{labCost:NaN},{labCourierPhone:'12'}])assert.ok(labReviewIssues({...draft,...patch}).length);
});
test('treatment belongs to patient and tooth',()=>{
  const linked={...draft,labLinkedTreatmentId:'a',treatments:[{id:'a',patientId:'p',toothPalmer:'UR 1'}]};
  assert.deepEqual(labReviewIssues(linked),[]);
  assert.ok(labReviewIssues({...linked,labPatientId:'q'}).length);
  assert.ok(labReviewIssues({...linked,labTooth:'UL 2'}).length);
});
test('quiet navigation, one short pulse, suppression and opt-out',async()=>{
 const calls=[];
 globalThis.window={Capacitor:{getPlatform:()=>'android',isNativePlatform:()=>true,nativePromise:async(_,method,args)=>calls.push([method,args])}};
 globalThis.localStorage={getItem:key=>key.includes('sound')?'false':'true'};
 for(const style of ['selection','light','keyPress'])triggerHaptic(style);
 assert.deepEqual(calls,[]);
 for(const style of ['success','medium','heavy','warning','error'])triggerHaptic(style);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[['vibrate',{duration:5}]]);
 await new Promise(resolve=>setTimeout(resolve,470));
 globalThis.localStorage.getItem=()=> 'false';
 triggerHaptic('warning');
 assert.equal(calls.length,1);
 globalThis.localStorage.getItem=()=> 'true';
 globalThis.window.Capacitor.getPlatform=()=> 'ios';
 triggerHaptic('success');
 assert.deepEqual(calls[1],['impact',{style:'LIGHT'}]);
});

import {linkedVisit, amountIssue} from '../src/domain/quickReview.ts';
test('no silent clipping and no ambiguous visit completion',()=>{
 const a={patientId:'p',doctorName:'d',dateKey:'today',status:'arrived'};
 const match=rows=>linkedVisit(rows,'p','d','today');
 assert.equal(match([a]),a);
 assert.equal(match([a,a]),undefined);
 for(const patch of [{patientId:''},{patientId:'q'},{doctorName:'other'},{dateKey:'yesterday'},{status:'scheduled'}])assert.equal(match([{...a,...patch}]),undefined);
 for(const paid of [101,-1,1.2,NaN,Infinity])assert.ok(amountIssue(100,paid));
 for(const paid of [0,50,100])assert.equal(amountIssue(100,paid),'');
});
