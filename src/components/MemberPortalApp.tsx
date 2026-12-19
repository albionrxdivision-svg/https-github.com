import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Store,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { ALL_PAYMENT_METHODS } from '../data/bankDirectory';
import {
  DepotAppState,
  Member,
  MemberTakaJoma,
  PaymentChannel,
} from '../types/depot';
import {
  buildAllDaSummaries,
  buildApkDownloadUrl,
  buildDepotWiseReport,
  buildScopedMemberSummaries,
  calculateMemberSummary,
  classifyPaymentMethodLabel,
  copyTextToClipboard,
  currentYearMonth,
  formatDisplayDate,
  formatDisplayMonth,
  formatTaka,
  isAmDesignation,
  isDaDesignation,
  isDepotLeaderDesignation,
  normalizeCodeKey,
  normalizeDepotGroupKey,
  shiftYearMonth,
  todayIso,
} from '../utils/depotCalculators';
import {
  hashPasswordPbkdf2,
  normalizeMemberCode,
  verifyPasswordPbkdf2,
} from '../utils/passwordHasher';
import { isMobileApkRuntime } from '../utils/platformMode';
import {
  findDuplicateDepositSubmission,
  prepareSlipImageFile,
  saveSlipPhoto,
} from '../utils/slipPhotoStore';
import { buildSlipSubmissionNote, scanDepositSlipImage } from '../utils/slipScanner';
import { AuthorizedDomainAlert } from './AuthorizedDomainAlert';
import { SlipPhotoCell, SlipPhotoModal } from './SlipPhotoViewer';

type MemberTab = 'home' | 'hisab' | 'pay' | 'profile';

interface MemberCredentialsUpdatePayload {
  code: string;
  passwordHash?: string;
  isDefaultPassword?: boolean;
}

interface MemberPortalAppProps {
  member: Member;
  appState: DepotAppState;
  cloudUser: User | null;
  cloudBusy?: boolean;
  cloudError?: string;
  autoSyncEnabled: boolean;
  autoAppUpdateEnabled: boolean;
  lastCloudSyncAtMs: number;
  onToggleAutoSync: (enabled: boolean) => void;
  onToggleAutoAppUpdate: (enabled: boolean) => void;
  onConnectCloudSync: () => Promise<void> | void;
  onSyncNow: () => void;
  onCheckAppUpdate: () => Promise<'updated' | 'up_to_date' | 'unavailable'>;
  onUpdateMemberCredentials: (payload: MemberCredentialsUpdatePayload) => Promise<void>;
  onSubmitDeposit?: (entry: Omit<MemberTakaJoma, 'id'>) => Promise<void>;
  onOpenAdminLogin?: () => void;
  onLogout: () => void;
}

const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  BKASH: 'Bkash',
  NAGAD: 'Nagad',
  ROCKET: 'Transfer',
  BANK: 'IBBL / Transfer',
};

