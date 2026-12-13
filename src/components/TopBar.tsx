import React from 'react';
import { LogOut, Smartphone } from 'lucide-react';
import { PortalTab } from '../types/depot';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  onExportBackup: () => void;
  onOpenMobileLogin: () => void;
  onLogout: () => void;
}

const TAB_TITLES: Record<PortalTab, string> = {
  home: 'Dashboard',
  ledger: 'Transaction',
  reports: 'Reports',
  accounts: 'Accounts',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportBackup,
  onOpenMobileLogin,
  onLogout,
}) => {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md">
      <div className="flex w-full h-[52px] md:h-[56px] items-center justify-between gap-3 px-3 sm:px-4">
        {/* Mobile Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="md:hidden text-left text-base font-bold tracking-tight text-[#F8FBFF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00D4FF]"
        >
          RANGPUR DEPOT
        </button>

        {/* Desktop Active Section Heading (aligned left) */}
        <div className="hidden md:flex items-center gap-3 min-w-0">
          <h1 className="text-base font-semibold tracking-tight text-[#F8FBFF] truncate">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileLogin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-2.5 py-1.5 text-xs font-medium text-[#D4E2F4] hover:border-[#00D4FF]/50 hover:text-[#00D4FF] min-h-[34px] cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5 text-[#00D4FF]" />
            <span className="hidden sm:inline">Switch Login</span>
          </button>
          <PWAInstallButton
            onFallbackAction={onExportBackup}
            fallbackLabel="Export Backup"
          />
          <button
            type="button"
            onClick={onLogout}
            title="Logout"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#FB7185]/35 bg-[#FB7185]/10 px-2.5 py-1.5 text-xs font-medium text-[#FDA4AF] hover:bg-[#FB7185]/20 min-h-[34px] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
};
