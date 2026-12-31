import { completeHistory, type HistoryPage } from './offlineHistory';
import { readPatientDirectory } from './patientDirectory';
import { getCurrentFirebaseAuthUser, getFirebaseIdToken, getStaffPasswordSessionUser } from '../firebase';
import { getMemoryDeleteUnlockToken } from './securityLock';
import { secureRandomToken } from './secureId';
import { calibrateServerClock, getServerNowIso } from './serverClock';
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
  constructor(message: string) {
    super(message);
    this.name = 'SqlUnauthorizedError';
  }
}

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

export class SqlConflictError extends Error {
  code?: string;
  serverUpdatedAt?: string;
  constructor(message: string, code?: string, serverUpdatedAt?: string) {
    super(message);
    this.name = 'SqlConflictError';
    this.code = code;
    this.serverUpdatedAt = serverUpdatedAt;
  }
}

export class SqlSessionRevokedError extends Error {
  wipeRequired: boolean;
  constructor(message: string, wipeRequired = true) {
    super(message);
    this.name = 'SqlSessionRevokedError';
    this.wipeRequired = wipeRequired;
  }
}

export class SqlHttpError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'SqlHttpError';
    this.status = status;
    this.code = code;
  }
}

const entityUpdatedAtCache = new Map<string, string>();

export function recordEntityUpdatedAt(entityType: string, id: string, updatedAtIso?: string) {
  if (!id || !updatedAtIso) return;
  entityUpdatedAtCache.set(`${entityType}:${id}`, updatedAtIso);
}

export function getRecordedEntityUpdatedAt(entityType: string, id: string): string | undefined {
  if (!entityType || !id) return undefined;
  return entityUpdatedAtCache.get(`${entityType}:${id}`);
}

const DEFAULT_SQL_TIMEOUT_MS = 25_000;

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_SQL_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;
  if (externalSignal?.aborted) {
    controller.abort(externalSignal.reason);
  }
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => {
    controller.abort(new Error('REQUEST_TIMEOUT'));
  }, timeoutMs);
  const startedAtMs = Date.now();
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const dateHdr = response.headers?.get?.('date');
    if (dateHdr) {
      calibrateServerClock(dateHdr, Date.now() - startedAtMs);
    }
    return response;
  } catch (err) {
    if (controller.signal.aborted && !externalSignal?.aborted) {
      throw new Error('پاسخ سرور در زمان مجاز دریافت نشد. لطفاً اتصال اینترنت را بررسی و مجدداً تلاش کنید.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export function seedEntityUpdatedAtCache(payload: {
  patients?: Array<{ id?: string; updatedAtIso?: string }>;
  appointments?: Array<{ id?: string; updatedAtIso?: string }>;
  treatments?: Array<{ id?: string; updatedAtIso?: string }>;
  labOrders?: Array<{ id?: string; updatedAtIso?: string }>;
  implants?: Array<{ id?: string; updatedAtIso?: string }>;
  financials?: Array<{ id?: string; updatedAtIso?: string }>;
  inventory?: Array<{ id?: string; updatedAtIso?: string }>;
  messages?: Array<{ id?: string; updatedAtIso?: string }>;
  customReminders?: Array<{ id?: string; updatedAtIso?: string }>;
  staff?: Array<{ id?: string; updatedAtIso?: string }>;
}) {
  const register = (type: string, list?: Array<{ id?: string; updatedAtIso?: string }>) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (item?.id && item?.updatedAtIso) {
        entityUpdatedAtCache.set(`${type}:${item.id}`, item.updatedAtIso);
      }
    }
  };
  register('patient', payload.patients);
  register('appointment', payload.appointments);
  register('treatment', payload.treatments);
  register('labOrder', payload.labOrders);
  register('implant', payload.implants);
  register('financial', payload.financials);
  register('inventory', payload.inventory);
  register('message', payload.messages);
  register('reminder', payload.customReminders);
  register('staff', payload.staff);
}

