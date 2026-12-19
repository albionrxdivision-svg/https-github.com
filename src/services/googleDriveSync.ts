import { WEBSITE_BASE_URL } from '../data/bankDirectory';
import {
  DepotAppState,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  OnlinePaymentConfig,
} from '../types/depot';
import { clearDriveAccessToken } from './cloudSync';

export const DRIVE_FOLDER_NAME = 'RANGPUR DEPOT';
export const DRIVE_PRIMARY_FILE_NAME = 'rangpur-depot-backup.json';

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface DriveBackupRevisionMeta {
  id: string;
  modifiedTime?: string;
  size?: string;
  keepForever?: boolean;
  lastModifyingUser?: {
    displayName?: string;
    emailAddress?: string;
  };
}

export interface DriveBackupPayload {
  formatVersion: number;
  appName?: string;
  exportedAtMs: number;
  exportedByEmail?: string;
  summary?: {
    members: number;
    transactions: number;
    deposits: number;
    monthlySales: number;
  };
  transactions?: HisabTransaction[];
  members?: Member[];
  memberTakaJoma?: MemberTakaJoma[];
  monthlySales?: MonthlySalesRecord[];
  onlinePaymentConfig?: OnlinePaymentConfig;
  memberAppDownloadUrl?: string;
}

export interface DriveBackupPrefs {
  driveConnected?: boolean;
  autoBackupEnabled?: boolean;
  lastBackupAtMs: number;
  lastBackupSummary: string;
  lastFileId: string;
  lastFileName: string;
  driveEmail: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive authorization expired. Please reconnect Google Drive.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!accessToken) {
    throw new DriveAuthExpiredError('Google Drive is not connected yet.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    let detail = `Google Drive request failed (${response.status}).`;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string };
      };
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // Ignore parse failures
    }
    throw new Error(detail);
  }

  return response;
}

export function buildDriveBackupPayload(
  appState: DepotAppState,
  userEmail?: string
): DriveBackupPayload {
  return {
    formatVersion: 2,
    appName: 'RANGPUR DEPOT',
    exportedAtMs: Date.now(),
    exportedByEmail: userEmail || '',
    summary: {
      members: appState.members.length,
      transactions: appState.transactions.length,
      deposits: appState.memberTakaJoma.length,
      monthlySales: appState.monthlySales.length,
    },
    transactions: appState.transactions,
    members: appState.members,
    memberTakaJoma: appState.memberTakaJoma,
    monthlySales: appState.monthlySales,
    onlinePaymentConfig: appState.onlinePaymentConfig,
    memberAppDownloadUrl: appState.memberAppDownloadUrl || WEBSITE_BASE_URL,
  };
}

export function formatDriveSummaryText(appState: DepotAppState): string {
  return `${appState.members.length} members · ${appState.transactions.length} ledger · ${appState.memberTakaJoma.length} deposits · ${appState.monthlySales.length} sales`;
}

export function hasLocalDepotData(appState: DepotAppState): boolean {
  return (
    appState.members.length > 0 ||
    appState.transactions.length > 0 ||
    appState.memberTakaJoma.length > 0 ||
    appState.monthlySales.length > 0
  );
}

export function computeDepotDataFingerprint(appState: DepotAppState): string {
  return JSON.stringify({
    t: appState.transactions,
    m: appState.members,
    j: appState.memberTakaJoma,
    s: appState.monthlySales,
    p: appState.onlinePaymentConfig,
    u: appState.memberAppDownloadUrl,
  });
}

export async function ensureDepotDriveFolder(accessToken: string): Promise<string> {
  const escaped = DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
  const query = `name='${escaped}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5`;

  const listRes = await driveFetch(listUrl, accessToken);
  const listData = (await listRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (listData.files && listData.files.length > 0 && listData.files[0].id) {
    return listData.files[0].id;
  }

  const createRes = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Could not create backup folder in Google Drive.');
  }
  return created.id;
}

