import { guaranteeChangeBlocked, GUARANTEE_HOLD_CODE, GUARANTEE_HOLD_MESSAGE } from '../lib/guaranteeReleaseHold.mjs';
import { canonicalPatientKey } from '../lib/patientIdentityPolicy.mjs';
import { runConfirmedFinancialMutation } from '../lib/financialAcknowledgement.mjs';
import { runStandaloneSettlement, assertGenericFinancialIntent } from '../lib/standaloneSettlementFlow.mjs';
import {recoverStandaloneSettlement} from '../lib/standaloneSettlementRecovery.mjs';
import { buildStandaloneSettlementRequest } from '../lib/standaloneSettlementPolicy.mjs';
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
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  onSnapshotsInSync,
  orderBy,
  query,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  CLINIC_ID,
  db,
  getDriveAccessToken,
  getCurrentClinicActorUid,
  getStaffPasswordSessionUser,
  getFirebaseIdToken,
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
  signInWithGoogleClinic,
  signInWithStaffCredentials,
  signOutClinic,
  subscribeStaffPasswordSession,
  testConnection,
} from '../firebase';
import { buildDefaultClinicSnapshot, DEFAULT_STAFF } from '../data/defaultClinicData';
import {
  Appointment,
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
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  InventoryPurchaseOrder,
  InventoryStocktakeSession,
  LabCatalogItem,
  LabOrder,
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
  beginFinancialIntent,
  reservePatientDelete,
  rejectPatientDelete,
  getClinicCacheScope,
  captureClinicVaultGuard,
  closeFinancialIntent,
  readPendingFinancialIntent,
  idbEnqueueOutbox,
  idbBlockOutboxItem,
  idbReadOutboxStatus,
  idbReadOutboxSnapshot,
  idbLookupCallerByPhone,
  idbReadBackups,
  idbReadOutbox,
  idbReadSnapshot,
  idbReadSnapshotWithVersion,
  idbReadPendingPatientRecovery,
  idbSameSnapshotVersion,
  idbWriteSnapshotFromVersion,
  type ClinicSnapshotVersion,
  idbRemoveOutboxItem,
  idbUpsertPatientsLocalCache,
  idbWriteBackups,
  idbWriteSnapshot,
  normalizePhoneSuffixKey,
  OutboxMutation,
  requestPersistentLocalStorage,
} from '../utils/clinicIndexedDb';
import {
  deleteGoogleDriveBackup,
  downloadGoogleDriveBackup,
  GoogleDriveBackupFile,
  listGoogleDriveBackups,
  uploadBackupToGoogleDrive,
} from '../utils/googleDriveBackup';
import {
  clearMemoryDeleteUnlockToken,
  generateSaltHex,
  hashDeletePasscodeClient,
  setMemoryDeleteUnlockToken,
  verifyDeletePasscodeClient,
} from '../utils/securityLock';
import {
  createConsentRequestSqlApi,
  deleteSqlEntity,
  fetchArchivedPatientsSql,
  fetchFinancialsPageSql,
  fetchFinancialOperationStatus,
  submitStandaloneSettlement,
  lookupStandaloneSettlement,
  reviewStandaloneSettlement,
  type StandaloneSettlementAck,
  fetchFinancialOperationReview,
  type FinancialOperationReview,
  type FinancialCancellationCandidate,
  cancelUncommittedFinancialOperation,
  fetchPatientDossierSql,
  fetchPatientsPageSql,
  fetchSqlBootstrap,
  fetchSqlRevision,
  fetchTreatmentsPageSql,
  lockSqlDelete,
  lookupCallerByPhoneSqlApi,
  restoreArchivedPatientSql,
  restoreSqlSnapshot,
  saveSqlBackup,
  searchFinancialsSqlApi,
  searchPatientsSqlApi,
  searchTreatmentsSqlApi,
  seedSqlClinic,
  setSqlDeletePassword,
  SqlDeleteLockedError,
  SqlForbiddenError,
  SqlUnauthorizedError,
  SqlRequestRejectedError,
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
  syncClinicRemindersToPushServer,
} from '../utils/globalReminders';
import { buildLivePhoneWidgetPayload, computeClinicMood, syncPhoneHomeWidgets } from '../utils/clinicMood';
import { unpackFinancialItem } from '../utils/financialMeta';
import { unpackImplantCaseItem, unpackInventoryItem } from '../utils/implantMeta';
import { unpackPatientItem } from '../utils/patientMeta';
import { canRecoverPendingPatient } from '../lib/pendingPatientRecovery';
import { createSnapshotPersistenceQueue } from '../lib/snapshotPersistenceQueue';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  diffJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  jalaliToKey,
  parseJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { syncAppIconBadge } from '../utils/iosCapabilities';
import { formatPalmerUnicode } from '../components/PalmerBadge';
import {
  CommittedMutationNotice,
  PendingMutationPreview,
  PreviewFieldItem,
  TwoStepConfirmModal,
} from '../components/TwoStepConfirmModal';

