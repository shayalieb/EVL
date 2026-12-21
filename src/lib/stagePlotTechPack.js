// The tech pack: one PDF to send a venue. Cover details, a to-scale numbered plot, input and monitor lists, power and
// backline, and a sheet per truss. It plans a show; it does not approve rigging or power.
import { buildStagePlotSvg } from './stagePlotSvg.js';
import { stagePixelGeometry } from './canvasEngine/stageGeometry.js';
import { STAGE_PLOT_ICONS } from './canvasEngine/stagePlotIcons';
import { getDocumentStyle } from './documentLayouts';
import { drawLetterhead, drawHeaderRule, getAutoTableStyle } from './documentPdfKit';
import { eventDetailRows, summaryBlocks } from './stagePlotPdf';
import { formatEventTime } from './format';
import { stagePlotNotesToPlainText } from './stagePlotNotes';
import { getStagePlotTechnicalDetailLines } from './stagePlotTechnicalDetails';
import { groupMonitorMixes } from './stagePlotMonitorMixes';
import { plotItems, keyRows, riserRows, powerRows, backlineGroups, drawingScale, trussSheets, riderSummary } from './stagePlotTechPackData';

export const RIGGING_NOTICE = 'For planning only, not for rigging approval. Loads, rigging points and structural stability must be checked by a qualified rigger or engineer.';
const MARGIN = 14;

// The browser draws the vector plot into a sharp bitmap the PDF can hold.
async function rasterize(svg, widthMm, heightMm) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('Could not draw the stage plot')); image.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(widthMm * 8); canvas.height = Math.round(heightMm * 8);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Line work for one truss view, fitted into a box, with its overall dimensions written beside it.
function drawView(doc, { lines, points = [], box, title, acrossLabel, upLabel, flipY = false }) {
  const all = [...lines.flat(), ...points];
  const xs = all.map((p) => p[0]); const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys, flipY ? 0 : Infinity); const maxY = Math.max(...ys);
  const scale = Math.min((box.w - 16) / Math.max(maxX - minX, 1), (box.h - 22) / Math.max(maxY - minY, 1));
  const left = box.x + (box.w - (maxX - minX) * scale) / 2;
  const top = box.y + 10 + (box.h - 22 - (maxY - minY) * scale) / 2;
  const at = ([x, y]) => [left + (x - minX) * scale, flipY ? top + (maxY - y) * scale : top + (y - minY) * scale];
  doc.setDrawColor(203); doc.setLineWidth(0.2); doc.rect(box.x, box.y, box.w, box.h);
  doc.setFontSize(10); doc.setTextColor(30); doc.text(title, box.x + 3, box.y + 6);
  doc.setDrawColor(30); doc.setLineWidth(1);
  for (const [a, b] of lines) doc.line(...at(a), ...at(b));
  doc.setFillColor(71, 85, 105);
  for (const point of points) { const [x, y] = at(point); doc.rect(x - 1.5, y - 1.5, 3, 3, 'F'); }
  if (flipY) { doc.setDrawColor(148); doc.setLineWidth(0.3); doc.line(box.x + 4, at([minX, 0])[1], box.x + box.w - 4, at([minX, 0])[1]); }
  doc.setFontSize(9); doc.setTextColor(71);
  doc.text(acrossLabel, box.x + box.w / 2, box.y + box.h - 4, { align: 'center' });
  doc.text(upLabel, box.x + box.w - 3, box.y + 6, { align: 'right' });
}

