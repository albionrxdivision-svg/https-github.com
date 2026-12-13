import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AccountType,
  HisabTransaction,
  Member,
  MemberTakaJoma,
  MonthlySalesRecord,
  TakaJomaStatus,
  TxType,
} from '../types/depot';
import { currentYearMonth, sanitizeId, todayIso } from '../utils/depotCalculators';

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

let connectionTestStarted = false;

export async function testConnection(): Promise<void> {
  if (connectionTestStarted) return;
  connectionTestStarted = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractCloudErrorMessage(err: unknown, fallback = 'Cloud sync error.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw || fallback;
}

function safeId(rawId: string | undefined, prefix: string): string {
  const base = sanitizeId(rawId || `${prefix}_${Date.now()}`);
  return (base || `${prefix}_${Date.now()}`).slice(0, 128);
}

function safeIsoDate(val?: string): string {
  const trimmed = (val || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : todayIso();
}

function safeYearMonth(val?: string): string {
  const trimmed = (val || '').trim();
  return /^\d{4}-\d{2}$/.test(trimmed) ? trimmed : currentYearMonth();
}

function safeNonNegNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeTxType(val: unknown): TxType {
  return val === 'income' ? 'income' : 'expense';
}

function safeAccountType(val: unknown): AccountType {
  if (val === 'cash' || val === 'mobile_bank' || val === 'bank') return val;
  return 'cash';
}

function safeApprovalStatus(val: unknown): TakaJomaStatus {
  const upper = String(val || 'PENDING').toUpperCase();
  if (upper === 'APPROVED' || upper === 'REJECTED' || upper === 'PENDING') return upper;
  return 'PENDING';
}

export function subscribeAuthUser(callback: (user: User | null) => void): () => void {
  try {
    return onAuthStateChanged(auth, (user) => {
      if (user) void testConnection();
      callback(user);
    });
  } catch {
    return () => {};
  }
}

export async function signInWithGoogleCloud(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutGoogleCloud(): Promise<void> {
  await signOut(auth);
}

export interface CloudListenersCallbacks {
  onTransactions: (items: HisabTransaction[]) => void;
  onMembers: (items: Member[]) => void;
  onTakaJoma: (items: MemberTakaJoma[]) => void;
  onMonthlySales: (items: MonthlySalesRecord[]) => void;
  onAppConfig: (docs: Array<Record<string, unknown>>) => void;
  onError: (message: string) => void;
}

export function attachDepotCloudListeners(uid: string, callbacks: CloudListenersCallbacks): () => void {
  const safeUid = safeId(uid, 'user');
  const unsubs: Unsubscribe[] = [];

  const bindUserOwned = (colName: string, onData: (docs: Array<Record<string, unknown>>) => void) => {
    const path = `users/${safeUid}/${colName}`;
    const q = query(collection(db, 'users', safeUid, colName), where('userId', '==', safeUid), limit(1000));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => {
          const data = d.data();
          const clientCreatedAtMs =
            typeof data.clientCreatedAtMs === 'number'
              ? data.clientCreatedAtMs
              : typeof data.createdAtMs === 'number'
                ? data.createdAtMs
                : undefined;
          return {
            id: d.id,
            ...data,
            ...(clientCreatedAtMs !== undefined ? { createdAtMs: clientCreatedAtMs } : {}),
          };
        });
        onData(docs);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrapped) {
          callbacks.onError(extractCloudErrorMessage(wrapped, `Cloud sync error on ${colName}`));
        }
      }
    );
    unsubs.push(unsub);
  };

  bindUserOwned('transactions', (docs) => callbacks.onTransactions(docs as unknown as HisabTransaction[]));
  bindUserOwned('members', (docs) => callbacks.onMembers(docs as unknown as Member[]));
  bindUserOwned('takaJoma', (docs) => callbacks.onTakaJoma(docs as unknown as MemberTakaJoma[]));
  bindUserOwned('monthlySales', (docs) => callbacks.onMonthlySales(docs as unknown as MonthlySalesRecord[]));

  const configPath = `users/${safeUid}/appConfig`;
  const configQ = query(collection(db, 'users', safeUid, 'appConfig'), limit(20));
  unsubs.push(
    onSnapshot(
      configQ,
      (snap) => {
        callbacks.onAppConfig(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, configPath);
        } catch (wrapped) {
          callbacks.onError(extractCloudErrorMessage(wrapped, 'Cloud sync error on appConfig'));
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function writeCloudTransaction(uid: string, tx: HisabTransaction): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(tx.id, 'tx');
  const path = `users/${safeUid}/transactions/${docId}`;
  const ref = doc(db, 'users', safeUid, 'transactions', docId);
  const updatable = {
    type: safeTxType(tx.type),
    amount: safeNonNegNum(tx.amount),
    category: (tx.category || 'Other').trim().slice(0, 60) || 'Other',
    note: (tx.note || '').trim().slice(0, 200),
    date: safeIsoDate(tx.date),
    account: safeAccountType(tx.account),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        ownerScope: safeId(tx.ownerScope || tx.userId || 'local_rafiqul', 'local_rafiqul'),
        ...updatable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudTransaction(uid: string, id: string): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(id, 'tx');
  const path = `users/${safeUid}/transactions/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'transactions', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function writeCloudMember(uid: string, member: Member): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(member.id, 'member');
  const path = `users/${safeUid}/members/${docId}`;
  const ref = doc(db, 'users', safeUid, 'members', docId);
  const updatable = {
    name: (member.name || 'Unnamed').trim().slice(0, 120) || 'Unnamed',
    designation: (member.designation || '').trim().slice(0, 80),
    market: (member.market || '').trim().slice(0, 120),
    phone: (member.phone || '').trim().slice(0, 40),
    depot: (member.depot || member.zone || 'Rangpur Depot').trim().slice(0, 120),
    zone: (member.zone || member.depot || '').trim().slice(0, 120),
    role: (member.role || '').trim().slice(0, 80),
    code: (member.code || '').trim().slice(0, 60),
    area: (member.area || '').trim().slice(0, 120),
    email: (member.email || '').trim().slice(0, 120),
    address: (member.address || '').trim().slice(0, 200),
    joiningDate: (member.joiningDate || '').trim().slice(0, 20),
    active: Boolean(member.active ?? member.isActive ?? true),
    memberCategory: (member.memberCategory || 'sales').trim().slice(0, 32) || 'sales',
    salesAmount: safeNonNegNum(member.salesAmount),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        ...updatable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudMember(uid: string, id: string): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(id, 'member');
  const path = `users/${safeUid}/members/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'members', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function writeCloudTakaJoma(uid: string, entry: MemberTakaJoma): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(entry.id, 'dep');
  const path = `users/${safeUid}/takaJoma/${docId}`;
  const ref = doc(db, 'users', safeUid, 'takaJoma', docId);
  const approvalStatus = safeApprovalStatus(entry.approvalStatus);
  const reviewedAtMs = safeNonNegNum(entry.reviewedAtMs);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        approvalStatus,
        reviewedAtMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        memberId: (entry.memberId || 'admin_manual').trim().slice(0, 128) || 'admin_manual',
        name: (entry.name || 'Admin Entry').trim().slice(0, 120) || 'Admin Entry',
        code: (entry.code || '').trim().slice(0, 60),
        depot: (entry.depot || 'Rangpur Depot').trim().slice(0, 120),
        designation: (entry.designation || '').trim().slice(0, 80),
        area: (entry.area || '').trim().slice(0, 120),
        bankName: (entry.bankName || 'Cash').trim().slice(0, 120),
        amount: safeNonNegNum(entry.amount),
        date: (entry.date || todayIso()).trim().slice(0, 20),
        note: (entry.note || '').trim().slice(0, 250),
        slipHash: (entry.slipHash || '').trim().slice(0, 128),
        submittedByRole: (entry.submittedByRole || 'ADMIN').trim().slice(0, 32) || 'ADMIN',
        clientCreatedAtMs: safeNonNegNum(entry.createdAtMs || Date.now()),
        approvalStatus,
        reviewedAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudTakaJomaStatus(
  uid: string,
  id: string,
  approvalStatus: 'APPROVED' | 'REJECTED' | 'PENDING'
): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(id, 'dep');
  const path = `users/${safeUid}/takaJoma/${docId}`;
  const ref = doc(db, 'users', safeUid, 'takaJoma', docId);
  try {
    await updateDoc(ref, {
      approvalStatus: safeApprovalStatus(approvalStatus),
      reviewedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudTakaJoma(uid: string, id: string): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(id, 'dep');
  const path = `users/${safeUid}/takaJoma/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'takaJoma', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function writeCloudMonthlySales(uid: string, record: MonthlySalesRecord): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(record.id, 'sales');
  const path = `users/${safeUid}/monthlySales/${docId}`;
  const ref = doc(db, 'users', safeUid, 'monthlySales', docId);
  const updatable = {
    yearMonth: safeYearMonth(record.yearMonth),
    code: (record.code || '').trim().slice(0, 60),
    name: (record.name || 'Unnamed').trim().slice(0, 120) || 'Unnamed',
    designation: (record.designation || '').trim().slice(0, 80),
    area: (record.area || '').trim().slice(0, 120),
    market: (record.market || '').trim().slice(0, 120),
    zone: (record.zone || '').trim().slice(0, 120),
    tpSales: safeNonNegNum(record.tpSales),
    tpPlusVat: safeNonNegNum(record.tpPlusVat),
    clientCreatedAtMs: safeNonNegNum(record.createdAtMs || Date.now()),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        ...updatable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudMonthlySales(uid: string, id: string): Promise<void> {
  const safeUid = safeId(uid, 'user');
  const docId = safeId(id, 'sales');
  const path = `users/${safeUid}/monthlySales/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'monthlySales', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
