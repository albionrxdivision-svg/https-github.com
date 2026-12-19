import { Capacitor } from '@capacitor/core';

export type AppPlatformRole = 'member' | 'admin';

/**
 * Determines whether the app is running inside the Android Mobile APK
 * (bundled Capacitor WebView or live URL loaded inside Capacitor Android)
 * versus the public/admin Website in a standard browser.
 *
 * - Mobile APK  => Members (primary) + Admin (if Admin chooses to sign in)
 * - Website     => Admin ONLY
 */
export function isMobileApkRuntime(): boolean {
  if (import.meta.env.VITE_APP_PLATFORM === 'android_apk') {
    return true;
  }

  if (typeof window === 'undefined') {
    return false;
  }

  try {
    if (Capacitor.isNativePlatform()) {
      return true;
    }
  } catch {
    // Ignore bridge detection errors in non-native contexts
  }

  if (window.location.hostname === 'appassets.local') {
    return true;
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.userAgent.includes('RangpurDepotAPK')
  ) {
    return true;
  }

  return false;
}

export function getAllowedPlatformRole(): AppPlatformRole {
  return isMobileApkRuntime() ? 'member' : 'admin';
}
