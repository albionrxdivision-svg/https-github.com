import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clipboard,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  ImageDown,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AuthorizedDomainAlert } from './AuthorizedDomainAlert';
import {
  DepotAppState,
  DepotNetSummary,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  OnlinePaymentConfig,
  PaymentChannel,
  ReportScope,
  SettingsSubPage,
  TakaJomaStatus,
  VoiceCallCenterPrefs,
} from '../types/depot';
import {
  buildAllDaSummaries,
  buildScopedMemberSummaries,
  buildWebsiteMemberUrl,
  compareMembersByHierarchy,
  formatDisplayMonth,
  formatTaka,
  getLiveWebsiteBaseUrl,
  isDaDesignation,
  isDistributionMember,
  todayIso,
} from '../utils/depotCalculators';
import {
  buildMemberSheetCsv,
  buildSampleMemberSheetCsv,
  parseMemberSheetFile,
  parseMemberSheetText,
} from '../utils/memberSheetParser';
import { downloadDepotReportPng } from '../utils/reportImageExporter';
import {
  buildSalesCsv,
  buildSampleSalesCsv,
  parseSalesSheetFile,
  parseSalesSheetText,
} from '../utils/salesSheetParser';
import { DepositsTab } from './DepositsTab';
import { buildSettingsMenuItems } from './SettingsPopupModal';
import { VoiceCallCenterPanel } from './VoiceCallCenterPanel';

function suggestRoleTitle(designation: string): string {
  switch (designation.toUpperCase()) {
    case 'AM':
      return 'Area Manager';
    case 'MPO':
      return 'RX_MPO';
    case 'ASM':
      return 'Area Sales Manager';
    case 'RSC':
      return 'Regional Sales Coordinator';
    case 'RSM':
      return 'Regional Sales Manager';
    case 'DA':
      return 'Delivery Assistant';
    case 'DIC':
      return 'Depot In-Charge';
    case 'ASST:DIC':
      return 'Assistant DIC';
    case 'DRIVER':
      return 'Driver';
    case 'STORE OFFICER':
      return 'Store Officer';
    case 'PACKER':
      return 'Packer';
    default:
      return designation;
  }
}

