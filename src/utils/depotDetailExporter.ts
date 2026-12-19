import JSZip from 'jszip';
import { DepotDetailReportData } from '../types/depot';

function csvCell(val: string | number): string {
  return `"${String(val ?? '').replaceAll('"', '""')}"`;
}

function fmtNum(val: number): string {
  const n = Number(val) || 0;
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15000);
}

function triggerPngDownload(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    triggerBlobDownload(blob, filename);
  }, 'image/png');
}

function slug(raw: string): string {
  return (
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'depot'
  );
}

function cleanFileSegment(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim() || 'Depot';
}

/* ============================================================================
 * Styled OOXML (.xlsx) Builder powered by JSZip
 * Produces native Excel workbooks with exact fills, fonts, borders, merges,
 * column widths, freeze panes, and numeric formatting.
 * ============================================================================ */

function xmlEscape(val: unknown): string {
  return String(val ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function cellRef(row1Based: number, col0Based: number): string {
  return `${colToLetter(col0Based)}${row1Based}`;
}

function rangeRef(r1: number, c1: number, r2: number, c2: number): string {
  return `${cellRef(r1, c1)}:${cellRef(r2, c2)}`;
}

function sanitizeSheetName(raw: string): string {
  const cleaned = String(raw || 'Sheet1')
    .replace(/[:\\/?*\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'Sheet1').slice(0, 31);
}

type HAlign = 'left' | 'center' | 'right';
type VAlign = 'top' | 'center' | 'bottom';

interface StyleKey {
  fontId: number;
  fillId: number;
  borderId: number;
  numFmtId: number;
  hAlign: HAlign;
  vAlign?: VAlign;
  wrapText?: boolean;
}

interface RichRun {
  text: string;
  bold?: boolean;
  size?: number;
  rgb?: string;
}

interface CellSpec {
  styleId: number;
  kind: 'empty' | 'string' | 'number' | 'rich';
  strVal?: string;
  numVal?: number;
  runs?: RichRun[];
}

interface SheetSpec {
  name: string;
  colWidths: number[];
  rowHeights: Map<number, number>;
  merges: string[];
  cells: Map<string, CellSpec>;
  maxRow: number;
  maxCol: number;
  freezeRows?: number;
  landscape?: boolean;
}

// Font IDs matching buildStylesXml
const FONT = {
  REGULAR: 0,
  BOLD: 1,
  ITALIC: 2,
  WHITE_BOLD: 3,
  NAVY_BANNER_CYAN: 4,
  TITLE_DARK_14: 5,
  WHITE_BOLD_13: 6,
  RED_BOLD: 7,
  BLACKBOX_RED_BOLD: 8,
  EMERALD_BOLD: 9,
} as const;

// Fill IDs matching buildStylesXml (0=none, 1=gray125 required by OOXML spec)
const FILL = {
  NONE: 0,
  WHITE: 2,
  NAVY: 3,
  CYAN_SUB: 4,
  GREEN_SUB: 5,
  SLATE_100: 6,
  SLATE_50: 7,
  BLACK: 8,
  YELLOW: 9,
  BAND_0: 10,
  BAND_1: 11,
  BAND_2: 12,
  BAND_3: 13,
  BAND_4: 14,
} as const;

const DATE_BAND_FILLS = [
  FILL.BAND_0,
  FILL.BAND_1,
  FILL.BAND_2,
  FILL.BAND_3,
  FILL.BAND_4,
] as const;

// Border IDs matching buildStylesXml
const BORDER = {
  NONE: 0,
  SLATE_THIN: 1, // #94A3B8 all around
  DATA_LIGHT: 2, // #CBD5E1 all around
  HEADER_DARK: 3, // top/bottom #64748B, left/right #94A3B8
  MAT_THIN: 4, // #64748B all around
  MAT_LEFT_MED: 5, // left medium #334155, others thin #64748B
  MAT_RIGHT_MED: 6, // right medium #334155, others thin #64748B
  MAT_BOTH_MED: 7, // left+right medium #334155, top/bottom thin #64748B
  NAVY_THIN: 8, // #475569 all around
  NAVY_LEFT_MED: 9, // left medium #CBD5E1, others thin #475569
  NAVY_RIGHT_MED: 10, // right medium #CBD5E1, others thin #475569
  NAVY_BOTH_MED: 11, // left+right medium #CBD5E1, top/bottom thin #475569
  LOG_DATE_START: 12, // top medium #1E293B, others thin #64748B
  LOG_DATE_CONT: 13, // top thin #E2E8F0, others thin #64748B
  FOOTER_MED: 14, // top medium #475569, others thin #475569
  SHEET1_FOOTER: 15, // top+bottom medium #64748B, left/right thin #94A3B8
} as const;

const NUM_FMT_CUSTOM = 164;

class WorkbookStyleRegistry {
  private readonly xfs: StyleKey[] = [
    {
      fontId: FONT.REGULAR,
      fillId: FILL.NONE,
      borderId: BORDER.NONE,
      numFmtId: 0,
      hAlign: 'left',
      vAlign: 'center',
    },
  ];
  private readonly indexMap = new Map<string, number>();

  constructor() {
    this.indexMap.set(this.serializeKey(this.xfs[0]), 0);
  }

  private serializeKey(k: StyleKey): string {
    return `${k.fontId}|${k.fillId}|${k.borderId}|${k.numFmtId}|${k.hAlign}|${k.vAlign ?? 'center'}|${k.wrapText ? 1 : 0}`;
  }

  getStyleId(k: StyleKey): number {
    const key = this.serializeKey(k);
    const existing = this.indexMap.get(key);
    if (existing !== undefined) return existing;
    const id = this.xfs.length;
    this.xfs.push(k);
    this.indexMap.set(key, id);
    return id;
  }

  toStylesXml(): string {
    const fillsHex = [
      'FFFFFFFF', // 2: WHITE
      'FF071A36', // 3: NAVY
      'FF33C5E8', // 4: CYAN_SUB
      'FF92D050', // 5: GREEN_SUB
      'FFF1F5F9', // 6: SLATE_100
      'FFF8FAFC', // 7: SLATE_50
      'FF000000', // 8: BLACK
      'FFFFFF00', // 9: YELLOW
      'FFF9CB9C', // 10: BAND_0
      'FF9FC5E8', // 11: BAND_1
      'FFB4A7D6', // 12: BAND_2
      'FFC6E0B4', // 13: BAND_3
      'FFFFE599', // 14: BAND_4
    ];

    const fillsXml = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      ...fillsHex.map(
        (rgb) =>
          `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`
      ),
    ].join('');

    const b = (
      left?: [string, string],
      right?: [string, string],
      top?: [string, string],
      bottom?: [string, string]
    ): string => {
      const side = (tag: string, spec?: [string, string]) =>
        spec ? `<${tag} style="${spec[0]}"><color rgb="${spec[1]}"/></${tag}>` : `<${tag}/>`;
      return `<border>${side('left', left)}${side('right', right)}${side('top', top)}${side('bottom', bottom)}<diagonal/></border>`;
    };

    const bordersXml = [
      b(), // 0: NONE
      b(['thin', 'FF94A3B8'], ['thin', 'FF94A3B8'], ['thin', 'FF94A3B8'], ['thin', 'FF94A3B8']), // 1
      b(['thin', 'FFCBD5E1'], ['thin', 'FFCBD5E1'], ['thin', 'FFCBD5E1'], ['thin', 'FFCBD5E1']), // 2
      b(['thin', 'FF94A3B8'], ['thin', 'FF94A3B8'], ['thin', 'FF64748B'], ['thin', 'FF64748B']), // 3
      b(['thin', 'FF64748B'], ['thin', 'FF64748B'], ['thin', 'FF64748B'], ['thin', 'FF64748B']), // 4
      b(['medium', 'FF334155'], ['thin', 'FF64748B'], ['thin', 'FF64748B'], ['thin', 'FF64748B']), // 5
      b(['thin', 'FF64748B'], ['medium', 'FF334155'], ['thin', 'FF64748B'], ['thin', 'FF64748B']), // 6
      b(['medium', 'FF334155'], ['medium', 'FF334155'], ['thin', 'FF64748B'], ['thin', 'FF64748B']), // 7
      b(['thin', 'FF475569'], ['thin', 'FF475569'], ['thin', 'FF475569'], ['thin', 'FF475569']), // 8
      b(['medium', 'FFCBD5E1'], ['thin', 'FF475569'], ['thin', 'FF475569'], ['thin', 'FF475569']), // 9
      b(['thin', 'FF475569'], ['medium', 'FFCBD5E1'], ['thin', 'FF475569'], ['thin', 'FF475569']), // 10
      b(['medium', 'FFCBD5E1'], ['medium', 'FFCBD5E1'], ['thin', 'FF475569'], ['thin', 'FF475569']), // 11
      b(['thin', 'FF64748B'], ['thin', 'FF64748B'], ['medium', 'FF1E293B'], ['thin', 'FF64748B']), // 12
      b(['thin', 'FF64748B'], ['thin', 'FF64748B'], ['thin', 'FFE2E8F0'], ['thin', 'FF64748B']), // 13
      b(['thin', 'FF475569'], ['thin', 'FF475569'], ['medium', 'FF475569'], ['thin', 'FF475569']), // 14
      b(['thin', 'FF94A3B8'], ['thin', 'FF94A3B8'], ['medium', 'FF64748B'], ['medium', 'FF64748B']), // 15
    ].join('');

    const fontsXml = [
      '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>', // 0
      '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>', // 1
      '<font><i/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>', // 2
      '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>', // 3
      '<font><b/><sz val="13"/><color rgb="FF00B0F0"/><name val="Calibri"/></font>', // 4
      '<font><b/><sz val="14"/><color rgb="FF0F172A"/><name val="Calibri"/></font>', // 5
      '<font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>', // 6
      '<font><b/><sz val="10"/><color rgb="FFDC2626"/><name val="Calibri"/></font>', // 7
      '<font><b/><sz val="11"/><color rgb="FFFF3B30"/><name val="Calibri"/></font>', // 8
      '<font><b/><sz val="10"/><color rgb="FF047857"/><name val="Calibri"/></font>', // 9
    ].join('');

    const xfsXml = this.xfs
      .map((xf) => {
        const applyNumFmt = xf.numFmtId !== 0 ? ' applyNumberFormat="1"' : '';
        const applyFill = xf.fillId !== 0 ? ' applyFill="1"' : '';
        const applyBorder = xf.borderId !== 0 ? ' applyBorder="1"' : '';
        const wrapAttr = xf.wrapText ? ' wrapText="1"' : '';
        return `<xf numFmtId="${xf.numFmtId}" fontId="${xf.fontId}" fillId="${xf.fillId}" borderId="${xf.borderId}" xfId="0" applyFont="1" applyAlignment="1"${applyNumFmt}${applyFill}${applyBorder}><alignment horizontal="${xf.hAlign}" vertical="${xf.vAlign ?? 'center'}"${wrapAttr}/></xf>`;
      })
      .join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="${NUM_FMT_CUSTOM}" formatCode="#,##0.##"/>
  </numFmts>
  <fonts count="10">${fontsXml}</fonts>
  <fills count="15">${fillsXml}</fills>
  <borders count="16">${bordersXml}</borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="${this.xfs.length}">${xfsXml}</cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
  }
}

class SheetBuilder {
  readonly spec: SheetSpec;
  private readonly styles: WorkbookStyleRegistry;

  constructor(
    name: string,
    colWidths: number[],
    styles: WorkbookStyleRegistry,
    options?: { freezeRows?: number; landscape?: boolean }
  ) {
    this.styles = styles;
    this.spec = {
      name: sanitizeSheetName(name),
      colWidths,
      rowHeights: new Map<number, number>(),
      merges: [],
      cells: new Map<string, CellSpec>(),
      maxRow: 1,
      maxCol: Math.max(0, colWidths.length - 1),
      freezeRows: options?.freezeRows,
      landscape: options?.landscape ?? true,
    };
  }

  setRowHeight(row1: number, height: number): void {
    this.spec.rowHeights.set(row1, height);
  }

  private setCellRaw(row1: number, col0: number, cell: CellSpec): void {
    this.spec.cells.set(`${row1}:${col0}`, cell);
    if (row1 > this.spec.maxRow) this.spec.maxRow = row1;
    if (col0 > this.spec.maxCol) this.spec.maxCol = col0;
  }

  setString(row1: number, col0: number, value: string, style: StyleKey): void {
    const styleId = this.styles.getStyleId(style);
    this.setCellRaw(row1, col0, {
      styleId,
      kind: value === '' ? 'empty' : 'string',
      strVal: value,
    });
  }

  setRichText(row1: number, col0: number, runs: RichRun[], style: StyleKey): void {
    const styleId = this.styles.getStyleId(style);
    this.setCellRaw(row1, col0, {
      styleId,
      kind: 'rich',
      runs,
    });
  }

  setNumber(
    row1: number,
    col0: number,
    value: number,
    style: Omit<StyleKey, 'numFmtId'>,
    blankIfZero = false
  ): void {
    const n = Number(value) || 0;
    const styleId = this.styles.getStyleId({
      ...style,
      numFmtId: NUM_FMT_CUSTOM,
    });
    if (blankIfZero && Math.abs(n) < 1e-9) {
      this.setCellRaw(row1, col0, {
        styleId,
        kind: 'empty',
      });
      return;
    }
    const rounded = Math.round(n * 100) / 100;
    this.setCellRaw(row1, col0, {
      styleId,
      kind: 'number',
      numVal: Object.is(rounded, -0) ? 0 : rounded,
    });
  }

  setEmpty(row1: number, col0: number, style: StyleKey): void {
    const styleId = this.styles.getStyleId(style);
    this.setCellRaw(row1, col0, {
      styleId,
      kind: 'empty',
    });
  }

  mergeWithStyle(
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    style: StyleKey,
    content?: { stringVal?: string; richRuns?: RichRun[] }
  ): void {
    const styleId = this.styles.getStyleId(style);
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        if (r === r1 && c === c1) {
          if (content?.richRuns) {
            this.setCellRaw(r, c, { styleId, kind: 'rich', runs: content.richRuns });
          } else if (content?.stringVal) {
            this.setCellRaw(r, c, { styleId, kind: 'string', strVal: content.stringVal });
          } else {
            this.setCellRaw(r, c, { styleId, kind: 'empty' });
          }
        } else {
          this.setCellRaw(r, c, { styleId, kind: 'empty' });
        }
      }
    }
    if (r1 !== r2 || c1 !== c2) {
      this.spec.merges.push(rangeRef(r1, c1, r2, c2));
    }
  }
}

