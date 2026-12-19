import {
  ALL_BANKS,
  MOBILE_BANKING_OPTIONS,
  WEBSITE_BASE_URL,
} from '../data/bankDirectory';
import {
  AccountChannelTotal,
  AccountsBreakdownSummary,
  AccountType,
  AccountTypeSummary,
  AreaManagerRoleFilter,
  AsmNameScope,
  DaAreaCommissionSummary,
  DaMpoCommissionRow,
  DayWiseDepositSummary,
  DepotDetailDateColumn,
  DepotDetailDateLogRow,
  DepotDetailEmployeeRow,
  DepotDetailReportData,
  DepotNetSummary,
  EmployeeSheetAdjustment,
  GroupedReportRow,
  HisabTransaction,
  Member,
  MemberSalesDuesSummary,
  MemberTakaJoma,
  MonthlySalesRecord,
  ReportScope,
  ReportTotals,
} from '../types/depot';

const MPO_RE = /\b(m\.?p\.?o|sr\.?\s*mpo|senior\s*mpo|medical\s*promotion)\b/i;
const AM_RE = /\b(a\.?m|sr\.?\s*am|area\s*manager)\b/i;
const ASM_RE = /\b(a\.?s\.?m|sr\.?\s*asm|assistant\s*sales\s*manager|area\s*sales\s*manager)\b/i;
const RSC_RE = /\b(r\.?s\.?c|sr\.?\s*rsc|regional\s*sales\s*coordinator|sales\s*coordinator)\b/i;
const RM_RE = /\b(r\.?m|r\.?s\.?m|z\.?m|sr\.?\s*rsm|region\s*manager|regional\s*manager|regional\s*sales\s*manager|zonal\s*manager)\b/i;
const DA_RE = /\b(d[./]?a|sr\.?\s*da|senior\s*da|delivery\s*(?:man|assistant)|deliveryman|distribution\s*assistant)\b/i;
const DISTRIBUTION_DESIG_RE =
  /^(?:d[./]?a\.?|sr\.?\s*da|senior\s*da|dic|asst\s*[:.\-]?\s*dic|assistant\s*dic|driver|store\s*officer|packer|delivery\s*(?:man|assistant)|deliveryman|distribution\s*assistant)$/i;

export type MemberRoleTier = 'RSM' | 'RSC' | 'ASM' | 'AM' | 'MPO' | 'DA' | 'OTHER';

export interface RoleRowStyle {
  tier: MemberRoleTier;
  trClass: string;
  firstCellBorderClass: string;
  badgeClass: string;
  canvasFillHex: string;
  canvasAccentHex: string;
  canvasTextHex: string;
}

export function normalizeText(raw: string | undefined | null): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export async function copyTextToClipboard(value: string): Promise<boolean> {
  if (!value) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

const DEPOT_SUFFIX_RE = /(?:\s+(?:head\s*office|depot|zone|head|office))+$/i;

export function normalizeDepotGroupKey(rawDepot: string | undefined | null): string {
  const clean = normalizeText(rawDepot).toLowerCase();
  if (!clean) return '';
  const stripped = clean.replace(DEPOT_SUFFIX_RE, '').trim();
  return stripped || clean;
}

function pickDepotDisplayTitle(
  items: MemberSalesDuesSummary[],
  areaDepotMap: Map<string, string>,
  fallbackTitle: string
): string {
  const candidates = items
    .map(
      (i) =>
        normalizeText(i.depot) || areaDepotMap.get(normalizeText(i.area).toLowerCase()) || ''
    )
    .filter(Boolean);
  if (candidates.length === 0) return fallbackTitle;
  const withoutSuffix = candidates.find((c) => !DEPOT_SUFFIX_RE.test(c));
  if (withoutSuffix) return withoutSuffix;
  return candidates[0].replace(DEPOT_SUFFIX_RE, '').trim() || candidates[0];
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentYearMonth(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftYearMonth(ym: string, delta: number): string {
  const parts = String(ym || currentYearMonth()).split('-');
  const y = Number.parseInt(parts[0] || '', 10) || new Date().getFullYear();
  const m = Number.parseInt(parts[1] || '', 10) || new Date().getMonth() + 1;
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDisplayMonth(ym: string): string {
  if (!ym) return 'All Time';
  const [yStr, mStr] = ym.split('-');
  const y = Number.parseInt(yStr || '', 10);
  const m = Number.parseInt(mStr || '', 10);
  if (!y || !m) return ym;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function formatDisplayDate(iso: string): string {
  const clean = String(iso || '').trim();
  if (!clean) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (!match) return clean;
  const d = new Date(
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10) - 1,
    Number.parseInt(match[3], 10)
  );
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTaka(amount: number): string {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? n : 0;
  return `৳${safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getPublicWebsiteBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_PUBLIC_SITE_URL === 'string'
      ? import.meta.env.VITE_PUBLIC_SITE_URL.trim()
      : '';
  return envUrl || WEBSITE_BASE_URL;
}

export function getLiveWebsiteBaseUrl(): string {
  if (
    typeof window !== 'undefined' &&
    window.location.hostname &&
    window.location.hostname !== 'appassets.local' &&
    !(window.location.hostname === 'localhost' && !window.location.port) &&
    window.location.protocol.startsWith('http')
  ) {
    const pathname = window.location.pathname || '/';
    return `${window.location.origin}${pathname}`;
  }
  return getPublicWebsiteBaseUrl();
}

export function buildWebsiteMemberUrl(memberCode?: string): string {
  const clean = String(memberCode || '').trim();
  const base = getLiveWebsiteBaseUrl();
  if (!clean) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}member=${encodeURIComponent(clean)}`;
}

export function buildApkDownloadUrl(customBaseUrl?: string): string {
  const rawBase = (customBaseUrl || '').trim() || getLiveWebsiteBaseUrl();
  try {
    const cleanBase = rawBase.replace(/index\.html$/i, '');
    const normalized = cleanBase.endsWith('/') ? cleanBase : `${cleanBase}/`;
    return new URL('download/RangpurDepot.apk', normalized).toString();
  } catch {
    return `${rawBase.replace(/\/+$/, '')}/download/RangpurDepot.apk`;
  }
}

export function isMpoDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized) return false;
  if (
    isAmDesignation(normalized) ||
    isAsmDesignation(normalized) ||
    isRscDesignation(normalized) ||
    isRsmDesignation(normalized) ||
    isDaDesignation(normalized) ||
    isDistributionDesignation(normalized)
  ) {
    return false;
  }
  const lower = normalized.toLowerCase();
  return MPO_RE.test(normalized) || lower.includes('mpo') || lower.includes('m.p.o');
}

export function isAsmDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  return (
    ASM_RE.test(normalized) ||
    lower === 'asm' ||
    lower.includes('asm') ||
    lower.includes('area sales manager') ||
    lower.includes('assistant sales manager')
  );
}

export function isRscDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  return (
    RSC_RE.test(normalized) ||
    lower === 'rsc' ||
    lower.includes('rsc') ||
    lower.includes('coordinator')
  );
}

export function isAmDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized || isAsmDesignation(normalized)) return false;
  const lower = normalized.toLowerCase();
  return AM_RE.test(normalized) || lower === 'am' || lower.includes('area manager');
}

export function isRsmDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized || isRscDesignation(normalized)) return false;
  const lower = normalized.toLowerCase();
  return (
    RM_RE.test(normalized) ||
    lower === 'rm' ||
    lower === 'rsm' ||
    lower === 'zm' ||
    lower.includes('region manager') ||
    lower.includes('regional manager') ||
    lower.includes('regional sales manager') ||
    lower.includes('zonal manager')
  );
}

export function isDepotLeaderDesignation(designation: string | undefined): boolean {
  return (
    isAsmDesignation(designation) ||
    isRscDesignation(designation) ||
    isRsmDesignation(designation)
  );
}

export function isDaDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(
    String(designation || '')
      .replaceAll('_', ' ')
      .replaceAll('-', ' ')
  );
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  return (
    DA_RE.test(normalized) ||
    lower === 'da' ||
    lower === 'd.a' ||
    lower === 'delivery man' ||
    lower === 'deliveryman' ||
    lower === 'delivery assistant'
  );
}

export function getMemberRoleTier(designation: string | undefined): MemberRoleTier {
  if (isDaDesignation(designation)) return 'DA';
  if (isRscDesignation(designation)) return 'RSC';
  if (isAsmDesignation(designation)) return 'ASM';
  if (isRsmDesignation(designation)) return 'RSM';
  if (isAmDesignation(designation)) return 'AM';
  if (isMpoDesignation(designation)) return 'MPO';
  return 'OTHER';
}

export function getRoleRowStyle(designation: string | undefined): RoleRowStyle {
  const tier = getMemberRoleTier(designation);
  switch (tier) {
    case 'AM':
      return {
        tier,
        trClass: 'bg-[#4A2F08] hover:bg-[#5E3C0B]',
        firstCellBorderClass: 'border-l-[6px] border-l-amber-400',
        badgeClass: 'bg-amber-400 text-[#1F1202] border border-amber-300 font-bold',
        canvasFillHex: '#4A2F08',
        canvasAccentHex: '#FBBF24',
        canvasTextHex: '#FDE68A',
      };
    case 'ASM':
      return {
        tier,
        trClass: 'bg-[#331B5E] hover:bg-[#412377]',
        firstCellBorderClass: 'border-l-[6px] border-l-violet-400',
        badgeClass: 'bg-violet-400 text-[#16082E] border border-violet-300 font-bold',
        canvasFillHex: '#331B5E',
        canvasAccentHex: '#A78BFA',
        canvasTextHex: '#E9D5FF',
      };
    case 'RSC':
      return {
        tier,
        trClass: 'bg-[#0B4354] hover:bg-[#0F556B]',
        firstCellBorderClass: 'border-l-[6px] border-l-cyan-400',
        badgeClass: 'bg-cyan-400 text-[#041E27] border border-cyan-300 font-bold',
        canvasFillHex: '#0B4354',
        canvasAccentHex: '#22D3EE',
        canvasTextHex: '#A5F3FC',
      };
    case 'RSM':
      return {
        tier,
        trClass: 'bg-[#54162C] hover:bg-[#6B1D38]',
        firstCellBorderClass: 'border-l-[6px] border-l-rose-400',
        badgeClass: 'bg-rose-400 text-[#290512] border border-rose-300 font-bold',
        canvasFillHex: '#54162C',
        canvasAccentHex: '#FB7185',
        canvasTextHex: '#FECDD3',
      };
    default:
      return {
        tier,
        trClass: 'odd:bg-[#091322] even:bg-[#0D1A2E] hover:bg-[#142847]',
        firstCellBorderClass: '',
        badgeClass: 'text-[#D4E2F4]',
        canvasFillHex: '#091322',
        canvasAccentHex: '',
        canvasTextHex: '#D4E2F4',
      };
  }
}

export function isDistributionDesignation(designation: string | undefined): boolean {
  const normalized = normalizeText(designation);
  if (!normalized) return false;
  return DISTRIBUTION_DESIG_RE.test(normalized);
}

