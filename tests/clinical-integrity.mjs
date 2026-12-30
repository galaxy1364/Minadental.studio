import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../src/domain/clinicRules.ts';

const a = {id:'a', patientId:'p1', patientName:'آزمون', patientPhone:'09000000000', time:'09:00', dateKey:'1405-10-07', doctorName:'پزشک', unitName:'یونیت اول'};
for (const change of [{patientName:'کودک دوم'}, {patientPhone:'09000000001'}]) {
  test('separate appointment identities '+Object.keys(change)[0], () => {
    const b={...a,...change,id:'b',patientId:'p2',time:'12:00'};
    assert.equal(rules.checkAppointmentDomainRules(b,[a]).ok,true);
    assert.equal(rules.checkAppointmentDomainRules({...b,time:'09:05'},[a]).ok,false);
    assert.equal(rules.checkAppointmentDomainRules({...b,patientId:'p1'},[a]).ok,false);
  });
}
test('reject reversed lab dates',()=>assert.equal(rules.validateLabOrderDomainRules({patientName:'نمونه',workType:'test',sendDateKey:'1405-10-07',dueDateKey:'۱۴۰۵/۱۰/۰۶'}).ok,false));
test('invalid supplied check reference is not an empty optional value',()=>assert.equal(rules.validateFinancialDomainRules({kind:'check',amount:5,sayadiId:'abc'}).ok,false));
test('foreign document is not an Iranian national ID',()=>{
 for(const nationalId of ['A1234567','123456789012']){
 const patient={fullName:'آزمون',phone:a.patientPhone,nationalId};
 assert.equal(rules.validatePatientDomainRules({...patient,idType:'foreign'}).ok,true);
 assert.equal(rules.validatePatientDomainRules(patient).ok,false);
 }
});
test('zero receipt',()=>assert.equal(rules.validateFinancialDomainRules({kind:'payment',amount:0,status:'paid'}).ok,false));
test('20k interval cases',()=>{
 const fmt=t=>[Math.floor(t/60),t%60].map(i=>String(i).padStart(2,'0')).join(':');
 for(let t=420;t<620;t++) for(let d=15;d<65;d++) for(const other of ['doctorName','unitName']){
  const b={...a,id:'b',patientId:'p2',patientPhone:'',patientName:'دوم',time:fmt(t),durationMin:d,[other]:'دیگر'};
  assert.equal(rules.checkAppointmentDomainRules(b,[a]).ok,t>=585||t+d<=540);
 }
});
test('50k exact splits',()=>{
 for(let i=1;i<=50000;i++){
  const count=i%120+1, total=i*7919, parts=rules.splitInstallmentsExact(total,count);
  assert.equal(parts.length,count);
  assert.equal(parts.reduce((a,b)=>a+b,0),total);
  assert.ok(Math.max(...parts)-Math.min(...parts)<=1);
 }
});
import {ownsRecord,resolveImplant,ImplantAllocationError} from '../src/domain/clinicalIdentity.ts';
import * as storage from '../src/utils/clinicIndexedDb.ts';
test('no cross-patient matching or ambiguous implant allocation',()=>{
  const a={patientId:'p1',patientName:'نمونه',toothPalmer:'UR 6'};
  const b={...a,patientId:'p2'}, item={...b,title:'قسط ایمپلنت'};
  assert.equal(ownsRecord('p1','p2'),false);
  assert.equal(ownsRecord('',''),false);
  assert.equal(ownsRecord('p1','p1'),true);
  assert.equal(resolveImplant([a,b],item),b);
  assert.equal(resolveImplant([a,b],{...item,title:'جرمگیری'}),undefined);
  for(const rows of [[a],[b,b],[]]) assert.throws(()=>resolveImplant(rows,item),ImplantAllocationError);
  assert.throws(()=>resolveImplant([b],{...item,toothPalmer:''}),ImplantAllocationError);
});
// In-memory event adapter, not browser or device evidence.
function fixture() {
  const data=new Map();
  let full=false;
  const db={transaction(){
    const tx={objectStore:key=>{
      if(!data.has(key)) data.set(key,new Map());
      const rows=data.get(key);
      return {
        get:k=>request(rows.get(k)), getAll:()=>request([...rows.values()]),
        put:(v,k)=>{if(full) throw new DOMException('test','QuotaExceededError');rows.set(k??v.id,v)},
        add:(v,k)=>rows.set(k,v),delete:k=>rows.delete(k)
      };
    }};
    setImmediate(()=>tx.oncomplete?.());
    return tx;
  }};
  function request(result){const req={result};queueMicrotask(()=>req.onsuccess?.());return req}
  return {open:()=>request(db),quota:()=>{full=true}};
}
test('stale ACK, retry and quarantine preserve a later edit',async t=>{
  const fake=fixture();
  globalThis.indexedDB=fake; t.after(()=>{delete globalThis.indexedDB});
  const send=v=>storage.idbEnqueueOutbox({id:'a',entityType:'appointment',method:'UPSERT',entityId:'a',createdAt:v,payload:{v}});
  assert.equal(await send(1),true);
  const [old]=await storage.idbReadOutbox();
  assert.equal(await send(2),true);
  assert.equal(await storage.acknowledgeOutboxItem(old),false);
  assert.equal(await storage.idbUpdateOutboxItem({...old,attempts:2}),false);
  assert.equal(await storage.idbBlockOutboxItem(old,'invalid'),false);
  const [current]=await storage.idbReadOutbox();
  assert.equal(current.payload.v,2);
  assert.equal(await storage.acknowledgeOutboxItem(current),true);
  assert.deepEqual(await storage.idbReadOutbox(),[]);
  const backup=[{id:'qa',payloadJson:'{}'}];
  assert.equal(await storage.idbWriteBackups(backup),true);
  assert.deepEqual(await storage.idbReadBackups(),backup);
  fake.quota();
  assert.equal(await send(3),false);
  assert.equal(await storage.idbWriteBackups([]),false);
  assert.deepEqual(await storage.idbReadBackups(),backup);
});