function buildWorksheetXml(spec: SheetSpec): string {
  const colsXml = spec.colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join('');

  const rowsXmlParts: string[] = [];
  for (let r = 1; r <= spec.maxRow; r += 1) {
    const cellParts: string[] = [];
    for (let c = 0; c <= spec.maxCol; c += 1) {
      const cell = spec.cells.get(`${r}:${c}`);
      if (!cell) continue;
      const ref = cellRef(r, c);
      if (cell.kind === 'number' && cell.numVal !== undefined) {
        cellParts.push(`<c r="${ref}" t="n" s="${cell.styleId}"><v>${cell.numVal}</v></c>`);
      } else if (cell.kind === 'string' && cell.strVal !== undefined) {
        cellParts.push(
          `<c r="${ref}" t="inlineStr" s="${cell.styleId}"><is><t xml:space="preserve">${xmlEscape(cell.strVal)}</t></is></c>`
        );
      } else if (cell.kind === 'rich' && cell.runs) {
        const runsXml = cell.runs
          .map((run) => {
            const rPr = `<rPr>${run.bold ? '<b/>' : ''}<sz val="${run.size ?? 13}"/>${run.rgb ? `<color rgb="${run.rgb}"/>` : ''}<rFont val="Calibri"/></rPr>`;
            return `<r>${rPr}<t xml:space="preserve">${xmlEscape(run.text)}</t></r>`;
          })
          .join('');
        cellParts.push(`<c r="${ref}" t="inlineStr" s="${cell.styleId}"><is>${runsXml}</is></c>`);
      } else {
        cellParts.push(`<c r="${ref}" s="${cell.styleId}"/>`);
      }
    }
    const ht = spec.rowHeights.get(r);
    const htAttr = ht ? ` ht="${ht}" customHeight="1"` : '';
    rowsXmlParts.push(`<row r="${r}"${htAttr}>${cellParts.join('')}</row>`);
  }

  const mergeXml =
    spec.merges.length > 0
      ? `<mergeCells count="${spec.merges.length}">${spec.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : '';

  const freezeXml =
    spec.freezeRows && spec.freezeRows > 0
      ? `<pane ySplit="${spec.freezeRows}" topLeftCell="A${spec.freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
      : '';

  const dim = rangeRef(1, 0, Math.max(1, spec.maxRow), Math.max(0, spec.maxCol));

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/spreadsheetml/2006/relationships">
  <dimension ref="${dim}"/>
  <sheetViews>
    <sheetView workbookViewId="0">${freezeXml}</sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXmlParts.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.35" right="0.35" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
  <pageSetup orientation="${spec.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

async function createWorkbookBlob(
  sheets: SheetSpec[],
  styles: WorkbookStyleRegistry
): Promise<Blob> {
  const zip = new JSZip();

  const sheetOverrides = sheets
    .map(
      (_, idx) =>
        `  <Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverrides}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  const sheetsDecl = sheets
    .map(
      (s, idx) =>
        `    <sheet name="${xmlEscape(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('\n');

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetsDecl}
  </sheets>
</workbook>`
  );

  const sheetRels = sheets
    .map(
      (_, idx) =>
        `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('\n');

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file('xl/styles.xml', styles.toStylesXml());
  sheets.forEach((sheet, idx) => {
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, buildWorksheetXml(sheet));
  });

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
  });
}