export function isDistributionMember(member: Member): boolean {
  const desig = normalizeText(member.designation);
  const isSalesHierarchy =
    isMpoDesignation(desig) ||
    isAmDesignation(desig) ||
    isAsmDesignation(desig) ||
    isRscDesignation(desig) ||
    isRsmDesignation(desig);
  if (isSalesHierarchy) return false;
  if (isDistributionDesignation(desig)) return true;
  return (member.memberCategory || '').toLowerCase() === 'distribution';
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function compareTextBlanksLast(aRaw: string, bRaw: string): number {
  const a = normalizeText(aRaw);
  const b = normalizeText(bRaw);
  const blankDiff = Number(a.length === 0) - Number(b.length === 0);
  if (blankDiff !== 0) return blankDiff;
  return naturalCompare(a, b);
}

function teamSectionRank(designation: string): number {
  return isAsmDesignation(designation) ||
    isRscDesignation(designation) ||
    isRsmDesignation(designation)
    ? 1
    : 0;
}

function areaRoleRank(designation: string): number {
  if (isMpoDesignation(designation)) return 0;
  if (isAmDesignation(designation)) return 2;
  return 1;
}

function depotBottomRoleRank(designation: string): number {
  if (isAsmDesignation(designation)) return 0;
  if (isRscDesignation(designation)) return 1;
  if (isRsmDesignation(designation)) return 2;
  return 3;
}

export function compareByTeamHierarchyFields(
  a: { designation: string; area: string; depot: string; name: string; code: string },
  b: { designation: string; area: string; depot: string; name: string; code: string }
): number {
  const secA = teamSectionRank(a.designation);
  const secB = teamSectionRank(b.designation);
  if (secA !== secB) return secA - secB;

  if (secA === 0) {
    const depotDiff = compareTextBlanksLast(a.depot, b.depot);
    if (depotDiff !== 0) return depotDiff;
    const areaDiff = compareTextBlanksLast(a.area, b.area);
    if (areaDiff !== 0) return areaDiff;
    const roleDiff = areaRoleRank(a.designation) - areaRoleRank(b.designation);
    if (roleDiff !== 0) return roleDiff;
  } else {
    const depotDiff = compareTextBlanksLast(a.depot, b.depot);
    if (depotDiff !== 0) return depotDiff;
    const roleDiff = depotBottomRoleRank(a.designation) - depotBottomRoleRank(b.designation);
    if (roleDiff !== 0) return roleDiff;
  }

  const nameA = normalizeText(a.name);
  const nameB = normalizeText(b.name);
  if (nameA.toLowerCase() !== nameB.toLowerCase()) return naturalCompare(nameA, nameB);
  return naturalCompare(String(a.code || '').trim(), String(b.code || '').trim());
}

export function sortTeamByHierarchy<T>(
  items: T[],
  getFields: (item: T) => {
    designation: string;
    area: string;
    depot: string;
    name: string;
    code: string;
  }
): T[] {
  const areaDepotMap = new Map<string, string>();
  for (const item of items) {
    const f = getFields(item);
    const cleanArea = normalizeText(f.area).toLowerCase();
    const cleanDepot = normalizeText(f.depot);
    if (cleanArea && cleanDepot && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  return [...items].sort((a, b) => {
    const fa = getFields(a);
    const fb = getFields(b);
    const areaKeyA = normalizeText(fa.area).toLowerCase();
    const areaKeyB = normalizeText(fb.area).toLowerCase();
    return compareByTeamHierarchyFields(
      {
        ...fa,
        depot: normalizeText(fa.depot) || (areaKeyA ? areaDepotMap.get(areaKeyA) || '' : ''),
      },
      {
        ...fb,
        depot: normalizeText(fb.depot) || (areaKeyB ? areaDepotMap.get(areaKeyB) || '' : ''),
      }
    );
  });
}

export function compareMembersByHierarchy(a: Member, b: Member): number {
  return compareByTeamHierarchyFields(
    {
      designation: a.designation || '',
      area: a.area || '',
      depot: a.depot || a.zone || '',
      name: a.name || '',
      code: a.code || '',
    },
    {
      designation: b.designation || '',
      area: b.area || '',
      depot: b.depot || b.zone || '',
      name: b.name || '',
      code: b.code || '',
    }
  );
}

function matchesSalesRecord(
  record: MonthlySalesRecord,
  memberCode: string,
  memberName: string
): boolean {
  const cleanCode = normalizeText(memberCode).toLowerCase();
  const cleanName = normalizeText(memberName).toLowerCase();
  const recCode = normalizeText(record.code).toLowerCase();
  const recName = normalizeText(record.name).toLowerCase();
  return (Boolean(cleanCode) && recCode === cleanCode) || (Boolean(cleanName) && recName === cleanName);
}

function matchesSubmissionToMember(
  entry: MemberTakaJoma,
  member: Member,
  knownMemberIds?: Set<string>
): boolean {
  if (member.id && entry.memberId === member.id) return true;
  if (
    entry.memberId &&
    entry.memberId !== 'admin_manual' &&
    knownMemberIds?.has(entry.memberId)
  ) {
    return false;
  }
  const cleanMemberCode = normalizeText(member.code).toLowerCase();
  const cleanEntryCode = normalizeText(entry.code).toLowerCase();
  if (cleanMemberCode && cleanEntryCode === cleanMemberCode) return true;
  const cleanMemberName = normalizeText(member.name).toLowerCase();
  const cleanEntryName = normalizeText(entry.name).toLowerCase();
  return Boolean(cleanMemberName) && cleanEntryName === cleanMemberName;
}

function calcPercent(approved: number, total: number): number {
  if (total > 0) return Math.max(0, Math.min(100, Math.floor((approved / total) * 100)));
  if (approved > 0) return 100;
  return 0;
}

interface FifoMonthInput {
  yearMonth: string;
  hasManualOpening: boolean;
  manualOpening: number;
  sales: number;
  adjustments: number;
  rawCollection: number;
}

interface FifoMonthResult {
  yearMonth: string;
  openingBalance: number;
  carriedOpening: number;
  allocatedCollection: number;
  closingDues: number;
  sentToPrior: number;
  receivedFromLater: number;
}

const FIFO_YEAR_MONTH_RE = /^\d{4}-\d{2}$/;

/**
 * Chronological FIFO (Oldest-Dues-First) collection allocator.
 * For every month's collection, unpaid balances from earlier months (within the same
 * manual-opening boundary) are settled first; only any excess applies to the later month.
 * Guarantees:
 *   - openingBalance[j] === closingDues[j - 1] (when no manual opening override)
 *   - openingBalance[j] + sales[j] - adjustments[j] - allocatedCollection[j] === closingDues[j]
 *   - sum(allocatedCollection) === sum(rawCollection)
 */
function allocateFifoMonths(inputs: FifoMonthInput[]): FifoMonthResult[] {
  const n = inputs.length;
  if (n === 0) return [];

  const remainingDue = new Array<number>(n).fill(0);
  const allocated = new Array<number>(n).fill(0);
  const sentToPrior = new Array<number>(n).fill(0);
  const receivedFromLater = new Array<number>(n).fill(0);

  let advanceCredit = 0;
  let boundaryIdx = 0;

  for (let j = 0; j < n; j += 1) {
    const m = inputs[j];
    if (m.hasManualOpening) {
      boundaryIdx = j;
      advanceCredit = m.manualOpening < 0 ? -m.manualOpening : 0;
    }

    const rawNet =
      (m.hasManualOpening ? Math.max(0, m.manualOpening) : 0) +
      Math.max(0, m.sales) -
      m.adjustments;

    let ownNeed = 0;
    if (rawNet < 0) {
      advanceCredit += -rawNet;
    } else {
      ownNeed = rawNet;
    }

    const usedAdv = Math.min(ownNeed, advanceCredit);
    advanceCredit -= usedAdv;
    const effectiveNeed = ownNeed - usedAdv;

    let left = Math.max(0, m.rawCollection);

    // First settle any unpaid dues from earlier months (oldest first)
    for (let i = boundaryIdx; i < j && left > 0; i += 1) {
      if (remainingDue[i] <= 0) continue;
      const pay = Math.min(left, remainingDue[i]);
      remainingDue[i] -= pay;
      allocated[i] += pay;
      receivedFromLater[i] += pay;
      sentToPrior[j] += pay;
      left -= pay;
    }

    // Apply only the remaining excess to the current month
    allocated[j] += left;
    if (left >= effectiveNeed) {
      remainingDue[j] = 0;
      advanceCredit += left - effectiveNeed;
    } else {
      remainingDue[j] = effectiveNeed - left;
    }
  }

  const results: FifoMonthResult[] = [];
  let runningClosing = 0;
  for (let j = 0; j < n; j += 1) {
    const m = inputs[j];
    const carriedOpening = runningClosing;
    const openingBalance = m.hasManualOpening ? m.manualOpening : carriedOpening;
    const closingDues = openingBalance + Math.max(0, m.sales) - m.adjustments - allocated[j];
    runningClosing = closingDues;
    results.push({
      yearMonth: m.yearMonth,
      openingBalance,
      carriedOpening,
      allocatedCollection: allocated[j],
      closingDues,
      sentToPrior: sentToPrior[j],
      receivedFromLater: receivedFromLater[j],
    });
  }
  return results;
}

function computeFifoSummaryForMonth(
  allSales: MonthlySalesRecord[],
  allSubs: MemberTakaJoma[],
  selectedMonth: string
): FifoMonthResult {
  const monthsSet = new Set<string>([selectedMonth]);
  const salesByYm = new Map<string, number>();
  const approvedByYm = new Map<string, number>();

  for (const s of allSales) {
    const ym = String(s.yearMonth || '').trim();
    if (!FIFO_YEAR_MONTH_RE.test(ym)) continue;
    monthsSet.add(ym);
    salesByYm.set(ym, (salesByYm.get(ym) || 0) + Math.max(0, Number(s.tpPlusVat) || 0));
  }
  for (const sub of allSubs) {
    const status = (sub.approvalStatus || 'APPROVED').toUpperCase();
    if (status !== 'APPROVED') continue;
    const ym = (normalizeIsoDate(sub.date) || '').slice(0, 7);
    if (!FIFO_YEAR_MONTH_RE.test(ym)) continue;
    monthsSet.add(ym);
    approvedByYm.set(ym, (approvedByYm.get(ym) || 0) + Math.max(0, Number(sub.amount) || 0));
  }

  const sortedMonths = [...monthsSet].sort((a, b) => a.localeCompare(b));
  const fifoResults = allocateFifoMonths(
    sortedMonths.map((ym) => ({
      yearMonth: ym,
      hasManualOpening: false,
      manualOpening: 0,
      sales: salesByYm.get(ym) || 0,
      adjustments: 0,
      rawCollection: approvedByYm.get(ym) || 0,
    }))
  );
  return (
    fifoResults.find((r) => r.yearMonth === selectedMonth) || {
      yearMonth: selectedMonth,
      openingBalance: 0,
      carriedOpening: 0,
      allocatedCollection: 0,
      closingDues: 0,
      sentToPrior: 0,
      receivedFromLater: 0,
    }
  );
}

export function calculateMemberSummary(
  member: Member,
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope,
  knownMemberIds?: Set<string>
): MemberSalesDuesSummary {
  const isMonthScope = scope === 'selected_month' && FIFO_YEAR_MONTH_RE.test(selectedMonth);
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;
  const scopedSubs =
    scope === 'selected_month' && selectedMonth
      ? submissions.filter((s) => !s.date || s.date.startsWith(selectedMonth))
      : submissions;

  const matchedSales = scopedSales.filter((s) => matchesSalesRecord(s, member.code, member.name));
  const uploadedTpSales = matchedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpSales) || 0), 0);
  const uploadedTpPlusVat = matchedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0);
  const manualSales =
    scope === 'all_time' ? Math.max(0, Number(member.salesAmount) || 0) : 0;
  const totalSales = uploadedTpPlusVat + manualSales;

  const matchedSubs = scopedSubs.filter((s) =>
    matchesSubmissionToMember(s, member, knownMemberIds)
  );
  let rawApprovedJoma = 0;
  let pendingJoma = 0;
  let rejectedJoma = 0;
  let approvedCount = 0;
  let pendingCount = 0;

  for (const sub of matchedSubs) {
    const amt = Math.max(0, Number(sub.amount) || 0);
    const status = (sub.approvalStatus || 'APPROVED').toUpperCase();
    if (status === 'APPROVED') {
      rawApprovedJoma += amt;
      approvedCount += 1;
    } else if (status === 'PENDING') {
      pendingJoma += amt;
      pendingCount += 1;
    } else {
      rejectedJoma += amt;
    }
  }

  let approvedJoma = rawApprovedJoma;
  let dues = Math.max(0, totalSales - approvedJoma);
  let advance = Math.max(0, approvedJoma - totalSales);
  let priorUnpaidDues = 0;
  let settledPriorFromMonth = 0;
  let settledFromLaterMonths = 0;

  if (isMonthScope) {
    const allMatchedSales = monthlySales.filter((s) => matchesSalesRecord(s, member.code, member.name));
    const allMatchedSubs = submissions.filter((s) =>
      matchesSubmissionToMember(s, member, knownMemberIds)
    );
    const hasUndatedApproved = allMatchedSubs.some((s) => {
      const status = (s.approvalStatus || 'APPROVED').toUpperCase();
      return status === 'APPROVED' && !FIFO_YEAR_MONTH_RE.test((normalizeIsoDate(s.date) || '').slice(0, 7));
    });
    const fifo = computeFifoSummaryForMonth(allMatchedSales, allMatchedSubs, selectedMonth);
    const undatedBonus = hasUndatedApproved
      ? allMatchedSubs
          .filter((s) => {
            const status = (s.approvalStatus || 'APPROVED').toUpperCase();
            return (
              status === 'APPROVED' &&
              !FIFO_YEAR_MONTH_RE.test((normalizeIsoDate(s.date) || '').slice(0, 7))
            );
          })
          .reduce((a, s) => a + Math.max(0, Number(s.amount) || 0), 0)
      : 0;
    approvedJoma = fifo.allocatedCollection + undatedBonus;
    const netClosing = fifo.closingDues - undatedBonus;
    dues = Math.max(0, netClosing);
    advance = Math.max(0, -netClosing);
    priorUnpaidDues = Math.max(0, fifo.openingBalance);
    settledPriorFromMonth = fifo.sentToPrior;
    settledFromLaterMonths = fifo.receivedFromLater;
  }

  return {
    memberId: member.id,
    code: String(member.code || '').trim(),
    name: String(member.name || '').trim(),
    designation: String(
      member.designation ||
        matchedSales.find((s) => s.designation)?.designation ||
        member.role ||
        ''
    ).trim(),
    area: String(member.area || matchedSales.find((s) => s.area)?.area || '').trim(),
    depot: String(
      member.depot ||
        member.zone ||
        matchedSales.find((s) => s.zone)?.zone ||
        matchedSubs.find((s) => s.depot)?.depot ||
        ''
    ).trim(),
    uploadedTpSales,
    uploadedSales: uploadedTpPlusVat,
    manualSales,
    totalSales,
    approvedJoma,
    pendingJoma,
    rejectedJoma,
    approvedCount,
    pendingCount,
    dues,
    advance,
    collectionPercent: calcPercent(approvedJoma, totalSales),
    rawApprovedJoma,
    priorUnpaidDues,
    settledPriorFromMonth,
    settledFromLaterMonths,
  };
}

export function buildScopedMemberSummaries(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope
): MemberSalesDuesSummary[] {
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;
  const scopedSubs =
    scope === 'selected_month' && selectedMonth
      ? submissions.filter((s) => !s.date || s.date.startsWith(selectedMonth))
      : submissions;

  const summaries: MemberSalesDuesSummary[] = [];
  const matchedSaleIds = new Set<string>();
  const matchedSubIds = new Set<string>();
  const knownMemberIds = new Set(members.map((m) => m.id).filter(Boolean));

  for (const member of members) {
    const matchedSales = scopedSales.filter((s) => matchesSalesRecord(s, member.code, member.name));
    matchedSales.forEach((s) => matchedSaleIds.add(s.id));

    const matchedSubs = scopedSubs.filter((s) =>
      matchesSubmissionToMember(s, member, knownMemberIds)
    );
    matchedSubs.forEach((s) => matchedSubIds.add(s.id));

    if (!isDistributionMember(member)) {
      summaries.push(
        calculateMemberSummary(
          member,
          monthlySales,
          submissions,
          selectedMonth,
          scope,
          knownMemberIds
        )
      );
    } else if (matchedSubs.length > 0) {
      const distSummary = calculateMemberSummary(
        member,
        [],
        matchedSubs,
        selectedMonth,
        scope,
        knownMemberIds
      );
      summaries.push({
        ...distSummary,
        uploadedTpSales: 0,
        uploadedSales: 0,
        manualSales: 0,
        totalSales: 0,
        dues: 0,
      });
    }
  }

  const unmatchedSales = scopedSales.filter((s) => !matchedSaleIds.has(s.id));
  const unmatchedSubs = scopedSubs.filter((s) => !matchedSubIds.has(s.id));

  const extraGroups = new Map<
    string,
    { sales: MonthlySalesRecord[]; subs: MemberTakaJoma[] }
  >();
  const keyByName = new Map<string, string>();

  const makeKey = (code: string, name: string) => {
    const cc = String(code || '').trim().toUpperCase();
    const cn = normalizeText(name).toUpperCase();
    return cc ? `CODE:${cc}` : `NAME:${cn}`;
  };

  for (const sale of unmatchedSales) {
    const key = makeKey(sale.code, sale.name);
    if (!extraGroups.has(key)) extraGroups.set(key, { sales: [], subs: [] });
    extraGroups.get(key)!.sales.push(sale);
    const cn = normalizeText(sale.name).toUpperCase();
    if (cn && !keyByName.has(cn)) keyByName.set(cn, key);
  }

  for (const sub of unmatchedSubs) {
    const key = makeKey(sub.code, sub.name);
    const cn = normalizeText(sub.name).toUpperCase();
    const resolvedKey = extraGroups.has(key)
      ? key
      : (cn && keyByName.get(cn)) || (cn && extraGroups.has(`NAME:${cn}`) ? `NAME:${cn}` : key);
    if (!extraGroups.has(resolvedKey)) extraGroups.set(resolvedKey, { sales: [], subs: [] });
    extraGroups.get(resolvedKey)!.subs.push(sub);
  }

  for (const [key, pair] of extraGroups.entries()) {
    const sampleCode =
      pair.sales.find((s) => s.code)?.code || pair.subs.find((s) => s.code)?.code || '';
    const sampleName =
      pair.sales.find((s) => s.name)?.name || pair.subs.find((s) => s.name)?.name || sampleCode;
    const sampleArea =
      pair.sales.find((s) => s.area)?.area || pair.subs.find((s) => s.area)?.area || '';
    const sampleDepot =
      pair.sales.find((s) => s.zone)?.zone || pair.subs.find((s) => s.depot)?.depot || '';
    const sampleDesig =
      pair.sales.find((s) => s.designation)?.designation ||
      pair.subs.find((s) => s.designation)?.designation ||
      '';

    const uploadedTpSales = pair.sales.reduce((a, s) => a + Math.max(0, Number(s.tpSales) || 0), 0);
    const totalTpPlusVat = pair.sales.reduce((a, s) => a + Math.max(0, Number(s.tpPlusVat) || 0), 0);

    let rawApprovedJoma = 0;
    let pendingJoma = 0;
    let rejectedJoma = 0;
    let approvedCount = 0;
    let pendingCount = 0;

    for (const sub of pair.subs) {
      const amt = Math.max(0, Number(sub.amount) || 0);
      const status = (sub.approvalStatus || 'APPROVED').toUpperCase();
      if (status === 'APPROVED') {
        rawApprovedJoma += amt;
        approvedCount += 1;
      } else if (status === 'PENDING') {
        pendingJoma += amt;
        pendingCount += 1;
      } else {
        rejectedJoma += amt;
      }
    }

    let approvedJoma = rawApprovedJoma;
    let dues = Math.max(0, totalTpPlusVat - approvedJoma);
    let advance = Math.max(0, approvedJoma - totalTpPlusVat);
    let priorUnpaidDues = 0;
    let settledPriorFromMonth = 0;
    let settledFromLaterMonths = 0;

    if (scope === 'selected_month' && FIFO_YEAR_MONTH_RE.test(selectedMonth)) {
      const allGroupSales = monthlySales.filter((s) =>
        matchesSalesRecord(s, sampleCode, sampleName)
      );
      const allGroupSubs = submissions.filter((s) => {
        const sck = normalizeCodeKey(s.code);
        const gck = normalizeCodeKey(sampleCode);
        if (sck && gck) return sck === gck;
        return normalizeText(s.name).toUpperCase() === normalizeText(sampleName).toUpperCase();
      });
      const fifo = computeFifoSummaryForMonth(allGroupSales, allGroupSubs, selectedMonth);
      approvedJoma = fifo.allocatedCollection;
      dues = Math.max(0, fifo.closingDues);
      advance = Math.max(0, -fifo.closingDues);
      priorUnpaidDues = Math.max(0, fifo.openingBalance);
      settledPriorFromMonth = fifo.sentToPrior;
      settledFromLaterMonths = fifo.receivedFromLater;
    }

    summaries.push({
      memberId: `unlinked_${key}`,
      code: sampleCode.trim(),
      name: sampleName.trim() || sampleCode.trim(),
      designation: sampleDesig.trim(),
      area: sampleArea.trim(),
      depot: sampleDepot.trim(),
      uploadedTpSales,
      uploadedSales: totalTpPlusVat,
      manualSales: 0,
      totalSales: totalTpPlusVat,
      approvedJoma,
      pendingJoma,
      rejectedJoma,
      approvedCount,
      pendingCount,
      dues,
      advance,
      collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
      rawApprovedJoma,
      priorUnpaidDues,
      settledPriorFromMonth,
      settledFromLaterMonths,
    });
  }

  return sortTeamByHierarchy(applyLeaderHierarchyRollups(summaries), (s) => s);
}

function splitDepotTokens(rawDepot: string | undefined | null): string[] {
  const clean = normalizeText(rawDepot);
  if (!clean) return [];
  const tokens = clean
    .split(/[,;/|&]+/)
    .map((part) => normalizeDepotGroupKey(part))
    .filter((tok) => tok && tok !== 'all' && tok !== 'head' && tok !== 'head office');
  if (tokens.length > 0) return [...new Set(tokens)];
  const fallback = normalizeDepotGroupKey(clean);
  if (
    fallback &&
    fallback !== 'all' &&
    fallback !== 'head' &&
    fallback !== 'head office'
  ) {
    return [fallback];
  }
  return [];
}

function isWildcardDepotValue(rawDepot: string | undefined | null): boolean {
  const clean = normalizeText(rawDepot).toLowerCase();
  if (!clean) return true;
  const norm = normalizeDepotGroupKey(clean);
  return (
    norm === 'all' ||
    norm === 'head' ||
    norm === 'head office' ||
    clean === 'all depots' ||
    clean === 'all regions'
  );
}

