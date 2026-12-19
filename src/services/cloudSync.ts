import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  getLiveWebsiteBaseUrl,
  getPublicWebsiteBaseUrl,
  isDistributionMember,
} from '../utils/depotCalculators';
import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  memoryLocalCache,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AccountType,
  DepotAppState,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  OnlinePaymentConfig,
  TakaJomaStatus,
  TxType,
} from '../types/depot';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const RAW_FIRESTORE_DATABASE_ID = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId;
export const FIRESTORE_DATABASE_ID = RAW_FIRESTORE_DATABASE_ID || '';
export const DEFAULT_CLOUD_SYNC_EMAIL = '';
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const WORKSPACE_SCOPES = [GOOGLE_DRIVE_SCOPE] as const;

const COL_TRANSACTIONS = 'transactions';
const COL_MEMBERS = 'members';
const COL_TAKA_JOMA = 'takaJoma';
const COL_MONTHLY_SALES = 'monthlySales';
const COL_APP_CONFIG = 'appConfig';

const MAX_AMOUNT = 1_000_000_000;
const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const YEAR_MONTH_RE = /^[0-9]{4}-[0-9]{2}$/;
const PBKDF2_RE = /^pbkdf2_sha256\$[0-9]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let connectionTested = false;
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAtMs = 0;
let gsiLoadPromise: Promise<boolean> | null = null;

async function testConnection(db: Firestore): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function setDriveAccessToken(token: string | null, expiresInSec = 3500): void {
  if (!token) {
    cachedDriveAccessToken = null;
    cachedDriveTokenExpiresAtMs = 0;
    return;
  }
  const safeExpiresInSec = Number.isFinite(expiresInSec) && expiresInSec > 60 ? expiresInSec : 3500;
  const expiresAtMs = Date.now() + safeExpiresInSec * 1000;
  cachedDriveAccessToken = token;
  cachedDriveTokenExpiresAtMs = expiresAtMs;
}

export function getDriveAccessToken(): string | null {
  if (cachedDriveAccessToken) {
    if (!cachedDriveTokenExpiresAtMs || cachedDriveTokenExpiresAtMs > Date.now() + 15_000) {
      return cachedDriveAccessToken;
    }
    setDriveAccessToken(null);
  }
  return null;
}

export function clearDriveAccessToken(): void {
  setDriveAccessToken(null);
}

function ensureFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
    if (typeof window !== 'undefined') {
      void setPersistence(cachedAuth, browserLocalPersistence)
        .catch(() => setPersistence(cachedAuth!, browserSessionPersistence))
        .catch(() => setPersistence(cachedAuth!, inMemoryPersistence))
        .catch(() => {});
    }
  }
  if (!cachedDb) {
    const canUseIndexedDb = (() => {
      try {
        return typeof window !== 'undefined' && Boolean(window.indexedDB);
      } catch {
        return false;
      }
    })();
    const initDbWithMemoryFallback = () => {
      const memSettings = {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      };
      try {
        return RAW_FIRESTORE_DATABASE_ID
          ? initializeFirestore(cachedApp!, memSettings, RAW_FIRESTORE_DATABASE_ID)
          : initializeFirestore(cachedApp!, memSettings);
      } catch {
        return RAW_FIRESTORE_DATABASE_ID
          ? getFirestore(cachedApp!, RAW_FIRESTORE_DATABASE_ID)
          : getFirestore(cachedApp!);
      }
    };
    if (canUseIndexedDb) {
      try {
        const persistentSettings = {
          experimentalAutoDetectLongPolling: true,
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        };
        cachedDb = RAW_FIRESTORE_DATABASE_ID
          ? initializeFirestore(cachedApp, persistentSettings, RAW_FIRESTORE_DATABASE_ID)
          : initializeFirestore(cachedApp, persistentSettings);
      } catch {
        cachedDb = initDbWithMemoryFallback();
      }
    } else {
      cachedDb = initDbWithMemoryFallback();
    }
  }
  if (!connectionTested && typeof window !== 'undefined') {
    connectionTested = true;
    void testConnection(cachedDb);
  }
  return { app: cachedApp, auth: cachedAuth, db: cachedDb };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = cachedAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

if (typeof window !== 'undefined') {
  ensureFirebase();
  void loadGoogleGsiScript();
}

export function sanitizeId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `web_${Date.now()}`;
}

function todayIsoFallback(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function clampAmount(raw: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_AMOUNT);
}

function normalizeTxType(raw: unknown): TxType {
  const v = String(raw || '').trim().toLowerCase();
  return v === 'expense' ? 'expense' : 'income';
}

function normalizeAccountType(raw: unknown): AccountType {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'bank') return 'bank';
  if (v === 'mobile_bank' || v === 'mobilebank' || v === 'mfs') return 'mobile_bank';
  return 'cash';
}

function normalizeStatus(raw: unknown): TakaJomaStatus {
  const v = String(raw || '').trim().toUpperCase();
  if (v === 'PENDING') return 'PENDING';
  if (v === 'REJECTED') return 'REJECTED';
  return 'APPROVED';
}

