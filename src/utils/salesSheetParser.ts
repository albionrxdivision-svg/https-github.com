import { Member, MonthlySalesRecord } from '../types/depot';
import { isDistributionMember } from './depotCalculators';
import { readXlsxRows } from './memberSheetParser';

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
  return num;
}

function escapeCsvCell(val: string): string {
  return `"${String(val || '').replaceAll('"', '""')}"`;
}

export function buildSampleSalesCsv(members: Member[]): string {
  const header = 'code,name,TP sales,TP+VAT sales';
  const salesMembers = members.filter((m) => !isDistributionMember(m));
  if (salesMembers.length === 0) {
    return `\uFEFF${header}\n"C-101","Rafiqul Islam","50000","57500"\n"C-102","Karim Ahmed","35000","40250"\n`;
  }
  const rows = salesMembers.map((m) =>
    [m.code || '', m.name, '0', '0'].map(escapeCsvCell).join(',')
  );
  return `\uFEFF${header}\n${rows.join('\n')}\n`;
}

export function buildSalesCsv(
  records: MonthlySalesRecord[],
  members?: Member[]
): string {
  const memberByCode = new Map<string, Member>();
  (members || []).forEach((m) => {
    if (m.code) memberByCode.set(m.code.trim().toLowerCase(), m);
  });

  const header = 'code,name,TP sales,TP+VAT sales';
  const rows = records.map((r) => {
    const matched = r.code ? memberByCode.get(r.code.trim().toLowerCase()) : undefined;
    return [
      r.code || '',
      r.name || matched?.name || '',
      String(r.tpSales || 0),
      String(r.tpPlusVat || 0),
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

function detectDelimiter(sampleLine: string): string {
  let inQuotes = false;
  let commas = 0;
  let tabs = 0;
  let semis = 0;
  for (const ch of sampleLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') commas += 1;
    else if (!inQuotes && ch === '\t') tabs += 1;
    else if (!inQuotes && ch === ';') semis += 1;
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

function mapRowsToSales(rows: string[][], yearMonth: string): MonthlySalesRecord[] {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('No sales rows found.');

  const headerNorms = nonEmpty[0].map((c) =>
    c.trim().toLowerCase().replace(/[_-\s]/g, '')
  );

  let codeIdx = -1;
  let nameIdx = -1;
  let tpSalesIdx = -1;
  let tpVatIdx = -1;
  let desigIdx = -1;
  let areaIdx = -1;
  let marketIdx = -1;
  let zoneIdx = -1;

  headerNorms.forEach((norm, idx) => {
    if (norm === 'code' || norm === 'membercode' || norm === 'কোড') codeIdx = idx;
    else if (norm === 'name' || norm === 'membername' || norm === 'employeename' || norm === 'নাম')
      nameIdx = idx;
    else if (norm === 'tpsales' || norm === 'tpsale' || norm === 'salestp' || norm === 'tp')
      tpSalesIdx = idx;
    else if (
      norm === 'tp+vat' ||
      norm === 'tpvat' ||
      norm === 'tp+vatsales' ||
      norm === 'tpvatsales' ||
      norm === 'salevalue' ||
      norm === 'vat'
    )
      tpVatIdx = idx;
    else if (norm === 'designation') desigIdx = idx;
    else if (norm === 'area') areaIdx = idx;
    else if (norm === 'market') marketIdx = idx;
    else if (norm === 'zone' || norm === 'depot') zoneIdx = idx;
  });

  const recognizedHeader =
    [codeIdx, nameIdx, tpSalesIdx, tpVatIdx].filter((v) => v >= 0).length >= 2;
  const startIndex = recognizedHeader ? 1 : 0;

  const baseTime = Date.now();
  const records: MonthlySalesRecord[] = [];

  for (let i = startIndex; i < nonEmpty.length; i += 1) {
    const r = nonEmpty[i];
    let code = '';
    let name = '';
    let designation = '';
    let area = '';
    let market = '';
    let zone = '';
    let tpSales: number | null = null;
    let tpPlusVat: number | null = null;

    if (recognizedHeader) {
      code = (r[codeIdx >= 0 ? codeIdx : 0] || '').trim();
      name = (r[nameIdx >= 0 ? nameIdx : 1] || '').trim();
      tpSales = parseAmount(r[tpSalesIdx >= 0 ? tpSalesIdx : 2]);
      tpPlusVat = parseAmount(r[tpVatIdx >= 0 ? tpVatIdx : 3]);
      if (desigIdx >= 0) designation = (r[desigIdx] || '').trim();
      if (areaIdx >= 0) area = (r[areaIdx] || '').trim();
      if (marketIdx >= 0) market = (r[marketIdx] || '').trim();
      if (zoneIdx >= 0) zone = (r[zoneIdx] || '').trim();
    } else if (r.length >= 8 && /^\d+$/.test((r[0] || '').trim())) {
      // Wide pasted sheet: [SN, Name, Code, Designation, Area, Market, Zone, SaleValue(TP+VAT), SalesTP]
      name = (r[1] || '').trim();
      code = (r[2] || '').trim();
      designation = (r[3] || '').trim();
      area = (r[4] || '').trim();
      market = (r[5] || '').trim();
      zone = (r[6] || '').trim();
      tpPlusVat = parseAmount(r[7]);
      tpSales = parseAmount(r[8]);
    } else {
      code = (r[0] || '').trim();
      name = (r[1] || '').trim();
      tpSales = parseAmount(r[2]);
      tpPlusVat = parseAmount(r[3]);
    }

    if (!code && !name) continue;
    if (tpSales === null && tpPlusVat === null) continue;

    const cleanCode = code;
    const cleanName = name || cleanCode;
    const stableKey = (cleanCode || cleanName).replace(/[^a-zA-Z0-9_-]/g, '_');

    records.push({
      id: `web_sales_${stableKey}_${yearMonth}`,
      yearMonth,
      code: cleanCode,
      name: cleanName,
      designation,
      area,
      market,
      zone,
      tpSales: Math.max(0, tpSales ?? 0),
      tpPlusVat: Math.max(0, tpPlusVat ?? tpSales ?? 0),
      createdAtMs: baseTime + i,
      updatedAtMs: baseTime + i,
    });
  }

  if (records.length === 0) {
    throw new Error('No valid sales rows found in (code, name, TP sales, TP+VAT sales) format.');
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
  const delimiter = detectDelimiter(lines[0]);
  const rows = lines.map((line) => parseDelimitedRow(line, delimiter));
  return mapRowsToSales(rows, yearMonth);
}

export async function parseSalesSheetFile(
  file: File,
  yearMonth: string
): Promise<MonthlySalesRecord[]> {
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    const rows = await readXlsxRows(file);
    return mapRowsToSales(rows, yearMonth);
  }
  const text = await file.text();
  return parseSalesSheetText(text, yearMonth);
}
