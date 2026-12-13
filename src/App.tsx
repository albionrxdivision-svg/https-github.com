import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Lock,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AccountsTab } from './components/AccountsTab';
import { DesktopSidebar } from './components/DesktopSidebar';
import { LedgerTab } from './components/LedgerTab';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OverviewTab } from './components/OverviewTab';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ReportsPopupModal } from './components/ReportsPopupModal';
import { ReportsTab } from './components/ReportsTab';
import { SettingsPopupModal } from './components/SettingsPopupModal';
import { SettingsTab } from './components/SettingsTab';
import { TopBar } from './components/TopBar';
import {
  createSampleDepotState,
  DEFAULT_APP_STATE,
  DEFAULT_ONLINE_PAYMENT_CONFIG,
  WEBSITE_BASE_URL,
} from './data/bankDirectory';
import {
  attachDepotCloudListeners,
  deleteCloudMember,
  deleteCloudMonthlySales,
  deleteCloudTakaJoma,
  deleteCloudTransaction,
  extractCloudErrorMessage,
  signInWithGoogleCloud,
  signOutGoogleCloud,
  subscribeAuthUser,
  updateCloudTakaJomaStatus,
  writeCloudMember,
  writeCloudMonthlySales,
  writeCloudTakaJoma,
  writeCloudTransaction,
} from './services/cloudSync';
import {
  DepotAppState,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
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
  calculateDepotNetSummary,
  currentYearMonth,
  formatDisplayMonth,
  shiftYearMonth,
  todayIso,
} from './utils/depotCalculators';