export async function buildTechPackDoc({ eventName, event, stagePlot, businessInfo }) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { layout, scale, accentRgb } = getDocumentStyle(businessInfo);
  const tableStyle = getAutoTableStyle(layout, scale, accentRgb);
  const revision = stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : '';
  const pages = stagePlot.pages.slice().sort((a, b) => a.order - b.order);
  const channels = (stagePlot.channels || []).slice().sort((a, b) => a.channelNumber - b.channelNumber);
  const table = (startY, head, body, extra = {}) => { autoTable(doc, { startY, margin: { left: MARGIN, right: MARGIN }, ...(head ? { head: [head] } : {}), body, ...tableStyle, ...extra }); return doc.lastAutoTable.finalY + 7; };
  const heading = async (title, { newPage = true } = {}) => {
    if (newPage) doc.addPage();
    let y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX: MARGIN, pageWidth, y: 16, fallbackName: 'Tech Pack' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX: MARGIN, pageWidth, y });
    doc.setFontSize(14); doc.setTextColor(30); doc.text(`${title}${revision}`, MARGIN, y);
    return y + 5;
  };

  // 1. Cover details.
  let y = await heading('Tech Pack', { newPage: false });
  doc.setFontSize(18); doc.text(`${businessInfo?.name ? `${businessInfo.name} — ` : ''}${eventName || event?.name || 'Event'}`, MARGIN, y + 5);
  y = table(y + 10, null, eventDetailRows({ event, stagePlot, businessInfo }));
  for (const block of summaryBlocks(riderSummary({ stagePlot, event }))) y = table(y - 1, block.head, block.body);
  const runOfShow = (event?.schedule || []).filter((item) => item.time || item.name || item.details);
  if (runOfShow.length) table(y - 1, ['Time', 'Run of show', 'Details'], runOfShow.map((item) => [formatEventTime(item.time), item.name || '', item.details || '']));

  // 2. Dimensioned stage plot, one sheet per page of the plot, followed by its numbered key.
  for (const page of pages) {
    const sceneData = page.scene || {};
    const items = plotItems(sceneData, STAGE_PLOT_ICONS, channels);
    y = await heading(`Stage Plot — ${page.name}`);
    const svg = buildStagePlotSvg(sceneData, { icons: STAGE_PLOT_ICONS, elementNumbers: Object.fromEntries(items.map((item) => [item.id, item.number])) });
    const [, , widthPx, heightPx] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
    const unit = sceneData.unit || 'ft';
    const pxPerUnit = stagePixelGeometry(sceneData).scale;
    const fit = drawingScale({ widthPx, heightPx, pxPerUnit, unit, maxWidthMm: pageWidth - MARGIN * 2, maxHeightMm: pageHeight - y - 16 });
    doc.addImage(await rasterize(svg, fit.widthMm, fit.heightMm), 'PNG', MARGIN + (pageWidth - MARGIN * 2 - fit.widthMm) / 2, y, fit.widthMm, fit.heightMm);
    doc.setFontSize(9); doc.setTextColor(100);
    doc.text(`Scale 1:${fit.ratio} when printed at 100% on A4 landscape. Stage directions are from the performer facing the audience.`, MARGIN, pageHeight - 8);
    const risers = riserRows(sceneData);
    if (items.length || risers.length) {
      y = await heading(`Plot Key — ${page.name}`);
      if (risers.length) y = table(y, ['Riser', 'Size', 'Height above deck'], risers);
      if (items.length) table(y, ['#', 'Item', 'Size', 'Where', 'Ch'], keyRows(items), { columnStyles: { 0: { cellWidth: 16 }, 2: { cellWidth: 28 }, 4: { cellWidth: 16 } } });
    }
  }

  // 3. Input and monitor list.
  if (channels.length) {
    y = await heading('Input & Monitor List');
    const detail = (channel, name) => getStagePlotTechnicalDetailLines(channel).find((line) => line.heading === name)?.value || '';
    y = table(y, ['Ch', 'Source', 'Musician', 'Mic / DI', 'Stand & connection', 'Monitor mix', '48V', 'Notes'], channels.map((c) => [
      c.channelNumber, c.source || '', c.musicianName || '', detail(c, 'Input'), detail(c, 'Connection'), c.monitorMix || '', c.phantomPower ? 'Yes' : '', stagePlotNotesToPlainText(c.monitorNotes),
    ]));
    const mixes = groupMonitorMixes(channels);
    if (mixes.length) table(y, ['Monitor mix', 'Who hears it'], mixes.map((mix) => [mix.label, mix.sources.join(', ')]));
  }

  // 4. Power and backline.
  const drops = []; const needs = powerRows({}, STAGE_PLOT_ICONS, channels).needs;
  for (const page of pages) drops.push(...powerRows(page.scene || {}, STAGE_PLOT_ICONS, channels).drops.map((row) => [page.name, ...row]));
  const backline = backlineGroups(stagePlot.backlineItems);
  if (drops.length || needs.length || backline.length) {
    y = await heading('Power & Backline');
    if (drops.length) y = table(y, ['Plot', 'Power drop', 'Position'], drops);
    if (needs.length) y = table(y, ['Needs power', 'Details'], needs);
    for (const group of backline) {
      y = table(y, [group.title, 'Qty', 'Notes'], group.items.map((item) => [item.fragile ? `${item.item} (fragile)` : item.item, item.quantity, stagePlotNotesToPlainText(item.notesHtml)]), { columnStyles: { 0: { cellWidth: 90 }, 1: { cellWidth: 20 } } });
    }
  }

  // 5. Truss sheets, only when a plot has truss.
  for (const page of pages) {
    for (const truss of trussSheets(page.scene || {})) {
      y = await heading(`Truss — ${truss.title} (${page.name})`);
      const half = (pageWidth - MARGIN * 2 - 6) / 2;
      if (truss.plan.length || truss.planPoints.length) drawView(doc, { lines: truss.plan, points: truss.planPoints, box: { x: MARGIN, y, w: half, h: 78 }, title: 'Plan (from above)', acrossLabel: `${truss.width} ft wide`, upLabel: `${truss.depth} ft deep` });
      drawView(doc, { lines: truss.front, box: { x: MARGIN + half + 6, y, w: half, h: 78 }, title: 'Front elevation (from the audience)', acrossLabel: `${truss.width} ft wide`, upLabel: `${truss.height} ft to truss`, flipY: true });
      y = table(y + 84, ['Parts', ''], truss.parts, { columnStyles: { 0: { cellWidth: 60 } } });
      if (truss.warnings.length) y = table(y, ['Check before the show'], truss.warnings.map((warning) => [warning]));
      doc.setFontSize(9); doc.setTextColor(185, 28, 28);
      doc.text(RIGGING_NOTICE, MARGIN, pageHeight - 8);
    }
  }

  return { doc, filename: `${(eventName || 'Event').replace(/[^a-z0-9]+/gi, '-')}-Tech-Pack.pdf` };
}

export async function generateTechPackPdf(options) {
  const { doc, filename } = await buildTechPackDoc(options);
  doc.save(filename);
}
