import type { FirebaseApp } from 'firebase/app';
import type { Auth, GoogleAuthProvider, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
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

const configuredFirestoreDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const HAS_FIRESTORE_DB = Boolean(configuredFirestoreDbId);

// In-memory cache ONLY for Google Drive OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

// Lazily initialized Firebase runtimes so initial mobile JS stays < 300KB gzipped
let appPromise: Promise<FirebaseApp> | null = null;
let authRuntimePromise: Promise<{
  auth: Auth;
  googleProvider: GoogleAuthProvider;
  fbAuth: typeof import('firebase/auth');
}> | null = null;
let cachedAuthInstance: Auth | null = null;

let firestoreRuntimePromise: Promise<{
  db: Firestore;
  fs: typeof import('firebase/firestore');
} | null> | null = null;

async function getFirebaseApp(): Promise<FirebaseApp> {
  if (!appPromise) {
    appPromise = import('firebase/app').then(({ initializeApp, getApps, getApp }) =>
      getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
    );
  }
  return appPromise;
}

export async function loadFirebaseAuthRuntime() {
  if (!authRuntimePromise) {
    authRuntimePromise = Promise.all([getFirebaseApp(), import('firebase/auth')]).then(
      ([app, fbAuth]) => {
        const auth = fbAuth.getAuth(app);
        cachedAuthInstance = auth;
        const googleProvider = new fbAuth.GoogleAuthProvider();
        SCOPES.forEach((scope) => googleProvider.addScope(scope));
        googleProvider.setCustomParameters({
          prompt: 'select_account',
          include_granted_scopes: 'true',
        });
        fbAuth.onAuthStateChanged(auth, (user: User | null) => {
          if (!user) {
            cachedDriveAccessToken = null;
          }
        });
        return { auth, googleProvider, fbAuth };
      }
    );
  }
  return authRuntimePromise;
}

export function getCurrentFirebaseAuthUser(): User | null {
  return cachedAuthInstance?.currentUser ?? null;
}

export function subscribeFirebaseAuthState(cb: (user: User | null) => void): () => void {
  let cancelled = false;
  let unsubscribe: (() => void) | null = null;

  // Resolve initial auth state immediately so login/staff-cookie flow never stalls waiting on Firebase SDK
  cb(cachedAuthInstance?.currentUser ?? null);

  const start = () => {
    if (cancelled || inMemoryStaffUser) return;
    void loadFirebaseAuthRuntime()
      .then(({ auth, fbAuth }) => {
        if (cancelled) return;
        unsubscribe = fbAuth.onAuthStateChanged(auth, (user) => {
          if (!cancelled) cb(user);
        });
      })
      .catch(() => {
        if (!cancelled) cb(null);
      });
  };

  // Defer 206KB Firebase Auth SDK fetch until after initial load / TBT window settles (and skip if staff cookie session is active)
  let timerId: number | null = null;
  if (typeof window !== 'undefined') {
    timerId = window.setTimeout(start, 2500);
  }

  return () => {
    cancelled = true;
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export async function loadFirestoreRuntime(): Promise<{
  db: Firestore;
  fs: typeof import('firebase/firestore');
} | null> {
  if (!configuredFirestoreDbId) {
    // Cloud SQL + Firebase Auth mode: never load 147KB Firestore SDK when unprovisioned
    return null;
  }
  if (!firestoreRuntimePromise) {
    firestoreRuntimePromise = Promise.all([getFirebaseApp(), import('firebase/firestore')]).then(
      ([app, fs]) => {
        let db: Firestore;
        try {
          db = fs.initializeFirestore(
            app,
            {
              localCache: fs.persistentLocalCache({
                cacheSizeBytes: 100 * 1024 * 1024,
                tabManager: fs.persistentMultipleTabManager(),
              }),
            },
            configuredFirestoreDbId
          );
        } catch {
          db = fs.getFirestore(app, configuredFirestoreDbId);
        }
        return { db, fs };
      }
    );
  }
  return firestoreRuntimePromise;
}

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
  const currentUser = cachedAuthInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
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
  if (!HAS_FIRESTORE_DB) return true;
  const rt = await loadFirestoreRuntime();
  if (!rt) return true;
  try {
    await rt.fs.getDocFromServer(rt.fs.doc(rt.db, 'test', 'connection'));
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
const staffSessionListeners = new Set<(u: StaffPasswordSessionUser | null) => void>();

export function getStaffLogoutWarning(): string {
  return staffLogoutWarning;
}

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

export async function restoreStaffPasswordSession(): Promise<StaffPasswordSessionUser | null> {
  if (inMemoryStaffUser) return inMemoryStaffUser;
  try {
    const res = await fetch('/api/auth/staff-session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: StaffPasswordSessionUser | null;
    };
    if (!data.ok || !data.user) return null;
    inMemoryStaffUser = data.user;
    notifyStaffSessionListeners();
    return inMemoryStaffUser;
  } catch {
    return null;
  }
}

export async function signInWithStaffCredentials(
  identifier: string,
  password: string
): Promise<{ ok: boolean; user?: StaffPasswordSessionUser; error?: string }> {
  try {
    const res = await fetch('/api/auth/staff-login', {
      method: 'POST',
      credentials: 'same-origin',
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
    return { ok: true, user: inMemoryStaffUser };
  } catch {
    return { ok: false, error: 'خطا در ارتباط با سرور احرازهویت مطب.' };
  }
}

export async function signInWithGoogleClinic() {
  inMemoryStaffToken = null;
  inMemoryStaffUser = null;
  notifyStaffSessionListeners();
  const { auth, googleProvider, fbAuth } = await loadFirebaseAuthRuntime();
  const result = await fbAuth.signInWithPopup(auth, googleProvider);
  const credential = fbAuth.GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedDriveAccessToken = credential.accessToken;
  }
  return result;
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getCurrentClinicActorUid(): string | null {
  const user = cachedAuthInstance?.currentUser ?? null;
  if (user) return user.emailVerified && user.email ? user.uid : null;
  if (inMemoryStaffToken && inMemoryStaffUser) {
    const expMs = Date.parse(inMemoryStaffUser.expiresAtIso);
    if (!Number.isFinite(expMs) || expMs > Date.now()) {
      return inMemoryStaffUser.uid;
    }
  }
  return null;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  if (inMemoryStaffToken) {
    return inMemoryStaffToken;
  }
  const user = cachedAuthInstance?.currentUser ?? null;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function signOutClinic() {
  cachedDriveAccessToken = null;
  const hadStaffSession = Boolean(inMemoryStaffToken || inMemoryStaffUser);
  const staffTokenToRevoke = inMemoryStaffToken;
  inMemoryStaffToken = null;
  inMemoryStaffUser = null;
  if (hadStaffSession) {
    notifyStaffSessionListeners();
    try {
      const headers: Record<string, string> = {};
      if (staffTokenToRevoke) {
        headers.Authorization = `Bearer ${staffTokenToRevoke}`;
      }
      const res = await fetch('/api/auth/staff-logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
      });
      if (!res.ok && res.status !== 401) {
        throw new Error('LOGOUT_NOT_CONFIRMED');
      }
      staffLogoutWarning = '';
    } catch {
      staffLogoutWarning =
        'خروج از دستگاه انجام شد، اما ابطال نشست در سرور تأیید نشد. در صورت احتمال سرقت توکن، مدیر باید رمز پرسنلی را تغییر دهد.';
    } finally {
      notifyStaffSessionListeners();
    }
  }
  if (cachedAuthInstance?.currentUser) {
    const { auth, fbAuth } = await loadFirebaseAuthRuntime();
    return fbAuth.signOut(auth);
  }
}
