import type { ScannedBankChannel, SlipScanResult } from './slipScanner';

type TesseractModule = typeof import('tesseract.js');
type TesseractWorker = Awaited<ReturnType<TesseractModule['createWorker']>>;

let workerPromise: Promise<TesseractWorker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

async function getOcrWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker('eng');
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function enqueueOcrTask<T>(task: (worker: TesseractWorker) => Promise<T>): Promise<T> {
  const next = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    return task(worker);
  });
  ocrQueue = next.catch(() => undefined);
  return next;
}

function normalizeOcrDigits(raw: string): string {
  return raw
    .replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/,/g, '')
    .trim();
}

function parseFormattedBdt(raw: string): number | null {
  const cleaned = normalizeOcrDigits(raw).replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val) || val <= 0 || val > 100_000_000) return null;
  return Math.round(val * 100) / 100;
}

function detectChannelFromText(text: string): {
  channel: ScannedBankChannel;
  label: string;
} {
  const lower = text.toLowerCase();
  if (/nagad/i.test(lower)) {
    return { channel: 'Nagad', label: 'Nagad' };
  }
  if (/b\s*kash|bikash/i.test(lower)) {
    return { channel: 'Bkash', label: 'bKash' };
  }
  if (
    /cellfin|bank\s*a\/?c\s*to\s*bank|fund\s*transfer|online\s*transfer|npsb|beftn|rtgs|\beft\b/i.test(
      lower
    )
  ) {
    return { channel: 'Transfer', label: 'Bank Transfer' };
  }
  if (
    /ibbl|islami\s*bank|agent\s*banking|cash\s*deposit\s*to\s*cbs|deposit\s*slip|account\s*no|branch/i.test(
      lower
    )
  ) {
    return { channel: 'IBBL', label: 'Islami Bank / Bank Slip' };
  }
  if (/cash\s*receipt|cash\s*voucher|hand\s*cash|\bcash\b/i.test(lower)) {
    return { channel: 'Cash', label: 'Cash Receipt' };
  }
  return { channel: 'Transfer', label: 'Bank / MFS Receipt' };
}

function extractAmountFromOcrText(text: string): number {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const amountLabelRe =
    /(?:principal|payment\s*received|deposit\s*amount|transfer\s*amount|net\s*amount|amount|taka|bdt|\btk\.?)\s*[:=\-]?\s*(?:bdt|tk\.?|৳)?\s*([\d,]+(?:\.\d{1,2})?)/i;
  const feeOrTotalRe = /\b(?:fee|fees|charge|vat|tax|commission|total)\b/i;

  // First pass: labeled principal amount lines excluding fee/vat/total lines
  for (const line of lines) {
    if (feeOrTotalRe.test(line)) continue;
    const m = amountLabelRe.exec(line);
    if (m?.[1]) {
      const parsed = parseFormattedBdt(m[1]);
      if (parsed && parsed >= 10) return parsed;
    }
  }

  // Second pass: currency-tagged values (Tk 6,500 / BDT 71,580.00 / 6,500.00 Tk)
  const currencyMatches = [
    ...text.matchAll(/(?:bdt|tk\.?|৳)\s*([\d,]+(?:\.\d{1,2})?)/gi),
    ...text.matchAll(/([\d,]+(?:\.\d{1,2})?)\s*(?:bdt|tk\.?|taka)\b/gi),
  ];
  for (const match of currencyMatches) {
    const parsed = parseFormattedBdt(match[1] || '');
    if (parsed && parsed >= 50) return parsed;
  }

  // Third pass: reasonable standalone amounts (excluding phone numbers and years)
  const standaloneCandidates: number[] = [];
  for (const line of lines) {
    if (/(?:mobile|phone|cell|trx|tr\.?\s*id|txn|account|a\/c|date|time|ref)/i.test(line)) {
      continue;
    }
    const nums = line.match(/\b\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\b|\b\d{3,7}\.\d{2}\b/g) || [];
    for (const rawNum of nums) {
      const parsed = parseFormattedBdt(rawNum);
      if (parsed && parsed >= 100 && parsed < 50_000_000) {
        standaloneCandidates.push(parsed);
      }
    }
  }

  if (standaloneCandidates.length > 0) {
    return standaloneCandidates[0];
  }

  return 0;
}

function extractTransactionIdFromText(text: string): string {
  const patterns = [
    /(?:trx\s*id|tr\.?\s*id|transaction\s*id|txn\s*id|txnid|trans\.?\s*id)\s*[:#=\-]?\s*([A-Z0-9][A-Z0-9\-./]{4,24})/i,
    /(?:ref(?:erence)?\s*(?:id|no\.?|number)?)\s*[:#=\-]?\s*([A-Z0-9][A-Z0-9\-./]{5,24})/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m?.[1]) {
      return m[1].trim().replace(/[^\w\-./]/g, '').slice(0, 80);
    }
  }
  return '';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, month: number, day: number): string {
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function extractDepositDateFromText(text: string): string {
  const isoMatch = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(text);
  if (isoMatch) {
    const iso = toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    if (iso) return iso;
  }

  const dmyMatch = /\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/.exec(text);
  if (dmyMatch) {
    const iso = toIsoDate(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]));
    if (iso) return iso;
  }

  const monthMap: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };
  const namedMonthMatch =
    /\b(\d{1,2})[\s\-/]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,\-/]+(20\d{2})\b/i.exec(
      text
    );
  if (namedMonthMatch) {
    const m = monthMap[namedMonthMatch[2].toLowerCase()];
    if (m) {
      const iso = toIsoDate(Number(namedMonthMatch[3]), m, Number(namedMonthMatch[1]));
      if (iso) return iso;
    }
  }

  return '';
}