export function extractCloudErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const rawMessage =
    typeof err === 'string'
      ? err
      : typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message || '').trim()
        : '';
  if (!rawMessage) return fallback;
  if (rawMessage.startsWith('{') && rawMessage.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
      if (parsed.error && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return rawMessage;
}

export function subscribeAuthUser(
  callback: (user: User | null, accessToken: string | null) => void
): () => void {
  const { auth } = ensureFirebase();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearDriveAccessToken();
      callback(null, null);
      return;
    }
    callback(user, getDriveAccessToken());
  });
}

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function consumeGoogleRedirectResult(): Promise<{
  user: User | null;
  accessToken?: string | null;
  apkDeepLinkUrl?: string;
  error?: unknown;
}> {
  const { auth } = ensureFirebase();
  try {
    const res = await getRedirectResult(auth);
    let apkDeepLinkUrl: string | undefined;
    let accessToken: string | null = null;
    if (res) {
      const cred = GoogleAuthProvider.credentialFromResult(res);
      if (cred?.accessToken) {
        setDriveAccessToken(cred.accessToken);
        accessToken = cred.accessToken;
      }
      if (cred?.idToken || cred?.accessToken) {
        const params = new URLSearchParams();
        if (cred.idToken) params.set('idToken', cred.idToken);
        if (cred.accessToken) params.set('accessToken', cred.accessToken);
        apkDeepLinkUrl = `rangpurdepot://google-auth#${params.toString()}`;
      }
    }
    return { user: res?.user || null, accessToken, apkDeepLinkUrl };
  } catch (err: unknown) {
    return { user: null, accessToken: null, error: err };
  }
}

export async function signInWithGoogleForApkBridge(loginHintEmail?: string): Promise<string> {
  const { auth } = ensureFirebase();
  const provider = new GoogleAuthProvider();
  const customParams: Record<string, string> = { prompt: 'select_account' };
  const cleanHint = (loginHintEmail || '').trim();
  if (cleanHint && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanHint)) {
    customParams.login_hint = cleanHint;
  }
  provider.setCustomParameters(customParams);
  try {
    const res = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(res);
    if (!cred?.idToken && !cred?.accessToken) {
      throw new Error('Could not obtain Google OAuth token.');
    }
    const params = new URLSearchParams();
    if (cred.idToken) params.set('idToken', cred.idToken);
    if (cred.accessToken) params.set('accessToken', cred.accessToken);
    return `rangpurdepot://google-auth#${params.toString()}`;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return '';
    }
    throw err;
  }
}

export function setupCapacitorGoogleAuthListener(
  onUser: (user: User) => void,
  onError: (err: unknown) => void
): () => void {
  if (!isNativeCapacitor()) return () => {};
  let removed = false;
  const listenerPromise = CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
    if (removed || !url || !url.startsWith('rangpurdepot://google-auth')) return;
    try {
      const fragment = url.includes('#') ? url.split('#')[1] : url.split('?')[1] || '';
      const params = new URLSearchParams(fragment);
      const idToken = params.get('idToken') || undefined;
      const accessToken = params.get('accessToken') || undefined;
      if (!idToken && !accessToken) {
        throw new Error('Missing Google credentials in deep link response.');
      }
      const { auth } = ensureFirebase();
      const credential = GoogleAuthProvider.credential(idToken, accessToken);
      const res = await signInWithCredential(auth, credential);
      if (accessToken) {
        setDriveAccessToken(accessToken);
      }
      await Browser.close().catch(() => {});
      onUser(res.user);
    } catch (err) {
      await Browser.close().catch(() => {});
      onError(err);
    }
  });

  return () => {
    removed = true;
    void listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}

function isLocalEmbeddedAssetHost(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitor()) return false;
  if (window.location.hostname === 'appassets.local') return true;
  if (window.location.hostname === 'localhost' && !window.location.port) return true;
  return false;
}

