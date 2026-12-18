import { getCurrentClinicActorUid, getFirebaseIdToken } from '../firebase';
import { getMemoryDeleteUnlockToken } from './securityLock';
import { isPatientArchiveBindingValue } from './patientArchiveBinding';
import type {
  AiAgentResponse,
  AiVisionResponse,
  Appointment,
  ClinicBackup,
  ClinicMessage,
  ClinicSnapshotPayload,
  CustomReminder,
  FinancialItem,
  ImplantCase,
  InventoryMovement,
  InventoryPurchaseOrder,
  LabOrder,
  Patient,
  PatientIntakeLink,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  StaffMember,
  Treatment,
} from '../types/clinic';

export class SqlUnauthorizedError extends Error {
  constructor(message: string) { super(message); this.name = 'SqlUnauthorizedError'; }
}

export class SqlForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlForbiddenError';
  }
}

export class SqlRequestRejectedError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) { super(message); this.name = 'SqlRequestRejectedError'; }
}

export class SqlDeleteLockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlDeleteLockedError';
  }
}

async function sqlFetch<T>(url: string, init?: RequestInit, isCurrent?: () => boolean): Promise<T> {
  if (isCurrent && !isCurrent()) throw Error('CLINIC_SESSION_CHANGED');
  const actor = getCurrentClinicActorUid();
  const token = await getFirebaseIdToken();
  if (!actor || !token || getCurrentClinicActorUid() !== actor || (isCurrent && !isCurrent())) {
    throw new Error('NO_ID_TOKEN');
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (getCurrentClinicActorUid() !== actor || (isCurrent && !isCurrent())) throw new Error('CLINIC_SESSION_CHANGED');
  if (res.status === 401) throw new SqlUnauthorizedError('نشست کاربری دیگر معتبر نیست.');
  if (res.status === 403) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new SqlForbiddenError(
      data.error || 'ایمیل شما توسط مدیر مطب در لیست دسترسی تعریف نشده است.'
    );
  }
  if (res.status === 423) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new SqlDeleteLockedError(
      data.error || 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.'
    );
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new SqlRequestRejectedError(data.error || `Request failed (${res.status})`, res.status, data.code);
  }
  const data = (await res.json()) as T;
  if (getCurrentClinicActorUid() !== actor || (isCurrent && !isCurrent())) throw new Error('CLINIC_SESSION_CHANGED');
  return data;
}

export interface SqlBootstrapResponse extends ClinicSnapshotPayload {
  exists: boolean;
  revision: string;
  serverTime: string;
  delta: boolean;
  deletedEntities?: Array<{ entityType: string; entityId: string }>;
  totalPatients?: number;
  totalOpenFinancials?: number;
  totalReminders?: number;
  nextPatientsCursor?: { updatedAtIso: string; id: string } | null;
  backups: ClinicBackup[];
  activeStaff?: StaffMember;
  isOwner?: boolean;
}

export async function previewRecoveryPatientIdentities(identities: Array<{id:string;fileNumber:string;nationalId:string}>) {
  return sqlFetch<{comparisons:Array<{status:string;matches:number}>}>('/api/sql/recovery/patient-preview',{method:'POST',cache:'no-store',body:JSON.stringify({identities})});
}

export async function fetchSqlRevision(): Promise<{
  revision: string;
  serverTime: string;
  activeStaff?: StaffMember;
  isOwner?: boolean;
}> {
  return sqlFetch('/api/sql/revision', { cache: 'no-store' });
}

