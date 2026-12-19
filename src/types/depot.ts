export type PortalTab = 'home' | 'rangpur_report' | 'ledger' | 'reports' | 'accounts' | 'settings';

export type SettingsSubPage =
  | 'main'
  | 'member_list'
  | 'distribution_members'
  | 'member_taka_joma'
  | 'sales_upload'
  | 'online_payment'
  | 'voice_call_center'
  | 'cloud_sync'
  | 'google_drive'
  | 'backup_restore'
  | 'security';

export type ReportCategory =
  | 'monthly'
  | 'mpo_wise'
  | 'depot_wise'
  | 'asm_depot_wise'
  | 'asm_name_wise'
  | 'rsm_wise'
  | 'rsc_wise'
  | 'am_wise'
  | 'region_wise'
  | 'da_commission'
  | 'sales_sheet';

export type ReportScope = 'selected_month' | 'all_time';
export type AsmNameScope = 'depot_team' | 'asm_direct';
export type AreaManagerRoleFilter = 'ALL' | 'RSM' | 'RSC' | 'AM';

export type TxType = 'income' | 'expense';
export type AccountType = 'cash' | 'mobile_bank' | 'bank';
export type TakaJomaStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type PaymentChannel = 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK';

export interface OnlinePaymentAccount {
  id: string;
  channel: PaymentChannel;
  accountNumber: string;
  accountType: string;
  isEnabled: boolean;
}

export interface OnlinePaymentConfig {
  isOnlinePaymentEnabled: boolean;
  accounts: OnlinePaymentAccount[];
}

export interface HisabTransaction {
  id: string;
  userId?: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
  date: string;
  account: AccountType;
  createdAtMs?: number;
}

export interface Member {
  id: string;
  name: string;
  designation: string;
  phone: string;
  depot: string;
  code: string;
  area: string;
  market?: string;
  role?: string;
  joiningDate?: string;
  zone?: string;
  active?: boolean;
  isActive?: boolean;
  createdAtMs?: number;
  passwordHash?: string;
  isDefaultPassword?: boolean;
  email?: string;
  address?: string;
  salesAmount?: number;
  memberCategory?: string;
}

export interface MemberTakaJoma {
  id: string;
  memberId: string;
  name: string;
  code: string;
  depot: string;
  designation?: string;
  area?: string;
  bankName: string;
  amount: number;
  date: string;
  note: string;
  slipHash?: string;
  submittedByRole?: string;
  createdAtMs?: number;
  approvalStatus: TakaJomaStatus;
  reviewedAtMs?: number;
}

