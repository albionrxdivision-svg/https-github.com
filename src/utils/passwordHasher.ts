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

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Bytes(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function hmacSha256Bytes(key: Uint8Array, msg: Uint8Array): Uint8Array {
  const blockSize = 64;
  const normKey = new Uint8Array(blockSize);
  if (key.length > blockSize) {
    normKey.set(sha256Bytes(key));
  } else {
    normKey.set(key);
  }
  const oPad = new Uint8Array(blockSize + 32);
  const iPad = new Uint8Array(blockSize + msg.length);
  for (let i = 0; i < blockSize; i += 1) {
    oPad[i] = normKey[i] ^ 0x5c;
    iPad[i] = normKey[i] ^ 0x36;
  }
  iPad.set(msg, blockSize);
  const inner = sha256Bytes(iPad);
  oPad.set(inner, blockSize);
  return sha256Bytes(oPad);
}

function pbkdf2Sha256Fallback(
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLengthBits: number
): Uint8Array {
  const dkLen = Math.ceil(keyLengthBits / 8);
  const blockCount = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blockCount * 32);
  const saltAndIdx = new Uint8Array(salt.length + 4);
  saltAndIdx.set(salt);
  const idxView = new DataView(saltAndIdx.buffer);

  for (let blockIdx = 1; blockIdx <= blockCount; blockIdx += 1) {
    idxView.setUint32(salt.length, blockIdx, false);
    let u = hmacSha256Bytes(passwordBytes, saltAndIdx);
    const t = new Uint8Array(u);
    for (let iter = 1; iter < iterations; iter += 1) {
      u = hmacSha256Bytes(passwordBytes, u);
      for (let j = 0; j < 32; j += 1) {
        t[j] ^= u[j];
      }
    }
    out.set(t, (blockIdx - 1) * 32);
  }
  return out.slice(0, dkLen);
}

function getRandomSaltBytes(length: number): Uint8Array {
  const salt = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(salt);
    return salt;
  }
  for (let i = 0; i < length; i += 1) {
    salt[i] = Math.floor(Math.random() * 256);
  }
  return salt;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number,
  keyLengthBits: number
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const passwordBytes = enc.encode(password);
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    try {
      const keyMaterial = await subtle.importKey(
        'raw',
        passwordBytes,
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const saltBuffer = new Uint8Array(salt).buffer;
      const bits = await subtle.deriveBits(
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
    } catch {
      // Fallback to pure JS PBKDF2 below if WebCrypto fails in restricted contexts
    }
  }
  return pbkdf2Sha256Fallback(passwordBytes, salt, iterations, keyLengthBits);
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
  const salt = getRandomSaltBytes(SALT_BYTES);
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

export async function verifyAdminPassword(
  rawPassword: string,
  adminAuth: AdminAuthConfig
): Promise<boolean> {
  if (!rawPassword) return false;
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
  return verifyAdminPassword(rawPassword, adminAuth);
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

export function normalizeMemberCode(rawCode: string | undefined): string {
  return String(rawCode || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 50);
}

export function validateMemberCode(
  rawCode: string,
  members: Member[],
  options?: {
    excludeMemberId?: string;
    adminLoginId?: string;
  }
): string | null {
  const cleaned = normalizeMemberCode(rawCode);
  if (cleaned.length < 2) {
    return 'Login ID (Code) must be at least 2 characters.';
  }
  if (cleaned.length > 50) {
    return 'Login ID (Code) must be 50 characters or fewer.';
  }
  const lower = cleaned.toLowerCase();
  const adminId = String(options?.adminLoginId || 'rangpur').trim().toLowerCase();
  if (adminId && lower === adminId) {
    return `Code "${cleaned}" is reserved for Admin Login ID. Please choose another Code.`;
  }
  const conflict = members.find(
    (m) =>
      m.id !== options?.excludeMemberId &&
      normalizeMemberCode(m.code).toLowerCase() === lower
  );
  if (conflict) {
    return `Code "${cleaned}" is already assigned to ${conflict.name}.`;
  }
  return null;
}
