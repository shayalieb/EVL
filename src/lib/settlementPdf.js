import { getDocumentStyle } from './documentLayouts';
import { drawLetterhead, drawHeaderRule, getAutoTableStyle } from './documentPdfKit';
import { formatEventDate } from './format';
import { money, summaryRows } from './settlements';

export async function generateSettlementPdf({ settlement, businessInfo }) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const { figures } = settlement;
  const doc = new jsPDF();
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const { layout, scale, accentRgb } = getDocumentStyle(businessInfo);
  const style = getAutoTableStyle(layout, scale, accentRgb);
  let y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y: 16, fallbackName: 'Settlement' });
  y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });
  doc.setFontSize(16); doc.setTextColor(30);
  doc.text(`Settlement — ${figures.eventName || 'Event'}`, marginX, y); y += 6;
  doc.setFontSize(10); doc.setTextColor(100);
  const closed = settlement.status === 'closed' ? `Closed ${new Date(settlement.closedAt).toLocaleDateString('en-US')} by ${settlement.closedByName}` : 'Draft — not closed';
  doc.text([figures.eventDate ? formatEventDate(figures.eventDate) : '', closed].filter(Boolean).join('  ·  '), marginX, y); y += 4;
  const table = (head, body, extra) => {
    autoTable(doc, { startY: y, margin: { left: marginX, right: marginX }, head: [head], body, ...style, ...extra });
    y = doc.lastAutoTable.finalY + 6;
  };
  const rows = summaryRows(figures);
  table(['Summary', 'Amount'], rows.map(([label, value]) => [label, money(value)]), { didParseCell: (cell) => { if (cell.section === 'body' && rows[cell.row.index][2]) cell.cell.styles.fontStyle = 'bold'; } });
  if (figures.musicians.length) table(['Musician', 'Tier', 'Fee', 'Overtime', 'Total', 'Paid'], figures.musicians.map((row) => [row.name, row.tier, money(row.fee), money(row.overtime), money(row.total), row.isPaid ? money(row.paid) : 'Not paid']));
  if (figures.expenses.length) table(['Expense', 'Amount', 'Paid'], figures.expenses.map((row) => [row.description, money(row.amount), row.isPaid ? 'Yes' : 'No']));
  if (settlement.note) table(['Notes'], [[settlement.note]]);
  doc.save(`${(figures.eventName || 'Event').replace(/[^a-z0-9]+/gi, '-')}-Settlement.pdf`);
}
