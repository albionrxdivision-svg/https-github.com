import React, { useMemo, useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import {
  DepotNetSummary,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  PortalTab,
  ReportScope,
  SettingsSubPage,
  TakaJomaStatus,
} from '../types/depot';
import {
  buildDepotWiseReport,
  buildScopedMemberSummaries,
  formatDisplayDate,
  formatTaka,
  todayIso,
} from '../utils/depotCalculators';
import { getDepotVisualTheme } from '../utils/depotThemes';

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

export const OverviewTab: React.FC<OverviewTabProps> = ({
  members,
  transactions,
  monthlySales,
  submissions,
  netSummary,
  selectedMonth,
  scope,
  onUpdateDepositStatus,
  onDeleteDeposit,
  onNavigate,
}) => {
  const today = useMemo(() => todayIso(), []);
  const [selectedDepotKey, setSelectedDepotKey] = useState<string>('ALL');

  const depotWiseRows = useMemo(() => {
    const scopedSummaries = buildScopedMemberSummaries(
      members,
      monthlySales,
      submissions,
      selectedMonth,
      scope
    );
    return buildDepotWiseReport(scopedSummaries).filter(
      (row) => row.totalTpPlusVat > 0
    );
  }, [members, monthlySales, submissions, selectedMonth, scope]);

  const activeDepotIndex = useMemo(() => {
    if (selectedDepotKey === 'ALL') return -1;
    return depotWiseRows.findIndex((r) => r.key === selectedDepotKey);
  }, [depotWiseRows, selectedDepotKey]);

  const activeDepotRow = activeDepotIndex >= 0 ? depotWiseRows[activeDepotIndex] : null;
  const activeDepotTheme =
    activeDepotRow && activeDepotIndex >= 0
      ? getDepotVisualTheme(activeDepotRow.key, activeDepotIndex)
      : null;

  const topSummary = useMemo(() => {
    if (activeDepotRow) {
      return {
        label: activeDepotRow.title,
        monthlySales: activeDepotRow.totalTpPlusVat,
        deposit: activeDepotRow.approvedJoma,
        dues: activeDepotRow.dues,
      };
    }
    return {
      label: 'All Depots / Zones',
      monthlySales: netSummary.totalSales,
      deposit: netSummary.totalDeposits,
      dues: netSummary.totalDues,
    };
  }, [activeDepotRow, netSummary]);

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

  return (
    <div className="w-full space-y-6">
      {/* Top Overview KPI Cards: Monthly Sales, Deposit, Dues */}
      <section aria-label="Depot summary metrics" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="h-4 w-4 text-[#00D4FF] shrink-0" />
            <h2
              className={`text-sm sm:text-base font-bold truncate ${
                activeDepotTheme ? activeDepotTheme.titleTextClass : 'text-[#F8FBFF]'
              }`}
            >
              {topSummary.label}
            </h2>
          </div>

          {depotWiseRows.length > 0 && (
            <select
              aria-label="Filter dashboard by Depot or Zone"
              value={activeDepotRow ? activeDepotRow.key : 'ALL'}
              onChange={(e) => setSelectedDepotKey(e.target.value)}
              className="rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] focus:border-[#00D4FF] focus:outline-none min-h-[36px] cursor-pointer"
            >
              <option value="ALL">All Depots / Zones ({depotWiseRows.length})</option>
              {depotWiseRows.map((row) => (
                <option key={row.key} value={row.key}>
                  {row.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <article
            className={`rounded-xl p-2.5 sm:p-4 min-w-0 transition-all ${
              activeDepotTheme ? activeDepotTheme.cardSelectedClass : 'border border-[#1E3352] bg-[#0E1B2E]'
            }`}
          >
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">
              Monthly Sales
            </p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-lg md:text-xl font-bold text-[#00D4FF] tracking-tight">
              {formatTaka(topSummary.monthlySales)}
            </p>
          </article>

          <article
            className={`rounded-xl p-2.5 sm:p-4 min-w-0 transition-all ${
              activeDepotTheme ? activeDepotTheme.cardSelectedClass : 'border border-[#1E3352] bg-[#0E1B2E]'
            }`}
          >
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">
              Deposit
            </p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-lg md:text-xl font-bold text-[#34F59B] tracking-tight">
              {formatTaka(topSummary.deposit)}
            </p>
          </article>

          <article
            className={`rounded-xl p-2.5 sm:p-4 min-w-0 transition-all ${
              activeDepotTheme ? activeDepotTheme.cardSelectedClass : 'border border-[#1E3352] bg-[#0E1B2E]'
            }`}
          >
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">
              Dues
            </p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-lg md:text-xl font-bold text-[#FB7185] tracking-tight">
              {formatTaka(topSummary.dues)}
            </p>
          </article>
        </div>
      </section>

      {/* Depot / Zone Wise: 3 Cards Each (Monthly Sales, Deposit, Dues) */}
      <section aria-label="Depot and Zone wise summary" className="space-y-3 border-t border-[#1E3352] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-[#F8FBFF]">
            Depot / Zone Wise
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#00D4FF] hover:bg-[#13243C] min-h-[36px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Full Report
          </button>
        </div>

        {depotWiseRows.length === 0 ? (
          <div className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[#9CB3D1]">
              No depot sales or member records found for this period yet.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings', 'sales_upload')}
              className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Monthly Sales
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {depotWiseRows.map((row, idx) => {
              const theme = getDepotVisualTheme(row.key, idx);
              const isSelected = activeDepotRow?.key === row.key;
              const cardSurfaceClass = isSelected
                ? theme.cardSelectedClass
                : theme.cardClass;
              return (
                <div key={row.key} className="min-w-0 space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDepotKey((prev) => (prev === row.key ? 'ALL' : row.key))
                    }
                    className="group w-full text-left flex items-center justify-between gap-2 py-0.5 cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${theme.dotClass}`} />
                      <h3
                        className={`text-xs sm:text-sm font-bold truncate ${
                          isSelected ? 'text-[#F8FBFF] underline underline-offset-4' : theme.titleTextClass
                        }`}
                      >
                        {row.title}
                      </h3>
                      <span className="text-[11px] text-[#9CB3D1] truncate shrink-0">
                        {row.memberCount} {row.memberCount === 1 ? 'member' : 'members'}
                      </span>
                    </div>
                    <span
                      className={`font-mono-num tabular-nums text-[11px] font-bold shrink-0 ${theme.accentTextClass}`}
                    >
                      {row.collectionPercent}%
                    </span>
                  </button>

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    <article className={`rounded-xl p-2 sm:p-2.5 lg:p-3 min-w-0 transition-all ${cardSurfaceClass}`}>
                      <p className="truncate text-[10px] sm:text-[11px] font-medium text-[#9CB3D1]">
                        Monthly Sales
                      </p>
                      <p className="mt-1 truncate font-mono-num tabular-nums text-xs sm:text-sm lg:text-base font-bold text-[#00D4FF] tracking-tight">
                        {formatTaka(row.totalTpPlusVat)}
                      </p>
                    </article>

                    <article className={`rounded-xl p-2 sm:p-2.5 lg:p-3 min-w-0 transition-all ${cardSurfaceClass}`}>
                      <p className="truncate text-[10px] sm:text-[11px] font-medium text-[#9CB3D1]">
                        Deposit
                      </p>
                      <p className="mt-1 truncate font-mono-num tabular-nums text-xs sm:text-sm lg:text-base font-bold text-[#34F59B] tracking-tight">
                        {formatTaka(row.approvedJoma)}
                      </p>
                    </article>

                    <article className={`rounded-xl p-2 sm:p-2.5 lg:p-3 min-w-0 transition-all ${cardSurfaceClass}`}>
                      <p className="truncate text-[10px] sm:text-[11px] font-medium text-[#9CB3D1]">
                        Dues
                      </p>
                      <p className="mt-1 truncate font-mono-num tabular-nums text-xs sm:text-sm lg:text-base font-bold text-[#FB7185] tracking-tight">
                        {formatTaka(row.dues)}
                      </p>
                    </article>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Today's Summary */}
      <section aria-label="Today's summary" className="space-y-3 border-t border-[#1E3352] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-[#F8FBFF]">
            Today&apos;s Summary
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('settings', 'member_taka_joma')}
              className="rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#34F59B] hover:bg-[#13243C] min-h-[36px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              + Deposit Form
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-1.5 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] min-h-[36px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Transaction
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <article className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-2.5 sm:p-4 min-w-0">
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Today</p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-base md:text-lg font-bold text-[#00D4FF] tracking-tight">
              {formatTaka(todayStats.todayTotalJoma)}
            </p>
          </article>
          <article className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-2.5 sm:p-4 min-w-0">
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Approved</p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-base md:text-lg font-bold text-[#34F59B] tracking-tight">
              {formatTaka(todayStats.todayApprovedJoma)}
            </p>
          </article>
          <article className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] p-2.5 sm:p-4 min-w-0">
            <p className="truncate text-[11px] sm:text-xs font-medium text-[#9CB3D1]">Pending</p>
            <p className="mt-1 truncate font-mono-num tabular-nums text-sm sm:text-base md:text-lg font-bold text-amber-300 tracking-tight">
              {formatTaka(todayStats.pendingTotal)}
            </p>
          </article>
        </div>

        {todayStats.pendingList.length > 0 && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-3 sm:px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-300">
                Pending Member Taka Joma ({todayStats.pendingList.length} slips)
              </p>
              <p className="font-mono-num tabular-nums text-sm font-bold text-amber-200">
                {formatTaka(todayStats.pendingTotal)}
              </p>
            </div>
            <div className="mt-2 divide-y divide-amber-400/20">
              {todayStats.pendingList.map((dep) => (
                <div
                  key={dep.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-2 text-xs"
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
                      className="rounded-md bg-[#34F59B] px-3 py-1.5 font-semibold text-[#052315] hover:bg-[#5BFFA8] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateDepositStatus(dep.id, 'REJECTED')}
                      className="rounded-md border border-[#FB7185]/40 px-3 py-1.5 font-medium text-[#FB7185] hover:bg-[#FB7185]/10 whitespace-nowrap shrink-0 cursor-pointer"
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
    </div>
  );
};
