import {
  DepotNetSummary,
  GroupedReportRow,
  MemberSalesDuesSummary,
  MonthlySalesRecord,
} from '../types/depot';
import {
  calculateMemberTotals,
  calculateSalesSheetMpoTotals,
  formatDisplayMonth,
  formatTaka,
  getRoleRowStyle,
  sortTeamByHierarchy,
} from './depotCalculators';

function slugifyFilename(raw: string): string {
  return (
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'report'
  );
}

function triggerCanvasPngDownload(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

function drawRoleLegend(ctx: CanvasRenderingContext2D, startX: number, y: number): void {
  const legendItems = [
    { label: 'AM', fill: '#4A2F08', accent: '#FBBF24', text: '#FDE68A' },
    { label: 'ASM', fill: '#331B5E', accent: '#A78BFA', text: '#E9D5FF' },
    { label: 'RSC', fill: '#0B4354', accent: '#22D3EE', text: '#A5F3FC' },
    { label: 'RSM / Zonal', fill: '#54162C', accent: '#FB7185', text: '#FECDD3' },
  ];

  let x = startX;
  ctx.font = '600 10px system-ui, -apple-system, sans-serif';
  legendItems.forEach((item) => {
    const labelW = ctx.measureText(item.label).width;
    const chipW = labelW + 24;
    ctx.fillStyle = item.fill;
    ctx.fillRect(x, y - 13, chipW, 18);
    ctx.strokeStyle = item.accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y - 13, chipW, 18);
    ctx.fillStyle = item.accent;
    ctx.fillRect(x + 6, y - 7, 6, 6);
    ctx.fillStyle = item.text;
    ctx.fillText(item.label, x + 16, y - 1);
    x += chipW + 8;
  });
}

function drawHeaderAndCards(
  ctx: CanvasRenderingContext2D,
  width: number,
  subtitle: string,
  cards: Array<{ label: string; value: string; color: string }>,
  extraLine?: string
): void {
  ctx.fillStyle = '#0E1B2E';
  ctx.fillRect(28, 24, width - 56, extraLine ? 168 : 150);
  ctx.strokeStyle = '#1E3352';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 24, width - 56, extraLine ? 168 : 150);

  ctx.fillStyle = '#00D4FF';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('RANGPUR DEPOT', 48, 60);

  ctx.fillStyle = '#E0ECFA';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, 48, 84);

  if (extraLine) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(extraLine.slice(0, 120), 48, 104);
  }

  const cardY = extraLine ? 118 : 102;
  const cardWidth = (width - 96 - (cards.length - 1) * 12) / cards.length;
  cards.forEach((c, idx) => {
    const x = 48 + idx * (cardWidth + 12);
    ctx.fillStyle = '#091322';
    ctx.fillRect(x, cardY, cardWidth, 56);
    ctx.strokeStyle = '#1E3352';
    ctx.strokeRect(x, cardY, cardWidth, 56);

    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, x + 12, cardY + 19);

    ctx.fillStyle = c.color;
    ctx.font = '700 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(c.value, x + 12, cardY + 43);
  });
}

