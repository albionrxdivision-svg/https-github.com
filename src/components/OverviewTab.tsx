import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Database,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  DaAreaCommissionSummary,
  DepotNetSummary,
  HisabTransaction,
  Member,
  MemberSalesDuesSummary,
  MemberTakaJoma,
  MonthlySalesRecord,
  PortalTab,
  ReportScope,
  SettingsSubPage,
  TakaJomaStatus,
} from '../types/depot';
import {
  buildAllDaSummaries,
  calculateMemberSummary,
  compareMembersByHierarchy,
  formatDisplayDate,
  formatDisplayMonth,
  formatTaka,
  isAmDesignation,
  isAsmDesignation,
  isDaDesignation,
  isDistributionMember,
  isMpoDesignation,
  isRscDesignation,
  isRsmDesignation,
  todayIso,
} from '../utils/depotCalculators';

interface OverviewTabProps {
  members: Member[];
  transactions: HisabTransaction[];
  monthlySales: MonthlySalesRecord[];
  submissions: MemberTakaJoma[];
  netSummary: DepotNetSummary;
  selectedMonth: string;
  scope: ReportScope;
  onAddMember: (member: Omit<Member, 'id'>) => Promise<void>;
  onUpdateDepositStatus: (id: string, nextStatus: TakaJomaStatus) => Promise<void>;
  onDeleteDeposit: (id: string) => Promise<void>;
  onLoadSampleData: () => void;
  onNavigate: (tab: PortalTab, settingsPage?: SettingsSubPage) => void;
}

type RoleFilter = 'all' | 'mpo' | 'am' | 'leaders' | 'da';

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

