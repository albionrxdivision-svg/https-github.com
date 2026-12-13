import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AccountsTab } from './components/AccountsTab';
import { AppLoginScreen } from './components/AppLoginScreen';
import { AuthorizedDomainAlert } from './components/AuthorizedDomainAlert';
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
import {
  createSampleDepotState,
  DEFAULT_APP_STATE,
  DEFAULT_ONLINE_PAYMENT_CONFIG,
  WEBSITE_BASE_URL,
} from './data/bankDirectory';
import {
  attachDepotCloudListeners,
  consumeGoogleRedirectResult,
  deleteCloudMember,
  deleteCloudMonthlySales,
  deleteCloudTakaJoma,
  deleteCloudTransaction,
  extractCloudErrorMessage,
  pushAllLocalStateToCloud,
  setupCapacitorGoogleAuthListener,
  signInWithGoogleCloud,
  signInWithGoogleForApkBridge,
  signOutGoogleCloud,
  subscribeAuthUser,
  updateCloudTakaJomaStatus,
  writeCloudAdminAuth,
  writeCloudMember,
  writeCloudMemberAppLink,
  writeCloudMonthlySales,
  writeCloudOnlinePaymentConfig,
  writeCloudTakaJoma,
  writeCloudTransaction,
} from './services/cloudSync';
import {
  hashPasswordPbkdf2,
  verifyAdminCredentials,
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
  shiftYearMonth,
  todayIso,
} from './utils/depotCalculators';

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

interface SavedAppSession {
  role: 'admin' | 'member';
  memberId?: string;
}