function drawMemberRowsTable(
  ctx: CanvasRenderingContext2D,
  width: number,
  tableTop: number,
  rows: MemberSalesDuesSummary[],
  footerLabel: string,
  footerPercent: number,
  footerSales: number,
  footerApproved: number,
  footerDuesOrAdvLabel: string,
  footerDuesColor: string
): void {
  const rowHeight = 36;
  const colDividers = [268, 358, 478, 590, 760, 930];

  const drawVerticalDividers = (yPos: number, h: number, strokeHex: string, skipInnerRoleCols = false) => {
    ctx.strokeStyle = strokeHex;
    colDividers.forEach((xPos, i) => {
      if (skipInnerRoleCols && (i === 1 || i === 2)) return;
      ctx.beginPath();
      ctx.moveTo(xPos, yPos);
      ctx.lineTo(xPos, yPos + h);
      ctx.stroke();
    });
  };

  ctx.fillStyle = '#0C192C';
  ctx.fillRect(28, tableTop, width - 56, 36);
  ctx.strokeStyle = '#1E3352';
  ctx.strokeRect(28, tableTop, width - 56, 36);
  drawVerticalDividers(tableTop, 36, '#1E3352');

  ctx.fillStyle = '#F8FBFF';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('Member', 40, tableTop + 22);
  ctx.fillText('Role', 278, tableTop + 22);
  ctx.fillText('Area', 368, tableTop + 22);
  ctx.fillText('Depot', 488, tableTop + 22);
  ctx.textAlign = 'right';
  ctx.fillText('TP+VAT Sales', 750, tableTop + 22);
  ctx.fillText('Approved Deposit', 920, tableTop + 22);
  ctx.fillText('Dues / Adv', width - 40, tableTop + 22);
  ctx.textAlign = 'left';

  if (rows.length === 0) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('No member records in this period.', 44, tableTop + 62);
    return;
  }

  rows.forEach((m, idx) => {
    const y = tableTop + 36 + idx * rowHeight;
    const roleStyle = getRoleRowStyle(m.designation);
    const isLeaderTier =
      roleStyle.tier === 'AM' ||
      roleStyle.tier === 'ASM' ||
      roleStyle.tier === 'RSC' ||
      roleStyle.tier === 'RSM';

    ctx.fillStyle = isLeaderTier
      ? roleStyle.canvasFillHex
      : idx % 2 === 0
        ? '#091322'
        : '#0D1A2E';
    ctx.fillRect(28, y, width - 56, rowHeight);

    if (isLeaderTier && roleStyle.canvasAccentHex) {
      ctx.fillStyle = roleStyle.canvasAccentHex;
      ctx.fillRect(28, y, 6, rowHeight);
    }

    ctx.strokeStyle = '#1B304D';
    ctx.beginPath();
    ctx.moveTo(28, y + rowHeight);
    ctx.lineTo(width - 28, y + rowHeight);
    ctx.stroke();
    drawVerticalDividers(y, rowHeight, '#1B304D');

    ctx.fillStyle = '#F8FBFF';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    const memberLabel = `${idx + 1}. ${m.name}${m.code ? ` (${m.code})` : ''}`.slice(0, 29);
    ctx.fillText(memberLabel, 40, y + 22);

    ctx.fillStyle = isLeaderTier ? roleStyle.canvasTextHex : '#D4E2F4';
    ctx.font = isLeaderTier
      ? '700 11px system-ui, -apple-system, sans-serif'
      : '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillText((m.designation || 'MPO').slice(0, 10), 278, y + 22);

    ctx.fillStyle = '#D4E2F4';
    ctx.font = '400 11px system-ui, -apple-system, sans-serif';
    ctx.fillText((m.area || '-').slice(0, 15), 368, y + 22);

    ctx.fillStyle = '#9CB3D1';
    ctx.fillText((m.depot || '-').slice(0, 14), 488, y + 22);

    ctx.textAlign = 'right';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#F8FBFF';
    ctx.fillText(formatTaka(m.totalSales), 750, y + 22);

    ctx.fillStyle = '#34F59B';
    ctx.fillText(formatTaka(m.approvedJoma), 920, y + 22);

    ctx.fillStyle = m.advance > 0 ? '#34F59B' : m.dues > 0 ? '#FB7185' : '#9CB3D1';
    ctx.fillText(
      m.advance > 0 ? `Adv ${formatTaka(m.advance)}` : formatTaka(m.dues),
      width - 40,
      y + 22
    );
    ctx.textAlign = 'left';
  });

  const totalY = tableTop + 36 + rows.length * rowHeight;
  ctx.fillStyle = '#0C192C';
  ctx.fillRect(28, totalY, width - 56, 36);
  ctx.strokeStyle = '#243B5E';
  ctx.strokeRect(28, totalY, width - 56, 36);
  drawVerticalDividers(totalY, 36, '#243B5E', true);

  ctx.fillStyle = '#F8FBFF';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(footerLabel, 40, totalY + 22);
  ctx.fillStyle = '#00D4FF';
  ctx.fillText(`${footerPercent}% Collected`, 278, totalY + 22);

  ctx.textAlign = 'right';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillStyle = '#00D4FF';
  ctx.fillText(formatTaka(footerSales), 750, totalY + 22);
  ctx.fillStyle = '#34F59B';
  ctx.fillText(formatTaka(footerApproved), 920, totalY + 22);
  ctx.fillStyle = footerDuesColor;
  ctx.fillText(footerDuesOrAdvLabel, width - 40, totalY + 22);
  ctx.textAlign = 'left';
}

