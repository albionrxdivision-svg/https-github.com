import React, { useEffect } from 'react';
import {
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  HardDrive,
  Landmark,
  Lock,
  PhoneCall,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { DepotAppState, SettingsSubPage } from '../types/depot';
import { isDistributionMember } from '../utils/depotCalculators';

export interface SettingsMenuItem {
  id: Exclude<SettingsSubPage, 'main'>;
  label: string;
  subtitle: string;
  badge: string;
  Icon: React.ComponentType<{ className?: string }>;
}

export function buildSettingsMenuItems(
  appState: DepotAppState,
  cloudUser: User | null,
  driveConnected = false
): SettingsMenuItem[] {
  const salesCount = appState.members.filter((m) => !isDistributionMember(m)).length;
  const distCount = appState.members.filter((m) => isDistributionMember(m)).length;

  return [
    {
      id: 'member_list',
      label: 'Member List',
      subtitle: `${salesCount} Sales · ${appState.members.length} Total`,
      badge: String(salesCount),
      Icon: Users,
    },
    {
      id: 'distribution_members',
      label: 'Distribution Member',
      subtitle: 'Delivery & DA 2% commission team',
      badge: String(distCount),
      Icon: Truck,
    },
    {
      id: 'member_taka_joma',
      label: 'Member Deposit Form',
      subtitle: 'Submit & approve Taka Joma slips',
      badge: String(appState.memberTakaJoma.length),
      Icon: Landmark,
    },
    {
      id: 'sales_upload',
      label: 'Monthly Sales Upload',
      subtitle: 'Add sales or import Excel / CSV',
      badge: String(appState.monthlySales.length),
      Icon: TrendingUp,
    },
    {
      id: 'online_payment',
      label: 'Online Payment',
      subtitle: 'Cash, Nagad, Bkash, IBBL & Transfer',
      badge: appState.onlinePaymentConfig.isOnlinePaymentEnabled ? 'ON' : 'OFF',
      Icon: Wallet,
    },
    {
      id: 'voice_call_center',
      label: 'Voice Summary & Call Queue',
      subtitle: 'Due reminders & Bangla female speech',
      badge: 'Voice',
      Icon: PhoneCall,
    },
    {
      id: 'cloud_sync',
      label: 'Google Account & Auto-Sync',
      subtitle: cloudUser ? cloudUser.email || 'Connected' : 'Local mode',
      badge: cloudUser ? 'Synced' : 'Local',
      Icon: cloudUser ? Cloud : CloudOff,
    },
    {
      id: 'google_drive',
      label: 'Google Drive Storage',
      subtitle: driveConnected
        ? 'Drive connected · Save & restore backups'
        : 'Store & restore depot data in Google Drive',
      badge: driveConnected ? 'Connected' : 'Drive',
      Icon: HardDrive,
    },
    {
      id: 'backup_restore',
      label: 'JSON Backup & Picture Export',
      subtitle: 'Export PNG report, backup & restore JSON',
      badge: 'JSON',
      Icon: Database,
    },
    {
      id: 'security',
      label: 'Admin Passcode Lock',
      subtitle: appState.adminAuth.passwordHash ? 'Passcode configured' : 'Open access',
      badge: appState.adminAuth.passwordHash ? 'Locked' : 'Off',
      Icon: Lock,
    },
  ];
}

interface SettingsPopupModalProps {
  isOpen: boolean;
  appState: DepotAppState;
  cloudUser: User | null;
  driveConnected?: boolean;
  activeSubPage: SettingsSubPage;
  isSettingsTabActive: boolean;
  onSelectSubPage: (sub: Exclude<SettingsSubPage, 'main'>) => void;
  onClose: () => void;
}

export const SettingsPopupModal: React.FC<SettingsPopupModalProps> = ({
  isOpen,
  appState,
  cloudUser,
  driveConnected = false,
  activeSubPage,
  isSettingsTabActive,
  onSelectSubPage,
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

  const menuItems = buildSettingsMenuItems(appState, cloudUser, driveConnected);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings Menu"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-xl border border-[#1E3352] bg-[#0B1628] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Slim Popup Header matching Reports & TopBar proportions */}
        <div className="flex h-[48px] items-center justify-between gap-3 border-b border-[#1D3252] bg-[#070E1A] px-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-bold text-[#F8FBFF]">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings menu"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF] hover:border-[#00D4FF]/60 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Slim Flush Options List matching ReportsPopupModal */}
        <div className="overflow-y-auto divide-y divide-[#1E3352] bg-[#091322]">
          {menuItems.map((item) => {
            const Icon = item.Icon;
            const isSelected = isSettingsTabActive && activeSubPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSubPage(item.id)}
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
                  <p className="truncate text-xs sm:text-sm font-medium">{item.label}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-[11px] font-semibold text-[#738BA8]">
                    {item.badge}
                  </span>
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
