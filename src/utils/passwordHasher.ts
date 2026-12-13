import { AdminAuthConfig, Member } from '../types/depot';

const ALGORITHM_PREFIX = 'pbkdf2_sha256';
const DEFAULT_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const KEY_LENGTH_BITS = 256;
const PBKDF2_RE = /^pbkdf2_sha256\$[0-9]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number,
  keyLengthBits: number
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    keyLengthBits
  );
  return new Uint8Array(bits);
}

export function isPbkdf2Hash(value: string | undefined | null): boolean {
  return PBKDF2_RE.test(String(value || '').trim());
}

export async function hashPasswordPbkdf2(
  rawPassword: string,
  minLength = 4
): Promise<string> {
  if (rawPassword.length < minLength || rawPassword.length > 128) {
    throw new Error(`Password must be between ${minLength} and 128 characters.`);
  }
  const salt = new Uint8Array(SALT_BYTES);
  window.crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(
    rawPassword,
    salt,
    DEFAULT_ITERATIONS,
    KEY_LENGTH_BITS
  );
  return `${ALGORITHM_PREFIX}$${DEFAULT_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

export async function verifyPasswordPbkdf2(
  rawPassword: string,
  storedHash: string
): Promise<boolean> {
  if (!rawPassword || !storedHash) return false;
  const parts = storedHash.trim().split('$');
  if (parts.length !== 4 || parts[0] !== ALGORITHM_PREFIX) return false;
  const iterations = Number.parseInt(parts[1] || '', 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) {
    return false;
  }
  const salt = base64ToBytes(parts[2] || '');
  const expected = base64ToBytes(parts[3] || '');
  if (!salt || !expected || salt.length === 0 || expected.length === 0) {
    return false;
  }
  const actual = await derivePbkdf2Bits(
    rawPassword,
    salt,
    iterations,
    expected.length * 8
  );
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= actual[i] ^ expected[i];
  }
  return diff === 0;
}

export async function verifyAdminCredentials(
  loginId: string,
  rawPassword: string,
  adminAuth: AdminAuthConfig
): Promise<boolean> {
  const cleanedInputId = loginId.trim().toLowerCase();
  const storedId = (adminAuth.loginId || 'rangpur').trim().toLowerCase();
  if (!cleanedInputId || cleanedInputId !== storedId) {
    return false;
  }

  const storedHash = (adminAuth.passwordHash || '').trim();
  if (!storedHash) {
    return rawPassword === 'rangpur';
  }
  if (isPbkdf2Hash(storedHash)) {
    const ok = await verifyPasswordPbkdf2(rawPassword, storedHash);
    if (ok) return true;
    return Boolean(adminAuth.defaultPassword && rawPassword === 'rangpur');
  }
  // Legacy plain passcode fallback
  return rawPassword === storedHash || rawPassword.trim() === storedHash;
}

export type MemberVerifyResult =
  | { status: 'success'; member: Member }
  | { status: 'inactive'; member: Member }
  | { status: 'wrong_password' }
  | { status: 'not_found' };

function normalizeCredential(value: string | undefined): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export async function verifyMemberCredentials(
  loginId: string,
  rawPassword: string,
  members: Member[]
): Promise<MemberVerifyResult> {
  const cleanedId = normalizeCredential(loginId);
  if (!cleanedId || !rawPassword) return { status: 'not_found' };

  const matched = members.find((m) => {
    const code = normalizeCredential(m.code);
    return code.length > 0 && code.toLowerCase() === cleanedId.toLowerCase();
  });
  if (!matched) return { status: 'not_found' };

  const isActive = matched.active ?? matched.isActive ?? true;
  if (!isActive) return { status: 'inactive', member: matched };

  const codeNormalized = normalizeCredential(matched.code);
  const hash = String(matched.passwordHash || '').trim();
  const isDefault = matched.isDefaultPassword ?? hash.length === 0;

  if (isDefault || hash.length === 0) {
    const normalizedInput = normalizeCredential(rawPassword);
    if (
      codeNormalized.length > 0 &&
      normalizedInput.length > 0 &&
      normalizedInput.toLowerCase() === codeNormalized.toLowerCase()
    ) {
      return { status: 'success', member: matched };
    }
  }

  if (hash.length > 0 && isPbkdf2Hash(hash)) {
    const ok = await verifyPasswordPbkdf2(rawPassword, hash);
    if (ok) return { status: 'success', member: matched };
  }

  return { status: 'wrong_password' };
}
