import test from 'node:test';
import assert from 'node:assert/strict';
import {planWithdrawal, matchesTreatmentOrder} from '../src/domain/treatmentSupply.ts';
import {computeClinicCashflowSummary,computeClinicPnLReport,computeTreatmentProfitabilityReport} from '../src/utils/financeEngine.ts';

const item = {inventoryItemId:'i',quantityPieces:2};
const stock = [{id:'i',quantity:3}];
test('planned, first use and subsequent edits',()=>{
  assert.ok(planWithdrawal('planned',false,true,[item],stock).error);
  assert.equal(planWithdrawal('in_progress',false,true,[item],stock).withdraw,true);
  assert.equal(planWithdrawal('completed',true,true,[item],stock).withdraw,false);
  assert.equal(planWithdrawal('planned',false,false,[],stock).withdraw,false);
});
test('reject missing, excessive, invalid and unauthorized consumption',()=>{
  for(const qty of [0,-1,1.5,NaN,Infinity,4])
    assert.ok(planWithdrawal('completed',false,true,[{...item,quantityPieces:qty}],stock).error);
  assert.ok(planWithdrawal('completed',false,true,[item,item],stock).error);
  assert.ok(planWithdrawal('completed',false,true,[item],[]).error);
  assert.ok(planWithdrawal('completed',false,false,[item],stock).error);
});
const trt={patientId:'p',patientName:'QA',doctorName:'QA',dateKey:'1405-10-10',toothPalmer:'UR 6',
  status:'completed',title:'Crown',finalPrice:5000000,labCost:200000};
const lab={id:'l',patientId:'p',toothPalmer:trt.toothPalmer,sendDateKey:trt.dateKey,linkedTreatmentId:'a',cost:200000};
test('explicit patient and treatment override same-tooth heuristics',()=>{
  assert.equal(matchesTreatmentOrder(lab,'p','b',true),false);
  assert.equal(matchesTreatmentOrder(lab,'q','a',true),false);
  assert.equal(matchesTreatmentOrder(lab,'p','a',false),true);
  assert.equal(matchesTreatmentOrder({patientId:'p'},'p','b',true),true);
});
const params={treatments:[{...trt,id:'a'},{...trt,id:'b'}],labOrders:[lab,{...lab,id:'m',cost:300000}],
  financials:[],staff:[],services:[],implants:[],periodMode:'year',jy:1405,jm:10,jq:4,quarter:4,todayKey:trt.dateKey};
test('cashflow retains second treatment lab cost',()=>assert.equal(computeClinicCashflowSummary(params).totalLabCosts,700000));
test('P&L retains second treatment lab cost',()=>assert.equal(computeClinicPnLReport(params).labCosts,700000));
test('profitability sums unique orders and isolates patients',()=>{
  const result=computeTreatmentProfitabilityReport({...params,labOrders:[...params.labOrders,lab,{...lab,id:'n',patientId:'q',cost:900000}]});
  assert.equal(result.totalLabCost,700000);
  assert.equal(result.rows.find(r=>r.id==='a').labCost,500000);
  assert.equal(result.rows.find(r=>r.id==='b').labCost,200000);
});
test('orders from another reporting year are excluded',()=>{
  assert.equal(computeClinicPnLReport({...params,jy:1404}).labCosts,0);
});
test('legacy order without treatment id still covers the original cost',()=>{
  const legacy={...params,treatments:[params.treatments[0]],labOrders:[{...lab,linkedTreatmentId:undefined}]};
  assert.equal(computeClinicCashflowSummary(legacy).totalLabCosts,200000);
  assert.equal(computeClinicPnLReport(legacy).labCosts,200000);
  assert.equal(computeTreatmentProfitabilityReport(legacy).totalLabCost,200000);
});
