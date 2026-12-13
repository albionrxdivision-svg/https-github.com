import React, { useEffect } from 'react';
import {
  Building2,
  Calendar,
  ChevronRight,
  FileSpreadsheet,
  Globe,
  MapPin,
  Percent,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ReportCategory } from '../types/depot';

export interface ReportMenuItem {
  id: ReportCategory;
  title: string;
  shortLabel: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}

export const REPORT_CATEGORIES: ReportMenuItem[] = [
  {
    id: 'monthly',
    title: 'Monthly Report',
    shortLabel: 'Monthly',
    subtitle: 'Income, expense, and balance summary',
    Icon: Calendar,
  },
  {
    id: 'mpo_wise',
    title: 'MPO Wise Report',
    shortLabel: 'MPO Wise',
    subtitle: 'TP+VAT sales, deposits, and dues by MPO',
    Icon: UserCheck,
  },
  {
    id: 'asm_depot_wise',
    title: 'ASM Depot Wise Report',
    shortLabel: 'ASM Depot',
    subtitle: 'Depot team sales with ASM & RSM summary',
    Icon: Building2,
  },
  {
    id: 'asm_name_wise',
    title: 'ASM Name Wise Report',
    shortLabel: 'ASM Name',
    subtitle: 'ASM name-wise TP+VAT sales, deposit & dues',
    Icon: Users,
  },
  {
    id: 'am_wise',
    title: 'RSM / RSC / AM Area Report',
    shortLabel: 'RSM/RSC/AM',
    subtitle: 'Area-wise sales, deposit & dues by role',
    Icon: MapPin,
  },
  {
    id: 'region_wise',
    title: 'Region Wise Report',
    shortLabel: 'Region Wise',
    subtitle: 'Consolidated summary by region and depot',
    Icon: Globe,
  },
  {
    id: 'da_commission',
    title: 'DA (2%) Commission',
    shortLabel: 'DA 2%',
    subtitle: 'Area-matched delivery assistant 2% commission',
    Icon: Percent,
  },
  {
    id: 'sales_sheet',
    title: 'Monthly Sales Sheet',
    shortLabel: 'Sales Sheet',
    subtitle: 'Uploaded TP & TP+VAT monthly sales records',
    Icon: FileSpreadsheet,
  },
];

interface ReportsPopupModalProps {
  isOpen: boolean;
  selectedCategory: ReportCategory;
  isReportsTabActive: boolean;
  periodLabel: string;
  onSelectCategory: (category: ReportCategory) => void;
  onClose: () => void;
}

export const ReportsPopupModal: React.FC<ReportsPopupModalProps> = ({
  isOpen,
  selectedCategory,
  isReportsTabActive,
  periodLabel,
  onSelectCategory,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reports Menu"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border border-[#1E3352] bg-[#0B1628] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Popup Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#1D3252] px-5 py-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#F8FBFF]">Reports</h2>
            <p className="text-xs text-[#9CB3D1]">{periodLabel} · Select report sheet</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Reports menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF] hover:border-[#00D4FF]/60 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Popup Options List (1 card per row) */}
        <div className="overflow-y-auto p-3 sm:p-4 grid grid-cols-1 gap-2.5">
          {REPORT_CATEGORIES.map((item) => {
            const Icon = item.Icon;
            const isSelected = isReportsTabActive && selectedCategory === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectCategory(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-3 text-left transition-colors min-h-[60px] cursor-pointer ${
                  isSelected
                    ? 'border-[#00D4FF]/70 bg-[#132642] text-[#F8FBFF]'
                    : 'border-[#1E3352] bg-[#091322] hover:border-[#2C4B75] hover:bg-[#0F1E34] text-[#F8FBFF]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#243B5E] bg-[#0E1B2E] shrink-0">
                    <Icon className="h-4 w-4 text-[#00D4FF]" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#F8FBFF]">{item.shortLabel}</p>
                    <p className="truncate text-[11px] text-[#9CB3D1]">{item.subtitle}</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[#657D9D] shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
