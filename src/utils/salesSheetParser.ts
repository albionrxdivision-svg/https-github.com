import JSZip from 'jszip';
import { Member, MonthlySalesRecord } from '../types/depot';
import { sanitizeId } from './depotCalculators';

const BANGLA_DIGITS: Record<string, string> = {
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

function normalizeDigits(raw: string): string {
  return raw.replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch);
}

function parseAmount(raw: string): number {
  const cleaned = normalizeDigits(raw || '')
    .replace(/৳|BDT|TK|,/gi, '')
    .replace(/\s+/g, '')
    .trim();
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function splitDelimitedRow(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(headerLine: string): string {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  if (tabCount >= commaCount && tabCount >= semiCount && tabCount > 0) return '\t';
  if (semiCount > commaCount && semiCount > 0) return ';';
  return ',';
}

function mapTableRowsToRecords(rows: string[][], yearMonth: string): MonthlySalesRecord[] {
  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    throw new Error('No rows found in the sales sheet.');
  }

  let headerIdx = -1;
  let codeCol = -1;
  let nameCol = -1;
  let desigCol = -1;
  let areaCol = -1;
  let marketCol = -1;
  let zoneCol = -1;
  let tpCol = -1;
  let tpVatCol = -1;

  for (let i = 0; i < Math.min(nonEmpty.length, 6); i++) {
    const cols = nonEmpty[i].map((c) => c.trim().toLowerCase().replace(/\s+/g, ' '));
    const foundCode = cols.findIndex(
      (c) => /^(code|mpo code|id|emp code|employee code)$/.test(c) || c.includes('code')
    );
    const foundName = cols.findIndex(
      (c) =>
        c === 'employee name' ||
        c === 'name' ||
        c.includes('employee name') ||
        c.includes('mpo name') ||
        c.includes('member')
    );
    const foundDesig = cols.findIndex((c) => c === 'designation' || c === 'desig');
    const foundArea = cols.findIndex((c) => c === 'area');
    const foundMarket = cols.findIndex((c) => c === 'market');
    const foundZone = cols.findIndex((c) => c === 'zone' || c === 'depot' || c.includes('region'));

    // Match "Sale Value" / "TP+VAT" first so it never collides with "Sales TP"
    const foundTpVat = cols.findIndex(
      (c) =>
        c === 'sale value' ||
        c === 'sales value' ||
        c.includes('sale value') ||
        c.includes('sales value') ||
        c.includes('vat') ||
        c.includes('tp+vat') ||
        c.includes('tp + vat') ||
        c.includes('gross')
    );
    const foundTp = cols.findIndex(
      (c, idx) =>
        idx !== foundTpVat &&
        (c === 'sales tp' ||
          c === 'tp sales' ||
          c === 'tp' ||
          c.includes('sales tp') ||
          c.includes('tp sale') ||
          c === 'sales')
    );

    if (foundCode >= 0 || foundName >= 0 || foundTpVat >= 0 || foundTp >= 0) {
      headerIdx = i;
      codeCol = foundCode;
      nameCol = foundName;
      desigCol = foundDesig;
      areaCol = foundArea;
      marketCol = foundMarket;
      zoneCol = foundZone;
      tpCol = foundTp;
      tpVatCol = foundTpVat;
      break;
    }
  }

  const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  if (headerIdx < 0) {
    // Check column count to distinguish 9-column screenshot format vs legacy 4-column format
    const maxCols = nonEmpty.reduce((m, r) => Math.max(m, r.length), 0);
    if (maxCols >= 8) {
      // SN (0), Employee Name (1), Code (2), Designation (3), Area (4), Market (5), Zone (6), Sale Value (7), Sales TP (8)
      nameCol = 1;
      codeCol = 2;
      desigCol = 3;
      areaCol = 4;
      marketCol = 5;
      zoneCol = 6;
      tpVatCol = 7;
      tpCol = 8;
    } else {
      // Legacy positional: code, name, TP sales, TP+VAT sales
      codeCol = 0;
      nameCol = 1;
      tpCol = 2;
      tpVatCol = 3;
    }
  }

  const records: MonthlySalesRecord[] = [];
  for (let i = startRow; i < nonEmpty.length; i++) {
    const row = nonEmpty[i];
    const code = codeCol >= 0 ? (row[codeCol] || '').trim() : '';
    const name = nameCol >= 0 ? (row[nameCol] || '').trim() : '';
    if (!code && !name) continue;
    if (/^(total|grand total|subtotal|code)$/i.test(code) || /^(total|grand total|subtotal|employee name|name)$/i.test(name)) {
      continue;
    }

    const designation = desigCol >= 0 ? (row[desigCol] || '').trim() : '';
    const area = areaCol >= 0 ? (row[areaCol] || '').trim() : '';
    const market = marketCol >= 0 ? (row[marketCol] || '').trim() : '';
    const zone = zoneCol >= 0 ? (row[zoneCol] || '').trim() : '';
    const tpSales = tpCol >= 0 ? parseAmount(row[tpCol] || '') : 0;
    const rawSaleValue = tpVatCol >= 0 ? parseAmount(row[tpVatCol] || '') : 0;
    const tpPlusVat = rawSaleValue > 0 ? rawSaleValue : tpSales;

    const id = `web_sales_${sanitizeId(code || name)}_${yearMonth}`;
    records.push({
      id,
      yearMonth,
      code,
      name,
      designation,
      area,
      market,
      zone,
      tpSales,
      tpPlusVat,
      updatedAtMs: Date.now(),
    });
  }

  if (records.length === 0) {
    throw new Error(
      'Could not find valid sales rows. Expected columns: SN, Employee Name, Code, Designation, Area, Market, Zone, Sale Value, Sales TP.'
    );
  }
  return records;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

export async function parseSalesSheetFile(file: File, yearMonth: string): Promise<MonthlySalesRecord[]> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZipXlsx = (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) || file.name.toLowerCase().endsWith('.xlsx');

  if (!isZipXlsx) {
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    return parseSalesSheetText(text, yearMonth);
  }

  const zip = await JSZip.loadAsync(buffer);
  const sharedStrings: string[] = [];
  const ssFile = zip.file(/xl\/sharedStrings\.xml/i)[0];
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const doc = new DOMParser().parseFromString(ssXml, 'application/xml');
    const siList = doc.getElementsByTagName('si');
    for (let i = 0; i < siList.length; i++) {
      sharedStrings.push(siList[i].textContent || '');
    }
  }

  const sheetFile =
    zip.file(/xl\/worksheets\/sheet1\.xml/i)[0] ||
    zip.file(/xl\/worksheets\/sheet\d+\.xml/i)[0];
  if (!sheetFile) {
    throw new Error('No worksheet found inside Excel file.');
  }

  const sheetXml = await sheetFile.async('string');
  const doc = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const rowEls = doc.getElementsByTagName('row');
  const rows: string[][] = [];

  for (let r = 0; r < rowEls.length; r++) {
    const cells = rowEls[r].getElementsByTagName('c');
    const rowArr: string[] = [];
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c];
      const ref = cell.getAttribute('r') || '';
      const idx = ref ? colRefToIndex(ref) : c;
      const type = cell.getAttribute('t') || '';
      let val = '';
      if (type === 'inlineStr') {
        val = cell.textContent || '';
      } else {
        const vEl = cell.getElementsByTagName('v')[0];
        const rawV = vEl?.textContent || '';
        if (type === 's') {
          const sIdx = Number.parseInt(rawV, 10);
          val = Number.isFinite(sIdx) ? sharedStrings[sIdx] || '' : '';
        } else {
          val = rawV;
        }
      }
      rowArr[idx] = val.trim();
    }
    rows.push(rowArr.map((v) => v ?? ''));
  }

  return mapTableRowsToRecords(rows, yearMonth);
}

