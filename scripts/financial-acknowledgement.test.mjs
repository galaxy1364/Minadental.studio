import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runConfirmedFinancialMutation } from '../src/lib/financialAcknowledgement.mjs';

const ack={ok:true,revision:'1:fixture',serverTime:'2026-01-01T00:00:00Z'};
const setup=(overrides={})=>{
  const events=[];
  const opts={expectedActor:'a',getActor:()=> 'a',isOnline:()=>true,request:async()=>{events.push('request');return ack;},onCommit:()=>events.push('commit'),...overrides};
  return {events,opts};
};
test('financial acknowledgement does not mutate before positive server reply',async()=>{
  let resolve;
  const {events,opts}=setup({request:()=>new Promise(r=>{resolve=r;})});
  const pending=runConfirmedFinancialMutation(opts);
  assert.deepEqual(events,[]);resolve(ack);
  assert.deepEqual(await pending,ack);assert.deepEqual(events,['commit']);
});
test('offline financial mutation never sends or commits',async()=>{
  const {events,opts}=setup({isOnline:()=>false});
  await assert.rejects(runConfirmedFinancialMutation(opts),/FINANCIAL_ONLINE_REQUIRED/);assert.deepEqual(events,[]);
});
test('financial mutation with wrong actor never sends',async()=>{
  const {events,opts}=setup({getActor:()=> 'b'});
  await assert.rejects(runConfirmedFinancialMutation(opts),/FINANCIAL_SESSION_CHANGED/);assert.deepEqual(events,[]);
});
test('actor switch during financial request cannot commit locally',async()=>{
  let actor='a';
  const {events,opts}=setup({getActor:()=>actor,request:async()=>{actor='b';return ack;}});
  await assert.rejects(runConfirmedFinancialMutation(opts),/FINANCIAL_SESSION_CHANGED/);assert.deepEqual(events,[]);
});
test('financial rejection or uncertain transport failure never commits or retries',async()=>{
  let calls=0;
  const {events,opts}=setup({request:async()=>{calls++;throw Error('transport or rejection');}});
  await assert.rejects(runConfirmedFinancialMutation(opts),/transport or rejection/);assert.equal(calls,1);assert.deepEqual(events,[]);
});
test('invalid success body cannot commit financial mutation',async()=>{
  for(const response of [null,{}, {...ack,ok:false},{...ack,ok:1},{...ack,revision:''},{...ack,serverTime:'invalid'}]){
    const {events,opts}=setup({request:async()=>response});
    await assert.rejects(runConfirmedFinancialMutation(opts),/FINANCIAL_ACK_UNVERIFIED/);assert.deepEqual(events,[]);
  }
});
const source=readFileSync(new URL('../src/context/ClinicContext.tsx',import.meta.url),'utf8');
test('financial context uses confirmed SQL path rather than optimistic mirror/queue',()=>{
  const region=source.slice(source.indexOf('  const upsertFinancial = useCallback('),source.indexOf('  const upsertInventory = useCallback('));
  assert.ok(region.includes("operationId => upsertSqlEntity('financial', record, operationId)"));
  assert.ok(region.includes("operationId => deleteSqlEntity('financial', id, undefined, operationId)"));
  assert.equal(region.match(/deferCommittedNotice: true/g)?.length,2);
  assert.doesNotMatch(region,/writeDocCloud\(|deleteDocCloud\(/);
  assert.ok(region.indexOf('await commitFinancialMutation(')<region.indexOf('setFinancials('));
  assert.ok(source.includes('if (!opts.deferCommittedNotice) showCommittedNotice'));
});
test('legacy financial outbox is held and not merged with authoritative live rows',()=>{
  assert.ok(source.includes("if (item.entityType === 'financial')"));
  assert.ok(source.includes("await idbBlockOutboxItem(item, 'invalid');"));
  assert.doesNotMatch(source,/pendingUpserts\('financial'\)/);
  assert.doesNotMatch(source,/syncMergedFinancials\(/);
});

test('keyed financial submission persists intent before network and closes only verified acknowledgement',()=>{
  const region=source.slice(source.indexOf('  const commitFinancialMutation ='),source.indexOf('  const previewFinancialCancellation ='));
  const check=region.indexOf('await readPendingFinancialIntent()');
  const receipt=region.indexOf('await fetchFinancialOperationStatus(pending.operationId)');
  const begin=region.indexOf('await beginFinancialIntent(entityId, operationKind)');
  const send=region.indexOf('await request(intent.operationId)');
  const ackCheck=region.indexOf('ack.operationId !== intent.operationId');
  const close=region.lastIndexOf('await closeFinancialIntent(intent.operationId)');
  assert.ok(check>=0&&receipt>check&&begin>receipt&&send>begin&&ackCheck>send&&close>ackCheck);
  assert.match(region,/throw Error\('FINANCIAL_PREVIOUS_COMMITTED_REVIEW'\)/);
  assert.match(region,/throw Error\('FINANCIAL_INTENT_REVIEW_REQUIRED'\)/);
});

test('explicit review checks exact pending identity and confirmed server snapshot before clearing marker',()=>{
  const region=source.slice(source.indexOf('  const confirmFinancialReview ='),source.indexOf('  const upsertFinancial ='));
  const check=region.indexOf('preview.operationId !== pending.operationId');
  const request=region.indexOf('await fetchFinancialOperationReview(pending.operationId, preview.reviewToken)');
  const verified=region.indexOf('confirmed.reviewed !== true');
  const close=region.indexOf('await closeFinancialIntent(pending.operationId)');
  const update=region.indexOf('setFinancials(prev => reviewedRecord');
  assert.ok(check>=0&&request>check&&verified>request&&close>verified&&update>close);
  assert.doesNotMatch(region,/upsertSqlEntity|deleteSqlEntity/);
});

test('administrative cancellation verifies exact barrier before closing the pending marker; no ledger mutation',()=>{
  const region=source.slice(source.indexOf('  const confirmFinancialCancellation ='),source.indexOf('  const previewFinancialReview ='));
  const check=region.indexOf('candidate.operationId !== pending.operationId');
  const request=region.indexOf('await cancelUncommittedFinancialOperation(candidate)');
  const verified=region.indexOf("barrier.status !== 'cancelled'");
  const close=region.indexOf('await closeFinancialIntent(pending.operationId)');
  assert.ok(region.includes('!isAdminUser'));
  assert.ok(check>=0&&request>check&&verified>request&&close>verified);
  assert.doesNotMatch(region,/setFinancials|upsertSqlEntity|deleteSqlEntity/);
});

test('keyed deletion uses durable delete intent and exact operation kind acknowledgement',()=>{
  const region=source.slice(source.indexOf('  const commitFinancialMutation ='),source.indexOf('  const previewFinancialCancellation ='));
  assert.ok(region.includes('await beginFinancialIntent(entityId, operationKind)'));
  assert.ok(region.includes('ack.operationKind !== operationKind'));
  const deletion=source.slice(source.indexOf('  const deleteFinancial ='),source.indexOf('  const upsertInventory ='));
  assert.ok(deletion.includes("id, 'delete'"));
  assert.ok(deletion.includes("operationId => deleteSqlEntity('financial', id, undefined, operationId)"));
});
