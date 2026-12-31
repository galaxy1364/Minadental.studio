export interface GoogleDriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

const FOLDER_NAME = 'MinaDental_Backups';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

async function driveJsonFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Google Drive error (${res.status})`);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

async function readDrivePages(accessToken: string, query: string): Promise<GoogleDriveBackupFile[]> {
  const found = new Map<string, GoogleDriveBackupFile>();
  const tokens = new Set<string>();
  const params = new URLSearchParams({
    q: query, spaces: 'drive', pageSize: '100', orderBy: 'modifiedTime desc',
    fields: 'nextPageToken,incompleteSearch,files(id,name,size,modifiedTime,webViewLink)',
  });
  for (;;) {
    const page = await driveJsonFetch<{
      files?: GoogleDriveBackupFile[]; nextPageToken?: string; incompleteSearch?: boolean;
    }>(DRIVE_FILES_API + '?' + params.toString(), accessToken);
    if (page.incompleteSearch) throw new Error('DRIVE_LIST_INCOMPLETE');
    for (const file of page.files ?? []) {
      if (!file.id) throw new Error('DRIVE_LIST_INCOMPLETE');
      if (!found.has(file.id)) found.set(file.id, file);
    }
    const token = page.nextPageToken;
    if (!token) return [...found.values()];
    if (tokens.has(token)) throw new Error('DRIVE_LIST_INCOMPLETE');
    tokens.add(token);
    params.set('pageToken', token);
  }
}

function findBackupFolders(accessToken: string) {
  return readDrivePages(accessToken,
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
}

export async function ensureDriveBackupFolder(accessToken: string): Promise<string> {
  const folders = await findBackupFolders(accessToken);
  if (folders.length) return folders[0].id;

  const created = await driveJsonFetch<{ id: string }>(DRIVE_FILES_API, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  return created.id;
}

export function buildDriveMultipartBody(
  fileName: string,
  folderId: string,
  jsonContent: string,
  boundary = `-------minadental-${Date.now()}`
): { boundary: string; bodyText: string; bodyBytes: Uint8Array; contentType: string } {
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  };
  const bodyText =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;
  const bodyBytes = new TextEncoder().encode(bodyText);
  return {
    boundary,
    bodyText,
    bodyBytes,
    contentType: `multipart/related; boundary="${boundary}"`,
  };
}

export async function uploadBackupToGoogleDrive(
  accessToken: string,
  fileName: string,
  jsonContent: string
): Promise<GoogleDriveBackupFile> {
  if (!isEncryptedCloudBackupEnvelope(jsonContent)) {
    const archive = JSON.parse(jsonContent);
    if (archive?.format !== 'md-pgp-v1' || !/^\d{4}-\d{2}-\d{2}$/.test(archive.day)
        || !/^[a-f0-9]{64}$/.test(archive.sha) || !archive.body
        || fileName !== 'MinaDental-Archive-' + archive.day + '-' + archive.sha + '.pgp.json'
        || Object.keys(archive).length !== 4) throw new Error('DRIVE_ENCRYPTION_REQUIRED');
  }
  const folderId = await ensureDriveBackupFolder(accessToken);
  const { bodyBytes, contentType } = buildDriveMultipartBody(fileName, folderId, jsonContent);
  const bodyBuffer = new ArrayBuffer(bodyBytes.byteLength);
  new Uint8Array(bodyBuffer).set(bodyBytes);
  const bodyBlob = new Blob([bodyBuffer], { type: contentType });

  return driveJsonFetch<GoogleDriveBackupFile>(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
      },
      body: bodyBlob,
    }
  );
}

export async function listGoogleDriveBackups(
  accessToken: string,
  encryptedArchives = false
): Promise<GoogleDriveBackupFile[]> {
  const folders = await findBackupFolders(accessToken);
  const filter = encryptedArchives ? "name contains 'MinaDental-Archive-'" : "not name contains 'MinaDental-Archive-'";
  const files = new Map<string, GoogleDriveBackupFile>();
  for (const folder of folders) {
    const query = `'${folder.id}' in parents and trashed=false and ${filter}`;
    for (const file of await readDrivePages(accessToken, query)) {
      if (!files.has(file.id)) files.set(file.id, file);
    }
  }
  return [...files.values()].sort((a,b) =>
    (Date.parse(b.modifiedTime ?? '') || 0) - (Date.parse(a.modifiedTime ?? '') || 0));
}

export async function downloadGoogleDriveBackup(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`خطا در دانلود فایل از گوگل درایو (${res.status})`);
  }
  const raw = await res.text();
  if (isEncryptedCloudBackupEnvelope(raw)) return raw;
  // Daily PGP archives also use this endpoint for upload read-back.
  // Never pass a plain clinic snapshot through the cloud restore path.
  try {
    const archive = JSON.parse(raw);
    if (archive?.format === 'md-pgp-v1' && Object.keys(archive).length === 4 &&
        /^\d{4}-\d{2}-\d{2}$/.test(archive.day) && /^[a-f0-9]{64}$/.test(archive.sha) &&
        typeof archive.body === 'string' && archive.body.length > 0) return raw;
  } catch { /* reject truncated or malformed downloads below */ }
  throw new Error('DRIVE_ENCRYPTION_REQUIRED');
}

export async function deleteGoogleDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  await driveJsonFetch<unknown>(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, accessToken, {
    method: 'DELETE',
  });
}

export interface EncryptedCloudBackupEnvelope {
  __minadental_backup_enc: 'AES-256-GCM-PBKDF2';
  v: 1;
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

const BACKUP_PBKDF2_ITERATIONS = 600_000;

function encodeB64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function decodeB64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveBackupAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto SubtleCrypto unavailable');
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedCloudBackupEnvelope(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedCloudBackupEnvelope>;
    return (
      parsed?.__minadental_backup_enc === 'AES-256-GCM-PBKDF2' &&
      parsed.v === 1 &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ct === 'string' &&
      typeof parsed.iter === 'number' &&
      parsed.iter >= 10_000 && parsed.iter <= 2_000_000 && Number.isInteger(parsed.iter) && Object.keys(parsed).length === 6
    );
  } catch {
    return false;
  }
}

export async function encryptBackupPayloadForCloud(
  jsonContent: string,
  passphrase: string
): Promise<string> {
  const encrypt = await createDriveEncryptor(passphrase);
  return encrypt(jsonContent);
}

export async function createDriveEncryptor(passphrase: string) {
  const cleanPass = String(passphrase || '');
  if (cleanPass.length < 8) {
    throw new Error('BACKUP_PASSPHRASE_TOO_SHORT');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto SubtleCrypto unavailable');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveBackupAesKey(cleanPass, salt, BACKUP_PBKDF2_ITERATIONS);
  return makeEncryptor(key, encodeB64(salt));
}

function makeEncryptor(key: CryptoKey, saltB64: string) {
  return async (jsonContent: string): Promise<string> => {
  const subtle = globalThis.crypto.subtle;
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(jsonContent);
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  const envelope: EncryptedCloudBackupEnvelope = {
    __minadental_backup_enc: 'AES-256-GCM-PBKDF2',
    v: 1,
    iter: BACKUP_PBKDF2_ITERATIONS,
    salt: saltB64,
    iv: encodeB64(iv),
    ct: encodeB64(new Uint8Array(cipherBuf)),
  };
  return JSON.stringify(envelope);
  };
}

export async function decryptBackupPayloadFromCloud(
  rawContent: string,
  passphrase?: string
): Promise<string> {
  if (!isEncryptedCloudBackupEnvelope(rawContent)) {
    return rawContent;
  }
  const cleanPass = String(passphrase || '');
  if (!cleanPass) {
    throw new Error('BACKUP_PASSPHRASE_REQUIRED');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto SubtleCrypto unavailable');
  const env = JSON.parse(rawContent) as EncryptedCloudBackupEnvelope;
  const key = await deriveBackupAesKey(cleanPass, decodeB64(env.salt), env.iter);
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: decodeB64(env.iv) as BufferSource },
    key,
    decodeB64(env.ct) as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}
