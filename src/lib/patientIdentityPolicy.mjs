// Identity is an opaque exact ID; names, phone numbers and file display labels are not keys.
// Unlinked legacy rows require explicit reconciliation, not automatic reassignment.
export function canonicalPatientKey(id) {
  return typeof id === 'string' && id.trim().length > 0 && id === id.trim() ? id : '';
}
export function belongsToPatient(patientId, record) {
  const key=canonicalPatientKey(patientId);
  return Boolean(key && key===canonicalPatientKey(record?.patientId));
}
export function countUnlinkedPatientRecords(...collections) {
  return collections.reduce((n,rows)=>n+rows.filter(r=>!canonicalPatientKey(r?.patientId)).length,0);
}