/* ============================================================================
 * 1. Employee-wise Dues & Collection (.xlsx sheet)
 * ============================================================================ */

function buildEmployeeDuesSheetSpec(
  data: DepotDetailReportData,
  styles: WorkbookStyleRegistry
): SheetSpec {
  const colWidths = [10, 28, 13, 18, 15, 13, 15, 12, 12, 13, 12, 16, 15];
  const sheet = new SheetBuilder('1. Employee Dues & Collection', colWidths, styles, {
    freezeRows: 2,
    landscape: true,
  });

  // Row 1: Top Navy Banner (Merged A1:M1) matching UI
  sheet.setRowHeight(1, 28);
  sheet.mergeWithStyle(
    1,
    0,
    1,
    12,
    {
      fontId: FONT.NAVY_BANNER_CYAN,
      fillId: FILL.NAVY,
      borderId: BORDER.SLATE_THIN,
      numFmtId: 0,
      hAlign: 'center',
      vAlign: 'center',
    },
    {
      richRuns: [
        {
          text: `Albion Rx Brand ${data.depotDisplayName} — `,
          bold: true,
          size: 13,
          rgb: 'FF00B0F0',
        },
        {
          text: `Employee-wise Dues & Collection Report | ${data.periodTitle}`,
          bold: true,
          size: 13,
          rgb: 'FFFF4D29',
        },
      ],
    }
  );

  // Row 2: Column Headers
  sheet.setRowHeight(2, 24);
  const headers = [
    { label: 'Code', align: 'center' as HAlign },
    { label: 'Employee Name', align: 'left' as HAlign },
    { label: 'Designation', align: 'center' as HAlign },
    { label: 'Area', align: 'center' as HAlign },
    { label: 'Opening Blance', align: 'right' as HAlign },
    { label: 'Sales', align: 'right' as HAlign },
    { label: 'Total', align: 'right' as HAlign },
    { label: 'Return', align: 'right' as HAlign },
    { label: 'Salary', align: 'right' as HAlign },
    { label: 'Settalment', align: 'right' as HAlign },
    { label: 'Others', align: 'right' as HAlign },
    { label: 'Bank Collection', align: 'right' as HAlign },
    { label: 'Dues Blance', align: 'right' as HAlign },
  ];
  headers.forEach((h, idx) => {
    sheet.setString(2, idx, h.label, {
      fontId: FONT.WHITE_BOLD,
      fillId: FILL.NAVY,
      borderId: BORDER.SLATE_THIN,
      numFmtId: 0,
      hAlign: h.align,
    });
  });

  // Body rows
  let rowIdx = 3;
  for (const r of data.rows) {
    const isReg = r.rowKind === 'region_subtotal';
    const isArea = r.rowKind === 'area_subtotal';
    const isSub = isReg || isArea;
    const fillId = isReg ? FILL.CYAN_SUB : isArea ? FILL.GREEN_SUB : FILL.WHITE;
    const baseFont = isSub ? FONT.BOLD : FONT.REGULAR;
    const borderId = BORDER.DATA_LIGHT;

    sheet.setRowHeight(rowIdx, isSub ? 20 : 18);
    sheet.setString(rowIdx, 0, r.code || '-', {
      fontId: baseFont,
      fillId,
      borderId,
      numFmtId: 0,
      hAlign: 'center',
    });
    sheet.setString(rowIdx, 1, r.name, {
      fontId: baseFont,
      fillId,
      borderId,
      numFmtId: 0,
      hAlign: 'left',
    });
    sheet.setString(rowIdx, 2, r.designation, {
      fontId: baseFont,
      fillId,
      borderId,
      numFmtId: 0,
      hAlign: 'center',
    });
    sheet.setString(rowIdx, 3, r.area || '-', {
      fontId: baseFont,
      fillId,
      borderId,
      numFmtId: 0,
      hAlign: 'center',
    });

    sheet.setNumber(rowIdx, 4, r.openingBalance, {
      fontId: baseFont,
      fillId,
      borderId,
      hAlign: 'right',
    });
    sheet.setNumber(
      rowIdx,
      5,
      r.sales,
      { fontId: baseFont, fillId, borderId, hAlign: 'right' },
      !isSub
    );
    sheet.setNumber(rowIdx, 6, r.total, {
      fontId: FONT.BOLD,
      fillId,
      borderId,
      hAlign: 'right',
    });
    sheet.setNumber(
      rowIdx,
      7,
      r.returnAmt,
      { fontId: baseFont, fillId, borderId, hAlign: 'right' },
      !isSub
    );
    sheet.setNumber(
      rowIdx,
      8,
      r.salaryAmt,
      { fontId: baseFont, fillId, borderId, hAlign: 'right' },
      !isSub
    );
    sheet.setNumber(
      rowIdx,
      9,
      r.settlementAmt,
      { fontId: baseFont, fillId, borderId, hAlign: 'right' },
      !isSub
    );
    sheet.setNumber(
      rowIdx,
      10,
      r.othersAmt,
      { fontId: baseFont, fillId, borderId, hAlign: 'right' },
      !isSub
    );
    sheet.setNumber(rowIdx, 11, r.bankCollection, {
      fontId: isSub ? FONT.BOLD : FONT.ITALIC,
      fillId,
      borderId,
      hAlign: 'right',
    });
    sheet.setNumber(rowIdx, 12, r.duesBalance, {
      fontId: r.duesBalance < 0 ? FONT.EMERALD_BOLD : FONT.RED_BOLD,
      fillId,
      borderId,
      hAlign: 'right',
    });
    rowIdx += 1;
  }

  // Footer Row: Grand Total
  sheet.setRowHeight(rowIdx, 22);
  sheet.mergeWithStyle(
    rowIdx,
    0,
    rowIdx,
    1,
    {
      fontId: FONT.BOLD,
      fillId: FILL.SLATE_100,
      borderId: BORDER.SHEET1_FOOTER,
      numFmtId: 0,
      hAlign: 'right',
    },
    { stringVal: 'Grand Total' }
  );
  sheet.mergeWithStyle(rowIdx, 2, rowIdx, 3, {
    fontId: FONT.BOLD,
    fillId: FILL.SLATE_100,
    borderId: BORDER.SHEET1_FOOTER,
    numFmtId: 0,
    hAlign: 'center',
  });
  const footerNums: Array<{ col: number; val: number; fontId?: number }> = [
    { col: 4, val: data.totalOpeningBalance },
    { col: 5, val: data.totalSales },
    { col: 6, val: data.totalCombined },
    { col: 7, val: data.totalReturn },
    { col: 8, val: data.totalSalary },
    { col: 9, val: data.totalSettlement },
    { col: 10, val: data.totalOthers },
    { col: 11, val: data.grandTotalCollection, fontId: FONT.RED_BOLD },
    {
      col: 12,
      val: data.totalDuesBalance,
      fontId: data.totalDuesBalance < 0 ? FONT.EMERALD_BOLD : FONT.RED_BOLD,
    },
  ];
  for (const fn of footerNums) {
    sheet.setNumber(rowIdx, fn.col, fn.val, {
      fontId: fn.fontId ?? FONT.BOLD,
      fillId: FILL.SLATE_100,
      borderId: BORDER.SHEET1_FOOTER,
      hAlign: 'right',
    });
  }

  return sheet.spec;
}

