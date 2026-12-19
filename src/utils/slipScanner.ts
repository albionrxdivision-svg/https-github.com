import { scanDepositSlipWithFreeOcr } from './freeOcrScanner';

export type ScannedBankChannel = 'Cash' | 'Nagad' | 'Bkash' | 'IBBL' | 'Transfer';

export interface SlipScanResult {
  isValidDepositSlip: boolean;
  isAiGeneratedOrTampered: boolean;
  aiDetectionReason: string;
  detectedChannel: ScannedBankChannel;
  rawBankLabel: string;
  amount: number;
  transactionId: string;
  depositDate: string;
  memberCodeOrName: string;
}

export async function scanDepositSlipImage(imageDataUrl: string): Promise<SlipScanResult> {
  const maxAttempts = 2;
  let lastError: Error | null = null;
  let shouldUseFreeOcr = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch('/api/scan-slip', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ imageDataUrl }),
      });
    } catch {
      shouldUseFreeOcr = true;
      break;
    }

    const rawText = await response.text().catch(() => '');
    let data: Partial<SlipScanResult> & { error?: string } = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText) as Partial<SlipScanResult> & { error?: string };
      } catch {
        // Response was non-JSON (e.g. proxy or static host HTML error page)
      }
    }

    if (response.ok) {
      return {
        isValidDepositSlip: Boolean(data.isValidDepositSlip),
        isAiGeneratedOrTampered: Boolean(data.isAiGeneratedOrTampered),
        aiDetectionReason: String(data.aiDetectionReason || ''),
        detectedChannel: (data.detectedChannel as ScannedBankChannel) || 'Transfer',
        rawBankLabel: String(data.rawBankLabel || ''),
        amount: Number(data.amount) || 0,
        transactionId: String(data.transactionId || ''),
        depositDate: String(data.depositDate || ''),
        memberCodeOrName: String(data.memberCodeOrName || ''),
      };
    }

    // Automatically use free in-browser OCR when GEMINI_API_KEY is not set (403)
    // or when running on static hosting / Android WebView without backend API routes (404/405/non-JSON)
    if (
      response.status === 403 ||
      response.status === 404 ||
      response.status === 405 ||
      !data.error
    ) {
      shouldUseFreeOcr = true;
      break;
    }

    if ((response.status === 503 || response.status === 429) && attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }

    lastError = new Error(data.error || `Slip scan failed (HTTP ${response.status}).`);
    break;
  }

  if (shouldUseFreeOcr) {
    return scanDepositSlipWithFreeOcr(imageDataUrl);
  }

  throw lastError ?? new Error('Slip scan failed. Please try again.');
}

export function buildSlipSubmissionNote(trxId?: string, hasSlipPhoto?: boolean): string {
  const cleanTrx = String(trxId || '').trim().slice(0, 80);
  if (cleanTrx) {
    return `TrxID: ${cleanTrx}`.slice(0, 300);
  }
  return hasSlipPhoto ? 'Slip Photo' : '';
}
