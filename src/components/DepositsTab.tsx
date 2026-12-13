import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Clock3, Copy, XCircle } from 'lucide-react';
import { filterPaymentMethods } from '../data/bankDirectory';
import {
  Member,
  MemberTakaJoma,
  OnlinePaymentConfig,
  TakaJomaStatus,
} from '../types/depot';
import {
  buildDayWiseDepositSummaries,
  compareMembersByHierarchy,
  formatDisplayDate,
  formatTaka,
  todayIso,
} from '../utils/depotCalculators';

interface DepositsTabProps {
  members: Member[];
  submissions: MemberTakaJoma[];
  onlinePaymentConfig: OnlinePaymentConfig;
  onSubmitDeposit: (entry: Omit<MemberTakaJoma, 'id'>) => Promise<void>;
  onUpdateStatus: (id: string, nextStatus: TakaJomaStatus) => Promise<void>;
}

export const DepositsTab: React.FC<DepositsTabProps> = ({
  members,
  submissions,
  onlinePaymentConfig,
  onSubmitDeposit,
  onUpdateStatus,
}) => {
  const [memberId, setMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBank, setSelectedBank] = useState('Sonali Bank PLC');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [viewMode, setViewMode] = useState<'submissions' | 'daywise'>('submissions');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const orderedMembers = useMemo(
    () => [...members].sort(compareMembersByHierarchy),
    [members]
  );

  const filteredMethods = useMemo(
    () => filterPaymentMethods(bankSearch).slice(0, 12),
    [bankSearch]
  );

  const dayWiseList = useMemo(
    () => buildDayWiseDepositSummaries(submissions),
    [submissions]
  );

  const enabledOnlineAccounts = useMemo(
    () =>
      onlinePaymentConfig.isOnlinePaymentEnabled
        ? onlinePaymentConfig.accounts.filter((a) => a.isEnabled && a.accountNumber.trim())
        : [],
    [onlinePaymentConfig]
  );

  const handleCopyAccount = async (id: string, number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number.parseFloat(amount);
    if (!Number.isFinite(num) || num <= 0) return;

    const chosenMember =
      orderedMembers.find((m) => m.id === memberId) || orderedMembers[0] || null;

    setSaving(true);
    try {
      await onSubmitDeposit({
        memberId: chosenMember?.id || 'admin_manual',
        name: chosenMember?.name || 'Admin Entry',
        code: chosenMember?.code || '',
        depot: chosenMember?.depot || 'Rangpur Depot',
        designation: chosenMember?.designation || '',
        area: chosenMember?.area || '',
        bankName: selectedBank.trim() || 'Cash',
        amount: num,
        date: date || todayIso(),
        note: note.trim(),
        submittedByRole: 'ADMIN',
        createdAtMs: Date.now(),
        approvalStatus: 'APPROVED',
        reviewedAtMs: Date.now(),
      });
      setAmount('');
      setNote('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="divide-y divide-[#1E3352]">
      {/* Online Payment Channels (bKash / Nagad / Rocket / Bank) */}
      {enabledOnlineAccounts.length > 0 && (
        <section>
          <div className="px-4 py-3 sm:px-5 border-b border-[#1E3352]">
            <h2 className="text-sm font-semibold text-[#F8FBFF]">
              Depot Online Payment Numbers
            </h2>
          </div>
          <div className="divide-y divide-[#1E3352] bg-[#091322]">
            {enabledOnlineAccounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleCopyAccount(acc.id, acc.accountNumber)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#0F1E34] transition-colors min-h-[48px] cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#00D4FF]">
                    {acc.channel} · {acc.accountType}
                  </p>
                  <p className="mt-0.5 truncate font-mono-num text-xs text-[#F8FBFF]">
                    {acc.accountNumber}
                  </p>
                </div>
                {copiedId === acc.id ? (
                  <Check className="h-4 w-4 text-[#34F59B] shrink-0" />
                ) : (
                  <Copy className="h-4 w-4 text-[#738BA8] shrink-0" />
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Submit Taka Joma Form */}
      <section className="p-4 sm:p-5">
        <h2 className="text-base font-semibold text-[#F8FBFF]">
          Submit Taka Joma (Deposit Slip)
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Member</label>
            <select
              value={memberId || orderedMembers[0]?.id || 'admin_manual'}
              onChange={(e) => setMemberId(e.target.value)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            >
              {orderedMembers.length === 0 ? (
                <option value="admin_manual">Admin Manual Entry</option>
              ) : (
                orderedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code ? `${m.code} · ` : ''}
                    {m.name} ({m.designation || 'Member'})
                  </option>
                ))
              )}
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
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Date</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">
              Selected Bank / Channel
            </label>
            <input
              type="text"
              required
              value={selectedBank}
              onChange={(e) => setSelectedBank(e.target.value)}
              placeholder="Sonali Bank PLC / bKash / Cash"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
              Search Bangladesh Banks & Mobile Banking
            </label>
            <input
              type="search"
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
              placeholder="Type Cash, bKash, Nagad, Sonali, Islami, DBBL..."
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-xs text-[#F8FBFF] placeholder:text-[#657D9D] focus:border-[#00D4FF] focus:outline-none min-h-[38px]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {filteredMethods.map((item) => (
                <button
                  key={`${item.category}-${item.shortCode}`}
                  type="button"
                  onClick={() => setSelectedBank(item.enName)}
                  className={`rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                    selectedBank === item.enName
                      ? 'border-[#00D4FF] bg-[#162B47] text-[#00D4FF] font-medium'
                      : 'border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF]'
                  }`}
                >
                  {item.enName}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">
              Reference / Slip Note
            </label>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional bank slip or transaction ID"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-[#34F59B] px-4 py-2 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] disabled:opacity-60 min-h-[42px] cursor-pointer"
            >
              {saving ? 'Submitting...' : 'Submit Deposit'}
            </button>
          </div>
        </form>
      </section>

      {/* Submissions & Day-Wise View */}
      <section className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-[#F8FBFF]">Taka Joma Records</h2>
          <div className="flex items-center gap-1 rounded-lg bg-[#091322] p-1 border border-[#1E3352] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('submissions')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'submissions' ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
              }`}
            >
              All Slips ({submissions.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('daywise')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'daywise' ? 'bg-[#162B47] text-[#00D4FF]' : 'text-[#9CB3D1] hover:text-[#F8FBFF]'
              }`}
            >
              Day-Wise Summary ({dayWiseList.length})
            </button>
          </div>
        </div>

        {viewMode === 'daywise' ? (
          dayWiseList.length === 0 ? (
            <p className="mt-6 text-center text-sm text-[#9CB3D1] py-6">No deposits recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#172842]">
              {dayWiseList.map((day) => (
                <div key={day.date} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-[#F8FBFF]">{formatDisplayDate(day.date)}</p>
                    <p className="mt-0.5 text-xs text-[#9CB3D1]">
                      {day.entryCount} slips · {day.memberCount} {day.memberCount === 1 ? 'member' : 'members'}
                      {day.pendingCount > 0 ? ` · ${day.pendingCount} pending` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-num text-sm font-bold text-[#34F59B]">
                      {formatTaka(day.approvedAmount)}
                    </p>
                    {day.pendingAmount > 0 && (
                      <p className="font-mono-num text-xs text-amber-300">
                        Pending {formatTaka(day.pendingAmount)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : submissions.length === 0 ? (
          <p className="mt-6 text-center text-sm text-[#9CB3D1] py-6">
            No Taka Joma slips submitted yet.
          </p>
        ) : (
          <>
            <div className="mt-4 hidden md:block overflow-x-auto rounded-lg border border-[#1E3352]">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#091322] text-xs font-semibold text-[#F8FBFF]">
                      <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Date</th>
                      <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Member</th>
                      <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Bank / Channel</th>
                      <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Status</th>
                      <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Amount</th>
                      <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...submissions].reverse().map((dep) => {
                      const status = (dep.approvalStatus || 'APPROVED').toUpperCase() as TakaJomaStatus;
                      return (
                        <tr key={dep.id} className="hover:bg-[#13243C]/60">
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">
                            {formatDisplayDate(dep.date)}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 whitespace-nowrap">
                            <span className="font-medium text-[#F8FBFF]">{dep.name}</span>
                            {dep.code && <span className="ml-1.5 text-xs text-[#9CB3D1]">({dep.code})</span>}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#D4E2F4]">
                            {dep.bankName || 'Cash'}
                            {dep.note ? ` · ${dep.note}` : ''}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs font-medium whitespace-nowrap">
                            {status === 'APPROVED' && (
                              <span className="inline-flex items-center gap-1 text-[#34F59B]">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                              </span>
                            )}
                            {status === 'PENDING' && (
                              <span className="inline-flex items-center gap-1 text-amber-300">
                                <Clock3 className="h-3.5 w-3.5" /> Pending
                              </span>
                            )}
                            {status === 'REJECTED' && (
                              <span className="inline-flex items-center gap-1 text-[#FB7185]">
                                <XCircle className="h-3.5 w-3.5" /> Rejected
                              </span>
                            )}
                          </td>
                          <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold text-[#F8FBFF] whitespace-nowrap">
                            {formatTaka(dep.amount)}
                          </td>
                          <td className="border-b border-[#172842] px-3 py-2.5 text-right whitespace-nowrap">
                            {status === 'PENDING' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(dep.id, 'APPROVED')}
                                  className="rounded-md bg-[#34F59B] px-2.5 py-1 text-xs font-semibold text-[#052315] hover:bg-[#5BFFA8] cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(dep.id, 'REJECTED')}
                                  className="rounded-md border border-[#FB7185]/40 px-2.5 py-1 text-xs font-medium text-[#FB7185] hover:bg-[#FB7185]/10 cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-[#738BA8]">Done</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

            <div className="md:hidden mt-4 divide-y divide-[#172842]">
              {[...submissions].reverse().map((dep) => {
                const status = (dep.approvalStatus || 'APPROVED').toUpperCase() as TakaJomaStatus;
                return (
                  <div key={dep.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F8FBFF]">
                          {dep.name} {dep.code ? `(${dep.code})` : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-[#9CB3D1]">
                          {formatDisplayDate(dep.date)} · {dep.bankName || 'Cash'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-sm font-bold text-[#F8FBFF]">
                          {formatTaka(dep.amount)}
                        </p>
                        <p
                          className={`text-xs font-medium ${
                            status === 'APPROVED'
                              ? 'text-[#34F59B]'
                              : status === 'PENDING'
                                ? 'text-amber-300'
                                : 'text-[#FB7185]'
                          }`}
                        >
                          {status}
                        </p>
                      </div>
                    </div>
                    {status === 'PENDING' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(dep.id, 'APPROVED')}
                          className="flex-1 rounded-lg bg-[#34F59B] py-2 text-xs font-semibold text-[#052315] min-h-[40px] cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(dep.id, 'REJECTED')}
                          className="flex-1 rounded-lg border border-[#FB7185]/40 py-2 text-xs font-medium text-[#FB7185] min-h-[40px] cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