export function downloadDepotReportPng(
  selectedMonth: string,
  netSummary: DepotNetSummary,
  items: MemberSalesDuesSummary[]
): void {
  const sortedItems = sortTeamByHierarchy(items, (s) => s);
  const rows = sortedItems.slice(0, 150);
  const mpoTotals = calculateMemberTotals(sortedItems, true);
  const width = 1120;
  const rowHeight = 36;
  const headerHeight = 230;
  const footerHeight = rows.length > 0 ? 104 : 64;
  const height = headerHeight + Math.max(1, rows.length) * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  drawHeaderAndCards(
    ctx,
    width,
    `Sales, Deposit & Dues Report · ${formatDisplayMonth(selectedMonth)}`,
    [
      { label: 'Total MPO Sales', value: formatTaka(netSummary.totalSales), color: '#00D4FF' },
      { label: 'Approved Deposit', value: formatTaka(netSummary.totalDeposits), color: '#34F59B' },
      { label: 'Pending Deposit', value: formatTaka(netSummary.pendingDeposits), color: '#FBBF24' },
      { label: 'Total MPO Dues', value: formatTaka(netSummary.totalDues), color: '#FB7185' },
    ]
  );

  drawMemberRowsTable(
    ctx,
    width,
    192,
    rows,
    `Total MPO (${mpoTotals.memberCount})`,
    mpoTotals.collectionPercent,
    mpoTotals.totalTpPlusVat,
    mpoTotals.approvedJoma,
    formatTaka(mpoTotals.dues),
    '#FB7185'
  );

  drawRoleLegend(ctx, 44, height - 34);
  ctx.fillStyle = '#738BA8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Generated on ${new Date().toLocaleDateString('en-GB')} · RANGPUR DEPOT Web & Mobile Portal`,
    44,
    height - 12
  );

  triggerCanvasPngDownload(canvas, `rangpur-depot-report-${selectedMonth || 'all'}.png`);
}

