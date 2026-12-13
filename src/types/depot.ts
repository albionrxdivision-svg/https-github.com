export type TxType = 'income' | 'expense';
export type AccountType = 'cash' | 'mobile_bank' | 'bank';
export type TakaJomaStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type PaymentChannel = 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK';
export type PortalTab = 'home' | 'ledger' | 'reports' | 'accounts' | 'settings';
export type ReportScope = 'selected_month' | 'all_time';

export type ReportCategory =
  | 'monthly'
  | 'mpo_wise'
  | 'asm_depot_wise'
  | 'asm_name_wise'
  | 'am_wise'
  | 'region_wise'
  | 'da_commission'
  | 'sales_sheet';

export type AsmNameScope = 'depot_team' | 'asm_direct';
export type AreaManagerRoleFilter = 'ALL' | 'RSM' | 'RSC' | 'AM';

export type SettingsSubPage =
  | 'main'
  | 'member_list'
  | 'distribution_members'
  | 'member_taka_joma'
  | 'sales_upload'
  | 'online_payment'
  | 'voice_call_center'
  | 'web_portal_links'
  | 'cloud_sync'
  | 'backup_restore'
  | 'security';

export interface HisabTransaction {
  id: string;
  userId?: string;
  ownerScope?: string;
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
  market?: string;
  phone: string;
  depot: string;
  code: string;
  area: string;
  role?: string;
  zone?: string;
  active?: boolean;
  isActive?: boolean;
  createdAtMs?: number;
  email?: string;
  address?: string;
  joiningDate?: string;
  salesAmount?: number;
  memberCategory?: 'sales' | 'distribution' | string;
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
  note?: string;
  slipHash?: string;
  submittedByRole?: 'ADMIN' | 'MEMBER' | string;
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

export interface BankDirectoryItem {
  bnName: string;
  enName: string;
  shortCode: string;
  isMobileBanking?: boolean;
  searchAliases?: string;
  category: 'CASH' | 'MFS' | 'BANK';
}

export interface MemberSalesDuesSummary {
  memberId: string;
  name: string;
  code: string;
  depot: string;
  area: string;
  designation: string;
  phone: string;
  isActive: boolean;
  memberCategory: string;
  uploadedTpSales: number;
  uploadedTpPlusVat: number;
  manualSales: number;
  totalSales: number;
  approvedJoma: number;
  pendingJoma: number;
  rejectedJoma: number;
  dues: number;
  advance: number;
  approvedCount: number;
  pendingCount: number;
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

export interface AccountChannelTotal {
  label: string;
  accountType: AccountType;
  txCount: number;
  income: number;
  expense: number;
  balance: number;
}

export interface AccountTypeSummary {
  accountType: AccountType;
  label: string;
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

export type VoiceAgentId = 'nadia' | 'farhana' | 'sumaiya' | 'nusrat';
export type CallQueueStatus = 'PENDING' | 'CALLED' | 'ANSWERED' | 'SKIPPED';

export interface VoiceCallCenterPrefs {
  autoScheduleEnabled: boolean;
  enabledDays: number[]; // 0=Sun .. 6=Sat
  scheduledHour: number;
  scheduledMinute: number;
  selectedVoice: VoiceAgentId;
  callStatuses: Record<string, CallQueueStatus>;
}