export async function fetchSqlBootstrap(opts?: {
  patientsLimit?: number;
  patientsOffset?: number;
  since?: string;
}): Promise<SqlBootstrapResponse> {
  const params = new URLSearchParams();
  if (opts?.patientsLimit) params.set('patientsLimit', String(opts.patientsLimit));
  if (opts?.patientsOffset) params.set('patientsOffset', String(opts.patientsOffset));
  if (opts?.since) params.set('since', opts.since);
  const qs = params.toString();
  return sqlFetch(`/api/sql/bootstrap${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function seedSqlClinic(payload: ClinicSnapshotPayload): Promise<{ seeded: boolean }> {
  return sqlFetch('/api/sql/seed', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function searchPatientsSqlApi(term: string): Promise<Patient[]> {
  const res = await sqlFetch<{ patients: Patient[] }>(
    `/api/sql/patients/search?q=${encodeURIComponent(term)}`,
    { cache: 'no-store' }
  );
  return res.patients ?? [];
}

export interface CallerLookupResponse {
  patients: Patient[];
  debtByPatientId: Record<string, { treatmentDebt: number; financialDebt: number; totalDebt: number }>;
  nextAppointmentByPatientId: Record<
    string,
    { dateKey: string; time: string; doctorName: string; reason: string }
  >;
}

export async function lookupCallerByPhoneSqlApi(phone: string): Promise<CallerLookupResponse> {
  return sqlFetch<CallerLookupResponse>(
    `/api/sql/patients/by-phone?phone=${encodeURIComponent(phone)}`,
    { cache: 'no-store' }
  );
}

export async function fetchPatientsPageSql(opts?: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
}): Promise<{
  patients: Patient[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.cursorUpdatedAt) params.set('cursorUpdatedAt', opts.cursorUpdatedAt);
  if (opts?.cursorId) params.set('cursorId', opts.cursorId);
  const qs = params.toString();
  return sqlFetch(`/api/sql/patients/page${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export interface PatientDossierResponse {
  /** Only limit coverage, not a verified balance; null/absent is unknown or restricted. */
  balanceInputTruncation?: { treatments: boolean; financials: boolean; implants: boolean } | null;
  /** Same SQL read snapshot coverage only; never a certified monetary balance. */
  balanceInputSnapshot?: { scope: 'sql-patient-inputs-repeatable-read-v1'; counts: { treatments: number; financials: number; implants: number }; monetaryAuthority: false } | null;
  patient: Patient;
  appointments: Appointment[];
  treatments: Treatment[];
  financials: FinancialItem[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  messages: ClinicMessage[];
  attachmentsCount?: number;
  consentsCount?: number;
}

export async function fetchPatientDossierSql(patientId: string, isCurrent?: () => boolean): Promise<PatientDossierResponse> {
  return sqlFetch(`/api/sql/patients/${encodeURIComponent(patientId)}/dossier`, {
    cache: 'no-store',
  }, isCurrent);
}

export async function fetchArchivedPatientsSql(): Promise<Patient[]> {
  const res = await sqlFetch<{ patients: Patient[] }>('/api/sql/patients/archived', {
    cache: 'no-store',
  });
  return res.patients ?? [];
}

export async function restoreArchivedPatientSql(
  id: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch(`/api/sql/patients/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
  });
}

export interface PatientAuditLogEntry {
  id: number;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAtIso: string;
}

export async function fetchPatientAuditLogsSql(patientId: string): Promise<PatientAuditLogEntry[]> {
  const res = await sqlFetch<{ logs: PatientAuditLogEntry[] }>(
    `/api/sql/patients/${encodeURIComponent(patientId)}/history`,
    { cache: 'no-store' }
  );
  return res.logs ?? [];
}

export async function upsertSqlEntity(
  entityType:
    | 'patient'
    | 'appointment'
    | 'treatment'
    | 'labOrder'
    | 'implant'
    | 'financial'
    | 'inventory'
    | 'message'
    | 'reminder'
    | 'staff',
  record: unknown,
  operationId?: string
): Promise<{ ok: boolean; revision: string; serverTime: string; operationId?: string; operationKind?: 'upsert'|'delete'; replayed?: boolean }> {
  return sqlFetch('/api/sql/entity', {
    method: 'POST',
    body: JSON.stringify({ entityType, record, ...(operationId ? {operationId} : {}) }),
  });
}
export interface StandaloneSettlementAck {
  ok: boolean; operationId: string; revision: string; serverTime: string; source: FinancialItem; payment: FinancialItem;
}
export interface StandaloneSettlementReceipt {
  status: 'committed'; receipt: {operationId:string;sourceId:string;paymentId:string;amount:number;settledDateKey:string;committedAt:string};
}
export async function submitStandaloneSettlement(sourceId:string, request:{operationId:string;expectedPatientId:string;expectedAmount:number;expectedDueDateKey:string;confirm:boolean}, isCurrent:()=>boolean): Promise<StandaloneSettlementAck> {
  return sqlFetch('/api/sql/financials/installments/'+encodeURIComponent(sourceId)+'/settle-standalone',{method:'POST',cache:'no-store',body:JSON.stringify(request)},isCurrent);
}
export async function lookupStandaloneSettlement(sourceId:string, operationId:string, isCurrent:()=>boolean): Promise<StandaloneSettlementReceipt> {
  return sqlFetch('/api/sql/financials/installments/'+encodeURIComponent(sourceId)+'/settlement-receipt?operationId='+encodeURIComponent(operationId),{cache:'no-store'},isCurrent);
}
export interface StandaloneSettlementReview extends StandaloneSettlementReceipt {
  operationId:string; sourceId:string; reviewed:boolean; reviewToken:string;
  source:FinancialItem; payment:FinancialItem;
}
export async function reviewStandaloneSettlement(sourceId:string,operationId:string,isCurrent:()=>boolean,reviewToken?:string):Promise<StandaloneSettlementReview>{
  const url='/api/sql/financials/installments/'+encodeURIComponent(sourceId)+'/settlement-review';
  return reviewToken===undefined
    ? sqlFetch(url+'?operationId='+encodeURIComponent(operationId),{cache:'no-store'},isCurrent)
    : sqlFetch(url,{method:'POST',cache:'no-store',body:JSON.stringify({operationId,reviewToken,confirm:true})},isCurrent);
}
export async function fetchFinancialOperationStatus(operationId: string): Promise<{status:'committed';operationId:string;entityId:string;committedAt:string;operationKind:'upsert'|'delete'}> {
  return sqlFetch('/api/sql/financials/operations/'+encodeURIComponent(operationId), {cache:'no-store'});
}

export interface FinancialOperationReview {
  operationId: string; entityId: string; committedAt: string; reviewToken: string;
  status: 'committed'; reviewed: boolean; operationKind:'upsert'|'delete'; record: FinancialItem | null;
}
export async function fetchFinancialOperationReview(operationId: string, reviewToken?: string): Promise<FinancialOperationReview> {
  return sqlFetch('/api/sql/financials/operations/'+encodeURIComponent(operationId)+'/review', {
    cache:'no-store', ...(reviewToken === undefined ? {} : {method:'POST',body:JSON.stringify({reviewToken})}),
  });
}

export interface FinancialCancellationCandidate {
  operationId: string; entityId: string;
}
export interface FinancialCancellationReceipt extends FinancialCancellationCandidate {
  status: 'cancelled'; cancelledAt: string;
}
export async function cancelUncommittedFinancialOperation(candidate: FinancialCancellationCandidate): Promise<FinancialCancellationReceipt> {
  return sqlFetch('/api/sql/financials/operations/'+encodeURIComponent(candidate.operationId)+'/cancel-uncommitted', {
    method:'POST', cache:'no-store', body:JSON.stringify({entityId:candidate.entityId,confirm:true}),
  });
}

export async function fetchRemindersSummarySqlApi(): Promise<{
  totalActive: number;
  overdueCount: number;
  dueTodayCount: number;
  highPriorityOpenCount: number;
  doneCount: number;
}> {
  return sqlFetch('/api/sql/reminders/summary', { cache: 'no-store' });
}

export async function fetchRemindersPageSqlApi(opts?: {
  limit?: number;
  done?: boolean;
  category?: string;
  staffId?: string;
  cursorDueDateKey?: string;
  cursorId?: string;
}): Promise<{
  reminders: CustomReminder[];
  nextCursor: { dueDateKey: string; id: string } | null;
  hasMore: boolean;
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.done !== undefined) params.set('done', String(opts.done));
  if (opts?.category) params.set('category', opts.category);
  if (opts?.staffId) params.set('staffId', opts.staffId);
  if (opts?.cursorDueDateKey) params.set('cursorDueDateKey', opts.cursorDueDateKey);
  if (opts?.cursorId) params.set('cursorId', opts.cursorId);
  const qs = params.toString();
  return sqlFetch(`/api/sql/reminders/page${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function searchRemindersSqlApi(q: string): Promise<CustomReminder[]> {
  const res = await sqlFetch<{ reminders: CustomReminder[] }>(
    `/api/sql/reminders/search?q=${encodeURIComponent(q)}`,
    { cache: 'no-store' }
  );
  return res.reminders ?? [];
}

export async function observePatientArchiveReceipt(patientId:string,operationId:string,isCurrent:()=>boolean):Promise<'active'|'archived'|'missing'|'unknown'> {
  const timestamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
  try {
    const data=await sqlFetch<{status?:unknown;receipt?:{operationId?:unknown;patientId?:unknown;operationKind?:unknown;committedAt?:unknown};current?:{state?:unknown;archivedAt?:unknown;updatedAt?:unknown}}>(
      '/api/sql/patients/'+encodeURIComponent(patientId)+'/archive-receipt?operationId='+encodeURIComponent(operationId),{method:'GET',cache:'no-store'},isCurrent);
    if(!isCurrent()||data?.status!=='committed'||data.receipt?.operationId!==operationId||data.receipt?.patientId!==patientId||
      data.receipt?.operationKind!=='patient-archive'||!timestamp(data.receipt?.committedAt)) throw Error('ARCHIVE_RECEIPT_INVALID');
    const c=data.current;
    if(c?.state==='active'&&c.archivedAt===null&&timestamp(c.updatedAt))return 'active';
    if(c?.state==='archived'&&timestamp(c.archivedAt)&&timestamp(c.updatedAt))return 'archived';
    if(c?.state==='missing'&&c.archivedAt===null&&c.updatedAt===null)return 'missing';
    throw Error('ARCHIVE_RECEIPT_INVALID');
  } catch(e) {
    if(isCurrent()&&e instanceof SqlRequestRejectedError&&e.status===404)return 'unknown';
    throw e;
  }
}

type SqlDeleteAck = { ok: boolean; revision: string; serverTime: string; operationId?:string; operationKind?:'upsert'|'delete'|'patient-archive'; replayed?:boolean };
type SqlFinancialDeleteAck = Omit<SqlDeleteAck,'operationKind'> & {operationKind?:'upsert'|'delete'};
export function deleteSqlEntity(
  entityType: 'financial', id: string, unlockTokenOverride?: string, operationId?: string, isCurrent?: () => boolean
): Promise<SqlFinancialDeleteAck>;
export function deleteSqlEntity(
  entityType: string, id: string, unlockTokenOverride?: string, operationId?: string, isCurrent?: () => boolean, expectedPatientVersion?: string
): Promise<SqlDeleteAck>;
export async function deleteSqlEntity(
  entityType: string,
  id: string,
  unlockTokenOverride?: string,
  operationId?: string,
  isCurrent?: () => boolean,
  expectedPatientVersion?: string
): Promise<SqlDeleteAck> {
  if (entityType === 'patient') {
    if (!isPatientArchiveBindingValue(operationId))
      throw new SqlRequestRejectedError('شناسه عملیات بایگانی نامعتبر است.',400,'INVALID_PATIENT_ARCHIVE_OPERATION_ID');
    if (!isPatientArchiveBindingValue(expectedPatientVersion))
      throw new SqlRequestRejectedError('نسخه پرونده معتبر نیست؛ اطلاعات بیمار را دوباره دریافت کنید.',400,'INVALID_PATIENT_ARCHIVE_VERSION');
  } else if (expectedPatientVersion !== undefined) {
    throw new SqlRequestRejectedError('نسخه پرونده برای این عملیات معتبر نیست.',400,'INVALID_PATIENT_ARCHIVE_VERSION');
  }
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/entity/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      ...(unlockToken ? {'X-MinaDental-Delete-Unlock':unlockToken} : {}),
      ...(operationId ? {'X-MinaDental-Operation-Id':operationId} : {}),
      ...(expectedPatientVersion ? {'X-MinaDental-Patient-Version':expectedPatientVersion} : {}),
    },
  }, isCurrent);
}

export async function updateSqlCatalogs(patch: {
  clinicName?: string;
  services?: unknown[];
  labs?: unknown[];
  reminderPrefs?: unknown;
}): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/catalogs', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function fetchSqlSecurityStatus(): Promise<{
  hasDeletePassword: boolean;
  strictAdminOnlyEdit: boolean;
  lockPatientFileDelete: boolean;
  passwordUpdatedAtIso?: string;
}> {
  return sqlFetch('/api/sql/security/status', { cache: 'no-store' });
}

export async function setSqlDeletePassword(
  newPassword: string,
  currentPassword?: string
): Promise<{ ok: boolean; passwordUpdatedAtIso: string }> {
  return sqlFetch('/api/sql/security/set-password', {
    method: 'POST',
    body: JSON.stringify({ newPassword, currentPassword }),
  });
}

export async function unlockSqlDelete(
  password: string
): Promise<{ ok: boolean; unlockToken: string; expiresAtMs: number }> {
  return sqlFetch('/api/sql/security/unlock', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function lockSqlDelete(): Promise<{ ok: boolean }> {
  return sqlFetch('/api/sql/security/lock', {
    method: 'POST',
  });
}

export async function saveSqlBackup(
  backup: ClinicBackup
): Promise<{ ok: boolean; revision: string }> {
  return sqlFetch('/api/sql/backups', {
    method: 'POST',
    body: JSON.stringify(backup),
  });
}

export async function restoreSqlSnapshot(
  payload: ClinicSnapshotPayload,
  preRestoreBackup: ClinicBackup
): Promise<{ ok: boolean; revision: string }> {
  return sqlFetch('/api/sql/restore', {
    method: 'POST',
    body: JSON.stringify({ payload, preRestoreBackup }),
  });
}

export async function fetchPatientAttachmentsSql(
  patientId: string
): Promise<import('../types/clinic').PatientAttachment[]> {
  const res = await sqlFetch<{ attachments: import('../types/clinic').PatientAttachment[] }>(
    `/api/sql/patients/${encodeURIComponent(patientId)}/attachments`,
    { cache: 'no-store' }
  );
  return res.attachments ?? [];
}

export async function upsertPatientAttachmentSqlApi(
  attachment: import('../types/clinic').PatientAttachment
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch(`/api/sql/patients/${encodeURIComponent(attachment.patientId)}/attachments`, {
    method: 'POST',
    body: JSON.stringify(attachment),
  });
}

export async function deletePatientAttachmentSqlApi(
  id: string,
  unlockTokenOverride?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/attachments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: unlockToken ? { 'X-MinaDental-Delete-Unlock': unlockToken } : undefined,
  });
}

export async function fetchPatientConsentsSql(
  patientId: string
): Promise<import('../types/clinic').PatientConsent[]> {
  const res = await sqlFetch<{ consents: import('../types/clinic').PatientConsent[] }>(
    `/api/sql/patients/${encodeURIComponent(patientId)}/consents`,
    { cache: 'no-store' }
  );
  return res.consents ?? [];
}

export async function createConsentRequestSqlApi(payload: {
  id?: string;
  patientId: string;
  patientName: string;
  fileNumber: string;
  nationalId: string;
  patientPhone: string;
  doctorName: string;
  medicalCouncilCode?: string;
  templateId: import('../types/clinic').PatientConsentTemplateId;
  title: string;
  toothPalmer?: string;
  treatmentTitle?: string;
  estimatedCost?: number;
  legalClauses: string[];
  requirePhoto: boolean;
  requireOtp?: boolean;
  createdDateKey: string;
  ttlHours?: number;
  inPersonSubmission?: {
    signedDateKey: string;
    signedTime: string;
    signerFullName: string;
    signerFatherName?: string;
    signerNationalId: string;
    signerRole: 'patient' | 'guardian';
    guardianRelation?: string;
    witnessName?: string;
    signatureDataUrl: string;
    photoDataUrl?: string;
  };
}): Promise<{
  ok: boolean;
  consent: import('../types/clinic').PatientConsent;
  revision: string;
  serverTime: string;
}> {
  return sqlFetch('/api/sql/consents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deletePatientConsentSqlApi(
  id: string,
  unlockTokenOverride?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/consents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: unlockToken ? { 'X-MinaDental-Delete-Unlock': unlockToken } : undefined,
  });
}

export interface PublicConsentView {
  id: string;
  trackingCode?: string;
  clinicTitle: string;
  clinicPhone: string;
  medicalCouncilCode?: string;
  patientName: string;
  fileNumber: string;
  doctorName: string;
  templateId: string;
  title: string;
  toothPalmer?: string;
  treatmentTitle?: string;
  estimatedCost?: number;
  legalClauses: string[];
  requirePhoto: boolean;
  requireOtp?: boolean;
  requiresIdentityCheck: boolean;
  verificationHint: string;
  status: 'pending' | 'signed' | 'expired';
  expiresAtIso: string;
  createdDateKey: string;
  signedAtIso?: string;
  signedDateKey?: string;
  signedTime?: string;
  signerFullName?: string;
  signerFatherName?: string;
  signerRole?: string;
  documentSha256?: string;
  integrityVerified?: boolean;
  signatureDataUrl?: string;
}

export async function fetchPublicConsentByToken(token: string): Promise<PublicConsentView> {
  const res = await fetch(`/api/consent/public/${encodeURIComponent(token)}`, {
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    consent?: PublicConsentView;
    error?: string;
  };
  if (!res.ok || !data.consent) {
    throw new Error(data.error || 'لینک رضایت‌نامه یافت نشد.');
  }
  return data.consent;
}

export async function submitPublicConsentByToken(
  token: string,
  payload: {
    verificationCode: string;
    signerFullName: string;
    signerFatherName?: string;
    signerNationalId: string;
    signerRole: 'patient' | 'guardian';
    guardianRelation?: string;
    signatureDataUrl: string;
    photoDataUrl?: string;
    checkboxesAccepted: boolean;
    signedDateKey: string;
    signedTime: string;
  }
): Promise<{ ok: boolean; signedAtIso: string; trackingCode?: string; documentSha256?: string }> {
  const res = await fetch(`/api/consent/public/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    signedAtIso?: string;
    trackingCode?: string;
    documentSha256?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ثبت رضایت‌نامه با خطا مواجه شد.');
  }
  return {
    ok: true,
    signedAtIso: data.signedAtIso || new Date().toISOString(),
    trackingCode: data.trackingCode,
    documentSha256: data.documentSha256,
  };
}

export interface PublicIntakeView {
  id: string;
  mode: 'new_patient' | 'update_existing';
  clinicTitle: string;
  clinicPhone?: string;
  patientFirstNameHint?: string;
  maskedPhoneHint?: string;
  status: 'pending' | 'submitted' | 'expired';
  expiresAtIso: string;
  submittedAtIso?: string;
}

export async function createPatientIntakeSqlApi(input: {
  mode?: 'new_patient' | 'update_existing';
  patientId?: string;
  patientNameHint?: string;
  patientPhoneHint?: string;
  ttlHours?: number;
}): Promise<{ ok: true; intake: PatientIntakeLink; revision: string; serverTime: string }> {
  return sqlFetch<{ ok: true; intake: PatientIntakeLink; revision: string; serverTime: string }>(
    '/api/sql/intakes',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function fetchPublicIntakeByToken(token: string): Promise<PublicIntakeView> {
  const res = await fetch(`/api/intake/public/${encodeURIComponent(token)}`, {
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    intake?: PublicIntakeView;
    error?: string;
  };
  if (!res.ok || !data.intake) {
    throw new Error(data.error || 'لینک پذیرش آنلاین یافت نشد.');
  }
  return data.intake;
}

export async function submitPublicIntakeByToken(
  token: string,
  payload: {
    fullName: string;
    phone: string;
    idType: 'iranian' | 'foreign' | 'infant';
    nationalId: string;
    gender?: 'male' | 'female';
    birthYear?: string;
    secondaryPhone?: string;
    address?: string;
    insuranceDetail?: PatientInsuranceDetail;
    medicalChecklist?: Partial<PatientMedicalChecklist>;
    allergiesText?: string;
    medications?: string;
    chiefComplaint?: string;
  }
): Promise<{ ok: true; patientId: string; fileNumber: string; submittedAtIso: string }> {
  const res = await fetch(`/api/intake/public/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    patientId?: string;
    fileNumber?: string;
    submittedAtIso?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ثبت فرم پذیرش با خطا مواجه شد.');
  }
  return {
    ok: true,
    patientId: data.patientId || '',
    fileNumber: data.fileNumber || '',
    submittedAtIso: data.submittedAtIso || new Date().toISOString(),
  };
}

export async function updateInventoryOpsSqlApi(payload: {
  inventoryMovements?: InventoryMovement[];
  purchaseOrders?: InventoryPurchaseOrder[];
  clinicUnits?: string[];
}): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/inventory/ops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runAiAgentApi(payload: {
  prompt: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  activePatientId?: string;
  activeModule?: string;
}): Promise<AiAgentResponse> {
  return sqlFetch('/api/ai/agent', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runAiVisionApi(payload: {
  imageBase64: string;
  mimeType: string;
  analysisType: 'radiography' | 'check_ocr' | 'invoice_ocr';
  patientName?: string;
  toothPalmer?: string;
  userNote?: string;
}): Promise<AiVisionResponse> {
  return sqlFetch('/api/ai/vision', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function transcribeAiAudioApi(payload: {
  audioBase64: string;
  mimeType: string;
}): Promise<{ transcript: string }> {
  return sqlFetch('/api/ai/transcribe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ==================== PAGINATION & SEARCH (TREATMENTS & FINANCIALS) ====================

export async function fetchTreatmentsPageSql(opts?: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
}): Promise<{
  treatments: Treatment[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.cursorUpdatedAt) params.set('cursorUpdatedAt', opts.cursorUpdatedAt);
  if (opts?.cursorId) params.set('cursorId', opts.cursorId);
  const qs = params.toString();
  return sqlFetch(`/api/sql/treatments/page${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function searchTreatmentsSqlApi(term: string, limit = 80): Promise<Treatment[]> {
  const res = await sqlFetch<{ treatments: Treatment[] }>(
    `/api/sql/treatments/search?q=${encodeURIComponent(term)}&limit=${limit}`,
    { cache: 'no-store' }
  );
  return res.treatments ?? [];
}

export async function fetchFinancialsPageSql(opts?: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
  kind?: string;
  status?: string;
}): Promise<{
  financials: FinancialItem[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.cursorUpdatedAt) params.set('cursorUpdatedAt', opts.cursorUpdatedAt);
  if (opts?.cursorId) params.set('cursorId', opts.cursorId);
  if (opts?.kind) params.set('kind', opts.kind);
  if (opts?.status) params.set('status', opts.status);
  const qs = params.toString();
  return sqlFetch(`/api/sql/financials/page${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function searchFinancialsSqlApi(term: string, limit = 80): Promise<FinancialItem[]> {
  const res = await sqlFetch<{ financials: FinancialItem[] }>(
    `/api/sql/financials/search?q=${encodeURIComponent(term)}&limit=${limit}`,
    { cache: 'no-store' }
  );
  return res.financials ?? [];
}

// ==================== EXTENDED CLINIC OPS & REAL BENCHMARK ====================

export async function updateClinicExtendedOpsSqlApi(payload: {
  staffAttendance?: import('../types/clinic').StaffAttendanceLog[];
  stocktakes?: import('../types/clinic').InventoryStocktakeSession[];
  campaigns?: import('../types/clinic').ClinicCampaignRecord[];
  intradayBlocks?: import('../types/clinic').DoctorIntradayBlock[];
  publicBooking?: import('../types/clinic').ClinicBookingSettings;
}): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/extended-ops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface PostgresStressBenchmarkReport {
  ok: boolean;
  startedAtIso: string;
  counts: {
    patients: number;
    treatments: number;
    financials: number;
    reminders: number;
  };
  timingsMs: {
    patientsPage200: number;
    treatmentsPage200: number;
    financialsPage200: number;
    callerIdPhoneLookup: number;
    remindersSummary: number;
    syntheticInsertBatch: number;
    syntheticIndexedLookup: number;
  };
  batchInsertedRows: number;
  cleanedUp: boolean;
}

export async function runPostgresStressBenchmarkApi(
  batchSize = 1000
): Promise<PostgresStressBenchmarkReport> {
  return sqlFetch('/api/sql/diagnostics/benchmark', {
    method: 'POST',
    body: JSON.stringify({ batchSize }),
  });
}

// ==================== PC-POS, BATCH SMS, NATIVE CAPACITOR ====================

export async function chargePosTerminalApi(payload: {
  amountToman: number;
  terminalId?: string;
  posBridgeHost?: string;
  patientName?: string;
  referenceId?: string;
}): Promise<{
  ok: boolean;
  mode: string;
  terminalId?: string;
  amountToman: number;
  amountRial: number;
  referenceId: string;
  message?: string;
  error?: string;
}> {
  return sqlFetch('/api/pos/charge', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendBatchSmsApi(
  recipients: Array<{ name?: string; phone: string; message: string }>
): Promise<{ ok: boolean; sentCount?: number; failedCount?: number; provider?: string; error?: string }> {
  return sqlFetch('/api/sms/batch', {
    method: 'POST',
    body: JSON.stringify({ recipients }),
  });
}

export async function registerNativePushTokenApi(payload: {
  platform: 'ios' | 'android' | 'web';
  token: string;
}): Promise<{ ok: boolean }> {
  return sqlFetch('/api/native/push-token', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ==================== PUBLIC SELF-BOOKING & LAB COURIER QR ====================

export interface PublicBookingPortalInfo {
  enabled: boolean;
  clinicName: string;
  clinicHeadline: string;
  clinicPhone: string;
  clinicAddress: string;
  slotDurationMin: number;
  advanceDays: number;
  allowedServices: string[];
  doctors: Array<{ name: string; role: string }>;
}

export async function fetchPublicBookingInfo(): Promise<PublicBookingPortalInfo> {
  const res = await fetch('/api/booking/public/info', { cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as PublicBookingPortalInfo & { error?: string };
  if (!res.ok) throw new Error(data.error || 'خطا در دریافت اطلاعات نوبت‌دهی آنلاین');
  return data;
}

export async function fetchPublicBookingSlots(
  dateKey: string,
  doctorName: string
): Promise<{ slots: string[]; closedReason?: string }> {
  const res = await fetch(
    `/api/booking/public/slots?dateKey=${encodeURIComponent(dateKey)}&doctorName=${encodeURIComponent(doctorName)}`,
    { cache: 'no-store' }
  );
  const data = (await res.json().catch(() => ({}))) as {
    slots?: string[];
    closedReason?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'خطا در دریافت ساعات خالی');
  return { slots: data.slots ?? [], closedReason: data.closedReason };
}

export async function submitPublicBooking(payload: {
  fullName: string;
  phone: string;
  doctorName: string;
  dateKey: string;
  time: string;
  reason: string;
  notes?: string;
}): Promise<{
  ok: boolean;
  booking: {
    appointmentId: string;
    dateKey: string;
    time: string;
    doctorName: string;
    clinicName: string;
    durationMin: number;
  };
}> {
  const res = await fetch('/api/booking/public/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    booking?: {
      appointmentId: string;
      dateKey: string;
      time: string;
      doctorName: string;
      clinicName: string;
      durationMin: number;
    };
    error?: string;
  };
  if (!res.ok || !data.ok || !data.booking) {
    throw new Error(data.error || 'ثبت نوبت آنلاین با خطا مواجه شد.');
  }
  return { ok: true, booking: data.booking };
}

export interface PublicLabCourierView {
  id: string;
  trackingCode: string;
  labName: string;
  labType: string;
  workType: string;
  toothPalmer: string;
  stage: import('../types/clinic').LabStage;
  sendDateKey: string;
  dueDateKey: string;
  receivedDateKey: string;
  courierName: string;
  patientDisplayHint: string;
  requiresPin: boolean;
  stageHistory: import('../types/clinic').LabStageHistoryEntry[];
}

export async function fetchPublicLabCourierView(trackingCode: string): Promise<PublicLabCourierView> {
  const res = await fetch(`/api/lab/public/${encodeURIComponent(trackingCode)}`, {
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    order?: PublicLabCourierView;
    error?: string;
  };
  if (!res.ok || !data.order) {
    throw new Error(data.error || 'کد رهگیری سفارش لابراتوار یافت نشد.');
  }
  return data.order;
}

export async function submitPublicLabHandover(
  trackingCode: string,
  payload: {
    pin?: string;
    action: 'dispatch_to_lab' | 'receive_at_clinic';
    courierName?: string;
    note?: string;
  }
): Promise<{ ok: boolean; stage: import('../types/clinic').LabStage; trackingCode: string }> {
  const res = await fetch(`/api/lab/public/${encodeURIComponent(trackingCode)}/handover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    stage?: import('../types/clinic').LabStage;
    trackingCode?: string;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.stage) {
    throw new Error(data.error || 'ثبت تحویل پیک با خطا مواجه شد.');
  }
  return { ok: true, stage: data.stage, trackingCode: data.trackingCode || trackingCode };
}


