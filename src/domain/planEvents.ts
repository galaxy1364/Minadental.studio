import {planBalance} from './planBalance.ts'
import type {FinancialItem} from '../types/clinic'

type Scope = {clinic:string;patient:string;plan:string}
type Kind = 'payment'|'issue'|'clear'|'bounce'|'replace'|'refund'|'reverse'
export type PlanEvent = Scope & {
  seq:number; id:string; kind:Kind; amount:number; unit:'TOMAN'; source?:string
}
// Read-only projection. Use a complete authorized clinic snapshot. IDs of issue
// and replace events must identify unique cheques in the server's registry.
export function projectPlan(scope:Scope, schedule:readonly FinancialItem[], events:readonly PlanEvent[], version:number) {
  const valid=(v:unknown):v is string=>typeof v==='string' && v.trim()===v && v.length>0
  if(![scope.clinic,scope.patient,scope.plan].every(valid) ||
     schedule.some(r=>r.kind!=='installment'||r.installmentPlanId!==scope.plan||!valid(r.id))) throw Error('SCOPE')
  const base=planBalance(schedule,scope.patient,scope.plan)
  if(!Number.isSafeInteger(version)||version!==events.length)throw Error('INCOMPLETE')
  const ids=new Set(schedule.map(r=>r.id))
  type Cheque={amount:bigint; state:'pending'|'bounced'|'cleared'|'replaced'}
  const checks=new Map<string,Cheque>()
  const receipts=new Map<string,{original:bigint;left:bigint;cash:boolean}>()
  let net=0n
  for(const [idx,e] of [...events].sort((a,b)=>a.seq-b.seq).entries()){
    if(e.seq!==idx+1||!valid(e.id)||ids.has(e.id))throw Error('DUPLICATE_OR_GAP')
    ids.add(e.id)
    if(e.clinic!==scope.clinic||e.patient!==scope.patient||e.plan!==scope.plan)throw Error('SCOPE')
    if(e.unit!=='TOMAN'||!Number.isSafeInteger(e.amount)||e.amount<=0)throw Error('INVALID_AMOUNT')
    const n=BigInt(e.amount)
    if(e.kind==='payment'||e.kind==='issue'){
      if(e.source!==undefined)throw Error('UNEXPECTED_SOURCE')
      if(e.kind==='issue')checks.set(e.id,{amount:n,state:'pending'})
      else {receipts.set(e.id,{original:n,left:n,cash:true});net+=n}
    }else{
      if(!valid(e.source))throw Error('MISSING_SOURCE')
      if(e.kind==='refund'||e.kind==='reverse'){
        const r=receipts.get(e.source)
        if(!r||n>r.left)throw Error('REFUND_LIMIT')
        if(e.kind==='reverse'&&(!r.cash||n!==r.original))throw Error('REVIEW_REQUIRED')
        r.left-=n;net-=n
      }else{
        const c=checks.get(e.source)
        if(!c||c.amount!==n)throw Error('CHECK_MISMATCH')
        if(e.kind==='replace'&&c.state==='bounced'){
          c.state='replaced';checks.set(e.id,{amount:n,state:'pending'})
        }else if(e.kind==='bounce'&&c.state==='pending')c.state='bounced'
        else if(e.kind==='clear'&&c.state==='pending'){
          c.state='cleared';receipts.set(e.id,{original:n,left:n,cash:false});net+=n
        }else throw Error('CHECK_REVIEW_REQUIRED')
      }
    }
  }
  if(net>BigInt(Number.MAX_SAFE_INTEGER))throw Error('OVERFLOW')
  let free=net
  const remaining=base.remaining.map(({id,left})=>{
    const applied=free<BigInt(left)?free:BigInt(left)
    free-=applied
    return {id,applied:Number(applied),left:left-Number(applied)}
  })
  return {unit:'TOMAN' as const,version,remaining,net:Number(net),credit:Number(free),
    outstanding:base.outstanding-Number(net-free),
    checks:Array.from(checks,([id,c])=>({id,state:c.state,amount:Number(c.amount)}))}
}
