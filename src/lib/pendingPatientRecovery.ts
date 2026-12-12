import type { StaffMember } from '../types/clinic';

// Recovery is intentionally narrower than general patient visibility: it can
// materialize a queued patient into the durable snapshot. Use only the real
// write permission or the already-authorized admin role, never an email alias.
export function canRecoverPendingPatient(staff: Pick<StaffMember,'active'|'role'|'permissions'>): boolean {
  return staff.active === true &&
    (staff.role === 'admin' ||
      (['doctor','secretary','assistant'].includes(staff.role) &&
       Array.isArray(staff.permissions) && staff.permissions.includes('patients_write')));
}
// The input is the decrypted, authenticated current-vault queue; never legacy/plaintext data.
// This intentionally recovers only complete new patient UPSERTs, not edits to existing rows,
// deletes, archived patients, blocked mutations, or any financial/clinical operation.
const required = ['id','fileNumber','fullName','phone','nationalId','birthYear','medicalAlerts','notes','createdByUid'] as const;
type BasicPatient = {id: string} & Record<typeof required[number], string>;
type RecoveryRow = {id?: unknown; entityType?: unknown; entityId?: unknown; method?: unknown; payload?: unknown; ownerUid?: unknown; vaultScope?: unknown; revision?: unknown; blockedReason?: unknown};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function jsonEqual(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a,b)) return true;
  if (depth > 64 || !object(a) || !object(b)) {
    return depth <= 64 && Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x,i)=>jsonEqual(x,b[i],depth+1));
  }
  const left = Object.keys(a).filter(k=>a[k]!==undefined).sort(), right = Object.keys(b).filter(k=>b[k]!==undefined).sort();
  return left.length === right.length && left.every((k,i)=>k===right[i] && jsonEqual(a[k],b[k],depth+1));
}
export function recoverPendingPatients<T extends BasicPatient>(base: readonly T[], rows: readonly RecoveryRow[], actor: string, scope: string, permitted: boolean): {patients: T[]; recoveredIds: string[]; reviewCount: number} {
  const patients = [...base], recoveredIds: string[] = [];
  let reviewCount = 0;
  if (!permitted || !actor || !scope) return {patients, recoveredIds, reviewCount: rows.length};
  const known = new Map(base.map(p=>[p.id,p]));
  const occurrences = new Map<string,number>();
  for (const row of rows) if (row.entityType==='patient' && typeof row.entityId==='string') occurrences.set(row.entityId,(occurrences.get(row.entityId)??0)+1);
  for (const row of rows) {
    if (row.entityType !== 'patient') continue;
    const p = row.payload, id = row.entityId;
    if (row.ownerUid!==actor || row.vaultScope!==scope || row.blockedReason || row.method!=='UPSERT' || typeof id!=='string' || !id || id.trim()!==id || row.id!=='patient:'+id || typeof row.revision!=='string' || !row.revision || occurrences.get(id)!==1 || !object(p) || p.id!==id || !required.every(k=>typeof p[k]==='string') || p.createdByUid!==actor || p.archivedAt!==undefined || !(p.fullName as string).trim()) {reviewCount++;continue;}
    const existing = known.get(id);
    if (existing) { if (!jsonEqual(existing,p)) reviewCount++; continue; }
    // Full original data is retained, including supported optional medical fields; no destructive normalization.
    const recovered = structuredClone(p) as T;
    patients.push(recovered); known.set(id,recovered); recoveredIds.push(id);
  }
  return {patients, recoveredIds, reviewCount};
}
