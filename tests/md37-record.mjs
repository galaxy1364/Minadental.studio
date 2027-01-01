// Synthetic trial data only. Never infer success from a matching name alone.
export const sampleIdentity={fullName:'بیمار تمرینی مینادنتال',phone:'09000000000',fileNumber:'QA-32'};
export function sampleState(rows){
  if(!Array.isArray(rows))return 'unavailable';
  const keys=Object.keys(sampleIdentity);
  const candidates=rows.filter(p=>keys.some(k=>p?.[k]===sampleIdentity[k]));
  if(!candidates.length)return 'empty';
  if(candidates.length!==1)return 'conflict';
  return keys.every(k=>candidates[0][k]===sampleIdentity[k])?'found':'conflict';
}