function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogleCloud(
  overrideWebsiteUrl?: string,
  loginHintEmail?: string,
  extraScopes: readonly string[] = [],
  allowScopeFallback = true
): Promise<User | null> {
  if (isNativeCapacitor()) {
    const cleanOverride = (overrideWebsiteUrl || '').trim();
    const isUsablePublicOverride =
      Boolean(cleanOverride) &&
      /^https:\/\//i.test(cleanOverride) &&
      !cleanOverride.includes('localhost') &&
      !cleanOverride.includes('appassets.local') &&
      !cleanOverride.includes('ais-dev-');
    const baseUrl = isUsablePublicOverride ? cleanOverride : getPublicWebsiteBaseUrl();
    const sep = baseUrl.includes('?') ? '&' : '?';
    const bridgeUrl = `${baseUrl}${sep}apk_auth=1`;
    await Browser.open({ url: bridgeUrl });
    return null;
  }

  if (isLocalEmbeddedAssetHost()) {
    throw new Error(
      'Google Sign-In cannot run on an offline local asset host. Open the live website in any browser (Chrome, Safari, Edge, Firefox) to connect Google Sync.'
    );
  }
  const { auth } = ensureFirebase();
  const buildProvider = (scopes: readonly string[]) => {
    const provider = new GoogleAuthProvider();
    for (const scope of scopes) {
      provider.addScope(scope);
    }
    const customParams: Record<string, string> = {};
    const cleanHint = (loginHintEmail || '').trim();
    if (loginHintEmail === '') {
      customParams.prompt = 'select_account';
    } else if (cleanHint && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanHint)) {
      customParams.login_hint = cleanHint;
    }
    if (Object.keys(customParams).length > 0) {
      provider.setCustomParameters(customParams);
    }
    return provider;
  };

  const provider = buildProvider(extraScopes);
  try {
    const res = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(res);
    if (credential?.accessToken && extraScopes.includes(GOOGLE_DRIVE_SCOPE)) {
      setDriveAccessToken(credential.accessToken);
    }
    return res.user;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (
      allowScopeFallback &&
      extraScopes.length > 0 &&
      (code === 'auth/access-denied' || code === 'auth/unauthorized-client')
    ) {
      const basicRes = await signInWithPopup(auth, buildProvider([]));
      return basicRes.user;
    }

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      if (isInsideIframe()) {
        throw new Error(
          'Sign-in popup was blocked inside this embedded frame. Please allow popups or open this website in a new browser tab to sign in with any Gmail account.'
        );
      }
      try {
        await signInWithRedirect(auth, provider);
        return null;
      } catch (redirectErr: unknown) {
        const redirectCode =
          typeof redirectErr === 'object' && redirectErr && 'code' in redirectErr
            ? String((redirectErr as { code?: unknown }).code || '')
            : '';
        if (redirectCode === 'auth/disallowed-useragent') {
          throw new Error(
            'This in-app browser blocks Google Sign-In. Please open the website in Chrome, Safari, Edge, or Firefox in a new tab.'
          );
        }
        throw new Error(
          'This browser blocked the Google Sign-In popup. Please allow popups or open the website in a standard browser tab (Chrome/Safari).'
        );
      }
    }

    if (code === 'auth/disallowed-useragent') {
      throw new Error(
        'This in-app browser blocks Google Sign-In. Please open the website in a standard browser tab (Chrome, Safari, Edge, or Firefox).'
      );
    }

    if (code === 'auth/cancelled-popup-request') {
      throw new Error('Previous Google Sign-In popup was cancelled. Please click Sign in with Google once.');
    }

    if (code === 'auth/popup-closed-by-user') {
      const isDriveFlow = extraScopes.includes(GOOGLE_DRIVE_SCOPE);
      if (isInsideIframe()) {
        throw new Error(
          isDriveFlow
            ? 'Google Drive popup was closed before finishing inside this embedded preview (or showed Error 403: access_denied). Open App in New Tab or add your Gmail under Google Cloud Test users / Publish App below.'
            : 'Google Sign-In popup was closed before finishing inside this embedded preview. Click "Open App in New Tab" below to sign in smoothly with any Gmail account.'
        );
      }
      throw new Error(
        isDriveFlow
          ? 'Google Drive popup was closed before finishing. If Google showed Error 403: access_denied (Testing mode), open Google Cloud Audience below to add your Gmail to Test users or click "Publish App".'
          : 'Google Sign-In popup was closed before finishing. Click Sign in with Google again or use Redirect Sign-In below.'
      );
    }

    if (code === 'auth/access-denied' || code === 'auth/unauthorized-client') {
      throw new Error(
        'Access blocked: This project is in Google OAuth Testing mode. Open Google Cloud Audience below and click "Publish App" (or add the Gmail under Test users) so any Gmail can sign in.'
      );
    }

    throw err;
  }
}

export async function signInWithGoogleRedirectFallback(
  loginHintEmail?: string,
  includeDriveScope = false
): Promise<void> {
  if (isInsideIframe()) {
    throw new Error(
      'Redirect sign-in cannot run inside an embedded frame. Click "Open App in New Tab" first.'
    );
  }
  const { auth } = ensureFirebase();
  const provider = new GoogleAuthProvider();
  if (includeDriveScope) {
    for (const scope of WORKSPACE_SCOPES) {
      provider.addScope(scope);
    }
  }
  const customParams: Record<string, string> = {};
  const cleanHint = (loginHintEmail || '').trim();
  if (loginHintEmail === '') {
    customParams.prompt = 'select_account';
  } else if (cleanHint && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanHint)) {
    customParams.login_hint = cleanHint;
  }
  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }
  await signInWithRedirect(auth, provider);
}

interface GoogleGsiWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          hint?: string;
          prompt?: string;
          callback: (resp: {
            access_token?: string;
            expires_in?: number;
            error?: string;
          }) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => {
          requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
        };
      };
    };
  };
}

function loadGoogleGsiScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  const w = window as GoogleGsiWindow;
  if (w.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(true);
  }
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      const started = Date.now();
      const poll = () => {
        if ((window as GoogleGsiWindow).google?.accounts?.oauth2?.initTokenClient) {
          resolve(true);
          return;
        }
        if (Date.now() - started > 4500) {
          resolve(false);
          return;
        }
        setTimeout(poll, 120);
      };
      poll();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean((window as GoogleGsiWindow).google?.accounts?.oauth2));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

