import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Clock3, Copy, Upload, X, XCircle } from 'lucide-react';
import { ALL_PAYMENT_METHODS } from '../data/bankDirectory';
import {
  Member,
  MemberTakaJoma,
  OnlinePaymentConfig,
  TakaJomaStatus,
} from '../types/depot';
import {
  buildDayWiseDepositSummaries,
  classifyPaymentMethodLabel,
  compareMembersByHierarchy,
  formatDisplayDate,
  formatTaka,
  todayIso,
} from '../utils/depotCalculators';
import { processSlipImageFile } from '../utils/slipPhotoStore';
import { SlipPhotoCell, SlipPhotoModal } from './SlipPhotoViewer';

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
  const [date, setDate] = useState(todayIso());
  const [memberId, setMemberId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [isCustomName, setIsCustomName] = useState(false);
  const [selectedBank, setSelectedBank] = useState('Cash');
  const [slipHash, setSlipHash] = useState('');
  const [slipPreviewUrl, setSlipPreviewUrl] = useState('');
  const [slipUploading, setSlipUploading] = useState(false);
  const [viewerPhotoUrl, setViewerPhotoUrl] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [viewMode, setViewMode] = useState<'submissions' | 'daywise'>('submissions');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const orderedMembers = useMemo(
    () => [...members].sort(compareMembersByHierarchy),
    [members]
  );

  const dayWiseList = useMemo(
    () => buildDayWiseDepositSummaries(submissions),
    [submissions]
  );

  const enabledOnlineAccounts = useMemo(
    () =>
      onlinePaymentConfig.isOnlinePaymentEnabled
        ? onlinePaymentConfig.accounts.filter(
            (a) => a.isEnabled && a.channel !== 'ROCKET' && a.accountNumber.trim()
          )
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

  const handleCodeChange = (rawCode: string) => {
    setCode(rawCode);
    const trimmed = rawCode.trim().toLowerCase();
    if (!trimmed) {
      setMemberId('');
      return;
    }
    const match = orderedMembers.find(
      (m) => (m.code || '').trim().toLowerCase() === trimmed
    );
    if (match) {
      setMemberId(match.id);
      setName(match.name);
      setIsCustomName(false);
    } else {
      setMemberId('');
    }
  };

  const handleMemberNameSelect = (nextValue: string) => {
    if (nextValue === '__custom__') {
      setMemberId('');
      setName('');
      setIsCustomName(true);
      return;
    }
    const match = orderedMembers.find((m) => m.id === nextValue);
    if (match) {
      setMemberId(match.id);
      setCode(match.code || '');
      setName(match.name);
      setIsCustomName(false);
    } else {
      setMemberId('');
      setName('');
    }
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlipUploading(true);
    try {
      const { slipHash: nextHash, dataUrl } = await processSlipImageFile(file);
      setSlipHash(nextHash);
      setSlipPreviewUrl(dataUrl);
    } finally {
      setSlipUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number.parseFloat(amount);
    if (!Number.isFinite(num) || num <= 0) return;

    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    const chosenMember =
      orderedMembers.find((m) => m.id === memberId) ||
      (trimmedCode
        ? orderedMembers.find(
            (m) => (m.code || '').trim().toLowerCase() === trimmedCode.toLowerCase()
          )
        : undefined) ||
      (trimmedName
        ? orderedMembers.find(
            (m) => m.name.trim().toLowerCase() === trimmedName.toLowerCase()
          )
        : undefined) ||
      null;

    const finalName = trimmedName || chosenMember?.name || 'Admin Entry';
    const finalCode = trimmedCode || chosenMember?.code || '';

    setSaving(true);
    try {
      await onSubmitDeposit({
        memberId: chosenMember?.id || 'admin_manual',
        name: finalName,
        code: finalCode,
        depot: chosenMember?.depot || 'Rangpur Depot',
        designation: chosenMember?.designation || '',
        area: chosenMember?.area || '',
        bankName: classifyPaymentMethodLabel(selectedBank || 'Cash').channelLabel,
        amount: num,
        date: date || todayIso(),
        note: slipHash ? 'Slip Photo' : '',
        slipHash: slipHash || undefined,
        submittedByRole: 'ADMIN',
        createdAtMs: Date.now(),
        approvalStatus: 'APPROVED',
        reviewedAtMs: Date.now(),
      });
      setCode('');
      setMemberId('');
      setName('');
      setIsCustomName(false);
      setAmount('');
      setSlipHash('');
      setSlipPreviewUrl('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="divide-y divide-[#1E3352]">
      {/* Online Payment Channels (Nagad / Bkash / IBBL / Transfer) */}
      {enabledOnlineAccounts.length > 0 && (
        <section>
          <div className="px-4 py-3 sm:px-5 border-b border-[#1E3352]">
            <h2 className="text-sm font-semibold text-[#F8FBFF]">
              Depot Online Payment Numbers
            </h2>
          </div>
          <div className="divide-y divide-[#1E3352] bg-[#091322]">
            {enabledOnlineAccounts.map((acc) => {
              const channelLabel =
                acc.channel === 'NAGAD'
                  ? 'Nagad'
                  : acc.channel === 'BKASH'
                    ? 'Bkash'
                    : 'IBBL / Transfer';
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleCopyAccount(acc.id, acc.accountNumber)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#0F1E34] transition-colors min-h-[48px] cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#00D4FF]">
                      {channelLabel} · {acc.accountType}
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
              );
            })}
          </div>
        </section>
      )}

      {/* Member Deposit Form: Date, Code, Name, Bank, Slip, Amount */}
      <section className="p-4 sm:p-5">
        <h2 className="text-base font-semibold text-[#F8FBFF]">Member Deposit Form</h2>
        <form
          onSubmit={handleSubmit}
          className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
        >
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
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Code</label>
            <input
              type="text"
              list="deposit-member-codes"
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="Enter Code (e.g. 2501)"
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 font-mono-num text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            />
            <datalist id="deposit-member-codes">
              {orderedMembers
                .filter((m) => (m.code || '').trim())
                .map((m) => (
                  <option key={m.id} value={m.code}>
                    {m.name} {m.designation ? `(${m.designation})` : ''}
                  </option>
                ))}
            </datalist>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-[#9CB3D1]">Name</label>
              {isCustomName && orderedMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomName(false);
                    setName('');
                    setMemberId('');
                  }}
                  className="text-[11px] font-medium text-[#00D4FF] hover:underline cursor-pointer"
                >
                  Select from list
                </button>
              )}
            </div>
            {orderedMembers.length > 0 && !isCustomName ? (
              <select
                required
                value={memberId}
                onChange={(e) => handleMemberNameSelect(e.target.value)}
                className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
              >
                <option value="">Select Member Name...</option>
                {orderedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.code ? ` (${m.code})` : ''}
                  </option>
                ))}
                <option value="__custom__">+ Enter Custom Name</option>
              </select>
            ) : (
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Member Name"
                className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Bank</label>
            <select
              value={selectedBank}
              onChange={(e) => setSelectedBank(e.target.value)}
              className="w-full rounded-lg border border-[#243B5E] bg-[#091322] px-3 py-2 text-sm text-[#F8FBFF] focus:border-[#00D4FF] focus:outline-none min-h-[42px]"
            >
              {ALL_PAYMENT_METHODS.map((item) => (
                <option key={item.shortCode} value={item.enName}>
                  {item.enName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Slip</label>
            {slipPreviewUrl ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00D4FF]/60 bg-[#091322] px-2.5 py-1.5 min-h-[42px]">
                <button
                  type="button"
                  onClick={() => setViewerPhotoUrl(slipPreviewUrl)}
                  className="flex items-center gap-2 min-w-0 cursor-pointer"
                >
                  <img
                    src={slipPreviewUrl}
                    alt="Slip preview"
                    className="h-7 w-7 rounded object-cover border border-[#243B5E] shrink-0"
                  />
                  <span className="truncate text-xs font-medium text-[#00D4FF]">
                    Slip Photo
                  </span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <label
                    title="Change slip photo"
                    aria-label="Change slip photo"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-[#243B5E] bg-[#0E1B2E] text-[#D4E2F4] hover:text-[#00D4FF] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleSlipFileChange(e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSlipHash('');
                      setSlipPreviewUrl('');
                    }}
                    aria-label="Remove slip photo"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-[#FB7185]/40 bg-[#0E1B2E] text-[#FB7185] hover:bg-[#FB7185]/15 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#2A4369] bg-[#091322] px-3 py-2 text-xs font-medium text-[#D4E2F4] hover:border-[#00D4FF] hover:text-[#00D4FF] transition-colors min-h-[42px] cursor-pointer">
                <Upload className="h-4 w-4 text-[#00D4FF] shrink-0" />
                <span>{slipUploading ? 'Uploading...' : 'Upload Slip Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleSlipFileChange(e)}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CB3D1] mb-1">Amount</label>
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

          <div className="sm:col-span-2 lg:col-span-2 flex flex-wrap items-center gap-2">
            {ALL_PAYMENT_METHODS.map((item) => (
              <button
                key={`${item.category}-${item.shortCode}`}
                type="button"
                onClick={() => setSelectedBank(item.enName)}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer min-h-[38px] ${
                  selectedBank === item.enName
                    ? 'border-[#00D4FF] bg-[#162B47] text-[#00D4FF]'
                    : 'border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF]'
                }`}
              >
                {item.enName}
              </button>
            ))}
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
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Code</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Name</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Bank</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Slip</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5 text-right">Amount</th>
                    <th className="border-b border-r border-[#1E3352] px-3 py-2.5">Status</th>
                    <th className="border-b border-[#1E3352] px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[...submissions].reverse().map((dep) => {
                    const status = (dep.approvalStatus || 'APPROVED').toUpperCase() as TakaJomaStatus;
                    const bankLabel = classifyPaymentMethodLabel(dep.bankName || 'Cash').channelLabel;
                    return (
                      <tr key={dep.id} className="hover:bg-[#13243C]/60">
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs text-[#9CB3D1] whitespace-nowrap">
                          {formatDisplayDate(dep.date)}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-mono-num text-xs font-semibold text-[#00D4FF] whitespace-nowrap">
                          {dep.code || '-'}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 font-medium text-[#F8FBFF] whitespace-nowrap">
                          {dep.name}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#D4E2F4] whitespace-nowrap">
                          {bankLabel}
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-xs text-[#9CB3D1]">
                          <SlipPhotoCell
                            slipHash={dep.slipHash}
                            fallbackText={dep.note}
                            onOpenPhoto={setViewerPhotoUrl}
                          />
                        </td>
                        <td className="border-b border-r border-[#172842] px-3 py-2.5 text-right font-mono-num font-semibold text-[#F8FBFF] whitespace-nowrap">
                          {formatTaka(dep.amount)}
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
                const bankLabel = classifyPaymentMethodLabel(dep.bankName || 'Cash').channelLabel;
                return (
                  <div key={dep.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {dep.code && (
                            <span className="font-mono-num text-xs font-bold text-[#00D4FF] shrink-0">
                              {dep.code}
                            </span>
                          )}
                          <p className="truncate text-sm font-semibold text-[#F8FBFF]">
                            {dep.name}
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-[#9CB3D1]">
                          {formatDisplayDate(dep.date)} · {bankLabel}
                        </p>
                        {(dep.slipHash || dep.note) && (
                          <div className="mt-1">
                            <SlipPhotoCell
                              slipHash={dep.slipHash}
                              fallbackText={dep.note}
                              onOpenPhoto={setViewerPhotoUrl}
                            />
                          </div>
                        )}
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

      <SlipPhotoModal
        dataUrl={viewerPhotoUrl}
        onClose={() => setViewerPhotoUrl(null)}
      />
    </div>
  );
};
