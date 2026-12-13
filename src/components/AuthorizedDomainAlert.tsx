import React, { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { getLiveWebsiteBaseUrl } from '../utils/depotCalculators';
import { FIREBASE_PROJECT_ID } from '../services/cloudSync';

interface AuthorizedDomainAlertProps {
  error: string;
  className?: string;
}

const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;

export const AuthorizedDomainAlert: React.FC<AuthorizedDomainAlertProps> = ({
  error,
  className = '',
}) => {
  const [copiedHost, setCopiedHost] = useState<string>('');

  if (!error) return null;

  const lower = error.toLowerCase();
  const isUnauthorizedDomain =
    lower.includes('authorized domains') || lower.includes('unauthorized-domain');
  const needsNewTab =
    lower.includes('new browser tab') ||
    lower.includes('new tab') ||
    lower.includes('popup') ||
    lower.includes('chrome');

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const companionHost = currentHost.startsWith('ais-dev-')
    ? currentHost.replace(/^ais-dev-/, 'ais-pre-')
    : currentHost.startsWith('ais-pre-')
      ? currentHost.replace(/^ais-pre-/, 'ais-dev-')
      : '';

  const hostsToAuthorize = Array.from(
    new Set([currentHost, companionHost, 'netaichandroroy-droid.github.io'].filter(Boolean))
  ).filter((h) => h !== 'localhost' && h !== 'appassets.local');

  const publicBrowserUrl = getLiveWebsiteBaseUrl();

  const handleCopyHost = (host: string) => {
    navigator.clipboard?.writeText(host).catch(() => {});
    setCopiedHost(host);
    setTimeout(() => setCopiedHost(''), 2000);
  };

  return (
    <div
      className={`rounded-lg border border-[#FB7185]/35 bg-[#FB7185]/10 p-3 text-xs text-[#FDA4AF] space-y-2.5 ${className}`}
    >
      <p className="leading-relaxed">{error}</p>

      {isUnauthorizedDomain && (
        <div className="space-y-2 border-t border-[#FB7185]/25 pt-2.5">
          <p className="text-[11px] text-[#F8FBFF]/85">
            Copy these domain(s) and add them under{' '}
            <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>:
          </p>
          {hostsToAuthorize.map((host) => (
            <div
              key={host}
              className="flex items-center justify-between gap-2 rounded-md border border-[#243B5E] bg-[#091322] px-2.5 py-1.5"
            >
              <code className="truncate font-mono-num text-[11px] text-[#F8FBFF]">{host}</code>
              <button
                type="button"
                onClick={() => handleCopyHost(host)}
                className="inline-flex items-center gap-1 rounded border border-[#243B5E] bg-[#0E1B2E] px-2 py-1 text-[11px] font-medium text-[#00D4FF] hover:bg-[#13243C] shrink-0 cursor-pointer"
              >
                {copiedHost === host ? (
                  <>
                    <Check className="h-3 w-3 text-[#34F59B]" />
                    <span className="text-[#34F59B]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          ))}

          <a
            href={FIREBASE_AUTH_SETTINGS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#00D4FF] px-3 py-1.5 text-[11px] font-semibold text-[#061325] hover:bg-[#38E1FF]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open Firebase Authorized Domains</span>
          </a>
        </div>
      )}

      {!isUnauthorizedDomain && needsNewTab && typeof window !== 'undefined' && (
        <div className="border-t border-[#FB7185]/25 pt-2">
          <a
            href={publicBrowserUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#00D4FF] px-3 py-1.5 text-[11px] font-semibold text-[#061325] hover:bg-[#38E1FF]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open Website in Chrome</span>
          </a>
        </div>
      )}
    </div>
  );
};