export async function buildEmployeeDuesExcelBlob(
  data: DepotDetailReportData
): Promise<Blob> {
  const styles = new WorkbookStyleRegistry();
  const sheet = buildEmployeeDuesSheetSpec(data, styles);
  return createWorkbookBlob([sheet], styles);
}

/* ============================================================================
 * 2. Day Wise Bank Collection (.xlsx sheet)
 * ============================================================================ */

function buildDayWiseCollectionSheetSpec(
  data: DepotDetailReportData,
  styles: WorkbookStyleRegistry
): SheetSpec {
  const hasDates = data.dateColumns.length > 0;
  const dateCols = hasDates ? data.dateColumns : [{ isoDate: '', label: 'No Deposits' }];
  const dateStartCol = 4;
  const dateEndCol = dateStartCol + dateCols.length - 1;
  const totalCol = dateEndCol + 1;

  const colWidths = [
    10, // SL
    28, // Employe Name
    11, // Desig.
    18, // Area
    ...dateCols.map(() => 13),
    15, // Total
  ];

  const sheet = new SheetBuilder('2. Day Wise Bank Collection', colWidths, styles, {
    freezeRows: 4,
    landscape: true,
  });

  const dateColBorder = (colIdx: number, isNavy = false): number => {
    const isFirst = colIdx === 0;
    const isLast = colIdx === dateCols.length - 1;
    if (isNavy) {
      if (isFirst && isLast) return BORDER.NAVY_BOTH_MED;
      if (isFirst) return BORDER.NAVY_LEFT_MED;
      if (isLast) return BORDER.NAVY_RIGHT_MED;
      return BORDER.NAVY_THIN;
    }
    if (isFirst && isLast) return BORDER.MAT_BOTH_MED;
    if (isFirst) return BORDER.MAT_LEFT_MED;
    if (isLast) return BORDER.MAT_RIGHT_MED;
    return BORDER.MAT_THIN;
  };

  // Row 1: Title Banner
  sheet.setRowHeight(1, 28);
  sheet.mergeWithStyle(
    1,
    0,
    1,
    totalCol,
    {
      fontId: FONT.TITLE_DARK_14,
      fillId: FILL.WHITE,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    },
    {
      stringVal: `${data.depotDisplayName} Day Wise Bank Collection ${data.shortPeriodTitle}`,
    }
  );

  // Row 2: Top "All Region Collection" Summary Strip
  sheet.setRowHeight(2, 22);
  sheet.mergeWithStyle(
    2,
    0,
    2,
    1,
    {
      fontId: FONT.BOLD,
      fillId: FILL.WHITE,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    },
    { stringVal: 'All Region Collection' }
  );
  sheet.mergeWithStyle(2, 2, 2, 3, {
    fontId: FONT.BOLD,
    fillId: FILL.WHITE,
    borderId: BORDER.MAT_THIN,
    numFmtId: 0,
    hAlign: 'center',
  });
  dateCols.forEach((col, idx) => {
    const val = hasDates ? data.allDateTotals[col.isoDate] || 0 : 0;
    sheet.setNumber(2, dateStartCol + idx, val, {
      fontId: FONT.BOLD,
      fillId: FILL.WHITE,
      borderId: dateColBorder(idx),
      hAlign: 'right',
    });
  });
  sheet.setNumber(2, totalCol, data.grandTotalCollection, {
    fontId: FONT.BLACKBOX_RED_BOLD,
    fillId: FILL.BLACK,
    borderId: BORDER.MAT_THIN,
    hAlign: 'right',
  });

  // Rows 3-4: Double Column Headers
  sheet.setRowHeight(3, 21);
  sheet.setRowHeight(4, 21);
  const leftHeaders = ['SL', 'Employe Name', 'Desig.', 'Area'];
  leftHeaders.forEach((label, idx) => {
    sheet.mergeWithStyle(
      3,
      idx,
      4,
      idx,
      {
        fontId: FONT.BOLD,
        fillId: FILL.SLATE_50,
        borderId: BORDER.MAT_THIN,
        numFmtId: 0,
        hAlign: 'center',
      },
      { stringVal: label }
    );
  });

  // Merged "Date Wise Bank Statement" across date cols in row 3
  const dateHeaderStyle = (idx: number): StyleKey => ({
    fontId: FONT.BOLD,
    fillId: FILL.SLATE_100,
    borderId: dateColBorder(idx),
    numFmtId: 0,
    hAlign: 'center',
  });
  for (let i = 0; i < dateCols.length; i += 1) {
    if (i === 0) {
      sheet.setString(3, dateStartCol + i, 'Date Wise Bank Statement', dateHeaderStyle(i));
    } else {
      sheet.setEmpty(3, dateStartCol + i, dateHeaderStyle(i));
    }
  }
  if (dateCols.length > 1) {
    sheet.spec.merges.push(rangeRef(3, dateStartCol, 3, dateEndCol));
  }

  // Row 4: Date labels
  dateCols.forEach((col, idx) => {
    sheet.setString(4, dateStartCol + idx, col.label, {
      fontId: FONT.BOLD,
      fillId: FILL.SLATE_50,
      borderId: dateColBorder(idx),
      numFmtId: 0,
      hAlign: 'center',
    });
  });

  // Merged "Total" in rows 3-4
  sheet.mergeWithStyle(
    3,
    totalCol,
    4,
    totalCol,
    {
      fontId: FONT.BOLD,
      fillId: FILL.SLATE_50,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'right',
    },
    { stringVal: 'Total' }
  );

  // Body rows
  let rowIdx = 5;
  for (const r of data.rows) {
    const isReg = r.rowKind === 'region_subtotal';
    const isArea = r.rowKind === 'area_subtotal';
    const isSub = isReg || isArea;
    const fillId = isReg ? FILL.CYAN_SUB : isArea ? FILL.GREEN_SUB : FILL.WHITE;
    const fontId = isSub ? FONT.BOLD : FONT.REGULAR;

    sheet.setRowHeight(rowIdx, isSub ? 20 : 18);
    sheet.setString(rowIdx, 0, r.code || '-', {
      fontId,
      fillId,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    });
    sheet.setString(rowIdx, 1, r.name, {
      fontId,
      fillId,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'left',
    });
    sheet.setString(rowIdx, 2, r.designation, {
      fontId,
      fillId,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    });
    sheet.setString(rowIdx, 3, r.area || '-', {
      fontId,
      fillId,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    });

    dateCols.forEach((col, colIdx) => {
      const val = hasDates ? r.dailyAmounts[col.isoDate] || 0 : 0;
      sheet.setNumber(
        rowIdx,
        dateStartCol + colIdx,
        val,
        {
          fontId,
          fillId,
          borderId: dateColBorder(colIdx),
          hAlign: 'right',
        },
        !isSub && hasDates
      );
    });

    sheet.setNumber(rowIdx, totalCol, r.bankCollection, {
      fontId: FONT.BOLD,
      fillId,
      borderId: BORDER.MAT_THIN,
      hAlign: 'right',
    });
    rowIdx += 1;
  }

  // Spacer + Bottom "All Region Collection" Navy Block
  if (data.regionSummaryRows.length > 0) {
    sheet.setRowHeight(rowIdx, 10);
    sheet.mergeWithStyle(rowIdx, 0, rowIdx, totalCol, {
      fontId: FONT.REGULAR,
      fillId: FILL.WHITE,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'left',
    });
    rowIdx += 1;

    // Bright Yellow Strip
    sheet.setRowHeight(rowIdx, 21);
    sheet.mergeWithStyle(
      rowIdx,
      0,
      rowIdx,
      1,
      {
        fontId: FONT.BOLD,
        fillId: FILL.YELLOW,
        borderId: BORDER.MAT_THIN,
        numFmtId: 0,
        hAlign: 'center',
      },
      { stringVal: 'All Region Collection' }
    );
    sheet.mergeWithStyle(rowIdx, 2, rowIdx, 3, {
      fontId: FONT.BOLD,
      fillId: FILL.YELLOW,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    });
    sheet.mergeWithStyle(rowIdx, dateStartCol, rowIdx, totalCol, {
      fontId: FONT.REGULAR,
      fillId: FILL.WHITE,
      borderId: BORDER.DATA_LIGHT,
      numFmtId: 0,
      hAlign: 'left',
    });
    rowIdx += 1;

    // Region Summary Navy Rows
    for (const reg of data.regionSummaryRows) {
      sheet.setRowHeight(rowIdx, 20);
      sheet.setString(rowIdx, 0, reg.code || '-', {
        fontId: FONT.WHITE_BOLD,
        fillId: FILL.NAVY,
        borderId: BORDER.NAVY_THIN,
        numFmtId: 0,
        hAlign: 'center',
      });
      sheet.setString(rowIdx, 1, reg.name, {
        fontId: FONT.WHITE_BOLD,
        fillId: FILL.NAVY,
        borderId: BORDER.NAVY_THIN,
        numFmtId: 0,
        hAlign: 'left',
      });
      sheet.setString(rowIdx, 2, reg.designation, {
        fontId: FONT.WHITE_BOLD,
        fillId: FILL.NAVY,
        borderId: BORDER.NAVY_THIN,
        numFmtId: 0,
        hAlign: 'center',
      });
      sheet.setString(rowIdx, 3, reg.area || reg.regionName, {
        fontId: FONT.WHITE_BOLD,
        fillId: FILL.NAVY,
        borderId: BORDER.NAVY_THIN,
        numFmtId: 0,
        hAlign: 'center',
      });

      dateCols.forEach((col, colIdx) => {
        const val = hasDates ? reg.dailyAmounts[col.isoDate] || 0 : 0;
        sheet.setNumber(rowIdx, dateStartCol + colIdx, val, {
          fontId: FONT.WHITE_BOLD,
          fillId: FILL.NAVY,
          borderId: dateColBorder(colIdx, true),
          hAlign: 'right',
        });
      });

      sheet.setNumber(rowIdx, totalCol, reg.bankCollection, {
        fontId: FONT.WHITE_BOLD,
        fillId: FILL.NAVY,
        borderId: BORDER.NAVY_THIN,
        hAlign: 'right',
      });
      rowIdx += 1;
    }
  }

  return sheet.spec;
}

