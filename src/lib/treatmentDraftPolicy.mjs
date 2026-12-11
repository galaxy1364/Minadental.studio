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

// Reserve a submission synchronously; terminal only after confirmed persistence.
// The persistence layer must independently reject an already-durable submission marker.
export function createDraftWriteQueue(persist) {
  let tail = Promise.resolve(), reserved = false, terminal = false;
  return {
    checkpoint(fields, phase = 'editing') {
      if (reserved || terminal) return Promise.reject(Error('DRAFT_RECONCILIATION_REQUIRED'));
      if (phase !== 'editing' && phase !== 'submission_started') return Promise.reject(Error('DRAFT_INVALID_PHASE'));
      let captured;
      try { captured = JSON.parse(JSON.stringify(fields)); } catch(error) { return Promise.reject(error); }
      const submission = phase === 'submission_started';
      if (submission) reserved = true;
      const task = tail.catch(()=>{}).then(()=>persist(captured,phase));
      const settled = task.then(value=>{
        if (submission) { terminal = true; reserved = false; }
        return value;
      },error=>{
        if (submission) reserved = false;
        throw error;
      });
      tail = settled;
      return settled;
    }
  };
}
export function draftOperationAllowed(state, action) {
  if (action === 'submit' || action === 'edit' || action === 'open') return state === 'idle';
  if (action === 'close') return state === 'idle' || state === 'review';
  return false;
}
