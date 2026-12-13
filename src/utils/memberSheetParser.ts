import JSZip from 'jszip';
import { Member } from '../types/depot';
import { isDaDesignation, isDistributionMember, todayIso } from './depotCalculators';

function escapeCsvCell(val: string): string {
  return `"${String(val || '').replaceAll('"', '""')}"`;
}

export function buildSampleMemberSheetCsv(): string {
  return [
    '\uFEFFSN,Name,Code,Designation,Market,Area,Mobile,Role,Joining Date,Zone,Active',
    '"1","Abdul Aziz","2500","AM","","Lalmonirhat","01786976220","Area Manager","2026-10-01","RANGPUR","Yes"',
    '"2","Abdul Karim","2501","MPO","Medilab","Lalmonirhat","01711000001","RX_MPO","2026-10-01","RANGPUR","Yes"',
  ].join('\n');
}

export function buildMemberSheetCsv(members: Member[]): string {
  const header = 'SN,Name,Code,Designation,Market,Area,Mobile,Role,Joining Date,Zone,Active';
  const rows = members.map((m, idx) =>
    [
      String(idx + 1),
      m.name || '',
      m.code || '',
      m.designation || 'MPO',
      m.market || '',
      m.area || '',
      m.phone || '',
      m.role || '',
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

function mapRowsToMembers(rows: string[][]): Array<Omit<Member, 'id'>> {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('No member rows found.');

  const first = nonEmpty[0].map((c) => c.trim().toLowerCase().replace(/[_-\s]/g, ''));
  const hasHeader =
    first.includes('name') ||
    first.includes('employeename') ||
    first.includes('membername') ||
    first.includes('code') ||
    first.includes('designation');

  const startIndex = hasHeader ? 1 : 0;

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

  if (hasHeader) {
    first.forEach((norm, idx) => {
      if (norm === 'name' || norm === 'employeename' || norm === 'membername') nameIdx = idx;
      else if (norm === 'code' || norm === 'membercode' || norm === 'empcode') codeIdx = idx;
      else if (norm === 'designation' || norm === 'desig') desigIdx = idx;
      else if (norm === 'market') marketIdx = idx;
      else if (norm === 'area') areaIdx = idx;
      else if (norm === 'mobile' || norm === 'phone' || norm === 'contact') phoneIdx = idx;
      else if (norm === 'role') roleIdx = idx;
      else if (norm === 'joiningdate' || norm === 'joindate') joinIdx = idx;
      else if (norm === 'zone' || norm === 'depot') zoneIdx = idx;
      else if (norm === 'active' || norm === 'status') activeIdx = idx;
    });
  }

  const parsed: Array<Omit<Member, 'id'>> = [];

  for (let i = startIndex; i < nonEmpty.length; i += 1) {
    const r = nonEmpty[i];
    let offset = 0;
    if (!hasHeader && /^\d+$/.test((r[0] || '').trim()) && r.length >= 4) {
      offset = 1; // Leading SN column
    }

    const name = (nameIdx >= 0 ? r[nameIdx] : r[offset] || '').trim();
    const code = (codeIdx >= 0 ? r[codeIdx] : r[offset + 1] || '').trim();
    const designation = (desigIdx >= 0 ? r[desigIdx] : r[offset + 2] || 'MPO').trim() || 'MPO';
    const market = (marketIdx >= 0 ? r[marketIdx] : r[offset + 3] || '').trim();
    const area = (areaIdx >= 0 ? r[areaIdx] : r[offset + 4] || '').trim();
    const phone = (phoneIdx >= 0 ? r[phoneIdx] : r[offset + 5] || '').trim();
    const role = (roleIdx >= 0 ? r[roleIdx] : r[offset + 6] || '').trim();
    const joiningDate = (joinIdx >= 0 ? r[joinIdx] : r[offset + 7] || todayIso()).trim();
    const zone = (zoneIdx >= 0 ? r[zoneIdx] : r[offset + 8] || 'RANGPUR').trim();
    const activeRaw = (activeIdx >= 0 ? r[activeIdx] : r[offset + 9] || 'Yes').trim().toLowerCase();
    const isActive = !['no', 'false', '0', 'inactive'].includes(activeRaw);

    if (!name && !code) continue;

    const category =
      isDaDesignation(designation) ||
      isDistributionMember({
        id: '',
        name,
        code,
        designation,
        depot: zone,
        area,
        phone,
      })
        ? 'distribution'
        : 'sales';

    parsed.push({
      name: name || code,
      code,
      designation,
      market,
      area,
      phone,
      role,
      joiningDate,
      zone,
      depot: zone || 'Rangpur Depot',
      active: isActive,
      isActive,
      salesAmount: 0,
      memberCategory: category,
    });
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

export async function parseMemberSheetFile(file: File): Promise<Array<Omit<Member, 'id'>>> {
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    const rows = await readXlsxRows(file);
    return mapRowsToMembers(rows);
  }
  const text = await file.text();
  return parseMemberSheetText(text);
}
