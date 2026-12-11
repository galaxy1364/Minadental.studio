// Temporary fail-closed gate, NOT a settlement calculation or final release workflow.
export const GUARANTEE_HOLD_CODE='CONFLICT_GUARANTEE_REVIEW_REQUIRED';
export const GUARANTEE_HOLD_MESSAGE='عودت یا تغییر کاهنده چک ضمانت تا تأیید کامل سوابق مالی در سرور مسدود است.';
export function guaranteeChangeBlocked(previous,next) {
  const was=previous?.kind==='guarantee_check', will=next?.kind==='guarantee_check';
  if(!was&&!will)return false;
  if(was&&!next)return true;
  if(previous&&was!==will)return true;
  if(!will)return true;
  if(typeof next.patientId!=='string'||!next.patientId.trim()||next.patientId!==next.patientId.trim())return true;
  if(!Number.isSafeInteger(next.amount)||next.amount<=0)return true;
  if(next.status==='returned'||next.status==='paid'||next.sayadiStatus==='replaced'||next.replacedByCheckId)return true;
  if(!['pending','bounced'].includes(next.status))return true;
  if(!previous)return next.status!=='pending';
  if(previous.patientId!==next.patientId||previous.amount!==next.amount||String(previous.checkNumber||'')!==String(next.checkNumber||'')||String(previous.sayadiId||'')!==String(next.sayadiId||''))return true;
  if(previous.status==='bounced'&&next.status!=='bounced')return true;
  return !['pending','bounced'].includes(previous.status);
}
export function assertGuaranteeChangeAllowed(previous,next){
 if(guaranteeChangeBlocked(previous,next))throw Error(GUARANTEE_HOLD_CODE);
}