function extractMemberRefFromText(text: string): string {
  const m =
    /(?:member\s*(?:id|code)|emp(?:loyee)?\s*(?:id|code)|depositor|user\s*id|ref(?:erence)?)\s*[:#=\-]?\s*([A-Za-z0-9][A-Za-z0-9 ._-]{1,36})/i.exec(
      text
    );
  if (m?.[1]) {
    return m[1].trim().slice(0, 100);
  }
  return '';
}

export async function scanDepositSlipWithFreeOcr(
  imageDataUrl: string
): Promise<SlipScanResult> {
  const result = await enqueueOcrTask((worker) =>
    worker.recognize(imageDataUrl, {}, { text: true })
  );
  const rawText = String(result?.data?.text || '').trim();
  const { channel, label } = detectChannelFromText(rawText);
  const amount = extractAmountFromOcrText(rawText);
  const transactionId = extractTransactionIdFromText(rawText);
  const depositDate = extractDepositDateFromText(rawText);
  const memberCodeOrName = extractMemberRefFromText(rawText);

  const nonSpaceChars = rawText.replace(/\s+/g, '');
  const hasUsefulSignal =
    nonSpaceChars.length >= 6 ||
    amount > 0 ||
    Boolean(transactionId) ||
    Boolean(depositDate);

  return {
    isValidDepositSlip: hasUsefulSignal,
    isAiGeneratedOrTampered: false,
    aiDetectionReason: hasUsefulSignal
      ? ''
      : 'Could not read text from this image. Please upload a clearer deposit slip photo.',
    detectedChannel: channel,
    rawBankLabel: `${label} (Free OCR)`,
    amount,
    transactionId,
    depositDate,
    memberCodeOrName,
  };
}

interface TsvWord {
  left: number;
  top: number;
  width: number;
  height: number;
  text: string;
}

function reconstructTsvTable(tsv: string, fallbackText: string): string {
  const lines = String(tsv || '').split(/\r?\n/);
  const words: TsvWord[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split('\t');
    if (cols.length < 12) continue;
    const level = Number(cols[0]);
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const wordText = cols.slice(11).join('\t').trim();
    if (level !== 5 || !wordText) continue;
    if (!Number.isFinite(left) || !Number.isFinite(top)) continue;
    words.push({
      left,
      top,
      width: Number.isFinite(width) ? width : 0,
      height: Number.isFinite(height) && height > 0 ? height : 14,
      text: wordText,
    });
  }

  if (words.length === 0) {
    return fallbackText.trim();
  }

  const sortedHeights = [...words].map((w) => w.height).sort((a, b) => a - b);
  const medianHeight = sortedHeights[Math.floor(sortedHeights.length / 2)] || 14;
  const rowTolerance = Math.max(8, medianHeight * 0.65);
  const colGapThreshold = Math.max(16, medianHeight * 1.15);

  const byY = [...words].sort((a, b) => a.top - b.top);
  const rows: TsvWord[][] = [];

  for (const w of byY) {
    const midY = w.top + w.height / 2;
    const lastRow = rows[rows.length - 1];
    if (!lastRow) {
      rows.push([w]);
      continue;
    }
    const avgRowMidY =
      lastRow.reduce((acc, item) => acc + item.top + item.height / 2, 0) /
      lastRow.length;
    if (Math.abs(midY - avgRowMidY) <= rowTolerance) {
      lastRow.push(w);
    } else {
      rows.push([w]);
    }
  }

  const tableLines: string[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.left - b.left);
    const cells: string[] = [];
    let currentCell = row[0].text;
    let prevRight = row[0].left + row[0].width;

    for (let i = 1; i < row.length; i += 1) {
      const w = row[i];
      const gap = w.left - prevRight;
      if (gap >= colGapThreshold) {
        cells.push(currentCell.trim());
        currentCell = w.text;
      } else {
        currentCell += ` ${w.text}`;
      }
      prevRight = Math.max(prevRight, w.left + w.width);
    }
    cells.push(currentCell.trim());
    const joined = cells.join('\t').trim();
    if (joined) tableLines.push(joined);
  }

  return tableLines.join('\n') || fallbackText.trim();
}

export async function extractTableTextWithFreeOcr(
  imageDataUrl: string
): Promise<string> {
  const result = await enqueueOcrTask((worker) =>
    worker.recognize(imageDataUrl, {}, { text: true, tsv: true })
  );
  const rawText = String(result?.data?.text || '').trim();
  const tsv = String(result?.data?.tsv || '').trim();
  const reconstructed = reconstructTsvTable(tsv, rawText);
  if (!reconstructed) {
    throw new Error(
      'Could not read table text from this image. Try a sharper screenshot or upload an Excel/CSV file.'
    );
  }
  return reconstructed;
}