function applyLeaderHierarchyRollups(
  summaries: MemberSalesDuesSummary[]
): MemberSalesDuesSummary[] {
  const hasGlobalMpo = summaries.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    summaries.some(
      (i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation)
    );
  const mpoTargets = selectMpoOnlyTarget(summaries, hasGlobalMpo, hasGlobalHierarchy);
  if (mpoTargets.length === 0) return summaries;

  const areaDepotMap = new Map<string, string>();
  for (const item of summaries) {
    const cleanArea = normalizeText(item.area).toLowerCase();
    const cleanDepot = normalizeText(item.depot);
    if (cleanArea && cleanDepot && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  const mpoAreaKeys = new Set<string>();
  const mpoEnriched = mpoTargets.map((m) => {
    const mAreaLower = normalizeText(m.area).toLowerCase();
    if (mAreaLower) mpoAreaKeys.add(mAreaLower);
    const resolvedDepot = m.depot || areaDepotMap.get(mAreaLower) || '';
    const mDepotKeys = splitDepotTokens(resolvedDepot);
    const mSubHint = inferSubRegionHint(m.area, resolvedDepot);
    return {
      item: m,
      areaLower: mAreaLower,
      depotKeys: mDepotKeys,
      subHint: mSubHint,
    };
  });

  const leaderDedicatedRegions = new Set<string>();
  for (const s of summaries) {
    if (!isDepotLeaderDesignation(s.designation)) continue;
    const sAreaLower = normalizeText(s.area).toLowerCase();
    const isAreaScopedRsc =
      isRscDesignation(s.designation) &&
      !isAsmDesignation(s.designation) &&
      !isRsmDesignation(s.designation) &&
      Boolean(sAreaLower) &&
      mpoAreaKeys.has(sAreaLower);
    if (isAreaScopedRsc) continue;
    splitDepotTokens(s.depot).forEach((dk) => leaderDedicatedRegions.add(dk));
    if (sAreaLower) {
      const hint = inferSubRegionHint(s.area, s.depot);
      if (hint) leaderDedicatedRegions.add(hint);
    }
  }

  return summaries.map((s) => {
    if (
      isMpoDesignation(s.designation) ||
      isDaDesignation(s.designation) ||
      isDistributionDesignation(s.designation)
    ) {
      return s;
    }
    const isLeader = isAmDesignation(s.designation) || isDepotLeaderDesignation(s.designation);
    if (!isLeader) return s;

    const sAreaLower = normalizeText(s.area).toLowerCase();
    const sDepotRaw = s.depot || areaDepotMap.get(sAreaLower) || '';
    const sDepotKeys = splitDepotTokens(sDepotRaw);
    const sWildcardDepot = isWildcardDepotValue(sDepotRaw);
    const isAreaScopedLeader =
      !isAsmDesignation(s.designation) &&
      !isRsmDesignation(s.designation) &&
      (isAmDesignation(s.designation) ||
        (isRscDesignation(s.designation) && Boolean(sAreaLower) && mpoAreaKeys.has(sAreaLower)));

    let matchedMpos: MemberSalesDuesSummary[] = [];

    if (isAreaScopedLeader) {
      if (sAreaLower) {
        const areaAndDepot = mpoEnriched.filter(
          (m) =>
            m.areaLower === sAreaLower &&
            (sWildcardDepot ||
              sDepotKeys.length === 0 ||
              m.depotKeys.some((dk) => sDepotKeys.includes(dk)) ||
              sDepotKeys.includes(m.subHint))
        );
        matchedMpos = (
          areaAndDepot.length > 0
            ? areaAndDepot
            : mpoEnriched.filter((m) => m.areaLower === sAreaLower)
        ).map((m) => m.item);
      }
    } else {
      const sAreaHint = sAreaLower ? inferSubRegionHint(s.area, sDepotRaw) : '';
      const hasSpecificSubArea =
        Boolean(sAreaLower) && !sDepotKeys.includes(sAreaLower) && sAreaLower !== 'head' && sAreaLower !== 'head office';

      if (hasSpecificSubArea) {
        const areaMatches = mpoEnriched.filter(
          (m) =>
            m.areaLower === sAreaLower ||
            m.areaLower.includes(sAreaLower) ||
            m.subHint === sAreaLower ||
            (Boolean(sAreaHint) && m.subHint === sAreaHint)
        );
        const depotScoped =
          !sWildcardDepot && sDepotKeys.length > 0
            ? areaMatches.filter(
                (m) =>
                  m.depotKeys.some((dk) => sDepotKeys.includes(dk)) ||
                  sDepotKeys.includes(m.subHint)
              )
            : areaMatches;
        matchedMpos = (depotScoped.length > 0 ? depotScoped : areaMatches).map((m) => m.item);
      } else if (sWildcardDepot || sDepotKeys.length === 0) {
        matchedMpos = mpoEnriched.map((m) => m.item);
      } else {
        const strictMatched = mpoEnriched.filter((m) => {
          if (sDepotKeys.includes(m.subHint)) return true;
          if (!m.depotKeys.some((dk) => sDepotKeys.includes(dk))) return false;
          if (
            m.subHint &&
            !m.depotKeys.includes(m.subHint) &&
            leaderDedicatedRegions.has(m.subHint) &&
            !sDepotKeys.includes(m.subHint)
          ) {
            return false;
          }
          return true;
        });
        if (strictMatched.length > 0) {
          matchedMpos = strictMatched.map((m) => m.item);
        } else {
          matchedMpos = mpoEnriched
            .filter((m) => m.depotKeys.some((dk) => sDepotKeys.includes(dk)))
            .map((m) => m.item);
        }
      }
    }

    if (matchedMpos.length === 0) return s;

    const teamTpSales = matchedMpos.reduce((acc, m) => acc + m.uploadedTpSales, 0);
    const teamTotalSales = matchedMpos.reduce((acc, m) => acc + m.totalSales, 0);
    const teamApprovedJoma = matchedMpos.reduce((acc, m) => acc + m.approvedJoma, 0) + s.approvedJoma;
    const teamPendingJoma = matchedMpos.reduce((acc, m) => acc + m.pendingJoma, 0) + s.pendingJoma;
    const teamApprovedCount = matchedMpos.reduce((acc, m) => acc + m.approvedCount, 0) + s.approvedCount;
    const teamPendingCount = matchedMpos.reduce((acc, m) => acc + m.pendingCount, 0) + s.pendingCount;

    const effectiveTpSales = teamTpSales > 0 ? teamTpSales : s.uploadedTpSales;
    const effectiveTotalSales = teamTotalSales > 0 ? teamTotalSales : s.totalSales;
    const dues = Math.max(0, effectiveTotalSales - teamApprovedJoma);
    const advance = Math.max(0, teamApprovedJoma - effectiveTotalSales);

    return {
      ...s,
      directUploadedTpSales: s.uploadedTpSales,
      directTotalSales: s.totalSales,
      directApprovedJoma: s.approvedJoma,
      directPendingJoma: s.pendingJoma,
      isHierarchyRollup: true,
      uploadedTpSales: effectiveTpSales,
      uploadedSales: effectiveTotalSales,
      totalSales: effectiveTotalSales,
      approvedJoma: teamApprovedJoma,
      pendingJoma: teamPendingJoma,
      approvedCount: teamApprovedCount,
      pendingCount: teamPendingCount,
      dues,
      advance,
      collectionPercent: calcPercent(teamApprovedJoma, effectiveTotalSales),
    };
  });
}

export function selectMpoOnlyTarget<T extends { designation?: string }>(
  items: T[],
  hasGlobalMpo?: boolean,
  hasGlobalHierarchy?: boolean
): T[] {
  const nonLeaders = items.filter(
    (i) =>
      !isAmDesignation(i.designation) &&
      !isDepotLeaderDesignation(i.designation) &&
      !isDaDesignation(i.designation) &&
      !isDistributionDesignation(i.designation)
  );
  const explicitMpos = nonLeaders.filter((i) => isMpoDesignation(i.designation));
  if (explicitMpos.length > 0) {
    return explicitMpos;
  }
  if (hasGlobalMpo) {
    return [];
  }
  const localHierarchy = items.some(
    (i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation)
  );
  if (hasGlobalHierarchy || localHierarchy) {
    return nonLeaders;
  }
  return nonLeaders;
}

export function calculateSalesSheetMpoTotals(records: MonthlySalesRecord[]): {
  totalRows: number;
  mpoCount: number;
  saleValue: number;
  salesTp: number;
  filteredToMpo: boolean;
} {
  const hasExplicitMpo = records.some((r) => isMpoDesignation(r.designation));
  const hasHierarchyRole =
    hasExplicitMpo ||
    records.some(
      (r) => isAmDesignation(r.designation) || isDepotLeaderDesignation(r.designation)
    );
  const target = selectMpoOnlyTarget(records, hasExplicitMpo, hasHierarchyRole);
  return {
    totalRows: records.length,
    mpoCount: target.length,
    saleValue: target.reduce((acc, r) => acc + Math.max(0, Number(r.tpPlusVat) || 0), 0),
    salesTp: target.reduce((acc, r) => acc + Math.max(0, Number(r.tpSales) || 0), 0),
    filteredToMpo: hasExplicitMpo || hasHierarchyRole,
  };
}

export function calculateDepotNetSummary(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope
): DepotNetSummary {
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;
  const scopedSubs =
    scope === 'selected_month' && selectedMonth
      ? submissions.filter((s) => !s.date || s.date.startsWith(selectedMonth))
      : submissions;

  let totalDeposits = 0;
  let pendingDeposits = 0;
  let approvedDepositCount = 0;
  for (const entry of scopedSubs) {
    const amt = Math.max(0, Number(entry.amount) || 0);
    const status = (entry.approvalStatus || 'APPROVED').toUpperCase();
    if (status === 'APPROVED') {
      totalDeposits += amt;
      approvedDepositCount += 1;
    } else if (status === 'PENDING') {
      pendingDeposits += amt;
    }
  }

  const summaries = buildScopedMemberSummaries(
    members,
    monthlySales,
    submissions,
    selectedMonth,
    scope
  );

  const hasExplicitMpo = summaries.some((s) => isMpoDesignation(s.designation));
  const hasHierarchyRole =
    hasExplicitMpo ||
    summaries.some(
      (s) => isAmDesignation(s.designation) || isDepotLeaderDesignation(s.designation)
    );

  const mpoSummaries = selectMpoOnlyTarget(summaries, hasExplicitMpo, hasHierarchyRole);

  const totalSales =
    hasExplicitMpo || hasHierarchyRole
      ? mpoSummaries.reduce((acc, s) => acc + Math.max(0, s.totalSales), 0)
      : scopedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0) +
        (scope === 'all_time'
          ? members.reduce((acc, m) => acc + Math.max(0, Number(m.salesAmount) || 0), 0)
          : 0);

  const totalDues = Math.max(0, totalSales - totalDeposits);

  return {
    totalDeposits,
    pendingDeposits,
    totalSales,
    totalDues,
    netBalance: totalSales,
    approvedDepositCount,
    salesRecordCount: scopedSales.length,
  };
}

function sortSummariesByHierarchy(items: MemberSalesDuesSummary[]): MemberSalesDuesSummary[] {
  return sortTeamByHierarchy(items, (s) => s);
}

function aggregateGroup(
  key: string,
  title: string,
  leaderLabel: string,
  items: MemberSalesDuesSummary[],
  options?: {
    mpoOnlyTotals?: boolean;
    hasGlobalMpo?: boolean;
    hasGlobalHierarchy?: boolean;
  }
): GroupedReportRow {
  const useMpoOnly = options?.mpoOnlyTotals !== false;
  const totalItems = useMpoOnly
    ? selectMpoOnlyTarget(items, options?.hasGlobalMpo, options?.hasGlobalHierarchy)
    : items;

  const totalTpSales = useMpoOnly
    ? totalItems.reduce((a, i) => a + i.uploadedTpSales, 0)
    : totalItems.reduce((a, i) => a + (i.directUploadedTpSales ?? i.uploadedTpSales), 0);
  const totalTpPlusVat = useMpoOnly
    ? totalItems.reduce((a, i) => a + i.totalSales, 0)
    : totalItems.reduce((a, i) => a + (i.directTotalSales ?? i.totalSales), 0);
  const approvedJoma = items.reduce(
    (a, i) =>
      a +
      (i.directApprovedJoma !== undefined
        ? i.directApprovedJoma
        : i.isHierarchyRollup
          ? 0
          : i.approvedJoma),
    0
  );
  const pendingJoma = items.reduce(
    (a, i) =>
      a +
      (i.directPendingJoma !== undefined
        ? i.directPendingJoma
        : i.isHierarchyRollup
          ? 0
          : i.pendingJoma),
    0
  );
  const dues = Math.max(0, totalTpPlusVat - approvedJoma);
  const advance = Math.max(0, approvedJoma - totalTpPlusVat);

  return {
    key,
    title,
    leaderLabel,
    memberCount: items.length,
    totalTpSales,
    totalTpPlusVat,
    approvedJoma,
    pendingJoma,
    dues,
    advance,
    collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
    members: sortSummariesByHierarchy(items),
  };
}

export function buildMpoWiseReport(
  allItems: MemberSalesDuesSummary[],
  onlyMpoDesignation = false
): { items: MemberSalesDuesSummary[]; filteredByMpoDesignation: boolean; hasExplicitMpoMembers: boolean } {
  const itemsWithSales = allItems.filter(
    (i) => (Number(i.totalSales) || 0) > 0 || (Number(i.uploadedTpSales) || 0) > 0
  );
  const hasExplicitMpo = itemsWithSales.some((i) => isMpoDesignation(i.designation));
  const filtered =
    onlyMpoDesignation && hasExplicitMpo
      ? itemsWithSales.filter((i) => isMpoDesignation(i.designation))
      : [...itemsWithSales];
  return {
    items: sortSummariesByHierarchy(filtered),
    filteredByMpoDesignation: onlyMpoDesignation && hasExplicitMpo,
    hasExplicitMpoMembers: hasExplicitMpo,
  };
}

export function calculateMemberTotals(
  items: MemberSalesDuesSummary[],
  mpoOnly = true
): ReportTotals {
  const hasExplicitMpo = items.some((i) => isMpoDesignation(i.designation));
  const hasHierarchyRole =
    hasExplicitMpo ||
    items.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));
  const targetItems = mpoOnly
    ? selectMpoOnlyTarget(items, hasExplicitMpo, hasHierarchyRole)
    : items;

  const totalTpPlusVat = targetItems.reduce((a, i) => a + i.totalSales, 0);
  const approvedJoma = targetItems.reduce((a, i) => a + i.approvedJoma, 0);
  return {
    rowCount: items.length,
    memberCount: targetItems.length,
    totalTpSales: targetItems.reduce((a, i) => a + i.uploadedTpSales, 0),
    totalTpPlusVat,
    approvedJoma,
    pendingJoma: targetItems.reduce((a, i) => a + i.pendingJoma, 0),
    dues: targetItems.reduce((a, i) => a + i.dues, 0),
    advance: targetItems.reduce((a, i) => a + i.advance, 0),
    collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
  };
}