export async function buildDayWiseCollectionExcelBlob(
  data: DepotDetailReportData
): Promise<Blob> {
  const styles = new WorkbookStyleRegistry();
  const sheet = buildDayWiseCollectionSheetSpec(data, styles);
  return createWorkbookBlob([sheet], styles);
}

/* ============================================================================
 * 3. Date-wise Bank Collection (.xlsx sheet)
 * ============================================================================ */

function buildDateWiseBankLogSheetSpec(
  data: DepotDetailReportData,
  styles: WorkbookStyleRegistry
): SheetSpec {
  const colWidths = [14, 34, 20, 15, 12, 24, 24];
  const sheet = new SheetBuilder('3. Date-wise Bank Collection', colWidths, styles, {
    freezeRows: 2,
    landscape: true,
  });

  // Row 1: Top Navy Banner (A1:G1)
  sheet.setRowHeight(1, 28);
  sheet.mergeWithStyle(
    1,
    0,
    1,
    6,
    {
      fontId: FONT.WHITE_BOLD_13,
      fillId: FILL.NAVY,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    },
    {
      stringVal: `Date-wise Bank Collection — ${data.periodTitle} ${data.depotDisplayName}`,
    }
  );

  // Row 2: Column Headers
  sheet.setRowHeight(2, 23);
  const headers = [
    'Date',
    'Name Of Bank & Branch Name',
    'Region Name',
    'Amount',
    'Code',
    'Profile',
    'Remarks',
  ];
  headers.forEach((h, idx) => {
    sheet.setString(2, idx, h, {
      fontId: FONT.WHITE_BOLD,
      fillId: FILL.NAVY,
      borderId: BORDER.MAT_THIN,
      numFmtId: 0,
      hAlign: 'center',
    });
  });

  let rowIdx = 3;
  if (data.dateLogRows.length === 0) {
    sheet.setRowHeight(rowIdx, 24);
    sheet.mergeWithStyle(
      rowIdx,
      0,
      rowIdx,
      6,
      {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: BORDER.DATA_LIGHT,
        numFmtId: 0,
        hAlign: 'center',
      },
      { stringVal: 'No bank collections recorded in this period.' }
    );
    rowIdx += 1;
  } else {
    data.dateLogRows.forEach((entry, idx) => {
      const isNewDateGroup = entry.showDateLabel && idx > 0;
      const rowBorderId = isNewDateGroup ? BORDER.LOG_DATE_START : BORDER.MAT_THIN;
      const dateBorderId = isNewDateGroup
        ? BORDER.LOG_DATE_START
        : idx > 0
          ? BORDER.LOG_DATE_CONT
          : BORDER.MAT_THIN;
      const amountFillId = DATE_BAND_FILLS[entry.bandIndex % DATE_BAND_FILLS.length];
      const profileText =
        entry.approvalStatus === 'PENDING'
          ? `${entry.profile} (Pending)`
          : entry.profile;

      sheet.setRowHeight(rowIdx, 19);
      sheet.setString(rowIdx, 0, entry.showDateLabel ? entry.displayDate : '', {
        fontId: FONT.BOLD,
        fillId: FILL.WHITE,
        borderId: dateBorderId,
        numFmtId: 0,
        hAlign: 'center',
      });
      sheet.setString(rowIdx, 1, entry.bankAndBranch, {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: rowBorderId,
        numFmtId: 0,
        hAlign: 'left',
      });
      sheet.setString(rowIdx, 2, entry.regionName, {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: rowBorderId,
        numFmtId: 0,
        hAlign: 'left',
      });
      sheet.setNumber(rowIdx, 3, entry.amount, {
        fontId: FONT.BOLD,
        fillId: amountFillId,
        borderId: rowBorderId,
        hAlign: 'right',
      });
      sheet.setString(rowIdx, 4, entry.code || '', {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: rowBorderId,
        numFmtId: 0,
        hAlign: 'center',
      });
      sheet.setString(rowIdx, 5, profileText, {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: rowBorderId,
        numFmtId: 0,
        hAlign: 'center',
      });
      sheet.setString(rowIdx, 6, entry.remarks, {
        fontId: FONT.REGULAR,
        fillId: FILL.WHITE,
        borderId: rowBorderId,
        numFmtId: 0,
        hAlign: 'left',
      });
      rowIdx += 1;
    });
  }

  // Footer: Grand Total Bank Deposit
  const dateLogTotal = data.dateLogRows.reduce((a, r) => a + r.amount, 0);
  sheet.setRowHeight(rowIdx, 22);
  sheet.mergeWithStyle(
    rowIdx,
    0,
    rowIdx,
    2,
    {
      fontId: FONT.BOLD,
      fillId: FILL.WHITE,
      borderId: BORDER.FOOTER_MED,
      numFmtId: 0,
      hAlign: 'center',
    },
    { stringVal: 'Grand Total Bank Deposit' }
  );
  sheet.setNumber(rowIdx, 3, dateLogTotal, {
    fontId: FONT.BOLD,
    fillId: FILL.WHITE,
    borderId: BORDER.FOOTER_MED,
    hAlign: 'right',
  });
  sheet.mergeWithStyle(rowIdx, 4, rowIdx, 6, {
    fontId: FONT.BOLD,
    fillId: FILL.WHITE,
    borderId: BORDER.FOOTER_MED,
    numFmtId: 0,
    hAlign: 'left',
  });

  return sheet.spec;
}

