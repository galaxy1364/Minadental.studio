// Exact committed settlement recovery. Never submit a payment or infer whole patient balance.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim();
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
const token=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
function valid(v,key,sourceId,reviewed){
  const s=v?.source,p=v?.payment,r=v?.receipt;
  return v?.status==='committed'&&v.reviewed===reviewed&&v.operationId===key&&v.sourceId===sourceId&&token(v.reviewToken)&&
    r?.operationId===key&&r.sourceId===sourceId&&typeof r.paymentId==='string'&&/^settlement-[a-f0-9]{64}$/.test(r.paymentId)&&r.paymentId!==sourceId&&
    Number.isSafeInteger(r.amount)&&r.amount>0&&date(r.settledDateKey)&&typeof r.committedAt==='string'&&Number.isFinite(Date.parse(r.committedAt))&&
    s?.id===sourceId&&id(s.patientId)&&s.kind==='installment'&&s.status==='paid'&&s.installmentPaidCount===1&&s.installmentTotalCount===1&&s.amount===r.amount&&date(s.dueDateKey)&&
    p?.id===r.paymentId&&p.patientId===s.patientId&&p.kind==='payment'&&p.status==='paid'&&p.amount===r.amount&&p.paymentMethod==='card'&&p.issueDateKey===r.settledDateKey&&p.dueDateKey===r.settledDateKey;
}
const same=(v,key,sourceId)=>v?.phase==='pending'&&v.operationKind==='installment-settlement'&&v.operationId===key&&v.entityId===sourceId;
const snapshot=v=>stable({source:v.source,payment:v.payment,receipt:v.receipt});
export async function recoverStandaloneSettlement({isCurrent,readPending,review,ask,close}){
  const guard=()=>{if(!isCurrent())throw Error('FINANCIAL_SESSION_CHANGED');};
  guard();const marker=await readPending();guard();
  if(!marker)return {status:'no-pending'};
  const key=marker.operationId,sourceId=marker.entityId;
  if(!uuid(key)||!id(sourceId)||!same(marker,key,sourceId))throw Error('SETTLEMENT_INTENT_UNVERIFIED');
  const preview=await review(sourceId,key);guard();
  if(!valid(preview,key,sourceId,false))throw Error('SETTLEMENT_EVIDENCE_UNVERIFIED');
  const reviewToken=preview.reviewToken,expected=snapshot(preview);
  const shown=Object.freeze({patientId:preview.source.patientId,patientName:preview.source.patientName,
    sourceId,paymentId:preview.payment.id,amount:preview.receipt.amount,dueDateKey:preview.source.dueDateKey,
    settledDateKey:preview.receipt.settledDateKey});
  if(await ask(shown)!==true)return {status:'cancelled'};
  guard();if(!same(await readPending(),key,sourceId))throw Error('SETTLEMENT_INTENT_UNVERIFIED');guard();
  const confirmed=await review(sourceId,key,reviewToken);guard();
  if(!valid(confirmed,key,sourceId,true)||confirmed.reviewToken!==reviewToken||snapshot(confirmed)!==expected)
    throw Error('SETTLEMENT_EVIDENCE_UNVERIFIED');
  if(!same(await readPending(),key,sourceId))throw Error('SETTLEMENT_INTENT_UNVERIFIED');guard();
  await close(key);guard();
  return {status:'reviewed'};
}
