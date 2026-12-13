import { DepotNetSummary, MemberSalesDuesSummary } from '../types/depot';
import { formatDisplayMonth, formatTaka } from './depotCalculators';

export function downloadDepotReportPng(
  month: string,
  netSummary: DepotNetSummary,
  rows: MemberSalesDuesSummary[]
): void {
  const topRows = rows.slice(0, 18);
  const rowHeight = 36;
  const headerHeight = 190;
  const footerHeight = 48;
  const width = 960;
  const height = headerHeight + Math.max(1, topRows.length) * rowHeight + footerHeight + 56;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  // Header panel
  ctx.fillStyle = '#0E1B2E';
  ctx.fillRect(32, 24, width - 64, 134);
  ctx.strokeStyle = '#243B5E';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, 24, width - 64, 134);

  ctx.fillStyle = '#00D4FF';
  ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('RANGPUR DEPOT · RAFIQUL ISLAM', 52, 54);

  ctx.fillStyle = '#F8FBFF';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Sales & Taka Joma Report — ${formatDisplayMonth(month)}`, 52, 86);

  ctx.fillStyle = '#9CB3D1';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText(
    `MPO TP+VAT: ${formatTaka(netSummary.totalSales)}   |   Approved Joma: ${formatTaka(netSummary.totalDeposits)}   |   Dues: ${formatTaka(netSummary.totalDues)}`,
    52,
    126
  );

  // Table headers
  let y = headerHeight;
  ctx.fillStyle = '#102036';
  ctx.fillRect(32, y, width - 64, 34);
  ctx.fillStyle = '#9CB3D1';
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Member', 48, y + 22);
  ctx.fillText('Role / Area', 280, y + 22);
  ctx.textAlign = 'right';
  ctx.fillText('TP+VAT', 610, y + 22);
  ctx.fillText('Approved Joma', 760, y + 22);
  ctx.fillText('Dues', 908, y + 22);
  ctx.textAlign = 'left';

  y += 38;
  if (topRows.length === 0) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('No member sales or deposit records for this month.', 48, y + 24);
  } else {
    topRows.forEach((row, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = '#0B1526';
        ctx.fillRect(32, y, width - 64, rowHeight);
      }
      ctx.fillStyle = '#F8FBFF';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${row.name}${row.code ? ` (${row.code})` : ''}`.slice(0, 32), 48, y + 23);

      ctx.fillStyle = '#9CB3D1';
      ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${row.designation || 'MPO'} · ${row.area || row.depot || '-'}`.slice(0, 28), 280, y + 23);

      ctx.textAlign = 'right';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F8FBFF';
      ctx.fillText(formatTaka(row.totalSales), 610, y + 23);

      ctx.fillStyle = '#34F59B';
      ctx.fillText(formatTaka(row.approvedJoma), 760, y + 23);

      ctx.fillStyle = row.dues > 0 ? '#FB7185' : '#9CB3D1';
      ctx.fillText(formatTaka(row.dues), 908, y + 23);
      ctx.textAlign = 'left';

      y += rowHeight;
    });
  }

  ctx.fillStyle = '#738BA8';
  ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Generated on ${new Date().toLocaleDateString('en-GB')} · Rafiqul Islam Web & Mobile Portal`, 32, height - 20);

  const link = document.createElement('a');
  link.download = `rangpur-depot-report-${month}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
