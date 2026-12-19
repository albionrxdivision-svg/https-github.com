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
  buildDepotWiseReport,
  buildMpoWiseReport,
  buildRegionWiseReport,
  buildScopedMemberSummaries,
  calculateMemberTotals,
  calculateSalesSheetMpoTotals,
  formatDisplayMonth,
  formatTaka,
  getRoleRowStyle,
  isDaDesignation,
  isDepotLeaderDesignation,
  normalizeDepotGroupKey,
  sortTeamByHierarchy,
} from '../utils/depotCalculators';
import {
  downloadDepotReportPng,
  downloadGroupedSummaryPng,
  downloadSalesSheetPng,
  downloadSingleGroupPng,
} from '../utils/reportImageExporter';
import { buildSalesCsv } from '../utils/salesSheetParser';
import { getDepotVisualTheme } from '../utils/depotThemes';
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
  const [roleOverride, setRoleOverride] = useState<{
    category: ReportCategory;
    role: AreaManagerRoleFilter;
  } | null>(null);
  const [mpoViewMode, setMpoViewMode] = useState<'all_team' | 'mpo_only'>('all_team');
  const [salesDepotFilter, setSalesDepotFilter] = useState<string>('AUTO');
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
  const activeCategoryMeta =
    REPORT_CATEGORIES.find((c) => c.id === selectedCategory) || REPORT_CATEGORIES[0];

  const defaultAreaRoleFilter: AreaManagerRoleFilter =
    selectedCategory === 'rsm_wise'
      ? 'RSM'
      : selectedCategory === 'rsc_wise'
        ? 'RSC'
        : selectedCategory === 'am_wise'
          ? 'AM'
          : 'ALL';
  const areaRoleFilter: AreaManagerRoleFilter =
    roleOverride?.category === selectedCategory ? roleOverride.role : defaultAreaRoleFilter;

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

    const rawScopedSales =
      scope === 'selected_month' && selectedMonth
        ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
        : monthlySales;
    const enrichedAllSalesBase = sortTeamByHierarchy(
      rawScopedSales.map((s) => {
        const matched = members.find(
          (m) =>
            (m.code && s.code && m.code.trim().toLowerCase() === s.code.trim().toLowerCase()) ||
            (m.name && s.name && m.name.trim().toLowerCase() === s.name.trim().toLowerCase())
        );
        return {
          ...s,
          designation: s.designation || matched?.designation || '',
          area: s.area || matched?.area || '',
          zone: s.zone || matched?.zone || matched?.depot || '',
        };
      }),
      (s) => ({
        designation: s.designation || '',
        area: s.area || '',
        depot: s.zone || '',
        name: s.name || '',
        code: s.code || '',
      })
    );

    const salesByDepot = new Map<string, typeof enrichedAllSalesBase>();
    for (const row of enrichedAllSalesBase) {
      const dk = normalizeDepotGroupKey(row.zone);
      if (!dk) continue;
      if (!salesByDepot.has(dk)) salesByDepot.set(dk, []);
      salesByDepot.get(dk)!.push(row);
    }

    const allScopedSales = enrichedAllSalesBase.map((row) => {
      if (
        isDepotLeaderDesignation(row.designation) &&
        (Number(row.tpPlusVat) || 0) === 0 &&
        (Number(row.tpSales) || 0) === 0
      ) {
        const dk = normalizeDepotGroupKey(row.zone);
        const depotRows = dk ? salesByDepot.get(dk) || [] : [];
        const depotTotals = calculateSalesSheetMpoTotals(depotRows);
        if (depotTotals.saleValue > 0 || depotTotals.salesTp > 0) {
          return {
            ...row,
            tpPlusVat: depotTotals.saleValue,
            tpSales: depotTotals.salesTp,
          };
        }
      }
      return row;
    });

    const depotMap = new Map<string, { key: string; label: string; count: number }>();
    for (const s of allScopedSales) {
      const key = normalizeDepotGroupKey(s.zone);
      if (!key) continue;
      const cleanLabel =
        (s.zone || '')
          .trim()
          .replace(/(?:\s+(?:head\s*office|depot|zone|head|office))+$/i, '')
          .trim() || key.toUpperCase();
      const existing = depotMap.get(key);
      if (existing) existing.count += 1;
      else depotMap.set(key, { key, label: cleanLabel, count: 1 });
    }
    const availableSalesDepots = [...depotMap.values()].sort((a, b) =>
      a.label.localeCompare(b.label)
    );

    const effectiveSalesDepot =
      salesDepotFilter === 'ALL'
        ? 'ALL'
        : salesDepotFilter === 'AUTO'
          ? availableSalesDepots.some((d) => d.key === 'rangpur')
            ? 'rangpur'
            : 'ALL'
          : availableSalesDepots.some((d) => d.key === salesDepotFilter)
            ? salesDepotFilter
            : 'ALL';

    const scopedSales =
      effectiveSalesDepot === 'ALL'
        ? allScopedSales
        : allScopedSales.filter((s) => normalizeDepotGroupKey(s.zone) === effectiveSalesDepot);

    const salesMpoTotals = calculateSalesSheetMpoTotals(scopedSales);

    return {
      income,
      expense,
      net,
      incomeRatio,
      topExpenseCategories,
      tpSales: salesMpoTotals.salesTp,
      tpPlusVat: salesMpoTotals.saleValue,
      mpoCount: salesMpoTotals.mpoCount,
      filteredToMpo: salesMpoTotals.filteredToMpo,
      allScopedSalesCount: allScopedSales.length,
      availableSalesDepots,
      effectiveSalesDepot,
      scopedSales,
    };
  }, [transactions, monthlySales, members, selectedMonth, scope, salesDepotFilter]);

  const allScopedItems = useMemo(
    () => buildScopedMemberSummaries(members, monthlySales, submissions, selectedMonth, scope),
    [members, monthlySales, submissions, selectedMonth, scope]
  );

  const mpoReport = useMemo(
    () => buildMpoWiseReport(allScopedItems, mpoViewMode === 'mpo_only'),
    [allScopedItems, mpoViewMode]
  );
  const mpoTotals = useMemo(() => calculateMemberTotals(allScopedItems, true), [allScopedItems]);
  const mpoWiseTotals = useMemo(
    () => calculateMemberTotals(mpoReport.items, true),
    [mpoReport.items]
  );

  const depotWiseRows = useMemo(() => buildDepotWiseReport(allScopedItems), [allScopedItems]);

  const depotIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    depotWiseRows.forEach((row, idx) => {
      const k = row.key.trim().toLowerCase();
      const t = row.title.trim().toLowerCase();
      if (k) map.set(k, idx);
      if (t) map.set(t, idx);
    });
    return map;
  }, [depotWiseRows]);

  const asmDepotRows = useMemo(() => buildAsmDepotWiseReport(allScopedItems), [allScopedItems]);

  const asmNameReport = useMemo(
    () => buildAsmNameWiseReport(allScopedItems, asmNameScope),
    [allScopedItems, asmNameScope]
  );

  const areaRoleReport = useMemo(() => {
    const res = buildAreaRoleWiseReport(allScopedItems, areaRoleFilter);
    if (selectedCategory !== 'rsc_wise') return res;
    return {
      ...res,
      rows: res.rows.filter((row) => row.totalTpPlusVat > 0),
    };
  }, [allScopedItems, areaRoleFilter, selectedCategory]);

  const regionRows = useMemo(() => buildRegionWiseReport(allScopedItems), [allScopedItems]);

  const daSummaries = useMemo(
    () => buildAllDaSummaries(members, monthlySales, selectedMonth, scope, true),
    [members, monthlySales, selectedMonth, scope]
  );

  const handleExportSalesCsv = () => {
    const csv = buildSalesCsv(monthlyAnalytics.scopedSales, members);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rangpur-sales-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleDownloadActivePng = () => {
    switch (selectedCategory) {
      case 'depot_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'Depot Wise Report',
          rows: depotWiseRows,
          allScopedItems,
        });
        break;
      case 'asm_depot_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'ASM Depot Wise Report',
          rows: asmDepotRows,
          allScopedItems,
        });
        break;
      case 'asm_name_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'ASM Name Wise Report',
          rows: asmNameReport.rows,
          allScopedItems,
          mpoOnlyFooter: asmNameScope === 'depot_team',
        });
        break;
      case 'rsm_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'RSM Area Report',
          rows: areaRoleReport.rows,
          allScopedItems,
        });
        break;
      case 'rsc_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'RSC Area Report',
          rows: areaRoleReport.rows,
          allScopedItems,
        });
        break;
      case 'am_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'AM Area Report',
          rows: areaRoleReport.rows,
          allScopedItems,
        });
        break;
      case 'region_wise':
        downloadGroupedSummaryPng({
          selectedMonth,
          reportTitle: 'Region Wise Report',
          rows: regionRows,
          allScopedItems,
        });
        break;
      case 'sales_sheet':
        downloadSalesSheetPng({
          selectedMonth,
          records: monthlyAnalytics.scopedSales,
        });
        break;
      default:
        downloadDepotReportPng(selectedMonth, netSummary, allScopedItems);
        break;
    }
  };

  const renderRoleColorLegend = () => (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px]">
      <span className="inline-flex items-center gap-1.5 rounded border border-amber-400 bg-[#4A2F08] px-2.5 py-1 font-bold text-amber-200">
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
        AM
      </span>
      <span className="inline-flex items-center gap-1.5 rounded border border-violet-400 bg-[#331B5E] px-2.5 py-1 font-bold text-violet-200">
        <span className="h-2.5 w-2.5 rounded-full bg-violet-400" />
        ASM
      </span>
      <span className="inline-flex items-center gap-1.5 rounded border border-cyan-400 bg-[#0B4354] px-2.5 py-1 font-bold text-cyan-200">
        <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
        RSC
      </span>
      <span className="inline-flex items-center gap-1.5 rounded border border-rose-400 bg-[#54162C] px-2.5 py-1 font-bold text-rose-200">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
        RSM / Zonal
      </span>
      <span className="inline-flex items-center gap-1.5 rounded border border-[#243B5E] bg-[#091322] px-2.5 py-1 font-semibold text-[#D4E2F4]">
        <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" />
        MPO
      </span>
    </div>
  );

  const renderGroupedRows = (
    rows: GroupedReportRow[],
    emptyLabel: string,
    showMpoFooter = true,
    colorByDepot = false,
    showSalesTpCol = false
  ) => {
    if (rows.length === 0) {
      return <p className="py-8 text-center text-sm text-[#9CB3D1]">{emptyLabel}</p>;
    }
    return (
      <div className="max-h-[72dvh] overflow-auto rounded-lg border border-[#1E3352]">
        <table className="w-full border-separate border-spacing-0 text-left text-xs sm:text-sm">
          <thead>
            <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
              <th className="sticky top-0 left-0 z-30 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap shadow-[3px_0_6px_rgba(7,14,26,0.45)]">
                Group / Area
              </th>
              <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap">
                Leader · Team
              </th>
              <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">
                %
              </th>
              <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">
                {showSalesTpCol ? 'Sale Value' : 'Sales'}
              </th>
              {showSalesTpCol && (
                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">
                  Sales TP
                </th>
              )}
              <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">
                Approved Deposit
              </th>
              <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">
                Dues
              </th>
              <th className="no-print sticky top-0 right-0 z-30 bg-[#091322] border-b border-l border-[#1E3352] px-2.5 py-2.5 text-center whitespace-nowrap shadow-[-3px_0_6px_rgba(7,14,26,0.45)]">
                PNG
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((grp, idx) => {
              const isOpen = Boolean(expandedGroupKeys[grp.key]);
              const depotIdx =
                depotIndexMap.get(grp.key.trim().toLowerCase()) ??
                depotIndexMap.get(grp.title.trim().toLowerCase()) ??
                idx;
              const depotTheme = colorByDepot ? getDepotVisualTheme(grp.key, depotIdx) : null;
              const stickyCellBg = depotTheme
                ? depotTheme.stickyCellClass
                : 'bg-[#0E1B2E] group-hover:bg-[#13243C]';
              const areaMap = new Map<string, typeof grp.members>();
              for (const m of grp.members) {
                const areaLabel = m.area.trim();
                if (!areaLabel) continue;
                const k = areaLabel.toLowerCase();
                if (!areaMap.has(k)) areaMap.set(k, []);
                areaMap.get(k)!.push(m);
              }
              const areaEntries = [...areaMap.entries()].map(([, list]) => ({
                areaName: list[0].area.trim(),
                members: list,
              }));
              const showAreaChips =
                areaEntries.length > 1 ||
                (areaEntries.length === 1 &&
                  areaEntries[0].areaName.toLowerCase() !== grp.title.trim().toLowerCase());

              return (
                <React.Fragment key={grp.key}>
                  <tr
                    onClick={() => toggleGroup(grp.key)}
                    className={`group ${
                      depotTheme ? depotTheme.tableRowClass : 'bg-[#0E1B2E] hover:bg-[#13243C]'
                    } transition-colors cursor-pointer`}
                  >
                    <td
                      className={`sticky left-0 z-10 border-b border-r border-[#172842] px-3 py-2.5 font-semibold text-[#F8FBFF] whitespace-nowrap shadow-[3px_0_6px_rgba(7,14,26,0.45)] ${stickyCellBg}`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-[#00D4FF] shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[#738BA8] shrink-0" />
                        )}
                        {depotTheme ? (
                          <span className="inline-flex items-center gap-2">
                            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${depotTheme.dotClass}`} />
                            <span className={`font-bold ${depotTheme.titleTextClass}`}>
                              {grp.title}
                            </span>
                          </span>
                        ) : (
                          <span>{grp.title}</span>
                        )}
                      </span>
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                      {grp.leaderLabel} · {grp.memberCount} {grp.memberCount === 1 ? 'member' : 'members'}
                    </td>
                    <td
                      className={`border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                        depotTheme ? depotTheme.accentTextClass : 'text-[#00D4FF]'
                      }`}
                    >
                      {grp.collectionPercent}%
                    </td>
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                      {formatTaka(grp.totalTpPlusVat)}
                    </td>
                    {showSalesTpCol && (
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#00D4FF] whitespace-nowrap">
                        {formatTaka(grp.totalTpSales)}
                      </td>
                    )}
                    <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                      {formatTaka(grp.approvedJoma)}
                    </td>
                    <td
                      className={`border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                        grp.advance > 0
                          ? 'text-[#34F59B]'
                          : grp.dues > 0
                            ? 'text-[#FB7185]'
                            : 'text-[#9CB3D1]'
                      }`}
                    >
                      {grp.advance > 0 ? `Adv: ${formatTaka(grp.advance)}` : formatTaka(grp.dues)}
                    </td>
                    <td
                      className={`no-print sticky right-0 z-10 border-b border-l border-[#172842] px-2.5 py-2 text-center whitespace-nowrap shadow-[-3px_0_6px_rgba(7,14,26,0.45)] ${stickyCellBg}`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          downloadSingleGroupPng({
                            selectedMonth,
                            reportTitle: activeCategoryMeta.title,
                            groupTitle: grp.title,
                            leaderLabel: grp.leaderLabel,
                            members: grp.members,
                            mpoOnlyTotals: showMpoFooter,
                          });
                        }}
                        title={`Download ${grp.title} PNG`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#00D4FF]/40 bg-[#091322] px-2 py-1 text-[11px] font-semibold text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                      >
                        <ImageDown className="h-3.5 w-3.5" />
                        <span>PNG</span>
                      </button>
                    </td>
                  </tr>
                  {isOpen && grp.members.length > 0 && (
                    <tr>
                      <td colSpan={showSalesTpCol ? 8 : 7} className="border-b border-[#1E3352] bg-[#070E1A]/85 p-3">
                        <div className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                downloadSingleGroupPng({
                                  selectedMonth,
                                  reportTitle: activeCategoryMeta.title,
                                  groupTitle: grp.title,
                                  leaderLabel: grp.leaderLabel,
                                  members: grp.members,
                                  mpoOnlyTotals: showMpoFooter,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#00D4FF]/50 bg-[#091322] px-2.5 py-1 text-[11px] font-semibold text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                            >
                              <ImageDown className="h-3.5 w-3.5" />
                              <span>PNG: {grp.title}</span>
                            </button>
                            {showAreaChips && (
                              <>
                                <span className="text-[11px] font-medium text-[#9CB3D1] ml-1">
                                  Area PNG:
                                </span>
                                {areaEntries.map((ae) => (
                                  <button
                                    key={ae.areaName}
                                    type="button"
                                    onClick={() =>
                                      downloadSingleGroupPng({
                                        selectedMonth,
                                        reportTitle: `${activeCategoryMeta.title} (${grp.title})`,
                                        groupTitle: ae.areaName,
                                        members: ae.members,
                                        mpoOnlyTotals: true,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-[#34F59B]/40 bg-[#091322] px-2 py-1 text-[11px] font-semibold text-[#34F59B] hover:bg-[#13243C] cursor-pointer"
                                  >
                                    <ImageDown className="h-3 w-3" />
                                    <span>{ae.areaName}</span>
                                  </button>
                                ))}
                              </>
                            )}
                          </div>
                        </div>
                        <div className="max-h-[46dvh] overflow-auto rounded-lg border border-[#1E3352]">
                          <table className="w-full border-separate border-spacing-0 text-left text-xs">
                            <thead>
                              <tr className="bg-[#091322] text-[#9CB3D1] font-semibold">
                                <th className="sticky top-0 left-0 z-30 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 whitespace-nowrap shadow-[3px_0_6px_rgba(7,14,26,0.45)]">Member</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 whitespace-nowrap">Role</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 whitespace-nowrap">Area</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 whitespace-nowrap">Code</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 text-right whitespace-nowrap">Sales (TP+VAT)</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-r border-[#1E3352] px-3 py-2 text-right whitespace-nowrap">Approved Deposit</th>
                                <th className="sticky top-0 z-20 bg-[#091322] border-b border-[#1E3352] px-3 py-2 text-right whitespace-nowrap">Dues</th>
                              </tr>
                            </thead>
                            <tbody>
                              {grp.members.map((m, mIdx) => {
                                const roleStyle = getRoleRowStyle(m.designation);
                                const isLeaderTier =
                                  roleStyle.tier === 'AM' ||
                                  roleStyle.tier === 'ASM' ||
                                  roleStyle.tier === 'RSC' ||
                                  roleStyle.tier === 'RSM';
                                const stickyMemberBg =
                                  roleStyle.tier === 'AM'
                                    ? 'bg-[#4A2F08]'
                                    : roleStyle.tier === 'ASM'
                                      ? 'bg-[#331B5E]'
                                      : roleStyle.tier === 'RSC'
                                        ? 'bg-[#0B4354]'
                                        : roleStyle.tier === 'RSM'
                                          ? 'bg-[#54162C]'
                                          : mIdx % 2 === 0
                                            ? 'bg-[#091322]'
                                            : 'bg-[#0D1A2E]';
                                return (
                                  <tr key={m.memberId} className={`${roleStyle.trClass} transition-colors`}>
                                    <td
                                      className={`sticky left-0 z-10 border-b border-r border-[#172842] px-3 py-2 font-medium text-[#F8FBFF] whitespace-nowrap shadow-[3px_0_6px_rgba(7,14,26,0.45)] ${stickyMemberBg} ${roleStyle.firstCellBorderClass}`}
                                    >
                                      {m.name}
                                    </td>
                                    <td className="border-b border-r border-[#172842] px-3 py-2 text-[#9CB3D1] whitespace-nowrap">
                                      <span
                                        className={
                                          isLeaderTier
                                            ? `inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${roleStyle.badgeClass}`
                                            : ''
                                        }
                                      >
                                        {m.designation || 'MPO'}
                                      </span>
                                    </td>
                                    <td className="border-b border-r border-[#172842] px-3 py-2 text-[#D4E2F4] whitespace-nowrap">
                                      {m.area || m.depot || '-'}
                                    </td>
                                    <td className="border-b border-r border-[#172842] px-3 py-2 font-mono-num text-[#9CB3D1] whitespace-nowrap">
                                      {m.code || '-'}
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
                                );
                              })}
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
          {showMpoFooter && (
            <tfoot>
              <tr className="bg-[#091322] font-bold text-xs sm:text-sm">
                <td className="sticky bottom-0 left-0 z-30 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-[#F8FBFF] whitespace-nowrap shadow-[3px_0_6px_rgba(7,14,26,0.45)]">
                  Total MPO ({mpoTotals.memberCount})
                </td>
                <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                  MPO Sales Total Only
                </td>
                <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#00D4FF] whitespace-nowrap">
                  {mpoTotals.collectionPercent}%
                </td>
                <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#00D4FF] whitespace-nowrap">
                  {formatTaka(mpoTotals.totalTpPlusVat)}
                </td>
                {showSalesTpCol && (
                  <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                    {formatTaka(mpoTotals.totalTpSales)}
                  </td>
                )}
                <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                  {formatTaka(mpoTotals.approvedJoma)}
                </td>
                <td className="sticky bottom-0 z-20 bg-[#091322] border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#FB7185] whitespace-nowrap">
                  {formatTaka(mpoTotals.dues)}
                </td>
                <td className="no-print sticky bottom-0 right-0 z-30 bg-[#091322] border-t-2 border-l border-[#243B5E] px-2.5 py-2.5 text-center shadow-[-3px_0_6px_rgba(7,14,26,0.45)]" />
              </tr>
            </tfoot>
          )}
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
                onClick={handleDownloadActivePng}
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

              {/* Monthly Sales & Deposit Summary (Total MPO Only) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#1E3352] bg-[#091322]">
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Total MPO TP Sales</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#F8FBFF]">
                    {formatTaka(monthlyAnalytics.tpSales)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Total MPO Sales (TP+VAT)</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#00D4FF]">
                    {formatTaka(monthlyAnalytics.tpPlusVat)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Approved Deposit</p>
                  <p className="mt-1 truncate font-mono-num text-sm sm:text-base font-bold text-[#34F59B]">
                    {formatTaka(netSummary.totalDeposits)}
                  </p>
                </div>
                <div className="p-3 sm:p-4 min-w-0">
                  <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Pending Deposit</p>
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
              <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352]">
                  {(
                    [
                      { id: 'all_team', label: 'Area & Depot Hierarchy' },
                      { id: 'mpo_only', label: 'MPO Only' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMpoViewMode(opt.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        mpoViewMode === opt.id ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {renderRoleColorLegend()}
              </div>
              {mpoReport.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#9CB3D1]">No MPO records found.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#1E3352]">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap">Member</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap">Role</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap">Area</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 whitespace-nowrap">Depot</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">TP (Info)</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">TP+VAT</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">Approved Deposit</th>
                        <th className="border-b border-[#1E3352] px-3 py-2.5 text-right whitespace-nowrap">Dues / Advance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mpoReport.items.map((row) => {
                        const roleStyle = getRoleRowStyle(row.designation);
                        const isLeaderTier =
                          roleStyle.tier === 'AM' ||
                          roleStyle.tier === 'ASM' ||
                          roleStyle.tier === 'RSC' ||
                          roleStyle.tier === 'RSM';
                        return (
                          <tr key={row.memberId} className={`${roleStyle.trClass} transition-colors`}>
                            <td
                              className={`border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap ${roleStyle.firstCellBorderClass}`}
                            >
                              {row.name} {row.code ? `(${row.code})` : ''}
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                              <span
                                className={
                                  isLeaderTier
                                    ? `inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${roleStyle.badgeClass}`
                                    : ''
                                }
                              >
                                {row.designation || 'MPO'}
                              </span>
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#D4E2F4] whitespace-nowrap">
                              {row.area || '-'}
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs whitespace-nowrap">
                              {row.depot ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 font-semibold ${
                                    getDepotVisualTheme(
                                      row.depot,
                                      depotIndexMap.get(row.depot.trim().toLowerCase())
                                    ).titleTextClass
                                  }`}
                                >
                                  <span
                                    className={`h-2 w-2 rounded-full shrink-0 ${
                                      getDepotVisualTheme(
                                        row.depot,
                                        depotIndexMap.get(row.depot.trim().toLowerCase())
                                      ).dotClass
                                    }`}
                                  />
                                  {row.depot}
                                </span>
                              ) : (
                                <span className="text-[#9CB3D1]">-</span>
                              )}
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
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#091322] font-bold text-xs sm:text-sm">
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-[#F8FBFF]">
                          Total MPO ({mpoWiseTotals.memberCount})
                        </td>
                        <td
                          colSpan={3}
                          className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-xs text-[#00D4FF]"
                        >
                          {mpoWiseTotals.collectionPercent}% Collected
                        </td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1]">
                          {formatTaka(mpoWiseTotals.totalTpSales)}
                        </td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#00D4FF]">
                          {formatTaka(mpoWiseTotals.totalTpPlusVat)}
                        </td>
                        <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#34F59B]">
                          {formatTaka(mpoWiseTotals.approvedJoma)}
                        </td>
                        <td className="border-t-2 border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#FB7185]">
                          {formatTaka(mpoWiseTotals.dues)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 2b. Depot Wise Report */}
          {selectedCategory === 'depot_wise' && (
            <div className="p-4 sm:p-5 space-y-3">
              <div className="no-print flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadGroupedSummaryPng({
                      selectedMonth,
                      reportTitle: 'Depot Wise Report',
                      rows: depotWiseRows,
                      allScopedItems,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D4FF]/45 bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  <span>Depot Wise PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadGroupedSummaryPng({
                      selectedMonth,
                      reportTitle: 'Depot Wise — Area Summary',
                      rows: areaRoleReport.rows,
                      allScopedItems,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#34F59B]/45 bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#34F59B] hover:bg-[#13243C] cursor-pointer"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  <span>Area-Wise PNG</span>
                </button>
              </div>
              {renderGroupedRows(depotWiseRows, 'No depot records found.', true, true)}
            </div>
          )}

          {/* 3. ASM Depot Wise Report */}
          {selectedCategory === 'asm_depot_wise' && (
            <div className="p-4 sm:p-5 space-y-3">
              <div className="no-print flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadGroupedSummaryPng({
                      selectedMonth,
                      reportTitle: 'ASM Depot Wise Report',
                      rows: asmDepotRows,
                      allScopedItems,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#00D4FF]/45 bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#00D4FF] hover:bg-[#13243C] cursor-pointer"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  <span>Group / Depot PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadGroupedSummaryPng({
                      selectedMonth,
                      reportTitle: 'ASM Depot Wise — Area Summary',
                      rows: areaRoleReport.rows,
                      allScopedItems,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#34F59B]/45 bg-[#091322] px-3 py-1.5 text-xs font-semibold text-[#34F59B] hover:bg-[#13243C] cursor-pointer"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  <span>Area-Wise PNG</span>
                </button>
              </div>
              {renderGroupedRows(asmDepotRows, 'No depot records found.', true, true)}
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
              {renderGroupedRows(
                asmNameReport.rows,
                'No ASM records found.',
                asmNameScope === 'depot_team',
                false,
                true
              )}
            </div>
          )}

          {/* 5. RSM / RSC / AM Area Report */}
          {(selectedCategory === 'rsm_wise' ||
            selectedCategory === 'rsc_wise' ||
            selectedCategory === 'am_wise') && (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352] w-fit">
                  {(
                    [
                      { id: 'RSM', label: 'RSM' },
                      { id: 'RSC', label: 'RSC' },
                      { id: 'AM', label: 'AM' },
                      { id: 'ALL', label: 'All Areas' },
                    ] as const
                  ).map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setRoleOverride({ category: selectedCategory, role: role.id })}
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
              </div>
              {renderGroupedRows(areaRoleReport.rows, 'No area records found.')}
            </div>
          )}

          {/* 6. Region Wise Report */}
          {selectedCategory === 'region_wise' && (
            <div className="p-4 sm:p-5">
              {renderGroupedRows(regionRows, 'No region / depot records found.', true, true)}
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
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Matched Code</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Members</th>
                        <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Total TP+VAT</th>
                        <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">2% Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daSummaries.map((da) => {
                        const isDa =
                          isDaDesignation(da.daMember.designation) ||
                          isDaDesignation(da.daMember.role);
                        return (
                          <tr key={da.daMember.id} className="hover:bg-[#13243C]/60">
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 font-semibold text-[#F8FBFF] whitespace-nowrap">
                              {da.daMember.name} ({da.daMember.code || da.daMember.designation || 'DA'})
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] whitespace-nowrap">
                              {da.area || da.daMember.designation || 'Unassigned'}
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1] whitespace-nowrap">
                              {isDa ? da.mpoRows.length : '—'}
                            </td>
                            <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                              {isDa ? formatTaka(da.totalMpoTpPlusVatSales) : '—'}
                            </td>
                            <td className="border-b border-[#172842] px-3 py-2.5 text-right font-mono-num font-bold text-[#00D4FF] whitespace-nowrap">
                              {isDa ? formatTaka(da.totalTwoPercentCommission) : '—'}
                            </td>
                          </tr>
                        );
                      })}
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
                <>
                  <div className="no-print flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>{renderRoleColorLegend()}</div>
                    {monthlyAnalytics.availableSalesDepots.length > 0 && (
                      <select
                        aria-label="Filter sales sheet by Depot"
                        value={monthlyAnalytics.effectiveSalesDepot}
                        onChange={(e) => setSalesDepotFilter(e.target.value)}
                        className="mb-3 rounded-lg border border-[#243B5E] bg-[#091322] px-2.5 py-1.5 text-xs font-medium text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[34px] cursor-pointer"
                      >
                        {monthlyAnalytics.availableSalesDepots.map((d) => (
                          <option key={d.key} value={d.key}>
                            {d.label} Depot ({d.count})
                          </option>
                        ))}
                        <option value="ALL">
                          All Depots ({monthlyAnalytics.allScopedSalesCount})
                        </option>
                      </select>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-[#1E3352] bg-[#091322]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-[#0B2D3D] text-[#7FE9F6] font-bold">
                          <th className="border-b border-r border-[#1E3E52] px-2.5 py-2.5 text-center whitespace-nowrap">SN</th>
                          {scope === 'all_time' && (
                            <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Month</th>
                          )}
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Employee Name</th>
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Code</th>
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Designation</th>
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Zone</th>
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 whitespace-nowrap">Area</th>
                          <th className="border-b border-r border-[#1E3E52] px-3 py-2.5 text-right whitespace-nowrap">Sale Value</th>
                          <th className="border-b border-[#1E3E52] px-3 py-2.5 text-right whitespace-nowrap">Sales TP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyAnalytics.scopedSales.map((s, idx) => {
                          const roleStyle = getRoleRowStyle(s.designation);
                          const isLeaderTier =
                            roleStyle.tier === 'AM' ||
                            roleStyle.tier === 'ASM' ||
                            roleStyle.tier === 'RSC' ||
                            roleStyle.tier === 'RSM';
                          return (
                            <tr key={s.id} className={`${roleStyle.trClass} transition-colors`}>
                              <td
                                className={`border-b border-r border-[#172842] px-2.5 py-2 text-center font-mono-num text-[#9CB3D1] whitespace-nowrap ${roleStyle.firstCellBorderClass}`}
                              >
                                {idx + 1}
                              </td>
                              {scope === 'all_time' && (
                                <td className="border-b border-r border-[#172842] px-3 py-2 font-mono-num text-[#9CB3D1] whitespace-nowrap">
                                  {s.yearMonth}
                                </td>
                              )}
                              <td className="border-b border-r border-[#172842] px-3 py-2 font-medium text-[#F8FBFF] whitespace-nowrap">
                                {s.name || '-'}
                              </td>
                              <td className="border-b border-r border-[#172842] px-3 py-2 font-mono-num text-[#E0ECFA] whitespace-nowrap">
                                {s.code || '-'}
                              </td>
                              <td className="border-b border-r border-[#172842] px-3 py-2 whitespace-nowrap">
                                {isLeaderTier ? (
                                  <span
                                    className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${roleStyle.badgeClass}`}
                                  >
                                    {s.designation || '-'}
                                  </span>
                                ) : (
                                  <span className="text-[#D4E2F4]">{s.designation || '-'}</span>
                                )}
                              </td>
                              <td className="border-b border-r border-[#1F3556] px-3 py-2 text-[#E2E8F0] whitespace-nowrap">
                                {s.zone || '-'}
                              </td>
                              <td className="border-b border-r border-[#1F3556] px-3 py-2 text-[#CBD5E1] whitespace-nowrap">
                                {s.area || ''}
                              </td>
                              <td className="border-b border-r border-[#172842] px-3 py-2 text-right font-mono-num font-semibold text-[#00D4FF] whitespace-nowrap">
                                {(Number(s.tpPlusVat) || 0).toLocaleString('en-IN', {
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                              <td className="border-b border-[#172842] px-3 py-2 text-right font-mono-num text-[#F8FBFF] whitespace-nowrap">
                                {(Number(s.tpSales) || 0).toLocaleString('en-IN', {
                                  minimumFractionDigits: (Number(s.tpSales) || 0) % 1 === 0 ? 0 : 2,
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#0B2238] font-bold text-[#F8FBFF]">
                          <td
                            colSpan={scope === 'all_time' ? 7 : 6}
                            className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right text-xs text-[#9CB3D1]"
                          >
                            {monthlyAnalytics.filteredToMpo
                              ? `Total MPO (${monthlyAnalytics.mpoCount} MPOs)`
                              : `Total (${monthlyAnalytics.scopedSales.length} rows)`}
                          </td>
                          <td className="border-t-2 border-r border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#00D4FF] whitespace-nowrap">
                            {monthlyAnalytics.tpPlusVat.toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="border-t-2 border-[#243B5E] px-3 py-2.5 text-right font-mono-num text-[#34F59B] whitespace-nowrap">
                            {monthlyAnalytics.tpSales.toLocaleString('en-IN', {
                              minimumFractionDigits: monthlyAnalytics.tpSales % 1 === 0 ? 0 : 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
