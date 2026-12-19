import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ReportScope } from '../types/depot';
import { currentYearMonth, shiftYearMonth } from '../utils/depotCalculators';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last_7'
  | 'last_30'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface ActiveDateRange {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  preset: DateRangePreset;
}

const WEEKDAYS_MON = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoLocal(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function getTodayIso(): string {
  return toIsoLocal(new Date());
}

function addDaysIso(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return toIsoLocal(dt);
}

function getMonthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  const year = y || new Date().getFullYear();
  const month = m || 1;
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
}

function formatMonthHeader(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const idx = Math.max(0, Math.min(11, (m || 1) - 1));
  return `${MONTH_SHORT[idx]} ${y}`;
}

export function formatShortDateLabel(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const idx = Math.max(0, Math.min(11, (m || 1) - 1));
  return `${d} ${MONTH_SHORT[idx]} ${y}`;
}

export function formatDateRangeDisplay(start: string, end: string): string {
  if (start === end) return formatShortDateLabel(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const sMon = MONTH_SHORT[Math.max(0, Math.min(11, (sm || 1) - 1))];
  const eMon = MONTH_SHORT[Math.max(0, Math.min(11, (em || 1) - 1))];
  if (sy === ey) {
    return `${sd} ${sMon} – ${ed} ${eMon} ${ey}`;
  }
  return `${sd} ${sMon} ${sy} – ${ed} ${eMon} ${ey}`;
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGridMonStart(ym: string): CalendarCell[] {
  const [y, m] = ym.split('-').map(Number);
  const year = y || new Date().getFullYear();
  const monthIdx = (m || 1) - 1;
  const firstDay = new Date(year, monthIdx, 1);
  // JS getDay(): 0=Sun..6=Sat -> Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIdx, 1 - startOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      iso: toIsoLocal(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIdx && dt.getFullYear() === year,
    });
  }
  return cells;
}

const PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7', label: 'Last 7 days' },
  { id: 'last_30', label: 'Last 30 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'custom', label: 'Custom range' },
];

interface DateRangeCalendarPickerProps {
  selectedMonth: string;
  scope: ReportScope;
  activeRange: ActiveDateRange | null;
  onSelectMonth: (nextMonth: string) => void;
  onChangeScope?: (nextScope: ReportScope) => void;
  onChangeRange: (nextRange: ActiveDateRange | null) => void;
}