export function downloadGroupedSummaryPng(options: {
  selectedMonth: string;
  reportTitle: string;
  rows: GroupedReportRow[];
  allScopedItems: MemberSalesDuesSummary[];
  mpoOnlyFooter?: boolean;
}): void {
  const {
    selectedMonth,
    reportTitle,
    rows,
    allScopedItems,
    mpoOnlyFooter = true,
  } = options;
  const visibleRows = rows.slice(0, 120);
  const totals = mpoOnlyFooter
    ? calculateMemberTotals(allScopedItems, true)
    : calculateMemberTotals(rows.flatMap((r) => r.members), false);

  const width = 1120;
  const rowHeight = 38;
  const tableTop = 192;
  const footerHeight = visibleRows.length > 0 ? 84 : 60;
  const height = tableTop + 36 + Math.max(1, visibleRows.length) * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  drawHeaderAndCards(
    ctx,
    width,
    `${reportTitle} · ${formatDisplayMonth(selectedMonth)}`,
    [
      { label: 'Total MPO Sales', value: formatTaka(totals.totalTpPlusVat), color: '#00D4FF' },
      { label: 'Approved Deposit', value: formatTaka(totals.approvedJoma), color: '#34F59B' },
      { label: 'Collection %', value: `${totals.collectionPercent}%`, color: '#FBBF24' },
      { label: 'Total MPO Dues', value: formatTaka(totals.dues), color: '#FB7185' },
    ]
  );

  ctx.fillStyle = '#0C192C';
  ctx.fillRect(28, tableTop, width - 56, 36);
  ctx.strokeStyle = '#1E3352';
  ctx.strokeRect(28, tableTop, width - 56, 36);

  ctx.fillStyle = '#F8FBFF';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('Group / Area', 44, tableTop + 22);
  ctx.fillText('Leader · Team', 260, tableTop + 22);
  ctx.textAlign = 'right';
  ctx.fillText('%', 640, tableTop + 22);
  ctx.fillText('MPO Sales', 790, tableTop + 22);
  ctx.fillText('Approved Deposit', 950, tableTop + 22);
  ctx.fillText('Dues / Adv', width - 44, tableTop + 22);
  ctx.textAlign = 'left';

  if (visibleRows.length === 0) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('No grouped records found in this period.', 44, tableTop + 62);
  } else {
    visibleRows.forEach((grp, idx) => {
      const y = tableTop + 36 + idx * rowHeight;
      ctx.fillStyle = idx % 2 === 0 ? '#091322' : '#0D1A2E';
      ctx.fillRect(28, y, width - 56, rowHeight);

      ctx.strokeStyle = '#1B304D';
      ctx.beginPath();
      ctx.moveTo(28, y + rowHeight);
      ctx.lineTo(width - 28, y + rowHeight);
      ctx.stroke();

      ctx.fillStyle = '#F8FBFF';
      ctx.font = '700 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${idx + 1}. ${grp.title}`.slice(0, 26), 44, y + 23);

      ctx.fillStyle = '#9CB3D1';
      ctx.font = '500 11px system-ui, -apple-system, sans-serif';
      const teamText = `${grp.leaderLabel} · ${grp.memberCount} ${
        grp.memberCount === 1 ? 'member' : 'members'
      }`.slice(0, 48);
      ctx.fillText(teamText, 260, y + 23);

      ctx.textAlign = 'right';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#00D4FF';
      ctx.fillText(`${grp.collectionPercent}%`, 640, y + 23);

      ctx.fillStyle = '#F8FBFF';
      ctx.fillText(formatTaka(grp.totalTpPlusVat), 790, y + 23);

      ctx.fillStyle = '#34F59B';
      ctx.fillText(formatTaka(grp.approvedJoma), 950, y + 23);

      ctx.fillStyle = grp.advance > 0 ? '#34F59B' : grp.dues > 0 ? '#FB7185' : '#9CB3D1';
      ctx.fillText(
        grp.advance > 0 ? `Adv ${formatTaka(grp.advance)}` : formatTaka(grp.dues),
        width - 44,
        y + 23
      );
      ctx.textAlign = 'left';
    });

    const totalY = tableTop + 36 + visibleRows.length * rowHeight;
    ctx.fillStyle = '#0C192C';
    ctx.fillRect(28, totalY, width - 56, 36);
    ctx.strokeStyle = '#243B5E';
    ctx.strokeRect(28, totalY, width - 56, 36);

    ctx.fillStyle = '#F8FBFF';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      mpoOnlyFooter ? `Total MPO (${totals.memberCount})` : `Total (${totals.rowCount})`,
      44,
      totalY + 22
    );
    ctx.fillStyle = '#9CB3D1';
    ctx.fillText(
      mpoOnlyFooter ? 'MPO Sales Total Only' : 'Direct Totals',
      260,
      totalY + 22
    );

    ctx.textAlign = 'right';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#00D4FF';
    ctx.fillText(`${totals.collectionPercent}%`, 640, totalY + 22);
    ctx.fillText(formatTaka(totals.totalTpPlusVat), 790, totalY + 22);
    ctx.fillStyle = '#34F59B';
    ctx.fillText(formatTaka(totals.approvedJoma), 950, totalY + 22);
    ctx.fillStyle = '#FB7185';
    ctx.fillText(formatTaka(totals.dues), width - 44, totalY + 22);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#738BA8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Generated on ${new Date().toLocaleDateString('en-GB')} · RANGPUR DEPOT Web & Mobile Portal`,
    44,
    height - 16
  );

  triggerCanvasPngDownload(
    canvas,
    `rangpur-${slugifyFilename(reportTitle)}-${selectedMonth || 'all'}.png`
  );
}