export function buildDepotWiseReport(allItems: MemberSalesDuesSummary[]): GroupedReportRow[] {
  if (allItems.length === 0) return [];
  const hasGlobalMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    allItems.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));

  const areaDepotMap = new Map<string, string>();
  for (const item of allItems) {
    const cleanArea = normalizeText(item.area).toLowerCase();
    const cleanDepot = normalizeText(item.depot);
    if (cleanArea && cleanDepot && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  const groups = new Map<string, MemberSalesDuesSummary[]>();
  for (const item of allItems) {
    const cleanDepot =
      normalizeText(item.depot) || areaDepotMap.get(normalizeText(item.area).toLowerCase()) || '';
    const depotKey = normalizeDepotGroupKey(cleanDepot);
    const key = depotKey ? `DEPOT:${depotKey}` : 'UNASSIGNED';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  return [...groups.entries()]
    .map(([key, items]) => {
      const displayDepot = pickDepotDisplayTitle(items, areaDepotMap, 'Unassigned Depot');
      const rsms = [...new Set(items.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name))];
      const rscs = [...new Set(items.filter((i) => isRscDesignation(i.designation)).map((i) => i.name))];
      const asms = [...new Set(items.filter((i) => isAsmDesignation(i.designation)).map((i) => i.name))];
      const ams = [...new Set(items.filter((i) => isAmDesignation(i.designation)).map((i) => i.name))];
      const mpoCount = items.filter((i) => isMpoDesignation(i.designation)).length;
      const areaCount = new Set(
        items.map((i) => normalizeText(i.area).toLowerCase()).filter(Boolean)
      ).size;

      const parts: string[] = [];
      if (rsms.length) parts.push(`RSM: ${rsms.join(', ')}`);
      if (rscs.length) parts.push(`RSC: ${rscs.join(', ')}`);
      if (asms.length) parts.push(`ASM: ${asms.join(', ')}`);
      if (ams.length) parts.push(`AM: ${ams.join(', ')}`);
      if (areaCount > 0) parts.push(`${areaCount} ${areaCount === 1 ? 'Area' : 'Areas'}`);
      if (mpoCount > 0) parts.push(`${mpoCount} MPOs`);

      return aggregateGroup(
        key,
        displayDepot,
        parts.length > 0 ? parts.join(' • ') : 'Depot Consolidated Summary',
        items,
        { mpoOnlyTotals: true, hasGlobalMpo, hasGlobalHierarchy }
      );
    })
    .sort((a, b) => {
      const aUn = a.key === 'UNASSIGNED' ? 1 : 0;
      const bUn = b.key === 'UNASSIGNED' ? 1 : 0;
      if (aUn !== bUn) return aUn - bUn;
      return naturalCompare(a.title, b.title);
    });
}

export function buildAsmDepotWiseReport(allItems: MemberSalesDuesSummary[]): GroupedReportRow[] {
  if (allItems.length === 0) return [];
  const hasGlobalMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    allItems.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));

  const areaDepotMap = new Map<string, string>();
  for (const item of allItems) {
    const cleanArea = normalizeText(item.area).toLowerCase();
    const cleanDepot = normalizeText(item.depot);
    if (cleanArea && cleanDepot && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  const groups = new Map<string, MemberSalesDuesSummary[]>();
  for (const item of allItems) {
    const cleanDepot =
      normalizeText(item.depot) || areaDepotMap.get(normalizeText(item.area).toLowerCase()) || '';
    const depotKey = normalizeDepotGroupKey(cleanDepot);
    const key = depotKey ? `ASM_DEPOT:${depotKey}` : 'UNASSIGNED';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  return [...groups.entries()]
    .map(([key, items]) => {
      const displayDepot = pickDepotDisplayTitle(items, areaDepotMap, 'Unassigned Depot');
      const asms = [...new Set(items.filter((i) => isAsmDesignation(i.designation)).map((i) => i.name))];
      const rscs = [...new Set(items.filter((i) => isRscDesignation(i.designation)).map((i) => i.name))];
      const rsms = [...new Set(items.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name))];
      const mpoCount = items.filter((i) => isMpoDesignation(i.designation)).length;
      const areaCount = new Set(
        items.map((i) => normalizeText(i.area).toLowerCase()).filter(Boolean)
      ).size;

      const parts: string[] = [];
      if (asms.length) parts.push(`ASM: ${asms.join(', ')}`);
      if (rscs.length) parts.push(`RSC: ${rscs.join(', ')}`);
      if (rsms.length) parts.push(`RSM: ${rsms.join(', ')}`);
      if (areaCount > 0) parts.push(`${areaCount} ${areaCount === 1 ? 'Area' : 'Areas'}`);
      if (mpoCount > 0) parts.push(`${mpoCount} MPOs`);

      return aggregateGroup(
        key,
        displayDepot,
        parts.length > 0 ? parts.join(' • ') : 'Depot Consolidated Summary',
        items,
        { mpoOnlyTotals: true, hasGlobalMpo, hasGlobalHierarchy }
      );
    })
    .sort((a, b) => {
      const aUn = a.key === 'UNASSIGNED' ? 1 : 0;
      const bUn = b.key === 'UNASSIGNED' ? 1 : 0;
      if (aUn !== bUn) return aUn - bUn;
      return naturalCompare(a.title, b.title);
    });
}

export function buildAsmNameWiseReport(
  allItems: MemberSalesDuesSummary[],
  scopeMode: AsmNameScope = 'depot_team'
): { rows: GroupedReportRow[]; hasExplicitAsmMembers: boolean; fallbackNotice?: string } {
  if (allItems.length === 0) return { rows: [], hasExplicitAsmMembers: false };
  const asmItems = allItems.filter((i) => isAsmDesignation(i.designation));
  if (asmItems.length === 0) {
    return {
      rows: buildAsmDepotWiseReport(allItems),
      hasExplicitAsmMembers: false,
      fallbackNotice: "No member has the 'ASM' designation assigned yet — showing depot-wise totals instead.",
    };
  }

  const hasGlobalMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    allItems.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));

  const areaDepotMap = new Map<string, string>();
  for (const item of allItems) {
    const cleanArea = normalizeText(item.area).toLowerCase();
    const cleanDepot = normalizeText(item.depot);
    if (cleanArea && cleanDepot && !isWildcardDepotValue(cleanDepot) && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  const splitCodes = (raw: string | undefined): string[] =>
    String(raw || '')
      .split(/[,;/|&]+/)
      .map((c) => normalizeText(c).toLowerCase())
      .filter(Boolean);

  const splitNames = (raw: string | undefined): string[] =>
    String(raw || '')
      .split(/[,;/|&]+/)
      .map((n) => normalizeText(n).toLowerCase())
      .filter(Boolean);

  const isJointLeaderRow = (item: MemberSalesDuesSummary): boolean =>
    (isRsmDesignation(item.designation) && isAsmDesignation(item.designation)) ||
    item.name.includes(',') ||
    item.code.includes(',');

  const matchesPersonInRow = (
    person: MemberSalesDuesSummary,
    row: MemberSalesDuesSummary
  ): boolean => {
    const personCodes = splitCodes(person.code);
    const rowCodes = splitCodes(row.code);
    if (personCodes.length > 0 && rowCodes.length > 0) {
      if (personCodes.some((c) => rowCodes.includes(c))) return true;
    }
    const personName = normalizeText(person.name).toLowerCase();
    if (!personName) return false;
    const rowNames = splitNames(row.name);
    return rowNames.includes(personName) || normalizeText(row.name).toLowerCase() === personName;
  };

  const jointRowsInAll = allItems.filter((i) => isJointLeaderRow(i));
  const standaloneAsms = asmItems.filter((i) => !isJointLeaderRow(i));

  const standaloneAsmCountByDepot = new Map<string, number>();
  for (const asm of standaloneAsms) {
    for (const tok of splitDepotTokens(asm.depot)) {
      standaloneAsmCountByDepot.set(tok, (standaloneAsmCountByDepot.get(tok) || 0) + 1);
    }
  }

  const sortedAsms = [...asmItems].sort((a, b) => {
    const jointDiff = Number(isJointLeaderRow(a)) - Number(isJointLeaderRow(b));
    if (jointDiff !== 0) return jointDiff;
    return compareByTeamHierarchyFields(a, b);
  });

  const rows = sortedAsms.map((asm) => {
    const d = normalizeText(asm.depot);
    const a = normalizeText(asm.area);
    const aLower = a.toLowerCase();
    const isJoint = isJointLeaderRow(asm);

    const ownDepotTokens = splitDepotTokens(asm.depot);
    const jointDepotTokens = new Set<string>();
    if (!isJoint) {
      for (const jr of jointRowsInAll) {
        if (matchesPersonInRow(asm, jr)) {
          splitDepotTokens(jr.depot).forEach((tok) => jointDepotTokens.add(tok));
        }
      }
    }
    const coveredTokens = new Set<string>([...ownDepotTokens, ...jointDepotTokens]);

    const isDepotHeadScope =
      !aLower ||
      aLower === 'head' ||
      aLower === 'head office' ||
      aLower === 'all' ||
      aLower === 'all areas' ||
      coveredTokens.has(aLower) ||
      aLower.includes('depot') ||
      aLower.includes('division') ||
      aLower.includes('zone');

    const isSoleDepotAsm =
      !isJoint &&
      standaloneAsms.length === 1 &&
      (isWildcardDepotValue(asm.depot) ||
        coveredTokens.has('rangpur') ||
        coveredTokens.has('gaibandha') ||
        jointDepotTokens.size > 0);

    const otherStandaloneTokens = new Set<string>();
    if (!isJoint) {
      for (const other of standaloneAsms) {
        if (other.memberId === asm.memberId) continue;
        splitDepotTokens(other.depot).forEach((tok) => otherStandaloneTokens.add(tok));
      }
    }

    let matched = [asm];
    if (scopeMode === 'depot_team') {
      let team: MemberSalesDuesSummary[] = [];

      if (isSoleDepotAsm) {
        team = allItems.filter(
          (item) => !(isJointLeaderRow(item) && matchesPersonInRow(asm, item))
        );
      } else if (!isJoint && isWildcardDepotValue(asm.depot)) {
        team =
          otherStandaloneTokens.size === 0
            ? allItems
            : allItems.filter((item) => {
                const resolvedDepot =
                  item.depot || areaDepotMap.get(normalizeText(item.area).toLowerCase()) || '';
                const itemTokens = splitDepotTokens(resolvedDepot);
                if (itemTokens.length === 0) return true;
                return !itemTokens.every((t) => otherStandaloneTokens.has(t));
              });
      } else if (coveredTokens.size > 0) {
        const depotMatches = allItems.filter((item) => {
          const itemAreaLower = normalizeText(item.area).toLowerCase();
          const resolvedDepot = item.depot || areaDepotMap.get(itemAreaLower) || '';
          const itemTokens = splitDepotTokens(resolvedDepot);
          if (itemTokens.some((t) => coveredTokens.has(t))) return true;
          const itemSubHint = inferSubRegionHint(item.area, resolvedDepot);
          return Boolean(itemSubHint && coveredTokens.has(itemSubHint));
        });

        const sameDepotStandaloneCount = ownDepotTokens.reduce(
          (max, tok) => Math.max(max, standaloneAsmCountByDepot.get(tok) || 0),
          0
        );
        if (!isJoint && sameDepotStandaloneCount > 1 && !isDepotHeadScope && aLower) {
          const areaScoped = depotMatches.filter(
            (item) => normalizeText(item.area).toLowerCase() === aLower
          );
          team = areaScoped.length > 0 ? areaScoped : depotMatches;
        } else {
          team = depotMatches;
        }
      } else if (aLower && !isDepotHeadScope) {
        team = allItems.filter((item) => normalizeText(item.area).toLowerCase() === aLower);
      }

      const dedup = new Map<string, MemberSalesDuesSummary>();
      [asm, ...team].forEach((m) => dedup.set(m.memberId, m));
      matched = [...dedup.values()];
    }

    const meta: string[] = [];
    if (asm.code) meta.push(`Code: ${asm.code}`);
    if (isSoleDepotAsm) {
      const displayDepot =
        d && !isWildcardDepotValue(d)
          ? d.replace(DEPOT_SUFFIX_RE, '').trim() || d
          : 'Rangpur';
      meta.push(`Depot: ${displayDepot} Depot`);
    } else if (d) {
      meta.push(`Depot: ${d.replace(DEPOT_SUFFIX_RE, '').trim() || d}`);
    }
    if (a && !isDepotHeadScope) meta.push(`Area: ${a}`);
    if (meta.length === 0) meta.push('ASM');

    return aggregateGroup(`ASM_NAME:${asm.memberId}`, asm.name, meta.join(' • '), matched, {
      mpoOnlyTotals: scopeMode === 'depot_team',
      hasGlobalMpo,
      hasGlobalHierarchy,
    });
  });

  return { rows, hasExplicitAsmMembers: true };
}

export function buildAreaRoleWiseReport(
  allItems: MemberSalesDuesSummary[],
  roleFilter: AreaManagerRoleFilter = 'ALL'
): { rows: GroupedReportRow[]; hasExplicitRoleMembers: boolean; fallbackShowingAllAreas: boolean } {
  if (allItems.length === 0) {
    return { rows: [], hasExplicitRoleMembers: false, fallbackShowingAllAreas: false };
  }

  const hasGlobalMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    allItems.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));

  const matchesRole = (item: MemberSalesDuesSummary) => {
    switch (roleFilter) {
      case 'ALL':
        return (
          isRsmDesignation(item.designation) ||
          isRscDesignation(item.designation) ||
          isAmDesignation(item.designation)
        );
      case 'RSM':
        return isRsmDesignation(item.designation);
      case 'RSC':
        return isRscDesignation(item.designation);
      case 'AM':
        return isAmDesignation(item.designation);
    }
  };

  const matchingMembers = allItems.filter(matchesRole);
  const hasExplicit = matchingMembers.length > 0;

  const depotsWithNamedAreas = new Set<string>();
  for (const item of allItems) {
    const a = normalizeText(item.area);
    const d = normalizeText(item.depot).toLowerCase();
    if (a && d) depotsWithNamedAreas.add(d);
  }

  const groups = new Map<string, MemberSalesDuesSummary[]>();
  const allDepotLeaders = new Map<string, MemberSalesDuesSummary[]>();

  for (const item of allItems) {
    const cleanArea = normalizeText(item.area);
    const cleanDepotLower = normalizeText(item.depot).toLowerCase();
    if (!cleanArea && cleanDepotLower) {
      if (!allDepotLeaders.has(cleanDepotLower)) allDepotLeaders.set(cleanDepotLower, []);
      allDepotLeaders.get(cleanDepotLower)!.push(item);
      if (isDepotLeaderDesignation(item.designation) && depotsWithNamedAreas.has(cleanDepotLower)) {
        continue;
      }
    }
    const key = cleanArea
      ? `AREA:${cleanArea.toLowerCase()}`
      : isAmDesignation(item.designation) || isDepotLeaderDesignation(item.designation)
        ? `ROLE:${normalizeText(item.name).toLowerCase()}`
        : 'UNASSIGNED';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  const depotLeadersByRole = new Map<string, MemberSalesDuesSummary[]>();
  for (const m of matchingMembers) {
    const a = normalizeText(m.area);
    const dLower = normalizeText(m.depot).toLowerCase();
    if (!a && dLower) {
      if (!depotLeadersByRole.has(dLower)) depotLeadersByRole.set(dLower, []);
      depotLeadersByRole.get(dLower)!.push(m);
    }
  }

  const allEntries = [...groups.entries()];
  const filteredEntries =
    roleFilter === 'ALL' || !hasExplicit
      ? allEntries
      : allEntries.filter(([, groupItems]) => {
          const direct = groupItems.some(matchesRole);
          const depots = groupItems.map((i) => normalizeText(i.depot).toLowerCase()).filter(Boolean);
          const depotMatch = depots.some((d) => (depotLeadersByRole.get(d) || []).length > 0);
          return direct || depotMatch;
        });

  const effectiveEntries = filteredEntries.length > 0 ? filteredEntries : allEntries;

  const rowsWithSortMeta = effectiveEntries
    .map(([key, groupItems]) => {
      const displayArea = groupItems.map((i) => normalizeText(i.area)).find(Boolean);
      const depotsLower = [
        ...new Set(groupItems.map((i) => normalizeText(i.depot).toLowerCase()).filter(Boolean)),
      ];
      const depotLeaders = depotsLower.flatMap((d) => allDepotLeaders.get(d) || []);
      const combined = [...groupItems, ...depotLeaders];

      const rsmLeaders = [
        ...new Set(combined.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name)),
      ];
      const rscLeaders = [
        ...new Set(combined.filter((i) => isRscDesignation(i.designation)).map((i) => i.name)),
      ];
      const amLeaders = [
        ...new Set(combined.filter((i) => isAmDesignation(i.designation)).map((i) => i.name)),
      ];

      const title =
        displayArea || rsmLeaders[0] || rscLeaders[0] || amLeaders[0] || 'Unassigned Area';

      const parts: string[] = [];
      if (rsmLeaders.length && (roleFilter === 'ALL' || roleFilter === 'RSM')) {
        parts.push(`RSM: ${rsmLeaders.join(', ')}`);
      }
      if (rscLeaders.length && (roleFilter === 'ALL' || roleFilter === 'RSC')) {
        parts.push(`RSC: ${rscLeaders.join(', ')}`);
      }
      if (amLeaders.length && (roleFilter === 'ALL' || roleFilter === 'AM')) {
        parts.push(`AM: ${amLeaders.join(', ')}`);
      }

      const depotsDisplay = [...new Set(groupItems.map((i) => normalizeText(i.depot)).filter(Boolean))];
      const leaderLabel =
        parts.length > 0
          ? parts.join(' • ')
          : depotsDisplay.length > 0
            ? `Depot: ${depotsDisplay.join(', ')}`
            : `${roleFilter} / Area Group`;

      return {
        primaryDepot: depotsDisplay[0] || '',
        isNamedArea: Boolean(displayArea),
        row: aggregateGroup(key, title, leaderLabel, groupItems, {
          mpoOnlyTotals: true,
          hasGlobalMpo,
          hasGlobalHierarchy,
        }),
      };
    })
    .sort((a, b) => {
      const aUn = a.row.key === 'UNASSIGNED' ? 1 : 0;
      const bUn = b.row.key === 'UNASSIGNED' ? 1 : 0;
      if (aUn !== bUn) return aUn - bUn;
      const areaTypeDiff = Number(!a.isNamedArea) - Number(!b.isNamedArea);
      if (areaTypeDiff !== 0) return areaTypeDiff;
      const depotDiff = compareTextBlanksLast(a.primaryDepot, b.primaryDepot);
      if (depotDiff !== 0) return depotDiff;
      return naturalCompare(a.row.title, b.row.title);
    });

  return {
    rows: rowsWithSortMeta.map((x) => x.row),
    hasExplicitRoleMembers: hasExplicit,
    fallbackShowingAllAreas: roleFilter !== 'ALL' && !hasExplicit,
  };
}

export function buildRegionWiseReport(allItems: MemberSalesDuesSummary[]): GroupedReportRow[] {
  if (allItems.length === 0) return [];
  const hasGlobalMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const hasGlobalHierarchy =
    hasGlobalMpo ||
    allItems.some((i) => isAmDesignation(i.designation) || isDepotLeaderDesignation(i.designation));

  const areaDepotMap = new Map<string, string>();
  for (const item of allItems) {
    const cleanArea = normalizeText(item.area).toLowerCase();
    const cleanDepot = normalizeText(item.depot);
    if (cleanArea && cleanDepot && !areaDepotMap.has(cleanArea)) {
      areaDepotMap.set(cleanArea, cleanDepot);
    }
  }

  const groups = new Map<string, MemberSalesDuesSummary[]>();
  for (const item of allItems) {
    const cleanDepot =
      normalizeText(item.depot) || areaDepotMap.get(normalizeText(item.area).toLowerCase()) || '';
    const depotKey = normalizeDepotGroupKey(cleanDepot);
    const key = depotKey ? `REGION:${depotKey}` : 'UNASSIGNED';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  return [...groups.entries()]
    .map(([key, items]) => {
      const displayRegion = pickDepotDisplayTitle(
        items,
        areaDepotMap,
        'Unassigned Region / Depot'
      );
      const rms = [
        ...new Set(items.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name)),
      ];
      const mpoCount = items.filter((i) => isMpoDesignation(i.designation)).length;
      const areaCount = new Set(
        items.map((i) => normalizeText(i.area).toLowerCase()).filter(Boolean)
      ).size;
      const parts: string[] = [];
      if (rms.length) parts.push(`RSM: ${rms.join(', ')}`);
      if (areaCount > 0) parts.push(`${areaCount} ${areaCount === 1 ? 'Area' : 'Areas'}`);
      if (mpoCount > 0) parts.push(`${mpoCount} MPOs`);

      return aggregateGroup(
        key,
        displayRegion,
        parts.length > 0 ? parts.join(' • ') : 'Region / Depot Summary',
        items,
        { mpoOnlyTotals: true, hasGlobalMpo, hasGlobalHierarchy }
      );
    })
    .sort((a, b) => {
      const aUn = a.key === 'UNASSIGNED' ? 1 : 0;
      const bUn = b.key === 'UNASSIGNED' ? 1 : 0;
      if (aUn !== bUn) return aUn - bUn;
      return naturalCompare(a.title, b.title);
    });
}

