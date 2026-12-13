import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  CreditCard,
  Home,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Plus,
  ReceiptText,
  Smartphone,
  Store,
  Upload,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { ALL_PAYMENT_METHODS } from '../data/bankDirectory';
import {
  DepotAppState,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  PaymentChannel,
  TxType,
} from '../types/depot';
import {
  buildAllDaSummaries,
  calculateMemberSummary,
  currentYearMonth,
  formatDisplayDate,
  formatDisplayMonth,
  formatTaka,
  isDaDesignation,
  shiftYearMonth,
  todayIso,
} from '../utils/depotCalculators';
import { hashPasswordPbkdf2, verifyPasswordPbkdf2 } from '../utils/passwordHasher';
import { processSlipImageFile } from '../utils/slipPhotoStore';
import { SlipPhotoCell, SlipPhotoModal } from './SlipPhotoViewer';

type MemberTab = 'home' | 'ledger' | 'deposit' | 'pay' | 'profile';

interface MemberPortalAppProps {
  member: Member;
  appState: DepotAppState;
  cloudUser: User | null;
  onSubmitDeposit: (entry: MemberTakaJoma) => Promise<void> | void;
  onAddPersonalTransaction: (tx: HisabTransaction) => Promise<void> | void;
  onUpdateMember: (member: Member) => Promise<void> | void;
  onSwitchToAdminPortal: () => void;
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
  onSubmitDeposit,
  onAddPersonalTransaction,
  onUpdateMember,
  onSwitchToAdminPortal,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<MemberTab>('home');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth);
  const [daScope, setDaScope] = useState<'selected_month' | 'all_time'>('selected_month');

  // Deposit form state (matching MemberTakaJomaScreen.kt)
  const [selectedBank, setSelectedBank] = useState('Cash');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositDate, setDepositDate] = useState(todayIso);
  const [depositSlipHash, setDepositSlipHash] = useState('');
  const [depositSlipPreview, setDepositSlipPreview] = useState('');
  const [slipUploading, setSlipUploading] = useState(false);
  const [viewerPhotoUrl, setViewerPhotoUrl] = useState<string | null>(null);
  const [depositSaving, setDepositSaving] = useState(false);
  const [depositSuccess, setDepositSuccess] = useState('');
  const [depositError, setDepositError] = useState('');

  // Personal transaction form state (matching MemberLendenScreen.kt)
  const [txType, setTxType] = useState<TxType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txAccount, setTxAccount] = useState<'cash' | 'mobile_bank' | 'bank'>('cash');
  const [txSaving, setTxSaving] = useState(false);

  // Pay tab state (matching OnlinePaymentScreen.kt)
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<string>('Nagad');
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payFeedback, setPayFeedback] = useState('');

  // Change Password state (matching MemberProfileScreen.kt + ChangePasswordDialog.kt)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const memberSummary = useMemo(
    () =>
      calculateMemberSummary(
        member,
        appState.monthlySales,
        appState.memberTakaJoma,
        selectedMonth,
        'all_time'
      ),
    [member, appState.monthlySales, appState.memberTakaJoma, selectedMonth]
  );

  const monthSummary = useMemo(
    () =>
      calculateMemberSummary(
        member,
        appState.monthlySales,
        appState.memberTakaJoma,
        selectedMonth,
        'selected_month'
      ),
    [member, appState.monthlySales, appState.memberTakaJoma, selectedMonth]
  );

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

  const memberDeposits = useMemo(() => {
    const cleanCode = (member.code || '').trim().toLowerCase();
    const cleanName = member.name.trim().toLowerCase();
    return [...appState.memberTakaJoma]
      .filter((d) => {
        if (d.memberId && d.memberId === member.id) return true;
        if (cleanCode && (d.code || '').trim().toLowerCase() === cleanCode) return true;
        return cleanName && d.name.trim().toLowerCase() === cleanName;
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }, [appState.memberTakaJoma, member]);

  const personalOwnerKey = `member_${member.id}`;
  const personalTransactions = useMemo(
    () =>
      appState.transactions
        .filter((t) => t.userId === personalOwnerKey)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [appState.transactions, personalOwnerKey]
  );

  const personalTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of personalTransactions) {
      if (tx.type === 'income') income += Number(tx.amount) || 0;
      else expense += Number(tx.amount) || 0;
    }
    return { income, expense, net: income - expense };
  }, [personalTransactions]);

  const enabledOnlineAccounts = useMemo(
    () =>
      appState.onlinePaymentConfig.accounts.filter(
        (a) => a.isEnabled && a.channel !== 'ROCKET'
      ),
    [appState.onlinePaymentConfig.accounts]
  );

  const handleCopyAccount = async (id: string, num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleMemberSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlipUploading(true);
    try {
      const { slipHash, dataUrl } = await processSlipImageFile(file);
      setDepositSlipHash(slipHash);
      setDepositSlipPreview(dataUrl);
    } finally {
      setSlipUploading(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositError('');
    setDepositSuccess('');
    const amt = Number.parseFloat(depositAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDepositError('Please enter a valid Taka Joma amount.');
      return;
    }
    setDepositSaving(true);
    try {
      const entry: MemberTakaJoma = {
        id: `dep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        memberId: member.id,
        name: member.name,
        code: member.code || '',
        depot: member.depot || member.zone || 'RANGPUR',
        designation: member.designation || '',
        area: member.area || '',
        bankName: selectedBank || 'Cash',
        amount: amt,
        date: depositDate || todayIso(),
        note: depositSlipHash ? 'Slip Photo' : '',
        slipHash: depositSlipHash || undefined,
        submittedByRole: 'MEMBER',
        createdAtMs: Date.now(),
        approvalStatus: 'PENDING',
        reviewedAtMs: 0,
      };
      await onSubmitDeposit(entry);
      setDepositAmount('');
      setDepositSlipHash('');
      setDepositSlipPreview('');
      setDepositSuccess('Taka Joma slip submitted (Pending Admin Approval).');
    } catch (err) {
      setDepositError(err instanceof Error ? err.message : 'Failed to submit deposit.');
    } finally {
      setDepositSaving(false);
    }
  };

  const handlePersonalTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number.parseFloat(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setTxSaving(true);
    try {
      const tx: HisabTransaction = {
        id: `mtx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: personalOwnerKey,
        type: txType,
        amount: amt,
        category: txCategory.trim() || (txType === 'income' ? 'Allowance' : 'Expense'),
        note: txNote.trim(),
        date: todayIso(),
        account: txAccount,
        createdAtMs: Date.now(),
      };
      await onAddPersonalTransaction(tx);
      setTxAmount('');
      setTxCategory('');
      setTxNote('');
    } finally {
      setTxSaving(false);
    }
  };

  const handleOnlinePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number.parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setPayFeedback('');
    const chosenMethod = payMethod || 'Nagad';
    const entry: MemberTakaJoma = {
      id: `dep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      memberId: member.id,
      name: member.name,
      code: member.code || '',
      depot: member.depot || member.zone || 'RANGPUR',
      designation: member.designation || '',
      area: member.area || '',
      bankName: chosenMethod,
      amount: amt,
      date: todayIso(),
      note: payNote.trim() || `Online Payment (${chosenMethod})`,
      submittedByRole: 'MEMBER',
      createdAtMs: Date.now(),
      approvalStatus: 'PENDING',
      reviewedAtMs: 0,
    };
    await onSubmitDeposit(entry);
    setPayAmount('');
    setPayNote('');
    setPayFeedback(`${chosenMethod} payment submitted for approval.`);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordStatus('');

    const existingHash = String(member.passwordHash || '').trim();
    const isDefault = member.isDefaultPassword ?? existingHash.length === 0;
    const codeNorm = String(member.code || '').trim().toLowerCase();

    let currentValid = false;
    if (isDefault && codeNorm && currentPassword.trim().toLowerCase() === codeNorm) {
      currentValid = true;
    } else if (existingHash) {
      currentValid = await verifyPasswordPbkdf2(currentPassword, existingHash);
    }
    if (!currentValid) {
      setPasswordError('Current password is incorrect.');
      return;
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      setPasswordError('New password must be between 4 and 128 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      const nextHash = await hashPasswordPbkdf2(newPassword, 4);
      await onUpdateMember({
        ...member,
        passwordHash: nextHash,
        isDefaultPassword: false,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus('Password updated and synced.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const memberTabs: Array<{
    id: MemberTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'ledger', label: 'Ledger', Icon: ReceiptText },
    { id: 'deposit', label: 'Deposit', Icon: Wallet },
    { id: 'pay', label: 'Pay', Icon: CreditCard },
    { id: 'profile', label: 'Profile', Icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#070E1A] text-[#F8FBFF] flex flex-col">
      {/* Top Bar matching MemberMainApp */}
      <header className="sticky top-0 z-30 border-b border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md">
        <div className="flex w-full h-[54px] items-center justify-between gap-3 px-3 sm:px-4">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#F8FBFF] truncate">
              {member.name}
            </h1>
            <p className="text-[11px] text-[#00D4FF] truncate">
              {[member.designation, member.code ? `Code ${member.code}` : '', member.area]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#1E3352] bg-[#0E1B2E] px-2.5 py-1 text-[11px] text-[#9CB3D1]">
              <Cloud className={`h-3.5 w-3.5 ${cloudUser ? 'text-[#34F59B]' : 'text-[#738BA8]'}`} />
              <span>{cloudUser ? 'Synced' : 'Local'}</span>
            </span>
            <button
              type="button"
              onClick={onSwitchToAdminPortal}
              className="rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-2.5 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] cursor-pointer"
            >
              Admin Portal
            </button>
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

      <main className="w-full flex-1 px-2.5 sm:px-4 pt-3 pb-24 space-y-4">
        {/* TAB 1: MEMBER HOME */}
        {activeTab === 'home' && (
          <div className="space-y-5">
            {/* Hero Sales/Joma/Dues Card */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#F8FBFF]">
                    Welcome, {member.name}
                  </h2>
                  <p className="text-xs text-[#9CB3D1]">
                    {[member.designation, member.area, member.depot || member.zone]
                      .filter(Boolean)
                      .join(' • ') || 'RANGPUR DEPOT Member'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('deposit')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-3.5 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Submit Taka Joma</span>
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <p className="text-[11px] font-medium text-[#9CB3D1]">Total Sales (TP+VAT)</p>
                  <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-[#00D4FF]">
                    {formatTaka(memberSummary.totalSales)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <p className="text-[11px] font-medium text-[#9CB3D1]">Approved Taka Joma</p>
                  <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-[#34F59B]">
                    {formatTaka(memberSummary.approvedJoma)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <p className="text-[11px] font-medium text-[#9CB3D1]">Pending Approval</p>
                  <p className="mt-1 font-mono-num text-base sm:text-lg font-bold text-amber-300">
                    {formatTaka(memberSummary.pendingJoma)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <p className="text-[11px] font-medium text-[#9CB3D1]">
                    {memberSummary.advance > 0 ? 'Advance' : 'Current Dues'}
                  </p>
                  <p
                    className={`mt-1 font-mono-num text-base sm:text-lg font-bold ${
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
                  Monthly Sales &amp; Joma ({formatDisplayMonth(selectedMonth)})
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
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-[#091322] p-3 border border-[#172842]">
                  <span className="text-[#9CB3D1] block">Month Sales (TP)</span>
                  <span className="font-mono-num font-bold text-[#F8FBFF] text-sm mt-0.5 block">
                    {formatTaka(monthSummary.uploadedTpSales)}
                  </span>
                </div>
                <div className="rounded-lg bg-[#091322] p-3 border border-[#172842]">
                  <span className="text-[#9CB3D1] block">Sale Value (TP+VAT)</span>
                  <span className="font-mono-num font-bold text-[#00D4FF] text-sm mt-0.5 block">
                    {formatTaka(monthSummary.totalSales)}
                  </span>
                </div>
                <div className="rounded-lg bg-[#091322] p-3 border border-[#172842]">
                  <span className="text-[#9CB3D1] block">Month Approved Joma</span>
                  <span className="font-mono-num font-bold text-[#34F59B] text-sm mt-0.5 block">
                    {formatTaka(monthSummary.approvedJoma)}
                  </span>
                </div>
              </div>
            </section>

            {/* DA Area Commission Summary (if DA) */}
            {isDa && daAreaSummary && (
              <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F8FBFF]">
                      DA Area Commission (2%) — {daAreaSummary.area || member.area || 'Area'}
                    </h3>
                    <p className="text-xs text-[#9CB3D1]">
                      Total MPO Sales: {formatTaka(daAreaSummary.totalMpoTpPlusVatSales)} · 2% Commission:{' '}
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

        {/* TAB 2: MEMBER LEDGER & DEPOSIT HISTORY */}
        {activeTab === 'ledger' && (
          <div className="space-y-5">
            {/* Personal Income / Expense */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F8FBFF]">Personal Hisab</h2>
                <div className="flex gap-3 text-xs font-mono-num">
                  <span className="text-[#34F59B]">In: {formatTaka(personalTotals.income)}</span>
                  <span className="text-[#FB7185]">Out: {formatTaka(personalTotals.expense)}</span>
                  <span className="text-[#00D4FF]">Net: {formatTaka(personalTotals.net)}</span>
                </div>
              </div>
              <form onSubmit={handlePersonalTxSubmit} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as TxType)}
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF] min-h-[40px]"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Amount (৳)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF] min-h-[40px]"
                />
                <input
                  type="text"
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  placeholder="Category (e.g. TA/DA)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF] min-h-[40px]"
                />
                <input
                  type="text"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="Note (optional)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF] min-h-[40px]"
                />
                <button
                  type="submit"
                  disabled={txSaving}
                  className="rounded-lg bg-[#00D4FF] px-3 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[40px] cursor-pointer"
                >
                  {txSaving ? 'Saving...' : 'Add Entry'}
                </button>
              </form>
              {personalTransactions.length > 0 && (
                <div className="divide-y divide-[#172842] rounded-lg border border-[#172842] bg-[#091322]">
                  {personalTransactions.slice(0, 20).map((t) => (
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
                            {formatDisplayDate(t.date)} {t.note ? `• ${t.note}` : ''}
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
              )}
            </section>

            {/* Taka Joma History */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F8FBFF]">
                  My Taka Joma History ({memberDeposits.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('deposit')}
                  className="text-xs font-medium text-[#00D4FF] hover:underline cursor-pointer"
                >
                  + New Deposit
                </button>
              </div>
              {memberDeposits.length === 0 ? (
                <p className="text-xs text-[#9CB3D1] py-4">No Taka Joma slips submitted yet.</p>
              ) : (
                <div className="divide-y divide-[#172842] rounded-lg border border-[#172842] bg-[#091322]">
                  {memberDeposits.map((d) => {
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
          </div>
        )}

        {/* TAB 3: SUBMIT TAKA JOMA */}
        {activeTab === 'deposit' && (
          <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#F8FBFF]">Submit Taka Joma Slip</h2>
              <p className="text-xs text-[#9CB3D1] mt-1">
                Submitting as <strong>{member.name}</strong> ({member.code || member.designation || 'Member'}).
              </p>
            </div>

            <form onSubmit={handleDepositSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                  Select Payment Method
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_PAYMENT_METHODS.map((b) => {
                    const active = selectedBank === b.enName;
                    return (
                      <button
                        key={b.shortCode}
                        type="button"
                        onClick={() => setSelectedBank(b.enName)}
                        className={`rounded-lg border px-3.5 py-2 text-xs font-medium cursor-pointer min-h-[38px] ${
                          active
                            ? 'border-[#00D4FF] bg-[#162B47] text-[#00D4FF]'
                            : 'border-[#243B5E] bg-[#091322] text-[#D4E2F4] hover:bg-[#13243C]'
                        }`}
                      >
                        {b.enName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Selected Method
                  </label>
                  <select
                    value={selectedBank}
                    onChange={(e) => setSelectedBank(e.target.value)}
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                  >
                    {ALL_PAYMENT_METHODS.map((b) => (
                      <option key={b.shortCode} value={b.enName}>
                        {b.enName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Amount (৳)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="Enter Taka Joma amount"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm font-mono-num text-[#F8FBFF] min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Deposit Date
                  </label>
                  <input
                    type="date"
                    value={depositDate}
                    onChange={(e) => setDepositDate(e.target.value)}
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Slip Photo
                  </label>
                  {depositSlipPreview ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00D4FF]/60 bg-[#091322] px-2.5 py-1.5 min-h-[42px]">
                      <button
                        type="button"
                        onClick={() => setViewerPhotoUrl(depositSlipPreview)}
                        className="flex items-center gap-2 min-w-0 cursor-pointer"
                      >
                        <img
                          src={depositSlipPreview}
                          alt="Slip preview"
                          className="h-7 w-7 rounded object-cover border border-[#243B5E] shrink-0"
                        />
                        <span className="truncate text-xs font-medium text-[#00D4FF]">
                          Slip Photo
                        </span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <label
                          title="Change slip photo"
                          aria-label="Change slip photo"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#243B5E] bg-[#0E1B2E] text-[#D4E2F4] hover:text-[#00D4FF] cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleMemberSlipFileChange(e)}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setDepositSlipHash('');
                            setDepositSlipPreview('');
                          }}
                          aria-label="Remove slip photo"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#FB7185]/40 bg-[#0E1B2E] text-[#FB7185] hover:bg-[#FB7185]/15 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#2A4369] bg-[#091322] px-3 py-2 text-xs font-medium text-[#D4E2F4] hover:border-[#00D4FF] hover:text-[#00D4FF] transition-colors min-h-[42px] cursor-pointer">
                      <Upload className="h-4 w-4 text-[#00D4FF] shrink-0" />
                      <span>{slipUploading ? 'Uploading...' : 'Upload Slip Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleMemberSlipFileChange(e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {depositError && (
                <p className="rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 py-2 text-xs text-[#FDA4AF]">
                  {depositError}
                </p>
              )}
              {depositSuccess && (
                <p className="rounded-lg border border-[#34F59B]/40 bg-[#34F59B]/10 px-3 py-2 text-xs text-[#34F59B]">
                  {depositSuccess}
                </p>
              )}

              <button
                type="submit"
                disabled={depositSaving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#00D4FF] px-5 py-2.5 text-sm font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[44px] cursor-pointer"
              >
                <Wallet className="h-4 w-4" />
                <span>{depositSaving ? 'Submitting...' : 'Submit Taka Joma'}</span>
              </button>
            </form>
          </section>
        )}

        {/* TAB 4: ONLINE PAYMENT */}
        {activeTab === 'pay' && (
          <div className="space-y-5">
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#F8FBFF]">
                    Depot Online Payment Numbers
                  </h2>
                  <p className="text-xs text-[#9CB3D1] mt-0.5">
                    Copy an active account number, send Taka, and record your payment below.
                  </p>
                </div>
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {enabledOnlineAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#243B5E] bg-[#091322] p-3.5"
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

            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-semibold text-[#F8FBFF]">Record Online Payment</h3>
              <form onSubmit={handleOnlinePaymentSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                >
                  {ALL_PAYMENT_METHODS.map((m) => (
                    <option key={m.shortCode} value={m.enName}>
                      {m.enName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Amount (৳)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm font-mono-num text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="TrxID / Reference"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[42px] cursor-pointer"
                >
                  Submit Payment
                </button>
              </form>
              {payFeedback && <p className="text-xs text-[#34F59B]">{payFeedback}</p>}
            </section>
          </div>
        )}

        {/* TAB 5: MEMBER PROFILE & PASSWORD CHANGE */}
        {activeTab === 'profile' && (
          <div className="space-y-5">
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#F8FBFF]">{member.name}</h2>
                  <p className="text-xs text-[#9CB3D1]">
                    {[member.designation, member.depot || member.zone].filter(Boolean).join(' • ')}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    (member.active ?? member.isActive ?? true)
                      ? 'bg-[#34F59B]/15 text-[#34F59B]'
                      : 'bg-[#FB7185]/15 text-[#FB7185]'
                  }`}
                >
                  {(member.active ?? member.isActive ?? true) ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <BadgeCheck className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Code (Login ID)</span>
                    <span className="font-mono-num font-semibold text-[#F8FBFF]">
                      {member.code || '-'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Phone className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Phone</span>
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
                  <Mail className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Email</span>
                    <span className="font-semibold text-[#F8FBFF]">{member.email || '-'}</span>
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
                <div className="sm:col-span-2 flex items-center gap-2.5 rounded-lg border border-[#172842] bg-[#091322] p-3">
                  <Building2 className="h-4 w-4 text-[#00D4FF] shrink-0" />
                  <div>
                    <span className="text-[#9CB3D1] block">Address</span>
                    <span className="font-semibold text-[#F8FBFF]">{member.address || '-'}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Change Password (PBKDF2-SHA256 synced to Android app) */}
            <section className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#00D4FF]" />
                <h3 className="text-sm font-semibold text-[#F8FBFF]">Change Member Password</h3>
              </div>
              <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (4+ chars)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[40px] cursor-pointer"
                  >
                    {passwordSaving ? 'Updating...' : 'Update Password'}
                  </button>
                  {passwordError && <span className="text-xs text-[#FDA4AF]">{passwordError}</span>}
                  {passwordStatus && <span className="text-xs text-[#34F59B]">{passwordStatus}</span>}
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      {/* Mobile App 5-Tab Bottom Bar matching MemberMainApp.kt */}
      <nav
        aria-label="Member mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md"
      >
        <div className="grid w-full grid-cols-5">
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