export function downloadSingleGroupPng(options: {
  selectedMonth: string;
  reportTitle: string;
  groupTitle: string;
  leaderLabel?: string;
  members: MemberSalesDuesSummary[];
  mpoOnlyTotals?: boolean;
}): void {
  const {
    selectedMonth,
    reportTitle,
    groupTitle,
    leaderLabel,
    members,
    mpoOnlyTotals = true,
  } = options;
  const sortedMembers = sortTeamByHierarchy(members, (s) => s).slice(0, 150);
  const totals = calculateMemberTotals(sortedMembers, mpoOnlyTotals);
  const netDues = Math.max(0, totals.totalTpPlusVat - totals.approvedJoma);
  const netAdvance = Math.max(0, totals.approvedJoma - totals.totalTpPlusVat);

  const width = 1120;
  const rowHeight = 36;
  const tableTop = 210;
  const footerHeight = sortedMembers.length > 0 ? 104 : 64;
  const height = tableTop + 36 + Math.max(1, sortedMembers.length) * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  drawHeaderAndCards(
    ctx,
    width,
    `${reportTitle} · ${groupTitle} · ${formatDisplayMonth(selectedMonth)}`,
    [
      {
        label: mpoOnlyTotals ? 'Total MPO Sales' : 'Total Sales',
        value: formatTaka(totals.totalTpPlusVat),
        color: '#00D4FF',
      },
      { label: 'Approved Deposit', value: formatTaka(totals.approvedJoma), color: '#34F59B' },
      { label: 'Pending Deposit', value: formatTaka(totals.pendingJoma), color: '#FBBF24' },
      {
        label: netAdvance > 0 ? 'Advance' : mpoOnlyTotals ? 'Total MPO Dues' : 'Dues',
        value: netAdvance > 0 ? `Adv ${formatTaka(netAdvance)}` : formatTaka(netDues),
        color: netAdvance > 0 ? '#34F59B' : '#FB7185',
      },
    ],
    leaderLabel || `${sortedMembers.length} team records`
  );

  drawMemberRowsTable(
    ctx,
    width,
    tableTop,
    sortedMembers,
    mpoOnlyTotals ? `Total MPO (${totals.memberCount})` : `Total (${totals.rowCount})`,
    totals.collectionPercent,
    totals.totalTpPlusVat,
    totals.approvedJoma,
    netAdvance > 0 ? `Adv ${formatTaka(netAdvance)}` : formatTaka(netDues),
    netAdvance > 0 ? '#34F59B' : '#FB7185'
  );

  drawRoleLegend(ctx, 44, height - 34);
  ctx.fillStyle = '#738BA8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Generated on ${new Date().toLocaleDateString('en-GB')} · RANGPUR DEPOT Web & Mobile Portal`,
    44,
    height - 12
  );

  triggerCanvasPngDownload(
    canvas,
    `rangpur-${slugifyFilename(groupTitle)}-${selectedMonth || 'all'}.png`
  );
}

