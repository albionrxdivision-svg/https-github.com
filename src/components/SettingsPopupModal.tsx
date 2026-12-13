import React, { useEffect } from 'react';
import {
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  Globe,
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
  cloudUser: User | null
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
      subtitle: 'bKash, Nagad, Rocket & Bank accounts',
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
      id: 'web_portal_links',
      label: 'Web Portal Links',
      subtitle: 'Share member-specific web URLs',
      badge: 'Web',
      Icon: Globe,
    },
    {
      id: 'cloud_sync',
      label: 'Google Account & Auto-Sync',
      subtitle: cloudUser ? cloudUser.email || 'Connected' : 'Local mode',
      badge: cloudUser ? 'Synced' : 'Local',
      Icon: cloudUser ? Cloud : CloudOff,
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
  activeSubPage: SettingsSubPage;
  isSettingsTabActive: boolean;
  onSelectSubPage: (sub: Exclude<SettingsSubPage, 'main'>) => void;
  onClose: () => void;
}

export const SettingsPopupModal: React.FC<SettingsPopupModalProps> = ({
  isOpen,
  appState,
  cloudUser,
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

  const menuItems = buildSettingsMenuItems(appState, cloudUser);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings Menu"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border border-[#1E3352] bg-[#0B1628] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Popup Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#1D3252] px-5 py-4 shrink-0">
          <h2 className="text-base font-bold text-[#F8FBFF]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF] hover:border-[#00D4FF]/60 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Popup Options Flush List */}
        <div className="overflow-y-auto divide-y divide-[#1E3352] bg-[#091322]">
          {menuItems.map((item) => {
            const Icon = item.Icon;
            const isSelected = isSettingsTabActive && activeSubPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSubPage(item.id)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors min-h-[54px] cursor-pointer ${
                  isSelected
                    ? 'bg-[#132642] text-[#F8FBFF]'
                    : 'hover:bg-[#0F1E34] text-[#F8FBFF]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243B5E] bg-[#0E1B2E] shrink-0">
                    <Icon className="h-4 w-4 text-[#00D4FF]" />
                  </div>
                  <p className="truncate text-sm font-medium text-[#F8FBFF]">{item.label}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-xs font-semibold text-[#9CB3D1]">
                    {item.badge}
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#657D9D]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