export function parseSalesSheetText(rawText: string, yearMonth: string): MonthlySalesRecord[] {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('No sales data found.');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error('No sales rows found.');
  const delimiter = detectDelimiter(lines[0]);
  const tableRows = lines.map((line) => splitDelimitedRow(line, delimiter));
  return mapTableRowsToRecords(tableRows, yearMonth);
}

export function buildSampleSalesCsv(members: Member[]): string {
  const header = 'SN,Employee Name,Code,Designation,Area,Market,Zone,Sale Value,Sales TP';
  const lines = [header];
  const salesMembers = members.filter((m) => String(m.memberCategory || '').toLowerCase() !== 'distribution');
  if (salesMembers.length > 0) {
    salesMembers.forEach((m, idx) => {
      const cells = [
        String(idx + 1),
        m.name || '',
        m.code || '',
        m.designation || '',
        m.area || '',
        m.market || '',
        m.zone || m.depot || '',
        '0',
        '0',
      ];
      lines.push(cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    });
  } else {
    lines.push('1,"Md.Nowshad Ali, Nikhil Chandra Dey","743, 721","Zonal Manager, Assistant Sales Manager","","",Gaibandha,487763,429118.74');
    lines.push('2,"Md. Asrafuzzaman",1512,"Area manager","Gaibandha -3","",Gaibandha,175845,154138.01');
    lines.push('3,"Md. Ehshanul Murshed",2427,"Sr. MPO","Gaibandha -3","Polashbari -02",Gaibandha,47742,42326.05');
    lines.push('4,"Md. Shakil Ahammed",2473,"Sr. MPO","Gaibandha -3","Shaghate",Gaibandha,28833,26468.97');
  }
  return '\uFEFF' + lines.join('\n');
}

export function buildSalesCsv(records: MonthlySalesRecord[], members: Member[] = []): string {
  const header = 'SN,Employee Name,Code,Designation,Area,Market,Zone,Sale Value,Sales TP';
  const lines = [header];
  records.forEach((r, idx) => {
    const matched = members.find(
      (m) =>
        (m.code && r.code && m.code.trim().toLowerCase() === r.code.trim().toLowerCase()) ||
        (m.name && r.name && m.name.trim().toLowerCase() === r.name.trim().toLowerCase())
    );
    const cells = [
      String(idx + 1),
      r.name || '',
      r.code || '',
      r.designation || matched?.designation || '',
      r.area || matched?.area || '',
      r.market || matched?.market || '',
      r.zone || matched?.zone || matched?.depot || '',
      String(r.tpPlusVat || 0),
      String(r.tpSales || 0),
    ];
    lines.push(cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
  });
  return '\uFEFF' + lines.join('\n');
}