export const OverviewTab: React.FC<OverviewTabProps> = ({
  members,
  transactions,
  monthlySales,
  submissions,
  netSummary,
  selectedMonth,
  scope,
  onAddMember,
  onUpdateDepositStatus,
  onDeleteDeposit,
  onLoadSampleData,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [copiedMemberCode, setCopiedMemberCode] = useState<string | null>(null);

  // Add Member Form state (matching spreadsheet columns)
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [designation, setDesignation] = useState('MPO');
  const [market, setMarket] = useState('');
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [roleTitle, setRoleTitle] = useState('RX_MPO');
  const [roleEditedManually, setRoleEditedManually] = useState(false);
  const [joiningDate, setJoiningDate] = useState(todayIso());
  const [zone, setZone] = useState('RANGPUR');
  const [activeStatus, setActiveStatus] = useState<'Yes' | 'No'>('Yes');
  const [submitting, setSubmitting] = useState(false);

  const today = useMemo(() => todayIso(), []);

  const todayStats = useMemo(() => {
    const todayTx = transactions.filter((t) => t.date === today);
    const todayIncome = todayTx
      .filter((t) => (t.type || 'income') === 'income')
      .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);
    const todayApprovedEntries = submissions.filter(
      (d) =>
        d.date === today &&
        (d.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED'
    );
    const todayApprovedJoma = todayApprovedEntries.reduce(
      (acc, d) => acc + Math.max(0, Number(d.amount) || 0),
      0
    );
    const todayActiveEntries = submissions.filter(
      (d) =>
        d.date === today &&
        (d.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED'
    );
    const todayTotalJoma = todayActiveEntries.reduce(
      (acc, d) => acc + Math.max(0, Number(d.amount) || 0),
      0
    );
    const pendingList = submissions.filter(
      (d) => (d.approvalStatus || '').toUpperCase() === 'PENDING'
    );
    const pendingTotal = pendingList.reduce(
      (acc, d) => acc + Math.max(0, Number(d.amount) || 0),
      0
    );
    return {
      todayIncome,
      todayTotalJoma,
      todayTotalCount: todayActiveEntries.length,
      todayApprovedJoma,
      todayApprovedCount: todayApprovedEntries.length,
      pendingList,
      pendingTotal,
    };
  }, [transactions, submissions, today]);

  const sortedMembers = useMemo(
    () => [...members].sort(compareMembersByHierarchy),
    [members]
  );

  const memberSummariesMap = useMemo(() => {
    const map = new Map<string, MemberSalesDuesSummary>();
    for (const m of sortedMembers) {
      map.set(m.id, calculateMemberSummary(m, monthlySales, submissions, selectedMonth, scope));
    }
    return map;
  }, [sortedMembers, monthlySales, submissions, selectedMonth, scope]);

  const daSummariesMap = useMemo(() => {
    const list = buildAllDaSummaries(sortedMembers, monthlySales, selectedMonth, scope);
    return new Map<string, DaAreaCommissionSummary>(list.map((d) => [d.daMember.id, d]));
  }, [sortedMembers, monthlySales, selectedMonth, scope]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedMembers.filter((m) => {
      if (roleFilter === 'mpo' && !isMpoDesignation(m.designation)) return false;
      if (roleFilter === 'am' && !isAmDesignation(m.designation)) return false;
      if (
        roleFilter === 'leaders' &&
        !isAsmDesignation(m.designation) &&
        !isRscDesignation(m.designation) &&
        !isRsmDesignation(m.designation)
      ) {
        return false;
      }
      if (roleFilter === 'da' && !isDistributionMember(m)) return false;

      if (!q) return true;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q) ||
        (m.market || '').toLowerCase().includes(q) ||
        (m.area || '').toLowerCase().includes(q) ||
        (m.zone || m.depot || '').toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q) ||
        (m.designation || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q)
      );
    });
  }, [sortedMembers, roleFilter, searchQuery]);

  const handleDesignationSelect = (val: string) => {
    setDesignation(val);
    if (!roleEditedManually) {
      setRoleTitle(suggestRoleTitle(val));
    }
  };

  const handleSubmitMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setSubmitting(true);
    try {
      const category = isDaDesignation(designation) ? 'distribution' : 'sales';
      const activeBool = activeStatus === 'Yes';
      const zoneValue = zone.trim();
      await onAddMember({
        name: name.trim(),
        code: code.trim(),
        designation,
        market: market.trim(),
        area: area.trim(),
        phone: phone.trim(),
        role: roleTitle.trim() || suggestRoleTitle(designation),
        joiningDate: joiningDate.trim(),
        zone: zoneValue,
        depot: zoneValue || 'Rangpur Depot',
        active: activeBool,
        isActive: activeBool,
        salesAmount: 0,
        memberCategory: category,
      });
      setName('');
      setCode('');
      setMarket('');
      setArea('');
      setPhone('');
      setRoleTitle(suggestRoleTitle(designation));
      setRoleEditedManually(false);
      setJoiningDate(todayIso());
      setZone('RANGPUR');
      setActiveStatus('Yes');
      setShowAddModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyMemberLink = async (memberCode: string) => {
    const base = typeof window !== 'undefined' ? `${window.location.origin}/` : '/';
    const url = memberCode.trim()
      ? `${base}?member=${encodeURIComponent(memberCode.trim())}`
      : base;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMemberCode(memberCode);
      setTimeout(() => setCopiedMemberCode(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const selectedSummary = selectedMember ? memberSummariesMap.get(selectedMember.id) : undefined;
  const selectedDaSummary = selectedMember ? daSummariesMap.get(selectedMember.id) : undefined;

  return (
    <div>
      {/* Unified Full Home Card with zero gap between cards */}
      <div className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] overflow-hidden divide-y divide-[#1E3352]">
        {/* KPI Cards: Monthly Sales, Deposit, Dues flush in one full row */}
        <section aria-label="Depot summary metrics">
          <div className="grid grid-cols-3 divide-x divide-[#1E3352] bg-[#091322]">
            <article className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Monthly Sales</p>
              <p className="mt-1.5 sm:mt-2 truncate font-mono-num text-sm sm:text-xl md:text-2xl font-bold text-[#00D4FF] tracking-tight">
                {formatTaka(netSummary.totalSales)}
              </p>
            </article>

            <article className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Deposit</p>
              <p className="mt-1.5 sm:mt-2 truncate font-mono-num text-sm sm:text-xl md:text-2xl font-bold text-[#34F59B] tracking-tight">
                {formatTaka(netSummary.totalDeposits)}
              </p>
            </article>

            <article className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Dues</p>
              <p className="mt-1.5 sm:mt-2 truncate font-mono-num text-sm sm:text-xl md:text-2xl font-bold text-[#FB7185] tracking-tight">
                {formatTaka(netSummary.totalDues)}
              </p>
            </article>
          </div>
        </section>

        {/* Today's Summary */}
        <section aria-label="Today's summary">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5 border-b border-[#1E3352]">
            <h2 className="text-base font-semibold text-[#F8FBFF]">Today&apos;s Summary</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('settings', 'member_taka_joma')}
                className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-1.5 text-xs font-medium text-[#34F59B] hover:bg-[#13243C] min-h-[36px] cursor-pointer"
              >
                + Deposit Form
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ledger')}
                className="rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[36px] cursor-pointer"
              >
                Open Transaction
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#1E3352] bg-[#091322]">
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Today</p>
              <p className="mt-1 truncate font-mono-num text-sm sm:text-lg font-bold text-[#00D4FF]">
                {formatTaka(todayStats.todayTotalJoma)}
              </p>
            </div>
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Approved</p>
              <p className="mt-1 truncate font-mono-num text-sm sm:text-lg font-bold text-[#34F59B]">
                {formatTaka(todayStats.todayApprovedJoma)}
              </p>
            </div>
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Pending</p>
              <p className="mt-1 truncate font-mono-num text-sm sm:text-lg font-bold text-amber-300">
                {formatTaka(todayStats.pendingTotal)}
              </p>
            </div>
          </div>

          {todayStats.pendingList.length > 0 && (
            <div className="border-t border-[#1E3352] bg-amber-500/10 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-amber-300">
                  Pending Member Taka Joma ({todayStats.pendingList.length} slips)
                </p>
                <p className="font-mono-num text-sm font-bold text-amber-200">
                  {formatTaka(todayStats.pendingTotal)}
                </p>
              </div>
              <div className="mt-3 divide-y divide-amber-400/20">
                {todayStats.pendingList.map((dep) => (
                  <div
                    key={dep.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F8FBFF]">
                        {dep.name} {dep.code ? `(${dep.code})` : ''} · {formatTaka(dep.amount)}
                      </p>
                      <p className="text-[#9CB3D1]">
                        {formatDisplayDate(dep.date)} · {dep.bankName || 'Cash'}
                        {dep.note ? ` · ${dep.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateDepositStatus(dep.id, 'APPROVED')}
                        className="rounded-md bg-[#34F59B] px-2.5 py-1.5 font-semibold text-[#052315] hover:bg-[#5BFFA8] cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateDepositStatus(dep.id, 'REJECTED')}
                        className="rounded-md border border-[#FB7185]/40 px-2.5 py-1.5 font-medium text-[#FB7185] hover:bg-[#FB7185]/10 cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDeposit(dep.id)}
                        aria-label="Delete pending deposit"
                        className="rounded-md border border-[#243B5E] p-1.5 text-[#9CB3D1] hover:text-[#FB7185] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Member Sales & Dues + Depot Team Hierarchy */}
        <section className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-[#F8FBFF]">
            Member Sales &amp; Dues Hierarchy
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('settings', 'member_list')}
              className="rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[40px] whitespace-nowrap cursor-pointer"
            >
              Manage Team
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] transition-colors min-h-[40px] whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Member</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#738BA8]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, code, area, or role..."
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-9 pr-3 py-2 text-sm text-[#F8FBFF] placeholder:text-[#657D9D] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter team by role"
            className="flex items-center gap-1 overflow-x-auto rounded-lg bg-[#091322] p-1 border border-[#1E3352]"
          >
            {(
              [
                { id: 'all', label: 'All Team' },
                { id: 'mpo', label: 'MPO' },
                { id: 'am', label: 'AM' },
                { id: 'leaders', label: 'ASM / RSM' },
                { id: 'da', label: 'DA (2%)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors min-h-[34px] cursor-pointer ${
                  roleFilter === tab.id
                    ? 'bg-[#162B47] text-[#00D4FF]'
                    : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Empty State */}
        {members.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#2A4369] bg-[#091322] px-6 py-10 text-center">
            <p className="text-base font-semibold text-[#F8FBFF]">No team members loaded yet</p>
            <p className="mt-1.5 mx-auto max-w-md text-sm text-[#9CB3D1]">
              Import your backup JSON, connect Google Cloud Sync, add members directly, or load sample Rangpur Depot data to test.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onLoadSampleData}
                className="inline-flex items-center gap-2 rounded-lg bg-[#162B47] border border-[#2C4B75] px-4 py-2 text-xs font-semibold text-[#F8FBFF] hover:bg-[#1E395E] transition-colors min-h-[42px] cursor-pointer"
              >
                <Database className="h-4 w-4 text-[#00D4FF]" />
                <span>Load Sample Depot Data</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] transition-colors min-h-[42px] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add First Member</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings', 'backup_restore')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] px-4 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] transition-colors min-h-[42px] cursor-pointer"
              >
                <span>Import Backup / Cloud Sync</span>
              </button>
            </div>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="mt-6 rounded-xl border border-[#1E3352] bg-[#091322] px-6 py-8 text-center">
            <p className="text-sm text-[#9CB3D1]">No team members match your search or role filter.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="mt-5 hidden md:block overflow-x-auto rounded-lg border border-[#1E3352]">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Member</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Role</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Code</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Area · Depot</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">TP + VAT</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Approved Joma</th>
                    <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Dues / 2% Comm</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((m) => {
                    const sum = memberSummariesMap.get(m.id);
                    const daInfo = daSummariesMap.get(m.id);
                    const isAm = isAmDesignation(m.designation);
                    const isSenior =
                      isAsmDesignation(m.designation) ||
                      isRscDesignation(m.designation) ||
                      isRsmDesignation(m.designation);

                    return (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedMember(m)}
                        className={`transition-colors cursor-pointer hover:bg-[#13243C] ${
                          isSenior ? 'bg-[#101F36]/75' : isAm ? 'bg-[#0C192D]' : ''
                        }`}
                      >
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap">
                          {m.name}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs font-medium text-[#D4E2F4] whitespace-nowrap">
                          {m.designation || 'MPO'}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">
                          {m.code || '-'}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                          {[m.area, m.depot].filter(Boolean).join(' · ') || '-'}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                          {daInfo ? formatTaka(daInfo.totalMpoTpPlusVatSales) : formatTaka(sum?.totalSales || 0)}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                          {daInfo ? '-' : formatTaka(sum?.approvedJoma || 0)}
                        </td>
                        <td
                          className={`border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-medium whitespace-nowrap ${
                            daInfo
                              ? 'text-[#00D4FF]'
                              : (sum?.advance || 0) > 0
                                ? 'text-[#34F59B]'
                                : (sum?.dues || 0) > 0
                                  ? 'text-[#FB7185]'
                                  : 'text-[#9CB3D1]'
                          }`}
                        >
                          {daInfo
                            ? `2%: ${formatTaka(daInfo.totalTwoPercentCommission)}`
                            : (sum?.advance || 0) > 0
                              ? `Adv ${formatTaka(sum?.advance || 0)}`
                              : formatTaka(sum?.dues || 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Touch Card List */}
            <div className="md:hidden mt-4 divide-y divide-[#172842]">
              {filteredMembers.map((m) => {
                const sum = memberSummariesMap.get(m.id);
                const daInfo = daSummariesMap.get(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMember(m)}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-left hover:bg-[#13243C]/60 transition-colors min-h-[60px] cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#F8FBFF]">{m.name}</p>
                      <p className="mt-0.5 truncate text-xs text-[#9CB3D1]">
                        {m.designation || 'MPO'} · {m.code || 'No Code'}
                        {m.area ? ` · ${m.area}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className="font-mono-num text-sm font-semibold text-[#F8FBFF]">
                          {daInfo ? formatTaka(daInfo.totalTwoPercentCommission) : formatTaka(sum?.totalSales || 0)}
                        </p>
                        <p
                          className={`font-mono-num text-xs ${
                            daInfo
                              ? 'text-[#00D4FF]'
                              : (sum?.dues || 0) > 0
                                ? 'text-[#FB7185]'
                                : 'text-[#34F59B]'
                          }`}
                        >
                          {daInfo
                            ? 'DA 2%'
                            : (sum?.advance || 0) > 0
                              ? `Adv ${formatTaka(sum?.advance || 0)}`
                              : `Dues ${formatTaka(sum?.dues || 0)}`}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-[#657D9D]" />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
        </section>
      </div>

      {/* Member Detail Drawer / Sheet (matching mobile MemberSalesDuesCard inspect modal) */}
      {selectedMember && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#243B5E] bg-[#0E1B2E] p-6 shadow-2xl max-h-[88dvh] overflow-y-auto">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#2A4369] sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-[#F8FBFF]">{selectedMember.name}</h3>
                <p className="mt-0.5 text-xs text-[#9CB3D1]">
                  {selectedMember.designation || 'MPO'} · {selectedMember.code || 'No Code'} ·{' '}
                  {[selectedMember.area, selectedMember.depot].filter(Boolean).join(' / ') || 'Rangpur Depot'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label="Close member details"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9CB3D1] hover:bg-[#172A45] hover:text-[#F8FBFF] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedDaSummary ? (
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-3">
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">Area MPO TP+VAT</p>
                    <p className="mt-1 font-mono-num text-lg font-bold text-[#F8FBFF]">
                      {formatTaka(selectedDaSummary.totalMpoTpPlusVatSales)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">DA 2% Commission</p>
                    <p className="mt-1 font-mono-num text-lg font-bold text-[#00D4FF]">
                      {formatTaka(selectedDaSummary.totalTwoPercentCommission)}
                    </p>
                  </div>
                </div>
                {selectedDaSummary.mpoRows.length > 0 && (
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs font-semibold text-[#9CB3D1] mb-2">
                      Area MPO Breakdown ({selectedDaSummary.area})
                    </p>
                    <div className="divide-y divide-[#172842] text-xs">
                      {selectedDaSummary.mpoRows.map((r) => (
                        <div key={r.member.id} className="flex items-center justify-between py-2">
                          <span className="text-[#F8FBFF]">{r.member.name}</span>
                          <span className="font-mono-num text-[#00D4FF]">
                            {formatTaka(r.twoPercentAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : selectedSummary ? (
              <div className="mt-5 space-y-3">
                <div className="grid grid-cols-1 gap-3">
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">TP Sales (Info)</p>
                    <p className="mt-1 font-mono-num text-base font-semibold text-[#F8FBFF]">
                      {formatTaka(selectedSummary.uploadedTpSales)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">Total TP + VAT Sales</p>
                    <p className="mt-1 font-mono-num text-base font-semibold text-[#00D4FF]">
                      {formatTaka(selectedSummary.totalSales)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">
                      Approved Deposits ({selectedSummary.approvedCount})
                    </p>
                    <p className="mt-1 font-mono-num text-base font-semibold text-[#34F59B]">
                      {formatTaka(selectedSummary.approvedJoma)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1E3352] bg-[#091322] p-3.5">
                    <p className="text-xs text-[#9CB3D1]">
                      {selectedSummary.advance > 0 ? 'Advance Deposit' : 'Current Dues'}
                    </p>
                    <p
                      className={`mt-1 font-mono-num text-base font-semibold ${
                        selectedSummary.advance > 0
                          ? 'text-[#34F59B]'
                          : selectedSummary.dues > 0
                            ? 'text-[#FB7185]'
                            : 'text-[#F8FBFF]'
                      }`}
                    >
                      {selectedSummary.advance > 0
                        ? formatTaka(selectedSummary.advance)
                        : formatTaka(selectedSummary.dues)}
                    </p>
                  </div>
                </div>
                {selectedSummary.pendingJoma > 0 && (
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs">
                    <p className="font-semibold text-amber-300">
                      Pending Deposits ({selectedSummary.pendingCount}): {formatTaka(selectedSummary.pendingJoma)}
                    </p>
                    <p className="mt-0.5 text-[#D4E2F4]">
                      Projected Dues after approval:{' '}
                      <span className="font-mono-num font-semibold">
                        {formatTaka(Math.max(0, selectedSummary.totalSales - (selectedSummary.approvedJoma + selectedSummary.pendingJoma)))}
                      </span>
                    </p>
                  </div>
                )}
              </div>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-[#1E3352] bg-[#091322] p-3.5 text-xs">
              <div>
                <span className="text-[#738BA8]">Role: </span>
                <span className="text-[#F8FBFF]">
                  {selectedMember.role || suggestRoleTitle(selectedMember.designation || 'MPO')}
                </span>
              </div>
              <div>
                <span className="text-[#738BA8]">Market: </span>
                <span className="text-[#F8FBFF]">{selectedMember.market || '-'}</span>
              </div>
              <div>
                <span className="text-[#738BA8]">Zone: </span>
                <span className="text-[#F8FBFF]">{selectedMember.zone || selectedMember.depot || '-'}</span>
              </div>
              <div>
                <span className="text-[#738BA8]">Joining: </span>
                <span className="font-mono-num text-[#F8FBFF]">{selectedMember.joiningDate || '-'}</span>
              </div>
              <div>
                <span className="text-[#738BA8]">Mobile: </span>
                <span className="font-mono-num text-[#F8FBFF]">{selectedMember.phone || '-'}</span>
              </div>
              <div>
                <span className="text-[#738BA8]">Active: </span>
                <span
                  className={`font-semibold ${
                    (selectedMember.active ?? selectedMember.isActive ?? true)
                      ? 'text-[#34F59B]'
                      : 'text-[#FB7185]'
                  }`}
                >
                  {(selectedMember.active ?? selectedMember.isActive ?? true) ? 'Yes' : 'No'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex">
              <button
                type="button"
                onClick={() => handleCopyMemberLink(selectedMember.code || selectedMember.name)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#243B5E] bg-[#091322] px-4 py-2.5 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[44px] cursor-pointer"
              >
                {copiedMemberCode === (selectedMember.code || selectedMember.name) ? (
                  <>
                    <Check className="h-4 w-4 text-[#34F59B]" />
                    <span>Portal Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#00D4FF]" />
                    <span>Copy Web Portal Link</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal / Bottom Sheet */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border border-[#243B5E] bg-[#0E1B2E] p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#2A4369] sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-[#F8FBFF]">Add Team Member</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close form"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9CB3D1] hover:bg-[#172A45] hover:text-[#F8FBFF] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitMember} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Abdul Aziz"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Code *</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="2500"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Designation</label>
                <select
                  value={designation}
                  onChange={(e) => handleDesignationSelect(e.target.value)}
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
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
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Market</label>
                <input
                  type="text"
                  value={market}
                  onChange={(e) => setMarket(e.target.value)}
                  placeholder="Medilab"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Area</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Lalmonirhat"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Mobile</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01786976220"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Role</label>
                <input
                  type="text"
                  value={roleTitle}
                  onChange={(e) => {
                    setRoleEditedManually(true);
                    setRoleTitle(e.target.value);
                  }}
                  placeholder="RX_MPO / Area Manager"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Joining Date</label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Zone</label>
                <input
                  type="text"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  placeholder="RANGPUR"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">Active</label>
                <select
                  value={activeStatus}
                  onChange={(e) => setActiveStatus(e.target.value === 'No' ? 'No' : 'Yes')}
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-[#243B5E] px-4 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[42px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#00D4FF] px-5 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[42px] cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