import {snapshotCollections,hasRestoreCollections} from '../src/domain/restoreShape.ts';
test('partial backups and placeholders never qualify for full restore',()=>{
  const full={clinicName:'آزمون',reminderPrefs:{},...Object.fromEntries(snapshotCollections.map(k=>[k,[]]))};
  assert.equal(hasRestoreCollections(full),true);
  for(const k of snapshotCollections) {
    const copy={...full};
    delete copy[k];
    assert.equal(hasRestoreCollections(copy),false,k);
  }
  assert.equal(hasRestoreCollections({mode:'indexeddb_and_file_offload'}),false);
  assert.equal(hasRestoreCollections({...full,patients:[null]}),false);
});
test('without a stable second ID keep provisional phone guard',()=>{
  for (const patientId of ['','pat-new-temp']) {
    assert.equal(rules.isSamePatientIdentity(a,{patientId,patientPhone:'+989000000000'}),true);
  }
});

import {applyCollection,installmentStep} from '../src/domain/collection.ts';
import {packFinancialNotesForSql,unpackFinancialItem} from '../src/utils/financialMeta.ts';
const due={id:'due1',patientId:'p1',kind:'installment',toothPalmer:'UR 6',status:'pending',
  dueDateKey:'1405-10-07',amount:8000000,installmentPlanId:'plan',installmentTotalCount:6};
const payment={...due,id:'payment1',kind:'payment',status:'paid'};
const request={id:due.id,amount:due.amount,paidCount:0,dueDateKey:due.dueDateKey};
test('collection advances one row only, stale and wrong patient rejected',()=>{
 const next=applyCollection(due,payment,request);
 assert.equal(next.status,'paid');
 assert.equal(due.status,'pending');
 assert.throws(()=>applyCollection(next,payment,request));
 for(const patch of [{patientId:'p2'},{toothPalmer:'UL 1'},{amount:0},{amount:5000000},{amount:11000000},{status:'pending'}]){
  assert.throws(()=>applyCollection(due,{...payment,...patch},request));
 }
 assert.equal(unpackFinancialItem({notes:packFinancialNotesForSql(next)}).lastInstallmentReceiptId,payment.id);
 assert.equal(unpackFinancialItem({notes:packFinancialNotesForSql({receiptForInstallmentId:due.id})}).receiptForInstallmentId,due.id);
});
test('legacy schedule carries integer remainder once and rejects repeated step',()=>{
 let row={...due,installmentPlanId:undefined,amount:48000001,installmentAmountEach:8000000};
 let total=0;
 for(let n=0;n<6;n++){
   const amount=installmentStep(row).amount;
   const req={...request,amount:row.amount,paidCount:n};
   const receipt={...payment,id:'step'+n,amount};
   total+=amount;
   row=applyCollection(row,receipt,req);
   assert.throws(()=>applyCollection(row,receipt,req));
 }
 assert.equal(total,48000001);
 assert.equal(row.status,'paid');
});