export const DateRangeCalendarPicker: React.FC<DateRangeCalendarPickerProps> = ({
  selectedMonth,
  scope,
  activeRange,
  onSelectMonth,
  onChangeScope,
  onChangeRange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  const todayIso = useMemo(() => getTodayIso(), []);
  const thisMonthYm = useMemo(() => currentYearMonth(), []);
  const lastMonthYm = useMemo(() => shiftYearMonth(thisMonthYm, -1), [thisMonthYm]);

  // View month for the left calendar pane
  const [leftYm, setLeftYm] = useState<string>(() =>
    /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : thisMonthYm
  );

  // Draft custom range selection when user clicks dates inside the popover
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [draftEnd, setDraftEnd] = useState<string | null>(null);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [customMode, setCustomMode] = useState(false);

  const rightYm = useMemo(() => shiftYearMonth(leftYm, 1), [leftYm]);

  // Sync left calendar month when popover opens
  useEffect(() => {
    if (!open) return;
    if (activeRange) {
      const startYm = activeRange.start.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(startYm)) {
        setLeftYm(startYm);
      }
      setDraftStart(activeRange.start);
      setDraftEnd(activeRange.end);
      setCustomMode(activeRange.preset === 'custom');
    } else if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      setLeftYm(selectedMonth);
      const bounds = getMonthBounds(selectedMonth);
      setDraftStart(bounds.start);
      setDraftEnd(bounds.end);
      setCustomMode(false);
    } else {
      setLeftYm(thisMonthYm);
      setDraftStart(todayIso);
      setDraftEnd(todayIso);
      setCustomMode(false);
    }
    setHoverIso(null);
  }, [open, activeRange, selectedMonth, thisMonthYm, todayIso]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activePreset: DateRangePreset | null = useMemo(() => {
    if (customMode) return 'custom';
    if (activeRange) return activeRange.preset;
    if (scope === 'selected_month') {
      if (selectedMonth === thisMonthYm) return 'this_month';
      if (selectedMonth === lastMonthYm) return 'last_month';
    }
    return null;
  }, [customMode, activeRange, scope, selectedMonth, thisMonthYm, lastMonthYm]);

  // Trigger button label
  const triggerLabel = useMemo(() => {
    if (activeRange) {
      if (activeRange.preset === 'today') return 'Today';
      if (activeRange.preset === 'yesterday') return 'Yesterday';
      if (activeRange.preset === 'last_7') return 'Last 7 days';
      if (activeRange.preset === 'last_30') return 'Last 30 days';
      return formatDateRangeDisplay(activeRange.start, activeRange.end);
    }
    if (scope === 'all_time') return 'All Time';
    return formatMonthHeader(selectedMonth);
  }, [activeRange, scope, selectedMonth]);

  const triggerSubLabel = useMemo(() => {
    if (!activeRange) return '';
    if (activeRange.preset === 'today' || activeRange.preset === 'yesterday') {
      return formatShortDateLabel(activeRange.start);
    }
    if (activeRange.preset === 'last_7' || activeRange.preset === 'last_30') {
      return formatDateRangeDisplay(activeRange.start, activeRange.end);
    }
    return '';
  }, [activeRange]);

  const handleSelectPreset = (preset: DateRangePreset) => {
    setHoverIso(null);
    if (preset === 'today') {
      setCustomMode(false);
      setDraftStart(todayIso);
      setDraftEnd(todayIso);
      onSelectMonth(todayIso.slice(0, 7));
      onChangeScope?.('selected_month');
      onChangeRange({ start: todayIso, end: todayIso, preset: 'today' });
      setOpen(false);
      return;
    }
    if (preset === 'yesterday') {
      const yIso = addDaysIso(todayIso, -1);
      setCustomMode(false);
      setDraftStart(yIso);
      setDraftEnd(yIso);
      onSelectMonth(yIso.slice(0, 7));
      onChangeScope?.('selected_month');
      onChangeRange({ start: yIso, end: yIso, preset: 'yesterday' });
      setOpen(false);
      return;
    }
    if (preset === 'last_7') {
      const start = addDaysIso(todayIso, -6);
      setCustomMode(false);
      setDraftStart(start);
      setDraftEnd(todayIso);
      onSelectMonth(todayIso.slice(0, 7));
      onChangeScope?.('selected_month');
      onChangeRange({ start, end: todayIso, preset: 'last_7' });
      setOpen(false);
      return;
    }
    if (preset === 'last_30') {
      const start = addDaysIso(todayIso, -29);
      setCustomMode(false);
      setDraftStart(start);
      setDraftEnd(todayIso);
      onSelectMonth(todayIso.slice(0, 7));
      onChangeScope?.('selected_month');
      onChangeRange({ start, end: todayIso, preset: 'last_30' });
      setOpen(false);
      return;
    }
    if (preset === 'this_month') {
      setCustomMode(false);
      const bounds = getMonthBounds(thisMonthYm);
      setDraftStart(bounds.start);
      setDraftEnd(bounds.end);
      onSelectMonth(thisMonthYm);
      onChangeScope?.('selected_month');
      onChangeRange(null);
      setOpen(false);
      return;
    }
    if (preset === 'last_month') {
      setCustomMode(false);
      const bounds = getMonthBounds(lastMonthYm);
      setDraftStart(bounds.start);
      setDraftEnd(bounds.end);
      onSelectMonth(lastMonthYm);
      onChangeScope?.('selected_month');
      onChangeRange(null);
      setOpen(false);
      return;
    }
    // Custom range mode: stay open so user can pick start & end dates
    setCustomMode(true);
    setDraftStart(activeRange?.start || null);
    setDraftEnd(activeRange?.end || null);
  };

  const handleDayClick = (iso: string) => {
    setCustomMode(true);
    if (!draftStart || (draftStart && draftEnd)) {
      // Begin new range selection
      setDraftStart(iso);
      setDraftEnd(null);
      setHoverIso(null);
      return;
    }
    // Complete range selection
    const [start, end] = iso < draftStart ? [iso, draftStart] : [draftStart, iso];
    setDraftStart(start);
    setDraftEnd(end);
    setHoverIso(null);
    onSelectMonth(start.slice(0, 7));
    onChangeScope?.('selected_month');
    onChangeRange({ start, end, preset: 'custom' });
  };

  const handleApplyCustom = () => {
    if (!draftStart) {
      setOpen(false);
      return;
    }
    const end = draftEnd || draftStart;
    const [s, e] = end < draftStart ? [end, draftStart] : [draftStart, end];
    onSelectMonth(s.slice(0, 7));
    onChangeScope?.('selected_month');
    onChangeRange({ start: s, end: e, preset: 'custom' });
    setOpen(false);
  };

  const handleStepMonth = (delta: number) => {
    const baseYm =
      activeRange && /^\d{4}-\d{2}$/.test(activeRange.start.slice(0, 7))
        ? activeRange.start.slice(0, 7)
        : /^\d{4}-\d{2}$/.test(selectedMonth)
          ? selectedMonth
          : thisMonthYm;
    const nextYm = shiftYearMonth(baseYm, delta);
    onChangeRange(null);
    onSelectMonth(nextYm);
    if (scope !== 'selected_month') onChangeScope?.('selected_month');
  };

  // Highlight range bounds (with live hover preview when picking 2nd date)
  const [visualStart, visualEnd] = useMemo(() => {
    if (draftStart && draftEnd) {
      return draftStart <= draftEnd ? [draftStart, draftEnd] : [draftEnd, draftStart];
    }
    if (draftStart && hoverIso) {
      return draftStart <= hoverIso ? [draftStart, hoverIso] : [hoverIso, draftStart];
    }
    if (draftStart) {
      return [draftStart, draftStart];
    }
    if (activeRange) {
      return [activeRange.start, activeRange.end];
    }
    return ['', ''];
  }, [draftStart, draftEnd, hoverIso, activeRange]);

  const leftCells = useMemo(() => buildMonthGridMonStart(leftYm), [leftYm]);
  const rightCells = useMemo(() => buildMonthGridMonStart(rightYm), [rightYm]);

  const renderMonthPane = (ym: string, cells: CalendarCell[], hideOnMobile = false) => (
    <div className={`w-[186px] select-none ${hideOnMobile ? 'hidden md:block' : 'block'}`}>
      <div className="mb-2 flex items-center justify-between px-0.5">
        <button
          type="button"
          aria-label={`Previous month before ${formatMonthHeader(ym)}`}
          onClick={() => setLeftYm((m) => shiftYearMonth(m, -1))}
          className="flex h-6 w-6 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5 stroke-[2.25]" />
        </button>
        <span className="text-[12.5px] font-semibold tracking-tight text-slate-900">
          {formatMonthHeader(ym)}
        </span>
        <button
          type="button"
          aria-label={`Next month after ${formatMonthHeader(ym)}`}
          onClick={() => setLeftYm((m) => shiftYearMonth(m, 1))}
          className="flex h-6 w-6 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5 stroke-[2.25]" />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 text-center">
        {WEEKDAYS_MON.map((wd) => (
          <div key={wd} className="py-0.5 text-[10.5px] font-bold text-slate-900">
            {wd}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {cells.map((cell) => {
          const isStart = Boolean(visualStart && cell.iso === visualStart);
          const isEnd = Boolean(visualEnd && cell.iso === visualEnd);
          const isSingle = isStart && isEnd;
          const isInRange = Boolean(
            visualStart && visualEnd && cell.iso > visualStart && cell.iso < visualEnd
          );
          const isToday = cell.iso === todayIso;

          let wrapperBg = '';
          if (isInRange) {
            wrapperBg = 'bg-[#E0F2FE]';
          } else if (isStart && !isSingle && visualEnd) {
            wrapperBg = 'bg-gradient-to-r from-transparent from-50% to-[#E0F2FE] to-50%';
          } else if (isEnd && !isSingle && visualStart) {
            wrapperBg = 'bg-gradient-to-l from-transparent from-50% to-[#E0F2FE] to-50%';
          }

          return (
            <div key={cell.iso} className={`flex h-6 items-center justify-center ${wrapperBg}`}>
              <button
                type="button"
                onClick={() => handleDayClick(cell.iso)}
                onMouseEnter={() => {
                  if (draftStart && !draftEnd) setHoverIso(cell.iso);
                }}
                aria-label={formatShortDateLabel(cell.iso)}
                aria-pressed={isStart || isEnd}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] transition-colors cursor-pointer ${
                  isStart || isEnd
                    ? 'bg-[#0088CC] font-semibold text-white shadow-sm'
                    : isInRange
                      ? cell.inCurrentMonth
                        ? 'text-[#0369A1] font-medium hover:bg-[#BAE6FD]'
                        : 'text-[#6495B8] hover:bg-[#BAE6FD]'
                      : isToday
                        ? 'font-semibold text-[#0088CC] ring-1 ring-[#0088CC]/60 hover:bg-sky-50'
                        : cell.inCurrentMonth
                          ? 'text-slate-800 hover:bg-slate-100'
                          : 'text-[#B5926B]/80 hover:bg-slate-100'
                }`}
              >
                {cell.day}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {/* Dark navy trigger bar matching app header */}
      <div
        className="inline-flex min-h-[30px] items-center rounded-lg border border-[#243B5E] bg-[#091322]"
        role="group"
        aria-label="Report date calendar"
      >
        <button
          type="button"
          aria-label="Previous month"
          title="Previous month"
          onClick={() => handleStepMonth(-1)}
          className="flex h-7 w-6 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          title={triggerSubLabel ? `${triggerLabel} (${triggerSubLabel})` : triggerLabel}
          className="inline-flex min-h-[28px] items-center gap-1 px-1.5 text-[11px] font-medium text-[#F8FBFF] hover:text-[#00D4FF] whitespace-nowrap transition-colors cursor-pointer"
        >
          <Calendar className="h-3 w-3 shrink-0 text-[#00D4FF]" />
          <span>{triggerLabel}</span>
          {triggerSubLabel && (
            <span className="hidden xl:inline text-[10px] font-normal text-[#9CB3D1]">
              ({triggerSubLabel})
            </span>
          )}
        </button>

        <button
          type="button"
          aria-label="Next month"
          title="Next month"
          onClick={() => handleStepMonth(1)}
          className="flex h-7 w-6 items-center justify-center text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Compact white dual-month calendar popover matching reference screenshot */}
      {open && (
        <div
          role="dialog"
          aria-label="Select date range"
          onMouseLeave={() => setHoverIso(null)}
          className="fixed left-1/2 top-16 z-50 w-[calc(100vw-1rem)] max-w-[530px] -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-[0_18px_40px_rgba(0,0,0,0.42)] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+6px)] sm:w-auto sm:translate-x-0"
        >
          <div className="flex flex-col sm:flex-row">
            {/* Presets sidebar */}
            <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2 sm:w-[118px] sm:flex-col sm:flex-nowrap sm:gap-0.5 sm:border-b-0 sm:border-r sm:p-1.5">
              {PRESETS.map((preset) => {
                const isSelected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-[#0088CC] font-medium text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Dual month calendars */}
            <div className="flex flex-col">
              <div className="flex justify-center gap-4 px-3 pb-2.5 pt-3">
                {renderMonthPane(leftYm, leftCells, false)}
                {renderMonthPane(rightYm, rightCells, true)}
              </div>

              {/* Clean bottom bar for Custom Range feedback & quick actions */}
              {(customMode || activeRange || (draftStart && !draftEnd)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px]">
                  <div className="text-slate-600">
                    {draftStart && draftEnd ? (
                      <span className="font-medium text-slate-900">
                        {formatDateRangeDisplay(draftStart, draftEnd)}
                      </span>
                    ) : draftStart ? (
                      <span>
                        Start:{' '}
                        <span className="font-medium text-slate-900">
                          {formatShortDateLabel(draftStart)}
                        </span>{' '}
                        — click end date
                      </span>
                    ) : (
                      <span>Click a start date and end date</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeRange && (
                      <button
                        type="button"
                        onClick={() => handleSelectPreset('this_month')}
                        className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleApplyCustom}
                      disabled={!draftStart}
                      className="rounded-md bg-[#0088CC] px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#0073AD] disabled:opacity-50 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