function loadSavedSession(): SavedAppSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedAppSession>;
    if (parsed.role === 'admin') return { role: 'admin' };
    if (parsed.role === 'member' && parsed.memberId) {
      return { role: 'member', memberId: String(parsed.memberId) };
    }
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
    if (!raw) return structuredClone(DEFAULT_APP_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_APP_STATE),
      ...parsed,
      onlinePaymentConfig: parsed.onlinePaymentConfig || DEFAULT_ONLINE_PAYMENT_CONFIG,
      adminAuth: {
        ...DEFAULT_APP_STATE.adminAuth,
        ...(parsed.adminAuth || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_APP_STATE);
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
  const [activeTab, setActiveTab] = useState<PortalTab>('home');
  const [settingsSubPage, setSettingsSubPage] = useState<SettingsSubPage>('member_list');
  const [isSettingsPopupOpen, setIsSettingsPopupOpen] = useState<boolean>(false);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('monthly');
  const [isReportsPopupOpen, setIsReportsPopupOpen] = useState<boolean>(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth);
  const [reportScope, setReportScope] = useState<ReportScope>('selected_month');
  const [memberQueryCode, setMemberQueryCode] = useState<string>('');
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudError, setCloudError] = useState<string>('');
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  const [cloudRefreshNonce, setCloudRefreshNonce] = useState<number>(0);
  const [apkBridgeReturnUrl, setApkBridgeReturnUrl] = useState<string>('');
  const isApkAuthBridge = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('apk_auth') === '1';
  }, []);

  // Mobile-identical persistent login session (admin | member | login)
  const initialSession = useMemo(() => loadSavedSession(), []);
  const [appViewMode, setAppViewMode] = useState<'admin' | 'member' | 'login'>(() =>
    initialSession ? initialSession.role : 'login'
  );
  const [activeMemberId, setActiveMemberId] = useState<string | null>(() =>
    initialSession?.role === 'member' ? initialSession.memberId || null : null
  );
  const [canDismissSwitchLogin, setCanDismissSwitchLogin] = useState<boolean>(false);

  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const appStateRef = useRef<DepotAppState>(appState);
  appStateRef.current = appState;
  const autoLinkedUidRef = useRef<string | null>(null);

  const persistState = useCallback((updater: (prev: DepotAppState) => DepotAppState) => {
    setAppState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateVoicePrefs = useCallback((next: VoiceCallCenterPrefs) => {
    setVoicePrefs(next);
    try {
      localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  // Read ?member=CODE URL query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('member') || '').trim();
    if (code) setMemberQueryCode(code);
  }, []);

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
      if (queryCode) {
        setMemberQueryCode(queryCode);
      }

      if (payload.session?.role) {
        const sessionRole = payload.session.role.trim().toUpperCase();
        if (sessionRole === 'ADMIN') {
          saveAppSession({ role: 'admin' });
          setActiveMemberId(null);
          setCanDismissSwitchLogin(false);
          setAppViewMode('admin');
        } else if (sessionRole === 'MEMBER') {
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
            setCanDismissSwitchLogin(false);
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
    const unsubAuth = subscribeAuthUser((user) => {
      if (!active) return;
      setCloudUser(user);
      if (user) setCloudError('');
    });

    const unsubCapacitorAuth = setupCapacitorGoogleAuthListener(
      (user) => {
        if (!active) return;
        setCloudUser(user);
        setCloudError('');
        setCloudBusy(false);
      },
      (err) => {
        if (!active) return;
        setCloudBusy(false);
        setCloudError(extractCloudErrorMessage(err, 'Google Sign-In failed in mobile app.'));
      }
    );

    void consumeGoogleRedirectResult().then(({ user, apkDeepLinkUrl, error }) => {
      if (!active) return;
      if (apkDeepLinkUrl && isApkAuthBridge) {
        setApkBridgeReturnUrl(apkDeepLinkUrl);
        window.location.href = apkDeepLinkUrl;
        return;
      }
      if (user) {
        setCloudUser(user);
        setCloudError('');
      } else if (error) {
        const firebaseErr = error as { code?: string; message?: string };
        if (firebaseErr?.code === 'auth/unauthorized-domain') {
          setCloudError(
            `Add "${window.location.hostname}" under Firebase Console -> Authentication -> Authorized domains to enable live Google Cloud Sync on this host, or use JSON Backup Import below.`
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
    if (!cloudUser) return;
    const detach = attachDepotCloudListeners(cloudUser.uid, {
      onTransactions: (transactions) => {
        setCloudError('');
        persistState((prev) => ({ ...prev, transactions }));
      },
      onMembers: (members) => {
        setCloudError('');
        persistState((prev) => {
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
                incoming.active ?? incoming.isActive ?? localMatch.active ?? localMatch.isActive ?? true,
            };
          });
          return { ...prev, members: mergedMembers };
        });
      },
      onTakaJoma: (memberTakaJoma) => {
        setCloudError('');
        persistState((prev) => ({ ...prev, memberTakaJoma }));
      },
      onMonthlySales: (monthlySales) => {
        setCloudError('');
        persistState((prev) => ({ ...prev, monthlySales }));
      },
      onAppConfig: (docs) => {
        const authDoc = docs.find((d) => d.id === 'admin_auth');
        const linkDoc = docs.find((d) => d.id === 'member_app_link');
        const payDoc = docs.find((d) => d.id === 'online_payment');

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

        persistState((prev) => {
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
              authDoc && typeof authDoc.loginId === 'string' && typeof authDoc.passwordHash === 'string'
                ? {
                    loginId: authDoc.loginId,
                    passwordHash: authDoc.passwordHash,
                    defaultPassword: Boolean(authDoc.defaultPassword),
                  }
                : prev.adminAuth,
            memberAppDownloadUrl: remoteLinkUrl || prev.memberAppDownloadUrl || liveUrl,
            onlinePaymentConfig: nextOnlinePayment,
          };
        });
      },
      onError: (msg) => setCloudError(msg),
    });
    return () => detach();
  }, [cloudUser, cloudRefreshNonce, persistState]);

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
    if (editingId) {
      let updatedMember: Member | undefined;
      persistState((prev) => ({
        ...prev,
        members: prev.members.map((m) => {
          if (m.id !== editingId) return m;
          updatedMember = {
            ...m,
            ...memberInput,
            id: m.id,
            createdAtMs: m.createdAtMs || Date.now(),
          };
          return updatedMember;
        }),
      }));
      if (cloudUser && updatedMember) {
        try {
          await writeCloudMember(cloudUser.uid, updatedMember);
        } catch (err) {
          setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
        }
      }
      return;
    }

    const newMember: Member = {
      ...memberInput,
      id: `web_m_${Date.now()}`,
      createdAtMs: Date.now(),
    };
    persistState((prev) => ({ ...prev, members: [...prev.members, newMember] }));
    if (cloudUser) {
      try {
        await writeCloudMember(cloudUser.uid, newMember);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
      }
    }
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
    if (cloudUser && updated) {
      try {
        await writeCloudMember(cloudUser.uid, updated);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Cloud member update failed.'));
      }
    }
  };

  const handleDeleteMember = async (id: string) => {
    persistState((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
    }));
    if (cloudUser) {
      try {
        await deleteCloudMember(cloudUser.uid, id);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Cloud delete member failed.'));
      }
    }
  };

  const handleAddTransaction = async (txInput: Omit<HisabTransaction, 'id'>) => {
    const newTx: HisabTransaction = {
      ...txInput,
      id: `web_tx_${Date.now()}`,
      userId: txInput.userId || 'local_rafiqul',
      createdAtMs: Date.now(),
    };
    persistState((prev) => ({ ...prev, transactions: [newTx, ...prev.transactions] }));
    if (cloudUser) {
      try {
        await writeCloudTransaction(cloudUser.uid, newTx);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sync failed.'));
      }
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    persistState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    if (cloudUser) {
      try {
        await deleteCloudTransaction(cloudUser.uid, id);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Cloud transaction delete failed.'));
      }
    }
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
    if (cloudUser) {
      try {
        await writeCloudTakaJoma(cloudUser.uid, newDep);
        if (validLinkedTx) {
          await writeCloudTransaction(cloudUser.uid, validLinkedTx);
        }
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud deposit failed.'));
      }
    }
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

    if (cloudUser) {
      try {
        await updateCloudTakaJomaStatus(cloudUser.uid, id, nextStatus);
        if (nextStatus === 'APPROVED' && validLinkedTx) {
          await writeCloudTransaction(cloudUser.uid, validLinkedTx);
        } else if (nextStatus === 'REJECTED' && hadLinkedTx) {
          await deleteCloudTransaction(cloudUser.uid, linkedTxId);
        }
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Could not update deposit status in cloud.'));
      }
    }
  };

  const handleDeleteDeposit = async (id: string) => {
    const linkedTxId = `taka_joma_${id}`;
    const hadLinkedTx = appStateRef.current.transactions.some((t) => t.id === linkedTxId);
    persistState((prev) => ({
      ...prev,
      memberTakaJoma: prev.memberTakaJoma.filter((d) => d.id !== id),
      transactions: prev.transactions.filter((t) => t.id !== linkedTxId),
    }));
    if (cloudUser) {
      try {
        await deleteCloudTakaJoma(cloudUser.uid, id);
        if (hadLinkedTx) {
          await deleteCloudTransaction(cloudUser.uid, linkedTxId);
        }
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Cloud deposit delete failed.'));
      }
    }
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
    if (cloudUser) {
      try {
        await writeCloudMonthlySales(cloudUser.uid, record);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud sales write failed.'));
      }
    }
  };

  const handleBulkSaveSales = async (records: MonthlySalesRecord[]) => {
    persistState((prev) => {
      const next = [...prev.monthlySales];
      for (const rec of records) {
        const idx = next.findIndex(
          (s) =>
            s.yearMonth === rec.yearMonth &&
            (s.id === rec.id ||
              (s.code && rec.code && s.code.toLowerCase() === rec.code.toLowerCase()))
        );
        if (idx >= 0) next[idx] = rec;
        else next.push(rec);
      }
      return { ...prev, monthlySales: next };
    });
    if (cloudUser) {
      for (const rec of records) {
        try {
          await writeCloudMonthlySales(cloudUser.uid, rec);
        } catch {
          // Continue bulk write
        }
      }
    }
  };

  const handleDeleteSalesRecord = async (id: string) => {
    persistState((prev) => ({
      ...prev,
      monthlySales: prev.monthlySales.filter((s) => s.id !== id),
    }));
    if (cloudUser) {
      try {
        await deleteCloudMonthlySales(cloudUser.uid, id);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Cloud sales delete failed.'));
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setCloudError('');
    setCloudBusy(true);
    try {
      const user = await signInWithGoogleCloud(appState.memberAppDownloadUrl);
      if (user) {
        setCloudUser(user);
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/unauthorized-domain') {
        setCloudError(
          `Add "${window.location.hostname}" under Firebase Console -> Authentication -> Authorized domains to enable live Google Cloud Sync on this host, or use JSON Backup Import below.`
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

  const handlePushLocalToCloud = async (): Promise<number> => {
    if (!cloudUser) return 0;
    setCloudError('');
    setCloudBusy(true);
    try {
      const count = await pushAllLocalStateToCloud(cloudUser.uid, appState);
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
    await signOutGoogleCloud();
    setCloudUser(null);
    setCloudError('');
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
    } catch {
      setCloudError(
        'Could not parse backup JSON. Please choose a valid rafiqul-hisab-full-backup.json file.'
      );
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
    a.download = 'rafiqul-hisab-full-backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleLoadSampleData = () => {
    const sample = createSampleDepotState(selectedMonth, todayIso());
    persistState(() => sample);
  };

  const handleResetLocalData = () => {
    persistState(() => structuredClone(DEFAULT_APP_STATE));
  };

  const handleUpdateOnlinePayment = async (onlinePaymentConfig: OnlinePaymentConfig) => {
    persistState((prev) => ({ ...prev, onlinePaymentConfig }));
    if (cloudUser) {
      try {
        await writeCloudOnlinePaymentConfig(cloudUser.uid, onlinePaymentConfig);
      } catch (err) {
        setCloudError(
          extractCloudErrorMessage(err, 'Saved locally; online payment cloud sync failed.')
        );
      }
    }
  };

  const handleUpdateMemberAppUrl = async (rawUrl: string) => {
    const cleanUrl = rawUrl.trim() || getLiveWebsiteBaseUrl();
    persistState((prev) => ({ ...prev, memberAppDownloadUrl: cleanUrl }));
    if (cloudUser) {
      try {
        await writeCloudMemberAppLink(cloudUser.uid, cleanUrl);
      } catch (err) {
        setCloudError(
          extractCloudErrorMessage(err, 'Saved locally; website link cloud sync failed.')
        );
      }
    }
  };

  const handleSetAdminPin = async (pin: string) => {
    const nextLoginId = appState.adminAuth.loginId || 'rangpur';
    if (!pin) {
      const defaultHash = await hashPasswordPbkdf2('rangpur', 4);
      persistState((prev) => ({
        ...prev,
        adminAuth: {
          ...prev.adminAuth,
          loginId: nextLoginId,
          passwordHash: defaultHash,
          defaultPassword: true,
        },
      }));
      if (cloudUser) {
        try {
          await writeCloudAdminAuth(cloudUser.uid, nextLoginId, defaultHash, true);
        } catch (err) {
          setCloudError(
            extractCloudErrorMessage(err, 'Reset locally; cloud auth reset sync failed.')
          );
        }
      }
      return;
    }

    const nextHash = await hashPasswordPbkdf2(pin, 4);
    persistState((prev) => ({
      ...prev,
      adminAuth: {
        ...prev.adminAuth,
        loginId: nextLoginId,
        passwordHash: nextHash,
        defaultPassword: false,
      },
    }));
    if (cloudUser) {
      try {
        await writeCloudAdminAuth(cloudUser.uid, nextLoginId, nextHash, false);
      } catch (err) {
        setCloudError(
          extractCloudErrorMessage(err, 'Passcode saved locally; cloud auth sync failed.')
        );
      }
    }
  };

  const handleAppLogout = () => {
    saveAppSession(null);
    setCanDismissSwitchLogin(false);
    setActiveMemberId(null);
    setAppViewMode('login');
  };

  const handleOpenSwitchLogin = () => {
    setCanDismissSwitchLogin(true);
    setAppViewMode('login');
  };

  const handleAppLoginAttempt = async (
    loginId: string,
    password: string
  ): Promise<string | null> => {
    const isAdmin = await verifyAdminCredentials(loginId, password, appState.adminAuth);
    if (isAdmin) {
      saveAppSession({ role: 'admin' });
      setCanDismissSwitchLogin(false);
      setActiveMemberId(null);
      setAppViewMode('admin');
      return null;
    }

    const memberRes = await verifyMemberCredentials(loginId, password, appState.members);
    if (memberRes.status === 'success') {
      saveAppSession({ role: 'member', memberId: memberRes.member.id });
      setCanDismissSwitchLogin(false);
      setActiveMemberId(memberRes.member.id);
      setAppViewMode('member');
      return null;
    }
    if (memberRes.status === 'inactive') {
      return 'Your member account is inactive. Please contact the admin.';
    }
    return 'Invalid Login ID or password.';
  };

  const activeMember = useMemo(
    () =>
      activeMemberId
        ? appState.members.find((m) => m.id === activeMemberId) || null
        : null,
    [activeMemberId, appState.members]
  );

  const matchedQueryMember = useMemo(() => {
    const clean = memberQueryCode.trim().toLowerCase();
    if (!clean) return null;
    return (
      appState.members.find((m) => (m.code || '').trim().toLowerCase() === clean) || null
    );
  }, [memberQueryCode, appState.members]);

  if (isApkAuthBridge) {
    return (
      <div className="min-h-dvh bg-[#070E1A] text-[#F8FBFF] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#1E3352] bg-[#0E1B2E] p-6 space-y-5 shadow-2xl">
          <div className="space-y-1 text-center">
            <h1 className="text-lg font-bold text-[#F8FBFF]">Rafiqul Islam</h1>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#00D4FF]">
              RANGPUR DEPOT · Mobile APK Google Sync
            </p>
            <p className="pt-2 text-xs text-[#9CB3D1]">
              Sign in with Google below and you will be returned straight to the mobile app with live Cloud Sync connected.
            </p>
          </div>

          <button
            type="button"
            disabled={cloudBusy}
            onClick={async () => {
              setCloudError('');
              setCloudBusy(true);
              try {
                const deepLink = await signInWithGoogleForApkBridge();
                if (deepLink) {
                  setApkBridgeReturnUrl(deepLink);
                  window.location.href = deepLink;
                }
              } catch (err: unknown) {
                const firebaseErr = err as { code?: string; message?: string };
                if (firebaseErr?.code === 'auth/unauthorized-domain') {
                  setCloudError(
                    `Add "${window.location.hostname}" under Firebase Console -> Authentication -> Authorized domains to enable Google Sign-In.`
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

  if (appViewMode === 'login') {
    return (
      <AppLoginScreen
        initialLoginId={memberQueryCode || ''}
        cloudUser={cloudUser}
        cloudError={cloudError}
        cloudBusy={cloudBusy}
        canDismiss={canDismissSwitchLogin}
        onDismiss={() => setAppViewMode(activeMember ? 'member' : 'admin')}
        onGoogleSignIn={handleGoogleSignIn}
        onLoginAttempt={handleAppLoginAttempt}
      />
    );
  }

  if (appViewMode === 'member') {
    if (!activeMember) {
      return (
        <AppLoginScreen
          initialLoginId={memberQueryCode || ''}
          cloudUser={cloudUser}
          cloudError={cloudError}
          cloudBusy={cloudBusy}
          canDismiss={false}
          onGoogleSignIn={handleGoogleSignIn}
          onLoginAttempt={handleAppLoginAttempt}
        />
      );
    }

    return (
      <MemberPortalApp
        member={activeMember}
        appState={appState}
        cloudUser={cloudUser}
        onSubmitDeposit={handleSubmitDeposit}
        onAddPersonalTransaction={handleAddTransaction}
        onUpdateMember={(updated) => handleSaveMember(updated, updated.id)}
        onSwitchToAdminPortal={() => {
          saveAppSession({ role: 'admin' });
          setActiveMemberId(null);
          setAppViewMode('admin');
        }}
        onLogout={handleAppLogout}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#070E1A] text-[#F8FBFF]">
      <DesktopSidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        pendingDepositCount={pendingDepositCount}
        cloudSynced={Boolean(cloudUser)}
        onOpenCloudSync={() => handleNavigate('settings', 'cloud_sync')}
        onOpenMobileLogin={handleOpenSwitchLogin}
        onExportBackup={handleExportBackupJson}
        onLogout={handleAppLogout}
      />

      <div className="md:pl-60 print:pl-0 min-h-dvh flex flex-col">
        <main className="w-full flex-1 px-2 sm:px-3 pt-2.5 pb-20 md:pb-6">
          {/* Member Portal Link Banner (when ?member=CODE is present) */}
          {memberQueryCode && (
            <div className="no-print mb-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-[#00D4FF]/40 bg-[#0D213D] px-3 py-2 text-xs sm:text-sm">
              <p className="text-[#E0ECFA]">
                Member portal active for <strong className="text-[#00D4FF]">{memberQueryCode}</strong>.
              </p>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    if (matchedQueryMember) {
                      saveAppSession({ role: 'member', memberId: matchedQueryMember.id });
                      setActiveMemberId(matchedQueryMember.id);
                      setAppViewMode('member');
                    } else {
                      handleOpenSwitchLogin();
                    }
                  }}
                  className="rounded-lg bg-[#00D4FF] px-3 py-1.5 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] cursor-pointer"
                >
                  {matchedQueryMember ? 'Open Member App' : 'Member Login'}
                </button>
                <button
                  type="button"
                  onClick={() => setMemberQueryCode('')}
                  className="rounded-lg border border-[#243B5E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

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

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => handleNavigate('settings', 'cloud_sync')}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
              >
                <Cloud className={`h-3.5 w-3.5 ${cloudUser ? 'text-[#34F59B]' : 'text-[#738BA8]'}`} />
                <span>{cloudUser ? 'Cloud Synced' : 'Local Mode'}</span>
              </button>
            </div>
          </section>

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
              voicePrefs={voicePrefs}
              onUpdateVoicePrefs={handleUpdateVoicePrefs}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleRefresh={() => setCloudRefreshNonce((n) => n + 1)}
              onPushLocalToCloud={handlePushLocalToCloud}
              onGoogleSignOut={handleGoogleSignOut}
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
              onSaveSalesRecord={handleSaveSalesRecord}
              onBulkSaveSales={handleBulkSaveSales}
              onDeleteSalesRecord={handleDeleteSalesRecord}
              onSetAdminPin={handleSetAdminPin}
              onUpdateMemberAppUrl={handleUpdateMemberAppUrl}
              onLockSession={handleAppLogout}
              onLoadSampleData={handleLoadSampleData}
              onResetLocalData={handleResetLocalData}
            />
          )}

          <footer className="no-print mt-10 border-t border-[#172842] pt-5 text-center text-xs text-[#738BA8]">
            RANGPUR DEPOT · Rafiqul Islam Web Software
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

      <OfflineIndicator />
    </div>
  );
}
