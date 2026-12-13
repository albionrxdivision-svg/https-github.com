import React, { useEffect, useState } from 'react';
import { Download, ImageIcon, X } from 'lucide-react';
import { getSlipPhoto } from '../utils/slipPhotoStore';

interface SlipPhotoModalProps {
  dataUrl: string | null;
  title?: string;
  onClose: () => void;
}

export const SlipPhotoModal: React.FC<SlipPhotoModalProps> = ({
  dataUrl,
  title = 'Deposit Slip Photo',
  onClose,
}) => {
  useEffect(() => {
    if (!dataUrl) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dataUrl, onClose]);

  if (!dataUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl border border-[#243B5E] bg-[#0B1628] overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#1E3352] bg-[#070E1A] px-4 py-3">
          <p className="truncate text-sm font-semibold text-[#F8FBFF]">{title}</p>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={dataUrl}
              download="deposit-slip.jpg"
              className="inline-flex items-center gap-1 rounded-md border border-[#243B5E] bg-[#091322] px-2.5 py-1 text-xs font-medium text-[#D4E2F4] hover:text-[#00D4FF]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close slip photo"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#243B5E] bg-[#091322] text-[#9CB3D1] hover:text-[#F8FBFF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex max-h-[75dvh] items-center justify-center bg-[#050B14] p-3 overflow-auto">
          <img
            src={dataUrl}
            alt={title}
            className="max-h-[70dvh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
      </div>
    </div>
  );
};

interface SlipPhotoCellProps {
  slipHash?: string;
  fallbackText?: string;
  onOpenPhoto: (dataUrl: string) => void;
}

export const SlipPhotoCell: React.FC<SlipPhotoCellProps> = ({
  slipHash,
  fallbackText,
  onOpenPhoto,
}) => {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const cleanHash = (slipHash || '').trim();
    if (!cleanHash) {
      setPhotoUrl(null);
      return;
    }
    void getSlipPhoto(cleanHash).then((url) => {
      if (active) setPhotoUrl(url);
    });
    return () => {
      active = false;
    };
  }, [slipHash]);

  const cleanFallback = (fallbackText || '').trim();
  const displayFallback =
    cleanFallback && cleanFallback !== 'Slip Photo' ? cleanFallback : '';

  if (photoUrl) {
    return (
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenPhoto(photoUrl)}
          className="group inline-flex items-center gap-1.5 rounded-md border border-[#243B5E] bg-[#091322] p-1 pr-2 hover:border-[#00D4FF] transition-colors cursor-pointer"
          title="View Slip Photo"
        >
          <img
            src={photoUrl}
            alt="Slip"
            className="h-7 w-7 rounded object-cover shrink-0"
          />
          <span className="text-[11px] font-medium text-[#00D4FF] group-hover:underline">
            View
          </span>
        </button>
        {displayFallback && (
          <span className="text-xs text-[#9CB3D1]">{displayFallback}</span>
        )}
      </div>
    );
  }

  if (slipHash) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-[#9CB3D1]">
        <ImageIcon className="h-3.5 w-3.5 text-[#738BA8]" />
        <span>{displayFallback || 'Slip Photo'}</span>
      </span>
    );
  }

  return <span>{cleanFallback || '-'}</span>;
};
