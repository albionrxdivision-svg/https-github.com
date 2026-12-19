import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  History,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { DepotAppState } from '../types/depot';
import {
  FIREBASE_PROJECT_ID,
  clearDriveAccessToken,
  refreshDriveAccessTokenSilently,
} from '../services/cloudSync';
import {
  DRIVE_FOLDER_NAME,
  DRIVE_PRIMARY_FILE_NAME,
  DriveAuthExpiredError,
  DriveBackupFileMeta,
  DriveBackupPayload,
  DriveBackupPrefs,
  DriveBackupRevisionMeta,
  deleteDepotBackupFromDrive,
  downloadDepotBackupFromDrive,
  downloadDepotDriveRevision,
  downloadPayloadAsJsonFile,
  formatDriveSummaryText,
  listDepotDriveBackups,
  listDepotDriveFileRevisions,
  saveDepotBackupToDrive,
} from '../services/googleDriveSync';
import { AuthorizedDomainAlert } from './AuthorizedDomainAlert';

interface GoogleDrivePanelProps {
  appState: DepotAppState;
  cloudUser: User | null;
  driveAccessToken: string | null;
  driveBusy: boolean;
  driveSyncing?: boolean;
  driveError: string;
  drivePrefs: DriveBackupPrefs;
  preferredCloudEmail: string;
  onConnectDrive: (overrideHintEmail?: string) => Promise<void>;
  onDisconnectDrive: () => void;
  onUpdateDrivePrefs: (next: Partial<DriveBackupPrefs>) => void;
  onClearDriveError: () => void;
  onApplyDriveRestore: (payload: DriveBackupPayload) => Promise<void>;
  onSyncDriveMetaToCloud?: (meta: {
    driveConnected: boolean;
    driveEmail: string;
    driveFileId: string;
    lastBackupAtMs: number;
    lastBackupSummary: string;
  }) => Promise<void>;
  onRequireAdminDelete?: (
    title: string,
    description: string,
    action: () => Promise<void>
  ) => Promise<boolean>;
}

type PendingDriveConfirm =
  | {
      kind: 'overwrite';
      targetFile: DriveBackupFileMeta;
      summaryText: string;
    }
  | {
      kind: 'restore';
      targetFile: DriveBackupFileMeta;
      payload: DriveBackupPayload;
      summaryText: string;
      revisionLabel?: string;
    }
  | {
      kind: 'delete';
      targetFile: DriveBackupFileMeta;
    };

