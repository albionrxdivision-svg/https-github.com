import { Member, MonthlySalesRecord } from '../types/depot';
import { isDistributionMember } from './depotCalculators';
import { extractTableTextWithFreeOcr } from './freeOcrScanner';
import { readSpreadsheetRows } from './memberSheetParser';

const BANGLA_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function parseAmount(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  let normalized = '';
  for (const ch of raw.trim()) {
    if (ch in BANGLA_DIGIT_MAP) normalized += BANGLA_DIGIT_MAP[ch];
    else if ((ch >= '0' && ch <= '9') || ch === '.' || ch === '-') normalized += ch;
  }
  if (!normalized || normalized === '-' || normalized === '.') return null;
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function escapeCsvCell(val: string): string {
  return `"${String(val || '').replaceAll('"', '""')}"`;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function makeSalesRecordId(code: string, name: string, yearMonth: string): string {
  const keyBase = (code || name).trim();
  const sanitized = keyBase.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const stableKey =
    sanitized && /[a-zA-Z0-9]/.test(sanitized)
      ? sanitized.slice(0, 80)
      : `row_${fnv1aHex(keyBase)}`;
  return `web_sales_${stableKey}_${yearMonth}`.slice(0, 128);
}

export function buildSampleSalesCsv(members: Member[]): string {
  const header = 'SN,Employee Name,Code,Designation,Zone,Area,Sale Value,Sales TP';
  const salesMembers = members.filter((m) => !isDistributionMember(m));
  if (salesMembers.length === 0) {
    return [
      `\uFEFF${header}`,
      '"1","Md.Nowshad Ali, Nikhil Chandra Dey","743, 721","Zonal Manager, Assistant Sales Manager","Gaibandha","","611847","542077.07"',
      '"2","Md. Asrafuzzaman","1512","Area manager","Gaibandha","Gaibandha -3","247690","219912.14"',
      '"3","Md. Ehshanul Murshed","2427","Sr. MPO","Gaibandha","Gaibandha -3","71613","64551.13"',
      '"4","Md. Shakil Ahammed","2473","Sr. MPO","Gaibandha","Gaibandha -3","53408","49350.16"',
      '"5","Malek Mia","739","MPO","Gaibandha","Gaibandha -3","122669","106010.85"',
      '',
    ].join('\n');
  }
  const rows = salesMembers.map((m, idx) =>
    [
      String(idx + 1),
      m.name || '',
      m.code || '',
      m.designation || 'MPO',
      m.zone || m.depot || 'RANGPUR',
      m.area || '',
      '0',
      '0',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${header}\n${rows.join('\n')}\n`;
}

export function buildSalesCsv(
  records: MonthlySalesRecord[],
  members?: Member[]
): string {
  const memberByCode = new Map<string, Member>();
  const memberByName = new Map<string, Member>();
  (members || []).forEach((m) => {
    if (m.code) memberByCode.set(m.code.trim().toLowerCase(), m);
    if (m.name) memberByName.set(m.name.trim().toLowerCase(), m);
  });

  const header = 'SN,Employee Name,Code,Designation,Zone,Area,Sale Value,Sales TP';
  const rows = records.map((r, idx) => {
    const matched =
      (r.code ? memberByCode.get(r.code.trim().toLowerCase()) : undefined) ||
      (r.name ? memberByName.get(r.name.trim().toLowerCase()) : undefined);
    return [
      String(idx + 1),
      r.name || matched?.name || '',
      r.code || '',
      r.designation || matched?.designation || '',
      r.zone || matched?.zone || matched?.depot || '',
      r.area || matched?.area || '',
      String(r.tpPlusVat || 0),
      String(r.tpSales || 0),
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return `\uFEFF${header}\n${rows.join('\n')}\n`;
}

function splitLogicalLines(text: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      if (current.trim()) result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) result.push(current);
  return result;
}

function detectDelimiter(lines: string[]): string {
  let commas = 0;
  let tabs = 0;
  let semis = 0;
  const sampleLines = lines.slice(0, 6);
  for (const sampleLine of sampleLines) {
    let inQuotes = false;
    for (const ch of sampleLine) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === ',') commas += 1;
      else if (!inQuotes && ch === '\t') tabs += 1;
      else if (!inQuotes && ch === ';') semis += 1;
    }
  }
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > tabs) return ';';
  return ',';
}

function parseDelimitedRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

interface DetectedHeaderMap {
  rowIndex: number;
  snIdx: number;
  codeIdx: number;
  nameIdx: number;
  tpSalesIdx: number;
  tpVatIdx: number;
  desigIdx: number;
  areaIdx: number;
  marketIdx: number;
  zoneIdx: number;
}

function normalizeHeaderCell(cell: string): string {
  return cell.trim().toLowerCase().replace(/[_.\-\s:]/g, '');
}

function detectHeaderRow(rows: string[][]): DetectedHeaderMap | null {
  const searchLimit = Math.min(rows.length, 10);
  for (let rowIdx = 0; rowIdx < searchLimit; rowIdx += 1) {
    const row = rows[rowIdx];
    let snIdx = -1;
    let codeIdx = -1;
    let nameIdx = -1;
    let tpSalesIdx = -1;
    let tpVatIdx = -1;
    let desigIdx = -1;
    let areaIdx = -1;
    let marketIdx = -1;
    let zoneIdx = -1;

    row.forEach((rawCell, idx) => {
      const norm = normalizeHeaderCell(rawCell || '');
      if (!norm) return;
      if (norm === 'sn' || norm === 'sl' || norm === 'slno' || norm === 'serial' || norm === '#') {
        snIdx = idx;
      } else if (
        norm === 'code' ||
        norm === 'membercode' ||
        norm === 'empcode' ||
        norm === 'employeecode' ||
        norm === 'codeno' ||
        norm === 'কোড'
      ) {
        codeIdx = idx;
      } else if (
        norm === 'name' ||
        norm === 'membername' ||
        norm === 'employeename' ||
        norm === 'empname' ||
        norm === 'nameofemployee' ||
        norm === 'staffname' ||
        norm === 'mponame' ||
        norm === 'নাম'
      ) {
        nameIdx = idx;
      } else if (
        norm === 'tpsales' ||
        norm === 'tpsale' ||
        norm === 'salestp' ||
        norm === 'saletp' ||
        norm === 'tpvalue' ||
        norm === 'tp'
      ) {
        tpSalesIdx = idx;
      } else if (
        norm === 'tp+vat' ||
        norm === 'tpvat' ||
        norm === 'tp+vatsales' ||
        norm === 'tpvatsales' ||
        norm === 'salevalue' ||
        norm === 'salesvalue' ||
        norm === 'totalsale' ||
        norm === 'totalsales' ||
        norm === 'grosssale' ||
        norm === 'grosssales' ||
        norm === 'vat'
      ) {
        tpVatIdx = idx;
      } else if (norm === 'designation' || norm === 'desig' || norm === 'rank' || norm === 'পদবী') {
        desigIdx = idx;
      } else if (norm === 'area' || norm === 'territory' || norm === 'এরিয়া') {
        areaIdx = idx;
      } else if (norm === 'market' || norm === 'মার্কেট') {
        marketIdx = idx;
      } else if (norm === 'zone' || norm === 'depot' || norm === 'region' || norm === 'জোন') {
        zoneIdx = idx;
      }
    });

    const coreMatches = [codeIdx, nameIdx, tpSalesIdx, tpVatIdx].filter((v) => v >= 0).length;
    if (coreMatches >= 2) {
      return {
        rowIndex: rowIdx,
        snIdx,
        codeIdx,
        nameIdx,
        tpSalesIdx,
        tpVatIdx,
        desigIdx,
        areaIdx,
        marketIdx,
        zoneIdx,
      };
    }
  }
  return null;
}

function isSummaryTotalRow(code: string, name: string, rawRow: string[]): boolean {
  if (code.trim()) return false;
  const candidate = (name || rawRow[0] || rawRow[1] || '').trim().toLowerCase();
  return /^(grand\s*total|sub\s*total|subtotal|total|মোট|সর্বমোট)\b/.test(candidate);
}

function trimTrailingEmptyCells(row: string[]): string[] {
  const copy = [...row];
  while (copy.length > 0 && !copy[copy.length - 1].trim()) {
    copy.pop();
  }
  return copy;
}

function mapRowsToSales(rows: string[][], yearMonth: string): MonthlySalesRecord[] {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('No sales rows found.');

  const headerMap = detectHeaderRow(nonEmpty);
  const startIndex = headerMap ? headerMap.rowIndex + 1 : 0;

  const baseTime = Date.now();
  const records: MonthlySalesRecord[] = [];

  for (let i = startIndex; i < nonEmpty.length; i += 1) {
    const r = nonEmpty[i];
    const trimmedRow = trimTrailingEmptyCells(r);
    let code = '';
    let name = '';
    let designation = '';
    let area = '';
    let market = '';
    let zone = '';
    let tpSales: number | null = null;
    let tpPlusVat: number | null = null;

    if (headerMap) {
      code = headerMap.codeIdx >= 0 ? (r[headerMap.codeIdx] || '').trim() : '';
      name = headerMap.nameIdx >= 0 ? (r[headerMap.nameIdx] || '').trim() : '';
      tpSales = headerMap.tpSalesIdx >= 0 ? parseAmount(r[headerMap.tpSalesIdx]) : null;
      tpPlusVat = headerMap.tpVatIdx >= 0 ? parseAmount(r[headerMap.tpVatIdx]) : null;
      if (headerMap.desigIdx >= 0) designation = (r[headerMap.desigIdx] || '').trim();
      if (headerMap.areaIdx >= 0) area = (r[headerMap.areaIdx] || '').trim();
      if (headerMap.marketIdx >= 0) market = (r[headerMap.marketIdx] || '').trim();
      if (headerMap.zoneIdx >= 0) zone = (r[headerMap.zoneIdx] || '').trim();

      if (!name && !code && headerMap.snIdx < 0) {
        code = (r[0] || '').trim();
        name = (r[1] || '').trim();
      }
    } else if (/^\d+$/.test((trimmedRow[0] || '').trim()) && trimmedRow.length === 8) {
      // Exact 8-column screenshot layout:
      // [SN, Employee Name, Code, Designation, Zone, Area, Sale Value (TP+VAT), Sales TP]
      name = (trimmedRow[1] || '').trim();
      code = (trimmedRow[2] || '').trim();
      designation = (trimmedRow[3] || '').trim();
      zone = (trimmedRow[4] || '').trim();
      area = (trimmedRow[5] || '').trim();
      tpPlusVat = parseAmount(trimmedRow[6]);
      tpSales = parseAmount(trimmedRow[7]);
    } else if (/^\d+$/.test((trimmedRow[0] || '').trim()) && trimmedRow.length >= 9) {
      // Legacy 9-column sheet: [SN, Name, Code, Designation, Area, Market, Zone, SaleValue(TP+VAT), SalesTP]
      name = (trimmedRow[1] || '').trim();
      code = (trimmedRow[2] || '').trim();
      designation = (trimmedRow[3] || '').trim();
      area = (trimmedRow[4] || '').trim();
      market = (trimmedRow[5] || '').trim();
      zone = (trimmedRow[6] || '').trim();
      tpPlusVat = parseAmount(trimmedRow[7]);
      tpSales = parseAmount(trimmedRow[8]);
    } else if (
      /^\d+$/.test((trimmedRow[0] || '').trim()) &&
      trimmedRow.length === 7 &&
      parseAmount(trimmedRow[5]) !== null &&
      parseAmount(trimmedRow[6]) !== null
    ) {
      // 7-column layout with SN & combined Zone/Area: [SN, Employee Name, Code, Designation, Zone, Sale Value, Sales TP]
      name = (trimmedRow[1] || '').trim();
      code = (trimmedRow[2] || '').trim();
      designation = (trimmedRow[3] || '').trim();
      zone = (trimmedRow[4] || '').trim();
      tpPlusVat = parseAmount(trimmedRow[5]);
      tpSales = parseAmount(trimmedRow[6]);
    } else if (trimmedRow.length === 7 && parseAmount(trimmedRow[5]) !== null && parseAmount(trimmedRow[6]) !== null) {
      // 7-column layout without SN: [Employee Name, Code, Designation, Zone, Area, Sale Value, Sales TP]
      name = (trimmedRow[0] || '').trim();
      code = (trimmedRow[1] || '').trim();
      designation = (trimmedRow[2] || '').trim();
      zone = (trimmedRow[3] || '').trim();
      area = (trimmedRow[4] || '').trim();
      tpPlusVat = parseAmount(trimmedRow[5]);
      tpSales = parseAmount(trimmedRow[6]);
    } else {
      code = (trimmedRow[0] || '').trim();
      name = (trimmedRow[1] || '').trim();
      tpSales = parseAmount(trimmedRow[2]);
      tpPlusVat = parseAmount(trimmedRow[3]);
    }

    if (!code && !name) continue;
    if (isSummaryTotalRow(code, name, trimmedRow)) continue;
    if (tpSales === null && tpPlusVat === null) continue;

    const cleanCode = code.slice(0, 50);
    const cleanName = (name || cleanCode).slice(0, 120);

    records.push({
      id: makeSalesRecordId(cleanCode, cleanName, yearMonth),
      yearMonth,
      code: cleanCode,
      name: cleanName,
      designation: designation.slice(0, 100),
      area: area.slice(0, 100),
      market: market.slice(0, 100),
      zone: zone.slice(0, 100),
      tpSales: Math.max(0, tpSales ?? tpPlusVat ?? 0),
      tpPlusVat: Math.max(0, tpPlusVat ?? tpSales ?? 0),
      createdAtMs: baseTime + i,
      updatedAtMs: baseTime + i,
    });
  }

  if (records.length === 0) {
    throw new Error(
      'No valid sales rows found. Include columns like Employee Name, Code, Designation, Zone, Area, Sale Value, Sales TP (or copy rows directly from Excel).'
    );
  }
  return records;
}

export function parseSalesSheetText(
  rawText: string,
  yearMonth: string
): MonthlySalesRecord[] {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('No sales data found.');
  const lines = splitLogicalLines(cleaned);
  if (lines.length === 0) throw new Error('No sales rows found.');
  const delimiter = detectDelimiter(lines);
  const rows = lines.map((line) => parseDelimitedRow(line, delimiter));
  return mapRowsToSales(rows, yearMonth);
}

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareSalesSheetImageDataUrl(file: File): Promise<string> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  if (!rawDataUrl) throw new Error('Selected image is empty.');

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2000;
      let width = img.naturalWidth || img.width || 1200;
      let height = img.naturalHeight || img.height || 800;
      const needsResize = width > maxDim || height > maxDim;
      if (!needsResize && rawDataUrl.length <= 4_800_000) {
        resolve(rawDataUrl);
        return;
      }

      if (width > height && width > maxDim) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else if (height > maxDim) {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
      const pngDataUrl = isPng ? canvas.toDataURL('image/png') : '';
      if (pngDataUrl && pngDataUrl.length <= 4_800_000) {
        resolve(pngDataUrl);
        return;
      }
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

interface ScannedSalesSheetRow {
  sn: string;
  employeeName: string;
  code: string;
  designation: string;
  zone: string;
  area: string;
  saleValue: number;
  salesTp: number;
}

export async function scanSalesSheetImageFile(
  file: File,
  yearMonth: string
): Promise<MonthlySalesRecord[]> {
  const imageDataUrl = await prepareSalesSheetImageDataUrl(file);
  const maxAttempts = 2;
  let lastError: Error | null = null;
  let shouldUseFreeOcr = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response: Response;
    try {
      response = await fetch('/api/scan-sales-sheet', {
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
    let data: {
      isValidSalesSheet?: boolean;
      rows?: ScannedSalesSheetRow[];
      error?: string;
    } = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        // Non-JSON response
      }
    }

    if (response.ok) {
      if (!data.isValidSalesSheet || !Array.isArray(data.rows) || data.rows.length === 0) {
        throw new Error(
          'Could not detect employee sales rows in this image. Upload a clear spreadsheet screenshot or Excel/CSV file.'
        );
      }
      const now = Date.now();
      return data.rows.map((row, idx) => {
        const cleanCode = String(row.code || '').trim().slice(0, 50);
        const cleanName = (String(row.employeeName || '').trim() || cleanCode).slice(0, 120);
        const tpPlusVat = Math.max(0, Number(row.saleValue) || 0);
        const tpSales = Math.max(0, Number(row.salesTp) || 0);
        return {
          id: makeSalesRecordId(cleanCode, cleanName, yearMonth),
          yearMonth,
          code: cleanCode,
          name: cleanName,
          designation: String(row.designation || '').trim().slice(0, 100),
          area: String(row.area || '').trim().slice(0, 100),
          market: '',
          zone: String(row.zone || '').trim().slice(0, 100),
          tpSales: tpSales > 0 ? tpSales : tpPlusVat,
          tpPlusVat: tpPlusVat > 0 ? tpPlusVat : tpSales,
          createdAtMs: now + idx,
          updatedAtMs: now + idx,
        };
      });
    }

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

    lastError = new Error(data.error || `Sales sheet image scan failed (HTTP ${response.status}).`);
    break;
  }

  if (shouldUseFreeOcr) {
    const tableText = await extractTableTextWithFreeOcr(imageDataUrl);
    return parseSalesSheetText(tableText, yearMonth);
  }

  throw lastError ?? new Error('Sales sheet image scan failed. Please try again.');
}

export function isImageSheetFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export async function parseSalesSheetFile(
  file: File,
  yearMonth: string
): Promise<MonthlySalesRecord[]> {
  if (isImageSheetFile(file)) {
    return scanSalesSheetImageFile(file, yearMonth);
  }
  const spreadsheetRows = await readSpreadsheetRows(file);
  if (spreadsheetRows) {
    return mapRowsToSales(spreadsheetRows, yearMonth);
  }
  const text = await file.text();
  return parseSalesSheetText(text, yearMonth);
}