export function downloadSalesSheetPng(options: {
  selectedMonth: string;
  records: MonthlySalesRecord[];
}): void {
  const { selectedMonth, records } = options;
  const sorted = sortTeamByHierarchy(records, (s) => ({
    designation: s.designation || '',
    area: s.area || '',
    depot: s.zone || '',
    name: s.name || '',
    code: s.code || '',
  })).slice(0, 150);

  const mpoTotals = calculateSalesSheetMpoTotals(records);
  const width = 1120;
  const rowHeight = 36;
  const tableTop = 192;
  const footerHeight = sorted.length > 0 ? 104 : 64;
  const height = tableTop + 36 + Math.max(1, sorted.length) * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  drawHeaderAndCards(
    ctx,
    width,
    `Monthly Sales Sheet · ${formatDisplayMonth(selectedMonth)}`,
    [
      { label: 'Total MPOs', value: String(mpoTotals.mpoCount), color: '#00D4FF' },
      { label: 'Sheet Rows', value: String(records.length), color: '#D4E2F4' },
      { label: 'Total MPO Sale Value', value: formatTaka(mpoTotals.saleValue), color: '#00D4FF' },
      { label: 'Total MPO Sales TP', value: formatTaka(mpoTotals.salesTp), color: '#34F59B' },
    ]
  );

  ctx.fillStyle = '#0B2D3D';
  ctx.fillRect(28, tableTop, width - 56, 36);
  ctx.strokeStyle = '#1E3E52';
  ctx.strokeRect(28, tableTop, width - 56, 36);

  ctx.fillStyle = '#7FE9F6';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('SN', 40, tableTop + 22);
  ctx.fillText('Employee Name', 78, tableTop + 22);
  ctx.fillText('Code', 320, tableTop + 22);
  ctx.fillText('Designation', 410, tableTop + 22);
  ctx.fillText('Zone', 630, tableTop + 22);
  ctx.fillText('Area', 750, tableTop + 22);
  ctx.textAlign = 'right';
  ctx.fillText('Sale Value', 965, tableTop + 22);
  ctx.fillText('Sales TP', width - 40, tableTop + 22);
  ctx.textAlign = 'left';

  if (sorted.length === 0) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('No sales sheet records in this period.', 44, tableTop + 62);
  } else {
    sorted.forEach((s, idx) => {
      const y = tableTop + 36 + idx * rowHeight;
      const roleStyle = getRoleRowStyle(s.designation);
      const isLeaderTier =
        roleStyle.tier === 'AM' ||
        roleStyle.tier === 'ASM' ||
        roleStyle.tier === 'RSC' ||
        roleStyle.tier === 'RSM';

      ctx.fillStyle = isLeaderTier
        ? roleStyle.canvasFillHex
        : idx % 2 === 0
          ? '#091322'
          : '#0D1A2E';
      ctx.fillRect(28, y, width - 56, rowHeight);

      if (isLeaderTier && roleStyle.canvasAccentHex) {
        ctx.fillStyle = roleStyle.canvasAccentHex;
        ctx.fillRect(28, y, 6, rowHeight);
      }

      ctx.strokeStyle = '#1B304D';
      ctx.beginPath();
      ctx.moveTo(28, y + rowHeight);
      ctx.lineTo(width - 28, y + rowHeight);
      ctx.stroke();

      ctx.fillStyle = '#D4E2F4';
      ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(String(idx + 1), 40, y + 22);

      ctx.fillStyle = '#F8FBFF';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.fillText((s.name || '-').slice(0, 28), 78, y + 22);

      ctx.fillStyle = '#E0ECFA';
      ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText((s.code || '-').slice(0, 11), 320, y + 22);

      ctx.fillStyle = isLeaderTier ? roleStyle.canvasTextHex : '#D4E2F4';
      ctx.font = isLeaderTier
        ? '700 11px system-ui, -apple-system, sans-serif'
        : '400 11px system-ui, -apple-system, sans-serif';
      ctx.fillText((s.designation || '-').slice(0, 28), 410, y + 22);

      ctx.fillStyle = '#E0ECFA';
      ctx.font = '500 11px system-ui, -apple-system, sans-serif';
      ctx.fillText((s.zone || '-').slice(0, 15), 630, y + 22);

      ctx.fillStyle = '#CBD5E1';
      ctx.fillText((s.area || '').slice(0, 17), 750, y + 22);

      ctx.textAlign = 'right';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#00D4FF';
      ctx.fillText(
        (Number(s.tpPlusVat) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }),
        965,
        y + 22
      );

      ctx.fillStyle = '#F8FBFF';
      ctx.fillText(
        (Number(s.tpSales) || 0).toLocaleString('en-IN', {
          minimumFractionDigits: (Number(s.tpSales) || 0) % 1 === 0 ? 0 : 2,
          maximumFractionDigits: 2,
        }),
        width - 40,
        y + 22
      );
      ctx.textAlign = 'left';
    });

    const totalY = tableTop + 36 + sorted.length * rowHeight;
    ctx.fillStyle = '#0B2238';
    ctx.fillRect(28, totalY, width - 56, 36);
    ctx.strokeStyle = '#243B5E';
    ctx.strokeRect(28, totalY, width - 56, 36);

    ctx.fillStyle = '#F8FBFF';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      mpoTotals.filteredToMpo
        ? `Total MPO (${mpoTotals.mpoCount} MPOs)`
        : `Total (${records.length} rows)`,
      78,
      totalY + 22
    );

    ctx.textAlign = 'right';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#00D4FF';
    ctx.fillText(
      mpoTotals.saleValue.toLocaleString('en-IN', { maximumFractionDigits: 2 }),
      965,
      totalY + 22
    );
    ctx.fillStyle = '#34F59B';
    ctx.fillText(
      mpoTotals.salesTp.toLocaleString('en-IN', {
        minimumFractionDigits: mpoTotals.salesTp % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
      }),
      width - 40,
      totalY + 22
    );
    ctx.textAlign = 'left';
  }

  drawRoleLegend(ctx, 44, height - 34);
  ctx.fillStyle = '#738BA8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Generated on ${new Date().toLocaleDateString('en-GB')} · RANGPUR DEPOT Web & Mobile Portal`,
    44,
    height - 12
  );

  triggerCanvasPngDownload(canvas, `rangpur-monthly-sales-sheet-${selectedMonth || 'all'}.png`);
}
