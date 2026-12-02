import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
  signInWithGoogleClinic,
  signOutClinic,
  testConnection,
} from '../firebase';
import { buildDefaultClinicSnapshot, DEFAULT_STAFF } from '../data/defaultClinicData';
import {
  Appointment,
  ClinicBackup,
  ClinicMessage,
  ClinicNotification,
  ClinicSnapshotPayload,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabCatalogItem,
  LabOrder,
  Patient,
  ReminderPrefs,
  ServiceCatalogItem,
  StaffMember,
  Treatment,
} from '../types/clinic';
import {
  idbReadBackups,
  idbReadSnapshot,
  idbWriteBackups,
  idbWriteSnapshot,
} from '../utils/clinicIndexedDb';
import { dispatchGlobalReminders } from '../utils/globalReminders';
import { diffJalaliDays, getTodayJalaliKey } from '../utils/jalali';

const LEGACY_STORAGE_KEY = 'minadental_clinic_state_v1';
const LEGACY_BACKUP_KEY = 'minadental_backups_v1';
const LIVE_WINDOW_LIMIT = 300;
const FIRESTORE_BACKUP_CHAR_LIMIT = 680000;

interface ClinicContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  cloudSynced: boolean;
  hasPendingCloudWrites: boolean;
  activeStaff: StaffMember;
  setLocalStaffId: (staffId: string) => void;
  canEditLockedPrices: boolean;
  canManageStaffAndBackup: boolean;
  clinicName: string;
  services: ServiceCatalogItem[];
  labs: LabCatalogItem[];
  reminderPrefs: ReminderPrefs;
  staff: StaffMember[];
  patients: Patient[];
  totalCloudPatients: number | null;
  totalOpenFinancials: number | null;
  loadingMorePatients: boolean;
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  messages: ClinicMessage[];
  backups: ClinicBackup[];
  notifications: ClinicNotification[];
  signInGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  loadMorePatientsCloud: () => Promise<void>;
  searchPatientsCloud: (term: string) => Promise<Patient[]>;
  upsertPatient: (p: Omit<Patient, 'id' | 'createdByUid'> & { id?: string }) => Promise<Patient>;
  deletePatient: (id: string) => Promise<void>;
  upsertAppointment: (a: Omit<Appointment, 'id'> & { id?: string }) => Promise<Appointment>;
  deleteAppointment: (id: string) => Promise<void>;
  upsertTreatment: (t: Omit<Treatment, 'id'> & { id?: string }) => Promise<Treatment>;
  deleteTreatment: (id: string) => Promise<void>;
  upsertLabOrder: (o: Omit<LabOrder, 'id'> & { id?: string }) => Promise<LabOrder>;
  deleteLabOrder: (id: string) => Promise<void>;
  upsertImplant: (i: Omit<ImplantCase, 'id'> & { id?: string }) => Promise<ImplantCase>;
  deleteImplant: (id: string) => Promise<void>;
  upsertFinancial: (f: Omit<FinancialItem, 'id'> & { id?: string }) => Promise<FinancialItem>;
  deleteFinancial: (id: string) => Promise<void>;
  upsertInventory: (i: Omit<InventoryItem, 'id'> & { id?: string }) => Promise<InventoryItem>;
  deleteInventory: (id: string) => Promise<void>;
  upsertMessage: (m: Omit<ClinicMessage, 'id'> & { id?: string }) => Promise<ClinicMessage>;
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
  return {
    id,
    fileNumber: String(d.fileNumber ?? ''),
    fullName: String(d.fullName ?? ''),
    phone: String(d.phone ?? ''),
    nationalId: String(d.nationalId ?? ''),
    birthYear: String(d.birthYear ?? ''),
    medicalAlerts: String(d.medicalAlerts ?? ''),
    notes: String(d.notes ?? ''),
    createdByUid: String(d.createdByUid ?? ''),
  };
}

