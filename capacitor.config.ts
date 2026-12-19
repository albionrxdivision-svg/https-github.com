import type { CapacitorConfig } from '@capacitor/cli';

const liveServerUrl = (process.env.CAP_SERVER_URL || '').trim();

const config: CapacitorConfig = {
  appId: 'com.rafiqulislam.rangpurdepot',
  appName: 'RANGPUR DEPOT',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    ...(liveServerUrl ? { url: liveServerUrl, cleartext: false } : {}),
    allowNavigation: [
      '*.github.io',
      '*.firebaseapp.com',
      '*.web.app',
      '*.googleapis.com',
      'accounts.google.com',
    ],
  },
  android: {
    allowMixedContent: false,
    appendUserAgent: 'RangpurDepotAPK',
  },
};

export default config;