export function buildAllDaSummaries(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  selectedMonth: string,
  scope: ReportScope,
  includeAllDistribution = false
): DaAreaCommissionSummary[] {
  const daMembers = members
    .filter((m) =>
      includeAllDistribution
        ? isDistributionMember(m)
        : isDaDesignation(m.designation) || isDaDesignation(m.role)
    )
    .sort(compareMembersByHierarchy);

  const salesDirectory = members.filter((m) => !isDistributionMember(m));

  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;

  return daMembers.map((daMember) => {
    const cleanMatchInput = normalizeText(daMember.area);
    const depotLower = normalizeText(daMember.depot || daMember.zone).toLowerCase();
    const earnsDaCommission =
      isDaDesignation(daMember.designation) || isDaDesignation(daMember.role);

    if (!cleanMatchInput || !earnsDaCommission) {
      return {
        daMember,
        area: cleanMatchInput,
        mpoRows: [],
        totalMpoTpSales: 0,
        totalMpoTpPlusVatSales: 0,
        totalTwoPercentCommission: 0,
      };
    }

    const codeTokens = cleanMatchInput
      .split(/[,;\n\r\t|]+/)
      .flatMap((part) => part.trim().split(/\s+/))
      .map((tok) => tok.trim())
      .filter(Boolean);

    const tokenMatchesCode = (candidateCode: string | undefined): boolean => {
      const rawCode = normalizeText(candidateCode).toLowerCase();
      const normKey = normalizeCodeKey(candidateCode);
      if (!rawCode && !normKey) return false;
      return codeTokens.some((tok) => {
        const tLower = tok.toLowerCase();
        const tNorm = normalizeCodeKey(tok);
        return (rawCode && rawCode === tLower) || (normKey && tNorm && normKey === tNorm);
      });
    };

    const matchedMembersByCode = salesDirectory.filter((cand) => tokenMatchesCode(cand.code));
    const seenMatchedKeys = new Set(
      matchedMembersByCode.map(
        (m) => normalizeCodeKey(m.code) || normalizeText(m.code).toLowerCase()
      )
    );

    // Also include sales records whose code is listed in Matched Code even if not in Member List
    const extraSalesStubs: Member[] = [];
    for (const s of scopedSales) {
      if (!tokenMatchesCode(s.code)) continue;
      const key = normalizeCodeKey(s.code) || normalizeText(s.code).toLowerCase();
      if (!key || seenMatchedKeys.has(key)) continue;
      seenMatchedKeys.add(key);
      extraSalesStubs.push({
        id: `sales_code_${key}`,
        name: s.name || s.code,
        code: s.code,
        designation: s.designation || 'MPO',
        area: s.area || '',
        market: s.market || '',
        depot: s.zone || daMember.depot || '',
        zone: s.zone || daMember.zone || '',
        phone: '',
      });
    }

    let targetMembers = [...matchedMembersByCode, ...extraSalesStubs];

    // Legacy fallback ONLY if input has no digits (e.g., an old Area name) and no codes matched
    if (targetMembers.length === 0 && !/\d/.test(cleanMatchInput)) {
      const areaLower = cleanMatchInput.toLowerCase();
      const areaMatched = salesDirectory.filter((cand) => {
        const candArea = normalizeText(cand.area).toLowerCase();
        if (candArea !== areaLower) return false;
        if (!depotLower) return true;
        const candDepot = normalizeText(cand.depot || cand.zone).toLowerCase();
        return !candDepot || candDepot === depotLower;
      });
      const explicitMpos = areaMatched.filter((m) => isMpoDesignation(m.designation));
      targetMembers =
        explicitMpos.length > 0
          ? explicitMpos
          : areaMatched.filter(
              (m) => !isAmDesignation(m.designation) && !isDepotLeaderDesignation(m.designation)
            );
    }

    const sortedMpos = [...targetMembers].sort(compareMembersByHierarchy);
    const mpoRows: DaMpoCommissionRow[] = sortedMpos.map((mpo) => {
      const summary = calculateMemberSummary(mpo, monthlySales, [], selectedMonth, scope);
      const tpPlusVat = Math.max(0, summary.totalSales);
      return {
        member: mpo,
        tpSales: Math.max(0, summary.uploadedTpSales),
        tpPlusVatSales: tpPlusVat,
        twoPercentAmount: tpPlusVat * 0.02,
      };
    });

    const totalMpoTpSales = mpoRows.reduce((a, r) => a + r.tpSales, 0);
    const totalMpoTpPlusVatSales = mpoRows.reduce((a, r) => a + r.tpPlusVatSales, 0);

    return {
      daMember,
      area: cleanMatchInput,
      mpoRows,
      totalMpoTpSales,
      totalMpoTpPlusVatSales,
      totalTwoPercentCommission: totalMpoTpPlusVatSales * 0.02,
    };
  });
}

export function buildDayWiseDepositSummaries(
  submissions: MemberTakaJoma[]
): DayWiseDepositSummary[] {
  const byDate = new Map<string, MemberTakaJoma[]>();
  for (const sub of submissions) {
    if ((sub.approvalStatus || 'APPROVED').toUpperCase() === 'REJECTED') continue;
    const key = String(sub.date || '').trim() || 'Unknown';
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(sub);
  }

  return [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, entries]) => {
      const approved = entries.filter(
        (e) => (e.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED'
      );
      const pending = entries.filter(
        (e) => (e.approvalStatus || '').toUpperCase() === 'PENDING'
      );
      const approvedAmount = approved.reduce((a, e) => a + Math.max(0, Number(e.amount) || 0), 0);
      const pendingAmount = pending.reduce((a, e) => a + Math.max(0, Number(e.amount) || 0), 0);
      const memberKeys = new Set(
        entries
          .map((e) => String(e.memberId || e.code || e.name || '').trim().toLowerCase())
          .filter(Boolean)
      );

      return {
        date,
        approvedAmount,
        pendingAmount,
        totalAmount: approvedAmount + pendingAmount,
        approvedCount: approved.length,
        pendingCount: pending.length,
        entryCount: entries.length,
        memberCount: Math.max(1, memberKeys.size),
        entries,
      };
    });
}

export function classifyPaymentMethodLabel(rawName: string): {
  accountType: AccountType;
  channelLabel: string;
} {
  const cleaned = String(rawName || '').trim();
  const shortLabel = cleaned.split(' (')[0].trim();
  const lower = cleaned.toLowerCase();

  if (
    !cleaned ||
    shortLabel.toLowerCase() === 'cash' ||
    lower.includes('cash') ||
    cleaned.includes('ক্যাশ')
  ) {
    return { accountType: 'cash', channelLabel: 'Cash' };
  }

  for (const opt of MOBILE_BANKING_OPTIONS) {
    if (
      lower.includes(opt.enName.toLowerCase()) ||
      lower.includes(opt.shortCode.toLowerCase())
    ) {
      return { accountType: 'mobile_bank', channelLabel: opt.enName };
    }
  }
  if (lower.includes('bikash') || lower.includes('bkash')) {
    return { accountType: 'mobile_bank', channelLabel: 'Bkash' };
  }
  if (lower.includes('nogod') || lower.includes('nagad')) {
    return { accountType: 'mobile_bank', channelLabel: 'Nagad' };
  }
  if (lower.includes('ibbl') || lower.includes('islami bank')) {
    return { accountType: 'bank', channelLabel: 'IBBL' };
  }
  if (lower.includes('transfer')) {
    return { accountType: 'bank', channelLabel: 'Transfer' };
  }

  for (const bank of ALL_BANKS) {
    const shortLower = bank.shortCode.toLowerCase();
    if (
      lower.includes(bank.enName.toLowerCase()) ||
      (shortLower.length >= 3 && new RegExp(`\\b${shortLower}\\b`, 'i').test(cleaned))
    ) {
      return { accountType: 'bank', channelLabel: bank.enName };
    }
  }

  return { accountType: 'bank', channelLabel: 'Transfer' };
}

export function buildAccountsBreakdown(
  transactions: HisabTransaction[],
  submissions: MemberTakaJoma[] = []
): AccountsBreakdownSummary {
  const subById = new Map(submissions.map((s) => [s.id, s]));

  let cashCount = 0;
  let cashIncome = 0;
  let cashExpense = 0;
  let mobileCount = 0;
  let mobileIncome = 0;
  let mobileExpense = 0;
  let bankCount = 0;
  let bankIncome = 0;
  let bankExpense = 0;

  const mobileMap = new Map<string, AccountChannelTotal>();
  const bankMap = new Map<string, AccountChannelTotal>();
  const paymentMethodMap = new Map<string, AccountChannelTotal>();
  const seenSubIds = new Set<string>();

  const bumpChannel = (
    map: Map<string, AccountChannelTotal>,
    label: string,
    accountType: AccountType,
    isIncome: boolean,
    amount: number
  ) => {
    const prev = map.get(label) || {
      label,
      accountType,
      txCount: 0,
      income: 0,
      expense: 0,
      balance: 0,
    };
    prev.txCount += 1;
    if (isIncome) prev.income += amount;
    else prev.expense += amount;
    prev.balance = prev.income - prev.expense;
    map.set(label, prev);
  };

  for (const tx of transactions) {
    if (tx.id.startsWith('taka_joma_')) {
      seenSubIds.add(tx.id.replace('taka_joma_', ''));
    }
    const amount = Math.max(0, Number(tx.amount) || 0);
    const isIncome = (tx.type || 'income') === 'income';
    const linkedSub = tx.id.startsWith('taka_joma_')
      ? subById.get(tx.id.replace('taka_joma_', ''))
      : undefined;

    let resolved: { accountType: AccountType; channelLabel: string };
    if (linkedSub?.bankName) {
      resolved = classifyPaymentMethodLabel(linkedSub.bankName);
    } else if (tx.account === 'cash') {
      resolved = { accountType: 'cash', channelLabel: 'Cash' };
    } else {
      const candidate = classifyPaymentMethodLabel(`${tx.note || ''} ${tx.category || ''}`);
      resolved =
        candidate.channelLabel === 'Cash'
          ? tx.account === 'mobile_bank'
            ? { accountType: 'mobile_bank', channelLabel: 'Bkash' }
            : { accountType: 'bank', channelLabel: 'Transfer' }
          : candidate;
    }

    if (resolved.accountType === 'cash') {
      cashCount += 1;
      if (isIncome) cashIncome += amount;
      else cashExpense += amount;
    } else if (resolved.accountType === 'mobile_bank') {
      mobileCount += 1;
      if (isIncome) mobileIncome += amount;
      else mobileExpense += amount;
      bumpChannel(mobileMap, resolved.channelLabel, 'mobile_bank', isIncome, amount);
    } else {
      bankCount += 1;
      if (isIncome) bankIncome += amount;
      else bankExpense += amount;
      bumpChannel(bankMap, resolved.channelLabel, 'bank', isIncome, amount);
    }

    bumpChannel(paymentMethodMap, resolved.channelLabel, resolved.accountType, isIncome, amount);
  }

  for (const dep of submissions) {
    if ((dep.approvalStatus || 'APPROVED').toUpperCase() !== 'APPROVED' || seenSubIds.has(dep.id)) {
      continue;
    }
    const resolved = dep.bankName
      ? classifyPaymentMethodLabel(dep.bankName)
      : { accountType: 'cash' as const, channelLabel: 'Cash' };
    bumpChannel(
      paymentMethodMap,
      resolved.channelLabel,
      resolved.accountType,
      true,
      Math.max(0, Number(dep.amount) || 0)
    );
  }

  const cashSummary: AccountTypeSummary = {
    accountType: 'cash',
    txCount: cashCount,
    income: cashIncome,
    expense: cashExpense,
    balance: cashIncome - cashExpense,
  };
  const mobileBankSummary: AccountTypeSummary = {
    accountType: 'mobile_bank',
    txCount: mobileCount,
    income: mobileIncome,
    expense: mobileExpense,
    balance: mobileIncome - mobileExpense,
  };
  const bankSummary: AccountTypeSummary = {
    accountType: 'bank',
    txCount: bankCount,
    income: bankIncome,
    expense: bankExpense,
    balance: bankIncome - bankExpense,
  };

  return {
    cashSummary,
    mobileBankSummary,
    bankSummary,
    mobileBankChannels: [...mobileMap.values()].sort(
      (a, b) => Math.abs(b.balance) - Math.abs(a.balance)
    ),
    bankWiseChannels: [...bankMap.values()].sort(
      (a, b) => Math.abs(b.balance) - Math.abs(a.balance)
    ),
    paymentMethodTotals: [...paymentMethodMap.values()].sort(
      (a, b) => Math.abs(b.balance) - Math.abs(a.balance)
    ),
    totalAllBanksOnly: bankSummary.balance,
    totalMobileAndBanks: mobileBankSummary.balance + bankSummary.balance,
    totalIncome: cashIncome + mobileIncome + bankIncome,
    totalExpense: cashExpense + mobileExpense + bankExpense,
    grandTotalBalance: cashSummary.balance + mobileBankSummary.balance + bankSummary.balance,
  };
}

export function buildTransactionFromDeposit(dep: MemberTakaJoma): HisabTransaction {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test((dep.date || '').trim())
    ? dep.date.trim()
    : todayIso();
  const bankLabel = (dep.bankName || 'Cash').trim() || 'Cash';
  const resolved = classifyPaymentMethodLabel(bankLabel);
  const noteParts = [
    dep.code ? `Code ${dep.code.trim()}` : '',
    dep.name ? dep.name.trim() : '',
    bankLabel,
    dep.note ? dep.note.trim() : '',
  ].filter(Boolean);

  return {
    id: `taka_joma_${dep.id}`,
    userId: 'local_rafiqul',
    type: 'income',
    amount: Math.max(0, Number(dep.amount) || 0),
    category: 'Member Taka Joma',
    note: noteParts.join(' • ').slice(0, 200),
    date: cleanDate,
    account: resolved.accountType,
    createdAtMs: dep.reviewedAtMs || dep.createdAtMs || Date.now(),
  };
}

export function normalizeCodeKey(raw: string | undefined | null): string {
  return String(raw || '')
    .replace(/,/g, '')
    .replace(/^code[:\s-]+/i, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

export function normalizeIsoDate(raw: string | undefined | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(clean);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return clean;
}

function formatShortDayMonth(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || '').trim());
  if (!match) return isoDate || '-';
  const d = new Date(
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10) - 1,
    Number.parseInt(match[3], 10)
  );
  const day = d.getDate();
  const mon = d.toLocaleDateString('en-US', { month: 'short' });
  return `${day}-${mon}`;
}

function formatSlashDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || '').trim());
  if (!match) return isoDate || '-';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatShortMonthYearLabel(ym: string): string {
  if (!ym) return 'All Time';
  const [yStr, mStr] = ym.split('-');
  const y = Number.parseInt(yStr || '', 10);
  const m = Number.parseInt(mStr || '', 10);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1, 1);
  const mon = d.toLocaleDateString('en-US', { month: 'short' });
  return `${mon}'${String(y).slice(-2)}`;
}

function formatShortDayMonthYear(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!match) return isoDate || '-';
  const y = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const d = new Date(y, m - 1, day);
  const mon = d.toLocaleDateString('en-US', { month: 'short' });
  return `${day} ${mon} ${y}`;
}

function inferSubRegionHint(areaRaw: string, depotRaw: string): string {
  const area = normalizeText(areaRaw).toLowerCase();
  const depot = normalizeDepotGroupKey(depotRaw);
  if (
    area.includes('gaibanda') ||
    area.includes('gaibandha') ||
    area.includes('sundorgonj') ||
    area.includes('sundargonj') ||
    area.includes('gobindganj') ||
    area.includes('gobindagonj') ||
    area.includes('palashbari') ||
    area.includes('saghata') ||
    area.includes('fulchari') ||
    area.includes('sadullapur')
  ) {
    return 'gaibandha';
  }
  if (
    area.includes('natore') ||
    area.includes('rajshahi') ||
    area.includes('bogura') ||
    area.includes('bogra') ||
    area.includes('naogaon') ||
    area.includes('pabna')
  ) {
    return area.includes('natore') ? 'natore' : 'rajshahi';
  }
  if (
    area.includes('rng') ||
    area.includes('rangpur') ||
    area.includes('nilphamari') ||
    area.includes('kurigram') ||
    area.includes('lalmonirhat') ||
    area.includes('domar') ||
    area.includes('patgram') ||
    area.includes('jaldhaka') ||
    area.includes('pirganj') ||
    area.includes('badarganj') ||
    area.includes('mithapukur') ||
    area.includes('kaunia') ||
    area.includes('gangachara') ||
    area.includes('taraganj') ||
    area.includes('saidpur') ||
    area.includes('dimla') ||
    area.includes('kishoregonj') ||
    area.includes('kishoreganj') ||
    area.includes('hatibandha') ||
    area.includes('kaliganj') ||
    area.includes('aditmari') ||
    area.includes('ulipur') ||
    area.includes('nageswari') ||
    area.includes('bhurungamari') ||
    area.includes('chilmari') ||
    area.includes('rajarhat')
  ) {
    return 'rangpur';
  }
  return depot || area || '';
}

function sumDailyMaps(rows: DepotDetailEmployeeRow[]): Record<string, number> {
  const acc: Record<string, number> = {};
  for (const row of rows) {
    for (const [dt, val] of Object.entries(row.dailyAmounts)) {
      if (!val) continue;
      acc[dt] = (acc[dt] || 0) + val;
    }
  }
  return acc;
}

function makeBankBranchLabel(entry: MemberTakaJoma): string {
  const bank = normalizeText(entry.bankName) || 'Cash';
  const note = normalizeText(entry.note);
  if (!note) return bank;
  const lowerNote = note.toLowerCase();
  if (lowerNote === 'admin entry' || lowerNote === 'verified photo slip') {
    return bank;
  }
  if (lowerNote.startsWith('trxid:')) {
    const trx = note.slice(6).trim();
    if (!trx) return bank;
    return `${bank}${bank.toLowerCase() === 'nagad' ? ' Pay' : ''}-${trx}`;
  }
  if (lowerNote.includes(bank.toLowerCase())) {
    return note;
  }
  return `${bank} ${note}`;
}