const LEGACY_STORAGE_KEY = 'minadental_clinic_state_v1';
const LEGACY_BACKUP_KEY = 'minadental_backups_v1';
const LIVE_WINDOW_LIMIT = 300;
const FIRESTORE_BACKUP_CHAR_LIMIT = 680000;

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  existing.forEach((item) => map.set(item.id, item));
  incoming.forEach((item) => map.set(item.id, item));
  return Array.from(map.values());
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
  localSnapshotStatus: 'loading' | 'ready' | 'failed';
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
  backupToGoogleDrive: (label?: string) => Promise<ClinicBackup | null>;
  restoreFromGoogleDriveFile: (fileId: string, fileName: string) => Promise<void>;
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
    options?: { skipConfirmation?: boolean }
  ) => Promise<Patient>;
  deletePatient: (id: string) => Promise<void>;
  upsertAppointment: (
    a: Omit<Appointment, 'id'> & { id?: string },
    options?: { skipConfirmation?: boolean }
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
    options?: { skipConfirmation?: boolean }
  ) => Promise<FinancialItem>;
  deleteFinancial: (id: string) => Promise<void>;
  settleStandaloneInstallment: (item: FinancialItem) => Promise<void>;
  reviewPendingStandaloneSettlement: () => Promise<void>;
  previewFinancialReview: () => Promise<FinancialOperationReview | null>;
  confirmFinancialReview: (preview: FinancialOperationReview) => Promise<void>;
  previewFinancialCancellation: () => Promise<FinancialCancellationCandidate | null>;
  confirmFinancialCancellation: (candidate: FinancialCancellationCandidate) => Promise<void>;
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
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// Legacy snapshots stay on disk; no automatic adoption by a newly signed-in account.
function emptyAuthorizedSnapshot(staff: StaffMember): ClinicSnapshotPayload {
  const defaults = buildDefaultClinicSnapshot();
  return { ...defaults, staff: [staff], patients: [], appointments: [], treatments: [], labOrders: [], implants: [], financials: [], inventory: [], messages: [], customReminders: [] };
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

export const ClinicProvider: React.FC<{ children: React.ReactNode; actorUid: string; cacheScope: string; authorizedStaff: StaffMember }> = ({ children, actorUid, cacheScope, authorizedStaff }) => {
  const initial = useMemo(() => emptyAuthorizedSnapshot(authorizedStaff), [authorizedStaff]);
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
  const [backups, setBackups] = useState<ClinicBackup[]>([]);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authDeniedMessage, setAuthDeniedMessage] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [hasPendingCloudWrites, setHasPendingCloudWrites] = useState(false);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [localStaffId, setLocalStaffId] = useState<string>('st-admin');
  const [sqlActiveStaff, setSqlActiveStaff] = useState<StaffMember | null>(authorizedStaff);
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
  const lastPatientDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const sqlPatientsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const sqlTreatmentsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const sqlFinancialsCursorRef = useRef<{ updatedAtIso: string; id: string } | null>(null);
  const hydratedDossierGenerationRef = useRef<Map<string, object>>(new Map());
  const dossierQueueEpochRef = useRef(0);
  const dossierQueueWritesRef = useRef(0);
  // Provider-lifetime only; durable recovery and cross-tab coordination are separate gates.
  const patientDeleteBarrierRef = useRef<Set<string>>(new Set());
  // Only committed provider lifetimes can issue or apply a dossier request.
  // A new identity/scope render has its own key; effect replay gets a fresh epoch.
  const dossierRenderKey = useMemo(() => ({}), [firebaseUser, actorUid, cacheScope]);
  const dossierLifetimeRef = useRef<{ key: object } | null>(null);
  useLayoutEffect(() => {
    const lifetime = { key: dossierRenderKey };
    dossierLifetimeRef.current = lifetime;
    const generations = hydratedDossierGenerationRef.current;
    return () => {
      if (dossierLifetimeRef.current === lifetime) {
        dossierLifetimeRef.current = null;
        generations.clear();
      }
    };
  }, [dossierRenderKey]);
  const lastSqlRevisionRef = useRef<string>('');
  const lastSqlSyncTimeRef = useRef<string>('');
  const autoDriveBackupDateRef = useRef<string>('');
  const idbHydratedRef = useRef(false);
  const [localSnapshotStatus, setLocalSnapshotStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [localBackupsReady, setLocalBackupsReady] = useState(false);
  const localSnapshotLoadRef = useRef<Promise<boolean> | null>(null);
  const snapshotBasisRef = useRef<ClinicSnapshotVersion | null>(null);
  const snapshotLifetimeRef = useRef<object | null>(null);
  const snapshotWriterRef = useRef<ReturnType<typeof createSnapshotPersistenceQueue<ClinicSnapshotPayload, ClinicSnapshotVersion>> | null>(null);
  const snapshotIdentityRef = useRef({actorUid, cacheScope});
  useLayoutEffect(() => { snapshotIdentityRef.current = {actorUid, cacheScope}; }, [actorUid, cacheScope]);
  const cloudSyncedRef = useRef(false);
  const outboxFlushInProgressRef = useRef(false);
  const financialMutationInProgressRef = useRef(false);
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
  const autoDriveTriggerRef = useRef<(() => void) | null>(null);

  // Archived patients are fetched from the authorized server; legacy local archive remains untouched.

  const showSecurityAlert = useCallback((message: string) => {
    if (secAlertTimerRef.current) {
      window.clearTimeout(secAlertTimerRef.current);
    }
    setSecurityAlertMessage(message);
    secAlertTimerRef.current = window.setTimeout(() => {
      setSecurityAlertMessage(null);
    }, 5200);
  }, []);

  // Capture the acting identity from the operation's React context, not a later login.
  const enqueueActorOutbox = useCallback(async (item: OutboxMutation) => {
    const owner = actorUid;
    if (item.entityType === 'financial') throw Error('FINANCIAL_ONLINE_REQUIRED');
    dossierQueueEpochRef.current += 1;
    dossierQueueWritesRef.current += 1;
    try {
      await idbEnqueueOutbox(item, owner, cacheScope);
      if (!owner) showSecurityAlert('تغییر آفلاین بدون حساب معتبر محفوظ ماند؛ ارسال خودکار تا بررسی مدیر متوقف است.');
    } catch (error) {
      showSecurityAlert('ثبت تغییر در حافظه آفلاین ناموفق بود؛ قبل از خروج دوباره تلاش کنید.');
      throw error;
    } finally {
      dossierQueueWritesRef.current -= 1;
      dossierQueueEpochRef.current += 1;
    }
  }, [actorUid, cacheScope, showSecurityAlert]);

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

  const activeStaff: StaffMember = useMemo(() => {
    if (sqlActiveStaff) return sqlActiveStaff;
    if (firebaseUser?.email) {
      const email = firebaseUser.email.toLowerCase();
      const matched = staff.find((s) => s.email.toLowerCase() === email);
      if (matched) return matched;
      if (email === OWNER_EMAIL) return DEFAULT_STAFF[0];
    }
    return authorizedStaff;
  }, [sqlActiveStaff, firebaseUser, staff, authorizedStaff]);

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

  const handleSwitchLocalStaffId = useCallback((nextId: string) => {
    clearMemoryDeleteUnlockToken();
    setIsDeleteUnlocked(false);
    setLocalStaffId(nextId);
  }, []);

  const lockDeleteNow = useCallback(async () => {
    clearMemoryDeleteUnlockToken();
    setIsDeleteUnlocked(false);
    if (firebaseUser?.emailVerified) {
      await lockSqlDelete().catch(() => {});
    }
  }, [firebaseUser]);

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
      return { ok: true };
    },
    [isAdminUser, reminderPrefs, firebaseUser]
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
          setMemoryDeleteUnlockToken(res.unlockToken, res.expiresAtMs);
          setIsDeleteUnlocked(true);
          return { ok: true };
        } catch (err) {
          if (err instanceof SqlForbiddenError || err instanceof SqlDeleteLockedError) {
            return { ok: false, error: err.message };
          }
          // Fall back to local salted PBKDF2 check only if server unreachable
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
    [isAdminUser, firebaseUser, reminderPrefs.securityLock]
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
      deferCommittedNotice?: boolean;
      resolveOnCancel?: boolean;
    }): Promise<boolean> => {
      // Deletions can NEVER bypass confirmation; only chained create/update sub-actions within 850ms may proceed
      if (!opts.deferCommittedNotice && opts.kind !== 'delete' && Date.now() - lastConfirmedTsRef.current < 850) {
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve) => {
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
            if (!opts.deferCommittedNotice) showCommittedNotice(opts.actionTitle, opts.summaryText, opts.kind);
            resolve(true);
          },
          onCancel: () => {
            setPendingPreview(null);
            if (opts.resolveOnCancel) resolve(false);
            // Legacy callers still keep promise pending to preserve form state.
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
    try {
      const status = await idbReadOutboxStatus();
      const count = status.pending + status.blocked;
      setPendingOutboxCount(count);
      return count;
    } catch {
      showSecurityAlert('خواندن صف همگام‌سازی ناموفق بود.');
      return 0;
    }
  }, [showSecurityAlert]);

  // Snapshot basis belongs to this mounted provider and to the exact vault grant.
  // Until cross-tab reconciliation is implemented, do not adopt a newer durable
  // basis independently of the local state from which the next payload is built.
  useEffect(() => {
    const lifetime = {};
    snapshotLifetimeRef.current = lifetime;
    const mounted = () => snapshotLifetimeRef.current === lifetime;
    let vaultCurrent: () => boolean = () => false;
    try { vaultCurrent = captureClinicVaultGuard(cacheScope); } catch { /* remains closed */ }
    const current = () => mounted() && vaultCurrent() && getCurrentClinicActorUid() === actorUid &&
      snapshotIdentityRef.current.actorUid === actorUid && snapshotIdentityRef.current.cacheScope === cacheScope;
    idbHydratedRef.current = false;
    snapshotBasisRef.current = null;
    setLocalSnapshotStatus('loading');
    setLocalBackupsReady(false);
    const hydrationEpoch = dossierQueueEpochRef.current;
    // Backup authentication must not prevent the independent primary snapshot from loading.
    // A failed backup read never authorizes overwriting that backup.
    void idbReadBackups().then(idbBkps => {
      if (!current()) return;
      if (idbBkps?.length) setBackups(idbBkps);
      setLocalBackupsReady(true);
    }).catch(() => { if (current()) showSecurityAlert('خواندن نسخه پشتیبان ناموفق بود؛ ذخیره خودکار پشتیبان متوقف است.'); });
    const load = (async (): Promise<boolean> => {
      void requestPersistentLocalStorage();
      // Only startup may advance its basis from a fresh read: there is no local
      // payload yet. A writer must never rebase an already-captured payload.
      let versioned = await idbReadSnapshotWithVersion();
      let stable = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!current()) return false;
        const observed = await idbReadSnapshotWithVersion();
        if (!current()) return false;
        if (idbSameSnapshotVersion(versioned.version, observed.version)) {
          versioned = observed;
          stable = true;
          break;
        }
        versioned = observed;
      }
      if (!stable) {
        setLocalSnapshotStatus('failed');
        showSecurityAlert('نسخه محلی هنگام بارگذاری تغییر کرد؛ برای جلوگیری از بازنویسی، بارگذاری مجدد لازم است.');
        return false;
      }
      const {snapshot: idbSnap} = versioned;
      let version = versioned.version;
      let recoveredPatients: Patient[] | undefined;
      let recoveryHold = false;
      const permitted = canRecoverPendingPatient(authorizedStaff);
      const offlineRecovery = permitted && typeof navigator !== 'undefined' && !navigator.onLine;
      if (offlineRecovery) {
        try {
          const recovery = await idbReadPendingPatientRecovery(version, actorUid, cacheScope);
          if (!current()) return false;
          if (dossierQueueEpochRef.current === hydrationEpoch && dossierQueueWritesRef.current === 0 && !cloudSyncedRef.current) {
            version = recovery.version;
            if (recovery.recoveredIds.length) recoveredPatients = recovery.patients;
            if (recovery.reviewCount) showSecurityAlert('برخی تغییرات آفلاین نیازمند بررسی هستند؛ هیچ پرونده موجودی بازنویسی نشد.');
          }
        } catch {
          if (!current()) return false;
          recoveryHold = true;
          showSecurityAlert('صف بازیابی نیاز به بررسی دارد؛ ذخیره خودکار متوقف است.');
        }
      }
      if (!current()) return false;
      // A local mutation begun during startup must not be replaced by asynchronous hydration.
      if (dossierQueueEpochRef.current !== hydrationEpoch || dossierQueueWritesRef.current !== 0 || cloudSyncedRef.current) {
        showSecurityAlert('تغییر هم‌زمان با بارگذاری؛ حافظه محلی نیاز به بررسی دارد.');
        setLocalSnapshotStatus('failed');
        return false;
      }
      snapshotBasisRef.current = version;
      if (!recoveryHold) snapshotWriterRef.current = createSnapshotPersistenceQueue<ClinicSnapshotPayload, ClinicSnapshotVersion>({
        initialVersion: version,
        isCurrent: current,
        write: (payload, basis) => idbWriteSnapshotFromVersion(payload, basis, cacheScope, current),
        onResult: (result) => {
          if (!current()) return;
          if (result.kind === 'conflict') {
            showSecurityAlert('تعارض نسخه محلی؛ تغییرات این نشست بازنویسی نشد. پیش از خروج، بررسی و همگام‌سازی لازم است.');
          } else if (result.kind === 'unavailable') {
            showSecurityAlert('وضعیت ذخیره پرونده‌ها روی دستگاه نیاز به بررسی دارد. پیش از خروج همگام‌سازی را بررسی کنید.');
          } else if ('version' in result) {
            snapshotBasisRef.current = result.version;
            if (result.kind === 'committed') syncChannelRef.current?.postMessage({ type: 'idb_updated' });
          }
        },
      });
      void refreshOutboxCount();
      if (idbSnap && !cloudSyncedRef.current) {
        setClinicName(idbSnap.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال');
        if (idbSnap.services?.length) setServices(idbSnap.services);
        if (idbSnap.labs?.length) setLabs(idbSnap.labs);
        if (idbSnap.reminderPrefs) setReminderPrefs(idbSnap.reminderPrefs);
        if (idbSnap.customReminders || idbSnap.reminderPrefs?.customReminders) {
          setCustomReminders(idbSnap.customReminders ?? idbSnap.reminderPrefs?.customReminders ?? []);
        }
        if (idbSnap.staff?.length) setStaff(idbSnap.staff);
        if (idbSnap.patients && !recoveredPatients) setPatients(idbSnap.patients);
        if (idbSnap.appointments) setAppointments(idbSnap.appointments);
        if (idbSnap.treatments) setTreatments(idbSnap.treatments);
        if (idbSnap.labOrders) setLabOrders(idbSnap.labOrders);
        if (idbSnap.implants) setImplants(idbSnap.implants);
        if (idbSnap.financials) setFinancials(idbSnap.financials);
        if (idbSnap.inventory) setInventory(idbSnap.inventory);
        if (idbSnap.messages) setMessages(idbSnap.messages);
      }
      if (recoveredPatients && !cloudSyncedRef.current) setPatients(recoveredPatients);
      idbHydratedRef.current = true;
      setLocalSnapshotStatus('ready');
      return true;
    })().catch(() => {
      if (mounted()) { setLocalSnapshotStatus('failed'); showSecurityAlert('خواندن حافظه رمزگذاری‌شده ناموفق بود؛ ذخیره خودکار این نشست متوقف است.'); }
      return false;
    });
    localSnapshotLoadRef.current = load;

    const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('minadental_local_sync:' + cacheScope) : null;
    syncChannelRef.current = ch;
    if (ch) ch.onmessage = (ev) => {
      if (!mounted()) return;
      if (ev.data?.type === 'outbox_flushed') {
        void refreshOutboxCount();
        if (pollSyncRef.current) void pollSyncRef.current();
        return;
      }
      if (ev.data?.type === 'idb_updated') {
        void idbReadSnapshotWithVersion().then(({version}) => {
          if (!mounted() || !snapshotBasisRef.current) return;
          if (!idbSameSnapshotVersion(snapshotBasisRef.current, version)) {
            // A partial broadcast hydration would detach the durable version from
            // some of the React state. Preserve local state and require reconciliation.
            showSecurityAlert('تعارض نسخه محلی؛ تغییرات این نشست بازنویسی نشد. پیش از خروج، بررسی و همگام‌سازی لازم است.');
          }
        }).catch(() => { if (mounted()) showSecurityAlert('خواندن حافظه رمزگذاری‌شده ناموفق بود.'); });
      }
    };
    return () => {
      if (mounted()) {
        snapshotWriterRef.current?.stop();
        snapshotWriterRef.current = null;
        localSnapshotLoadRef.current = null;
        snapshotLifetimeRef.current = null;
        snapshotBasisRef.current = null;
        idbHydratedRef.current = false;
      }
      ch?.close();
      if (syncChannelRef.current === ch) syncChannelRef.current = null;
    };
  // Existing provider is mounted per authorized scope. Never rebind retained
  // React state to another actor/scope merely because props changed.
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

  // Debounced async IndexedDB persistence (never blocks main thread, no 5MB localStorage limit)
  useEffect(() => {
    if (!idbHydratedRef.current || localSnapshotStatus !== 'ready') return;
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
    const writer = snapshotWriterRef.current;
    if (!writer) return;
    // Capture immutable payload before the debounce. Only this writer can advance its basis.
    let captured: ClinicSnapshotPayload;
    try { captured = structuredClone(payload); } catch {
      showSecurityAlert('آماده‌سازی نسخه محلی ناموفق بود؛ پیش از خروج بررسی کنید.'); return;
    }
    const timer = window.setTimeout(() => { writer.offer(captured); }, 400);

    return () => window.clearTimeout(timer);
  }, [
    localSnapshotStatus,
    cacheScope,
    actorUid,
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
    if (!localBackupsReady) return;
    const timer = window.setTimeout(() => {
      void idbWriteBackups(backups.slice(0, 25), cacheScope).catch(() => showSecurityAlert('ذخیره رمزگذاری‌شده نسخه پشتیبان ناموفق بود.'));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [backups, localBackupsReady]);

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
      setFirebaseUser(effectiveUser);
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

    const unsubFb = onAuthStateChanged(auth, (user) => {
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

    const unsubSync = db
      ? onSnapshotsInSync(db, () => {
          setHasPendingCloudWrites(false);
        })
      : () => {};

    const onReconnect = () => {
      void testConnection();
      if (db) {
        void waitForPendingWrites(db)
          .then(() => setHasPendingCloudWrites(false))
          .catch(() => {});
      }
    };
    window.addEventListener('online', onReconnect);

    return () => {
      unsubFb();
      unsubStaff();
      unsubSync();
      window.removeEventListener('online', onReconnect);
    };
  }, []);

  // Seed clinic into Firestore on first admin sign-in if empty (only when Firestore DB is configured)
  const seedCloudIfEmpty = useCallback(async (user: User) => {
    if (!db) return;
    const firestoreDb = db;
    const clinicRef = doc(firestoreDb, 'clinics', CLINIC_ID);
    try {
      const snap = await getDoc(clinicRef);
      if (snap.exists()) return;
      if (user.email?.toLowerCase() !== OWNER_EMAIL) return;

      const snapshot = await idbReadSnapshot();
      if (!snapshot) return;
      const staffEmails = Array.from(
        new Set([
          OWNER_EMAIL,
          ...snapshot.staff.filter((s) => s.active).map((s) => s.email.toLowerCase()),
        ])
      ).slice(0, 20);

      const batch = writeBatch(firestoreDb);
      batch.set(clinicRef, {
        clinicId: CLINIC_ID,
        clinicName: snapshot.clinicName,
        ownerEmail: OWNER_EMAIL,
        ownerName: 'دکتر مهدی امیری',
        staffEmails,
        servicesJson: JSON.stringify(snapshot.services),
        labsJson: JSON.stringify(snapshot.labs),
        reminderPrefsJson: JSON.stringify(snapshot.reminderPrefs),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      snapshot.staff.forEach((s) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'staff', s.id), {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(firestoreDb, 'staffLookup', s.email.toLowerCase()), {
          clinicId: CLINIC_ID,
          email: s.email.toLowerCase(),
          role: s.role,
          active: s.active,
          updatedAt: serverTimestamp(),
        });
      });

      snapshot.patients.forEach(({ id, ...p }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'patients', id), {
          ...p,
          clinicId: CLINIC_ID,
          staffEmails,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.appointments.forEach(({ id, ...a }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'appointments', id), {
          ...a,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.treatments.forEach(({ id, ...t }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'treatments', id), {
          ...t,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.labOrders.forEach(({ id, ...l }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'labOrders', id), {
          ...l,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.implants.forEach(({ id, ...im }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'implants', id), {
          ...im,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.financials.forEach(({ id, ...f }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'financials', id), {
          ...f,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.inventory.forEach(({ id, ...inv }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'inventory', id), {
          ...inv,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.messages.forEach(({ id, ...msg }) => {
        batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, 'messages', id), {
          ...msg,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `clinics/${CLINIC_ID}`);
    }
  }, []);

  // Attach windowed real-time Firestore listeners only when Firebase Auth is signed in and configured
  useEffect(() => {
    if (localSnapshotStatus !== 'ready' || !db || !auth.currentUser || !authReady || !firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) {
      return;
    }

    const firestoreDb = db;
    const userEmail = firebaseUser.email.toLowerCase();
    let active = true;
    const unsubs: (() => void)[] = [];

    const setupListeners = async () => {
      await seedCloudIfEmpty(firebaseUser);
      if (!active) return;

      const clinicRef = doc(firestoreDb, 'clinics', CLINIC_ID);
      unsubs.push(
        onSnapshot(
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
        void getCountFromServer(collection(firestoreDb, 'clinics', CLINIC_ID, 'patients'))
          .then((agg) => {
            if (active) setTotalCloudPatients(agg.data().count);
          })
          .catch(() => {});

        void getCountFromServer(
          query(collection(firestoreDb, 'clinics', CLINIC_ID, 'financials'), where('status', '==', 'pending'))
        )
          .then((agg) => {
            if (active) setTotalOpenFinancials(agg.data().count);
          })
          .catch(() => {});
      }

      const buildBoundedQuery = (colName: string, docLimit = LIVE_WINDOW_LIMIT) => {
        const colRef = collection(firestoreDb, 'clinics', CLINIC_ID, colName);
        if (userEmail === OWNER_EMAIL) {
          return query(colRef, orderBy('updatedAt', 'desc'), limit(docLimit));
        }
        return query(colRef, where('staffEmails', 'array-contains', userEmail), limit(docLimit));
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
        const u = onSnapshot(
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

      // SQL is the authoritative live financial source. Do not overwrite it with Firestore mirrors.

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
        const bkpCol = query(
          collection(firestoreDb, 'clinics', CLINIC_ID, 'backups'),
          orderBy('createdAt', 'desc'),
          limit(25)
        );
        unsubs.push(
          onSnapshot(bkpCol, (snap) => {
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
  }, [localSnapshotStatus, authReady, firebaseUser, seedCloudIfEmpty]);

  // Cloud SQL hydration, outbox flush, and instant multi-device SSE + delta sync (Secretary/Doctor/Assistant/Admin)
  const applySqlBootstrap = useCallback(
    (boot: Awaited<ReturnType<typeof fetchSqlBootstrap>>, pendingOutbox: OutboxMutation[] = []) => {
      if (!boot.exists) return;
      lastSqlRevisionRef.current = boot.revision;
      lastSqlSyncTimeRef.current = boot.serverTime;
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
        setReminderPrefs((prev) => ({
          ...boot.reminderPrefs,
          securityLock: {
            ...boot.reminderPrefs.securityLock,
            deletePasswordHash: prev.securityLock?.deletePasswordHash,
            deletePasswordSalt: prev.securityLock?.deletePasswordSalt,
          },
        }));
      }
      if (boot.staff?.length) setStaff(boot.staff);

      const pendingUpserts = (type: string) =>
        pendingOutbox
          .filter((m) => m.method === 'UPSERT' && m.entityType === type && m.payload)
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
        // Unconfirmed legacy financial outbox data must not contribute to balances.
        setFinancials(boot.financials.map((f) => unpackFinancialItem(f)));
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

  const flushOfflineOutboxToSql = useCallback(async () => {
    const actor = getCurrentClinicActorUid();
    if (!actor || outboxFlushInProgressRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    outboxFlushInProgressRef.current = true;
    let dossierFlushMutation = false;
    try {
      const queued = await idbReadOutbox();
      if (getCurrentClinicActorUid() !== actor) return;
      await refreshOutboxCount();
      if (!queued.length) return;
      // An empty background scan must not invalidate a clean dossier read.
      // A real replay invalidates even if its queue is empty by the response time.
      dossierFlushMutation = true;
      dossierQueueEpochRef.current += 1;
      dossierQueueWritesRef.current += 1;
      // Preserve existing ordering; deletion is never automatically retried after a permission/lock rejection.
      const ordered = [...queued].sort((a, b) => {
        const aDel = a.method === 'DELETE' ? 1 : 0;
        const bDel = b.method === 'DELETE' ? 1 : 0;
        return aDel !== bDel ? aDel - bDel : a.createdAt - b.createdAt;
      });
      let flushedAny = false;
      for (const item of ordered) {
        if (getCurrentClinicActorUid() !== actor || item.ownerUid !== actor || item.vaultScope !== cacheScope) break;
        try {
          if (item.entityType === 'financial') {
            await idbBlockOutboxItem(item, 'invalid');
            showSecurityAlert('عملیات مالی آفلاین قبلی برای بررسی مستقل محفوظ ماند؛ ارسال خودکار انجام نشد.');
            continue;
          }
          if (item.method === 'UPSERT' && item.entityType) {
            await upsertSqlEntity(item.entityType as Parameters<typeof upsertSqlEntity>[0], item.payload);
          } else if (item.method === 'CATALOGS') {
            await updateSqlCatalogs(item.payload as Parameters<typeof updateSqlCatalogs>[0]);
          } else if (item.method === 'INVENTORY_OPS') {
            await updateInventoryOpsSqlApi(item.payload as Parameters<typeof updateInventoryOpsSqlApi>[0]);
          } else if (item.method === 'EXTENDED_OPS') {
            await updateClinicExtendedOpsSqlApi(item.payload as Parameters<typeof updateClinicExtendedOpsSqlApi>[0]);
          } else if (item.method === 'ATTACHMENT_CREATE') {
            await upsertPatientAttachmentSqlApi(item.payload as Parameters<typeof upsertPatientAttachmentSqlApi>[0]);
          } else if (item.method === 'CONSENT_CREATE') {
            await createConsentRequestSqlApi(item.payload as Parameters<typeof createConsentRequestSqlApi>[0]);
          } else if (item.method === 'DELETE' && item.entityType && item.entityId) {
            await deleteSqlEntity(item.entityType, item.entityId);
          } else {
            await idbBlockOutboxItem(item, 'invalid');
            showSecurityAlert('یک تغییر آفلاین نامعتبر برای بررسی محفوظ ماند.');
            break;
          }
          await idbRemoveOutboxItem(item);
          flushedAny = true;
        } catch (err) {
          if (err instanceof SqlDeleteLockedError || err instanceof SqlForbiddenError) {
            await idbBlockOutboxItem(item, err instanceof SqlDeleteLockedError ? 'delete_locked' : 'forbidden');
            showSecurityAlert('تغییر آفلاین به دلیل قفل یا محدودیت دسترسی ارسال نشد و برای بررسی محفوظ ماند.');
          }
          break;
        }
      }
      if (getCurrentClinicActorUid() === actor) await refreshOutboxCount();
      if (flushedAny) syncChannelRef.current?.postMessage({ type: 'outbox_flushed' });
    } catch {
      showSecurityAlert('همگام‌سازی صف آفلاین کامل نشد؛ تغییرات حذف نشده‌اند.');
    } finally {
      if (dossierFlushMutation) {
        dossierQueueWritesRef.current -= 1;
        dossierQueueEpochRef.current += 1;
      }
      outboxFlushInProgressRef.current = false;
    }
  }, [refreshOutboxCount, showSecurityAlert]);

  const syncNow = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setHasPendingCloudWrites(true);
    try {
      const load = localSnapshotLoadRef.current;
      if (!load || !await load || localSnapshotLoadRef.current !== load) return;
      await flushOfflineOutboxToSql();
      const rev = await fetchSqlRevision();
      if (rev.activeStaff) setSqlActiveStaff(rev.activeStaff);
      const pending = await idbReadOutbox();
      if (!lastSqlRevisionRef.current || (rev.revision && rev.revision !== lastSqlRevisionRef.current)) {
        const boot = await fetchSqlBootstrap({
          patientsLimit: LIVE_WINDOW_LIMIT,
          since: lastSqlSyncTimeRef.current || undefined,
        });
        applySqlBootstrap(boot, pending);
      }
      if (db) {
        await waitForPendingWrites(db).catch(() => {});
      }
    } catch (err) {
      if (err instanceof SqlForbiddenError) {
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

    const initSqlSync = async () => {
      try {
        const load = localSnapshotLoadRef.current;
        if (!load || !await load || cancelled || localSnapshotLoadRef.current !== load) return;
        const queueStatus = await idbReadOutboxStatus().catch(() => null);
        if (cancelled) return;
        if (queueStatus?.unassigned || queueStatus?.blocked) {
          showSecurityAlert('تغییرات آفلاین بدون مالک معتبر یا مسدودشده محفوظ مانده‌اند؛ بخش تنظیمات را بررسی کنید.');
        }
        await flushOfflineOutboxToSql();
        const pending = await idbReadOutbox();
        let boot = await fetchSqlBootstrap({ patientsLimit: LIVE_WINDOW_LIMIT, patientsOffset: 0 });
        if (cancelled) return;
        if (!boot.exists) {
          showSecurityAlert('پایگاه داده کلینیک راه‌اندازی نشده است؛ بازیابی یا راه‌اندازی کنترل‌شده مالک ضروری است.');
          return;
        }
        applySqlBootstrap(boot, pending);
      } catch (err) {
        if (err instanceof SqlForbiddenError) {
          setAuthDeniedMessage(err.message);
          await signOutClinic();
        }
      }
    };

    void initSqlSync();

    let pageSuspended = false;
    let lifecycleGeneration = 0;
    let pollInFlight = false;
    let pollPending = false;
    const pollSync = async () => {
      if (cancelled || pageSuspended || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      if (pollInFlight) { pollPending = true; return; }
      const generation = lifecycleGeneration;
      const isCurrent = () => !cancelled && !pageSuspended && generation === lifecycleGeneration;
      pollInFlight = true;
      pollPending = false;
      try {
        const load = localSnapshotLoadRef.current;
        if (!load || !await load || !isCurrent() || localSnapshotLoadRef.current !== load) return;
        await flushOfflineOutboxToSql();
        if (!isCurrent()) return;
        const rev = await fetchSqlRevision();
        if (!isCurrent()) return;
        if (rev.activeStaff) setSqlActiveStaff(rev.activeStaff);
        if (rev.revision && rev.revision !== lastSqlRevisionRef.current) {
          const pending = await idbReadOutbox();
          if (!isCurrent()) return;
          const boot = await fetchSqlBootstrap({
            patientsLimit: LIVE_WINDOW_LIMIT,
            since: lastSqlSyncTimeRef.current || undefined,
          });
          if (isCurrent()) applySqlBootstrap(boot, pending);
        }
      } catch (err) {
        if (isCurrent() && err instanceof SqlForbiddenError) {
          setAuthDeniedMessage(err.message);
          await signOutClinic();
        }
      } finally {
        pollInFlight = false;
        if (pollPending && !cancelled && !pageSuspended) {
          pollPending = false;
          void pollSync();
        }
      }
    };

    pollSyncRef.current = pollSync;

    // Real-time Server-Sent Events stream across Manager, Secretary, and Doctor devices
    let connecting = false;
    const scheduleSse = (delay: number) => {
      if (cancelled || pageSuspended || sseRetryTimer !== null) return;
      sseRetryTimer = window.setTimeout(() => {
        sseRetryTimer = null;
        void connectSseStream();
      }, delay);
    };
    const connectSseStream = async () => {
      if (cancelled || pageSuspended || connecting) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        scheduleSse(2500);
        return;
      }
      connecting = true;
      const generation = lifecycleGeneration;
      const isCurrent = () => !cancelled && !pageSuspended && generation === lifecycleGeneration;
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        const token = await getFirebaseIdToken();
        if (!token || !isCurrent()) return;
        sseAbort?.abort();
        sseAbort = new AbortController();
        const res = await fetch('/api/sql/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: sseAbort.signal,
          cache: 'no-store',
        });
        if (!isCurrent()) { await res.body?.cancel(); return; }
        if (!res.ok || !res.body) {
          throw new Error(`SSE status ${res.status}`);
        }
        sseBackoffMs = 1500;
        reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (isCurrent()) {
          const { done, value } = await reader.read();
          if (done || !isCurrent()) break;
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
                revision?: string;
              };
              if (evt.revision && evt.revision !== lastSqlRevisionRef.current) {
                void pollSync();
              }
            } catch {
              // ignore malformed keepalive frame
            }
          }
        }
      } catch {
        // reconnect smoothly on transient network drops
      } finally {
        reader?.releaseLock();
        connecting = false;
      }
      if (!cancelled && !pageSuspended) {
        const delay = sseBackoffMs;
        sseBackoffMs = Math.min(8000, Math.round(sseBackoffMs * 1.5));
        scheduleSse(delay);
      }
    };

    void connectSseStream();

    const intervalId = window.setInterval(() => {
      void pollSync();
    }, 4000);
    const onOnline = () => {
      void pollSync();
      autoDriveTriggerRef.current?.();
      if (!sseRetryTimer) {
        void connectSseStream();
      }
    };
    const onFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollSync();
      }
    };
    const onPageHide = () => {
      lifecycleGeneration += 1;
      pageSuspended = true;
      sseAbort?.abort();
      if (sseRetryTimer !== null) window.clearTimeout(sseRetryTimer);
      sseRetryTimer = null;
    };
    const onPageShow = () => {
      pageSuspended = false;
      void pollSync();
      scheduleSse(0);
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocusOrVisibility);
    document.addEventListener('visibilitychange', onFocusOrVisibility);

    return () => {
      cancelled = true;
      pollSyncRef.current = null;
      sseAbort?.abort();
      if (sseRetryTimer) window.clearTimeout(sseRetryTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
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
        db &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL &&
        lastPatientDocRef.current
      ) {
        const q = query(
          collection(db, 'clinics', CLINIC_ID, 'patients'),
          orderBy('updatedAt', 'desc'),
          startAfter(lastPatientDocRef.current),
          limit(200)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          lastPatientDocRef.current = snap.docs[snap.docs.length - 1];
          const fetched = snap.docs.map((d) => mapPatientDoc(d.id, d.data()));
          setPatients((prev) => mergeById(prev, fetched));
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
          void idbUpsertPatientsLocalCache(sqlResults).catch(() => showSecurityAlert('به‌روزرسانی فهرست رمزگذاری‌شده بیماران ناموفق بود.'));
        }
        return sqlResults;
      } catch {
        // fallback to Firestore if configured
      }

      if (!db || firebaseUser.email?.toLowerCase() !== OWNER_EMAIL) return [];

      const colRef = collection(db, 'clinics', CLINIC_ID, 'patients');
      const queries = [
        query(colRef, where('fileNumber', '==', q), limit(25)),
        query(colRef, where('phone', '>=', q), where('phone', '<=', `${q}\uf8ff`), limit(25)),
        query(colRef, where('fullName', '>=', q), where('fullName', '<=', `${q}\uf8ff`), limit(25)),
      ];

      try {
        const snapshots = await Promise.all(queries.map((qr) => getDocs(qr)));
        const mergedMap = new Map<string, Patient>();
        snapshots.forEach((snap) => {
          snap.docs.forEach((docSnap) => {
            mergedMap.set(docSnap.id, mapPatientDoc(docSnap.id, docSnap.data()));
          });
        });
        const results = Array.from(mergedMap.values());
        if (results.length > 0) {
          setPatients((prev) => mergeById(results, prev));
          void idbUpsertPatientsLocalCache(results).catch(() => showSecurityAlert('به‌روزرسانی فهرست رمزگذاری‌شده بیماران ناموفق بود.'));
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
            void idbUpsertPatientsLocalCache(res.patients).catch(() => showSecurityAlert('به‌روزرسانی فهرست رمزگذاری‌شده بیماران ناموفق بود.'));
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

  // On-demand bounded dossier hydration; never present cached counts as current.
  const hydratePatientDossier = useCallback(
    async (
      patientId: string
    ): Promise<{ attachmentsCount?: number; consentsCount?: number } | null> => {
      const cleanId = patientId.trim();
      const lifetime = dossierLifetimeRef.current;
      if (!cleanId || !lifetime || lifetime.key !== dossierRenderKey) return null;
      const generation = {};
      const generations = hydratedDossierGenerationRef.current;
      generations.delete(cleanId);
      generations.set(cleanId, generation);
      // Bound retained request tokens; an evicted request must not mutate state.
      while (generations.size > 128) {
        const oldest = generations.keys().next().value;
        if (oldest === undefined) break;
        generations.delete(oldest);
      }
      if (!firebaseUser || !firebaseUser.emailVerified) return null;
      const capturedStaff = getStaffPasswordSessionUser();
      const capturedGoogle = auth.currentUser;
      const revision = lastSqlRevisionRef.current;
      const queueEpoch = dossierQueueEpochRef.current;
      try {
        const vaultCurrent = captureClinicVaultGuard(cacheScope);
        const isCurrent = () =>
          dossierLifetimeRef.current === lifetime &&
          (typeof navigator === 'undefined' || navigator.onLine) &&
          getCurrentClinicActorUid() === actorUid && getClinicCacheScope() === cacheScope &&
          getStaffPasswordSessionUser() === capturedStaff && auth.currentUser === capturedGoogle &&
          vaultCurrent() && lastSqlRevisionRef.current === revision &&
          generations.get(cleanId) === generation &&
          dossierQueueEpochRef.current === queueEpoch && dossierQueueWritesRef.current === 0;
        // Capture identity and grant before waiting; a relock must not reauthorize an old request.
        const localLoad = localSnapshotLoadRef.current;
        if (!localLoad || !await localLoad || localSnapshotLoadRef.current !== localLoad || !isCurrent()) return null;
        // Conservatively reject fresh dossier claims while any unresolved local queue
        // exists in this actor's vault, including blocked and legacy recovery items.
        // Read errors fail closed. This is not per-record reconciliation or a cross-tab lock.
        let durableQueueGeneration: string | null | undefined;
        const queueClear = async () => {
          if (!isCurrent()) return false;
          const status = await idbReadOutboxSnapshot();
          if (!isCurrent() || status.pending !== 0 || status.blocked !== 0 || status.unassigned !== 0) return false;
          if (durableQueueGeneration === undefined) durableQueueGeneration = status.generation;
          return status.generation === durableQueueGeneration;
        };
        if (!await queueClear()) return null;
        const dossier = await fetchPatientDossierSql(cleanId, isCurrent);
        if (!isCurrent() || dossier.patient?.id !== cleanId) return null;
        if (!await queueClear()) return null;
        // The endpoint's patient-scoped collections must not contain a different patient.
        if (![dossier.appointments, dossier.treatments, dossier.financials, dossier.labOrders, dossier.implants]
          .every(rows => Array.isArray(rows) && rows.every(row => row.patientId === cleanId))) return null;
        if (!Array.isArray(dossier.messages)) return null;
        if (![dossier.attachmentsCount, dossier.consentsCount]
          .every(n => n === undefined || (Number.isSafeInteger(n) && n >= 0))) return null;
        // Guard again in functional updates: React can apply them after the request resolves.
        setPatients((prev) => isCurrent() ? mergeById(prev, [unpackPatientItem(dossier.patient)]) : prev);
        if (dossier.appointments.length) {
          setAppointments((prev) => isCurrent() ? mergeById(prev, dossier.appointments) : prev);
        }
        if (dossier.treatments.length) {
          setTreatments((prev) => isCurrent() ? mergeById(prev, dossier.treatments) : prev);
        }
        if (dossier.financials.length) {
          setFinancials((prev) => isCurrent() ? mergeById(prev, dossier.financials.map((f) => unpackFinancialItem(f))) : prev);
        }
        if (dossier.labOrders.length) {
          setLabOrders((prev) => isCurrent() ? mergeById(prev, dossier.labOrders) : prev);
        }
        if (dossier.implants.length) {
          setImplants((prev) => isCurrent() ? mergeById(prev, dossier.implants) : prev);
        }
        if (dossier.messages.length) {
          setMessages((prev) => isCurrent() ? mergeById(prev, dossier.messages) : prev);
        }
        return isCurrent() ? {
          attachmentsCount: dossier.attachmentsCount,
          consentsCount: dossier.consentsCount,
        } : null;
      } catch {
        return null;
      }
    },
    [firebaseUser, actorUid, cacheScope, dossierRenderKey]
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
        if (db) {
          await setDoc(doc(db, 'clinics', CLINIC_ID, 'patients', restored.id), {
            ...restored,
            clinicId: CLINIC_ID,
            staffEmails: getStaffEmails(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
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
    async (colName: string, id: string, data: Record<string, unknown>, isNew: boolean) => {
      const sqlType = ENTITY_TYPE_MAP[colName];
      // Guard optimistic local records until the online or offline write settles.
      if (sqlType) { dossierQueueEpochRef.current += 1; dossierQueueWritesRef.current += 1; }
      try {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        if (sqlType) {
          await enqueueActorOutbox({
            id: `${sqlType}:${id}`,
            method: 'UPSERT',
            entityType: sqlType,
            entityId: id,
            payload: { ...data, id },
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
        return;
      }

      setHasPendingCloudWrites(true);

      // 1. Write to Cloud SQL (authoritative relational sync across all clinic staff & platforms)
      if (sqlType) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await enqueueActorOutbox({
            id: `${sqlType}:${id}`,
            method: 'UPSERT',
            entityType: sqlType,
            entityId: id,
            payload: { ...data, id },
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        } else {
          try {
            const rev = await upsertSqlEntity(sqlType, { ...data, id });
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (!(err instanceof SqlForbiddenError)) {
              await enqueueActorOutbox({
                id: `${sqlType}:${id}`,
                method: 'UPSERT',
                entityType: sqlType,
                entityId: id,
                payload: { ...data, id },
                createdAt: Date.now(),
              });
              void refreshOutboxCount();
            }
          }
        }
      }

      // 2. Mirror to Firestore real-time listeners when Firestore DB is configured
      if (db) {
        const { id: _omitId, ...cleanData } = data;
        const path = `clinics/${CLINIC_ID}/${colName}/${id}`;
        const ref = doc(db, 'clinics', CLINIC_ID, colName, id);
        const opPromise = isNew
          ? setDoc(ref, {
              ...cleanData,
              clinicId: CLINIC_ID,
              staffEmails: getStaffEmails(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          : updateDoc(ref, {
              ...cleanData,
              staffEmails: getStaffEmails(),
              updatedAt: serverTimestamp(),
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
      setHasPendingCloudWrites(false);
      } finally {
        if (sqlType) { dossierQueueWritesRef.current -= 1; dossierQueueEpochRef.current += 1; }
      }
    },
    [firebaseUser, getStaffEmails, ENTITY_TYPE_MAP, refreshOutboxCount]
  );

  const deleteDocCloud = useCallback(
    async (colName: string, id: string): Promise<boolean> => {
      if (!isAdminUser) {
        showSecurityAlert('حذف فقط توسط مدیر کلینیک مجاز است.');
        return false;
      }
      const sqlType = ENTITY_TYPE_MAP[colName];
      // Patient archive requires a live authoritative acknowledgement, never a queued success.
      if (colName === 'patients' && (!firebaseUser?.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine))) {
        showSecurityAlert('بایگانی پرونده فقط با ارتباط فعال و تأیید سرور امکان‌پذیر است.');
        return false;
      }
      // Reserve before the first await. Retain ambiguous and acknowledged targets
      // for this provider lifetime; do not treat a warning as a retry barrier.
      const patientDeleteKey = colName === 'patients' ? JSON.stringify([actorUid, cacheScope, id]) : null;
      let patientIntent: string | null = null;
      let patientCurrent: (() => boolean) | undefined;
      if (patientDeleteKey !== null) {
        const lifetime = dossierLifetimeRef.current;
        const staff = getStaffPasswordSessionUser();
        const google = auth.currentUser;
        try {
          const vaultCurrent = captureClinicVaultGuard(cacheScope);
          patientCurrent = () => !!lifetime && dossierLifetimeRef.current === lifetime && vaultCurrent() &&
            getCurrentClinicActorUid() === actorUid && getClinicCacheScope() === cacheScope &&
            getStaffPasswordSessionUser() === staff && auth.currentUser === google &&
            (typeof navigator === 'undefined' || navigator.onLine);
        } catch { return false; }
        if (!patientCurrent() || !sqlType) return false;
        if (patientDeleteBarrierRef.current.has(patientDeleteKey)) {
          showSecurityAlert('عملیات بایگانی قبلی نیازمند بررسی است؛ درخواست دوباره ارسال نشد.');
          return false;
        }
        patientDeleteBarrierRef.current.add(patientDeleteKey);
      }
      if (sqlType) { dossierQueueEpochRef.current += 1; dossierQueueWritesRef.current += 1; }
      try {
      if (patientDeleteKey !== null) {
        try { patientIntent = await reservePatientDelete(id); }
        catch {
          // Storage failure, conflict or unresolved outcome: never send the mutation.
          patientDeleteBarrierRef.current.delete(patientDeleteKey);
          showSecurityAlert('ثبت ایمن درخواست بایگانی ممکن نیست یا عملیات قبلی نیازمند بررسی است.');
          return false;
        }
        if (!patientCurrent?.()) return false;
      }
      if (!firebaseUser || !firebaseUser.emailVerified) {
        if (sqlType) {
          await enqueueActorOutbox({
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
          if (patientDeleteKey !== null) return false;
          await enqueueActorOutbox({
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
            if (patientCurrent && !patientCurrent()) return false;
            const rev = patientCurrent ? await deleteSqlEntity(sqlType, id, undefined, undefined, patientCurrent) : await deleteSqlEntity(sqlType, id);
            if (patientCurrent && !patientCurrent()) return false;
            if (rev?.ok !== true || typeof rev.revision !== 'string' || !rev.revision || typeof rev.serverTime !== 'string' || !rev.serverTime) {
              showSecurityAlert('نتیجه حذف تأیید نشد؛ وضعیت سرور را بررسی کنید و دوباره ارسال نکنید.');
              return false;
            }
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (err instanceof SqlDeleteLockedError || err instanceof SqlForbiddenError) {
              if (patientDeleteKey !== null && patientIntent && patientCurrent?.()) {
                try {
                  await rejectPatientDelete(id, patientIntent);
                  if (patientCurrent()) patientDeleteBarrierRef.current.delete(patientDeleteKey);
                } catch { showSecurityAlert('وضعیت درخواست بایگانی نیازمند بررسی است.'); }
              }
              showSecurityAlert(err.message);
              setHasPendingCloudWrites(false);
              return false;
            }
            showSecurityAlert('نتیجه حذف نامشخص است؛ وضعیت سرور را بررسی کنید و دوباره ارسال نکنید.');
            return false;
          }
        }
      }

      if (db && colName !== 'patients') {
        const guarded = deleteDoc(doc(db, 'clinics', CLINIC_ID, colName, id)).catch((err) => {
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
      return true;
      } finally {
        if (sqlType) { dossierQueueWritesRef.current -= 1; dossierQueueEpochRef.current += 1; }
        setHasPendingCloudWrites(false);
      }
    },
    [firebaseUser, ENTITY_TYPE_MAP, isAdminUser, showSecurityAlert, refreshOutboxCount, actorUid, cacheScope]
  );

  const upsertPatient = useCallback(
    async (
      input: Omit<Patient, 'id' | 'createdByUid'> & { id?: string },
      options?: { skipConfirmation?: boolean }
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
          afterValue: record.medicalAlerts || 'ندارد',
          isChanged: Boolean(existing && existing.medicalAlerts !== record.medicalAlerts),
        },
      ];

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'بیماران',
          actionTitle: isNew ? `ثبت پرونده بیمار جدید (${record.fullName})` : `ویرایش پرونده بیمار (${record.fullName})`,
          summaryText: `شماره پرونده: ${record.fileNumber} · موبایل: ${toPersianDigits(record.phone)}`,
          fields,
        });
      }

      setPatients((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      if (isNew && typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (typeof c === 'number' ? c + 1 : c));
      }
      await writeDocCloud('patients', record.id, record as unknown as Record<string, unknown>, isNew);
      return record;
    },
    [patients, firebaseUser, writeDocCloud, totalCloudPatients, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deletePatient = useCallback(
    async (id: string) => {
      if (!assertCanDelete('بایگانی پرونده بیمار')) return;
      const target = patients.find((p) => p.id === id);
      const lifetime = dossierLifetimeRef.current;
      if (!target || !lifetime || !firebaseUser?.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        showSecurityAlert('پرونده فعال و ارتباط معتبر برای بایگانی لازم است.'); return;
      }
      let vaultCurrent: () => boolean;
      try { vaultCurrent = captureClinicVaultGuard(cacheScope); } catch { return; }
      const capturedStaff = getStaffPasswordSessionUser();
      const capturedGoogle = auth.currentUser;
      const isCurrent = () => dossierLifetimeRef.current === lifetime && vaultCurrent() &&
        getCurrentClinicActorUid() === actorUid && getClinicCacheScope() === cacheScope &&
        getStaffPasswordSessionUser() === capturedStaff && auth.currentUser === capturedGoogle;
      if (!isCurrent()) return;
      try {
      const confirmed = await requestTwoStepConfirmation({
        kind: 'delete',
        deferCommittedNotice: true,
        resolveOnCancel: true,
        moduleLabel: 'بیماران',
        actionTitle: `انتقال پرونده بیمار به بایگانی (${target?.fullName || id})`,
        summaryText: `شماره پرونده: ${target?.fileNumber || '—'} · موبایل: ${toPersianDigits(target?.phone || '—')}`,
        requiresDeletePassword: true,
        isPatientDelete: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.fullName || '—' },
          { label: 'شماره پرونده', afterValue: target?.fileNumber || '—' },
          { label: 'شماره تماس', afterValue: toPersianDigits(target?.phone || '—') },
        ],
      });
      if (!confirmed || !isCurrent()) return;
      if (createBackupRef.current) {
        await createBackupRef.current(`پشتیبان خودکار قبل از بایگانی پرونده ${target?.fullName || id}`).catch(() => {});
      }
      if (!isCurrent()) return;
      const committed = await deleteDocCloud('patients', id);
      if (!committed || !isCurrent()) return;
      if (target) {
        const archivedRecord: Patient = { ...target, archivedAt: new Date().toISOString() };
        setArchivedPatients((prev) => isCurrent() ? [archivedRecord, ...prev.filter((x) => x.id !== id)] : prev);
      }
      setPatients((prev) => isCurrent() ? prev.filter((x) => x.id !== id) : prev);
      if (typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (isCurrent() && typeof c === 'number' ? Math.max(0, c - 1) : c));
      }
      if (isCurrent()) showCommittedNotice('بایگانی پرونده بیمار', 'تأیید بایگانی از سرور دریافت شد.', 'delete');
      } finally {
        if (isCurrent()) await lockDeleteNow();
      }
    },
    [patients, deleteDocCloud, totalCloudPatients, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow, firebaseUser, actorUid, cacheScope, showSecurityAlert, showCommittedNotice]
  );

  const upsertAppointment = useCallback(
    async (
      input: Omit<Appointment, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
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
      };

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

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'نوبت‌دهی و تقویم',
          actionTitle: isNew
            ? `ثبت نوبت جدید برای ${record.patientName}`
            : `ویرایش / جابجایی نوبت ${record.patientName}`,
          summaryText: `${formatJalaliDisplay(record.dateKey)} ساعت ${toPersianDigits(record.time)} · ${record.doctorName} · ${record.unitName}`,
          fields,
        });
      }

      setAppointments((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      await writeDocCloud(
        'appointments',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [appointments, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deleteAppointment = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف نوبت بیمار')) return;
      const target = appointments.find((a) => a.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'نوبت‌دهی و تقویم',
        actionTitle: `حذف نوبت ${target?.patientName || ''}`,
        summaryText: target
          ? `${formatJalaliDisplay(target.dateKey)} ساعت ${toPersianDigits(target.time)} · ${target.doctorName}`
          : 'حذف نوبت از تقویم مطب',
        requiresDeletePassword: true,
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
      await deleteDocCloud('appointments', id);
      await lockDeleteNow();
    },
    [appointments, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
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
              notes: input.notes,
            }
          : { ...input, id: input.id ?? genId('trt') };

      const trtStatusLabels: Record<Treatment['status'], string> = {
        planned: 'طرح درمان',
        in_progress: 'در حال انجام',
        completed: 'تکمیل شده',
      };

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'درمان و پرونده پالمر',
          actionTitle: isNew
            ? `ثبت درمان جدید برای ${effectiveRecord.patientName}`
            : `ویرایش درمان ${effectiveRecord.patientName}`,
          summaryText: `${effectiveRecord.title} · مبلغ نهایی: ${formatToman(effectiveRecord.finalPrice)}`,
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
        await writeDocCloud(
          'treatments',
          effectiveRecord.id,
          { paidAmount: effectiveRecord.paidAmount, notes: effectiveRecord.notes },
          false
        );
        return effectiveRecord;
      }
      setTreatments((prev) =>
        isNew ? [effectiveRecord, ...prev] : prev.map((x) => (x.id === effectiveRecord.id ? effectiveRecord : x))
      );
      await writeDocCloud(
        'treatments',
        effectiveRecord.id,
        effectiveRecord as unknown as Record<string, unknown>,
        isNew
      );
      if (effectiveRecord.discount > 0 && (!prevItem || prevItem.discount !== effectiveRecord.discount)) {
        const gross = Math.max(1, effectiveRecord.basePrice + effectiveRecord.labCost);
        const pct = Math.min(100, Math.round((effectiveRecord.discount / gross) * 100));
        const now = new Date();
        const auditEntry: FinanceAuditEntry = {
          id: genId('aud'),
          dateKey: getTodayJalaliKey(),
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          staffName: activeStaff?.name || 'کاربر',
          staffRole: activeStaff?.role || 'admin',
          action: 'discount_applied',
          patientName: effectiveRecord.patientName,
          title: effectiveRecord.title,
          amount: effectiveRecord.discount,
          discountPercent: pct,
          reason: effectiveRecord.notes || undefined,
        };
        const nextPrefs = {
          ...reminderPrefs,
          financeAuditLogs: [auditEntry, ...(reminderPrefs.financeAuditLogs ?? [])].slice(0, 250),
        };
        setReminderPrefs(nextPrefs);
        void updateSqlCatalogs({ reminderPrefs: nextPrefs }).catch(() => {});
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
      reminderPrefs,
    ]
  );

  const deleteTreatment = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف رکورد درمان')) return;
      const target = treatments.find((t) => t.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'درمان و پرونده پالمر',
        actionTitle: `حذف رکورد درمان ${target?.patientName || ''}`,
        summaryText: target ? `${target.title} (${formatToman(target.finalPrice)})` : 'حذف درمان',
        requiresDeletePassword: true,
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
      await deleteDocCloud('treatments', id);
      await lockDeleteNow();
    },
    [treatments, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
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
        try_in: '۳. پرو و امتحان (Try-in)',
        received: '۴. دریافت از لابراتوار',
        delivered: '۵. تحویل نهایی به بیمار',
      };

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'لابراتوار رفت و برگشت',
          actionTitle: isNew
            ? `ثبت سفارش لابراتوار برای ${record.patientName}`
            : `تغییر / ویرایش سفارش لابراتوار ${record.patientName}`,
          summaryText: `${record.workType} · ${record.labName} · مرحله: ${labStages[record.stage]}`,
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
      await writeDocCloud(
        'labOrders',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [labOrders, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deleteLabOrder = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف سفارش لابراتوار')) return;
      const target = labOrders.find((l) => l.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'لابراتوار رفت و برگشت',
        actionTitle: `حذف سفارش لابراتوار ${target?.patientName || ''}`,
        summaryText: target ? `${target.workType} · ${target.labName}` : 'حذف سفارش لابراتوار',
        requiresDeletePassword: true,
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
      await deleteDocCloud('labOrders', id);
      await lockDeleteNow();
    },
    [labOrders, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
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
        lab: 'سفارش روکش لب',
        delivered: 'تحویل نهایی روکش',
      };

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'ایمپلنت',
          actionTitle: isNew
            ? `ثبت پرونده ایمپلنت جدید (${record.patientName})`
            : `تغییر مرحله / ویرایش ایمپلنت ${record.patientName}`,
          summaryText: `برند ${record.brand} · مرحله: ${impStages[record.stage]}`,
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
      await writeDocCloud(
        'implants',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [implants, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deleteImplant = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پرونده ایمپلنت')) return;
      const target = implants.find((i) => i.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'ایمپلنت',
        actionTitle: `حذف پرونده ایمپلنت ${target?.patientName || ''}`,
        summaryText: target ? `برند ${target.brand} · ${target.doctorName}` : 'حذف پرونده ایمپلنت',
        requiresDeletePassword: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          ...(target?.toothPalmer
            ? [{ label: 'دندان پالمر', afterValue: target.toothPalmer, isToothPalmer: true }]
            : []),
          { label: 'برند ایمپلنت', afterValue: target?.brand || '—' },
        ],
      });
      setImplants((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('implants', id);
      await lockDeleteNow();
    },
    [implants, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
  );

  // Separate financial write path; the generic cloud helper can queue/mirror failed writes.
  const commitFinancialMutation = useCallback(async (
    request: (operationId: string) => Promise<{ ok: boolean; revision: string; serverTime: string; operationId?: string; operationKind?:'upsert'|'delete'; replayed?: boolean }>,
    onCommit: () => void,
    entityId: string,
    operationKind:'upsert'|'delete' = 'upsert'
  ) => {
    if (financialMutationInProgressRef.current) {
      showSecurityAlert('یک عملیات مالی در حال بررسی است؛ دوباره ارسال نکنید.');
      throw Error('FINANCIAL_MUTATION_BUSY');
    }
    financialMutationInProgressRef.current = true;
    try {
      await runConfirmedFinancialMutation({
        expectedActor: actorUid,
        getActor: getCurrentClinicActorUid,
        isOnline: () => typeof navigator === 'undefined' || navigator.onLine,
        request: async () => {
          const pending = await readPendingFinancialIntent();
          if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
          if (pending) {
            // Even a committed receipt is historical; do not silently apply the old payload
            // or send a new payment. Explicit authoritative reconciliation is still required.
            assertGenericFinancialIntent(pending);
            const receipt = await fetchFinancialOperationStatus(pending.operationId).catch(() => null);
            if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
            if (receipt?.status === 'committed' && receipt.operationId === pending.operationId && receipt.entityId === pending.entityId)
              throw Error('FINANCIAL_PREVIOUS_COMMITTED_REVIEW');
            throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
          }
          const intent = await beginFinancialIntent(entityId, operationKind);
          if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
          let ack;
          try {
            ack = await request(intent.operationId);
          } catch (error) {
            // These exact business rejections are emitted before the SQL transaction commits.
            // Transport, 5xx, operation reuse, and any unrecognized response remain pending.
            const rejected = error instanceof SqlForbiddenError || error instanceof SqlUnauthorizedError || error instanceof SqlDeleteLockedError ||
              (error instanceof SqlRequestRejectedError &&
                ((error.status === 400 && ['INVALID_FINANCIAL_PATIENT','INVALID_GUARANTEE_PATIENT','INVALID_FINANCIAL_REFERENCE','INVALID_FINANCIAL_METADATA','INVALID_FINANCIAL_OPERATION_ID'].includes(error.code || '')) ||
                 (error.status === 409 && ['CONFLICT_FINANCIAL_OWNER','CONFLICT_FINANCIAL_METADATA_REVIEW','CONFLICT_INSTALLMENT_ATOMIC_REQUIRED',GUARANTEE_HOLD_CODE].includes(error.code || ''))));
            if (rejected && getCurrentClinicActorUid() === actorUid) await closeFinancialIntent(intent.operationId);
            throw error;
          }
          if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
          if (ack?.ok !== true || ack.operationId !== intent.operationId || ack.operationKind !== operationKind || ack.replayed !== false ||
              typeof ack.revision !== 'string' || !ack.revision.trim() ||
              typeof ack.serverTime !== 'string' || !Number.isFinite(Date.parse(ack.serverTime)))
            throw Error('FINANCIAL_ACK_UNVERIFIED');
          // Keep the marker if storage fails. No local success before durable closure.
          await closeFinancialIntent(intent.operationId);
          return ack;
        },
        onCommit,
      });
    } catch (error) {
      if (getCurrentClinicActorUid() === actorUid) {
        const code = error instanceof Error ? error.message : '';
        showSecurityAlert(code === 'FINANCIAL_ONLINE_REQUIRED'
          ? 'ثبت مالی آفلاین مجاز نیست؛ اتصال را بررسی کنید.'
          : code === 'FINANCIAL_PREVIOUS_COMMITTED_REVIEW'
            ? 'رسید عملیات قبلی در سرور ثبت شده است. ثبت مالی جدید تا تطبیق مستقل پرونده متوقف است.'
            : code === 'FINANCIAL_INTENT_REVIEW_REQUIRED'
              ? 'نتیجه عملیات مالی قبلی هنوز قطعی نیست. ثبت مجدد مسدود است؛ نیاز به بررسی مستقل دارد.'
              : 'موفقیت عملیات مالی تأیید نشد. پیش از ارسال مجدد، وضعیت سند را از سرور بررسی کنید.');
      }
      throw error;
    } finally {
      financialMutationInProgressRef.current = false;
    }
  }, [actorUid, showSecurityAlert]);

  // One shared, bounded settlement path for both finance and patient entrypoints.
  const settleStandaloneInstallment = useCallback(async (item: FinancialItem) => {
    // Freeze the exact details shown during the two-step confirmation.
    item = Object.freeze({...item});
    let vaultCurrent: (()=>boolean) | undefined;
    try { vaultCurrent = captureClinicVaultGuard(cacheScope); } catch {
      if (getCurrentClinicActorUid() === actorUid) showSecurityAlert('نشست امن فعال نیست؛ برای عملیات مالی دوباره وارد شوید.');
      return;
    }
    const capturedStaff = getStaffPasswordSessionUser();
    const capturedGoogle = auth.currentUser;
    const isCurrent = () => getCurrentClinicActorUid() === actorUid && getClinicCacheScope() === cacheScope &&
      getStaffPasswordSessionUser() === capturedStaff && auth.currentUser === capturedGoogle && vaultCurrent?.() === true;
    if (financialMutationInProgressRef.current || pendingPreview) {
      if (isCurrent()) showSecurityAlert('یک عملیات در حال بررسی است؛ دوباره ارسال نکنید.');
      return;
    }
    financialMutationInProgressRef.current = true;
    try {
      const flags = {isAdmin:isAdminUser,online:navigator.onLine,hasImplant:implants.some(x=>x.patientId===item.patientId),confirmed:true};
      // Preflight before displaying confirmation. Server independently verifies eligibility.
      buildStandaloneSettlementRequest(item, flags);
      if (!isCurrent()) throw Error('FINANCIAL_SESSION_CHANGED');
      if (await readPendingFinancialIntent()) throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
      if (!isCurrent()) throw Error('FINANCIAL_SESSION_CHANGED');
      const confirmed = await requestTwoStepConfirmation({kind:'update',deferCommittedNotice:true,resolveOnCancel:true,
        moduleLabel:'مالی، چک و اقساط',actionTitle:'ثبت وصول قسط مستقل',
        summaryText:'ثبت مبلغ دریافت‌شده با کارت؛ این عملیات از کارت وجه برداشت نمی‌کند.',
        fields:[{label:'نام بیمار',afterValue:item.patientName},{label:'مبلغ دریافت‌شده',afterValue:formatToman(item.amount)},{label:'سررسید',afterValue:formatJalaliDisplay(item.dueDateKey)}]});
      if (!confirmed) return;
      await runStandaloneSettlement({item,flags:{...flags,online:navigator.onLine,confirmed},isCurrent,
        readPending:readPendingFinancialIntent,reserve:beginFinancialIntent,submit:(id:string,request:Parameters<typeof submitStandaloneSettlement>[1])=>submitStandaloneSettlement(id,request,isCurrent),
        lookup:(id:string,operationId:string)=>lookupStandaloneSettlement(id,operationId,isCurrent),close:closeFinancialIntent,
        onVerified:(ack:StandaloneSettlementAck)=>{
          setFinancials(prev=>[ack.source,ack.payment,...prev.filter(x=>x.id!==ack.source.id&&x.id!==ack.payment.id)]);
          showCommittedNotice('ثبت وصول قسط مستقل','ثبت سرور و رسید مستقل تطبیق داده شد. مانده کل نیازمند همگام‌سازی است.','update');
        }});
    } catch (error) {
      if (isCurrent()) {
        const code = error instanceof Error ? error.message : '';
        showSecurityAlert(code === 'SETTLEMENT_DEPENDENCIES' || code === 'SETTLEMENT_PREFLIGHT_BLOCKED'
          ? 'این قسط برای تسویه مستقل مجاز نیست. اقساط وابسته، کاربر غیرمدیر یا حالت آفلاین مسدود است.'
          : 'موفقیت تسویه تأیید نشد. ارسال مجدد ممنوع است؛ رسید قسط را از بخش مالی بررسی کنید.');
      }
    } finally { financialMutationInProgressRef.current = false; }
  }, [actorUid,cacheScope,isAdminUser,implants,pendingPreview,requestTwoStepConfirmation,showCommittedNotice,showSecurityAlert]);

  // Explicit review of the current authoritative settlement pair, never a payment retry.
  const reviewPendingStandaloneSettlement = useCallback(async () => {
    let vaultCurrent: (()=>boolean) | undefined;
    try { vaultCurrent = captureClinicVaultGuard(cacheScope); } catch {
      if (getCurrentClinicActorUid() === actorUid) showSecurityAlert('نشست امن فعال نیست؛ برای عملیات مالی دوباره وارد شوید.');
      return;
    }
    const capturedStaff = getStaffPasswordSessionUser();
    const capturedGoogle = auth.currentUser;
    const isCurrent = () => getCurrentClinicActorUid() === actorUid && getClinicCacheScope() === cacheScope &&
      getStaffPasswordSessionUser() === capturedStaff && auth.currentUser === capturedGoogle && vaultCurrent?.() === true;
    if (!isAdminUser || !isCurrent() || financialMutationInProgressRef.current || pendingPreview) return;
    financialMutationInProgressRef.current = true;
    try {
      const result=await recoverStandaloneSettlement({
        isCurrent,readPending:readPendingFinancialIntent,close:closeFinancialIntent,
        review:(sourceId:string,operationId:string,reviewToken?:string)=>reviewStandaloneSettlement(sourceId,operationId,isCurrent,reviewToken),
        ask:(shown:{patientName?:string;patientId:string;sourceId:string;paymentId:string;amount:number;dueDateKey:string;settledDateKey:string})=>
          requestTwoStepConfirmation({kind:'update',deferCommittedNotice:true,resolveOnCancel:true,
            moduleLabel:'مالی، چک و اقساط',actionTitle:'تطبیق وصول ثبت‌شده',
            summaryText:'فقط تطبیق دو سند ثبت‌شده و رفع قفل همان عملیات؛ هیچ پرداخت جدیدی ثبت نمی‌شود. مانده کل حساب جداگانه نیازمند بررسی است.',
            fields:[{label:'بیمار',afterValue:shown.patientName||shown.patientId},
              {label:'مبلغ وصول ثبت‌شده',afterValue:formatToman(shown.amount)},
              {label:'سررسید',afterValue:formatJalaliDisplay(shown.dueDateKey)},
              {label:'تاریخ وصول',afterValue:formatJalaliDisplay(shown.settledDateKey)},
              {label:'شناسه قسط',afterValue:shown.sourceId},{label:'شناسه پرداخت',afterValue:shown.paymentId}]})
      });
      if(!isCurrent())return;
      if(result.status==='no-pending')showSecurityAlert('عملیات مالی معلقی وجود ندارد.');
      if(result.status==='reviewed')showSecurityAlert('تطبیق دو سند و ثبت ممیزی تأیید شد؛ قفل همان عملیات رفع شد. پرداخت جدید ثبت نشده است. برای مانده حساب، اطلاعات مالی را مجدداً همگام کنید.');
    } catch {
      if (isCurrent()) showSecurityAlert('تطبیق تسویه تأیید نشد. پرداخت را تکرار نکنید؛ وضعیت نشانگر عملیات را دوباره بررسی کنید.');
    } finally { financialMutationInProgressRef.current = false; }
  }, [actorUid,cacheScope,isAdminUser,pendingPreview,requestTwoStepConfirmation,showSecurityAlert]);

  // Administrative cancellation never interprets a missing receipt as proof of non-commit.
  const previewFinancialCancellation = useCallback(async () => {
    if (!isAdminUser || getCurrentClinicActorUid() !== actorUid) throw Error('FORBIDDEN_PERMISSION');
    if (financialMutationInProgressRef.current) throw Error('FINANCIAL_MUTATION_BUSY');
    const pending = await readPendingFinancialIntent();
    if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
    if (!pending) return null;
    assertGenericFinancialIntent(pending);
    // A successful status lookup means committed: use the existing record-review path.
    try {
      await fetchFinancialOperationStatus(pending.operationId);
    } catch (error) {
      if (!(error instanceof SqlRequestRejectedError && error.status === 404)) throw error;
      if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
      return {operationId:pending.operationId,entityId:pending.entityId};
    }
    throw Error('FINANCIAL_PREVIOUS_COMMITTED_REVIEW');
  }, [actorUid,isAdminUser]);

  const confirmFinancialCancellation = useCallback(async (candidate: FinancialCancellationCandidate) => {
    if (!isAdminUser || getCurrentClinicActorUid() !== actorUid) throw Error('FORBIDDEN_PERMISSION');
    if (financialMutationInProgressRef.current) throw Error('FINANCIAL_MUTATION_BUSY');
    financialMutationInProgressRef.current = true;
    try {
      const pending = await readPendingFinancialIntent();
      if (getCurrentClinicActorUid() !== actorUid || !pending ||
          candidate.operationId !== pending.operationId || candidate.entityId !== pending.entityId)
        throw Error('FINANCIAL_CANCELLATION_UNVERIFIED');
      assertGenericFinancialIntent(pending);
      const barrier = await cancelUncommittedFinancialOperation(candidate);
      if (getCurrentClinicActorUid() !== actorUid || barrier.status !== 'cancelled' ||
          barrier.operationId !== pending.operationId || barrier.entityId !== pending.entityId ||
          typeof barrier.cancelledAt !== 'string' || !Number.isFinite(Date.parse(barrier.cancelledAt)))
        throw Error('FINANCIAL_CANCELLATION_UNVERIFIED');
      await closeFinancialIntent(pending.operationId);
      if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
      // Do not modify any local financial row or assert a payment was reversed.
      showSecurityAlert('شناسه عملیات معلق مسدود شد. هیچ سند مالی حذف یا برگشت داده نشد.');
    } finally { financialMutationInProgressRef.current = false; }
  }, [actorUid,isAdminUser,showSecurityAlert]);

  const previewFinancialReview = useCallback(async () => {
    if (financialMutationInProgressRef.current) throw Error('FINANCIAL_MUTATION_BUSY');
    const pending = await readPendingFinancialIntent();
    if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
    if (!pending) return null;
    assertGenericFinancialIntent(pending);
    const review = await fetchFinancialOperationReview(pending.operationId);
    if (getCurrentClinicActorUid() !== actorUid || review.status !== 'committed' || review.reviewed !== false ||
        review.operationId !== pending.operationId || review.entityId !== pending.entityId ||
        review.operationKind !== (pending.operationKind ?? 'upsert') ||
        (review.operationKind === 'delete' ? review.record !== null : review.record?.id !== pending.entityId) || !/^[0-9a-f]{64}$/.test(review.reviewToken))
      throw Error('FINANCIAL_REVIEW_UNVERIFIED');
    return review;
  }, [actorUid]);
  const confirmFinancialReview = useCallback(async (preview: FinancialOperationReview) => {
    if (financialMutationInProgressRef.current) throw Error('FINANCIAL_MUTATION_BUSY');
    financialMutationInProgressRef.current = true;
    try {
      const pending = await readPendingFinancialIntent();
      if (getCurrentClinicActorUid() !== actorUid || !pending || preview.operationId !== pending.operationId ||
          preview.entityId !== pending.entityId || preview.operationKind !== (pending.operationKind ?? 'upsert') ||
          (preview.operationKind === 'delete' ? preview.record !== null : preview.record?.id !== pending.entityId) || preview.reviewed !== false)
        throw Error('FINANCIAL_REVIEW_UNVERIFIED');
      assertGenericFinancialIntent(pending);
      const confirmed = await fetchFinancialOperationReview(pending.operationId, preview.reviewToken);
      if (getCurrentClinicActorUid() !== actorUid || confirmed.status !== 'committed' || confirmed.reviewed !== true ||
          confirmed.operationId !== pending.operationId || confirmed.entityId !== pending.entityId ||
          confirmed.operationKind !== preview.operationKind ||
          (confirmed.operationKind === 'delete' ? confirmed.record !== null : confirmed.record?.id !== pending.entityId) || confirmed.reviewToken !== preview.reviewToken)
        throw Error('FINANCIAL_REVIEW_UNVERIFIED');
      await closeFinancialIntent(pending.operationId);
      if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
      // Never restore the previously submitted payload. This is the reviewed SQL projection.
      const reviewedRecord = confirmed.record;
      setFinancials(prev => reviewedRecord ? [reviewedRecord, ...prev.filter(x => x.id !== pending.entityId)] : prev.filter(x => x.id !== pending.entityId));
      showSecurityAlert('بازبینی سند فعلی ثبت شد؛ هیچ پرداخت جدیدی انجام نشد.');
    } finally { financialMutationInProgressRef.current = false; }
  }, [actorUid, showSecurityAlert]);

  const upsertFinancial = useCallback(
    async (
      input: Omit<FinancialItem, 'id'> & { id?: string },
      options?: { skipConfirmation?: boolean }
    ) => {
      const isNew = !input.id;
      if (!isNew && !assertCanEditExisting('ویرایش سند مالی / چک / قسط')) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }
      const existing = financials.find((f) => f.id === input.id);
      if(guaranteeChangeBlocked(existing,input)){showSecurityAlert(GUARANTEE_HOLD_MESSAGE);throw Error(GUARANTEE_HOLD_CODE);}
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
      const record: FinancialItem = { ...input, id: input.id ?? genId('fin') };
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

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        deferCommittedNotice: true,
        moduleLabel: 'مالی، چک و اقساط',
        actionTitle: isNew
          ? `ثبت ${finKindLabels[record.kind]} برای ${record.patientName}`
          : `تغییر وضعیت / ویرایش ${finKindLabels[record.kind]} (${record.patientName})`,
        summaryText: `${record.title} · مبلغ: ${formatToman(record.amount)} · وضعیت: ${finStatusLabels[record.status]}`,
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

      await commitFinancialMutation(
        operationId => upsertSqlEntity('financial', record, operationId),
        () => {
          setFinancials((prev) => [record, ...prev.filter((x) => x.id !== record.id)]);
          showCommittedNotice(isNew ? 'ثبت سند مالی' : 'ویرایش سند مالی', 'تأیید ثبت در سرور دریافت شد.', isNew ? 'create' : 'update');
        },
        record.id
      );
      if (getCurrentClinicActorUid() !== actorUid) throw Error('FINANCIAL_SESSION_CHANGED');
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
        const now = new Date();
        const auditEntry: FinanceAuditEntry = {
          id: genId('aud'),
          dateKey: getTodayJalaliKey(),
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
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
        };
        const nextPrefs = {
          ...reminderPrefs,
          financeAuditLogs: [auditEntry, ...(reminderPrefs.financeAuditLogs ?? [])].slice(0, 250),
        };
        setReminderPrefs(nextPrefs);
        void updateSqlCatalogs({ reminderPrefs: nextPrefs }).catch(() => {});
      }
      return record;
    },
    [
      financials,
      commitFinancialMutation,
      showCommittedNotice,
      actorUid,
      requestTwoStepConfirmation,
      assertCanEditExisting,
      activeStaff,
      reminderPrefs,
    ]
  );

  const deleteFinancial = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف سند مالی')) return;
      const target = financials.find((f) => f.id === id);
      if(guaranteeChangeBlocked(target,null)){showSecurityAlert(GUARANTEE_HOLD_MESSAGE);return;}
      const targetDate = target?.dueDateKey || target?.issueDateKey;
      if (targetDate && isFinanceMonthLocked(targetDate)) {
        showSecurityAlert(
          `دوره مالی ${toPersianDigits(targetDate.slice(0, 7))} قفل شده است و حذف سند در این ماه مجاز نیست.`
        );
        return;
      }
      await requestTwoStepConfirmation({
        kind: 'delete',
        deferCommittedNotice: true,
        moduleLabel: 'مالی، چک و اقساط',
        actionTitle: `حذف سند مالی ${target?.patientName || ''}`,
        summaryText: target ? `${target.title} (${formatToman(target.amount)})` : 'حذف سند مالی',
        requiresDeletePassword: true,
        fields: [
          { label: 'نام بیمار', afterValue: target?.patientName || '—' },
          { label: 'عنوان سند', afterValue: target?.title || '—' },
          { label: 'مبلغ', afterValue: target ? formatToman(target.amount) : '—' },
        ],
      });
      try {
        await commitFinancialMutation(
          operationId => deleteSqlEntity('financial', id, undefined, operationId),
          () => {
            setFinancials((prev) => prev.filter((x) => x.id !== id));
            showCommittedNotice('حذف سند مالی', 'تأیید حذف در سرور دریافت شد.', 'delete');
          },
          id, 'delete'
        );
      } catch {
        if (getCurrentClinicActorUid() === actorUid) await lockDeleteNow();
        return;
      }
      if (getCurrentClinicActorUid() !== actorUid) return;
      if (target) {
        const now = new Date();
        const auditEntry: FinanceAuditEntry = {
          id: genId('aud'),
          dateKey: getTodayJalaliKey(),
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          staffName: activeStaff?.name || 'کاربر',
          staffRole: activeStaff?.role || 'admin',
          action: 'payment_deleted',
          patientName: target.patientName || 'مطب',
          title: target.title,
          amount: target.amount,
          reason: target.notes || undefined,
        };
        const nextPrefs = {
          ...reminderPrefs,
          financeAuditLogs: [auditEntry, ...(reminderPrefs.financeAuditLogs ?? [])].slice(0, 250),
        };
        setReminderPrefs(nextPrefs);
        void updateSqlCatalogs({ reminderPrefs: nextPrefs }).catch(() => {});
      }
      await lockDeleteNow();
    },
    [
      financials,
      commitFinancialMutation,
      showCommittedNotice,
      actorUid,
      requestTwoStepConfirmation,
      assertCanDelete,
      lockDeleteNow,
      activeStaff,
      reminderPrefs,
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

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'انبار و متریال',
          actionTitle: isNew
            ? `ثبت کالای جدید در انبار (${record.name})`
            : `تغییر موجودی / ویرایش کالای انبار (${record.name})`,
          summaryText: `موجودی جدید: ${toPersianDigits(record.quantity)} ${record.unit} (حداقل مجاز: ${toPersianDigits(record.minQuantity)})`,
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
      await writeDocCloud(
        'inventory',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [inventory, writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deleteInventory = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف کالای انبار')) return;
      const target = inventory.find((i) => i.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'انبار و متریال',
        actionTitle: `حذف کالای انبار (${target?.name || ''})`,
        summaryText: target ? `موجودی: ${toPersianDigits(target.quantity)} ${target.unit}` : 'حذف از انبار',
        requiresDeletePassword: true,
        fields: [
          { label: 'نام کالا', afterValue: target?.name || '—' },
          { label: 'دسته‌بندی', afterValue: target?.category || '—' },
        ],
      });
      setInventory((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('inventory', id);
      await lockDeleteNow();
    },
    [inventory, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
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
      const record: ClinicMessage = { ...input, id: input.id ?? genId('msg') };

      if (!options?.skipConfirmation) {
        await requestTwoStepConfirmation({
          kind: isNew ? 'create' : 'update',
          moduleLabel: 'پیام‌ها و اطلاع‌رسانی',
          actionTitle: `ارسال و ثبت پیامک برای ${record.targetName}`,
          summaryText: record.title,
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
      await writeDocCloud(
        'messages',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [writeDocCloud, requestTwoStepConfirmation, assertCanEditExisting]
  );

  const deleteMessage = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پیام')) return;
      const target = messages.find((m) => m.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'پیام‌ها',
        actionTitle: `حذف پیام (${target?.title || ''})`,
        summaryText: target?.targetName || 'حذف پیام',
        requiresDeletePassword: true,
        fields: [{ label: 'عنوان پیام', afterValue: target?.title || '—' }],
      });
      setMessages((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('messages', id);
      await lockDeleteNow();
    },
    [messages, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, lockDeleteNow]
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
        net_half: 'تقسیم به دو پس از کسر لب',
        fixed: 'دستمزد ثابت هر جراحی/درمان',
        percent: `درصدی (${toPersianDigits(record.sharePercent)}٪)`,
        owner_full: 'مدیر کل و مالک (۱۰۰٪)',
      };

      await requestTwoStepConfirmation({
        kind: isNew ? 'create' : 'update',
        moduleLabel: 'پرسنل و سهم پزشک',
        actionTitle: isNew ? `افزودن پرسنل جدید (${record.name})` : `ویرایش مشخصات / سهم ${record.name}`,
        summaryText: `${record.email} · مدل سهم: ${shareLabels[record.shareModel]}`,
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
      if (isAdminUser) {
        await writeDocCloud('staff', record.id, record as unknown as Record<string, unknown>, isNew);
        if (db && firebaseUser && firebaseUser.emailVerified) {
          await setDoc(doc(db, 'staffLookup', record.email), {
            clinicId: CLINIC_ID,
            email: record.email,
            role: record.role,
            active: record.active,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      return record;
    },
    [staff, firebaseUser, writeDocCloud, requestTwoStepConfirmation, isAdminUser, showSecurityAlert]
  );

  const deleteStaff = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف پرسنل مطب')) return;
      const target = staff.find((s) => s.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'تنظیمات پرسنل',
        actionTitle: `حذف دسترسی پرسنل (${target?.name || ''})`,
        summaryText: target?.email || 'حذف پرسنل از لیست مجاز',
        requiresDeletePassword: true,
        fields: [
          { label: 'نام پرسنل', afterValue: target?.name || '—' },
          { label: 'جیمیل', afterValue: target?.email || '—' },
        ],
      });
      setStaff((prev) => prev.filter((x) => x.id !== id));
      if (target && isAdminUser) {
        await deleteDocCloud('staff', id);
        if (db) {
          await deleteDoc(doc(db, 'staffLookup', target.email.toLowerCase())).catch(() => {});
        }
      }
      await lockDeleteNow();
    },
    [staff, deleteDocCloud, requestTwoStepConfirmation, assertCanDelete, isAdminUser, lockDeleteNow]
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
          beforeValue: `نوبت: ${toPersianDigits(reminderPrefs.appointmentDaysBefore)}ر · چک: ${toPersianDigits(reminderPrefs.checkDaysBefore)}ر · لب: ${toPersianDigits(reminderPrefs.labDaysBefore)}ر`,
          afterValue: `نوبت: ${toPersianDigits(patch.reminderPrefs.appointmentDaysBefore)}ر · چک: ${toPersianDigits(patch.reminderPrefs.checkDaysBefore)}ر · لب: ${toPersianDigits(patch.reminderPrefs.labDaysBefore)}ر`,
          isChanged: true,
        });
      }

      await requestTwoStepConfirmation({
        kind: isCatalogDeletion ? 'delete' : 'update',
        moduleLabel: 'تنظیمات و تعرفه‌های کلینیک',
        actionTitle: isCatalogDeletion
          ? 'حذف آیتم از کاتالوگ خدمات یا لابراتوارها'
          : 'تغییر در تعرفه‌ها، لابراتوارها یا تنظیمات یادآوری',
        summaryText: 'اعمال تغییر سراسری در کاتالوگ کلینیک مینادنتال',
        requiresDeletePassword: isCatalogDeletion,
        fields:
          fields.length > 0
            ? fields
            : [{ label: 'تنظیمات کلینیک', afterValue: nextName }],
      });

      if (patch.clinicName !== undefined) setClinicName(nextName);
      if (patch.services !== undefined) setServices(nextServices);
      if (patch.labs !== undefined) setLabs(nextLabs);
      if (patch.reminderPrefs !== undefined) setReminderPrefs(nextPrefs);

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
          await enqueueActorOutbox({
            id: 'catalogs:main',
            method: 'CATALOGS',
            payload: catalogPayload,
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        } else {
          try {
            const rev = await updateSqlCatalogs(catalogPayload);
            lastSqlRevisionRef.current = rev.revision;
            lastSqlSyncTimeRef.current = rev.serverTime;
          } catch (err) {
            if (!(err instanceof SqlForbiddenError)) {
              await enqueueActorOutbox({
                id: 'catalogs:main',
                method: 'CATALOGS',
                payload: catalogPayload,
                createdAt: Date.now(),
              });
              void refreshOutboxCount();
            }
          }
          if (db) {
            try {
              await updateDoc(doc(db, 'clinics', CLINIC_ID), {
                clinicName: nextName,
                staffEmails: getStaffEmails(),
                servicesJson: JSON.stringify(nextServices),
                labsJson: JSON.stringify(nextLabs),
                reminderPrefsJson: JSON.stringify(nextPrefs),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              console.warn('Catalog mirror notice:', err instanceof Error ? err.message : err);
            }
          }
        }
      }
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
        await enqueueActorOutbox({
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
          await enqueueActorOutbox({
            id: `invops:${Date.now().toString(36)}`,
            method: 'INVENTORY_OPS',
            payload: opsPatch,
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
      }
      if (isAdminUser && db && mergedPrefsSnapshot) {
        try {
          const { customReminders: _drop, ...cleanPrefs } = mergedPrefsSnapshot as ReminderPrefs;
          await updateDoc(doc(db, 'clinics', CLINIC_ID), {
            reminderPrefsJson: JSON.stringify(cleanPrefs),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Firestore mirror best effort
        }
      }
    },
    [hasPermission, showSecurityAlert, firebaseUser, isAdminUser, refreshOutboxCount]
  );

  const queueOfflineOutboxMutation = useCallback(
    async (item: OutboxMutation) => {
      await enqueueActorOutbox(item);
      await refreshOutboxCount();
    },
    [enqueueActorOutbox, refreshOutboxCount]
  );

  const updateExtendedOps = useCallback(
    async (opsPatch: {
      staffAttendance?: StaffAttendanceLog[];
      stocktakes?: InventoryStocktakeSession[];
      campaigns?: ClinicCampaignRecord[];
      intradayBlocks?: DoctorIntradayBlock[];
      publicBooking?: ClinicBookingSettings;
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
      }));

      if (!firebaseUser || !firebaseUser.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await enqueueActorOutbox({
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
        if (!(err instanceof SqlForbiddenError)) {
          await enqueueActorOutbox({
            id: `extops:${Date.now().toString(36)}`,
            method: 'EXTENDED_OPS',
            payload: opsPatch,
            createdAt: Date.now(),
          });
          void refreshOutboxCount();
        }
      }
    },
    [firebaseUser, refreshOutboxCount]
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
      const today = getTodayJalaliKey();
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const newMovements: InventoryMovement[] = [];
      let totalVarianceValueToman = 0;

      for (const line of params.lines) {
        if (line.variance === 0) continue;
        const item = inventory.find((x) => x.id === line.itemId);
        if (!item) continue;
        totalVarianceValueToman += line.varianceValue;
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
        await writeDocCloud('inventory', updated.id, updated as unknown as Record<string, unknown>, false);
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
      return session;
    },
    [
      hasPermission,
      showSecurityAlert,
      inventory,
      activeStaff.name,
      writeDocCloud,
      updateInventoryOps,
      reminderPrefs.inventoryMovements,
      updateExtendedOps,
      reminderPrefs.stocktakes,
    ]
  );

  const saveStaffAttendanceLog = useCallback(
    async (input: Omit<StaffAttendanceLog, 'id'> & { id?: string }): Promise<StaffAttendanceLog> => {
      const record: StaffAttendanceLog = { ...input, id: input.id ?? genId('attlog') };
      const list = reminderPrefs.staffAttendance ?? [];
      const next = list.some((x) => x.id === record.id)
        ? list.map((x) => (x.id === record.id ? record : x))
        : [record, ...list];
      await updateExtendedOps({ staffAttendance: next.slice(0, 600) });
      return record;
    },
    [reminderPrefs.staffAttendance, updateExtendedOps]
  );

  const addCampaignRecord = useCallback(
    async (input: Omit<ClinicCampaignRecord, 'id'> & { id?: string }): Promise<ClinicCampaignRecord> => {
      const record: ClinicCampaignRecord = { ...input, id: input.id ?? genId('cmp') };
      const list = reminderPrefs.campaigns ?? [];
      const next = [record, ...list.filter((x) => x.id !== record.id)].slice(0, 150);
      await updateExtendedOps({ campaigns: next });
      return record;
    },
    [reminderPrefs.campaigns, updateExtendedOps]
  );

  const addIntradayBlock = useCallback(
    async (input: Omit<DoctorIntradayBlock, 'id'> & { id?: string }): Promise<DoctorIntradayBlock> => {
      const record: DoctorIntradayBlock = { ...input, id: input.id ?? genId('blk') };
      const list = reminderPrefs.intradayBlocks ?? [];
      const next = [record, ...list.filter((x) => x.id !== record.id)].slice(0, 300);
      await updateExtendedOps({ intradayBlocks: next });
      return record;
    },
    [reminderPrefs.intradayBlocks, updateExtendedOps]
  );

  const deleteIntradayBlock = useCallback(
    async (blockId: string) => {
      const next = (reminderPrefs.intradayBlocks ?? []).filter((b) => b.id !== blockId);
      await updateExtendedOps({ intradayBlocks: next });
    },
    [reminderPrefs.intradayBlocks, updateExtendedOps]
  );

  const updatePublicBookingSettings = useCallback(
    async (settings: ClinicBookingSettings) => {
      await updateExtendedOps({ publicBooking: settings });
    },
    [updateExtendedOps]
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

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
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
      await writeDocCloud(
        'inventory',
        updatedItem.id,
        updatedItem as unknown as Record<string, unknown>,
        false
      );
      await updateInventoryOps({
        inventoryMovements: [movement, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500),
      });
      return { updatedItem, movement };
    },
    [
      hasPermission,
      showSecurityAlert,
      inventory,
      activeStaff,
      writeDocCloud,
      updateInventoryOps,
      reminderPrefs.inventoryMovements,
    ]
  );

  const savePurchaseOrder = useCallback(
    async (poInput: Omit<InventoryPurchaseOrder, 'id'> & { id?: string }) => {
      if (!hasPermission('inventory_manage')) {
        showSecurityAlert('ثبت سفارش خرید نیازمند مجوز انبار است.');
        throw new Error('FORBIDDEN_INVENTORY');
      }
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
    [hasPermission, showSecurityAlert, reminderPrefs.purchaseOrders, updateInventoryOps]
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

      const today = getTodayJalaliKey();
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const newMovements: InventoryMovement[] = [];
      let nextInventory = [...inventory];

      for (const line of existingPo.lines) {
        if (line.quantity <= 0) continue;
        const matchedLineId = line.inventoryItemId || line.itemId;
        const ov = opts?.lotOverrides?.[matchedLineId || line.itemName];
        const lotNo = ov?.lotNumber || line.lotNumber || `PO-${existingPo.orderNumber || poId.slice(-4)}`;
        const expKey = ov?.expiryKey || line.expiryKey || addDaysToJalaliKey(today, 365);
        const unitCost = ov?.unitCost ?? line.unitCost;
        const poSupplier = existingPo.supplierName || existingPo.supplier || 'تامین‌کننده مطب';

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
          nextInventory[targetIdx] = updated;
          await writeDocCloud('inventory', updated.id, updated as unknown as Record<string, unknown>, false);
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
          nextInventory = [createdItem, ...nextInventory];
          await writeDocCloud(
            'inventory',
            createdItem.id,
            createdItem as unknown as Record<string, unknown>,
            true
          );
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
      return { po: receivedPo, expense: expenseRecord };
    },
    [
      hasPermission,
      showSecurityAlert,
      reminderPrefs.purchaseOrders,
      reminderPrefs.inventoryMovements,
      inventory,
      activeStaff,
      writeDocCloud,
      isFinanceMonthLocked,
      upsertFinancial,
      updateInventoryOps,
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
      if (!hasPermission('inventory_manage') && !hasPermission('treatments_write')) return;

      const today = getTodayJalaliKey();
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const newMovements: InventoryMovement[] = [];
      const updatedMap = new Map<string, InventoryItem>();

      for (const c of params.consumables) {
        if (c.quantityPieces <= 0) continue;
        const baseItem = updatedMap.get(c.inventoryItemId) || inventory.find((i) => i.id === c.inventoryItemId);
        if (!baseItem) continue;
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
      setInventory((prev) => prev.map((x) => updatedMap.get(x.id) || x));
      for (const item of updatedMap.values()) {
        await writeDocCloud('inventory', item.id, item as unknown as Record<string, unknown>, false);
      }
      const nextMovements = [...newMovements, ...(reminderPrefs.inventoryMovements ?? [])].slice(0, 500);
      setReminderPrefs((prev) => ({ ...prev, inventoryMovements: nextMovements }));
      if (!firebaseUser || !firebaseUser.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await enqueueActorOutbox({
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
          if (!(err instanceof SqlForbiddenError)) {
            await enqueueActorOutbox({
              id: `invops:trt:${params.treatmentId}`,
              method: 'INVENTORY_OPS',
              payload: { inventoryMovements: nextMovements },
              createdAt: Date.now(),
            });
            void refreshOutboxCount();
          }
        }
      }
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

  const createBackup = useCallback(
    async (label = 'پشتیبان کامل مطب') => {
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const payloadJson = exportClinicJson();
      const backup: ClinicBackup = {
        id: genId('bkp'),
        label,
        jalaliDateKey: getTodayJalaliKey(),
        jalaliTime: timeStr,
        createdBy: activeStaff.name,
        summary: `${totalCloudPatients ?? patients.length} بیمار · ${treatments.length} درمان · ${financials.length} سند مالی`,
        payloadJson,
      };
      setBackups((prev) => [backup, ...prev]);

      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          await saveSqlBackup(backup);
        } catch {
          // local IndexedDB backup still saved
        }
        if (db) {
          try {
            const cloudPayloadJson =
              payloadJson.length <= FIRESTORE_BACKUP_CHAR_LIMIT
                ? payloadJson
                : JSON.stringify({
                    mode: 'indexeddb_and_file_offload',
                    notice: 'Backup exceeds 700KB Firestore document limit; full file stored in local IndexedDB / Cloud SQL / Drive.',
                    patientsCount: patients.length,
                    treatmentsCount: treatments.length,
                  });
            await setDoc(doc(db, 'clinics', CLINIC_ID, 'backups', backup.id), {
              clinicId: CLINIC_ID,
              staffEmails: getStaffEmails(),
              label: backup.label,
              jalaliDateKey: backup.jalaliDateKey,
              jalaliTime: backup.jalaliTime,
              createdBy: backup.createdBy,
              summary: backup.summary,
              payloadJson: cloudPayloadJson,
              createdAt: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Firestore backup mirror notice:', err instanceof Error ? err.message : err);
          }
        }
      }
      return backup;
    },
    [
      exportClinicJson,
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

  const backupToGoogleDrive = useCallback(
    async (label = 'پشتیبان گوگل درایو مینادنتال'): Promise<ClinicBackup | null> => {
      const token = getDriveAccessToken();
      if (!token) {
        setDriveConnected(false);
        throw new Error('DRIVE_AUTH_REQUIRED');
      }
      setDriveBusy(true);
      try {
        const payloadJson = exportClinicJson();
        const fileName = `MinaDental-Backup-${getTodayJalaliKey()}-${Date.now()}.json`;
        const driveFile = await uploadBackupToGoogleDrive(token, fileName, payloadJson);
        const now = new Date();
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const backup: ClinicBackup = {
          id: genId('bkp'),
          label: `${label} (گوگل درایو)`,
          jalaliDateKey: getTodayJalaliKey(),
          jalaliTime: timeStr,
          createdBy: activeStaff.name,
          summary: `${totalCloudPatients ?? patients.length} بیمار · ${treatments.length} درمان · گوگل درایو`,
          driveFileId: driveFile.id,
          payloadJson,
        };
        setBackups((prev) => [backup, ...prev]);
        if (firebaseUser && firebaseUser.emailVerified) {
          void saveSqlBackup(backup).catch(() => {});
        }
        const files = await listGoogleDriveBackups(token);
        setDriveFiles(files);
        return backup;
      } finally {
        setDriveBusy(false);
      }
    },
    [exportClinicJson, activeStaff.name, totalCloudPatients, patients.length, treatments.length, firebaseUser]
  );

  // Restore locally + SQL (with automatic pre-restore checkpoint!) + Firestore batch sync
  const restoreFromBackupPayload = useCallback(
    async (payload: ClinicSnapshotPayload) => {
      if ((payload as unknown as { mode?: string }).mode === 'indexeddb_and_file_offload') {
        return;
      }
      const preRestoreBackup = await createBackup('پشتیبان خودکار قبل از بازیابی');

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

      const localRestoreSaved = await idbWriteSnapshot({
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
      }, cacheScope);
      if (!localRestoreSaved) showSecurityAlert('ذخیره نسخه بازیابی‌شده روی دستگاه ناموفق بود.');

      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          const rev = await restoreSqlSnapshot(
            { ...payload, reminderPrefs: nextPrefs, customReminders: nextCustomReminders },
            preRestoreBackup
          );
          lastSqlRevisionRef.current = rev.revision;
        } catch {
          // ignore if offline
        }
      }

      if (
        db &&
        firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL
      ) {
        const firestoreDb = db;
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
          const batch = writeBatch(firestoreDb);
          chunk.forEach((item) => {
            batch.set(doc(firestoreDb, 'clinics', CLINIC_ID, item.col, item.id), {
              ...item.data,
              clinicId: CLINIC_ID,
              staffEmails,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit().catch(() => {});
        }
      }
    },
    [createBackup, reminderPrefs, staff, firebaseUser, getStaffEmails]
  );

  const restoreFromGoogleDriveFile = useCallback(
    async (fileId: string, _fileName: string) => {
      const token = getDriveAccessToken();
      if (!token) throw new Error('DRIVE_AUTH_REQUIRED');
      setDriveBusy(true);
      try {
        const rawJson = await downloadGoogleDriveBackup(token, fileId);
        const parsed = JSON.parse(rawJson) as ClinicSnapshotPayload;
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
        summaryText: 'حذف فایل بکاپ از حساب ابری گوگل درایو',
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
    const resolveCanonKey = (pid?: string, _pname?: string): string => canonicalPatientKey(pid);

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
      const canonKey = canonicalPatientKey(patientId);
      const matchedPatient = canonKey ? patientIndexes.byId.get(canonKey) : undefined;

      const patientTreatments = canonKey ? (patientBuckets.trtByKey.get(canonKey) ?? []) : [];
      const plannedTreatments = patientTreatments.filter((t) => t.status === 'planned');
      const activeTreatments = patientTreatments.filter((t) => t.status !== 'planned');

      const rawImplants = canonKey ? (patientBuckets.impByKey.get(canonKey) ?? []) : [];
      const patientImplants = rawImplants.filter(
        (im) =>
          !patientTreatments.some(
            (t) =>
              t.toothPalmer === im.toothPalmer &&
              (t.title.includes('ایمپلنت') || t.serviceId.includes('imp'))
          )
      );
      const plannedImplants = patientImplants.filter((im) => im.stage === 'planned');
      const activeImplants = patientImplants.filter((im) => im.stage !== 'planned');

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

      const plannedEstimateTotal =
        plannedTreatments.reduce((sum, t) => {
          const gross = Math.max(0, t.finalPrice);
          const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
          return sum + Math.max(0, gross - ins);
        }, 0) + plannedImplants.reduce((sum, im) => sum + getImplantTotalFee(im), 0);

      const insuranceShareTotal = activeTreatments.reduce((sum, t) => {
        const gross = Math.max(0, t.finalPrice);
        return sum + Math.min(gross, Math.max(0, t.insuranceShare || 0));
      }, 0);

      const insurancePendingTotal = activeTreatments
        .filter((t) => (t.insuranceShare || 0) > 0 && t.insuranceClaimStatus !== 'settled')
        .reduce((sum, t) => sum + Math.min(Math.max(0, t.finalPrice), Math.max(0, t.insuranceShare || 0)), 0);

      const totalCost =
        activeTreatments.reduce((sum, t) => {
          const gross = Math.max(0, t.finalPrice);
          const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
          return sum + Math.max(0, gross - ins);
        }, 0) + activeImplants.reduce((sum, im) => sum + getImplantTotalFee(im), 0);

      const paidFromTreatments =
        activeTreatments.reduce((sum, t) => sum + Math.max(0, t.paidAmount), 0) +
        activeImplants.reduce((sum, im) => sum + getImplantTotalPaid(im), 0);
      const patientFinancials = canonKey ? (patientBuckets.finByKey.get(canonKey) ?? []) : [];
      const linkedImplantFinIds = new Set(
        activeImplants.flatMap((im) =>
          (im.sessionPayments || []).map((sp) => sp.linkedFinancialId).filter(Boolean)
        )
      );
      const paidFromReceipts = patientFinancials
        .filter(
          (f) =>
            f.kind === 'payment' &&
            f.status === 'paid' &&
            f.subType !== 'credit_usage' &&
            f.subType !== 'shift_close' &&
            f.subType !== 'insurance_settlement' &&
            !linkedImplantFinIds.has(f.id)
        )
        .reduce((sum, f) => sum + Math.max(0, f.amount), 0);
      const paidFromClearedChecks = patientFinancials
        .filter((f) => f.kind === 'check' && f.status === 'paid' && !linkedImplantFinIds.has(f.id))
        .reduce((sum, f) => sum + Math.max(0, f.amount), 0);
      const refundedToPatient = patientFinancials
        .filter((f) => f.subType === 'refund' && f.status === 'paid')
        .reduce((sum, f) => sum + Math.max(0, f.amount), 0);
      const totalPaid = Math.max(
        0,
        paidFromTreatments + paidFromReceipts + paidFromClearedChecks - refundedToPatient
      );
      const creditBalance = Math.max(0, totalPaid - totalCost);

      const unpaidTreatments = activeTreatments.filter((t) => {
        const gross = Math.max(0, t.finalPrice);
        const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
        return Math.max(0, gross - ins - t.paidAmount) > 0;
      });
      const treatmentDebt = Math.max(0, totalCost - totalPaid);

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
        .reduce((sum, f) => sum + f.amount, 0);

      const activePaymentInstruments = pendingFinancials.filter(
        (f) => f.kind !== 'guarantee_check' || f.status === 'bounced'
      );
      const financialDebt = activePaymentInstruments.reduce((sum, f) => sum + f.amount, 0);
      const overdueFinancialDebt = activePaymentInstruments
        .filter((f) => f.status === 'bounced' || diffJalaliDays(today, f.dueDateKey) <= 0)
        .reduce((sum, f) => sum + f.amount, 0);

      // Avoid double-counting when a pending check/installment covers the remaining treatment balance
      const totalDebt = Math.max(treatmentDebt, financialDebt);

      return {
        patient: matchedPatient,
        totalCost,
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
        await enqueueActorOutbox({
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
          await enqueueActorOutbox({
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
      const record: CustomReminder = { ...input, id: input.id ?? genId('rem') };
      setCustomReminders((prev) =>
        isNew ? [record, ...prev] : prev.map((r) => (r.id === record.id ? record : r))
      );
      if (isNew && typeof totalCloudReminders === 'number') {
        setTotalCloudReminders((c) => (typeof c === 'number' ? c + 1 : c));
      }
      await writeDocCloud('reminders', record.id, record as unknown as Record<string, unknown>, isNew);
      return record;
    },
    [assertCanEditExisting, totalCloudReminders, writeDocCloud]
  );

  const deleteCustomReminder = useCallback(
    async (id: string) => {
      if (!assertCanDelete('حذف یادآور سفارشی')) return;
      const target = customReminders.find((r) => r.id === id);
      await requestTwoStepConfirmation({
        kind: 'delete',
        moduleLabel: 'یادآورهای مطب',
        actionTitle: `حذف یادآور (${target?.title || ''})`,
        summaryText: target?.dueDateKey ? `سررسید: ${formatJalaliDisplay(target.dueDateKey)}` : 'حذف یادآور',
        requiresDeletePassword: true,
        fields: [{ label: 'عنوان یادآور', afterValue: target?.title || '—' }],
      });
      setCustomReminders((prev) => prev.filter((r) => r.id !== id));
      if (typeof totalCloudReminders === 'number') {
        setTotalCloudReminders((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
      }
      await deleteDocCloud('reminders', id);
      await lockDeleteNow();
    },
    [customReminders, totalCloudReminders, assertCanDelete, requestTwoStepConfirmation, lockDeleteNow, deleteDocCloud]
  );

  const toggleCustomReminderDone = useCallback(
    async (id: string) => {
      if (!assertCanEditExisting('تغییر وضعیت یادآور')) return;
      const target = customReminders.find((r) => r.id === id);
      if (!target) return;
      const todayKey = getTodayJalaliKey();
      const updated: CustomReminder = {
        ...target,
        done: !target.done,
        completedAtKey: !target.done ? todayKey : undefined,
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
      await writeDocCloud('reminders', updated.id, updated as unknown as Record<string, unknown>, false);
      if (spawned) {
        await writeDocCloud('reminders', spawned.id, spawned as unknown as Record<string, unknown>, true);
      }
    },
    [customReminders, totalCloudReminders, assertCanEditExisting, writeDocCloud]
  );

  // Compute smart clinic notifications — 100% live-synced across Finance, Installments, Patients/Treatment Debt, Appointments, Lab, Implants & Implant Stage Transitions, and Inventory
  const notifications = useMemo<ClinicNotification[]>(() => {
    const today = getTodayJalaliKey();
    const list: ClinicNotification[] = [];

    const findPatientPhone = (patientId?: string, patientName?: string): string => {
      const found =
        (patientId ? patientIndexes.byId.get(patientId) : undefined) ||
        (patientName ? patientIndexes.byName.get(patientName.trim()) : undefined);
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
    });

    // 4. Lab Orders & Stages (یادآوری هوشمند مراحل لابراتوار رفت و برگشت)
    const labStageLabels: Record<LabOrder['stage'], string> = {
      impression: 'قالب‌گیری (آماده ارسال به لب)',
      sent: 'ارسال‌شده به لابراتوار',
      try_in: 'پرو و امتحان فریم (Try-in)',
      received: 'دریافت از لب (آماده تحویل به بیمار)',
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
        ? `تاخیر لابراتوار (${toPersianDigits(Math.abs(daysLeft))} روز): ${l.patientName}`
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
        subBadge: isOverdue ? 'تاخیر لب' : isReadyForPatient ? 'آماده تحویل' : undefined,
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
      lab: 'روکش لب',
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
      const supTxt = item.supplier ? ` · تامین‌کننده: ${item.supplier}` : '';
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
      if (f.kind !== 'expense' || f.subType === 'shift_close' || f.subType === 'refund') return;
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
      const pat =
        (a.patientId ? patientIndexes.byId.get(a.patientId) : undefined) ||
        patientIndexes.byName.get(a.patientName.trim());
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

  // Sync OS Home-Screen Widgets automatically (zero manual options)
  useEffect(() => {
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
  }, [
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

  // Automatic daily Google Drive backup when connected and enabled (also fires when back online)
  useEffect(() => {
    const tryAutoDriveBackup = () => {
      if (!reminderPrefs.autoBackupDaily || !driveConnected || !firebaseUser) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const todayKey = getTodayJalaliKey();
      if (autoDriveBackupDateRef.current === todayKey) return;
      autoDriveBackupDateRef.current = todayKey;
      void backupToGoogleDrive('پشتیبان خودکار روزانه').catch(() => {
        autoDriveBackupDateRef.current = '';
      });
    };

    autoDriveTriggerRef.current = tryAutoDriveBackup;
    if (!reminderPrefs.autoBackupDaily || !driveConnected || !firebaseUser) return;
    const timer = window.setTimeout(tryAutoDriveBackup, 2500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [reminderPrefs.autoBackupDaily, driveConnected, firebaseUser, backupToGoogleDrive]);

  const value: ClinicContextValue = {
    firebaseUser,
    authReady,
    localSnapshotStatus,
    authDeniedMessage,
    clearAuthDenied: () => setAuthDeniedMessage(null),
    cloudSynced,
    hasPendingCloudWrites: hasPendingCloudWrites || pendingOutboxCount > 0,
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
    signInGoogle: async () => {
      setAuthDeniedMessage(null);
      await signInWithGoogleClinic();
      setDriveConnected(Boolean(getDriveAccessToken()));
      if (getDriveAccessToken()) {
        void refreshDriveBackups().catch(() => {});
      }
    },
    signInStaffPassword: async (identifier: string, password: string) => {
      setAuthDeniedMessage(null);
      const res = await signInWithStaffCredentials(identifier, password);
      if (!res.ok) {
        return { ok: false, error: res.error || 'ورود ناموفق بود.' };
      }
      return { ok: true };
    },
    setStaffMemberPassword: async (staffId: string, newPassword: string) => {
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
    },
    signOut: async () => {
      // Do not wait for a network request before dropping local identity.
      const lock = lockDeleteNow();
      await signOutClinic();
      await lock;
    },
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
    settleStandaloneInstallment,
    reviewPendingStandaloneSettlement,
    previewFinancialReview,
    confirmFinancialReview,
    previewFinancialCancellation,
    confirmFinancialCancellation,
    upsertInventory,
    deleteInventory,
    updateInventoryOps,
    updateExtendedOps,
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
  };

  return (
    <ClinicContext.Provider value={value}>
      {children}
      <TwoStepConfirmModal
        pending={pendingPreview}
        committedNotice={committedNotice}
        onDismissNotice={() => setCommittedNotice(null)}
        securityAlertMessage={securityAlertMessage}
        onDismissSecurityAlert={clearSecurityAlert}
      />
    </ClinicContext.Provider>
  );
};

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within ClinicProvider');
  return ctx;
}
