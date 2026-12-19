import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  LogOut,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AccountsTab } from './components/AccountsTab';
import { AdminDeletePasswordModal } from './components/AdminDeletePasswordModal';
import { AppLoginScreen } from './components/AppLoginScreen';
import { AuthorizedDomainAlert } from './components/AuthorizedDomainAlert';
import { DepotWiseDetailReport } from './components/DepotWiseDetailReport';
import { DesktopSidebar } from './components/DesktopSidebar';
import { LedgerTab } from './components/LedgerTab';
import { MemberPortalApp } from './components/MemberPortalApp';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OverviewTab } from './components/OverviewTab';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ReportsPopupModal } from './components/ReportsPopupModal';
import { ReportsTab } from './components/ReportsTab';
import { SettingsPopupModal } from './components/SettingsPopupModal';
import { SettingsTab } from './components/SettingsTab';
import { PopupPayload, PopupVariant, SuccessPopup } from './components/SuccessPopup';
import {
  cloneDefaultAppState,
  createSampleDepotState,
  DEFAULT_APP_STATE,
  DEFAULT_ONLINE_PAYMENT_CONFIG,
  WEBSITE_BASE_URL,
} from './data/bankDirectory';
import {
  DEFAULT_CLOUD_SYNC_EMAIL,
  attachDepotCloudListeners,
  clearDriveAccessToken,
  connectGoogleDriveOAuth,
  consumeGoogleRedirectResult,
  deleteCloudMember,
  deleteCloudMonthlySales,
  deleteCloudTakaJoma,
  deleteCloudTransaction,
  extractCloudErrorMessage,
  getDriveAccessToken,
  hasAnyCloudDepotData,
  pushAllLocalStateToCloud,
  refreshDriveAccessTokenSilently,
  setupCapacitorGoogleAuthListener,
  signInWithGoogleCloud,
  signInWithGoogleForApkBridge,
  signOutGoogleCloud,
  subscribeAuthUser,
  updateCloudTakaJomaStatus,
  writeCloudAdminAuth,
  writeCloudDriveBackupMeta,
  writeCloudMember,
  writeCloudMemberAppLink,
  writeCloudMonthlySales,
  writeCloudOnlinePaymentConfig,
  writeCloudTakaJoma,
  writeCloudTransaction,
} from './services/cloudSync';
import {
  DRIVE_PRIMARY_FILE_NAME,
  DriveAuthExpiredError,
  DriveBackupPayload,
  DriveBackupPrefs,
  computeDepotDataFingerprint,
  downloadDepotBackupFromDrive,
  hasLocalDepotData,
  listDepotDriveBackups,
  saveDepotBackupToDrive,
} from './services/googleDriveSync';
import {
  hashPasswordPbkdf2,
  normalizeMemberCode,
  validateMemberCode,
  verifyAdminCredentials,
  verifyAdminPassword,
  verifyMemberCredentials,
} from './utils/passwordHasher';
import {
  DepotAppState,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  OnlinePaymentAccount,
  OnlinePaymentConfig,
  PortalTab,
  ReportCategory,
  ReportScope,
  SettingsSubPage,
  TakaJomaStatus,
  VoiceCallCenterPrefs,
} from './types/depot';
import {
  buildAccountsBreakdown,
  buildTransactionFromDeposit,
  calculateDepotNetSummary,
  currentYearMonth,
  formatDisplayMonth,
  getLiveWebsiteBaseUrl,
  normalizeCodeKey,
  shiftYearMonth,
  todayIso,
} from './utils/depotCalculators';
import {
  isMobileApkRuntime,
} from './utils/platformMode';

interface AndroidHydrationPayload {
  preferMobileLayout?: boolean;
  transactions?: HisabTransaction[];
  members?: Member[];
  memberTakaJoma?: MemberTakaJoma[];
  monthlySales?: MonthlySalesRecord[];
  adminAuth?: {
    loginId?: string;
    passwordHash?: string;
    defaultPassword?: boolean;
  };
  session?: {
    role?: string;
    memberId?: string;
    memberCode?: string;
    name?: string;
  };
}

declare global {
  interface Window {
    __hisabHydrateFromAndroid?: (payload: AndroidHydrationPayload) => void;
    __hisabSetLayoutMode?: (mode: 'website' | 'mobile') => void;
  }
}

const STORAGE_STATE_KEY = 'rangpur_depot_web_state_v1';
const STORAGE_SESSION_KEY = 'rangpur_depot_session_v1';
const VOICE_PREFS_KEY = 'rangpur_depot_voice_prefs_v1';
const CLOUD_EMAIL_HINT_KEY = 'rangpur_depot_cloud_email_v1';
const DRIVE_PREFS_KEY = 'rangpur_depot_drive_prefs_v1';
const AUTO_SYNC_KEY = 'rangpur_depot_auto_sync_v1';
const AUTO_APP_UPDATE_KEY = 'rangpur_depot_auto_app_update_v1';
const DIRTY_CLOUD_SYNC_KEY = 'rangpur_depot_dirty_cloud_v1';
const PRE_RESET_BACKUP_KEY = 'rangpur_depot_pre_reset_backup_v1';

function loadBooleanPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw !== 'false' && raw !== '0';
  } catch {
    return fallback;
  }
}

const DEFAULT_DRIVE_PREFS: DriveBackupPrefs = {
  driveConnected: false,
  autoBackupEnabled: true,
  lastBackupAtMs: 0,
  lastBackupSummary: '',
  lastFileId: '',
  lastFileName: '',
  driveEmail: '',
};

function loadDrivePrefs(): DriveBackupPrefs {
  try {
    const raw = localStorage.getItem(DRIVE_PREFS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_DRIVE_PREFS,
        driveConnected: Boolean(getDriveAccessToken()),
      };
    }
    const parsed = JSON.parse(raw) as Partial<DriveBackupPrefs>;
    const hasSavedConnection =
      typeof parsed.driveConnected === 'boolean'
        ? parsed.driveConnected
        : Boolean(getDriveAccessToken() || parsed.lastFileId || parsed.driveEmail);
    return {
      ...DEFAULT_DRIVE_PREFS,
      ...parsed,
      driveConnected: hasSavedConnection || Boolean(getDriveAccessToken()),
      autoBackupEnabled: parsed.autoBackupEnabled !== false,
    };
  } catch {
    return DEFAULT_DRIVE_PREFS;
  }
}

interface SavedAppSession {
  role: 'admin' | 'member';
  memberId?: string;
  memberSnapshot?: Member;
}

function loadSavedSession(isMobileApk: boolean): SavedAppSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedAppSession>;
    if (parsed.role === 'admin') {
      return { role: 'admin' };
    }
    if (parsed.role === 'member' && isMobileApk && parsed.memberId) {
      return {
        role: 'member',
        memberId: String(parsed.memberId),
        memberSnapshot: parsed.memberSnapshot,
      };
    }
    localStorage.removeItem(STORAGE_SESSION_KEY);
    return null;
  } catch {
    return null;
  }
}

function saveAppSession(session: SavedAppSession | null) {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    } else {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

const DEFAULT_VOICE_PREFS: VoiceCallCenterPrefs = {
  autoScheduleEnabled: true,
  enabledDays: [1], // Monday default
  scheduledHour: 10,
  scheduledMinute: 0,
  selectedVoice: 'nadia',
  callStatuses: {},
};

function loadSavedState(): DepotAppState {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw) return cloneDefaultAppState();
    const parsed = JSON.parse(raw);
    return {
      ...cloneDefaultAppState(),
      ...parsed,
      onlinePaymentConfig: parsed.onlinePaymentConfig || DEFAULT_ONLINE_PAYMENT_CONFIG,
      adminAuth: {
        ...DEFAULT_APP_STATE.adminAuth,
        ...(parsed.adminAuth || {}),
      },
    };
  } catch {
    return cloneDefaultAppState();
  }
}

