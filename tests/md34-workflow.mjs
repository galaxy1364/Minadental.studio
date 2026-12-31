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
test('mock native selection lifecycle and user preference',async()=>{
  const calls=[];
  globalThis.window={Capacitor:{isNativePlatform:()=>true,nativePromise:async(_,method,args)=>calls.push([method,args])}};
  globalThis.localStorage={getItem:key=>key.includes('sound')?'false':'true'};
  triggerHaptic('selection');
  await new Promise(resolve=>setImmediate(resolve));
  triggerHaptic('success');
  globalThis.localStorage.getItem=()=> 'false';
  triggerHaptic('warning');
  assert.deepEqual(calls.map(c=>c[0]),['selectionStart','selectionChanged','selectionEnd','notification']);
  assert.equal(calls[3][1].type,'SUCCESS');
});
