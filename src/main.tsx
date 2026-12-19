import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __checkDepotAppUpdate?: () => Promise<'updated' | 'up_to_date' | 'unavailable'>;
  }
}

const AUTO_APP_UPDATE_KEY = 'rangpur_depot_auto_app_update_v1';
const RELOADED_BUILD_SESSION_KEY = 'rangpur_depot_reloaded_build_id_v1';
const CURRENT_BUILD_ID = String(import.meta.env.VITE_APP_BUILD_ID || '').trim();

function isAutoAppUpdateEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_APP_UPDATE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function canCheckLiveUpdates(): boolean {
  if (typeof window === 'undefined') return false;
  if (!import.meta.env.PROD) return false;
  if (window.location.hostname === 'appassets.local') return false;
  return (
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

async function clearRuntimeCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
  } catch {
    // Ignore cache clear failures
  }
}

function resolveAppBasePath(): string {
  const rawBase = String(import.meta.env.BASE_URL || '/').trim();
  if (!rawBase || rawBase === './') return '/';
  const withLeading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

async function fetchLatestBuildId(): Promise<string | null> {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return null;
  }
  try {
    const appBase = resolveAppBasePath();
    const url = new URL(`${appBase}version.json`, window.location.origin);
    url.searchParams.set('t', String(Date.now()));
    const res = await fetch(url.toString(), {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    return typeof data?.buildId === 'string' && data.buildId.trim()
      ? data.buildId.trim()
      : null;
  } catch {
    return null;
  }
}

if (canCheckLiveUpdates()) {
  let reloadingForUpdate = false;
  let lastCheckMs = 0;
  const appBase = resolveAppBasePath();
  const swUrl = `${appBase}sw.js`;

  const triggerCleanReload = (targetBuildId?: string) => {
    if (reloadingForUpdate) return;
    if (targetBuildId) {
      try {
        if (sessionStorage.getItem(RELOADED_BUILD_SESSION_KEY) === targetBuildId) {
          return;
        }
        sessionStorage.setItem(RELOADED_BUILD_SESSION_KEY, targetBuildId);
      } catch {
        // Ignore sessionStorage errors
      }
    }
    reloadingForUpdate = true;
    window.location.reload();
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isAutoAppUpdateEnabled()) {
        triggerCleanReload();
      }
    });
  }

  const checkLiveAppUpdate = async (options?: {
    forceReload?: boolean;
  }): Promise<'updated' | 'up_to_date' | 'unavailable'> => {
    try {
      let swHasUpdate = false;

      if ('serviceWorker' in navigator) {
        const reg =
          (await navigator.serviceWorker.getRegistration(appBase)) ||
          (await navigator.serviceWorker.register(swUrl, { scope: appBase }).catch(() => undefined));

        if (reg) {
          await reg.update().catch(() => {});

          if (reg.waiting) {
            swHasUpdate = true;
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else if (reg.installing) {
            swHasUpdate = true;
            const installing = reg.installing;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && reg.waiting) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          }
        }
      }

      const remoteBuildId = await fetchLatestBuildId();
      if (remoteBuildId && CURRENT_BUILD_ID && remoteBuildId !== CURRENT_BUILD_ID) {
        let alreadyReloadedForBuild = false;
        try {
          alreadyReloadedForBuild =
            sessionStorage.getItem(RELOADED_BUILD_SESSION_KEY) === remoteBuildId;
        } catch {
          alreadyReloadedForBuild = false;
        }

        if (!alreadyReloadedForBuild) {
          await clearRuntimeCaches();
          if (isAutoAppUpdateEnabled() || options?.forceReload) {
            triggerCleanReload(remoteBuildId);
          }
          return 'updated';
        }
      }

      if (swHasUpdate) {
        if (options?.forceReload || isAutoAppUpdateEnabled()) {
          window.setTimeout(() => triggerCleanReload(), 500);
        }
        return 'updated';
      }

      return 'up_to_date';
    } catch {
      return 'unavailable';
    }
  };

  window.__checkDepotAppUpdate = () => checkLiveAppUpdate({ forceReload: true });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register(swUrl, { scope: appBase })
      .then((reg) => {
        lastCheckMs = Date.now();
        void reg.update().catch(() => {});
      })
      .catch(() => {
        // Ignore SW registration failures in embedded contexts
      });
  }

  window.setTimeout(() => {
    if (isAutoAppUpdateEnabled()) {
      void checkLiveAppUpdate();
    }
  }, 1500);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !isAutoAppUpdateEnabled()) return;
    const now = Date.now();
    if (now - lastCheckMs < 15_000) return;
    lastCheckMs = now;
    void checkLiveAppUpdate();
  });

  window.addEventListener('online', () => {
    if (!isAutoAppUpdateEnabled()) return;
    lastCheckMs = Date.now();
    void checkLiveAppUpdate();
  });

  window.setInterval(() => {
    if (document.visibilityState !== 'visible' || !isAutoAppUpdateEnabled()) return;
    const now = Date.now();
    if (now - lastCheckMs < 55_000) return;
    lastCheckMs = now;
    void checkLiveAppUpdate();
  }, 60_000);
} else {
  window.__checkDepotAppUpdate = async () => 'unavailable';
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          void reg.unregister();
        });
      })
      .catch(() => {});
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const guardKey = 'rangpur_depot_preload_recover_v1';
      if (sessionStorage.getItem(guardKey) === '1') return;
      sessionStorage.setItem(guardKey, '1');
    } catch {
      // Ignore storage failures in private browsers
    }
    void clearRuntimeCaches().finally(() => {
      window.location.reload();
    });
  });
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: unknown) {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'Unexpected browser rendering error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen bg-[#070E1A] text-[#F8FBFF] flex items-center justify-center p-4"
          style={{
            minHeight: '100vh',
            backgroundColor: '#070E1A',
            color: '#F8FBFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#1E3352] bg-[#0E1B2E] p-6 text-center space-y-4 shadow-2xl"
            style={{
              width: '100%',
              maxWidth: '420px',
              borderRadius: '16px',
              border: '1px solid #1E3352',
              backgroundColor: '#0E1B2E',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <h1 className="text-lg font-bold text-[#F8FBFF]">RANGPUR DEPOT</h1>
            <p className="text-xs text-[#9CB3D1] leading-relaxed" style={{ margin: '12px 0' }}>
              {this.state.message || 'Please reload to open the app cleanly in this browser.'}
            </p>
            <button
              type="button"
              onClick={() => {
                void clearRuntimeCaches().finally(() => window.location.reload());
              }}
              className="inline-flex items-center justify-center rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-[#38E1FF] cursor-pointer"
              style={{
                backgroundColor: '#00D4FF',
                color: '#061325',
                borderRadius: '8px',
                padding: '10px 16px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Reload Website
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}