function formatModifiedDate(iso?: string): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(rawSize?: string): string {
  const bytes = Number(rawSize || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const GoogleDrivePanel: React.FC<GoogleDrivePanelProps> = ({
  appState,
  cloudUser,
  driveAccessToken,
  driveBusy,
  driveSyncing = false,
  driveError,
  drivePrefs,
  preferredCloudEmail,
  onConnectDrive,
  onDisconnectDrive,
  onUpdateDrivePrefs,
  onClearDriveError,
  onApplyDriveRestore,
  onSyncDriveMetaToCloud,
  onRequireAdminDelete,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileMeta[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [panelNotice, setPanelNotice] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingDriveConfirm | null>(null);
  const [localRefreshedToken, setLocalRefreshedToken] = useState<string | null>(null);
  const [expandedFileId, setExpandedFileId] = useState<string | null>(null);
  const [revisionsByFileId, setRevisionsByFileId] = useState<Record<string, DriveBackupRevisionMeta[]>>({});
  const [loadingRevisionsForId, setLoadingRevisionsForId] = useState<string | null>(null);

  const activeDriveToken = driveAccessToken || localRefreshedToken;
  const hasActiveToken = Boolean(activeDriveToken);
  const isDriveConnected = Boolean(drivePrefs.driveConnected || activeDriveToken);
  const isDriveAutoSyncEnabled = drivePrefs.autoBackupEnabled !== false;
  const connectedEmail = drivePrefs.driveEmail || cloudUser?.email || preferredCloudEmail;
  const currentDataSummary = formatDriveSummaryText(appState);

  useEffect(() => {
    if (driveAccessToken) {
      setLocalRefreshedToken(null);
    }
  }, [driveAccessToken]);

  const executeWithDriveToken = useCallback(
    async <T,>(task: (token: string) => Promise<T>): Promise<T> => {
      let token = activeDriveToken;
      if (!token) {
        token = await refreshDriveAccessTokenSilently(connectedEmail || undefined);
        if (token) {
          setLocalRefreshedToken(token);
        }
      }
      if (!token) {
        throw new DriveAuthExpiredError(
          'Google Drive session token needs a quick 1-click refresh (account stays logged in). Click "Refresh Drive Access".'
        );
      }
      try {
        return await task(token);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearDriveAccessToken();
          setLocalRefreshedToken(null);
          const refreshed = await refreshDriveAccessTokenSilently(connectedEmail || undefined);
          if (refreshed) {
            setLocalRefreshedToken(refreshed);
            return await task(refreshed);
          }
        }
        throw err;
      }
    },
    [activeDriveToken, connectedEmail]
  );

  const handleLoadFiles = useCallback(async () => {
    if (!isDriveConnected) {
      setDriveFiles([]);
      return;
    }
    setLoadingFiles(true);
    setPanelError('');
    try {
      const files = await executeWithDriveToken((token) => listDepotDriveBackups(token));
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not load backup files from Google Drive.'
      );
    } finally {
      setLoadingFiles(false);
    }
  }, [executeWithDriveToken, isDriveConnected]);

  useEffect(() => {
    if (isDriveConnected && activeDriveToken) {
      void handleLoadFiles();
    } else if (!isDriveConnected) {
      setDriveFiles([]);
    }
  }, [isDriveConnected, activeDriveToken, handleLoadFiles]);

  const primaryExistingFile =
    driveFiles.find((f) => f.id === drivePrefs.lastFileId) ||
    driveFiles.find((f) => f.name === DRIVE_PRIMARY_FILE_NAME) ||
    driveFiles[0] ||
    null;

  const performSaveToDrive = async (existingFile?: DriveBackupFileMeta | null) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
      const fileName = existingFile
        ? existingFile.name
        : driveFiles.length === 0
          ? DRIVE_PRIMARY_FILE_NAME
          : `rangpur-depot-backup-${stamp}.json`;

      const saved = await executeWithDriveToken((token) =>
        saveDepotBackupToDrive(token, appState, {
          existingFileId: existingFile?.id,
          fileName,
          userEmail: connectedEmail,
        })
      );

      const nowMs = Date.now();
      const summary = formatDriveSummaryText(appState);
      onUpdateDrivePrefs({
        driveConnected: true,
        lastBackupAtMs: nowMs,
        lastBackupSummary: summary,
        lastFileId: saved.id,
        lastFileName: saved.name,
        driveEmail: connectedEmail,
      });

      if (onSyncDriveMetaToCloud) {
        await onSyncDriveMetaToCloud({
          driveConnected: true,
          driveEmail: connectedEmail,
          driveFileId: saved.id,
          lastBackupAtMs: nowMs,
          lastBackupSummary: summary,
        }).catch(() => {});
      }

      setPanelNotice(
        existingFile
          ? `Updated "${saved.name}" in Google Drive (${summary}).`
          : `Saved new backup "${saved.name}" in Google Drive folder "${DRIVE_FOLDER_NAME}".`
      );
      await handleLoadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(err instanceof Error ? err.message : 'Failed to save backup to Google Drive.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestSavePrimary = () => {
    if (primaryExistingFile) {
      setPendingConfirm({
        kind: 'overwrite',
        targetFile: primaryExistingFile,
        summaryText: currentDataSummary,
      });
      return;
    }
    void performSaveToDrive(null);
  };

  const handleDownloadDriveFile = async (file: DriveBackupFileMeta) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const payload = await executeWithDriveToken((token) =>
        downloadDepotBackupFromDrive(token, file.id)
      );
      downloadPayloadAsJsonFile(payload, file.name);
      setPanelNotice(`Downloaded "${file.name}" to your device.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not download backup file from Google Drive.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleRevisions = async (file: DriveBackupFileMeta) => {
    if (!isDriveConnected) return;
    if (expandedFileId === file.id) {
      setExpandedFileId(null);
      return;
    }
    setExpandedFileId(file.id);
    setLoadingRevisionsForId(file.id);
    setPanelError('');
    try {
      const revisions = await executeWithDriveToken((token) =>
        listDepotDriveFileRevisions(token, file.id)
      );
      setRevisionsByFileId((prev) => ({ ...prev, [file.id]: revisions }));
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not load version history from Google Drive.'
      );
    } finally {
      setLoadingRevisionsForId(null);
    }
  };

  const handleRequestRestoreRevision = async (
    file: DriveBackupFileMeta,
    revision: DriveBackupRevisionMeta
  ) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const payload = await executeWithDriveToken((token) =>
        downloadDepotDriveRevision(token, file.id, revision.id)
      );
      const summaryText = `${Array.isArray(payload.members) ? payload.members.length : 0} members · ${
        Array.isArray(payload.transactions) ? payload.transactions.length : 0
      } ledger · ${
        Array.isArray(payload.memberTakaJoma) ? payload.memberTakaJoma.length : 0
      } deposits · ${Array.isArray(payload.monthlySales) ? payload.monthlySales.length : 0} sales`;
      const revisionLabel = formatModifiedDate(revision.modifiedTime);

      setPendingConfirm({
        kind: 'restore',
        targetFile: file,
        payload,
        summaryText,
        revisionLabel,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not read older revision from Google Drive.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadRevision = async (
    file: DriveBackupFileMeta,
    revision: DriveBackupRevisionMeta
  ) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const payload = await executeWithDriveToken((token) =>
        downloadDepotDriveRevision(token, file.id, revision.id)
      );
      const stamp = revision.modifiedTime
        ? revision.modifiedTime.slice(0, 16).replace('T', '_').replace(':', '-')
        : revision.id;
      const baseName = file.name.replace(/\.json$/i, '');
      downloadPayloadAsJsonFile(payload, `${baseName}-rev-${stamp}.json`);
      setPanelNotice(`Downloaded revision (${formatModifiedDate(revision.modifiedTime)}) to your device.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not download older revision from Google Drive.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestRestoreFile = async (file: DriveBackupFileMeta) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const payload = await executeWithDriveToken((token) =>
        downloadDepotBackupFromDrive(token, file.id)
      );
      const summaryText = `${Array.isArray(payload.members) ? payload.members.length : 0} members · ${
        Array.isArray(payload.transactions) ? payload.transactions.length : 0
      } ledger · ${
        Array.isArray(payload.memberTakaJoma) ? payload.memberTakaJoma.length : 0
      } deposits · ${Array.isArray(payload.monthlySales) ? payload.monthlySales.length : 0} sales`;

      setPendingConfirm({
        kind: 'restore',
        targetFile: file,
        payload,
        summaryText,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not read backup file from Google Drive.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const performDeleteDriveFile = async (targetFile: DriveBackupFileMeta) => {
    if (!isDriveConnected) return;
    setActionBusy(true);
    setPanelError('');
    setPanelNotice('');
    try {
      await executeWithDriveToken((token) =>
        deleteDepotBackupFromDrive(token, targetFile.id)
      );
      if (drivePrefs.lastFileId === targetFile.id) {
        onUpdateDrivePrefs({ lastFileId: '', lastFileName: '' });
      }
      setPanelNotice(`Deleted "${targetFile.name}" from Google Drive.`);
      await handleLoadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setLocalRefreshedToken(null);
      }
      setPanelError(
        err instanceof Error ? err.message : 'Could not delete backup file from Google Drive.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);

    if (action.kind === 'overwrite') {
      await performSaveToDrive(action.targetFile);
      return;
    }

    if (action.kind === 'restore') {
      setActionBusy(true);
      setPanelError('');
      try {
        await onApplyDriveRestore(action.payload);
        setPanelNotice(
          action.revisionLabel
            ? `Restored "${action.targetFile.name}" revision from ${action.revisionLabel} (${action.summaryText}).`
            : `Restored app data from "${action.targetFile.name}" (${action.summaryText}).`
        );
      } catch (err) {
        setPanelError(
          err instanceof Error ? err.message : 'Failed to apply restored data from Google Drive.'
        );
      } finally {
        setActionBusy(false);
      }
      return;
    }

    if (action.kind === 'delete' && isDriveConnected) {
      await performDeleteDriveFile(action.targetFile);
    }
  };

  const activeError = panelError || driveError;

  return (
    <div className="divide-y divide-[#1E3352]">
      <section className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322]">
              <HardDrive
                className={`h-4 w-4 ${isDriveConnected ? 'text-[#34F59B]' : 'text-[#00D4FF]'}`}
              />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#F8FBFF]">
                Google Drive Data Storage
              </h3>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
              isDriveConnected
                ? 'border-[#34F59B]/40 bg-[#34F59B]/10 text-[#34F59B]'
                : 'border-[#243B5E] bg-[#091322] text-[#9CB3D1]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isDriveConnected ? 'bg-[#34F59B]' : 'bg-[#657D9D]'
              }`}
            />
            {isDriveConnected
              ? driveSyncing
                ? `Auto-Syncing (${connectedEmail || 'Drive'})...`
                : `Connected (${connectedEmail || 'Google Drive'})`
              : 'Not Connected'}
          </span>
        </div>

        {/* Summary of Local Data Ready for Google Drive */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-[#1E3352] bg-[#091322] px-3 py-2">
            <p className="text-[11px] text-[#738BA8]">Members</p>
            <p className="font-mono-num text-base font-bold text-[#F8FBFF]">
              {appState.members.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#1E3352] bg-[#091322] px-3 py-2">
            <p className="text-[11px] text-[#738BA8]">Ledger Entries</p>
            <p className="font-mono-num text-base font-bold text-[#00D4FF]">
              {appState.transactions.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#1E3352] bg-[#091322] px-3 py-2">
            <p className="text-[11px] text-[#738BA8]">Taka Joma Slips</p>
            <p className="font-mono-num text-base font-bold text-[#34F59B]">
              {appState.memberTakaJoma.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#1E3352] bg-[#091322] px-3 py-2">
            <p className="text-[11px] text-[#738BA8]">Monthly Sales</p>
            <p className="font-mono-num text-base font-bold text-[#F8FBFF]">
              {appState.monthlySales.length}
            </p>
          </div>
        </div>

        {!isDriveConnected ? (
          <div className="rounded-xl border border-[#243B5E] bg-[#091322] p-4 space-y-3">
            <p className="text-xs text-[#D4E2F4] leading-relaxed">
              {cloudUser
                ? `Signed in as ${cloudUser.email || 'Google user'}, connect Google Drive storage once to keep your data auto-backed up and synced until you disconnect.`
                : 'Sign in with your Google account to automatically save, sync, and restore your Rangpur Depot data directly in Google Drive.'}
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Official Google Material Sign-In Button (1-Click) */}
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => {
                  onClearDriveError();
                  setPanelError('');
                  void onConnectDrive(cloudUser?.email || preferredCloudEmail || undefined);
                }}
                className="gsi-material-button inline-flex items-center gap-3 rounded-lg border border-[#747775] bg-white px-4 py-2 text-sm font-medium text-[#1F1F1F] shadow-sm hover:bg-[#F5F7FA] disabled:opacity-60 min-h-[42px] cursor-pointer"
              >
                <span className="gsi-material-button-icon flex h-5 w-5 items-center justify-center shrink-0">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="block h-5 w-5"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </span>
                <span className="gsi-material-button-contents">
                  {driveBusy
                    ? 'Connecting Google Drive...'
                    : cloudUser?.email
                      ? `1-Click Connect (${cloudUser.email})`
                      : 'Sign in with Google'}
                </span>
              </button>

              {(cloudUser?.email || preferredCloudEmail) && (
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => {
                    onClearDriveError();
                    setPanelError('');
                    void onConnectDrive('');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3.5 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
                >
                  <span>Use Another Gmail</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="flex items-start justify-between gap-3 rounded-xl border border-[#1E3352] bg-[#091322] p-3.5 cursor-pointer max-w-xl">
              <div className="space-y-0.5">
                <span className="block text-xs font-semibold text-[#F8FBFF]">
                  Auto-Sync Depot Data to Google Drive
                </span>
                <span className="block text-[11px] text-[#9CB3D1]">
                  Automatically backs up any new changes to Google Drive and keeps your Drive account connected until you click Disconnect Drive.
                </span>
              </div>
              <input
                type="checkbox"
                checked={isDriveAutoSyncEnabled}
                onChange={(e) =>
                  onUpdateDrivePrefs({
                    driveConnected: true,
                    autoBackupEnabled: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-[#00D4FF] shrink-0"
              />
            </label>

            {!hasActiveToken && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-100">
                <span>
                  Google Drive login is saved ({connectedEmail || 'Connected'}). Click Refresh Drive Access if prompted by Google to resume live Drive file access.
                </span>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => {
                    onClearDriveError();
                    setPanelError('');
                    void onConnectDrive(connectedEmail || '');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#00D4FF] px-3 py-1.5 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                  <span>{driveBusy ? 'Refreshing...' : 'Refresh Drive Access'}</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={actionBusy || driveSyncing}
                onClick={handleRequestSavePrimary}
                className="inline-flex items-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[42px] cursor-pointer"
              >
                {actionBusy || driveSyncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span>
                  {primaryExistingFile
                    ? 'Update Backup in Google Drive'
                    : 'Save Backup to Google Drive'}
                </span>
              </button>

              {primaryExistingFile && (
                <button
                  type="button"
                  disabled={actionBusy || driveSyncing}
                  onClick={() => void performSaveToDrive(null)}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#34F59B] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Save New Snapshot</span>
                </button>
              )}

              <button
                type="button"
                disabled={loadingFiles || actionBusy}
                onClick={() => void handleLoadFiles()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 text-[#00D4FF] ${loadingFiles ? 'animate-spin' : ''}`}
                />
                <span>Refresh Drive Files</span>
              </button>

              <button
                type="button"
                disabled={driveBusy}
                onClick={() => {
                  onClearDriveError();
                  setPanelError('');
                  setLocalRefreshedToken(null);
                  setDriveFiles([]);
                  setExpandedFileId(null);
                  setRevisionsByFileId({});
                  void onConnectDrive('');
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 text-[#00D4FF] ${driveBusy ? 'animate-spin' : ''}`} />
                <span>Switch Gmail</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLocalRefreshedToken(null);
                  setDriveFiles([]);
                  setExpandedFileId(null);
                  setRevisionsByFileId({});
                  onDisconnectDrive();
                  setPanelNotice('Disconnected Google Drive session.');
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-[#FB7185]/40 px-3.5 py-2 text-xs font-medium text-[#FB7185] hover:bg-[#FB7185]/10 min-h-[42px] cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Disconnect Drive</span>
              </button>
            </div>
          </div>
        )}

        {drivePrefs.lastBackupAtMs > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#1E3352] bg-[#091322] px-3 py-2 text-xs text-[#9CB3D1]">
            <CheckCircle2 className="h-4 w-4 text-[#34F59B] shrink-0" />
            <span>
              Last Google Drive backup:{' '}
              <strong className="text-[#F8FBFF]">
                {formatModifiedDate(new Date(drivePrefs.lastBackupAtMs).toISOString())}
              </strong>
              {drivePrefs.lastFileName ? ` · ${drivePrefs.lastFileName}` : ''}
              {drivePrefs.lastBackupSummary ? ` (${drivePrefs.lastBackupSummary})` : ''}
            </span>
          </div>
        )}

        {panelNotice && (
          <div className="rounded-lg border border-[#34F59B]/35 bg-[#34F59B]/10 px-3 py-2 text-xs font-medium text-[#34F59B]">
            {panelNotice}
          </div>
        )}

        {activeError && <AuthorizedDomainAlert error={activeError} />}
      </section>

      {isDriveConnected && (
        <section className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-[#00D4FF]" />
              <h4 className="text-sm font-semibold text-[#F8FBFF]">
                Saved Google Drive Backups ({driveFiles.length})
              </h4>
            </div>
            <span className="text-[11px] text-[#738BA8]">
              Only files created by this app are shown
            </span>
          </div>

          {loadingFiles ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#9CB3D1]">
              <Loader2 className="h-4 w-4 animate-spin text-[#00D4FF]" />
              <span>Loading files from Google Drive...</span>
            </div>
          ) : driveFiles.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#243B5E] bg-[#091322] p-5 text-center text-xs text-[#9CB3D1]">
              No backup files saved in Google Drive yet. Click{' '}
              <strong className="text-[#00D4FF]">Save Backup to Google Drive</strong> above to store
              your current depot data.
            </div>
          ) : (
            <div className="divide-y divide-[#1E3352] rounded-xl border border-[#1E3352] bg-[#091322] overflow-hidden">
              {driveFiles.map((file) => {
                const sizeText = formatBytes(file.size);
                const isExpanded = expandedFileId === file.id;
                const fileRevisions = revisionsByFileId[file.id] || [];
                const isLoadingRev = loadingRevisionsForId === file.id;
                return (
                  <div key={file.id} className="bg-[#091322]">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-3.5 py-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs sm:text-sm font-semibold text-[#F8FBFF]">
                            {file.name}
                          </p>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open in Google Drive"
                              className="text-[#00D4FF] hover:text-[#38E1FF] shrink-0"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                        <p className="font-mono-num text-[11px] text-[#738BA8]">
                          Updated: {formatModifiedDate(file.modifiedTime)}
                          {sizeText ? ` · ${sizeText}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleToggleRevisions(file)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 min-h-[34px] cursor-pointer ${
                            isExpanded
                              ? 'border-[#00D4FF]/60 bg-[#00D4FF]/15 text-[#00D4FF]'
                              : 'border-[#243B5E] bg-[#0E1B2E] text-[#D4E2F4] hover:bg-[#13243C]'
                          }`}
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>Versions</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleDownloadDriveFile(file)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] disabled:opacity-50 min-h-[34px] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-[#00D4FF]" />
                          <span>JSON</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            setPendingConfirm({
                              kind: 'overwrite',
                              targetFile: file,
                              summaryText: currentDataSummary,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#00D4FF] hover:bg-[#13243C] disabled:opacity-50 min-h-[34px] cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Overwrite</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleRequestRestoreFile(file)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#34F59B]/40 bg-[#34F59B]/10 px-3 py-1.5 text-xs font-semibold text-[#34F59B] hover:bg-[#34F59B]/20 disabled:opacity-50 min-h-[34px] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Restore</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => {
                            if (onRequireAdminDelete) {
                              void onRequireAdminDelete(
                                'Delete Google Drive Backup',
                                `This will permanently delete "${file.name}" from your Google Drive. This action cannot be undone.`,
                                () => performDeleteDriveFile(file)
                              );
                              return;
                            }
                            setPendingConfirm({
                              kind: 'delete',
                              targetFile: file,
                            });
                          }}
                          aria-label={`Delete ${file.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FB7185]/35 bg-[#0E1B2E] px-2.5 py-1.5 text-xs font-medium text-[#FB7185] hover:bg-[#FB7185]/10 disabled:opacity-50 min-h-[34px] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-[#1E3352] bg-[#060E1A] px-3.5 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold text-[#9CB3D1]">
                            Previous Versions / Revisions in Google Drive
                          </p>
                          <button
                            type="button"
                            onClick={() => setExpandedFileId(null)}
                            className="text-[11px] text-[#738BA8] hover:text-[#F8FBFF] cursor-pointer"
                          >
                            Hide
                          </button>
                        </div>

                        {isLoadingRev ? (
                          <div className="flex items-center gap-2 py-2 text-xs text-[#9CB3D1]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D4FF]" />
                            <span>Loading previous versions...</span>
                          </div>
                        ) : fileRevisions.length === 0 ? (
                          <p className="text-xs text-[#738BA8]">
                            No revision history returned for this file.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#162742] rounded-lg border border-[#1E3352] bg-[#091322]">
                            {fileRevisions.map((rev, idx) => (
                              <div
                                key={rev.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-mono-num text-[#F8FBFF]">
                                    {formatModifiedDate(rev.modifiedTime)}
                                    {idx === 0 ? (
                                      <span className="ml-2 text-[10px] font-semibold text-[#00D4FF]">
                                        Latest
                                      </span>
                                    ) : null}
                                  </p>
                                  <p className="text-[11px] text-[#738BA8]">
                                    {formatBytes(rev.size) || 'JSON backup'}
                                    {rev.lastModifyingUser?.emailAddress
                                      ? ` · ${rev.lastModifyingUser.emailAddress}`
                                      : ''}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => void handleDownloadRevision(file, rev)}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#243B5E] bg-[#0E1B2E] px-2.5 py-1 text-[11px] font-medium text-[#D4E2F4] hover:bg-[#13243C] disabled:opacity-50 cursor-pointer"
                                  >
                                    <Download className="h-3 w-3 text-[#00D4FF]" />
                                    <span>JSON</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => void handleRequestRestoreRevision(file, rev)}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#34F59B]/40 bg-[#34F59B]/10 px-2.5 py-1 text-[11px] font-semibold text-[#34F59B] hover:bg-[#34F59B]/20 disabled:opacity-50 cursor-pointer"
                                  >
                                    <History className="h-3 w-3" />
                                    <span>Restore</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Explicit Confirmation Modal for Destructive / Mutating Google Drive Actions */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Google Drive Action"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#243B5E] bg-[#0B1628] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border shrink-0 ${
                    pendingConfirm.kind === 'delete'
                      ? 'border-[#FB7185]/45 bg-[#FB7185]/15 text-[#FB7185]'
                      : 'border-amber-400/45 bg-amber-400/15 text-amber-300'
                  }`}
                >
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <h4 className="text-sm font-bold text-[#F8FBFF]">
                  {pendingConfirm.kind === 'overwrite' &&
                    `Update "${pendingConfirm.targetFile.name}" in Google Drive?`}
                  {pendingConfirm.kind === 'restore' &&
                    `Restore "${pendingConfirm.targetFile.name}" from Google Drive?`}
                  {pendingConfirm.kind === 'delete' &&
                    `Delete "${pendingConfirm.targetFile.name}" from Google Drive?`}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                aria-label="Close confirmation dialog"
                className="text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#D4E2F4] leading-relaxed">
              {pendingConfirm.kind === 'overwrite' &&
                `This will overwrite the existing file "${pendingConfirm.targetFile.name}" in your Google Drive with your current depot data (${pendingConfirm.summaryText}).`}
              {pendingConfirm.kind === 'restore' &&
                (pendingConfirm.revisionLabel
                  ? `This will replace your current depot data with the revision of "${pendingConfirm.targetFile.name}" from ${pendingConfirm.revisionLabel} (${pendingConfirm.summaryText}).`
                  : `This will replace your current local depot data with the contents of "${pendingConfirm.targetFile.name}" (${pendingConfirm.summaryText}).`)}
              {pendingConfirm.kind === 'delete' &&
                `This will permanently delete "${pendingConfirm.targetFile.name}" from your Google Drive. This action cannot be undone.`}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[38px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPendingAction()}
                className={`rounded-lg px-4 py-2 text-xs font-semibold min-h-[38px] cursor-pointer ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-[#FB7185] text-[#1A050A] hover:bg-[#FDA4AF]'
                    : pendingConfirm.kind === 'restore'
                      ? 'bg-[#34F59B] text-[#052315] hover:bg-[#5BFFA8]'
                      : 'bg-[#00D4FF] text-[#061325] hover:bg-[#38E1FF]'
                }`}
              >
                {pendingConfirm.kind === 'overwrite' && 'Confirm Update'}
                {pendingConfirm.kind === 'restore' && 'Confirm Restore'}
                {pendingConfirm.kind === 'delete' && 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
