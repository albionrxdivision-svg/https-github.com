import { DepotNetSummary, MemberSalesDuesSummary } from '../types/depot';
import { formatDisplayMonth, formatTaka } from './depotCalculators';

export function downloadDepotReportPng(
  selectedMonth: string,
  netSummary: DepotNetSummary,
  items: MemberSalesDuesSummary[]
): void {
  const rows = items.slice(0, 32);
  const width = 1120;
  const rowHeight = 36;
  const headerHeight = 230;
  const footerHeight = 64;
  const height = headerHeight + Math.max(1, rows.length) * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  // Dark Navy Background
  ctx.fillStyle = '#070E1A';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  ctx.fillStyle = '#0E1B2E';
  ctx.fillRect(28, 24, width - 56, 150);
  ctx.strokeStyle = '#1E3352';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 24, width - 56, 150);

  ctx.fillStyle = '#00D4FF';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('RANGPUR DEPOT — Rafiqul Islam', 48, 62);

  ctx.fillStyle = '#9CB3D1';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Sales, Deposit & Dues Report · ${formatDisplayMonth(selectedMonth)}`, 48, 86);

  // KPI Metrics Row
  const cards = [
    { label: 'TP + VAT Sales', value: formatTaka(netSummary.totalSales), color: '#00D4FF' },
    { label: 'Approved Deposit', value: formatTaka(netSummary.totalDeposits), color: '#34F59B' },
    { label: 'Pending Deposit', value: formatTaka(netSummary.pendingDeposits), color: '#FBBF24' },
    { label: 'Total Dues', value: formatTaka(netSummary.totalDues), color: '#FB7185' },
  ];
  const cardWidth = (width - 96 - 36) / 4;
  cards.forEach((c, idx) => {
    const x = 48 + idx * (cardWidth + 12);
    ctx.fillStyle = '#091322';
    ctx.fillRect(x, 102, cardWidth, 56);
    ctx.strokeStyle = '#1E3352';
    ctx.strokeRect(x, 102, cardWidth, 56);

    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, x + 12, 121);

    ctx.fillStyle = c.color;
    ctx.font = '700 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(c.value, x + 12, 145);
  });

  // Table Header
  const tableTop = 192;
  ctx.fillStyle = '#0C192C';
  ctx.fillRect(28, tableTop, width - 56, 36);
  ctx.strokeStyle = '#1E3352';
  ctx.strokeRect(28, tableTop, width - 56, 36);

  ctx.fillStyle = '#F8FBFF';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('Member', 44, tableTop + 22);
  ctx.fillText('Code / Area', 340, tableTop + 22);
  ctx.textAlign = 'right';
  ctx.fillText('TP+VAT Sales', 700, tableTop + 22);
  ctx.fillText('Approved Joma', 890, tableTop + 22);
  ctx.fillText('Dues / Adv', width - 44, tableTop + 22);
  ctx.textAlign = 'left';

  if (rows.length === 0) {
    ctx.fillStyle = '#9CB3D1';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('No member records in this period.', 44, tableTop + 62);
  } else {
    rows.forEach((m, idx) => {
      const y = tableTop + 36 + idx * rowHeight;
      ctx.fillStyle = idx % 2 === 0 ? '#091322' : '#0B1628';
      ctx.fillRect(28, y, width - 56, rowHeight);
      ctx.strokeStyle = '#172842';
      ctx.beginPath();
      ctx.moveTo(28, y + rowHeight);
      ctx.lineTo(width - 28, y + rowHeight);
      ctx.stroke();

      ctx.fillStyle = '#F8FBFF';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${idx + 1}. ${m.name}`.slice(0, 32), 44, y + 22);

      ctx.fillStyle = '#9CB3D1';
      ctx.font = '400 12px system-ui, -apple-system, sans-serif';
      const meta = [m.code, m.designation, m.area].filter(Boolean).join(' · ').slice(0, 30);
      ctx.fillText(meta || '-', 340, y + 22);

      ctx.textAlign = 'right';
      ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#D4E2F4';
      ctx.fillText(formatTaka(m.totalSales), 700, y + 22);

      ctx.fillStyle = '#34F59B';
      ctx.fillText(formatTaka(m.approvedJoma), 890, y + 22);

      ctx.fillStyle = m.advance > 0 ? '#34F59B' : m.dues > 0 ? '#FB7185' : '#9CB3D1';
      ctx.fillText(
        m.advance > 0 ? `Adv ${formatTaka(m.advance)}` : formatTaka(m.dues),
        width - 44,
        y + 22
      );
      ctx.textAlign = 'left';
    });
  }

  ctx.fillStyle = '#738BA8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Generated on ${new Date().toLocaleDateString('en-GB')} · RANGPUR DEPOT Web & Mobile Portal`,
    44,
    height - 22
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rangpur-depot-report-${selectedMonth || 'all'}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}