export async function refreshDriveAccessTokenSilently(
  loginHintEmail?: string
): Promise<string | null> {
  const existing = getDriveAccessToken();
  if (existing) return existing;

  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '';
  if (!clientId || isNativeCapacitor() || isLocalEmbeddedAssetHost()) {
    return null;
  }

  const loaded = await loadGoogleGsiScript();
  if (!loaded) return null;

  const oauth2 = (window as GoogleGsiWindow).google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) return null;

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };

    const timer = setTimeout(() => finish(null), 6500);
    const cleanHint = (loginHintEmail || cachedAuth?.currentUser?.email || '').trim();

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_DRIVE_SCOPE,
        ...(cleanHint ? { hint: cleanHint } : {}),
        prompt: '',
        callback: (resp) => {
          clearTimeout(timer);
          if (resp?.access_token && !resp.error) {
            setDriveAccessToken(resp.access_token, Number(resp.expires_in) || 3500);
            finish(resp.access_token);
          } else {
            finish(null);
          }
        },
        error_callback: () => {
          clearTimeout(timer);
          finish(null);
        },
      });
      tokenClient.requestAccessToken({
        prompt: '',
        ...(cleanHint ? { hint: cleanHint } : {}),
      });
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

async function requestDriveAccessViaGsi(
  loginHintEmail?: string
): Promise<{ user: User; accessToken: string; driveEmail?: string } | null> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '';
  const oauth2 = (window as GoogleGsiWindow).google?.accounts?.oauth2;
  if (!clientId || !oauth2?.initTokenClient || isNativeCapacitor() || isLocalEmbeddedAssetHost()) {
    return null;
  }

  const { auth } = ensureFirebase();
  const forceSelectAccount = loginHintEmail === '';
  const cleanHint = forceSelectAccount
    ? ''
    : (loginHintEmail || auth.currentUser?.email || '').trim();

  const accessToken = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const finishOk = (token: string) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: `${GOOGLE_DRIVE_SCOPE} openid email profile`,
        ...(cleanHint ? { hint: cleanHint } : {}),
        prompt: forceSelectAccount ? 'select_account' : '',
        callback: (resp) => {
          if (resp?.access_token && !resp.error) {
            setDriveAccessToken(resp.access_token, Number(resp.expires_in) || 3500);
            finishOk(resp.access_token);
            return;
          }
          const errName = String(resp?.error || '');
          if (errName === 'access_denied') {
            finishErr(
              new Error(
                'Access blocked: This project is in Google OAuth Testing mode. Open Google Cloud Audience below and click "Publish App" (or add the Gmail under Test users) to allow Google Drive access.'
              )
            );
            return;
          }
          finishErr(
            new Error(
              'Google Drive permission was not granted. Please allow Google Drive file access to continue.'
            )
          );
        },
        error_callback: (err) => {
          const errType = String(err?.type || '');
          if (errType === 'popup_failed_to_open') {
            if (!isInsideIframe()) {
              void signInWithGoogleRedirectFallback(
                forceSelectAccount ? '' : cleanHint,
                true
              ).catch(() => {
                finishErr(
                  new Error(
                    'Google Drive popup was blocked. Please allow popups or use Redirect Sign-In below.'
                  )
                );
              });
              return;
            }
            finishErr(
              new Error(
                'Google Drive popup was blocked inside this embedded frame. Click "Open App in New Tab" below to connect Google Drive smoothly.'
              )
            );
            return;
          }
          if (errType === 'popup_closed') {
            finishErr(
              new Error(
                isInsideIframe()
                  ? 'Google Drive popup was closed before finishing inside this embedded preview (or showed Error 403: access_denied). Click "Open App in New Tab" or add your Gmail under Google Cloud Test users / Publish App below.'
                  : 'Google Drive popup was closed before finishing. If Google showed Error 403: access_denied (Testing mode), open Google Cloud Audience below to add your Gmail to Test users or click "Publish App".'
              )
            );
            return;
          }
          finishErr(
            new Error(err?.message || 'Could not authorize Google Drive access. Please try again.')
          );
        },
      });

      tokenClient.requestAccessToken({
        prompt: forceSelectAccount ? 'select_account' : '',
        ...(cleanHint ? { hint: cleanHint } : {}),
      });
    } catch (err) {
      finishErr(
        err instanceof Error ? err : new Error('Could not start Google Drive authorization.')
      );
    }
  });

  let resolvedDriveEmail = cleanHint;
  try {
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      if (info?.email) {
        resolvedDriveEmail = info.email.trim();
      }
    }
  } catch {
    // Keep hint fallback
  }

  if (auth.currentUser) {
    return {
      user: auth.currentUser,
      accessToken,
      driveEmail: resolvedDriveEmail || auth.currentUser.email || '',
    };
  }

  const credential = GoogleAuthProvider.credential(null, accessToken);
  const res = await signInWithCredential(auth, credential);
  return {
    user: res.user,
    accessToken,
    driveEmail: resolvedDriveEmail || res.user.email || '',
  };
}

