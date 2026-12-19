import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AuthorizedDomainAlert } from './AuthorizedDomainAlert';

interface AppLoginScreenProps {
  isMobileApk: boolean;
  preferAdminPrompt?: boolean;
  initialLoginId?: string;
  cloudUser: User | null;
  cloudError?: string;
  cloudBusy: boolean;
  preferredCloudEmail?: string;
  canDismiss?: boolean;
  onDismiss?: () => void;
  onGoogleSignIn: (overrideHintEmail?: string) => Promise<void>;
  onLoginAttempt: (loginId: string, password: string) => Promise<string | null>;
}

export const AppLoginScreen: React.FC<AppLoginScreenProps> = ({
  isMobileApk,
  preferAdminPrompt = false,
  initialLoginId = '',
  cloudUser,
  cloudError = '',
  cloudBusy,
  preferredCloudEmail = '',
  canDismiss = false,
  onDismiss,
  onGoogleSignIn,
  onLoginAttempt,
}) => {
  const [loginId, setLoginId] = useState(preferAdminPrompt ? '' : initialLoginId);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!preferAdminPrompt && initialLoginId && !loginId) {
      setLoginId(initialLoginId);
    }
  }, [initialLoginId, loginId, preferAdminPrompt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!loginId.trim() || !password) {
      setErrorMessage('Please enter your Login ID and password.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const err = await onLoginAttempt(loginId, password);
      if (err) {
        setErrorMessage(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070E1A] text-[#F8FBFF] flex flex-col items-center justify-center px-3 sm:px-4 py-8">
      <div className="w-full max-w-md space-y-4">
        {canDismiss && onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center gap-2 rounded-lg border border-[#243B5E] bg-[#0E1B2E] px-3 py-2 text-xs font-medium text-[#9CB3D1] hover:text-[#F8FBFF] hover:bg-[#13243C] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Member Portal</span>
          </button>
        )}

        <div className="w-full rounded-2xl border border-[#1E3352] bg-[#0E1B2E] p-6 sm:p-7 shadow-2xl space-y-6">
          {/* Header matching Android AppLoginScreen */}
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#00D4FF]/35 bg-[#091322]">
              <ShieldCheck className="h-7 w-7 text-[#00D4FF]" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[#F8FBFF]">
              RANGPUR DEPOT
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                {!isMobileApk || preferAdminPrompt
                  ? 'Admin Login ID'
                  : 'Login ID (Member Code or Admin ID)'}
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#738BA8]" />
                <input
                  type="text"
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder={
                    !isMobileApk || preferAdminPrompt
                      ? 'Enter Admin Login ID'
                      : 'Enter Member Code or Admin ID'
                  }
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-9 pr-3 py-2.5 text-sm text-[#F8FBFF] placeholder:text-[#5B7290] focus:border-[#00D4FF] focus:outline-none min-h-[44px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#9CB3D1] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#738BA8]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-[#243B5E] bg-[#091322] pl-9 pr-10 py-2.5 text-sm text-[#F8FBFF] placeholder:text-[#5B7290] focus:border-[#00D4FF] focus:outline-none min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#738BA8] hover:text-[#F8FBFF] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 py-2.5 text-xs text-[#FDA4AF]">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#00D4FF] px-4 py-2.5 text-sm font-semibold text-[#061325] hover:bg-[#38E1FF] disabled:opacity-60 min-h-[46px] cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Signing In...'
                  : !isMobileApk || preferAdminPrompt
                    ? 'Sign In as Admin'
                    : 'Sign In'}
              </span>
            </button>
          </form>

          {(!cloudUser || cloudError) && (
            <div className="border-t border-[#172842] pt-4 space-y-3">
              {!cloudUser && (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void onGoogleSignIn(preferredCloudEmail || undefined)}
                  className="gsi-material-button w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-[#747775] bg-white px-3 py-2 text-xs font-semibold text-[#1F1F1F] hover:bg-[#F5F7FA] disabled:opacity-60 min-h-[42px] cursor-pointer"
                >
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="h-4 w-4 shrink-0"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                  <span>{cloudBusy ? 'Connecting...' : 'Sign in with Google (Auto-Sync)'}</span>
                </button>
              )}
              {cloudError && <AuthorizedDomainAlert error={cloudError} className="text-[11px]" />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
