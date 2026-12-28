import test from 'node:test';
import assert from 'node:assert/strict';
import {getInstallmentRemainingAmount as remaining} from '../src/utils/guaranteeValidation.ts';
import {unpackFinancialItem,packFinancialNotesForSql} from '../src/utils/financialMeta.ts';
const rows=Array.from({length:6},(_,i)=>({id:'s'+i,patientId:'p',installmentPlanId:'plan',installmentTotalCount:6,kind:'installment',amount:1000000,status:'pending',dueDateKey:'1405-0'+(i+1)+'-01'}));
test('MD-TST-G00-CAT14-0049 · partial receipt survives SQL notes roundtrip',()=>{
 const row={...rows[0],installmentReceived:400000};
 assert.equal(remaining(unpackFinancialItem({...rows[0],notes:packFinancialNotesForSql(row)})),600000);
});
test('six dues, partial, advance, exact close, no principal mutation',async()=>{
 const {allocate}=await import('../src/domain/planReceipts.ts');
 const a=allocate(rows,'s0',400000);
 const b=allocate(a.rows,'s0',1800000);
 assert.deepEqual(b.rows.map(remaining),[0,0,800000,1000000,1000000,1000000]);
 assert.deepEqual(b.allocations.map(x=>x.amount),[600000,1000000,200000]);
 assert.ok(allocate(b.rows,'s2',3800000).rows.every(x=>x.status==='paid'));
 assert.equal(rows[0].status,'pending');
 for(const v of [0,-1,1.5,NaN,3800001]) assert.throws(()=>allocate(b.rows,'s2',v));
 for(const patch of [{patientId:'other'},{installmentPlanId:'other'},{id:'s0'},{status:'returned'},{installmentReceived:-1}])
 assert.throws(()=>allocate([...rows.slice(0,5),{...rows[5],...patch}],'s0',1));
 assert.throws(()=>allocate(rows.slice(1),'s1',100));
});
