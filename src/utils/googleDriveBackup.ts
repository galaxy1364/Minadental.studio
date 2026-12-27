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
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive error (${res.status}): ${text || res.statusText}`);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

export async function ensureDriveBackupFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const search = await driveJsonFetch<{ files?: { id: string }[] }>(
    `${DRIVE_FILES_API}?q=${q}&fields=files(id,name)&spaces=drive`,
    accessToken
  );

  if (search.files && search.files.length > 0) {
    return search.files[0].id;
  }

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
  accessToken: string
): Promise<GoogleDriveBackupFile[]> {
  const folderId = await ensureDriveBackupFolder(accessToken);
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const data = await driveJsonFetch<{ files?: GoogleDriveBackupFile[] }>(
    `${DRIVE_FILES_API}?q=${q}&orderBy=modifiedTime desc&pageSize=25&fields=files(id,name,size,modifiedTime,webViewLink)`,
    accessToken
  );
  return data.files ?? [];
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
  return res.text();
}

export async function deleteGoogleDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  await driveJsonFetch<unknown>(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, accessToken, {
    method: 'DELETE',
  });
}