export function buildDepotDetailReport(options: {
  members: Member[];
  monthlySales: MonthlySalesRecord[];
  submissions: MemberTakaJoma[];
  selectedMonth: string;
  scope: ReportScope;
  dateRange?: { start: string; end: string };
  depotFilterKey?: string;
  adjustmentsByCode?: Record<string, EmployeeSheetAdjustment>;
  adjustmentsByMonth?: Record<string, Record<string, EmployeeSheetAdjustment>>;
}): DepotDetailReportData {
  const {
    members,
    monthlySales,
    submissions,
    selectedMonth,
    scope,
    dateRange,
    depotFilterKey = 'ALL',
    adjustmentsByCode = {},
    adjustmentsByMonth,
  } = options;

  const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const normalizedRange =
    dateRange && ISO_DATE_RE.test(dateRange.start) && ISO_DATE_RE.test(dateRange.end)
      ? dateRange.start <= dateRange.end
        ? { start: dateRange.start, end: dateRange.end }
        : { start: dateRange.end, end: dateRange.start }
      : null;
  const hasDateRange = Boolean(normalizedRange);
  const isMonthScope =
    !hasDateRange && scope === 'selected_month' && YEAR_MONTH_RE.test(selectedMonth);
  const openingScopeMonth = normalizedRange
    ? normalizedRange.start.slice(0, 7)
    : isMonthScope
      ? selectedMonth
      : '';
  const useOpeningScope = YEAR_MONTH_RE.test(openingScopeMonth);

  const effectiveAdjByCode =
    Object.keys(adjustmentsByCode).length > 0
      ? adjustmentsByCode
      : useOpeningScope && adjustmentsByMonth?.[openingScopeMonth]
        ? adjustmentsByMonth[openingScopeMonth]
        : {};

  const scopedSales = normalizedRange
    ? monthlySales.filter((s) => {
        const startYm = normalizedRange.start.slice(0, 7);
        const endYm = normalizedRange.end.slice(0, 7);
        return Boolean(s.yearMonth) && s.yearMonth >= startYm && s.yearMonth <= endYm;
      })
    : scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;
  const scopedSubs = normalizedRange
    ? submissions.filter((s) => {
        const normDate = normalizeIsoDate(s.date);
        return Boolean(normDate) && normDate >= normalizedRange.start && normDate <= normalizedRange.end;
      })
    : scope === 'selected_month' && selectedMonth
      ? submissions.filter((s) => {
          const normDate = normalizeIsoDate(s.date);
          return !normDate || normDate.startsWith(selectedMonth);
        })
      : submissions;

  const knownMemberIds = new Set(members.map((m) => m.id).filter(Boolean));
  const areaDepotMap = new Map<string, string>();

  const registerAreaDepot = (areaRaw: string | undefined, depotRaw: string | undefined) => {
    const a = normalizeText(areaRaw).toLowerCase();
    const d = normalizeText(depotRaw);
    if (a && d && !areaDepotMap.has(a)) {
      areaDepotMap.set(a, d);
    }
  };
  members.forEach((m) => registerAreaDepot(m.area, m.depot || m.zone));
  monthlySales.forEach((s) => registerAreaDepot(s.area, s.zone));
  submissions.forEach((s) => registerAreaDepot(s.area, s.depot));

  // Compute FIFO (Oldest-Dues-First) allocation across ALL months so that unpaid dues
  // from earlier months (e.g. November) are always cleared first before excess collection
  // is credited to later months, while keeping Opening Blance === previous Dues Blance.
  const memberPriorDues = new Map<string, number>();
  const memberFifoForSelected = new Map<string, FifoMonthResult>();
  const unlinkedPriorDues = new Map<
    string,
    { balance: number; sampleSale?: MonthlySalesRecord; sampleSub?: MemberTakaJoma }
  >();
  const unlinkedFifoForSelected = new Map<string, FifoMonthResult>();

  if (useOpeningScope) {
    const allMonthsSet = new Set<string>([openingScopeMonth]);
    for (const s of monthlySales) {
      if (YEAR_MONTH_RE.test(s.yearMonth)) {
        allMonthsSet.add(s.yearMonth);
      }
    }
    for (const sub of submissions) {
      const subYm = normalizeIsoDate(sub.date).slice(0, 7);
      if (YEAR_MONTH_RE.test(subYm)) {
        allMonthsSet.add(subYm);
      }
    }
    if (adjustmentsByMonth) {
      for (const ym of Object.keys(adjustmentsByMonth)) {
        if (YEAR_MONTH_RE.test(ym)) {
          allMonthsSet.add(ym);
        }
      }
    }
    const allMonths = [...allMonthsSet].sort((a, b) => a.localeCompare(b));

    const memberMonthlyInputs = new Map<string, FifoMonthInput[]>();
    const unlinkedMonthlyInputs = new Map<string, FifoMonthInput[]>();
    const unlinkedMeta = new Map<
      string,
      { sampleSale?: MonthlySalesRecord; sampleSub?: MemberTakaJoma }
    >();

    for (const ym of allMonths) {
      const monthSales = monthlySales.filter((s) => s.yearMonth === ym);
      const monthSubs = submissions.filter((s) => normalizeIsoDate(s.date).startsWith(ym));
      const monthAdjMap =
        ym === openingScopeMonth && !adjustmentsByMonth?.[ym]
          ? adjustmentsByCode
          : adjustmentsByMonth?.[ym] || (ym === openingScopeMonth ? adjustmentsByCode : {});

      const mMatchedSaleIds = new Set<string>();
      const mMatchedSubIds = new Set<string>();
      const memberCodeKeys = new Set<string>();
      const memberIdsSet = new Set<string>();

      const mpoAreasActive = new Set<string>();
      const mpoDepotsActive = new Set<string>();
      const hasAnyMpoInMonth = members.some(
        (m) => !isDistributionMember(m) && isMpoDesignation(m.designation || m.role)
      ) || monthSales.some((s) => isMpoDesignation(s.designation));

      const registerActiveMpoScope = (desig: string, areaRaw: string, depotRaw: string) => {
        const isLeaderRole = isAmDesignation(desig) || isDepotLeaderDesignation(desig);
        if (isLeaderRole || isDistributionDesignation(desig) || isDaDesignation(desig)) return;
        if (hasAnyMpoInMonth && !isMpoDesignation(desig)) return;
        const aLower = normalizeText(areaRaw).toLowerCase();
        if (aLower) mpoAreasActive.add(aLower);
        const resolvedDepot = normalizeText(depotRaw) || areaDepotMap.get(aLower) || '';
        splitDepotTokens(resolvedDepot).forEach((t) => mpoDepotsActive.add(t));
        const subHint = inferSubRegionHint(areaRaw, resolvedDepot);
        if (subHint) mpoDepotsActive.add(subHint);
      };

      const isLeaderCoveredByMpos = (desig: string, areaRaw: string, depotRaw: string): boolean => {
        if (isAmDesignation(desig) && !isDepotLeaderDesignation(desig)) {
          const aLower = normalizeText(areaRaw).toLowerCase();
          return Boolean(aLower && mpoAreasActive.has(aLower));
        }
        if (isDepotLeaderDesignation(desig)) {
          const aLower = normalizeText(areaRaw).toLowerCase();
          const resolvedDepot = normalizeText(depotRaw) || areaDepotMap.get(aLower) || '';
          if (isWildcardDepotValue(resolvedDepot)) {
            return mpoDepotsActive.size > 0 || mpoAreasActive.size > 0;
          }
          const tokens = splitDepotTokens(resolvedDepot);
          if (tokens.some((t) => mpoDepotsActive.has(t))) return true;
          const subHint = inferSubRegionHint(areaRaw, resolvedDepot);
          return Boolean(subHint && mpoDepotsActive.has(subHint));
        }
        return false;
      };

      const memberCalcs: Array<{
        member: Member;
        desig: string;
        area: string;
        depot: string;
        salesAmt: number;
        collectionAmt: number;
        hasManualOpening: boolean;
        manualOpening: number;
        adjTotal: number;
      }> = [];

      for (const member of members) {
        if (member.id) memberIdsSet.add(member.id);
        const mCode = String(member.code || '').trim();
        const mCodeKey = normalizeCodeKey(mCode);
        if (mCodeKey) memberCodeKeys.add(mCodeKey);
        const mNameLower = normalizeText(member.name).toLowerCase();
        const isDist = isDistributionMember(member);

        const mSales = isDist
          ? []
          : monthSales.filter((s) => {
              if (mMatchedSaleIds.has(s.id)) return false;
              const sCodeKey = normalizeCodeKey(s.code);
              if (sCodeKey) {
                return Boolean(mCodeKey) && sCodeKey === mCodeKey;
              }
              const sNameLower = normalizeText(s.name).toLowerCase();
              return Boolean(mNameLower) && sNameLower === mNameLower;
            });
        mSales.forEach((s) => mMatchedSaleIds.add(s.id));

        const mSubs = monthSubs.filter((sub) => {
          if (mMatchedSubIds.has(sub.id)) return false;
          const sCodeKey = normalizeCodeKey(sub.code);
          if (sCodeKey) {
            return Boolean(mCodeKey) && sCodeKey === mCodeKey;
          }
          if (member.id && sub.memberId === member.id) return true;
          if (
            sub.memberId &&
            sub.memberId !== 'admin_manual' &&
            knownMemberIds.has(sub.memberId)
          ) {
            return false;
          }
          const sNameLower = normalizeText(sub.name).toLowerCase();
          return Boolean(mNameLower) && sNameLower === mNameLower;
        });
        mSubs.forEach((s) => mMatchedSubIds.add(s.id));

        const salesAmt = mSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0);
        const collectionAmt = mSubs
          .filter((s) => (s.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED')
          .reduce((acc, s) => acc + Math.max(0, Number(s.amount) || 0), 0);

        const adj =
          (mCodeKey ? monthAdjMap[mCodeKey] : undefined) ||
          (member.id ? monthAdjMap[`id:${member.id}`] : undefined) ||
          {};
        const hasManualOpening = adj.openingBalance !== undefined;
        const manualOpening = hasManualOpening ? Number(adj.openingBalance) || 0 : 0;
        const adjTotal =
          (Number(adj.returnAmt) || 0) +
          (Number(adj.salaryAmt) || 0) +
          (Number(adj.settlementAmt) || 0) +
          (Number(adj.othersAmt) || 0);

        const desig = normalizeText(
          member.designation || mSales.find((s) => s.designation)?.designation || member.role || ''
        );
        const area = normalizeText(
          member.area || mSales.find((s) => s.area)?.area || mSubs.find((s) => s.area)?.area || ''
        );
        const depot = normalizeText(
          member.depot || member.zone || mSales.find((s) => s.zone)?.zone || mSubs.find((s) => s.depot)?.depot || ''
        );

        if (!isDist && salesAmt > 0) {
          registerActiveMpoScope(desig, area, depot);
        }

        memberCalcs.push({
          member,
          desig,
          area,
          depot,
          salesAmt,
          collectionAmt,
          hasManualOpening,
          manualOpening,
          adjTotal,
        });
      }

      const monthUnlinked = new Map<
        string,
        { sales: MonthlySalesRecord[]; subs: MemberTakaJoma[] }
      >();
      for (const s of monthSales) {
        if (mMatchedSaleIds.has(s.id)) continue;
        const ck = normalizeCodeKey(s.code);
        const key = ck ? `code:${ck}` : `name:${normalizeText(s.name).toLowerCase()}`;
        if (!monthUnlinked.has(key)) monthUnlinked.set(key, { sales: [], subs: [] });
        monthUnlinked.get(key)!.sales.push(s);
        if ((Number(s.tpPlusVat) || 0) > 0) {
          registerActiveMpoScope(s.designation || '', s.area || '', s.zone || '');
        }
      }
      for (const sub of monthSubs) {
        if (mMatchedSubIds.has(sub.id)) continue;
        const ck = normalizeCodeKey(sub.code);
        const key = ck ? `code:${ck}` : `name:${normalizeText(sub.name).toLowerCase()}`;
        if (!monthUnlinked.has(key)) monthUnlinked.set(key, { sales: [], subs: [] });
        monthUnlinked.get(key)!.subs.push(sub);
      }

      for (const adjKey of Object.keys(monthAdjMap)) {
        if (adjKey.startsWith('id:unlinked_')) {
          const uKey = adjKey.slice('id:unlinked_'.length);
          if (uKey && !monthUnlinked.has(uKey)) {
            monthUnlinked.set(uKey, { sales: [], subs: [] });
          }
        } else if (adjKey.startsWith('id:')) {
          const mid = adjKey.slice(3);
          if (!memberIdsSet.has(mid) && !monthUnlinked.has(adjKey)) {
            monthUnlinked.set(adjKey, { sales: [], subs: [] });
          }
        } else if (!memberCodeKeys.has(adjKey)) {
          const uKey = `code:${adjKey}`;
          if (!monthUnlinked.has(uKey)) {
            monthUnlinked.set(uKey, { sales: [], subs: [] });
          }
        }
      }

      for (const mc of memberCalcs) {
        const coveredByMpos = isLeaderCoveredByMpos(mc.desig, mc.area, mc.depot);
        const effectiveSales = coveredByMpos ? 0 : mc.salesAmt;
        if (!memberMonthlyInputs.has(mc.member.id)) {
          memberMonthlyInputs.set(mc.member.id, []);
        }
        memberMonthlyInputs.get(mc.member.id)!.push({
          yearMonth: ym,
          hasManualOpening: mc.hasManualOpening,
          manualOpening: mc.manualOpening,
          sales: effectiveSales,
          adjustments: mc.adjTotal,
          rawCollection: mc.collectionAmt,
        });
      }

      const allUnlinkedKeysThisMonth = new Set<string>([
        ...unlinkedMeta.keys(),
        ...monthUnlinked.keys(),
      ]);
      for (const key of allUnlinkedKeysThisMonth) {
        const pair = monthUnlinked.get(key) || { sales: [], subs: [] };
        const prevMeta = unlinkedMeta.get(key);
        const rawCode = normalizeText(
          pair.sales.find((s) => s.code)?.code ||
            pair.subs.find((s) => s.code)?.code ||
            prevMeta?.sampleSale?.code ||
            prevMeta?.sampleSub?.code ||
            (key.startsWith('code:') ? key.slice(5) : '')
        );
        const ck = normalizeCodeKey(rawCode);
        if (ck && memberCodeKeys.has(ck)) continue;

        const adj =
          (ck ? monthAdjMap[ck] : undefined) ||
          monthAdjMap[`id:unlinked_${key}`] ||
          monthAdjMap[key] ||
          {};
        const hasManualOpening = adj.openingBalance !== undefined;
        const manualOpening = hasManualOpening ? Number(adj.openingBalance) || 0 : 0;
        const salesAmt = pair.sales.reduce(
          (acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0),
          0
        );
        const desig = normalizeText(
          pair.sales.find((s) => s.designation)?.designation ||
            pair.subs.find((s) => s.designation)?.designation ||
            prevMeta?.sampleSale?.designation ||
            ''
        );
        const area = normalizeText(
          pair.sales.find((s) => s.area)?.area ||
            pair.subs.find((s) => s.area)?.area ||
            prevMeta?.sampleSale?.area ||
            ''
        );
        const depot = normalizeText(
          pair.sales.find((s) => s.zone)?.zone ||
            pair.subs.find((s) => s.depot)?.depot ||
            prevMeta?.sampleSale?.zone ||
            ''
        );
        const effectiveSales = isLeaderCoveredByMpos(desig, area, depot) ? 0 : salesAmt;
        const collectionAmt = pair.subs
          .filter((s) => (s.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED')
          .reduce((acc, s) => acc + Math.max(0, Number(s.amount) || 0), 0);
        const adjTotal =
          (Number(adj.returnAmt) || 0) +
          (Number(adj.salaryAmt) || 0) +
          (Number(adj.settlementAmt) || 0) +
          (Number(adj.othersAmt) || 0);

        if (!unlinkedMonthlyInputs.has(key)) {
          unlinkedMonthlyInputs.set(key, []);
        }
        unlinkedMonthlyInputs.get(key)!.push({
          yearMonth: ym,
          hasManualOpening,
          manualOpening,
          sales: effectiveSales,
          adjustments: adjTotal,
          rawCollection: collectionAmt,
        });

        if (ym < openingScopeMonth || !prevMeta) {
          unlinkedMeta.set(key, {
            sampleSale: pair.sales[0] || prevMeta?.sampleSale,
            sampleSub: pair.subs[0] || prevMeta?.sampleSub,
          });
        }
      }
    }

    for (const [mid, mInputs] of memberMonthlyInputs.entries()) {
      const results = allocateFifoMonths(mInputs);
      const sel = results.find((r) => r.yearMonth === openingScopeMonth);
      if (sel) {
        memberFifoForSelected.set(mid, sel);
        memberPriorDues.set(mid, sel.carriedOpening);
      }
    }

    for (const [uKey, uInputs] of unlinkedMonthlyInputs.entries()) {
      const results = allocateFifoMonths(uInputs);
      const sel = results.find((r) => r.yearMonth === openingScopeMonth);
      if (sel) {
        unlinkedFifoForSelected.set(uKey, sel);
        const meta = unlinkedMeta.get(uKey);
        const hasPriorMonthInput = uInputs.some((inp) => inp.yearMonth < openingScopeMonth);
        if (hasPriorMonthInput) {
          unlinkedPriorDues.set(uKey, {
            balance: sel.carriedOpening,
            sampleSale: meta?.sampleSale,
            sampleSub: meta?.sampleSub,
          });
        }
      }
    }
  }

  interface BaseEntry {
    memberId: string;
    code: string;
    codeKey: string;
    name: string;
    designation: string;
    area: string;
    depot: string;
    zone: string;
    isDist: boolean;
    hasManualOpeningOverride: boolean;
    sales: number;
    matchedSubs: MemberTakaJoma[];
    openingBalance: number;
    carriedOpening: number;
    returnAmt: number;
    salaryAmt: number;
    settlementAmt: number;
    othersAmt: number;
    bankCollection: number;
    rawBankCollection: number;
    sentToPriorDues: number;
    receivedFromLaterMonths: number;
    dailyAmounts: Record<string, number>;
  }

  const matchedSaleIds = new Set<string>();
  const matchedSubIds = new Set<string>();
  const mainMemberCodeKeys = new Set<string>();
  const mainMemberIdsSet = new Set<string>();

  const baseEntries: BaseEntry[] = [];

  for (const member of members) {
    if (member.id) mainMemberIdsSet.add(member.id);
    const mCode = String(member.code || '').trim();
    const mCodeKey = normalizeCodeKey(mCode);
    if (mCodeKey) mainMemberCodeKeys.add(mCodeKey);
    const mNameLower = normalizeText(member.name).toLowerCase();
    const isDist = isDistributionMember(member);

    const mSales = isDist
      ? []
      : scopedSales.filter((s) => {
          if (matchedSaleIds.has(s.id)) return false;
          const sCodeKey = normalizeCodeKey(s.code);
          if (sCodeKey) {
            return Boolean(mCodeKey) && sCodeKey === mCodeKey;
          }
          const sNameLower = normalizeText(s.name).toLowerCase();
          return Boolean(mNameLower) && sNameLower === mNameLower;
        });
    mSales.forEach((s) => matchedSaleIds.add(s.id));

    const mSubs = scopedSubs.filter((sub) => {
      if (matchedSubIds.has(sub.id)) return false;
      const sCodeKey = normalizeCodeKey(sub.code);
      if (sCodeKey) {
        return Boolean(mCodeKey) && sCodeKey === mCodeKey;
      }
      if (member.id && sub.memberId === member.id) return true;
      if (
        sub.memberId &&
        sub.memberId !== 'admin_manual' &&
        knownMemberIds.has(sub.memberId)
      ) {
        return false;
      }
      const sNameLower = normalizeText(sub.name).toLowerCase();
      return Boolean(mNameLower) && sNameLower === mNameLower;
    });
    mSubs.forEach((s) => matchedSubIds.add(s.id));

    const manualSales =
      !isDist && scope === 'all_time' ? Math.max(0, Number(member.salesAmount) || 0) : 0;
    const totalSales =
      mSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0) + manualSales;

    const activeSubs = mSubs.filter(
      (s) => (s.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED'
    );
    const dailyAmounts: Record<string, number> = {};
    let bankCollection = 0;
    for (const sub of activeSubs) {
      const amt = Math.max(0, Number(sub.amount) || 0);
      bankCollection += amt;
      const iso = normalizeIsoDate(sub.date) || todayIso();
      dailyAmounts[iso] = (dailyAmounts[iso] || 0) + amt;
    }

    const adj =
      (mCodeKey ? effectiveAdjByCode[mCodeKey] : undefined) ||
      (member.id ? effectiveAdjByCode[`id:${member.id}`] : undefined) ||
      {};
    const carriedOpening = useOpeningScope ? memberPriorDues.get(member.id) || 0 : 0;
    const openingBalance =
      adj.openingBalance !== undefined ? Number(adj.openingBalance) || 0 : carriedOpening;
    const returnAmt = Number(adj.returnAmt) || 0;
    const salaryAmt = Number(adj.salaryAmt) || 0;
    const settlementAmt = Number(adj.settlementAmt) || 0;
    const othersAmt = Number(adj.othersAmt) || 0;

    const fifoMember = isMonthScope ? memberFifoForSelected.get(member.id) : undefined;
    const rawBankCollection = bankCollection;
    const effectiveBankCollection = fifoMember ? fifoMember.allocatedCollection : bankCollection;
    const sentToPriorDues = fifoMember ? fifoMember.sentToPrior : 0;
    const receivedFromLaterMonths = fifoMember ? fifoMember.receivedFromLater : 0;

    if (
      isDist &&
      totalSales === 0 &&
      effectiveBankCollection === 0 &&
      rawBankCollection === 0 &&
      openingBalance === 0 &&
      returnAmt === 0 &&
      salaryAmt === 0 &&
      settlementAmt === 0 &&
      othersAmt === 0
    ) {
      continue;
    }

    const resolvedArea = normalizeText(
      member.area || mSales.find((s) => s.area)?.area || mSubs.find((s) => s.area)?.area || ''
    );
    const resolvedZone = normalizeText(
      member.zone || mSales.find((s) => s.zone)?.zone || ''
    );
    const resolvedDepot = normalizeText(
      member.depot ||
        resolvedZone ||
        mSubs.find((s) => s.depot)?.depot ||
        areaDepotMap.get(resolvedArea.toLowerCase()) ||
        ''
    );

    const resolvedDesignation = normalizeText(
      member.designation ||
        mSales.find((s) => s.designation)?.designation ||
        member.role ||
        ''
    );

    baseEntries.push({
      memberId: member.id,
      code: mCode,
      codeKey: mCodeKey,
      name: normalizeText(member.name) || mCode,
      designation: resolvedDesignation,
      area: resolvedArea,
      depot: resolvedDepot,
      zone: resolvedZone,
      isDist,
      hasManualOpeningOverride: adj.openingBalance !== undefined,
      sales: totalSales,
      matchedSubs: mSubs,
      openingBalance,
      carriedOpening,
      returnAmt,
      salaryAmt,
      settlementAmt,
      othersAmt,
      bankCollection: effectiveBankCollection,
      rawBankCollection,
      sentToPriorDues,
      receivedFromLaterMonths,
      dailyAmounts,
    });
  }

  // Add unmatched sales/deposits by code (and prior-month unlinked carryovers) so zero collection or sale is ever dropped
  const extraGroups = new Map<
    string,
    { sales: MonthlySalesRecord[]; subs: MemberTakaJoma[] }
  >();
  for (const s of scopedSales) {
    if (matchedSaleIds.has(s.id)) continue;
    const ck = normalizeCodeKey(s.code);
    const key = ck ? `code:${ck}` : `name:${normalizeText(s.name).toLowerCase()}`;
    if (!extraGroups.has(key)) extraGroups.set(key, { sales: [], subs: [] });
    extraGroups.get(key)!.sales.push(s);
  }
  for (const sub of scopedSubs) {
    if (matchedSubIds.has(sub.id)) continue;
    const ck = normalizeCodeKey(sub.code);
    const key = ck ? `code:${ck}` : `name:${normalizeText(sub.name).toLowerCase()}`;
    if (!extraGroups.has(key)) extraGroups.set(key, { sales: [], subs: [] });
    extraGroups.get(key)!.subs.push(sub);
  }
  for (const adjKey of Object.keys(effectiveAdjByCode)) {
    if (adjKey.startsWith('id:unlinked_')) {
      const uKey = adjKey.slice('id:unlinked_'.length);
      if (uKey && !extraGroups.has(uKey)) {
        extraGroups.set(uKey, { sales: [], subs: [] });
      }
    } else if (adjKey.startsWith('id:')) {
      const mid = adjKey.slice(3);
      if (!mainMemberIdsSet.has(mid) && !extraGroups.has(adjKey)) {
        extraGroups.set(adjKey, { sales: [], subs: [] });
      }
    } else if (!mainMemberCodeKeys.has(adjKey)) {
      const uKey = `code:${adjKey}`;
      if (!extraGroups.has(uKey)) {
        extraGroups.set(uKey, { sales: [], subs: [] });
      }
    }
  }
  if (isMonthScope) {
    for (const [key, priorInfo] of unlinkedPriorDues.entries()) {
      if (priorInfo.balance !== 0 && !extraGroups.has(key)) {
        extraGroups.set(key, { sales: [], subs: [] });
      }
    }
  }

  for (const [key, pair] of extraGroups.entries()) {
    const priorInfo = isMonthScope ? unlinkedPriorDues.get(key) : undefined;
    const code = normalizeText(
      pair.sales.find((s) => s.code)?.code ||
        pair.subs.find((s) => s.code)?.code ||
        priorInfo?.sampleSale?.code ||
        priorInfo?.sampleSub?.code ||
        (key.startsWith('code:') ? key.slice(5) : '')
    );
    const codeKey = normalizeCodeKey(code);
    const anyMonthSale = codeKey
      ? monthlySales.find((s) => normalizeCodeKey(s.code) === codeKey)
      : undefined;
    const name = normalizeText(
      pair.sales.find((s) => s.name)?.name ||
        anyMonthSale?.name ||
        pair.subs.find((s) => s.name)?.name ||
        priorInfo?.sampleSale?.name ||
        priorInfo?.sampleSub?.name ||
        code
    );
    const designation = normalizeText(
      pair.sales.find((s) => s.designation)?.designation ||
        anyMonthSale?.designation ||
        pair.subs.find((s) => s.designation)?.designation ||
        priorInfo?.sampleSale?.designation ||
        priorInfo?.sampleSub?.designation ||
        'MPO'
    );
    const area = normalizeText(
      pair.sales.find((s) => s.area)?.area ||
        anyMonthSale?.area ||
        pair.subs.find((s) => s.area)?.area ||
        priorInfo?.sampleSale?.area ||
        priorInfo?.sampleSub?.area ||
        ''
    );
    const zone = normalizeText(
      pair.sales.find((s) => s.zone)?.zone ||
        anyMonthSale?.zone ||
        priorInfo?.sampleSale?.zone ||
        ''
    );
    const depot = normalizeText(
      zone ||
        pair.subs.find((s) => s.depot)?.depot ||
        priorInfo?.sampleSub?.depot ||
        areaDepotMap.get(area.toLowerCase()) ||
        ''
    );

    const sales = pair.sales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0);
    const activeSubs = pair.subs.filter(
      (s) => (s.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED'
    );
    const dailyAmounts: Record<string, number> = {};
    let bankCollection = 0;
    for (const sub of activeSubs) {
      const amt = Math.max(0, Number(sub.amount) || 0);
      bankCollection += amt;
      const iso = normalizeIsoDate(sub.date) || todayIso();
      dailyAmounts[iso] = (dailyAmounts[iso] || 0) + amt;
    }

    const adj =
      (codeKey ? effectiveAdjByCode[codeKey] : undefined) ||
      effectiveAdjByCode[`id:unlinked_${key}`] ||
      effectiveAdjByCode[key] ||
      {};
    const carriedOpening = useOpeningScope ? priorInfo?.balance || 0 : 0;
    const openingBalance =
      adj.openingBalance !== undefined ? Number(adj.openingBalance) || 0 : carriedOpening;
    const returnAmt = Number(adj.returnAmt) || 0;
    const salaryAmt = Number(adj.salaryAmt) || 0;
    const settlementAmt = Number(adj.settlementAmt) || 0;
    const othersAmt = Number(adj.othersAmt) || 0;

    const fifoUnlinked = isMonthScope ? unlinkedFifoForSelected.get(key) : undefined;
    const rawBankCollection = bankCollection;
    const effectiveBankCollection = fifoUnlinked ? fifoUnlinked.allocatedCollection : bankCollection;
    const sentToPriorDues = fifoUnlinked ? fifoUnlinked.sentToPrior : 0;
    const receivedFromLaterMonths = fifoUnlinked ? fifoUnlinked.receivedFromLater : 0;

    if (
      sales === 0 &&
      effectiveBankCollection === 0 &&
      rawBankCollection === 0 &&
      openingBalance === 0 &&
      returnAmt === 0 &&
      salaryAmt === 0 &&
      settlementAmt === 0 &&
      othersAmt === 0
    ) {
      continue;
    }

    baseEntries.push({
      memberId: `unlinked_${key}`,
      code,
      codeKey,
      name: name || code || 'Unknown',
      designation,
      area,
      depot,
      zone,
      isDist: false,
      hasManualOpeningOverride: adj.openingBalance !== undefined,
      sales,
      matchedSubs: pair.subs,
      openingBalance,
      carriedOpening,
      returnAmt,
      salaryAmt,
      settlementAmt,
      othersAmt,
      bankCollection: effectiveBankCollection,
      rawBankCollection,
      sentToPriorDues,
      receivedFromLaterMonths,
      dailyAmounts,
    });
  }

  // Discover available depots
  const depotLabels = new Map<string, string>();
  for (const e of baseEntries) {
    const rawTitle = normalizeText(e.depot || e.zone);
    if (!rawTitle || isWildcardDepotValue(rawTitle)) continue;
    const tokens = splitDepotTokens(rawTitle);
    if (tokens.length !== 1) continue;
    const dKey = tokens[0];
    if (!depotLabels.has(dKey) || !DEPOT_SUFFIX_RE.test(rawTitle)) {
      depotLabels.set(dKey, rawTitle.replace(DEPOT_SUFFIX_RE, '').trim() || rawTitle);
    }
  }
  const availableDepots = [...depotLabels.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => naturalCompare(a.label, b.label));

  const normalizedFilter =
    depotFilterKey && depotFilterKey.toUpperCase() !== 'ALL'
      ? normalizeDepotGroupKey(depotFilterKey)
      : 'ALL';

  const scopedEntries =
    normalizedFilter === 'ALL'
      ? baseEntries
      : baseEntries.filter((e) => {
          const rawDepot = e.depot || e.zone;
          if (splitDepotTokens(rawDepot).includes(normalizedFilter)) return true;
          if (isDepotLeaderDesignation(e.designation)) {
            if (isWildcardDepotValue(rawDepot)) return true;
            const eSubHint = inferSubRegionHint(e.area, rawDepot);
            if (eSubHint && eSubHint === normalizedFilter) return true;
          }
          return false;
        });

  const depotDisplayName =
    normalizedFilter === 'ALL'
      ? availableDepots.length === 1
        ? availableDepots[0].label
        : availableDepots.some((d) => d.key === 'rangpur')
          ? 'Rangpur'
          : 'All Depots'
      : depotLabels.get(normalizedFilter) || depotFilterKey;

  // Count pending submissions within filtered entries
  let pendingCount = 0;
  let pendingAmount = 0;
  for (const e of scopedEntries) {
    for (const sub of e.matchedSubs) {
      if ((sub.approvalStatus || '').toUpperCase() === 'PENDING') {
        pendingCount += 1;
        pendingAmount += Math.max(0, Number(sub.amount) || 0);
      }
    }
  }

  // Classify role tier per entry for hierarchical report table
  const mpoAreaKeys = new Set<string>();
  for (const e of scopedEntries) {
    if (
      !isAmDesignation(e.designation) &&
      !isAsmDesignation(e.designation) &&
      !isRscDesignation(e.designation) &&
      !isRsmDesignation(e.designation)
    ) {
      const aKey = normalizeText(e.area).toLowerCase();
      if (aKey) mpoAreaKeys.add(aKey);
    }
  }

  const getTierForSheet = (e: BaseEntry): 'region_leader' | 'area_leader' | 'member' => {
    if (isAsmDesignation(e.designation) || isRsmDesignation(e.designation)) {
      return 'region_leader';
    }
    if (isRscDesignation(e.designation)) {
      const aKey = normalizeText(e.area).toLowerCase();
      return aKey && mpoAreaKeys.has(aKey) ? 'area_leader' : 'region_leader';
    }
    if (isAmDesignation(e.designation)) {
      return 'area_leader';
    }
    return 'member';
  };

  const regionLeaders: BaseEntry[] = [];
  const areaLeaders: BaseEntry[] = [];
  const memberEntries: BaseEntry[] = [];

  for (const e of scopedEntries) {
    const kind = getTierForSheet(e);
    if (kind === 'region_leader') regionLeaders.push(e);
    else if (kind === 'area_leader') areaLeaders.push(e);
    else memberEntries.push(e);
  }

  // Group memberEntries into areas, linking each area to its Area Leader
  interface AreaBlock {
    areaKey: string;
    areaLabel: string;
    regionHint: string;
    leader: BaseEntry | null;
    members: BaseEntry[];
    memberRows: DepotDetailEmployeeRow[];
    subtotalRow: DepotDetailEmployeeRow;
  }

  const areaBuckets = new Map<
    string,
    { areaLabel: string; leaders: BaseEntry[]; members: BaseEntry[] }
  >();

  const ensureBucket = (rawArea: string) => {
    const clean = normalizeText(rawArea);
    const key = clean.toLowerCase() || '__unassigned__';
    if (!areaBuckets.has(key)) {
      areaBuckets.set(key, {
        areaLabel: clean || 'Unassigned',
        leaders: [],
        members: [],
      });
    }
    return areaBuckets.get(key)!;
  };

  for (const al of areaLeaders) {
    ensureBucket(al.area).leaders.push(al);
  }
  for (const mem of memberEntries) {
    ensureBucket(mem.area).members.push(mem);
  }

  const toMemberRow = (e: BaseEntry, regionName: string): DepotDetailEmployeeRow => {
    const total = e.openingBalance + e.sales;
    const duesBalance =
      total - e.returnAmt - e.salaryAmt - e.settlementAmt - e.othersAmt - e.bankCollection;
    return {
      rowKey: `mem:${e.memberId}`,
      rowKind: 'member',
      memberId: e.memberId,
      code: e.code,
      name: e.name,
      designation: e.designation || 'MPO',
      area: e.area,
      regionName,
      depot: e.depot,
      openingBalance: e.openingBalance,
      carriedOpeningBalance: e.carriedOpening,
      sales: e.sales,
      total,
      returnAmt: e.returnAmt,
      salaryAmt: e.salaryAmt,
      settlementAmt: e.settlementAmt,
      othersAmt: e.othersAmt,
      bankCollection: e.bankCollection,
      rawBankCollection: e.rawBankCollection,
      sentToPriorDues: e.sentToPriorDues,
      receivedFromLaterMonths: e.receivedFromLaterMonths,
      duesBalance,
      dailyAmounts: { ...e.dailyAmounts },
    };
  };

  const resolveRegionNameForArea = (areaLabel: string, entries: BaseEntry[]): string => {
    const sampleZone = entries.map((x) => normalizeText(x.zone || x.depot)).find(Boolean) || '';
    const hint = inferSubRegionHint(areaLabel, sampleZone);
    if (hint) {
      const matchedRL = regionLeaders.find((rl) => {
        const rlArea = normalizeText(rl.area).toLowerCase();
        const rlZone = normalizeDepotGroupKey(rl.zone || rl.depot);
        return rlArea === hint || rlZone === hint;
      });
      if (matchedRL) return normalizeText(matchedRL.area || matchedRL.depot || hint);
      return hint.charAt(0).toUpperCase() + hint.slice(1);
    }
    return sampleZone || depotDisplayName;
  };

  const areaBlocks: AreaBlock[] = [];
  for (const [areaKey, bucket] of areaBuckets.entries()) {
    const sortedMembers = [...bucket.members].sort((a, b) =>
      naturalCompare(a.code || a.name, b.code || b.name)
    );
    const sortedLeaders = [...bucket.leaders].sort((a, b) =>
      naturalCompare(a.code || a.name, b.code || b.name)
    );
    const primaryLeader = sortedLeaders[0] || null;
    const extraLeaders = sortedLeaders.slice(1);
    const allInArea = [...sortedMembers, ...sortedLeaders];
    const regionName = resolveRegionNameForArea(bucket.areaLabel, allInArea);
    const regionHint = regionName.toLowerCase();

    // Extra area leaders (if an area has >1) render right before subtotal so totals never miss a row
    const memberRows = [...sortedMembers, ...extraLeaders].map((m) =>
      toMemberRow(m, regionName)
    );

    const leaderRow = primaryLeader ? toMemberRow(primaryLeader, regionName) : null;
    const sumSource = leaderRow ? [...memberRows, leaderRow] : [...memberRows];

    const mpoOpeningBalance = memberRows.reduce((a, r) => a + r.openingBalance, 0);
    const leaderOwnOpening = primaryLeader && leaderRow ? leaderRow.openingBalance : 0;
    const openingBalance = mpoOpeningBalance + leaderOwnOpening;

    const mpoSalesSum = memberRows.reduce((a, r) => a + r.sales, 0);
    const sales = mpoSalesSum > 0 ? mpoSalesSum : leaderRow?.sales || 0;
    const total = openingBalance + sales;
    const returnAmt = sumSource.reduce((a, r) => a + r.returnAmt, 0);
    const salaryAmt = sumSource.reduce((a, r) => a + r.salaryAmt, 0);
    const settlementAmt = sumSource.reduce((a, r) => a + r.settlementAmt, 0);
    const othersAmt = sumSource.reduce((a, r) => a + r.othersAmt, 0);
    const bankCollection = sumSource.reduce((a, r) => a + r.bankCollection, 0);
    const rawBankCollection = sumSource.reduce(
      (a, r) => a + (r.rawBankCollection ?? r.bankCollection),
      0
    );
    const sentToPriorDues = sumSource.reduce((a, r) => a + (r.sentToPriorDues || 0), 0);
    const receivedFromLaterMonths = sumSource.reduce(
      (a, r) => a + (r.receivedFromLaterMonths || 0),
      0
    );
    const duesBalance =
      total - returnAmt - salaryAmt - settlementAmt - othersAmt - bankCollection;

    const subtotalRow: DepotDetailEmployeeRow = {
      rowKey: `area_sub:${areaKey}:${primaryLeader?.memberId || 'auto'}`,
      rowKind: 'area_subtotal',
      memberId: primaryLeader?.memberId || `area_${areaKey}`,
      code: primaryLeader?.code || '',
      name: primaryLeader?.name || `${bucket.areaLabel} Total`,
      designation: primaryLeader?.designation || 'AM',
      area: primaryLeader?.area || bucket.areaLabel,
      regionName,
      depot: primaryLeader?.depot || depotDisplayName,
      openingBalance,
      sales,
      total,
      returnAmt,
      salaryAmt,
      settlementAmt,
      othersAmt,
      bankCollection,
      rawBankCollection,
      sentToPriorDues,
      receivedFromLaterMonths,
      duesBalance,
      dailyAmounts: sumDailyMaps(sumSource),
    };

    areaBlocks.push({
      areaKey,
      areaLabel: bucket.areaLabel,
      regionHint,
      leader: primaryLeader,
      members: sortedMembers,
      memberRows,
      subtotalRow,
    });
  }

  // Sort areaBlocks naturally, keeping Rangpur areas -> Gaibandha areas -> other areas coherent
  areaBlocks.sort((a, b) => naturalCompare(a.areaLabel, b.areaLabel));

  const sortedRegionLeaders = [...regionLeaders].sort((a, b) =>
    naturalCompare(a.code || a.name, b.code || b.name)
  );

  // Discover dedicated region/sub-region keys claimed by region leaders so e.g. Gaibandha & Rangpur stay cleanly separated
  const dedicatedLeaderRegionKeys = new Set<string>();
  for (const rl of sortedRegionLeaders) {
    splitDepotTokens(rl.depot || rl.zone).forEach((k) => dedicatedLeaderRegionKeys.add(k));
    const rlAreaLower = normalizeText(rl.area).toLowerCase();
    if (rlAreaLower) {
      const hint = inferSubRegionHint(rl.area, rl.depot || rl.zone);
      if (hint) dedicatedLeaderRegionKeys.add(hint);
    }
  }

  const regionLeaderMatchesBlock = (rl: BaseEntry, blk: AreaBlock): boolean => {
    const rlArea = normalizeText(rl.area).toLowerCase();
    const rlDepotRaw = rl.depot || rl.zone;
    const rlDepotKeys = splitDepotTokens(rlDepotRaw);
    const rlWildcard = isWildcardDepotValue(rlDepotRaw);
    const blkDepotKey = normalizeDepotGroupKey(blk.subtotalRow.depot);
    const blkRegionHint = blk.regionHint;
    const blkAreaLower = blk.areaLabel.toLowerCase();

    if (
      rlArea &&
      !rlDepotKeys.includes(rlArea) &&
      rlArea !== 'head' &&
      rlArea !== 'head office'
    ) {
      const rlAreaHint = inferSubRegionHint(rl.area, rlDepotRaw);
      return (
        blk.areaKey === rlArea ||
        blkRegionHint === rlArea ||
        blkAreaLower.includes(rlArea) ||
        (Boolean(rlAreaHint) && blkRegionHint === rlAreaHint)
      );
    }

    if (rlWildcard || rlDepotKeys.length === 0) {
      return areaBlocks.length > 0;
    }

    if (rlDepotKeys.includes(blkRegionHint)) {
      return true;
    }

    if (blkDepotKey && rlDepotKeys.includes(blkDepotKey)) {
      if (
        blkRegionHint &&
        blkRegionHint !== blkDepotKey &&
        dedicatedLeaderRegionKeys.has(blkRegionHint) &&
        !rlDepotKeys.includes(blkRegionHint)
      ) {
        return false;
      }
      return true;
    }

    return false;
  };

  // Group every AreaBlock ONCE into its depot/region section so blocks never duplicate in the sheet
  const blockSections = new Map<string, AreaBlock[]>();
  const blockSectionOrder: string[] = [];
  const blockToSectionKey = new Map<string, string>();
  for (const blk of areaBlocks) {
    const blkDepotKey = normalizeDepotGroupKey(blk.subtotalRow.depot);
    const sectionKey =
      (blk.regionHint && dedicatedLeaderRegionKeys.has(blk.regionHint)
        ? blk.regionHint
        : blkDepotKey || blk.regionHint) || '__standalone__';
    if (!blockSections.has(sectionKey)) {
      blockSections.set(sectionKey, []);
      blockSectionOrder.push(sectionKey);
    }
    blockSections.get(sectionKey)!.push(blk);
    blockToSectionKey.set(blk.areaKey, sectionKey);
  }
  blockSectionOrder.sort((a, b) => naturalCompare(a, b));

  // Match every region leader (Nikhil Chandra Dey, Md.Nowshad Ali, Harun Or Rashid, joint rows, etc.)
  // to all matching AreaBlocks in their depot/region so EVERY leader gets live updated depot-wise dues
  const regionLeaderEntries = sortedRegionLeaders.map((rl) => {
    const matchedBlocks = areaBlocks.filter((blk) => regionLeaderMatchesBlock(rl, blk));
    const matchedSectionKeys = [
      ...new Set(matchedBlocks.map((b) => blockToSectionKey.get(b.areaKey) || '__standalone__')),
    ];
    const regionLabel = normalizeText(rl.area || rl.depot || rl.zone || depotDisplayName);
    const rlSelf = toMemberRow(rl, regionLabel);
    const subRows = matchedBlocks.map((b) => b.subtotalRow);
    const sumSource = [...subRows, rlSelf];

    const subOpeningBalance = subRows.reduce((a, r) => a + r.openingBalance, 0);
    const rlOwnOpening = rlSelf.openingBalance;
    const openingBalance = subOpeningBalance + rlOwnOpening;

    const subSalesSum = subRows.reduce((a, r) => a + r.sales, 0);
    const sales = subSalesSum > 0 ? subSalesSum : rlSelf.sales;
    const total = openingBalance + sales;
    const returnAmt = sumSource.reduce((a, r) => a + r.returnAmt, 0);
    const salaryAmt = sumSource.reduce((a, r) => a + r.salaryAmt, 0);
    const settlementAmt = sumSource.reduce((a, r) => a + r.settlementAmt, 0);
    const othersAmt = sumSource.reduce((a, r) => a + r.othersAmt, 0);
    const bankCollection = sumSource.reduce((a, r) => a + r.bankCollection, 0);
    const rawBankCollection = sumSource.reduce(
      (a, r) => a + (r.rawBankCollection ?? r.bankCollection),
      0
    );
    const sentToPriorDues = sumSource.reduce((a, r) => a + (r.sentToPriorDues || 0), 0);
    const receivedFromLaterMonths = sumSource.reduce(
      (a, r) => a + (r.receivedFromLaterMonths || 0),
      0
    );
    const duesBalance =
      total - returnAmt - salaryAmt - settlementAmt - othersAmt - bankCollection;

    const regionSubtotalRow: DepotDetailEmployeeRow = {
      rowKey: `region_sub:${rl.memberId}`,
      rowKind: 'region_subtotal',
      memberId: rl.memberId,
      code: rl.code,
      name: rl.name,
      designation: rl.designation || 'ASM',
      area: regionLabel,
      regionName: regionLabel,
      depot: rl.depot || depotDisplayName,
      openingBalance,
      sales,
      total,
      returnAmt,
      salaryAmt,
      settlementAmt,
      othersAmt,
      bankCollection,
      rawBankCollection,
      sentToPriorDues,
      receivedFromLaterMonths,
      duesBalance,
      dailyAmounts: sumDailyMaps(sumSource),
    };

    return {
      rl,
      matchedBlocks,
      matchedSectionKeys,
      regionSubtotalRow,
    };
  });

  const finalRows: DepotDetailEmployeeRow[] = [];
  const regionSummaryRows: DepotDetailEmployeeRow[] = [];
  const emittedLeaderIds = new Set<string>();

  for (const sectionKey of blockSectionOrder) {
    const blocks = blockSections.get(sectionKey) || [];
    for (const blk of blocks) {
      finalRows.push(...blk.memberRows, blk.subtotalRow);
    }

    const sectionLeaders = regionLeaderEntries.filter(
      (entry) =>
        !emittedLeaderIds.has(entry.rl.memberId) &&
        entry.matchedSectionKeys.length === 1 &&
        entry.matchedSectionKeys[0] === sectionKey
    );
    for (const entry of sectionLeaders) {
      emittedLeaderIds.add(entry.rl.memberId);
      finalRows.push(entry.regionSubtotalRow);
      regionSummaryRows.push(entry.regionSubtotalRow);
    }

    if (sectionLeaders.length === 0) {
      const hasMultiSectionCovering = regionLeaderEntries.some((entry) =>
        entry.matchedSectionKeys.includes(sectionKey)
      );
      if (!hasMultiSectionCovering) {
        for (const blk of blocks) {
          regionSummaryRows.push(blk.subtotalRow);
        }
      }
    }
  }

  for (const entry of regionLeaderEntries) {
    if (emittedLeaderIds.has(entry.rl.memberId)) continue;
    emittedLeaderIds.add(entry.rl.memberId);
    finalRows.push(entry.regionSubtotalRow);
    regionSummaryRows.push(entry.regionSubtotalRow);
  }

  // Build code/memberId lookup map so Sheet 3 rows use resolved Code, Profile Name, and Region Name
  const entryLookupByMemberId = new Map<string, { code: string; name: string; region: string }>();
  const entryLookupByCode = new Map<string, { code: string; name: string; region: string }>();
  for (const row of finalRows) {
    const resolved = {
      code: row.code,
      name: row.name,
      region: row.regionName || depotDisplayName,
    };
    if (row.rowKind === 'member') {
      entryLookupByMemberId.set(row.memberId, resolved);
      if (row.code) {
        entryLookupByCode.set(normalizeCodeKey(row.code), resolved);
      }
    }
  }
  for (const row of finalRows) {
    if (row.rowKind !== 'member') {
      const resolved = {
        code: row.code,
        name: row.name,
        region: row.regionName || depotDisplayName,
      };
      if (!entryLookupByMemberId.has(row.memberId)) {
        entryLookupByMemberId.set(row.memberId, resolved);
      }
      if (row.code && !entryLookupByCode.has(normalizeCodeKey(row.code))) {
        entryLookupByCode.set(normalizeCodeKey(row.code), resolved);
      }
    }
  }

  // Build Sheet 3 Date-wise Bank Collection rows from all non-rejected subs in scopedEntries
  const activeSubsAll: Array<{ sub: MemberTakaJoma; entry: BaseEntry }> = [];
  const seenSubKeys = new Set<string>();
  for (const entry of scopedEntries) {
    for (const sub of entry.matchedSubs) {
      if (seenSubKeys.has(sub.id)) continue;
      if ((sub.approvalStatus || 'APPROVED').toUpperCase() === 'REJECTED') continue;
      seenSubKeys.add(sub.id);
      activeSubsAll.push({ sub, entry });
    }
  }

  activeSubsAll.sort((a, b) => {
    const da = normalizeIsoDate(a.sub.date) || todayIso();
    const db = normalizeIsoDate(b.sub.date) || todayIso();
    if (da !== db) return da.localeCompare(db);
    const ca = normalizeText(a.sub.code || a.entry.code);
    const cb = normalizeText(b.sub.code || b.entry.code);
    const codeDiff = compareTextBlanksLast(ca, cb);
    if (codeDiff !== 0) return codeDiff;
    return (a.sub.createdAtMs || 0) - (b.sub.createdAtMs || 0);
  });

  const uniqueIsoDates = new Set<string>();
  let bandIndex = -1;
  let lastDate = '';
  const dateLogRows: DepotDetailDateLogRow[] = activeSubsAll.map(({ sub, entry }) => {
    const iso = normalizeIsoDate(sub.date) || todayIso();
    uniqueIsoDates.add(iso);
    const showDateLabel = iso !== lastDate;
    if (showDateLabel) {
      bandIndex += 1;
      lastDate = iso;
    }
    const ck = normalizeCodeKey(sub.code || entry.code);
    const info =
      (ck ? entryLookupByCode.get(ck) : undefined) ||
      entryLookupByMemberId.get(entry.memberId);

    const bankLabel = makeBankBranchLabel(sub);
    const noteRaw = normalizeText(sub.note);
    const remarks =
      noteRaw &&
      noteRaw.toLowerCase() !== 'admin entry' &&
      noteRaw.toLowerCase() !== 'verified photo slip' &&
      bankLabel !== noteRaw
        ? noteRaw
        : '';

    const normalizedStatus = (sub.approvalStatus || 'APPROVED').toUpperCase() as
      | 'PENDING'
      | 'APPROVED'
      | 'REJECTED';

    return {
      id: sub.id,
      isoDate: iso,
      displayDate: formatSlashDate(iso),
      bankAndBranch: bankLabel,
      regionName: info?.region || entry.zone || entry.depot || depotDisplayName,
      amount: Math.max(0, Number(sub.amount) || 0),
      code: info?.code || sub.code || entry.code || '',
      profile: info?.name || sub.name || entry.name || '-',
      remarks,
      approvalStatus: normalizedStatus,
      bandIndex,
      showDateLabel,
    };
  });

  // Sort Sheet 2 date columns chronologically
  const dateColumns: DepotDetailDateColumn[] = [...uniqueIsoDates]
    .sort((a, b) => a.localeCompare(b))
    .map((isoDate) => ({
      isoDate,
      label: formatShortDayMonth(isoDate),
    }));

  // Grand Total = MPOs total only (excluding AM/ASM/RSM/RSC/DA/non-MPO rows)
  const memberRowsOnly = finalRows.filter((r) => r.rowKind === 'member');
  const hasExplicitMpoInReport = memberRowsOnly.some((r) => isMpoDesignation(r.designation));
  const hasHierarchyInReport =
    hasExplicitMpoInReport || finalRows.some((r) => r.rowKind !== 'member');
  const mpoGrandRows = selectMpoOnlyTarget(
    memberRowsOnly,
    hasExplicitMpoInReport,
    hasHierarchyInReport
  );

  const allDateTotals = sumDailyMaps(mpoGrandRows);
  const grandTotalCollection = mpoGrandRows.reduce((a, r) => a + r.bankCollection, 0);
  const totalOpeningBalance = mpoGrandRows.reduce((a, r) => a + r.openingBalance, 0);
  const totalSales = mpoGrandRows.reduce((a, r) => a + r.sales, 0);
  const totalCombined = mpoGrandRows.reduce((a, r) => a + r.total, 0);
  const totalReturn = mpoGrandRows.reduce((a, r) => a + r.returnAmt, 0);
  const totalSalary = mpoGrandRows.reduce((a, r) => a + r.salaryAmt, 0);
  const totalSettlement = mpoGrandRows.reduce((a, r) => a + r.settlementAmt, 0);
  const totalOthers = mpoGrandRows.reduce((a, r) => a + r.othersAmt, 0);
  const totalDuesBalance = mpoGrandRows.reduce((a, r) => a + r.duesBalance, 0);

  const rangePeriodLabel = normalizedRange
    ? normalizedRange.start === normalizedRange.end
      ? formatShortDayMonthYear(normalizedRange.start)
      : `${formatShortDayMonthYear(normalizedRange.start)} - ${formatShortDayMonthYear(normalizedRange.end)}`
    : null;

  return {
    depotKey: normalizedFilter,
    depotDisplayName,
    periodTitle:
      rangePeriodLabel ||
      (scope === 'selected_month' ? formatDisplayMonth(selectedMonth) : 'All Time'),
    shortPeriodTitle:
      rangePeriodLabel ||
      (scope === 'selected_month' ? formatShortMonthYearLabel(selectedMonth) : 'All Time'),
    rows: finalRows,
    regionSummaryRows,
    dateColumns,
    allDateTotals,
    grandTotalCollection,
    totalOpeningBalance,
    totalSales,
    totalCombined,
    totalReturn,
    totalSalary,
    totalSettlement,
    totalOthers,
    totalDuesBalance,
    dateLogRows,
    pendingCount,
    pendingAmount,
    availableDepots,
  };
}