function loadVoicePrefs(): VoiceCallCenterPrefs {
  try {
    const raw = localStorage.getItem(VOICE_PREFS_KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    return { ...DEFAULT_VOICE_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

function applyViewportLayoutMode(mode: 'website' | 'mobile') {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  if (mode === 'website') {
    meta.setAttribute('content', 'width=1180, initial-scale=0.35, viewport-fit=cover');
  } else {
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
  }
}

export default function App() {
  const [appState, setAppState] = useState<DepotAppState>(loadSavedState);
  const [voicePrefs, setVoicePrefs] = useState<VoiceCallCenterPrefs>(loadVoicePrefs);
  const [activeTab, setActiveTab] = useState<PortalTab>(() => {
    if (typeof window !== 'undefined') {
      const sub = new URLSearchParams(window.location.search).get('open_settings');
      if (sub === 'google_drive' || sub === 'cloud_sync') return 'settings';
    }
    return 'home';
  });
  const [settingsSubPage, setSettingsSubPage] = useState<SettingsSubPage>(() => {
    if (typeof window !== 'undefined') {
      const sub = new URLSearchParams(window.location.search).get('open_settings');
      if (sub === 'google_drive' || sub === 'cloud_sync') return sub;
    }
    return 'member_list';
  });
  const [isSettingsPopupOpen, setIsSettingsPopupOpen] = useState<boolean>(false);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('monthly');
  const [isReportsPopupOpen, setIsReportsPopupOpen] = useState<boolean>(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth);
  const [reportScope, setReportScope] = useState<ReportScope>('selected_month');
  const [memberQueryCode, setMemberQueryCode] = useState<string>('');
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudError, setCloudError] = useState<string>('');
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  // Persisted Google Drive OAuth token state across reloads until explicit disconnect
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveBusy, setDriveBusy] = useState<boolean>(false);
  const [driveSyncing, setDriveSyncing] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string>('');
  const [drivePrefs, setDrivePrefs] = useState<DriveBackupPrefs>(loadDrivePrefs);
  const [preferredCloudEmail, setPreferredCloudEmail] = useState<string>(() => {
    try {
      const saved = (localStorage.getItem(CLOUD_EMAIL_HINT_KEY) || '').trim();
      return saved || DEFAULT_CLOUD_SYNC_EMAIL;
    } catch {
      return DEFAULT_CLOUD_SYNC_EMAIL;
    }
  });
  const [cloudRefreshNonce, setCloudRefreshNonce] = useState<number>(0);
  const [lastCloudSyncAtMs, setLastCloudSyncAtMs] = useState<number>(0);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() =>
    loadBooleanPref(AUTO_SYNC_KEY, true)
  );
  const [autoAppUpdateEnabled, setAutoAppUpdateEnabled] = useState<boolean>(() =>
    loadBooleanPref(AUTO_APP_UPDATE_KEY, true)
  );
  const [apkBridgeReturnUrl, setApkBridgeReturnUrl] = useState<string>('');
  const [sheetAdjResetNonce, setSheetAdjResetNonce] = useState<number>(0);
  const [hasPreResetBackup] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(PRE_RESET_BACKUP_KEY));
    } catch {
      return false;
    }
  });
  const isApkAuthBridge = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('apk_auth') === '1';
  }, []);

  const isMobileApk = useMemo(() => isMobileApkRuntime(), []);

  // Persistent auto-login session (Website => Admin only, Mobile APK => Member & Admin)
  const initialSession = useMemo(
    () => loadSavedSession(isMobileApk),
    [isMobileApk]
  );
  const [appViewMode, setAppViewMode] = useState<'admin' | 'member' | 'login'>(() =>
    initialSession ? initialSession.role : 'login'
  );
  const [showApkAdminSwitch, setShowApkAdminSwitch] = useState<boolean>(false);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(() =>
    initialSession?.role === 'member' ? initialSession.memberId || null : null
  );
  const [savedMemberSnapshot, setSavedMemberSnapshot] = useState<Member | null>(() =>
    initialSession?.role === 'member' ? initialSession.memberSnapshot || null : null
  );
  const [pendingDeleteAction, setPendingDeleteAction] = useState<{
    title: string;
    description: string;
    execute: () => Promise<void>;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const [popup, setPopup] = useState<PopupPayload | null>(null);
  const popupSeqRef = useRef(0);
  const showPopup = useCallback(
    (title: string, message?: string, variant: PopupVariant = 'success', durationMs = 1500) => {
      popupSeqRef.current += 1;
      setPopup({ id: popupSeqRef.current, title, message, variant, durationMs });
    },
    []
  );

  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const appStateRef = useRef<DepotAppState>(appState);
  appStateRef.current = appState;
  const autoSyncEnabledRef = useRef<boolean>(autoSyncEnabled);
  autoSyncEnabledRef.current = autoSyncEnabled;
  const drivePrefsRef = useRef<DriveBackupPrefs>(drivePrefs);
  drivePrefsRef.current = drivePrefs;
  const autoLinkedUidRef = useRef<string | null>(null);
  const lastDriveFingerprintRef = useRef<string>('');
  const driveInitialCheckedRef = useRef<boolean>(false);

  const persistState = useCallback(
    (updater: (prev: DepotAppState) => DepotAppState, options?: { fromCloud?: boolean }) => {
      if (
        !options?.fromCloud &&
        (!cloudUserRef.current ||
          !autoSyncEnabledRef.current ||
          (typeof navigator !== 'undefined' && !navigator.onLine))
      ) {
        try {
          localStorage.setItem(DIRTY_CLOUD_SYNC_KEY, '1');
        } catch {
          // Ignore storage errors
        }
      }
      setAppState((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota errors
        }
        return next;
      });
    },
    []
  );

  const requestAdminDeleteConfirm = useCallback(
    (title: string, description: string, execute: () => Promise<void>): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        setPendingDeleteAction((prev) => {
          if (prev) prev.resolve(false);
          return { title, description, execute, resolve };
        });
      });
    },
    []
  );

  const handleUpdateVoicePrefs = useCallback((next: VoiceCallCenterPrefs) => {
    setVoicePrefs(next);
    try {
      localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  const handleToggleAutoSync = useCallback((enabled: boolean) => {
    setAutoSyncEnabled(enabled);
    try {
      localStorage.setItem(AUTO_SYNC_KEY, String(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const handleToggleAutoAppUpdate = useCallback((enabled: boolean) => {
    setAutoAppUpdateEnabled(enabled);
    try {
      localStorage.setItem(AUTO_APP_UPDATE_KEY, String(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const handleCheckAppUpdate = useCallback(async (): Promise<
    'updated' | 'up_to_date' | 'unavailable'
  > => {
    if (typeof window !== 'undefined' && typeof window.__checkDepotAppUpdate === 'function') {
      return window.__checkDepotAppUpdate();
    }
    return 'unavailable';
  }, []);

  // Read ?member=CODE URL query param (only used in Mobile APK)
  useEffect(() => {
    if (!isMobileApk) return;
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('member') || '').trim();
    if (code) setMemberQueryCode(code);
  }, [isMobileApk]);

  // Register Android WebView hydration & layout bridges
  useEffect(() => {
    window.__hisabSetLayoutMode = (mode) => {
      applyViewportLayoutMode(mode === 'website' ? 'website' : 'mobile');
    };

    window.__hisabHydrateFromAndroid = (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (typeof payload.preferMobileLayout === 'boolean') {
        applyViewportLayoutMode(payload.preferMobileLayout ? 'mobile' : 'website');
      }
      const queryCode = String(payload.session?.memberCode || '').trim();
      if (queryCode && isMobileApk) {
        setMemberQueryCode(queryCode);
      }

      if (payload.session?.role) {
        const sessionRole = payload.session.role.trim().toUpperCase();
        if (sessionRole === 'ADMIN') {
          saveAppSession({ role: 'admin' });
          setActiveMemberId(null);
          setShowApkAdminSwitch(false);
          setAppViewMode('admin');
        } else if (sessionRole === 'MEMBER' && isMobileApk) {
          const memberList = Array.isArray(payload.members) ? payload.members : [];
          const targetId =
            payload.session.memberId ||
            memberList.find(
              (m) =>
                queryCode &&
                (m.code || '').trim().toLowerCase() === queryCode.toLowerCase()
            )?.id ||
            '';
          if (targetId) {
            saveAppSession({ role: 'member', memberId: targetId });
            setActiveMemberId(targetId);
            setShowApkAdminSwitch(false);
            setAppViewMode('member');
          }
        }
      }

      // Skip overwriting live Firestore data when cloud sync is actively signed in
      const isLocalAssetHost =
        typeof window !== 'undefined' && window.location.hostname === 'appassets.local';
      if (cloudUserRef.current && !isLocalAssetHost) return;

      persistState((prev) => {
        const nextMembers = Array.isArray(payload.members)
          ? payload.members.map((m) => ({
              ...m,
              zone: m.zone || m.depot || '',
              active: m.active ?? m.isActive ?? true,
              isActive: m.isActive ?? m.active ?? true,
            }))
          : prev.members;

        return {
          ...prev,
          transactions: Array.isArray(payload.transactions)
            ? payload.transactions
            : prev.transactions,
          members: nextMembers,
          memberTakaJoma: Array.isArray(payload.memberTakaJoma)
            ? payload.memberTakaJoma
            : prev.memberTakaJoma,
          monthlySales: Array.isArray(payload.monthlySales)
            ? payload.monthlySales
            : prev.monthlySales,
          adminAuth: payload.adminAuth
            ? {
                loginId: String(payload.adminAuth.loginId || prev.adminAuth.loginId || 'rangpur'),
                passwordHash: String(
                  payload.adminAuth.passwordHash ?? prev.adminAuth.passwordHash ?? ''
                ),
                defaultPassword:
                  typeof payload.adminAuth.defaultPassword === 'boolean'
                    ? payload.adminAuth.defaultPassword
                    : prev.adminAuth.defaultPassword,
              }
            : prev.adminAuth,
        };
      });
    };

    return () => {
      delete window.__hisabHydrateFromAndroid;
      delete window.__hisabSetLayoutMode;
    };
  }, [persistState]);

  // Firebase Auth & Firestore Live Sync
  useEffect(() => {
    let active = true;
    const unsubAuth = subscribeAuthUser((user, accessToken) => {
      if (!active) return;
      setCloudUser(user);
      if (accessToken) {
        setDriveAccessToken(accessToken);
      }
      if (user) {
        setCloudError('');
        setDriveError('');
      }
    });

    const unsubCapacitorAuth = setupCapacitorGoogleAuthListener(
      (user) => {
        if (!active) return;
        setCloudUser(user);
        const token = getDriveAccessToken();
        if (token) {
          driveInitialCheckedRef.current = false;
          setDriveAccessToken(token);
          setDrivePrefs((prev) => {
            const next: DriveBackupPrefs = {
              ...prev,
              driveConnected: true,
              autoBackupEnabled: prev.autoBackupEnabled !== false,
              driveEmail: user.email || prev.driveEmail,
            };
            try {
              localStorage.setItem(DRIVE_PREFS_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage errors
            }
            return next;
          });
        }
        setCloudError('');
        setDriveError('');
        setCloudBusy(false);
        setDriveBusy(false);
      },
      (err) => {
        if (!active) return;
        setCloudBusy(false);
        setDriveBusy(false);
        setCloudError(extractCloudErrorMessage(err, 'Google Sign-In failed in mobile app.'));
      }
    );

    void consumeGoogleRedirectResult().then(({ user, accessToken, apkDeepLinkUrl, error }) => {
      if (!active) return;
      if (apkDeepLinkUrl && isApkAuthBridge) {
        setApkBridgeReturnUrl(apkDeepLinkUrl);
        window.location.href = apkDeepLinkUrl;
        return;
      }
      if (user) {
        setCloudUser(user);
        if (accessToken) {
          driveInitialCheckedRef.current = false;
          setDriveAccessToken(accessToken);
          setDrivePrefs((prev) => {
            const next: DriveBackupPrefs = {
              ...prev,
              driveConnected: true,
              autoBackupEnabled: prev.autoBackupEnabled !== false,
              driveEmail: user.email || prev.driveEmail,
            };
            try {
              localStorage.setItem(DRIVE_PREFS_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage errors
            }
            return next;
          });
        }
        setCloudError('');
        setDriveError('');
      } else if (error) {
        const firebaseErr = error as { code?: string; message?: string };
        if (firebaseErr?.code === 'auth/unauthorized-domain') {
          setCloudError(
            `Google Sign-In is blocked on "${window.location.hostname}" because it is not listed under Firebase Authorized domains.`
          );
        } else if (
          firebaseErr?.code === 'auth/access-denied' ||
          firebaseErr?.code === 'auth/unauthorized-client'
        ) {
          setCloudError(
            'Access blocked: This project is in Google OAuth Testing mode. Open Google Cloud Audience below and click "Publish App" (or add the Gmail under Test users) so any Gmail can sign in.'
          );
        } else {
          setCloudError(
            firebaseErr?.message || 'Google Sign-In redirect failed. Please try again.'
          );
        }
      }
    });

    return () => {
      active = false;
      unsubAuth();
      unsubCapacitorAuth();
    };
  }, [isApkAuthBridge]);

  useEffect(() => {
    if (!cloudUser || !autoSyncEnabled) return;
    let cancelled = false;
    let detach: (() => void) | null = null;

    const startSync = async () => {
      try {
        const cloudHasData = await hasAnyCloudDepotData(cloudUser.uid);
        if (cancelled) return;
        const hasDirtyLocal = loadBooleanPref(DIRTY_CLOUD_SYNC_KEY, false);
        if ((!cloudHasData && hasLocalDepotData(appStateRef.current)) || hasDirtyLocal) {
          await pushAllLocalStateToCloud(cloudUser.uid, appStateRef.current);
          try {
            localStorage.removeItem(DIRTY_CLOUD_SYNC_KEY);
          } catch {
            // Ignore
          }
        }
      } catch {
        // Proceed with attaching listeners
      }
      if (cancelled) return;

      detach = attachDepotCloudListeners(cloudUser.uid, {
        onTransactions: (transactions) => {
          setCloudError('');
          setLastCloudSyncAtMs(Date.now());
          persistState((prev) => ({ ...prev, transactions }), { fromCloud: true });
        },
        onMembers: (members) => {
          setCloudError('');
          setLastCloudSyncAtMs(Date.now());
          persistState(
            (prev) => {
              const existingById = new Map(prev.members.map((m) => [m.id, m]));
              const existingByCode = new Map(
                prev.members
                  .filter((m) => m.code && m.code.trim())
                  .map((m) => [m.code.trim().toLowerCase(), m])
              );
              const mergedMembers = members.map((incoming) => {
                const localMatch =
                  existingById.get(incoming.id) ||
                  (incoming.code ? existingByCode.get(incoming.code.trim().toLowerCase()) : undefined);
                if (!localMatch) return incoming;
                return {
                  ...localMatch,
                  ...incoming,
                  market: incoming.market || localMatch.market || '',
                  role: incoming.role || localMatch.role || '',
                  joiningDate: incoming.joiningDate || localMatch.joiningDate || '',
                  zone: incoming.zone || incoming.depot || localMatch.zone || localMatch.depot || '',
                  active:
                    incoming.active ??
                    incoming.isActive ??
                    localMatch.active ??
                    localMatch.isActive ??
                    true,
                };
              });
              return { ...prev, members: mergedMembers };
            },
            { fromCloud: true }
          );
        },
        onTakaJoma: (memberTakaJoma) => {
          setCloudError('');
          setLastCloudSyncAtMs(Date.now());
          persistState((prev) => ({ ...prev, memberTakaJoma }), { fromCloud: true });
        },
        onMonthlySales: (monthlySales) => {
          setCloudError('');
          setLastCloudSyncAtMs(Date.now());
          persistState(
            (prev) => {
              const prevById = new Map(prev.monthlySales.map((s) => [s.id, s]));
              const prevByCodeMonth = new Map(
                prev.monthlySales
                  .filter((s) => s.code && s.yearMonth)
                  .map((s) => [`${s.yearMonth}:${s.code.trim().toLowerCase()}`, s])
              );
              const mergedSales = monthlySales.map((incoming) => {
                const localMatch =
                  prevById.get(incoming.id) ||
                  (incoming.code
                    ? prevByCodeMonth.get(
                        `${incoming.yearMonth}:${incoming.code.trim().toLowerCase()}`
                      )
                    : undefined);
                if (!localMatch) return incoming;
                return {
                  ...localMatch,
                  ...incoming,
                  designation: incoming.designation || localMatch.designation || '',
                  area: incoming.area || localMatch.area || '',
                  market: incoming.market || localMatch.market || '',
                  zone: incoming.zone || localMatch.zone || '',
                };
              });
              return { ...prev, monthlySales: mergedSales };
            },
            { fromCloud: true }
          );
        },
        onAppConfig: (docs) => {
          setLastCloudSyncAtMs(Date.now());
          const authDoc = docs.find((d) => d.id === 'admin_auth');
          const linkDoc = docs.find((d) => d.id === 'member_app_link');
          const payDoc = docs.find((d) => d.id === 'online_payment');
          const driveDoc = docs.find((d) => d.id === 'drive_backup');

          if (driveDoc) {
            setDrivePrefs((prev) => {
              const cloudTime = Number(driveDoc.lastBackupAtMs) || 0;
              const shouldAdoptCloudMeta = cloudTime > (prev.lastBackupAtMs || 0);
              const next: DriveBackupPrefs = {
                ...prev,
                driveEmail:
                  prev.driveEmail ||
                  (typeof driveDoc.driveEmail === 'string' ? driveDoc.driveEmail : ''),
                lastFileId:
                  shouldAdoptCloudMeta && typeof driveDoc.driveFileId === 'string'
                    ? driveDoc.driveFileId
                    : prev.lastFileId ||
                      (typeof driveDoc.driveFileId === 'string' ? driveDoc.driveFileId : ''),
                lastBackupAtMs: shouldAdoptCloudMeta ? cloudTime : prev.lastBackupAtMs,
                lastBackupSummary:
                  shouldAdoptCloudMeta && typeof driveDoc.lastBackupSummary === 'string'
                    ? driveDoc.lastBackupSummary
                    : prev.lastBackupSummary,
              };
              try {
                localStorage.setItem(DRIVE_PREFS_KEY, JSON.stringify(next));
              } catch {
                // Ignore
              }
              return next;
            });
          }

          // Auto-register public live website URL into appConfig/member_app_link when empty
          // or still pointing to a temporary dev host (never overwrite with ais-dev-)
          const liveUrl = getLiveWebsiteBaseUrl();
          const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
          const isPublicWebHost =
            typeof window !== 'undefined' &&
            window.location.protocol === 'https:' &&
            hostname !== 'appassets.local' &&
            !hostname.startsWith('ais-dev-');
          const remoteLinkUrl =
            linkDoc && typeof linkDoc.downloadUrl === 'string' ? linkDoc.downloadUrl.trim() : '';
          if (
            isPublicWebHost &&
            autoLinkedUidRef.current !== cloudUser.uid &&
            (!remoteLinkUrl || remoteLinkUrl.includes('ais-dev-'))
          ) {
            autoLinkedUidRef.current = cloudUser.uid;
            void writeCloudMemberAppLink(cloudUser.uid, liveUrl).catch(() => {
              // Non-blocking background auto-link
            });
          }

          persistState(
            (prev) => {
              let nextOnlinePayment = prev.onlinePaymentConfig;
              if (payDoc) {
                let parsedAccounts: OnlinePaymentAccount[] = prev.onlinePaymentConfig.accounts;
                if (typeof payDoc.accountsJson === 'string' && payDoc.accountsJson.trim()) {
                  try {
                    const rawList = JSON.parse(payDoc.accountsJson);
                    if (Array.isArray(rawList)) {
                      parsedAccounts = rawList;
                    }
                  } catch {
                    // Keep existing accounts if JSON is malformed
                  }
                }
                nextOnlinePayment = {
                  isOnlinePaymentEnabled:
                    typeof payDoc.onlinePaymentEnabled === 'boolean'
                      ? payDoc.onlinePaymentEnabled
                      : prev.onlinePaymentConfig.isOnlinePaymentEnabled,
                  accounts: parsedAccounts,
                };
              }

              return {
                ...prev,
                adminAuth:
                  authDoc &&
                  typeof authDoc.loginId === 'string' &&
                  typeof authDoc.passwordHash === 'string'
                    ? {
                        loginId: authDoc.loginId,
                        passwordHash: authDoc.passwordHash,
                        defaultPassword: Boolean(authDoc.defaultPassword),
                      }
                    : prev.adminAuth,
                memberAppDownloadUrl: remoteLinkUrl || prev.memberAppDownloadUrl || liveUrl,
                onlinePaymentConfig: nextOnlinePayment,
              };
            },
            { fromCloud: true }
          );
        },
        onError: (msg) => setCloudError(msg),
      });
    };

    void startSync();

    return () => {
      cancelled = true;
      if (detach) detach();
    };
  }, [cloudUser, autoSyncEnabled, cloudRefreshNonce, persistState]);

  // Cross-tab localStorage sync + foreground/online resume flush (never logs out or tears down live listeners)
  useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key !== STORAGE_STATE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        setAppState((prev) => ({
          ...prev,
          ...parsed,
          onlinePaymentConfig: parsed.onlinePaymentConfig || prev.onlinePaymentConfig,
          adminAuth: {
            ...prev.adminAuth,
            ...(parsed.adminAuth || {}),
          },
        }));
      } catch {
        // Ignore malformed storage payload
      }
    };

    const handleResumeSync = () => {
      if (autoAppUpdateEnabled) {
        void handleCheckAppUpdate();
      }
      if (isMobileApk && autoSyncEnabled && cloudUserRef.current) {
        setCloudRefreshNonce((n) => n + 1);
      }
      if (autoSyncEnabled && cloudUserRef.current && loadBooleanPref(DIRTY_CLOUD_SYNC_KEY, false)) {
        void pushAllLocalStateToCloud(cloudUserRef.current.uid, appStateRef.current)
          .then(() => {
            try {
              localStorage.removeItem(DIRTY_CLOUD_SYNC_KEY);
            } catch {
              // Ignore
            }
            setLastCloudSyncAtMs(Date.now());
          })
          .catch(() => {});
      }
      if (drivePrefsRef.current.driveConnected && !getDriveAccessToken()) {
        void refreshDriveAccessTokenSilently(
          drivePrefsRef.current.driveEmail || cloudUserRef.current?.email || undefined
        ).then((fresh) => {
          if (fresh) {
            setDriveAccessToken(fresh);
          }
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleResumeSync();
      }
    };

    window.addEventListener('storage', handleStorageSync);
    window.addEventListener('online', handleResumeSync);
    document.addEventListener('visibilitychange', handleVisibility);

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          handleResumeSync();
        }
      }).then((h) => {
        appStateHandle = h;
      });
    }

    return () => {
      window.removeEventListener('storage', handleStorageSync);
      window.removeEventListener('online', handleResumeSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (appStateHandle) {
        void appStateHandle.remove().catch(() => {});
      }
    };
  }, [autoSyncEnabled, autoAppUpdateEnabled, handleCheckAppUpdate, isMobileApk]);

  // Calculations
  const netSummary = useMemo(
    () =>
      calculateDepotNetSummary(
        appState.members,
        appState.monthlySales,
        appState.memberTakaJoma,
        selectedMonth,
        reportScope
      ),
    [appState.members, appState.monthlySales, appState.memberTakaJoma, selectedMonth, reportScope]
  );

  const accountsBreakdown = useMemo(
    () => buildAccountsBreakdown(appState.transactions, appState.memberTakaJoma),
    [appState.transactions, appState.memberTakaJoma]
  );

  const pendingDepositCount = useMemo(
    () =>
      appState.memberTakaJoma.filter(
        (d) => (d.approvalStatus || '').toUpperCase() === 'PENDING'
      ).length,
    [appState.memberTakaJoma]
  );

  const handleNavigate = useCallback(
    (tab: PortalTab, subPage?: SettingsSubPage, nextReportCategory?: ReportCategory) => {
      if (tab === 'settings' && (!subPage || subPage === 'main')) {
        setIsReportsPopupOpen(false);
        setIsSettingsPopupOpen(true);
        return;
      }
      if (tab === 'reports' && !nextReportCategory) {
        setIsSettingsPopupOpen(false);
        setIsReportsPopupOpen(true);
        return;
      }
      setIsSettingsPopupOpen(false);
      setIsReportsPopupOpen(false);
      setActiveTab(tab);
      if (tab === 'settings') {
        setSettingsSubPage(subPage || 'member_list');
      }
      if (tab === 'reports' && nextReportCategory) {
        setReportCategory(nextReportCategory);
      }
    },
    []
  );

  // Handlers
  const handleSaveMember = async (memberInput: Omit<Member, 'id'>, editingId?: string) => {
    const cleanCode = normalizeMemberCode(memberInput.code);
    const codeErr = validateMemberCode(cleanCode, appStateRef.current.members, {
      excludeMemberId: editingId,
      adminLoginId: appStateRef.current.adminAuth.loginId,
    });
    if (codeErr) {
      throw new Error(codeErr);
    }

    if (editingId) {
      let updatedMember: Member | undefined;
      let oldCodeLower = '';
      const updatedSalesRecords: MonthlySalesRecord[] = [];
      const updatedDeposits: MemberTakaJoma[] = [];

      persistState((prev) => {
        const existing = prev.members.find((m) => m.id === editingId);
        oldCodeLower = normalizeMemberCode(existing?.code).toLowerCase();
        const codeChanged = Boolean(oldCodeLower && oldCodeLower !== cleanCode.toLowerCase());

        const nextMembers = prev.members.map((m) => {
          if (m.id !== editingId) return m;
          const nextIsDefault =
            memberInput.isDefaultPassword !== undefined
              ? memberInput.isDefaultPassword
              : m.isDefaultPassword;
          const nextPasswordHash =
            memberInput.passwordHash !== undefined
              ? memberInput.passwordHash
              : nextIsDefault
                ? ''
                : m.passwordHash;
          updatedMember = {
            ...m,
            ...memberInput,
            code: cleanCode,
            passwordHash: nextPasswordHash,
            isDefaultPassword: nextIsDefault,
            id: m.id,
            createdAtMs: m.createdAtMs || Date.now(),
          };
          return updatedMember;
        });

        const nextSales = codeChanged
          ? prev.monthlySales.map((s) => {
              if (normalizeMemberCode(s.code).toLowerCase() === oldCodeLower) {
                const patched = { ...s, code: cleanCode, updatedAtMs: Date.now() };
                updatedSalesRecords.push(patched);
                return patched;
              }
              return s;
            })
          : prev.monthlySales;

        const nextDeposits = codeChanged
          ? prev.memberTakaJoma.map((d) => {
              const matchesMember =
                d.memberId === editingId ||
                normalizeMemberCode(d.code).toLowerCase() === oldCodeLower;
              if (matchesMember) {
                const patched = { ...d, code: cleanCode };
                updatedDeposits.push(patched);
                return patched;
              }
              return d;
            })
          : prev.memberTakaJoma;

        return {
          ...prev,
          members: nextMembers,
          monthlySales: nextSales,
          memberTakaJoma: nextDeposits,
        };
      });

      const activeUid = cloudUserRef.current?.uid;
      if (activeUid && updatedMember) {
        const memberToSync = updatedMember;
        const salesToSync = [...updatedSalesRecords];
        const depsToSync = [...updatedDeposits];
        void (async () => {
          try {
            await writeCloudMember(activeUid, memberToSync);
            await Promise.allSettled([
              ...salesToSync.map((rec) => writeCloudMonthlySales(activeUid, rec)),
              ...depsToSync.map((dep) => writeCloudTakaJoma(activeUid, dep)),
            ]);
          } catch (err) {
            setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
          }
        })();
      }
      showPopup(
        'Updated Successfully!',
        `${updatedMember?.name || memberInput.name || 'Member'} info has been updated.`,
        'edit'
      );
      return;
    }

    const newMember: Member = {
      ...memberInput,
      code: cleanCode,
      passwordHash: memberInput.passwordHash || '',
      isDefaultPassword:
        memberInput.isDefaultPassword ?? !(memberInput.passwordHash && memberInput.passwordHash.length > 0),
      id: `web_m_${Date.now()}`,
      createdAtMs: Date.now(),
    };
    persistState((prev) => ({ ...prev, members: [...prev.members, newMember] }));
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudMember(activeUid, newMember);
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
        }
      })();
    }
    showPopup(
      'Member Added!',
      `${newMember.name || 'Member'}${newMember.code ? ` (${newMember.code})` : ''} saved successfully.`,
      'success'
    );
  };

  const handleBulkSaveMembers = async (importedMembers: Array<Omit<Member, 'id'>>) => {
    const syncedList: Member[] = [];
    const now = Date.now();
    persistState((prev) => {
      const next = [...prev.members];
      importedMembers.forEach((item, idx) => {
        const normCode = (item.code || '').trim().toLowerCase();
        const normName = (item.name || '').trim().toLowerCase();
        const existingIdx = next.findIndex((m) => {
          if (normCode && (m.code || '').trim().toLowerCase() === normCode) return true;
          if (!normCode && normName && (m.name || '').trim().toLowerCase() === normName) return true;
          return false;
        });

        if (existingIdx >= 0) {
          const existing = next[existingIdx];
          const updated: Member = {
            ...existing,
            ...item,
            id: existing.id,
            createdAtMs: existing.createdAtMs || now,
          };
          next[existingIdx] = updated;
          syncedList.push(updated);
        } else {
          const created: Member = {
            ...item,
            id: `web_m_${now}_${idx}`,
            createdAtMs: now + idx,
          };
          next.push(created);
          syncedList.push(created);
        }
      });
      return { ...prev, members: next };
    });

    if (cloudUser) {
      for (const m of syncedList) {
        try {
          await writeCloudMember(cloudUser.uid, m);
        } catch {
          // Continue bulk member sync
        }
      }
    }
    showPopup(
      'Import Successful!',
      `${syncedList.length} member${syncedList.length === 1 ? '' : 's'} imported successfully.`,
      'success'
    );
  };

  const handleToggleMemberActive = async (id: string) => {
    let updated: Member | undefined;
    persistState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== id) return m;
        const nextActive = !(m.active ?? m.isActive ?? true);
        updated = { ...m, active: nextActive, isActive: nextActive };
        return updated;
      }),
    }));
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid && updated) {
      const memberToSync = updated;
      void (async () => {
        try {
          await writeCloudMember(activeUid, memberToSync);
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Cloud member update failed.'));
        }
      })();
    }
    if (updated) {
      showPopup(
        updated.active ? 'Member Activated!' : 'Member Deactivated!',
        `${updated.name || 'Member'} status updated.`,
        'edit'
      );
    }
  };

  const handleDeleteMember = async (id: string) => {
    const target = appStateRef.current.members.find((m) => m.id === id);
    const label = target
      ? `${target.name || 'Member'}${target.code ? ` (Code: ${target.code})` : ''}`
      : 'this member';
    await requestAdminDeleteConfirm(
      'Delete Member',
      `Are you sure you want to delete ${label}?`,
      async () => {
        persistState((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== id),
        }));
        showPopup('Deleted Successfully!', `${label} has been deleted.`, 'delete');
        const activeUid = cloudUserRef.current?.uid;
        if (activeUid) {
          void (async () => {
            try {
              await deleteCloudMember(activeUid, id);
            } catch (err) {
              setCloudError(extractCloudErrorMessage(err, 'Cloud delete member failed.'));
            }
          })();
        }
      }
    );
  };

  const handleAddTransaction = async (txInput: Omit<HisabTransaction, 'id'>) => {
    const newTx: HisabTransaction = {
      ...txInput,
      id: `web_tx_${Date.now()}`,
      userId: txInput.userId || 'local_rafiqul',
      createdAtMs: Date.now(),
    };
    persistState((prev) => ({ ...prev, transactions: [newTx, ...prev.transactions] }));
    showPopup(
      'Submitted Successfully!',
      `${newTx.type === 'expense' ? 'Expense' : 'Income'} entry of ৳${(Number(newTx.amount) || 0).toLocaleString('en-IN')} added.`,
      'success'
    );
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudTransaction(activeUid, newTx);
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
        }
      })();
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    const target = appStateRef.current.transactions.find((t) => t.id === id);
    const amountLabel = target ? `৳${(Number(target.amount) || 0).toLocaleString('en-IN')}` : '';
    const desc = target
      ? `Delete ledger entry: ${target.category || target.note || 'Transaction'}${amountLabel ? ` (${amountLabel})` : ''}?`
      : 'Delete this ledger entry?';
    await requestAdminDeleteConfirm('Delete Ledger Entry', desc, async () => {
      persistState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
      showPopup('Deleted Successfully!', 'Ledger entry removed.', 'delete');
      const activeUid = cloudUserRef.current?.uid;
      if (activeUid) {
        void (async () => {
          try {
            await deleteCloudTransaction(activeUid, id);
          } catch (err) {
            setCloudError(extractCloudErrorMessage(err, 'Cloud transaction delete failed.'));
          }
        })();
      }
    });
  };

  const handleSubmitDeposit = async (depInput: Omit<MemberTakaJoma, 'id'>) => {
    const newDep: MemberTakaJoma = {
      ...depInput,
      id: `web_dep_${Date.now()}`,
    };
    const isApproved = (newDep.approvalStatus || '').toUpperCase() === 'APPROVED';
    const linkedTx = isApproved ? buildTransactionFromDeposit(newDep) : null;
    const validLinkedTx = linkedTx && linkedTx.amount > 0 ? linkedTx : null;

    persistState((prev) => ({
      ...prev,
      memberTakaJoma: [...prev.memberTakaJoma, newDep],
      transactions: validLinkedTx
        ? [validLinkedTx, ...prev.transactions.filter((t) => t.id !== validLinkedTx.id)]
        : prev.transactions,
    }));

    const activeCloudUser = cloudUserRef.current;
    if (activeCloudUser) {
      void (async () => {
        try {
          await writeCloudTakaJoma(activeCloudUser.uid, newDep);
          if (validLinkedTx) {
            await writeCloudTransaction(activeCloudUser.uid, validLinkedTx);
          }
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud deposit failed.'));
        }
      })();
    }
    showPopup(
      'Submitted Successfully!',
      `${newDep.name || 'Deposit'} — ৳${(Number(newDep.amount) || 0).toLocaleString('en-IN')} submitted.`,
      'success'
    );
  };

  const handleUpdateDepositStatus = async (id: string, nextStatus: TakaJomaStatus) => {
    const currentDep = appStateRef.current.memberTakaJoma.find((d) => d.id === id);
    const linkedTxId = `taka_joma_${id}`;
    const hadLinkedTx = appStateRef.current.transactions.some((t) => t.id === linkedTxId);
    const linkedTx =
      nextStatus === 'APPROVED' && currentDep
        ? buildTransactionFromDeposit({
            ...currentDep,
            approvalStatus: 'APPROVED',
            reviewedAtMs: Date.now(),
          })
        : null;
    const validLinkedTx = linkedTx && linkedTx.amount > 0 ? linkedTx : null;

    persistState((prev) => {
      const nextDeposits = prev.memberTakaJoma.map((d) =>
        d.id === id ? { ...d, approvalStatus: nextStatus, reviewedAtMs: Date.now() } : d
      );
      let nextTransactions = prev.transactions;
      if (nextStatus === 'APPROVED' && validLinkedTx) {
        nextTransactions = [
          validLinkedTx,
          ...prev.transactions.filter((t) => t.id !== linkedTxId),
        ];
      } else if (nextStatus === 'REJECTED') {
        nextTransactions = prev.transactions.filter((t) => t.id !== linkedTxId);
      }
      return {
        ...prev,
        memberTakaJoma: nextDeposits,
        transactions: nextTransactions,
      };
    });

    showPopup(
      nextStatus === 'APPROVED'
        ? 'Approved!'
        : nextStatus === 'REJECTED'
          ? 'Rejected!'
          : 'Status Updated!',
      `${currentDep?.name || 'Deposit'} marked as ${nextStatus.toLowerCase()}.`,
      nextStatus === 'APPROVED' ? 'success' : nextStatus === 'REJECTED' ? 'delete' : 'edit'
    );
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await updateCloudTakaJomaStatus(activeUid, id, nextStatus);
          if (nextStatus === 'APPROVED' && validLinkedTx) {
            await writeCloudTransaction(activeUid, validLinkedTx);
          } else if (nextStatus === 'REJECTED' && hadLinkedTx) {
            await deleteCloudTransaction(activeUid, linkedTxId);
          }
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Could not update deposit status in cloud.'));
        }
      })();
    }
  };

  const handleUpdateDeposit = async (
    id: string,
    patch: {
      date?: string;
      code?: string;
      name?: string;
      bankName?: string;
      amount?: number;
      note?: string;
    }
  ) => {
    const existing = appStateRef.current.memberTakaJoma.find((d) => d.id === id);
    if (!existing) return;

    const nextCode = patch.code !== undefined ? patch.code.trim() : existing.code || '';
    const nextCodeKey = normalizeCodeKey(nextCode);
    const matchedMember = nextCodeKey
      ? appStateRef.current.members.find((m) => normalizeCodeKey(m.code) === nextCodeKey)
      : undefined;
    const matchedSale =
      !matchedMember && nextCodeKey
        ? appStateRef.current.monthlySales.find((s) => normalizeCodeKey(s.code) === nextCodeKey)
        : undefined;

    const nextName =
      matchedMember?.name ||
      matchedSale?.name ||
      (patch.name !== undefined ? patch.name.trim() : existing.name) ||
      existing.name;
    const nextDepot =
      matchedMember?.depot ||
      matchedMember?.zone ||
      matchedSale?.zone ||
      existing.depot ||
      'Rangpur Depot';
    const nextDesignation =
      matchedMember?.designation || matchedSale?.designation || existing.designation || '';
    const nextArea = matchedMember?.area || matchedSale?.area || existing.area || '';
    const nextMemberId = matchedMember?.id || (nextCodeKey ? 'admin_manual' : existing.memberId);

    const updatedDep: MemberTakaJoma = {
      ...existing,
      memberId: nextMemberId,
      code: matchedMember?.code || matchedSale?.code || nextCode,
      name: nextName,
      depot: nextDepot,
      designation: nextDesignation,
      area: nextArea,
      date: patch.date !== undefined ? patch.date.trim() || existing.date : existing.date,
      bankName:
        patch.bankName !== undefined
          ? patch.bankName.trim() || existing.bankName
          : existing.bankName,
      amount:
        patch.amount !== undefined && Number.isFinite(patch.amount)
          ? Math.max(0, patch.amount)
          : existing.amount,
      note: patch.note !== undefined ? patch.note.trim() : existing.note,
      reviewedAtMs: Date.now(),
    };

    const isApproved = (updatedDep.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED';
    const linkedTxId = `taka_joma_${id}`;
    const linkedTx = isApproved ? buildTransactionFromDeposit(updatedDep) : null;
    const validLinkedTx = linkedTx && linkedTx.amount > 0 ? linkedTx : null;

    persistState((prev) => ({
      ...prev,
      memberTakaJoma: prev.memberTakaJoma.map((d) => (d.id === id ? updatedDep : d)),
      transactions: validLinkedTx
        ? prev.transactions.some((t) => t.id === linkedTxId)
          ? prev.transactions.map((t) => (t.id === linkedTxId ? validLinkedTx : t))
          : [validLinkedTx, ...prev.transactions]
        : prev.transactions.filter((t) => t.id !== linkedTxId),
    }));

    showPopup(
      'Updated Successfully!',
      `${updatedDep.name || 'Deposit'} — ৳${(Number(updatedDep.amount) || 0).toLocaleString('en-IN')} updated.`,
      'edit'
    );
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudTakaJoma(activeUid, updatedDep);
          if (validLinkedTx) {
            await writeCloudTransaction(activeUid, validLinkedTx);
          } else {
            await deleteCloudTransaction(activeUid, linkedTxId).catch(() => {});
          }
        } catch (err) {
          setCloudError(
            extractCloudErrorMessage(err, 'Saved locally; cloud deposit update failed.')
          );
        }
      })();
    }
  };

  const handleDeleteDeposit = async (id: string) => {
    const target = appStateRef.current.memberTakaJoma.find((d) => d.id === id);
    const amountLabel = target ? `৳${(Number(target.amount) || 0).toLocaleString('en-IN')}` : '';
    const desc = target
      ? `Delete deposit entry: ${target.name || 'Member'}${target.code ? ` (${target.code})` : ''}${amountLabel ? ` — ${amountLabel}` : ''}?`
      : 'Delete this deposit entry?';
    await requestAdminDeleteConfirm('Delete Deposit Entry', desc, async () => {
      const linkedTxId = `taka_joma_${id}`;
      const hadLinkedTx = appStateRef.current.transactions.some((t) => t.id === linkedTxId);
      persistState((prev) => ({
        ...prev,
        memberTakaJoma: prev.memberTakaJoma.filter((d) => d.id !== id),
        transactions: prev.transactions.filter((t) => t.id !== linkedTxId),
      }));
      showPopup('Deleted Successfully!', `${target?.name || 'Deposit'} entry deleted.`, 'delete');
      const activeUid = cloudUserRef.current?.uid;
      if (activeUid) {
        void (async () => {
          try {
            await deleteCloudTakaJoma(activeUid, id);
            if (hadLinkedTx) {
              await deleteCloudTransaction(activeUid, linkedTxId);
            }
          } catch (err) {
            setCloudError(extractCloudErrorMessage(err, 'Cloud deposit delete failed.'));
          }
        })();
      }
    });
  };

  const handleSaveSalesRecord = async (record: MonthlySalesRecord) => {
    persistState((prev) => {
      const idx = prev.monthlySales.findIndex(
        (s) =>
          s.yearMonth === record.yearMonth &&
          (s.id === record.id ||
            (s.code && record.code && s.code.toLowerCase() === record.code.toLowerCase()))
      );
      const next = [...prev.monthlySales];
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      return { ...prev, monthlySales: next };
    });
    showPopup(
      'Saved Successfully!',
      `${record.name || 'Sales record'} (${formatDisplayMonth(record.yearMonth)}) saved.`,
      'success'
    );
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudMonthlySales(activeUid, record);
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sales write failed.'));
        }
      })();
    }
  };

  const handleBulkSaveSales = async (
    records: MonthlySalesRecord[],
    replaceMonth = false
  ) => {
    const targetMonths = new Set(records.map((r) => r.yearMonth));
    const existingToRemove = appStateRef.current.monthlySales.filter((s) =>
      targetMonths.has(s.yearMonth)
    );
    if (replaceMonth && existingToRemove.length > 0) {
      const monthLabels = Array.from(targetMonths).map(formatDisplayMonth).join(', ');
      const confirmed = await requestAdminDeleteConfirm(
        'Replace Existing Monthly Sales',
        `This will delete ${existingToRemove.length} existing sales rows for ${monthLabels} before uploading the new sheet.`,
        async () => {}
      );
      if (!confirmed) {
        throw new Error('Cancelled — Admin password is required to replace existing sales.');
      }
    }

    const removedIds: string[] = [];

    persistState((prev) => {
      const base = replaceMonth
        ? prev.monthlySales.filter((s) => {
            const remove = targetMonths.has(s.yearMonth);
            if (remove) removedIds.push(s.id);
            return !remove;
          })
        : [...prev.monthlySales];
      const next = [...base];
      for (const rec of records) {
        const idx = next.findIndex(
          (s) =>
            s.yearMonth === rec.yearMonth &&
            (s.id === rec.id ||
              (s.code &&
                rec.code &&
                s.code.trim().toLowerCase() === rec.code.trim().toLowerCase()) ||
              (!s.code &&
                !rec.code &&
                s.name.trim().toLowerCase() === rec.name.trim().toLowerCase()))
        );
        if (idx >= 0) next[idx] = rec;
        else next.push(rec);
      }
      return { ...prev, monthlySales: next };
    });

    if (cloudUser) {
      for (const delId of removedIds) {
        if (!records.some((r) => r.id === delId)) {
          try {
            await deleteCloudMonthlySales(cloudUser.uid, delId);
          } catch {
            // Continue cleanup
          }
        }
      }
      for (const rec of records) {
        try {
          await writeCloudMonthlySales(cloudUser.uid, rec);
        } catch {
          // Continue bulk write
        }
      }
    }
    showPopup(
      'Sales Imported!',
      `${records.length} sales row${records.length === 1 ? '' : 's'} saved successfully.`,
      'success'
    );
  };

  const handleClearSalesMonth = async (yearMonth: string) => {
    const targetIds = appStateRef.current.monthlySales
      .filter((s) => s.yearMonth === yearMonth)
      .map((s) => s.id);
    if (targetIds.length === 0) return;

    await requestAdminDeleteConfirm(
      'Clear Monthly Sales',
      `Delete all ${targetIds.length} sales records for ${formatDisplayMonth(yearMonth)}?`,
      async () => {
        persistState((prev) => ({
          ...prev,
          monthlySales: prev.monthlySales.filter((s) => s.yearMonth !== yearMonth),
        }));
        showPopup(
          'Deleted Successfully!',
          `Cleared ${targetIds.length} sales records for ${formatDisplayMonth(yearMonth)}.`,
          'delete'
        );
        const activeUid = cloudUserRef.current?.uid;
        if (activeUid) {
          void Promise.allSettled(
            targetIds.map((id) => deleteCloudMonthlySales(activeUid, id))
          ).then((results) => {
            const firstErr = results.find((r) => r.status === 'rejected');
            if (firstErr && firstErr.status === 'rejected') {
              setCloudError(
                extractCloudErrorMessage(firstErr.reason, 'Cloud sales delete failed.')
              );
            }
          });
        }
      }
    );
  };

  const handleDeleteSalesRecord = async (id: string) => {
    const target = appStateRef.current.monthlySales.find((s) => s.id === id);
    const desc = target
      ? `Delete sales row: ${target.name || 'Employee'}${target.code ? ` (${target.code})` : ''} — ${formatDisplayMonth(target.yearMonth)}?`
      : 'Delete this monthly sales record?';
    await requestAdminDeleteConfirm('Delete Sales Row', desc, async () => {
      persistState((prev) => ({
        ...prev,
        monthlySales: prev.monthlySales.filter((s) => s.id !== id),
      }));
      showPopup('Deleted Successfully!', `${target?.name || 'Sales row'} deleted.`, 'delete');
      const activeUid = cloudUserRef.current?.uid;
      if (activeUid) {
        void (async () => {
          try {
            await deleteCloudMonthlySales(activeUid, id);
          } catch (err) {
            setCloudError(extractCloudErrorMessage(err, 'Cloud sales delete failed.'));
          }
        })();
      }
    });
  };

  const handleUpdatePreferredCloudEmail = useCallback((email: string) => {
    const clean = email.trim();
    setPreferredCloudEmail(clean);
    try {
      if (clean) {
        localStorage.setItem(CLOUD_EMAIL_HINT_KEY, clean);
      } else {
        localStorage.removeItem(CLOUD_EMAIL_HINT_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleGoogleSignIn = async (overrideHintEmail?: string) => {
    setCloudError('');
    setCloudBusy(true);
    try {
      const hint =
        overrideHintEmail !== undefined
          ? overrideHintEmail
          : preferredCloudEmail || undefined;
      const user = await signInWithGoogleCloud(appState.memberAppDownloadUrl, hint);
      if (user) {
        setCloudUser(user);
        let token = getDriveAccessToken();
        if (!token) {
          token = await refreshDriveAccessTokenSilently(user.email || hint || undefined).catch(
            () => null
          );
        }
        setDriveAccessToken(token);
        if (token) {
          driveInitialCheckedRef.current = false;
          setDrivePrefs((prev) => {
            const next: DriveBackupPrefs = {
              ...prev,
              driveConnected: true,
              autoBackupEnabled: prev.autoBackupEnabled !== false,
              driveEmail: user.email || prev.driveEmail,
            };
            try {
              localStorage.setItem(DRIVE_PREFS_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage errors
            }
            return next;
          });
        }
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/unauthorized-domain') {
        setCloudError(
          `Google Sign-In is blocked on "${window.location.hostname}" because it is not listed under Firebase Authorized domains.`
        );
      } else if (firebaseErr?.code === 'auth/network-request-failed') {
        setCloudError(
          'Network connection failed while contacting Google Sign-In. Check your internet and try again.'
        );
      } else {
        setCloudError(
          firebaseErr?.message || 'Google Sign-In failed. You can still use local mode & JSON Backup.'
        );
      }
    } finally {
      setCloudBusy(false);
    }
  };

  const handleUpdateDrivePrefs = useCallback((patch: Partial<DriveBackupPrefs>) => {
    setDrivePrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(DRIVE_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const ensureValidDriveToken = useCallback(async (): Promise<string | null> => {
    const cached = getDriveAccessToken();
    if (cached) return cached;
    const refreshed = await refreshDriveAccessTokenSilently(
      drivePrefsRef.current.driveEmail || cloudUserRef.current?.email || undefined
    );
    if (refreshed) {
      setDriveAccessToken(refreshed);
    }
    return refreshed;
  }, []);

  // Keep Google Drive session warm across page reloads until explicit Disconnect
  useEffect(() => {
    if (!drivePrefs.driveConnected || driveAccessToken) return;
    void ensureValidDriveToken();
  }, [drivePrefs.driveConnected, driveAccessToken, cloudUser?.email, ensureValidDriveToken]);

  const handleApplyDriveRestore = useCallback(
    async (payload: DriveBackupPayload) => {
      const nextTransactions: HisabTransaction[] | undefined = Array.isArray(payload.transactions)
        ? payload.transactions
        : undefined;
      const nextMembers: Member[] | undefined = Array.isArray(payload.members)
        ? payload.members
        : undefined;
      const nextDeposits: MemberTakaJoma[] | undefined = Array.isArray(payload.memberTakaJoma)
        ? payload.memberTakaJoma
        : undefined;
      const nextSales: MonthlySalesRecord[] | undefined = Array.isArray(payload.monthlySales)
        ? payload.monthlySales
        : undefined;
      const nextPayConfig: OnlinePaymentConfig | undefined = payload.onlinePaymentConfig;

      const restoredSnapshot: DepotAppState = {
        ...appStateRef.current,
        transactions: nextTransactions || appStateRef.current.transactions,
        members: nextMembers || appStateRef.current.members,
        memberTakaJoma: nextDeposits || appStateRef.current.memberTakaJoma,
        monthlySales: nextSales || appStateRef.current.monthlySales,
        onlinePaymentConfig: nextPayConfig || appStateRef.current.onlinePaymentConfig,
        memberAppDownloadUrl:
          payload.memberAppDownloadUrl || appStateRef.current.memberAppDownloadUrl,
      };
      lastDriveFingerprintRef.current = computeDepotDataFingerprint(restoredSnapshot);

      persistState(() => restoredSnapshot);

      const activeCloud = cloudUserRef.current;
      if (activeCloud) {
        const runInBatches = async <T,>(items: T[], fn: (item: T) => Promise<void>) => {
          const batchSize = 10;
          for (let i = 0; i < items.length; i += batchSize) {
            await Promise.all(items.slice(i, i + batchSize).map((item) => fn(item).catch(() => {})));
          }
        };
        if (nextMembers) {
          await runInBatches(nextMembers, (m) => writeCloudMember(activeCloud.uid, m));
        }
        if (nextTransactions) {
          await runInBatches(nextTransactions, (tx) => writeCloudTransaction(activeCloud.uid, tx));
        }
        if (nextDeposits) {
          await runInBatches(nextDeposits, (d) => writeCloudTakaJoma(activeCloud.uid, d));
        }
        if (nextSales) {
          await runInBatches(nextSales, (s) => writeCloudMonthlySales(activeCloud.uid, s));
        }
        if (nextPayConfig) {
          await writeCloudOnlinePaymentConfig(activeCloud.uid, nextPayConfig).catch(() => {});
        }
      }
    },
    [persistState]
  );

  const handleRestorePreResetBackup = useCallback(async (): Promise<string> => {
    try {
      const raw = localStorage.getItem(PRE_RESET_BACKUP_KEY);
      if (!raw) {
        return 'No pre-reset safety backup found on this browser.';
      }
      const parsed = JSON.parse(raw) as DriveBackupPayload & {
        sheetAdjustments?: Record<string, string>;
      };
      if (parsed.sheetAdjustments && typeof parsed.sheetAdjustments === 'object') {
        Object.entries(parsed.sheetAdjustments).forEach(([k, v]) => {
          if (k.startsWith('rangpur_depot_sheet_adj_v1:') && typeof v === 'string') {
            try {
              localStorage.setItem(k, v);
            } catch {
              // Ignore storage quota errors
            }
          }
        });
        setSheetAdjResetNonce((n) => n + 1);
      }
      await handleApplyDriveRestore(parsed);
      const msg = `Restored pre-reset backup (${Array.isArray(parsed.members) ? parsed.members.length : 0} members · ${
        Array.isArray(parsed.memberTakaJoma) ? parsed.memberTakaJoma.length : 0
      } deposits · ${Array.isArray(parsed.monthlySales) ? parsed.monthlySales.length : 0} sales).`;
      showPopup('Backup Restored!', msg, 'success', 2600);
      return msg;
    } catch {
      showPopup('Restore Failed', 'Could not read the pre-reset backup snapshot.', 'error');
      return 'Could not read the pre-reset backup snapshot.';
    }
  }, [handleApplyDriveRestore, showPopup]);

  // Automatic two-way / continuous Google Drive Storage Sync when Drive login is active
  useEffect(() => {
    if (!drivePrefs.driveConnected || drivePrefs.autoBackupEnabled === false) return;

    const currentFingerprint = computeDepotDataFingerprint(appState);
    if (driveInitialCheckedRef.current && currentFingerprint === lastDriveFingerprintRef.current) {
      return;
    }

    let cancelled = false;
    const delayMs = driveInitialCheckedRef.current ? 2500 : 500;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      let token = await ensureValidDriveToken();
      if (!token || cancelled) return;

      const runWithRetry = async <T,>(task: (activeToken: string) => Promise<T>): Promise<T> => {
        try {
          return await task(token as string);
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            clearDriveAccessToken();
            setDriveAccessToken(null);
            const nextToken = await refreshDriveAccessTokenSilently(
              drivePrefsRef.current.driveEmail || cloudUserRef.current?.email || undefined
            );
            if (nextToken) {
              token = nextToken;
              setDriveAccessToken(nextToken);
              return await task(nextToken);
            }
          }
          throw err;
        }
      };

      setDriveSyncing(true);
      try {
        let targetFileId = drivePrefsRef.current.lastFileId || '';
        let targetFileName = drivePrefsRef.current.lastFileName || DRIVE_PRIMARY_FILE_NAME;

        if (!driveInitialCheckedRef.current) {
          driveInitialCheckedRef.current = true;
          const files = await runWithRetry((t) => listDepotDriveBackups(t));
          if (cancelled) return;

          const matchedFile =
            files.find((f) => f.id === targetFileId) ||
            files.find((f) => f.name === DRIVE_PRIMARY_FILE_NAME) ||
            files[0] ||
            null;

          if (matchedFile) {
            targetFileId = matchedFile.id;
            targetFileName = matchedFile.name;

            const payload = await runWithRetry((t) =>
              downloadDepotBackupFromDrive(t, matchedFile.id)
            );
            if (cancelled) return;

            const remoteMembers = Array.isArray(payload.members) ? payload.members.length : 0;
            const remoteTx = Array.isArray(payload.transactions) ? payload.transactions.length : 0;
            const remoteDeposits = Array.isArray(payload.memberTakaJoma)
              ? payload.memberTakaJoma.length
              : 0;
            const remoteSales = Array.isArray(payload.monthlySales) ? payload.monthlySales.length : 0;

            if (!hasLocalDepotData(appStateRef.current)) {
              await handleApplyDriveRestore(payload);
              const restoredSummary = `${remoteMembers} members · ${remoteTx} ledger · ${remoteDeposits} deposits · ${remoteSales} sales`;
              handleUpdateDrivePrefs({
                driveConnected: true,
                autoBackupEnabled: true,
                lastFileId: matchedFile.id,
                lastFileName: matchedFile.name,
                lastBackupAtMs: Date.now(),
                lastBackupSummary: restoredSummary,
              });
              setDriveError('');
              return;
            }

            const local = appStateRef.current;
            const driveHasMoreData =
              remoteDeposits > local.memberTakaJoma.length ||
              remoteSales > local.monthlySales.length ||
              remoteTx > local.transactions.length ||
              remoteMembers > local.members.length;

            if (driveHasMoreData) {
              // Protect existing Drive backup from being silently overwritten by reset/smaller local data
              lastDriveFingerprintRef.current = currentFingerprint;
              handleUpdateDrivePrefs({
                driveConnected: true,
                lastFileId: matchedFile.id,
                lastFileName: matchedFile.name,
              });
              setDriveError(
                `Protected Google Drive backup "${matchedFile.name}" (${remoteMembers} members · ${remoteDeposits} deposits · ${remoteSales} sales · ${remoteTx} ledger). Auto-overwrite paused because Drive has more records than this device — open Settings → Google Drive Storage to Restore.`
              );
              return;
            }
          }
        }

        const latestState = appStateRef.current;
        if (!hasLocalDepotData(latestState)) return;

        const emailForMeta =
          drivePrefsRef.current.driveEmail || cloudUserRef.current?.email || '';
        const saved = await runWithRetry((t) =>
          saveDepotBackupToDrive(t, latestState, {
            existingFileId: targetFileId || undefined,
            fileName: targetFileName || DRIVE_PRIMARY_FILE_NAME,
            userEmail: emailForMeta,
          })
        );
        if (cancelled) return;

        const nowMs = Date.now();
        const summary = `${latestState.members.length} members · ${latestState.transactions.length} ledger · ${latestState.memberTakaJoma.length} deposits · ${latestState.monthlySales.length} sales`;
        lastDriveFingerprintRef.current = computeDepotDataFingerprint(latestState);
        handleUpdateDrivePrefs({
          driveConnected: true,
          autoBackupEnabled: true,
          lastFileId: saved.id,
          lastFileName: saved.name,
          lastBackupAtMs: nowMs,
          lastBackupSummary: summary,
          driveEmail: emailForMeta,
        });
        setDriveError('');

        if (cloudUserRef.current) {
          void writeCloudDriveBackupMeta(cloudUserRef.current.uid, {
            driveConnected: true,
            driveEmail: emailForMeta,
            driveFileId: saved.id,
            driveAutoBackupEnabled: true,
            lastBackupAtMs: nowMs,
            lastBackupSummary: summary,
          }).catch(() => {});
        }
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          // Keep driveConnected=true (never auto-logout); just keep token cleared until silent/manual refresh
          clearDriveAccessToken();
          setDriveAccessToken(null);
        }
      } finally {
        if (!cancelled) {
          setDriveSyncing(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    drivePrefs.driveConnected,
    drivePrefs.autoBackupEnabled,
    driveAccessToken,
    appState.transactions,
    appState.members,
    appState.memberTakaJoma,
    appState.monthlySales,
    appState.onlinePaymentConfig,
    appState.memberAppDownloadUrl,
    ensureValidDriveToken,
    handleApplyDriveRestore,
    handleUpdateDrivePrefs,
  ]);

  const handleConnectDrive = async (overrideHintEmail?: string) => {
    setDriveError('');
    setDriveBusy(true);
    try {
      const hint =
        overrideHintEmail !== undefined
          ? overrideHintEmail
          : preferredCloudEmail || undefined;
      const result = await connectGoogleDriveOAuth(appState.memberAppDownloadUrl, hint);
      if (result) {
        driveInitialCheckedRef.current = false;
        setCloudUser(result.user);
        setDriveAccessToken(result.accessToken);
        handleUpdateDrivePrefs({
          driveConnected: true,
          autoBackupEnabled: drivePrefsRef.current.autoBackupEnabled !== false,
          driveEmail: result.driveEmail || result.user.email || hint || preferredCloudEmail,
        });
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/unauthorized-domain') {
        setDriveError(
          `Google Sign-In is blocked on "${window.location.hostname}" because it is not listed under Firebase Authorized domains.`
        );
      } else if (firebaseErr?.code === 'auth/network-request-failed') {
        setDriveError(
          'Network connection failed while connecting Google Drive. Check your internet and try again.'
        );
      } else {
        setDriveError(
          firebaseErr?.message || 'Could not connect Google Drive. Please try again.'
        );
      }
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDisconnectDrive = useCallback(() => {
    driveInitialCheckedRef.current = false;
    lastDriveFingerprintRef.current = '';
    clearDriveAccessToken();
    setDriveAccessToken(null);
    setDriveError('');
    handleUpdateDrivePrefs({
      driveConnected: false,
    });
    if (cloudUserRef.current) {
      void writeCloudDriveBackupMeta(cloudUserRef.current.uid, {
        driveConnected: false,
        driveEmail: drivePrefsRef.current.driveEmail || '',
        driveFileId: drivePrefsRef.current.lastFileId || '',
        driveAutoBackupEnabled: false,
        lastBackupAtMs: drivePrefsRef.current.lastBackupAtMs || 0,
        lastBackupSummary: drivePrefsRef.current.lastBackupSummary || '',
      }).catch(() => {});
    }
  }, [handleUpdateDrivePrefs]);

  const handleSyncDriveMetaToCloud = async (meta: {
    driveConnected: boolean;
    driveEmail: string;
    driveFileId: string;
    lastBackupAtMs: number;
    lastBackupSummary: string;
  }) => {
    if (!cloudUser) return;
    await writeCloudDriveBackupMeta(cloudUser.uid, {
      ...meta,
      driveAutoBackupEnabled: drivePrefsRef.current.autoBackupEnabled !== false,
    });
  };

  const handlePushLocalToCloud = async (): Promise<number> => {
    if (!cloudUser) return 0;
    setCloudError('');
    setCloudBusy(true);
    try {
      const count = await pushAllLocalStateToCloud(cloudUser.uid, appState);
      try {
        localStorage.removeItem(DIRTY_CLOUD_SYNC_KEY);
      } catch {
        // Ignore
      }
      setCloudRefreshNonce((n) => n + 1);
      return count;
    } catch (err) {
      setCloudError(extractCloudErrorMessage(err, 'Failed to push local data to Google Cloud.'));
      return 0;
    } finally {
      setCloudBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    driveInitialCheckedRef.current = false;
    lastDriveFingerprintRef.current = '';
    await signOutGoogleCloud();
    clearDriveAccessToken();
    setDriveAccessToken(null);
    setCloudUser(null);
    setCloudError('');
    setDriveError('');
    handleUpdateDrivePrefs({
      driveConnected: false,
    });
  };

  const handleImportBackupJson = async (file: File) => {
    setCloudError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        persistState((prev) => ({ ...prev, transactions: parsed }));
        if (cloudUser) {
          for (const tx of parsed) {
            await writeCloudTransaction(cloudUser.uid, tx).catch(() => {});
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const nextTransactions: HisabTransaction[] | undefined = Array.isArray(parsed.transactions)
          ? parsed.transactions
          : undefined;
        const nextMembers: Member[] | undefined = Array.isArray(parsed.members)
          ? parsed.members
          : undefined;
        const nextDeposits: MemberTakaJoma[] | undefined = Array.isArray(parsed.memberTakaJoma)
          ? parsed.memberTakaJoma
          : undefined;
        const nextSales: MonthlySalesRecord[] | undefined = Array.isArray(parsed.monthlySales)
          ? parsed.monthlySales
          : undefined;
        const nextPayConfig: OnlinePaymentConfig | undefined = parsed.onlinePaymentConfig;

        persistState((prev) => ({
          ...prev,
          transactions: nextTransactions || prev.transactions,
          members: nextMembers || prev.members,
          memberTakaJoma: nextDeposits || prev.memberTakaJoma,
          monthlySales: nextSales || prev.monthlySales,
          onlinePaymentConfig: nextPayConfig || prev.onlinePaymentConfig,
          memberAppDownloadUrl: parsed.memberAppDownloadUrl || prev.memberAppDownloadUrl,
        }));

        if (cloudUser) {
          if (nextMembers) {
            for (const m of nextMembers) await writeCloudMember(cloudUser.uid, m).catch(() => {});
          }
          if (nextTransactions) {
            for (const tx of nextTransactions) await writeCloudTransaction(cloudUser.uid, tx).catch(() => {});
          }
          if (nextDeposits) {
            for (const d of nextDeposits) await writeCloudTakaJoma(cloudUser.uid, d).catch(() => {});
          }
          if (nextSales) {
            for (const s of nextSales) await writeCloudMonthlySales(cloudUser.uid, s).catch(() => {});
          }
          if (nextPayConfig) {
            await writeCloudOnlinePaymentConfig(cloudUser.uid, nextPayConfig).catch(() => {});
          }
        }
      }
      showPopup('Backup Imported!', 'Your JSON backup has been restored successfully.', 'success');
    } catch {
      setCloudError(
        'Could not parse backup JSON. Please choose a valid rangpur-depot-full-backup.json file.'
      );
      showPopup('Import Failed', 'Invalid backup JSON file.', 'error');
    }
  };

  const handleExportBackupJson = () => {
    const payload = {
      formatVersion: 2,
      exportedAtMs: Date.now(),
      transactions: appState.transactions,
      members: appState.members,
      memberTakaJoma: appState.memberTakaJoma,
      monthlySales: appState.monthlySales,
      onlinePaymentConfig: appState.onlinePaymentConfig,
      memberAppDownloadUrl: appState.memberAppDownloadUrl || WEBSITE_BASE_URL,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rangpur-depot-full-backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showPopup('Backup Downloaded!', 'Full JSON backup file exported successfully.', 'success');
  };

  const handleLoadSampleData = () => {
    const sample = createSampleDepotState(selectedMonth, todayIso());
    persistState(() => sample);
    if (cloudUser && autoSyncEnabled) {
      void pushAllLocalStateToCloud(cloudUser.uid, sample).catch(() => {});
    }
    showPopup('Sample Data Loaded!', 'Demo records added for preview.', 'success');
  };

  const handleResetLocalData = async () => {
    await requestAdminDeleteConfirm(
      'Clear Local Data',
      'This will delete all locally stored members, deposits, ledger entries, and monthly sales in this browser.',
      async () => {
        persistState(() => cloneDefaultAppState());
        showPopup('Cleared!', 'All local data removed from this browser.', 'delete');
      }
    );
  };

  const handleUpdateOnlinePayment = async (onlinePaymentConfig: OnlinePaymentConfig) => {
    persistState((prev) => ({ ...prev, onlinePaymentConfig }));
    showPopup('Settings Saved!', 'Online payment details updated successfully.', 'edit');
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudOnlinePaymentConfig(activeUid, onlinePaymentConfig);
        } catch (err) {
          setCloudError(
            extractCloudErrorMessage(err, 'Saved locally; online payment cloud sync failed.')
          );
        }
      })();
    }
  };

  const handleUpdateAdminAuth = async (options: {
    loginId?: string;
    newPassword?: string;
    resetPassword?: boolean;
  }) => {
    const rawLoginId = (options.loginId ?? appStateRef.current.adminAuth.loginId ?? 'rangpur')
      .trim()
      .replace(/[^a-zA-Z0-9_.-]/g, '')
      .slice(0, 30);
    if (rawLoginId.length < 3) {
      throw new Error('Admin Login ID must be at least 3 valid characters (letters, digits, _, ., -).');
    }
    const memberCollision = appStateRef.current.members.find(
      (m) => normalizeMemberCode(m.code).toLowerCase() === rawLoginId.toLowerCase()
    );
    if (memberCollision) {
      throw new Error(
        `Login ID "${rawLoginId}" is already used by member ${memberCollision.name}.`
      );
    }

    let nextHash = appStateRef.current.adminAuth.passwordHash || '';
    let nextDefault = appStateRef.current.adminAuth.defaultPassword ?? true;

    if (options.resetPassword) {
      nextHash = await hashPasswordPbkdf2('rangpur', 4);
      nextDefault = true;
    } else if (options.newPassword && options.newPassword.trim().length > 0) {
      nextHash = await hashPasswordPbkdf2(options.newPassword.trim(), 4);
      nextDefault = false;
    } else if (!nextHash) {
      nextHash = await hashPasswordPbkdf2('rangpur', 4);
      nextDefault = true;
    }

    persistState((prev) => ({
      ...prev,
      adminAuth: {
        ...prev.adminAuth,
        loginId: rawLoginId,
        passwordHash: nextHash,
        defaultPassword: nextDefault,
      },
    }));

    showPopup('Credentials Updated!', 'Admin login settings saved successfully.', 'edit');
    const activeUid = cloudUserRef.current?.uid;
    if (activeUid) {
      void (async () => {
        try {
          await writeCloudAdminAuth(activeUid, rawLoginId, nextHash, nextDefault);
        } catch (err) {
          setCloudError(
            extractCloudErrorMessage(err, 'Saved locally; cloud auth sync failed.')
          );
        }
      })();
    }
  };

  const handleSetAdminPin = async (pin: string) => {
    if (!pin) {
      await handleUpdateAdminAuth({ resetPassword: true });
    } else {
      await handleUpdateAdminAuth({ newPassword: pin });
    }
  };

  const handleUpdateMemberCredentials = async (
    memberId: string,
    payload: {
      code: string;
      passwordHash?: string;
      isDefaultPassword?: boolean;
    }
  ) => {
    const existing = appStateRef.current.members.find((m) => m.id === memberId);
    if (!existing) {
      throw new Error('Member account not found.');
    }
    const cleanCode = normalizeMemberCode(payload.code);
    const codeErr = validateMemberCode(cleanCode, appStateRef.current.members, {
      excludeMemberId: memberId,
      adminLoginId: appStateRef.current.adminAuth.loginId,
    });
    if (codeErr) {
      throw new Error(codeErr);
    }

    await handleSaveMember(
      {
        ...existing,
        code: cleanCode,
        passwordHash:
          payload.passwordHash !== undefined ? payload.passwordHash : existing.passwordHash,
        isDefaultPassword:
          payload.isDefaultPassword !== undefined
            ? payload.isDefaultPassword
            : existing.isDefaultPassword,
      },
      memberId
    );
  };

  const handleAppLogout = () => {
    saveAppSession(null);
    setActiveMemberId(null);
    setSavedMemberSnapshot(null);
    setShowApkAdminSwitch(false);
    setAppViewMode('login');
  };

  const handleAppLoginAttempt = async (
    loginId: string,
    password: string
  ): Promise<string | null> => {
    if (isMobileApk) {
      const isAdminAttempt = await verifyAdminCredentials(loginId, password, appState.adminAuth);
      if (isAdminAttempt) {
        saveAppSession({ role: 'admin' });
        setActiveMemberId(null);
        setSavedMemberSnapshot(null);
        setShowApkAdminSwitch(false);
        setAppViewMode('admin');
        return null;
      }

      const memberRes = await verifyMemberCredentials(loginId, password, appState.members);
      if (memberRes.status === 'success') {
        saveAppSession({
          role: 'member',
          memberId: memberRes.member.id,
          memberSnapshot: memberRes.member,
        });
        setActiveMemberId(memberRes.member.id);
        setSavedMemberSnapshot(memberRes.member);
        setShowApkAdminSwitch(false);
        setAppViewMode('member');
        return null;
      }
      if (memberRes.status === 'inactive') {
        return 'Your member account is inactive. Please contact the admin.';
      }
      if (memberRes.status === 'not_found' && appState.members.length === 0) {
        return 'No member accounts loaded yet. Connect Google Sync above first, or sign in with your Admin ID.';
      }
      return 'Invalid Login ID or password.';
    }

    // Website: Admin ONLY
    const isAdmin = await verifyAdminCredentials(loginId, password, appState.adminAuth);
    if (isAdmin) {
      saveAppSession({ role: 'admin' });
      setActiveMemberId(null);
      setSavedMemberSnapshot(null);
      setShowApkAdminSwitch(false);
      setAppViewMode('admin');
      return null;
    }

    const memberAttempt = await verifyMemberCredentials(loginId, password, appState.members);
    if (memberAttempt.status === 'success' || memberAttempt.status === 'inactive') {
      return 'Member accounts can only sign in from the Mobile APK. This Website is for Admin only.';
    }
    return 'Invalid Admin Login ID or password.';
  };

  const activeMember = useMemo(() => {
    if (!activeMemberId || !isMobileApk) return null;
    const savedCodeKey = normalizeCodeKey(savedMemberSnapshot?.code);
    const found =
      appState.members.find((m) => m.id === activeMemberId) ||
      (savedCodeKey
        ? appState.members.find((m) => normalizeCodeKey(m.code) === savedCodeKey)
        : undefined) ||
      null;
    if (found) {
      const isActive = found.active ?? found.isActive ?? true;
      return isActive ? found : null;
    }
    // Keep member logged in across cloud sync transitions until explicit logout or admin deactivation
    if (savedMemberSnapshot && savedMemberSnapshot.id === activeMemberId) {
      return savedMemberSnapshot;
    }
    return null;
  }, [activeMemberId, appState.members, savedMemberSnapshot, isMobileApk]);

  useEffect(() => {
    if (!isMobileApk || appViewMode !== 'member' || !activeMember) return;
    saveAppSession({
      role: 'member',
      memberId: activeMember.id,
      memberSnapshot: activeMember,
    });
  }, [isMobileApk, appViewMode, activeMember]);

  if (isApkAuthBridge) {
    return (
      <div className="min-h-dvh bg-[#070E1A] text-[#F8FBFF] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#1E3352] bg-[#0E1B2E] p-6 space-y-5 shadow-2xl">
          <div className="space-y-1 text-center">
            <h1 className="text-lg font-bold text-[#F8FBFF]">RANGPUR DEPOT</h1>
          </div>

          <button
            type="button"
            disabled={cloudBusy}
            onClick={async () => {
              setCloudError('');
              setCloudBusy(true);
              try {
                const deepLink = await signInWithGoogleForApkBridge(preferredCloudEmail);
                if (deepLink) {
                  setApkBridgeReturnUrl(deepLink);
                  window.location.href = deepLink;
                }
              } catch (err: unknown) {
                const firebaseErr = err as { code?: string; message?: string };
                if (firebaseErr?.code === 'auth/unauthorized-domain') {
                  setCloudError(
                    `Google Sign-In is blocked on "${window.location.hostname}" because it is not listed under Firebase Authorized domains.`
                  );
                } else {
                  setCloudError(
                    firebaseErr?.message || 'Google Sign-In failed. Please try again.'
                  );
                }
              } finally {
                setCloudBusy(false);
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#00D4FF] px-4 py-3 text-sm font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[46px] cursor-pointer"
          >
            <Cloud className="h-4 w-4" />
            <span>{cloudBusy ? 'Connecting Google...' : 'Continue with Google'}</span>
          </button>

          {apkBridgeReturnUrl && (
            <a
              href={apkBridgeReturnUrl}
              className="w-full inline-flex items-center justify-center rounded-xl border border-[#34F59B]/40 bg-[#34F59B]/10 px-4 py-2.5 text-xs font-semibold text-[#34F59B]"
            >
              Return to Mobile App
            </a>
          )}

          {cloudError && <AuthorizedDomainAlert error={cloudError} />}
        </div>
      </div>
    );
  }

  if (appViewMode === 'login' || (!isMobileApk && appViewMode === 'member') || (isMobileApk && showApkAdminSwitch)) {
    const canReturnToMember = Boolean(isMobileApk && showApkAdminSwitch && activeMember);
    return (
      <AppLoginScreen
        isMobileApk={isMobileApk}
        preferAdminPrompt={Boolean(isMobileApk && showApkAdminSwitch)}
        initialLoginId={isMobileApk && !showApkAdminSwitch ? memberQueryCode || '' : ''}
        cloudUser={cloudUser}
        cloudError={cloudError}
        cloudBusy={cloudBusy}
        preferredCloudEmail={preferredCloudEmail}
        canDismiss={canReturnToMember}
        onDismiss={canReturnToMember ? () => setShowApkAdminSwitch(false) : undefined}
        onGoogleSignIn={handleGoogleSignIn}
        onLoginAttempt={handleAppLoginAttempt}
      />
    );
  }

  if (isMobileApk && appViewMode === 'member') {
    if (!activeMember) {
      return (
        <AppLoginScreen
          isMobileApk={true}
          initialLoginId={memberQueryCode || ''}
          cloudUser={cloudUser}
          cloudError={cloudError}
          cloudBusy={cloudBusy}
          preferredCloudEmail={preferredCloudEmail}
          canDismiss={false}
          onGoogleSignIn={handleGoogleSignIn}
          onLoginAttempt={handleAppLoginAttempt}
        />
      );
    }

    return (
      <>
        <MemberPortalApp
          member={activeMember}
          appState={appState}
          cloudUser={cloudUser}
          cloudBusy={cloudBusy}
          cloudError={cloudError}
          autoSyncEnabled={autoSyncEnabled}
          autoAppUpdateEnabled={autoAppUpdateEnabled}
          lastCloudSyncAtMs={lastCloudSyncAtMs}
          onToggleAutoSync={handleToggleAutoSync}
          onToggleAutoAppUpdate={handleToggleAutoAppUpdate}
          onConnectCloudSync={() => handleGoogleSignIn()}
          onSyncNow={() => setCloudRefreshNonce((n) => n + 1)}
          onCheckAppUpdate={handleCheckAppUpdate}
          onUpdateMemberCredentials={(payload) =>
            handleUpdateMemberCredentials(activeMember.id, payload)
          }
          onSubmitDeposit={handleSubmitDeposit}
          onOpenAdminLogin={() => setShowApkAdminSwitch(true)}
          onLogout={handleAppLogout}
        />
        <SuccessPopup popup={popup} onClose={() => setPopup(null)} />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#070E1A] text-[#F8FBFF]">
      <DesktopSidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        pendingDepositCount={pendingDepositCount}
        cloudSynced={Boolean(cloudUser)}
        driveConnected={Boolean(drivePrefs.driveConnected || driveAccessToken)}
        driveActive={Boolean(driveAccessToken)}
        driveBusy={driveBusy}
        onOneClickDrive={() => {
          if (driveAccessToken || drivePrefs.driveConnected) {
            handleNavigate('settings', 'google_drive');
          } else {
            void handleConnectDrive(cloudUser?.email || preferredCloudEmail || undefined);
          }
        }}
        onOpenCloudSync={() => handleNavigate('settings', 'cloud_sync')}
        onExportBackup={handleExportBackupJson}
        onLogout={handleAppLogout}
      />

      <div className="md:pl-60 print:pl-0 min-h-dvh flex flex-col">
        <main className="w-full flex-1 px-2 sm:px-3 pt-2.5 pb-20 md:pb-6">

          {/* Slim Workspace Controls Strip */}
          <section
            aria-label="Workspace controls"
            className="no-print mb-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[#1E3352] bg-[#0E1B2E] px-3 py-1.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Month Navigator */}
              <div className="inline-flex items-center rounded-lg border border-[#243B5E] bg-[#091322]">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
                  className="flex h-8 w-8 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  type="month"
                  aria-label="Select month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value || currentYearMonth())}
                  className="bg-transparent px-1 text-xs font-medium text-[#F8FBFF] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
                  className="flex h-8 w-8 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Period Scope Toggle */}
              <div className="inline-flex items-center rounded-lg border border-[#243B5E] bg-[#091322] p-0.5">
                <button
                  type="button"
                  onClick={() => setReportScope('selected_month')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    reportScope === 'selected_month'
                      ? 'bg-[#162B47] text-[#00D4FF]'
                      : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  {formatDisplayMonth(selectedMonth)}
                </button>
                <button
                  type="button"
                  onClick={() => setReportScope('all_time')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    reportScope === 'all_time'
                      ? 'bg-[#162B47] text-[#00D4FF]'
                      : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  All Time
                </button>
              </div>
            </div>

            <div className="flex md:hidden items-center justify-end">
              <button
                type="button"
                onClick={handleAppLogout}
                title="Logout"
                className="inline-flex items-center gap-1 rounded-lg border border-[#FB7185]/35 bg-[#FB7185]/10 px-2.5 py-1 text-[11px] font-medium text-[#FDA4AF] hover:bg-[#FB7185]/20 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Logout</span>
              </button>
            </div>
          </section>

          {driveError && !(activeTab === 'settings' && settingsSubPage === 'google_drive') && (
            <div className="no-print mb-2.5 relative">
              <AuthorizedDomainAlert error={driveError} className="pr-16" />
              <button
                type="button"
                onClick={() => setDriveError('')}
                className="absolute right-2.5 top-2.5 rounded border border-[#FB7185]/40 bg-[#091322] px-2 py-0.5 text-[11px] font-medium text-[#FDA4AF] hover:bg-[#13243C] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Active Tab View matching Mobile 5 Tabs: Home, Ledger, Reports, Accounts, Settings */}
          {activeTab === 'home' && (
            <OverviewTab
              members={appState.members}
              transactions={appState.transactions}
              monthlySales={appState.monthlySales}
              submissions={appState.memberTakaJoma}
              netSummary={netSummary}
              selectedMonth={selectedMonth}
              scope={reportScope}
              onAddMember={handleSaveMember}
              onUpdateDepositStatus={handleUpdateDepositStatus}
              onDeleteDeposit={handleDeleteDeposit}
              onLoadSampleData={handleLoadSampleData}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'rangpur_report' && (
            <DepotWiseDetailReport
              members={appState.members}
              monthlySales={appState.monthlySales}
              submissions={appState.memberTakaJoma}
              selectedMonth={selectedMonth}
              scope={reportScope}
              onSelectMonth={(nextMonth) => setSelectedMonth(nextMonth || currentYearMonth())}
              onChangeScope={setReportScope}
              adjResetNonce={sheetAdjResetNonce}
              onNavigateToDeposits={() => handleNavigate('settings', 'member_taka_joma')}
              onUpdateDeposit={handleUpdateDeposit}
              onUpdateDepositStatus={handleUpdateDepositStatus}
              onDeleteDeposit={handleDeleteDeposit}
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerTab
              transactions={appState.transactions}
              submissions={appState.memberTakaJoma}
              selectedMonth={selectedMonth}
              scope={reportScope}
              onAddTransaction={handleAddTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onUpdateDepositStatus={handleUpdateDepositStatus}
              onDeleteDeposit={handleDeleteDeposit}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              members={appState.members}
              transactions={appState.transactions}
              monthlySales={appState.monthlySales}
              submissions={appState.memberTakaJoma}
              netSummary={netSummary}
              selectedMonth={selectedMonth}
              scope={reportScope}
              selectedCategory={reportCategory}
              onOpenReportsPopup={() => setIsReportsPopupOpen(true)}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsTab
              accountsBreakdown={accountsBreakdown}
              transactions={appState.transactions}
              submissions={appState.memberTakaJoma}
              onDeleteTransaction={handleDeleteTransaction}
              onDeleteDeposit={handleDeleteDeposit}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              appState={appState}
              activeSubPage={settingsSubPage}
              onSelectSubPage={(sub) => {
                if (sub === 'main') {
                  setIsSettingsPopupOpen(true);
                } else {
                  setSettingsSubPage(sub);
                }
              }}
              onOpenSettingsPopup={() => setIsSettingsPopupOpen(true)}
              selectedMonth={selectedMonth}
              scope={reportScope}
              netSummary={netSummary}
              cloudUser={cloudUser}
              cloudError={cloudError}
              cloudBusy={cloudBusy}
              autoSyncEnabled={autoSyncEnabled}
              lastCloudSyncAtMs={lastCloudSyncAtMs}
              preferredCloudEmail={preferredCloudEmail}
              driveAccessToken={driveAccessToken}
              driveBusy={driveBusy}
              driveSyncing={driveSyncing}
              driveError={driveError}
              drivePrefs={drivePrefs}
              voicePrefs={voicePrefs}
              onToggleAutoSync={handleToggleAutoSync}
              onUpdateVoicePrefs={handleUpdateVoicePrefs}
              onUpdatePreferredCloudEmail={handleUpdatePreferredCloudEmail}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleRefresh={() => setCloudRefreshNonce((n) => n + 1)}
              onPushLocalToCloud={handlePushLocalToCloud}
              onGoogleSignOut={handleGoogleSignOut}
              onConnectDrive={handleConnectDrive}
              onDisconnectDrive={handleDisconnectDrive}
              onUpdateDrivePrefs={handleUpdateDrivePrefs}
              onClearDriveError={() => setDriveError('')}
              onApplyDriveRestore={handleApplyDriveRestore}
              onSyncDriveMetaToCloud={handleSyncDriveMetaToCloud}
              onImportBackupJson={handleImportBackupJson}
              onExportBackupJson={handleExportBackupJson}
              onUpdateOnlinePayment={handleUpdateOnlinePayment}
              onAddTransaction={handleAddTransaction}
              onSaveMember={handleSaveMember}
              onBulkSaveMembers={handleBulkSaveMembers}
              onToggleMemberActive={handleToggleMemberActive}
              onDeleteMember={handleDeleteMember}
              onSubmitDeposit={handleSubmitDeposit}
              onUpdateDepositStatus={handleUpdateDepositStatus}
              onUpdateDeposit={handleUpdateDeposit}
              onDeleteDeposit={handleDeleteDeposit}
              hasPreResetBackup={hasPreResetBackup}
              onRestorePreResetBackup={handleRestorePreResetBackup}
              onSaveSalesRecord={handleSaveSalesRecord}
              onBulkSaveSales={handleBulkSaveSales}
              onDeleteSalesRecord={handleDeleteSalesRecord}
              onClearSalesMonth={handleClearSalesMonth}
              onSetAdminPin={handleSetAdminPin}
              onUpdateAdminAuth={handleUpdateAdminAuth}
              onUpdateMemberCredentials={handleUpdateMemberCredentials}
              onLockSession={handleAppLogout}
              onLoadSampleData={handleLoadSampleData}
              onResetLocalData={handleResetLocalData}
              onRequireAdminDelete={requestAdminDeleteConfirm}
            />
          )}

          <footer className="no-print mt-10 border-t border-[#172842] pt-5 text-center text-xs text-[#738BA8]">
            RANGPUR DEPOT · Web &amp; Mobile Software
          </footer>
        </main>
      </div>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        pendingDepositCount={pendingDepositCount}
      />

      <SettingsPopupModal
        isOpen={isSettingsPopupOpen}
        appState={appState}
        cloudUser={cloudUser}
        driveConnected={Boolean(drivePrefs.driveConnected || driveAccessToken)}
        activeSubPage={settingsSubPage}
        isSettingsTabActive={activeTab === 'settings'}
        onSelectSubPage={(sub) => handleNavigate('settings', sub)}
        onClose={() => setIsSettingsPopupOpen(false)}
      />

      <ReportsPopupModal
        isOpen={isReportsPopupOpen}
        selectedCategory={reportCategory}
        isReportsTabActive={activeTab === 'reports'}
        periodLabel={
          reportScope === 'selected_month' ? formatDisplayMonth(selectedMonth) : 'All Months'
        }
        onSelectCategory={(cat) => handleNavigate('reports', undefined, cat)}
        onClose={() => setIsReportsPopupOpen(false)}
      />

      <AdminDeletePasswordModal
        isOpen={Boolean(pendingDeleteAction)}
        title={pendingDeleteAction?.title || 'Admin Password Required'}
        description={pendingDeleteAction?.description || ''}
        adminLoginId={appState.adminAuth.loginId || 'rangpur'}
        onVerifyPassword={(password) =>
          verifyAdminPassword(password, appStateRef.current.adminAuth)
        }
        onConfirm={async () => {
          const current = pendingDeleteAction;
          if (!current) return;
          setPendingDeleteAction(null);
          void current.execute();
          current.resolve(true);
        }}
        onCancel={() => {
          const current = pendingDeleteAction;
          setPendingDeleteAction(null);
          current?.resolve(false);
        }}
      />

      <OfflineIndicator />
      <SuccessPopup popup={popup} onClose={() => setPopup(null)} />
    </div>
  );
}