interface SettingsTabProps {
  appState: DepotAppState;
  activeSubPage: SettingsSubPage;
  onSelectSubPage: (sub: SettingsSubPage) => void;
  onOpenSettingsPopup: () => void;
  selectedMonth: string;
  scope: ReportScope;
  netSummary: DepotNetSummary;
  cloudUser: User | null;
  cloudError: string;
  cloudBusy: boolean;
  voicePrefs: VoiceCallCenterPrefs;
  onUpdateVoicePrefs: (next: VoiceCallCenterPrefs) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleRefresh: () => void;
  onPushLocalToCloud: () => Promise<number>;
  onGoogleSignOut: () => Promise<void>;
  onImportBackupJson: (file: File) => Promise<void>;
  onExportBackupJson: () => void;
  onUpdateOnlinePayment: (config: OnlinePaymentConfig) => void;
  onAddTransaction: (tx: Omit<HisabTransaction, 'id'>) => Promise<void>;
  onSaveMember: (member: Omit<Member, 'id'>, editingId?: string) => Promise<void>;
  onBulkSaveMembers: (members: Array<Omit<Member, 'id'>>) => Promise<void>;
  onToggleMemberActive: (id: string) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
  onSubmitDeposit: (entry: Omit<MemberTakaJoma, 'id'>) => Promise<void>;
  onUpdateDepositStatus: (id: string, nextStatus: TakaJomaStatus) => Promise<void>;
  onSaveSalesRecord: (record: MonthlySalesRecord) => Promise<void>;
  onBulkSaveSales: (records: MonthlySalesRecord[]) => Promise<void>;
  onDeleteSalesRecord: (id: string) => Promise<void>;
  onSetAdminPin: (pin: string) => void;
  onUpdateMemberAppUrl: (url: string) => Promise<void>;
  onLockSession: () => void;
  onLoadSampleData: () => void;
  onResetLocalData: () => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  appState,
  activeSubPage,
  onOpenSettingsPopup,
  selectedMonth,
  scope,
  netSummary,
  cloudUser,
  cloudError,
  cloudBusy,
  voicePrefs,
  onUpdateVoicePrefs,
  onGoogleSignIn,
  onGoogleRefresh,
  onPushLocalToCloud,
  onGoogleSignOut,
  onImportBackupJson,
  onExportBackupJson,
  onUpdateOnlinePayment,
  onAddTransaction,
  onSaveMember,
  onBulkSaveMembers,
  onToggleMemberActive,
  onDeleteMember,
  onSubmitDeposit,
  onUpdateDepositStatus,
  onSaveSalesRecord,
  onBulkSaveSales,
  onDeleteSalesRecord,
  onSetAdminPin,
  onUpdateMemberAppUrl,
  onLockSession,
  onLoadSampleData,
  onResetLocalData,
}) => {
  const [memberSearch, setMemberSearch] = useState('');
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newDesignation, setNewDesignation] = useState('MPO');
  const [newMarket, setNewMarket] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRoleTitle, setNewRoleTitle] = useState('RX_MPO');
  const [roleEditedManually, setRoleEditedManually] = useState(false);
  const [newJoiningDate, setNewJoiningDate] = useState(todayIso());
  const [newZone, setNewZone] = useState('RANGPUR');
  const [newActiveStatus, setNewActiveStatus] = useState<'Yes' | 'No'>('Yes');
  const [distDesignation, setDistDesignation] = useState('DA');
  const [savingMember, setSavingMember] = useState(false);

  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteRowsText, setPasteRowsText] = useState('');
  const [memberImportStatus, setMemberImportStatus] = useState('');
  const [memberImportError, setMemberImportError] = useState('');

  const [salesMemberId, setSalesMemberId] = useState('');
  const [salesMonth, setSalesMonth] = useState(selectedMonth);
  const [tpSales, setTpSales] = useState('');
  const [tpPlusVat, setTpPlusVat] = useState('');
  const [salesSearch, setSalesSearch] = useState('');
  const [showSalesPasteBox, setShowSalesPasteBox] = useState(false);
  const [salesPasteText, setSalesPasteText] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [savingSales, setSavingSales] = useState(false);

  const [linkMemberCode, setLinkMemberCode] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [mobileSiteUrlInput, setMobileSiteUrlInput] = useState(
    () => appState.memberAppDownloadUrl || getLiveWebsiteBaseUrl()
  );
  const [savingMobileSiteUrl, setSavingMobileSiteUrl] = useState(false);
  const [mobileSiteSavedNotice, setMobileSiteSavedNotice] = useState('');

  useEffect(() => {
    if (appState.memberAppDownloadUrl) {
      setMobileSiteUrlInput(appState.memberAppDownloadUrl);
    }
  }, [appState.memberAppDownloadUrl]);

  const [paymentQuickAmount, setPaymentQuickAmount] = useState<Record<string, string>>({});
  const [paymentQuickNote, setPaymentQuickNote] = useState('');

  const [pinInput, setPinInput] = useState('');
  const [pinSavedNotice, setPinSavedNotice] = useState('');
  const [cloudSyncNotice, setCloudSyncNotice] = useState('');

  const salesMembers = useMemo(
    () =>
      appState.members
        .filter((m) => !isDistributionMember(m))
        .sort(compareMembersByHierarchy),
    [appState.members]
  );

  const daSummaries = useMemo(
    () => buildAllDaSummaries(appState.members, appState.monthlySales, selectedMonth, scope),
    [appState.members, appState.monthlySales, selectedMonth, scope]
  );

  const allScopedItems = useMemo(
    () =>
      buildScopedMemberSummaries(
        appState.members,
        appState.monthlySales,
        appState.memberTakaJoma,
        selectedMonth,
        scope
      ),
    [appState.members, appState.monthlySales, appState.memberTakaJoma, selectedMonth, scope]
  );

  const scopedSales = useMemo(
    () =>
      scope === 'selected_month' && selectedMonth
        ? appState.monthlySales.filter((s) => s.yearMonth === selectedMonth)
        : appState.monthlySales,
    [appState.monthlySales, selectedMonth, scope]
  );

  const filteredSalesMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return salesMembers;
    return salesMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q) ||
        (m.designation || '').toLowerCase().includes(q) ||
        (m.market || '').toLowerCase().includes(q) ||
        (m.area || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q) ||
        (m.zone || m.depot || '').toLowerCase().includes(q)
    );
  }, [salesMembers, memberSearch]);

  const enrichedScopedSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    const mapped = scopedSales.map((s) => {
      const matched = appState.members.find(
        (m) =>
          (m.code && s.code && m.code.trim().toLowerCase() === s.code.trim().toLowerCase()) ||
          (m.name && s.name && m.name.trim().toLowerCase() === s.name.trim().toLowerCase())
      );
      return {
        ...s,
        designation: s.designation || matched?.designation || '',
        area: s.area || matched?.area || '',
        market: s.market || matched?.market || '',
        zone: s.zone || matched?.zone || matched?.depot || '',
      };
    });
    if (!q) return mapped;
    return mapped.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.designation || '').toLowerCase().includes(q) ||
        (s.area || '').toLowerCase().includes(q) ||
        (s.market || '').toLowerCase().includes(q) ||
        (s.zone || '').toLowerCase().includes(q)
    );
  }, [scopedSales, appState.members, salesSearch]);

  const menuItems = useMemo(
    () => buildSettingsMenuItems(appState, cloudUser),
    [appState, cloudUser]
  );

  const effectiveDesktopPage: Exclude<SettingsSubPage, 'main'> =
    activeSubPage === 'main' ? 'member_list' : activeSubPage;

  const activeMenuItem =
    menuItems.find((item) => item.id === effectiveDesktopPage) || menuItems[0];

  const resetMemberForm = () => {
    setEditingMemberId(null);
    setNewName('');
    setNewCode('');
    setNewDesignation('MPO');
    setNewMarket('');
    setNewArea('');
    setNewPhone('');
    setNewRoleTitle('RX_MPO');
    setRoleEditedManually(false);
    setNewJoiningDate(todayIso());
    setNewZone('RANGPUR');
    setNewActiveStatus('Yes');
  };

  const handleStartEditMember = (m: Member) => {
    setEditingMemberId(m.id);
    setNewName(m.name || '');
    setNewCode(m.code || '');
    setNewDesignation(m.designation || 'MPO');
    setNewMarket(m.market || '');
    setNewArea(m.area || '');
    setNewPhone(m.phone || '');
    setNewRoleTitle(m.role || suggestRoleTitle(m.designation || 'MPO'));
    setRoleEditedManually(true);
    setNewJoiningDate(m.joiningDate || '');
    setNewZone(m.zone || m.depot || 'RANGPUR');
    setNewActiveStatus((m.active ?? m.isActive ?? true) ? 'Yes' : 'No');
    setMemberImportError('');
    setMemberImportStatus('');
  };

  const handleDesignationSelect = (val: string) => {
    setNewDesignation(val);
    if (!roleEditedManually) {
      setNewRoleTitle(suggestRoleTitle(val));
    }
  };

  const handleSaveNewMember = async (e: React.FormEvent, forceDistribution = false) => {
    e.preventDefault();
    if (!newName.trim() || !newCode.trim()) return;
    setSavingMember(true);
    try {
      const desig = forceDistribution ? distDesignation : newDesignation;
      const zoneValue = newZone.trim();
      const activeBool = forceDistribution ? true : newActiveStatus === 'Yes';
      await onSaveMember(
        {
          name: newName.trim(),
          code: newCode.trim(),
          designation: desig,
          market: forceDistribution ? '' : newMarket.trim(),
          area: newArea.trim(),
          phone: newPhone.trim(),
          role: forceDistribution
            ? suggestRoleTitle(desig)
            : newRoleTitle.trim() || suggestRoleTitle(desig),
          joiningDate: newJoiningDate.trim(),
          zone: zoneValue,
          depot: zoneValue || 'Rangpur Depot',
          active: activeBool,
          isActive: activeBool,
          salesAmount: 0,
          memberCategory: forceDistribution || isDaDesignation(desig) ? 'distribution' : 'sales',
        },
        editingMemberId || undefined
      );
      setMemberImportError('');
      setMemberImportStatus(
        editingMemberId ? `Updated member "${newName.trim()}".` : `Added member "${newName.trim()}".`
      );
      resetMemberForm();
    } finally {
      setSavingMember(false);
    }
  };

  const handleMemberFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    forceDistribution = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMemberImportError('');
    setMemberImportStatus('');
    try {
      const parsed = await parseMemberSheetFile(file);
      const normalized = forceDistribution
        ? parsed.map((m) => ({
            ...m,
            designation: m.designation && m.designation !== 'MPO' ? m.designation : 'DA',
            role: m.role || 'Delivery Assistant',
            memberCategory: 'distribution',
          }))
        : parsed;
      await onBulkSaveMembers(normalized);
      setMemberImportStatus(`Imported ${normalized.length} member records from ${file.name}.`);
    } catch (err) {
      setMemberImportError(err instanceof Error ? err.message : 'Could not parse member sheet file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportPastedMembers = async () => {
    setMemberImportError('');
    setMemberImportStatus('');
    try {
      const parsed = parseMemberSheetText(pasteRowsText);
      await onBulkSaveMembers(parsed);
      setMemberImportStatus(`Imported ${parsed.length} member records from pasted rows.`);
      setPasteRowsText('');
      setShowPasteBox(false);
    } catch (err) {
      setMemberImportError(err instanceof Error ? err.message : 'Could not parse pasted member rows.');
    }
  };

  const handleDownloadSampleMemberCsv = () => {
    const csv = buildSampleMemberSheetCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sample-member-list.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleExportMemberCsv = () => {
    const csv = buildMemberSheetCsv(filteredSalesMembers);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'member-list.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleSaveSingleSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = salesMembers.find((m) => m.id === salesMemberId) || salesMembers[0];
    if (!target) return;
    const tp = Number.parseFloat(tpSales) || 0;
    const tpVat = Number.parseFloat(tpPlusVat) || 0;
    const ym = salesMonth || selectedMonth;
    setSavingSales(true);
    try {
      await onSaveSalesRecord({
        id: `web_sales_${(target.code || target.id).replace(/[^a-zA-Z0-9_-]/g, '_')}_${ym}`,
        yearMonth: ym,
        code: target.code || '',
        name: target.name || '',
        designation: target.designation || '',
        area: target.area || '',
        market: target.market || '',
        zone: target.zone || target.depot || '',
        tpSales: tp,
        tpPlusVat: tpVat > 0 ? tpVat : tp,
        updatedAtMs: Date.now(),
      });
      setTpSales('');
      setTpPlusVat('');
    } finally {
      setSavingSales(false);
    }
  };

  const handleSheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploadStatus('');
    try {
      const parsed = await parseSalesSheetFile(file, salesMonth || selectedMonth);
      await onBulkSaveSales(parsed);
      setUploadStatus(`Imported ${parsed.length} sales records for ${formatDisplayMonth(salesMonth || selectedMonth)}.`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not parse sales sheet file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportPastedSales = async () => {
    setUploadError('');
    setUploadStatus('');
    try {
      const parsed = parseSalesSheetText(salesPasteText, salesMonth || selectedMonth);
      await onBulkSaveSales(parsed);
      setUploadStatus(`Imported ${parsed.length} sales records for ${formatDisplayMonth(salesMonth || selectedMonth)}.`);
      setSalesPasteText('');
      setShowSalesPasteBox(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not parse pasted sales rows.');
    }
  };

  const handleDownloadSampleCsv = () => {
    const csv = buildSampleSalesCsv(appState.members);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sample-sales-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleExportSalesCsv = () => {
    const csv = buildSalesCsv(enrichedScopedSales, appState.members);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `monthly-sales-${salesMonth || selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleAccountChange = (
    channel: PaymentChannel,
    patch: Partial<{ accountNumber: string; accountType: string; isEnabled: boolean }>
  ) => {
    const nextAccounts = appState.onlinePaymentConfig.accounts.map((acc) =>
      acc.channel === channel ? { ...acc, ...patch } : acc
    );
    onUpdateOnlinePayment({
      ...appState.onlinePaymentConfig,
      accounts: nextAccounts,
    });
  };

  const handleRecordChannelPayment = async (channel: PaymentChannel, accNum: string) => {
    const rawAmt = Number.parseFloat(paymentQuickAmount[channel] || '');
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) return;
    const methodLabel =
      channel === 'NAGAD' ? 'Nagad' : channel === 'BKASH' ? 'Bkash' : 'Transfer';
    await onAddTransaction({
      type: 'income',
      amount: rawAmt,
      account: channel === 'BANK' ? 'bank' : 'mobile_bank',
      date: todayIso(),
      category: `Online Payment (${methodLabel})`,
      note: `${methodLabel}${accNum ? ` ${accNum}` : ''}${paymentQuickNote ? ` · ${paymentQuickNote}` : ''}`,
    });
    setPaymentQuickAmount((prev) => ({ ...prev, [channel]: '' }));
  };

  const generatedWebUrl = buildWebsiteMemberUrl(linkMemberCode);
  const handleCopyWebLink = async () => {
    try {
      await navigator.clipboard.writeText(generatedWebUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // Ignore
    }
  };

  const renderActiveSubPage = (page: Exclude<SettingsSubPage, 'main'>) => {
    switch (page) {
      case 'member_list':
        return (
          <div className="divide-y divide-[#1E3352]">
            <section className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  {editingMemberId ? `Edit Member: ${newName || newCode}` : 'Add Sales Team Member'}
                </h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    title="Upload Excel / CSV"
                    aria-label="Upload Excel / CSV"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#34F59B]/40 bg-[#091322] text-[#34F59B] hover:bg-[#13243C] cursor-pointer"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <input
                      type="file"
                      accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={(e) => void handleMemberFileUpload(e, false)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    title="Paste Excel Rows"
                    aria-label="Paste Excel Rows"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                  >
                    <Clipboard className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMemberCsv}
                    title="Export Member CSV"
                    aria-label="Export Member CSV"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#D4E2F4] hover:bg-[#13243C] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {showPasteBox && (
                <div className="mt-4 rounded-xl border border-[#243B5E] bg-[#091322] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[#D4E2F4]">
                      Copy rows from Excel (with or without headers) and paste below:
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowPasteBox(false)}
                      aria-label="Close paste box"
                      className="text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={pasteRowsText}
                    onChange={(e) => setPasteRowsText(e.target.value)}
                    placeholder={`1\tAbdul Aziz\t2500\tAM\t\tLalmonirhat\t01786976220\tArea Manager\t2026-10-01\tRANGPUR\tYes`}
                    className="w-full rounded-lg border border-[#1E3352] bg-[#0E1B2E] p-2.5 font-mono-num text-xs text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSampleMemberCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[36px] cursor-pointer"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-[#34F59B]" />
                      <span>Sample CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleImportPastedMembers()}
                      disabled={!pasteRowsText.trim()}
                      className="rounded-lg bg-[#00D4FF] px-4 py-1.5 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-50 min-h-[36px] cursor-pointer"
                    >
                      Import Pasted Rows
                    </button>
                  </div>
                </div>
              )}

              {memberImportStatus && (
                <p className="mt-3 text-xs font-medium text-[#34F59B]">{memberImportStatus}</p>
              )}
              {memberImportError && (
                <p className="mt-3 text-xs font-medium text-[#FB7185]">{memberImportError}</p>
              )}

              <form
                onSubmit={(e) => void handleSaveNewMember(e, false)}
                className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Name <span className="text-[#FB7185]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Abdul Aziz"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Code <span className="text-[#FB7185]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="2500"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Designation
                  </label>
                  <select
                    value={newDesignation}
                    onChange={(e) => handleDesignationSelect(e.target.value)}
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  >
                    <option value="MPO">MPO</option>
                    <option value="AM">AM</option>
                    <option value="ASM">ASM</option>
                    <option value="RSC">RSC</option>
                    <option value="RSM">RSM</option>
                    <option value="DA">DA</option>
                    <option value="DIC">DIC</option>
                    <option value="Asst:DIC">Asst:DIC</option>
                    <option value="Driver">Driver</option>
                    <option value="Store Officer">Store Officer</option>
                    <option value="Packer">Packer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Market
                  </label>
                  <input
                    type="text"
                    value={newMarket}
                    onChange={(e) => setNewMarket(e.target.value)}
                    placeholder="Medilab"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Area
                  </label>
                  <input
                    type="text"
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    placeholder="Lalmonirhat"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Mobile
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="01786976220"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Role
                  </label>
                  <input
                    type="text"
                    value={newRoleTitle}
                    onChange={(e) => {
                      setRoleEditedManually(true);
                      setNewRoleTitle(e.target.value);
                    }}
                    placeholder="RX_MPO / Area Manager"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={newJoiningDate}
                    onChange={(e) => setNewJoiningDate(e.target.value)}
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Zone
                  </label>
                  <input
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="RANGPUR"
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#9CB3D1] mb-1">
                    Active
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={newActiveStatus}
                      onChange={(e) => setNewActiveStatus(e.target.value === 'No' ? 'No' : 'Yes')}
                      className="w-24 rounded-lg border border-[#243B5E] bg-[#091322] px-2.5 py-2 text-sm text-[#F8FBFF] min-h-[40px]"
                    >
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    <button
                      type="submit"
                      disabled={savingMember}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#00D4FF] px-3 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[40px] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingMemberId ? 'Update' : 'Add'}</span>
                    </button>
                    {editingMemberId && (
                      <button
                        type="button"
                        onClick={resetMemberForm}
                        aria-label="Cancel edit"
                        className="rounded-lg border border-[#243B5E] px-2.5 py-2 text-xs font-medium text-[#9CB3D1] hover:text-[#F8FBFF] min-h-[40px] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </section>

            <section className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  Member List ({filteredSalesMembers.length})
                </h3>
                <div className="relative flex-1 sm:max-w-md w-full">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#738BA8]" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search name, code, market, area, zone..."
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-8 pr-3 py-1.5 text-xs text-[#F8FBFF] min-h-[38px]"
                  />
                </div>
              </div>

              {filteredSalesMembers.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#9CB3D1]">No members found.</p>
              ) : (
                <div className="rounded-lg border border-[#1E3352] bg-[#091322] divide-y divide-[#1E3352] overflow-hidden">
                  {filteredSalesMembers.map((m, idx) => {
                    const isActive = m.active ?? m.isActive ?? true;
                    return (
                      <div
                        key={m.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 py-3 hover:bg-[#13243C]/65 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-[#F8FBFF]">
                            <span className="font-mono-num text-xs text-[#738BA8] mr-1.5">
                              #{idx + 1}
                            </span>
                            {m.name}{' '}
                            <span className="font-mono-num text-xs text-[#00D4FF]">
                              ({m.code || '-'})
                            </span>{' '}
                            <span className="text-xs font-medium text-[#9CB3D1]">
                              · {m.designation || 'MPO'}
                            </span>
                          </p>
                          <p className="text-xs text-[#9CB3D1] break-words">
                            {[
                              m.role || suggestRoleTitle(m.designation || 'MPO'),
                              m.market ? `Market: ${m.market}` : '',
                              m.area ? `Area: ${m.area}` : '',
                              m.zone || m.depot ? `Zone: ${m.zone || m.depot}` : '',
                              m.phone || '',
                              m.joiningDate || '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleMemberActive(m.id)}
                            className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold min-h-[34px] cursor-pointer ${
                              isActive
                                ? 'border-[#34F59B]/40 text-[#34F59B]'
                                : 'border-[#FB7185]/40 text-[#FB7185]'
                            }`}
                          >
                            Active: {isActive ? 'Yes' : 'No'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditMember(m)}
                            aria-label="Edit member"
                            className="inline-flex items-center gap-1 rounded-md border border-[#243B5E] px-2.5 py-1.5 text-xs text-[#D4E2F4] hover:text-[#00D4FF] min-h-[34px] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#00D4FF]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMember(m.id)}
                            aria-label="Delete member"
                            className="inline-flex items-center gap-1 rounded-md border border-[#243B5E] px-2.5 py-1.5 text-xs text-[#FB7185] min-h-[34px] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        );

      case 'distribution_members':
        return (
          <div className="divide-y divide-[#1E3352]">
            <section className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  Add Distribution Member (DA)
                </h3>
                <label
                  title="Upload Excel / CSV (DA)"
                  aria-label="Upload Excel / CSV (DA)"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#34F59B]/40 bg-[#091322] text-[#34F59B] hover:bg-[#13243C] shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <input
                    type="file"
                    accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleMemberFileUpload(e, true)}
                    className="hidden"
                  />
                </label>
              </div>
              {memberImportStatus && (
                <p className="mt-3 text-xs font-medium text-[#34F59B]">{memberImportStatus}</p>
              )}
              {memberImportError && (
                <p className="mt-3 text-xs font-medium text-[#FB7185]">{memberImportError}</p>
              )}
              <form
                onSubmit={(e) => void handleSaveNewMember(e, true)}
                className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Code (e.g. DA-01)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <select
                  value={distDesignation}
                  onChange={(e) => setDistDesignation(e.target.value)}
                  aria-label="Distribution Designation"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                >
                  <option value="DA">DA</option>
                  <option value="DIC">DIC</option>
                  <option value="Asst:DIC">Asst:DIC</option>
                  <option value="Driver">Driver</option>
                  <option value="Store Officer">Store Officer</option>
                  <option value="Packer">Packer</option>
                </select>
                <input
                  type="text"
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  placeholder="Matched Area"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="text"
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  placeholder="Zone / Depot"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Mobile"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <button
                  type="submit"
                  disabled={savingMember}
                  className="sm:col-span-2 lg:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#34F59B] px-4 py-2 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] min-h-[42px] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Distribution Member</span>
                </button>
              </form>
            </section>

            <section className="p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#F8FBFF] mb-3">
                Distribution Team &amp; 2% Commission ({daSummaries.length})
              </h3>
              {daSummaries.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#9CB3D1]">
                  No distribution members added yet.
                </p>
              ) : (
                <div className="rounded-lg border border-[#1E3352] bg-[#091322] divide-y divide-[#1E3352] overflow-hidden">
                  {daSummaries.map((da, idx) => (
                    <div
                      key={da.daMember.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 py-3 hover:bg-[#13243C]/60 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-[#F8FBFF]">
                          <span className="font-mono-num text-xs text-[#738BA8] mr-1.5">
                            #{idx + 1}
                          </span>
                          {da.daMember.name}{' '}
                          <span className="font-mono-num text-xs text-[#00D4FF]">
                            ({da.daMember.code || '-'} · {da.daMember.designation || 'DA'})
                          </span>
                        </p>
                        <p className="text-xs text-[#9CB3D1] break-words">
                          Area: {da.area || 'Unassigned'} · MPOs: {da.mpoRows.length} · MPO TP+VAT:{' '}
                          <span className="font-mono-num text-[#F8FBFF]">
                            {formatTaka(da.totalMpoTpPlusVatSales)}
                          </span>{' '}
                          · 2% Comm:{' '}
                          <span className="font-mono-num font-semibold text-[#00D4FF]">
                            {formatTaka(da.totalTwoPercentCommission)}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center justify-end shrink-0">
                        <button
                          type="button"
                          onClick={() => onDeleteMember(da.daMember.id)}
                          aria-label="Delete DA member"
                          className="inline-flex items-center gap-1 rounded-md border border-[#243B5E] px-2.5 py-1.5 text-xs text-[#FB7185] min-h-[34px] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );

      case 'member_taka_joma':
        return (
          <DepositsTab
            members={appState.members}
            submissions={appState.memberTakaJoma}
            onlinePaymentConfig={appState.onlinePaymentConfig}
            onSubmitDeposit={onSubmitDeposit}
            onUpdateStatus={onUpdateDepositStatus}
          />
        );

      case 'sales_upload':
        return (
          <div className="divide-y divide-[#1E3352]">
            <section className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  Add / Upload Monthly Sales
                </h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    title="Upload Excel / CSV"
                    aria-label="Upload Excel / CSV"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#34F59B]/40 bg-[#091322] text-[#34F59B] hover:bg-[#13243C] cursor-pointer"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={handleSheetUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowSalesPasteBox((v) => !v)}
                    title="Paste Excel Rows"
                    aria-label="Paste Excel Rows"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                  >
                    <Clipboard className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSalesCsv}
                    title="Export Sales CSV"
                    aria-label="Export Sales CSV"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#D4E2F4] hover:bg-[#13243C] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {showSalesPasteBox && (
                <div className="mt-4 rounded-xl border border-[#243B5E] bg-[#091322] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[#D4E2F4]">
                      Copy rows from Excel (with or without headers) and paste below:
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowSalesPasteBox(false)}
                      aria-label="Close paste box"
                      className="text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={salesPasteText}
                    onChange={(e) => setSalesPasteText(e.target.value)}
                    placeholder={`1\tMd. Asrafuzzaman\t1512\tArea manager\tGaibandha -3\t\tGaibandha\t175845\t154138.01`}
                    className="w-full rounded-lg border border-[#1E3352] bg-[#0E1B2E] p-2.5 font-mono-num text-xs text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSampleCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[36px] cursor-pointer"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-[#34F59B]" />
                      <span>Sample CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleImportPastedSales()}
                      disabled={!salesPasteText.trim()}
                      className="rounded-lg bg-[#00D4FF] px-4 py-1.5 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-50 min-h-[36px] cursor-pointer"
                    >
                      Import Pasted Rows
                    </button>
                  </div>
                </div>
              )}

              {uploadStatus && <p className="mt-3 text-xs font-medium text-[#34F59B]">{uploadStatus}</p>}
              {uploadError && <p className="mt-3 text-xs font-medium text-[#FB7185]">{uploadError}</p>}

              <form onSubmit={handleSaveSingleSale} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <select
                  value={salesMemberId || salesMembers[0]?.id || ''}
                  onChange={(e) => setSalesMemberId(e.target.value)}
                  disabled={salesMembers.length === 0}
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                >
                  {salesMembers.length === 0 ? (
                    <option value="">Add members first</option>
                  ) : (
                    salesMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.code || m.designation || 'MPO'})
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="month"
                  required
                  value={salesMonth}
                  onChange={(e) => setSalesMonth(e.target.value)}
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={tpPlusVat}
                  onChange={(e) => setTpPlusVat(e.target.value)}
                  placeholder="Sale Value (৳)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={tpSales}
                  onChange={(e) => setTpSales(e.target.value)}
                  placeholder="Sales TP (৳)"
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] min-h-[42px]"
                />
                <button
                  type="submit"
                  disabled={savingSales || salesMembers.length === 0}
                  className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-50 min-h-[42px] cursor-pointer"
                >
                  {savingSales ? 'Saving...' : 'Save Sales'}
                </button>
              </form>
            </section>

            <section className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  Saved Sales Records ({enrichedScopedSales.length})
                </h3>
                <div className="relative flex-1 sm:max-w-md w-full">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#738BA8]" />
                  <input
                    type="search"
                    value={salesSearch}
                    onChange={(e) => setSalesSearch(e.target.value)}
                    placeholder="Search employee, code, area, zone..."
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-8 pr-3 py-1.5 text-xs text-[#F8FBFF] min-h-[38px]"
                  />
                </div>
              </div>

              {enrichedScopedSales.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#9CB3D1]">
                  No sales uploaded for this period yet.
                </p>
              ) : (
                <div className="divide-y-2 divide-[#070E1A] rounded-lg border border-[#1E3352] overflow-hidden">
                  {enrichedScopedSales.map((s, idx) => (
                    <div
                      key={s.id}
                      className="bg-[#1E3352] hover:bg-[#243B5E] transition-colors"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-px">
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            SN
                          </span>
                          <span className="px-3 py-2 font-mono-num text-xs font-semibold text-[#9CB3D1]">
                            {idx + 1}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Employee Name
                          </span>
                          <span className="px-3 py-2 text-xs font-semibold text-[#F8FBFF] break-words">
                            {s.name || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Code
                          </span>
                          <span className="px-3 py-2 font-mono-num text-xs text-[#E0ECFA] break-words">
                            {s.code || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Designation
                          </span>
                          <span className="px-3 py-2 text-xs text-[#E0ECFA] break-words">
                            {s.designation || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Area
                          </span>
                          <span className="px-3 py-2 text-xs text-[#E0ECFA] break-words">
                            {s.area || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Market
                          </span>
                          <span className="px-3 py-2 text-xs text-[#E0ECFA] break-words">
                            {s.market || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Zone
                          </span>
                          <span className="px-3 py-2 text-xs text-[#E0ECFA] break-words">
                            {s.zone || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Sale Value
                          </span>
                          <span className="px-3 py-2 font-mono-num text-xs font-semibold text-[#00D4FF]">
                            {(Number(s.tpPlusVat) || 0).toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Sales TP
                          </span>
                          <span className="px-3 py-2 font-mono-num text-xs font-medium text-[#F8FBFF]">
                            {(Number(s.tpSales) || 0).toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                        <div className="flex flex-col bg-[#091322]">
                          <span className="border-b border-[#172842] bg-[#0C192C] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CB3D1]">
                            Action
                          </span>
                          <div className="px-3 py-1.5 flex items-center">
                            <button
                              type="button"
                              onClick={() => onDeleteSalesRecord(s.id)}
                              aria-label="Delete sales record"
                              className="inline-flex items-center gap-1 rounded border border-[#243B5E] bg-[#0E1B2E] px-2 py-1 text-[11px] font-medium text-[#9CB3D1] hover:border-[#FB7185]/60 hover:text-[#FB7185] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );

      case 'online_payment':
        return (
          <section className="divide-y divide-[#1E3352]">
            <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#F8FBFF]">Online Payment Channels</h3>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F8FBFF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={appState.onlinePaymentConfig.isOnlinePaymentEnabled}
                  onChange={(e) =>
                    onUpdateOnlinePayment({
                      ...appState.onlinePaymentConfig,
                      isOnlinePaymentEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-[#34F59B]"
                />
                <span>{appState.onlinePaymentConfig.isOnlinePaymentEnabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            <div className="p-4 sm:p-5">
              <label className="block text-xs text-[#9CB3D1] mb-1">
                Optional Note for Quick Ledger Recording
              </label>
              <input
                type="text"
                value={paymentQuickNote}
                onChange={(e) => setPaymentQuickNote(e.target.value)}
                placeholder="TrxID or sender name..."
                className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF]"
              />
            </div>

            <div className="divide-y divide-[#1E3352] bg-[#091322]">
              {appState.onlinePaymentConfig.accounts
                .filter((acc) => acc.channel !== 'ROCKET')
                .map((acc) => {
                  const channelLabel =
                    acc.channel === 'NAGAD'
                      ? 'Nagad'
                      : acc.channel === 'BKASH'
                        ? 'Bkash'
                        : 'IBBL / Transfer';
                  return (
                    <div
                      key={acc.id}
                      className="p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#F8FBFF]">{channelLabel}</span>
                        <label className="inline-flex items-center gap-2 text-xs text-[#9CB3D1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={acc.isEnabled}
                            onChange={(e) =>
                              handleAccountChange(acc.channel, { isEnabled: e.target.checked })
                            }
                            className="h-4 w-4 accent-[#00D4FF]"
                          />
                          <span>Active</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={acc.accountNumber}
                          onChange={(e) =>
                            handleAccountChange(acc.channel, { accountNumber: e.target.value })
                          }
                          placeholder={`${channelLabel} A/C Number`}
                          className="rounded-lg border border-[#1E3352] bg-[#0E1B2E] px-3 py-2 font-mono-num text-xs text-[#F8FBFF] min-h-[38px]"
                        />
                        <input
                          type="text"
                          value={acc.accountType}
                          onChange={(e) =>
                            handleAccountChange(acc.channel, { accountType: e.target.value })
                          }
                          placeholder="Type (Personal / IBBL / Transfer)"
                          className="rounded-lg border border-[#1E3352] bg-[#0E1B2E] px-3 py-2 text-xs text-[#F8FBFF] min-h-[38px]"
                        />
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-[#172842]">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={paymentQuickAmount[acc.channel] || ''}
                          onChange={(e) =>
                            setPaymentQuickAmount((prev) => ({
                              ...prev,
                              [acc.channel]: e.target.value,
                            }))
                          }
                          placeholder="Quick entry ৳"
                          className="flex-1 rounded-lg border border-[#1E3352] bg-[#0E1B2E] px-3 py-1.5 font-mono-num text-xs text-[#F8FBFF] min-h-[36px]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRecordChannelPayment(acc.channel, acc.accountNumber)}
                          className="rounded-lg bg-[#34F59B] px-3 py-1.5 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] min-h-[36px] cursor-pointer"
                        >
                          Record Income
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        );

      case 'voice_call_center':
        return (
          <VoiceCallCenterPanel
            members={appState.members}
            monthlySales={appState.monthlySales}
            submissions={appState.memberTakaJoma}
            selectedMonth={selectedMonth}
            scope={scope}
            prefs={voicePrefs}
            onUpdatePrefs={onUpdateVoicePrefs}
          />
        );

      case 'web_portal_links':
        return (
          <div className="divide-y divide-[#1E3352]">
            {/* Mobile App Website Connection (synced to users/{uid}/appConfig/member_app_link) */}
            <section className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#00D4FF]" />
                  <h3 className="text-base font-semibold text-[#F8FBFF]">
                    Mobile App &lt;-&gt; Live Website Connection
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    cloudUser ? 'text-[#34F59B]' : 'text-amber-300'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>
                    {cloudUser
                      ? '2-Way Cloud Sync Active (Website <-> Mobile)'
                      : 'Sign in with Google Cloud Sync to push URL to Mobile App'}
                  </span>
                </span>
              </div>

              <p className="text-sm text-[#9CB3D1]">
                Any changes made on the website update the mobile app immediately, and any mobile update syncs right back here. Save this live website URL below so the mobile app opens this exact portal.
              </p>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={mobileSiteUrlInput}
                  onChange={(e) => setMobileSiteUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-xs text-[#F8FBFF] min-h-[42px]"
                />
                <button
                  type="button"
                  onClick={() => setMobileSiteUrlInput(getLiveWebsiteBaseUrl())}
                  className="rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[42px] whitespace-nowrap cursor-pointer"
                >
                  Use Current Live URL
                </button>
                <button
                  type="button"
                  disabled={savingMobileSiteUrl}
                  onClick={async () => {
                    setSavingMobileSiteUrl(true);
                    setMobileSiteSavedNotice('');
                    try {
                      await onUpdateMemberAppUrl(mobileSiteUrlInput.trim() || getLiveWebsiteBaseUrl());
                      setMobileSiteSavedNotice(
                        cloudUser
                          ? 'Website URL synced to mobile app database.'
                          : 'Saved locally (connect Google Cloud Sync to push to mobile).'
                      );
                      setTimeout(() => setMobileSiteSavedNotice(''), 2500);
                    } finally {
                      setSavingMobileSiteUrl(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[42px] whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{savingMobileSiteUrl ? 'Syncing...' : 'Save & Sync to Mobile'}</span>
                </button>
              </div>
              {mobileSiteSavedNotice && (
                <p className="text-xs font-medium text-[#34F59B]">{mobileSiteSavedNotice}</p>
              )}
            </section>

            <section className="p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#F8FBFF]">
                Web Software &amp; Member Portal Links
              </h3>
              <p className="mt-1 text-sm text-[#9CB3D1]">
                Generate a direct web portal link for any MPO, AM, or DA to open their view in any browser.
              </p>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Select Member
                  </label>
                  <select
                    value={linkMemberCode}
                    onChange={(e) => setLinkMemberCode(e.target.value)}
                    className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
                  >
                    <option value="">General Web Portal Link</option>
                    {salesMembers.map((m) => (
                      <option key={m.id} value={m.code || m.name}>
                        {m.name} ({m.code || m.designation || 'Member'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                    Shareable Web Link
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={generatedWebUrl}
                      className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-xs text-[#D4E2F4] min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyWebLink}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[42px] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        );

      case 'cloud_sync':
        return (
          <section className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#F8FBFF]">Google Cloud Sync</h3>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  cloudUser ? 'text-[#34F59B]' : 'text-[#9CB3D1]'
                }`}
              >
                {cloudUser ? <Cloud className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
                {cloudUser ? `Connected (${cloudUser.email || 'Google'})` : 'Local Mode'}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#9CB3D1]">
              Sign in with your Google account to sync members, transactions, Taka Joma slips, and monthly sales in real time across devices.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {!cloudUser ? (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={onGoogleSignIn}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[42px] cursor-pointer"
                >
                  <Cloud className="h-4 w-4" />
                  <span>{cloudBusy ? 'Connecting...' : 'Sign in with Google'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => {
                      setCloudSyncNotice('');
                      onGoogleRefresh();
                      setCloudSyncNotice('Cloud listeners refreshed from mobile database.');
                      setTimeout(() => setCloudSyncNotice(''), 2500);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4 text-[#00D4FF]" />
                    <span>Sync Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={async () => {
                      setCloudSyncNotice('');
                      const count = await onPushLocalToCloud();
                      if (count > 0) {
                        setCloudSyncNotice(`Uploaded ${count} local record(s) to Google Cloud.`);
                        setTimeout(() => setCloudSyncNotice(''), 3000);
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#34F59B] hover:bg-[#13243C] disabled:opacity-60 min-h-[42px] cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{cloudBusy ? 'Syncing...' : 'Push Local to Cloud'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#FB7185]/40 px-4 py-2 text-xs font-medium text-[#FB7185] hover:bg-[#FB7185]/10 min-h-[42px] cursor-pointer"
                  >
                    <span>Disconnect Cloud</span>
                  </button>
                </>
              )}
            </div>
            {cloudSyncNotice && (
              <p className="mt-3 text-xs font-medium text-[#34F59B]">{cloudSyncNotice}</p>
            )}
            {cloudError && <AuthorizedDomainAlert error={cloudError} className="mt-3" />}
          </section>
        );

      case 'backup_restore':
        return (
          <section className="p-4 sm:p-5">
            <h3 className="text-base font-semibold text-[#F8FBFF]">
              JSON Backup, Picture Report &amp; Local Storage
            </h3>
            <p className="mt-2 text-sm text-[#9CB3D1]">
              Import or export <code className="font-mono-num text-xs text-[#00D4FF]">rafiqul-hisab-full-backup.json</code> or download a crisp PNG picture summary.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[42px] cursor-pointer">
                <Upload className="h-4 w-4 text-[#00D4FF]" />
                <span>Import JSON Backup</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void onImportBackupJson(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={onExportBackupJson}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[42px] cursor-pointer"
              >
                <Download className="h-4 w-4 text-[#34F59B]" />
                <span>Export JSON Backup</span>
              </button>

              <button
                type="button"
                onClick={() => downloadDepotReportPng(selectedMonth, netSummary, allScopedItems)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[42px] cursor-pointer"
              >
                <ImageDown className="h-4 w-4 text-[#00D4FF]" />
                <span>Picture Export (.png)</span>
              </button>

              <button
                type="button"
                onClick={onLoadSampleData}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[42px] cursor-pointer"
              >
                <Database className="h-4 w-4 text-[#00D4FF]" />
                <span>Load Sample Data</span>
              </button>

              <button
                type="button"
                onClick={onResetLocalData}
                className="inline-flex items-center gap-2 rounded-lg border border-[#FB7185]/35 px-4 py-2 text-xs font-medium text-[#FB7185] hover:bg-[#FB7185]/10 min-h-[42px] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear Local Data</span>
              </button>
            </div>
          </section>
        );

      case 'security':
        return (
          <section className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#F8FBFF]">
                  Admin Password &amp; Login Session
                </h3>
                <p className="text-xs text-[#9CB3D1] mt-0.5">
                  Admin Login ID: <code className="font-mono-num text-[#00D4FF]">{appState.adminAuth.loginId || 'rangpur'}</code> (default password: <code className="font-mono-num text-[#D4E2F4]">rangpur</code>)
                </p>
              </div>
              <button
                type="button"
                onClick={onLockSession}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3.5 py-2 text-xs font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/20 min-h-[38px] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout to Login Screen</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 w-full">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter new admin password (4+ chars)"
                className="flex-1 min-w-[200px] rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (pinInput.trim().length < 4) return;
                  onSetAdminPin(pinInput.trim());
                  setPinInput('');
                  setPinSavedNotice('Admin password updated & synced.');
                  setTimeout(() => setPinSavedNotice(''), 2000);
                }}
                className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] min-h-[42px] cursor-pointer"
              >
                Save Password
              </button>
            </div>
            {pinSavedNotice && <p className="text-xs text-[#34F59B]">{pinSavedNotice}</p>}
            {appState.adminAuth.passwordHash && (
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onSetAdminPin('')}
                  className="rounded-lg border border-[#FB7185]/40 px-4 py-2 text-xs font-medium text-[#FB7185] min-h-[40px] cursor-pointer"
                >
                  Reset to Default Password (rangpur)
                </button>
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div className="w-full">
      <div className="w-full rounded-xl border border-[#1E3352] bg-[#0E1B2E] overflow-hidden divide-y divide-[#1E3352]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeMenuItem && (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] shrink-0">
                <activeMenuItem.Icon className="h-4 w-4 text-[#00D4FF]" />
              </div>
            )}
            <h2 className="truncate text-sm sm:text-base font-bold text-[#F8FBFF]">
              {activeMenuItem?.label || 'Settings'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenSettingsPopup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#00D4FF] hover:border-[#00D4FF]/60 hover:bg-[#13243C] min-h-[34px] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Settings Menu</span>
          </button>
        </div>

        {renderActiveSubPage(effectiveDesktopPage)}
      </div>
    </div>
  );
};
