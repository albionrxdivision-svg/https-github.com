import { ALL_BANKS, MOBILE_BANKING_OPTIONS, WEBSITE_BASE_URL } from '../data/bankDirectory';
import {
  AccountChannelTotal,
  AccountType,
  AccountTypeSummary,
  AccountsBreakdownSummary,
  AreaManagerRoleFilter,
  AsmNameScope,
  DaAreaCommissionSummary,
  DaMpoCommissionRow,
  DayWiseDepositSummary,
  DepotNetSummary,
  GroupedReportRow,
  HisabTransaction,
  Member,
  MemberSalesDuesSummary,
  MemberTakaJoma,
  MonthlySalesRecord,
  ReportScope,
  ReportTotals,
} from '../types/depot';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentYearMonth(): string {
  return todayIso().slice(0, 7);
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = (yearMonth || currentYearMonth()).split('-');
  const y = Number.parseInt(yStr, 10) || new Date().getFullYear();
  const m = Number.parseInt(mStr, 10) || 1;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatTaka(val: number): string {
  const num = Number(val) || 0;
  const sign = num < 0 ? '-' : '';
  return `${sign}৳${Math.round(Math.abs(num)).toLocaleString('en-IN')}`;
}

export function formatDisplayDate(isoDate: string): string {
  const parts = (isoDate || '').split('-');
  if (parts.length !== 3) return isoDate || '-';
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return isoDate;
  return `${day} ${SHORT_MONTHS[monthIdx]} ${parts[0]}`;
}

export function formatDisplayMonth(yearMonth: string): string {
  const parts = (yearMonth || '').split('-');
  if (parts.length !== 2) return yearMonth || '-';
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return yearMonth;
  return `${FULL_MONTHS[monthIdx]} ${parts[0]}`;
}

export function sanitizeId(raw: string): string {
  return (
    String(raw || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128) || `item_${Date.now()}`
  );
}

export function normalizeText(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function buildWebsiteMemberUrl(memberCode = ''): string {
  const base =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/`
      : WEBSITE_BASE_URL;
  const clean = memberCode.trim();
  return clean ? `${base}?member=${encodeURIComponent(clean)}` : base;
}

export function isMpoDesignation(desig = ''): boolean {
  const d = normalizeText(desig).toLowerCase();
  return /\bm\.?p\.?o\b/.test(d) || d.includes('mpo') || d.includes('medical promotion');
}

export function isAsmDesignation(desig = ''): boolean {
  const d = normalizeText(desig).toLowerCase();
  return (
    /\ba\.?s\.?m\b/.test(d) ||
    d === 'asm' ||
    d.includes('asm') ||
    d.includes('assistant sales manager') ||
    d.includes('area sales manager')
  );
}

export function isRscDesignation(desig = ''): boolean {
  const d = normalizeText(desig).toLowerCase();
  return /\br\.?s\.?c\b/.test(d) || d === 'rsc' || d.includes('rsc') || d.includes('coordinator');
}

export function isAmDesignation(desig = ''): boolean {
  const d = normalizeText(desig).toLowerCase();
  if (!d || isAsmDesignation(d)) return false;
  return /\ba\.?m\b/.test(d) || d === 'am' || d.includes('area manager');
}

export function isRsmDesignation(desig = ''): boolean {
  const d = normalizeText(desig).toLowerCase();
  if (!d || isRscDesignation(d)) return false;
  return (
    /\br\.?s\.?m\b/.test(d) ||
    /\br\.?m\b/.test(d) ||
    d === 'rm' ||
    d === 'rsm' ||
    d.includes('region manager') ||
    d.includes('regional')
  );
}

export function isDaDesignation(desig = ''): boolean {
  const d = normalizeText(desig.replace(/[_-]+/g, ' ')).toLowerCase();
  if (!d) return false;
  return /\b(d\.?a|delivery\s*(?:man|assistant)|deliveryman)\b/i.test(d);
}

export function isDistributionMember(member: Member): boolean {
  return (
    String(member.memberCategory || '').trim().toLowerCase() === 'distribution' ||
    isDaDesignation(member.designation)
  );
}

function teamSectionRank(desig: string): number {
  return isAsmDesignation(desig) || isRscDesignation(desig) || isRsmDesignation(desig) ? 1 : 0;
}

function areaRoleRank(desig: string): number {
  if (isMpoDesignation(desig)) return 0;
  if (isAmDesignation(desig)) return 2;
  return 1;
}

function depotBottomRoleRank(desig: string): number {
  if (isAsmDesignation(desig)) return 0;
  if (isRscDesignation(desig)) return 1;
  if (isRsmDesignation(desig)) return 2;
  return 3;
}

export function compareMembersByHierarchy(a: Member, b: Member): number {
  const secA = teamSectionRank(a.designation || '');
  const secB = teamSectionRank(b.designation || '');
  if (secA !== secB) return secA - secB;

  if (secA === 0) {
    const areaA = normalizeText(a.area).toLowerCase();
    const areaB = normalizeText(b.area).toLowerCase();
    if (!areaA !== !areaB) return !areaA ? 1 : -1;
    const areaCmp = areaA.localeCompare(areaB);
    if (areaCmp !== 0) return areaCmp;
    const roleCmp = areaRoleRank(a.designation || '') - areaRoleRank(b.designation || '');
    if (roleCmp !== 0) return roleCmp;
  } else {
    const depotA = normalizeText(a.depot).toLowerCase();
    const depotB = normalizeText(b.depot).toLowerCase();
    if (!depotA !== !depotB) return !depotA ? 1 : -1;
    const depotCmp = depotA.localeCompare(depotB);
    if (depotCmp !== 0) return depotCmp;
    const roleCmp = depotBottomRoleRank(a.designation || '') - depotBottomRoleRank(b.designation || '');
    if (roleCmp !== 0) return roleCmp;
  }

  const nameCmp = normalizeText(a.name).toLowerCase().localeCompare(normalizeText(b.name).toLowerCase());
  if (nameCmp !== 0) return nameCmp;
  return (a.code || '').trim().toLowerCase().localeCompare((b.code || '').trim().toLowerCase());
}

export function compareSummaryByHierarchy(a: MemberSalesDuesSummary, b: MemberSalesDuesSummary): number {
  return compareMembersByHierarchy(
    {
      id: a.memberId,
      name: a.name,
      designation: a.designation,
      phone: a.phone,
      depot: a.depot,
      code: a.code,
      area: a.area,
    },
    {
      id: b.memberId,
      name: b.name,
      designation: b.designation,
      phone: b.phone,
      depot: b.depot,
      code: b.code,
      area: b.area,
    }
  );
}

export function matchesSalesRecord(record: MonthlySalesRecord, memberCode: string, memberName: string): boolean {
  const cleanCode = memberCode.trim().toLowerCase();
  const cleanName = normalizeText(memberName).toLowerCase();
  const recCode = (record.code || '').trim().toLowerCase();
  const recName = normalizeText(record.name).toLowerCase();
  const codeMatch = Boolean(cleanCode && recCode === cleanCode);
  const nameMatch = Boolean(cleanName && recName === cleanName);
  return codeMatch || nameMatch;
}

export function matchesSubmissionToMember(entry: MemberTakaJoma, member: Member): boolean {
  if (member.id && entry.memberId === member.id) return true;
  const allowFallback = !entry.memberId || entry.memberId === 'admin_manual';
  if (!allowFallback) return false;
  const mCode = (member.code || '').trim().toLowerCase();
  const eCode = (entry.code || '').trim().toLowerCase();
  if (mCode && eCode === mCode) return true;
  const mName = normalizeText(member.name).toLowerCase();
  const eName = normalizeText(entry.name).toLowerCase();
  return Boolean(mName && eName === mName);
}

export function calculateMemberSummary(
  member: Member,
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope = 'selected_month'
): MemberSalesDuesSummary {
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;
  const scopedSubs =
    scope === 'selected_month' && selectedMonth
      ? submissions.filter((d) => !d.date || d.date.startsWith(selectedMonth))
      : submissions;

  const matchedSales = scopedSales.filter((r) => matchesSalesRecord(r, member.code, member.name));
  const uploadedTpSales = matchedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpSales) || 0), 0);
  const uploadedTpPlusVat = matchedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0);
  const manualSales = scope === 'all_time' ? Math.max(0, Number(member.salesAmount) || 0) : 0;
  const totalSales = uploadedTpPlusVat + manualSales;

  const matchedSubs = scopedSubs.filter((d) => matchesSubmissionToMember(d, member));
  const approvedEntries = matchedSubs.filter((d) => (d.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED');
  const pendingEntries = matchedSubs.filter((d) => (d.approvalStatus || '').toUpperCase() === 'PENDING');
  const rejectedEntries = matchedSubs.filter((d) => (d.approvalStatus || '').toUpperCase() === 'REJECTED');

  const approvedJoma = approvedEntries.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0);
  const pendingJoma = pendingEntries.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0);
  const rejectedJoma = rejectedEntries.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0);

  return {
    memberId: member.id,
    name: member.name,
    code: member.code,
    depot: member.depot,
    area: member.area,
    designation: member.designation,
    phone: member.phone || '',
    isActive: member.active ?? member.isActive ?? true,
    memberCategory: isDistributionMember(member) ? 'distribution' : 'sales',
    uploadedTpSales,
    uploadedTpPlusVat,
    manualSales,
    totalSales,
    approvedJoma,
    pendingJoma,
    rejectedJoma,
    dues: Math.max(0, totalSales - approvedJoma),
    advance: Math.max(0, approvedJoma - totalSales),
    approvedCount: approvedEntries.length,
    pendingCount: pendingEntries.length,
  };
}

export function calculateDepotNetSummary(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope = 'selected_month'
): DepotNetSummary {
  const salesMembers = members.filter((m) => !isDistributionMember(m));
  const summaries = salesMembers.map((m) =>
    calculateMemberSummary(m, monthlySales, submissions, selectedMonth, scope)
  );
  const scopedSubs =
    scope === 'selected_month' && selectedMonth
      ? submissions.filter((d) => !d.date || d.date.startsWith(selectedMonth))
      : submissions;
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;

  const approvedEntries = scopedSubs.filter((d) => (d.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED');
  const pendingEntries = scopedSubs.filter((d) => (d.approvalStatus || '').toUpperCase() === 'PENDING');

  const totalDeposits = approvedEntries.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0);
  const pendingDeposits = pendingEntries.reduce((acc, d) => acc + Math.max(0, Number(d.amount) || 0), 0);
  const totalDues = summaries.reduce((acc, s) => acc + s.dues, 0);

  const hasExplicitMpo = salesMembers.some((m) => isMpoDesignation(m.designation));
  const hasAnyHierarchyRole = salesMembers.some(
    (m) =>
      isMpoDesignation(m.designation) ||
      isAmDesignation(m.designation) ||
      isAsmDesignation(m.designation) ||
      isRscDesignation(m.designation) ||
      isRsmDesignation(m.designation)
  );

  let allMpoTpPlusVatSales = 0;
  if (hasExplicitMpo) {
    const mpoIds = new Set(salesMembers.filter((m) => isMpoDesignation(m.designation)).map((m) => m.id));
    allMpoTpPlusVatSales = summaries
      .filter((s) => mpoIds.has(s.memberId))
      .reduce((acc, s) => acc + Math.max(0, s.totalSales), 0);
  } else if (hasAnyHierarchyRole) {
    const managerIds = new Set(
      salesMembers
        .filter(
          (m) =>
            isAmDesignation(m.designation) ||
            isAsmDesignation(m.designation) ||
            isRscDesignation(m.designation) ||
            isRsmDesignation(m.designation)
        )
        .map((m) => m.id)
    );
    allMpoTpPlusVatSales = summaries
      .filter((s) => !managerIds.has(s.memberId))
      .reduce((acc, s) => acc + Math.max(0, s.totalSales), 0);
  } else {
    allMpoTpPlusVatSales =
      scopedSales.reduce((acc, s) => acc + Math.max(0, Number(s.tpPlusVat) || 0), 0) +
      (scope === 'all_time' ? salesMembers.reduce((acc, m) => acc + Math.max(0, Number(m.salesAmount) || 0), 0) : 0);
  }

  return {
    totalDeposits,
    pendingDeposits,
    totalSales: allMpoTpPlusVatSales,
    totalDues,
    netBalance: allMpoTpPlusVatSales,
    approvedDepositCount: approvedEntries.length,
    salesRecordCount: scopedSales.length,
  };
}

export function buildAllDaSummaries(
  allMembers: Member[],
  monthlySales: MonthlySalesRecord[],
  selectedMonth: string,
  scope: ReportScope = 'selected_month'
): DaAreaCommissionSummary[] {
  const daMembers = [...allMembers]
    .filter((m) => isDaDesignation(m.designation) || String(m.memberCategory || '').toLowerCase() === 'distribution')
    .sort(compareMembersByHierarchy);

  const salesDirectory = allMembers.filter((m) => !isDistributionMember(m));
  const scopedSales =
    scope === 'selected_month' && selectedMonth
      ? monthlySales.filter((s) => s.yearMonth === selectedMonth)
      : monthlySales;

  return daMembers.map((daMember) => {
    const cleanDaArea = normalizeText(daMember.area);
    const daAreaLower = cleanDaArea.toLowerCase();
    const daDepotLower = normalizeText(daMember.depot).toLowerCase();

    if (!daAreaLower) {
      return {
        daMember,
        area: '',
        mpoRows: [],
        totalMpoTpSales: 0,
        totalMpoTpPlusVatSales: 0,
        totalTwoPercentCommission: 0,
      };
    }

    const areaMatched = salesDirectory.filter((candidate) => {
      const candArea = normalizeText(candidate.area).toLowerCase();
      if (candArea !== daAreaLower) return false;
      if (!daDepotLower) return true;
      const candDepot = normalizeText(candidate.depot).toLowerCase();
      return !candDepot || candDepot === daDepotLower;
    });

    const explicitMpos = areaMatched.filter((m) => isMpoDesignation(m.designation));
    const targetMpos = (
      explicitMpos.length > 0
        ? explicitMpos
        : areaMatched.filter((m) => !isAmDesignation(m.designation) && !isAsmDesignation(m.designation) && !isRsmDesignation(m.designation))
    ).sort(compareMembersByHierarchy);

    const mpoRows: DaMpoCommissionRow[] = targetMpos.map((mpo) => {
      const summary = calculateMemberSummary(mpo, scopedSales, [], selectedMonth, scope);
      const tpPlusVatSales = Math.max(0, summary.totalSales);
      return {
        member: mpo,
        tpSales: Math.max(0, summary.uploadedTpSales),
        tpPlusVatSales,
        twoPercentAmount: tpPlusVatSales * 0.02,
      };
    });

    const totalMpoTpSales = mpoRows.reduce((acc, r) => acc + r.tpSales, 0);
    const totalMpoTpPlusVatSales = mpoRows.reduce((acc, r) => acc + r.tpPlusVatSales, 0);

    return {
      daMember,
      area: cleanDaArea,
      mpoRows,
      totalMpoTpSales,
      totalMpoTpPlusVatSales,
      totalTwoPercentCommission: totalMpoTpPlusVatSales * 0.02,
    };
  });
}

function matchKnownMobileBank(text: string): string | null {
  const lower = text.toLowerCase();
  for (const item of MOBILE_BANKING_OPTIONS) {
    if (lower.includes(item.enName.toLowerCase()) || lower.includes(item.shortCode.toLowerCase())) {
      return item.enName;
    }
  }
  if (lower.includes('bkash') || lower.includes('bikash')) return 'bKash';
  if (lower.includes('nagad') || lower.includes('nogod')) return 'Nagad';
  if (lower.includes('rocket')) return 'Rocket';
  if (lower.includes('upay')) return 'Upay';
  return null;
}

function matchKnownBank(text: string): string | null {
  const lower = text.toLowerCase();
  for (const bank of ALL_BANKS) {
    const base = bank.enName.replace(/\s+PLC$/i, '').replace(/\s+Ltd$/i, '').trim().toLowerCase();
    if (lower.includes(bank.enName.toLowerCase()) || (base.length >= 4 && lower.includes(base))) {
      return bank.enName;
    }
    if (bank.shortCode.length >= 3 && new RegExp(`\\b${bank.shortCode}\\b`, 'i').test(text)) {
      return bank.enName;
    }
  }
  return null;
}

export function classifyPaymentMethodLabel(rawName: string): { accountType: AccountType; channelLabel: string } {
  const cleaned = rawName.trim();
  const short = cleaned.split(' (')[0].trim();
  if (!cleaned || short.toLowerCase() === 'cash' || cleaned.toLowerCase().includes('cash') || cleaned.includes('ক্যাশ')) {
    return { accountType: 'cash', channelLabel: 'Cash' };
  }
  const mfs = matchKnownMobileBank(cleaned);
  if (mfs) return { accountType: 'mobile_bank', channelLabel: mfs };
  if (/mobile bank|mfs/i.test(cleaned)) {
    return { accountType: 'mobile_bank', channelLabel: short || 'Mobile Bank' };
  }
  const bank = matchKnownBank(cleaned);
  return { accountType: 'bank', channelLabel: bank || short || 'General Bank' };
}

export function buildAccountsBreakdown(
  transactions: HisabTransaction[],
  submissions: MemberTakaJoma[] = []
): AccountsBreakdownSummary {
  const subById = new Map(submissions.map((s) => [s.id, s]));
  const seenSubIds = new Set<string>();

  const makeTypeAcc = (accountType: AccountType, label: string): AccountTypeSummary => ({
    accountType,
    label,
    txCount: 0,
    income: 0,
    expense: 0,
    balance: 0,
  });

  const cashSummary = makeTypeAcc('cash', 'Cash');
  const mobileBankSummary = makeTypeAcc('mobile_bank', 'Mobile Banking');
  const bankSummary = makeTypeAcc('bank', 'Bank');

  const mobileMap = new Map<string, AccountChannelTotal>();
  const bankMap = new Map<string, AccountChannelTotal>();
  const allMethodMap = new Map<string, AccountChannelTotal>();

  const addChannel = (
    map: Map<string, AccountChannelTotal>,
    label: string,
    accountType: AccountType,
    isIncome: boolean,
    amt: number
  ) => {
    const existing = map.get(label) || { label, accountType, txCount: 0, income: 0, expense: 0, balance: 0 };
    existing.txCount += 1;
    if (isIncome) existing.income += amt;
    else existing.expense += amt;
    existing.balance = existing.income - existing.expense;
    map.set(label, existing);
  };

  for (const tx of transactions) {
    if (tx.id.startsWith('taka_joma_')) {
      seenSubIds.add(tx.id.replace('taka_joma_', ''));
    }
    const amt = Math.max(0, Number(tx.amount) || 0);
    const isIncome = (tx.type || 'income').toLowerCase() === 'income';
    const text = `${tx.note || ''} ${tx.category || ''}`;

    let resolved: { accountType: AccountType; channelLabel: string };
    if (tx.id.startsWith('taka_joma_')) {
      const sub = subById.get(tx.id.replace('taka_joma_', ''));
      if (sub?.bankName) {
        resolved = classifyPaymentMethodLabel(sub.bankName);
      } else {
        resolved = classifyPaymentMethodLabel(text);
      }
    } else if (tx.account === 'cash') {
      resolved = { accountType: 'cash', channelLabel: 'Cash' };
    } else if (tx.account === 'mobile_bank') {
      resolved = { accountType: 'mobile_bank', channelLabel: matchKnownMobileBank(text) || 'Mobile Bank' };
    } else {
      const matchedBank = matchKnownBank(text);
      if (matchedBank) resolved = { accountType: 'bank', channelLabel: matchedBank };
      else {
        const matchedMfs = matchKnownMobileBank(text);
        resolved = matchedMfs
          ? { accountType: 'mobile_bank', channelLabel: matchedMfs }
          : { accountType: 'bank', channelLabel: 'General Bank' };
      }
    }

    const target =
      resolved.accountType === 'cash'
        ? cashSummary
        : resolved.accountType === 'mobile_bank'
          ? mobileBankSummary
          : bankSummary;

    target.txCount += 1;
    if (isIncome) target.income += amt;
    else target.expense += amt;
    target.balance = target.income - target.expense;

    addChannel(allMethodMap, resolved.channelLabel, resolved.accountType, isIncome, amt);

    if (resolved.accountType === 'mobile_bank') {
      addChannel(mobileMap, resolved.channelLabel, 'mobile_bank', isIncome, amt);
    } else if (resolved.accountType === 'bank') {
      addChannel(bankMap, resolved.channelLabel, 'bank', isIncome, amt);
    }
  }

  for (const entry of submissions) {
    if ((entry.approvalStatus || 'APPROVED').toUpperCase() !== 'APPROVED' || seenSubIds.has(entry.id)) {
      continue;
    }
    const amt = Math.max(0, Number(entry.amount) || 0);
    const resolved = entry.bankName
      ? classifyPaymentMethodLabel(entry.bankName)
      : { accountType: 'cash' as AccountType, channelLabel: 'Cash' };
    const target =
      resolved.accountType === 'cash'
        ? cashSummary
        : resolved.accountType === 'mobile_bank'
          ? mobileBankSummary
          : bankSummary;
    target.txCount += 1;
    target.income += amt;
    target.balance = target.income - target.expense;

    addChannel(allMethodMap, resolved.channelLabel, resolved.accountType, true, amt);

    if (resolved.accountType === 'mobile_bank') {
      addChannel(mobileMap, resolved.channelLabel, 'mobile_bank', true, amt);
    } else if (resolved.accountType === 'bank') {
      addChannel(bankMap, resolved.channelLabel, 'bank', true, amt);
    }
  }

  const mobileBankChannels = [...mobileMap.values()].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  const bankWiseChannels = [...bankMap.values()].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  const paymentMethodTotals = [...allMethodMap.values()].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

  return {
    cashSummary,
    mobileBankSummary,
    bankSummary,
    mobileBankChannels,
    bankWiseChannels,
    paymentMethodTotals,
    totalAllBanksOnly: bankSummary.balance,
    totalMobileAndBanks: mobileBankSummary.balance + bankSummary.balance,
    totalIncome: cashSummary.income + mobileBankSummary.income + bankSummary.income,
    totalExpense: cashSummary.expense + mobileBankSummary.expense + bankSummary.expense,
    grandTotalBalance: cashSummary.balance + mobileBankSummary.balance + bankSummary.balance,
  };
}

function calcPercent(approved: number, tpPlusVat: number): number {
  if (tpPlusVat > 0) return Math.min(100, Math.max(0, Math.floor((approved / tpPlusVat) * 100)));
  return approved > 0 ? 100 : 0;
}

function aggregateReportGroup(
  key: string,
  title: string,
  leaderLabel: string,
  items: MemberSalesDuesSummary[]
): GroupedReportRow {
  const totalTpSales = items.reduce((acc, i) => acc + i.uploadedTpSales, 0);
  const totalTpPlusVat = items.reduce((acc, i) => acc + i.totalSales, 0);
  const approvedJoma = items.reduce((acc, i) => acc + i.approvedJoma, 0);
  const pendingJoma = items.reduce((acc, i) => acc + i.pendingJoma, 0);
  return {
    key,
    title,
    leaderLabel,
    memberCount: items.length,
    totalTpSales,
    totalTpPlusVat,
    approvedJoma,
    pendingJoma,
    dues: Math.max(0, totalTpPlusVat - approvedJoma),
    advance: Math.max(0, approvedJoma - totalTpPlusVat),
    collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
    members: [...items].sort(compareSummaryByHierarchy),
  };
}

export function buildScopedMemberSummaries(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope
): MemberSalesDuesSummary[] {
  return members
    .filter((m) => !isDistributionMember(m))
    .sort(compareMembersByHierarchy)
    .map((m) => calculateMemberSummary(m, monthlySales, submissions, selectedMonth, scope));
}

export function buildMpoWiseReport(allItems: MemberSalesDuesSummary[]): {
  items: MemberSalesDuesSummary[];
  hasExplicitMpoMembers: boolean;
} {
  const hasExplicitMpo = allItems.some((i) => isMpoDesignation(i.designation));
  const items = hasExplicitMpo ? allItems.filter((i) => isMpoDesignation(i.designation)) : allItems;
  return {
    items: [...items].sort(compareSummaryByHierarchy),
    hasExplicitMpoMembers: hasExplicitMpo,
  };
}

export function buildAsmDepotWiseReport(allItems: MemberSalesDuesSummary[]): GroupedReportRow[] {
  const groups = new Map<string, MemberSalesDuesSummary[]>();
  for (const item of allItems) {
    const cleanDepot = normalizeText(item.depot);
    const key = cleanDepot ? `ASM_DEPOT:${cleanDepot.toLowerCase()}` : 'UNASSIGNED';
    const arr = groups.get(key) || [];
    arr.push(item);
    groups.set(key, arr);
  }
  return [...groups.entries()]
    .map(([key, items]) => {
      const displayDepot = items.find((i) => normalizeText(i.depot))?.depot || 'Unassigned Depot';
      const asmLeaders = [...new Set(items.filter((i) => isAsmDesignation(i.designation)).map((i) => i.name))];
      const rscLeaders = [...new Set(items.filter((i) => isRscDesignation(i.designation)).map((i) => i.name))];
      const rsmLeaders = [...new Set(items.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name))];
      const areas = new Set(items.map((i) => normalizeText(i.area).toLowerCase()).filter(Boolean));
      const parts: string[] = [];
      if (asmLeaders.length) parts.push(`ASM: ${asmLeaders.join(', ')}`);
      if (rscLeaders.length) parts.push(`RSC: ${rscLeaders.join(', ')}`);
      if (rsmLeaders.length) parts.push(`RSM: ${rsmLeaders.join(', ')}`);
      if (areas.size) parts.push(`${areas.size} ${areas.size === 1 ? 'Area' : 'Areas'}`);
      return aggregateReportGroup(key, displayDepot, parts.join(' · ') || 'Depot Consolidated Summary', items);
    })
    .sort((a, b) => b.totalTpPlusVat - a.totalTpPlusVat || b.dues - a.dues || a.title.localeCompare(b.title));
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
      fallbackNotice: "No member has 'ASM' designation assigned yet — showing depot-wise totals instead.",
    };
  }

  const asmCountByDepot = new Map<string, number>();
  for (const asm of asmItems) {
    const d = normalizeText(asm.depot).toLowerCase();
    if (d) asmCountByDepot.set(d, (asmCountByDepot.get(d) || 0) + 1);
  }

  const rows = asmItems.map((asm) => {
    const dLower = normalizeText(asm.depot).toLowerCase();
    const aLower = normalizeText(asm.area).toLowerCase();
    let matched: MemberSalesDuesSummary[] = [asm];
    if (scopeMode === 'depot_team') {
      const sameDepotAsmCount = dLower ? asmCountByDepot.get(dLower) || 0 : 0;
      const team =
        sameDepotAsmCount > 1 && dLower && aLower
          ? allItems.filter(
              (x) =>
                normalizeText(x.depot).toLowerCase() === dLower &&
                normalizeText(x.area).toLowerCase() === aLower
            )
          : dLower
            ? allItems.filter((x) => normalizeText(x.depot).toLowerCase() === dLower)
            : aLower
              ? allItems.filter((x) => normalizeText(x.area).toLowerCase() === aLower)
              : [asm];
      const byId = new Map<string, MemberSalesDuesSummary>();
      for (const m of [asm, ...team]) byId.set(m.memberId, m);
      matched = [...byId.values()];
    }
    const metaParts: string[] = [];
    if (asm.code) metaParts.push(`Code: ${asm.code}`);
    if (asm.depot) metaParts.push(asm.depot);
    if (asm.area) metaParts.push(asm.area);
    return aggregateReportGroup(
      `ASM_${asm.memberId}`,
      asm.name,
      metaParts.join(' · ') || 'ASM',
      matched
    );
  });

  return {
    rows: rows.sort((a, b) => b.totalTpPlusVat - a.totalTpPlusVat || b.dues - a.dues || a.title.localeCompare(b.title)),
    hasExplicitAsmMembers: true,
  };
}

export function buildAreaRoleWiseReport(
  allItems: MemberSalesDuesSummary[],
  roleFilter: AreaManagerRoleFilter = 'ALL'
): { rows: GroupedReportRow[]; hasExplicitRoleMembers: boolean; fallbackShowingAllAreas: boolean } {
  const matchesRole = (desig: string) => {
    if (roleFilter === 'RSM') return isRsmDesignation(desig);
    if (roleFilter === 'RSC') return isRscDesignation(desig);
    if (roleFilter === 'AM') return isAmDesignation(desig);
    return isRsmDesignation(desig) || isRscDesignation(desig) || isAmDesignation(desig);
  };

  const hasExplicitRoleMembers = allItems.some((i) => matchesRole(i.designation));
  const groups = new Map<string, MemberSalesDuesSummary[]>();

  for (const item of allItems) {
    const cleanArea = normalizeText(item.area);
    const cleanDepot = normalizeText(item.depot);
    const key = cleanArea
      ? `AREA:${cleanArea.toLowerCase()}`
      : matchesRole(item.designation)
        ? `ROLE:${normalizeText(item.name).toLowerCase()}`
        : cleanDepot
          ? `DEPOT:${cleanDepot.toLowerCase()}`
          : 'UNASSIGNED';
    const arr = groups.get(key) || [];
    arr.push(item);
    groups.set(key, arr);
  }

  const rows = [...groups.entries()]
    .filter(([, groupItems]) => {
      if (roleFilter === 'ALL' || !hasExplicitRoleMembers) return true;
      return groupItems.some((i) => matchesRole(i.designation));
    })
    .map(([key, groupItems]) => {
      const displayArea = groupItems.find((i) => normalizeText(i.area))?.area;
      const roleLeaders = [...new Set(groupItems.filter((i) => matchesRole(i.designation)).map((i) => `${i.designation || 'Lead'}: ${i.name}`))];
      const title = displayArea || groupItems.find((i) => matchesRole(i.designation))?.name || groupItems.find((i) => i.depot)?.depot || 'Unassigned Area';
      const depots = [...new Set(groupItems.map((i) => i.depot).filter(Boolean))];
      const leaderLabel =
        roleLeaders.length > 0
          ? roleLeaders.join(' · ')
          : depots.length > 0
            ? `Depot: ${depots.join(', ')}`
            : 'Area Group';
      return aggregateReportGroup(key, title, leaderLabel, groupItems);
    })
    .sort((a, b) => b.totalTpPlusVat - a.totalTpPlusVat || b.dues - a.dues || a.title.localeCompare(b.title));

  return {
    rows,
    hasExplicitRoleMembers,
    fallbackShowingAllAreas: roleFilter !== 'ALL' && !hasExplicitRoleMembers,
  };
}

export function buildRegionWiseReport(allItems: MemberSalesDuesSummary[]): GroupedReportRow[] {
  const groups = new Map<string, MemberSalesDuesSummary[]>();
  for (const item of allItems) {
    const cleanDepot = normalizeText(item.depot);
    const key = cleanDepot ? `REGION:${cleanDepot.toLowerCase()}` : 'UNASSIGNED';
    const arr = groups.get(key) || [];
    arr.push(item);
    groups.set(key, arr);
  }
  return [...groups.entries()]
    .map(([key, items]) => {
      const displayRegion = items.find((i) => normalizeText(i.depot))?.depot || 'Unassigned Region / Depot';
      const rmLeaders = [...new Set(items.filter((i) => isRsmDesignation(i.designation)).map((i) => i.name))];
      const areaCount = new Set(items.map((i) => normalizeText(i.area).toLowerCase()).filter(Boolean)).size;
      const parts: string[] = [];
      if (rmLeaders.length) parts.push(`RM: ${rmLeaders.join(', ')}`);
      if (areaCount > 0) parts.push(`${areaCount} ${areaCount === 1 ? 'Area' : 'Areas'}`);
      return aggregateReportGroup(key, displayRegion, parts.join(' · ') || 'Region / Depot Summary', items);
    })
    .sort((a, b) => b.totalTpPlusVat - a.totalTpPlusVat || b.dues - a.dues || a.title.localeCompare(b.title));
}

export function calculateMemberTotals(items: MemberSalesDuesSummary[]): ReportTotals {
  const totalTpPlusVat = items.reduce((acc, i) => acc + i.totalSales, 0);
  const approvedJoma = items.reduce((acc, i) => acc + i.approvedJoma, 0);
  return {
    rowCount: items.length,
    memberCount: items.length,
    totalTpSales: items.reduce((acc, i) => acc + i.uploadedTpSales, 0),
    totalTpPlusVat,
    approvedJoma,
    pendingJoma: items.reduce((acc, i) => acc + i.pendingJoma, 0),
    dues: items.reduce((acc, i) => acc + i.dues, 0),
    advance: items.reduce((acc, i) => acc + i.advance, 0),
    collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
  };
}

export function calculateGroupTotals(rows: GroupedReportRow[]): ReportTotals {
  const totalTpPlusVat = rows.reduce((acc, r) => acc + r.totalTpPlusVat, 0);
  const approvedJoma = rows.reduce((acc, r) => acc + r.approvedJoma, 0);
  return {
    rowCount: rows.length,
    memberCount: rows.reduce((acc, r) => acc + r.memberCount, 0),
    totalTpSales: rows.reduce((acc, r) => acc + r.totalTpSales, 0),
    totalTpPlusVat,
    approvedJoma,
    pendingJoma: rows.reduce((acc, r) => acc + r.pendingJoma, 0),
    dues: rows.reduce((acc, r) => acc + r.dues, 0),
    advance: rows.reduce((acc, r) => acc + r.advance, 0),
    collectionPercent: calcPercent(approvedJoma, totalTpPlusVat),
  };
}

export function buildGroupedReports(
  members: Member[],
  monthlySales: MonthlySalesRecord[],
  submissions: MemberTakaJoma[],
  selectedMonth: string,
  scope: ReportScope,
  groupBy: 'area' | 'region'
): GroupedReportRow[] {
  const allItems = buildScopedMemberSummaries(members, monthlySales, submissions, selectedMonth, scope);
  return groupBy === 'area' ? buildAreaRoleWiseReport(allItems, 'ALL').rows : buildRegionWiseReport(allItems);
}

export function buildDayWiseDepositSummaries(submissions: MemberTakaJoma[]): DayWiseDepositSummary[] {
  const valid = submissions.filter((s) => (s.approvalStatus || 'APPROVED').toUpperCase() !== 'REJECTED');
  const byDate = new Map<string, MemberTakaJoma[]>();
  for (const s of valid) {
    const key = (s.date || '').trim() || 'Unknown';
    const arr = byDate.get(key) || [];
    arr.push(s);
    byDate.set(key, arr);
  }
  return [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, entries]) => {
      const approved = entries.filter((e) => (e.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED');
      const pending = entries.filter((e) => (e.approvalStatus || '').toUpperCase() === 'PENDING');
      const approvedAmount = approved.reduce((acc, e) => acc + Math.max(0, Number(e.amount) || 0), 0);
      const pendingAmount = pending.reduce((acc, e) => acc + Math.max(0, Number(e.amount) || 0), 0);
      const memberKeys = new Set(
        entries.map((e) => (e.memberId || e.code || e.name || '').trim().toLowerCase()).filter(Boolean)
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
