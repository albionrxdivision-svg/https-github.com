import React from 'react';
import {
  BarChart3,
  Cloud,
  Download,
  FileSpreadsheet,
  HardDrive,
  Landmark,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings,
} from 'lucide-react';
import { PortalTab } from '../types/depot';

interface DesktopSidebarProps {
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  pendingDepositCount: number;
  cloudSynced: boolean;
  driveConnected?: boolean;
  driveActive?: boolean;
  driveBusy?: boolean;
  onOneClickDrive?: () => void;
  onOpenCloudSync: () => void;
  onExportBackup: () => void;
  onLogout: () => void;
}

const SIDEBAR_ITEMS: Array<{
  id: PortalTab;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'rangpur_report', label: 'Rangpur Depot Report', Icon: FileSpreadsheet },
  { id: 'ledger', label: 'Transaction', Icon: ReceiptText },
  { id: 'reports', label: 'Reports', Icon: BarChart3 },
  { id: 'accounts', label: 'Accounts', Icon: Landmark },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeTab,
  onSelectTab,
  pendingDepositCount,
  cloudSynced,
  driveConnected = false,
  driveActive = false,
  driveBusy = false,
  onOneClickDrive,
  onOpenCloudSync,
  onExportBackup,
  onLogout,
}) => {
  return (
    <aside
      aria-label="Dashboard sidebar navigation"
      className="no-print hidden md:flex md:fixed md:inset-y-0 md:left-0 md:w-60 md:flex-col z-40 border-r border-[#1D3252] bg-[#0A1322]"
    >
      {/* Brand Block */}
      <div className="flex h-[56px] shrink-0 items-center border-b border-[#1D3252] px-5">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00D4FF]"
        >
          <span className="block text-base font-bold tracking-tight text-[#F8FBFF] whitespace-nowrap">
            RANGPUR DEPOT
          </span>
        </button>
      </div>

      {/* Left-side Navigation Options */}
      <nav aria-label="Primary sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {SIDEBAR_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00D4FF] ${
                isActive
                  ? 'bg-[#132642] text-[#00D4FF] border-l-2 border-[#00D4FF]'
                  : 'text-[#9CB3D1] hover:bg-[#0F1D33] hover:text-[#F8FBFF]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              {id === 'ledger' && pendingDepositCount > 0 && (
                <span className="font-mono-num text-xs font-bold text-amber-300 shrink-0">
                  {pendingDepositCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Actions */}
      <div className="shrink-0 border-t border-[#1D3252] p-3 space-y-1">
        <button
          type="button"
          onClick={onExportBackup}
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#9CB3D1] hover:bg-[#0F1D33] hover:text-[#00D4FF] transition-colors cursor-pointer"
        >
          <Download className="h-4 w-4 shrink-0 text-[#34F59B]" />
          <span className="truncate">Export Backup</span>
        </button>
        {onOneClickDrive && (
          <button
            type="button"
            disabled={driveBusy}
            onClick={onOneClickDrive}
            className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#9CB3D1] hover:bg-[#0F1D33] hover:text-[#F8FBFF] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <HardDrive
              className={`h-4 w-4 shrink-0 ${
                driveActive
                  ? 'text-[#34F59B]'
                  : driveConnected
                    ? 'text-amber-300'
                    : 'text-[#00D4FF]'
              }`}
            />
            <span className="truncate">
              {driveBusy
                ? 'Connecting Drive...'
                : driveActive
                  ? 'Google Drive Ready'
                  : driveConnected
                    ? 'Google Drive Saved'
                    : '1-Click Google Drive'}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenCloudSync}
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#9CB3D1] hover:bg-[#0F1D33] hover:text-[#F8FBFF] transition-colors cursor-pointer"
        >
          <Cloud className={`h-4 w-4 shrink-0 ${cloudSynced ? 'text-[#34F59B]' : 'text-[#738BA8]'}`} />
          <span className="truncate">{cloudSynced ? 'Cloud Synced' : 'Local Mode'}</span>
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#FDA4AF] hover:bg-[#FB7185]/15 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span className="truncate">Logout</span>
        </button>
      </div>
    </aside>
  );
};
