import React from 'react';
import { BarChart3, FileSpreadsheet, Home, Landmark, ReceiptText, Settings } from 'lucide-react';
import { PortalTab } from '../types/depot';

interface MobileBottomNavProps {
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  pendingDepositCount: number;
}

const MOBILE_TABS: Array<{
  id: PortalTab;
  label: string;
  title?: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'rangpur_report', label: 'Rangpur', title: 'Rangpur Depot Report', Icon: FileSpreadsheet },
  { id: 'ledger', label: 'Transaction', Icon: ReceiptText },
  { id: 'reports', label: 'Reports', Icon: BarChart3 },
  { id: 'accounts', label: 'Accounts', Icon: Landmark },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  pendingDepositCount,
}) => {
  return (
    <nav
      aria-label="Mobile navigation"
      className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md pb-safe"
    >
      <div className="mx-auto grid grid-cols-6 h-[58px] items-center">
        {MOBILE_TABS.map(({ id, label, title, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              title={title || label}
              onClick={() => onSelectTab(id)}
              className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1 transition-colors cursor-pointer ${
                isActive ? 'text-[#00D4FF]' : 'text-[#8FA8C8] hover:text-[#F8FBFF]'
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {id === 'ledger' && pendingDepositCount > 0 && (
                  <span className="absolute -right-2.5 -top-1 font-mono-num text-[10px] font-bold text-amber-300">
                    {pendingDepositCount}
                  </span>
                )}
              </div>
              <span className="mt-1 text-[10px] font-medium tracking-tight whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
