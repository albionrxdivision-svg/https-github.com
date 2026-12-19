import React, { useEffect, useState } from 'react';
import { AlertCircle, Pencil, Trash2, X } from 'lucide-react';

export type PopupVariant = 'success' | 'edit' | 'delete' | 'error';

export interface PopupPayload {
  id: number;
  title: string;
  message?: string;
  variant: PopupVariant;
  durationMs?: number;
}

interface SuccessPopupProps {
  popup: PopupPayload | null;
  onClose: () => void;
}

const VARIANT_CONFIG: Record<
  PopupVariant,
  {
    ringBg: string;
    ringBorder: string;
    iconColor: string;
    glow: string;
    cardBorder: string;
    barColor: string;
    titleColor: string;
    badgeBg: string;
  }
> = {
  success: {
    ringBg: 'bg-emerald-500/15',
    ringBorder: 'border-emerald-400/50',
    iconColor: 'text-[#34F59B]',
    glow: 'shadow-[0_0_40px_rgba(52,245,155,0.28)]',
    cardBorder: 'border-emerald-400/40',
    barColor: 'bg-gradient-to-r from-[#34F59B] to-[#00D4FF]',
    titleColor: 'text-[#F8FBFF]',
    badgeBg: 'bg-emerald-500/20',
  },
  edit: {
    ringBg: 'bg-sky-500/15',
    ringBorder: 'border-[#00D4FF]/50',
    iconColor: 'text-[#00D4FF]',
    glow: 'shadow-[0_0_40px_rgba(0,212,255,0.28)]',
    cardBorder: 'border-[#00D4FF]/40',
    barColor: 'bg-gradient-to-r from-[#00D4FF] to-[#38BDF8]',
    titleColor: 'text-[#F8FBFF]',
    badgeBg: 'bg-[#00D4FF]/20',
  },
  delete: {
    ringBg: 'bg-rose-500/15',
    ringBorder: 'border-rose-400/50',
    iconColor: 'text-[#FB7185]',
    glow: 'shadow-[0_0_40px_rgba(251,113,133,0.28)]',
    cardBorder: 'border-rose-400/40',
    barColor: 'bg-gradient-to-r from-[#FB7185] to-[#F97316]',
    titleColor: 'text-[#F8FBFF]',
    badgeBg: 'bg-rose-500/20',
  },
  error: {
    ringBg: 'bg-amber-500/15',
    ringBorder: 'border-amber-400/50',
    iconColor: 'text-amber-300',
    glow: 'shadow-[0_0_40px_rgba(251,191,36,0.25)]',
    cardBorder: 'border-amber-400/40',
    barColor: 'bg-gradient-to-r from-amber-400 to-rose-400',
    titleColor: 'text-[#F8FBFF]',
    badgeBg: 'bg-amber-500/20',
  },
};

export const SuccessPopup: React.FC<SuccessPopupProps> = ({ popup, onClose }) => {
  const [renderedPopup, setRenderedPopup] = useState<PopupPayload | null>(null);
  const [closing, setClosing] = useState(false);
  const autoTimerRef = React.useRef<number | null>(null);
  const exitTimerRef = React.useRef<number | null>(null);

  const clearTimers = () => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  };

  useEffect(() => {
    clearTimers();
    if (!popup) {
      if (renderedPopup) {
        setClosing(true);
        exitTimerRef.current = window.setTimeout(() => {
          setRenderedPopup(null);
          setClosing(false);
        }, 190);
      }
      return clearTimers;
    }

    setRenderedPopup(popup);
    setClosing(false);

    const duration = popup.durationMs ?? 1500;
    autoTimerRef.current = window.setTimeout(() => {
      setClosing(true);
      exitTimerRef.current = window.setTimeout(() => {
        onClose();
      }, 190);
    }, duration);

    return clearTimers;
  }, [popup?.id]);

  if (!renderedPopup) return null;

  const cfg = VARIANT_CONFIG[renderedPopup.variant];
  const duration = renderedPopup.durationMs ?? 1500;

  const handleDismiss = () => {
    if (closing) return;
    clearTimers();
    setClosing(true);
    exitTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 180);
  };

  return (
    <div
      key={renderedPopup.id}
      role="status"
      aria-live="polite"
      onClick={handleDismiss}
      className={`no-print fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#040914]/45 backdrop-blur-[2px] ${
        closing ? 'popup-backdrop-out' : 'popup-backdrop-in'
      }`}
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          handleDismiss();
        }}
        className={`relative w-full max-w-[320px] overflow-hidden rounded-2xl border ${cfg.cardBorder} bg-[#0E1B2E]/98 px-6 pb-6 pt-7 text-center ${cfg.glow} cursor-pointer select-none ${
          closing ? 'popup-card-out' : 'popup-card-in'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDismiss();
          }}
          aria-label="Close notification"
          className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-[#9CB3D1] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Animated Icon Ring */}
        <div className="relative mx-auto mb-3.5 flex h-16 w-16 items-center justify-center">
          <span
            className={`absolute inset-0 rounded-full border ${cfg.ringBorder} ${cfg.ringBg} popup-ring-pulse`}
          />
          <span
            className={`relative flex h-14 w-14 items-center justify-center rounded-full border ${cfg.ringBorder} ${cfg.badgeBg} popup-icon-pop`}
          >
            {renderedPopup.variant === 'success' && (
              <svg
                className={`h-8 w-8 ${cfg.iconColor}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 13l4 4L19 7" className="popup-check-draw" />
              </svg>
            )}
            {renderedPopup.variant === 'edit' && (
              <Pencil className={`h-6 w-6 ${cfg.iconColor}`} />
            )}
            {renderedPopup.variant === 'delete' && (
              <Trash2 className={`h-6 w-6 ${cfg.iconColor}`} />
            )}
            {renderedPopup.variant === 'error' && (
              <AlertCircle className={`h-7 w-7 ${cfg.iconColor}`} />
            )}
          </span>
        </div>

        <h3 className={`text-lg font-bold tracking-tight ${cfg.titleColor}`}>
          {renderedPopup.title}
        </h3>
        {renderedPopup.message && (
          <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-[#9CB3D1]">
            {renderedPopup.message}
          </p>
        )}

        {/* Auto-dismiss progress bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
          <div
            className={`h-full ${cfg.barColor} origin-left popup-progress-shrink`}
            style={{ animationDuration: `${duration}ms` }}
          />
        </div>
      </div>
    </div>
  );
};