export async function listDepotDriveBackups(
  accessToken: string
): Promise<DriveBackupFileMeta[]> {
  const query = "mimeType='application/json' and trashed=false";
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size,webViewLink)&pageSize=50`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveBackupFileMeta[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function saveDepotBackupToDrive(
  accessToken: string,
  appState: DepotAppState,
  options?: {
    existingFileId?: string;
    fileName?: string;
    userEmail?: string;
  }
): Promise<DriveBackupFileMeta> {
  const payload = buildDriveBackupPayload(appState, options?.userEmail);
  const jsonContent = JSON.stringify(payload, null, 2);
  const targetFileName = (options?.fileName || DRIVE_PRIMARY_FILE_NAME).trim() || DRIVE_PRIMARY_FILE_NAME;
  const existingFileId = (options?.existingFileId || '').trim();

  const uploadPayload = async (fileIdToPatch?: string): Promise<DriveBackupFileMeta> => {
    const metadata: Record<string, unknown> = {
      name: targetFileName,
      mimeType: 'application/json',
      description: `RANGPUR DEPOT backup (${formatDriveSummaryText(appState)})`,
    };

    if (!fileIdToPatch) {
      const folderId = await ensureDepotDriveFolder(accessToken);
      metadata.parents = [folderId];
    }

    const boundary = `depot_backup_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      jsonContent,
      `--${boundary}--`,
    ].join('\r\n');

    const endpoint = fileIdToPatch
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileIdToPatch)}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink';

    const res = await driveFetch(endpoint, accessToken, {
      method: fileIdToPatch ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    });

    const saved = (await res.json()) as DriveBackupFileMeta;
    if (!saved?.id) {
      throw new Error('Google Drive upload completed without a file ID.');
    }
    return saved;
  };

  if (existingFileId) {
    try {
      return await uploadPayload(existingFileId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/not found|404/i.test(msg)) {
        return uploadPayload(undefined);
      }
      throw err;
    }
  }

  return uploadPayload(undefined);
}

export async function downloadDepotBackupFromDrive(
  accessToken: string,
  fileId: string
): Promise<DriveBackupPayload> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(url, accessToken);
  const parsed = (await res.json()) as unknown;

  if (Array.isArray(parsed)) {
    return {
      formatVersion: 1,
      exportedAtMs: Date.now(),
      transactions: parsed as HisabTransaction[],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Selected Google Drive file is not a valid depot backup JSON.');
  }

  return parsed as DriveBackupPayload;
}

export async function deleteDepotBackupFromDrive(
  accessToken: string,
  fileId: string
): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`;
  await driveFetch(url, accessToken, { method: 'DELETE' });
}

export async function listDepotDriveFileRevisions(
  accessToken: string,
  fileId: string
): Promise<DriveBackupRevisionMeta[]> {
  const fields = 'revisions(id,modifiedTime,size,keepForever,lastModifyingUser(displayName,emailAddress))';
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions?fields=${encodeURIComponent(fields)}&pageSize=100`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { revisions?: DriveBackupRevisionMeta[] };
  const list = Array.isArray(data.revisions) ? data.revisions : [];
  return [...list].sort((a, b) => {
    const ta = a.modifiedTime ? new Date(a.modifiedTime).getTime() : 0;
    const tb = b.modifiedTime ? new Date(b.modifiedTime).getTime() : 0;
    return tb - ta;
  });
}

export async function downloadDepotDriveRevision(
  accessToken: string,
  fileId: string,
  revisionId: string
): Promise<DriveBackupPayload> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`;
  const res = await driveFetch(url, accessToken);
  const parsed = (await res.json()) as unknown;

  if (Array.isArray(parsed)) {
    return {
      formatVersion: 1,
      exportedAtMs: Date.now(),
      transactions: parsed as HisabTransaction[],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Selected revision is not a valid depot backup JSON.');
  }

  return parsed as DriveBackupPayload;
}

export function downloadPayloadAsJsonFile(payload: DriveBackupPayload, fileName: string): void {
  const safeName = fileName.toLowerCase().endsWith('.json') ? fileName : `${fileName}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