export async function buildDateWiseBankLogExcelBlob(
  data: DepotDetailReportData
): Promise<Blob> {
  const styles = new WorkbookStyleRegistry();
  const sheet = buildDateWiseBankLogSheetSpec(data, styles);
  return createWorkbookBlob([sheet], styles);
}

/**
 * Builds ONE single Excel (.xlsx) workbook containing all 3 formatted sheets:
 *   1. Employee Dues & Collection
 *   2. Day Wise Bank Collection
 *   3. Date-wise Bank Collection
 */
export async function buildCombinedDepotDetailExcelBlob(
  data: DepotDetailReportData
): Promise<Blob> {
  const styles = new WorkbookStyleRegistry();
  const sheets: SheetSpec[] = [
    buildEmployeeDuesSheetSpec(data, styles),
    buildDayWiseCollectionSheetSpec(data, styles),
    buildDateWiseBankLogSheetSpec(data, styles),
  ];
  return createWorkbookBlob(sheets, styles);
}

/**
 * Generates and downloads a single Excel (.xlsx) file containing all 3 sheets
 * for the selected depot (or consolidated All Regions view).
 */
export async function downloadDepotDetailExcelWorkbook(
  data: DepotDetailReportData
): Promise<void> {
  const depotName = cleanFileSegment(data.depotDisplayName);
  const periodName = cleanFileSegment(data.shortPeriodTitle || data.periodTitle);
  const blob = await buildCombinedDepotDetailExcelBlob(data);
  triggerBlobDownload(blob, `${depotName} - Depot Report (${periodName}).xlsx`);
}

/**
 * Legacy helper: downloads 3 separate Excel files if ever needed.
 */
export async function downloadAllDepotDetailExcels(
  data: DepotDetailReportData
): Promise<void> {
  const depotName = cleanFileSegment(data.depotDisplayName);
  const periodName = cleanFileSegment(data.shortPeriodTitle || data.periodTitle);

  const [blob1, blob2, blob3] = await Promise.all([
    buildEmployeeDuesExcelBlob(data),
    buildDayWiseCollectionExcelBlob(data),
    buildDateWiseBankLogExcelBlob(data),
  ]);

  const files: Array<{ blob: Blob; filename: string }> = [
    {
      blob: blob1,
      filename: `${depotName} - 1. Employee-wise Dues & Collection (${periodName}).xlsx`,
    },
    {
      blob: blob2,
      filename: `${depotName} - 2. Day Wise Bank Collection (${periodName}).xlsx`,
    },
    {
      blob: blob3,
      filename: `${depotName} - 3. Date-wise Bank Collection (${periodName}).xlsx`,
    },
  ];

  for (let i = 0; i < files.length; i += 1) {
    if (i > 0) {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 350);
      });
    }
    triggerBlobDownload(files[i].blob, files[i].filename);
  }
}

/* ============================================================================
 * Legacy CSV & PNG Exporters
 * ============================================================================ */

export function exportEmployeeDuesCollectionCsv(data: DepotDetailReportData): string {
  const header = [
    'Code',
    'Employee Name',
    'Designation',
    'Area',
    'Opening Balance',
    'Sales',
    'Total',
    'Return',
    'Salary',
    'Settlement',
    'Others',
    'Bank Collection',
    'Dues Balance',
  ];
  const lines = [header.map(csvCell).join(',')];

  for (const r of data.rows) {
    lines.push(
      [
        r.code,
        r.name,
        r.designation,
        r.area,
        r.openingBalance,
        r.sales,
        r.total,
        r.returnAmt,
        r.salaryAmt,
        r.settlementAmt,
        r.othersAmt,
        r.bankCollection,
        r.duesBalance,
      ]
        .map(csvCell)
        .join(',')
    );
  }

  lines.push(
    [
      '',
      'Grand Total',
      '',
      '',
      data.totalOpeningBalance,
      data.totalSales,
      data.totalCombined,
      data.totalReturn,
      data.totalSalary,
      data.totalSettlement,
      data.totalOthers,
      data.grandTotalCollection,
      data.totalDuesBalance,
    ]
      .map(csvCell)
      .join(',')
  );

  return `\uFEFF${lines.join('\n')}`;
}

