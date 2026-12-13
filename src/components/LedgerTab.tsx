import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Download,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AccountType,
  HisabTransaction,
  MemberTakaJoma,
  PortalTab,
  ReportScope,
  SettingsSubPage,
  TakaJomaStatus,
  TxType,
} from '../types/depot';
import {
  buildDayWiseDepositSummaries,
  formatDisplayDate,
  formatDisplayMonth,
  formatTaka,
  todayIso,
} from '../utils/depotCalculators';

interface LedgerTabProps {
  transactions: HisabTransaction[];
  submissions: MemberTakaJoma[];
  selectedMonth: string;
  scope: ReportScope;
  onAddTransaction: (tx: Omit<HisabTransaction, 'id'>) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onUpdateDepositStatus: (id: string, nextStatus: TakaJomaStatus) => Promise<void>;
  onDeleteDeposit: (id: string) => Promise<void>;
  onNavigate: (tab: PortalTab, settingsPage?: SettingsSubPage) => void;
}

export const LedgerTab: React.FC<LedgerTabProps> = ({
  transactions,
  submissions,
  selectedMonth,
  scope,
  onAddTransaction,
  onDeleteTransaction,
  onUpdateDepositStatus,
  onDeleteDeposit,
  onNavigate,
}) => {
  const [type, setType] = useState<TxType>('income');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState<AccountType>('cash');
  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [filterType, setFilterType] = useState<'all' | TxType>('all');
  const [filterAccount, setFilterAccount] = useState<'all' | AccountType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [jomaViewMode, setJomaViewMode] = useState<'slips' | 'daywise'>('slips');
  const [jomaStatusFilter, setJomaStatusFilter] = useState<'ALL' | TakaJomaStatus>('ALL');
  const [saving, setSaving] = useState(false);

  const monthTransactions = useMemo(
    () =>
      scope === 'selected_month' && selectedMonth
        ? transactions.filter((t) => (t.date || '').startsWith(selectedMonth))
        : transactions,
    [transactions, selectedMonth, scope]
  );

  const monthSummary = useMemo(() => {
    const income = monthTransactions
      .filter((t) => (t.type || 'income') === 'income')
      .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);
    const expense = monthTransactions
      .filter((t) => t.type === 'expense')
      .reduce((acc, t) => acc + Math.max(0, Number(t.amount) || 0), 0);
    return {
      count: monthTransactions.length,
      income,
      expense,
      net: income - expense,
    };
  }, [monthTransactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...monthTransactions]
      .filter((t) => {
        if (filterType !== 'all' && (t.type || 'income') !== filterType) return false;
        if (filterAccount !== 'all' && (t.account || 'cash') !== filterAccount) return false;
        if (!q) return true;
        return (
          (t.category || '').toLowerCase().includes(q) ||
          (t.note || '').toLowerCase().includes(q) ||
          (t.date || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [monthTransactions, filterType, filterAccount, searchQuery]);

  const scopedSubmissions = useMemo(
    () =>
      scope === 'selected_month' && selectedMonth
        ? submissions.filter((s) => !s.date || s.date.startsWith(selectedMonth))
        : submissions,
    [submissions, selectedMonth, scope]
  );

  const filteredSubmissions = useMemo(() => {
    return [...scopedSubmissions]
      .filter(
        (s) =>
          jomaStatusFilter === 'ALL' ||
          (s.approvalStatus || 'APPROVED').toUpperCase() === jomaStatusFilter
      )
      .reverse();
  }, [scopedSubmissions, jomaStatusFilter]);

  const dayWiseList = useMemo(
    () => buildDayWiseDepositSummaries(scopedSubmissions),
    [scopedSubmissions]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number.parseFloat(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onAddTransaction({
        type,
        amount: num,
        account,
        date: date || todayIso(),
        category: category.trim() || (type === 'income' ? 'Sales Collection' : 'Depot Expense'),
        note: note.trim(),
      });
      setAmount('');
      setNote('');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCsv = () => {
    const rows = [['Date', 'Type', 'Category', 'Account', 'Note', 'Amount']];
    for (const t of filteredTransactions) {
      rows.push([
        t.date || '',
        t.type || '',
        t.category || '',
        t.account || '',
        t.note || '',
        String(t.amount || 0),
      ]);
    }
    const csv =
      '\uFEFF' +
      rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rangpur-depot-ledger-${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <div className="rounded-xl border border-[#1E3352] bg-[#0E1B2E] overflow-hidden divide-y divide-[#1E3352]">
        {/* This Month's Summary */}
        <section>
          <div className="px-4 py-3.5 sm:px-5 border-b border-[#1E3352]">
            <h2 className="text-base font-semibold text-[#F8FBFF]">
              {scope === 'selected_month' ? "This Month's Summary" : 'All-Time Transaction Summary'}
            </h2>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#1E3352] bg-[#091322]">
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Total Income</p>
              <p className="mt-1 truncate font-mono-num text-sm sm:text-lg font-bold text-[#34F59B]">
                {formatTaka(monthSummary.income)}
              </p>
            </div>
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Total Expense</p>
              <p className="mt-1 truncate font-mono-num text-sm sm:text-lg font-bold text-[#FB7185]">
                {formatTaka(monthSummary.expense)}
              </p>
            </div>
            <div className="p-3 sm:p-4 min-w-0">
              <p className="truncate text-[11px] sm:text-xs text-[#9CB3D1]">Net Balance</p>
              <p
                className={`mt-1 truncate font-mono-num text-sm sm:text-lg font-bold ${
                  monthSummary.net >= 0 ? 'text-[#00D4FF]' : 'text-[#FB7185]'
                }`}
              >
                {formatTaka(monthSummary.net)}
              </p>
            </div>
          </div>
        </section>

        {/* Add Transaction Form */}
        <section className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-[#F8FBFF]">Add Income / Expense Entry</h2>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as TxType)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            >
              <option value="income">Income (+)</option>
              <option value="expense">Expense (-)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Amount (৳)</label>
            <input
              type="number"
              min="1"
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Account</label>
            <select
              value={account}
              onChange={(e) => setAccount(e.target.value as AccountType)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            >
              <option value="cash">Cash</option>
              <option value="mobile_bank">Mobile Bank</option>
              <option value="bank">Bank</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Date</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Category</label>
            <input
              type="text"
              maxLength={60}
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Deposit / Sales / Transport"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Note</label>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional slip or bank note (e.g. bKash / Nagad / Sonali Bank)"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[42px] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Entry'}</span>
            </button>
          </div>
        </form>
      </section>

        {/* Transactions List */}
        <section className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#F8FBFF]">Transactions</h2>
            <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352]">
              {(['all', 'income', 'expense'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                    filterType === t ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352]">
              {(
                [
                  { id: 'all', label: 'All Channels' },
                  { id: 'cash', label: 'Cash' },
                  { id: 'mobile_bank', label: 'MFS' },
                  { id: 'bank', label: 'Bank' },
                ] as const
              ).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setFilterAccount(ch.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    filterAccount === ch.id
                      ? 'bg-[#162B47] text-[#00D4FF]'
                      : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#738BA8]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ledger..."
                className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-8 pr-3 py-1.5 text-xs text-[#F8FBFF] placeholder:text-[#657D9D] focus:border-[#00D4FF] focus:outline-none min-h-[38px]"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#091322] px-3.5 py-2 text-xs font-medium text-[#F8FBFF] hover:bg-[#13243C] min-h-[38px] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <p className="mt-6 text-center text-sm text-[#9CB3D1] py-6">
            No transactions recorded for this filter. Add an entry above or switch to All Time.
          </p>
        ) : (
          <>
            <div className="mt-4 hidden md:block overflow-x-auto rounded-lg border border-[#1E3352]">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Date</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Type</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Category</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Account</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Note</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Amount</th>
                    <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx) => {
                    const isIncome = (tx.type || 'income') === 'income';
                    return (
                      <tr key={tx.id} className="hover:bg-[#13243C]/60">
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">
                          {formatDisplayDate(tx.date)}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs font-medium whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 ${
                              isIncome ? 'text-[#34F59B]' : 'text-[#FB7185]'
                            }`}
                          >
                            {isIncome ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                            {isIncome ? 'Income' : 'Expense'}
                          </span>
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-[#F8FBFF] whitespace-nowrap">{tx.category || 'Other'}</td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1] capitalize whitespace-nowrap">
                          {(tx.account || 'cash').replace('_', ' ')}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1]">{tx.note || '-'}</td>
                        <td
                          className={`border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                            isIncome ? 'text-[#34F59B]' : 'text-[#FB7185]'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatTaka(tx.amount)}
                        </td>
                        <td className="border-b border-[#172842] px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx.id)}
                            aria-label="Delete transaction"
                            className="rounded-md p-1.5 text-[#738BA8] hover:text-[#FB7185] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden mt-4 divide-y divide-[#172842]">
              {filteredTransactions.map((tx) => {
                const isIncome = (tx.type || 'income') === 'income';
                return (
                  <div key={tx.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#F8FBFF]">{tx.category || 'Other'}</p>
                      <p className="mt-0.5 truncate text-xs text-[#9CB3D1]">
                        {formatDisplayDate(tx.date)} · {(tx.account || 'cash').replace('_', ' ')}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <p
                        className={`font-mono-num text-sm font-semibold ${
                          isIncome ? 'text-[#34F59B]' : 'text-[#FB7185]'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatTaka(tx.amount)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        aria-label="Delete transaction"
                        className="p-2 text-[#738BA8] hover:text-[#FB7185] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

        {/* Member Taka Joma Table inside Ledger */}
        <section className="p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-[#F8FBFF]">Member Taka Joma Records</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352]">
              <button
                type="button"
                onClick={() => setJomaViewMode('slips')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  jomaViewMode === 'slips' ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1]'
                }`}
              >
                All Slips ({scopedSubmissions.length})
              </button>
              <button
                type="button"
                onClick={() => setJomaViewMode('daywise')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  jomaViewMode === 'daywise' ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1]'
                }`}
              >
                Day-Wise ({dayWiseList.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings', 'member_taka_joma')}
              className="rounded-lg bg-[#34F59B] px-3 py-1.5 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] min-h-[36px] cursor-pointer"
            >
              + Submit Taka Joma
            </button>
          </div>
        </div>

        {jomaViewMode === 'slips' && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setJomaStatusFilter(status)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  jomaStatusFilter === status
                    ? 'border-[#00D4FF] bg-[#162B47] text-[#00D4FF]'
                    : 'border-[#243B5E] bg-[#091322] text-[#9CB3D1]'
                }`}
              >
                {status === 'ALL' ? 'All Status' : status}
              </button>
            ))}
          </div>
        )}

        {jomaViewMode === 'daywise' ? (
          dayWiseList.length === 0 ? (
            <p className="mt-6 text-center text-sm text-[#9CB3D1] py-4">No deposits in this period.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-[#1E3352]">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Date</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Slips</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Members</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Approved Joma</th>
                    <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {dayWiseList.map((day) => (
                    <tr key={day.date} className="hover:bg-[#13243C]/60">
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 font-semibold text-[#F8FBFF] whitespace-nowrap">
                        {formatDisplayDate(day.date)}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1] whitespace-nowrap">
                        {day.entryCount}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num text-[#9CB3D1] whitespace-nowrap">
                        {day.memberCount}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-bold text-[#34F59B] whitespace-nowrap">
                        {formatTaka(day.approvedAmount)}
                      </td>
                      <td className="border-b border-[#172842] px-3 py-2.5 text-right font-mono-num text-amber-300 whitespace-nowrap">
                        {formatTaka(day.pendingAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredSubmissions.length === 0 ? (
          <p className="mt-6 text-center text-sm text-[#9CB3D1] py-4">No Taka Joma slips matching this filter.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-[#1E3352]">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                  <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Date</th>
                  <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Member</th>
                  <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Bank / Note</th>
                  <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Amount</th>
                  <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Status</th>
                  <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubmissions.map((dep) => {
                  const status = (dep.approvalStatus || 'APPROVED').toUpperCase() as TakaJomaStatus;
                  return (
                    <tr key={dep.id} className="hover:bg-[#13243C]/60">
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">
                        {formatDisplayDate(dep.date)}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap">
                        {dep.name} {dep.code ? `(${dep.code})` : ''}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1]">
                        {dep.bankName || 'Cash'}
                        {dep.note ? ` · ${dep.note}` : ''}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold text-[#F8FBFF] whitespace-nowrap">
                        {formatTaka(dep.amount)}
                      </td>
                      <td className="border-b border-r border-[#172842] px-3 py-2.5 whitespace-nowrap">
                        {status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34F59B]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                          </span>
                        )}
                        {status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300">
                            <Clock3 className="h-3.5 w-3.5" /> Pending
                          </span>
                        )}
                        {status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FB7185]">
                            <XCircle className="h-3.5 w-3.5" /> Rejected
                          </span>
                        )}
                      </td>
                      <td className="border-b border-[#172842] px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onUpdateDepositStatus(dep.id, 'APPROVED')}
                                className="rounded bg-[#34F59B] px-2 py-1 text-xs font-semibold text-[#052315] cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateDepositStatus(dep.id, 'REJECTED')}
                                className="rounded border border-[#FB7185]/40 px-2 py-1 text-xs text-[#FB7185] cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteDeposit(dep.id)}
                            aria-label="Delete slip"
                            className="p-1.5 text-[#738BA8] hover:text-[#FB7185] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </section>
      </div>
    </div>
  );
};