export const ClinicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadLegacyLocalSnapshot(), []);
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
  const [backups, setBackups] = useState<ClinicBackup[]>(() => loadLegacyLocalBackups());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [hasPendingCloudWrites, setHasPendingCloudWrites] = useState(false);
  const [localStaffId, setLocalStaffId] = useState<string>('st-admin');
  const [totalCloudPatients, setTotalCloudPatients] = useState<number | null>(null);
  const [totalOpenFinancials, setTotalOpenFinancials] = useState<number | null>(null);
  const [loadingMorePatients, setLoadingMorePatients] = useState(false);
  const lastPatientDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const idbHydratedRef = useRef(false);
  const cloudSyncedRef = useRef(false);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    cloudSyncedRef.current = cloudSynced;
  }, [cloudSynced]);

  // Hydrate from high-capacity async IndexedDB once on mount + listen for instant cross-tab local sync
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [idbSnap, idbBkps] = await Promise.all([idbReadSnapshot(), idbReadBackups()]);
      if (!mounted) return;
      if (idbSnap && !cloudSyncedRef.current) {
        setClinicName(idbSnap.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال');
        if (idbSnap.services?.length) setServices(idbSnap.services);
        if (idbSnap.labs?.length) setLabs(idbSnap.labs);
        if (idbSnap.reminderPrefs) setReminderPrefs(idbSnap.reminderPrefs);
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
        if (ev.data?.type === 'idb_updated' && !cloudSyncedRef.current) {
          void idbReadSnapshot().then((snap) => {
            if (!mounted || !snap || cloudSyncedRef.current) return;
            setPatients(snap.patients || []);
            setAppointments(snap.appointments || []);
            setTreatments(snap.treatments || []);
            setLabOrders(snap.labOrders || []);
            setImplants(snap.implants || []);
            setFinancials(snap.financials || []);
            setInventory(snap.inventory || []);
            setMessages(snap.messages || []);
          });
        }
      };
    }

    return () => {
      mounted = false;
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

  // Debounced async IndexedDB persistence (never blocks main thread, no 5MB localStorage limit)
  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const payload: ClinicSnapshotPayload = {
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
    };
    const timer = window.setTimeout(() => {
      void idbWriteSnapshot(payload).then(() => {
        syncChannelRef.current?.postMessage({ type: 'idb_updated' });
      });
      // Clean up legacy localStorage once IndexedDB takes over so 5MB quota is never hit
      try {
        if (patients.length <= 200) {
          localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(payload));
        } else {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      } catch {
        // ignore quota errors gracefully
      }
    }, 400);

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
  ]);

  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void idbWriteBackups(backups.slice(0, 25));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [backups]);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudSynced(false);
        setTotalCloudPatients(null);
        setTotalOpenFinancials(null);
        setHasPendingCloudWrites(false);
      }
    });

    const unsubSync = onSnapshotsInSync(db, () => {
      setHasPendingCloudWrites(false);
    });

    const onReconnect = () => {
      void testConnection();
      void waitForPendingWrites(db)
        .then(() => setHasPendingCloudWrites(false))
        .catch(() => {});
    };
    window.addEventListener('online', onReconnect);

    return () => {
      unsub();
      unsubSync();
      window.removeEventListener('online', onReconnect);
    };
  }, []);

  // Seed clinic into Firestore on first admin sign-in if empty
  const seedCloudIfEmpty = useCallback(async (user: User) => {
    const clinicRef = doc(db, 'clinics', CLINIC_ID);
    try {
      const snap = await getDoc(clinicRef);
      if (snap.exists()) return;
      if (user.email?.toLowerCase() !== OWNER_EMAIL) return;

      const snapshot = (await idbReadSnapshot()) ?? loadLegacyLocalSnapshot();
      const staffEmails = Array.from(
        new Set([
          OWNER_EMAIL,
          ...snapshot.staff.filter((s) => s.active).map((s) => s.email.toLowerCase()),
        ])
      ).slice(0, 20);

      const batch = writeBatch(db);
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
        batch.set(doc(db, 'clinics', CLINIC_ID, 'staff', s.id), {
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
        batch.set(doc(db, 'staffLookup', s.email.toLowerCase()), {
          clinicId: CLINIC_ID,
          email: s.email.toLowerCase(),
          role: s.role,
          active: s.active,
          updatedAt: serverTimestamp(),
        });
      });

      snapshot.patients.forEach((p) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'patients', p.id), {
          ...p,
          clinicId: CLINIC_ID,
          staffEmails,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.appointments.forEach((a) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'appointments', a.id), {
          ...a,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.treatments.forEach((t) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'treatments', t.id), {
          ...t,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.labOrders.forEach((l) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'labOrders', l.id), {
          ...l,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.implants.forEach((im) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'implants', im.id), {
          ...im,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.financials.forEach((f) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'financials', f.id), {
          ...f,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.inventory.forEach((inv) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'inventory', inv.id), {
          ...inv,
          clinicId: CLINIC_ID,
          staffEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      snapshot.messages.forEach((msg) => {
        batch.set(doc(db, 'clinics', CLINIC_ID, 'messages', msg.id), {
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

  // Attach windowed real-time Firestore listeners (bounded for mobile RAM & 60fps UI)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) {
      return;
    }

    const userEmail = firebaseUser.email.toLowerCase();
    let active = true;
    const unsubs: (() => void)[] = [];

    const setupListeners = async () => {
      await seedCloudIfEmpty(firebaseUser);
      if (!active) return;

      const clinicRef = doc(db, 'clinics', CLINIC_ID);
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
        void getCountFromServer(collection(db, 'clinics', CLINIC_ID, 'patients'))
          .then((agg) => {
            if (active) setTotalCloudPatients(agg.data().count);
          })
          .catch(() => {});

        void getCountFromServer(
          query(collection(db, 'clinics', CLINIC_ID, 'financials'), where('status', '==', 'pending'))
        )
          .then((agg) => {
            if (active) setTotalOpenFinancials(agg.data().count);
          })
          .catch(() => {});
      }

      const buildBoundedQuery = (colName: string, docLimit = LIVE_WINDOW_LIMIT) => {
        const colRef = collection(db, 'clinics', CLINIC_ID, colName);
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
        dateKey: String(d.dateKey ?? getTodayJalaliKey()),
        time: String(d.time ?? '10:00'),
        durationMin: Number(d.durationMin ?? 30),
        reason: String(d.reason ?? ''),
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
        shade: String(d.shade ?? ''),
        sendDateKey: String(d.sendDateKey ?? ''),
        dueDateKey: String(d.dueDateKey ?? ''),
        receivedDateKey: String(d.receivedDateKey ?? ''),
        cost: Number(d.cost ?? 0),
        stage: (d.stage as LabOrder['stage']) ?? 'sent',
        reminderDaysBefore: Number(d.reminderDaysBefore ?? 1),
        notes: String(d.notes ?? ''),
      }));

      bindCol<ImplantCase>('implants', setImplants, (id, d) => ({
        id,
        patientId: String(d.patientId ?? ''),
        patientName: String(d.patientName ?? ''),
        toothPalmer: String(d.toothPalmer ?? ''),
        doctorName: String(d.doctorName ?? ''),
        brand: String(d.brand ?? ''),
        surgeryDateKey: String(d.surgeryDateKey ?? ''),
        healingDateKey: String(d.healingDateKey ?? ''),
        impressionDateKey: String(d.impressionDateKey ?? ''),
        labOrderDateKey: String(d.labOrderDateKey ?? ''),
        deliveryDateKey: String(d.deliveryDateKey ?? ''),
        stage: (d.stage as ImplantCase['stage']) ?? 'surgery',
        reminderDaysBefore: Number(d.reminderDaysBefore ?? 2),
        notes: String(d.notes ?? ''),
      }));

      const mapFinancialDoc = (id: string, d: Record<string, unknown>): FinancialItem => ({
        id,
        patientId: String(d.patientId ?? ''),
        patientName: String(d.patientName ?? ''),
        doctorName: String(d.doctorName ?? ''),
        toothPalmer: String(d.toothPalmer ?? ''),
        kind: (d.kind as FinancialItem['kind']) ?? 'installment',
        title: String(d.title ?? ''),
        amount: Number(d.amount ?? 0),
        dueDateKey: String(d.dueDateKey ?? ''),
        status: (d.status as FinancialItem['status']) ?? 'pending',
        bankName: String(d.bankName ?? ''),
        checkNumber: String(d.checkNumber ?? ''),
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
        onSnapshot(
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
          onSnapshot(
            query(
              collection(db, 'clinics', CLINIC_ID, 'financials'),
              where('status', '==', 'pending'),
              limit(1000)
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

      bindCol<InventoryItem>('inventory', setInventory, (id, d) => ({
        id,
        name: String(d.name ?? ''),
        category: String(d.category ?? ''),
        quantity: Number(d.quantity ?? 0),
        minQuantity: Number(d.minQuantity ?? 0),
        unit: String(d.unit ?? ''),
        expiryKey: String(d.expiryKey ?? ''),
        supplier: String(d.supplier ?? ''),
      }));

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
          collection(db, 'clinics', CLINIC_ID, 'backups'),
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
  }, [authReady, firebaseUser, seedCloudIfEmpty]);

  // Cursor-based cloud paging for huge datasets
  const loadMorePatientsCloud = useCallback(async () => {
    if (
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      firebaseUser.email?.toLowerCase() !== OWNER_EMAIL ||
      !lastPatientDocRef.current ||
      loadingMorePatients
    ) {
      return;
    }
    setLoadingMorePatients(true);
    try {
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
        setPatients((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const additions = fetched.filter((x) => !seen.has(x.id));
          return [...prev, ...additions];
        });
      }
    } catch (err) {
      console.warn('Load more patients notice:', err);
    } finally {
      setLoadingMorePatients(false);
    }
  }, [firebaseUser, loadingMorePatients]);

  // Server-indexed search across millions of records in Firestore
  const searchPatientsCloud = useCallback(
    async (term: string): Promise<Patient[]> => {
      const q = term.trim();
      if (!q || !firebaseUser || !firebaseUser.emailVerified) return [];
      if (firebaseUser.email?.toLowerCase() !== OWNER_EMAIL) return [];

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
          setPatients((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const additions = results.filter((x) => !seen.has(x.id));
            return additions.length > 0 ? [...additions, ...prev] : prev;
          });
        }
        return results;
      } catch {
        return [];
      }
    },
    [firebaseUser]
  );

  const activeStaff: StaffMember = useMemo(() => {
    if (firebaseUser?.email) {
      const email = firebaseUser.email.toLowerCase();
      const matched = staff.find((s) => s.email.toLowerCase() === email);
      if (matched) return matched;
      if (email === OWNER_EMAIL) return DEFAULT_STAFF[0];
    }
    return staff.find((s) => s.id === localStaffId) ?? staff[0] ?? DEFAULT_STAFF[0];
  }, [firebaseUser, staff, localStaffId]);

  const canEditLockedPrices =
    activeStaff.role === 'admin' ||
    activeStaff.role === 'doctor' ||
    activeStaff.permissions.includes('edit_locked_prices');

  const canManageStaffAndBackup =
    activeStaff.role === 'admin' || activeStaff.permissions.includes('settings_manage');

  const writeDocCloud = useCallback(
    async (colName: string, id: string, data: Record<string, unknown>, isNew: boolean) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      const path = `clinics/${CLINIC_ID}/${colName}/${id}`;
      setHasPendingCloudWrites(true);
      const ref = doc(db, 'clinics', CLINIC_ID, colName, id);
      const opPromise = isNew
        ? setDoc(ref, {
            ...data,
            clinicId: CLINIC_ID,
            staffEmails: getStaffEmails(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        : updateDoc(ref, {
            ...data,
            staffEmails: getStaffEmails(),
            updatedAt: serverTimestamp(),
          });

      // Attach non-blocking handler so offline writes resolve in 0ms in Firestore IndexedDB queue
      // and flush automatically to server as soon as internet returns.
      const guarded = opPromise.catch((err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      });

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }

      await Promise.race([
        guarded,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
      ]);
    },
    [firebaseUser, getStaffEmails]
  );

  const deleteDocCloud = useCallback(
    async (colName: string, id: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      const path = `clinics/${CLINIC_ID}/${colName}/${id}`;
      setHasPendingCloudWrites(true);
      const guarded = deleteDoc(doc(db, 'clinics', CLINIC_ID, colName, id)).catch((err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.DELETE, path);
      });

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }

      await Promise.race([
        guarded,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
      ]);
    },
    [firebaseUser]
  );

  const upsertPatient = useCallback(
    async (input: Omit<Patient, 'id' | 'createdByUid'> & { id?: string }) => {
      const isNew = !input.id;
      const existing = patients.find((p) => p.id === input.id);
      const record: Patient = {
        ...input,
        id: input.id ?? genId('pat'),
        createdByUid: existing?.createdByUid ?? firebaseUser?.uid ?? 'local',
      };
      setPatients((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      if (isNew && typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (typeof c === 'number' ? c + 1 : c));
      }
      await writeDocCloud('patients', record.id, record as unknown as Record<string, unknown>, isNew);
      return record;
    },
    [patients, firebaseUser, writeDocCloud, totalCloudPatients]
  );

  const deletePatient = useCallback(
    async (id: string) => {
      setPatients((prev) => prev.filter((x) => x.id !== id));
      if (typeof totalCloudPatients === 'number') {
        setTotalCloudPatients((c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
      }
      await deleteDocCloud('patients', id);
    },
    [deleteDocCloud, totalCloudPatients]
  );

  const upsertAppointment = useCallback(
    async (input: Omit<Appointment, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: Appointment = { ...input, id: input.id ?? genId('apt') };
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
    [writeDocCloud]
  );

  const deleteAppointment = useCallback(
    async (id: string) => {
      setAppointments((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('appointments', id);
    },
    [deleteDocCloud]
  );

  const upsertTreatment = useCallback(
    async (input: Omit<Treatment, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const prevItem = treatments.find((t) => t.id === input.id);
      if (!isNew && prevItem?.priceLocked && !canEditLockedPrices) {
        const safeRecord: Treatment = {
          ...prevItem,
          paidAmount: input.paidAmount,
          notes: input.notes,
        };
        setTreatments((prev) => prev.map((x) => (x.id === safeRecord.id ? safeRecord : x)));
        await writeDocCloud(
          'treatments',
          safeRecord.id,
          { paidAmount: safeRecord.paidAmount, notes: safeRecord.notes },
          false
        );
        return safeRecord;
      }
      const record: Treatment = { ...input, id: input.id ?? genId('trt') };
      setTreatments((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      await writeDocCloud(
        'treatments',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [treatments, canEditLockedPrices, writeDocCloud]
  );

  const deleteTreatment = useCallback(
    async (id: string) => {
      setTreatments((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('treatments', id);
    },
    [deleteDocCloud]
  );

  const upsertLabOrder = useCallback(
    async (input: Omit<LabOrder, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: LabOrder = { ...input, id: input.id ?? genId('lab') };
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
    [writeDocCloud]
  );

  const deleteLabOrder = useCallback(
    async (id: string) => {
      setLabOrders((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('labOrders', id);
    },
    [deleteDocCloud]
  );

  const upsertImplant = useCallback(
    async (input: Omit<ImplantCase, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: ImplantCase = { ...input, id: input.id ?? genId('imp') };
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
    [writeDocCloud]
  );

  const deleteImplant = useCallback(
    async (id: string) => {
      setImplants((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('implants', id);
    },
    [deleteDocCloud]
  );

  const upsertFinancial = useCallback(
    async (input: Omit<FinancialItem, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: FinancialItem = { ...input, id: input.id ?? genId('fin') };
      setFinancials((prev) =>
        isNew ? [record, ...prev] : prev.map((x) => (x.id === record.id ? record : x))
      );
      await writeDocCloud(
        'financials',
        record.id,
        record as unknown as Record<string, unknown>,
        isNew
      );
      return record;
    },
    [writeDocCloud]
  );

  const deleteFinancial = useCallback(
    async (id: string) => {
      setFinancials((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('financials', id);
    },
    [deleteDocCloud]
  );

  const upsertInventory = useCallback(
    async (input: Omit<InventoryItem, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: InventoryItem = { ...input, id: input.id ?? genId('inv') };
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
    [writeDocCloud]
  );

  const deleteInventory = useCallback(
    async (id: string) => {
      setInventory((prev) => prev.filter((x) => x.id !== id));
      await deleteDocCloud('inventory', id);
    },
    [deleteDocCloud]
  );

  const upsertMessage = useCallback(
    async (input: Omit<ClinicMessage, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: ClinicMessage = { ...input, id: input.id ?? genId('msg') };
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
    [writeDocCloud]
  );

  const upsertStaff = useCallback(
    async (input: Omit<StaffMember, 'id'> & { id?: string }) => {
      const isNew = !input.id;
      const record: StaffMember = {
        ...input,
        email: input.email.trim().toLowerCase(),
        id: input.id ?? genId('st'),
      };
      const nextStaff = isNew
        ? [...staff, record]
        : staff.map((x) => (x.id === record.id ? record : x));
      setStaff(nextStaff);
      if (
        firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL
      ) {
        await writeDocCloud('staff', record.id, record as unknown as Record<string, unknown>, isNew);
        await setDoc(doc(db, 'staffLookup', record.email), {
          clinicId: CLINIC_ID,
          email: record.email,
          role: record.role,
          active: record.active,
          updatedAt: serverTimestamp(),
        });
      }
      return record;
    },
    [staff, firebaseUser, writeDocCloud]
  );

  const deleteStaff = useCallback(
    async (id: string) => {
      const target = staff.find((s) => s.id === id);
      setStaff((prev) => prev.filter((x) => x.id !== id));
      if (target && firebaseUser?.email?.toLowerCase() === OWNER_EMAIL) {
        await deleteDocCloud('staff', id);
        await deleteDoc(doc(db, 'staffLookup', target.email.toLowerCase()));
      }
    },
    [staff, firebaseUser, deleteDocCloud]
  );

  const updateClinicCatalogs = useCallback(
    async (patch: {
      clinicName?: string;
      services?: ServiceCatalogItem[];
      labs?: LabCatalogItem[];
      reminderPrefs?: ReminderPrefs;
    }) => {
      const nextName = patch.clinicName ?? clinicName;
      const nextServices = patch.services ?? services;
      const nextLabs = patch.labs ?? labs;
      const nextPrefs = patch.reminderPrefs ?? reminderPrefs;

      if (patch.clinicName !== undefined) setClinicName(nextName);
      if (patch.services !== undefined) setServices(nextServices);
      if (patch.labs !== undefined) setLabs(nextLabs);
      if (patch.reminderPrefs !== undefined) setReminderPrefs(nextPrefs);

      if (
        firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL
      ) {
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
          handleFirestoreError(err, OperationType.UPDATE, `clinics/${CLINIC_ID}`);
        }
      }
    },
    [clinicName, services, labs, reminderPrefs, firebaseUser, getStaffEmails]
  );

  const exportClinicJson = useCallback(() => {
    const payload: ClinicSnapshotPayload = {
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
          const cloudPayloadJson =
            payloadJson.length <= FIRESTORE_BACKUP_CHAR_LIMIT
              ? payloadJson
              : JSON.stringify({
                  mode: 'indexeddb_and_file_offload',
                  notice: 'Backup exceeds 700KB Firestore document limit; full file stored in local IndexedDB / exported JSON.',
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
          handleFirestoreError(err, OperationType.CREATE, `clinics/${CLINIC_ID}/backups/${backup.id}`);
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

  // Restore locally + chunked Firestore batch sync (350 ops per batch)
  const restoreFromBackupPayload = useCallback(
    async (payload: ClinicSnapshotPayload) => {
      if ((payload as unknown as { mode?: string }).mode === 'indexeddb_and_file_offload') {
        return;
      }
      const nextClinicName = payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال';
      const nextServices = payload.services || [];
      const nextLabs = payload.labs || [];
      const nextPrefs = payload.reminderPrefs || reminderPrefs;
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
      setStaff(nextStaff);
      setPatients(nextPatients);
      setAppointments(nextAppointments);
      setTreatments(nextTreatments);
      setLabOrders(nextLabOrders);
      setImplants(nextImplants);
      setFinancials(nextFinancials);
      setInventory(nextInventory);
      setMessages(nextMessages);

      await idbWriteSnapshot({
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
      });

      if (
        firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === OWNER_EMAIL
      ) {
        const staffEmails = getStaffEmails(nextStaff);
        const queue: { col: string; id: string; data: Record<string, unknown> }[] = [
          ...nextPatients.map((p) => ({
            col: 'patients',
            id: p.id,
            data: { ...p, createdByUid: p.createdByUid || firebaseUser.uid },
          })),
          ...nextAppointments.map((a) => ({ col: 'appointments', id: a.id, data: { ...a } })),
          ...nextTreatments.map((t) => ({ col: 'treatments', id: t.id, data: { ...t } })),
          ...nextLabOrders.map((l) => ({ col: 'labOrders', id: l.id, data: { ...l } })),
          ...nextImplants.map((im) => ({ col: 'implants', id: im.id, data: { ...im } })),
          ...nextFinancials.map((f) => ({ col: 'financials', id: f.id, data: { ...f } })),
          ...nextInventory.map((inv) => ({ col: 'inventory', id: inv.id, data: { ...inv } })),
          ...nextMessages.map((msg) => ({ col: 'messages', id: msg.id, data: { ...msg } })),
        ];

        for (let i = 0; i < queue.length; i += 350) {
          const chunk = queue.slice(i, i + 350);
          const batch = writeBatch(db);
          chunk.forEach((item) => {
            batch.set(doc(db, 'clinics', CLINIC_ID, item.col, item.id), {
              ...item.data,
              clinicId: CLINIC_ID,
              staffEmails,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
      }
    },
    [reminderPrefs, staff, firebaseUser, getStaffEmails]
  );

  // Compute smart clinic notifications
  const notifications = useMemo<ClinicNotification[]>(() => {
    const today = getTodayJalaliKey();
    const list: ClinicNotification[] = [];

    financials.forEach((f) => {
      if (f.status !== 'pending') return;
      const daysLeft = diffJalaliDays(today, f.dueDateKey);
      const lead =
        f.reminderDaysBefore ||
        (f.kind === 'installment' ? reminderPrefs.installmentDaysBefore : reminderPrefs.checkDaysBefore);
      if (daysLeft <= lead) {
        const label = f.kind === 'guarantee_check' ? 'چک ضمانت' : f.kind === 'check' ? 'چک' : 'قسط';
        list.push({
          id: `not-fin-${f.id}`,
          category: f.kind === 'installment' ? 'installment' : 'check',
          title: `${label} ${f.patientName}`,
          subtitle: `${f.title} (${f.amount.toLocaleString('en-US')} تومان)`,
          dueDateKey: f.dueDateKey,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : 'soon',
          targetModule: 'finance',
        });
      }
    });

    appointments.forEach((a) => {
      if (a.status === 'cancelled' || a.status === 'completed') return;
      const daysLeft = diffJalaliDays(today, a.dateKey);
      const lead = a.reminderDaysBefore ?? reminderPrefs.appointmentDaysBefore;
      if (daysLeft >= 0 && daysLeft <= lead) {
        list.push({
          id: `not-apt-${a.id}`,
          category: 'appointment',
          title: `نوبت ${a.patientName}`,
          subtitle: `ساعت ${a.time} — ${a.reason}`,
          dueDateKey: a.dateKey,
          daysLeft,
          urgency: daysLeft === 0 ? 'urgent' : 'soon',
          targetModule: 'appointments',
        });
      }
    });

    labOrders.forEach((l) => {
      if (l.stage === 'delivered' || l.stage === 'received') return;
      const daysLeft = diffJalaliDays(today, l.dueDateKey);
      const lead = l.reminderDaysBefore ?? reminderPrefs.labDaysBefore;
      if (daysLeft <= lead) {
        list.push({
          id: `not-lab-${l.id}`,
          category: 'lab',
          title: `تحویل لابراتوار ${l.patientName}`,
          subtitle: `${l.workType} · ${l.labName}`,
          dueDateKey: l.dueDateKey,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : 'soon',
          targetModule: 'lab',
        });
      }
    });

    implants.forEach((im) => {
      if (im.stage === 'delivered') return;
      const targetDate =
        im.stage === 'surgery'
          ? im.healingDateKey
          : im.stage === 'healing'
          ? im.impressionDateKey
          : im.stage === 'impression'
          ? im.labOrderDateKey
          : im.deliveryDateKey;
      if (!targetDate) return;
      const daysLeft = diffJalaliDays(today, targetDate);
      const lead = im.reminderDaysBefore ?? reminderPrefs.implantDaysBefore;
      if (daysLeft <= lead) {
        list.push({
          id: `not-imp-${im.id}`,
          category: 'implant',
          title: `مرحله ایمپلنت ${im.patientName}`,
          subtitle: `دندان ${im.toothPalmer} · برند ${im.brand}`,
          dueDateKey: targetDate,
          daysLeft,
          urgency: daysLeft <= 0 ? 'urgent' : 'soon',
          targetModule: 'implant',
        });
      }
    });

    inventory.forEach((item) => {
      if (item.quantity <= item.minQuantity) {
        list.push({
          id: `not-inv-${item.id}`,
          category: 'inventory',
          title: `کمبود انبار: ${item.name}`,
          subtitle: `موجودی فعلی ${item.quantity} ${item.unit} (حداقل ${item.minQuantity})`,
          dueDateKey: today,
          daysLeft: 0,
          urgency: 'urgent',
          targetModule: 'inventory',
        });
      }
    });

    return list.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [financials, appointments, labOrders, implants, inventory, reminderPrefs]);

  // Dispatch OS-level global reminders automatically for due/urgent items
  useEffect(() => {
    if (notifications.length === 0) return;
    const timer = window.setTimeout(() => {
      void dispatchGlobalReminders(notifications);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [notifications]);

  const value: ClinicContextValue = {
    firebaseUser,
    authReady,
    cloudSynced,
    hasPendingCloudWrites,
    activeStaff,
    setLocalStaffId,
    canEditLockedPrices,
    canManageStaffAndBackup,
    clinicName,
    services,
    labs,
    reminderPrefs,
    staff,
    patients,
    totalCloudPatients,
    totalOpenFinancials,
    loadingMorePatients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    messages,
    backups,
    notifications,
    signInGoogle: async () => {
      await signInWithGoogleClinic();
    },
    signOut: async () => {
      await signOutClinic();
    },
    loadMorePatientsCloud,
    searchPatientsCloud,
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
    upsertMessage,
    upsertStaff,
    deleteStaff,
    updateClinicCatalogs,
    createBackup,
    restoreFromBackupPayload,
    exportClinicJson,
  };

  return <ClinicContext.Provider value={value}>{children}</ClinicContext.Provider>;
};

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within ClinicProvider');
  return ctx;
}
