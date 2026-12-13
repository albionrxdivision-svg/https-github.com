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

async function computeSlipHash(dataUrl: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(dataUrl);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `slip_${hex.slice(0, 48)}`;
    }
  } catch {
    // Fallback below
  }
  return `slip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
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

function compressImageDataUrl(rawDataUrl: string, maxDim = 1280, quality = 0.78): Promise<string> {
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
          resolve(rawDataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length > 0 ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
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

export async function processSlipImageFile(
  file: File
): Promise<{ slipHash: string; dataUrl: string }> {
  const raw = await readFileAsDataUrl(file);
  const compressed = await compressImageDataUrl(raw);
  const slipHash = await computeSlipHash(compressed);
  await saveSlipPhoto(slipHash, compressed);
  return { slipHash, dataUrl: compressed };
}