export const MemberPortalApp: React.FC<MemberPortalAppProps> = ({
  member,
  appState,
  cloudUser,
  cloudBusy = false,
  cloudError = '',
  autoSyncEnabled,
  autoAppUpdateEnabled,
  lastCloudSyncAtMs,
  onToggleAutoSync,
  onToggleAutoAppUpdate,
  onConnectCloudSync,
  onSyncNow,
  onCheckAppUpdate,
  onUpdateMemberCredentials,
  onSubmitDeposit,
  onOpenAdminLogin,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<MemberTab>('home');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth);
  const [hisabScope, setHisabScope] = useState<'selected_month' | 'all_time'>('all_time');
  const [daScope, setDaScope] = useState<'selected_month' | 'all_time'>('selected_month');
  const isInstalledApk = useMemo(() => isMobileApkRuntime(), []);
  const appSettingsRef = useRef<HTMLElement | null>(null);
  const [syncNotice, setSyncNotice] = useState('');
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateNotice, setUpdateNotice] = useState('');
  const [viewerPhotoUrl, setViewerPhotoUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Member Collection / Taka Joma submission state
  const [depDate, setDepDate] = useState<string>(() => todayIso());
  const [depBank, setDepBank] = useState<string>('Bkash');
  const [depAmount, setDepAmount] = useState<string>('');
  const [depNote, setDepNote] = useState<string>('');
  const [depSlipHash, setDepSlipHash] = useState<string>('');
  const [depSlipPreviewUrl, setDepSlipPreviewUrl] = useState<string>('');
  const [depScannedTrxId, setDepScannedTrxId] = useState<string>('');
  const [depSlipUploading, setDepSlipUploading] = useState<boolean>(false);
  const [depError, setDepError] = useState<string>('');
  const [depSuccess, setDepSuccess] = useState<string>('');

  // Change Login ID (Code) & Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newCodeInput, setNewCodeInput] = useState(() => member.code || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [credStatus, setCredStatus] = useState('');
  const [credError, setCredError] = useState('');
  const [credSaving, setCredSaving] = useState(false);

  useEffect(() => {
    setNewCodeInput(member.code || '');
  }, [member.code]);

  const cleanMemberCode = useMemo(
    () => normalizeMemberCode(member.code).toLowerCase(),
    [member.code]
  );
  const cleanMemberName = useMemo(
    () => member.name.trim().toLowerCase(),
    [member.name]
  );

  const isHierarchyLeader = useMemo(
    () => isAmDesignation(member.designation) || isDepotLeaderDesignation(member.designation),
    [member.designation]
  );
  const isDepotLeader = useMemo(
    () => isDepotLeaderDesignation(member.designation),
    [member.designation]
  );

  const allTimeScopedSummaries = useMemo(
    () =>
      isHierarchyLeader
        ? buildScopedMemberSummaries(
            appState.members,
            appState.monthlySales,
            appState.memberTakaJoma,
            selectedMonth,
            'all_time'
          )
        : [],
    [isHierarchyLeader, appState.members, appState.monthlySales, appState.memberTakaJoma, selectedMonth]
  );

  const monthScopedSummaries = useMemo(
    () =>
      isHierarchyLeader
        ? buildScopedMemberSummaries(
            appState.members,
            appState.monthlySales,
            appState.memberTakaJoma,
            selectedMonth,
            'selected_month'
          )
        : [],
    [isHierarchyLeader, appState.members, appState.monthlySales, appState.memberTakaJoma, selectedMonth]
  );

  const memberSummary = useMemo(() => {
    const direct = calculateMemberSummary(
      member,
      appState.monthlySales,
      appState.memberTakaJoma,
      selectedMonth,
      'all_time'
    );
    if (!isHierarchyLeader) return direct;
    const rolled =
      allTimeScopedSummaries.find(
        (s) =>
          s.memberId === member.id ||
          (cleanMemberCode && normalizeCodeKey(s.code) === cleanMemberCode)
      ) || null;
    return rolled || direct;
  }, [
    member,
    appState.monthlySales,
    appState.memberTakaJoma,
    selectedMonth,
    isHierarchyLeader,
    allTimeScopedSummaries,
    cleanMemberCode,
  ]);

  const monthSummary = useMemo(() => {
    const direct = calculateMemberSummary(
      member,
      appState.monthlySales,
      appState.memberTakaJoma,
      selectedMonth,
      'selected_month'
    );
    if (!isHierarchyLeader) return direct;
    const rolled =
      monthScopedSummaries.find(
        (s) =>
          s.memberId === member.id ||
          (cleanMemberCode && normalizeCodeKey(s.code) === cleanMemberCode)
      ) || null;
    return rolled || direct;
  }, [
    member,
    appState.monthlySales,
    appState.memberTakaJoma,
    selectedMonth,
    isHierarchyLeader,
    monthScopedSummaries,
    cleanMemberCode,
  ]);

  const isDa = useMemo(() => isDaDesignation(member.designation), [member.designation]);
  const daAreaSummary = useMemo(() => {
    if (!isDa) return null;
    const allDa = buildAllDaSummaries(
      appState.members,
      appState.monthlySales,
      selectedMonth,
      daScope
    );
    return allDa.find((d) => d.daMember.id === member.id) || null;
  }, [isDa, appState.members, appState.monthlySales, selectedMonth, daScope, member.id]);

  const leaderDepotSummaries = useMemo(() => {
    if (!isDepotLeader) return [];
    const targetKeys = new Set<string>();
    const addDepotTokens = (raw: string | undefined) => {
      String(raw || '')
        .split(/[,;/|&]+/)
        .forEach((part) => {
          const k = normalizeDepotGroupKey(part);
          if (k && k !== 'all' && k !== 'head' && k !== 'head office') {
            targetKeys.add(k);
          }
        });
    };
    addDepotTokens(member.depot || member.zone);

    // Include any depot from joint sales rows or team summaries listing this leader's code or name
    for (const s of [...allTimeScopedSummaries, ...monthScopedSummaries]) {
      const codeTokens = String(s.code || '')
        .split(/[,;/|&]+/)
        .map((c) => normalizeCodeKey(c))
        .filter(Boolean);
      const nameTokens = String(s.name || '')
        .split(/[,;/|&]+/)
        .map((n) => n.trim().toLowerCase())
        .filter(Boolean);
      const matchesJoint =
        (cleanMemberCode && codeTokens.includes(cleanMemberCode)) ||
        (cleanMemberName && nameTokens.includes(cleanMemberName));
      if (matchesJoint) {
        addDepotTokens(s.depot);
      }
    }

    const monthDepots = buildDepotWiseReport(monthScopedSummaries);
    const allTimeDepots = buildDepotWiseReport(allTimeScopedSummaries);
    const allTimeByKey = new Map(allTimeDepots.map((d) => [d.key, d]));

    const keysFromReport = new Set<string>();
    const mergedKeys = new Set([
      ...monthDepots.map((d) => d.key),
      ...allTimeDepots.map((d) => d.key),
    ]);

    const rows = [...mergedKeys]
      .filter((key) => {
        if (key === 'UNASSIGNED') return false;
        const cleanDepotKey = key.replace(/^DEPOT:/, '');
        if (targetKeys.size === 0) return true;
        return targetKeys.has(cleanDepotKey);
      })
      .map((key) => {
        keysFromReport.add(key);
        const mRow = monthDepots.find((d) => d.key === key) || null;
        const aRow = allTimeByKey.get(key) || null;
        return {
          key,
          title: mRow?.title || aRow?.title || key.replace(/^DEPOT:/, ''),
          monthRow: mRow,
          allTimeRow: aRow,
        };
      });

    return rows;
  }, [
    isDepotLeader,
    member.depot,
    member.zone,
    allTimeScopedSummaries,
    monthScopedSummaries,
    cleanMemberCode,
    cleanMemberName,
  ]);

  // All sales records matched by this member's Code (with name fallback only when code is absent)
  const allMemberSales = useMemo(() => {
    return [...appState.monthlySales]
      .filter((s) => {
        const recCode = normalizeMemberCode(s.code).toLowerCase();
        if (cleanMemberCode && recCode) return recCode === cleanMemberCode;
        const recName = String(s.name || '').trim().toLowerCase();
        return Boolean(cleanMemberName) && recName === cleanMemberName;
      })
      .sort((a, b) => (b.yearMonth || '').localeCompare(a.yearMonth || ''));
  }, [appState.monthlySales, cleanMemberCode, cleanMemberName]);

  // All deposits matched by memberId or Code
  const allMemberDeposits = useMemo(() => {
    return [...appState.memberTakaJoma]
      .filter((d) => {
        if (d.memberId && d.memberId === member.id) return true;
        const entryCode = normalizeMemberCode(d.code).toLowerCase();
        if (cleanMemberCode && entryCode) return entryCode === cleanMemberCode;
        const entryName = String(d.name || '').trim().toLowerCase();
        return Boolean(cleanMemberName) && entryName === cleanMemberName;
      })
      .sort(
        (a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
  }, [appState.memberTakaJoma, member.id, cleanMemberCode, cleanMemberName]);

  const scopedMemberSales = useMemo(() => {
    if (hisabScope === 'all_time') return allMemberSales;
    return allMemberSales.filter((s) => s.yearMonth === selectedMonth);
  }, [allMemberSales, hisabScope, selectedMonth]);

  const scopedMemberDeposits = useMemo(() => {
    if (hisabScope === 'all_time') return allMemberDeposits;
    return allMemberDeposits.filter((d) => !d.date || d.date.startsWith(selectedMonth));
  }, [allMemberDeposits, hisabScope, selectedMonth]);

  // Month-by-month breakdown across every month this member (or their depot/area team for leaders) has sales or deposits
  const monthlyBreakdown = useMemo(() => {
    const months = new Set<string>();
    const sourceSales = isHierarchyLeader ? appState.monthlySales : allMemberSales;
    const sourceDeposits = isHierarchyLeader ? appState.memberTakaJoma : allMemberDeposits;
    for (const s of sourceSales) {
      if (s.yearMonth && /^[0-9]{4}-[0-9]{2}$/.test(s.yearMonth)) {
        months.add(s.yearMonth);
      }
    }
    for (const d of sourceDeposits) {
      const ym = String(d.date || '').slice(0, 7);
      if (/^[0-9]{4}-[0-9]{2}$/.test(ym)) {
        months.add(ym);
      }
    }
    return Array.from(months)
      .sort((a, b) => b.localeCompare(a))
      .map((ym) => {
        const direct = calculateMemberSummary(
          member,
          appState.monthlySales,
          appState.memberTakaJoma,
          ym,
          'selected_month'
        );
        if (!isHierarchyLeader) {
          return { yearMonth: ym, summary: direct };
        }
        const scoped = buildScopedMemberSummaries(
          appState.members,
          appState.monthlySales,
          appState.memberTakaJoma,
          ym,
          'selected_month'
        );
        const rolled =
          scoped.find(
            (s) =>
              s.memberId === member.id ||
              (cleanMemberCode && normalizeCodeKey(s.code) === cleanMemberCode)
          ) || null;
        return {
          yearMonth: ym,
          summary: rolled || direct,
        };
      });
  }, [
    isHierarchyLeader,
    allMemberSales,
    allMemberDeposits,
    member,
    appState.members,
    appState.monthlySales,
    appState.memberTakaJoma,
    cleanMemberCode,
  ]);

  // Read-only personal ledger transactions (if any exist from prior records)
  const personalOwnerKey = `member_${member.id}`;
  const personalTransactions = useMemo(
    () =>
      appState.transactions
        .filter((t) => t.userId === personalOwnerKey)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [appState.transactions, personalOwnerKey]
  );

  const enabledOnlineAccounts = useMemo(
    () =>
      appState.onlinePaymentConfig.accounts.filter(
        (a) => a.isEnabled && a.channel !== 'ROCKET'
      ),
    [appState.onlinePaymentConfig.accounts]
  );

  const handleCopyAccount = async (id: string, num: string) => {
    const ok = await copyTextToClipboard(num);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleMemberSlipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDepError('');
    setDepSuccess('');
    setDepSlipUploading(true);
    try {
      const { slipHash: nextHash, dataUrl } = await prepareSlipImageFile(file);
      const dupCheck = findDuplicateDepositSubmission(appState.memberTakaJoma, nextHash);
      if (dupCheck.isDuplicate) {
        setDepError(dupCheck.reason);
        return;
      }
      const scan = await scanDepositSlipImage(dataUrl);
      if (scan.isAiGeneratedOrTampered) {
        setDepError(
          `AI-generated or altered slip photo rejected.${scan.aiDetectionReason ? ` (${scan.aiDetectionReason})` : ''}`
        );
        return;
      }
      if (!scan.isValidDepositSlip) {
        setDepError(
          `Uploaded photo is not a valid bank/mobile deposit slip.${scan.aiDetectionReason ? ` (${scan.aiDetectionReason})` : ''}`
        );
        return;
      }
      const trxDup = findDuplicateDepositSubmission(
        appState.memberTakaJoma,
        nextHash,
        scan.transactionId,
        scan.amount
      );
      if (trxDup.isDuplicate) {
        setDepError(trxDup.reason);
        return;
      }
      await saveSlipPhoto(nextHash, dataUrl);
      setDepSlipHash(nextHash);
      setDepSlipPreviewUrl(dataUrl);
      setDepScannedTrxId(scan.transactionId);
      if (scan.detectedChannel) setDepBank(scan.detectedChannel);
      if (scan.amount > 0) setDepAmount(String(scan.amount));
      if (scan.depositDate) setDepDate(scan.depositDate);
      if (scan.transactionId && !depNote.trim()) setDepNote(`TrxID: ${scan.transactionId}`);
    } catch (err) {
      setDepError(err instanceof Error ? err.message : 'Failed to verify slip photo.');
    } finally {
      setDepSlipUploading(false);
    }
  };

  const handleMemberDepositSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitDeposit || depSlipUploading) return;
    setDepError('');
    setDepSuccess('');

    const parsedAmt = Number.parseFloat(depAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setDepError('Enter a valid deposit amount.');
      return;
    }

    if (depSlipHash || depScannedTrxId) {
      const dupCheck = findDuplicateDepositSubmission(
        appState.memberTakaJoma,
        depSlipHash,
        depScannedTrxId,
        parsedAmt
      );
      if (dupCheck.isDuplicate) {
        setDepError(dupCheck.reason);
        return;
      }
    }

    const fallbackNote = buildSlipSubmissionNote(depScannedTrxId, Boolean(depSlipHash));
    const payload: Omit<MemberTakaJoma, 'id'> = {
      memberId: member.id,
      name: member.name,
      code: member.code || '',
      depot: member.depot || member.zone || 'Rangpur Depot',
      designation: member.designation || '',
      area: member.area || '',
      bankName: classifyPaymentMethodLabel(depBank || 'Cash').channelLabel,
      amount: parsedAmt,
      date: depDate || todayIso(),
      note: depNote.trim() || (fallbackNote === 'Admin Entry' ? '' : fallbackNote),
      slipHash: depSlipHash || undefined,
      submittedByRole: 'MEMBER',
      createdAtMs: Date.now(),
      approvalStatus: 'PENDING',
      reviewedAtMs: 0,
    };

    setDepAmount('');
    setDepNote('');
    setDepSlipHash('');
    setDepSlipPreviewUrl('');
    setDepScannedTrxId('');
    setDepSuccess(
      `৳${parsedAmt.toLocaleString('en-IN')} submitted for Code ${member.code || '-'} (${depDate}). Reflected in Bank Collection & Date Wise Bank Statement.`
    );

    void Promise.resolve(onSubmitDeposit(payload)).catch((err) => {
      setDepError(err instanceof Error ? err.message : 'Could not submit deposit.');
    });
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (credSaving) return;
    setCredError('');
    setCredStatus('');

    const existingHash = String(member.passwordHash || '').trim();
    const isDefault = member.isDefaultPassword ?? existingHash.length === 0;
    const codeNorm = normalizeMemberCode(member.code).toLowerCase();

    let currentValid = false;
    if (isDefault && codeNorm && currentPassword.trim().toLowerCase() === codeNorm) {
      currentValid = true;
    } else if (existingHash) {
      currentValid = await verifyPasswordPbkdf2(currentPassword, existingHash);
    }
    if (!currentValid) {
      setCredError(
        isDefault
          ? `Current password is incorrect (your default password is your Code: ${member.code || '-'}).`
          : 'Current password is incorrect.'
      );
      return;
    }

    const nextCode = normalizeMemberCode(newCodeInput);
    if (nextCode.length < 2) {
      setCredError('Login ID (Code) must be at least 2 characters.');
      return;
    }

    const codeChanged = nextCode.toLowerCase() !== codeNorm || nextCode !== (member.code || '');
    const trimmedNewPass = newPassword.trim();
    const passwordChanged = trimmedNewPass.length > 0;

    if (!codeChanged && !passwordChanged) {
      setCredError('Enter a new Login ID (Code) or a new Password to update.');
      return;
    }

    if (passwordChanged) {
      if (trimmedNewPass.length < 4 || trimmedNewPass.length > 128) {
        setCredError('New password must be between 4 and 128 characters.');
        return;
      }
      if (trimmedNewPass !== confirmPassword.trim()) {
        setCredError('New password and confirmation do not match.');
        return;
      }
    }

    setCredSaving(true);
    try {
      const nextHash = passwordChanged ? await hashPasswordPbkdf2(trimmedNewPass, 4) : undefined;
      await onUpdateMemberCredentials({
        code: nextCode,
        ...(nextHash !== undefined
          ? { passwordHash: nextHash, isDefaultPassword: false }
          : {}),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (codeChanged && passwordChanged) {
        setCredStatus(`Login ID (Code) changed to "${nextCode}" and new password saved.`);
      } else if (codeChanged) {
        setCredStatus(
          isDefault
            ? `Login ID (Code) changed to "${nextCode}". Your default password is now "${nextCode}".`
            : `Login ID (Code) changed to "${nextCode}".`
        );
      } else {
        setCredStatus('Password updated and synced.');
      }
    } catch (err) {
      setCredError(err instanceof Error ? err.message : 'Could not update Code or password.');
    } finally {
      setCredSaving(false);
    }
  };

  const apkDownloadUrl = useMemo(
    () => buildApkDownloadUrl(appState.memberAppDownloadUrl),
    [appState.memberAppDownloadUrl]
  );

  const openMobileAppSettings = () => {
    setActiveTab('profile');
    setTimeout(() => {
      appSettingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSyncNowClick = () => {
    onSyncNow();
    setSyncNotice('Synced latest data from Admin.');
    setTimeout(() => setSyncNotice(''), 2500);
  };

  const handleCheckUpdateClick = async () => {
    setUpdateChecking(true);
    setUpdateNotice('');
    try {
      const result = await onCheckAppUpdate();
      if (result === 'updated') {
        setUpdateNotice('New update ready — refreshing...');
      } else if (result === 'up_to_date') {
        setUpdateNotice('App is already up to date.');
      } else {
        setUpdateNotice('Live updates run automatically on website/APK.');
      }
    } finally {
      setUpdateChecking(false);
    }
  };

  const formattedLastSync = useMemo(() => {
    if (!lastCloudSyncAtMs) return '';
    try {
      return new Date(lastCloudSyncAtMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [lastCloudSyncAtMs]);

  const hasCustomPassword = Boolean(member.passwordHash) && member.isDefaultPassword === false;
  const isMemberActive = member.active ?? member.isActive ?? true;

  const memberTabs: Array<{
    id: MemberTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Overview', Icon: Home },
    { id: 'hisab', label: 'Sales & Joma', Icon: ReceiptText },
    { id: 'pay', label: 'Pay Info', Icon: CreditCard },
    { id: 'profile', label: 'Profile', Icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#070E1A] text-[#F8FBFF] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md">
        <div className="flex w-full h-[56px] items-center justify-between gap-3 px-3 sm:px-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[#F8FBFF] truncate">
                {member.name}
              </h1>
              <span className="shrink-0 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#00D4FF]">
                View Only
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={openMobileAppSettings}
              title="Open Sync & Profile Settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3352] bg-[#0E1B2E] px-2 sm:px-2.5 py-1.5 text-[11px] text-[#D4E2F4] hover:border-[#00D4FF]/60 cursor-pointer"
            >
              <Cloud
                className={`h-3.5 w-3.5 ${
                  cloudUser && autoSyncEnabled
                    ? 'text-[#34F59B]'
                    : cloudUser
                      ? 'text-amber-300'
                      : 'text-[#738BA8]'
                }`}
              />
              <span className="hidden xs:inline">
                {cloudUser
                  ? autoSyncEnabled
                    ? 'Auto-Sync'
                    : 'Sync Paused'
                  : 'Local'}
              </span>
            </button>
            <button
              type="button"
              onClick={openMobileAppSettings}
              aria-label="Profile Settings"
              title="Profile & Login Settings"
              className="inline-flex items-center justify-center rounded-lg border border-[#243B5E] bg-[#0E1B2E] p-1.5 text-[#D4E2F4] hover:border-[#00D4FF]/60 hover:text-[#00D4FF] cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>
            {onOpenAdminLogin && (
              <button
                type="button"
                onClick={onOpenAdminLogin}
                title="Admin Login"
                className="inline-flex items-center gap-1 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-2.5 py-1.5 text-xs font-medium text-[#00D4FF] hover:border-[#00D4FF]/60 hover:bg-[#13243C] cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              aria-label="Logout"
              className="inline-flex items-center gap-1 rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-2.5 py-1.5 text-xs font-medium text-[#FDA4AF] hover:bg-[#FB7185]/20 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="w-full flex-1 px-2.5 sm:px-4 pt-3 pb-24 space-y-3.5">
        {/* TAB 1: OVERVIEW (CODE-BASED READ-ONLY DASHBOARD) */}
        {activeTab === 'home' && (
          <div className="space-y-3.5">
            {/* Hero Summary Card */}
            <section className="w-full rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-[#F8FBFF]">{member.name}</h2>
                  <span className="rounded border border-[#00D4FF]/40 bg-[#091322] px-2 py-0.5 font-mono-num text-xs font-semibold text-[#00D4FF]">
                    Code: {member.code || '-'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onSubmitDeposit && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('hisab')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#34F59B] px-3 py-1.5 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Submit Collection</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-1.5 text-xs font-medium text-[#00D4FF] hover:border-[#00D4FF]/60 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>My Profile &amp; Code/Pass</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <div className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9CB3D1]">All-Time Sales (TP+VAT)</p>
                    <p className="mt-0.5 text-[11px] font-mono-num text-[#738BA8]">
                      TP: {formatTaka(memberSummary.uploadedTpSales)}
                    </p>
                  </div>
                  <p className="font-mono-num text-base sm:text-lg font-bold text-[#00D4FF] shrink-0 text-right">
                    {formatTaka(memberSummary.totalSales)}
                  </p>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9CB3D1]">Approved Deposit</p>
                    <p className="mt-0.5 text-[11px] text-[#738BA8]">
                      {memberSummary.approvedCount} approved entries
                    </p>
                  </div>
                  <p className="font-mono-num text-base sm:text-lg font-bold text-[#34F59B] shrink-0 text-right">
                    {formatTaka(memberSummary.approvedJoma)}
                  </p>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9CB3D1]">Pending Deposit</p>
                    <p className="mt-0.5 text-[11px] text-[#738BA8]">
                      {memberSummary.pendingCount} pending review
                    </p>
                  </div>
                  <p className="font-mono-num text-base sm:text-lg font-bold text-amber-300 shrink-0 text-right">
                    {formatTaka(memberSummary.pendingJoma)}
                  </p>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9CB3D1]">
                      {memberSummary.advance > 0 ? 'Advance Balance' : 'Current Dues'}
                    </p>
                    <p className="mt-0.5 text-[11px] font-mono-num text-[#738BA8]">
                      Collection: {memberSummary.collectionPercent}%
                    </p>
                  </div>
                  <p
                    className={`font-mono-num text-base sm:text-lg font-bold shrink-0 text-right ${
                      memberSummary.advance > 0 ? 'text-[#34F59B]' : 'text-[#FB7185]'
                    }`}
                  >
                    {memberSummary.advance > 0
                      ? formatTaka(memberSummary.advance)
                      : formatTaka(memberSummary.dues)}
                  </p>
                </div>
              </div>

            </section>

            {/* Month Selector + Selected Month Summary */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#F8FBFF]">
                  Selected Month — {formatDisplayMonth(selectedMonth)}
                </h3>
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
                    className="bg-transparent px-1.5 text-xs font-medium text-[#F8FBFF] focus:outline-none"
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
              </div>
              <div className="grid grid-cols-1 gap-2.5 text-xs">
                <div className="w-full flex items-center justify-between gap-3 rounded-lg bg-[#091322] px-3.5 py-3 border border-[#172842]">
                  <span className="text-[#9CB3D1]">Month Sales (TP)</span>
                  <span className="font-mono-num font-bold text-[#F8FBFF] text-sm">
                    {formatTaka(monthSummary.uploadedTpSales)}
                  </span>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg bg-[#091322] px-3.5 py-3 border border-[#172842]">
                  <span className="text-[#9CB3D1]">Sale Value (TP+VAT)</span>
                  <span className="font-mono-num font-bold text-[#00D4FF] text-sm">
                    {formatTaka(monthSummary.totalSales)}
                  </span>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg bg-[#091322] px-3.5 py-3 border border-[#172842]">
                  <span className="text-[#9CB3D1]">Approved Deposit</span>
                  <span className="font-mono-num font-bold text-[#34F59B] text-sm">
                    {formatTaka(monthSummary.approvedJoma)}
                  </span>
                </div>
                <div className="w-full flex items-center justify-between gap-3 rounded-lg bg-[#091322] px-3.5 py-3 border border-[#172842]">
                  <span className="text-[#9CB3D1]">
                    {monthSummary.advance > 0 ? 'Month Advance' : 'Month Dues'}
                  </span>
                  <span
                    className={`font-mono-num font-bold text-sm ${
                      monthSummary.advance > 0 ? 'text-[#34F59B]' : 'text-[#FB7185]'
                    }`}
                  >
                    {monthSummary.advance > 0
                      ? formatTaka(monthSummary.advance)
                      : formatTaka(monthSummary.dues)}
                  </span>
                </div>
              </div>
            </section>

            {/* Month-by-Month History (All Months for this Code) */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-[#00D4FF]" />
                  <h3 className="text-sm font-semibold text-[#F8FBFF]">
                    Month-by-Month Summary ({monthlyBreakdown.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('hisab')}
                  className="text-xs font-medium text-[#00D4FF] hover:underline cursor-pointer"
                >
                  View Full Details
                </button>
              </div>
              {monthlyBreakdown.length === 0 ? (
                <p className="text-xs text-[#9CB3D1] py-4">
                  No monthly sales or deposit records found for Code {member.code || '-'} yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#172842] bg-[#091322]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#0B2D3D] text-[#7FE9F6] font-semibold">
                        <th className="px-3 py-2 border-b border-[#1E3E52] whitespace-nowrap">Month</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">Sales TP</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">TP+VAT</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">Approved Joma</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">Dues / Adv</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172842]">
                      {monthlyBreakdown.map(({ yearMonth, summary }) => {
                        const isSelected = yearMonth === selectedMonth;
                        return (
                          <tr
                            key={yearMonth}
                            onClick={() => setSelectedMonth(yearMonth)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-[#132945]' : 'hover:bg-[#102036]'
                            }`}
                          >
                            <td className="px-3 py-2 font-medium text-[#F8FBFF] whitespace-nowrap">
                              {formatDisplayMonth(yearMonth)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num text-[#D4E2F4] whitespace-nowrap">
                              {formatTaka(summary.uploadedTpSales)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num text-[#00D4FF] whitespace-nowrap">
                              {formatTaka(summary.totalSales)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                              {formatTaka(summary.approvedJoma)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono-num font-semibold whitespace-nowrap ${
                                summary.advance > 0 ? 'text-[#34F59B]' : 'text-[#FB7185]'
                              }`}
                            >
                              {summary.advance > 0
                                ? `+${formatTaka(summary.advance)}`
                                : formatTaka(summary.dues)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Depot-Wise Leader Summary (ASM / RSC / RSM / Zonal Manager) */}
            {isDepotLeader && leaderDepotSummaries.length > 0 && (
              <div className="space-y-3">
                {leaderDepotSummaries.map((dep) => (
                  <section
                    key={dep.key}
                    className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#F8FBFF]">
                        {dep.title} Depot — {member.designation || 'Leader'} Summary
                      </h3>
                      <span className="rounded border border-violet-400/50 bg-[#331B5E] px-2 py-0.5 text-[11px] font-bold text-violet-200">
                        {dep.title} Depot
                      </span>
                    </div>

                    {dep.monthRow && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="rounded-lg border border-[#172842] bg-[#091322] px-3 py-2.5">
                          <p className="text-[#9CB3D1]">Month Sale Value</p>
                          <p className="mt-1 font-mono-num font-bold text-[#00D4FF]">
                            {formatTaka(dep.monthRow.totalTpPlusVat)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#172842] bg-[#091322] px-3 py-2.5">
                          <p className="text-[#9CB3D1]">Month Sales TP</p>
                          <p className="mt-1 font-mono-num font-bold text-[#F8FBFF]">
                            {formatTaka(dep.monthRow.totalTpSales)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#172842] bg-[#091322] px-3 py-2.5">
                          <p className="text-[#9CB3D1]">Approved Deposit</p>
                          <p className="mt-1 font-mono-num font-bold text-[#34F59B]">
                            {formatTaka(dep.monthRow.approvedJoma)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#172842] bg-[#091322] px-3 py-2.5">
                          <p className="text-[#9CB3D1]">Dues</p>
                          <p className="mt-1 font-mono-num font-bold text-[#FB7185]">
                            {formatTaka(dep.monthRow.dues)}
                          </p>
                        </div>
                      </div>
                    )}

                    {dep.allTimeRow && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#172842] bg-[#091322] px-3 py-2 text-xs">
                        <span className="text-[#9CB3D1]">
                          All-Time {dep.title} Depot ({dep.allTimeRow.memberCount} members)
                        </span>
                        <span className="font-mono-num font-semibold text-[#D4E2F4]">
                          Sale Value:{' '}
                          <strong className="text-[#00D4FF]">
                            {formatTaka(dep.allTimeRow.totalTpPlusVat)}
                          </strong>{' '}
                          · Approved Deposit:{' '}
                          <strong className="text-[#34F59B]">
                            {formatTaka(dep.allTimeRow.approvedJoma)}
                          </strong>{' '}
                          · Dues:{' '}
                          <strong className="text-[#FB7185]">
                            {formatTaka(dep.allTimeRow.dues)}
                          </strong>
                        </span>
                      </div>
                    )}
                  </section>
                ))}
              </div>
            )}

            {/* DA Area Commission Summary (if DA) */}
            {isDa && daAreaSummary && (
              <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F8FBFF]">
                      DA Commission (2%) — Code: {daAreaSummary.area || member.area || '-'}
                    </h3>
                    <p className="text-xs text-[#9CB3D1]">
                      Matched Sales: {formatTaka(daAreaSummary.totalMpoTpPlusVatSales)} · 2% Commission:{' '}
                      <strong className="text-[#34F59B]">
                        {formatTaka(daAreaSummary.totalTwoPercentCommission)}
                      </strong>
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-[#243B5E] bg-[#091322] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setDaScope('selected_month')}
                      className={`rounded-md px-2.5 py-1 cursor-pointer ${
                        daScope === 'selected_month'
                          ? 'bg-[#162B47] text-[#00D4FF]'
                          : 'text-[#9CB3D1]'
                      }`}
                    >
                      Month
                    </button>
                    <button
                      type="button"
                      onClick={() => setDaScope('all_time')}
                      className={`rounded-md px-2.5 py-1 cursor-pointer ${
                        daScope === 'all_time'
                          ? 'bg-[#162B47] text-[#00D4FF]'
                          : 'text-[#9CB3D1]'
                      }`}
                    >
                      All Time
                    </button>
                  </div>
                </div>
                {daAreaSummary.mpoRows.length > 0 && (
                  <div className="divide-y divide-[#172842] rounded-lg border border-[#172842] bg-[#091322]">
                    {daAreaSummary.mpoRows.map((r) => (
                      <div
                        key={r.member.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#F8FBFF] truncate">{r.member.name}</p>
                          <p className="text-[11px] text-[#9CB3D1]">
                            Code {r.member.code || '-'} · Sales {formatTaka(r.tpPlusVatSales)}
                          </p>
                        </div>
                        <span className="font-mono-num font-bold text-[#34F59B] shrink-0">
                          {formatTaka(r.twoPercentAmount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 2: SALES & DEPOSIT HISTORY (VIEW ONLY BY CODE) */}
        {activeTab === 'hisab' && (
          <div className="space-y-4">
            {/* Scope & Month Filter */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-[#243B5E] bg-[#091322] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setHisabScope('all_time')}
                  className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
                    hisabScope === 'all_time'
                      ? 'bg-[#162B47] text-[#00D4FF]'
                      : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => setHisabScope('selected_month')}
                  className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
                    hisabScope === 'selected_month'
                      ? 'bg-[#162B47] text-[#00D4FF]'
                      : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  {formatDisplayMonth(selectedMonth)}
                </button>
              </div>
              {hisabScope === 'selected_month' && (
                <div className="inline-flex items-center rounded-lg border border-[#243B5E] bg-[#091322]">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
                    className="flex h-8 w-8 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-xs font-medium text-[#F8FBFF]">
                    {formatDisplayMonth(selectedMonth)}
                  </span>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
                    className="flex h-8 w-8 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </section>

            {/* Sales Records by Code */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F8FBFF]">
                  My Sales Records ({scopedMemberSales.length})
                </h2>
                <span className="font-mono-num text-xs text-[#00D4FF]">
                  Code: {member.code || '-'}
                </span>
              </div>
              {scopedMemberSales.length === 0 ? (
                <p className="text-xs text-[#9CB3D1] py-4">
                  No sales records found for this period.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#172842] bg-[#091322]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#0B2D3D] text-[#7FE9F6] font-semibold">
                        <th className="px-3 py-2 border-b border-[#1E3E52] whitespace-nowrap">Month</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] whitespace-nowrap">Code</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] whitespace-nowrap">Area / Zone</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">Sales TP</th>
                        <th className="px-3 py-2 border-b border-[#1E3E52] text-right whitespace-nowrap">Sale Value (TP+VAT)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172842]">
                      {scopedMemberSales.map((s) => (
                        <tr key={s.id} className="hover:bg-[#102036]">
                          <td className="px-3 py-2 font-medium text-[#F8FBFF] whitespace-nowrap">
                            {formatDisplayMonth(s.yearMonth)}
                          </td>
                          <td className="px-3 py-2 font-mono-num text-[#00D4FF] whitespace-nowrap">
                            {s.code || member.code || '-'}
                          </td>
                          <td className="px-3 py-2 text-[#CBD5E1] whitespace-nowrap">
                            {[s.area || member.area, s.zone || member.zone || member.depot]
                              .filter(Boolean)
                              .join(' · ') || '-'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-[#D4E2F4] whitespace-nowrap">
                            {formatTaka(s.tpSales)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num font-semibold text-[#00D4FF] whitespace-nowrap">
                            {formatTaka(s.tpPlusVat)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Member Collection Submit Form */}
            {onSubmitDeposit && (
              <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#F8FBFF]">
                    Submit Collection (Taka Joma)
                  </h2>
                </div>
                <form
                  onSubmit={(e) => void handleMemberDepositSubmit(e)}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={depDate}
                      onChange={(e) => setDepDate(e.target.value)}
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                      Bank / Payment Method
                    </label>
                    <select
                      value={depBank}
                      onChange={(e) => setDepBank(e.target.value)}
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                    >
                      {ALL_PAYMENT_METHODS.map((item) => (
                        <option key={`mem-${item.category}-${item.shortCode}`} value={item.enName}>
                          {item.enName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                      Amount (BDT)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={depAmount}
                      onChange={(e) => setDepAmount(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                      Slip Photo (Optional)
                    </label>
                    {depSlipPreviewUrl ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00D4FF]/60 bg-[#091322] px-2.5 py-1.5 min-h-[42px]">
                        <button
                          type="button"
                          onClick={() => setViewerPhotoUrl(depSlipPreviewUrl)}
                          className="flex items-center gap-2 min-w-0 cursor-pointer"
                        >
                          <img
                            src={depSlipPreviewUrl}
                            alt="Slip preview"
                            className="h-7 w-7 rounded object-cover border border-[#243B5E] shrink-0"
                          />
                          <span className="truncate text-xs font-medium text-[#00D4FF]">
                            Slip Attached
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDepSlipHash('');
                            setDepSlipPreviewUrl('');
                            setDepScannedTrxId('');
                          }}
                          aria-label="Remove slip photo"
                          className="rounded p-1 text-[#FB7185] hover:bg-[#FB7185]/15 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#2A4369] bg-[#091322] px-3 py-2 text-xs font-medium text-[#D4E2F4] hover:border-[#00D4FF] hover:text-[#00D4FF] min-h-[42px] cursor-pointer">
                        <Upload className="h-4 w-4 text-[#00D4FF] shrink-0" />
                        <span>{depSlipUploading ? 'Scanning slip...' : 'Upload Slip Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={depSlipUploading}
                          onChange={(e) => void handleMemberSlipChange(e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                  <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={depNote}
                      onChange={(e) => setDepNote(e.target.value)}
                      placeholder="Note / TrxID (Optional)"
                      className="flex-1 rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                    />
                    <button
                      type="submit"
                      disabled={depSlipUploading}
                      className="rounded-lg bg-[#34F59B] px-5 py-2 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] disabled:opacity-60 min-h-[42px] cursor-pointer shrink-0"
                    >
                      {depSlipUploading ? 'Scanning...' : 'Submit Collection'}
                    </button>
                  </div>
                </form>
                {depError && (
                  <p className="rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 py-2 text-xs text-[#FDA4AF]">
                    {depError}
                  </p>
                )}
                {depSuccess && (
                  <p className="rounded-lg border border-[#34F59B]/40 bg-[#34F59B]/10 px-3 py-2 text-xs text-[#34F59B]">
                    {depSuccess}
                  </p>
                )}
              </section>
            )}

            {/* Taka Joma / Deposit History */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F8FBFF]">
                  My Deposit History ({scopedMemberDeposits.length})
                </h2>
                <span className="text-[11px] text-[#9CB3D1]">Code {member.code || '-'}</span>
              </div>
              {scopedMemberDeposits.length === 0 ? (
                <p className="text-xs text-[#9CB3D1] py-4">
                  No deposit entries recorded for this period.
                </p>
              ) : (
                <div className="divide-y divide-[#172842] rounded-lg border border-[#172842] bg-[#091322]">
                  {scopedMemberDeposits.map((d) => {
                    const status = (d.approvalStatus || 'PENDING').toUpperCase();
                    return (
                      <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-3 text-xs">
                        <div className="min-w-0 space-y-1">
                          <p className="font-semibold text-[#F8FBFF] truncate">
                            {d.bankName || 'Cash'} · {formatDisplayDate(d.date)}
                          </p>
                          {(d.slipHash || d.note) && (
                            <SlipPhotoCell
                              slipHash={d.slipHash}
                              fallbackText={d.note}
                              onOpenPhoto={setViewerPhotoUrl}
                            />
                          )}
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <p className="font-mono-num font-bold text-[#F8FBFF]">
                            {formatTaka(d.amount)}
                          </p>
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                              status === 'APPROVED'
                                ? 'bg-[#34F59B]/15 text-[#34F59B]'
                                : status === 'REJECTED'
                                  ? 'bg-[#FB7185]/15 text-[#FB7185]'
                                  : 'bg-amber-400/15 text-amber-300'
                            }`}
                          >
                            {status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Existing Personal Transactions (Read-Only if present) */}
            {personalTransactions.length > 0 && (
              <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
                <h2 className="text-base font-semibold text-[#F8FBFF]">
                  Ledger History ({personalTransactions.length})
                </h2>
                <div className="divide-y divide-[#172842] rounded-lg border border-[#172842] bg-[#091322]">
                  {personalTransactions.map((t) => (
                    <div key={t.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {t.type === 'income' ? (
                          <ArrowDownLeft className="h-4 w-4 text-[#34F59B] shrink-0" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4 text-[#FB7185] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-[#F8FBFF] truncate">{t.category}</p>
                          <p className="text-[11px] text-[#9CB3D1] truncate">
                            {formatDisplayDate(t.date)} {t.note ? `· ${t.note}` : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono-num font-bold shrink-0 ${
                          t.type === 'income' ? 'text-[#34F59B]' : 'text-[#FB7185]'
                        }`}
                      >
                        {t.type === 'income' ? '+' : '-'}
                        {formatTaka(t.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 3: DEPOT PAYMENT NUMBERS (VIEW ONLY) */}
        {activeTab === 'pay' && (
          <div className="space-y-4">
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F8FBFF]">
                  Depot Payment Numbers
                </h2>
                <span
                  className={`text-xs font-semibold ${
                    appState.onlinePaymentConfig.isOnlinePaymentEnabled
                      ? 'text-[#34F59B]'
                      : 'text-[#FB7185]'
                  }`}
                >
                  {appState.onlinePaymentConfig.isOnlinePaymentEnabled ? 'Active' : 'Disabled'}
                </span>
              </div>

              {!appState.onlinePaymentConfig.isOnlinePaymentEnabled ||
              enabledOnlineAccounts.length === 0 ? (
                <p className="text-xs text-[#9CB3D1] py-3">
                  No active online payment accounts are currently enabled by the depot admin.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {enabledOnlineAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#243B5E] bg-[#091322] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#00D4FF]">
                          {CHANNEL_LABELS[acc.channel]} ({acc.accountType})
                        </p>
                        <p className="font-mono-num text-sm font-bold text-[#F8FBFF] mt-0.5 truncate">
                          {acc.accountNumber || 'Not set'}
                        </p>
                      </div>
                      {acc.accountNumber && (
                        <button
                          type="button"
                          onClick={() => void handleCopyAccount(acc.id, acc.accountNumber)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-2.5 py-1.5 text-xs text-[#D4E2F4] hover:text-[#00D4FF] shrink-0 cursor-pointer"
                        >
                          {copiedId === acc.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#34F59B]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: MEMBER PROFILE & CHANGE CODE / PASSWORD */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            {/* Member Profile Card */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[#F8FBFF]">{member.name}</h2>
                <div className="flex items-center gap-2">
                  <span className="rounded border border-[#00D4FF]/35 bg-[#091322] px-2.5 py-1 text-[11px] font-semibold text-[#00D4FF]">
                    View Only
                  </span>
                  <span
                    className={`rounded px-2.5 py-1 text-xs font-bold ${
                      isMemberActive
                        ? 'bg-[#34F59B]/15 text-[#34F59B]'
                        : 'bg-[#FB7185]/15 text-[#FB7185]'
                    }`}
                  >
                    {isMemberActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-xs">
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <BadgeCheck className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Login ID (Code)</span>
                    <span className="font-mono-num font-semibold text-[#F8FBFF]">
                      {member.code || '-'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Lock className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Password Status</span>
                    <span className="font-semibold text-[#F8FBFF]">
                      {hasCustomPassword
                        ? 'Custom Password Active'
                        : `Default (same as Code: ${member.code || '-'})`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Phone className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Mobile</span>
                    <span className="font-mono-num font-semibold text-[#F8FBFF]">
                      {member.phone || '-'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <MapPin className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Area</span>
                    <span className="font-semibold text-[#F8FBFF]">{member.area || '-'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Store className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Market / Depot</span>
                    <span className="font-semibold text-[#F8FBFF]">
                      {[member.market, member.depot || member.zone].filter(Boolean).join(' · ') || '-'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Calendar className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Joining Date</span>
                    <span className="font-semibold text-[#F8FBFF]">
                      {member.joiningDate ? formatDisplayDate(member.joiningDate) : '-'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Mail className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Email</span>
                    <span className="font-semibold text-[#F8FBFF]">{member.email || '-'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Building2 className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Address</span>
                    <span className="font-semibold text-[#F8FBFF]">{member.address || '-'}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Change Login ID (Code) & Password */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#00D4FF]" />
                <h3 className="text-sm font-semibold text-[#F8FBFF]">
                  Change Login ID (Code) &amp; Password
                </h3>
              </div>

              <form onSubmit={handleUpdateCredentials} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={
                        hasCustomPassword
                          ? 'Enter current password'
                          : `Default password: ${member.code || ''}`
                      }
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-3 pr-9 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((v) => !v)}
                      aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#738BA8] hover:text-[#F8FBFF] cursor-pointer"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Login ID (Code)
                  </label>
                  <input
                    type="text"
                    required
                    value={newCodeInput}
                    onChange={(e) => setNewCodeInput(e.target.value)}
                    placeholder="Enter Login Code"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[42px]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    New Password (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Leave blank to keep current"
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-3 pr-9 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#738BA8] hover:text-[#F8FBFF] cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={credSaving}
                    className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[40px] cursor-pointer"
                  >
                    {credSaving ? 'Saving...' : 'Save Code & Password'}
                  </button>
                  {credError && <span className="text-xs text-[#FDA4AF]">{credError}</span>}
                  {credStatus && <span className="text-xs text-[#34F59B]">{credStatus}</span>}
                </div>
              </form>
            </section>

            {/* App Settings & Auto-Sync */}
            <section
              ref={appSettingsRef}
              className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-[#00D4FF]" />
                  <h3 className="text-sm font-semibold text-[#F8FBFF]">
                    App Settings &amp; Auto-Sync
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    cloudUser && autoSyncEnabled
                      ? 'text-[#34F59B]'
                      : cloudUser
                        ? 'text-amber-300'
                        : 'text-[#9CB3D1]'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {cloudUser
                      ? autoSyncEnabled
                        ? `Connected: ${cloudUser.email || 'Google Sync'}${
                            formattedLastSync ? ` · ${formattedLastSync}` : ''
                          }`
                        : 'Auto-Sync Paused'
                      : 'Auto-Sync ready (Connect Google)'}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <label className="flex items-start justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] p-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-[#F8FBFF]">
                      Auto-Sync with Admin (Real-time)
                    </span>
                    <span className="block text-[11px] text-[#9CB3D1]">
                      Automatically updates your sales, deposits &amp; payment info when Admin makes changes.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => onToggleAutoSync(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#00D4FF] shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 rounded-lg border border-[#172842] bg-[#091322] p-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-[#F8FBFF]">
                      Auto-Update App (No APK Reinstall)
                    </span>
                    <span className="block text-[11px] text-[#9CB3D1]">
                      Automatically loads the latest version so you do not need to reinstall the app.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoAppUpdateEnabled}
                    onChange={(e) => onToggleAutoAppUpdate(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#00D4FF] shrink-0"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {cloudUser ? (
                  <button
                    type="button"
                    onClick={handleSyncNowClick}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-3.5 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[38px] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Sync Now</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => void onConnectCloudSync()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-3.5 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[38px] cursor-pointer"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    <span>{cloudBusy ? 'Connecting...' : 'Connect Google Auto-Sync'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={updateChecking}
                  onClick={() => void handleCheckUpdateClick()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#D4E2F4] hover:border-[#00D4FF]/60 hover:text-[#00D4FF] disabled:opacity-60 min-h-[38px] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                  <span>{updateChecking ? 'Checking...' : 'Check App Update'}</span>
                </button>

                {!isInstalledApk ? (
                  <a
                    href={apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#34F59B]/40 bg-[#34F59B]/10 px-3.5 py-2 text-xs font-semibold text-[#34F59B] hover:bg-[#34F59B]/20 min-h-[38px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Install Android APK</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#34F59B]/40 bg-[#34F59B]/10 px-3 py-2 text-xs font-semibold text-[#34F59B] min-h-[38px]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Auto-Update Active (No Reinstall Needed)</span>
                  </span>
                )}
              </div>

              {syncNotice && <p className="text-xs font-medium text-[#34F59B]">{syncNotice}</p>}
              {updateNotice && <p className="text-xs font-medium text-[#00D4FF]">{updateNotice}</p>}
              {cloudError && <AuthorizedDomainAlert error={cloudError} />}
            </section>
          </div>
        )}
      </main>

      {/* Mobile App 4-Tab Bottom Bar */}
      <nav
        aria-label="Member mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid w-full grid-cols-4">
          {memberTabs.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[#00D4FF]' : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SlipPhotoModal
        dataUrl={viewerPhotoUrl}
        onClose={() => setViewerPhotoUrl(null)}
      />
    </div>
  );
};