export function exportDayWiseCollectionMatrixCsv(data: DepotDetailReportData): string {
  const dateLabels = data.dateColumns.map((c) => c.label);
  const topRow = [
    'All Region Collection',
    '',
    '',
    '',
    ...data.dateColumns.map((c) => data.allDateTotals[c.isoDate] || 0),
    data.grandTotalCollection,
  ];
  const header = ['SL', 'Employee Name', 'Desig.', 'Area', ...dateLabels, 'Total'];

  const lines = [topRow.map(csvCell).join(','), header.map(csvCell).join(',')];

  for (const r of data.rows) {
    lines.push(
      [
        r.code,
        r.name,
        r.designation,
        r.area,
        ...data.dateColumns.map((c) => r.dailyAmounts[c.isoDate] || 0),
        r.bankCollection,
      ]
        .map(csvCell)
        .join(',')
    );
  }

  if (data.regionSummaryRows.length > 0) {
    lines.push('');
    lines.push(csvCell('All Region Collection'));
    for (const reg of data.regionSummaryRows) {
      lines.push(
        [
          reg.code,
          reg.name,
          reg.designation,
          reg.area || reg.regionName,
          ...data.dateColumns.map((c) => reg.dailyAmounts[c.isoDate] || 0),
          reg.bankCollection,
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }

  return `\uFEFF${lines.join('\n')}`;
}

export function exportDateWiseBankLogCsv(data: DepotDetailReportData): string {
  const header = [
    'Date',
    'Name Of Bank & Branch Name',
    'Region Name',
    'Amount',
    'Code',
    'Profile',
    'Remarks',
  ];
  const lines = [header.map(csvCell).join(',')];

  for (const row of data.dateLogRows) {
    lines.push(
      [
        row.displayDate,
        row.bankAndBranch,
        row.regionName,
        row.amount,
        row.code,
        row.profile,
        row.remarks,
      ]
        .map(csvCell)
        .join(',')
    );
  }

  const dateLogTotal = data.dateLogRows.reduce((a, r) => a + r.amount, 0);
  lines.push(
    ['Grand Total Bank Deposit', '', '', dateLogTotal, '', '', '']
      .map(csvCell)
      .join(',')
  );

  return `\uFEFF${lines.join('\n')}`;
}

export function downloadEmployeeDuesCollectionPng(data: DepotDetailReportData): void {
  const rows = data.rows.slice(0, 180);
  const colWidths = [52, 200, 74, 96, 86, 78, 84, 68, 72, 78, 68, 96, 92];
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);
  const rowH = 24;
  const headerH = 66;
  const footerH = 38;
  const height = headerH + Math.max(1, rows.length) * rowH + footerH;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = totalWidth * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, height);

  // Title Bar
  ctx.fillStyle = '#071A36';
  ctx.fillRect(0, 0, totalWidth, 36);
  const prefix = `Albion Rx Brand ${data.depotDisplayName} — `;
  const suffix = `Employee-wise Dues & Collection Report | ${data.periodTitle}`;
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  const pw = ctx.measureText(prefix).width;
  const sw = ctx.measureText(suffix).width;
  const startX = Math.max(12, (totalWidth - (pw + sw)) / 2);
  ctx.fillStyle = '#00B0F0';
  ctx.fillText(prefix, startX, 23);
  ctx.fillStyle = '#FF4D29';
  ctx.fillText(suffix, startX + pw, 23);

  // Header Row
  const headers = [
    'Code',
    'Employee Name',
    'Desig.',
    'Area',
    'Opening',
    'Sales',
    'Total',
    'Return',
    'Salary',
    'Settle.',
    'Others',
    'Bank Coll.',
    'Dues Bal.',
  ];
  ctx.fillStyle = '#071A36';
  ctx.fillRect(0, 36, totalWidth, 30);
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#FFFFFF';

  let x = 0;
  headers.forEach((h, i) => {
    const w = colWidths[i];
    ctx.strokeStyle = '#94A3B8';
    ctx.strokeRect(x, 36, w, 30);
    if (i >= 4) {
      ctx.textAlign = 'right';
      ctx.fillText(h, x + w - 6, 55);
    } else if (i === 1) {
      ctx.textAlign = 'left';
      ctx.fillText(h, x + 6, 55);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(h, x + w / 2, 55);
    }
    x += w;
  });

  // Rows
  rows.forEach((r, idx) => {
    const y = headerH + idx * rowH;
    const isReg = r.rowKind === 'region_subtotal';
    const isArea = r.rowKind === 'area_subtotal';
    ctx.fillStyle = isReg ? '#33C5E8' : isArea ? '#92D050' : '#FFFFFF';
    ctx.fillRect(0, y, totalWidth, rowH);

    const vals = [
      r.code || '-',
      r.name,
      r.designation,
      r.area || '-',
      fmtNum(r.openingBalance),
      isReg || isArea ? fmtNum(r.sales) : r.sales ? fmtNum(r.sales) : '',
      fmtNum(r.total),
      isReg || isArea ? fmtNum(r.returnAmt) : r.returnAmt ? fmtNum(r.returnAmt) : '',
      isReg || isArea ? fmtNum(r.salaryAmt) : r.salaryAmt ? fmtNum(r.salaryAmt) : '',
      isReg || isArea ? fmtNum(r.settlementAmt) : r.settlementAmt ? fmtNum(r.settlementAmt) : '',
      isReg || isArea ? fmtNum(r.othersAmt) : r.othersAmt ? fmtNum(r.othersAmt) : '',
      fmtNum(r.bankCollection),
      fmtNum(r.duesBalance),
    ];

    let cx = 0;
    vals.forEach((v, i) => {
      const w = colWidths[i];
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(cx, y, w, rowH);
      ctx.fillStyle =
        i === 12
          ? r.duesBalance < 0
            ? '#047857'
            : isReg || isArea
              ? '#B91C1C'
              : '#DC2626'
          : '#0F172A';
      ctx.font =
        isReg || isArea || i === 12
          ? '700 11px system-ui, -apple-system, sans-serif'
          : i === 11
            ? 'italic 11px system-ui, -apple-system, sans-serif'
            : '400 11px system-ui, -apple-system, sans-serif';
      if (i >= 4) {
        ctx.textAlign = 'right';
        ctx.fillText(v, cx + w - 6, y + 16);
      } else if (i === 1) {
        ctx.textAlign = 'left';
        ctx.fillText(v.slice(0, 28), cx + 6, y + 16);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(v.slice(0, 14), cx + w / 2, y + 16);
      }
      cx += w;
    });
  });

  // Footer
  const fy = headerH + Math.max(1, rows.length) * rowH;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, fy, totalWidth, footerH);
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#DC2626';
  ctx.textAlign = 'right';
  ctx.fillText(
    `Total Bank Collection = ${fmtNum(data.grandTotalCollection)}    |    Net Dues Balance = ${fmtNum(data.totalDuesBalance)}`,
    totalWidth - 14,
    fy + 24
  );

  triggerPngDownload(
    canvas,
    `${slug(data.depotDisplayName)}-employee-dues-${slug(data.periodTitle)}.png`
  );
}

