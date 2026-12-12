// SSE-026F candidate: internal server paging contract, not an authorization boundary.
const ENTITY_TYPES = new Set(['patient','appointment','treatment','labOrder','implant','financial','inventory','message','reminder','staff']);
const MAX = 9223372036854775807n;
export function seq(v) {
  if (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(v)) throw Error('INVALID_SEQUENCE');
  const n=BigInt(v); if(n>MAX) throw Error('INVALID_SEQUENCE'); return n;
}
export function validatePage({after, upper, head, limit, rows}) {
  const a=seq(after), h=seq(head), u=upper===null? h:seq(upper);
  if (!Number.isInteger(limit)||limit<1||limit>1000) throw Error('INVALID_LIMIT');
  if(a>u||u>h) throw Error('CURSOR_OUT_OF_RANGE');
  if(!Array.isArray(rows)) throw Error('INVALID_ROWS');
  const expected=Number(u-a>BigInt(limit)?BigInt(limit):u-a);
  if(rows.length!==expected) throw Error('CHANGE_FEED_GAP');
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(!r||seq(r.seq)!==a+BigInt(i+1)) throw Error('CHANGE_FEED_GAP');
    if(!ENTITY_TYPES.has(r.entityType)||typeof r.entityId!=='string'||!r.entityId||!['invalidate','delete'].includes(r.operation)) throw Error('INVALID_EVENT');
  }
  const next=a+BigInt(expected);
  return Object.freeze({upper:u.toString(),next:next.toString(),complete:next===u});
}
// The persistence callback MUST atomically apply authorized projections/tombstones
// and compare-and-set the actor/scope/checkpoint in the same local transaction.
// This function never treats a successful network response as a durable receipt.
export async function acceptPage({page, expected, isCurrent, commitAtomic}) {
  if(!isCurrent()) throw Error('STALE_SESSION');
  if(page.after!==expected.after||page.upper!==expected.upper) throw Error('CURSOR_MISMATCH');
  const result=validatePage(page);
  if(!isCurrent()) throw Error('STALE_SESSION');
  const committed=await commitAtomic({expected, result, rows:page.rows, isCurrent});
  if(committed!==true) throw Error('COMMIT_NOT_CONFIRMED');
  if(!isCurrent()) throw Error('STALE_SESSION');
  return result;
}

// Server adapter only: trustedHead must originate from the same SQL snapshot
// as rows, not from HTTP request input. Never expose raw ledger rows as an API.
export function validateServerPage(request, dbPage, trustedHead) {
  if (!request || !dbPage) throw Error('INVALID_PAGE');
  const h=seq(trustedHead);
  if(seq(dbPage.head)!==h) throw Error('HEAD_MISMATCH');
  const upper=request.upper===null?h.toString():seq(request.upper).toString();
  if(dbPage.upper!==upper) throw Error('UPPER_MISMATCH');
  const page={after:request.after,upper:request.upper,head:h.toString(),limit:request.limit,rows:dbPage.rows};
  return validatePage(page);
}