export async function connectGoogleDriveOAuth(
  overrideWebsiteUrl?: string,
  loginHintEmail?: string
): Promise<{ user: User; accessToken: string; driveEmail?: string } | null> {
  if (
    !isNativeCapacitor() &&
    !isLocalEmbeddedAssetHost() &&
    typeof window !== 'undefined' &&
    cachedAuth?.currentUser
  ) {
    const loaded = await loadGoogleGsiScript();
    if (loaded && (window as GoogleGsiWindow).google?.accounts?.oauth2?.initTokenClient) {
      const gsiResult = await requestDriveAccessViaGsi(loginHintEmail);
      if (gsiResult) {
        return gsiResult;
      }
    }
  }

  const user = await signInWithGoogleCloud(
    overrideWebsiteUrl,
    loginHintEmail,
    WORKSPACE_SCOPES,
    false
  );
  if (!user) return null;
  const activeToken = getDriveAccessToken();
  if (!activeToken) {
    throw new Error(
      'Google Drive permission was not granted. Please select your Google account and allow Google Drive file access.'
    );
  }
  return {
    user,
    accessToken: activeToken,
    driveEmail: user.email || (loginHintEmail || '').trim() || undefined,
  };
}

export async function signOutGoogleCloud(): Promise<void> {
  const { auth } = ensureFirebase();
  clearDriveAccessToken();
  await signOut(auth);
}

export async function hasAnyCloudDepotData(uid: string): Promise<boolean> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const cols = [COL_MEMBERS, COL_TRANSACTIONS, COL_TAKA_JOMA, COL_MONTHLY_SALES];
  try {
    for (const colName of cols) {
      const snap = await getDocs(query(collection(db, 'users', cleanUid, colName), limit(1)));
      if (!snap.empty) return true;
    }
    return false;
  } catch {
    // On offline/network uncertainty, behave conservatively so we don't duplicate/overwrite
    return true;
  }
}

export async function pushAllLocalStateToCloud(
  uid: string,
  state: DepotAppState
): Promise<number> {
  let syncedCount = 0;

  for (const m of state.members) {
    try {
      await writeCloudMember(uid, m);
      syncedCount++;
    } catch {
      // Skip invalid local record without stopping full sync
    }
  }

  for (const tx of state.transactions) {
    try {
      await writeCloudTransaction(uid, tx);
      syncedCount++;
    } catch {
      // Skip invalid local record
    }
  }

  for (const dep of state.memberTakaJoma) {
    try {
      await writeCloudTakaJoma(uid, dep);
      syncedCount++;
    } catch {
      // Skip invalid local record
    }
  }

  for (const rec of state.monthlySales) {
    try {
      await writeCloudMonthlySales(uid, rec);
      syncedCount++;
    } catch {
      // Skip invalid local record
    }
  }

  try {
    await writeCloudOnlinePaymentConfig(uid, state.onlinePaymentConfig);
    syncedCount++;
  } catch {
    // Non-fatal
  }

  if (state.adminAuth?.passwordHash && PBKDF2_RE.test(state.adminAuth.passwordHash)) {
    try {
      await writeCloudAdminAuth(
        uid,
        state.adminAuth.loginId || 'rangpur',
        state.adminAuth.passwordHash,
        Boolean(state.adminAuth.defaultPassword)
      );
      syncedCount++;
    } catch {
      // Non-fatal
    }
  }

  if (state.memberAppDownloadUrl) {
    try {
      await writeCloudMemberAppLink(uid, state.memberAppDownloadUrl);
      syncedCount++;
    } catch {
      // Non-fatal
    }
  }

  return syncedCount;
}

export interface AppConfigCloudDoc {
  id: string;
  [key: string]: unknown;
}

export interface DepotCloudHandlers {
  onTransactions: (items: HisabTransaction[]) => void;
  onMembers: (items: Member[]) => void;
  onTakaJoma: (items: MemberTakaJoma[]) => void;
  onMonthlySales: (items: MonthlySalesRecord[]) => void;
  onAppConfig: (docs: AppConfigCloudDoc[]) => void;
  onError: (message: string) => void;
}