async function sqlFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getFirebaseIdToken();
  const hasCookieStaffSession = Boolean(getStaffPasswordSessionUser());
  if (!token && !hasCookieStaffSession) {
    throw new Error('NO_ID_TOKEN');
  }
  const timeoutMs = url.includes('/diagnostics/benchmark') || url.includes('/restore') || url.includes('/ai/')
    ? 60_000
    : DEFAULT_SQL_TIMEOUT_MS;
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetchWithTimeout(
    url,
    {
      credentials: 'same-origin',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...(init?.headers ?? {}),
      },
    },
    timeoutMs
  );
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
  if (res.status === 409) {
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      serverUpdatedAt?: string;
    };
    throw new SqlConflictError(
      data.error || 'تداخل ثبت رکورد در سرور رخ داد.',
      data.code,
      data.serverUpdatedAt
    );
  }
  if (res.status === 401) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (data.code === 'SESSION_REVOKED_WIPE_REQUIRED') {
      throw new SqlSessionRevokedError(
        data.error || 'این دستگاه از راه دور ابطال و پاک‌سازی شده است.',
        true
      );
    }
    throw new SqlHttpError(data.error || 'Request failed (401)', 401, data.code);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    const reqId = res.headers.get('x-request-id');
    const baseMsg = data.error || `Request failed (${res.status})`;
    const withCorrelation =
      reqId && (res.status >= 500 || !data.error) ? `${baseMsg} (کد پیگیری: ${reqId})` : baseMsg;
    throw new SqlHttpError(withCorrelation, res.status, data.code);
  }
  const reqStartedMs = Date.now();
  const data = (await res.json()) as T;
  if (data && typeof data === 'object' && 'serverTime' in data) {
    const srvTime = (data as { serverTime?: unknown }).serverTime;
    if (typeof srvTime === 'string' && srvTime.trim()) {
      calibrateServerClock(srvTime, Date.now() - reqStartedMs);
    }
  }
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

export async function previewRecoveryPatientIdentities(
  identities: Array<{ id: string; fileNumber: string; nationalId: string }>
) {
  return sqlFetch<{ comparisons: Array<{ status: string; matches: number }> }>(
    '/api/sql/recovery/patient-preview',
    { method: 'POST', cache: 'no-store', body: JSON.stringify({ identities }) }
  );
}

export interface FinancialOperationReview {
  operationId: string;
  entityId: string;
  committedAt: string;
  reviewToken: string;
  status: 'committed';
  reviewed: boolean;
  operationKind: 'upsert' | 'delete';
  record: FinancialItem | null;
}

export async function fetchFinancialOperationReview(
  operationId: string,
  reviewToken?: string
): Promise<FinancialOperationReview> {
  return sqlFetch('/api/sql/financials/operations/' + encodeURIComponent(operationId) + '/review', {
    cache: 'no-store',
    ...(reviewToken === undefined
      ? {}
      : { method: 'POST', body: JSON.stringify({ reviewToken }) }),
  });
}

export interface FinancialCancellationCandidate {
  operationId: string;
  entityId: string;
}

export interface FinancialCancellationReceipt extends FinancialCancellationCandidate {
  status: 'cancelled';
  cancelledAt: string;
}

export async function cancelUncommittedFinancialOperation(
  candidate: FinancialCancellationCandidate
): Promise<FinancialCancellationReceipt> {
  return sqlFetch(
    '/api/sql/financials/operations/' + encodeURIComponent(candidate.operationId) + '/cancel-uncommitted',
    {
      method: 'POST',
      cache: 'no-store',
      body: JSON.stringify({ entityId: candidate.entityId, confirm: true }),
    }
  );
}

export async function fetchSqlRevision(): Promise<{
  revision: string;
  serverTime: string;
  activeStaff?: StaffMember;
  isOwner?: boolean;
}> {
  return sqlFetch('/api/sql/revision', { cache: 'no-store' });
}

function directoryOwner() {
  const user = getCurrentFirebaseAuthUser();
  const staff = getStaffPasswordSessionUser();
  if (user && (!user.emailVerified || (staff && staff.uid !== user.uid))) return null;
  return user?.uid ?? staff?.uid ?? null;
}

