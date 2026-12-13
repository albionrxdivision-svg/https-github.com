import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Download,
  ImageDown,
  Printer,
} from 'lucide-react';
import {
  AreaManagerRoleFilter,
  AsmNameScope,
  DepotNetSummary,
  GroupedReportRow,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  PortalTab,
  ReportCategory,
  ReportScope,
  SettingsSubPage,
} from '../types/depot';
import {
  buildAllDaSummaries,
  buildAreaRoleWiseReport,
  buildAsmDepotWiseReport,
  buildAsmNameWiseReport,
  buildMpoWiseReport,
  buildRegionWiseReport,
  buildScopedMemberSummaries,
  calculateMemberTotals,
  formatDisplayMonth,
  formatTaka,
} from '../utils/depotCalculators';
import { downloadDepotReportPng } from '../utils/reportImageExporter';
import { buildSalesCsv } from '../utils/salesSheetParser';
import { REPORT_CATEGORIES } from './ReportsPopupModal';

interface ReportsTabProps {
  members: Member[];
  transactions: HisabTransaction[];
  monthlySales: MonthlySalesRecord[];
  submissions: MemberTakaJoma[];
  netSummary: DepotNetSummary;
  selectedMonth: string;
  scope: ReportScope;
  selectedCategory: ReportCategory;
  onOpenReportsPopup: () => void;
  onNavigate: (tab: PortalTab, settingsPage?: SettingsSubPage) => void;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  members,
  transactions,
  monthlySales,
  submissions,
  netSummary,
  selectedMonth,
  scope,
  selectedCategory,
  onOpenReportsPopup,
  onNavigate,
}) => {
  const [asmNameScope, setAsmNameScope] = useState<AsmNameScope>('depot_team');
  const [areaRoleFilter, setAreaRoleFilter] = useState<AreaManagerRoleFilter>('ALL');
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
  const activeCategoryMeta =
    REPORT_CATEGORIES.find((c) => c.id === selectedCategory) || REPORT_CATEGORIES[0];

  const toggleGroup = (key: string) => {
    setExpandedGroupKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Monthly Ledger Analytics (matching mobile ReportsScreen Monthly category)
  const monthlyAnalytics = useMemo(() => {
    const items =
      scope === 'selected_month' && selectedMonth
        ? transactions.filter((t) => (t.date || '').startsWith(selectedMonth))
        : transactions;
    const income = items
      .filter((t) => (t.type || 'income') === 'income')
      .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);
    const expense = items
      .filter((t) => t.type === 'expense')
      .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);
    const net = income - expense;
    const totalVolume = income + expense;
    const incomeRatio = totalVolume > 0 ? Math.round((income / totalVolume) * 100) : 0;

    const expenseByCat = new Map<string, number>();
    for (const t of items) {
      if (t.type !== 'expense') continue;
      const cat = t.category || 'Other';
      expenseByCat.set(cat, (expenseByCat.get(cat) || 0) + Math.max(0, Number(t.amount) || 0));
    }
    const topExpenseCategories = [...expenseByCat.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const scopedSales =
      scope === 'selected_month' && selectedMonth
        ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
        : monthlySales;
    const tpSales = scopedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpSales) || 0), 0);
    const tpPlusVat = scopedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0);

    return {
      income,
      expense,
      net,
      incomeRatio,
      topExpenseCategories,
      tpSales,
      tpPlusVat,
      scopedSales,
    };
  }, [transactions, monthlySales, selectedMonth, scope]);

  const allScopedItems = useMemo(
    () => buildScopedMemberSummaries(members, monthlySales, submissions, selectedMonth, scope),
    [members, monthlySales, submissions, selectedMonth, scope]
  );

  const mpoReport = useMemo(() => buildMpoWiseReport(allScopedItems), [allScopedItems]);
  const mpoTotals = useMemo(() => calculateMemberTotals(mpoReport.items), [mpoReport.items]);

  const asmDepotRows = useMemo(() => buildAsmDepotWiseReport(allScopedItems), [allScopedItems]);

  const asmNameReport = useMemo(
    () => buildAsmNameWiseReport(allScopedItems, asmNameScope),
    [allScopedItems, asmNameScope]
  );

  const areaRoleReport = useMemo(
    () => buildAreaRoleWiseReport(allScopedItems, areaRoleFilter),
    [allScopedItems, areaRoleFilter]
  );

  const regionRows = useMemo(() => buildRegionWiseReport(allScopedItems), [allScopedItems]);

  const daSummaries = useMemo(
    () => buildAllDaSummaries(members, monthlySales, selectedMonth, scope),
    [members, monthlySales, selectedMonth, scope]
  );

  const handleExportSalesCsv = () => {
    const csv = buildSalesCsv(monthlyAnalytics.scopedSales);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rangpur-sales-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const renderGroupedRows = (rows: GroupedReportRow[], emptyLabel: string) => {
    if (rows.length === 0) {
      return <p className="py-8 text-center text-sm text-[#9CB3D1]">{emptyLabel}</p>;
    }
    return (
      <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
              <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Group / Area</th>
              <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Leader · Team</th>
              <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">%</th>
              <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Sales</th>
              <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Joma</th>
              <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Dues</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((grp) => {
              const isOpen = Boolean(expandedGroupKeys[grp.key]);
              return (
                <React.Fragment key={grp.key}>
                  <tr
                    onClick={() => toggleGroup(grp.key)}
                    className="hover:bg-[#13243C]/65 transition-colors cursor-pointer"
                  >
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 font-semibold text-[#F8FBFF] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-[#00D4FF] shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[#738BA8] shrink-0" />
                        )}
                        <span>{grp.title}</span>
                      </span>
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                      {grp.leaderLabel} · {grp.memberCount} {grp.memberCount === 1 ? 'member' : 'members'}
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold text-[#00D4FF] whitespace-nowrap">
                      {grp.collectionPercent}%
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                      {formatTaka(grp.totalTpPlusVat)}
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                      {formatTaka(grp.approvedJoma)}
                    </td>
                    <td
                      className={`border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                        grp.advance > 0
                          ? 'text-[#34F59B]'
                          : grp.dues > 0
                            ? 'text-[#FB7185]'
                            : 'text-[#9CB3D1]'
                      }`}
                    >
                      {grp.advance > 0 ? `Adv: ${formatTaka(grp.advance)}` : formatTaka(grp.dues)}
                    </td>
                  </tr>
                  {isOpen && grp.members.length > 0 && (
                    <tr>
                      <td colSpan={6} className="border-b border-[#1E3352] bg-[#070E1A]/80 p-3">
                        <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="bg-[#091322] text-[#9CB3D1] font-semibold">
                                <th className="border-b border-r border-[#1E3352] px-3 py-2">Member</th>
                                <th className="border-b border-r border-[#1E3352] px-3 py-2">Role · Code</th>
                                <th className="border-b border-r border-[#1E3352] px-3 py-2 text-right">Sales (TP+VAT)</th>
                                <th className="border-b border-r border-[#1E3352] px-3 py-2 text-right">Joma</th>
                                <th className="border-b border-[#1E3352] px-3 py-2 text-right">Dues</th>
                              </tr>
                            </thead>
                            <tbody>
                              {grp.members.map((m) => (
                                <tr key={m.memberId} className="hover:bg-[#13243C]/50">
                                  <td className="border-b border-r border-[#172842] px-3 py-2 font-medium text-[#F8FBFF] whitespace-nowrap">
                                    {m.name}
                                  </td>
                                  <td className="border-b border-r border-[#172842] px-3 py-2 text-[#9CB3D1] whitespace-nowrap">
                                    {m.designation || 'MPO'}{m.code ? ` · ${m.code}` : ''}
                                  </td>
                                  <td className="border-b border-r border-[#172842] px-3 py-2 text-right font-mono-num text-[#D4E2F4] whitespace-nowrap">
                                    {formatTaka(m.totalSales)}
                                  </td>
                                  <td className="border-b border-r border-[#172842] px-3 py-2 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                                    {formatTaka(m.approvedJoma)}
                                  </td>
                                  <td
                                    className={`border-b border-[#172842] px-3 py-2 text-right font-mono-num font-semibold whitespace-nowrap ${
                                      m.advance > 0
                                        ? 'text-[#34F59B]'
                                        : m.dues > 0
                                          ? 'text-[#FB7185]'
                                          : 'text-[#9CB3D1]'
                                    }`}
                                  >
                                    {m.advance > 0 ? `Adv: ${formatTaka(m.advance)}` : formatTaka(m.dues)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="w-full">
      <div className="w-full rounded-xl border border-[#1E3352] bg-[#0E1B2E] overflow-hidden divide-y divide-[#1E3352]">
        {/* Compact Reports Header with Pop-up Switcher & Action Exports */}
        <section className="no-print px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] shrink-0">
                <activeCategoryMeta.Icon className="h-4 w-4 text-[#00D4FF]" />
              </div>
              <h2 className="truncate text-sm sm:text-base font-bold text-[#F8FBFF]">
                {activeCategoryMeta.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedCategory === 'sales_sheet' && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings', 'sales_upload')}
                  className="rounded-lg bg-[#00D4FF] px-3 py-1.5 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] min-h-[34px] cursor-pointer"
                >
                  + Add / Import Excel Sales
                </button>
              )}
              <button
                type="button"
                onClick={onOpenReportsPopup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#00D4FF] hover:border-[#00D4FF]/60 hover:bg-[#13243C] min-h-[34px] cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Reports Menu</span>
              </button>
              <button
                type="button"
                onClick={() => downloadDepotReportPng(selectedMonth, netSummary, allScopedItems)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-2.5 py-1.5 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[34px] cursor-pointer"
              >
                <ImageDown className="h-3.5 w-3.5 text-[#00D4FF]" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-2.5 py-1.5 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[34px] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[#34F59B]" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#091322] px-2.5 py-1.5 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[34px] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#9CB3D1]" />
                <span>Print PDF</span>
              </button>
            </div>
          </div>
        </section>

        <section className="print-surface">
          {/* 1. Monthly Report */}
          {selectedCategory === 'monthly' && (
            <div className="divide-y divide-[#1E3352]">
              <div className="grid grid-cols-3 divide-x divide-[#1E3352] bg-[#091322]">
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Transaction Income</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-xl font-bold text-[#34F59B]">
                    {formatTaka(monthlyAnalytics.income)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Transaction Expense</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-xl font-bold text-[#FB7185]">
                    {formatTaka(monthlyAnalytics.expense)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Net Balance</p>
                  <p
                    className={`mt-1 truncate font-mono-num text-sm sm:text-xl font-bold ${
                      monthlyAnalytics.net >= 0 ? 'text-[#00D4FF]' : 'text-[#FB7185]'
                    }`}
                  >
                    {formatTaka(monthlyAnalytics.net)}
                  </p>
                </div>
              </div>

              {/* Income vs Expense Ratio Bar */}
              <div className="bg-[#091322] px-4 py-3.5 sm:px-5">
                <div className="flex items-center justify-between text-xs text-[#9CB3D1] mb-2">
                  <span>Income vs Expense Ratio</span>
                  <span className="font-mono-num text-[#F8FBFF]">
                    {monthlyAnalytics.incomeRatio}% Income · {100 - monthlyAnalytics.incomeRatio}% Expense
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FB7185]/35">
                  <div
                    className="h-full bg-[#34F59B] transition-all"
                    style={{ width: `${monthlyAnalytics.incomeRatio}%` }}
                  />
                </div>
              </div>

              {/* Monthly Sales & Taka Joma Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#1E3352] bg-[#091322]">
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">TP Sales (Info)</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#F8FBFF]">
                    {formatTaka(monthlyAnalytics.tpSales)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">TP + VAT Sales</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#00D4FF]">
                    {formatTaka(monthlyAnalytics.tpPlusVat)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Approved Joma</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#34F59B]">
                    {formatTaka(netSummary.totalDeposits)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Pending Joma</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-amber-300">
                    {formatTaka(netSummary.pendingDeposits)}
                  </p>
                </div>
              </div>

              {/* Top Expense Categories */}
              {monthlyAnalytics.topExpenseCategories.length > 0 && (
                <div className="p-4 sm:p-5">
                  <h3 className="text-sm font-semibold text-[#F8FBFF] mb-2.5">Top Expense Categories</h3>
                  <div className="divide-y divide-[#172842] border border-[#1E3352] bg-[#091322] px-4 rounded-lg">
                    {monthlyAnalytics.topExpenseCategories.map(([cat, amt]) => (
                      <div key={cat} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="text-[#D4E2F4]">{cat}</span>
                        <span className="font-mono-num font-semibold text-[#FB7185]">{formatTaka(amt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. MPO Wise Report */}
          {selectedCategory === 'mpo_wise' && (
            <div className="p-4 sm:p-5">
              {mpoReport.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#9CB3D1]">No MPO records found.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Member</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Role · Area</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">TP (Info)</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">TP+VAT</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Approved Joma</th>
                        <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Dues / Advance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mpoReport.items.map((row) => (
                        <tr key={row.memberId} className="hover:bg-[#13243C]/60">
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap">
                            {row.name} {row.code ? `(${row.code})` : ''}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                            {row.designation || 'MPO'} · {row.area || row.depot || '-'}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1] whitespace-nowrap">
                            {formatTaka(row.uploadedTpSales)}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                            {formatTaka(row.totalSales)}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                            {formatTaka(row.approvedJoma)}
                          </td>
                          <td
                            className={`border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                              row.advance > 0
                                ? 'text-[#34F59B]'
                                : row.dues > 0
                                  ? 'text-[#FB7185]'
                                  : 'text-[#9CB3D1]'
                            }`}
                          >
                            {row.advance > 0 ? `Adv ${formatTaka(row.advance)}` : formatTaka(row.dues)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#091322] font-bold text-xs sm:text-sm">
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-[#F8FBFF]">Total ({mpoTotals.memberCount})</td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-xs text-[#00D4FF]">{mpoTotals.collectionPercent}% Collected</td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1]">
                          {formatTaka(mpoTotals.totalTpSales)}
                        </td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#00D4FF]">
                          {formatTaka(mpoTotals.totalTpPlusVat)}
                        </td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#34F59B]">
                          {formatTaka(mpoTotals.approvedJoma)}
                        </td>
                        <td className="border-t-2 border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#FB7185]">
                          {formatTaka(mpoTotals.dues)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. ASM Depot Wise Report */}
          {selectedCategory === 'asm_depot_wise' && (
            <div className="p-4 sm:p-5">
              {renderGroupedRows(asmDepotRows, 'No depot records found.')}
            </div>
          )}

          {/* 4. ASM Name Wise Report */}
          {selectedCategory === 'asm_name_wise' && (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352]">
                  {(
                    [
                      { id: 'depot_team', label: 'Including Depot Team' },
                      { id: 'asm_direct', label: 'ASM Direct Only' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAsmNameScope(opt.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        asmNameScope === opt.id ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {asmNameReport.fallbackNotice && (
                  <p className="text-xs text-amber-300">{asmNameReport.fallbackNotice}</p>
                )}
              </div>
              {renderGroupedRows(asmNameReport.rows, 'No ASM records found.')}
            </div>
          )}

          {/* 5. RSM / RSC / AM Area Report */}
          {selectedCategory === 'am_wise' && (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="no-print flex flex-wrap items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352] w-fit">
                {(
                  [
                    { id: 'ALL', label: 'All (RSM/RSC/AM)' },
                    { id: 'RSM', label: 'RSM' },
                    { id: 'RSC', label: 'RSC' },
                    { id: 'AM', label: 'AM' },
                  ] as const
                ).map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setAreaRoleFilter(role.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      areaRoleFilter === role.id ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1]'
                    }`}
                  >
                    {role.label}
                  </button>
                ))}
              </div>
              {areaRoleReport.fallbackShowingAllAreas && (
                <p className="text-xs text-amber-300">
                  No members with {areaRoleFilter} designation yet — showing all areas.
                </p>
              )}
              {renderGroupedRows(areaRoleReport.rows, 'No area records found.')}
            </div>
          )}

          {/* 6. Region Wise Report */}
          {selectedCategory === 'region_wise' && (
            <div className="p-4 sm:p-5">
              {renderGroupedRows(regionRows, 'No region / depot records found.')}
            </div>
          )}

          {/* 7. DA (2%) Commission */}
          {selectedCategory === 'da_commission' && (
            <div className="p-4 sm:p-5">
              {daSummaries.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#9CB3D1]">
                  No DA / Distribution members found. Add a DA member under Settings → Distribution Member.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">DA Member</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Area</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">MPOs</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Total TP+VAT</th>
                        <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">2% Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daSummaries.map((da) => (
                        <tr key={da.daMember.id} className="hover:bg-[#13243C]/60">
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-semibold text-[#F8FBFF] whitespace-nowrap">
                            {da.daMember.name} ({da.daMember.code || 'DA'})
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                            {da.area || 'Unassigned'}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1] whitespace-nowrap">
                            {da.mpoRows.length}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                            {formatTaka(da.totalMpoTpPlusVatSales)}
                          </td>
                          <td className="border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-bold text-[#00D4FF] whitespace-nowrap">
                            {formatTaka(da.totalTwoPercentCommission)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 8. Monthly Sales Sheet */}
          {selectedCategory === 'sales_sheet' && (
            <div className="p-4 sm:p-5">
              {monthlyAnalytics.scopedSales.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#9CB3D1]">
                  No monthly sales records found for {scope === 'selected_month' ? formatDisplayMonth(selectedMonth) : 'All Time'}.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Month</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Code</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Name</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">TP Sales</th>
                        <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">TP + VAT Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyAnalytics.scopedSales.map((s) => (
                        <tr key={s.id} className="hover:bg-[#13243C]/60">
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">{s.yearMonth}</td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">{s.code || '-'}</td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap">{s.name || '-'}</td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#D4E2F4] whitespace-nowrap">
                            {formatTaka(s.tpSales)}
                          </td>
                          <td className="border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold text-[#00D4FF] whitespace-nowrap">
                            {formatTaka(s.tpPlusVat)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