export function attachDepotCloudListeners(
  uid: string,
  handlers: DepotCloudHandlers
): () => void {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);

  const reportSnapshotError = (err: unknown, path: string, fallback: string) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (structuredErr) {
      handlers.onError(extractCloudErrorMessage(structuredErr, fallback));
    }
  };

  const unsubTx = onSnapshot(
    collection(db, 'users', cleanUid, COL_TRANSACTIONS),
    (snap) => {
      const items: HisabTransaction[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const amount = Number(d.amount) || 0;
        if (amount <= 0) return;
        items.push({
          id: docSnap.id,
          userId: String(d.ownerScope || d.userId || 'local_rafiqul'),
          type: normalizeTxType(d.type),
          amount,
          category: String(d.category || 'Other'),
          note: String(d.note || ''),
          date: String(d.date || todayIsoFallback()),
          account: normalizeAccountType(d.account),
        });
      });
      items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      handlers.onTransactions(items);
    },
    (err) =>
      reportSnapshotError(
        err,
        `users/${cleanUid}/${COL_TRANSACTIONS}`,
        'Cloud transactions sync error.'
      )
  );

  const unsubMembers = onSnapshot(
    collection(db, 'users', cleanUid, COL_MEMBERS),
    (snap) => {
      const items: Member[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const name = String(d.name || '').trim();
        if (!name) return;
        const activeFlag = d.active !== false;
        const depotVal = String(d.depot || '').trim();
        const desigStr = String(d.designation || '');
        const roleStr = String(d.role || '');
        const rawCategory = String(d.memberCategory || '').trim().toLowerCase();
        const inferredDistribution =
          rawCategory === 'distribution' ||
          isDistributionMember({
            id: docSnap.id,
            name,
            designation: desigStr,
            role: roleStr,
            phone: String(d.phone || ''),
            depot: depotVal,
            code: String(d.code || ''),
            area: String(d.area || ''),
            memberCategory: rawCategory,
          });
        items.push({
          id: docSnap.id,
          name,
          designation: desigStr,
          role: roleStr,
          phone: String(d.phone || ''),
          depot: depotVal,
          zone: depotVal,
          code: String(d.code || ''),
          area: String(d.area || ''),
          market: String(d.market || ''),
          active: activeFlag,
          isActive: activeFlag,
          createdAtMs: Number(d.clientCreatedAtMs) || Date.now(),
          passwordHash: String(d.passwordHash || ''),
          isDefaultPassword: d.defaultPassword !== false,
          email: String(d.email || ''),
          address: String(d.address || ''),
          joiningDate: String(d.joiningDate || ''),
          salesAmount: Math.max(0, Number(d.salesAmount) || 0),
          memberCategory: inferredDistribution ? 'distribution' : 'sales',
        });
      });
      handlers.onMembers(items);
    },
    (err) =>
      reportSnapshotError(err, `users/${cleanUid}/${COL_MEMBERS}`, 'Cloud members sync error.')
  );

  const unsubTakaJoma = onSnapshot(
    collection(db, 'users', cleanUid, COL_TAKA_JOMA),
    (snap) => {
      const items: MemberTakaJoma[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const name = String(d.name || '').trim();
        const amount = Number(d.amount) || 0;
        if (!name || amount <= 0) return;
        items.push({
          id: docSnap.id,
          memberId: String(d.memberId || 'admin_manual'),
          name,
          code: String(d.code || ''),
          depot: String(d.depot || ''),
          designation: String(d.designation || ''),
          area: String(d.area || ''),
          bankName: String(d.bankName || 'Cash'),
          amount,
          date: String(d.date || todayIsoFallback()),
          note: String(d.note || ''),
          slipHash: String(d.slipHash || ''),
          submittedByRole: String(d.submittedByRole || 'MEMBER'),
          createdAtMs: Number(d.clientCreatedAtMs) || Date.now(),
          approvalStatus: normalizeStatus(d.approvalStatus),
          reviewedAtMs: Number(d.reviewedAtMs) || 0,
        });
      });
      handlers.onTakaJoma(items);
    },
    (err) =>
      reportSnapshotError(
        err,
        `users/${cleanUid}/${COL_TAKA_JOMA}`,
        'Cloud deposits sync error.'
      )
  );

  const unsubSales = onSnapshot(
    collection(db, 'users', cleanUid, COL_MONTHLY_SALES),
    (snap) => {
      const items: MonthlySalesRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const yearMonth = String(d.yearMonth || '').trim();
        const code = String(d.code || '').trim();
        const name = String(d.name || '').trim();
        if (!yearMonth || (!code && !name)) return;
        items.push({
          id: docSnap.id,
          yearMonth,
          code,
          name: name || code,
          designation: String(d.designation || '').trim(),
          area: String(d.area || '').trim(),
          market: String(d.market || '').trim(),
          zone: String(d.zone || '').trim(),
          tpSales: Math.max(0, Number(d.tpSales) || 0),
          tpPlusVat: Math.max(0, Number(d.tpPlusVat) || 0),
          createdAtMs: Number(d.clientCreatedAtMs) || Date.now(),
        });
      });
      handlers.onMonthlySales(items);
    },
    (err) =>
      reportSnapshotError(
        err,
        `users/${cleanUid}/${COL_MONTHLY_SALES}`,
        'Cloud sales sync error.'
      )
  );

  const unsubConfig = onSnapshot(
    collection(db, 'users', cleanUid, COL_APP_CONFIG),
    (snap) => {
      const docs: AppConfigCloudDoc[] = [];
      snap.forEach((docSnap) => {
        docs.push({ id: docSnap.id, ...docSnap.data() });
      });
      handlers.onAppConfig(docs);
    },
    (err) =>
      reportSnapshotError(
        err,
        `users/${cleanUid}/${COL_APP_CONFIG}`,
        'Cloud config sync error.'
      )
  );

  return () => {
    unsubTx();
    unsubMembers();
    unsubTakaJoma();
    unsubSales();
    unsubConfig();
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  return code === 'permission-denied' || code.endsWith('/permission-denied');
}

function shouldRepairLegacyDoc(
  data: Record<string, unknown> | undefined,
  cleanUid: string,
  collectionName: string,
  expectedKeys: string[]
): boolean {
  if (!data) return false;
  if (String(data.userId || '').trim() !== cleanUid) return true;
  if (!data.createdAt) return true;
  if (collectionName === COL_APP_CONFIG) {
    const existingKeys = Object.keys(data);
    if (
      existingKeys.length !== expectedKeys.length ||
      expectedKeys.some((k) => !(k in data))
    ) {
      return true;
    }
  }
  return false;
}