export async function fetchSqlBootstrap(opts?: {
  patientsLimit?: number;
  patientsOffset?: number;
  since?: string;
  offlineDirectory?: boolean;
}): Promise<SqlBootstrapResponse> {
  const owner = opts?.offlineDirectory ? directoryOwner() : null;
  const params = new URLSearchParams();
  if (opts?.patientsLimit) params.set('patientsLimit', String(opts.patientsLimit));
  if (opts?.patientsOffset) params.set('patientsOffset', String(opts.patientsOffset));
  if (opts?.since) params.set('since', opts.since);
  const qs = params.toString();
  const boot = await sqlFetch<SqlBootstrapResponse>(`/api/sql/bootstrap${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
  if (!opts?.offlineDirectory || !boot.exists || boot.delta || opts.patientsOffset) return boot;
  if (!owner || directoryOwner() !== owner) throw new Error('DIRECTORY_CANCELLED');
  const current = () => directoryOwner() === owner && (typeof navigator === 'undefined' || navigator.onLine !== false);
  const verify = async () => {
    const revision = await fetchSqlRevision();
    return revision.revision === boot.revision && !!boot.activeStaff?.id &&
      revision.activeStaff?.id === boot.activeStaff.id &&
      revision.activeStaff.role === boot.activeStaff.role &&
      JSON.stringify(revision.activeStaff.permissions) === JSON.stringify(boot.activeStaff.permissions);
  };
  let staged = boot;
  if (boot.nextPatientsCursor || (boot.totalPatients ?? 0) > boot.patients.length) {
    const patients = await readPatientDirectory<Patient>(
      cursor => fetchPatientsPageSql({limit: 300, cursorUpdatedAt: cursor?.updatedAtIso, cursorId: cursor?.id}),
      current, boot.totalPatients, verify
    );
    staged = {...boot, patients, totalPatients: patients.length, nextPatientsCursor: null};
  }
  return completeHistory(staged, boot.activeStaff?.id ?? '', current, (section, before) => {
    const params = new URLSearchParams({section});
    if (before) params.set('before', before);
    return sqlFetch<HistoryPage>('/api/sql/offline/history?' + params.toString(), {cache:'no-store'});
  }, verify);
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
    | 'reminder'
    | 'staff',
  record: unknown,
  idempotencyKey?: string,
  expectedUpdatedAt?: string
): Promise<{ ok: boolean; revision: string; serverTime: string; entityUpdatedAtIso?: string }> {
  const recObj = (record && typeof record === 'object' ? { ...(record as Record<string, unknown>) } : {}) as Record<
    string,
    unknown
  >;
  const safeId = String(recObj.id || 'new').replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 48);
  const inlineUpdatedAt =
    typeof recObj.updatedAtIso === 'string' && recObj.updatedAtIso.trim()
      ? recObj.updatedAtIso.trim()
      : undefined;
  delete recObj.updatedAtIso;
  const resolvedExpectedUpdatedAt =
    expectedUpdatedAt ||
    inlineUpdatedAt ||
    (entityType === 'financial' ? undefined : entityUpdatedAtCache.get(`${entityType}:${safeId}`));

  const autoKey =
    idempotencyKey ||
    `${entityType}:${safeId}:${Date.now().toString(36)}:${secureRandomToken(8)}`;
  const res = await sqlFetch<{
    ok: boolean;
    revision: string;
    serverTime: string;
    entityUpdatedAtIso?: string;
    }>(entityType === 'treatment' && recObj.stockProtocol === 'atomic-v1' && Array.isArray(recObj.consumedInventory) && recObj.consumedInventory.length
    ? '/api/sql/treatment-stock' : entityType === 'financial' && recObj.collectionRequest ? '/api/sql/collect-installment' : '/api/sql/entity', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': autoKey },
    body: JSON.stringify({
      entityType,
      record: recObj,
      expectedUpdatedAt: resolvedExpectedUpdatedAt,
    }),
  });
  if (res.entityUpdatedAtIso) {
    entityUpdatedAtCache.set(`${entityType}:${safeId}`, res.entityUpdatedAtIso);
  }
  return res;
}

export interface VariableCollectionClientResult {
  ok: true;
  replayed: boolean;
  receiptId: string;
  planId: string;
  patientId: string;
  planRevision: string;
  currencyUnit: 'TOMAN';
  amount: number;
  appliedTotal: number;
  excessCredit: number;
  outstandingBefore: number;
  outstandingAfter: number;
  allPaidAfter: boolean;
  allocations: Array<{
    installmentId: string;
    dueDateKey: string;
    appliedAmount: number;
    remainingAfter: number;
    statusAfter: 'pending' | 'paid';
  }>;
  serverTime: string;
}

export async function collectVariableInstallmentPlanApi(payload: {
  patientId: string;
  planId: string;
  amount: number;
  currencyUnit: 'TOMAN';
  paymentMethod: 'cash' | 'pos' | 'card_to_card' | 'transfer';
  paidDateKey: string;
  notes?: string;
  expectedPlanRevision?: string;
  idempotencyKey: string;
}): Promise<VariableCollectionClientResult> {
  return sqlFetch<VariableCollectionClientResult>('/api/sql/collect-installment-plan', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': payload.idempotencyKey },
    body: JSON.stringify(payload),
  });
}

export interface VariablePlanStateClientResult {
  recoveredReceipt?: VariableCollectionClientResult;
  ok: true;
  planId: string;
  patientId: string;
  planRevision: string;
  principalTotal: number;
  outstandingTotal: number;
  installments: Array<{
    id: string;
    title: string;
    dueDateKey: string;
    scheduledAmount: number;
    allocatedAmount: number;
    remainingAmount: number;
    status: 'pending' | 'paid';
  }>;
}

export async function fetchVariablePlanStateApi(planId: string, pending?: string | null): Promise<VariablePlanStateClientResult> {
  return sqlFetch<VariablePlanStateClientResult>(
    `/api/sql/plan-state/${encodeURIComponent(planId)}`,
    { cache: 'no-store', headers: pending ? { 'X-Pending-Payment': pending } : {} }
  );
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

export function buildDeleteSecurityHeaders(opts: {
  unlockToken?: string;
  idempotencyKey?: string;
  reason?: string;
}): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  const unlock = String(opts.unlockToken || '').trim();
  if (unlock) headers['X-MinaDental-Delete-Unlock'] = unlock;
  const idem = String(opts.idempotencyKey || '').trim();
  if (idem) headers['X-Idempotency-Key'] = idem;
  const cleanReason = String(opts.reason || '').trim().slice(0, 300);
  if (cleanReason) headers['X-MinaDental-Delete-Reason'] = encodeURIComponent(cleanReason);
  return Object.keys(headers).length ? headers : undefined;
}

export async function deleteSqlEntity(
  entityType: string,
  id: string,
  unlockTokenOverride?: string,
  idempotencyKey?: string,
  reason?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  const headers = buildDeleteSecurityHeaders({ unlockToken, idempotencyKey, reason });
  const res = await sqlFetch<{ ok: boolean; revision: string; serverTime: string }>(
    `/api/sql/entity/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers,
    }
  );
  entityUpdatedAtCache.delete(`${entityType}:${id}`);
  return res;
}

