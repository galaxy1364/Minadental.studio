// Financial mutations require an online, actor-bound positive SQL acknowledgement.
// No retry, queue, mirror or UI success is performed on rejection/unknown outcome.
export async function runConfirmedFinancialMutation({expectedActor,getActor,isOnline,request,onCommit}) {
  if (!expectedActor || getActor() !== expectedActor) throw Error('FINANCIAL_SESSION_CHANGED');
  if (!isOnline()) throw Error('FINANCIAL_ONLINE_REQUIRED');
  const ack = await request();
  if (getActor() !== expectedActor) throw Error('FINANCIAL_SESSION_CHANGED');
  if (!ack || ack.ok !== true || typeof ack.revision !== 'string' || !ack.revision.trim() ||
      typeof ack.serverTime !== 'string' || !Number.isFinite(Date.parse(ack.serverTime))) {
    throw Error('FINANCIAL_ACK_UNVERIFIED');
  }
  onCommit(ack);
  return ack;
}
