import React from 'react';
import { PortalTab } from '../types/depot';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  onExportBackup: () => void;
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
}) => {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#1D3252] bg-[#070E1A]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl h-[56px] md:h-[64px] items-center justify-between gap-4 px-4 sm:px-6">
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

        {/* Single Primary Action */}
        <div className="flex items-center shrink-0">
          <PWAInstallButton
            onFallbackAction={onExportBackup}
            fallbackLabel="Export Backup"
          />
        </div>
      </div>
    </header>
  );
};