export async function updateSqlCatalogs(
  patch: {
    clinicName?: string;
    services?: unknown[];
    labs?: unknown[];
    reminderPrefs?: unknown;
  },
  idempotencyKey?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/catalogs', {
    method: 'PUT',
    headers: idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : undefined,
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

function makeClientIdemKey(prefix: string): string {
  return `${prefix}:${Date.now().toString(36)}:${secureRandomToken(8)}`;
}

export async function saveSqlBackup(
  backup: ClinicBackup
): Promise<{ ok: boolean; revision: string }> {
  return sqlFetch('/api/sql/backups', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': makeClientIdemKey(`bkp-${backup.id.slice(0, 24)}`) },
    body: JSON.stringify(backup),
  });
}

export async function restoreSqlSnapshot(
  payload: ClinicSnapshotPayload,
  preRestoreBackup: ClinicBackup
): Promise<{ ok: boolean; revision: string }> {
  return sqlFetch('/api/sql/restore', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': makeClientIdemKey(`rst-${preRestoreBackup.id.slice(0, 24)}`) },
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
  attachment: import('../types/clinic').PatientAttachment,
  idempotencyKey?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch(`/api/sql/patients/${encodeURIComponent(attachment.patientId)}/attachments`, {
    method: 'POST',
    headers: idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : undefined,
    body: JSON.stringify(attachment),
  });
}

export async function deletePatientAttachmentSqlApi(
  id: string,
  unlockTokenOverride?: string,
  reason?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/attachments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildDeleteSecurityHeaders({ unlockToken, reason }),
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

export async function fetchPatientRxHistorySql(
  patientId: string
): Promise<import('./formSafeguards').PrescriptionHistoryRecord[]> {
  const res = await sqlFetch<{ items?: import('./formSafeguards').PrescriptionHistoryRecord[] }>(
    `/api/sql/patients/${encodeURIComponent(patientId)}/rx-history`,
    { cache: 'no-store' }
  );
  return Array.isArray(res.items) ? res.items : [];
}

export async function appendPatientRxHistorySqlApi(
  patientId: string,
  entry: import('./formSafeguards').PrescriptionHistoryRecord
): Promise<import('./formSafeguards').PrescriptionHistoryRecord[]> {
  const res = await sqlFetch<{ items?: import('./formSafeguards').PrescriptionHistoryRecord[] }>(
    `/api/sql/patients/${encodeURIComponent(patientId)}/rx-history`,
    {
      method: 'POST',
      body: JSON.stringify({ entry }),
    }
  );
  return Array.isArray(res.items) ? res.items : [];
}

export async function setRecordColorTagSqlApi(
  recordId: string,
  tagId: string
): Promise<Record<string, string>> {
  const res = await sqlFetch<{ recordColorTags?: Record<string, string> }>(
    '/api/sql/sync/color-tag',
    {
      method: 'POST',
      body: JSON.stringify({ recordId, tagId }),
    }
  );
  return res.recordColorTags && typeof res.recordColorTags === 'object' ? res.recordColorTags : {};
}

export async function recordSentReminderIdsSqlApi(
  dateKey: string,
  ids: string[]
): Promise<{ dateKey: string; ids: string[] }> {
  const res = await sqlFetch<{ sentReminderLog?: { dateKey: string; ids: string[] } }>(
    '/api/sql/sync/sent-reminder',
    {
      method: 'POST',
      body: JSON.stringify({ dateKey, ids }),
    }
  );
  return res.sentReminderLog && typeof res.sentReminderLog === 'object'
    ? res.sentReminderLog
    : { dateKey, ids };
}

export async function createConsentRequestSqlApi(
  payload: {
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
  },
  idempotencyKey?: string
): Promise<{
  ok: boolean;
  consent: import('../types/clinic').PatientConsent;
  revision: string;
  serverTime: string;
}> {
  return sqlFetch('/api/sql/consents', {
    method: 'POST',
    headers: {
      'X-Idempotency-Key': idempotencyKey || makeClientIdemKey(`con-${payload.patientId.slice(0, 24)}`),
    },
    body: JSON.stringify(payload),
  });
}

export async function deletePatientConsentSqlApi(
  id: string,
  unlockTokenOverride?: string,
  reason?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  const unlockToken = unlockTokenOverride || getMemoryDeleteUnlockToken();
  return sqlFetch(`/api/sql/consents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildDeleteSecurityHeaders({ unlockToken, reason }),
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
  const res = await fetchWithTimeout(`/api/consent/public/${encodeURIComponent(token)}`, {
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
  const res = await fetchWithTimeout(`/api/consent/public/${encodeURIComponent(token)}/submit`, {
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
    signedAtIso: data.signedAtIso || getServerNowIso(),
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
  const res = await fetchWithTimeout(`/api/intake/public/${encodeURIComponent(token)}`, {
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
  const res = await fetchWithTimeout(`/api/intake/public/${encodeURIComponent(token)}/submit`, {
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
    submittedAtIso: data.submittedAtIso || getServerNowIso(),
  };
}

export async function updateInventoryOpsSqlApi(
  payload: {
    inventoryMovements?: InventoryMovement[];
    purchaseOrders?: InventoryPurchaseOrder[];
    clinicUnits?: string[];
  },
  idempotencyKey?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/inventory/ops', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': idempotencyKey || makeClientIdemKey('inv-ops') },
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

export async function updateClinicExtendedOpsSqlApi(
  payload: {
    staffAttendance?: import('../types/clinic').StaffAttendanceLog[];
    stocktakes?: import('../types/clinic').InventoryStocktakeSession[];
    campaigns?: import('../types/clinic').ClinicCampaignRecord[];
    intradayBlocks?: import('../types/clinic').DoctorIntradayBlock[];
    publicBooking?: import('../types/clinic').ClinicBookingSettings;
    radiographyChecks?: Record<string, import('../types/clinic').ImplantRadiographyCheckRecord>;
  },
  idempotencyKey?: string
): Promise<{ ok: boolean; revision: string; serverTime: string }> {
  return sqlFetch('/api/sql/extended-ops', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': idempotencyKey || makeClientIdemKey('ext-ops') },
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
  patientName?: string;
  referenceId?: string;
}): Promise<{
  ok: boolean;
  connected?: boolean;
  requiresManualConfirmation?: boolean;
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
  const res = await fetchWithTimeout('/api/booking/public/info', { cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as PublicBookingPortalInfo & { error?: string };
  if (!res.ok) throw new Error(data.error || 'خطا در دریافت اطلاعات نوبت‌دهی آنلاین');
  return data;
}

export async function fetchPublicBookingSlots(
  dateKey: string,
  doctorName: string
): Promise<{ slots: string[]; closedReason?: string }> {
  const res = await fetchWithTimeout(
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
  const res = await fetchWithTimeout('/api/booking/public/book', {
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
  const res = await fetchWithTimeout(`/api/lab/public/${encodeURIComponent(trackingCode)}`, {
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
  const res = await fetchWithTimeout(`/api/lab/public/${encodeURIComponent(trackingCode)}/handover`, {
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

export interface ServerObservabilitySnapshot {
  ok: boolean;
  uptimeSec: number;
  startedAtIso: string;
  counters: {
    totalRequests: number;
    apiRequests: number;
    status2xx: number;
    status4xx: number;
    status5xx: number;
    conflict409Count: number;
    idempotentReplays: number;
  };
  latencyMs: {
    sampleCount: number;
    p50: number;
    p95: number;
    p99: number;
  };
  errorRatePct: number;
}

export interface AuditChainVerificationReport {
  ok: boolean;
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
  reason?: string;
  latestSeq: number;
  latestHash: string;
  verifiedAtIso: string;
}

export async function fetchServerObservabilityApi(): Promise<ServerObservabilitySnapshot> {
  return sqlFetch('/api/sql/observability', { cache: 'no-store' });
}

export async function verifyAuditHashChainApi(limit = 2000): Promise<AuditChainVerificationReport> {
  return sqlFetch(`/api/sql/audit/verify-chain?limit=${encodeURIComponent(String(limit))}`, {
    cache: 'no-store',
  });
}

export interface EngineeringQualityReportClient {
  generatedAtIso: string;
  version: string;
  buildCode: number;
  hasGitRepo: boolean;
  staffSessionSecretConfigured: boolean;
  overallOperationalVerdict: 'RED_HOLD_REAL_DATA' | 'YELLOW_CONTROLLED_TEST';
  controlledTestVerdict: 'YELLOW' | 'ORANGE' | 'RED';
  requirements: { total: number; done: number; blocked: number; notRun: number; hold: number };
  bugs: { total: number; fixed: number; mitigated: number; open: number; openIds: string[] };
  modules: { total: number; red: number; orange: number; yellow: number; blue: number; green: number; blocked: number };
  testRegistry: { totalRows: number; humanOnlyRows: number; automatedRows: number };
  dbIntegrity: {
    queried: boolean;
    rlsTablesEnabled: number;
    totalPublicTables: number;
    excludeConstraintsCount: number;
    foreignKeysCount: number;
    ledgerEntriesCount: number;
    error?: string;
  };
  openBlockers: string[];
}

export async function fetchEngineeringQualityStatusApi(): Promise<{ ok: boolean; report: EngineeringQualityReportClient }> {
  return sqlFetch('/api/sql/engineering/quality-status', { cache: 'no-store' });
}

export async function syncServerClockFromHealth(baseUrl = ''): Promise<number> {
  try {
    const t0 = Date.now();
    const res = await fetchWithTimeout(`${baseUrl}/api/health`, { cache: 'no-store' }, 5000);
    if (!res.ok) return 0;
    const data = (await res.json().catch(() => ({}))) as { serverTime?: string };
    if (data.serverTime) {
      return calibrateServerClock(data.serverTime, Date.now() - t0);
    }
    const hdr = res.headers.get('date');
    if (hdr) {
      return calibrateServerClock(hdr, Date.now() - t0);
    }
  } catch {
    // ignore when completely offline
  }
  return 0;
}

export interface WipeStatusResponse {
  ok: boolean;
  wipeRequired: boolean;
  wipeEpochIso: string | null;
  reason: string | null;
  activeKeyKid?: string;
}

export async function fetchWipeStatusSqlApi(): Promise<WipeStatusResponse> {
  return sqlFetch<WipeStatusResponse>('/api/security/wipe-status', { cache: 'no-store' });
}

export async function triggerRemoteWipeSqlApi(payload: {
  targetStaffId?: string;
  scope?: 'staff' | 'all';
  reason?: string;
}): Promise<{
  ok: boolean;
  target: string;
  wipeEpochIso: string;
  revokedSessionsBeforeMs: number | null;
  reason: string;
}> {
  return sqlFetch('/api/security/remote-wipe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type DailyDirectFlow = {
  day: string;
  currency: 'IRR';
  scope: 'DIRECT_EVENTS_ONLY';
  netRial: string;
  channels: Array<{
    method: 'cash' | 'pos' | 'transfer';
    gross: string;
    refunds: string;
    reversals: string;
    net: string;
  }>;
};

export function fetchDailyDirectFlow(day: string) {
  return sqlFetch<DailyDirectFlow>(`/api/sql/direct-flow?day=${encodeURIComponent(day)}`, {
    cache: 'no-store',
  });
}




