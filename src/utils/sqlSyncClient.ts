import { getFirebaseIdToken } from '../firebase';
import { getMemoryDeleteUnlockToken } from './securityLock';
import type {
  Appointment,
  ClinicBackup,
  ClinicMessage,
  ClinicSnapshotPayload,
  FinancialItem,
  ImplantCase,
  LabOrder,
  Patient,
  PatientIntakeLink,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  StaffMember,
  Treatment,
} from '../types/clinic';

export class SqlForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlForbiddenError';
  }
}

export class SqlDeleteLockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlDeleteLockedError';
  }
}

async function sqlFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getFirebaseIdToken();
  if (!token) {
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
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export interface SqlBootstrapResponse extends ClinicSnapshotPayload {
  exists: boolean;
  revision: string;
  serverTime: string;
  delta: boolean;
  totalPatients?: number;
  totalOpenFinancials?: number;
  nextPatientsCursor?: { updatedAtIso: string; id: string } | null;
  backups: ClinicBackup[];
  activeStaff?: StaffMember;
  isOwner?: boolean;
}

export async function fetchSqlRevision(): Promise<{
  revision: string;
  serverTime: string;
  activeStaff?: StaffMember;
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

export async function fetchPatientDossierSql(patientId: string): Promise<PatientDossierResponse> {
  return sqlFetch(`/api/sql/patients/${encodeURIComponent(patientId)}/dossier`, {
    cache: 'no-store',
  });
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
    | 'staff',
  record: unknown
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/entity', {
    method: 'POST',
    body: JSON.stringify({ entityType, record }),
  });
}

export async function deleteSqlEntity(
  entityType: string,
  id: string,
  unlockTokenOverride?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/entity/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: unlockToken
      ? {
          'X-MinaDental-Delete-Unlock': unlockToken,
        }
      : undefined,
  });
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