const STORAGE_STATE_KEY = 'rangpur_depot_web_state_v1';
const VOICE_PREFS_KEY = 'rangpur_depot_voice_prefs_v1';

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

  // Optional session lock (only active if user explicitly clicks Lock Session Now)
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(false);
  const [unlockPin, setUnlockPin] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string>('');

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

  // Firebase Auth & Firestore Live Sync
  useEffect(() => {
    const unsubAuth = subscribeAuthUser((user) => {
      setCloudUser(user);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!cloudUser) return;
    const detach = attachDepotCloudListeners(cloudUser.uid, {
      onTransactions: (transactions) => persistState((prev) => ({ ...prev, transactions })),
      onMembers: (members) => persistState((prev) => ({ ...prev, members })),
      onTakaJoma: (memberTakaJoma) => persistState((prev) => ({ ...prev, memberTakaJoma })),
      onMonthlySales: (monthlySales) => persistState((prev) => ({ ...prev, monthlySales })),
      onAppConfig: (docs) => {
        const authDoc = docs.find((d) => d.id === 'admin_auth');
        const linkDoc = docs.find((d) => d.id === 'member_app_link');
        persistState((prev) => ({
          ...prev,
          adminAuth:
            authDoc && typeof authDoc.loginId === 'string' && typeof authDoc.passwordHash === 'string'
              ? {
                  loginId: authDoc.loginId,
                  passwordHash: authDoc.passwordHash,
                  defaultPassword: Boolean(authDoc.defaultPassword),
                }
              : prev.adminAuth,
          memberAppDownloadUrl:
            linkDoc && typeof linkDoc.downloadUrl === 'string' && linkDoc.downloadUrl.trim()
              ? linkDoc.downloadUrl.trim()
              : prev.memberAppDownloadUrl,
        }));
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
      userId: 'local_rafiqul',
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
    persistState((prev) => ({
      ...prev,
      memberTakaJoma: [...prev.memberTakaJoma, newDep],
    }));
    if (cloudUser) {
      try {
        await writeCloudTakaJoma(cloudUser.uid, newDep);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Saved locally; cloud deposit failed.'));
      }
    }
  };

  const handleUpdateDepositStatus = async (id: string, nextStatus: TakaJomaStatus) => {
    persistState((prev) => ({
      ...prev,
      memberTakaJoma: prev.memberTakaJoma.map((d) =>
        d.id === id ? { ...d, approvalStatus: nextStatus, reviewedAtMs: Date.now() } : d
      ),
    }));
    if (cloudUser) {
      try {
        await updateCloudTakaJomaStatus(cloudUser.uid, id, nextStatus);
      } catch (err) {
        setCloudError(extractCloudErrorMessage(err, 'Could not update deposit status in cloud.'));
      }
    }
  };

  const handleDeleteDeposit = async (id: string) => {
    persistState((prev) => ({
      ...prev,
      memberTakaJoma: prev.memberTakaJoma.filter((d) => d.id !== id),
    }));
    if (cloudUser) {
      try {
        await deleteCloudTakaJoma(cloudUser.uid, id);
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
      await signInWithGoogleCloud();
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/unauthorized-domain') {
        setCloudError(
          `Add "${window.location.hostname}" under Firebase Console -> Authentication -> Authorized domains to enable live Google Cloud Sync on this host, or use JSON Backup Import below.`
        );
      } else {
        setCloudError(firebaseErr?.message || 'Google Sign-In failed. You can still use local mode & JSON Backup.');
      }
    } finally {
      setCloudBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleCloud();
    setCloudUser(null);
  };

  const handleImportBackupJson = async (file: File) => {
    setCloudError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        persistState((prev) => ({ ...prev, transactions: parsed }));
      } else if (parsed && typeof parsed === 'object') {
        persistState((prev) => ({
          ...prev,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : prev.transactions,
          members: Array.isArray(parsed.members) ? parsed.members : prev.members,
          memberTakaJoma: Array.isArray(parsed.memberTakaJoma)
            ? parsed.memberTakaJoma
            : prev.memberTakaJoma,
          monthlySales: Array.isArray(parsed.monthlySales) ? parsed.monthlySales : prev.monthlySales,
          onlinePaymentConfig: parsed.onlinePaymentConfig || prev.onlinePaymentConfig,
          memberAppDownloadUrl: parsed.memberAppDownloadUrl || prev.memberAppDownloadUrl,
        }));
      }
    } catch {
      setCloudError('Could not parse backup JSON. Please choose a valid rafiqul-hisab-full-backup.json file.');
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

  const handleUpdateOnlinePayment = (onlinePaymentConfig: OnlinePaymentConfig) => {
    persistState((prev) => ({ ...prev, onlinePaymentConfig }));
  };

  const handleSetAdminPin = (pin: string) => {
    persistState((prev) => ({
      ...prev,
      adminAuth: {
        ...prev.adminAuth,
        passwordHash: pin,
        defaultPassword: false,
      },
    }));
  };

  const handleUnlockSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockPin.trim() === appState.adminAuth.passwordHash) {
      setIsSessionLocked(false);
      setUnlockPin('');
      setUnlockError('');
    } else {
      setUnlockError('Incorrect passcode.');
    }
  };

  if (isSessionLocked && appState.adminAuth.passwordHash) {
    return (
      <div className="min-h-dvh bg-[#070E1A] text-[#F8FBFF] flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border border-[#1E3352] bg-[#0E1B2E] p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#243B5E] bg-[#091322]">
              <Lock className="h-5 w-5 text-[#00D4FF]" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#F8FBFF]">RANGPUR DEPOT</h1>
              <p className="text-xs text-[#9CB3D1]">Session locked · Enter passcode</p>
            </div>
          </div>
          <form onSubmit={handleUnlockSession} className="space-y-3">
            <input
              type="password"
              required
              autoFocus
              value={unlockPin}
              onChange={(e) => setUnlockPin(e.target.value)}
              placeholder="Enter passcode"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2.5 text-sm text-[#F8FBFF] min-h-[44px]"
            />
            {unlockError && <p className="text-xs text-[#FB7185]">{unlockError}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-[#00D4FF] py-2.5 text-xs font-semibold text-[#061325] min-h-[44px] cursor-pointer"
            >
              Unlock Software
            </button>
          </form>
        </div>
      </div>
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
      />

      <div className="md:pl-60 print:pl-0 min-h-dvh flex flex-col">
        <TopBar
          activeTab={activeTab}
          onSelectTab={(tab) => handleNavigate(tab)}
          onExportBackup={handleExportBackupJson}
        />

        <main className="w-full mx-auto max-w-7xl flex-1 px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {/* Member Portal Link Banner (when ?member=CODE is present) */}
        {memberQueryCode && (
          <div className="no-print mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[#00D4FF]/40 bg-[#0D213D] px-4 py-3 text-xs sm:text-sm">
            <p className="text-[#E0ECFA]">
              Member portal active for <strong className="text-[#00D4FF]">{memberQueryCode}</strong>.
            </p>
            <button
              type="button"
              onClick={() => setMemberQueryCode('')}
              className="rounded-lg border border-[#243B5E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] self-start sm:self-auto cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Workspace Controls Strip */}
        <section
          aria-label="Workspace controls"
          className="no-print mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[#1E3352] bg-[#0E1B2E] px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Month Navigator */}
            <div className="inline-flex items-center rounded-lg border border-[#243B5E] bg-[#091322]">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
                className="flex h-9 w-9 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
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
                className="flex h-9 w-9 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Period Scope Toggle */}
            <div className="inline-flex items-center rounded-lg border border-[#243B5E] bg-[#091322] p-0.5">
              <button
                type="button"
                onClick={() => setReportScope('selected_month')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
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
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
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
            onLockSession={() => setIsSessionLocked(true)}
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
