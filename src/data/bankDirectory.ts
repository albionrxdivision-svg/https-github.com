import { BankDirectoryItem, DepotAppState, OnlinePaymentConfig } from '../types/depot';

export const GITHUB_OWNER = 'netaichandroroy-droid';
export const GITHUB_REPO = 'Netai-';
export const WEBSITE_BASE_URL = `https://${GITHUB_OWNER}.github.io/${GITHUB_REPO}/`;
export const RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;
export const DEFAULT_RAW_APK_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/raw/main/apk/Rafiqul-Islam.apk`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
export const MIN_SHARED_KEYSTORE_BUILD = 28;

export const DEFAULT_ONLINE_PAYMENT_CONFIG: OnlinePaymentConfig = {
  isOnlinePaymentEnabled: true,
  accounts: [
    { id: 'bkash', channel: 'BKASH', accountNumber: '', accountType: 'Personal', isEnabled: false },
    { id: 'nagad', channel: 'NAGAD', accountNumber: '', accountType: 'Personal', isEnabled: false },
    { id: 'rocket', channel: 'ROCKET', accountNumber: '', accountType: 'Personal', isEnabled: false },
    { id: 'bank', channel: 'BANK', accountNumber: '', accountType: 'Bank Account', isEnabled: false },
  ],
};

export const DEFAULT_APP_STATE: DepotAppState = {
  transactions: [],
  members: [],
  memberTakaJoma: [],
  monthlySales: [],
  onlinePaymentConfig: DEFAULT_ONLINE_PAYMENT_CONFIG,
  memberAppDownloadUrl: WEBSITE_BASE_URL,
  adminAuth: {
    loginId: 'rangpur',
    passwordHash: '',
    defaultPassword: true,
  },
};

export const CASH_OPTIONS: BankDirectoryItem[] = [
  {
    bnName: 'Cash',
    enName: 'Cash',
    shortCode: 'CASH',
    isMobileBanking: false,
    searchAliases: 'cash hand cash deposit নগদ ক্যাশ',
    category: 'CASH',
  },
];

export const MOBILE_BANKING_OPTIONS: BankDirectoryItem[] = [
  {
    bnName: 'Nagad',
    enName: 'Nagad',
    shortCode: 'NAGAD',
    isMobileBanking: true,
    searchAliases: 'nogod nagad mfs নগদ',
    category: 'MFS',
  },
  {
    bnName: 'bKash',
    enName: 'bKash',
    shortCode: 'BKASH',
    isMobileBanking: true,
    searchAliases: 'bikash bkash mfs বিকাশ',
    category: 'MFS',
  },
  {
    bnName: 'Rocket',
    enName: 'Rocket',
    shortCode: 'ROCKET',
    isMobileBanking: true,
    searchAliases: 'rocket dbbl mfs রকেট',
    category: 'MFS',
  },
  {
    bnName: 'Upay',
    enName: 'Upay',
    shortCode: 'UPAY',
    isMobileBanking: true,
    searchAliases: 'upay ucb mfs উপায়',
    category: 'MFS',
  },
];

export const ALL_BANKS: BankDirectoryItem[] = [
  { bnName: 'Sonali Bank PLC', enName: 'Sonali Bank PLC', shortCode: 'SONALI', category: 'BANK' },
  { bnName: 'Janata Bank PLC', enName: 'Janata Bank PLC', shortCode: 'JANATA', category: 'BANK' },
  { bnName: 'Agrani Bank PLC', enName: 'Agrani Bank PLC', shortCode: 'AGRANI', category: 'BANK' },
  { bnName: 'Rupali Bank PLC', enName: 'Rupali Bank PLC', shortCode: 'RUPALI', category: 'BANK' },
  { bnName: 'Bangladesh Krishi Bank', enName: 'Bangladesh Krishi Bank', shortCode: 'BKB', category: 'BANK' },
  { bnName: 'RAKUB', enName: 'RAKUB', shortCode: 'RAKUB', category: 'BANK' },
  { bnName: 'BASIC Bank Ltd', enName: 'BASIC Bank Ltd', shortCode: 'BASIC', category: 'BANK' },
  { bnName: 'Islami Bank Bangladesh PLC', enName: 'Islami Bank Bangladesh PLC', shortCode: 'IBBL', category: 'BANK' },
  { bnName: 'Dutch-Bangla Bank PLC', enName: 'Dutch-Bangla Bank PLC', shortCode: 'DBBL', category: 'BANK' },
  { bnName: 'BRAC Bank PLC', enName: 'BRAC Bank PLC', shortCode: 'BRAC', category: 'BANK' },
  { bnName: 'Pubali Bank PLC', enName: 'Pubali Bank PLC', shortCode: 'PUBALI', category: 'BANK' },
  { bnName: 'The City Bank PLC', enName: 'The City Bank PLC', shortCode: 'CITY', category: 'BANK' },
  { bnName: 'Eastern Bank PLC', enName: 'Eastern Bank PLC', shortCode: 'EBL', category: 'BANK' },
  { bnName: 'Prime Bank PLC', enName: 'Prime Bank PLC', shortCode: 'PRIME', category: 'BANK' },
  { bnName: 'UCB PLC', enName: 'UCB PLC', shortCode: 'UCB', category: 'BANK' },
  { bnName: 'Bank Asia PLC', enName: 'Bank Asia PLC', shortCode: 'ASIA', category: 'BANK' },
  { bnName: 'Mutual Trust Bank PLC', enName: 'Mutual Trust Bank PLC', shortCode: 'MTB', category: 'BANK' },
  { bnName: 'Trust Bank PLC', enName: 'Trust Bank PLC', shortCode: 'TRUST', category: 'BANK' },
  { bnName: 'Mercantile Bank PLC', enName: 'Mercantile Bank PLC', shortCode: 'MBL', category: 'BANK' },
  { bnName: 'Southeast Bank PLC', enName: 'Southeast Bank PLC', shortCode: 'SEBL', category: 'BANK' },
  { bnName: 'Jamuna Bank PLC', enName: 'Jamuna Bank PLC', shortCode: 'JBL', category: 'BANK' },
  { bnName: 'ONE Bank PLC', enName: 'ONE Bank PLC', shortCode: 'ONE', category: 'BANK' },
  { bnName: 'Dhaka Bank PLC', enName: 'Dhaka Bank PLC', shortCode: 'DBL', category: 'BANK' },
  { bnName: 'Uttara Bank PLC', enName: 'Uttara Bank PLC', shortCode: 'UTTARA', category: 'BANK' },
  { bnName: 'National Bank Ltd', enName: 'National Bank Ltd', shortCode: 'NBL', category: 'BANK' },
  { bnName: 'Al-Arafah Islami Bank PLC', enName: 'Al-Arafah Islami Bank PLC', shortCode: 'AIBL', category: 'BANK' },
  { bnName: 'EXIM Bank PLC', enName: 'EXIM Bank PLC', shortCode: 'EXIM', category: 'BANK' },
  { bnName: 'Shahjalal Islami Bank PLC', enName: 'Shahjalal Islami Bank PLC', shortCode: 'SJIBL', category: 'BANK' },
  { bnName: 'First Security Islami Bank', enName: 'First Security Islami Bank', shortCode: 'FSIBL', category: 'BANK' },
  { bnName: 'Social Islami Bank PLC', enName: 'Social Islami Bank PLC', shortCode: 'SIBL', category: 'BANK' },
  { bnName: 'AB Bank PLC', enName: 'AB Bank PLC', shortCode: 'ABBL', category: 'BANK' },
  { bnName: 'NCC Bank PLC', enName: 'NCC Bank PLC', shortCode: 'NCC', category: 'BANK' },
  { bnName: 'Premier Bank PLC', enName: 'Premier Bank PLC', shortCode: 'PREMIER', category: 'BANK' },
  { bnName: 'Standard Bank PLC', enName: 'Standard Bank PLC', shortCode: 'SBL', category: 'BANK' },
  { bnName: 'IFIC Bank PLC', enName: 'IFIC Bank PLC', shortCode: 'IFIC', category: 'BANK' },
  { bnName: 'NRBC Bank PLC', enName: 'NRBC Bank PLC', shortCode: 'NRBC', category: 'BANK' },
  { bnName: 'NRB Bank PLC', enName: 'NRB Bank PLC', shortCode: 'NRB', category: 'BANK' },
  { bnName: 'Midland Bank PLC', enName: 'Midland Bank PLC', shortCode: 'MDB', category: 'BANK' },
  { bnName: 'Modhumoti Bank PLC', enName: 'Modhumoti Bank PLC', shortCode: 'MODHU', category: 'BANK' },
  { bnName: 'SBAC Bank PLC', enName: 'SBAC Bank PLC', shortCode: 'SBAC', category: 'BANK' },
  { bnName: 'Padma Bank PLC', enName: 'Padma Bank PLC', shortCode: 'PADMA', category: 'BANK' },
  { bnName: 'Meghna Bank PLC', enName: 'Meghna Bank PLC', shortCode: 'MEGHNA', category: 'BANK' },
  { bnName: 'Shimanto Bank PLC', enName: 'Shimanto Bank PLC', shortCode: 'SHIMANTO', category: 'BANK' },
  { bnName: 'Community Bank Bangladesh', enName: 'Community Bank Bangladesh', shortCode: 'CBBL', category: 'BANK' },
  { bnName: 'Bengal Commercial Bank', enName: 'Bengal Commercial Bank', shortCode: 'BGCB', category: 'BANK' },
  { bnName: 'Global Islami Bank PLC', enName: 'Global Islami Bank PLC', shortCode: 'GIB', category: 'BANK' },
  { bnName: 'Union Bank PLC', enName: 'Union Bank PLC', shortCode: 'UNION', category: 'BANK' },
  { bnName: 'Citizens Bank PLC', enName: 'Citizens Bank PLC', shortCode: 'CITIZENS', category: 'BANK' },
  { bnName: 'Standard Chartered Bank', enName: 'Standard Chartered Bank', shortCode: 'SCB', category: 'BANK' },
  { bnName: 'HSBC Bangladesh', enName: 'HSBC Bangladesh', shortCode: 'HSBC', category: 'BANK' },
];

export const ALL_PAYMENT_METHODS: BankDirectoryItem[] = [
  ...CASH_OPTIONS,
  ...MOBILE_BANKING_OPTIONS,
  ...ALL_BANKS,
];

export function filterPaymentMethods(query: string): BankDirectoryItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return ALL_PAYMENT_METHODS;
  return ALL_PAYMENT_METHODS.filter(
    (item) =>
      item.enName.toLowerCase().includes(trimmed) ||
      item.bnName.toLowerCase().includes(trimmed) ||
      item.shortCode.toLowerCase().includes(trimmed) ||
      (item.searchAliases || '').toLowerCase().includes(trimmed)
  );
}

export function createSampleDepotState(yearMonth: string, today: string): DepotAppState {
  return {
    members: [
      { id: 'm_101', name: 'Md. Hasanuzzaman', designation: 'MPO', code: 'MPO-101', area: 'Rangpur Sadar', depot: 'Rangpur Depot', phone: '01711-220101', active: true, memberCategory: 'sales' },
      { id: 'm_102', name: 'Kamrul Hasan', designation: 'MPO', code: 'MPO-102', area: 'Rangpur Sadar', depot: 'Rangpur Depot', phone: '01711-220102', active: true, memberCategory: 'sales' },
      { id: 'm_103', name: 'Ashraful Alam', designation: 'AM', code: 'AM-201', area: 'Rangpur Sadar', depot: 'Rangpur Depot', phone: '01712-330201', active: true, memberCategory: 'sales' },
      { id: 'm_104', name: 'Sajjad Hossain', designation: 'MPO', code: 'MPO-103', area: 'Kurigram', depot: 'Rangpur Depot', phone: '01713-440103', active: true, memberCategory: 'sales' },
      { id: 'm_105', name: 'Tariqul Islam', designation: 'AM', code: 'AM-202', area: 'Kurigram', depot: 'Rangpur Depot', phone: '01713-440202', active: true, memberCategory: 'sales' },
      { id: 'm_106', name: 'Nurul Amin', designation: 'DA', code: 'DA-301', area: 'Rangpur Sadar', depot: 'Rangpur Depot', phone: '01714-550301', active: true, memberCategory: 'distribution' },
      { id: 'm_107', name: 'Rafiqul Islam', designation: 'RSM', code: 'RSM-01', area: 'Rangpur Zone', depot: 'Rangpur Depot', phone: '01715-000001', active: true, memberCategory: 'sales' },
    ],
    monthlySales: [
      { id: `s_101_${yearMonth}`, yearMonth, code: 'MPO-101', name: 'Md. Hasanuzzaman', tpSales: 185000, tpPlusVat: 212750 },
      { id: `s_102_${yearMonth}`, yearMonth, code: 'MPO-102', name: 'Kamrul Hasan', tpSales: 142000, tpPlusVat: 163300 },
      { id: `s_103_${yearMonth}`, yearMonth, code: 'MPO-103', name: 'Sajjad Hossain', tpSales: 118000, tpPlusVat: 135700 },
    ],
    memberTakaJoma: [
      {
        id: 'dep_1',
        memberId: 'm_101',
        name: 'Md. Hasanuzzaman',
        code: 'MPO-101',
        depot: 'Rangpur Depot',
        designation: 'MPO',
        area: 'Rangpur Sadar',
        bankName: 'Sonali Bank PLC',
        amount: 150000,
        date: today,
        note: 'Slip #SB-4418',
        submittedByRole: 'MEMBER',
        approvalStatus: 'APPROVED',
      },
      {
        id: 'dep_2',
        memberId: 'm_102',
        name: 'Kamrul Hasan',
        code: 'MPO-102',
        depot: 'Rangpur Depot',
        designation: 'MPO',
        area: 'Rangpur Sadar',
        bankName: 'bKash',
        amount: 95000,
        date: today,
        note: 'Ref #BK-8821',
        submittedByRole: 'MEMBER',
        approvalStatus: 'PENDING',
      },
      {
        id: 'dep_3',
        memberId: 'm_104',
        name: 'Sajjad Hossain',
        code: 'MPO-103',
        depot: 'Rangpur Depot',
        designation: 'MPO',
        area: 'Kurigram',
        bankName: 'Islami Bank Bangladesh PLC',
        amount: 110000,
        date: today,
        note: 'Slip #IB-9023',
        submittedByRole: 'ADMIN',
        approvalStatus: 'APPROVED',
      },
    ],
    transactions: [
      {
        id: 'tx_1',
        type: 'income',
        amount: 150000,
        category: 'Taka Joma',
        account: 'bank',
        date: today,
        note: 'Md. Hasanuzzaman • Sonali Bank PLC',
      },
      {
        id: 'tx_2',
        type: 'income',
        amount: 110000,
        category: 'Taka Joma',
        account: 'bank',
        date: today,
        note: 'Sajjad Hossain • Islami Bank Bangladesh PLC',
      },
      {
        id: 'tx_3',
        type: 'expense',
        amount: 14500,
        category: 'Depot Transport',
        account: 'cash',
        date: today,
        note: 'Kurigram van delivery & fuel',
      },
      {
        id: 'tx_4',
        type: 'income',
        amount: 42000,
        category: 'Direct Cash Collection',
        account: 'mobile_bank',
        date: today,
        note: 'Nagad collection settlement',
      },
    ],
    onlinePaymentConfig: {
      isOnlinePaymentEnabled: true,
      accounts: [
        { id: 'bkash', channel: 'BKASH', accountNumber: '01715-000001', accountType: 'Personal', isEnabled: true },
        { id: 'nagad', channel: 'NAGAD', accountNumber: '01715-000001', accountType: 'Personal', isEnabled: true },
        { id: 'rocket', channel: 'ROCKET', accountNumber: '', accountType: 'Personal', isEnabled: false },
        { id: 'bank', channel: 'BANK', accountNumber: 'Sonali Bank PLC • 190210004421', accountType: 'Rangpur Depot A/C', isEnabled: true },
      ],
    },
    memberAppDownloadUrl: WEBSITE_BASE_URL,
    adminAuth: {
      loginId: 'rangpur',
      passwordHash: '',
      defaultPassword: true,
    },
  };
}
