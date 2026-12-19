import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';

interface AdminDeletePasswordModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  adminLoginId: string;
  onVerifyPassword: (password: string) => Promise<boolean>;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export const AdminDeletePasswordModal: React.FC<AdminDeletePasswordModalProps> = ({
  isOpen,
  title,
  description,
  adminLoginId,
  onVerifyPassword,
  onConfirm,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setShowPassword(false);
      setError('');
      setSubmitting(false);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, title, description]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onCancel]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!password) {
      setError('Please enter the Admin password to delete.');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const ok = await onVerifyPassword(password);
      if (!ok) {
        setError('Incorrect Admin password. Nothing was deleted.');
        setSubmitting(false);
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Admin Password Required to Delete'}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!submitting) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#243B5E] bg-[#0B1628] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#FB7185]/45 bg-[#FB7185]/15 text-[#FB7185] shrink-0">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#F8FBFF] truncate">
                {title || 'Admin Password Required'}
              </h3>
              <p className="text-[11px] text-[#9CB3D1]">
                Admin ID: <span className="font-mono-num text-[#00D4FF]">{adminLoginId || 'rangpur'}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="rounded-lg border border-[#243B5E] p-1.5 text-[#9CB3D1] hover:text-[#F8FBFF] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#FB7185]/25 bg-[#091322] px-3.5 py-2.5 text-xs text-[#E2E8F0] leading-relaxed">
          {description}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label
              htmlFor="admin-delete-password-input"
              className="block text-xs font-medium text-[#9CB3D1] mb-1.5"
            >
              Enter Admin Password to Confirm Delete
            </label>
            <div className="relative">
              <input
                id="admin-delete-password-input"
                ref={inputRef}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Admin password"
                disabled={submitting}
                className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-3 pr-10 py-2.5 text-sm text-[#F8FBFF] placeholder:text-[#5F7897] focus:border-[#FB7185] focus:outline-none min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#738BA8] hover:text-[#F8FBFF] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {error && (
              <p className="mt-1.5 text-xs font-medium text-[#FDA4AF]">{error}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="rounded-lg border border-[#243B5E] bg-[#091322] px-4 py-2 text-xs font-medium text-[#D4E2F4] hover:bg-[#13243C] disabled:opacity-50 min-h-[38px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FB7185] px-4 py-2 text-xs font-semibold text-[#1A050A] hover:bg-[#FDA4AF] disabled:opacity-60 min-h-[38px] cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Confirm Delete</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
