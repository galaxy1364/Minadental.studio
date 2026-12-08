import test from 'node:test';
import assert from 'node:assert/strict';
import { CLINIC_LEASE_MS, isLeaseFresh, canRenewLease, evaluateLeaseCheck } from '../src/lib/clinicSessionLease.mjs';
const grant = {actorUid:'actor-a',scope:'scope-a',verifiedAt:1000};
test('lease expires at its exact deadline',()=>{
  assert.equal(isLeaseFresh(1000,1000+CLINIC_LEASE_MS-1),true);
  assert.equal(isLeaseFresh(1000,1000+CLINIC_LEASE_MS),false);
});
test('invalid timestamps and backward clock changes fail closed',()=>{
  for(const now of [NaN,Infinity,999]) assert.equal(isLeaseFresh(1000,now),false);
});
test('only the same live identity and permission scope can renew',()=>{
  assert.equal(canRenewLease(grant,'actor-a','scope-a',2000),true);
  assert.equal(canRenewLease(grant,'actor-b','scope-a',2000),false);
  assert.equal(canRenewLease(grant,'actor-a','scope-b',2000),false);
  assert.equal(canRenewLease(grant,'actor-a','scope-a',1000+CLINIC_LEASE_MS),false);
});
test('server denial locks even while lease is fresh',()=>{
  assert.equal(evaluateLeaseCheck(grant,'actor-a','scope-a',2000,'denied'),'lock');
});
test('network failure retains but cannot renew the current lease',()=>{
  assert.equal(evaluateLeaseCheck(grant,'actor-a',null,2000,'unavailable'),'retain');
  assert.equal(evaluateLeaseCheck(grant,'actor-a',null,1000+CLINIC_LEASE_MS,'unavailable'),'lock');
});
test('permission downgrade or actor switch locks the old scope',()=>{
  assert.equal(evaluateLeaseCheck(grant,'actor-a','scope-b',2000,'verified'),'lock');
  assert.equal(evaluateLeaseCheck(grant,'actor-b','scope-a',2000,'verified'),'lock');
});
test('only successful identical scope authorization renews',()=>{
  assert.equal(evaluateLeaseCheck(grant,'actor-a','scope-a',2000,'verified'),'renew');
  assert.equal(evaluateLeaseCheck(grant,'actor-a',null,2000,'verified'),'lock');
});
