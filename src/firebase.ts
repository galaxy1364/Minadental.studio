import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const CLINIC_ID = 'minadental_main';
export const OWNER_EMAIL = 'mehdi.amiri19851364@gmail.com';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

const app = initializeApp(firebaseConfig);

const configuredFirestoreDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const HAS_FIRESTORE_DB = Boolean(configuredFirestoreDbId);

function createDb(): Firestore | null {
  if (!configuredFirestoreDbId) {
    // Cloud SQL + Firebase Auth mode: do not connect to an unprovisioned (default) Firestore database
    return null;
  }
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          cacheSizeBytes: 100 * 1024 * 1024,
          tabManager: persistentMultipleTabManager(),
        }),
      },
      configuredFirestoreDbId
    );
  } catch {
    return getFirestore(app, configuredFirestoreDbId);
  }
}

export const db: Firestore | null = createDb();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => googleProvider.addScope(scope));
googleProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

// In-memory cache ONLY for Google Drive OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

onAuthStateChanged(auth, (user: User | null) => {
  if (!user) {
    cachedDriveAccessToken = null;
  }
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore mirror notice:', JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (!db) return true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline notice.');
      return false;
    }
    return true;
  }
}

export interface StaffPasswordSessionUser {
  uid: string;
  email: string;
  displayName: string;
  staffId: string;
  role: string;
  expiresAtIso: string;
}

// Keep custom staff session Bearer tokens strictly in JS memory (never localStorage/sessionStorage)
let inMemoryStaffToken: string | null = null;
let inMemoryStaffUser: StaffPasswordSessionUser | null = null;
let staffLogoutWarning = '';
export function getStaffLogoutWarning(): string { return staffLogoutWarning; }
async function revokeStaffBearer(token: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),8000);
  try {
    const res = await fetch('/api/auth/staff-logout',{method:'POST',headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:controller.signal});
    if (!res.ok && res.status !== 401) throw new Error('LOGOUT_NOT_CONFIRMED');
    staffLogoutWarning = '';
  } catch {
    staffLogoutWarning = 'خروج از دستگاه انجام شد، اما ابطال نشست در سرور تأیید نشد. در صورت احتمال سرقت توکن، مدیر باید رمز پرسنلی را تغییر دهد.';
  } finally { clearTimeout(timeout); notifyStaffSessionListeners(); }
}
const staffSessionListeners = new Set<(u: StaffPasswordSessionUser | null) => void>();

function notifyStaffSessionListeners() {
  staffSessionListeners.forEach((cb) => cb(inMemoryStaffUser));
}

export function subscribeStaffPasswordSession(
  cb: (u: StaffPasswordSessionUser | null) => void
): () => void {
  staffSessionListeners.add(cb);
  cb(inMemoryStaffUser);
  return () => {
    staffSessionListeners.delete(cb);
  };
}

export function getStaffPasswordSessionUser(): StaffPasswordSessionUser | null {
  return inMemoryStaffUser;
}

export async function signInWithStaffCredentials(
  identifier: string,
  password: string
): Promise<{ ok: boolean; user?: StaffPasswordSessionUser; error?: string }> {
  try {
    const res = await fetch('/api/auth/staff-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier.trim(), password }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      expiresAtIso?: string;
      staff?: { id: string; name: string; email: string; role: string };
      error?: string;
    };
    if (!res.ok || !data.ok || !data.token || !data.staff) {
      return {
        ok: false,
        error: data.error || 'ایمیل/موبایل یا رمز عبور پرسنلی نامعتبر است.',
      };
    }
    // Keep UI identity and API bearer identity mutually exclusive.
    if (auth.currentUser) await fbSignOut(auth);
    cachedDriveAccessToken = null;
    const previousToken = inMemoryStaffToken;
    inMemoryStaffToken = data.token;
    inMemoryStaffUser = {
      uid: `staff:${data.staff.id}`,
      email: data.staff.email,
      displayName: data.staff.name,
      staffId: data.staff.id,
      role: data.staff.role,
      expiresAtIso: data.expiresAtIso || '',
    };
    notifyStaffSessionListeners();
    if (previousToken && previousToken !== data.token) void revokeStaffBearer(previousToken);
    return { ok: true, user: inMemoryStaffUser };
  } catch {
    return { ok: false, error: 'خطا در ارتباط با سرور احرازهویت مطب.' };
  }
}

export async function signInWithGoogleClinic() {
  const previousToken = inMemoryStaffToken;
  inMemoryStaffToken = null;
  inMemoryStaffUser = null;
  notifyStaffSessionListeners();
  if (previousToken) void revokeStaffBearer(previousToken);
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedDriveAccessToken = credential.accessToken;
  }
  return result;
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getCurrentClinicActorUid(): string | null {
  const user = auth.currentUser;
  if (user) return user.emailVerified && user.email ? user.uid : null;
  if (inMemoryStaffToken && inMemoryStaffUser && Date.parse(inMemoryStaffUser.expiresAtIso) > Date.now()) {
    return inMemoryStaffUser.uid;
  }
  return null;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  const actor = getCurrentClinicActorUid();
  if (!actor) return null;
  const user = auth.currentUser;
  if (!user) return inMemoryStaffToken;
  try {
    const token = await user.getIdToken();
    return getCurrentClinicActorUid() === actor ? token : null;
  } catch {
    return null;
  }
}

export async function signOutClinic() {
  cachedDriveAccessToken = null;
  const previousToken = inMemoryStaffToken;
  const hadStaffSession = Boolean(previousToken || inMemoryStaffUser);
  inMemoryStaffToken = null;
  inMemoryStaffUser = null;
  if (hadStaffSession) {
    notifyStaffSessionListeners();
  }
  const revocation = previousToken ? revokeStaffBearer(previousToken) : Promise.resolve();
  if (auth.currentUser) await fbSignOut(auth);
  await revocation;
}
