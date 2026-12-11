// Advisory identity matching only: no writes, no automatic merges, no phone-based identity.
const MAX_CANDIDATES = 1000;
const fields = ['id','fileNumber','nationalId'];
const safe = v => typeof v === 'string' && v.length <= 160 && v === v.trim() && !/[\x00-\x1f]/.test(v);
export function validRecoveryIdentity(v) {
  return Boolean(v && safe(v.id) && v.id && safe(v.fileNumber) && v.fileNumber && safe(v.nationalId));
}
export function normalizeRecoveryCandidates(entries) {
  const identities = [], issues = [];
  let excluded = 0;
  function add(row) {
    if (!row || typeof row !== 'object') { issues.push('invalid_patient'); return; }
    const identity = {id:row.id,fileNumber:row.fileNumber,nationalId:row.nationalId ?? ''};
    if (!validRecoveryIdentity(identity)) { issues.push('invalid_identity'); return; }
    if (identities.length >= MAX_CANDIDATES) throw Error('RECOVERY_PREVIEW_LIMIT');
    identities.push(identity);
  }
  function snapshot(value) {
    if (!value || !Array.isArray(value.patients)) { excluded++; return; }
    value.patients.forEach(add);
    // Other clinical collections must be reviewed separately, never implied restored.
    excluded++;
  }
  for (const entry of entries) for (const row of entry.rows) {
    if (entry.store === 'patients_idx') add(row.value);
    else if (entry.store === 'clinic_kv' && ['snapshot_v2','snapshot_v3'].includes(row.key)) snapshot(row.value);
    else if (entry.store === 'localStorage' && row.key === 'minadental_clinic_state_v1') {
      try { snapshot(JSON.parse(row.value)); } catch (e) { if(e.message==='RECOVERY_PREVIEW_LIMIT')throw e; issues.push('invalid_snapshot'); }
    } else excluded++;
  }
  const exact = new Map(), indexes = fields.map(()=>new Map());
  for(const candidate of identities) {
    const key=JSON.stringify(fields.map(f=>candidate[f]));
    if(exact.has(key)){exact.get(key).occurrences++;continue;}
    const item={...candidate,occurrences:1};exact.set(key,item);
    fields.forEach((f,i)=>{if(!item[f])return;const set=indexes[i].get(item[f])??new Set();set.add(key);indexes[i].set(item[f],set);});
  }
  const candidates=[...exact.values()].map(item=>({...item,archiveConflict:fields.some((f,i)=>item[f]&&(indexes[i].get(item[f])?.size??0)>1)}));
  return {candidates,invalid:issues.length,excluded};
}
export function validateRecoveryBatch(batch) {
  return Array.isArray(batch)&&batch.length>0&&batch.length<=100&&batch.every(validRecoveryIdentity);
}
export function classifyRecoveryBatch(batch, serverRows) {
  if(!validateRecoveryBatch(batch))throw Error('RECOVERY_INVALID_BATCH');
  return batch.map(candidate=>{
    const matches=serverRows.filter(row=>fields.some(f=>candidate[f]&&candidate[f]===row[f]));
    if(!matches.length)return {status:'no_exact_match',matches:0};
    if(matches.some(row=>row.archivedAt))return {status:'archived_or_conflict',matches:matches.length};
    if(matches.length!==1)return {status:'conflict',matches:matches.length};
    const row=matches[0];
    const equal=fields.every(f=>candidate[f]===(row[f]??''));
    return {status:equal?'same_identity':'conflict',matches:matches.length};
  });
}
export function summarizeRecoveryPlan(normalized, comparisons) {
  if(comparisons.length!==normalized.candidates.length)throw Error('RECOVERY_INCOMPLETE_COMPARISON');
  const summary={total:normalized.candidates.length,duplicateOccurrences:0,archiveConflicts:0,sameIdentity:0,serverConflicts:0,archived:0,noExactMatch:0,invalid:normalized.invalid,excluded:normalized.excluded};
  normalized.candidates.forEach((c,i)=>{
    const comparison=comparisons[i];
    summary.duplicateOccurrences+=c.occurrences-1;
    if(c.archiveConflict){summary.archiveConflicts++;return;}
    switch(comparison?.status){
      case 'same_identity':summary.sameIdentity++;break;
      case 'conflict':summary.serverConflicts++;break;
      case 'archived_or_conflict':summary.archived++;break;
      case 'no_exact_match':summary.noExactMatch++;break;
      default:throw Error('RECOVERY_UNKNOWN_COMPARISON');
    }
  });
  return summary;
}