export interface MonthlySalesRecord {
  id: string;
  yearMonth: string;
  code: string;
  name: string;
  designation?: string;
  area?: string;
  market?: string;
  zone?: string;
  tpSales: number;
  tpPlusVat: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AdminAuthConfig {
  loginId: string;
  passwordHash: string;
  defaultPassword: boolean;
}

export interface DepotAppState {
  transactions: HisabTransaction[];
  members: Member[];
  memberTakaJoma: MemberTakaJoma[];
  monthlySales: MonthlySalesRecord[];
  onlinePaymentConfig: OnlinePaymentConfig;
  memberAppDownloadUrl: string;
  adminAuth: AdminAuthConfig;
}

export interface DepotNetSummary {
  totalDeposits: number;
  pendingDeposits: number;
  totalSales: number;
  totalDues: number;
  netBalance: number;
  approvedDepositCount: number;
  salesRecordCount: number;
}

export interface MemberSalesDuesSummary {
  memberId: string;
  code: string;
  name: string;
  designation: string;
  area: string;
  depot: string;
  uploadedTpSales: number;
  uploadedSales: number;
  manualSales: number;
  totalSales: number;
  approvedJoma: number;
  pendingJoma: number;
  rejectedJoma: number;
  approvedCount: number;
  pendingCount: number;
  dues: number;
  advance: number;
  collectionPercent: number;
  directUploadedTpSales?: number;
  directTotalSales?: number;
  directApprovedJoma?: number;
  directPendingJoma?: number;
  isHierarchyRollup?: boolean;
  rawApprovedJoma?: number;
  priorUnpaidDues?: number;
  settledPriorFromMonth?: number;
  settledFromLaterMonths?: number;
}

export interface GroupedReportRow {
  key: string;
  title: string;
  leaderLabel: string;
  memberCount: number;
  totalTpSales: number;
  totalTpPlusVat: number;
  approvedJoma: number;
  pendingJoma: number;
  dues: number;
  advance: number;
  collectionPercent: number;
  members: MemberSalesDuesSummary[];
}

export interface ReportTotals {
  rowCount: number;
  memberCount: number;
  totalTpSales: number;
  totalTpPlusVat: number;
  approvedJoma: number;
  pendingJoma: number;
  dues: number;
  advance: number;
  collectionPercent: number;
}

export interface DayWiseDepositSummary {
  date: string;
  approvedAmount: number;
  pendingAmount: number;
  totalAmount: number;
  approvedCount: number;
  pendingCount: number;
  entryCount: number;
  memberCount: number;
  entries: MemberTakaJoma[];
}

export interface DaMpoCommissionRow {
  member: Member;
  tpSales: number;
  tpPlusVatSales: number;
  twoPercentAmount: number;
}

export interface DaAreaCommissionSummary {
  daMember: Member;
  area: string;
  mpoRows: DaMpoCommissionRow[];
  totalMpoTpSales: number;
  totalMpoTpPlusVatSales: number;
  totalTwoPercentCommission: number;
}

export interface AccountTypeSummary {
  accountType: AccountType;
  txCount: number;
  income: number;
  expense: number;
  balance: number;
}

export interface AccountChannelTotal {
  label: string;
  accountType: AccountType;
  txCount: number;
  income: number;
  expense: number;
  balance: number;
}

export interface AccountsBreakdownSummary {
  cashSummary: AccountTypeSummary;
  mobileBankSummary: AccountTypeSummary;
  bankSummary: AccountTypeSummary;
  mobileBankChannels: AccountChannelTotal[];
  bankWiseChannels: AccountChannelTotal[];
  paymentMethodTotals: AccountChannelTotal[];
  totalAllBanksOnly: number;
  totalMobileAndBanks: number;
  totalIncome: number;
  totalExpense: number;
  grandTotalBalance: number;
}

export type VoiceAgentId = 'nadia' | 'farhana' | 'sumaiya' | 'nusrat';
export type CallQueueStatus = 'PENDING' | 'CALLED' | 'ANSWERED' | 'SKIPPED';

export interface VoiceCallCenterPrefs {
  autoScheduleEnabled: boolean;
  enabledDays: number[];
  scheduledHour: number;
  scheduledMinute: number;
  selectedVoice: VoiceAgentId;
  callStatuses: Record<string, CallQueueStatus>;
}

export type DepotSheetSubTab = 'employee_dues' | 'day_wise_collection' | 'date_wise_log';

export interface EmployeeSheetAdjustment {
  openingBalance?: number;
  returnAmt?: number;
  salaryAmt?: number;
  settlementAmt?: number;
  othersAmt?: number;
}

export type DepotDetailRowKind = 'member' | 'area_subtotal' | 'region_subtotal';

export interface DepotDetailEmployeeRow {
  rowKey: string;
  rowKind: DepotDetailRowKind;
  memberId: string;
  code: string;
  name: string;
  designation: string;
  area: string;
  regionName: string;
  depot: string;
  openingBalance: number;
  carriedOpeningBalance?: number;
  sales: number;
  total: number;
  returnAmt: number;
  salaryAmt: number;
  settlementAmt: number;
  othersAmt: number;
  bankCollection: number;
  rawBankCollection?: number;
  sentToPriorDues?: number;
  receivedFromLaterMonths?: number;
  duesBalance: number;
  dailyAmounts: Record<string, number>;
}

export interface DepotDetailDateColumn {
  isoDate: string;
  label: string;
}

export interface DepotDetailDateLogRow {
  id: string;
  isoDate: string;
  displayDate: string;
  bankAndBranch: string;
  regionName: string;
  amount: number;
  code: string;
  profile: string;
  remarks: string;
  approvalStatus?: TakaJomaStatus;
  bandIndex: number;
  showDateLabel: boolean;
}

export interface DepotDetailReportData {
  depotKey: string;
  depotDisplayName: string;
  periodTitle: string;
  shortPeriodTitle: string;
  rows: DepotDetailEmployeeRow[];
  regionSummaryRows: DepotDetailEmployeeRow[];
  dateColumns: DepotDetailDateColumn[];
  allDateTotals: Record<string, number>;
  grandTotalCollection: number;
  totalOpeningBalance: number;
  totalSales: number;
  totalCombined: number;
  totalReturn: number;
  totalSalary: number;
  totalSettlement: number;
  totalOthers: number;
  totalDuesBalance: number;
  dateLogRows: DepotDetailDateLogRow[];
  pendingCount: number;
  pendingAmount: number;
  availableDepots: Array<{ key: string; label: string }>;
}

