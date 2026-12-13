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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-xl border border-[#1E3352] bg-[#0B1628] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Slim Popup Header matching TopBar proportions */}
        <div className="flex h-[48px] items-center justify-between gap-3 border-b border-[#1D3252] bg-[#070E1A] px-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-bold text-[#F8FBFF]">Reports</h2>
            <span className="truncate text-[11px] text-[#738BA8]">· {periodLabel}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Reports menu"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF] hover:border-[#00D4FF]/60 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Slim Flush Options List matching Settings popup */}
        <div className="overflow-y-auto divide-y divide-[#1E3352] bg-[#091322]">
          {REPORT_CATEGORIES.map((item) => {
            const Icon = item.Icon;
            const isSelected = isReportsTabActive && selectedCategory === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectCategory(item.id)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors min-h-[42px] cursor-pointer ${
                  isSelected
                    ? 'bg-[#132642] text-[#00D4FF]'
                    : 'hover:bg-[#0F1E34] text-[#F8FBFF]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[#243B5E] bg-[#0E1B2E] shrink-0">
                    <Icon className="h-3.5 w-3.5 text-[#00D4FF]" />
                  </div>
                  <p className="truncate text-xs sm:text-sm font-medium">{item.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline text-[11px] text-[#738BA8]">{item.shortLabel}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#657D9D]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
