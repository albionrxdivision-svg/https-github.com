import JSZip from 'jszip';
import { Member } from '../types/depot';
import { isDaDesignation, isDistributionMember, todayIso } from './depotCalculators';
import { extractTableTextWithFreeOcr } from './freeOcrScanner';

function escapeCsvCell(val: string): string {
  return `"${String(val || '').replaceAll('"', '""')}"`;
}

export function buildSampleMemberSheetCsv(): string {
  return [
    '\uFEFFSN,Code,Name,Designation,Area,Market,Role,Mobile,Joining Date,Zone,Active',
    '"1","2500","Abdul Aziz","AM","Lalmonir hat","","Area Manager","01786976220","2026-10-01","RANGPUR","Yes"',
    '"2","2505","Abdus Salam","MPO","Kishoregonj","Medilab","RX_MPO","01920183557","2026-11-01","Kishoregonj","Yes"',
    '"3","2310","Abu Hanif","MPO","Sundorgonj","Sundargonj","RX_MPO","01740247580","2025-08-01","Gaibandha","Yes"',
    '"4","1032","Abul Kashem Sarker","Assistant Sales Manager","","","Zonal Manager","01715942588","2021-07-01","Tangail","Yes"',
  ].join('\n');
}

export function buildMemberSheetCsv(members: Member[]): string {
  const header = 'SN,Code,Name,Designation,Area,Market,Role,Mobile,Joining Date,Zone,Active';
  const rows = members.map((m, idx) =>
    [
      String(idx + 1),
      m.code || '',
      m.name || '',
      m.designation || 'MPO',
      m.area || '',
      m.market || '',
      m.role || '',
      m.phone || '',
      m.joiningDate || '',
      m.zone || m.depot || 'RANGPUR',
      (m.active ?? m.isActive ?? true) ? 'Yes' : 'No',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[header, ...rows].join('\n')}`;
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

function columnIndexFromCellRef(cellRef: string, fallback: number): number {
  const match = /^[A-Z]+/i.exec(cellRef);
  if (!match) return fallback;
  const letters = match[0].toUpperCase();
  let col = 0;
  for (const ch of letters) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  return Math.max(0, col - 1);
}

export async function readXlsxRows(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);

  const sharedStrings: string[] = [];
  const ssFile = zip.file(/xl\/sharedStrings\.xml/i)[0];
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const doc = new DOMParser().parseFromString(ssXml, 'application/xml');
    const sis = Array.from(doc.getElementsByTagName('si'));
    for (const si of sis) {
      const ts = Array.from(si.getElementsByTagName('t'));
      sharedStrings.push(ts.map((t) => t.textContent || '').join(''));
    }
  }

  const sheetFiles = zip
    .file(/xl\/worksheets\/sheet.*\.xml/i)
    .sort((a, b) => a.name.localeCompare(b.name));
  const targetSheet = sheetFiles.find((f) => /sheet1\.xml$/i.test(f.name)) || sheetFiles[0];
  if (!targetSheet) {
    throw new Error('No worksheet data found inside Excel file.');
  }

  const sheetXml = await targetSheet.async('string');
  const sheetDoc = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const rowEls = Array.from(sheetDoc.getElementsByTagName('row'));
  const rows: string[][] = [];

  for (const rowEl of rowEls) {
    const currentRow: string[] = [];
    const cellEls = Array.from(rowEl.getElementsByTagName('c'));
    for (const cellEl of cellEls) {
      const ref = cellEl.getAttribute('r') || '';
      const colIdx = columnIndexFromCellRef(ref, currentRow.length);
      const cellType = cellEl.getAttribute('t') || '';
      let rawVal = '';
      if (cellType === 'inlineStr') {
        const ts = Array.from(cellEl.getElementsByTagName('t'));
        rawVal = ts.map((t) => t.textContent || '').join('').trim();
      } else {
        const v = cellEl.getElementsByTagName('v')[0];
        rawVal = (v?.textContent || '').trim();
      }
      const resolved =
        cellType === 's' && rawVal !== ''
          ? sharedStrings[Number.parseInt(rawVal, 10)] ?? rawVal
          : rawVal;
      while (currentRow.length <= colIdx) currentRow.push('');
      currentRow[colIdx] = resolved.trim();
    }
    if (currentRow.some((c) => c !== '')) rows.push(currentRow);
  }
  return rows;
}

export async function readSpreadsheetRows(file: File): Promise<string[][] | null> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xlsx')) {
    return readXlsxRows(file);
  }
  if (!lowerName.endsWith('.xls')) {
    return null;
  }

  // Try ZIP first in case an .xlsx file was saved with .xls extension
  try {
    return await readXlsxRows(file);
  } catch {
    // Not a ZIP-based workbook; check HTML table or Excel XML SpreadsheetML (.xls)
  }

  const text = await file.text();
  const trimmed = text.trim();

  if (/<table[\s>]/i.test(trimmed) || /<tr[\s>]/i.test(trimmed)) {
    const doc = new DOMParser().parseFromString(trimmed, 'text/html');
    const trList = Array.from(doc.querySelectorAll('tr'));
    const rows = trList
      .map((tr) =>
        Array.from(tr.querySelectorAll('th,td')).map((cell) =>
          (cell.textContent || '').replace(/\s+/g, ' ').trim()
        )
      )
      .filter((r) => r.some((c) => c !== ''));
    if (rows.length > 0) return rows;
  }

  if (/<Row[\s>]/i.test(trimmed) && /<Cell[\s>]/i.test(trimmed)) {
    const doc = new DOMParser().parseFromString(trimmed, 'application/xml');
    const rowEls = Array.from(doc.getElementsByTagName('Row'));
    const rows: string[][] = [];
    for (const rowEl of rowEls) {
      const rowCells: string[] = [];
      const cellEls = Array.from(rowEl.getElementsByTagName('Cell'));
      for (const cellEl of cellEls) {
        const idxAttr = cellEl.getAttribute('ss:Index') || cellEl.getAttribute('Index');
        if (idxAttr) {
          const targetIdx = Math.max(0, Number.parseInt(idxAttr, 10) - 1);
          while (rowCells.length < targetIdx) rowCells.push('');
        }
        const dataEl = cellEl.getElementsByTagName('Data')[0];
        rowCells.push((dataEl?.textContent || cellEl.textContent || '').trim());
      }
      if (rowCells.some((c) => c !== '')) rows.push(rowCells);
    }
    if (rows.length > 0) return rows;
  }

  return null;
}

function normalizeHeaderCell(cell: string): string {
  return String(cell || '')
    .trim()
    .toLowerCase()
    .replace(/[_.\-\s:]/g, '');
}

function normalizeMobileNumber(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length === 10 && digits.startsWith('1')) {
    return `0${digits}`;
  }
  return trimmed;
}

function normalizeJoiningDate(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;

  // Excel serial number (e.g., 46296)
  if (/^\d{5}(\.\d+)?$/.test(cleaned)) {
    const serial = Math.floor(Number.parseFloat(cleaned));
    if (serial >= 25000 && serial <= 80000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      epoch.setUTCDate(epoch.getUTCDate() + serial);
      return epoch.toISOString().slice(0, 10);
    }
  }

  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(cleaned);
  if (slashMatch) {
    const p1 = Number.parseInt(slashMatch[1], 10);
    const p2 = Number.parseInt(slashMatch[2], 10);
    let year = Number.parseInt(slashMatch[3], 10);
    if (year < 100) year += 2000;
    let month = p1;
    let day = p2;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return cleaned;
}

function looksLikeEmployeeCode(val: string): boolean {
  const clean = String(val || '').trim();
  if (!clean) return false;
  return /^\d[\d,/\-\s]{0,18}$/.test(clean) || /^[A-Za-z]{1,3}\d{2,8}$/.test(clean);
}

function looksLikePhone(val: string): boolean {
  const digits = String(val || '').replace(/[^\d]/g, '');
  return digits.length >= 9 && digits.length <= 13;
}

function detectMemberHeaderRow(rows: string[][]): {
  rowIndex: number;
  snIdx: number;
  nameIdx: number;
  codeIdx: number;
  desigIdx: number;
  marketIdx: number;
  areaIdx: number;
  phoneIdx: number;
  roleIdx: number;
  joinIdx: number;
  zoneIdx: number;
  activeIdx: number;
} | null {
  const searchLimit = Math.min(rows.length, 10);
  for (let rowIdx = 0; rowIdx < searchLimit; rowIdx += 1) {
    const row = rows[rowIdx];
    let snIdx = -1;
    let nameIdx = -1;
    let codeIdx = -1;
    let desigIdx = -1;
    let marketIdx = -1;
    let areaIdx = -1;
    let phoneIdx = -1;
    let roleIdx = -1;
    let joinIdx = -1;
    let zoneIdx = -1;
    let activeIdx = -1;

    row.forEach((rawCell, idx) => {
      const norm = normalizeHeaderCell(rawCell);
      if (!norm) return;
      if (norm === 'sn' || norm === 'sl' || norm === 'slno' || norm === 'serial') snIdx = idx;
      else if (norm === 'name' || norm === 'employeename' || norm === 'membername') nameIdx = idx;
      else if (norm === 'code' || norm === 'membercode' || norm === 'empcode' || norm === 'employeecode') codeIdx = idx;
      else if (norm === 'designation' || norm === 'designatio' || norm === 'desig') desigIdx = idx;
      else if (norm === 'market') marketIdx = idx;
      else if (norm === 'area') areaIdx = idx;
      else if (norm === 'mobile' || norm === 'phone' || norm === 'contact' || norm === 'mobileno') phoneIdx = idx;
      else if (norm === 'role') roleIdx = idx;
      else if (norm === 'joiningdate' || norm === 'joiningdat' || norm === 'joindate') joinIdx = idx;
      else if (norm === 'zone' || norm === 'depot') zoneIdx = idx;
      else if (norm === 'active' || norm === 'status') activeIdx = idx;
    });

    const coreMatches = [nameIdx, codeIdx, desigIdx, phoneIdx, zoneIdx].filter((v) => v >= 0).length;
    if (coreMatches >= 2) {
      return {
        rowIndex: rowIdx,
        snIdx,
        nameIdx,
        codeIdx,
        desigIdx,
        marketIdx,
        areaIdx,
        phoneIdx,
        roleIdx,
        joinIdx,
        zoneIdx,
        activeIdx,
      };
    }
  }
  return null;
}

function buildMemberRecord(fields: {
  name: string;
  code: string;
  designation: string;
  area: string;
  market: string;
  role: string;
  phone: string;
  joiningDate: string;
  zone: string;
  activeRaw: string;
}): Omit<Member, 'id'> {
  const cleanName = fields.name.trim();
  const cleanCode = fields.code.trim();
  const cleanDesig = fields.designation.trim() || 'MPO';
  const cleanArea = fields.area.trim();
  const cleanMarket = fields.market.trim();
  const cleanRole = fields.role.trim();
  const cleanPhone = normalizeMobileNumber(fields.phone);
  const cleanJoin = normalizeJoiningDate(fields.joiningDate) || todayIso();
  const cleanZone = fields.zone.trim() || 'RANGPUR';
  const activeLower = fields.activeRaw.trim().toLowerCase();
  const isActive = !['no', 'false', '0', 'inactive'].includes(activeLower);

  const category =
    isDaDesignation(cleanDesig) ||
    isDistributionMember({
      id: '',
      name: cleanName,
      code: cleanCode,
      designation: cleanDesig,
      depot: cleanZone,
      area: cleanArea,
      phone: cleanPhone,
    })
      ? 'distribution'
      : 'sales';

  return {
    name: cleanName || cleanCode,
    code: cleanCode,
    designation: cleanDesig,
    market: cleanMarket,
    area: cleanArea,
    phone: cleanPhone,
    role: cleanRole,
    joiningDate: cleanJoin,
    zone: cleanZone,
    depot: cleanZone || 'Rangpur Depot',
    active: isActive,
    isActive,
    salesAmount: 0,
    memberCategory: category,
  };
}

function mapRowsToMembers(rows: string[][]): Array<Omit<Member, 'id'>> {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('No member rows found.');

  const header = detectMemberHeaderRow(nonEmpty);
  const startIndex = header ? header.rowIndex + 1 : 0;

  const parsed: Array<Omit<Member, 'id'>> = [];

  for (let i = startIndex; i < nonEmpty.length; i += 1) {
    const r = nonEmpty[i];

    let name = '';
    let code = '';
    let designation = 'MPO';
    let area = '';
    let market = '';
    let role = '';
    let phone = '';
    let joiningDate = '';
    let zone = '';
    let activeRaw = 'Yes';

    if (header) {
      name = header.nameIdx >= 0 ? (r[header.nameIdx] || '').trim() : '';
      code = header.codeIdx >= 0 ? (r[header.codeIdx] || '').trim() : '';
      designation =
        header.desigIdx >= 0 ? (r[header.desigIdx] || '').trim() || 'MPO' : 'MPO';
      area = header.areaIdx >= 0 ? (r[header.areaIdx] || '').trim() : '';
      market = header.marketIdx >= 0 ? (r[header.marketIdx] || '').trim() : '';
      role = header.roleIdx >= 0 ? (r[header.roleIdx] || '').trim() : '';
      phone = header.phoneIdx >= 0 ? (r[header.phoneIdx] || '').trim() : '';
      joiningDate = header.joinIdx >= 0 ? (r[header.joinIdx] || '').trim() : '';
      zone = header.zoneIdx >= 0 ? (r[header.zoneIdx] || '').trim() : '';
      activeRaw = header.activeIdx >= 0 ? (r[header.activeIdx] || 'Yes').trim() : 'Yes';
    } else {
      let offset = 0;
      if (/^\d+$/.test((r[0] || '').trim()) && r.length >= 4) {
        offset = 1; // Leading SN column
      }

      const firstCell = (r[offset] || '').trim();
      const secondCell = (r[offset + 1] || '').trim();
      const isCodeFirst =
        looksLikeEmployeeCode(firstCell) && /[A-Za-z\u0980-\u09FF]{2,}/.test(secondCell);

      if (isCodeFirst) {
        code = firstCell;
        name = secondCell;
      } else {
        name = firstCell;
        code = secondCell;
      }

      designation = (r[offset + 2] || 'MPO').trim() || 'MPO';

      // Auto-detect Screenshot Layout (Area, Market, Role, Mobile) vs Legacy (Market, Area, Mobile, Role)
      const mobileAtScreenshotIdx = looksLikePhone(r[offset + 6] || '');
      const mobileAtLegacyIdx = looksLikePhone(r[offset + 5] || '');

      if (mobileAtScreenshotIdx || (isCodeFirst && !mobileAtLegacyIdx)) {
        area = (r[offset + 3] || '').trim();
        market = (r[offset + 4] || '').trim();
        role = (r[offset + 5] || '').trim();
        phone = (r[offset + 6] || '').trim();
      } else {
        market = (r[offset + 3] || '').trim();
        area = (r[offset + 4] || '').trim();
        phone = (r[offset + 5] || '').trim();
        role = (r[offset + 6] || '').trim();
      }

      joiningDate = (r[offset + 7] || '').trim();
      zone = (r[offset + 8] || '').trim();
      activeRaw = (r[offset + 9] || 'Yes').trim();
    }

    if (!name && !code) continue;

    parsed.push(
      buildMemberRecord({
        name,
        code,
        designation,
        area,
        market,
        role,
        phone,
        joiningDate,
        zone,
        activeRaw,
      })
    );
  }

  if (parsed.length === 0) {
    throw new Error('Could not find valid member rows in the sheet.');
  }
  return parsed;
}

export function parseMemberSheetText(rawText: string): Array<Omit<Member, 'id'>> {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('No member data provided.');
  const lines = splitLogicalLines(cleaned);
  if (lines.length === 0) throw new Error('No member rows found.');
  const delimiter = detectDelimiter(lines[0]);
  const rows = lines.map((line) => parseDelimitedRow(line, delimiter));
  return mapRowsToMembers(rows);
}

export function isMemberImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareMemberSheetImageDataUrl(file: File): Promise<string> {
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

interface ScannedMemberRow {
  sn: string;
  code: string;
  name: string;
  designation: string;
  area: string;
  market: string;
  role: string;
  mobile: string;
  joiningDate: string;
  zone: string;
  active: string;
}

export async function scanMemberSheetImageFile(
  file: File
): Promise<Array<Omit<Member, 'id'>>> {
  const imageDataUrl = await prepareMemberSheetImageDataUrl(file);
  const maxAttempts = 2;
  let lastError: Error | null = null;
  let shouldUseFreeOcr = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response: Response;
    try {
      response = await fetch('/api/scan-member-sheet', {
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
      isValidMemberSheet?: boolean;
      rows?: ScannedMemberRow[];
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
      if (!data.isValidMemberSheet || !Array.isArray(data.rows) || data.rows.length === 0) {
        throw new Error(
          'Could not detect member rows in this image. Upload a clear spreadsheet screenshot or Excel/CSV file.'
        );
      }
      return data.rows.map((row) =>
        buildMemberRecord({
          name: String(row.name || ''),
          code: String(row.code || ''),
          designation: String(row.designation || ''),
          area: String(row.area || ''),
          market: String(row.market || ''),
          role: String(row.role || ''),
          phone: String(row.mobile || ''),
          joiningDate: String(row.joiningDate || ''),
          zone: String(row.zone || ''),
          activeRaw: String(row.active || 'Yes'),
        })
      );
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

    lastError = new Error(data.error || `Member list image scan failed (HTTP ${response.status}).`);
    break;
  }

  if (shouldUseFreeOcr) {
    const tableText = await extractTableTextWithFreeOcr(imageDataUrl);
    return parseMemberSheetText(tableText);
  }

  throw lastError ?? new Error('Member list image scan failed. Please try again.');
}

export async function parseMemberSheetFile(file: File): Promise<Array<Omit<Member, 'id'>>> {
  if (isMemberImageFile(file)) {
    return scanMemberSheetImageFile(file);
  }
  const spreadsheetRows = await readSpreadsheetRows(file);
  if (spreadsheetRows) {
    return mapRowsToMembers(spreadsheetRows);
  }
  const text = await file.text();
  return parseMemberSheetText(text);
}
