import { applyCollection } from '../domain/collection';
import { hasRestoreCollections } from '../domain/restoreShape';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  CLINIC_ID,
  getCurrentFirebaseAuthUser,
  getDriveAccessToken,
  getFirebaseIdToken,
  getStaffPasswordSessionUser,
  handleFirestoreError,
  HAS_FIRESTORE_DB,
  loadFirestoreRuntime,
  OperationType,
  OWNER_EMAIL,
  restoreStaffPasswordSession,
  signInWithGoogleClinic,
  signInWithStaffCredentials,
  signOutClinic,
  subscribeFirebaseAuthState,
  subscribeStaffPasswordSession,
  testConnection,
} from '../firebase';
import {
  buildDefaultClinicSnapshot,
  DEFAULT_STAFF,
  DEMO_SEED_IDS,
  isDemoSeedPatient,
} from '../data/defaultClinicData';
import {
  setCustomImplantBrandsCache,
  setImplantAdjunctOverridesCache,
} from '../data/implantCatalog';
import { partitionStandaloneImplants } from '../utils/implantDomain';
import {
  mergeImplantAdjunctOverrides,
  mergePrescriptionHistories,
  mergeRecordColorTags,
  mergeSentReminderIds,
} from '../utils/clinicSyncHelpers';
import { checkAppointmentDomainRules, validateFinancialDomainRules } from '../domain/clinicRules';
import {
  detectAppointmentRadiographyRequirement,
  formatRadiographyDaysLeftLabel,
  getRadiographyNotificationId,
  isRadiographyConfirmedForAppointment,
} from '../domain/radiographyReminders';
import {
  Appointment,
  AutoBackupStatus,
  ClinicBackup,
  ClinicBookingSettings,
  ClinicCampaignRecord,
  ClinicMessage,
  ClinicNotification,
  ClinicSnapshotPayload,
  CustomReminder,
  DoctorIntradayBlock,
  FinanceAuditAction,
  FinanceAuditEntry,
  FinancialItem,
  ImplantCase,
  ImplantRadiographyCheckRecord,
  ImplantRadiographyKind,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  InventoryPurchaseOrder,
  InventoryStocktakeSession,
  LabCatalogItem,
  LabOrder,
  ModuleId,
  Patient,
  ReminderPrefs,
  ServiceCatalogItem,
  StaffAttendanceLog,
  StaffMember,
  StaffPermission,
  StocktakeCountLine,
  Treatment,
} from '../types/clinic';
import {
  captureClinicVaultGuard,
  computeOutboxRetryDecision,
  getClinicCacheScope,
  getOutboxActiveOwnerUid,
  isClinicVaultUnlocked,
  idbBlockOutboxItem,
  idbEnqueueOutbox,
  idbLookupCallerByPhone,
  idbReadBackups,
  idbReadConflicts,
  idbReadOutbox,
  idbReadOutboxSnapshot,
  idbRemoteWipeAll,
  idbRemoveConflict,
  acknowledgeOutboxItem,
  moveOutboxToConflict,
  assertNoPendingRecoveryWork,
  idbReadSnapshot,
  idbUpdateOutboxItem,
  idbUpsertConflict,
  idbUpsertPatientsLocalCache,
  idbRemovePatientLocalCache,
  idbWriteBackups,
  idbWriteSnapshot,
  normalizePhoneSuffixKey,
  OutboxMutation,
  partitionFlushableOutboxItems,
  requestPersistentLocalStorage,
  summarizeOutboxItems,
  SyncConflictItem,
} from '../utils/clinicIndexedDb';
import {
  decryptBackupPayloadFromCloud,
  deleteGoogleDriveBackup,
  downloadGoogleDriveBackup,
  createDriveEncryptor,
  GoogleDriveBackupFile,
  isEncryptedCloudBackupEnvelope,
  listGoogleDriveBackups,
  uploadBackupToGoogleDrive,
} from '../utils/googleDriveBackup';
import {
  clearMemoryDeleteUnlockToken,
  generateSaltHex,
  getMemoryDeleteUnlockToken,
  hashDeletePasscodeClient,
  setMemoryDeleteUnlockToken,
  verifyDeletePasscodeClient,
} from '../utils/securityLock';
import { securePrefixedId, secureRandomToken } from '../utils/secureId';
import {
  hydrateRecordColorTagsFromServer,
  recordSmartWork,
  recordSubmissionFingerprint,
} from '../utils/smartWorkflowTracker';
import {
  createConsentRequestSqlApi,
  deleteSqlEntity,
  fetchArchivedPatientsSql,
  fetchFinancialsPageSql,
  fetchPatientDossierSql,
  fetchPatientsPageSql,
  fetchSqlBootstrap,
  fetchSqlRevision,
  fetchTreatmentsPageSql,
  fetchWipeStatusSqlApi,
  getRecordedEntityUpdatedAt,
  lockSqlDelete,
  lookupCallerByPhoneSqlApi,
  restoreArchivedPatientSql,
  restoreSqlSnapshot,
  saveSqlBackup,
  searchFinancialsSqlApi,
  searchPatientsSqlApi,
  searchTreatmentsSqlApi,
  seedSqlClinic,
  seedEntityUpdatedAtCache,
  setSqlDeletePassword,
  SqlConflictError,
  SqlDeleteLockedError,
  SqlForbiddenError,
  SqlHttpError,
  SqlSessionRevokedError,
  syncServerClockFromHealth,
  unlockSqlDelete,
  updateClinicExtendedOpsSqlApi,
  updateInventoryOpsSqlApi,
  updateSqlCatalogs,
  upsertPatientAttachmentSqlApi,
  upsertSqlEntity,
} from '../utils/sqlSyncClient';
import {
  addInventoryLot,
  deductInventoryFefo,
  transferInventoryBetweenUnits,
} from '../utils/inventoryEngine';
import {
  dispatchGlobalReminders,
  ensureAlwaysOnPhoneWatchdog,
  hydrateSentReminderLogFromServer,
  syncClinicRemindersToPushServer,
} from '../utils/globalReminders';
import { buildLivePhoneWidgetPayload, computeClinicMood, syncPhoneHomeWidgets } from '../utils/clinicMood';
import { unpackFinancialItem } from '../utils/financialMeta';
import { unpackImplantCaseItem, unpackInventoryItem } from '../utils/implantMeta';
import { getCurrentIranTehranTimeHHMM } from '../utils/iranValidation';
import { unpackPatientItem } from '../utils/patientMeta';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  diffJalaliDays,
  formatJalaliDisplay,
  formatPersianTimeHHMM,
  formatToman,
  getTodayJalaliKey,
  formatPersianNumber,
  jalaliToKey,
  parseJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { syncAppIconBadge } from '../utils/iosCapabilities';
import { isRealizedCashPayment, isRealizedClearedCheck } from '../utils/financeEngine';
import { getInstallmentRemainingAmount } from '../utils/guaranteeValidation';
import { formatPalmerUnicode } from '../components/PalmerBadge';
import type {
  CommittedMutationNotice,
  PendingMutationPreview,
  PreviewFieldItem,
} from '../components/TwoStepConfirmModal';

const TwoStepConfirmModal = React.lazy(() =>
  import('../components/TwoStepConfirmModal').then((m) => ({
    default: m.TwoStepConfirmModal,
  }))
);

const LEGACY_STORAGE_KEY = 'minadental_clinic_state_v1';
const LEGACY_BACKUP_KEY = 'minadental_backups_v1';
function currentQueueOwner(): string | null {
  const fb = getCurrentFirebaseAuthUser();
  const staff = getStaffPasswordSessionUser();
  if (fb && staff && fb.uid !== staff.uid) return null;
  return fb ? (fb.emailVerified ? fb.uid : null) : staff?.uid || null;
}

async function enqueueOwned(uid: string | undefined, item: OutboxMutation) {
  const ownerUid = uid || null;
  const activeScope = getClinicCacheScope();
  if (activeScope && isClinicVaultUnlocked(activeScope) && ownerUid) {
    return idbEnqueueOutbox(
      { ...item, ownerUid, idempotencyKey: item.idempotencyKey || crypto.randomUUID() },
      ownerUid,
      activeScope
    );
  }
  return idbEnqueueOutbox({...item, ownerUid,
    id: JSON.stringify([ownerUid, item.id]),
    idempotencyKey: item.idempotencyKey || crypto.randomUUID()});
}

async function requireQueued(uid: string | undefined, item: OutboxMutation) {
  if (!await enqueueOwned(uid, item)) throw new Error('STORAGE_FAILED');
}

const LIVE_WINDOW_LIMIT = 300;
const FIRESTORE_BACKUP_CHAR_LIMIT = 680000;

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  existing.forEach((item) => map.set(item.id, item));
  incoming.forEach((item) => map.set(item.id, item));
  return Array.from(map.values());
}

function computeFastChecksum(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}-${input.length}`;
}

function trimBackupsPreservingManual(list: ClinicBackup[], maxTotal = 25): ClinicBackup[] {
  if (list.length <= maxTotal) return list;
  const kept: ClinicBackup[] = [];
  const manualPool: ClinicBackup[] = [];
  const autoPool: ClinicBackup[] = [];
  for (const item of list) {
    if (item.id.startsWith('bkp-local-auto-')) {
      autoPool.push(item);
    } else {
      manualPool.push(item);
    }
  }
  const keepManual = manualPool.slice(0, Math.min(12, maxTotal));
  const keepAuto = autoPool.slice(0, Math.max(0, maxTotal - keepManual.length));
  const keepSet = new Set<string>([...keepManual.map((b) => b.id), ...keepAuto.map((b) => b.id)]);
  for (const item of list) {
    if (keepSet.has(item.id)) kept.push(item);
  }
  return kept.slice(0, maxTotal);
}

export interface PatientDebtSummary {
  patient?: Patient;
  totalCost: number;
  totalPaid: number;
  creditBalance: number;
  treatmentDebt: number;
  financialDebt: number;
  guaranteeCheckTotal: number;
  overdueFinancialDebt: number;
  totalDebt: number;
  plannedEstimateTotal: number;
  insuranceShareTotal: number;
  insurancePendingTotal: number;
  unpaidTreatments: Treatment[];
  pendingFinancials: FinancialItem[];
}

interface ClinicContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  authDeniedMessage: string | null;
  clearAuthDenied: () => void;
  cloudSynced: boolean;
  hasPendingCloudWrites: boolean;
  pendingSyncCount: number;
  syncNow: () => Promise<void>;
  activeStaff: StaffMember;
  setLocalStaffId: (staffId: string) => void;
  hasPermission: (perm: StaffPermission) => boolean;
  isAdminUser: boolean;
  isDoctorLockedAccount: boolean;
  defaultDoctorIdForStaff: string;
  defaultDoctorNameForStaff: string;
  hasDeletePassword: boolean;
  isDeleteUnlocked: boolean;
  strictAdminOnlyEdit: boolean;
  securityAlertMessage: string | null;
  clearSecurityAlert: () => void;
  archivedPatients: Patient[];
  setAdminDeletePassword: (
    newPassword: string,
    currentPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  unlockDeleteWithPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lockDeleteNow: () => Promise<void>;
  setStrictAdminOnlyEdit: (enabled: boolean) => Promise<void>;
  refreshArchivedPatients: () => Promise<void>;
  restoreArchivedPatient: (id: string) => Promise<void>;
  canEditLockedPrices: boolean;
  canManageStaffAndBackup: boolean;
  driveConnected: boolean;
  driveFiles: GoogleDriveBackupFile[];
  driveBusy: boolean;
  autoBackupStatus: AutoBackupStatus;
  refreshAutoBackupStatus: () => Promise<void>;
  clinicName: string;
  services: ServiceCatalogItem[];
  labs: LabCatalogItem[];
  reminderPrefs: ReminderPrefs;
  staff: StaffMember[];
  patients: Patient[];
  totalCloudPatients: number | null;
  totalCloudReminders: number | null;
  totalOpenFinancials: number | null;
  pendingOutboxCount: number;
  blockedOutboxCount: number;
  syncConflicts: SyncConflictItem[];
  resolveSyncConflict: (conflictId: string, strategy: 'keep_local' | 'keep_server') => Promise<void>;
  canAccessModule: (mod: ModuleId) => boolean;
  loadingMorePatients: boolean;
  treatmentsHasMore: boolean;
  loadingMoreTreatments: boolean;
  financialsHasMore: boolean;
  loadingMoreFinancials: boolean;
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  messages: ClinicMessage[];
  backups: ClinicBackup[];
  notifications: ClinicNotification[];
  customReminders: CustomReminder[];
  upsertCustomReminder: (r: Omit<CustomReminder, 'id'> & { id?: string }) => Promise<CustomReminder>;
  deleteCustomReminder: (id: string) => Promise<void>;
  toggleCustomReminderDone: (id: string) => Promise<void>;
  hiddenRemindersCount: number;
  dismissReminder: (notificationId: string) => Promise<void>;
  snoozeReminder: (notificationId: string, daysOrDateKey?: number | string) => Promise<void>;
  restoreDismissedReminders: () => Promise<void>;
  isFinanceMonthLocked: (dateKey?: string) => boolean;
  getPatientDebtInfo: (
    patientId?: string,
    patientName?: string,
    patientPhone?: string
  ) => PatientDebtSummary;
  signInGoogle: () => Promise<void>;
  signInStaffPassword: (
    identifier: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  setStaffMemberPassword: (
    staffId: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshDriveBackups: () => Promise<void>;
  backupToGoogleDrive: (label?: string, passphrase?: string) => Promise<ClinicBackup | null>;
  restoreFromGoogleDriveFile: (fileId: string, fileName: string, passphrase?: string) => Promise<void>;
  deleteFromGoogleDriveFile: (fileId: string) => Promise<void>;
  loadMorePatientsCloud: () => Promise<void>;
  searchPatientsCloud: (term: string) => Promise<Patient[]>;
  loadMoreTreatmentsCloud: () => Promise<void>;
  searchTreatmentsCloud: (term: string) => Promise<Treatment[]>;
  loadMoreFinancialsCloud: () => Promise<void>;
  searchFinancialsCloud: (term: string) => Promise<FinancialItem[]>;
  lookupCallerByPhone: (rawPhone: string) => Promise<{
    patients: Patient[];
    source: 'local' | 'server' | 'none';
    latencyMs: number;
    debtByPatientId: Record<string, { treatmentDebt: number; financialDebt: number; totalDebt: number }>;
    nextAppointmentByPatientId: Record<
      string,
      { dateKey: string; time: string; doctorName: string; reason: string }
    >;
  }>;
  hydratePatientDossier: (
    patientId: string
  ) => Promise<{ attachmentsCount?: number; consentsCount?: number } | null>;
  upsertPatient: (
    p: Omit<Patient, 'id' | 'createdByUid'> & { id?: string },
    options?: { skipConfirmation?: boolean; onSaved?: (outcome: 'ok' | 'offline_queued') => void }
  ) => Promise<Patient>;
  deletePatient: (id: string) => Promise<void>;
  upsertAppointment: (
    a: Omit<Appointment, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean; onSaved?: (outcome: 'ok' | 'offline_queued') => void }
  ) => Promise<Appointment>;
  deleteAppointment: (id: string) => Promise<void>;
  upsertTreatment: (
    t: Omit<Treatment, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
  ) => Promise<Treatment>;
  deleteTreatment: (id: string) => Promise<void>;
  upsertLabOrder: (
    o: Omit<LabOrder, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
  ) => Promise<LabOrder>;
  deleteLabOrder: (id: string) => Promise<void>;
  upsertImplant: (
    i: Omit<ImplantCase, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
  ) => Promise<ImplantCase>;
  deleteImplant: (id: string) => Promise<void>;
  upsertFinancial: (
    f: Omit<FinancialItem, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean; collect?: FinancialItem }
  ) => Promise<FinancialItem>;
  deleteFinancial: (id: string) => Promise<void>;
  upsertInventory: (
    i: Omit<InventoryItem, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
  ) => Promise<InventoryItem>;
  deleteInventory: (id: string) => Promise<void>;
  updateInventoryOps: (opsPatch: {
    inventoryMovements?: InventoryMovement[];
    purchaseOrders?: InventoryPurchaseOrder[];
    clinicUnits?: string[];
  }) => Promise<void>;
  updateExtendedOps: (opsPatch: {
    staffAttendance?: StaffAttendanceLog[];
    stocktakes?: InventoryStocktakeSession[];
    campaigns?: ClinicCampaignRecord[];
    intradayBlocks?: DoctorIntradayBlock[];
    publicBooking?: ClinicBookingSettings;
    radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
  }) => Promise<void>;
  confirmAppointmentRadiography: (params: {
    appointment: Appointment;
    kind: ImplantRadiographyKind;
    note?: string;
  }) => Promise<void>;
  postponeAppointmentRadiography: (params: {
    appointment: Appointment;
    kind: ImplantRadiographyKind;
    nextFollowupDateKey: string;
    nextFollowupTime: string;
    note?: string;
  }) => Promise<void>;
  applyPhysicalStocktake: (params: {
    unitName?: string;
    lines: StocktakeCountLine[];
    notes?: string;
  }) => Promise<InventoryStocktakeSession>;
  saveStaffAttendanceLog: (log: Omit<StaffAttendanceLog, 'id'> & { id?: string }) => Promise<StaffAttendanceLog>;
  addCampaignRecord: (campaign: Omit<ClinicCampaignRecord, 'id'> & { id?: string }) => Promise<ClinicCampaignRecord>;
  addIntradayBlock: (block: Omit<DoctorIntradayBlock, 'id'> & { id?: string }) => Promise<DoctorIntradayBlock>;
  deleteIntradayBlock: (blockId: string) => Promise<void>;
  updatePublicBookingSettings: (settings: ClinicBookingSettings) => Promise<void>;
  queueOfflineOutboxMutation: (item: OutboxMutation) => Promise<void>;
  recordInventoryMovement: (params: {
    itemId: string;
    type: InventoryMovementType;
    quantityPieces: number;
    unitName?: string;
    targetUnitName?: string;
    lotNumber?: string;
    expiryKey?: string;
    unitCost?: number;
    patientId?: string;
    patientName?: string;
    treatmentId?: string;
    supplierName?: string;
    invoiceNumber?: string;
    reason?: string;
  }) => Promise<{ updatedItem: InventoryItem; movement: InventoryMovement }>;
  savePurchaseOrder: (
    po: Omit<InventoryPurchaseOrder, 'id'> & { id?: string }
  ) => Promise<InventoryPurchaseOrder>;
  receivePurchaseOrder: (
    poId: string,
    opts?: {
      createExpense?: boolean;
      bankName?: string;
      lotOverrides?: Record<string, { lotNumber?: string; expiryKey?: string; unitCost?: number }>;
    }
  ) => Promise<{ po: InventoryPurchaseOrder; expense?: FinancialItem }>;
  consumeInventoryForTreatment: (params: {
    patientId?: string;
    patientName: string;
    treatmentId: string;
    consumables: Array<{
      inventoryItemId: string;
      itemName: string;
      quantityPieces: number;
      unitName?: string;
    }>;
  }) => Promise<void>;
  upsertMessage: (
    m: Omit<ClinicMessage, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
  ) => Promise<ClinicMessage>;
  deleteMessage: (id: string) => Promise<void>;
  upsertStaff: (s: Omit<StaffMember, 'id'> & { id?: string }) => Promise<StaffMember>;
  deleteStaff: (id: string) => Promise<void>;
  updateClinicCatalogs: (patch: {
    clinicName?: string;
    services?: ServiceCatalogItem[];
    labs?: LabCatalogItem[];
    reminderPrefs?: ReminderPrefs;
  }) => Promise<void>;
  createBackup: (label?: string) => Promise<ClinicBackup>;
  restoreFromBackupPayload: (payload: ClinicSnapshotPayload) => Promise<void>;
  exportClinicJson: () => string;
  demoRecordCount: number;
  purgeDemoSeedDataOnly: () => Promise<number>;
  requestTwoStepConfirmation: (opts: {
    kind: 'create' | 'update' | 'delete';
    moduleLabel: string;
    actionTitle: string;
    summaryText: string;
    fields: PreviewFieldItem[];
    requiresDeletePassword?: boolean;
    isPatientDelete?: boolean;
    deferNotice?: boolean;
  }) => Promise<boolean>;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

function findConflictVersion(boot: Awaited<ReturnType<typeof fetchSqlBootstrap>>, entityType: string, entityId: string) {
  const mapCollection: Record<string, unknown[] | undefined> = {
    patient: boot.patients,
    appointment: boot.appointments,
    treatment: boot.treatments,
    labOrder: boot.labOrders,
    implant: boot.implants,
    financial: boot.financials,
    inventory: boot.inventory,
    message: boot.messages,
    reminder: boot.customReminders,
    staff: boot.staff,
  };
  const list = mapCollection[entityType] as Array<Record<string, unknown>> | undefined;
  return list?.find((r) => String(r.id || '') === entityId);
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${secureRandomToken(8)}`;
}

function loadLegacyLocalSnapshot(): ClinicSnapshotPayload {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ClinicSnapshotPayload;
    }
  } catch {
    // ignore corrupted legacy local storage
  }
  return buildDefaultClinicSnapshot();
}

function loadLegacyLocalBackups(): ClinicBackup[] {
  try {
    const raw = localStorage.getItem(LEGACY_BACKUP_KEY);
    if (raw) return JSON.parse(raw) as ClinicBackup[];
  } catch {
    // ignore
  }
  return [];
}

function mapPatientDoc(id: string, d: Record<string, unknown>): Patient {
  return unpackPatientItem({
    id,
    fileNumber: String(d.fileNumber ?? ''),
    fullName: String(d.fullName ?? ''),
    phone: String(d.phone ?? ''),
    secondaryPhone: d.secondaryPhone ? String(d.secondaryPhone) : undefined,
    nationalId: String(d.nationalId ?? ''),
    birthYear: String(d.birthYear ?? ''),
    bloodGroup: d.bloodGroup ? String(d.bloodGroup) : undefined,
    insurance: d.insurance ? String(d.insurance) : undefined,
    medicalAlerts: String(d.medicalAlerts ?? ''),
    medications: d.medications ? String(d.medications) : undefined,
    address: d.address ? String(d.address) : undefined,
    toothStatuses:
      d.toothStatuses && typeof d.toothStatuses === 'object'
        ? (d.toothStatuses as Record<string, string>)
        : undefined,
    toothSurfaceMap:
      d.toothSurfaceMap && typeof d.toothSurfaceMap === 'object'
        ? (d.toothSurfaceMap as Patient['toothSurfaceMap'])
        : undefined,
    endoRecords:
      d.endoRecords && typeof d.endoRecords === 'object'
        ? (d.endoRecords as Patient['endoRecords'])
        : undefined,
    notes: String(d.notes ?? ''),
    createdByUid: String(d.createdByUid ?? ''),
  });
}

export const ClinicProvider: React.FC<{
  children: React.ReactNode;
  actorUid?: string;
  cacheScope?: string;
  authorizedStaff?: StaffMember;
}> = ({ children, actorUid: _actorUidProp, cacheScope: cacheScopeProp, authorizedStaff: _authorizedStaffProp }) => {
  const initial = useMemo(() => {
    if (cacheScopeProp || _actorUidProp !== undefined) {
      const base = buildDefaultClinicSnapshot();
      return {
        ...base,
        patients: [],
        appointments: [],
        treatments: [],
        labOrders: [],
        implants: [],
        financials: [],
        inventory: [],
        messages: [],
        customReminders: [],
      };
    }
    return loadLegacyLocalSnapshot();
  }, [cacheScopeProp, _actorUidProp]);
  const inFlightPatientWritesRef = useRef<Map<string, number>>(new Map());
  const [clinicName, setClinicName] = useState(initial.clinicName);
  const [services, setServices] = useState<ServiceCatalogItem[]>(initial.services);
  const [labs, setLabs] = useState<LabCatalogItem[]>(initial.labs);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPrefs>(initial.reminderPrefs);
  const [staff, setStaff] = useState<StaffMember[]>(initial.staff);
  const [patients, setPatients] = useState<Patient[]>(initial.patients);
  const [appointments, setAppointments] = useState<Appointment[]>(initial.appointments);
  const [treatments, setTreatments] = useState<Treatment[]>(initial.treatments);
  const [labOrders, setLabOrders] = useState<LabOrder[]>(initial.labOrders);
  const [implants, setImplants] = useState<ImplantCase[]>(initial.implants);
  const [financials, setFinancials] = useState<FinancialItem[]>(initial.financials);
  const [inventory, setInventory] = useState<InventoryItem[]>(initial.inventory);
  const [messages, setMessages] = useState<ClinicMessage[]>(initial.messages);
  const [customReminders, setCustomReminders] = useState<CustomReminder[]>(
    () => initial.customReminders ?? initial.reminderPrefs?.customReminders ?? []
  );
  const [backups, setBackups] = useState<ClinicBackup[]>(() => _actorUidProp === undefined ? loadLegacyLocalBackups() : []);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authDeniedMessage, setAuthDeniedMessage] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [hasPendingCloudWrites, setHasPendingCloudWrites] = useState(false);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [blockedOutboxCount, setBlockedOutboxCount] = useState(0);
  const [syncConflicts, setSyncConflicts] = useState<SyncConflictItem[]>([]);
  const [localStaffId, setLocalStaffId] = useState<string>('st-admin');
  const [sqlActiveStaff, setSqlActiveStaff] = useState<StaffMember | null>(null);
  const [totalCloudPatients, setTotalCloudPatients] = useState<number | null>(null);
  const [totalCloudReminders, setTotalCloudReminders] = useState<number | null>(null);
  const [totalOpenFinancials, setTotalOpenFinancials] = useState<number | null>(null);
  const [loadingMorePatients, setLoadingMorePatients] = useState(false);
  const [loadingMoreTreatments, setLoadingMoreTreatments] = useState(false);
  const [treatmentsHasMore, setTreatmentsHasMore] = useState(true);
  const [loadingMoreFinancials, setLoadingMoreFinancials] = useState(false);
  const [financialsHasMore, setFinancialsHasMore] = useState(true);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveFiles, setDriveFiles] = useState<GoogleDriveBackupFile[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus>({
    enabled: initial.reminderPrefs?.autoBackupOnChange !== false,
    local: { ok: true, lastAtIso: null, count: 0 },
    cloud: { ok: false, lastAtIso: null, totalBackups: 0, autoSaveCount: 0 },
    drive: { connected: false, syncing: false, pending: false, lastAtIso: null },
  });
  const lastLocalAutoHashRef = useRef<string>('');
  const lastDriveAutoHashRef = useRef<string>('');
  const autoBackupSeededRef = useRef<boolean>(false);
  const driveAutoInFlightRef = useRef<boolean>(false);
  const driveAutoPendingRef = useRef<boolean>(false);
  const lastPatientDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const sqlPatientsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const sqlTreatmentsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const sqlFinancialsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const dossierSession = useMemo(
    () => ({
      active: false,
      requests: new Map<string, symbol>(),
      cache: new Map<
        string,
        {
          at: number;
          epoch: string | null;
          counts: { attachmentsCount?: number; consentsCount?: number };
        }
      >(),
    }),
    [firebaseUser]
  );
  useLayoutEffect(() => {
    dossierSession.active = true;
    return () => {
      dossierSession.active = false;
      dossierSession.requests.clear();
      dossierSession.cache.clear();
    };
  }, [dossierSession]);
  const lastSqlRevisionRef = useRef<string>('');
  const lastSqlSyncTimeRef = useRef<string>('');
  const idbHydratedRef = useRef(false);
  const cloudSyncedRef = useRef(false);
  const reminderPrefsRef = useRef<ReminderPrefs>(initial.reminderPrefs);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const [pendingPreview, setPendingPreview] = useState<PendingMutationPreview | null>(null);
  const [committedNotice, setCommittedNotice] = useState<CommittedMutationNotice | null>(null);
  const [isDeleteUnlocked, setIsDeleteUnlocked] = useState(false);
  const [securityAlertMessage, setSecurityAlertMessage] = useState<string | null>(null);
  const [archivedPatients, setArchivedPatients] = useState<Patient[]>([]);
  const lastConfirmedTsRef = useRef<number>(0);
  const noticeTimerRef = useRef<number | null>(null);
  const secAlertTimerRef = useRef<number | null>(null);
  const createBackupRef = useRef<((label?: string) => Promise<ClinicBackup>) | null>(null);
  const pollSyncRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    try {
      localStorage.removeItem('minadental_archived_patients_v1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const showSecurityAlert = useCallback((message: string) => {
    if (secAlertTimerRef.current) {
      window.clearTimeout(secAlertTimerRef.current);
    }
    setSecurityAlertMessage(message);
    secAlertTimerRef.current = window.setTimeout(() => {
      setSecurityAlertMessage(null);
    }, 5200);
  }, []);

  const clearSecurityAlert = useCallback(() => {
    setSecurityAlertMessage(null);
  }, []);

  const isFinanceMonthLocked = useCallback(
    (dateKey?: string): boolean => {
      if (!dateKey || dateKey.length < 7) return false;
      const monthKey = dateKey.slice(0, 7);
      return (reminderPrefs.lockedFinanceMonths ?? []).includes(monthKey);
    },
    [reminderPrefs.lockedFinanceMonths]
  );

  const showCommittedNotice = useCallback(
    (actionTitle: string, summaryText: string, kind: 'create' | 'update' | 'delete') => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
      setCommittedNotice({
        id: genId('ok'),
        actionTitle,
        summaryText,
        kind,
      });
      noticeTimerRef.current = window.setTimeout(() => {
        setCommittedNotice(null);
      }, 3800);
    },
    []
  );

  useEffect(() => {
    reminderPrefsRef.current = reminderPrefs;
  }, [reminderPrefs]);

  const activeStaff: StaffMember = useMemo(() => {
    if (sqlActiveStaff) return sqlActiveStaff;
    if (firebaseUser?.email) {
      const email = firebaseUser.email.toLowerCase();
      const matched = staff.find((s) => s.email.toLowerCase() === email);
      if (matched) return matched;
      if (email === OWNER_EMAIL) return DEFAULT_STAFF[0];
    }
    return staff.find((s) => s.id === localStaffId) ?? staff[0] ?? DEFAULT_STAFF[0];
  }, [sqlActiveStaff, firebaseUser, staff, localStaffId]);

  const isAdminUser = useMemo(
    () => activeStaff.role === 'admin' || activeStaff.email.toLowerCase() === OWNER_EMAIL,
    [activeStaff]
  );

  // True when a non-admin Doctor signs in with their own Gmail: their name is auto-selected & locked by default
  const isDoctorLockedAccount = useMemo(
    () => !isAdminUser && activeStaff.role === 'doctor',
    [isAdminUser, activeStaff.role]
  );

  const defaultDoctorStaff = useMemo(() => {
    if (activeStaff.role === 'doctor' || activeStaff.role === 'admin') {
      return activeStaff;
    }
    return (
      staff.find((s) => s.active && (s.role === 'admin' || s.role === 'doctor')) ??
      staff[0] ??
      DEFAULT_STAFF[0]
    );
  }, [activeStaff, staff]);

  const defaultDoctorIdForStaff = defaultDoctorStaff.id;
  const defaultDoctorNameForStaff = defaultDoctorStaff.name;

  const strictAdminOnlyEdit = useMemo(
    () => reminderPrefs.securityLock?.strictAdminOnlyEdit ?? true,
    [reminderPrefs.securityLock?.strictAdminOnlyEdit]
  );

  const hasDeletePassword = useMemo(
    () =>
      Boolean(
        reminderPrefs.securityLock?.hasDeletePassword ||
          (reminderPrefs.securityLock?.deletePasswordHash &&
            reminderPrefs.securityLock?.deletePasswordSalt)
      ),
    [reminderPrefs.securityLock]
  );

  const broadcastDeleteLocked = useCallback(() => {
    const ts = Date.now();
    try {
      syncChannelRef.current?.postMessage({ type: 'delete_locked', ts });
    } catch {
      // ignore closed channel
    }
    try {
      // Non-secret epoch timestamp only — never stores any token or credential
      localStorage.setItem('minadental_delete_lock_epoch', String(ts));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleSwitchLocalStaffId = useCallback(
    (nextId: string) => {
      clearMemoryDeleteUnlockToken();
      setIsDeleteUnlocked(false);
      broadcastDeleteLocked();
      setLocalStaffId(nextId);
    },
    [broadcastDeleteLocked]
  );

  const lockDeleteNow = useCallback(async () => {
    clearMemoryDeleteUnlockToken();
    setIsDeleteUnlocked(false);
    broadcastDeleteLocked();
    if (firebaseUser?.emailVerified) {
      await lockSqlDelete().catch((err) => {
        console.warn('[security] server delete-lock call failed:', err instanceof Error ? err.message : String(err));
      });
    }
  }, [firebaseUser, broadcastDeleteLocked]);

  useEffect(() => {
    if (!isDeleteUnlocked) return;
    const timer = window.setInterval(() => {
      if (firebaseUser?.emailVerified && !getMemoryDeleteUnlockToken()) {
        setIsDeleteUnlocked(false);
        broadcastDeleteLocked();
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isDeleteUnlocked, firebaseUser, broadcastDeleteLocked]);

  const setAdminDeletePassword = useCallback(
    async (newPassword: string, currentPassword?: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminUser) {
        return { ok: false, error: 'تعریف رمز قفل حذف فقط توسط مدیر کلینیک مجاز است.' };
      }
      const cleanNew = newPassword.trim();
      if (cleanNew.length < 4) {
        return { ok: false, error: 'رمز قفل حذف باید حداقل ۴ کاراکتر باشد.' };
      }
      const localSec = reminderPrefs.securityLock;
      if (
        (!firebaseUser?.emailVerified || typeof navigator !== 'undefined' && !navigator.onLine) &&
        localSec?.deletePasswordHash &&
        localSec?.deletePasswordSalt
      ) {
        const curOk = await verifyDeletePasscodeClient(
          (currentPassword || '').trim(),
          localSec.deletePasswordSalt,
          localSec.deletePasswordHash
        );
        if (!curOk) {
          return { ok: false, error: 'رمز فعلی قفل حذف اشتباه است.' };
        }
      }

      if (firebaseUser?.emailVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          await setSqlDeletePassword(cleanNew, currentPassword);
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'خطا در ثبت رمز قفل حذف در سرور',
          };
        }
      }

      const saltHex = generateSaltHex();
      const hashHex = await hashDeletePasscodeClient(cleanNew, saltHex);
      const nowIso = new Date().toISOString();
      const nextPrefs: ReminderPrefs = {
        ...reminderPrefs,
        securityLock: {
          ...reminderPrefs.securityLock,
          deletePasswordHash: hashHex,
          deletePasswordSalt: saltHex,
          hasDeletePassword: true,
          passwordUpdatedAtIso: nowIso,
          strictAdminOnlyEdit: reminderPrefs.securityLock?.strictAdminOnlyEdit ?? true,
          lockPatientFileDelete: true,
          autoBackupBeforeDelete: true,
        },
      };
      setReminderPrefs(nextPrefs);
      clearMemoryDeleteUnlockToken();
      setIsDeleteUnlocked(false);
      broadcastDeleteLocked();
      return { ok: true };
    },
    [isAdminUser, reminderPrefs, firebaseUser, broadcastDeleteLocked]
  );

  const unlockDeleteWithPassword = useCallback(
    async (password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminUser) {
        return { ok: false, error: 'فقط مدیر کلینیک مجاز به باز کردن قفل حذف است.' };
      }
      const cleanPass = password.trim();
      if (!cleanPass) {
        return { ok: false, error: 'لطفاً رمز قفل حذف مدیر را وارد کنید.' };
      }

      if (firebaseUser?.emailVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const res = await unlockSqlDelete(cleanPass);
          if (!res?.ok || !res?.unlockToken) {
            return { ok: false, error: 'پاسخ نامعتبر از سرور قفل حذف دریافت شد.' };
          }
          setMemoryDeleteUnlockToken(res.unlockToken, res.expiresAtMs);
          setIsDeleteUnlocked(true);
          return { ok: true };
        } catch (err) {
          if (err instanceof SqlForbiddenError || err instanceof SqlDeleteLockedError) {
            clearMemoryDeleteUnlockToken();
            setIsDeleteUnlocked(false);
            broadcastDeleteLocked();
            return { ok: false, error: err.message };
          }
          clearMemoryDeleteUnlockToken();
          setIsDeleteUnlocked(false);
          return {
            ok: false,
            error:
              'تأیید قفل حذف از سرور انجام نشد. تا برقراری ارتباط پایدار با سرور، حذف غیرفعال می‌ماند.',
          };
        }
      }

      const localSec = reminderPrefs.securityLock;
      if (!localSec?.deletePasswordHash || !localSec?.deletePasswordSalt) {
        return { ok: false, error: 'هنوز رمزی برای قفل حذف تعریف نشده است.' };
      }
      const ok = await verifyDeletePasscodeClient(
        cleanPass,
        localSec.deletePasswordSalt,
        localSec.deletePasswordHash
      );
      if (!ok) {
        return { ok: false, error: 'رمز قفل حذف مدیر نادرست است.' };
      }
      setIsDeleteUnlocked(true);
      return { ok: true };
    },
    [isAdminUser, firebaseUser, reminderPrefs.securityLock, broadcastDeleteLocked]
  );

  const requestTwoStepConfirmation = useCallback(
    (opts: {
      kind: 'create' | 'update' | 'delete';
      moduleLabel: string;
      actionTitle: string;
      summaryText: string;
      fields: PreviewFieldItem[];
      requiresDeletePassword?: boolean;
      isPatientDelete?: boolean;
      deferNotice?: boolean;
    }): Promise<boolean> => {
      // Deletions can NEVER bypass confirmation; only chained create/update sub-actions within 850ms may proceed
      if (opts.kind !== 'delete' && Date.now() - lastConfirmedTsRef.current < 850) {
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve, reject) => {
        setPendingPreview({
          id: genId('prv'),
          kind: opts.kind,
          moduleLabel: opts.moduleLabel,
          actionTitle: opts.actionTitle,
          summaryText: opts.summaryText,
          fields: opts.fields,
          isAdminUser,
          requiresDeletePassword: opts.kind === 'delete' ? (opts.requiresDeletePassword ?? true) : false,
          isPatientDelete: opts.isPatientDelete,
          hasDeletePassword,
          isDeleteUnlocked,
          onVerifyDeletePassword: unlockDeleteWithPassword,
          onSetupDeletePassword: async (pw) => setAdminDeletePassword(pw),
          onConfirmFinal: () => {
            lastConfirmedTsRef.current = Date.now();
            setPendingPreview(null);
            if (!opts.deferNotice) {
              showCommittedNotice(opts.actionTitle, opts.summaryText, opts.kind);
            }
            resolve(true);
          },
          onCancel: () => {
            setPendingPreview(null);
            reject(new Error('CANCELLED'));
          },
        });
      });
    },
    [
      showCommittedNotice,
      isAdminUser,
      hasDeletePassword,
      isDeleteUnlocked,
      unlockDeleteWithPassword,
      setAdminDeletePassword,
    ]
  );

  useEffect(() => {
    cloudSyncedRef.current = cloudSynced;
  }, [cloudSynced]);

  const refreshOutboxCount = useCallback(async () => {
    const queued = await idbReadOutbox();
    const summary = summarizeOutboxItems(queued);
    setPendingOutboxCount(summary.pending);
    setBlockedOutboxCount(summary.blocked);
    return summary.pending;
  }, []);

  const emitWriteNotice = useCallback(
    (
      outcome: 'ok' | 'offline_queued' | 'conflict' | 'forbidden' | 'storage_failed',
      actionTitle: string,
      summaryText: string,
      kind: 'create' | 'update' | 'delete'
    ) => {
      if (outcome === 'ok') {
        showCommittedNotice(actionTitle, summaryText, kind);
      } else if (outcome === 'offline_queued') {
        showCommittedNotice(
          `${actionTitle} (در صف آفلاین)`,
          'با اتصال مجدد اینترنت به سرور ارسال می‌شود.',
          kind
        );
      }
    },
    [showCommittedNotice]
  );

  const appendFinanceAuditLog = useCallback(
    (entry: Omit<FinanceAuditEntry, 'id' | 'dateKey' | 'time'>) => {
      const auditEntry: FinanceAuditEntry = {
        ...entry,
        id: genId('aud'),
        dateKey: getTodayJalaliKey(),
        time: formatPersianTimeHHMM(new Date()),
      };
      const basePrefs = reminderPrefsRef.current;
      const nextPrefs: ReminderPrefs = {
        ...basePrefs,
        financeAuditLogs: [auditEntry, ...(basePrefs.financeAuditLogs ?? [])].slice(0, 250),
      };
      reminderPrefsRef.current = nextPrefs;
      setReminderPrefs((prev) => ({
        ...prev,
        financeAuditLogs: [auditEntry, ...(prev.financeAuditLogs ?? [])].slice(0, 250),
      }));
      const { customReminders: _drop, ...cleanPrefs } = nextPrefs;
      const enqueueAudit = () => {
        void enqueueOwned(firebaseUser?.uid, {
          id: `catalogs:audit:${auditEntry.id}`,
          method: 'CATALOGS',
          payload: { reminderPrefs: cleanPrefs },
          createdAt: Date.now(),
        }).then(() => {
          void refreshOutboxCount();
        });
      };
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueAudit();
        return;
      }
      void updateSqlCatalogs({ reminderPrefs: cleanPrefs }).catch((err) => {
        console.warn(
          '[audit] finance audit persist failed; queued for retry:',
          err instanceof Error ? err.message : String(err)
        );
        enqueueAudit();
      });
    },
    [refreshOutboxCount, firebaseUser]
  );

  // Hydrate from high-capacity async IndexedDB once on mount + listen for instant cross-tab local sync
  useEffect(() => {
    let mounted = true;
    void (async () => {
      if (_actorUidProp === '') return;
      void requestPersistentLocalStorage();
      const [idbSnap, idbBkps, idbQueue, idbConf] = await Promise.all([
        idbReadSnapshot(_actorUidProp),
        idbReadBackups(_actorUidProp),
        idbReadOutbox(),
        idbReadConflicts(),
      ]);
      if (!mounted) return;
      if (idbQueue.length > 0) {
        const outboxSummary = summarizeOutboxItems(idbQueue);
        setPendingOutboxCount(outboxSummary.pending);
        setBlockedOutboxCount(outboxSummary.blocked);
      }
      if (idbConf.length > 0) setSyncConflicts(idbConf);
      if (idbSnap && !cloudSyncedRef.current) {
        setClinicName(idbSnap.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال');
        if (idbSnap.services?.length) setServices(idbSnap.services);
        if (idbSnap.labs?.length) setLabs(idbSnap.labs);
        if (idbSnap.reminderPrefs) setReminderPrefs(idbSnap.reminderPrefs);
        if (idbSnap.customReminders || idbSnap.reminderPrefs?.customReminders) {
          setCustomReminders(idbSnap.customReminders ?? idbSnap.reminderPrefs?.customReminders ?? []);
        }
        if (idbSnap.staff?.length) setStaff(idbSnap.staff);
        if (idbSnap.patients) setPatients(idbSnap.patients);
        if (idbSnap.appointments) setAppointments(idbSnap.appointments);
        if (idbSnap.treatments) setTreatments(idbSnap.treatments);
        if (idbSnap.labOrders) setLabOrders(idbSnap.labOrders);
        if (idbSnap.implants) setImplants(idbSnap.implants);
        if (idbSnap.financials) setFinancials(idbSnap.financials);
        if (idbSnap.inventory) setInventory(idbSnap.inventory);
        if (idbSnap.messages) setMessages(idbSnap.messages);
      }
      if (idbBkps?.length) {
        setBackups(idbBkps);
      }
      idbHydratedRef.current = true;
    })();

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('minadental_local_sync_v1');
      syncChannelRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'delete_locked') {
          clearMemoryDeleteUnlockToken();
          if (mounted) setIsDeleteUnlocked(false);
          return;
        }
        if (ev.data?.type === 'outbox_flushed') {
          void idbReadOutbox().then((q) => {
            if (mounted) {
              const outboxSummary = summarizeOutboxItems(q);
              setPendingOutboxCount(outboxSummary.pending);
              setBlockedOutboxCount(outboxSummary.blocked);
            }
          });
          if (pollSyncRef.current) void pollSyncRef.current();
          return;
        }
        if (ev.data?.type === 'idb_updated' && !cloudSyncedRef.current) {
          void idbReadSnapshot(_actorUidProp).then((snap) => {
            if (!mounted || !snap || cloudSyncedRef.current) return;
            setPatients(snap.patients || []);
            setAppointments(snap.appointments || []);
            setTreatments(snap.treatments || []);
            setLabOrders(snap.labOrders || []);
            setImplants(snap.implants || []);
            setFinancials(snap.financials || []);
            setInventory(snap.inventory || []);
            setMessages(snap.messages || []);
            if (snap.customReminders) setCustomReminders(snap.customReminders);
          });
        }
      };
    }

    const onStorageSync = (ev: StorageEvent) => {
      if (ev.key === 'minadental_delete_lock_epoch') {
        clearMemoryDeleteUnlockToken();
        if (mounted) setIsDeleteUnlocked(false);
      }
    };
    window.addEventListener('storage', onStorageSync);

    return () => {
      mounted = false;
      window.removeEventListener('storage', onStorageSync);
      syncChannelRef.current?.close();
      syncChannelRef.current = null;
    };
  }, []);

  const getStaffEmails = useCallback(
    (staffList: StaffMember[] = staff): string[] => {
      const set = new Set<string>([OWNER_EMAIL]);
      staffList.forEach((s) => {
        if (s.active && s.email.trim()) set.add(s.email.trim().toLowerCase());
      });
      return Array.from(set).slice(0, 20);
    },
    [staff]
  );

  const latestSnapshotRef = useRef<ClinicSnapshotPayload | null>(null);

  // Keep custom implant brand catalog & adjunct price overrides synchronized globally
  useEffect(() => {
    setCustomImplantBrandsCache(reminderPrefs.customImplantBrands ?? []);
  }, [reminderPrefs.customImplantBrands]);

  useEffect(() => {
    if (reminderPrefs.implantAdjunctPriceOverrides) {
      setImplantAdjunctOverridesCache(reminderPrefs.implantAdjunctPriceOverrides);
    }
  }, [reminderPrefs.implantAdjunctPriceOverrides]);

  // Flush latest clinic snapshot immediately when mobile browser backgrounds or closes
  useEffect(() => {
    const flushNow = () => {
      if (!idbHydratedRef.current || !latestSnapshotRef.current) return;
      void idbWriteSnapshot(latestSnapshotRef.current, _actorUidProp);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Debounced async IndexedDB persistence (never blocks main thread, no 5MB localStorage limit)
  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const { customReminders: _omitLegacy, ...cleanPrefs } = reminderPrefs;
    const payload: ClinicSnapshotPayload = {
      clinicName,
      services,
      labs,
      reminderPrefs: cleanPrefs,
      staff,
      patients,
      appointments,
      treatments,
      labOrders,
      implants,
      financials,
      inventory,
      messages,
      customReminders,
    };
    latestSnapshotRef.current = payload;
    const timer = window.setTimeout(() => {
      void idbWriteSnapshot(payload, _actorUidProp).then((stored) => {
        if (!stored) {
          showSecurityAlert('ذخیرهٔ نسخهٔ محلی تأیید نشد. فضای دستگاه و وضعیت صف را بررسی کنید.');
          return;
        }
        syncChannelRef.current?.postMessage({ type: 'idb_updated' });
        // Remove legacy plaintext localStorage snapshot once persisted in IndexedDB
        try {
          if (_actorUidProp === undefined) localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore storage errors gracefully
        }
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    clinicName,
    services,
    labs,
    reminderPrefs,
    staff,
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    messages,
    customReminders,
  ]);

  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void idbWriteBackups(trimBackupsPreservingManual(backups, 25), _actorUidProp).then(ok => {
        if (!ok) showSecurityAlert('ذخیرهٔ فهرست پشتیبان روی دستگاه تأیید نشد.');
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [backups]);

  useEffect(() => {
    void testConnection();
    let latestFbUser: User | null = null;
    let latestStaffSessionUser: ReturnType<typeof Object> | null = null;

    const applyUnifiedUser = (
      fbUser: User | null,
      staffSession: { uid: string; email: string; displayName: string } | null
    ) => {
      const effectiveUser: User | null =
        fbUser ||
        (staffSession
          ? ({
              uid: staffSession.uid,
              email: staffSession.email,
              displayName: staffSession.displayName,
              emailVerified: true,
            } as User)
          : null);
      if (_actorUidProp !== undefined && effectiveUser?.emailVerified && effectiveUser.uid !== _actorUidProp) return;
      setFirebaseUser((prev) => {
        if (!prev && !effectiveUser) return prev;
        if (
          prev &&
          effectiveUser &&
          prev.uid === effectiveUser.uid &&
          prev.email === effectiveUser.email &&
          prev.displayName === effectiveUser.displayName &&
          prev.emailVerified === effectiveUser.emailVerified
        ) {
          return prev;
        }
        return effectiveUser;
      });
      setAuthReady(true);
      setDriveConnected(Boolean(fbUser && getDriveAccessToken()));
      if (!effectiveUser) {
        clearMemoryDeleteUnlockToken();
        setIsDeleteUnlocked(false);
        setCloudSynced(false);
        setSqlActiveStaff(null);
        setTotalCloudPatients(null);
        setTotalCloudReminders(null);
        setTotalOpenFinancials(null);
        setHasPendingCloudWrites(false);
        setDriveConnected(false);
        setDriveFiles([]);
      } else {
        setAuthDeniedMessage(null);
      }
    };

    const unsubFb = subscribeFirebaseAuthState((user) => {
      latestFbUser = user;
      applyUnifiedUser(
        latestFbUser,
        latestStaffSessionUser as { uid: string; email: string; displayName: string } | null
      );
    });
    const unsubStaff = subscribeStaffPasswordSession((staffSess) => {
      latestStaffSessionUser = staffSess;
      applyUnifiedUser(latestFbUser, staffSess);
    });
    void restoreStaffPasswordSession();

    let unsubSync: () => void = () => {};
    let syncCancelled = false;
    if (HAS_FIRESTORE_DB) {
      void loadFirestoreRuntime().then((rt) => {
        if (!rt || syncCancelled) return;
        unsubSync = rt.fs.onSnapshotsInSync(rt.db, () => {
          setHasPendingCloudWrites(false);
        });
      });
    }

    const onReconnect = () => {
      void testConnection();
      if (HAS_FIRESTORE_DB) {
        void loadFirestoreRuntime().then((rt) => {
          if (!rt) return;
          void rt.fs
            .waitForPendingWrites(rt.db)
            .then(() => setHasPendingCloudWrites(false))
            .catch(() => {});
        });
      }
    };
    window.addEventListener('online', onReconnect);

    return () => {
      syncCancelled = true;
      unsubFb();
      unsubStaff();
      unsubSync();
      window.removeEventListener('online', onReconnect);
    };
  }, []);

  // Seed clinic into Firestore on first admin sign-in if empty (only when Firestore DB is configured)
  const seedCloudIfEmpty = useCallback(async (user: User) => {
    if (!HAS_FIRESTORE_DB) return;
    const rt = await loadFirestoreRuntime();
    if (!rt) return;
    const { db: firestoreDb, fs } = rt;
    const clinicRef = fs.doc(firestoreDb, 'clinics', CLINIC_ID);
    try {
      const snap = await fs.getDoc(clinicRef);
      if (snap.exists()) return;
      if (user.email?.toLowerCase() !== OWNER_EMAIL) return;

      const snapshot = (await idbReadSnapshot(_actorUidProp)) ?? (_actorUidProp === undefined ? loadLegacyLocalSnapshot() : buildDefaultClinicSnapshot());
      const staffEmails = Array.from(
        new Set([
          OWNER_EMAIL,
          ...snapshot.staff.filter((s) => s.active).map((s) => s.email.toLowerCase()),
        ])
      ).slice(0, 20);

      const batch = fs.writeBatch(firestoreDb);
      batch.set(clinicRef, {
        clinicId: CLINIC_ID,
        clinicName: snapshot.clinicName,
        ownerEmail: OWNER_EMAIL,
        ownerName: 'دکتر مهدی امیری',
        staffEmails,
        servicesJson: JSON.stringify(snapshot.services),
        labsJson: JSON.stringify(snapshot.labs),
        reminderPrefsJson: JSON.stringify(snapshot.reminderPrefs),
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
      });

      snapshot.staff.forEach((s) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'staff', s.id), {
          clinicId: CLINIC_ID,
          staffEmails,
          name: s.name,
          email: s.email.toLowerCase(),
          phone: s.phone,
          role: s.role,
          shareModel: s.shareModel,
          sharePercent: s.sharePercent,
          fixedSurgeryFee: s.fixedSurgeryFee,
          permissions: s.permissions,
          active: s.active,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
        batch.set(fs.doc(firestoreDb, 'staffLookup', s.email.toLowerCase()), {
          clinicId: CLINIC_ID,
          email: s.email.toLowerCase(),
          role: s.role,
          active: s.active,
          updatedAt: fs.serverTimestamp(),
        });
      });

      snapshot.patients.forEach(({ id, ...p }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'patients', id), {
          ...p,
          clinicId: CLINIC_ID,
          staffEmails,
          createdByUid: user.uid,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.appointments.forEach(({ id, ...a }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'appointments', id), {
          ...a,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.treatments.forEach(({ id, ...t }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'treatments', id), {
          ...t,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.labOrders.forEach(({ id, ...l }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'labOrders', id), {
          ...l,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.implants.forEach(({ id, ...im }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'implants', id), {
          ...im,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.financials.forEach(({ id, ...f }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'financials', id), {
          ...f,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.inventory.forEach(({ id, ...inv }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'inventory', id), {
          ...inv,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });
      snapshot.messages.forEach(({ id, ...msg }) => {
        batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, 'messages', id), {
          ...msg,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `clinics/${CLINIC_ID}`);
    }
  }, []);

  // Attach windowed real-time Firestore listeners only when Firebase Auth is signed in and configured
  useEffect(() => {
    if (!HAS_FIRESTORE_DB || !getCurrentFirebaseAuthUser() || !authReady || !firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) {
      return;
    }

    const userEmail = firebaseUser.email.toLowerCase();
    let active = true;
    const unsubs: (() => void)[] = [];

    const setupListeners = async () => {
      const rt = await loadFirestoreRuntime();
      if (!rt || !active) return;
      const { db: firestoreDb, fs } = rt;
      await seedCloudIfEmpty(firebaseUser);
      if (!active) return;

      const clinicRef = fs.doc(firestoreDb, 'clinics', CLINIC_ID);
      unsubs.push(
        fs.onSnapshot(
          clinicRef,
          (snap) => {
            if (snap.exists()) {
              const d = snap.data();
              setClinicName(d.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال');
              try {
                if (d.servicesJson) setServices(JSON.parse(d.servicesJson));
                if (d.labsJson) setLabs(JSON.parse(d.labsJson));
                if (d.reminderPrefsJson) setReminderPrefs(JSON.parse(d.reminderPrefsJson));
              } catch {
                // ignore JSON parse error
              }
              setCloudSynced(true);
            }
          },
          (err) => {
            console.warn('Clinic doc listener:', err.message);
          }
        )
      );

      // Server-side O(1) exact counts (never downloads millions of docs)
      if (userEmail === OWNER_EMAIL) {
        void fs.getCountFromServer(fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'patients'))
          .then((agg) => {
            if (active) setTotalCloudPatients(agg.data().count);
          })
          .catch(() => {});

        void fs.getCountFromServer(
          fs.query(fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'financials'), fs.where('status', '==', 'pending'))
        )
          .then((agg) => {
            if (active) setTotalOpenFinancials(agg.data().count);
          })
          .catch(() => {});
      }

      const buildBoundedQuery = (colName: string, docLimit = LIVE_WINDOW_LIMIT) => {
        const colRef = fs.collection(firestoreDb, 'clinics', CLINIC_ID, colName);
        if (userEmail === OWNER_EMAIL) {
          return fs.query(colRef, fs.orderBy('updatedAt', 'desc'), fs.limit(docLimit));
        }
        return fs.query(colRef, fs.where('staffEmails', 'array-contains', userEmail), fs.limit(docLimit));
      };

      const bindCol = <T extends { id: string }>(
        colName: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>,
        mapper: (id: string, data: Record<string, unknown>) => T,
        docLimit = LIVE_WINDOW_LIMIT,
        onDocs?: (docs: QueryDocumentSnapshot<DocumentData>[]) => void
      ) => {
        const path = `clinics/${CLINIC_ID}/${colName}`;
        const q = buildBoundedQuery(colName, docLimit);
        const u = fs.onSnapshot(
          q,
          { includeMetadataChanges: true },
          (snap) => {
            if (snap.metadata.hasPendingWrites) {
              setHasPendingCloudWrites(true);
            }
            if (onDocs) onDocs(snap.docs);
            const list = snap.docs.map((docSnap) => mapper(docSnap.id, docSnap.data()));
            setter(list);
          },
          (err) => {
            if (userEmail === OWNER_EMAIL) {
              handleFirestoreError(err, OperationType.LIST, path);
            } else {
              console.warn(`Access notice for ${path}:`, err.message);
            }
          }
        );
        unsubs.push(u);
      };

      bindCol<StaffMember>(
        'staff',
        setStaff,
        (id, d) => ({
          id,
          name: String(d.name ?? ''),
          email: String(d.email ?? ''),
          phone: String(d.phone ?? ''),
          role: (d.role as StaffMember['role']) ?? 'secretary',
          shareModel: (d.shareModel as StaffMember['shareModel']) ?? 'fixed',
          sharePercent: Number(d.sharePercent ?? 0),
          fixedSurgeryFee: Number(d.fixedSurgeryFee ?? 0),
          permissions: (d.permissions as StaffMember['permissions']) ?? [],
          active: Boolean(d.active ?? true),
        }),
        50
      );

      bindCol<Patient>(
        'patients',
        setPatients,
        mapPatientDoc,
        LIVE_WINDOW_LIMIT,
        (docs) => {
          lastPatientDocRef.current = docs.length > 0 ? docs[docs.length - 1] : null;
        }
      );

      bindCol<Appointment>('appointments', setAppointments, (id, d) => ({
        id,
        patientId: String(d.patientId ?? ''),
        patientName: String(d.patientName ?? ''),
        patientPhone: String(d.patientPhone ?? ''),
        doctorName: String(d.doctorName ?? ''),
        unitName: d.unitName ? String(d.unitName) : 'یونیت ۱ (جراحی و ایمپلنت)',
        dateKey: String(d.dateKey ?? getTodayJalaliKey()),
        time: String(d.time ?? '10:00'),
        durationMin: Number(d.durationMin ?? 30),
        reason: String(d.reason ?? ''),
        toothPalmer: d.toothPalmer ? String(d.toothPalmer) : undefined,
        sessionStep: d.sessionStep ? String(d.sessionStep) : undefined,
        estimatedCost: d.estimatedCost !== undefined ? Number(d.estimatedCost) : undefined,
        status: (d.status as Appointment['status']) ?? 'scheduled',
        reminderDaysBefore: Number(d.reminderDaysBefore ?? 1),
        notes: String(d.notes ?? ''),
      }));

      bindCol<Treatment>('treatments', setTreatments, (id, d) => ({
        id,
        patientId: String(d.patientId ?? ''),
        patientName: String(d.patientName ?? ''),
        doctorId: String(d.doctorId ?? ''),
        doctorName: String(d.doctorName ?? ''),
        toothPalmer: String(d.toothPalmer ?? ''),
        serviceId: String(d.serviceId ?? ''),
        title: String(d.title ?? ''),
        basePrice: Number(d.basePrice ?? 0),
        discount: Number(d.discount ?? 0),
        finalPrice: Number(d.finalPrice ?? 0),
        paidAmount: Number(d.paidAmount ?? 0),
        labCost: Number(d.labCost ?? 0),
        dateKey: String(d.dateKey ?? getTodayJalaliKey()),
        status: (d.status as Treatment['status']) ?? 'planned',
        priceLocked: Boolean(d.priceLocked ?? false),
        notes: String(d.notes ?? ''),
      }));

      bindCol<LabOrder>('labOrders', setLabOrders, (id, d) => ({
        id,
        patientId: String(d.patientId ?? ''),
        patientName: String(d.patientName ?? ''),
        toothPalmer: String(d.toothPalmer ?? ''),
        doctorName: String(d.doctorName ?? ''),
        labName: String(d.labName ?? ''),
        labType: (d.labType as LabOrder['labType']) ?? 'fixed',
        workType: String(d.workType ?? ''),
        material: d.material ? String(d.material) : undefined,
        shade: String(d.shade ?? ''),
        shadeSystem: d.shadeSystem ? String(d.shadeSystem) : undefined,
        translucency: d.translucency ? String(d.translucency) : undefined,
        gumShade: d.gumShade ? String(d.gumShade) : undefined,
        unitCount: typeof d.unitCount === 'number' ? d.unitCount : undefined,
        pipelineId: d.pipelineId ? String(d.pipelineId) : undefined,
        subStepIndex: typeof d.subStepIndex === 'number' ? d.subStepIndex : undefined,
        trackingCode: d.trackingCode ? String(d.trackingCode) : undefined,
        sendDateKey: String(d.sendDateKey ?? ''),
        dueDateKey: String(d.dueDateKey ?? ''),
        receivedDateKey: String(d.receivedDateKey ?? ''),
        cost: Number(d.cost ?? 0),
        patientCharge: typeof d.patientCharge === 'number' ? d.patientCharge : undefined,
        patientPaidAmount:
          typeof d.patientPaidAmount === 'number' ? d.patientPaidAmount : undefined,
        stage: (d.stage as LabOrder['stage']) ?? 'sent',
        reminderDaysBefore: Number(d.reminderDaysBefore ?? 1),
        paymentStatus: d.paymentStatus === 'paid' ? 'paid' : d.paymentStatus === 'unpaid' ? 'unpaid' : undefined,
        paidDateKey: d.paidDateKey ? String(d.paidDateKey) : undefined,
        linkedFinancialId: d.linkedFinancialId ? String(d.linkedFinancialId) : undefined,
        linkedTreatmentId: d.linkedTreatmentId ? String(d.linkedTreatmentId) : undefined,
        remakeCount: typeof d.remakeCount === 'number' ? d.remakeCount : undefined,
        remakeReason: d.remakeReason ? String(d.remakeReason) : undefined,
        courierName: d.courierName ? String(d.courierName) : undefined,
        courierPhone: d.courierPhone ? String(d.courierPhone) : undefined,
        courierSmsSentAt: d.courierSmsSentAt ? String(d.courierSmsSentAt) : undefined,
        courierSmsCount: typeof d.courierSmsCount === 'number' ? d.courierSmsCount : undefined,
        stageHistory: Array.isArray(d.stageHistory)
          ? (d.stageHistory as LabOrder['stageHistory'])
          : undefined,
        notes: String(d.notes ?? ''),
      }));

      bindCol<ImplantCase>('implants', setImplants, (id, d) =>
        unpackImplantCaseItem({
          id,
          patientId: String(d.patientId ?? ''),
          patientName: String(d.patientName ?? ''),
          toothPalmer: String(d.toothPalmer ?? ''),
          doctorName: String(d.doctorName ?? ''),
          brand: String(d.brand ?? ''),
          implantSize: d.implantSize ? String(d.implantSize) : undefined,
          fixtureBarcode: d.fixtureBarcode ? String(d.fixtureBarcode) : undefined,
          fixtureRefCode: d.fixtureRefCode ? String(d.fixtureRefCode) : undefined,
          fixtureLotNumber: d.fixtureLotNumber ? String(d.fixtureLotNumber) : undefined,
          barcodeCheckedOut:
            typeof d.barcodeCheckedOut === 'boolean' ? d.barcodeCheckedOut : undefined,
          barcodeCheckedOutAt: d.barcodeCheckedOutAt ? String(d.barcodeCheckedOutAt) : undefined,
          barcodeCheckedOutBy: d.barcodeCheckedOutBy ? String(d.barcodeCheckedOutBy) : undefined,
          linkedInventoryId: d.linkedInventoryId ? String(d.linkedInventoryId) : undefined,
          surgeryDateKey: String(d.surgeryDateKey ?? ''),
          healingDateKey: String(d.healingDateKey ?? ''),
          impressionDateKey: String(d.impressionDateKey ?? ''),
          labOrderDateKey: String(d.labOrderDateKey ?? ''),
          deliveryDateKey: String(d.deliveryDateKey ?? ''),
          totalCost: typeof d.totalCost === 'number' ? d.totalCost : undefined,
          paidAmount: typeof d.paidAmount === 'number' ? d.paidAmount : undefined,
          fixtureCost: typeof d.fixtureCost === 'number' ? d.fixtureCost : undefined,
          labCost: typeof d.labCost === 'number' ? d.labCost : undefined,
          labName: d.labName ? String(d.labName) : undefined,
          osseoMonths: typeof d.osseoMonths === 'number' ? d.osseoMonths : undefined,
          protocolId: d.protocolId ? String(d.protocolId) : undefined,
          abutmentType: d.abutmentType ? String(d.abutmentType) : undefined,
          crownMaterial: d.crownMaterial ? String(d.crownMaterial) : undefined,
          crownShade: d.crownShade ? String(d.crownShade) : undefined,
          stageDoctors:
            d.stageDoctors && typeof d.stageDoctors === 'object'
              ? (d.stageDoctors as ImplantCase['stageDoctors'])
              : undefined,
          surgeryItems: Array.isArray(d.surgeryItems)
            ? (d.surgeryItems as ImplantCase['surgeryItems'])
            : undefined,
          sessionPayments: Array.isArray(d.sessionPayments)
            ? (d.sessionPayments as ImplantCase['sessionPayments'])
            : undefined,
          stageHistory: Array.isArray(d.stageHistory)
            ? (d.stageHistory as ImplantCase['stageHistory'])
            : undefined,
          boneDensity: d.boneDensity as ImplantCase['boneDensity'] | undefined,
          insertionTorqueNcm:
            typeof d.insertionTorqueNcm === 'number' ? d.insertionTorqueNcm : undefined,
          isqValue: typeof d.isqValue === 'number' ? d.isqValue : undefined,
          loadingProtocol: d.loadingProtocol as ImplantCase['loadingProtocol'] | undefined,
          sutureRemovalDateKey: d.sutureRemovalDateKey
            ? String(d.sutureRemovalDateKey)
            : undefined,
          sutureRemoved: typeof d.sutureRemoved === 'boolean' ? d.sutureRemoved : undefined,
          healingCuffSpec: d.healingCuffSpec ? String(d.healingCuffSpec) : undefined,
          impressionTechnique:
            d.impressionTechnique as ImplantCase['impressionTechnique'] | undefined,
          crownRetentionType:
            d.crownRetentionType as ImplantCase['crownRetentionType'] | undefined,
          linkedLabOrderId: d.linkedLabOrderId ? String(d.linkedLabOrderId) : undefined,
          bridgeSpanTeeth: d.bridgeSpanTeeth ? String(d.bridgeSpanTeeth) : undefined,
          extraUnits: Array.isArray(d.extraUnits)
            ? (d.extraUnits as ImplantCase['extraUnits'])
            : undefined,
          warrantyStatus: d.warrantyStatus as ImplantCase['warrantyStatus'] | undefined,
          failureReason: d.failureReason ? String(d.failureReason) : undefined,
          replacedFixtureBarcode: d.replacedFixtureBarcode
            ? String(d.replacedFixtureBarcode)
            : undefined,
          replacedFixtureLot: d.replacedFixtureLot ? String(d.replacedFixtureLot) : undefined,
          reimplantDateKey: d.reimplantDateKey ? String(d.reimplantDateKey) : undefined,
          preOpChecklist:
            d.preOpChecklist && typeof d.preOpChecklist === 'object'
              ? (d.preOpChecklist as ImplantCase['preOpChecklist'])
              : undefined,
          stage: (d.stage as ImplantCase['stage']) ?? 'surgery',
          reminderDaysBefore: Number(d.reminderDaysBefore ?? 2),
          notes: String(d.notes ?? ''),
        })
      );

      const mapFinancialDoc = (id: string, d: Record<string, unknown>): FinancialItem =>
        unpackFinancialItem({
          id,
          patientId: String(d.patientId ?? ''),
          patientName: String(d.patientName ?? ''),
          doctorName: String(d.doctorName ?? ''),
          toothPalmer: String(d.toothPalmer ?? ''),
          kind: (d.kind as FinancialItem['kind']) ?? 'installment',
          title: String(d.title ?? ''),
          amount: Number(d.amount ?? 0),
          issueDateKey: typeof d.issueDateKey === 'string' ? d.issueDateKey : undefined,
          dueDateKey: String(d.dueDateKey ?? ''),
          status: (d.status as FinancialItem['status']) ?? 'pending',
          paymentMethod: d.paymentMethod as FinancialItem['paymentMethod'] | undefined,
          bankName: String(d.bankName ?? ''),
          checkNumber: String(d.checkNumber ?? ''),
          checkStage: d.checkStage as FinancialItem['checkStage'] | undefined,
          isOnAccount: typeof d.isOnAccount === 'boolean' ? d.isOnAccount : undefined,
          endorsedTo: typeof d.endorsedTo === 'string' ? d.endorsedTo : undefined,
          spentDateKey: typeof d.spentDateKey === 'string' ? d.spentDateKey : undefined,
          backedTotalAmount:
            typeof d.backedTotalAmount === 'number' ? d.backedTotalAmount : undefined,
          guaranteeCheckId:
            typeof d.guaranteeCheckId === 'string' ? d.guaranteeCheckId : undefined,
          guarantorName: typeof d.guarantorName === 'string' ? d.guarantorName : undefined,
          guarantorPhone: typeof d.guarantorPhone === 'string' ? d.guarantorPhone : undefined,
          installmentTotalCount:
            typeof d.installmentTotalCount === 'number' ? d.installmentTotalCount : undefined,
          installmentPaidCount:
            typeof d.installmentPaidCount === 'number' ? d.installmentPaidCount : undefined,
          installmentAmountEach:
            typeof d.installmentAmountEach === 'number' ? d.installmentAmountEach : undefined,
          installmentPlanId:
            typeof d.installmentPlanId === 'string' ? d.installmentPlanId : undefined,
          subType: d.subType as FinancialItem['subType'] | undefined,
          sayadiId: typeof d.sayadiId === 'string' ? d.sayadiId : undefined,
          sayadiStatus: d.sayadiStatus as FinancialItem['sayadiStatus'] | undefined,
          depositedBank: typeof d.depositedBank === 'string' ? d.depositedBank : undefined,
          bounceReason: typeof d.bounceReason === 'string' ? d.bounceReason : undefined,
          replacedByCheckId:
            typeof d.replacedByCheckId === 'string' ? d.replacedByCheckId : undefined,
          expenseCategory: d.expenseCategory as FinancialItem['expenseCategory'] | undefined,
          isRecurringExpense:
            typeof d.isRecurringExpense === 'boolean' ? d.isRecurringExpense : undefined,
          recurringDay: typeof d.recurringDay === 'number' ? d.recurringDay : undefined,
          staffMemberId: typeof d.staffMemberId === 'string' ? d.staffMemberId : undefined,
          payrollMonthKey: typeof d.payrollMonthKey === 'string' ? d.payrollMonthKey : undefined,
          refundReason: typeof d.refundReason === 'string' ? d.refundReason : undefined,
          linkedTreatmentId:
            typeof d.linkedTreatmentId === 'string' ? d.linkedTreatmentId : undefined,
          shiftName: typeof d.shiftName === 'string' ? d.shiftName : undefined,
          shiftHandoverTo: typeof d.shiftHandoverTo === 'string' ? d.shiftHandoverTo : undefined,
          shiftPosTotal: typeof d.shiftPosTotal === 'number' ? d.shiftPosTotal : undefined,
          shiftTransferTotal:
            typeof d.shiftTransferTotal === 'number' ? d.shiftTransferTotal : undefined,
          shiftCashTotal: typeof d.shiftCashTotal === 'number' ? d.shiftCashTotal : undefined,
          shiftCheckTotal: typeof d.shiftCheckTotal === 'number' ? d.shiftCheckTotal : undefined,
          shiftRefundTotal: typeof d.shiftRefundTotal === 'number' ? d.shiftRefundTotal : undefined,
          shiftExpenseCashTotal:
            typeof d.shiftExpenseCashTotal === 'number' ? d.shiftExpenseCashTotal : undefined,
          shiftExpectedCash:
            typeof d.shiftExpectedCash === 'number' ? d.shiftExpectedCash : undefined,
          shiftCountedCash: typeof d.shiftCountedCash === 'number' ? d.shiftCountedCash : undefined,
          shiftVariance: typeof d.shiftVariance === 'number' ? d.shiftVariance : undefined,
          reminderDaysBefore: Number(d.reminderDaysBefore ?? 2),
          notes: String(d.notes ?? ''),
        });

      // Dual-window financials: always keep ALL open checks & installments (up to 1000) + recent 300 settled
      let recentFinancialDocs: FinancialItem[] = [];
      let pendingFinancialDocs: FinancialItem[] = [];
      const syncMergedFinancials = () => {
        const merged = new Map<string, FinancialItem>();
        pendingFinancialDocs.forEach((f) => merged.set(f.id, f));
        recentFinancialDocs.forEach((f) => {
          if (!merged.has(f.id)) merged.set(f.id, f);
        });
        setFinancials(Array.from(merged.values()));
      };

      unsubs.push(
        fs.onSnapshot(
          buildBoundedQuery('financials', LIVE_WINDOW_LIMIT),
          { includeMetadataChanges: true },
          (snap) => {
            if (snap.metadata.hasPendingWrites) setHasPendingCloudWrites(true);
            recentFinancialDocs = snap.docs.map((d) => mapFinancialDoc(d.id, d.data()));
            syncMergedFinancials();
          },
          (err) => {
            console.warn('Financials recent listener:', err.message);
          }
        )
      );

      if (userEmail === OWNER_EMAIL) {
        unsubs.push(
          fs.onSnapshot(
            fs.query(
              fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'financials'),
              fs.where('status', '==', 'pending'),
              fs.limit(1000)
            ),
            { includeMetadataChanges: true },
            (snap) => {
              if (snap.metadata.hasPendingWrites) setHasPendingCloudWrites(true);
              pendingFinancialDocs = snap.docs.map((d) => mapFinancialDoc(d.id, d.data()));
              syncMergedFinancials();
            },
            (err) => {
              console.warn('Open checks/installments listener:', err.message);
            }
          )
        );
      }

      bindCol<InventoryItem>('inventory', setInventory, (id, d) =>
        unpackInventoryItem({
          id,
          name: String(d.name ?? ''),
          category: String(d.category ?? ''),
          quantity: Number(d.quantity ?? 0),
          minQuantity: Number(d.minQuantity ?? 0),
          unit: String(d.unit ?? ''),
          expiryKey: String(d.expiryKey ?? ''),
          supplier: String(d.supplier ?? ''),
          barcode: d.barcode ? String(d.barcode) : undefined,
          refCode: d.refCode ? String(d.refCode) : undefined,
          lotNumber: d.lotNumber ? String(d.lotNumber) : undefined,
          brand: d.brand ? String(d.brand) : undefined,
          sizeSpec: d.sizeSpec ? String(d.sizeSpec) : undefined,
        })
      );

      bindCol<ClinicMessage>('messages', setMessages, (id, d) => ({
        id,
        targetName: String(d.targetName ?? ''),
        targetPhone: String(d.targetPhone ?? ''),
        category: (d.category as ClinicMessage['category']) ?? 'sms',
        title: String(d.title ?? ''),
        body: String(d.body ?? ''),
        sentDateKey: String(d.sentDateKey ?? ''),
        status: (d.status as ClinicMessage['status']) ?? 'draft',
      }));

      if (userEmail === OWNER_EMAIL) {
        const bkpCol = fs.query(
          fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'backups'),
          fs.orderBy('createdAt', 'desc'),
          fs.limit(25)
        );
        unsubs.push(
          fs.onSnapshot(bkpCol, (snap) => {
            setBackups(
              snap.docs.map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: docSnap.id,
                  label: String(d.label ?? ''),
                  jalaliDateKey: String(d.jalaliDateKey ?? ''),
                  jalaliTime: String(d.jalaliTime ?? ''),
                  createdBy: String(d.createdBy ?? ''),
                  summary: String(d.summary ?? ''),
                  payloadJson: String(d.payloadJson ?? '{}'),
                };
              })
            );
          })
        );
      }
    };

    void setupListeners();

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, seedCloudIfEmpty]);

  // Cloud SQL hydration, outbox flush, and instant multi-device SSE + delta sync (Secretary/Doctor/Assistant/Admin)
  const applySqlBootstrap = useCallback(
    (boot: Awaited<ReturnType<typeof fetchSqlBootstrap>>, pendingOutbox: OutboxMutation[] = []) => {
      if (!boot.exists) return;
      lastSqlRevisionRef.current = boot.revision;
      lastSqlSyncTimeRef.current = boot.serverTime;
      seedEntityUpdatedAtCache(boot);
      if (boot.activeStaff) setSqlActiveStaff(boot.activeStaff);
      if (typeof boot.totalPatients === 'number') setTotalCloudPatients(boot.totalPatients);
      if (typeof boot.totalReminders === 'number') setTotalCloudReminders(boot.totalReminders);
      if (typeof boot.totalOpenFinancials === 'number') setTotalOpenFinancials(boot.totalOpenFinancials);
      if (!boot.delta && boot.nextPatientsCursor !== undefined) {
        sqlPatientsCursorRef.current = boot.nextPatientsCursor;
      }
      if (boot.clinicName) setClinicName(boot.clinicName);
      if (boot.services?.length) setServices(boot.services);
      if (boot.labs?.length) setLabs(boot.labs);
      if (boot.reminderPrefs) {
        hydrateRecordColorTagsFromServer(boot.reminderPrefs.recordColorTags);
        hydrateSentReminderLogFromServer(boot.reminderPrefs.sentReminderLog);
        setReminderPrefs((prev) => {
          const mergedBrandsMap = new Map<string, NonNullable<typeof prev.customImplantBrands>[number]>();
          for (const b of prev.customImplantBrands ?? []) {
            if (b?.id) mergedBrandsMap.set(b.id, b);
          }
          for (const b of boot.reminderPrefs.customImplantBrands ?? []) {
            if (b?.id) mergedBrandsMap.set(b.id, b);
          }
          return {
            ...boot.reminderPrefs,
            customImplantBrands: Array.from(mergedBrandsMap.values()),
            implantAdjunctPriceOverrides: mergeImplantAdjunctOverrides(
              boot.reminderPrefs.implantAdjunctPriceOverrides,
              prev.implantAdjunctPriceOverrides
            ),
            recordColorTags: mergeRecordColorTags(
              boot.reminderPrefs.recordColorTags,
              prev.recordColorTags
            ),
            sentReminderLog: mergeSentReminderIds(
              getTodayJalaliKey(),
              boot.reminderPrefs.sentReminderLog,
              prev.sentReminderLog
            ),
            rxHistoryByPatient: mergePrescriptionHistories(
              prev.rxHistoryByPatient,
              boot.reminderPrefs.rxHistoryByPatient
            ),
            securityLock: {
              ...boot.reminderPrefs.securityLock,
              deletePasswordHash: prev.securityLock?.deletePasswordHash,
              deletePasswordSalt: prev.securityLock?.deletePasswordSalt,
            },
          };
        });
      }
      if (boot.staff?.length) setStaff(boot.staff);

      const pendingUpserts = (type: string) =>
        pendingOutbox
          .filter((m) => !!m.ownerUid && m.ownerUid === currentQueueOwner() && m.method === 'UPSERT' && m.entityType === type && m.payload)
          .map((m) => m.payload);

      const unpackedBootPatients = (boot.patients || []).map((p) => unpackPatientItem(p));

      if (boot.delta) {
        if (boot.deletedEntities?.length) {
          const delByType = new Map<string, Set<string>>();
          for (const d of boot.deletedEntities) {
            let s = delByType.get(d.entityType);
            if (!s) {
              s = new Set<string>();
              delByType.set(d.entityType, s);
            }
            s.add(d.entityId);
          }
          const delPat = delByType.get('patient');
          if (delPat?.size) setPatients((prev) => prev.filter((x) => !delPat.has(x.id)));
          const delApt = delByType.get('appointment');
          if (delApt?.size) setAppointments((prev) => prev.filter((x) => !delApt.has(x.id)));
          const delTrt = delByType.get('treatment');
          if (delTrt?.size) setTreatments((prev) => prev.filter((x) => !delTrt.has(x.id)));
          const delLab = delByType.get('labOrder');
          if (delLab?.size) setLabOrders((prev) => prev.filter((x) => !delLab.has(x.id)));
          const delImp = delByType.get('implant');
          if (delImp?.size) setImplants((prev) => prev.filter((x) => !delImp.has(x.id)));
          const delFin = delByType.get('financial');
          if (delFin?.size) setFinancials((prev) => prev.filter((x) => !delFin.has(x.id)));
          const delInv = delByType.get('inventory');
          if (delInv?.size) setInventory((prev) => prev.filter((x) => !delInv.has(x.id)));
          const delMsg = delByType.get('message');
          if (delMsg?.size) setMessages((prev) => prev.filter((x) => !delMsg.has(x.id)));
          const delRem = delByType.get('reminder');
          if (delRem?.size) setCustomReminders((prev) => prev.filter((x) => !delRem.has(x.id)));
          const delStaff = delByType.get('staff');
          if (delStaff?.size) setStaff((prev) => prev.filter((x) => !delStaff.has(x.id)));
        }

        if (unpackedBootPatients.length) setPatients((prev) => mergeById(prev, unpackedBootPatients));
        if (boot.appointments.length) setAppointments((prev) => mergeById(prev, boot.appointments));
        if (boot.treatments.length) setTreatments((prev) => mergeById(prev, boot.treatments));
        if (boot.labOrders.length) setLabOrders((prev) => mergeById(prev, boot.labOrders));
        if (boot.implants.length) {
          setImplants((prev) =>
            mergeById(
              prev,
              boot.implants.map((im) => unpackImplantCaseItem(im))
            )
          );
        }
        if (boot.financials.length) {
          setFinancials((prev) =>
            mergeById(prev, boot.financials.map((f) => unpackFinancialItem(f)))
          );
        }
        if (boot.inventory.length) {
          setInventory((prev) =>
            mergeById(
              prev,
              boot.inventory.map((inv) => unpackInventoryItem(inv))
            )
          );
        }
        if (boot.messages.length) setMessages((prev) => mergeById(prev, boot.messages));
        if (boot.customReminders?.length) {
          setCustomReminders((prev) => mergeById(prev, boot.customReminders!));
        }
      } else {
        // Merge any remaining offline unsynced upserts so local offline work is never overwritten
        setPatients(mergeById(unpackedBootPatients, (pendingUpserts('patient') as Patient[]).map((p) => unpackPatientItem(p))));
        setAppointments(mergeById(boot.appointments, pendingUpserts('appointment') as Appointment[]));
        setTreatments(mergeById(boot.treatments, pendingUpserts('treatment') as Treatment[]));
        setLabOrders(mergeById(boot.labOrders, pendingUpserts('labOrder') as LabOrder[]));
        setImplants(
          mergeById(
            boot.implants.map((im) => unpackImplantCaseItem(im)),
            (pendingUpserts('implant') as ImplantCase[]).map((im) => unpackImplantCaseItem(im))
          )
        );
        setFinancials(
          mergeById(
            boot.financials.map((f) => unpackFinancialItem(f)),
            pendingUpserts('financial') as FinancialItem[]
          )
        );
        setInventory(
          mergeById(
            boot.inventory.map((inv) => unpackInventoryItem(inv)),
            (pendingUpserts('inventory') as InventoryItem[]).map((inv) => unpackInventoryItem(inv))
          )
        );
        setMessages(mergeById(boot.messages, pendingUpserts('message') as ClinicMessage[]));
        setCustomReminders(
          mergeById(boot.customReminders ?? [], pendingUpserts('reminder') as CustomReminder[])
        );
      }
      if (boot.backups?.length) setBackups(boot.backups);
      setCloudSynced(true);
    },
    []
  );

  const buildConflictRecord = useCallback(
    async (opts: {
      entityType: string;
      entityId: string;
      localPayload: Record<string, unknown>;
      localExpectedUpdatedAt?: string;
      err: SqlConflictError;
    }): Promise<SyncConflictItem> => {
      let serverPayload: Record<string, unknown> | undefined;
      let serverUpdatedAt = opts.err.serverUpdatedAt;
      try {
        const boot = await fetchSqlBootstrap({ patientsLimit: 300 });
        const found = findConflictVersion(boot, opts.entityType, opts.entityId);
        if (found) {
          serverPayload = found;
          if (typeof found.updatedAtIso === 'string') {
            serverUpdatedAt = found.updatedAtIso;
          }
        }
      } catch {
        // best effort fetch of server state
      }
      const lp = opts.localPayload;
      const entityLabel =
        opts.entityType === 'appointment'
          ? `نوبت ${String(lp.patientName || '')} (${String(lp.dateKey || '')} ${String(lp.time || '')})`
          : opts.entityType === 'patient'
          ? `بیمار ${String(lp.fullName || '')}`
          : `${opts.entityType} (${opts.entityId})`;

      return {
        id: crypto.randomUUID(),
        ownerUid: firebaseUser?.uid ?? null,
        entityType: opts.entityType,
        entityId: opts.entityId,
        title: entityLabel.trim(),
        localPayload: lp,
        serverPayload,
        localExpectedUpdatedAt: opts.localExpectedUpdatedAt,
        serverUpdatedAt,
        conflictCode: opts.err.code || 'CONFLICT_STALE_VERSION',
        message: opts.err.message,
        createdAt: Date.now(),
      };
    },
    [firebaseUser]
  );

  const flushingOutboxPromiseRef = useRef<Promise<void> | null>(null);

  const flushOfflineOutboxToSql = useCallback(async () => {
    if (flushingOutboxPromiseRef.current) {
      return flushingOutboxPromiseRef.current;
    }
    const runFlush = (async () => {
      const queued = await idbReadOutbox(true);
      const initialSummary = summarizeOutboxItems(queued);
      setPendingOutboxCount(initialSummary.pending);
      setBlockedOutboxCount(initialSummary.blocked);
      if (!queued.length) return;
      if (queued.some(item => !item.ownerUid)) {
        showSecurityAlert('بعضی تغییرات شناسهٔ کاربر ندارند. تا بررسی، روی دستگاه باقی می‌مانند.');
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      // Skip already-blocked or unassigned entries so they never stall valid queued mutations,
      // and always process non-DELETE mutations before DELETE.
      const { flushable: ordered } = partitionFlushableOutboxItems(queued);
      if (!ordered.length) return;

      let flushedAny = false;
      for (const item of ordered) {
        if (!item.ownerUid || item.ownerUid !== firebaseUser?.uid || item.ownerUid !== currentQueueOwner()) continue;
        const idemKey = item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`;
        try {
          if (item.method === 'UPSERT' && item.entityType) {
            const ack = await upsertSqlEntity(
              item.entityType as Parameters<typeof upsertSqlEntity>[0],
              item.payload,
              idemKey,
              item.expectedUpdatedAt
            );
            if (!ack || ack.ok !== true || !ack.revision) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'CATALOGS') {
            const ack = await updateSqlCatalogs(item.payload as Parameters<typeof updateSqlCatalogs>[0], idemKey);
            if (!ack || ack.ok !== true || !ack.revision) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'INVENTORY_OPS') {
            const ack = await updateInventoryOpsSqlApi(
              item.payload as Parameters<typeof updateInventoryOpsSqlApi>[0],
              idemKey
            );
            if (!ack || ack.ok !== true) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'EXTENDED_OPS') {
            const ack = await updateClinicExtendedOpsSqlApi(
              item.payload as Parameters<typeof updateClinicExtendedOpsSqlApi>[0],
              idemKey
            );
            if (!ack || ack.ok !== true) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'ATTACHMENT_CREATE') {
            const ack = await upsertPatientAttachmentSqlApi(
              item.payload as Parameters<typeof upsertPatientAttachmentSqlApi>[0],
              idemKey
            );
            if (!ack || ack.ok !== true) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'CONSENT_CREATE') {
            const ack = await createConsentRequestSqlApi(
              item.payload as Parameters<typeof createConsentRequestSqlApi>[0],
              idemKey
            );
            if (!ack || ack.ok !== true) throw new Error('UNCONFIRMED_WRITE');
          } else if (item.method === 'DELETE' && item.entityType && item.entityId) {
            const ack = await deleteSqlEntity(item.entityType, item.entityId, undefined, idemKey);
            if (!ack || ack.ok !== true || !ack.revision) throw new Error('UNCONFIRMED_WRITE');
          } else {
            throw new Error('INVALID_OUTBOX_OPERATION');
          }
          if (!await acknowledgeOutboxItem(item)) {
            showSecurityAlert('حذف نسخهٔ ارسال‌شده تأیید نشد. صف را بررسی کنید.');
            break;
          }
          flushedAny = true;
        } catch (err) {
          if (err instanceof SqlConflictError) {
            const conflictItem = await buildConflictRecord({
              entityType: item.entityType || 'entity',
              entityId: item.entityId || item.id,
              localPayload:
                item.payload && typeof item.payload === 'object'
                  ? (item.payload as Record<string, unknown>)
                  : { id: item.entityId || item.id },
              localExpectedUpdatedAt: item.expectedUpdatedAt,
              err,
            });
            if (!await moveOutboxToConflict(item, conflictItem)) {
              showSecurityAlert('انتقال به صندوق تعارض تأیید نشد. صف دستگاه را بررسی کنید.');
              break;
            }
            const allConflicts = await idbReadConflicts();
            setSyncConflicts(allConflicts);
            flushedAny = true;
            showSecurityAlert('تعارض همگام‌سازی آفلاین ثبت شد — صندوق تعارض را بررسی کنید.');
          } else if (err instanceof SqlDeleteLockedError || err instanceof SqlForbiddenError) {
            // Preserve the encrypted mutation for review instead of silently discarding offline work
            const blockReason = err instanceof SqlDeleteLockedError ? 'delete_locked' : 'forbidden';
            if (!await idbBlockOutboxItem(item, blockReason)) break;
            flushedAny = true;
            showSecurityAlert(`${err.message} (در صف آفلاین نگهداری شد و حذف نشد)`);
          } else {
            const errStatus = err instanceof SqlHttpError ? err.status : undefined;
            const errMessage = err instanceof Error ? err.message : String(err);
            const decision = computeOutboxRetryDecision(item, {
              status: errStatus,
              message: errMessage,
            });
            if (decision.action === 'halt_queue') {
              break;
            }
            if (decision.action === 'block_invalid') {
              if (!await idbBlockOutboxItem(
                { ...item, attempts: decision.nextAttempts, lastError: decision.reason },
                'invalid'
              )) break;
              flushedAny = true;
              showSecurityAlert(`یک عملیات آفلاین نامعتبر قرنطینه شد تا صف متوقف نشود: ${decision.reason}`);
              continue;
            }
            await idbUpdateOutboxItem({
              ...item,
              attempts: decision.nextAttempts,
              nextRetryAt: decision.nextRetryAt,
              lastError: decision.reason,
            });
            continue;
          }
        }
      }
      const remaining = await idbReadOutbox(true);
      const remainingSummary = summarizeOutboxItems(remaining);
      setPendingOutboxCount(remainingSummary.pending);
      setBlockedOutboxCount(remainingSummary.blocked);
      if (flushedAny) {
        syncChannelRef.current?.postMessage({ type: 'outbox_flushed' });
      }
    })();

    flushingOutboxPromiseRef.current = runFlush;
    try {
      await runFlush;
    } catch (err) {
      if (err instanceof Error && err.message === 'QUEUE_READ_FAILED') {
        showSecurityAlert('خواندن صف دستگاه ممکن نشد. همگام‌سازی متوقف شد. داده‌های مرورگر را پاک نکنید.');
      }
      throw err;
    } finally {
      flushingOutboxPromiseRef.current = null;
    }
  }, [showSecurityAlert, buildConflictRecord, firebaseUser]);

  const syncNow = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setHasPendingCloudWrites(true);
    try {
      await flushOfflineOutboxToSql();
      const rev = await fetchSqlRevision();
      if (rev.activeStaff) setSqlActiveStaff(rev.activeStaff);
      if (!lastSqlRevisionRef.current || (rev.revision && rev.revision !== lastSqlRevisionRef.current)) {
        const boot = await fetchSqlBootstrap({
          patientsLimit: LIVE_WINDOW_LIMIT,
          since: lastSqlSyncTimeRef.current || undefined, offlineDirectory: true,
        });
        applySqlBootstrap(boot, await idbReadOutbox(true));
      }
      if (HAS_FIRESTORE_DB) {
        const rt = await loadFirestoreRuntime();
        if (rt) await rt.fs.waitForPendingWrites(rt.db).catch(() => {});
      }
    } catch (err) {
      if (err instanceof SqlSessionRevokedError) {
        await idbRemoteWipeAll();
        setAuthDeniedMessage(err.message);
        await signOutClinic();
      } else if (err instanceof SqlForbiddenError) {
        setAuthDeniedMessage(err.message);
        await signOutClinic();
      }
    } finally {
      setHasPendingCloudWrites(false);
    }
  }, [firebaseUser, flushOfflineOutboxToSql, applySqlBootstrap]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) {
      pollSyncRef.current = null;
      return;
    }

    let cancelled = false;
    let sseAbort: AbortController | null = null;
    let sseRetryTimer: number | null = null;
    let sseBackoffMs = 1500;

    const executeLocalRemoteWipe = async (reasonMsg?: string) => {
      await idbRemoteWipeAll();
      if (!cancelled) {
        setAuthDeniedMessage(reasonMsg || 'این دستگاه توسط مدیر کلینیک از راه دور ابطال و پاک‌سازی شد.');
        await signOutClinic();
      }
    };

    const enforceRemoteWipeIfNeeded = async (): Promise<boolean> => {
      try {
        const wipeStatus = await fetchWipeStatusSqlApi();
        if (wipeStatus.wipeRequired) {
          await executeLocalRemoteWipe();
          return true;
        }
      } catch (err) {
        if (err instanceof SqlSessionRevokedError) {
          await executeLocalRemoteWipe(err.message);
          return true;
        }
      }
      return false;
    };

    const initSqlSync = async () => {
      try {
        void syncServerClockFromHealth();
        if (await enforceRemoteWipeIfNeeded()) return;
        await flushOfflineOutboxToSql();
        let boot = await fetchSqlBootstrap({ patientsLimit: LIVE_WINDOW_LIMIT, patientsOffset: 0, offlineDirectory: true });
        if (cancelled) return;
        if (!boot.exists && firebaseUser.email?.toLowerCase() === OWNER_EMAIL) {
          const snapshot = (await idbReadSnapshot(_actorUidProp)) ?? (_actorUidProp === undefined ? loadLegacyLocalSnapshot() : buildDefaultClinicSnapshot());
          await seedSqlClinic(snapshot);
          boot = await fetchSqlBootstrap({ patientsLimit: LIVE_WINDOW_LIMIT, patientsOffset: 0, offlineDirectory: true });
          if (cancelled) return;
        }
        const pending = await idbReadOutbox(true);
        if (!cancelled) applySqlBootstrap(boot, pending);
      } catch (err) {
        if (err instanceof SqlSessionRevokedError) {
          await executeLocalRemoteWipe(err.message);
        } else if (err instanceof SqlForbiddenError) {
          setAuthDeniedMessage(err.message);
          await signOutClinic();
        }
      }
    };

    void initSqlSync();

    const pollSync = async () => {
      if (cancelled || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      try {
        if (await enforceRemoteWipeIfNeeded()) return;
        await flushOfflineOutboxToSql();
        const rev = await fetchSqlRevision();
        if (cancelled) return;
        if (rev.activeStaff) setSqlActiveStaff(rev.activeStaff);
        if (rev.revision && rev.revision !== lastSqlRevisionRef.current) {
          const boot = await fetchSqlBootstrap({
            patientsLimit: LIVE_WINDOW_LIMIT,
            since: lastSqlSyncTimeRef.current || undefined, offlineDirectory: true,
          });
          const pending = await idbReadOutbox(true);
          if (!cancelled) applySqlBootstrap(boot, pending);
        }
      } catch (err) {
        if (err instanceof SqlSessionRevokedError) {
          await executeLocalRemoteWipe(err.message);
        } else if (err instanceof SqlForbiddenError) {
          setAuthDeniedMessage(err.message);
          await signOutClinic();
        }
      }
    };

    pollSyncRef.current = pollSync;

    // Real-time Server-Sent Events stream across Manager, Secretary, and Doctor devices
    const connectSseStream = async () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        sseRetryTimer = window.setTimeout(connectSseStream, 2500);
        return;
      }
      try {
        const token = await getFirebaseIdToken();
        const hasCookieStaffSession = Boolean(getStaffPasswordSessionUser());
        if ((!token && !hasCookieStaffSession) || cancelled) return;
        sseAbort?.abort();
        sseAbort = new AbortController();
        const res = await fetch('/api/sql/events', {
          credentials: 'same-origin',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          signal: sseAbort.signal,
          cache: 'no-store',
        });
        if (res.status === 401) {
          const errData = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
          if (errData.code === 'SESSION_REVOKED_WIPE_REQUIRED') {
            await executeLocalRemoteWipe(errData.error);
            return;
          }
        }
        if (!res.ok || !res.body) {
          throw new Error(`SSE status ${res.status}`);
        }
        sseBackoffMs = 1500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            try {
              const evt = JSON.parse(dataLine.slice(5).trim()) as {
                type?: string;
                target?: string;
                revision?: string;
              };
              if (evt.type === 'remote_wipe') {
                const staffSessionUser = getStaffPasswordSessionUser();
                const currentStaffId = staffSessionUser?.staffId || '';
                if (evt.target === 'all' || !currentStaffId || evt.target === `staff:${currentStaffId}`) {
                  await executeLocalRemoteWipe();
                  return;
                }
              } else if (evt.revision && evt.revision !== lastSqlRevisionRef.current) {
                void pollSync();
              }
            } catch {
              // ignore malformed keepalive frame
            }
          }
        }
      } catch {
        // reconnect smoothly on transient network drops
      }
      if (!cancelled) {
        const delay = sseBackoffMs;
        sseBackoffMs = Math.min(8000, Math.round(sseBackoffMs * 1.5));
        sseRetryTimer = window.setTimeout(connectSseStream, delay);
      }
    };

    void connectSseStream();

    const intervalId = window.setInterval(() => {
      void pollSync();
    }, 4000);
    const onOnline = () => {
      void pollSync();
      if (!sseRetryTimer) {
        void connectSseStream();
      }
    };
    const onFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollSync();
      }
    };
    const onPageRestored = (event: PageTransitionEvent) => {
      // Back/forward cache restores the existing component without remounting it.
      if (event.persisted) onFocusOrVisibility();
    };
    window.addEventListener('pageshow', onPageRestored);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocusOrVisibility);
    document.addEventListener('visibilitychange', onFocusOrVisibility);

    return () => {
      cancelled = true;
      pollSyncRef.current = null;
      sseAbort?.abort();
      if (sseRetryTimer) window.clearTimeout(sseRetryTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageRestored);
      window.removeEventListener('focus', onFocusOrVisibility);
      document.removeEventListener('visibilitychange', onFocusOrVisibility);
    };
  }, [authReady, firebaseUser, applySqlBootstrap, flushOfflineOutboxToSql]);

  // Cursor-based cloud paging (Cloud SQL + Firestore fallback for 5M+ patient scale)
  const loadMorePatientsCloud = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || loadingMorePatients) {
      return;
    }
    setLoadingMorePatients(true);
    try {
      try {
        const cursor = sqlPatientsCursorRef.current;
        if (cursor) {
          const page = await fetchPatientsPageSql({
            limit: 200,
            cursorUpdatedAt: cursor.updatedAtIso,
            cursorId: cursor.id,
          });
          sqlPatientsCursorRef.current = page.nextCursor;
          if (page.patients.length > 0) {
            setPatients((prev) =>
              mergeById(
                prev,
                page.patients.map((p) => unpackPatientItem(p))
              )
            );
            return;
          }
        } else {
          const boot = await fetchSqlBootstrap({
            patientsLimit: 200,
            patientsOffset: patients.length,
          });
          if (boot.nextPatientsCursor !== undefined) {
            sqlPatientsCursorRef.current = boot.nextPatientsCursor;
          }
          if (boot.patients.length > 0) {
            setPatients((prev) => mergeById(prev, boot.patients));
            if (typeof boot.totalPatients === 'number') setTotalCloudPatients(boot.totalPatients);
            return;
          }
        }
      } catch {
        // fallback to Firestore cursor if SQL unavailable
      }
      if (
        HAS_FIRESTORE_DB &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL &&
        lastPatientDocRef.current
      ) {
        const rt = await loadFirestoreRuntime();
        if (rt) {
          const { db: firestoreDb, fs } = rt;
          const q = fs.query(
            fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'patients'),
            fs.orderBy('updatedAt', 'desc'),
            fs.startAfter(lastPatientDocRef.current),
            fs.limit(200)
          );
          const snap = await fs.getDocs(q);
          if (!snap.empty) {
            lastPatientDocRef.current = snap.docs[snap.docs.length - 1];
            const fetched = snap.docs.map((d) => mapPatientDoc(d.id, d.data()));
            setPatients((prev) => mergeById(prev, fetched));
          }
        }
      }
    } catch (err) {
      console.warn('Load more patients notice:', err);
    } finally {
      setLoadingMorePatients(false);
    }
  }, [firebaseUser, loadingMorePatients, patients.length]);

  // Server-indexed search across millions of records (Cloud SQL + Firestore fallback)
  const searchPatientsCloud = useCallback(
    async (term: string): Promise<Patient[]> => {
      const q = term.trim();
      if (!q || !firebaseUser || !firebaseUser.emailVerified) return [];

      try {
        const sqlResults = await searchPatientsSqlApi(q);
        if (sqlResults.length > 0) {
          setPatients((prev) => mergeById(sqlResults, prev));
          void idbUpsertPatientsLocalCache(sqlResults, _actorUidProp);
        }
        return sqlResults;
      } catch {
        // fallback to Firestore if configured
      }

      if (!HAS_FIRESTORE_DB || firebaseUser.email?.toLowerCase() !== OWNER_EMAIL) return [];
      const rt = await loadFirestoreRuntime();
      if (!rt) return [];
      const { db: firestoreDb, fs } = rt;

      const colRef = fs.collection(firestoreDb, 'clinics', CLINIC_ID, 'patients');
      const queries = [
        fs.query(colRef, fs.where('fileNumber', '==', q), fs.limit(25)),
        fs.query(colRef, fs.where('phone', '>=', q), fs.where('phone', '<=', `${q}\uf8ff`), fs.limit(25)),
        fs.query(colRef, fs.where('fullName', '>=', q), fs.where('fullName', '<=', `${q}\uf8ff`), fs.limit(25)),
      ];

      try {
        const snapshots = await Promise.all(queries.map((qr) => fs.getDocs(qr)));
        const mergedMap = new Map<string, Patient>();
        snapshots.forEach((snap) => {
          snap.docs.forEach((docSnap) => {
            mergedMap.set(docSnap.id, mapPatientDoc(docSnap.id, docSnap.data()));
          });
        });
        const results = Array.from(mergedMap.values());
        if (results.length > 0) {
          setPatients((prev) => mergeById(results, prev));
          void idbUpsertPatientsLocalCache(results, _actorUidProp);
        }
        return results;
      } catch {
        return [];
      }
    },
    [firebaseUser]
  );

  const loadMoreTreatmentsCloud = useCallback(async () => {
    if (!firebaseUser?.emailVerified || loadingMoreTreatments || !treatmentsHasMore) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setLoadingMoreTreatments(true);
    try {
      const cursor = sqlTreatmentsCursorRef.current;
      const res = await fetchTreatmentsPageSql({
        limit: 120,
        cursorUpdatedAt: cursor?.updatedAtIso,
        cursorId: cursor?.id,
      });
      sqlTreatmentsCursorRef.current = res.nextCursor;
      setTreatmentsHasMore(res.hasMore);
      if (res.treatments.length > 0) {
        setTreatments((prev) => mergeById(prev, res.treatments));
      }
    } catch {
      // ignore gracefully when offline
    } finally {
      setLoadingMoreTreatments(false);
    }
  }, [firebaseUser, loadingMoreTreatments, treatmentsHasMore]);

  const searchTreatmentsCloud = useCallback(
    async (term: string): Promise<Treatment[]> => {
      const q = term.trim();
      if (!q || !firebaseUser?.emailVerified) return [];
      try {
        const list = await searchTreatmentsSqlApi(q, 100);
        if (list.length > 0) {
          setTreatments((prev) => mergeById(list, prev));
        }
        return list;
      } catch {
        return [];
      }
    },
    [firebaseUser]
  );

  const loadMoreFinancialsCloud = useCallback(async () => {
    if (!firebaseUser?.emailVerified || loadingMoreFinancials || !financialsHasMore) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setLoadingMoreFinancials(true);
    try {
      const cursor = sqlFinancialsCursorRef.current;
      const res = await fetchFinancialsPageSql({
        limit: 150,
        cursorUpdatedAt: cursor?.updatedAtIso,
        cursorId: cursor?.id,
      });
      sqlFinancialsCursorRef.current = res.nextCursor;
      setFinancialsHasMore(res.hasMore);
      if (res.financials.length > 0) {
        setFinancials((prev) =>
          mergeById(
            prev,
            res.financials.map((f) => unpackFinancialItem(f))
          )
        );
      }
    } catch {
      // ignore gracefully when offline
    } finally {
      setLoadingMoreFinancials(false);
    }
  }, [firebaseUser, loadingMoreFinancials, financialsHasMore]);

  const searchFinancialsCloud = useCallback(
    async (term: string): Promise<FinancialItem[]> => {
      const q = term.trim();
      if (!q || !firebaseUser?.emailVerified) return [];
      try {
        const list = await searchFinancialsSqlApi(q, 100);
        const unpacked = list.map((f) => unpackFinancialItem(f));
        if (unpacked.length > 0) {
          setFinancials((prev) => mergeById(unpacked, prev));
        }
        return unpacked;
      } catch {
        return [];
      }
    },
    [firebaseUser]
  );

  // Hybrid Caller ID lookup: <1ms local RAM + IndexedDB phone_directory, plus <15ms 5M-row Cloud SQL server verification
  const lookupCallerByPhone = useCallback(
    async (
      rawPhone: string
    ): Promise<{
      patients: Patient[];
      source: 'local' | 'server' | 'none';
      latencyMs: number;
      debtByPatientId: Record<string, { treatmentDebt: number; financialDebt: number; totalDebt: number }>;
      nextAppointmentByPatientId: Record<
        string,
        { dateKey: string; time: string; doctorName: string; reason: string }
      >;
    }> => {
      const started = performance.now();
      const suffix = normalizePhoneSuffixKey(rawPhone);
      if (suffix.length < 4) {
        return {
          patients: [],
          source: 'none',
          latencyMs: 0,
          debtByPatientId: {},
          nextAppointmentByPatientId: {},
        };
      }

      // 1) Instant local match (RAM + IndexedDB phone_directory)
      const localMap = new Map<string, Patient>();
      for (const p of patients) {
        const k1 = normalizePhoneSuffixKey(p.phone);
        const k2 = normalizePhoneSuffixKey(p.secondaryPhone || '');
        if ((k1 && k1.includes(suffix)) || (k2 && k2.includes(suffix))) {
          localMap.set(p.id, p);
        }
      }
      if (suffix.length >= 7) {
        const idbHits = await idbLookupCallerByPhone(rawPhone);
        for (const hit of idbHits) {
          if (!localMap.has(hit.id)) {
            localMap.set(hit.id, {
              id: hit.id,
              fileNumber: hit.fileNumber,
              fullName: hit.fullName,
              phone: hit.phone,
              secondaryPhone: hit.secondaryPhone,
              familyRelation: hit.familyRelation,
              nationalId: '',
              birthYear: '',
              medicalAlerts: hit.medicalAlerts || '',
              notes: '',
              createdByUid: '',
            });
          }
        }
      }

      const localMatches = Array.from(localMap.values());
      const canHitServer =
        Boolean(firebaseUser?.emailVerified) &&
        (typeof navigator === 'undefined' || navigator.onLine);

      // 2) Verify & enrich against 5M-row Cloud SQL server (exact live debt + next appointment + full clinic directory)
      if (canHitServer && suffix.length >= 7) {
        try {
          const res = await lookupCallerByPhoneSqlApi(rawPhone);
          if (res.patients.length > 0) {
            setPatients((prev) => mergeById(res.patients, prev));
            void idbUpsertPatientsLocalCache(res.patients, _actorUidProp);
            return {
              patients: res.patients,
              source: 'server',
              latencyMs: Math.max(1, Math.round(performance.now() - started)),
              debtByPatientId: res.debtByPatientId || {},
              nextAppointmentByPatientId: res.nextAppointmentByPatientId || {},
            };
          }
        } catch {
          // Fall back gracefully to local cache when server unreachable
        }
      }

      return {
        patients: localMatches,
        source: localMatches.length > 0 ? 'local' : 'none',
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        debtByPatientId: {},
        nextAppointmentByPatientId: {},
      };
    },
    [patients, firebaseUser]
  );

  // On-demand full patient dossier hydration for 5M+ patient scale (loads all checks/installments/treatments/labs/implants for an opened patient)
  const hydratePatientDossier = useCallback(
    async (
      patientId: string
    ): Promise<{ attachmentsCount?: number; consentsCount?: number } | null> => {
      const cleanId = patientId.trim();
      const owner = firebaseUser?.uid;
      const isActorConsistent = () => {
        const activeOwner = getOutboxActiveOwnerUid();
        return activeOwner !== null && (activeOwner === undefined || activeOwner === owner);
      };
      if (
        !cleanId ||
        !owner ||
        !firebaseUser.emailVerified ||
        !dossierSession.active ||
        !isActorConsistent()
      ) {
        return null;
      }
      let vaultGuard: (() => boolean) | null = null;
      if (cacheScopeProp) {
        try {
          vaultGuard = captureClinicVaultGuard(cacheScopeProp);
        } catch {
          return null;
        }
      }
      const { requests, cache } = dossierSession;
      const token = Symbol();
      requests.set(cleanId, token);
      const isCurrent = () =>
        dossierSession.active &&
        isActorConsistent() &&
        (!vaultGuard || vaultGuard()) &&
        !inFlightPatientWritesRef.current.get(cleanId) &&
        requests.get(cleanId) === token;
      try {
        const before = await idbReadOutboxSnapshot();
        if (!isCurrent() || before.pending || before.blocked || before.unassigned) {
          return null;
        }
        const prior = cache.get(cleanId);
        if (prior && prior.epoch === before.generation && Date.now() - prior.at < 12000) {
          return prior.counts;
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return null;
        }
        const dossier = await fetchPatientDossierSql(cleanId);
        if (!isCurrent() || dossier.patient?.id !== cleanId) {
          return null;
        }
        const groups = [
          dossier.appointments,
          dossier.treatments,
          dossier.financials,
          dossier.labOrders,
          dossier.implants,
        ];
        if (
          groups.some(
            (rows) =>
              !Array.isArray(rows) ||
              rows.some((row) => !row?.id || row.patientId !== cleanId)
          )
        ) {
          return null;
        }
        const after = await idbReadOutboxSnapshot();
        if (
          !isCurrent() ||
          after.pending ||
          after.blocked ||
          after.unassigned ||
          after.generation !== before.generation
        ) {
          return null;
        }
        if (dossier.patient) {
          setPatients((prev) => mergeById(prev, [unpackPatientItem(dossier.patient)]));
        }
        if (dossier.appointments.length) {
          setAppointments((prev) => mergeById(prev, dossier.appointments));
        }
        if (dossier.treatments.length) {
          setTreatments((prev) => mergeById(prev, dossier.treatments));
        }
        if (dossier.financials.length) {
          setFinancials((prev) =>
            mergeById(
              prev,
              dossier.financials.map((f) => unpackFinancialItem(f))
            )
          );
        }
        if (dossier.labOrders.length) {
          setLabOrders((prev) => mergeById(prev, dossier.labOrders));
        }
        if (dossier.implants.length) {
          setImplants((prev) => mergeById(prev, dossier.implants));
        }
        // D20: Do not merge phone-only dossier messages until messages have an explicit patientId link.
        const counts = {
          attachmentsCount: dossier.attachmentsCount,
          consentsCount: dossier.consentsCount,
        };
        cache.set(cleanId, { at: Date.now(), epoch: after.generation, counts });
        return counts;
      } catch {
        return null;
      } finally {
        if (requests.get(cleanId) === token) {
          requests.delete(cleanId);
        }
      }
    },
    [firebaseUser, dossierSession, cacheScopeProp]
  );

  const hasPermission = useCallback(
    (perm: StaffPermission): boolean => {
      if (isAdminUser) {
        return true;
      }
      return activeStaff.permissions.includes(perm);
    },
    [activeStaff, isAdminUser]
  );

  const canEditLockedPrices = isAdminUser || hasPermission('edit_locked_prices');
  const canManageStaffAndBackup =
    isAdminUser || hasPermission('settings_manage') || hasPermission('backup_manage');

  const canAccessModule = useCallback(
    (mod: ModuleId): boolean => {
      if (isAdminUser) return true;
      switch (mod) {
        case 'settings':
          return hasPermission('settings_manage') || hasPermission('backup_manage');
        case 'inventory':
          return hasPermission('inventory_manage');
        case 'finance':
          return hasPermission('finance_view') || hasPermission('finance_manage');
        case 'treatments':
          return hasPermission('treatments_write') || activeStaff.role === 'doctor';
        case 'implant':
          return hasPermission('implant_manage') || activeStaff.role === 'doctor';
        case 'lab':
          return hasPermission('lab_manage') || activeStaff.role === 'doctor';
        case 'marketing':
          return hasPermission('settings_manage') || activeStaff.role === 'secretary';
        default:
          return true;
      }
    },
    [isAdminUser, hasPermission, activeStaff.role]
  );

  const resolveSyncConflict = useCallback(
    async (conflictId: string, strategy: 'keep_local' | 'keep_server') => {
      const target = syncConflicts.find((c) => c.id === conflictId);
      if (!target || !target.ownerUid || target.ownerUid !== currentQueueOwner()) throw new Error('CONFLICT_OWNER_REQUIRED');
      if (strategy === 'keep_server') {
        const freshBoot = await fetchSqlBootstrap({offlineDirectory: true});
        const remote = findConflictVersion(freshBoot, target.entityType, target.entityId);
        if (!remote || !target.serverUpdatedAt || remote.updatedAtIso !== target.serverUpdatedAt ||
            target.ownerUid !== currentQueueOwner()) {
          showSecurityAlert('نسخهٔ سرور تغییر کرده یا در دسترس نیست. تعارض حفظ شد.');
          throw new Error('CONFLICT_REVIEW_REQUIRED');
        }
        applySqlBootstrap(freshBoot, await idbReadOutbox(true));
        await idbRemoveConflict(conflictId);
        setSyncConflicts(await idbReadConflicts());
        showCommittedNotice('پذیرش نسخه سرور', target.title, 'update');
        return;
      }

      const entityType = target.entityType as Parameters<typeof upsertSqlEntity>[0];
      const latestExpected = target.serverUpdatedAt;
      if (!latestExpected) throw new Error('CONFLICT_VERSION_REQUIRED');
      const rev = await upsertSqlEntity(entityType, target.localPayload, 'resolve-' + target.id, latestExpected);
      if (rev.ok !== true || !rev.revision) throw new Error('UNCONFIRMED_WRITE');
      lastSqlRevisionRef.current = rev.revision;
      lastSqlSyncTimeRef.current = rev.serverTime;
      await idbRemoveConflict(conflictId);
      setSyncConflicts(await idbReadConflicts());
      const freshBoot = await fetchSqlBootstrap({offlineDirectory: true}).catch(() => null);
      if (freshBoot) applySqlBootstrap(freshBoot, await idbReadOutbox(true));
      showCommittedNotice('اعمال نسخه محلی به سرور', target.title, 'update');
    },
    [syncConflicts, applySqlBootstrap, showCommittedNotice, showSecurityAlert]
  );

  const assertCanEditExisting = useCallback(
    (actionLabel: string): boolean => {
      if (strictAdminOnlyEdit && !isAdminUser) {
        showSecurityAlert(
          `تغییر و ویرایش (${actionLabel}) قفل است — فقط مدیر کلینیک (دکتر مهدی امیری) مجاز است.`
        );
        return false;
      }
      return true;
    },
    [strictAdminOnlyEdit, isAdminUser, showSecurityAlert]
  );

  const assertCanDelete = useCallback(
    (actionLabel: string): boolean => {
      if (!isAdminUser) {
        showSecurityAlert(
          `حذف (${actionLabel}) قفل است — فقط مدیر کلینیک مجاز به باز کردن قفل حذف است.`
        );
        return false;
      }
      return true;
    },
    [isAdminUser, showSecurityAlert]
  );

  const refreshArchivedPatients = useCallback(async () => {
    if (!isAdminUser) return;
    if (firebaseUser?.emailVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const rows = await fetchArchivedPatientsSql();
        setArchivedPatients((prev) => {
          const map = new Map<string, Patient>();
          prev.forEach((p) => map.set(p.id, p));
          rows.forEach((p) => map.set(p.id, p));
          return Array.from(map.values());
        });
      } catch {
        // ignore if offline or endpoint unreachable
      }
    }
  }, [isAdminUser, firebaseUser]);

  useEffect(() => {
    if (authReady && firebaseUser?.emailVerified && isAdminUser) {
      void refreshArchivedPatients();
    }
  }, [authReady, firebaseUser, isAdminUser, refreshArchivedPatients]);

  const restoreArchivedPatient = useCallback(
    async (id: string) => {
      if (!isAdminUser) {
        showSecurityAlert('بازگردانی پرونده از بایگانی فقط توسط مدیر کلینیک مجاز است.');
        return;
      }
      const target = archivedPatients.find((p) => p.id === id);
      if (!target) return;

      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'بایگانی و امنیت پرونده',
        actionTitle: `بازگردانی پرونده بیمار (${target.fullName})`,
        summaryText: `شماره پرونده: ${target.fileNumber} · موبایل: ${toPersianDigits(target.phone)}`,
        fields: [
          { label: 'نام بیمار', afterValue: target.fullName },
          { label: 'شماره پرونده', afterValue: target.fileNumber },
          { label: 'وضعیت جدید', beforeValue: 'بایگانی محافظت‌شده', afterValue: 'فعال در لیست بیماران', isChanged: true },
        ],
      });

      const restored: Patient = { ...target };
      delete restored.archivedAt;

      setArchivedPatients((prev) => prev.filter((p) => p.id !== id));
      setPatients((prev) => mergeById(prev, [restored]));
      if (typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (typeof c === 'number' ? c + 1 : c));
      }

      if (firebaseUser?.emailVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const res = await restoreArchivedPatientSql(id);
          lastSqlRevisionRef.current = res.revision;
          lastSqlSyncTimeRef.current = res.serverTime;
        } catch {
          // fallback to local + outbox upsert
        }
        if (HAS_FIRESTORE_DB) {
          const rt = await loadFirestoreRuntime();
          if (rt) {
            await rt.fs.setDoc(rt.fs.doc(rt.db, 'clinics', CLINIC_ID, 'patients', restored.id), {
              ...restored,
              clinicId: CLINIC_ID,
              staffEmails: getStaffEmails(),
              updatedAt: rt.fs.serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    },
    [
      isAdminUser,
      archivedPatients,
      firebaseUser,
      totalCloudPatients,
      getStaffEmails,
      requestTwoStepConfirmation,
      showSecurityAlert,
    ]
  );

  const setStrictAdminOnlyEdit = useCallback(
    async (enabled: boolean) => {
      if (!isAdminUser) {
        showSecurityAlert('تغییر تنظیمات قفل ویرایش فقط توسط مدیر کلینیک مجاز است.');
        return;
      }
      const nextPrefs: ReminderPrefs = {
        ...reminderPrefs,
        securityLock: {
          ...reminderPrefs.securityLock,
          strictAdminOnlyEdit: enabled,
          lockPatientFileDelete: true,
          autoBackupBeforeDelete: true,
        },
      };
      setReminderPrefs(nextPrefs);
      if (firebaseUser?.emailVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const rev = await updateSqlCatalogs({ reminderPrefs: nextPrefs });
          lastSqlRevisionRef.current = rev.revision;
          lastSqlSyncTimeRef.current = rev.serverTime;
        } catch {
          // ignore if offline
        }
      }
    },
    [isAdminUser, reminderPrefs, firebaseUser, showSecurityAlert]
  );

  const ENTITY_TYPE_MAP: Record<
    string,
    Parameters<typeof upsertSqlEntity>[0]
  > = useMemo(
    () => ({
      patients: 'patient',
      appointments: 'appointment',
      treatments: 'treatment',
      labOrders: 'labOrder',
      implants: 'implant',
      financials: 'financial',
      inventory: 'inventory',
      messages: 'message',
      reminders: 'reminder',
      staff: 'staff',
    }),
    []
  );

  const writeDocCloud = useCallback(
    async (
      colName: string,
      id: string,
      data: Record<string, unknown>,
      isNew: boolean
    ): Promise<'ok' | 'offline_queued' | 'conflict' | 'forbidden' | 'storage_failed'> => {
      const storageFailure = () => {
        setHasPendingCloudWrites(false);
        showSecurityAlert('ثبت در صف دستگاه ناموفق بود. پیش از تکرار، وضعیت سرور را بررسی کنید.');
        return 'storage_failed' as const;
      };
      const sqlType = ENTITY_TYPE_MAP[colName];
      const capturedExpectedUpdatedAt = sqlType
        ? (typeof data.updatedAtIso === 'string' && data.updatedAtIso.trim()
            ? data.updatedAtIso.trim()
            : sqlType === 'financial' ? undefined : getRecordedEntityUpdatedAt(sqlType, id))
        : undefined;
      if (!firebaseUser || !firebaseUser.emailVerified) {
        if (sqlType) {
          if (!await enqueueOwned(firebaseUser?.uid, {
            id: `${sqlType}:${id}`,
            method: 'UPSERT',
            entityType: sqlType,
            entityId: id,
            expectedUpdatedAt: capturedExpectedUpdatedAt,
            payload: { ...data, id },
            createdAt: Date.now(),
          })) return storageFailure();
          void refreshOutboxCount();
          return 'offline_queued';
        }
        return 'ok';
      }

      setHasPendingCloudWrites(true);
      let outcome: 'ok' | 'offline_queued' = 'ok';

      // 1. Write to Cloud SQL (authoritative relational sync across all clinic staff & platforms)
      if (sqlType) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (!await enqueueOwned(firebaseUser?.uid, {
            id: `${sqlType}:${id}`,
            method: 'UPSERT',
            entityType: sqlType,
            entityId: id,
            expectedUpdatedAt: capturedExpectedUpdatedAt,
            payload: { ...data, id },
            createdAt: Date.now(),
          })) return storageFailure();
          void refreshOutboxCount();
          outcome = 'offline_queued';
        } else {
          const operationKey = genId('upsert');
          try {
            const rev = await upsertSqlEntity(sqlType, { ...data, id }, operationKey, capturedExpectedUpdatedAt);
            if (rev.ok !== true || !rev.revision) throw new Error('UNCONFIRMED_WRITE');
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (err instanceof SqlConflictError) {
              const conflictItem = await buildConflictRecord({
                entityType: sqlType,
                entityId: id,
                localPayload: { ...data, id },
                localExpectedUpdatedAt: capturedExpectedUpdatedAt,
                err,
              });
              await idbUpsertConflict(conflictItem);
              setSyncConflicts(await idbReadConflicts());
              showSecurityAlert('تعارض همگام‌سازی ثبت شد — صندوق تعارض را بررسی کنید.');
              setHasPendingCloudWrites(false);
              return 'conflict';
            }
            if (err instanceof SqlForbiddenError) {
              showSecurityAlert(err.message);
              // Pull authoritative state from PostgreSQL so rejected/conflicting local state rolls back cleanly
              void fetchSqlBootstrap({offlineDirectory: true})
                .then(async (freshBoot) => applySqlBootstrap(freshBoot, await idbReadOutbox(true)))
                .catch(() => {});
              setHasPendingCloudWrites(false);
              return 'forbidden';
            }
            if (!await enqueueOwned(firebaseUser?.uid, {
              id: `${sqlType}:${id}`,
              idempotencyKey: operationKey,
            method: 'UPSERT',
              entityType: sqlType,
              entityId: id,
              expectedUpdatedAt: capturedExpectedUpdatedAt,
              payload: { ...data, id },
              createdAt: Date.now(),
            })) return storageFailure();
            if (latestSnapshotRef.current) {
              void idbWriteSnapshot(latestSnapshotRef.current, _actorUidProp);
            }
            const isStaticPagesHost =
              typeof window !== 'undefined' &&
              window.location.hostname.endsWith('.github.io');
            if (!isStaticPagesHost) {
              showSecurityAlert('ارتباط سرور موقتاً برقرار نشد — تغییر در حافظه امن دستگاه و صف همگام‌سازی ذخیره شد.');
            }
            void refreshOutboxCount();
            outcome = 'offline_queued';
          }
        }
      }

      // Collection is a single relational operation. Never mirror just the receipt.
      if (HAS_FIRESTORE_DB && !data.collectionRequest) {
        const rt = await loadFirestoreRuntime();
        if (rt) {
          const { db: firestoreDb, fs } = rt;
          const { id: _omitId, ...cleanData } = data;
          const path = `clinics/${CLINIC_ID}/${colName}/${id}`;
          const ref = fs.doc(firestoreDb, 'clinics', CLINIC_ID, colName, id);
          const opPromise = isNew
            ? fs.setDoc(ref, {
                ...cleanData,
                clinicId: CLINIC_ID,
                staffEmails: getStaffEmails(),
                createdAt: fs.serverTimestamp(),
                updatedAt: fs.serverTimestamp(),
              })
            : fs.updateDoc(ref, {
                ...cleanData,
                staffEmails: getStaffEmails(),
                updatedAt: fs.serverTimestamp(),
              });

          const guarded = opPromise.catch((err) => {
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            console.warn(`Cloud mirror notice (${path}):`, err instanceof Error ? err.message : err);
          });

          if (typeof navigator === 'undefined' || navigator.onLine) {
            await Promise.race([
              guarded,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
            ]);
          }
        }
      }
      setHasPendingCloudWrites(false);
      return outcome;
    },
    [firebaseUser, getStaffEmails, ENTITY_TYPE_MAP, refreshOutboxCount, buildConflictRecord, showSecurityAlert, applySqlBootstrap]
  );

  const deleteDocCloud = useCallback(
    async (colName: string, id: string): Promise<boolean> => {
      if (!isAdminUser) {
        showSecurityAlert('حذف فقط توسط مدیر کلینیک مجاز است.');
        return false;
      }
      const sqlType = ENTITY_TYPE_MAP[colName];
      if (!firebaseUser || !firebaseUser.emailVerified) {
        if (sqlType) {
          await requireQueued(firebaseUser?.uid, {
            id: `del:${sqlType}:${id}`,
            method: 'DELETE',
            entityType: sqlType,
            entityId: id,
            payload: { id },
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
        return true;
      }

      setHasPendingCloudWrites(true);
      if (sqlType) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await requireQueued(firebaseUser?.uid, {
            id: `del:${sqlType}:${id}`,
            method: 'DELETE',
            entityType: sqlType,
            entityId: id,
            payload: { id },
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        } else {
          try {
            const rev = await deleteSqlEntity(sqlType, id);
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (
              err instanceof SqlDeleteLockedError ||
              err instanceof SqlForbiddenError ||
              err instanceof SqlConflictError
            ) {
              showSecurityAlert(err.message);
              setHasPendingCloudWrites(false);
              return false;
            }
            await requireQueued(firebaseUser?.uid, {
              id: `del:${sqlType}:${id}`,
              method: 'DELETE',
              entityType: sqlType,
              entityId: id,
              payload: { id },
              createdAt: Date.now(),
            });
            void refreshOutboxCount();
          }
        }
      }

      if (HAS_FIRESTORE_DB && colName !== 'patients') {
        const rt = await loadFirestoreRuntime();
        if (rt) {
          const guarded = rt.fs.deleteDoc(rt.fs.doc(rt.db, 'clinics', CLINIC_ID, colName, id)).catch((err) => {
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            console.warn(`Delete mirror notice (${colName}/${id}):`, err instanceof Error ? err.message : err);
          });

          if (typeof navigator === 'undefined' || navigator.onLine) {
            await Promise.race([
              guarded,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
            ]);
          }
        }
      }
      setHasPendingCloudWrites(false);
      return true;
    },
    [firebaseUser, ENTITY_TYPE_MAP, isAdminUser, showSecurityAlert, refreshOutboxCount]
  );

  const upsertPatient = useCallback(
    async (
      input: Omit<Patient, 'id' | 'createdByUid'> & { id?: string },
      options?: { skipConfirmation?: boolean; onSaved?: (outcome: 'ok' | 'offline_queued') => void }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش پرونده بیمار')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = patients.find((p) => p.id === input.id);
      const record: Patient = {
        ...input,
        id: input.id ?? genId('pat'),
        createdByUid: existing?.createdByUid ?? firebaseUser?.uid ?? 'local',
      };

      const fields: PreviewFieldItem[] = [
        {
          label: 'نام و نام خانوادگی',
          beforeValue: existing?.fullName,
          afterValue: record.fullName,
          isChanged: Boolean(existing && existing.fullName !== record.fullName),
        },
        {
          label: 'شماره پرونده',
          beforeValue: existing?.fileNumber,
          afterValue: record.fileNumber,
          isChanged: Boolean(existing && existing.fileNumber !== record.fileNumber),
        },
        {
          label: 'شماره موبایل',
          beforeValue: existing?.phone,
          afterValue: toPersianDigits(record.phone),
          isChanged: Boolean(existing && existing.phone !== record.phone),
        },
        {
          label: 'هشدار پزشکی',
          beforeValue: existing?.medicalAlerts,
          afterValue:
            record.medicalAlerts ||
            (record.medicalHistoryStatus === 'confirmed_none'
              ? 'فاقد سابقه پزشکی (تأییدشده)'
              : record.medicalHistoryStatus === 'needs_doctor_review'
              ? 'نیاز به بررسی پزشک'
              : 'اطلاعات دریافت نشده'),
          isChanged: Boolean(
            existing &&
              (existing.medicalAlerts !== record.medicalAlerts ||
                existing.medicalHistoryStatus !== record.medicalHistoryStatus)
          ),
        },
      ];

      const patTitle = isNew ? `ثبت پرونده بیمار جدید (${record.fullName})` : `ویرایش پرونده بیمار (${record.fullName})`;
      const patSummary = `شماره پرونده: ${record.fileNumber} · موبایل: ${toPersianDigits(record.phone)}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'بیماران',
          actionTitle: patTitle,
          summaryText: patSummary,
          fields,
          deferNotice: true,
        });
      }

      setPatients((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      void idbUpsertPatientsLocalCache([record], _actorUidProp);
      if (isNew && typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (typeof c === 'number' ? c + 1 : c));
      }
      inFlightPatientWritesRef.current.set(
        record.id,
        (inFlightPatientWritesRef.current.get(record.id) ?? 0) + 1
      );
      let writeResult: 'ok' | 'offline_queued' | 'conflict' | 'forbidden' | 'storage_failed';
      try {
        writeResult = await writeDocCloud('patients', record.id, record as unknown as Record<string, unknown>, isNew);
      } finally {
        const nextCount = (inFlightPatientWritesRef.current.get(record.id) ?? 1) - 1;
        if (nextCount <= 0) inFlightPatientWritesRef.current.delete(record.id);
        else inFlightPatientWritesRef.current.set(record.id, nextCount);
      }
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setPatients((prev) => prev.filter((x) => x.id !== record.id));
          void idbRemovePatientLocalCache(record.id, _actorUidProp);
          if (typeof totalCloudPatients === 'number') {
            setTotalCloudPatients((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
          }
        } else if (existing) {
          setPatients((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
          void idbUpsertPatientsLocalCache([existing], _actorUidProp);
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      recordSmartWork({
        kind: 'patient',
        patientId: record.id,
        patientName: record.fullName,
        title: isNew ? `پرونده جدید (${record.fileNumber})` : `ویرایش پرونده (${record.fileNumber})`,
      });
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, patTitle, patSummary, isNew ? 'create' : 'update');
      }
      options?.onSaved?.(writeResult);
      return record;
    },
    [patients, firebaseUser, writeDocCloud, totalCloudPatients, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice]
  );

  const deletePatient = useCallback(
    async (id: string) => {
      if (!assertCanDelete('بایگانی پرونده بیمار')) return;
      const target = patients.find((p) => p.id === id);
      const delPatTitle = `انتقال پرونده بیمار به بایگانی (${target?.fullName || id})`;
      const delPatSummary = `شماره پرونده: ${target?.fileNumber || '—'} · موبایل: ${toPersianDigits(target?.phone || '—')}`;
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'بیماران',
        actionTitle: delPatTitle,
        summaryText: delPatSummary,
        requiresDeletePassword: true,
        isPatientDelete: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.fullName || '—' },
          { label: 'شماره پرونده', afterValue: target?.fileNumber || '—' },
          { label: 'شماره تماس', afterValue: toPersianDigits(target?.phone || '—') },
        ],
      });
      if (!createBackupRef.current) throw new Error('BACKUP_NOT_READY');
      const checkpoint = await createBackupRef.current(`پشتیبان خودکار قبل از بایگانی پرونده ${target?.fullName || id}`);
      if (!checkpoint.serverConfirmed || !checkpoint.localVerified) {
        throw new Error('BACKUP_NOT_CONFIRMED');
      }
      inFlightPatientWritesRef.current.set(
        id,
        (inFlightPatientWritesRef.current.get(id) ?? 0) + 1
      );
      let deletedOk = false;
      try {
        deletedOk = await deleteDocCloud('patients', id);
      } finally {
        const nextCount = (inFlightPatientWritesRef.current.get(id) ?? 1) - 1;
        if (nextCount <= 0) inFlightPatientWritesRef.current.delete(id);
        else inFlightPatientWritesRef.current.set(id, nextCount);
      }
      if (deletedOk) {
        if (target) {
          const archivedRecord: Patient = { ...target, archivedAt: new Date().toISOString() };
          setArchivedPatients((prev) => [archivedRecord, ...prev.filter((x) => x.id !== id)]);
        }
        setPatients((prev) => prev.filter((x) => x.id !== id));
        if (typeof totalCloudPatients === 'number') {
          setTotalCloudPatients((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
        }
        showCommittedNotice(
          'بایگانی پرونده بیمار',
          `${target?.fullName || id} · ${delPatSummary}`,
          'delete'
        );
      }
      await lockDeleteNow();
    },
    [patients, deleteDocCloud, totalCloudPatients, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, showCommittedNotice]
  );

  const upsertAppointment = useCallback(
    async (
      input: Omit<Appointment, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean; onSaved?: (outcome: 'ok' | 'offline_queued') => void }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش نوبت بیمار')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = appointments.find((a) => a.id === input.id);
      const record: Appointment = {
        ...input,
        unitName: input.unitName || existing?.unitName || 'یونیت ۱ (جراحی و ایمپلنت)',
        id: input.id ?? genId('apt'),
        recordedById: existing?.recordedById ?? input.recordedById ?? activeStaff.id,
        recordedByName: existing?.recordedByName ?? input.recordedByName ?? activeStaff.name,
        recordedByRole: existing?.recordedByRole ?? input.recordedByRole ?? activeStaff.role,
      };

      // Shared isomorphic domain invariant (identical to PostgreSQL server rule):
      // enforces valid Jalali date/time, single active appointment per patient per day, and doctor/unit conflict checks
      const sameDayList = appointments.filter((a) => a.dateKey === record.dateKey);
      const domainCheck = checkAppointmentDomainRules(record, sameDayList);
      if (!domainCheck.ok && domainCheck.code === 'CONFLICT_PATIENT_SAME_DAY') {
        throw new Error(`DUPLICATE_SAME_DAY_APPOINTMENT: ${domainCheck.message}`);
      }

      const statusLabels: Record<Appointment['status'], string> = {
        scheduled: 'رزرو شده',
        confirmed: 'تأیید شده',
        arrived: 'ورود به مطب',
        in_progress: 'در حال درمان',
        completed: 'پایان درمان',
        cancelled: 'لغو شده',
        no_show: 'عدم مراجعه',
        waitlist: 'لیست انتظار',
      };

      const fields: PreviewFieldItem[] = [
        {
          label: 'نام بیمار',
          beforeValue: existing?.patientName,
          afterValue: record.patientName,
          isChanged: Boolean(existing && existing.patientName !== record.patientName),
        },
        ...(record.toothPalmer || existing?.toothPalmer
          ? [
              {
                label: 'دندان پالمر',
                beforeValue: existing?.toothPalmer,
                afterValue: record.toothPalmer || 'عمومی',
                isChanged: Boolean(existing && existing.toothPalmer !== record.toothPalmer),
                isToothPalmer: Boolean(record.toothPalmer),
              },
            ]
          : []),
        {
          label: 'درمان / علت مراجعه',
          beforeValue: existing?.reason,
          afterValue: record.reason,
          isChanged: Boolean(existing && existing.reason !== record.reason),
        },
        {
          label: 'پزشک معالج',
          beforeValue: existing?.doctorName,
          afterValue: record.doctorName,
          isChanged: Boolean(existing && existing.doctorName !== record.doctorName),
        },
        {
          label: 'یونیت دندانپزشکی',
          beforeValue: existing?.unitName,
          afterValue: record.unitName || 'یونیت ۱ (جراحی و ایمپلنت)',
          isChanged: Boolean(existing && (existing.unitName || '') !== (record.unitName || '')),
        },
        {
          label: 'تاریخ شمسی نوبت',
          beforeValue: existing ? formatJalaliDisplay(existing.dateKey) : undefined,
          afterValue: formatJalaliDisplay(record.dateKey),
          isChanged: Boolean(existing && existing.dateKey !== record.dateKey),
        },
        {
          label: 'ساعت و مدت',
          beforeValue: existing
            ? `${toPersianDigits(existing.time)} (${toPersianDigits(existing.durationMin)}د)`
            : undefined,
          afterValue: `${toPersianDigits(record.time)} (${toPersianDigits(record.durationMin)}د)`,
          isChanged: Boolean(
            existing && (existing.time !== record.time || existing.durationMin !== record.durationMin)
          ),
        },
        {
          label: 'وضعیت نوبت',
          beforeValue: existing ? statusLabels[existing.status] : undefined,
          afterValue: statusLabels[record.status],
          isChanged: Boolean(existing && existing.status !== record.status),
        },
      ];

      const aptTitle = isNew
        ? `ثبت نوبت جدید برای ${record.patientName}`
        : `ویرایش / جابجایی نوبت ${record.patientName}`;
      const aptSummary = `${formatJalaliDisplay(record.dateKey)} ساعت ${toPersianDigits(record.time)} · ${record.doctorName} · ${record.unitName}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'نوبت‌دهی و تقویم',
          actionTitle: aptTitle,
          summaryText: aptSummary,
          fields,
          deferNotice: true,
        });
      }

      setAppointments((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      const writeResult = await writeDocCloud(
        'appointments',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setAppointments((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setAppointments((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      recordSmartWork({
        kind: 'appointment',
        patientId: record.patientId,
        patientName: record.patientName,
        title: record.reason || 'نوبت جدید',
        dateKey: record.dateKey,
      });
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, aptTitle, aptSummary, isNew ? 'create' : 'update');
      }
      options?.onSaved?.(writeResult);
      return record;
    },
    [appointments, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice, activeStaff]
  );

  const deleteAppointment = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف نوبت بیمار')) return;
      const target = appointments.find((a) => a.id === id);
      const delAptTitle = `حذف نوبت ${target?.patientName || ''}`;
      const delAptSummary = target
        ? `${formatJalaliDisplay(target.dateKey)} ساعت ${toPersianDigits(target.time)} · ${target.doctorName}`
        : 'حذف نوبت از تقویم مطب';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'نوبت‌دهی و تقویم',
        actionTitle: delAptTitle,
        summaryText: delAptSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          ...(target?.toothPalmer
            ? [{ label: 'دندان پالمر', afterValue: target.toothPalmer, isToothPalmer: true }]
            : []),
          { label: 'پزشک و یونیت', afterValue: `${target?.doctorName || ''} · ${target?.unitName || ''}` },
          {
            label: 'تاریخ و ساعت',
            afterValue: target ? `${formatJalaliDisplay(target.dateKey)} — ${toPersianDigits(target.time)}` : '—',
          },
        ],
      });
      setAppointments((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('appointments', id);
      if (!deletedOk && target) {
        setAppointments((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
      } else if (deletedOk) {
        showCommittedNotice(delAptTitle, delAptSummary, 'delete');
      }
      await lockDeleteNow();
    },
    [appointments, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, showCommittedNotice]
  );

  const upsertTreatment = useCallback(
    async (
      input: Omit<Treatment, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش درمان و پرونده پالمر')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const prevItem = treatments.find((t) => t.id === input.id);
      if (
        isFinanceMonthLocked(input.dateKey) ||
        (prevItem?.dateKey && isFinanceMonthLocked(prevItem.dateKey))
      ) {
        const lockedKey = isFinanceMonthLocked(input.dateKey)
          ? input.dateKey.slice(0, 7)
          : prevItem!.dateKey.slice(0, 7);
        showSecurityAlert(
          `دوره مالی ${toPersianDigits(lockedKey)} قفل شده است. برای ثبت یا ویرایش، ابتدا قفل ماه را در بخش حسابرسی مالی باز کنید.`
        );
        throw new Error('FINANCE_PERIOD_LOCKED');
      }
      const effectiveRecord: Treatment =
        !isNew && prevItem?.priceLocked && !canEditLockedPrices
          ? {
              ...prevItem,
              paidAmount: input.paidAmount,
              paymentMethod: input.paymentMethod ?? prevItem.paymentMethod,
              notes: input.notes,
            }
          : {
              ...input,
              id: input.id ?? genId('trt'),
              recordedById: prevItem?.recordedById ?? input.recordedById ?? activeStaff.id,
              recordedByName: prevItem?.recordedByName ?? input.recordedByName ?? activeStaff.name,
              recordedByRole: prevItem?.recordedByRole ?? input.recordedByRole ?? activeStaff.role,
              recordedAtIso: prevItem?.recordedAtIso ?? input.recordedAtIso ?? new Date().toISOString(),
            };

      const trtStatusLabels: Record<Treatment['status'], string> = {
        planned: 'طرح درمان',
        in_progress: 'در حال انجام',
        completed: 'تکمیل شده',
      };

      const trtTitle = isNew
        ? `ثبت درمان جدید برای ${effectiveRecord.patientName}`
        : `ویرایش درمان ${effectiveRecord.patientName}`;
      const trtSummary = `${effectiveRecord.title} · مبلغ نهایی: ${formatToman(effectiveRecord.finalPrice)}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'درمان و پرونده پالمر',
          actionTitle: trtTitle,
          summaryText: trtSummary,
          deferNotice: true,
          fields: [
            {
              label: 'نام بیمار',
              beforeValue: prevItem?.patientName,
              afterValue: effectiveRecord.patientName,
              isChanged: Boolean(prevItem && prevItem.patientName !== effectiveRecord.patientName),
            },
            {
              label: 'دندان پالمر',
              beforeValue: prevItem?.toothPalmer,
              afterValue: effectiveRecord.toothPalmer || 'عمومی',
              isChanged: Boolean(prevItem && prevItem.toothPalmer !== effectiveRecord.toothPalmer),
              isToothPalmer: Boolean(effectiveRecord.toothPalmer),
            },
            {
              label: 'عنوان درمان',
              beforeValue: prevItem?.title,
              afterValue: effectiveRecord.title,
              isChanged: Boolean(prevItem && prevItem.title !== effectiveRecord.title),
            },
            {
              label: 'پزشک معالج',
              beforeValue: prevItem?.doctorName,
              afterValue: effectiveRecord.doctorName,
              isChanged: Boolean(prevItem && prevItem.doctorName !== effectiveRecord.doctorName),
            },
            {
              label: 'مبلغ نهایی',
              beforeValue: prevItem ? formatToman(prevItem.finalPrice) : undefined,
              afterValue: formatToman(effectiveRecord.finalPrice),
              isChanged: Boolean(prevItem && prevItem.finalPrice !== effectiveRecord.finalPrice),
            },
            {
              label: 'دریافتی / پرداخت‌شده',
              beforeValue: prevItem ? formatToman(prevItem.paidAmount) : undefined,
              afterValue: formatToman(effectiveRecord.paidAmount),
              isChanged: Boolean(prevItem && prevItem.paidAmount !== effectiveRecord.paidAmount),
            },
            {
              label: 'مرحله درمان',
              beforeValue: prevItem ? trtStatusLabels[prevItem.status] : undefined,
              afterValue: trtStatusLabels[effectiveRecord.status],
              isChanged: Boolean(prevItem && prevItem.status !== effectiveRecord.status),
            },
          ],
        });
      }

      if (!isNew && prevItem?.priceLocked && !canEditLockedPrices) {
        setTreatments((prev) => prev.map((x) => (x.id === effectiveRecord.id ? effectiveRecord : x)));
        const writeResult = await writeDocCloud(
          'treatments',
          effectiveRecord.id,
          { paidAmount: effectiveRecord.paidAmount, notes: effectiveRecord.notes },
          false
        );
        if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
          setTreatments((prev) => prev.map((x) => (x.id === effectiveRecord.id ? prevItem : x)));
          throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
        }
        if (!options?.skipConfirmation) {
          emitWriteNotice(writeResult, trtTitle, trtSummary, 'update');
        }
        return effectiveRecord;
      }
      setTreatments((prev) =>
        isNew ? [effectiveRecord, ...prev] : prev.map((x) => (x.id === effectiveRecord.id ? effectiveRecord : x))
      );
      const writeResult = await writeDocCloud(
        'treatments',
        effectiveRecord.id,
        effectiveRecord as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setTreatments((prev) => prev.filter((x) => x.id !== effectiveRecord.id));
        } else if (prevItem) {
          setTreatments((prev) => prev.map((x) => (x.id === effectiveRecord.id ? prevItem : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      recordSmartWork({
        kind: 'treatment',
        patientId: effectiveRecord.patientId,
        patientName: effectiveRecord.patientName,
        title: effectiveRecord.title,
        toothPalmer: effectiveRecord.toothPalmer,
        amount: effectiveRecord.finalPrice,
        dateKey: effectiveRecord.dateKey,
      });
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, trtTitle, trtSummary, isNew ? 'create' : 'update');
      }
      if (effectiveRecord.discount > 0 && (!prevItem || prevItem.discount !== effectiveRecord.discount)) {
        const gross = Math.max(1, effectiveRecord.basePrice + effectiveRecord.labCost);
        const pct = Math.min(100, Math.round((effectiveRecord.discount / gross) * 100));
        appendFinanceAuditLog({
          staffName: activeStaff?.name || 'کاربر',
          staffRole: activeStaff?.role || 'admin',
          action: 'discount_applied',
          patientName: effectiveRecord.patientName,
          title: effectiveRecord.title,
          amount: effectiveRecord.discount,
          discountPercent: pct,
          reason: effectiveRecord.notes || undefined,
        });
      }
      return effectiveRecord;
    },
    [
      treatments,
      canEditLockedPrices,
      writeDocCloud,
      requestTwoStepConfirmation,
      assertCanEditExisting,
      activeStaff,
      isFinanceMonthLocked,
      emitWriteNotice,
      appendFinanceAuditLog,
    ]
  );

  const deleteTreatment = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف رکورد درمان')) return;
      const target = treatments.find((t) => t.id === id);
      const delTrtTitle = `حذف رکورد درمان ${target?.patientName || ''}`;
      const delTrtSummary = target ? `${target.title} (${formatToman(target.finalPrice)})` : 'حذف درمان';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'درمان و پرونده پالمر',
        actionTitle: delTrtTitle,
        summaryText: delTrtSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          ...(target?.toothPalmer
            ? [{ label: 'دندان پالمر', afterValue: target.toothPalmer, isToothPalmer: true }]
            : []),
          { label: 'عنوان درمان', afterValue: target?.title || '—' },
          { label: 'مبلغ', afterValue: target ? formatToman(target.finalPrice) : '—' },
        ],
      });
      setTreatments((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('treatments', id);
      if (!deletedOk && target) {
        setTreatments((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
      } else if (deletedOk) {
        showCommittedNotice(delTrtTitle, delTrtSummary, 'delete');
      }
      await lockDeleteNow();
    },
    [treatments, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, showCommittedNotice]
  );

  const upsertLabOrder = useCallback(
    async (
      input: Omit<LabOrder, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش سفارش لابراتوار')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = labOrders.find((l) => l.id === input.id);
      const todayKey = getTodayJalaliKey();
      const baseHistory = input.stageHistory ?? existing?.stageHistory ?? [];
      let nextHistory = [...baseHistory];
      if (isNew && nextHistory.length === 0) {
        nextHistory.push({
          stage: input.stage,
          dateKey: input.sendDateKey || todayKey,
        });
      } else if (
        existing &&
        (existing.stage !== input.stage || existing.subStepIndex !== input.subStepIndex)
      ) {
        const alreadyAppended =
          Array.isArray(input.stageHistory) &&
          input.stageHistory.length > (existing.stageHistory?.length ?? 0);
        if (!alreadyAppended) {
          nextHistory.push({
            stage: input.stage,
            dateKey: todayKey,
            isRemake:
              typeof input.remakeCount === 'number' &&
              input.remakeCount > (existing.remakeCount ?? 0),
            note:
              typeof input.remakeCount === 'number' &&
              input.remakeCount > (existing.remakeCount ?? 0)
                ? input.remakeReason
                : undefined,
          });
        }
      }
      const record: LabOrder = {
        ...input,
        id: input.id ?? genId('lab'),
        stageHistory: nextHistory.slice(-20),
      };
      const labStages: Record<LabOrder['stage'], string> = {
        impression: '۱. قالب‌گیری شده',
        sent: '۲. ارسال به لابراتوار',
        try_in: '۳. پرو و امتحان',
        received: '۴. دریافت از لابراتوار',
        delivered: '۵. تحویل نهایی به بیمار',
      };

      const labTitle = isNew
        ? `ثبت سفارش لابراتوار برای ${record.patientName}`
        : `تغییر / ویرایش سفارش لابراتوار ${record.patientName}`;
      const labSummary = `${record.workType} · ${record.labName} · مرحله: ${labStages[record.stage]}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'لابراتوار رفت و برگشت',
          actionTitle: labTitle,
          summaryText: labSummary,
          deferNotice: true,
        fields: [
          {
            label: 'نام بیمار',
            beforeValue: existing?.patientName,
            afterValue: record.patientName,
            isChanged: Boolean(existing && existing.patientName !== record.patientName),
          },
          {
            label: 'دندان پالمر',
            beforeValue: existing?.toothPalmer,
            afterValue: record.toothPalmer,
            isChanged: Boolean(existing && existing.toothPalmer !== record.toothPalmer),
            isToothPalmer: true,
          },
          {
            label: 'نوع پروتز و رنگ',
            beforeValue: existing ? `${existing.workType} (${existing.shade})` : undefined,
            afterValue: `${record.workType} (${record.shade})`,
            isChanged: Boolean(
              existing && (existing.workType !== record.workType || existing.shade !== record.shade)
            ),
          },
          {
            label: 'نام لابراتوار',
            beforeValue: existing?.labName,
            afterValue: record.labName,
            isChanged: Boolean(existing && existing.labName !== record.labName),
          },
          {
            label: 'مرحله لابراتوار',
            beforeValue: existing ? labStages[existing.stage] : undefined,
            afterValue: labStages[record.stage],
            isChanged: Boolean(existing && existing.stage !== record.stage),
          },
          {
            label: 'موعد تحویل',
            beforeValue: existing ? formatJalaliDisplay(existing.dueDateKey) : undefined,
            afterValue: formatJalaliDisplay(record.dueDateKey),
            isChanged: Boolean(existing && existing.dueDateKey !== record.dueDateKey),
          },
          {
            label: 'هزینه لابراتوار',
            beforeValue: existing ? formatToman(existing.cost) : undefined,
            afterValue: formatToman(record.cost),
            isChanged: Boolean(existing && existing.cost !== record.cost),
          },
        ],
      });
      }

      setLabOrders((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      const writeResult = await writeDocCloud(
        'labOrders',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setLabOrders((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setLabOrders((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      recordSmartWork({
        kind: 'lab',
        patientId: record.patientId,
        patientName: record.patientName,
        title: record.workType,
        toothPalmer: record.toothPalmer,
        amount: record.cost,
        dateKey: record.sendDateKey,
      });
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, labTitle, labSummary, isNew ? 'create' : 'update');
      }
      return record;
    },
    [labOrders, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice]
  );

  const deleteLabOrder = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف سفارش لابراتوار')) return;
      const target = labOrders.find((l) => l.id === id);
      const delLabTitle = `حذف سفارش لابراتوار ${target?.patientName || ''}`;
      const delLabSummary = target ? `${target.workType} · ${target.labName}` : 'حذف سفارش لابراتوار';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'لابراتوار رفت و برگشت',
        actionTitle: delLabTitle,
        summaryText: delLabSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          ...(target?.toothPalmer
            ? [{ label: 'دندان پالمر', afterValue: target.toothPalmer, isToothPalmer: true }]
            : []),
          { label: 'کار لابراتوار', afterValue: target?.workType || '—' },
          { label: 'لابراتوار', afterValue: target?.labName || '—' },
        ],
      });
      setLabOrders((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('labOrders', id);
      if (!deletedOk && target) {
        setLabOrders((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
      } else if (deletedOk) {
        showCommittedNotice(delLabTitle, delLabSummary, 'delete');
      }
      await lockDeleteNow();
    },
    [labOrders, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, showCommittedNotice]
  );

  const upsertImplant = useCallback(
    async (
      input: Omit<ImplantCase, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش پرونده ایمپلنت')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = implants.find((i) => i.id === input.id);
      const record: ImplantCase = { ...input, id: input.id ?? genId('imp') };
      const impStages: Record<ImplantCase['stage'], string> = {
        planned: 'برنامه‌ریزی',
        surgery: 'جراحی فیکسچر',
        osseointegration: 'استئواینتگریشن',
        healing: 'بستن هیلینگ',
        impression: 'قالب‌گیری ایمپلنت',
        lab: 'سفارش روکش لابراتوار',
        delivered: 'تحویل نهایی روکش',
      };

      const impTitle = isNew
        ? `ثبت پرونده ایمپلنت جدید (${record.patientName})`
        : `تغییر مرحله / ویرایش ایمپلنت ${record.patientName}`;
      const impSummary = `برند ${record.brand} · مرحله: ${impStages[record.stage]}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'ایمپلنت',
          actionTitle: impTitle,
          summaryText: impSummary,
          deferNotice: true,
          fields: [
            {
              label: 'نام بیمار',
              beforeValue: existing?.patientName,
              afterValue: record.patientName,
              isChanged: Boolean(existing && existing.patientName !== record.patientName),
            },
            {
              label: 'دندان پالمر',
              beforeValue: existing?.toothPalmer,
              afterValue: record.toothPalmer,
              isChanged: Boolean(existing && existing.toothPalmer !== record.toothPalmer),
              isToothPalmer: true,
            },
            {
              label: 'برند فیکسچر',
              beforeValue: existing?.brand,
              afterValue: record.brand,
              isChanged: Boolean(existing && existing.brand !== record.brand),
            },
            ...(record.fixtureBarcode
              ? [
                  {
                    label: 'بارکد فیکسچر',
                    beforeValue: existing?.fixtureBarcode,
                    afterValue: `${record.fixtureBarcode}${record.barcodeCheckedOut ? ' (ثبت خروجی پس از کاشت ✓)' : ''}`,
                    isChanged: Boolean(existing?.fixtureBarcode !== record.fixtureBarcode),
                  },
                ]
              : []),
            {
              label: 'پزشک جراح',
              beforeValue: existing?.doctorName,
              afterValue: record.doctorName,
              isChanged: Boolean(existing && existing.doctorName !== record.doctorName),
            },
            {
              label: 'مرحله فعلی ایمپلنت',
              beforeValue: existing ? impStages[existing.stage] : undefined,
              afterValue: impStages[record.stage],
              isChanged: Boolean(existing && existing.stage !== record.stage),
            },
            {
              label: 'تاریخ هیلینگ / قالب‌گیری',
              beforeValue: existing
                ? `${formatJalaliDisplay(existing.healingDateKey)} / ${formatJalaliDisplay(existing.impressionDateKey)}`
                : undefined,
              afterValue: `${formatJalaliDisplay(record.healingDateKey)} / ${formatJalaliDisplay(record.impressionDateKey)}`,
              isChanged: Boolean(
                existing &&
                  (existing.healingDateKey !== record.healingDateKey ||
                    existing.impressionDateKey !== record.impressionDateKey)
              ),
            },
          ],
        });
      }

      setImplants((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      const writeResult = await writeDocCloud(
        'implants',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setImplants((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setImplants((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      recordSmartWork({
        kind: 'implant',
        patientId: record.patientId,
        patientName: record.patientName,
        title: `ایمپلنت ${record.brand}`,
        toothPalmer: record.toothPalmer,
        amount: record.totalCost,
        dateKey: record.surgeryDateKey,
      });
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, impTitle, impSummary, isNew ? 'create' : 'update');
      }
      return record;
    },
    [implants, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice]
  );

  const deleteImplant = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پرونده ایمپلنت')) return;
      const target = implants.find((i) => i.id === id);
      const delImpTitle = `حذف پرونده ایمپلنت ${target?.patientName || ''}`;
      const delImpSummary = target ? `برند ${target.brand} · ${target.doctorName}` : 'حذف پرونده ایمپلنت';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'ایمپلنت',
        actionTitle: delImpTitle,
        summaryText: delImpSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          ...(target?.toothPalmer
            ? [{ label: 'دندان پالمر', afterValue: target.toothPalmer, isToothPalmer: true }]
            : []),
          { label: 'برند ایمپلنت', afterValue: target?.brand || '—' },
        ],
      });
      setImplants((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('implants', id);
      if (!deletedOk && target) {
        setImplants((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
      } else if (deletedOk) {
        showCommittedNotice(delImpTitle, delImpSummary, 'delete');
      }
      await lockDeleteNow();
    },
    [implants, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, showCommittedNotice]
  );

  const upsertFinancial = useCallback(
    async (
      input: Omit<FinancialItem, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean; collect?: FinancialItem }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش سند مالی / چک / قسط')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = financials.find((f) => f.id === input.id);
      const installment = options?.collect;
      if (installment && (!isNew || !assertCanEditExisting('وصول قسط') || isFinanceMonthLocked(installment.dueDateKey))) {
        throw new Error('FORBIDDEN_COLLECTION');
      }
      const targetDate = input.dueDateKey || input.issueDateKey || getTodayJalaliKey();
      const existingDate = existing?.dueDateKey || existing?.issueDateKey;
      if (
        input.subType !== 'shift_close' &&
        (isFinanceMonthLocked(targetDate) || (existingDate && isFinanceMonthLocked(existingDate)))
      ) {
        const lockedKey = isFinanceMonthLocked(targetDate)
          ? targetDate.slice(0, 7)
          : existingDate!.slice(0, 7);
        showSecurityAlert(
          `دوره مالی ${toPersianDigits(lockedKey)} قفل شده است. برای ثبت یا ویرایش سند در این ماه ابتدا قفل دوره را باز کنید.`
        );
        throw new Error('FINANCE_PERIOD_LOCKED');
      }
      const normalizedAmount = Number.isFinite(Number(input.amount))
        ? Math.round(Number(input.amount))
        : NaN;
      const record: FinancialItem = {
        ...input,
        amount: normalizedAmount,
        id: input.id ?? genId('fin'),
        recordedById: existing?.recordedById ?? input.recordedById ?? activeStaff.id,
        recordedByName: existing?.recordedByName ?? input.recordedByName ?? activeStaff.name,
        recordedByRole: existing?.recordedByRole ?? input.recordedByRole ?? activeStaff.role,
      };
      const finCheck = validateFinancialDomainRules(record);
      if (!finCheck.ok) {
        showSecurityAlert(finCheck.message);
        throw new Error(finCheck.code);
      }
      if (record.subType !== 'shift_close' && record.amount <= 0) {
        showSecurityAlert('مبلغ سند دریافتی / چک / قسط باید بزرگ‌تر از صفر تومان باشد.');
        throw new Error('INVALID_FINANCIAL_AMOUNT_ZERO');
      }
      if (isNew && (record.kind === 'check' || record.kind === 'guarantee_check')) {
        const cleanSayadi = (record.sayadiId || '').replace(/\D/g, '');
        if (cleanSayadi.length === 16) {
          const dupSayadi = financials.find(
            (f) =>
              f.status !== 'returned' &&
              (f.sayadiId || '').replace(/\D/g, '') === cleanSayadi
          );
          if (dupSayadi) {
            showSecurityAlert(
              `شناسه صیادی ${toPersianDigits(cleanSayadi)} قبلاً برای «${dupSayadi.patientName}» ثبت شده است. امکان ثبت تکراری وجود ندارد.`
            );
            throw new Error('DUPLICATE_SAYADI_ID');
          }
        }
        const cleanChkNo = (record.checkNumber || '').trim();
        const cleanBank = (record.bankName || '').trim().toLowerCase();
        if (cleanChkNo && cleanBank) {
          const dupChk = financials.find(
            (f) =>
              (f.kind === 'check' || f.kind === 'guarantee_check') &&
              f.status !== 'returned' &&
              (f.checkNumber || '').trim() === cleanChkNo &&
              (f.bankName || '').trim().toLowerCase() === cleanBank
          );
          if (dupChk) {
            showSecurityAlert(
              `چک شماره ${toPersianDigits(cleanChkNo)} بانک ${record.bankName} قبلاً برای «${dupChk.patientName}» ثبت شده است.`
            );
            throw new Error('DUPLICATE_CHECK_NUMBER');
          }
        }
      }
      const isAlteringSettledReceipt = Boolean(
        existing &&
          existing.status === 'paid' &&
          (existing.kind === 'payment' || existing.kind === 'check') &&
          (existing.amount !== record.amount ||
            existing.status !== record.status ||
            existing.kind !== record.kind)
      );
      const finKindLabels: Record<FinancialItem['kind'], string> = {
        installment: 'قسط بیمار',
        check: 'چک بانکی',
        guarantee_check: 'چک ضمانت',
        payment: 'پرداخت',
        promissory_note: 'سفته',
        expense: 'هزینه مطب',
      };
      const finStatusLabels: Record<FinancialItem['status'], string> = {
        pending: 'در جریان',
        paid: 'وصول و تسویه شده',
        bounced: 'برگشتی',
        returned: 'عودت‌شده',
      };

      const finTitle = isNew
        ? `ثبت ${finKindLabels[record.kind]} برای ${record.patientName}`
        : isAlteringSettledReceipt
        ? `حفاظت ویژه: تغییر سند دریافتی قطعی (${record.patientName})`
        : `تغییر وضعیت / ویرایش ${finKindLabels[record.kind]} (${record.patientName})`;
      const finSummary = `${isAlteringSettledReceipt ? 'هشدار حفاظتی: تغییر رسید قطعی صندوق · ' : ''}${record.title} · مبلغ: ${formatToman(record.amount)} · وضعیت: ${finStatusLabels[record.status]}`;
      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'مالی، چک و اقساط',
        actionTitle: finTitle,
        summaryText: finSummary,
        deferNotice: true,
        fields: [
          {
            label: 'نام بیمار',
            beforeValue: existing?.patientName,
            afterValue: record.patientName,
            isChanged: Boolean(existing && existing.patientName !== record.patientName),
          },
          {
            label: 'نوع سند مالی',
            beforeValue: existing ? finKindLabels[existing.kind] : undefined,
            afterValue: finKindLabels[record.kind],
            isChanged: Boolean(existing && existing.kind !== record.kind),
          },
          {
            label: 'شرح و عنوان',
            beforeValue: existing?.title,
            afterValue: record.title,
            isChanged: Boolean(existing && existing.title !== record.title),
          },
          {
            label: 'مبلغ',
            beforeValue: existing ? formatToman(existing.amount) : undefined,
            afterValue: formatToman(record.amount),
            isChanged: Boolean(existing && existing.amount !== record.amount),
          },
          {
            label: 'تاریخ سررسید',
            beforeValue: existing ? formatJalaliDisplay(existing.dueDateKey) : undefined,
            afterValue: formatJalaliDisplay(record.dueDateKey),
            isChanged: Boolean(existing && existing.dueDateKey !== record.dueDateKey),
          },
          {
            label: 'وضعیت سند',
            beforeValue: existing ? finStatusLabels[existing.status] : undefined,
            afterValue: finStatusLabels[record.status],
            isChanged: Boolean(existing && existing.status !== record.status),
          },
        ],
        });
      }

      const collectionRequest = installment && {
        id: installment.id, paidCount: installment.installmentPaidCount ?? 0,
        dueDateKey: installment.dueDateKey, amount: installment.amount,
        ...(installment.installmentPlanId ? { allocatedAmount: installment.installmentAllocatedAmount ?? 0 } : {}),
      };
      const nextInstallment = installment && collectionRequest
        ? applyCollection(installment, record, collectionRequest) : undefined;
      if (installment) record.receiptForInstallmentId = installment.id;
      const writeResult = await writeDocCloud('financials', record.id,
        collectionRequest ? {...record, collectionRequest} : {...record}, isNew);
      if (writeResult !== 'ok' && writeResult !== 'offline_queued') {
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' :
          writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      if (nextInstallment && writeResult === 'offline_queued') {
        showSecurityAlert('درخواست وصول در صف است. تا تأیید سرور دریافت را تکرار نکنید.');
        throw new Error('COLLECTION_PENDING');
      }
      setFinancials(prev => {
        const next = nextInstallment ? prev.map(x => x.id === nextInstallment.id ? nextInstallment : x) : prev;
        return isNew ? [record, ...next.filter(x => x.id !== record.id)] :
          next.map(x => x.id === record.id ? record : x);
      });
      if (isNew) {
        recordSubmissionFingerprint(
          'financial',
          `${record.kind}|${record.patientId || record.patientName}|${record.amount}|${record.dueDateKey}|${record.title}`
        );
      }
      if (record.kind !== 'expense') {
        recordSmartWork({
          kind: 'financial',
          patientId: record.patientId,
          patientName: record.patientName,
          title: record.title,
          toothPalmer: record.toothPalmer,
          amount: record.amount,
          dateKey: record.dueDateKey,
        });
      }
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, finTitle, finSummary, isNew ? 'create' : 'update');
      }
      let auditAction: FinanceAuditAction | null = null;
      if (record.subType === 'refund' && isNew) {
        auditAction = 'refund_issued';
      } else if (record.subType === 'shift_close' && isNew) {
        auditAction = 'shift_closed';
      } else if (record.status === 'bounced' && existing?.status !== 'bounced') {
        auditAction = 'check_bounced';
      } else if (!isNew && existing && existing.amount !== record.amount) {
        auditAction = 'payment_edited';
      }
      if (auditAction) {
        appendFinanceAuditLog({
          staffName: activeStaff?.name || 'کاربر',
          staffRole: activeStaff?.role || 'admin',
          action: auditAction,
          patientName: record.patientName || 'مطب',
          title: record.title,
          amount:
            auditAction === 'shift_closed'
              ? record.shiftCountedCash ?? record.amount
              : record.amount,
          reason: record.refundReason || record.bounceReason || record.notes || undefined,
        });
      }
      return record;
    },
    [
      financials,
      writeDocCloud,
      requestTwoStepConfirmation,
      assertCanEditExisting,
      activeStaff,
      isFinanceMonthLocked,
      emitWriteNotice,
      appendFinanceAuditLog,
    ]
  );

  const deleteFinancial = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف سند مالی')) return;
      const target = financials.find((f) => f.id === id);
      const targetDate = target?.dueDateKey || target?.issueDateKey;
      if (targetDate && isFinanceMonthLocked(targetDate)) {
        showSecurityAlert(
          `دوره مالی ${toPersianDigits(targetDate.slice(0, 7))} قفل شده است و حذف سند در این ماه مجاز نیست.`
        );
        return;
      }
      const delFinTitle = `حذف سند مالی ${target?.patientName || ''}`;
      const delFinSummary = target ? `${target.title} (${formatToman(target.amount)})` : 'حذف سند مالی';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'مالی، چک و اقساط',
        actionTitle: delFinTitle,
        summaryText: delFinSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          { label: 'عنوان سند', afterValue: target?.title || '—' },
          { label: 'مبلغ', afterValue: target ? formatToman(target.amount) : '—' },
        ],
      });
      setFinancials((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('financials', id);
      if (!deletedOk) {
        if (target) {
          setFinancials((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
        }
        await lockDeleteNow();
        return;
      }
      showCommittedNotice(delFinTitle, delFinSummary, 'delete');
      if (target) {
        appendFinanceAuditLog({
          staffName: activeStaff?.name || 'کاربر',
          staffRole: activeStaff?.role || 'admin',
          action: 'payment_deleted',
          patientName: target.patientName || 'مطب',
          title: target.title,
          amount: target.amount,
          reason: target.notes || undefined,
        });
      }
      await lockDeleteNow();
    },
    [
      financials,
      deleteDocCloud,
      requestTwoStepConfirmation,
      assertCanDelete,
      lockDeleteNow,
      activeStaff,
      isFinanceMonthLocked,
      showCommittedNotice,
      appendFinanceAuditLog,
    ]
  );

  const upsertInventory = useCallback(
    async (
      input: Omit<InventoryItem, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش کالای انبار')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = inventory.find((i) => i.id === input.id);
      const record: InventoryItem = { ...input, id: input.id ?? genId('inv') };
      const invTitle = isNew
        ? `ثبت کالای جدید در انبار (${record.name})`
        : `تغییر موجودی / ویرایش کالای انبار (${record.name})`;
      const invSummary = `موجودی جدید: ${toPersianDigits(record.quantity)} ${record.unit} (حداقل مجاز: ${toPersianDigits(record.minQuantity)})`;

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'انبار و متریال',
          actionTitle: invTitle,
          summaryText: invSummary,
          deferNotice: true,
          fields: [
            {
              label: 'نام کالا / متریال',
              beforeValue: existing?.name,
              afterValue: record.name,
              isChanged: Boolean(existing && existing.name !== record.name),
            },
            {
              label: 'دسته‌بندی',
              beforeValue: existing?.category,
              afterValue: record.category,
              isChanged: Boolean(existing && existing.category !== record.category),
            },
            {
              label: 'موجودی فعلی',
              beforeValue: existing ? `${toPersianDigits(existing.quantity)} ${existing.unit}` : undefined,
              afterValue: `${toPersianDigits(record.quantity)} ${record.unit}`,
              isChanged: Boolean(existing && existing.quantity !== record.quantity),
            },
            {
              label: 'حداقل موجودی (خط آلارم)',
              beforeValue: existing ? toPersianDigits(existing.minQuantity) : undefined,
              afterValue: toPersianDigits(record.minQuantity),
              isChanged: Boolean(existing && existing.minQuantity !== record.minQuantity),
            },
          ],
        });
      }

      setInventory((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      const writeResult = await writeDocCloud(
        'inventory',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setInventory((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setInventory((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, invTitle, invSummary, isNew ? 'create' : 'update');
      }
      return record;
    },
    [inventory, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice]
  );

  const deleteInventory = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف کالای انبار')) return;
      const target = inventory.find((i) => i.id === id);
      const delInvTitle = `حذف کالای انبار (${target?.name || ''})`;
      const delInvSummary = target
        ? `موجودی: ${toPersianDigits(target.quantity)} ${target.unit}`
        : 'حذف از انبار';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'انبار و متریال',
        actionTitle: delInvTitle,
        summaryText: delInvSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام کالا', afterValue: target?.name || '—' },
          { label: 'دسته‌بندی', afterValue: target?.category || '—' },
        ],
      });
      setInventory((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('inventory', id);
      if (!deletedOk) {
        if (target) {
          setInventory((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
        }
        await lockDeleteNow();
        return;
      }
      showCommittedNotice(delInvTitle, delInvSummary, 'delete');
      await lockDeleteNow();
    },
    [
      inventory,
      deleteDocCloud,
      requestTwoStepConfirmation,
      assertCanDelete,
      lockDeleteNow,
      showCommittedNotice,
    ]
  );

  const upsertMessage = useCallback(
    async (
      input: Omit<ClinicMessage, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش پیام')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = messages.find((m) => m.id === input.id);
      const record: ClinicMessage = { ...input, id: input.id ?? genId('msg') };
      const msgTitle = `ارسال و ثبت پیامک برای ${record.targetName}`;
      const msgSummary = record.title;

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'پیام‌ها و اطلاع‌رسانی',
          actionTitle: msgTitle,
          summaryText: msgSummary,
          deferNotice: true,
          fields: [
            { label: 'گیرنده پیام', afterValue: record.targetName },
            { label: 'شماره تماس', afterValue: toPersianDigits(record.targetPhone || '—') },
            { label: 'عنوان پیام', afterValue: record.title },
            { label: 'متن پیامک', afterValue: record.body.slice(0, 80) + (record.body.length > 80 ? '...' : '') },
          ],
        });
      }

      setMessages((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      const writeResult = await writeDocCloud(
        'messages',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setMessages((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setMessages((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      if (!options?.skipConfirmation) {
        emitWriteNotice(writeResult, msgTitle, msgSummary, isNew ? 'create' : 'update');
      }
      return record;
    },
    [messages, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting, emitWriteNotice]
  );

  const deleteMessage = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پیام')) return;
      const target = messages.find((m) => m.id === id);
      const delMsgTitle = `حذف پیام (${target?.title || ''})`;
      const delMsgSummary = target?.targetName || 'حذف پیام';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'پیام‌ها',
        actionTitle: delMsgTitle,
        summaryText: delMsgSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [{ label: 'عنوان پیام', afterValue: target?.title || '—' }],
      });
      setMessages((prev) => prev.filter((x) => x.id !== id));
      const deletedOk = await deleteDocCloud('messages', id);
      if (!deletedOk) {
        if (target) {
          setMessages((prev) => (prev.some((x) => x.id === id) ? prev : [target, ...prev]));
        }
        await lockDeleteNow();
        return;
      }
      showCommittedNotice(delMsgTitle, delMsgSummary, 'delete');
      await lockDeleteNow();
    },
    [
      messages,
      deleteDocCloud,
      requestTwoStepConfirmation,
      assertCanDelete,
      lockDeleteNow,
      showCommittedNotice,
    ]
  );

  const upsertStaff = useCallback(
    async (input: Omit<StaffMember, 'id'> & { id?: string }) => {
      if (!isAdminUser) {
        showSecurityAlert('مدیریت پرسنل و سطح دسترسی فقط توسط مدیر کلینیک مجاز است.');
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const isNew = !input.id;
      const existing = staff.find((s) => s.id === input.id);
      const record: StaffMember = {
        ...input,
        email: input.email.trim().toLowerCase(),
        id: input.id ?? genId('st'),
      };
      const shareLabels: Record<StaffMember['shareModel'], string> = {
        net_half: 'تقسیم به دو پس از کسر لابراتوار',
        fixed: 'دستمزد ثابت هر جراحی/درمان',
        percent: `درصدی (${toPersianDigits(record.sharePercent)}٪)`,
        owner_full: 'مدیر کل و مالک (۱۰۰٪)',
      };
      const staffTitle = isNew
        ? `افزودن پرسنل جدید (${record.name})`
        : `ویرایش مشخصات / سهم ${record.name}`;
      const staffSummary = `${record.email} · مدل سهم: ${shareLabels[record.shareModel]}`;

      await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'پرسنل و سهم پزشک',
        actionTitle: staffTitle,
        summaryText: staffSummary,
        deferNotice: true,
        fields: [
          {
            label: 'نام پرسنل / پزشک',
            beforeValue: existing?.name,
            afterValue: record.name,
            isChanged: Boolean(existing && existing.name !== record.name),
          },
          {
            label: 'جیمیل مجاز ورود',
            beforeValue: existing?.email,
            afterValue: record.email,
            isChanged: Boolean(existing && existing.email !== record.email),
          },
          {
            label: 'مدل سهم‌بندی مالی',
            beforeValue: existing ? shareLabels[existing.shareModel] : undefined,
            afterValue: shareLabels[record.shareModel],
            isChanged: Boolean(
              existing &&
                (existing.shareModel !== record.shareModel ||
                  existing.sharePercent !== record.sharePercent ||
                  existing.fixedSurgeryFee !== record.fixedSurgeryFee)
            ),
          },
        ],
      });

      const nextStaff = isNew
        ? [...staff, record]
        : staff.map((x) => (x.id === record.id ? record : x));
      setStaff(nextStaff);
      const writeResult = await writeDocCloud(
        'staff',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setStaff((prev) => prev.filter((x) => x.id !== record.id));
        } else if (existing) {
          setStaff((prev) => prev.map((x) => (x.id === record.id ? existing : x)));
        }
        throw new Error(writeResult === 'storage_failed' ? 'STORAGE_FAILED' : writeResult === 'conflict' ? 'CONFLICT_STALE_VERSION' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      emitWriteNotice(writeResult, staffTitle, staffSummary, isNew ? 'create' : 'update');
      if (HAS_FIRESTORE_DB && firebaseUser && firebaseUser.emailVerified) {
        const rt = await loadFirestoreRuntime();
        if (rt) {
          await rt.fs.setDoc(rt.fs.doc(rt.db, 'staffLookup', record.email), {
            clinicId: CLINIC_ID,
            email: record.email,
            role: record.role,
            active: record.active,
            updatedAt: rt.fs.serverTimestamp(),
          }).catch((err) => {
            console.warn('[staff-sync] firestore staffLookup upsert failed:', err instanceof Error ? err.message : String(err));
          });
        }
      }
      return record;
    },
    [
      staff,
      firebaseUser,
      writeDocCloud,
      requestTwoStepConfirmation,
      isAdminUser,
      showSecurityAlert,
      emitWriteNotice,
    ]
  );

  const deleteStaff = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پرسنل مطب')) return;
      const target = staff.find((s) => s.id === id);
      const delStaffTitle = `حذف دسترسی پرسنل (${target?.name || ''})`;
      const delStaffSummary = target?.email || 'حذف پرسنل از لیست مجاز';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'تنظیمات پرسنل',
        actionTitle: delStaffTitle,
        summaryText: delStaffSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [
          { label: 'نام پرسنل', afterValue: target?.name || '—' },
          { label: 'جیمیل', afterValue: target?.email || '—' },
        ],
      });
      setStaff((prev) => prev.filter((x) => x.id !== id));
      if (target && isAdminUser) {
        const deletedOk = await deleteDocCloud('staff', id);
        if (!deletedOk) {
          setStaff((prev) => (prev.some((x) => x.id === id) ? prev : [...prev, target]));
          await lockDeleteNow();
          return;
        }
        showCommittedNotice(delStaffTitle, delStaffSummary, 'delete');
        if (HAS_FIRESTORE_DB) {
          const rt = await loadFirestoreRuntime();
          if (rt) {
            await rt.fs.deleteDoc(rt.fs.doc(rt.db, 'staffLookup', target.email.toLowerCase())).catch((err) => {
              console.warn('[staff-sync] firestore staffLookup delete failed:', err instanceof Error ? err.message : String(err));
            });
          }
        }
      }
      await lockDeleteNow();
    },
    [
      staff,
      deleteDocCloud,
      requestTwoStepConfirmation,
      assertCanDelete,
      isAdminUser,
      lockDeleteNow,
      showCommittedNotice,
    ]
  );

  const updateClinicCatalogs = useCallback(
    async (patch: {
      clinicName?: string;
      services?: ServiceCatalogItem[];
      labs?: LabCatalogItem[];
      reminderPrefs?: ReminderPrefs;
    }) => {
      const removedService = Boolean(
        patch.services && services.some((s) => !patch.services!.some((n) => n.id === s.id))
      );
      const removedLab = Boolean(
        patch.labs && labs.some((l) => !patch.labs!.some((n) => n.id === l.id))
      );
      const isCatalogDeletion = removedService || removedLab;

      if (isCatalogDeletion) {
        if (!assertCanDelete('حذف از لیست خدمات یا لابراتوارها')) return;
      } else {
        if (!assertCanEditExisting('تنظیمات و کاتالوگ کلینیک')) return;
      }

      const prevClinicName = clinicName;
      const prevServices = services;
      const prevLabs = labs;
      const prevPrefs = reminderPrefs;

      const nextName = patch.clinicName ?? clinicName;
      const nextServices = patch.services ?? services;
      const nextLabs = patch.labs ?? labs;
      const nextPrefs: ReminderPrefs = patch.reminderPrefs
        ? {
            ...patch.reminderPrefs,
            securityLock: {
              ...reminderPrefs.securityLock,
              ...patch.reminderPrefs.securityLock,
              deletePasswordHash:
                patch.reminderPrefs.securityLock?.deletePasswordHash ??
                reminderPrefs.securityLock?.deletePasswordHash,
              deletePasswordSalt:
                patch.reminderPrefs.securityLock?.deletePasswordSalt ??
                reminderPrefs.securityLock?.deletePasswordSalt,
            },
          }
        : reminderPrefs;

      const fields: PreviewFieldItem[] = [];
      if (patch.clinicName !== undefined && patch.clinicName !== clinicName) {
        fields.push({
          label: 'نام کلینیک',
          beforeValue: clinicName,
          afterValue: patch.clinicName,
          isChanged: true,
        });
      }
      if (patch.services !== undefined) {
        fields.push({
          label: 'تعداد خدمات و تعرفه‌ها',
          beforeValue: `${toPersianDigits(services.length)} خدمت`,
          afterValue: `${toPersianDigits(patch.services.length)} خدمت`,
          isChanged: services.length !== patch.services.length,
        });
      }
      if (patch.labs !== undefined) {
        fields.push({
          label: 'لیست لابراتوارهای طرف قرارداد',
          beforeValue: `${toPersianDigits(labs.length)} لابراتوار`,
          afterValue: `${toPersianDigits(patch.labs.length)} لابراتوار`,
          isChanged: labs.length !== patch.labs.length,
        });
      }
      if (patch.reminderPrefs !== undefined) {
        fields.push({
          label: 'تنظیمات روزهای یادآوری و امنیت',
          beforeValue: `نوبت: ${toPersianDigits(reminderPrefs.appointmentDaysBefore)} روز · چک: ${toPersianDigits(reminderPrefs.checkDaysBefore)} روز · لابراتوار: ${toPersianDigits(reminderPrefs.labDaysBefore)} روز`,
          afterValue: `نوبت: ${toPersianDigits(patch.reminderPrefs.appointmentDaysBefore)} روز · چک: ${toPersianDigits(patch.reminderPrefs.checkDaysBefore)} روز · لابراتوار: ${toPersianDigits(patch.reminderPrefs.labDaysBefore)} روز`,
          isChanged: true,
        });
      }

      const catTitle = isCatalogDeletion
        ? 'حذف آیتم از کاتالوگ خدمات یا لابراتوارها'
        : 'تغییر در تعرفه‌ها، لابراتوارها یا تنظیمات یادآوری';
      const catSummary = `اعمال تغییر سراسری در کاتالوگ ${nextName}`;

      await requestTwoStepConfirmation({
        kind: isCatalogDeletion ? 'delete' : 'update',
        moduleLabel: 'تنظیمات و تعرفه‌های کلینیک',
        actionTitle: catTitle,
        summaryText: catSummary,
        requiresDeletePassword: isCatalogDeletion,
        deferNotice: true,
        fields:
          fields.length > 0
            ? fields
            : [{ label: 'تنظیمات کلینیک', afterValue: nextName }],
      });

      if (patch.clinicName !== undefined) setClinicName(nextName);
      if (patch.services !== undefined) setServices(nextServices);
      if (patch.labs !== undefined) setLabs(nextLabs);
      if (patch.reminderPrefs !== undefined) setReminderPrefs(nextPrefs);

      let writeOutcome: 'ok' | 'offline_queued' = 'ok';

      if (isAdminUser) {
        const cleanSqlPrefs = patch.reminderPrefs
          ? (() => {
              const { customReminders: _drop, ...rest } = nextPrefs;
              return rest;
            })()
          : undefined;
        const catalogPayload = {
          clinicName: patch.clinicName,
          services: patch.services,
          labs: patch.labs,
          reminderPrefs: cleanSqlPrefs,
        };
        if (
          !firebaseUser ||
          !firebaseUser.emailVerified ||
          (typeof navigator !== 'undefined' && !navigator.onLine)
        ) {
          await requireQueued(firebaseUser?.uid, {
            id: 'catalogs:main',
            method: 'CATALOGS',
            payload: catalogPayload,
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
          writeOutcome = 'offline_queued';
        } else {
          try {
            const rev = await updateSqlCatalogs(catalogPayload);
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (err instanceof SqlForbiddenError) {
              setClinicName(prevClinicName);
              setServices(prevServices);
              setLabs(prevLabs);
              setReminderPrefs(prevPrefs);
              showSecurityAlert('ذخیره تنظیمات کاتالوگ توسط سرور رد شد (دسترسی غیرمجاز).');
              if (isCatalogDeletion) {
                await lockDeleteNow();
              }
              throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
            }
            await requireQueued(firebaseUser?.uid, {
              id: 'catalogs:main',
              method: 'CATALOGS',
              payload: catalogPayload,
              createdAt: Date.now(),
            });
            void refreshOutboxCount();
            writeOutcome = 'offline_queued';
          }
          if (HAS_FIRESTORE_DB) {
            try {
              const rt = await loadFirestoreRuntime();
              if (rt) {
                await rt.fs.updateDoc(rt.fs.doc(rt.db, 'clinics', CLINIC_ID), {
                  clinicName: nextName,
                  staffEmails: getStaffEmails(),
                  servicesJson: JSON.stringify(nextServices),
                  labsJson: JSON.stringify(nextLabs),
                  reminderPrefsJson: JSON.stringify(nextPrefs),
                  updatedAt: rt.fs.serverTimestamp(),
                });
              }
            } catch (err) {
              console.warn('Catalog mirror notice:', err instanceof Error ? err.message : err);
            }
          }
        }
      }
      emitWriteNotice(
        writeOutcome,
        catTitle,
        catSummary,
        isCatalogDeletion ? 'delete' : 'update'
      );
      if (isCatalogDeletion) {
        await lockDeleteNow();
      }
    },
    [
      clinicName,
      services,
      labs,
      reminderPrefs,
      firebaseUser,
      isAdminUser,
      getStaffEmails,
      requestTwoStepConfirmation,
      assertCanEditExisting,
      assertCanDelete,
      lockDeleteNow,
      refreshOutboxCount,
      showSecurityAlert,
      emitWriteNotice,
    ]
  );

  const updateInventoryOps = useCallback(
    async (opsPatch: {
      inventoryMovements?: InventoryMovement[];
      purchaseOrders?: InventoryPurchaseOrder[];
      clinicUnits?: string[];
    }) => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('دسترسی به عملیات انبار و گردش کالا برای این کاربر فعال نیست.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
      let mergedPrefsSnapshot: ReminderPrefs | null = null;
      setReminderPrefs((prev) => {
        const next: ReminderPrefs = {
          ...prev,
          ...(opsPatch.inventoryMovements !== undefined
            ? { inventoryMovements: opsPatch.inventoryMovements.slice(0, 500) }
            : {}),
          ...(opsPatch.purchaseOrders !== undefined
            ? { purchaseOrders: opsPatch.purchaseOrders.slice(0, 200) }
            : {}),
          ...(opsPatch.clinicUnits !== undefined
            ? { clinicUnits: opsPatch.clinicUnits }
            : {}),
        };
        mergedPrefsSnapshot = next;
        return next;
      });
      if (!firebaseUser || !firebaseUser.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await requireQueued(firebaseUser?.uid, {
          id: `invops:${Date.now().toString(36)}`,
          method: 'INVENTORY_OPS',
          payload: opsPatch,
          createdAt: Date.now(),
        });
        void refreshOutboxCount();
        return;
      }
      try {
        const rev = await updateInventoryOpsSqlApi(opsPatch);
        lastSqlRevisionRef.current = rev.revision;
        lastSqlSyncTimeRef.current = rev.serverTime;
      } catch (err) {
        if (!(err instanceof SqlForbiddenError)) {
          await requireQueued(firebaseUser?.uid, {
            id: `invops:${Date.now().toString(36)}`,
            method: 'INVENTORY_OPS',
            payload: opsPatch,
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
      }
      if (isAdminUser && HAS_FIRESTORE_DB && mergedPrefsSnapshot) {
        try {
          const rt = await loadFirestoreRuntime();
          if (rt) {
            const { customReminders: _drop, ...cleanPrefs } = mergedPrefsSnapshot as ReminderPrefs;
            await rt.fs.updateDoc(rt.fs.doc(rt.db, 'clinics', CLINIC_ID), {
              reminderPrefsJson: JSON.stringify(cleanPrefs),
              updatedAt: rt.fs.serverTimestamp(),
            });
          }
        } catch {
          // Firestore mirror best effort
        }
      }
    },
    [hasPermission, showSecurityAlert, firebaseUser, isAdminUser, refreshOutboxCount]
  );

  const queueOfflineOutboxMutation = useCallback(
    async (item: OutboxMutation) => {
      await requireQueued(firebaseUser?.uid, item);
      await refreshOutboxCount();
    },
    [refreshOutboxCount, firebaseUser]
  );

  const updateExtendedOps = useCallback(
    async (opsPatch: {
      staffAttendance?: StaffAttendanceLog[];
      stocktakes?: InventoryStocktakeSession[];
      campaigns?: ClinicCampaignRecord[];
      intradayBlocks?: DoctorIntradayBlock[];
      publicBooking?: ClinicBookingSettings;
      radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
    }) => {
      setReminderPrefs((prev) => ({
        ...prev,
        ...(opsPatch.staffAttendance !== undefined
          ? { staffAttendance: opsPatch.staffAttendance.slice(0, 600) }
          : {}),
        ...(opsPatch.stocktakes !== undefined
          ? { stocktakes: opsPatch.stocktakes.slice(0, 100) }
          : {}),
        ...(opsPatch.campaigns !== undefined
          ? { campaigns: opsPatch.campaigns.slice(0, 150) }
          : {}),
        ...(opsPatch.intradayBlocks !== undefined
          ? { intradayBlocks: opsPatch.intradayBlocks.slice(0, 300) }
          : {}),
        ...(opsPatch.publicBooking !== undefined
          ? { publicBooking: opsPatch.publicBooking }
          : {}),
        ...(opsPatch.radiographyChecks !== undefined
          ? {
              radiographyChecks: Object.fromEntries(
                Object.entries(opsPatch.radiographyChecks).slice(-600)
              ),
            }
          : {}),
      }));

      if (!firebaseUser || !firebaseUser.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await requireQueued(firebaseUser?.uid, {
          id: `extops:${Date.now().toString(36)}`,
          method: 'EXTENDED_OPS',
          payload: opsPatch,
          createdAt: Date.now(),
        });
        void refreshOutboxCount();
        return;
      }

      try {
        const rev = await updateClinicExtendedOpsSqlApi(opsPatch);
        lastSqlRevisionRef.current = rev.revision;
        lastSqlSyncTimeRef.current = rev.serverTime;
      } catch (err) {
        if (err instanceof SqlForbiddenError) {
          showSecurityAlert(err.message);
          void fetchSqlBootstrap({offlineDirectory: true})
            .then(async (freshBoot) => applySqlBootstrap(freshBoot, await idbReadOutbox(true)))
            .catch(() => {});
          return;
        }
        await requireQueued(firebaseUser?.uid, {
          id: `extops:${Date.now().toString(36)}`,
          method: 'EXTENDED_OPS',
          payload: opsPatch,
          createdAt: Date.now(),
        });
        void refreshOutboxCount();
      }
    },
    [firebaseUser, refreshOutboxCount, showSecurityAlert, applySqlBootstrap]
  );

  const confirmAppointmentRadiography = useCallback(
    async (params: {
      appointment: Appointment;
      kind: ImplantRadiographyKind;
      note?: string;
    }) => {
      const { appointment, kind, note } = params;
      if (
        !isAdminUser &&
        !hasPermission('appointments_write') &&
        !hasPermission('patients_write')
      ) {
        showSecurityAlert('دسترسی ثبت تأییدیه رادیوگرافی برای این کاربر فعال نیست.');
        throw new Error('FORBIDDEN_RADIOGRAPHY');
      }
      const todayKey = getTodayJalaliKey();
      const nowTime = getCurrentIranTehranTimeHHMM();
      const nextRecord: ImplantRadiographyCheckRecord = {
        appointmentId: appointment.id,
        appointmentDateKey: appointment.dateKey,
        kind,
        status: 'confirmed',
        confirmedBy: activeStaff?.name || firebaseUser?.email || 'کاربر کلینیک',
        confirmedAtKey: todayKey,
        confirmedAtTime: nowTime,
        note: note?.trim() || undefined,
        updatedAtKey: todayKey,
      };
      const nextChecks: Record<string, ImplantRadiographyCheckRecord> = {
        ...(reminderPrefsRef.current.radiographyChecks ?? {}),
        [appointment.id]: nextRecord,
      };
      await updateExtendedOps({ radiographyChecks: nextChecks });
    },
    [isAdminUser, hasPermission, showSecurityAlert, activeStaff, firebaseUser, updateExtendedOps]
  );

  const postponeAppointmentRadiography = useCallback(
    async (params: {
      appointment: Appointment;
      kind: ImplantRadiographyKind;
      nextFollowupDateKey: string;
      nextFollowupTime: string;
      note?: string;
    }) => {
      const { appointment, kind, nextFollowupDateKey, nextFollowupTime, note } = params;
      if (
        !isAdminUser &&
        !hasPermission('appointments_write') &&
        !hasPermission('patients_write')
      ) {
        showSecurityAlert('دسترسی تغییر زمان یادآور رادیوگرافی برای این کاربر فعال نیست.');
        throw new Error('FORBIDDEN_RADIOGRAPHY');
      }
      const todayKey = getTodayJalaliKey();
      const nextRecord: ImplantRadiographyCheckRecord = {
        appointmentId: appointment.id,
        appointmentDateKey: appointment.dateKey,
        kind,
        status: 'postponed',
        confirmedBy: activeStaff?.name || firebaseUser?.email || 'کاربر کلینیک',
        nextFollowupDateKey,
        nextFollowupTime,
        note: note?.trim() || undefined,
        updatedAtKey: todayKey,
      };
      const nextChecks: Record<string, ImplantRadiographyCheckRecord> = {
        ...(reminderPrefsRef.current.radiographyChecks ?? {}),
        [appointment.id]: nextRecord,
      };
      await updateExtendedOps({ radiographyChecks: nextChecks });
    },
    [isAdminUser, hasPermission, showSecurityAlert, activeStaff, firebaseUser, updateExtendedOps]
  );

  const applyPhysicalStocktake = useCallback(
    async (params: {
      unitName?: string;
      lines: StocktakeCountLine[];
      notes?: string;
    }): Promise<InventoryStocktakeSession> => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('ثبت انبارگردانی نیازمند مجوز انبار است.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
      const changedLines = params.lines.filter((l) => l.variance !== 0);
      const previewVarianceVal = changedLines.reduce((acc, l) => acc + l.varianceValue, 0);
      const stActionTitle = 'تأیید نهایی انبارگردانی فیزیکی';
      const stSummaryText = `محدوده: ${params.unitName || 'کل انبار مطب'} · ${toPersianDigits(changedLines.length)} قلم دارای مغایرت`;
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'انبار و تجهیزات مطب',
        actionTitle: stActionTitle,
        summaryText: stSummaryText,
        deferNotice: true,
        fields: [
          { label: 'بخش / یونیت', afterValue: params.unitName || 'کل انبار مطب' },
          { label: 'تعداد اقلام شمارش‌شده', afterValue: `${toPersianDigits(params.lines.length)} قلم` },
          { label: 'اقلام دارای مغایرت', afterValue: `${toPersianDigits(changedLines.length)} قلم`, isChanged: changedLines.length > 0 },
          { label: 'ارزش مغایرت کل', afterValue: `${formatPersianNumber(Math.abs(previewVarianceVal))} تومان` },
          ...(params.notes ? [{ label: 'توضیحات', afterValue: params.notes }] : []),
        ],
      });
      const today = getTodayJalaliKey();
      const timeStr = getCurrentIranTehranTimeHHMM();
      const newMovements: InventoryMovement[] = [];
      let totalVarianceValueToman = 0;
      let stocktakeOutcome: 'ok' | 'offline_queued' = 'ok';
      let failedStocktakeItems = 0;

      for (const line of params.lines) {
        if (line.variance === 0) continue;
        const item = inventory.find((x) => x.id === line.itemId);
        if (!item) continue;
        const updated =
          line.variance > 0
            ? addInventoryLot(item, {
                lotNumber: item.lotNumber || `ADJ-${today.replace(/\//g, '')}`,
                expiryKey: item.expiryKey || addDaysToJalaliKey(today, 365),
                quantity: line.variance,
                unitCost: item.unitCost,
                unitName: params.unitName || item.location || 'انبار مرکزی',
              })
            : deductInventoryFefo(item, {
                quantity: Math.abs(line.variance),
                unitName: params.unitName,
              }).updatedItem;

        setInventory((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        const writeResult = await writeDocCloud('inventory', updated.id, updated as unknown as Record<string, unknown>, false);
        if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
          failedStocktakeItems += 1;
          setInventory((prev) => prev.map((x) => (x.id === item.id ? item : x)));
          continue;
        }
        if (writeResult === 'offline_queued') stocktakeOutcome = 'offline_queued';
        totalVarianceValueToman += line.varianceValue;
        newMovements.push({
          id: genId('mov'),
          dateKey: today,
          time: timeStr,
          itemId: item.id,
          itemName: item.name,
          type: 'adjust',
          quantityDelta: line.variance,
          balanceBefore: item.quantity,
          balanceAfter: updated.quantity,
          unit: item.unit,
          unitName: params.unitName || item.location || 'انبار مرکزی',
          lotNumber: updated.lotNumber,
          expiryKey: updated.expiryKey,
          unitCost: item.unitCost,
          reason: `انبارگردانی دوره‌ای (${line.note || (line.variance > 0 ? 'کسری معکوس/مازاد' : 'کسری انبار')})`,
          staffName: activeStaff.name,
        });
      }

      if (changedLines.length > 0 && failedStocktakeItems === changedLines.length) {
        throw new Error('CONFLICT_STOCKTAKE_FAILED');
      }

      const session: InventoryStocktakeSession = {
        id: genId('stk'),
        dateKey: today,
        time: timeStr,
        unitScope: params.unitName || 'کل انبار مطب',
        conductedBy: activeStaff.name,
        lines: params.lines,
        totalVarianceValue: totalVarianceValueToman,
        notes: params.notes,
      };

      if (newMovements.length > 0) {
        await updateInventoryOps({
          inventoryMovements: [...newMovements, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500),
        });
      }
      await updateExtendedOps({
        stocktakes: [session, ...(reminderPrefs.stocktakes ?? [])].slice(0, 100),
      });
      emitWriteNotice(stocktakeOutcome, stActionTitle, stSummaryText, 'update');
      return session;
    },
    [
      hasPermission,
      showSecurityAlert,
      requestTwoStepConfirmation,
      inventory,
      activeStaff.name,
      writeDocCloud,
      updateInventoryOps,
      reminderPrefs.inventoryMovements,
      updateExtendedOps,
      reminderPrefs.stocktakes,
      emitWriteNotice,
    ]
  );

  const saveStaffAttendanceLog = useCallback(
    async (input: Omit<StaffAttendanceLog, 'id'> & { id?: string }): Promise<StaffAttendanceLog> => {
      const isNew = !input.id;
      await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'حضور و غیاب پرسنل',
        actionTitle: isNew ? `ثبت تردد پرسنل (${input.staffName})` : `ویرایش تردد پرسنل (${input.staffName})`,
        summaryText: `${formatJalaliDisplay(input.dateKey)} · ورود ${input.clockIn || '—'} / خروج ${input.clockOut || '—'}`,
        fields: [
          { label: 'نام پرسنل', afterValue: input.staffName },
          { label: 'تاریخ', afterValue: formatJalaliDisplay(input.dateKey) },
          { label: 'ساعت ورود', afterValue: input.clockIn ? toPersianDigits(input.clockIn) : '—' },
          { label: 'ساعت خروج', afterValue: input.clockOut ? toPersianDigits(input.clockOut) : '—' },
          { label: 'وضعیت', afterValue: input.status },
        ],
      });
      const record: StaffAttendanceLog = { ...input, id: input.id ?? genId('attlog') };
      const list = reminderPrefs.staffAttendance ?? [];
      const next = list.some((x) => x.id === record.id)
        ? list.map((x) => (x.id === record.id ? record : x))
        : [record, ...list];
      await updateExtendedOps({ staffAttendance: next.slice(0, 600) });
      return record;
    },
    [reminderPrefs.staffAttendance, updateExtendedOps, requestTwoStepConfirmation]
  );

  const addCampaignRecord = useCallback(
    async (input: Omit<ClinicCampaignRecord, 'id'> & { id?: string }): Promise<ClinicCampaignRecord> => {
      await requestTwoStepConfirmation({
        kind: input.id ? 'update' : 'create',
        moduleLabel: 'کمپین و بازاریابی مطب',
        actionTitle: `ثبت و اجرای کمپین (${input.title})`,
        summaryText: `مخاطبان: ${toPersianDigits(input.recipientCount)} نفر · کانال: ${input.channel}`,
        fields: [
          { label: 'عنوان کمپین', afterValue: input.title },
          { label: 'کانال ارسال', afterValue: input.channel },
          { label: 'تعداد مخاطبان هدف', afterValue: `${toPersianDigits(input.recipientCount)} نفر` },
          { label: 'تاریخ اجرا', afterValue: formatJalaliDisplay(input.dateKey) },
        ],
      });
      const record: ClinicCampaignRecord = { ...input, id: input.id ?? genId('cmp') };
      const list = reminderPrefs.campaigns ?? [];
      const next = [record, ...list.filter((x) => x.id !== record.id)].slice(0, 150);
      await updateExtendedOps({ campaigns: next });
      return record;
    },
    [reminderPrefs.campaigns, updateExtendedOps, requestTwoStepConfirmation]
  );

  const addIntradayBlock = useCallback(
    async (input: Omit<DoctorIntradayBlock, 'id'> & { id?: string }): Promise<DoctorIntradayBlock> => {
      await requestTwoStepConfirmation({
        kind: input.id ? 'update' : 'create',
        moduleLabel: 'نوبت‌دهی و تقویم مطب',
        actionTitle: `ثبت مسدودسازی زمان پزشک (${input.doctorName})`,
        summaryText: `${formatJalaliDisplay(input.dateKey)} · ${toPersianDigits(input.startTime)} تا ${toPersianDigits(input.endTime)}`,
        fields: [
          { label: 'پزشک', afterValue: input.doctorName },
          { label: 'تاریخ', afterValue: formatJalaliDisplay(input.dateKey) },
          { label: 'بازه زمانی', afterValue: `${toPersianDigits(input.startTime)} تا ${toPersianDigits(input.endTime)}` },
          { label: 'دلیل مسدودسازی', afterValue: input.reason || 'عدم پذیرش' },
        ],
      });
      const record: DoctorIntradayBlock = { ...input, id: input.id ?? genId('blk') };
      const list = reminderPrefs.intradayBlocks ?? [];
      const next = [record, ...list.filter((x) => x.id !== record.id)].slice(0, 300);
      await updateExtendedOps({ intradayBlocks: next });
      return record;
    },
    [reminderPrefs.intradayBlocks, updateExtendedOps, requestTwoStepConfirmation]
  );

  const deleteIntradayBlock = useCallback(
    async (blockId: string) => {
      if (!assertCanDelete('حذف مسدودسازی زمانی پزشک')) return;
      const target = (reminderPrefs.intradayBlocks ?? []).find((b) => b.id === blockId);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'نوبت‌دهی و تقویم مطب',
        actionTitle: `حذف مسدودسازی زمانی (${target?.doctorName || ''})`,
        summaryText: target ? `${formatJalaliDisplay(target.dateKey)} · ${toPersianDigits(target.startTime)} تا ${toPersianDigits(target.endTime)}` : 'حذف بازه مسدود',
        requiresDeletePassword: true,
        fields: [
          { label: 'پزشک', afterValue: target?.doctorName || '—' },
          { label: 'بازه زمانی', afterValue: target ? `${toPersianDigits(target.startTime)} تا ${toPersianDigits(target.endTime)}` : '—' },
        ],
      });
      const next = (reminderPrefs.intradayBlocks ?? []).filter((b) => b.id !== blockId);
      await updateExtendedOps({ intradayBlocks: next });
      await lockDeleteNow();
    },
    [reminderPrefs.intradayBlocks, updateExtendedOps, assertCanDelete, requestTwoStepConfirmation, lockDeleteNow]
  );

  const updatePublicBookingSettings = useCallback(
    async (settings: ClinicBookingSettings) => {
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'رزرو آنلاین مطب',
        actionTitle: 'ذخیره تنظیمات رزرو آنلاین بیماران',
        summaryText: settings.enabled ? 'رزرو آنلاین فعال' : 'رزرو آنلاین غیرفعال',
        fields: [
          { label: 'وضعیت رزرو آنلاین', afterValue: settings.enabled ? 'فعال' : 'غیرفعال', isChanged: true },
          { label: 'نام عمومی کلینیک', afterValue: settings.clinicHeadline || clinicName },
          { label: 'فاصله نوبت‌ها', afterValue: `${toPersianDigits(settings.slotDurationMin)} دقیقه` },
        ],
      });
      await updateExtendedOps({ publicBooking: settings });
    },
    [updateExtendedOps, requestTwoStepConfirmation, clinicName]
  );

  const recordInventoryMovement = useCallback(
    async (params: {
      itemId: string;
      type: InventoryMovementType;
      quantityPieces: number;
      unitName?: string;
      targetUnitName?: string;
      lotNumber?: string;
      expiryKey?: string;
      unitCost?: number;
      patientId?: string;
      patientName?: string;
      treatmentId?: string;
      supplierName?: string;
      invoiceNumber?: string;
      reason?: string;
    }) => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('ثبت گردش انبار بدون مجوز انبار امکان‌پذیر نیست.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
      const existing = inventory.find((i) => i.id === params.itemId);
      if (!existing) {
        throw new Error('کالای مورد نظر در انبار یافت نشد.');
      }

      const movTypeLabel =
        params.type === 'in_purchase'
          ? 'ورود خرید به انبار'
          : params.type === 'transfer'
          ? 'انتقال بین یونیت‌ها'
          : params.type === 'waste_expired'
          ? 'خروج ضایعات / انقضا'
          : params.type === 'out_treatment'
          ? 'خروج مصرف درمانی'
          : 'تعدیل موجودی انبار';
      const qtyAbsPreview = Math.max(0, Math.abs(params.quantityPieces));
      const movActionTitle = `${movTypeLabel}: ${existing.name}`;
      const movSummaryText = `مقدار: ${toPersianDigits(qtyAbsPreview)} ${existing.unit} · موجودی فعلی: ${toPersianDigits(existing.quantity)}`;
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'انبار و تجهیزات مطب',
        actionTitle: movActionTitle,
        summaryText: movSummaryText,
        deferNotice: true,
        fields: [
          { label: 'نام کالا', afterValue: existing.name },
          { label: 'نوع گردش', afterValue: movTypeLabel },
          { label: 'تعداد', afterValue: `${toPersianDigits(qtyAbsPreview)} ${existing.unit}`, isChanged: true },
          { label: 'مبدا / بخش', afterValue: params.unitName || existing.location || 'انبار مرکزی' },
          ...(params.targetUnitName ? [{ label: 'یونیت مقصد', afterValue: params.targetUnitName }] : []),
          ...(params.reason ? [{ label: 'توضیحات', afterValue: params.reason }] : []),
        ],
      });

      let updatedItem: InventoryItem = existing;
      let usedLot = params.lotNumber;
      const qtyAbs = Math.max(0, Math.abs(params.quantityPieces));
      const balanceBefore = existing.quantity;

      if (params.type === 'in_purchase' || (params.type === 'adjust' && params.quantityPieces >= 0)) {
        updatedItem = addInventoryLot(existing, {
          lotNumber: params.lotNumber || `LOT-${getTodayJalaliKey().replace(/\//g, '')}`,
          expiryKey: params.expiryKey || existing.expiryKey || addDaysToJalaliKey(getTodayJalaliKey(), 365),
          quantity: qtyAbs,
          unitCost: params.unitCost ?? existing.unitCost,
          unitName: params.unitName || existing.location || 'انبار مرکزی',
        });
        usedLot = usedLot || updatedItem.lotNumber;
      } else if (params.type === 'transfer') {
        const fromUnit = params.unitName || existing.location || 'انبار مرکزی';
        const toUnit = params.targetUnitName || 'یونیت ۱';
        const tx = transferInventoryBetweenUnits(existing, fromUnit, toUnit, qtyAbs);
        if (!tx.ok) {
          throw new Error(tx.error || 'خطا در انتقال بین یونیت‌ها');
        }
        updatedItem = tx.updatedItem;
      } else {
        const res = deductInventoryFefo(existing, {
          quantity: qtyAbs,
          unitName: params.unitName,
          preferredLotNumber: params.lotNumber,
        });
        updatedItem = res.updatedItem;
        if (res.deductedBatches.length > 0 && !usedLot) {
          usedLot = res.deductedBatches.map((b) => b.lotNumber).join(', ');
        }
      }

      const timeStr = getCurrentIranTehranTimeHHMM();
      const movement: InventoryMovement = {
        id: genId('mov'),
        dateKey: getTodayJalaliKey(),
        time: timeStr,
        itemId: existing.id,
        itemName: existing.name,
        type: params.type,
        quantityDelta:
          params.type === 'transfer'
            ? qtyAbs
            : params.type === 'in_purchase' || (params.type === 'adjust' && params.quantityPieces >= 0)
            ? qtyAbs
            : -qtyAbs,
        balanceBefore,
        balanceAfter: updatedItem.quantity,
        unit: existing.unit,
        unitName: params.unitName || existing.location || 'انبار مرکزی',
        fromUnit: params.type === 'transfer' ? (params.unitName || existing.location || 'انبار مرکزی') : undefined,
        toUnit: params.targetUnitName,
        targetUnitName: params.targetUnitName,
        lotNumber: usedLot,
        expiryKey: params.expiryKey || updatedItem.expiryKey,
        unitCost: params.unitCost ?? existing.unitCost,
        patientId: params.patientId,
        patientName: params.patientName,
        treatmentId: params.treatmentId,
        supplierName: params.supplierName,
        invoiceNumber: params.invoiceNumber,
        reason: params.reason,
        staffName: activeStaff?.name || 'کاربر',
      };

      setInventory((prev) => prev.map((x) => (x.id === updatedItem.id ? updatedItem : x)));
      const writeResult = await writeDocCloud(
        'inventory',
        updatedItem.id,
        updatedItem as unknown as Record<string, unknown>,
        false
      );
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        setInventory((prev) => prev.map((x) => (x.id === existing.id ? existing : x)));
        throw new Error(writeResult === 'forbidden' ? 'FORBIDDEN_INVENTORY' : 'CONFLICT_INVENTORY');
      }
      await updateInventoryOps({
        inventoryMovements: [movement, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500),
      });
      emitWriteNotice(writeResult, movActionTitle, movSummaryText, 'update');
      return { updatedItem, movement };
    },
    [
      hasPermission,
      showSecurityAlert,
      requestTwoStepConfirmation,
      inventory,
      activeStaff,
      writeDocCloud,
      updateInventoryOps,
      reminderPrefs.inventoryMovements,
      emitWriteNotice,
    ]
  );

  const savePurchaseOrder = useCallback(
    async (poInput: Omit<InventoryPurchaseOrder, 'id'> & { id?: string }) => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('ثبت سفارش خرید نیازمند مجوز انبار است.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
      const isNew = !poInput.id;
      await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'سفارش خرید انبار',
        actionTitle: isNew
          ? `ثبت سفارش خرید (${poInput.orderNumber || 'جدید'})`
          : `ویرایش سفارش خرید (${poInput.orderNumber || ''})`,
        summaryText: `تأمین‌کننده: ${poInput.supplierName || poInput.supplier || '—'} · مبلغ: ${formatPersianNumber(poInput.totalAmount)} تومان`,
        fields: [
          { label: 'شماره سفارش', afterValue: poInput.orderNumber || '—' },
          { label: 'تأمین‌کننده', afterValue: poInput.supplierName || poInput.supplier || '—' },
          { label: 'تعداد اقلام', afterValue: `${toPersianDigits(poInput.lines.length)} قلم` },
          { label: 'مبلغ کل', afterValue: `${formatPersianNumber(poInput.totalAmount)} تومان`, isChanged: true },
        ],
      });
      const record: InventoryPurchaseOrder = {
        ...poInput,
        id: poInput.id ?? genId('po'),
      };
      const existing = (reminderPrefs.purchaseOrders ?? []).some((x) => x.id === record.id);
      const nextOrders = existing
        ? (reminderPrefs.purchaseOrders ?? []).map((x) => (x.id === record.id ? record : x))
        : [record, ...(reminderPrefs.purchaseOrders ?? [])];
      await updateInventoryOps({ purchaseOrders: nextOrders.slice(0, 200) });
      return record;
    },
    [hasPermission, showSecurityAlert, requestTwoStepConfirmation, reminderPrefs.purchaseOrders, updateInventoryOps]
  );

  const receivePurchaseOrder = useCallback(
    async (
      poId: string,
      opts?: {
        createExpense?: boolean;
        bankName?: string;
        lotOverrides?: Record<string, { lotNumber?: string; expiryKey?: string; unitCost?: number }>;
      }
    ) => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('دریافت فاکتور خرید نیازمند مجوز انبار است.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
      const existingPo = (reminderPrefs.purchaseOrders ?? []).find((x) => x.id === poId);
      if (!existingPo) {
        throw new Error('سفارش خرید یافت نشد.');
      }
      if (existingPo.status === 'received') {
        return { po: existingPo };
      }

      const poActionTitle = `تأیید ورود کالاهای سفارش ${existingPo.orderNumber}`;
      const poSummaryText = `افزایش موجودی ${toPersianDigits(existingPo.lines.length)} قلم${opts?.createExpense !== false ? ' + ثبت سند هزینه در مالی' : ''}`;
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'دریافت سفارش خرید انبار',
        actionTitle: poActionTitle,
        summaryText: poSummaryText,
        deferNotice: true,
        fields: [
          { label: 'شماره سفارش', afterValue: existingPo.orderNumber },
          { label: 'تأمین‌کننده', afterValue: existingPo.supplierName || existingPo.supplier || '—' },
          { label: 'تعداد اقلام', afterValue: `${toPersianDigits(existingPo.lines.length)} قلم` },
          { label: 'مبلغ فاکتور', afterValue: `${formatPersianNumber(existingPo.totalAmount)} تومان`, isChanged: true },
          { label: 'ثبت خودکار هزینه مالی', afterValue: opts?.createExpense !== false ? 'بله (ثبت سند هزینه)' : 'خیر' },
        ],
      });

      const today = getTodayJalaliKey();
      const timeStr = getCurrentIranTehranTimeHHMM();
      const newMovements: InventoryMovement[] = [];
      let nextInventory = [...inventory];
      let poWriteOutcome: 'ok' | 'offline_queued' = 'ok';
      let failedPoLines = 0;

      for (const line of existingPo.lines) {
        if (line.quantity <= 0) continue;
        const matchedLineId = line.inventoryItemId || line.itemId;
        const ov = opts?.lotOverrides?.[matchedLineId || line.itemName];
        const lotNo = ov?.lotNumber || line.lotNumber || `PO-${existingPo.orderNumber || poId.slice(-4)}`;
        const expKey = ov?.expiryKey || line.expiryKey || addDaysToJalaliKey(today, 365);
        const unitCost = ov?.unitCost ?? line.unitCost;
        const poSupplier = existingPo.supplierName || existingPo.supplier || 'تأمین‌کننده مطب';

        const targetIdx = nextInventory.findIndex(
          (item) =>
            (matchedLineId && item.id === matchedLineId) ||
            item.name.trim().toLowerCase() === line.itemName.trim().toLowerCase()
        );

        if (targetIdx >= 0) {
          const item = nextInventory[targetIdx];
          const balanceBefore = item.quantity;
          const updated = addInventoryLot(item, {
            lotNumber: lotNo,
            expiryKey: expKey,
            quantity: line.quantity,
            unitCost,
            unitName: 'انبار مرکزی',
          });
          const writeRes = await writeDocCloud('inventory', updated.id, updated as unknown as Record<string, unknown>, false);
          if (writeRes === 'conflict' || writeRes === 'forbidden' || writeRes === 'storage_failed') {
            failedPoLines += 1;
            continue;
          }
          if (writeRes === 'offline_queued') poWriteOutcome = 'offline_queued';
          nextInventory[targetIdx] = updated;
          newMovements.push({
            id: genId('mov'),
            dateKey: today,
            time: timeStr,
            itemId: updated.id,
            itemName: updated.name,
            type: 'in_purchase',
            quantityDelta: line.quantity,
            balanceBefore,
            balanceAfter: updated.quantity,
            unit: updated.unit,
            unitName: 'انبار مرکزی',
            lotNumber: lotNo,
            expiryKey: expKey,
            unitCost,
            supplierName: poSupplier,
            invoiceNumber: existingPo.orderNumber,
            reason: `دریافت سفارش خرید ${existingPo.orderNumber}`,
            staffName: activeStaff?.name || 'کاربر',
          });
        } else {
          const createdItem: InventoryItem = addInventoryLot(
            {
              id: genId('inv'),
              name: line.itemName,
              category: 'مصرفی',
              quantity: 0,
              minQuantity: Math.max(2, Math.round(line.quantity * 0.25)),
              unit: line.unit || 'عدد',
              expiryKey: expKey,
              supplier: poSupplier,
              location: 'انبار مرکزی',
              unitCost,
            },
            {
              lotNumber: lotNo,
              expiryKey: expKey,
              quantity: line.quantity,
              unitCost,
              unitName: 'انبار مرکزی',
            }
          );
          const writeRes = await writeDocCloud(
            'inventory',
            createdItem.id,
            createdItem as unknown as Record<string, unknown>,
            true
          );
          if (writeRes === 'conflict' || writeRes === 'forbidden' || writeRes === 'storage_failed') {
            failedPoLines += 1;
            continue;
          }
          if (writeRes === 'offline_queued') poWriteOutcome = 'offline_queued';
          nextInventory = [createdItem, ...nextInventory];
          newMovements.push({
            id: genId('mov'),
            dateKey: today,
            time: timeStr,
            itemId: createdItem.id,
            itemName: createdItem.name,
            type: 'in_purchase',
            quantityDelta: line.quantity,
            balanceBefore: 0,
            balanceAfter: createdItem.quantity,
            unit: createdItem.unit,
            unitName: 'انبار مرکزی',
            lotNumber: lotNo,
            expiryKey: expKey,
            unitCost,
            supplierName: poSupplier,
            invoiceNumber: existingPo.orderNumber,
            reason: `ثبت کالای جدید از سفارش خرید ${existingPo.orderNumber}`,
            staffName: activeStaff?.name || 'کاربر',
          });
        }
      }

      if (newMovements.length === 0 && failedPoLines > 0) {
        throw new Error('CONFLICT_PO_RECEIVE_FAILED');
      }

      setInventory(nextInventory);

      let expenseRecord: FinancialItem | undefined;
      if (
        opts?.createExpense !== false &&
        existingPo.totalAmount > 0 &&
        hasPermission('finance_manage') &&
        !isFinanceMonthLocked(today)
      ) {
        const poSupplier = existingPo.supplierName || existingPo.supplier || 'فروشنده تجهیزات دندانپزشکی';
        expenseRecord = await upsertFinancial(
          {
            patientId: '',
            patientName: poSupplier,
            doctorName: activeStaff?.name || 'مدیر',
            toothPalmer: '',
            kind: 'expense',
            expenseCategory: 'materials',
            title: `خرید متریال انبار (${existingPo.orderNumber})`,
            amount: existingPo.totalAmount,
            dueDateKey: today,
            issueDateKey: today,
            status: 'paid',
            paymentMethod: opts?.bankName ? 'card' : 'transfer',
            bankName: opts?.bankName || '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: `دریافت اتوماتیک سفارش خرید ${existingPo.orderNumber} (${toPersianDigits(existingPo.lines.length)} قلم)`,
          },
          { skipConfirmation: true }
        );
      }

      const receivedPo: InventoryPurchaseOrder = {
        ...existingPo,
        status: 'received',
        receivedDateKey: today,
        linkedExpenseId: expenseRecord?.id || existingPo.linkedExpenseId,
      };
      const nextOrders = (reminderPrefs.purchaseOrders ?? []).map((x) =>
        x.id === receivedPo.id ? receivedPo : x
      );
      await updateInventoryOps({
        purchaseOrders: nextOrders,
        inventoryMovements: [...newMovements, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500),
      });
      emitWriteNotice(poWriteOutcome, poActionTitle, poSummaryText, 'update');
      return { po: receivedPo, expense: expenseRecord };
    },
    [
      hasPermission,
      showSecurityAlert,
      requestTwoStepConfirmation,
      reminderPrefs.purchaseOrders,
      reminderPrefs.inventoryMovements,
      inventory,
      activeStaff,
      writeDocCloud,
      isFinanceMonthLocked,
      upsertFinancial,
      updateInventoryOps,
      emitWriteNotice,
    ]
  );

  const consumeInventoryForTreatment = useCallback(
    async (params: {
      patientId?: string;
      patientName: string;
      treatmentId: string;
      consumables: Array<{
        inventoryItemId: string;
        itemName: string;
        quantityPieces: number;
        unitName?: string;
      }>;
    }) => {
      if (!params.consumables || params.consumables.length === 0) return;
      if (!hasPermission('inventory_manage')) throw new Error('INVENTORY_PERMISSION');

      const today = getTodayJalaliKey();
      const timeStr = getCurrentIranTehranTimeHHMM();
      const newMovements: InventoryMovement[] = [];
      const updatedMap = new Map<string, InventoryItem>();

      for (const c of params.consumables) {
        if (!Number.isSafeInteger(c.quantityPieces) || c.quantityPieces <= 0) throw new Error('INVALID_QUANTITY');
        const baseItem = updatedMap.get(c.inventoryItemId) || inventory.find((i) => i.id === c.inventoryItemId);
        if (!baseItem || baseItem.quantity < c.quantityPieces) throw new Error('STOCK_UNAVAILABLE');
        const balanceBefore = baseItem.quantity;
        const { updatedItem, deductedBatches } = deductInventoryFefo(baseItem, {
          quantity: c.quantityPieces,
          unitName: c.unitName,
        });
        updatedMap.set(updatedItem.id, updatedItem);
        newMovements.push({
          id: genId('mov'),
          dateKey: today,
          time: timeStr,
          itemId: updatedItem.id,
          itemName: updatedItem.name,
          type: 'out_treatment',
          quantityDelta: -c.quantityPieces,
          balanceBefore,
          balanceAfter: updatedItem.quantity,
          unit: updatedItem.unit,
          unitName: c.unitName || updatedItem.location || 'انبار مرکزی',
          lotNumber: deductedBatches.map((b) => b.lotNumber).join(', ') || updatedItem.lotNumber,
          expiryKey: deductedBatches[0]?.expiryKey || updatedItem.expiryKey,
          unitCost: updatedItem.unitCost,
          patientId: params.patientId,
          patientName: params.patientName,
          treatmentId: params.treatmentId,
          reason: `مصرف در درمان بیمار ${params.patientName}`,
          staffName: activeStaff?.name || 'کاربر',
        });
      }

      if (updatedMap.size === 0) return;
      const prevInventoryById = new Map(inventory.map((x) => [x.id, x]));
      setInventory((prev) => prev.map((x) => updatedMap.get(x.id) || x));
      const failedIds = new Set<string>();
      for (const item of updatedMap.values()) {
        const writeRes = await writeDocCloud('inventory', item.id, item as unknown as Record<string, unknown>, false);
        if (writeRes === 'conflict' || writeRes === 'forbidden' || writeRes === 'storage_failed') {
          failedIds.add(item.id);
        }
      }
      if (failedIds.size > 0) {
        setInventory((prev) => prev.map((x) => (failedIds.has(x.id) ? prevInventoryById.get(x.id) || x : x)));
      }
      const persistedMovements = newMovements.filter((m) => !failedIds.has(m.itemId));
      if (!persistedMovements.length) throw new Error('STOCK_WRITE_FAILED');
      const nextMovements = [...persistedMovements, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500);
      setReminderPrefs((prev) => ({ ...prev, inventoryMovements: nextMovements }));
      if (!firebaseUser || !firebaseUser.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await requireQueued(firebaseUser?.uid, {
          id: `invops:trt:${params.treatmentId}`,
          method: 'INVENTORY_OPS',
          payload: { inventoryMovements: nextMovements },
          createdAt: Date.now(),
        });
        void refreshOutboxCount();
      } else {
        try {
          const rev = await updateInventoryOpsSqlApi({ inventoryMovements: nextMovements });
          lastSqlRevisionRef.current = rev.revision;
          lastSqlSyncTimeRef.current = rev.serverTime;
        } catch (err) {
          if (err instanceof SqlForbiddenError) throw err;
          else {
            await requireQueued(firebaseUser?.uid, {
              id: `invops:trt:${params.treatmentId}`,
              method: 'INVENTORY_OPS',
              payload: { inventoryMovements: nextMovements },
              createdAt: Date.now(),
            });
            void refreshOutboxCount();
          }
        }
      }
      if (failedIds.size) throw new Error('STOCK_PARTIAL_WRITE');
    },
    [
      hasPermission,
      inventory,
      activeStaff,
      writeDocCloud,
      firebaseUser,
      reminderPrefs.inventoryMovements,
      refreshOutboxCount,
    ]
  );

  const exportClinicJson = useCallback(() => {
    const { customReminders: _omitLegacy, ...cleanPrefs } = reminderPrefs;
    const payload: ClinicSnapshotPayload = {
      clinicName,
      services,
      labs,
      reminderPrefs: cleanPrefs,
      staff,
      patients,
      appointments,
      treatments,
      labOrders,
      implants,
      financials,
      inventory,
      messages,
      customReminders,
    };
    return JSON.stringify(payload, null, 2);
  }, [
    clinicName,
    services,
    labs,
    reminderPrefs,
    staff,
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    messages,
    customReminders,
  ]);

  const demoRecordCount = useMemo(() => {
    const demoPats = patients.filter((p) => isDemoSeedPatient(p)).length;
    const demoApts = appointments.filter((a) => DEMO_SEED_IDS.appointments.has(a.id)).length;
    const demoTrts = treatments.filter((t) => DEMO_SEED_IDS.treatments.has(t.id)).length;
    const demoLabs = labOrders.filter((l) => DEMO_SEED_IDS.labOrders.has(l.id)).length;
    const demoImps = implants.filter((im) => DEMO_SEED_IDS.implants.has(im.id)).length;
    const demoFins = financials.filter((f) => DEMO_SEED_IDS.financials.has(f.id)).length;
    const demoMsgs = messages.filter((m) => DEMO_SEED_IDS.messages.has(m.id)).length;
    return demoPats + demoApts + demoTrts + demoLabs + demoImps + demoFins + demoMsgs;
  }, [patients, appointments, treatments, labOrders, implants, financials, messages]);

  const purgeDemoSeedDataOnly = useCallback(async (): Promise<number> => {
    if (!isAdminUser) {
      showSecurityAlert('پاکسازی داده‌های آزمایشی فقط توسط مدیر کلینیک مجاز است.');
      return 0;
    }

    const demoPatientsToRemove = patients.filter((p) => isDemoSeedPatient(p));
    const demoPatientIds = new Set(demoPatientsToRemove.map((p) => p.id));
    const demoAptsToRemove = appointments.filter((a) => DEMO_SEED_IDS.appointments.has(a.id));
    const demoTrtsToRemove = treatments.filter((t) => DEMO_SEED_IDS.treatments.has(t.id));
    const demoLabsToRemove = labOrders.filter((l) => DEMO_SEED_IDS.labOrders.has(l.id));
    const demoImpsToRemove = implants.filter((im) => DEMO_SEED_IDS.implants.has(im.id));
    const demoFinsToRemove = financials.filter((f) => DEMO_SEED_IDS.financials.has(f.id));
    const demoMsgsToRemove = messages.filter((m) => DEMO_SEED_IDS.messages.has(m.id));

    const totalRemoved =
      demoPatientsToRemove.length +
      demoAptsToRemove.length +
      demoTrtsToRemove.length +
      demoLabsToRemove.length +
      demoImpsToRemove.length +
      demoFinsToRemove.length +
      demoMsgsToRemove.length;

    if (totalRemoved === 0) return 0;

    // Strictly keep EVERY real user-created record untouched
    const nextPatients = patients.filter((p) => !demoPatientIds.has(p.id));
    const nextAppointments = appointments.filter((a) => !DEMO_SEED_IDS.appointments.has(a.id));
    const nextTreatments = treatments.filter((t) => !DEMO_SEED_IDS.treatments.has(t.id));
    const nextLabOrders = labOrders.filter((l) => !DEMO_SEED_IDS.labOrders.has(l.id));
    const nextImplants = implants.filter((im) => !DEMO_SEED_IDS.implants.has(im.id));
    const nextFinancials = financials.filter((f) => !DEMO_SEED_IDS.financials.has(f.id));
    const nextMessages = messages.filter((m) => !DEMO_SEED_IDS.messages.has(m.id));

    setPatients(nextPatients);
    setAppointments(nextAppointments);
    setTreatments(nextTreatments);
    setLabOrders(nextLabOrders);
    setImplants(nextImplants);
    setFinancials(nextFinancials);
    setMessages(nextMessages);

    const { customReminders: _omitLegacy, ...cleanPrefs } = reminderPrefs;
    await idbWriteSnapshot({
      clinicName,
      services,
      labs,
      reminderPrefs: cleanPrefs,
      staff,
      patients: nextPatients,
      appointments: nextAppointments,
      treatments: nextTreatments,
      labOrders: nextLabOrders,
      implants: nextImplants,
      financials: nextFinancials,
      inventory,
      messages: nextMessages,
      customReminders,
    }, _actorUidProp);

    // Remove ONLY the untouched demo records from Cloud SQL / Firestore
    const cloudDeletes: Array<[string, string]> = [
      ...demoAptsToRemove.map((a): [string, string] => ['appointments', a.id]),
      ...demoTrtsToRemove.map((t): [string, string] => ['treatments', t.id]),
      ...demoLabsToRemove.map((l): [string, string] => ['labOrders', l.id]),
      ...demoImpsToRemove.map((im): [string, string] => ['implants', im.id]),
      ...demoFinsToRemove.map((f): [string, string] => ['financials', f.id]),
      ...demoMsgsToRemove.map((m): [string, string] => ['messages', m.id]),
      ...demoPatientsToRemove.map((p): [string, string] => ['patients', p.id]),
    ];

    for (const [colName, recId] of cloudDeletes) {
      try {
        await deleteDocCloud(colName, recId);
      } catch {
        // non-blocking cleanup per demo ID
      }
    }

    return totalRemoved;
  }, [
    isAdminUser,
    showSecurityAlert,
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    messages,
    clinicName,
    services,
    labs,
    reminderPrefs,
    staff,
    inventory,
    customReminders,
    deleteDocCloud,
  ]);

  const fetchFullExportJsonWithFallback = useCallback(async (): Promise<{
    payloadJson: string;
    summaryOverride?: string;
    source: 'server_full' | 'local_state';
  }> => {
    const canTryServer =
      Boolean(firebaseUser && firebaseUser.emailVerified) &&
      (typeof navigator === 'undefined' ? true : navigator.onLine);
    if (canTryServer) {
      try {
        const token = await getFirebaseIdToken();
        if (token) {
          const res = await fetch('/api/sql/backups/export-full', {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json().catch(() => null)) as {
              ok?: boolean;
              payloadJson?: string;
              summary?: string;
            } | null;
            if (data?.ok && data.payloadJson) {
              return {
                payloadJson: data.payloadJson,
                summaryOverride: data.summary,
                source: 'server_full',
              };
            }
          }
        }
      } catch {
        // fall back seamlessly to local state snapshot when offline or non-admin
      }
    }
    return {
      payloadJson: exportClinicJson(),
      source: 'local_state',
    };
  }, [firebaseUser, exportClinicJson]);

  const createBackup = useCallback(
    async (label = 'پشتیبان کامل مطب') => {
      const timeStr = getCurrentIranTehranTimeHHMM();
      const { payloadJson, summaryOverride, source } = await fetchFullExportJsonWithFallback();
      const snapshot = JSON.parse(payloadJson) as ClinicSnapshotPayload;
      if (source === 'server_full' && !hasRestoreCollections(snapshot)) throw new Error('INCOMPLETE_EXPORT');
      const backup: ClinicBackup = {
        id: genId('bkp'),
        label,
        jalaliDateKey: getTodayJalaliKey(),
        jalaliTime: timeStr,
        createdBy: activeStaff.name,
        captureSource: source,
        summary: source === 'local_state'
          ? `نسخه محلی محدود · ${snapshot.patients.length} بیمار · برای بازیابی کل مطب معتبر نیست`
          : summaryOverride || `${snapshot.patients.length} بیمار · ${snapshot.treatments.length} درمان · ${snapshot.financials.length} سند مالی`,
        payloadJson,
      };
      const localStored = await idbWriteBackups(trimBackupsPreservingManual([backup, ...backups], 25), _actorUidProp);
      const localVerified = localStored && !!(await idbReadBackups(_actorUidProp))?.some(
        entry => entry.id === backup.id && entry.payloadJson === payloadJson
      );
      let serverConfirmed = false;
      if (source === 'server_full' && firebaseUser?.emailVerified) {
        try {
          const ack = await saveSqlBackup(backup);
          serverConfirmed = ack.ok === true && !!ack.revision;
        } catch {
          serverConfirmed = false;
        }
        if (HAS_FIRESTORE_DB) {
          try {
            const rt = await loadFirestoreRuntime();
            if (rt) {
              const cloudPayloadJson =
                payloadJson.length <= FIRESTORE_BACKUP_CHAR_LIMIT
                  ? payloadJson
                  : JSON.stringify({
                      mode: 'indexeddb_and_file_offload',
                      notice: 'Backup exceeds 700KB Firestore document limit; full file stored in local IndexedDB / Cloud SQL / Drive.',
                      patientsCount: patients.length,
                      treatmentsCount: treatments.length,
                    });
              await rt.fs.setDoc(rt.fs.doc(rt.db, 'clinics', CLINIC_ID, 'backups', backup.id), {
                clinicId: CLINIC_ID,
                staffEmails: getStaffEmails(),
                label: backup.label,
                jalaliDateKey: backup.jalaliDateKey,
                jalaliTime: backup.jalaliTime,
                createdBy: backup.createdBy,
                summary: backup.summary,
                payloadJson: cloudPayloadJson,
                createdAt: rt.fs.serverTimestamp(),
              });
            }
          } catch (err) {
            console.warn('Firestore backup mirror notice:', err instanceof Error ? err.message : err);
          }
        }
      }
      const receipt = { ...backup, localVerified, serverConfirmed };
      if (localVerified || serverConfirmed) setBackups(prev => [receipt, ...prev]);
      return receipt;
    },
    [
      fetchFullExportJsonWithFallback,
      backups,
      activeStaff.name,
      totalCloudPatients,
      patients.length,
      treatments.length,
      financials.length,
      firebaseUser,
      getStaffEmails,
    ]
  );

  useEffect(() => {
    createBackupRef.current = createBackup;
  }, [createBackup]);

  const refreshDriveBackups = useCallback(async () => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveConnected(true);
    setDriveBusy(true);
    try {
      const files = await listGoogleDriveBackups(token);
      setDriveFiles(files);
    } finally {
      setDriveBusy(false);
    }
  }, []);

  // Only retain a non-exportable encryption key for this signed-in admin session.
  const driveEncrypt = useRef<null | ((raw: string) => Promise<string>)>(null);
  const driveEpoch = useRef(0);
  useEffect(() => () => {
    driveEpoch.current++;
    driveEncrypt.current = null;
  }, [firebaseUser?.uid, activeStaff.id, isAdminUser, driveConnected]);

  const uploadChangedSnapshot = useCallback(async (token: string, fileName: string) => {
    const encrypt = driveEncrypt.current;
    if (!encrypt || !isAdminUser) throw new Error('DRIVE_LOCKED');
    const { payloadJson, source } = await fetchFullExportJsonWithFallback();
    if (source !== 'server_full' || !hasRestoreCollections(JSON.parse(payloadJson))) throw new Error('INCOMPLETE_EXPORT');
    const ciphertext = await encrypt(payloadJson);
    if (driveEncrypt.current !== encrypt || getDriveAccessToken() !== token) throw new Error('DRIVE_LOCKED');
    const file = await uploadBackupToGoogleDrive(token, fileName, ciphertext);
    if (await downloadGoogleDriveBackup(token, file.id) !== ciphertext) throw new Error('DRIVE_VERIFY');
    return file;
  }, [fetchFullExportJsonWithFallback, isAdminUser]);

  const backupToGoogleDrive = useCallback(
    async (label = 'پشتیبان گوگل درایو مینادنتال', passphrase?: string): Promise<ClinicBackup | null> => {
      const token = getDriveAccessToken();
      if (!token) {
        setDriveConnected(false);
        throw new Error('DRIVE_AUTH_REQUIRED');
      }
      const cleanPass = String(passphrase || '');
      if (!isAdminUser) throw new Error('ADMIN_REQUIRED');
      const epoch = driveEpoch.current;
      if (cleanPass.length < 8) {
        throw new Error('BACKUP_PASSPHRASE_TOO_SHORT');
      }
      setDriveBusy(true);
      try {
        const { payloadJson, summaryOverride, source } = await fetchFullExportJsonWithFallback();
        if (source !== 'server_full' || !hasRestoreCollections(JSON.parse(payloadJson))) {
          throw new Error('INCOMPLETE_EXPORT');
        }
        const encrypt = await createDriveEncryptor(cleanPass);
        const uploadJson = await encrypt(payloadJson);
        if (epoch !== driveEpoch.current || getDriveAccessToken() !== token) throw new Error('DRIVE_LOCKED');
        const fileName = `MinaDental-Backup-ENC-${getTodayJalaliKey()}-${Date.now()}.json`;
        const driveFile = await uploadBackupToGoogleDrive(token, fileName, uploadJson);
        if (await downloadGoogleDriveBackup(token, driveFile.id) !== uploadJson) throw new Error('DRIVE_VERIFY');
        if (epoch !== driveEpoch.current) throw new Error('DRIVE_LOCKED');
        driveEncrypt.current = encrypt;
        driveAutoPendingRef.current = false;
        const timeStr = getCurrentIranTehranTimeHHMM();
        const backup: ClinicBackup = {
          id: genId('bkp'),
          label: `${label} (گوگل درایو · رمزنگاری‌شده AES-256)`,
          jalaliDateKey: getTodayJalaliKey(),
          jalaliTime: timeStr,
          createdBy: activeStaff.name,
          summary:
            summaryOverride
              ? `${summaryOverride} · گوگل درایو · رمزنگاری‌شده`
              : `${totalCloudPatients ?? patients.length} بیمار · ${treatments.length} درمان · گوگل درایو · رمزنگاری‌شده`,
          driveFileId: driveFile.id,
          payloadJson: uploadJson,
        };
        setBackups((prev) => [backup, ...prev]);
        if (firebaseUser && firebaseUser.emailVerified) {
          void saveSqlBackup(backup).catch((err) => {
            console.warn('[backup] drive backup metadata save failed:', err instanceof Error ? err.message : String(err));
          });
        }
        const files = await listGoogleDriveBackups(token);
        setDriveFiles(files);
        return backup;
      } finally {
        setDriveBusy(false);
      }
    },
    [isAdminUser, fetchFullExportJsonWithFallback, activeStaff.name, totalCloudPatients, patients.length, treatments.length, firebaseUser]
  );

  // Restore locally + SQL (with automatic pre-restore checkpoint!) + Firestore batch sync
  const restoreFromBackupPayload = useCallback(
    async (payload: ClinicSnapshotPayload) => {
      if (!hasRestoreCollections(payload)) {
        throw new Error('نسخه ناقص است. برای بازیابی کل مطب، خروجی کامل سرور لازم است.');
      }
      if (!firebaseUser?.emailVerified || !navigator.onLine) throw new Error('RESTORE_REQUIRES_SERVER');
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'پشتیبان‌گیری و بازیابی مطب',
        actionTitle: 'تأیید نهایی بازیابی کل اطلاعات کلینیک از نسخه پشتیبان',
        summaryText: 'پیش از بازیابی، یک پشتیبان اضطراری خودکار از وضعیت فعلی ذخیره خواهد شد.',
        fields: [
          { label: 'نام کلینیک در فایل پشتیبان', afterValue: payload.clinicName || clinicName },
          { label: 'تعداد بیماران فایل پشتیبان', beforeValue: `${toPersianDigits(patients.length)} نفر`, afterValue: `${toPersianDigits((payload.patients || []).length)} نفر`, isChanged: true },
          { label: 'تعداد درمان‌ها', beforeValue: `${toPersianDigits(treatments.length)} مورد`, afterValue: `${toPersianDigits((payload.treatments || []).length)} مورد`, isChanged: true },
          { label: 'تعداد اسناد مالی', beforeValue: `${toPersianDigits(financials.length)} سند`, afterValue: `${toPersianDigits((payload.financials || []).length)} سند`, isChanged: true },
        ],
      });
      await assertNoPendingRecoveryWork();
      const preRestoreBackup = await createBackup('پشتیبان خودکار قبل از بازیابی');
      if (!preRestoreBackup.serverConfirmed || !preRestoreBackup.localVerified) {
        throw new Error('BACKUP_NOT_CONFIRMED');
      }

      const nextClinicName = payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال';
      const nextServices = payload.services || [];
      const nextLabs = payload.labs || [];
      const rawPrefs = payload.reminderPrefs || reminderPrefs;
      const { customReminders: legacyCustomReminders, ...nextPrefs } = rawPrefs;
      const nextCustomReminders = payload.customReminders ?? legacyCustomReminders ?? [];
      const nextStaff = payload.staff || staff;
      const nextPatients = payload.patients || [];
      const nextAppointments = payload.appointments || [];
      const nextTreatments = payload.treatments || [];
      const nextLabOrders = payload.labOrders || [];
      const nextImplants = payload.implants || [];
      const nextFinancials = payload.financials || [];
      const nextInventory = payload.inventory || [];
      const nextMessages = payload.messages || [];

      await assertNoPendingRecoveryWork();
      const rev = await restoreSqlSnapshot(
        { ...payload, reminderPrefs: nextPrefs, customReminders: nextCustomReminders },
        preRestoreBackup
      );
      if (rev.ok !== true || !rev.revision) throw new Error('RESTORE_NOT_CONFIRMED');
      lastSqlRevisionRef.current = rev.revision;
      setClinicName(nextClinicName);
      setServices(nextServices);
      setLabs(nextLabs);
      setReminderPrefs(nextPrefs);
      setCustomReminders(nextCustomReminders);
      setTotalCloudReminders(nextCustomReminders.length);
      setStaff(nextStaff);
      setPatients(nextPatients);
      setAppointments(nextAppointments);
      setTreatments(nextTreatments);
      setLabOrders(nextLabOrders);
      setImplants(nextImplants);
      setFinancials(nextFinancials);
      setInventory(nextInventory);
      setMessages(nextMessages);

      const localSaved = await idbWriteSnapshot({
        clinicName: nextClinicName,
        services: nextServices,
        labs: nextLabs,
        reminderPrefs: nextPrefs,
        staff: nextStaff,
        patients: nextPatients,
        appointments: nextAppointments,
        treatments: nextTreatments,
        labOrders: nextLabOrders,
        implants: nextImplants,
        financials: nextFinancials,
        inventory: nextInventory,
        messages: nextMessages,
        customReminders: nextCustomReminders,
      }, _actorUidProp);
      if (!localSaved) {
        showSecurityAlert('سرور بازیابی شد، اما ذخیره روی دستگاه تأیید نشد. بازیابی را تکرار نکنید.');
        throw new Error('RESTORED_SERVER_ONLY');
      }

      if (
        HAS_FIRESTORE_DB &&
        firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL
      ) {
        const rt = await loadFirestoreRuntime();
        if (rt) {
          const { db: firestoreDb, fs } = rt;
          const staffEmails = getStaffEmails(nextStaff);
          const queue: { col: string; id: string; data: Record<string, unknown> }[] = [
            ...nextPatients.map(({ id, ...p }) => ({
              col: 'patients',
              id,
              data: { ...p, createdByUid: p.createdByUid || firebaseUser.uid },
            })),
            ...nextAppointments.map(({ id, ...a }) => ({ col: 'appointments', id, data: { ...a } })),
            ...nextTreatments.map(({ id, ...t }) => ({ col: 'treatments', id, data: { ...t } })),
            ...nextLabOrders.map(({ id, ...l }) => ({ col: 'labOrders', id, data: { ...l } })),
            ...nextImplants.map(({ id, ...im }) => ({ col: 'implants', id, data: { ...im } })),
            ...nextFinancials.map(({ id, ...f }) => ({ col: 'financials', id, data: { ...f } })),
            ...nextInventory.map(({ id, ...inv }) => ({ col: 'inventory', id, data: { ...inv } })),
            ...nextMessages.map(({ id, ...msg }) => ({ col: 'messages', id, data: { ...msg } })),
          ];

          for (let i = 0; i < queue.length; i += 350) {
            const chunk = queue.slice(i, i + 350);
            const batch = fs.writeBatch(firestoreDb);
            chunk.forEach((item) => {
              batch.set(fs.doc(firestoreDb, 'clinics', CLINIC_ID, item.col, item.id), {
                ...item.data,
                clinicId: CLINIC_ID,
                staffEmails,
                createdAt: fs.serverTimestamp(),
                updatedAt: fs.serverTimestamp(),
              });
            });
            try {
              await batch.commit();
            } catch {
              throw new Error('RESTORED_SERVER_ONLY');
            }
          }
        }
      }
    },
    [createBackup, reminderPrefs, staff, firebaseUser, getStaffEmails, requestTwoStepConfirmation, clinicName, patients.length, treatments.length, financials.length]
  );

  const restoreFromGoogleDriveFile = useCallback(
    async (fileId: string, _fileName: string, passphrase?: string) => {
      const token = getDriveAccessToken();
      if (!token) throw new Error('DRIVE_AUTH_REQUIRED');
      setDriveBusy(true);
      try {
        const rawJson = await downloadGoogleDriveBackup(token, fileId);
        if (isEncryptedCloudBackupEnvelope(rawJson) && !String(passphrase || '')) {
          throw new Error('BACKUP_PASSPHRASE_REQUIRED');
        }
        const plainJson = await decryptBackupPayloadFromCloud(rawJson, passphrase);
        const parsed = JSON.parse(plainJson) as ClinicSnapshotPayload;
        await restoreFromBackupPayload(parsed);
      } finally {
        setDriveBusy(false);
      }
    },
    [restoreFromBackupPayload]
  );

  const deleteFromGoogleDriveFile = useCallback(
    async (fileId: string) => {
      if (!assertCanDelete('حذف فایل پشتیبان گوگل درایو')) return;
      const token = getDriveAccessToken();
      if (!token) throw new Error('DRIVE_AUTH_REQUIRED');
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'پشتیبان گوگل درایو',
        actionTitle: 'حذف فایل پشتیبان از گوگل درایو',
        summaryText: 'حذف فایل پشتیبان از حساب ابری گوگل درایو',
        requiresDeletePassword: true,
        fields: [{ label: 'شناسه فایل درایو', afterValue: fileId }],
      });
      setDriveBusy(true);
      try {
        await deleteGoogleDriveBackup(token, fileId);
        setDriveFiles((prev) => prev.filter((f) => f.id !== fileId));
        await lockDeleteNow();
      } finally {
        setDriveBusy(false);
      }
    },
    [assertCanDelete, requestTwoStepConfirmation, lockDeleteNow]
  );

  // O(1) indexed lookups for high-volume clinic states (thousands of records without N^2 scans)
  const patientIndexes = useMemo(() => {
    const byId = new Map<string, Patient>();
    const byName = new Map<string, Patient>();
    const byPhone = new Map<string, Patient>();
    for (const p of patients) {
      byId.set(p.id, p);
      const nm = p.fullName.trim();
      if (nm && !byName.has(nm)) byName.set(nm, p);
      const ph = p.phone.replace(/\s+/g, '');
      if (ph && !byPhone.has(ph)) byPhone.set(ph, p);
      const ph2 = (p.secondaryPhone || '').replace(/\s+/g, '');
      if (ph2 && !byPhone.has(ph2)) byPhone.set(ph2, p);
    }
    return { byId, byName, byPhone };
  }, [patients]);

  const patientBuckets = useMemo(() => {
    const resolveCanonKey = (pid?: string, pname?: string): string => {
      if (pid && patientIndexes.byId.has(pid)) return pid;
      const nm = (pname || '').trim();
      if (nm) {
        const byNm = patientIndexes.byName.get(nm);
        if (byNm) return byNm.id;
      }
      return pid || nm;
    };

    const trtByKey = new Map<string, Treatment[]>();
    for (const t of treatments) {
      const k = resolveCanonKey(t.patientId, t.patientName);
      if (!k) continue;
      let arr = trtByKey.get(k);
      if (!arr) {
        arr = [];
        trtByKey.set(k, arr);
      }
      arr.push(t);
    }

    const impByKey = new Map<string, ImplantCase[]>();
    for (const im of implants) {
      const k = resolveCanonKey(im.patientId, im.patientName);
      if (!k) continue;
      let arr = impByKey.get(k);
      if (!arr) {
        arr = [];
        impByKey.set(k, arr);
      }
      arr.push(im);
    }

    const finByKey = new Map<string, FinancialItem[]>();
    for (const f of financials) {
      const k = resolveCanonKey(f.patientId, f.patientName);
      if (!k) continue;
      let arr = finByKey.get(k);
      if (!arr) {
        arr = [];
        finByKey.set(k, arr);
      }
      arr.push(f);
    }

    return { trtByKey, impByKey, finByKey };
  }, [patientIndexes, treatments, implants, financials]);

  const getPatientDebtInfo = useCallback(
    (patientId?: string, patientName?: string, patientPhone?: string): PatientDebtSummary => {
      const today = getTodayJalaliKey();
      const normName = (patientName || '').trim();
      const normPhone = (patientPhone || '').replace(/\s+/g, '');

      const matchedPatient = patientId ? patientIndexes.byId.get(patientId) : undefined;

      const resolvedId = patientId || matchedPatient?.id;
      const resolvedName = normName || matchedPatient?.fullName.trim() || '';
      const canonKey = matchedPatient?.id || resolvedId || resolvedName;

      const patientTreatments = canonKey ? (patientBuckets.trtByKey.get(canonKey) ?? []) : [];
      const plannedTreatments = patientTreatments.filter((t) => t.status === 'planned');
      const activeTreatments = patientTreatments.filter((t) => t.status !== 'planned');

      const rawImplants = canonKey ? (patientBuckets.impByKey.get(canonKey) ?? []) : [];
      const getImplantTotalFee = (im: ImplantCase) => {
        const itemsFee = Array.isArray(im.surgeryItems)
          ? im.surgeryItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0)
          : 0;
        return Math.max(im.totalCost || 0, itemsFee);
      };
      const getImplantTotalPaid = (im: ImplantCase) => {
        const sessionsPaid = Array.isArray(im.sessionPayments)
          ? im.sessionPayments.reduce((s, sp) => s + Math.max(0, Number(sp.amount || 0)), 0)
          : 0;
        return Math.max(im.paidAmount || 0, sessionsPaid);
      };

      // Canonical 1-to-1 matching strictly against active (non-planned) implant treatments
      // with normalized Palmer keys — single source of truth shared with patientLedger & PatientDetailSheet.
      const {
        matchedImplantByTreatmentId,
        standaloneImplants: unmatchedImplants,
      } = partitionStandaloneImplants(rawImplants, patientTreatments);

      const plannedImplants = unmatchedImplants.filter((im) => im.stage === 'planned');
      const activeImplants = unmatchedImplants.filter((im) => im.stage !== 'planned');

      const getTreatmentNetCost = (t: Treatment) => {
        const gross = Math.max(0, t.finalPrice);
        const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
        const baseNet = Math.max(0, gross - ins);
        const linkedImplant = matchedImplantByTreatmentId.get(t.id);
        return linkedImplant ? Math.max(baseNet, getImplantTotalFee(linkedImplant)) : baseNet;
      };
      const getTreatmentEffectivePaid = (t: Treatment) => {
        const basePaid = Math.max(0, t.paidAmount);
        const linkedImplant = matchedImplantByTreatmentId.get(t.id);
        return linkedImplant ? Math.max(basePaid, getImplantTotalPaid(linkedImplant)) : basePaid;
      };

      const plannedEstimateTotal =
        plannedTreatments.reduce((sum, t) => sum + getTreatmentNetCost(t), 0) +
        plannedImplants.reduce((sum, im) => sum + getImplantTotalFee(im), 0);

      const insuranceShareTotal = activeTreatments.reduce((sum, t) => {
        const gross = Math.max(0, t.finalPrice);
        return sum + Math.min(gross, Math.max(0, t.insuranceShare || 0));
      }, 0);

      const insurancePendingTotal = activeTreatments
        .filter((t) => (t.insuranceShare || 0) > 0 && t.insuranceClaimStatus !== 'settled')
        .reduce((sum, t) => sum + Math.min(Math.max(0, t.finalPrice), Math.max(0, t.insuranceShare || 0)), 0);

      const totalCost =
        activeTreatments.reduce((sum, t) => sum + getTreatmentNetCost(t), 0) +
        activeImplants.reduce((sum, im) => sum + getImplantTotalFee(im), 0);

      const paidFromTreatments =
        activeTreatments.reduce((sum, t) => sum + getTreatmentEffectivePaid(t), 0) +
        activeImplants.reduce((sum, im) => sum + getImplantTotalPaid(im), 0);
      const patientFinancials = canonKey ? (patientBuckets.finByKey.get(canonKey) ?? []) : [];
      const linkedImplantFinIds = new Set(
        rawImplants.flatMap((im) =>
          (im.sessionPayments || []).map((sp) => sp.linkedFinancialId).filter(Boolean)
        )
      );
      const debitAdjustments = patientFinancials
        .filter((f) => f.subType === 'adjustment_debit' && f.status === 'paid')
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);
      const creditAdjustments = patientFinancials
        .filter((f) => f.subType === 'adjustment_credit' && f.status === 'paid')
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);
      const effectiveTotalCost = totalCost + debitAdjustments;
      const paidFromReceipts = patientFinancials
        .filter(
          (f) =>
            isRealizedCashPayment(f) &&
            f.subType !== 'insurance_settlement' &&
            !linkedImplantFinIds.has(f.id)
        )
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);
      const paidFromClearedChecks = patientFinancials
        .filter((f) => isRealizedClearedCheck(f) && !linkedImplantFinIds.has(f.id))
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);
      const refundedToPatient = patientFinancials
        .filter((f) => f.subType === 'refund' && f.status === 'paid')
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);
      const totalPaid = Math.max(
        0,
        paidFromTreatments +
          paidFromReceipts +
          paidFromClearedChecks +
          creditAdjustments -
          refundedToPatient
      );
      const creditBalance = Math.max(0, totalPaid - effectiveTotalCost);

      const unpaidTreatments = activeTreatments.filter((t) => {
        const gross = Math.max(0, t.finalPrice);
        const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
        return Math.max(0, gross - ins - t.paidAmount) > 0;
      });
      const treatmentDebt = Math.max(0, effectiveTotalCost - totalPaid);

      const pendingFinancials = patientFinancials.filter(
        (f) =>
          f.kind !== 'expense' &&
          f.kind !== 'payment' &&
          f.sayadiStatus !== 'replaced' &&
          (f.status === 'pending' || f.status === 'bounced')
      );
      // Guarantee checks are collateral unless bounced — do not inflate active cash debt
      const guaranteeCheckTotal = pendingFinancials
        .filter((f) => f.kind === 'guarantee_check' && f.status !== 'bounced')
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount || 0)), 0);

      const activePaymentInstruments = pendingFinancials.filter(
        (f) => f.kind !== 'guarantee_check' || f.status === 'bounced'
      );
      const instrumentRemaining = (f: FinancialItem) =>
        f.kind === 'installment'
          ? getInstallmentRemainingAmount(f)
          : Math.max(0, Math.round(f.amount || 0));
      const financialDebt = activePaymentInstruments.reduce(
        (sum, f) => sum + instrumentRemaining(f),
        0
      );
      const overdueFinancialDebt = activePaymentInstruments
        .filter((f) => f.status === 'bounced' || diffJalaliDays(today, f.dueDateKey) <= 0)
        .reduce((sum, f) => sum + instrumentRemaining(f), 0);

      // Avoid double-counting when a pending check/installment covers the remaining treatment balance
      const totalDebt = Math.max(treatmentDebt, financialDebt);

      return {
        patient: matchedPatient,
        totalCost: effectiveTotalCost,
        totalPaid,
        creditBalance,
        treatmentDebt,
        financialDebt,
        guaranteeCheckTotal,
        overdueFinancialDebt,
        totalDebt,
        plannedEstimateTotal,
        insuranceShareTotal,
        insurancePendingTotal,
        unpaidTreatments,
        pendingFinancials,
      };
    },
    [patientIndexes, patientBuckets]
  );

  const syncReminderPrefsWithOutbox = useCallback(
    async (nextPrefs: ReminderPrefs) => {
      if (!(isAdminUser || !strictAdminOnlyEdit)) return;
      const { customReminders: _drop, ...cleanPrefs } = nextPrefs;
      if (
        !firebaseUser ||
        !firebaseUser.emailVerified ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        await requireQueued(firebaseUser?.uid, {
          id: 'catalogs:main',
          method: 'CATALOGS',
          payload: { reminderPrefs: cleanPrefs },
          createdAt: Date.now(),
        });
        void refreshOutboxCount();
        return;
      }
      try {
        const rev = await updateSqlCatalogs({ reminderPrefs: cleanPrefs });
        lastSqlRevisionRef.current = rev.revision;
        lastSqlSyncTimeRef.current = rev.serverTime;
      } catch (err) {
        if (!(err instanceof SqlForbiddenError)) {
          await requireQueued(firebaseUser?.uid, {
            id: 'catalogs:main',
            method: 'CATALOGS',
            payload: { reminderPrefs: cleanPrefs },
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
      }
    },
    [firebaseUser, isAdminUser, strictAdminOnlyEdit, refreshOutboxCount]
  );

  const dismissReminder = useCallback(
    async (notificationId: string) => {
      const currentDismissed = reminderPrefs.dismissedReminderIds ?? [];
      if (currentDismissed.includes(notificationId)) return;
      const nextPrefs: ReminderPrefs = {
        ...reminderPrefs,
        dismissedReminderIds: [...currentDismissed, notificationId].slice(-2000),
      };
      setReminderPrefs(nextPrefs);
      void syncReminderPrefsWithOutbox(nextPrefs);
    },
    [reminderPrefs, syncReminderPrefsWithOutbox]
  );

  const snoozeReminder = useCallback(
    async (notificationId: string, daysOrDateKey: number | string = 1) => {
      const untilKey =
        typeof daysOrDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(daysOrDateKey)
          ? daysOrDateKey
          : addDaysToJalaliKey(getTodayJalaliKey(), Math.max(1, Number(daysOrDateKey) || 1));
      const nextPrefs: ReminderPrefs = {
        ...reminderPrefs,
        snoozedReminders: {
          ...(reminderPrefs.snoozedReminders ?? {}),
          [notificationId]: untilKey,
        },
      };
      setReminderPrefs(nextPrefs);
      void syncReminderPrefsWithOutbox(nextPrefs);
    },
    [reminderPrefs, syncReminderPrefsWithOutbox]
  );

  const restoreDismissedReminders = useCallback(async () => {
    const nextPrefs: ReminderPrefs = {
      ...reminderPrefs,
      dismissedReminderIds: [],
      snoozedReminders: {},
    };
    setReminderPrefs(nextPrefs);
    void syncReminderPrefsWithOutbox(nextPrefs);
  }, [reminderPrefs, syncReminderPrefsWithOutbox]);

  const upsertCustomReminder = useCallback(
    async (input: Omit<CustomReminder, 'id'> & { id?: string }): Promise<CustomReminder> => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش یادآور سفارشی')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const remActionTitle = isNew ? `ثبت یادآور جدید (${input.title})` : `ویرایش یادآور (${input.title})`;
      const remSummaryText = `سررسید: ${formatJalaliDisplay(input.dueDateKey)}${input.patientName ? ` · بیمار: ${input.patientName}` : ''}`;
      await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'یادآورهای مطب',
        actionTitle: remActionTitle,
        summaryText: remSummaryText,
        deferNotice: true,
        fields: [
          { label: 'عنوان یادآور', afterValue: input.title },
          { label: 'تاریخ سررسید', afterValue: formatJalaliDisplay(input.dueDateKey), isChanged: true },
          { label: 'دسته‌بندی', afterValue: input.category },
          { label: 'اولویت', afterValue: input.priority },
          ...(input.patientName ? [{ label: 'بیمار مرتبط', afterValue: input.patientName }] : []),
        ],
      });
      const prevTarget = isNew ? null : customReminders.find((r) => r.id === input.id) || null;
      const record: CustomReminder = { ...input, id: input.id ?? genId('rem') };
      setCustomReminders((prev) =>
        isNew ? [record, ...prev] : prev.map((r) => (r.id === record.id ? record : r))
      );
      if (isNew && typeof totalCloudReminders === 'number') {
        setTotalCloudReminders((c) => (typeof c === 'number' ? c + 1 : c));
      }
      const writeResult = await writeDocCloud('reminders', record.id, record as unknown as Record<string, unknown>, isNew);
      if (writeResult === 'conflict' || writeResult === 'forbidden' || writeResult === 'storage_failed') {
        if (isNew) {
          setCustomReminders((prev) => prev.filter((r) => r.id !== record.id));
          if (typeof totalCloudReminders === 'number') {
            setTotalCloudReminders((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
          }
        } else if (prevTarget) {
          setCustomReminders((prev) => prev.map((r) => (r.id === record.id ? prevTarget : r)));
        }
        throw new Error(writeResult === 'forbidden' ? 'FORBIDDEN_REMINDER_WRITE' : 'CONFLICT_REMINDER_WRITE');
      }
      if (record.patientId) {
        recordSmartWork({
          kind: 'reminder',
          patientId: record.patientId,
          patientName: record.patientName,
          title: record.title,
          dateKey: record.dueDateKey,
        });
      }
      emitWriteNotice(writeResult, remActionTitle, remSummaryText, isNew ? 'create' : 'update');
      return record;
    },
    [customReminders, assertCanEditExisting, requestTwoStepConfirmation, totalCloudReminders, writeDocCloud, emitWriteNotice]
  );

  const deleteCustomReminder = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف یادآور سفارشی')) return;
      const target = customReminders.find((r) => r.id === id);
      const delTitle = `حذف یادآور (${target?.title || ''})`;
      const delSummary = target?.dueDateKey ? `سررسید: ${formatJalaliDisplay(target.dueDateKey)}` : 'حذف یادآور';
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'یادآورهای مطب',
        actionTitle: delTitle,
        summaryText: delSummary,
        requiresDeletePassword: true,
        deferNotice: true,
        fields: [{ label: 'عنوان یادآور', afterValue: target?.title || '—' }],
      });
      setCustomReminders((prev) => prev.filter((r) => r.id !== id));
      if (typeof totalCloudReminders === 'number') {
        setTotalCloudReminders((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
      }
      const deletedOk = await deleteDocCloud('reminders', id);
      if (!deletedOk && target) {
        setCustomReminders((prev) => (prev.some((r) => r.id === id) ? prev : [target, ...prev]));
        if (typeof totalCloudReminders === 'number') {
          setTotalCloudReminders((c) => (typeof c === 'number' ? c + 1 : c));
        }
      } else if (deletedOk) {
        showCommittedNotice(delTitle, delSummary, 'delete');
      }
      await lockDeleteNow();
    },
    [customReminders, totalCloudReminders, assertCanDelete, requestTwoStepConfirmation, lockDeleteNow, deleteDocCloud, showCommittedNotice]
  );

  const toggleCustomReminderDone = useCallback(
    async (id: string) => {
      if (!assertCanEditExisting('تغییر وضعیت یادآور')) return;
      const target = customReminders.find((r) => r.id === id);
      if (!target) return;
      const nextDone = !target.done;
      const togTitle = nextDone ? `تکمیل یادآور (${target.title})` : `بازگردانی یادآور به فعال (${target.title})`;
      const togSummary = `سررسید: ${formatJalaliDisplay(target.dueDateKey)}`;
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'یادآورهای مطب',
        actionTitle: togTitle,
        summaryText: togSummary,
        deferNotice: true,
        fields: [
          { label: 'عنوان', afterValue: target.title },
          { label: 'وضعیت', beforeValue: target.done ? 'انجام‌شده' : 'فعال', afterValue: nextDone ? 'انجام‌شده' : 'فعال', isChanged: true },
        ],
      });
      const todayKey = getTodayJalaliKey();
      const updated: CustomReminder = {
        ...target,
        done: nextDone,
        completedAtKey: nextDone ? todayKey : undefined,
      };

      let spawned: CustomReminder | null = null;
      // Auto-spawn next occurrence when completing a recurring reminder
      if (!target.done && target.recurrence && target.recurrence !== 'none') {
        const baseDate = target.dueDateKey >= todayKey ? target.dueDateKey : todayKey;
        const nextDueKey =
          target.recurrence === 'daily'
            ? addDaysToJalaliKey(baseDate, 1)
            : target.recurrence === 'weekly'
            ? addDaysToJalaliKey(baseDate, 7)
            : target.recurrence === 'monthly'
            ? addJalaliMonths(baseDate, 1)
            : addJalaliMonths(baseDate, 12);
        spawned = {
          ...target,
          id: genId('rem'),
          dueDateKey: nextDueKey,
          done: false,
          completedAtKey: undefined,
        };
      }

      setCustomReminders((prev) => {
        const mapped = prev.map((r) => (r.id === id ? updated : r));
        return spawned ? [spawned, ...mapped] : mapped;
      });
      if (spawned && typeof totalCloudReminders === 'number') {
        setTotalCloudReminders((c) => (typeof c === 'number' ? c + 1 : c));
      }
      const writeRes = await writeDocCloud('reminders', updated.id, updated as unknown as Record<string, unknown>, false);
      if (writeRes === 'conflict' || writeRes === 'forbidden' || writeRes === 'storage_failed') {
        setCustomReminders((prev) =>
          prev
            .filter((r) => !spawned || r.id !== spawned.id)
            .map((r) => (r.id === id ? target : r))
        );
        if (spawned && typeof totalCloudReminders === 'number') {
          setTotalCloudReminders((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
        }
        return;
      }
      if (spawned) {
        const spawnRes = await writeDocCloud('reminders', spawned.id, spawned as unknown as Record<string, unknown>, true);
        if (spawnRes === 'conflict' || spawnRes === 'forbidden' || spawnRes === 'storage_failed') {
          setCustomReminders((prev) => prev.filter((r) => r.id !== spawned!.id));
          if (typeof totalCloudReminders === 'number') {
            setTotalCloudReminders((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
          }
        }
      }
      emitWriteNotice(writeRes, togTitle, togSummary, 'update');
    },
    [customReminders, totalCloudReminders, assertCanEditExisting, requestTwoStepConfirmation, writeDocCloud, emitWriteNotice]
  );

  // Compute smart clinic notifications — 100% live-synced across Finance, Installments, Patients/Treatment Debt, Appointments, Lab, Implants & Implant Stage Transitions, and Inventory
  const notifications = useMemo<ClinicNotification[]>(() => {
    if (!firebaseUser) return [];
    const today = getTodayJalaliKey();
    const list: ClinicNotification[] = [];

    const findPatientPhone = (patientId?: string, patientName?: string): string => {
      const found = patientId ? patientIndexes.byId.get(patientId) : undefined;
      return found?.phone || '';
    };
    const labPhoneByName = new Map<string, string>();
    labs.forEach((x) => {
      if (x.name && x.phone) labPhoneByName.set(x.name, x.phone);
    });

    // 1. Checks, Guarantee Checks, Promissory Notes, Installments & Recurring Fixed Expenses
    financials.forEach((f) => {
      if (f.subType === 'shift_close') return;
      if (f.kind === 'payment') return;
      if (f.kind === 'expense') {
        if (!f.isRecurringExpense || f.status !== 'pending') return;
        const daysLeft = diffJalaliDays(today, f.dueDateKey);
        const lead = f.reminderDaysBefore ?? 3;
        list.push({
          id: `not-exp-${f.id}`,
          category: 'check',
          title: `هزینه ثابت: ${f.title}`,
          subtitle: `${formatToman(f.amount)}`,
          dueDateKey: f.dueDateKey,
          triggerDateKey: addDaysToJalaliKey(f.dueDateKey, -lead),
          reminderDaysBefore: lead,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : daysLeft <= lead ? 'soon' : 'normal',
          targetModule: 'finance',
          doctorName: 'کلینیک مینادنتال',
          procedureTag: f.title,
          amount: f.amount,
        });
        return;
      }
      if (f.sayadiStatus === 'replaced') return;
      if (f.status !== 'pending' && f.status !== 'bounced') return;
      const daysLeft = diffJalaliDays(today, f.dueDateKey);
      const lead =
        f.reminderDaysBefore ??
        (f.kind === 'installment' ? reminderPrefs.installmentDaysBefore : reminderPrefs.checkDaysBefore);
      const label =
        f.status === 'bounced'
          ? 'برگشتی'
          : f.kind === 'promissory_note'
          ? 'سفته'
          : f.kind === 'guarantee_check'
          ? 'چک ضمانت'
          : f.kind === 'check'
          ? 'چک'
          : 'قسط';
      const isUnregisteredSayadi =
        (f.kind === 'check' || f.kind === 'guarantee_check') &&
        f.status === 'pending' &&
        (!f.sayadiId || f.sayadiId.replace(/\D/g, '').length < 16 || f.sayadiStatus === 'unregistered');
      const sayadiWarn = isUnregisteredSayadi ? ' · صیاد ثبت‌نشده (ریسک برگشت)' : '';
      const sayadiUrgent = isUnregisteredSayadi && daysLeft <= 10;
      list.push({
        id: `not-fin-${f.id}`,
        category: f.kind === 'installment' ? 'installment' : 'check',
        title: `${label} ${f.patientName}`,
        subtitle: `${f.title} (${formatToman(f.amount)})${sayadiWarn}`,
        dueDateKey: f.dueDateKey,
        triggerDateKey: addDaysToJalaliKey(f.dueDateKey, -lead),
        reminderDaysBefore: lead,
        daysLeft,
        urgency:
          f.status === 'bounced' || sayadiUrgent || daysLeft <= 0
            ? 'urgent'
            : daysLeft <= lead
            ? 'soon'
            : 'normal',
        targetModule: 'finance',
        patientId: f.patientId,
        patientName: f.patientName,
        patientPhone: findPatientPhone(f.patientId, f.patientName),
        doctorName: f.doctorName || 'کلینیک مینادنتال',
        toothPalmer: f.toothPalmer,
        procedureTag: f.title,
        amount: f.amount,
        subBadge: isUnregisteredSayadi
          ? 'صیاد ثبت‌نشده'
          : f.status === 'bounced'
          ? 'چک برگشتی'
          : undefined,
      });
    });

    // 2. Patient Unpaid Treatment/Implant Balance Debt (یادآوری هوشمند بدهکاری — ۱۰۰٪ همگام با دریافتی‌ها و چک‌های پاس‌شده مالی)
    const debtPatientsChecked = new Set<string>();
    const candidatePatients: Array<{
      key: string;
      patientId: string;
      patientName: string;
      doctorName: string;
      toothPalmer: string;
      latestTitle: string;
      latestDateKey: string;
    }> = [];

    treatments.forEach((t) => {
      if (t.status === 'planned') return;
      const key = t.patientId || t.patientName.trim();
      if (!key || debtPatientsChecked.has(key)) return;
      debtPatientsChecked.add(key);
      candidatePatients.push({
        key,
        patientId: t.patientId,
        patientName: t.patientName,
        doctorName: t.doctorName || 'دکتر مهدی امیری',
        toothPalmer: t.toothPalmer,
        latestTitle: t.title,
        latestDateKey: t.dateKey || today,
      });
    });

    implants.forEach((im) => {
      if (im.stage === 'planned') return;
      const key = im.patientId || im.patientName.trim();
      if (!key || debtPatientsChecked.has(key)) return;
      debtPatientsChecked.add(key);
      candidatePatients.push({
        key,
        patientId: im.patientId,
        patientName: im.patientName,
        doctorName: im.doctorName || 'دکتر مهدی امیری',
        toothPalmer: im.toothPalmer,
        latestTitle: `ایمپلنت ${im.brand} (${im.toothPalmer})`,
        latestDateKey: im.surgeryDateKey || today,
      });
    });

    candidatePatients.forEach((cand) => {
      const debtInfo = getPatientDebtInfo(cand.patientId, cand.patientName);
      // Only raise treatment-balance alert if net treatment+implant balance after all receipts & cleared checks is > 0
      if (debtInfo.treatmentDebt <= 0) return;
      const daysLeft = diffJalaliDays(today, cand.latestDateKey);
      list.push({
        id: `not-debt-${cand.key}`,
        category: 'installment',
        title: `بدهی درمان ${cand.patientName}`,
        subtitle: `${cand.latestTitle} — مانده خالص: ${formatToman(debtInfo.treatmentDebt)}`,
        dueDateKey: cand.latestDateKey,
        triggerDateKey: cand.latestDateKey,
        reminderDaysBefore: 0,
        daysLeft,
        urgency: daysLeft <= 0 ? 'urgent' : 'soon',
        targetModule: 'patients',
        patientId: cand.patientId,
        patientName: cand.patientName,
        patientPhone: findPatientPhone(cand.patientId, cand.patientName),
        doctorName: cand.doctorName,
        toothPalmer: cand.toothPalmer,
        procedureTag: cand.latestTitle,
        amount: debtInfo.treatmentDebt,
      });
    });

    // 2b. Patient Periodic Recall Reminders (یادآوری خودکار چکاپ دوره‌ای ۳/۶/۱۲ ماهه بیماران)
    patients.forEach((p) => {
      if (!p.recallDateKey) return;
      const daysLeft = diffJalaliDays(today, p.recallDateKey);
      const lead = Math.max(reminderPrefs.appointmentDaysBefore || 3, 7);
      // Surface upcoming recalls within 30 days and any overdue recalls
      if (daysLeft <= 30) {
        list.push({
          id: `not-recall-${p.id}`,
          category: 'appointment',
          title: `چکاپ دوره‌ای ${p.fullName}`,
          subtitle: p.recallMonths
            ? `فراخوان چکاپ دوره‌ای ${toPersianDigits(p.recallMonths)} ماهه · پرونده ${p.fileNumber}`
            : `زمان فراخوان چکاپ دوره‌ای بیمار · پرونده ${p.fileNumber}`,
          dueDateKey: p.recallDateKey,
          triggerDateKey: addDaysToJalaliKey(p.recallDateKey, -lead),
          reminderDaysBefore: lead,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : daysLeft <= lead ? 'soon' : 'normal',
          targetModule: 'patients',
          patientId: p.id,
          patientName: p.fullName,
          patientPhone: p.phone,
          procedureTag: 'چکاپ دوره‌ای',
        });
      }
    });

    // 3. Appointments (یادآوری هوشمند نوبت‌ها — متصل به چند پزشک، چند یونیت و تقویم شمسی)
    appointments.forEach((a) => {
      if (
        a.status === 'cancelled' ||
        a.status === 'completed' ||
        a.status === 'waitlist' ||
        a.status === 'no_show'
      ) {
        return;
      }
      const daysLeft = diffJalaliDays(today, a.dateKey);
      const lead = a.reminderDaysBefore ?? reminderPrefs.appointmentDaysBefore;
      const unitLabel = a.unitName || 'یونیت ۱ (جراحی و ایمپلنت)';
      if (daysLeft >= -1) {
        list.push({
          id: `not-apt-${a.id}`,
          category: 'appointment',
          title: `نوبت ${a.patientName}`,
          subtitle: `ساعت ${a.time} · ${a.doctorName} · ${unitLabel} — ${a.reason}`,
          dueDateKey: a.dateKey,
          triggerDateKey: addDaysToJalaliKey(a.dateKey, -lead),
          reminderDaysBefore: lead,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : daysLeft <= lead ? 'soon' : 'normal',
          targetModule: 'appointments',
          patientId: a.patientId,
          patientName: a.patientName,
          patientPhone: a.patientPhone || findPatientPhone(a.patientId, a.patientName),
          doctorName: a.doctorName,
          unitName: unitLabel,
          toothPalmer: a.toothPalmer,
          procedureTag: a.reason,
          amount: a.estimatedCost,
        });
      }

      // 3b. Automatic 2-day & 1-day Radiography Follow-up Reminders:
      //     CBCT before Implant appointments & OPG before Healing (هیلینگ) appointments
      const radReq = detectAppointmentRadiographyRequirement(a, implants);
      if (radReq && daysLeft <= 2 && daysLeft >= -1) {
        const isConfirmed = isRadiographyConfirmedForAppointment(
          a,
          reminderPrefs.radiographyChecks
        );
        if (!isConfirmed) {
          const rec = reminderPrefs.radiographyChecks?.[a.id];
          const isPostponedFutureDate = Boolean(
            rec &&
              rec.status === 'postponed' &&
              rec.appointmentDateKey === a.dateKey &&
              rec.nextFollowupDateKey &&
              rec.nextFollowupDateKey > today
          );
          const postponedNote =
            rec &&
            rec.status === 'postponed' &&
            rec.appointmentDateKey === a.dateKey &&
            rec.nextFollowupDateKey
              ? ` · یادآور مجدد: ${formatJalaliDisplay(rec.nextFollowupDateKey)}${
                  rec.nextFollowupTime ? ` ساعت ${toPersianDigits(rec.nextFollowupTime)}` : ''
                }`
              : '';
          list.push({
            id: getRadiographyNotificationId(a.id, radReq.kind),
            category: 'implant',
            title: `${radReq.shortTag} · ${a.patientName}`,
            subtitle: `${radReq.labelFa} — نوبت ${formatJalaliDisplay(a.dateKey)} ساعت ${toPersianDigits(
              a.time
            )} (${formatRadiographyDaysLeftLabel(daysLeft)})${postponedNote}`,
            dueDateKey: a.dateKey,
            triggerDateKey: isPostponedFutureDate
              ? rec!.nextFollowupDateKey!
              : addDaysToJalaliKey(a.dateKey, -2),
            reminderDaysBefore: isPostponedFutureDate ? 0 : 2,
            daysLeft,
            urgency: isPostponedFutureDate ? 'normal' : daysLeft <= 1 ? 'urgent' : 'soon',
            targetModule: 'appointments',
            patientId: a.patientId,
            patientName: a.patientName,
            patientPhone: a.patientPhone || findPatientPhone(a.patientId, a.patientName),
            doctorName: a.doctorName,
            unitName: unitLabel,
            toothPalmer: a.toothPalmer,
            procedureTag: radReq.shortTag,
            time:
              rec &&
              rec.status === 'postponed' &&
              rec.appointmentDateKey === a.dateKey &&
              rec.nextFollowupTime
                ? rec.nextFollowupTime
                : a.time,
            subBadge: isPostponedFutureDate
              ? 'تعویق پیگیری'
              : radReq.kind === 'cbct'
              ? 'CBCT و OPG ایمپلنت'
              : 'OPG جدید هیلینگ',
            radiographyKind: radReq.kind,
            appointmentId: a.id,
          });
        }
      }
    });

    // 4. Lab Orders & Stages (یادآوری هوشمند مراحل لابراتوار رفت و برگشت)
    const labStageLabels: Record<LabOrder['stage'], string> = {
      impression: 'قالب‌گیری (آماده ارسال به لابراتوار)',
      sent: 'ارسال‌شده به لابراتوار',
      try_in: 'پرو و امتحان فریم',
      received: 'دریافت از لابراتوار (آماده تحویل به بیمار)',
      delivered: 'تحویل‌شده',
    };

    labOrders.forEach((l) => {
      if (l.stage === 'delivered') {
        // 1-Year Crown / Prosthesis Occlusion & Margin Warranty Checkup
        if (l.dueDateKey && /^\d{4}-\d{2}-\d{2}$/.test(l.dueDateKey)) {
          const checkup1y = addDaysToJalaliKey(l.dueDateKey, 365);
          const checkupDaysLeft = diffJalaliDays(today, checkup1y);
          if (checkupDaysLeft <= 21 && checkupDaysLeft >= -30) {
            list.push({
              id: `not-lab-war1y-${l.id}`,
              category: 'lab',
              title: `چکاپ و گارانتی ۱ ساله پروتز: ${l.patientName}`,
              subtitle: `${l.workType} · دندان ${formatPalmerUnicode(l.toothPalmer)} · بررسی مارجین و اکلوژن`,
              dueDateKey: checkup1y,
              triggerDateKey: addDaysToJalaliKey(checkup1y, -14),
              reminderDaysBefore: 14,
              daysLeft: checkupDaysLeft,
              urgency: checkupDaysLeft <= 0 ? 'soon' : 'normal',
              targetModule: 'lab',
              patientId: l.patientId,
              patientName: l.patientName,
              patientPhone: findPatientPhone(l.patientId, l.patientName),
              doctorName: l.doctorName,
              toothPalmer: l.toothPalmer,
              procedureTag: l.workType,
              subBadge: 'گارانتی ۱ ساله',
            });
          }
        }
        return;
      }
      const daysLeft = diffJalaliDays(today, l.dueDateKey);
      const lead = l.reminderDaysBefore ?? reminderPrefs.labDaysBefore;
      const isOverdue = l.stage !== 'received' && daysLeft < 0;
      const isReadyForPatient = l.stage === 'received';
      const labPhone = labPhoneByName.get(l.labName) || '';
      const title = isReadyForPatient
        ? `آماده تحویل لابراتوار: ${l.patientName}`
        : isOverdue
        ? `تأخیر لابراتوار (${toPersianDigits(Math.abs(daysLeft))} روز): ${l.patientName}`
        : `لابراتوار ${l.patientName} (${labStageLabels[l.stage]})`;
      list.push({
        id: `not-lab-${l.id}`,
        category: 'lab',
        title,
        subtitle: `${l.workType}${l.unitCount && l.unitCount > 1 ? ` (${toPersianDigits(l.unitCount)} واحد)` : ''} · دندان ${formatPalmerUnicode(l.toothPalmer)} · ${l.labName}${isOverdue && labPhone ? ` (${labPhone})` : ''}${l.remakeCount ? ` · اصلاح (${toPersianDigits(l.remakeCount)})` : ''}`,
        dueDateKey: l.dueDateKey,
        triggerDateKey: addDaysToJalaliKey(l.dueDateKey, -lead),
        reminderDaysBefore: lead,
        daysLeft,
        urgency: isReadyForPatient || daysLeft <= 0 ? 'urgent' : daysLeft <= lead ? 'soon' : 'normal',
        targetModule: 'lab',
        patientId: l.patientId,
        patientName: l.patientName,
        patientPhone: isOverdue && labPhone ? labPhone : findPatientPhone(l.patientId, l.patientName),
        doctorName: l.doctorName,
        toothPalmer: l.toothPalmer,
        procedureTag: l.workType,
        amount: l.cost,
        subBadge: isOverdue ? 'تأخیر لابراتوار' : isReadyForPatient ? 'آماده تحویل' : undefined,
      });
    });

    // 5. Implants & Implant Stage Progression (7 stages)
    const implantNextStageLabels: Record<ImplantCase['stage'], string> = {
      planned: 'زمان جراحی فیکسچر',
      surgery: 'فراخوان بستن هیلینگ',
      osseointegration: 'بررسی جوش‌خوردن استخوان',
      healing: 'فراخوان قالب‌گیری ایمپلنت',
      impression: 'پیگیری روکش در لابراتوار',
      lab: 'تحویل نهایی روکش ایمپلنت',
      delivered: 'تحویل‌شده',
    };

    const implantStageShortTags: Record<ImplantCase['stage'], string> = {
      planned: 'برنامه‌ریزی',
      surgery: 'جراحی',
      osseointegration: 'استئواینتگریشن',
      healing: 'هیلینگ',
      impression: 'قالب‌گیری',
      lab: 'روکش لابراتوار',
      delivered: 'تحویل روکش',
    };

    implants.forEach((im) => {
      const patPhone = findPatientPhone(im.patientId, im.patientName);

      // 5a. Suture Removal Reminder (7-10 days post-surgery if not yet removed)
      if (
        im.stage !== 'planned' &&
        im.stage !== 'delivered' &&
        !im.sutureRemoved &&
        im.sutureRemovalDateKey
      ) {
        const sutureDaysLeft = diffJalaliDays(today, im.sutureRemovalDateKey);
        const sutureLead = 1;
        if (sutureDaysLeft <= 3) {
          list.push({
            id: `not-imp-suture-${im.id}`,
            category: 'implant',
            title: `موعد کشیدن بخیه ایمپلنت ${im.patientName}`,
            subtitle: `کشیدن بخیه جراحی کاشت · دندان ${formatPalmerUnicode(im.toothPalmer)} · ${im.brand} · جراح: ${im.stageDoctors?.surgery || im.doctorName}`,
            dueDateKey: im.sutureRemovalDateKey,
            triggerDateKey: addDaysToJalaliKey(im.sutureRemovalDateKey, -sutureLead),
            reminderDaysBefore: sutureLead,
            daysLeft: sutureDaysLeft,
            urgency: sutureDaysLeft <= 0 ? 'urgent' : 'soon',
            targetModule: 'implant',
            patientId: im.patientId,
            patientName: im.patientName,
            patientPhone: patPhone,
            doctorName: im.stageDoctors?.surgery || im.doctorName,
            toothPalmer: im.toothPalmer,
            procedureTag: 'کشیدن بخیه',
          });
        }
      }

      // 5b. Warranty Replacement Follow-up Alert
      if (im.warrantyStatus === 'failed_warranty_claim') {
        list.push({
          id: `not-imp-war-${im.id}`,
          category: 'implant',
          title: `پیگیری گارانتی تعویض فیکسچر ${im.patientName}`,
          subtitle: `تعویض گارانتی شرکت ${im.brand} · دندان ${formatPalmerUnicode(im.toothPalmer)} · علت: ${im.failureReason || 'عدم استئواینتگریشن'}`,
          dueDateKey: im.reimplantDateKey || today,
          triggerDateKey: today,
          reminderDaysBefore: 0,
          daysLeft: im.reimplantDateKey ? diffJalaliDays(today, im.reimplantDateKey) : 0,
          urgency: 'urgent',
          targetModule: 'implant',
          patientId: im.patientId,
          patientName: im.patientName,
          patientPhone: patPhone,
          doctorName: im.doctorName,
          toothPalmer: im.toothPalmer,
          procedureTag: 'گارانتی فیکسچر',
        });
      }

      // 5c. Main 7-Stage Implant Milestone Reminder + 6-Month & 1/3/5-Year Warranty Checkups
      if (im.stage === 'delivered') {
        const baseDeliveryKey = im.deliveryDateKey || im.surgeryDateKey;
        if (baseDeliveryKey && /^\d{4}-\d{2}-\d{2}$/.test(baseDeliveryKey)) {
          const recallDueKey = addDaysToJalaliKey(baseDeliveryKey, 180);
          const recallDaysLeft = diffJalaliDays(today, recallDueKey);
          if (recallDaysLeft <= 14 && recallDaysLeft >= -30) {
            list.push({
              id: `not-imp-recall-${im.id}`,
              category: 'implant',
              title: `چکاپ ۶ ماهه روکش ایمپلنت ${im.patientName}`,
              subtitle: `کنترل رادیوگرافی و اکلوژن پیچ روکش · دندان ${formatPalmerUnicode(im.toothPalmer)} · ${im.brand} · ${im.stageDoctors?.delivered || im.doctorName}`,
              dueDateKey: recallDueKey,
              triggerDateKey: addDaysToJalaliKey(recallDueKey, -7),
              reminderDaysBefore: 7,
              daysLeft: recallDaysLeft,
              urgency: recallDaysLeft <= 0 ? 'soon' : 'normal',
              targetModule: 'implant',
              patientId: im.patientId,
              patientName: im.patientName,
              patientPhone: patPhone,
              doctorName: im.stageDoctors?.delivered || im.doctorName,
              toothPalmer: im.toothPalmer,
              procedureTag: 'چکاپ ۶ ماهه',
              subBadge: 'چکاپ ۶ ماهه',
            });
          }

          // 1-Year, 3-Year, and 5-Year Implant Warranty & Bone-Level Checkup Milestones
          for (const yr of [1, 3, 5] as const) {
            const warDueKey = addDaysToJalaliKey(baseDeliveryKey, yr * 365);
            const warDaysLeft = diffJalaliDays(today, warDueKey);
            if (warDaysLeft <= 30 && warDaysLeft >= -45) {
              list.push({
                id: `not-imp-war-checkup-${im.id}-${yr}y`,
                category: 'implant',
                title: `چکاپ و گارانتی ${toPersianDigits(yr)} ساله ایمپلنت ${im.patientName}`,
                subtitle: `کنترل سطح استخوان و گارانتی ${im.brand} · دندان ${formatPalmerUnicode(im.toothPalmer)}`,
                dueDateKey: warDueKey,
                triggerDateKey: addDaysToJalaliKey(warDueKey, -14),
                reminderDaysBefore: 14,
                daysLeft: warDaysLeft,
                urgency: warDaysLeft <= 0 ? 'soon' : 'normal',
                targetModule: 'implant',
                patientId: im.patientId,
                patientName: im.patientName,
                patientPhone: patPhone,
                doctorName: im.stageDoctors?.delivered || im.doctorName,
                toothPalmer: im.toothPalmer,
                procedureTag: `گارانتی ${toPersianDigits(yr)} ساله`,
                subBadge: `گارانتی ${toPersianDigits(yr)} ساله`,
              });
              break;
            }
          }
        }
        return;
      }
      const targetDate =
        im.stage === 'planned'
          ? im.surgeryDateKey
          : im.stage === 'surgery' || im.stage === 'osseointegration'
          ? im.healingDateKey || im.surgeryDateKey
          : im.stage === 'healing'
          ? im.impressionDateKey || im.healingDateKey
          : im.stage === 'impression'
          ? im.labOrderDateKey || im.impressionDateKey
          : im.deliveryDateKey || im.labOrderDateKey;
      if (!targetDate) return;
      const daysLeft = diffJalaliDays(today, targetDate);
      const lead = im.reminderDaysBefore ?? reminderPrefs.implantDaysBefore;
      const stageDoc = im.stageDoctors?.[im.stage] || im.doctorName;
      const osseoTag = im.osseoMonths ? ` · پروتکل ${toPersianDigits(im.osseoMonths)} ماهه` : '';
      const sumSurgeryItems = (im.surgeryItems || []).reduce((s, it) => s + (it.patientFee || 0), 0);
      const sumSessionPaid = (im.sessionPayments || []).reduce((s, sp) => s + (sp.amount || 0), 0);
      const effTotal = sumSurgeryItems > 0 ? sumSurgeryItems : im.totalCost || 0;
      const effPaid = Math.max(im.paidAmount || 0, sumSessionPaid);
      const remBalance = Math.max(0, effTotal - effPaid);
      list.push({
        id: `not-imp-${im.id}`,
        category: 'implant',
        title: `ایمپلنت ${im.patientName} (${implantStageShortTags[im.stage]})`,
        subtitle: `${implantNextStageLabels[im.stage]} · دندان ${formatPalmerUnicode(im.toothPalmer)} · ${im.brand}${osseoTag} · ${stageDoc}`,
        dueDateKey: targetDate,
        triggerDateKey: addDaysToJalaliKey(targetDate, -lead),
        reminderDaysBefore: lead,
        daysLeft,
        urgency: daysLeft <= 0 ? 'urgent' : daysLeft <= lead ? 'soon' : 'normal',
        targetModule: 'implant',
        patientId: im.patientId,
        patientName: im.patientName,
        patientPhone: patPhone,
        doctorName: stageDoc,
        toothPalmer: im.toothPalmer,
        procedureTag: implantStageShortTags[im.stage],
        amount: remBalance > 0 ? remBalance : undefined,
      });
    });

    // 6. Low Inventory & Expiry Alerts (کمبود + انقضای مواد + سفارش مستقیم تامین‌کننده)
    const expLead = reminderPrefs.inventoryExpiryDaysBefore ?? 30;
    inventory.forEach((item) => {
      const supTxt = item.supplier ? ` · تأمین‌کننده: ${item.supplier}` : '';
      if (item.quantity <= item.minQuantity) {
        list.push({
          id: `not-inv-${item.id}`,
          category: 'inventory',
          title: `کمبود انبار و سفارش مجدد: ${item.name}`,
          subtitle: `موجودی ${toPersianDigits(item.quantity)} ${item.unit} (حداقل ${toPersianDigits(item.minQuantity)})${supTxt}`,
          dueDateKey: today,
          triggerDateKey: today,
          reminderDaysBefore: 0,
          daysLeft: 0,
          urgency: 'urgent',
          targetModule: 'inventory',
          subBadge: 'سفارش انبار',
        });
      }
      if (item.expiryKey && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryKey)) {
        const expDaysLeft = diffJalaliDays(today, item.expiryKey);
        if (expDaysLeft <= expLead) {
          list.push({
            id: `not-inv-exp-${item.id}`,
            category: 'inventory',
            title:
              expDaysLeft < 0
                ? `منقضی‌شده در انبار: ${item.name}`
                : `نزدیک به انقضا: ${item.name}`,
            subtitle: `انقضا: ${formatJalaliDisplay(item.expiryKey)} · موجودی ${toPersianDigits(item.quantity)} ${item.unit}${supTxt}`,
            dueDateKey: item.expiryKey,
            triggerDateKey: addDaysToJalaliKey(item.expiryKey, -expLead),
            reminderDaysBefore: expLead,
            daysLeft: expDaysLeft,
            urgency: expDaysLeft <= 7 ? 'urgent' : 'soon',
            targetModule: 'inventory',
            subBadge: expDaysLeft < 0 ? 'منقضی' : 'انقضا',
          });
        }
      }
    });

    // 6b. Post-Op 24h Follow-Up (پیگیری ۲۴ ساعته بعد از جراحی/کشیدن/ایمپلنت/اندو)
    const postOpPattern = /(جراحی|کشیدن|ایمپلنت|عصب|اندو|سینوس|پیوند|بایوپسی|لیفت)/;
    treatments.forEach((t) => {
      if (t.status === 'planned' || !t.dateKey) return;
      if (!postOpPattern.test(t.title)) return;
      const daysSince = diffJalaliDays(t.dateKey, today);
      if (daysSince >= 1 && daysSince <= 3) {
        const followDateKey = addDaysToJalaliKey(t.dateKey, 1);
        list.push({
          id: `not-postop-${t.id}`,
          category: 'appointment',
          title: `پیگیری پس از درمان: ${t.patientName}`,
          subtitle: `${t.title} · دندان ${formatPalmerUnicode(t.toothPalmer)} · ${t.doctorName}`,
          dueDateKey: followDateKey,
          triggerDateKey: followDateKey,
          reminderDaysBefore: 0,
          daysLeft: diffJalaliDays(today, followDateKey),
          urgency: daysSince === 1 ? 'urgent' : 'soon',
          targetModule: 'patients',
          patientId: t.patientId,
          patientName: t.patientName,
          patientPhone: findPatientPhone(t.patientId, t.patientName),
          doctorName: t.doctorName,
          toothPalmer: t.toothPalmer,
          procedureTag: 'پیگیری پس از درمان',
          subBadge: 'پس از درمان',
        });
      }
    });

    // 6c. No-Show & Cancelled Appointment Recovery (پیگیری بیماران غایب یا کنسل‌شده بدون نوبت جدید)
    const patientsWithFutureApt = new Set(
      appointments
        .filter(
          (a) =>
            a.dateKey >= today &&
            a.status !== 'cancelled' &&
            a.status !== 'no_show' &&
            a.status !== 'completed'
        )
        .map((a) => a.patientId || a.patientName.trim())
    );
    const recoverySeen = new Set<string>();
    appointments.forEach((a) => {
      if (a.status !== 'no_show' && a.status !== 'cancelled') return;
      const key = a.patientId || a.patientName.trim();
      if (!key || recoverySeen.has(key) || patientsWithFutureApt.has(key)) return;
      const daysSince = diffJalaliDays(a.dateKey, today);
      if (daysSince >= 0 && daysSince <= 14) {
        recoverySeen.add(key);
        list.push({
          id: `not-noshow-${a.id}`,
          category: 'appointment',
          title: `${a.status === 'no_show' ? 'عدم حضور' : 'لغو نوبت'}: ${a.patientName}`,
          subtitle: `نوبت ${formatJalaliDisplay(a.dateKey)} · ${a.reason} · نیاز به نوبت مجدد`,
          dueDateKey: a.dateKey,
          triggerDateKey: today,
          reminderDaysBefore: 0,
          daysLeft: -daysSince,
          urgency: a.status === 'no_show' ? 'urgent' : 'soon',
          targetModule: 'appointments',
          patientId: a.patientId,
          patientName: a.patientName,
          patientPhone: a.patientPhone || findPatientPhone(a.patientId, a.patientName),
          doctorName: a.doctorName,
          procedureTag: 'پیگیری نوبت مجدد',
          subBadge: a.status === 'no_show' ? 'عدم حضور' : 'لغو نوبت',
        });
      }
    });

    // 6d. Unaccepted Planned Treatments Follow-Up (طرح درمان‌های پیشنهادی معوق)
    const plannedThreshold = reminderPrefs.plannedFollowupDays ?? 14;
    treatments.forEach((t) => {
      if (t.status !== 'planned' || !t.dateKey) return;
      const ageDays = diffJalaliDays(t.dateKey, today);
      if (ageDays >= plannedThreshold && ageDays <= 90) {
        const targetKey = addDaysToJalaliKey(t.dateKey, plannedThreshold);
        list.push({
          id: `not-plan-${t.id}`,
          category: 'appointment',
          title: `پیگیری طرح درمان: ${t.patientName}`,
          subtitle: `${t.title} (${formatToman(t.finalPrice)}) · ${toPersianDigits(ageDays)} روز گذشته`,
          dueDateKey: targetKey,
          triggerDateKey: targetKey,
          reminderDaysBefore: 0,
          daysLeft: diffJalaliDays(today, targetKey),
          urgency: 'normal',
          targetModule: 'patients',
          patientId: t.patientId,
          patientName: t.patientName,
          patientPhone: findPatientPhone(t.patientId, t.patientName),
          doctorName: t.doctorName,
          toothPalmer: t.toothPalmer,
          amount: t.finalPrice,
          subBadge: 'طرح درمان',
        });
      }
    });

    // 6e. Overdue Insurance Claims (پیگیری مطالبات بیمه ارسال‌شده و تسویه‌نشده)
    const insOverdueDays = reminderPrefs.insuranceOverdueDays ?? 30;
    treatments.forEach((t) => {
      if (t.status === 'planned') return;
      if ((t.insuranceShare || 0) <= 0) return;
      if (t.insuranceClaimStatus !== 'submitted') return;
      const ageDays = diffJalaliDays(t.dateKey || today, today);
      if (ageDays >= insOverdueDays) {
        const targetKey = addDaysToJalaliKey(t.dateKey || today, insOverdueDays);
        list.push({
          id: `not-ins-overdue-${t.id}`,
          category: 'check',
          title: `پیگیری مطالبه بیمه: ${t.patientName}`,
          subtitle: `${t.title} · سهم بیمه ${formatToman(t.insuranceShare || 0)} (${toPersianDigits(ageDays)} روز)`,
          dueDateKey: targetKey,
          triggerDateKey: targetKey,
          reminderDaysBefore: 0,
          daysLeft: diffJalaliDays(today, targetKey),
          urgency: 'soon',
          targetModule: 'finance',
          patientId: t.patientId,
          patientName: t.patientName,
          patientPhone: findPatientPhone(t.patientId, t.patientName),
          doctorName: t.doctorName,
          amount: t.insuranceShare,
          subBadge: 'مطالبه بیمه',
        });
      }
    });

    // 6f. Patient Birthdays (یادآور تبریک تولد بیماران تا ۳ روز آینده)
    const todayJ = parseJalaliKey(today);
    patients.forEach((p) => {
      if (!p.birthMonth || !p.birthDay) return;
      const bdayKeyThisYear = jalaliToKey(todayJ.jy, p.birthMonth, Math.min(p.birthDay, p.birthMonth <= 6 ? 31 : p.birthMonth <= 11 ? 30 : 29));
      const daysLeft = diffJalaliDays(today, bdayKeyThisYear);
      if (daysLeft >= 0 && daysLeft <= 3) {
        list.push({
          id: `not-bday-${p.id}-${todayJ.jy}`,
          category: 'appointment',
          title: `تولد ${p.fullName}`,
          subtitle: daysLeft === 0 ? 'امروز تولد بیمار است · ارسال پیامک تبریک' : `${toPersianDigits(daysLeft)} روز تا تولد بیمار`,
          dueDateKey: bdayKeyThisYear,
          triggerDateKey: addDaysToJalaliKey(bdayKeyThisYear, -1),
          reminderDaysBefore: 1,
          daysLeft,
          urgency: daysLeft === 0 ? 'soon' : 'normal',
          targetModule: 'patients',
          patientId: p.id,
          patientName: p.fullName,
          patientPhone: p.phone,
          procedureTag: 'تبریک تولد',
          subBadge: 'تولد',
        });
      }
    });

    // 6g. Autoclave Weekly Spore Test Alert (یادآور تست اسپور هفتگی اتوکلاو)
    const autoclaveLogs = reminderPrefs.autoclaveLogs ?? [];
    if (autoclaveLogs.length > 0) {
      const sporeLogs = autoclaveLogs
        .filter((l) => l.sporeTestDone)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      const latestSpore = sporeLogs[0];
      const failedSpore = latestSpore && latestSpore.sporeTestResult === 'positive_fail';
      const sporeAge = latestSpore ? diffJalaliDays(latestSpore.dateKey, today) : 99;
      if (failedSpore || sporeAge >= 7) {
        const dueKey = latestSpore ? addDaysToJalaliKey(latestSpore.dateKey, 7) : today;
        list.push({
          id: `not-autoclave-spore-${dueKey}`,
          category: 'inventory',
          title: failedSpore ? 'خطای تست اسپور اتوکلاو!' : 'موعد تست اسپور هفتگی اتوکلاو',
          subtitle: failedSpore
            ? `تست ${formatJalaliDisplay(latestSpore.dateKey)} مثبت (مردود) · نیاز به بررسی فوری`
            : latestSpore
            ? `آخرین تست: ${formatJalaliDisplay(latestSpore.dateKey)} (${toPersianDigits(sporeAge)} روز پیش)`
            : 'تست اسپور بیولوژیک ثبت نشده است',
          dueDateKey: dueKey,
          triggerDateKey: dueKey,
          reminderDaysBefore: 0,
          daysLeft: failedSpore ? 0 : diffJalaliDays(today, dueKey),
          urgency: 'urgent',
          targetModule: 'inventory',
          subBadge: 'اتوکلاو',
        });
      }
    }

    // 6h. Fixed & Recurring Monthly Clinic Expenses (یادآور خودکار هزینه‌های ثابت ماهانه و قبوض معوق)
    const expenseLead = reminderPrefs.expenseDaysBefore ?? 3;
    financials.forEach((f) => {
      if (f.kind !== 'expense' || f.subType === 'shift_close' || f.subType === 'refund' || f.subType === 'pos_transfer') return;
      if (f.status === 'returned') return;
      let targetDue = f.dueDateKey;
      if (f.isRecurringExpense && f.status === 'paid' && f.recurringDay) {
        const nextM = todayJ.jm === 12 ? 1 : todayJ.jm + 1;
        const nextY = todayJ.jm === 12 ? todayJ.jy + 1 : todayJ.jy;
        const clampedCurDay = Math.min(f.recurringDay, todayJ.jm <= 6 ? 31 : todayJ.jm <= 11 ? 30 : 29);
        const curMonthDue = jalaliToKey(todayJ.jy, todayJ.jm, clampedCurDay);
        const curDiff = diffJalaliDays(today, curMonthDue);
        if (curDiff >= 0 && curDiff <= expenseLead) {
          targetDue = curMonthDue;
        } else {
          const clampedNextDay = Math.min(f.recurringDay, nextM <= 6 ? 31 : nextM <= 11 ? 30 : 29);
          targetDue = jalaliToKey(nextY, nextM, clampedNextDay);
        }
      } else if (f.status !== 'pending') {
        return;
      }
      if (!targetDue) return;
      const daysLeft = diffJalaliDays(today, targetDue);
      if (daysLeft <= expenseLead && daysLeft >= -30) {
        list.push({
          id: `not-exp-${f.id}-${targetDue}`,
          category: 'check',
          title: `${f.isRecurringExpense ? 'هزینه ثابت ماهانه' : 'موعد هزینه مطب'}: ${f.title}`,
          subtitle: `${formatToman(f.amount)} · سررسید ${formatJalaliDisplay(targetDue)}`,
          dueDateKey: targetDue,
          triggerDateKey: addDaysToJalaliKey(targetDue, -expenseLead),
          reminderDaysBefore: expenseLead,
          daysLeft,
          urgency: daysLeft <= 1 ? 'urgent' : 'soon',
          targetModule: 'finance',
          amount: f.amount,
          subBadge: f.isRecurringExpense ? 'هزینه ثابت' : 'هزینه مطب',
        });
      }
    });

    // 6i. 6-Month Dental Recall & Inactive Patients (>180 days without visit)
    const recallLead = reminderPrefs.recallDaysBefore ?? 7;
    const lastVisitByPatient = new Map<string, string>();
    treatments.forEach((t) => {
      if (t.status === 'planned' || !t.dateKey || !t.patientId) return;
      const cur = lastVisitByPatient.get(t.patientId);
      if (!cur || t.dateKey > cur) lastVisitByPatient.set(t.patientId, t.dateKey);
    });
    appointments.forEach((a) => {
      if (a.status !== 'completed' || !a.dateKey || !a.patientId) return;
      const cur = lastVisitByPatient.get(a.patientId);
      if (!cur || a.dateKey > cur) lastVisitByPatient.set(a.patientId, a.dateKey);
    });

    let inactiveAdded = 0;
    patients.forEach((p) => {
      if (patientsWithFutureApt.has(p.id) || patientsWithFutureApt.has(p.fullName.trim())) return;
      if (p.recallDateKey) {
        const daysLeft = diffJalaliDays(today, p.recallDateKey);
        if (daysLeft <= recallLead && daysLeft >= -60) {
          list.push({
            id: `not-recall-${p.id}-${p.recallDateKey}`,
            category: 'appointment',
            title: `چکاپ دوره‌ای (Recall): ${p.fullName}`,
            subtitle: `موعد چکاپ ۶ ماهه ${formatJalaliDisplay(p.recallDateKey)} · تماس برای نوبت`,
            dueDateKey: p.recallDateKey,
            triggerDateKey: addDaysToJalaliKey(p.recallDateKey, -recallLead),
            reminderDaysBefore: recallLead,
            daysLeft,
            urgency: daysLeft <= 0 ? 'soon' : 'normal',
            targetModule: 'patients',
            patientId: p.id,
            patientName: p.fullName,
            patientPhone: p.phone,
            procedureTag: 'چکاپ دوره‌ای',
            subBadge: 'ریکال ۶ ماهه',
          });
          return;
        }
      }
      if (inactiveAdded < 20) {
        const lastVisit = lastVisitByPatient.get(p.id);
        if (lastVisit) {
          const daysSince = diffJalaliDays(lastVisit, today);
          if (daysSince >= 180) {
            inactiveAdded += 1;
            const targetKey = addDaysToJalaliKey(lastVisit, 180);
            list.push({
              id: `not-inactive-${p.id}`,
              category: 'appointment',
              title: `بیمار غیرفعال (+۶ ماه): ${p.fullName}`,
              subtitle: `آخرین مراجعه ${formatJalaliDisplay(lastVisit)} (${toPersianDigits(daysSince)} روز پیش)`,
              dueDateKey: targetKey,
              triggerDateKey: targetKey,
              reminderDaysBefore: 0,
              daysLeft: -Math.max(0, daysSince - 180),
              urgency: 'normal',
              targetModule: 'patients',
              patientId: p.id,
              patientName: p.fullName,
              patientPhone: p.phone,
              procedureTag: 'چکاپ دوره‌ای',
              subBadge: 'غیرفعال ۶ ماهه',
            });
          }
        }
      }
    });

    // 6j. Clinic Licenses, Malpractice Insurance & Equipment Service / Calibration
    (reminderPrefs.complianceItems ?? []).forEach((item) => {
      if (!item.dueDateKey) return;
      const lead = item.reminderDaysBefore ?? 30;
      const daysLeft = diffJalaliDays(today, item.dueDateKey);
      if (daysLeft <= lead) {
        const catBadge =
          item.category === 'license'
            ? 'پروانه مطب'
            : item.category === 'malpractice_insurance'
            ? 'بیمه مسئولیت'
            : item.category === 'equipment_service'
            ? 'سرویس تجهیزات'
            : item.category === 'calibration'
            ? 'کالیبراسیون'
            : 'اظهارنامه مالیاتی';
        list.push({
          id: `not-comp-${item.id}`,
          category: item.category === 'tax_filing' ? 'check' : 'inventory',
          title: `${catBadge}: ${item.title}`,
          subtitle: `${item.provider ? `${item.provider} · ` : ''}سررسید ${formatJalaliDisplay(item.dueDateKey)}`,
          dueDateKey: item.dueDateKey,
          triggerDateKey: addDaysToJalaliKey(item.dueDateKey, -lead),
          reminderDaysBefore: lead,
          daysLeft,
          urgency: daysLeft <= 7 ? 'urgent' : 'soon',
          targetModule: 'reminders',
          subBadge: catBadge,
        });
      }
    });

    // 6k. Pre-Visit Missing Dossier / Medical History / Consent Readiness Alert (نقص پرونده قبل از نوبت فردا و امروز)
    const invasiveAptPattern = /(ایمپلنت|جراحی|عصب|کشیدن|سینوس|پیوند|بایوپسی|لیفت)/;
    appointments.forEach((a) => {
      if (
        a.status === 'cancelled' ||
        a.status === 'completed' ||
        a.status === 'waitlist' ||
        a.status === 'no_show'
      ) {
        return;
      }
      const daysLeft = diffJalaliDays(today, a.dateKey);
      if (daysLeft < 0 || daysLeft > 2) return;
      const pat = a.patientId ? patientIndexes.byId.get(a.patientId) : undefined;
      if (!pat) return;
      const missing: string[] = [];
      if (!pat.nationalId || pat.nationalId.replace(/\D/g, '').length < 8) {
        missing.push('کد ملی');
      }
      const hasMedChecklist = Object.values(pat.medicalChecklist || {}).some(Boolean);
      if (!pat.medicalAlerts?.trim() && !hasMedChecklist && !pat.lastIntakeAtIso) {
        missing.push('شرح‌حال پزشکی');
      }
      if (invasiveAptPattern.test(a.reason) && !pat.lastIntakeAtIso) {
        missing.push('رضایت‌نامه جراحی');
      }
      if (missing.length === 0) return;
      list.push({
        id: `not-previsit-${a.id}`,
        category: 'appointment',
        title: `نقص پرونده قبل از نوبت: ${a.patientName}`,
        subtitle: `موارد ناقص: ${missing.join(' · ')} — نوبت ${formatJalaliDisplay(a.dateKey)} ساعت ${a.time}`,
        dueDateKey: a.dateKey,
        triggerDateKey: addDaysToJalaliKey(a.dateKey, -1),
        reminderDaysBefore: 1,
        daysLeft,
        urgency: daysLeft === 0 ? 'urgent' : 'soon',
        targetModule: 'patients',
        patientId: pat.id,
        patientName: pat.fullName,
        patientPhone: pat.phone || a.patientPhone,
        doctorName: a.doctorName,
        procedureTag: a.reason,
        subBadge: 'نقص پرونده',
      });
    });

    // 7. Manual Custom Clinic Reminders
    customReminders.forEach((cr) => {
      if (cr.done) return;
      const daysLeft = diffJalaliDays(today, cr.dueDateKey);
      const targetMod: ClinicNotification['targetModule'] =
        cr.category === 'appointment'
          ? 'appointments'
          : cr.category === 'lab'
          ? 'lab'
          : cr.category === 'implant'
          ? 'implant'
          : cr.category === 'inventory'
          ? 'inventory'
          : cr.category === 'check' || cr.category === 'installment'
          ? 'finance'
          : cr.patientId || cr.patientName
          ? 'patients'
          : 'reminders';
      list.push({
        id: `not-custom-${cr.id}`,
        category: cr.category,
        title: cr.title,
        subtitle: cr.notes || (cr.patientName ? `بیمار: ${cr.patientName}` : 'یادآوری مطب'),
        dueDateKey: cr.dueDateKey,
        triggerDateKey: cr.dueDateKey,
        reminderDaysBefore: 0,
        daysLeft,
        urgency: cr.priority === 'high' || daysLeft <= 0 ? 'urgent' : cr.priority === 'medium' ? 'soon' : 'normal',
        targetModule: targetMod,
        patientId: cr.patientId,
        patientName: cr.patientName,
        patientPhone: findPatientPhone(cr.patientId, cr.patientName),
        isCustom: true,
        customReminderId: cr.id,
        time: cr.time,
        assignedToStaffId: cr.assignedToStaffId,
        assignedToName: cr.assignedToName,
        recurrence: cr.recurrence,
      });
    });

    const dismissedSet = new Set(reminderPrefs.dismissedReminderIds ?? []);
    const snoozedMap = reminderPrefs.snoozedReminders ?? {};
    return list
      .filter((n) => {
        if (dismissedSet.has(n.id)) return false;
        const snoozedUntil = snoozedMap[n.id];
        if (snoozedUntil && snoozedUntil > today) return false;
        return true;
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [
    firebaseUser,
    patients,
    patientIndexes,
    financials,
    treatments,
    appointments,
    labOrders,
    labs,
    implants,
    inventory,
    reminderPrefs,
    customReminders,
    getPatientDebtInfo,
  ]);

  const hiddenRemindersCount = useMemo(() => {
    const today = getTodayJalaliKey();
    const dismissedCount = (reminderPrefs.dismissedReminderIds ?? []).length;
    const activeSnoozedCount = Object.values(reminderPrefs.snoozedReminders ?? {}).filter(
      (until) => until > today
    ).length;
    return dismissedCount + activeSnoozedCount;
  }, [reminderPrefs]);

  // Dispatch OS-level global reminders & iOS/Android Home Screen app badge count automatically
  // Also re-triggers whenever the user returns to the phone app (visibilitychange) or every 15 minutes
  useEffect(() => {
    void syncAppIconBadge(notifications.length);
    if (notifications.length === 0) return;

    const triggerPhoneDispatch = () => {
      const moodSummary = computeClinicMood({
        appointments,
        treatments,
        labOrders,
        implants,
        financials,
        inventory,
        notifications,
        reminderPrefs,
        customReminders,
      });
      const quietCfg = {
        quietHoursEnabled: reminderPrefs.quietHoursEnabled,
        quietStartHour: reminderPrefs.quietStartHour,
        quietEndHour: reminderPrefs.quietEndHour,
      };
      void dispatchGlobalReminders(notifications, moodSummary.mood, quietCfg);
      void syncClinicRemindersToPushServer(notifications, quietCfg);
      void ensureAlwaysOnPhoneWatchdog();
    };

    const timer = window.setTimeout(triggerPhoneDispatch, 1200);
    const intervalId = window.setInterval(triggerPhoneDispatch, 5 * 60 * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncAppIconBadge(notifications.length);
        triggerPhoneDispatch();
      }
    };
    const onPhoneActivated = () => {
      void syncAppIconBadge(notifications.length);
      triggerPhoneDispatch();
    };
    const onReconnectOrFocus = () => {
      void syncAppIconBadge(notifications.length);
      triggerPhoneDispatch();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('minadental:phone-capabilities-activated', onPhoneActivated);
    window.addEventListener('focus', onReconnectOrFocus);
    window.addEventListener('online', onReconnectOrFocus);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('minadental:phone-capabilities-activated', onPhoneActivated);
      window.removeEventListener('focus', onReconnectOrFocus);
      window.removeEventListener('online', onReconnectOrFocus);
    };
  }, [
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    labs,
    notifications,
    reminderPrefs,
    customReminders,
  ]);

  // Sync OS Home-Screen Widgets automatically (deferred off critical paint path)
  useEffect(() => {
    if (!firebaseUser) return;
    const timer = window.setTimeout(() => {
      const payload = buildLivePhoneWidgetPayload({
        appointments,
        treatments,
        labOrders,
        implants,
        financials,
        inventory,
        notifications,
        reminderPrefs,
        customReminders,
      });
      void syncPhoneHomeWidgets(payload);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    firebaseUser,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    notifications,
    reminderPrefs,
    customReminders,
  ]);

  const refreshAutoBackupStatus = useCallback(async () => {
    if (!firebaseUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const token = await getFirebaseIdToken();
      if (!token) return;
      const res = await fetch('/api/sql/backups/auto-status', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        totalBackups?: number;
        autoSaveCount?: number;
        lastBackupAtIso?: string | null;
        lastBackupLabel?: string | null;
        lastBackupSummary?: string | null;
        lastDailyDateKey?: string | null;
        inFlight?: boolean;
        pending?: boolean;
        lastError?: string | null;
      } | null;
      if (!data?.ok) return;
      setAutoBackupStatus((prev) => ({
        ...prev,
        cloud: {
          ok: !data.lastError && Boolean(data.lastBackupAtIso),
          lastAtIso: data.lastBackupAtIso ?? prev.cloud.lastAtIso,
          lastLabel: data.lastBackupLabel ?? prev.cloud.lastLabel,
          lastSummary: data.lastBackupSummary ?? prev.cloud.lastSummary,
          totalBackups: data.totalBackups ?? prev.cloud.totalBackups,
          autoSaveCount: data.autoSaveCount ?? prev.cloud.autoSaveCount,
          lastDailyDateKey: data.lastDailyDateKey ?? prev.cloud.lastDailyDateKey,
          inFlight: Boolean(data.inFlight),
          pending: Boolean(data.pending),
          error: data.lastError || undefined,
        },
      }));
    } catch {
      // keep previous status honestly
    }
  }, [firebaseUser]);

  // Keep cloud backup status fresh on login & reconnect
  useEffect(() => {
    if (!firebaseUser) return;
    void refreshAutoBackupStatus();
  }, [firebaseUser, refreshAutoBackupStatus]);

  // Sync drive connected flag into autoBackupStatus honestly
  useEffect(() => {
    setAutoBackupStatus((prev) => ({
      ...prev,
      enabled: reminderPrefs.autoBackupOnChange !== false,
      local: { ...prev.local, count: backups.length },
      drive: { ...prev.drive, connected: driveConnected },
    }));
  }, [reminderPrefs.autoBackupOnChange, backups.length, driveConnected]);

  // Triple auto-backup on EVERY real data change:
  // 1) Local IndexedDB (2s debounce, checksum-deduped, preserves manual backups)
  // 2) Cloud PostgreSQL (handled automatically on server 3s after every mutation; status polled at 5s)
  // 3) Google Drive (12s debounce, single-flight, never overwrites/deletes existing Drive files)
  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const enabled = reminderPrefs.autoBackupOnChange !== false;
    if (!enabled) return;

    const payloadJson = exportClinicJson();
    const checksum = computeFastChecksum(payloadJson);

    // Seed hashes on initial hydration so simply opening the app never creates duplicate backups
    if (!autoBackupSeededRef.current) {
      autoBackupSeededRef.current = true;
      lastLocalAutoHashRef.current = checksum;
      lastDriveAutoHashRef.current = checksum;
      return;
    }

    // 1) Local IndexedDB automatic snapshot
    let localTimer: number | null = null;
    if (checksum !== lastLocalAutoHashRef.current) {
      localTimer = window.setTimeout(() => {
        try {
          const timeStr = getCurrentIranTehranTimeHHMM();
          const autoBackup: ClinicBackup = {
            id: securePrefixedId('bkp-local-auto', 8),
            label: 'پشتیبان خودکار محلی (پس از ثبت تغییر)',
            jalaliDateKey: getTodayJalaliKey(),
            jalaliTime: timeStr,
            createdBy: activeStaff.name || 'سیستم خودکار',
            summary: `${totalCloudPatients ?? patients.length} بیمار · ${treatments.length} درمان · ${financials.length} سند مالی · ${customReminders.length} یادآور`,
            payloadJson,
          };
          lastLocalAutoHashRef.current = checksum;
          setBackups((prev) => trimBackupsPreservingManual([autoBackup, ...prev], 25));
          setAutoBackupStatus((prev) => ({
            ...prev,
            local: {
              ok: true,
              lastAtIso: new Date().toISOString(),
              count: Math.min(25, prev.local.count + 1),
              error: undefined,
            },
          }));
        } catch (err) {
          setAutoBackupStatus((prev) => ({
            ...prev,
            local: {
              ...prev.local,
              ok: false,
              error: err instanceof Error ? err.message : 'خطا در پشتیبان محلی',
            },
          }));
        }
      }, 2000);
    }

    // 2) Refresh Cloud PostgreSQL auto-backup status after server's 3s mutation backup fires
    let cloudStatusTimer: number | null = null;
    if (firebaseUser) {
      cloudStatusTimer = window.setTimeout(() => {
        void refreshAutoBackupStatus();
      }, 5500);
    }

    // 3) Automatic Google Drive snapshot upload (single-flight trailing debounce)
    let driveTimer: number | null = null;
    if (checksum !== lastDriveAutoHashRef.current) {
      driveAutoPendingRef.current = true;
      const runDriveAutoUpload = async () => {
        const token = getDriveAccessToken();
        const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
        if (!token || !firebaseUser) {
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              ...prev.drive,
              connected: false,
              syncing: false,
              pending: true,
            },
          }));
          return;
        }
        if (!isOnline) {
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              ...prev.drive,
              connected: true,
              syncing: false,
              pending: true,
              error: 'آفلاین — پس از اتصال اینترنت ارسال می‌شود.',
            },
          }));
          return;
        }
        if (driveAutoInFlightRef.current) return;
        driveAutoInFlightRef.current = true;
        setAutoBackupStatus((prev) => ({
          ...prev,
          drive: { ...prev.drive, connected: true, syncing: true, error: undefined },
        }));
        try {
          const latestHash = computeFastChecksum(exportClinicJson());
          const fileName = `MinaDental-AutoBackup-ENC-${getTodayJalaliKey()}-${Date.now()}.json`;
          const uploaded = await uploadChangedSnapshot(token, fileName);
          lastDriveAutoHashRef.current = latestHash;
          driveAutoPendingRef.current = false;
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              connected: true,
              syncing: false,
              pending: false,
              lastAtIso: new Date().toISOString(),
              lastFileName: uploaded.name || fileName,
              error: undefined,
            },
          }));
          void listGoogleDriveBackups(token)
            .then((files) => setDriveFiles(files))
            .catch(() => {});
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          const authExpired = msg.includes('(401)') || msg.includes('(403)');
          if (authExpired) setDriveConnected(false);
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              ...prev.drive,
              connected: !authExpired,
              syncing: false,
              pending: true,
              error: msg === 'DRIVE_LOCKED' ? 'برای ارسال تغییرات، یک پشتیبان رمزدار در این نشست بسازید.' : authExpired
                ? 'دسترسی گوگل درایو منقضی شده — برای همگام‌سازی خودکار دوباره متصل شوید.'
                : 'ارسال خودکار به گوگل درایو ناموفق بود؛ در اتصال بعدی تکرار می‌شود.',
            },
          }));
        } finally {
          driveAutoInFlightRef.current = false;
        }
      };

      driveTimer = window.setTimeout(() => {
        void runDriveAutoUpload();
      }, 12_000);
    }

    return () => {
      if (localTimer !== null) window.clearTimeout(localTimer);
      if (cloudStatusTimer !== null) window.clearTimeout(cloudStatusTimer);
      if (driveTimer !== null) window.clearTimeout(driveTimer);
    };
  }, [
    clinicName,
    services,
    labs,
    reminderPrefs,
    staff,
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    messages,
    customReminders,
    exportClinicJson,
    uploadChangedSnapshot,
    activeStaff.name,
    totalCloudPatients,
    firebaseUser,
    driveConnected,
    refreshAutoBackupStatus,
  ]);

  // Flush pending Google Drive auto-backup & refresh cloud status when back online or Drive reconnects
  useEffect(() => {
    const flushPendingDriveAndCloud = () => {
      if (firebaseUser) void refreshAutoBackupStatus();
      if (!driveAutoPendingRef.current || driveAutoInFlightRef.current) return;
      if (reminderPrefs.autoBackupOnChange === false || !driveConnected || !firebaseUser) return;
      const token = getDriveAccessToken();
      if (!token) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      driveAutoInFlightRef.current = true;
      setAutoBackupStatus((prev) => ({
        ...prev,
        drive: { ...prev.drive, connected: true, syncing: true, error: undefined },
      }));
      const localHashAtStart = computeFastChecksum(exportClinicJson());
      const fileName = `MinaDental-AutoBackup-ENC-${getTodayJalaliKey()}-${Date.now()}.json`;
      void uploadChangedSnapshot(token, fileName)
        .then((uploaded) => {
          lastDriveAutoHashRef.current = localHashAtStart;
          driveAutoPendingRef.current = false;
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              connected: true,
              syncing: false,
              pending: false,
              lastAtIso: new Date().toISOString(),
              lastFileName: uploaded.name || fileName,
              error: undefined,
            },
          }));
          return listGoogleDriveBackups(token).then((files) => setDriveFiles(files));
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : '';
          const authExpired = msg.includes('(401)') || msg.includes('(403)');
          if (authExpired) setDriveConnected(false);
          setAutoBackupStatus((prev) => ({
            ...prev,
            drive: {
              ...prev.drive,
              connected: !authExpired,
              syncing: false,
              pending: true,
              error: msg === 'DRIVE_LOCKED' ? 'برای ارسال تغییرات، یک پشتیبان رمزدار در این نشست بسازید.' : authExpired
                ? 'دسترسی گوگل درایو منقضی شده — برای همگام‌سازی خودکار دوباره متصل شوید.'
                : 'ارسال خودکار به گوگل درایو ناموفق بود؛ دوباره تلاش خواهد شد.',
            },
          }));
        })
        .finally(() => {
          driveAutoInFlightRef.current = false;
        });
    };

    window.addEventListener('online', flushPendingDriveAndCloud);
    if (driveConnected && driveAutoPendingRef.current) {
      const t = window.setTimeout(flushPendingDriveAndCloud, 1500);
      return () => {
        window.clearTimeout(t);
        window.removeEventListener('online', flushPendingDriveAndCloud);
      };
    }
    return () => {
      window.removeEventListener('online', flushPendingDriveAndCloud);
    };
  }, [driveConnected, firebaseUser, reminderPrefs.autoBackupOnChange, exportClinicJson, uploadChangedSnapshot, refreshAutoBackupStatus]);

  // Daily off-device archives are produced by Supabase, even with the PWA closed.
  // Catch up the last week on foreground/resume. Keep these separate from
  // the app's manually restorable JSON exports. Only ciphertext enters Cache Storage.
  useEffect(() => {
    if (!isAdminUser || (!firebaseUser && !getStaffPasswordSessionUser())) return;
    let stopped = false;
    let busy = false;
    let retryOnResume = false;
    const lifetime = new AbortController();
    const syncDaily = async () => {
      if (stopped || !navigator.onLine || document.hidden) return;
      if (busy) {
        retryOnResume = true;
        return;
      }
      busy = true;
      try {
        const token = firebaseUser ? await getFirebaseIdToken() : null;
        const get = async (suffix: string) => {
          const controller = new AbortController();
          const abort = () => controller.abort();
          if (stopped) throw new Error('ARCHIVE_STOPPED');
          lifetime.signal.addEventListener('abort', abort, {once:true});
          const deadline = window.setTimeout(abort, 90_000);
          try {
            const r = await fetch('/api/sql/backups/daily-archive' + suffix, {
              cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
              headers: token ? { Authorization: 'Bearer ' + token } : {},
            });
            if (!r.ok) throw new Error('ARCHIVE_FAILED');
            return await r.json();
          } finally {
            window.clearTimeout(deadline);
            lifetime.signal.removeEventListener('abort', abort);
          }
        };
        const {days} = await get('');
        if (!Array.isArray(days) || !days.length) throw new Error('ARCHIVE_EMPTY');
        const drive = driveConnected ? getDriveAccessToken() : null;
        const files = drive ? await listGoogleDriveBackups(drive, true).catch(() => null) : null;
        const storage = await window.caches?.open('minadental-daily-encrypted-v1').catch(() => null);
        const verify = async (raw: string, day: string) => {
          const obj = JSON.parse(raw);
          if (obj.day !== day || obj.format !== 'md-pgp-v1' || !obj.body) throw new Error('ARCHIVE_INVALID');
          const bytes = Uint8Array.from(atob(obj.body), c => c.charCodeAt(0));
          const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
            .map(x => x.toString(16).padStart(2,'0')).join('');
          if (hash !== obj.sha) throw new Error('ARCHIVE_CORRUPT');
        };
        let localOk = true;
        let driveOk = Boolean(drive && files);
        for (const day of days) {
          if (stopped) return;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('INVALID_DAY');
          const key = location.origin + '/_md_daily/' + day;
          let raw = await storage?.match(key).then(v => v?.text()).catch(() => undefined);
          if (raw) try { await verify(raw, day); } catch { raw = undefined; }
          if (!raw) {
            raw = JSON.stringify(await get('?day=' + day));
            await verify(raw, day);
            if (stopped) return;
            try {
              if (!storage) throw new Error('LOCAL_UNAVAILABLE');
              await storage.put(key, new Response(raw));
              if ((await (await storage.match(key))?.text()) !== raw) throw new Error('LOCAL_VERIFY');
            } catch { localOk = false; }
          }
          if (!stopped && drive && files) {
            const name = 'MinaDental-Archive-' + day + '-' + JSON.parse(raw).sha + '.pgp.json';
            try {
              const existing = files.find(file => file.name === name);
              if (!existing || day === days[0]) {
                const file = existing ?? await uploadBackupToGoogleDrive(drive, name, raw);
                if (await downloadGoogleDriveBackup(drive, file.id) !== raw) throw new Error('DRIVE_VERIFY');
              }
            } catch { driveOk = false; }
          }
        }
        if (!stopped) setAutoBackupStatus(prev => ({
          ...prev,
          local: {...prev.local, ok: localOk, ...(localOk ? {lastAtIso:new Date().toISOString()} : {})},
          drive: {...prev.drive, pending: !driveOk || driveAutoPendingRef.current, ...(driveOk && !driveAutoPendingRef.current ? {lastAtIso:new Date().toISOString(),error:undefined} : {})},
        }));
      } catch {
        if (!stopped) setAutoBackupStatus(prev => ({...prev, drive:{...prev.drive, pending:true, error:'بررسی نسخه روزانه ناموفق بود'}}));
      } finally {
        busy = false;
        if (retryOnResume && !stopped) {
          retryOnResume = false;
          void syncDaily();
        }
      }
    };
    const trigger = () => { void syncDaily(); };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) trigger();
    };
    window.addEventListener('pageshow', onRestore);
    const timer = window.setInterval(trigger, 15 * 60_000);
    window.addEventListener('online', trigger);
    document.addEventListener('visibilitychange', trigger);
    trigger();
    return () => {
      stopped = true;
      lifetime.abort();
      window.removeEventListener('pageshow', onRestore);
      window.clearInterval(timer);
      window.removeEventListener('online', trigger);
      document.removeEventListener('visibilitychange', trigger);
    };
  }, [isAdminUser, firebaseUser, driveConnected, activeStaff.id]);

  const clearAuthDenied = useCallback(() => setAuthDeniedMessage(null), []);

  const signInGoogle = useCallback(async () => {
    setAuthDeniedMessage(null);
    await signInWithGoogleClinic();
    setDriveConnected(Boolean(getDriveAccessToken()));
    if (getDriveAccessToken()) {
      void refreshDriveBackups().catch(() => {});
    }
  }, [refreshDriveBackups]);

  const signInStaffPassword = useCallback(async (identifier: string, password: string) => {
    setAuthDeniedMessage(null);
    const res = await signInWithStaffCredentials(identifier, password);
    if (!res.ok) {
      return { ok: false, error: res.error || 'ورود ناموفق بود.' };
    }
    return { ok: true };
  }, []);

  const setStaffMemberPassword = useCallback(async (staffId: string, newPassword: string) => {
    try {
      const token = await getFirebaseIdToken();
      if (!token) {
        return { ok: false, error: 'ابتدا با حساب مدیر وارد شوید.' };
      }
      const res = await fetch('/api/auth/staff-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ staffId, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'خطا در ثبت رمز پرسنل' };
      }
      setReminderPrefs((prev) => ({
        ...prev,
        staffPasswordConfiguredIds: Array.from(
          new Set([...(prev.staffPasswordConfiguredIds || []), staffId])
        ),
      }));
      return { ok: true };
    } catch {
      return { ok: false, error: 'خطا در ارتباط با سرور' };
    }
  }, []);

  const signOut = useCallback(async () => {
    await lockDeleteNow();
    await signOutClinic();
  }, [lockDeleteNow]);

  const hasAnyPendingWrites = hasPendingCloudWrites || pendingOutboxCount > 0;

  const value = useMemo<ClinicContextValue>(
    () => ({
      firebaseUser,
      authReady,
      authDeniedMessage,
      clearAuthDenied,
      cloudSynced,
      hasPendingCloudWrites: hasAnyPendingWrites,
      pendingSyncCount: pendingOutboxCount,
      syncNow,
      activeStaff,
      setLocalStaffId: handleSwitchLocalStaffId,
      hasPermission,
      isAdminUser,
      isDoctorLockedAccount,
      defaultDoctorIdForStaff,
      defaultDoctorNameForStaff,
      hasDeletePassword,
      isDeleteUnlocked,
      strictAdminOnlyEdit,
      securityAlertMessage,
      clearSecurityAlert,
      archivedPatients,
      setAdminDeletePassword,
      unlockDeleteWithPassword,
      lockDeleteNow,
      setStrictAdminOnlyEdit,
      refreshArchivedPatients,
      restoreArchivedPatient,
      canEditLockedPrices,
      canManageStaffAndBackup,
      driveConnected,
      driveFiles,
      driveBusy,
      autoBackupStatus,
      refreshAutoBackupStatus,
      clinicName,
      services,
      labs,
      reminderPrefs,
      staff,
      patients,
      totalCloudPatients,
      totalCloudReminders,
      totalOpenFinancials,
      pendingOutboxCount,
      blockedOutboxCount,
      syncConflicts: syncConflicts.filter(c => !!c.ownerUid && c.ownerUid === firebaseUser?.uid),
      resolveSyncConflict,
      canAccessModule,
      loadingMorePatients,
      treatmentsHasMore,
      loadingMoreTreatments,
      financialsHasMore,
      loadingMoreFinancials,
      appointments,
      treatments,
      labOrders,
      implants,
      financials,
      inventory,
      messages,
      backups,
      notifications,
      customReminders,
      upsertCustomReminder,
      deleteCustomReminder,
      toggleCustomReminderDone,
      hiddenRemindersCount,
      dismissReminder,
      snoozeReminder,
      restoreDismissedReminders,
      isFinanceMonthLocked,
      getPatientDebtInfo,
      signInGoogle,
      signInStaffPassword,
      setStaffMemberPassword,
      signOut,
      refreshDriveBackups,
      backupToGoogleDrive,
      restoreFromGoogleDriveFile,
      deleteFromGoogleDriveFile,
      loadMorePatientsCloud,
      searchPatientsCloud,
      loadMoreTreatmentsCloud,
      searchTreatmentsCloud,
      loadMoreFinancialsCloud,
      searchFinancialsCloud,
      lookupCallerByPhone,
      hydratePatientDossier,
      upsertPatient,
      deletePatient,
      upsertAppointment,
      deleteAppointment,
      upsertTreatment,
      deleteTreatment,
      upsertLabOrder,
      deleteLabOrder,
      upsertImplant,
      deleteImplant,
      upsertFinancial,
      deleteFinancial,
      upsertInventory,
      deleteInventory,
      updateInventoryOps,
      updateExtendedOps,
      confirmAppointmentRadiography,
      postponeAppointmentRadiography,
      applyPhysicalStocktake,
      saveStaffAttendanceLog,
      addCampaignRecord,
      addIntradayBlock,
      deleteIntradayBlock,
      updatePublicBookingSettings,
      queueOfflineOutboxMutation,
      recordInventoryMovement,
      savePurchaseOrder,
      receivePurchaseOrder,
      consumeInventoryForTreatment,
      upsertMessage,
      deleteMessage,
      upsertStaff,
      deleteStaff,
      updateClinicCatalogs,
      createBackup,
      restoreFromBackupPayload,
      exportClinicJson,
      demoRecordCount,
      purgeDemoSeedDataOnly,
      requestTwoStepConfirmation,
    }),
    [
      firebaseUser,
      authReady,
      authDeniedMessage,
      clearAuthDenied,
      cloudSynced,
      hasAnyPendingWrites,
      pendingOutboxCount,
      blockedOutboxCount,
      syncNow,
      activeStaff,
      handleSwitchLocalStaffId,
      hasPermission,
      isAdminUser,
      isDoctorLockedAccount,
      defaultDoctorIdForStaff,
      defaultDoctorNameForStaff,
      hasDeletePassword,
      isDeleteUnlocked,
      strictAdminOnlyEdit,
      securityAlertMessage,
      clearSecurityAlert,
      archivedPatients,
      setAdminDeletePassword,
      unlockDeleteWithPassword,
      lockDeleteNow,
      setStrictAdminOnlyEdit,
      refreshArchivedPatients,
      restoreArchivedPatient,
      canEditLockedPrices,
      canManageStaffAndBackup,
      driveConnected,
      driveFiles,
      driveBusy,
      autoBackupStatus,
      refreshAutoBackupStatus,
      clinicName,
      services,
      labs,
      reminderPrefs,
      staff,
      patients,
      totalCloudPatients,
      totalCloudReminders,
      totalOpenFinancials,
      syncConflicts,
      resolveSyncConflict,
      canAccessModule,
      loadingMorePatients,
      treatmentsHasMore,
      loadingMoreTreatments,
      financialsHasMore,
      loadingMoreFinancials,
      appointments,
      treatments,
      labOrders,
      implants,
      financials,
      inventory,
      messages,
      backups,
      notifications,
      customReminders,
      upsertCustomReminder,
      deleteCustomReminder,
      toggleCustomReminderDone,
      hiddenRemindersCount,
      dismissReminder,
      snoozeReminder,
      restoreDismissedReminders,
      isFinanceMonthLocked,
      getPatientDebtInfo,
      signInGoogle,
      signInStaffPassword,
      setStaffMemberPassword,
      signOut,
      refreshDriveBackups,
      backupToGoogleDrive,
      restoreFromGoogleDriveFile,
      deleteFromGoogleDriveFile,
      loadMorePatientsCloud,
      searchPatientsCloud,
      loadMoreTreatmentsCloud,
      searchTreatmentsCloud,
      loadMoreFinancialsCloud,
      searchFinancialsCloud,
      lookupCallerByPhone,
      hydratePatientDossier,
      upsertPatient,
      deletePatient,
      upsertAppointment,
      deleteAppointment,
      upsertTreatment,
      deleteTreatment,
      upsertLabOrder,
      deleteLabOrder,
      upsertImplant,
      deleteImplant,
      upsertFinancial,
      deleteFinancial,
      upsertInventory,
      deleteInventory,
      updateInventoryOps,
      updateExtendedOps,
      confirmAppointmentRadiography,
      postponeAppointmentRadiography,
      applyPhysicalStocktake,
      saveStaffAttendanceLog,
      addCampaignRecord,
      addIntradayBlock,
      deleteIntradayBlock,
      updatePublicBookingSettings,
      queueOfflineOutboxMutation,
      recordInventoryMovement,
      savePurchaseOrder,
      receivePurchaseOrder,
      consumeInventoryForTreatment,
      upsertMessage,
      deleteMessage,
      upsertStaff,
      deleteStaff,
      updateClinicCatalogs,
      createBackup,
      restoreFromBackupPayload,
      exportClinicJson,
      demoRecordCount,
      purgeDemoSeedDataOnly,
      requestTwoStepConfirmation,
    ]
  );

  return (
    <ClinicContext.Provider value={value}>
      {children}
      {(pendingPreview || committedNotice || securityAlertMessage) && (
        <React.Suspense fallback={null}>
          <TwoStepConfirmModal
            pending={pendingPreview}
            committedNotice={committedNotice}
            onDismissNotice={() => setCommittedNotice(null)}
            securityAlertMessage={securityAlertMessage}
            onDismissSecurityAlert={clearSecurityAlert}
          />
        </React.Suspense>
      )}
    </ClinicContext.Provider>
  );
};

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within ClinicProvider');
  return ctx;
}
