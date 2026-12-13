import JSZip from 'jszip';
import { Member } from '../types/depot';
import { isDaDesignation, sanitizeId } from './depotCalculators';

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

function excelSerialToIsoDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  // Excel numeric date serial (e.g., 46296 -> 2026-10-01)
  if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
    const serial = Number.parseFloat(trimmed);
    if (serial > 20000 && serial < 90000) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000;
      return new Date(utcMs).toISOString().slice(0, 10);
    }
  }
  return trimmed;
}

function parseActiveFlag(raw: string): boolean {
  const lower = (raw || '').trim().toLowerCase();
  if (!lower) return true;
  if (lower === 'no' || lower === 'false' || lower === '0' || lower === 'inactive') return false;
  return true;
}

function normalizePhoneText(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  // Restore leading 0 on 10-digit BD mobile numbers if Excel stripped leading zero
  if (/^1[3-9]\d{8}$/.test(cleaned)) {
    return `0${cleaned}`;
  }
  return cleaned;
}

function mapRowsToMembers(rows: string[][]): Array<Omit<Member, 'id'>> {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) {
    throw new Error('No member rows found.');
  }

  let headerIdx = -1;
  let colName = -1;
  let colCode = -1;
  let colDesig = -1;
  let colMarket = -1;
  let colArea = -1;
  let colMobile = -1;
  let colRole = -1;
  let colJoining = -1;
  let colZone = -1;
  let colActive = -1;

  for (let i = 0; i < Math.min(nonEmpty.length, 6); i++) {
    const cols = nonEmpty[i].map((c) => c.trim().toLowerCase());
    const fName = cols.findIndex((c) => c === 'name' || c.includes('member name') || c.includes('full name'));
    const fCode = cols.findIndex((c) => c === 'code' || c.includes('emp code') || c.includes('member code'));
    if (fName >= 0 || fCode >= 0) {
      headerIdx = i;
      colName = fName;
      colCode = fCode;
      colDesig = cols.findIndex((c) => c === 'designation' || c === 'desig');
      colMarket = cols.findIndex((c) => c === 'market' || c.includes('market'));
      colArea = cols.findIndex((c) => c === 'area');
      colMobile = cols.findIndex((c) => c === 'mobile' || c === 'phone' || c.includes('mobile') || c.includes('contact'));
      colRole = cols.findIndex((c) => c === 'role');
      colJoining = cols.findIndex((c) => c.includes('joining') || c === 'join date' || c === 'date');
      colZone = cols.findIndex((c) => c === 'zone' || c === 'depot' || c.includes('region'));
      colActive = cols.findIndex((c) => c === 'active' || c === 'status');
      break;
    }
  }

  // Fallback positional layout matching screenshot:
  // SN (0), Name (1), Code (2), Designation (3), Market (4), Area (5), Mobile (6), Role (7), Joining Date (8), Zone (9), Active (10)
  const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  if (headerIdx < 0) {
    colName = 1;
    colCode = 2;
    colDesig = 3;
    colMarket = 4;
    colArea = 5;
    colMobile = 6;
    colRole = 7;
    colJoining = 8;
    colZone = 9;
    colActive = 10;
  }

  const members: Array<Omit<Member, 'id'>> = [];
  for (let i = startRow; i < nonEmpty.length; i++) {
    const row = nonEmpty[i];
    const name = colName >= 0 ? (row[colName] || '').trim() : '';
    const code = colCode >= 0 ? (row[colCode] || '').trim() : '';
    if (!name && !code) continue;
    if (/^name$/i.test(name) || /^code$/i.test(code)) continue;

    const designation = (colDesig >= 0 ? (row[colDesig] || '').trim() : '') || 'MPO';
    const market = colMarket >= 0 ? (row[colMarket] || '').trim() : '';
    const area = colArea >= 0 ? (row[colArea] || '').trim() : '';
    const phone = colMobile >= 0 ? normalizePhoneText(row[colMobile] || '') : '';
    const role = colRole >= 0 ? (row[colRole] || '').trim() : '';
    const joiningDate = colJoining >= 0 ? excelSerialToIsoDate(row[colJoining] || '') : '';
    const zone = colZone >= 0 ? (row[colZone] || '').trim() : '';
    const active = colActive >= 0 ? parseActiveFlag(row[colActive] || '') : true;

    const isDist = isDaDesignation(designation) || isDaDesignation(role);

    members.push({
      name: name || code,
      code: code || sanitizeId(name),
      designation,
      market,
      area,
      phone,
      role,
      joiningDate,
      zone,
      depot: zone || 'Rangpur Depot',
      active,
      isActive: active,
      salesAmount: 0,
      memberCategory: isDist ? 'distribution' : 'sales',
      createdAtMs: Date.now(),
    });
  }

  if (members.length === 0) {
    throw new Error(
      'No valid member rows found. Expected columns: SN, Name, Code, Designation, Market, Area, Mobile, Role, Joining Date, Zone, Active.'
    );
  }
  return members;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

export async function parseMemberSheetFile(file: File): Promise<Array<Omit<Member, 'id'>>> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZipXlsx =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    file.name.toLowerCase().endsWith('.xlsx');

  if (!isZipXlsx) {
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    return parseMemberSheetText(text);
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

  return mapRowsToMembers(rows);
}

export function parseMemberSheetText(rawText: string): Array<Omit<Member, 'id'>> {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('No member data found.');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error('No member rows found.');
  const delimiter = detectDelimiter(lines[0]);
  const tableRows = lines.map((line) => splitDelimitedRow(line, delimiter));
  return mapRowsToMembers(tableRows);
}

export function buildMemberSheetCsv(members: Member[]): string {
  const header = 'SN,Name,Code,Designation,Market,Area,Mobile,Role,Joining Date,Zone,Active';
  const lines = [header];
  members.forEach((m, idx) => {
    const isActive = m.active ?? m.isActive ?? true;
    const cells = [
      String(idx + 1),
      m.name || '',
      m.code || '',
      m.designation || '',
      m.market || '',
      m.area || '',
      m.phone || '',
      m.role || '',
      m.joiningDate || '',
      m.zone || m.depot || '',
      isActive ? 'Yes' : 'No',
    ];
    lines.push(cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
  });
  return '\uFEFF' + lines.join('\n');
}

export function buildSampleMemberSheetCsv(): string {
  const lines = [
    'SN,Name,Code,Designation,Market,Area,Mobile,Role,Joining Date,Zone,Active',
    '1,Abdul Aziz,2500,AM,,Lalmonirhat,01786976220,Area Manager,2026-10-01,RANGPUR,Yes',
    '2,Abdus Salam,2505,MPO,Medilab,Kishoreganj,01920183557,RX_MPO,2026-11-01,Kishoreganj,Yes',
    '3,Abu Hanif,2310,MPO,Sundargonj Sadar,Sundorgonj,01740247580,RX_MPO,2025-08-01,Gaibandha,Yes',
  ];
  return '\uFEFF' + lines.join('\n');
}