export function downloadDayWiseCollectionMatrixPng(data: DepotDetailReportData): void {
  const rows = data.rows.slice(0, 160);
  const dateCols = data.dateColumns.length > 0 ? data.dateColumns : [{ isoDate: '', label: 'Total' }];
  const baseWidths = [48, 195, 64, 92];
  const dateColW = 66;
  const totalColW = 84;
  const totalWidth =
    baseWidths.reduce((a, b) => a + b, 0) + dateCols.length * dateColW + totalColW;
  const rowH = 22;
  const headerH = 104;
  const footerBlocksH =
    data.regionSummaryRows.length > 0 ? 34 + data.regionSummaryRows.length * rowH + 14 : 14;
  const height = headerH + Math.max(1, rows.length) * rowH + footerBlocksH;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = totalWidth * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, height);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${data.depotDisplayName} Day Wise Bank Collection ${data.shortPeriodTitle}`,
    totalWidth / 2,
    25
  );

  // Top summary strip
  const leftW = baseWidths.reduce((a, b) => a + b, 0);
  ctx.strokeStyle = '#64748B';
  ctx.strokeRect(0, 36, leftW, 24);
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText('All Region Collection', leftW / 2, 52);

  dateCols.forEach((c, idx) => {
    const cx = leftW + idx * dateColW;
    ctx.strokeRect(cx, 36, dateColW, 24);
    ctx.textAlign = 'right';
    ctx.fillText(fmtNum(data.allDateTotals[c.isoDate] || 0), cx + dateColW - 5, 52);
  });

  ctx.fillStyle = '#000000';
  ctx.fillRect(totalWidth - totalColW, 36, totalColW, 24);
  ctx.fillStyle = '#FF3B30';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(fmtNum(data.grandTotalCollection), totalWidth - 6, 52);

  // Column Header
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 60, totalWidth, 44);
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  let hx = 0;
  ['SL', 'Employe Name', 'Desig.', 'Area'].forEach((label, i) => {
    const w = baseWidths[i];
    ctx.strokeStyle = '#64748B';
    ctx.strokeRect(hx, 60, w, 44);
    ctx.textAlign = 'center';
    ctx.fillText(label, hx + w / 2, 86);
    hx += w;
  });

  ctx.strokeRect(leftW, 60, dateCols.length * dateColW, 20);
  ctx.textAlign = 'center';
  ctx.fillText('Date Wise Bank Statement', leftW + (dateCols.length * dateColW) / 2, 74);

  dateCols.forEach((c, i) => {
    const cx = leftW + i * dateColW;
    ctx.strokeRect(cx, 80, dateColW, 24);
    ctx.fillText(c.label, cx + dateColW / 2, 96);
  });
  ctx.strokeRect(totalWidth - totalColW, 60, totalColW, 44);
  ctx.fillText('Total', totalWidth - totalColW / 2, 86);

  // Data rows
  rows.forEach((r, idx) => {
    const y = headerH + idx * rowH;
    const isReg = r.rowKind === 'region_subtotal';
    const isArea = r.rowKind === 'area_subtotal';
    ctx.fillStyle = isReg ? '#33C5E8' : isArea ? '#92D050' : '#FFFFFF';
    ctx.fillRect(0, y, totalWidth, rowH);

    const drawCellText = (
      cx: number,
      w: number,
      text: string,
      align: 'left' | 'center' | 'right',
      borderColor = '#94A3B8'
    ) => {
      ctx.strokeStyle = borderColor;
      ctx.strokeRect(cx, y, w, rowH);
      ctx.fillStyle = '#0F172A';
      ctx.font = isReg || isArea ? '700 10px system-ui, sans-serif' : '400 10px system-ui, sans-serif';
      ctx.textAlign = align;
      const tx = align === 'right' ? cx + w - 5 : align === 'left' ? cx + 5 : cx + w / 2;
      ctx.fillText(text, tx, y + 15);
    };

    let rx = 0;
    drawCellText(rx, baseWidths[0], r.code || '-', 'center');
    rx += baseWidths[0];
    drawCellText(rx, baseWidths[1], r.name.slice(0, 26), 'left');
    rx += baseWidths[1];
    drawCellText(rx, baseWidths[2], r.designation, 'center');
    rx += baseWidths[2];
    drawCellText(rx, baseWidths[3], (r.area || '-').slice(0, 14), 'center');
    rx += baseWidths[3];

    dateCols.forEach((c) => {
      const val = r.dailyAmounts[c.isoDate] || 0;
      const text = isReg || isArea ? fmtNum(val) : val ? fmtNum(val) : '';
      drawCellText(rx, dateColW, text, 'right', '#64748B');
      rx += dateColW;
    });

    // Crisp outer vertical borders around the Date Wise Bank Statement section
    ctx.save();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftW, y);
    ctx.lineTo(leftW, y + rowH);
    ctx.moveTo(leftW + dateCols.length * dateColW, y);
    ctx.lineTo(leftW + dateCols.length * dateColW, y + rowH);
    ctx.stroke();
    ctx.restore();

    drawCellText(rx, totalColW, fmtNum(r.bankCollection), 'right');
  });

  // Bottom All Region Collection
  if (data.regionSummaryRows.length > 0) {
    const by = headerH + rows.length * rowH + 10;
    ctx.fillStyle = '#FFFF00';
    ctx.fillRect(0, by, leftW, 24);
    ctx.strokeStyle = '#64748B';
    ctx.strokeRect(0, by, leftW, 24);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('All Region Collection', leftW / 2, by + 16);

    data.regionSummaryRows.forEach((reg, idx) => {
      const ry = by + 24 + idx * rowH;
      ctx.fillStyle = '#071A36';
      ctx.fillRect(0, ry, totalWidth, rowH);
      let cx = 0;
      const writeNavy = (w: number, text: string, align: 'left' | 'center' | 'right') => {
        ctx.strokeStyle = '#475569';
        ctx.strokeRect(cx, ry, w, rowH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = align;
        const tx = align === 'right' ? cx + w - 5 : align === 'left' ? cx + 5 : cx + w / 2;
        ctx.fillText(text, tx, ry + 15);
        cx += w;
      };
      writeNavy(baseWidths[0], reg.code || '-', 'center');
      writeNavy(baseWidths[1], reg.name.slice(0, 26), 'left');
      writeNavy(baseWidths[2], reg.designation, 'center');
      writeNavy(baseWidths[3], (reg.area || reg.regionName).slice(0, 14), 'center');
      dateCols.forEach((c) => {
        writeNavy(dateColW, fmtNum(reg.dailyAmounts[c.isoDate] || 0), 'right');
      });
      writeNavy(totalColW, fmtNum(reg.bankCollection), 'right');
    });
  }

  triggerPngDownload(
    canvas,
    `${slug(data.depotDisplayName)}-day-wise-collection-${slug(data.periodTitle)}.png`
  );
}

export function downloadDateWiseBankLogPng(data: DepotDetailReportData): void {
  const rows = data.dateLogRows.slice(0, 180);
  const widths = [92, 260, 120, 96, 76, 150, 120];
  const totalWidth = widths.reduce((a, b) => a + b, 0);
  const rowH = 24;
  const headerH = 68;
  const footerH = 34;
  const height = headerH + Math.max(1, rows.length) * rowH + footerH;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = totalWidth * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, height);

  ctx.fillStyle = '#071A36';
  ctx.fillRect(0, 0, totalWidth, 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 17px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Date-wise Bank Collection — ${data.periodTitle} ${data.depotDisplayName}`,
    totalWidth / 2,
    25
  );

  const headers = [
    'Date',
    'Name Of Bank & Branch Name',
    'Region Name',
    'Amount',
    'Code',
    'Profile',
    'Remarks',
  ];
  ctx.fillStyle = '#071A36';
  ctx.fillRect(0, 38, totalWidth, 30);
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  let hx = 0;
  headers.forEach((h, i) => {
    ctx.strokeStyle = '#64748B';
    ctx.strokeRect(hx, 38, widths[i], 30);
    ctx.textAlign = 'center';
    ctx.fillText(h, hx + widths[i] / 2, 57);
    hx += widths[i];
  });

  const bandHex = ['#F9CB9C', '#9FC5E8', '#B4A7D6', '#C6E0B4', '#FFE599'];

  rows.forEach((r, idx) => {
    const y = headerH + idx * rowH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, y, totalWidth, rowH);
    const cells = [
      r.showDateLabel ? r.displayDate : '',
      r.bankAndBranch,
      r.regionName,
      fmtNum(r.amount),
      r.code || '',
      r.profile,
      r.remarks,
    ];
    let cx = 0;
    cells.forEach((txt, i) => {
      const w = widths[i];
      if (i === 3) {
        ctx.fillStyle = bandHex[r.bandIndex % bandHex.length];
        ctx.fillRect(cx, y, w, rowH);
      }
      ctx.strokeStyle = '#64748B';
      ctx.strokeRect(cx, y, w, rowH);
      ctx.fillStyle = '#0F172A';
      ctx.font = i === 3 ? '600 11px system-ui, sans-serif' : '400 11px system-ui, sans-serif';
      ctx.textAlign = i === 3 ? 'right' : i === 1 || i === 2 || i === 6 ? 'left' : 'center';
      const tx =
        ctx.textAlign === 'right'
          ? cx + w - 8
          : ctx.textAlign === 'left'
            ? cx + 8
            : cx + w / 2;
      ctx.fillText(txt.slice(0, 38), tx, y + 16);
      cx += w;
    });

    if (r.showDateLabel && idx > 0) {
      ctx.save();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(totalWidth, y);
      ctx.stroke();
      ctx.restore();
    }
  });

  const fy = headerH + Math.max(1, rows.length) * rowH;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, fy, totalWidth, footerH);
  ctx.strokeStyle = '#475569';
  ctx.strokeRect(0, fy, widths[0] + widths[1] + widths[2], footerH);
  ctx.strokeRect(widths[0] + widths[1] + widths[2], fy, widths[3], footerH);
  ctx.strokeRect(
    widths[0] + widths[1] + widths[2] + widths[3],
    fy,
    widths[4] + widths[5] + widths[6],
    footerH
  );
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  const dateLogTotal = data.dateLogRows.reduce((a, r) => a + r.amount, 0);
  ctx.fillText('Grand Total Bank Deposit', (widths[0] + widths[1] + widths[2]) / 2, fy + 21);
  ctx.textAlign = 'right';
  ctx.fillText(
    fmtNum(dateLogTotal),
    widths[0] + widths[1] + widths[2] + widths[3] - 8,
    fy + 21
  );

  triggerPngDownload(
    canvas,
    `${slug(data.depotDisplayName)}-date-wise-bank-log-${slug(data.periodTitle)}.png`
  );
}
