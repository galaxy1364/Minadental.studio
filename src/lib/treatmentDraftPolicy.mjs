// A checkpoint is not a clinical record or proof of a server commit.
export function makeTreatmentCheckpoint(previous, fields, phase, now) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || typeof fields.patientId !== 'string' || typeof fields.doctorId !== 'string') throw Error('DRAFT_INVALID_FIELDS');
  if (phase !== 'editing' && phase !== 'submission_started') throw Error('DRAFT_INVALID_PHASE');
  if (previous?.phase === 'submission_started') throw Error('DRAFT_RECONCILIATION_REQUIRED');
  if (!Number.isSafeInteger(now) || now < 0) throw Error('DRAFT_INVALID_TIME');
  const serialized = JSON.stringify(fields);
  if (serialized.length > 262144) throw Error('DRAFT_SIZE_LIMIT');
  return {version:1, phase, fields:JSON.parse(serialized), createdAt:previous?.createdAt??now, updatedAt:now};
}
export function draftNeedsReconciliation(draft) { return draft?.phase === 'submission_started'; }
export function sortTreatmentDrafts(rows) { return [...rows].sort((a,b)=>b.updatedAt-a.updatedAt); }
