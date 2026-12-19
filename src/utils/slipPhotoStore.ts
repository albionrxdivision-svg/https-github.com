import { MemberTakaJoma } from '../types/depot';

const DB_NAME = 'rangpur_depot_slip_photos_db';
const STORE_NAME = 'slip_photos';
const DB_VERSION = 1;
const LS_FALLBACK_PREFIX = 'rangpur_depot_slip_photo_';

const memoryCache = new Map<string, string>();

function openSlipDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'slipHash' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function computeSha256Hex(dataUrl: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(dataUrl);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 14)}`;
}

function computePerceptualDHashFromImage(img: HTMLImageElement): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 9;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, 9, 8);
    const { data } = ctx.getImageData(0, 0, 9, 8);
    let hex = '';
    for (let y = 0; y < 8; y++) {
      let byteVal = 0;
      for (let x = 0; x < 8; x++) {
        const idxL = (y * 9 + x) * 4;
        const idxR = (y * 9 + (x + 1)) * 4;
        const grayL = data[idxL] * 0.299 + data[idxL + 1] * 0.587 + data[idxL + 2] * 0.114;
        const grayR = data[idxR] * 0.299 + data[idxR + 1] * 0.587 + data[idxR + 2] * 0.114;
        if (grayL > grayR) {
          byteVal |= 1 << (7 - x);
        }
      }
      hex += byteVal.toString(16).padStart(2, '0');
    }
    return hex;
  } catch {
    return '';
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageAndHash(
  rawDataUrl: string,
  maxDim = 1280,
  quality = 0.78
): Promise<{ compressed: string; dHash: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width || 800;
        let height = img.naturalHeight || img.height || 800;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ compressed: rawDataUrl, dHash: '' });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        const dHash = computePerceptualDHashFromImage(img);
        resolve({
          compressed: compressed.length > 0 ? compressed : rawDataUrl,
          dHash,
        });
      } catch {
        resolve({ compressed: rawDataUrl, dHash: '' });
      }
    };
    img.onerror = () => resolve({ compressed: rawDataUrl, dHash: '' });
    img.src = rawDataUrl;
  });
}

export function extractDHashFromSlipHash(slipHash?: string): string {
  const clean = String(slipHash || '').trim();
  const match = /^slip_[a-f0-9]+_([a-f0-9]{16})$/i.exec(clean);
  return match ? match[1].toLowerCase() : '';
}

function extractShaPartFromSlipHash(slipHash?: string): string {
  const clean = String(slipHash || '').trim();
  const match = /^slip_([a-f0-9]{24,})/i.exec(clean);
  return match ? match[1].toLowerCase() : '';
}

function hammingDistanceHex(hexA: string, hexB: string): number {
  if (!hexA || !hexB || hexA.length !== hexB.length) return Number.POSITIVE_INFINITY;
  let dist = 0;
  for (let i = 0; i < hexA.length; i += 2) {
    const a = Number.parseInt(hexA.slice(i, i + 2), 16);
    const b = Number.parseInt(hexB.slice(i, i + 2), 16);
    if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
    let x = a ^ b;
    while (x !== 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function extractTrxIdFromNote(note?: string): string {
  const clean = String(note || '').trim();
  if (!clean) return '';
  const match = /TrxID:\s*([A-Za-z0-9\-./]+)/i.exec(clean);
  return match ? match[1].trim() : '';
}

export function findDuplicateDepositSubmission(
  submissions: MemberTakaJoma[],
  candidateSlipHash?: string,
  candidateTrxId?: string,
  candidateAmount?: number
): { isDuplicate: boolean; reason: string; matchedSubmission?: MemberTakaJoma } {
  const cleanHash = String(candidateSlipHash || '').trim();
  const cleanSha = extractShaPartFromSlipHash(cleanHash);
  const cleanDHash = extractDHashFromSlipHash(cleanHash);
  const cleanTrxId = String(candidateTrxId || '').trim().toLowerCase();
  const hasValidAmount =
    typeof candidateAmount === 'number' && Number.isFinite(candidateAmount) && candidateAmount > 0;

  for (const sub of submissions) {
    const existingHash = String(sub.slipHash || '').trim();
    if (cleanHash && existingHash) {
      if (existingHash === cleanHash) {
        return {
          isDuplicate: true,
          reason: `This exact slip photo was already submitted (${sub.name}, ${sub.date}). The same photo cannot be submitted twice.`,
          matchedSubmission: sub,
        };
      }
      const existingSha = extractShaPartFromSlipHash(existingHash);
      if (cleanSha && existingSha && cleanSha.slice(0, 32) === existingSha.slice(0, 32)) {
        return {
          isDuplicate: true,
          reason: `This slip photo was already submitted (${sub.name}, ${sub.date}). The same photo cannot be submitted twice.`,
          matchedSubmission: sub,
        };
      }
      const existingDHash = extractDHashFromSlipHash(existingHash);
      if (cleanDHash && existingDHash) {
        const dist = hammingDistanceHex(cleanDHash, existingDHash);
        const sameAmount =
          hasValidAmount && Math.abs((Number(sub.amount) || 0) - candidateAmount) < 0.01;
        if (dist === 0 || (dist <= 4 && sameAmount)) {
          return {
            isDuplicate: true,
            reason: `A duplicate copy of this slip photo was already submitted (${sub.name}, ${sub.date}). The same photo cannot be submitted twice.`,
            matchedSubmission: sub,
          };
        }
      }
    }

    if (cleanTrxId && cleanTrxId.length >= 4) {
      const existingTrx = extractTrxIdFromNote(sub.note).toLowerCase();
      if (existingTrx && existingTrx === cleanTrxId) {
        return {
          isDuplicate: true,
          reason: `Transaction ID "${candidateTrxId}" was already submitted (${sub.name}, ${sub.date}). Duplicate slips cannot be submitted twice.`,
          matchedSubmission: sub,
        };
      }
    }
  }

  return { isDuplicate: false, reason: '' };
}

export async function saveSlipPhoto(slipHash: string, dataUrl: string): Promise<void> {
  const cleanHash = slipHash.trim();
  if (!cleanHash || !dataUrl) return;
  memoryCache.set(cleanHash, dataUrl);

  const db = await openSlipDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({
          slipHash: cleanHash,
          dataUrl,
          createdAtMs: Date.now(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  try {
    if (dataUrl.length <= 220_000) {
      localStorage.setItem(`${LS_FALLBACK_PREFIX}${cleanHash}`, dataUrl);
    }
  } catch {
    // Ignore localStorage quota exceeded
  }
}

export async function getSlipPhoto(slipHash: string): Promise<string | null> {
  const cleanHash = (slipHash || '').trim();
  if (!cleanHash) return null;

  const cached = memoryCache.get(cleanHash);
  if (cached) return cached;

  const db = await openSlipDb();
  if (db) {
    const found = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(cleanHash);
        req.onsuccess = () => {
          const val = req.result as { dataUrl?: unknown } | undefined;
          resolve(typeof val?.dataUrl === 'string' ? val.dataUrl : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (found) {
      memoryCache.set(cleanHash, found);
      return found;
    }
  }

  try {
    const lsVal = localStorage.getItem(`${LS_FALLBACK_PREFIX}${cleanHash}`);
    if (lsVal) {
      memoryCache.set(cleanHash, lsVal);
      return lsVal;
    }
  } catch {
    // Ignore
  }

  return null;
}

export async function prepareSlipImageFile(
  file: File
): Promise<{ slipHash: string; dataUrl: string }> {
  const raw = await readFileAsDataUrl(file);
  const { compressed, dHash } = await compressImageAndHash(raw);
  const shaHex = await computeSha256Hex(compressed);
  const slipHash = dHash
    ? `slip_${shaHex.slice(0, 32)}_${dHash}`
    : `slip_${shaHex.slice(0, 48)}`;
  return { slipHash, dataUrl: compressed };
}

export async function processSlipImageFile(
  file: File
): Promise<{ slipHash: string; dataUrl: string }> {
  const { slipHash, dataUrl } = await prepareSlipImageFile(file);
  await saveSlipPhoto(slipHash, dataUrl);
  return { slipHash, dataUrl };
}