async function upsertCompliantDoc(
  uid: string,
  collectionName: string,
  rawDocId: string,
  updatePayload: Record<string, unknown>
): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(rawDocId);
  const docPath = `users/${cleanUid}/${collectionName}/${docId}`;
  const docRef = doc(db, 'users', cleanUid, collectionName, docId);
  const createPayload: Record<string, unknown> = {
    userId: cleanUid,
    ...updatePayload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }

  if (existingSnap.exists()) {
    try {
      await updateDoc(docRef, {
        ...updatePayload,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (
        isPermissionDeniedError(err) &&
        shouldRepairLegacyDoc(
          existingSnap.data() as Record<string, unknown> | undefined,
          cleanUid,
          collectionName,
          Object.keys(createPayload)
        )
      ) {
        try {
          await deleteDoc(docRef);
          await setDoc(docRef, createPayload);
        } catch (repairErr) {
          handleFirestoreError(repairErr, OperationType.WRITE, docPath);
        }
      } else {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }
  } else {
    try {
      await setDoc(docRef, createPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  }
}

export async function writeCloudTransaction(
  uid: string,
  tx: HisabTransaction
): Promise<void> {
  const amount = clampAmount(tx.amount);
  if (amount <= 0) throw new Error('Invalid transaction amount.');
  const date = ISO_DATE_RE.test((tx.date || '').trim())
    ? tx.date.trim()
    : todayIsoFallback();
  const category = String(tx.category || 'Other').trim().slice(0, 60) || 'Other';
  const note = String(tx.note || '').trim().slice(0, 200);
  const ownerScope = sanitizeId(tx.userId || 'local_rafiqul');

  await upsertCompliantDoc(uid, COL_TRANSACTIONS, tx.id, {
    ownerScope,
    type: normalizeTxType(tx.type),
    amount,
    category,
    note,
    date,
    account: normalizeAccountType(tx.account),
  });
}

export async function deleteCloudTransaction(uid: string, id: string): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(id);
  const docPath = `users/${cleanUid}/${COL_TRANSACTIONS}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', cleanUid, COL_TRANSACTIONS, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function writeCloudMember(uid: string, member: Member): Promise<void> {
  const cleanName = String(member.name || '').trim().slice(0, 100);
  if (!cleanName) throw new Error('Member name is required.');
  const rawHash = String(member.passwordHash || '').trim();
  const cleanHash = PBKDF2_RE.test(rawHash) ? rawHash : '';
  const activeFlag = member.active ?? member.isActive ?? true;
  const depotValue = String(member.depot || member.zone || '').trim().slice(0, 100);
  const categoryValue =
    member.memberCategory === 'distribution' || isDistributionMember(member)
      ? 'distribution'
      : 'sales';

  await upsertCompliantDoc(uid, COL_MEMBERS, member.id, {
    name: cleanName,
    designation: String(member.designation || '').trim().slice(0, 100),
    role: String(member.role || '').trim().slice(0, 100),
    phone: String(member.phone || '').trim().slice(0, 40),
    depot: depotValue,
    code: String(member.code || '').trim().slice(0, 50),
    area: String(member.area || '').trim().slice(0, 100),
    market: String(member.market || '').trim().slice(0, 100),
    active: Boolean(activeFlag),
    clientCreatedAtMs: Math.max(0, Math.round(Number(member.createdAtMs) || Date.now())),
    passwordHash: cleanHash,
    defaultPassword: member.isDefaultPassword ?? true,
    email: String(member.email || '').trim().slice(0, 120),
    address: String(member.address || '').trim().slice(0, 250),
    joiningDate: String(member.joiningDate || '').trim().slice(0, 40),
    salesAmount: clampAmount(member.salesAmount || 0),
    memberCategory: categoryValue,
  });
}

export async function deleteCloudMember(uid: string, id: string): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(id);
  const docPath = `users/${cleanUid}/${COL_MEMBERS}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', cleanUid, COL_MEMBERS, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function writeCloudTakaJoma(
  uid: string,
  entry: MemberTakaJoma
): Promise<void> {
  const cleanName = String(entry.name || '').trim().slice(0, 100);
  const amount = clampAmount(entry.amount);
  if (!cleanName || amount <= 0) throw new Error('Invalid deposit entry.');
  const cleanMemberId = String(entry.memberId || 'admin_manual').trim().slice(0, 128) || 'admin_manual';
  const cleanRole =
    String(entry.submittedByRole || '').trim().toUpperCase() === 'ADMIN'
      ? 'ADMIN'
      : 'MEMBER';
  const cleanDate = String(entry.date || todayIsoFallback()).trim().slice(0, 40) || todayIsoFallback();

  await upsertCompliantDoc(uid, COL_TAKA_JOMA, entry.id, {
    memberId: cleanMemberId,
    name: cleanName,
    code: String(entry.code || '').trim().slice(0, 50),
    depot: String(entry.depot || '').trim().slice(0, 100),
    designation: String(entry.designation || '').trim().slice(0, 100),
    area: String(entry.area || '').trim().slice(0, 100),
    bankName: String(entry.bankName || 'Cash').trim().slice(0, 120),
    amount,
    date: cleanDate,
    note: String(entry.note || '').trim().slice(0, 300),
    slipHash: String(entry.slipHash || '').trim().slice(0, 128),
    submittedByRole: cleanRole,
    clientCreatedAtMs: Math.max(0, Math.round(Number(entry.createdAtMs) || Date.now())),
    approvalStatus: normalizeStatus(entry.approvalStatus),
    reviewedAtMs: Math.max(0, Math.round(Number(entry.reviewedAtMs) || 0)),
  });
}

export async function updateCloudTakaJomaStatus(
  uid: string,
  id: string,
  nextStatus: TakaJomaStatus
): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(id);
  const docPath = `users/${cleanUid}/${COL_TAKA_JOMA}/${docId}`;
  const docRef = doc(db, 'users', cleanUid, COL_TAKA_JOMA, docId);
  try {
    await updateDoc(docRef, {
      approvalStatus: normalizeStatus(nextStatus),
      reviewedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteCloudTakaJoma(uid: string, id: string): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(id);
  const docPath = `users/${cleanUid}/${COL_TAKA_JOMA}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', cleanUid, COL_TAKA_JOMA, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function writeCloudMonthlySales(
  uid: string,
  record: MonthlySalesRecord
): Promise<void> {
  const cleanMonth = String(record.yearMonth || '').trim();
  const cleanCode = String(record.code || '').trim().slice(0, 50);
  const cleanName = (String(record.name || '').trim() || cleanCode).slice(0, 120);
  if (!YEAR_MONTH_RE.test(cleanMonth) || !cleanName) {
    throw new Error('Invalid sales month or member name.');
  }

  await upsertCompliantDoc(uid, COL_MONTHLY_SALES, record.id, {
    yearMonth: cleanMonth,
    code: cleanCode,
    name: cleanName,
    designation: String(record.designation || '').trim().slice(0, 100),
    area: String(record.area || '').trim().slice(0, 100),
    market: String(record.market || '').trim().slice(0, 100),
    zone: String(record.zone || '').trim().slice(0, 100),
    tpSales: clampAmount(record.tpSales),
    tpPlusVat: clampAmount(record.tpPlusVat),
    clientCreatedAtMs: Math.max(0, Math.round(Number(record.createdAtMs) || Date.now())),
  });
}

export async function deleteCloudMonthlySales(uid: string, id: string): Promise<void> {
  const { db } = ensureFirebase();
  const cleanUid = sanitizeId(uid);
  const docId = sanitizeId(id);
  const docPath = `users/${cleanUid}/${COL_MONTHLY_SALES}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', cleanUid, COL_MONTHLY_SALES, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function writeCloudOnlinePaymentConfig(
  uid: string,
  config: OnlinePaymentConfig
): Promise<void> {
  const accountsJson = JSON.stringify(config.accounts || []).slice(0, 10000);
  await upsertCompliantDoc(uid, COL_APP_CONFIG, 'online_payment', {
    onlinePaymentEnabled: Boolean(config.isOnlinePaymentEnabled),
    accountsJson,
  });
}

export async function writeCloudAdminAuth(
  uid: string,
  loginId: string,
  passwordHash: string,
  defaultPassword: boolean
): Promise<void> {
  const cleanLoginId = String(loginId || 'rangpur')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 30);
  if (cleanLoginId.length < 3) {
    throw new Error('Login ID must be at least 3 valid characters.');
  }
  if (!PBKDF2_RE.test(passwordHash)) {
    throw new Error('Password hash must use PBKDF2-SHA256 format.');
  }
  await upsertCompliantDoc(uid, COL_APP_CONFIG, 'admin_auth', {
    loginId: cleanLoginId,
    passwordHash,
    defaultPassword: Boolean(defaultPassword),
  });
}

export async function writeCloudMemberAppLink(
  uid: string,
  downloadUrl: string
): Promise<void> {
  const cleanUrl = String(downloadUrl || '').trim().slice(0, 500);
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Download URL must start with http:// or https://');
  }
  await upsertCompliantDoc(uid, COL_APP_CONFIG, 'member_app_link', {
    downloadUrl: cleanUrl,
  });
}

export async function writeCloudDriveBackupMeta(
  uid: string,
  meta: {
    driveConnected: boolean;
    driveEmail: string;
    driveFileId: string;
    driveAutoBackupEnabled: boolean;
    lastBackupAtMs: number;
    lastBackupSummary: string;
  }
): Promise<void> {
  await upsertCompliantDoc(uid, COL_APP_CONFIG, 'drive_backup', {
    driveConnected: Boolean(meta.driveConnected),
    driveEmail: String(meta.driveEmail || '').trim().slice(0, 120),
    driveFileId: String(meta.driveFileId || '').trim().slice(0, 200),
    driveAutoBackupEnabled: Boolean(meta.driveAutoBackupEnabled),
    lastBackupAtMs: Math.max(0, Math.round(Number(meta.lastBackupAtMs) || 0)),
    lastBackupSummary: String(meta.lastBackupSummary || '').trim().slice(0, 250),
  });
}

