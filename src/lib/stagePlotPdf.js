import { seatingSummary } from './canvasEngine/seating';
import { diffStagePages, changeoverLines } from './stagePlotChangeover';
import { STAGE_PLOT_ICONS } from './canvasEngine/stagePlotIcons';
import { getDocumentStyle } from './documentLayouts';
import { drawLetterhead, drawHeaderRule, drawCenteredImage, rasterizeSvg, getAutoTableStyle } from './documentPdfKit';
import { fetchStagePlotPageThumbnail } from './stagePlots';
import { stagePlotNotesToPlainText } from './stagePlotNotes';
import { formatEventDate, formatEventTime } from './format';
import { getStagePlotTechnicalDetailLines } from './stagePlotTechnicalDetails';
import { groupMonitorMixes } from './stagePlotMonitorMixes';
import { buildStagePlotSvg } from './stagePlotSvg';
import { rowsWithGroupHeadings } from './productionGroups';
import { riderNoteRows } from './riderNotes';
import { riderSummary } from './stagePlotTechPackData';

const PROVIDED_BY_LABELS = { band: 'Band', venue: 'Venue', rental: 'Rental' };

const DEFAULT_INCLUDE = { eventDetails: true, pages: true, channels: true, monitorMixes: true, backlineItems: true, changeovers: true };

// One entry per part of the rider, in reading order. Sending "separate PDFs" produces one file per checked part.
export const RIDER_SECTIONS = [
  { key: 'eventDetails', label: 'Event & Contacts', fileSuffix: 'Cover' },
  { key: 'pages', label: 'Stage Plot', fileSuffix: 'Stage-Plot' },
  { key: 'channels', label: 'Production List', fileSuffix: 'Input-List' },
  { key: 'monitorMixes', label: 'Monitor Mixes', fileSuffix: 'Monitor-Mixes' },
  { key: 'backlineItems', label: 'Backline List', fileSuffix: 'Backline' },
  { key: 'changeovers', label: 'Changeovers', fileSuffix: 'Changeovers' },
];

const ADVANCING_LABELS = { plot: 'Stage plot', inputs: 'Input list', backline: 'Backline', schedule: 'Schedule' };

function advancingSummary(advancing) {
  const done = Object.keys(ADVANCING_LABELS).filter((key) => advancing?.[key]);
  if (!done.length) return '';
  return done.map((key) => {
    const when = advancing[key].confirmedAt ? new Date(advancing[key].confirmedAt) : null;
    const date = when && !Number.isNaN(when.getTime()) ? ` (${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})` : '';
    return `${ADVANCING_LABELS[key]}${date}`;
  }).join(', ');
}

function technicalDetails(channel) {
  return getStagePlotTechnicalDetailLines(channel).map(({ heading, value }) => `${heading}: ${value}`).join('\n');
}

// The cover rows shared by the rider and the tech pack: when, where and who to call. Empty rows are dropped.
export function eventDetailRows({ event, stagePlot, businessInfo }) {
  const venue = event?.venue || {};
  return [
    ['Date', formatEventDate(event?.eventDate)], ['Performance', [formatEventTime(event?.startTime), formatEventTime(event?.endTime)].filter(Boolean).join(' – ')], ['Venue', venue.name],
    ['Address', [venue.address1, venue.address2, venue.city, venue.state, venue.zip].filter(Boolean).join(', ')], ['Load-in', venue.loadInInfo],
    ['Venue production contact', [venue.contactName, venue.contactPhone, venue.contactEmail].filter(Boolean).join(' · ')], ['Day-of contact', [event?.contactPhone, event?.contactEmail].filter(Boolean).join(' · ')], ['Artist contact', [businessInfo?.name, businessInfo?.phone, businessInfo?.email].filter(Boolean).join(' · ')],
    ['Confirmed with venue', advancingSummary(stagePlot.advancing)],
    ...riderNoteRows(stagePlot.riderNotes),
  ].filter(([, value]) => value);
}

// "At a glance", "What we need from the venue" and "Still to confirm", as three plain blocks under the cover rows.
export function summaryBlocks(summary) {
  const blocks = [];
  if (summary.glance.length) blocks.push({ head: ['At a glance', ''], body: summary.glance });
  if (summary.venueNeeds.length) blocks.push({ head: ['What we need from the venue'], body: summary.venueNeeds.map((line) => [line]) });
  if (summary.toConfirm.length) blocks.push({ head: ['Still to confirm'], body: summary.toConfirm.map((line) => [line]) });
  return blocks;
}

// jsPDF pulls in html2canvas/DOMPurify (~450KB) even though we only use its
// plain drawing API — lazy-load it so that weight isn't in the main bundle.
// `include` lets a caller (the Stage Plot email composer) build a PDF with
// only the sections a user checked off, rather than always everything —
// defaults to the full document for the existing "Download PDF" button.
async function buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include = DEFAULT_INCLUDE, fileSuffix = 'Technical-Rider' }) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape' });
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { layout, scale, accentRgb } = getDocumentStyle(businessInfo);
  const tableStyle = getAutoTableStyle(layout, scale, accentRgb);

  const sortedPages = stagePlot.pages.slice().sort((a, b) => a.order - b.order);
  let startedDoc = false;

  if (include.eventDetails) {
    startedDoc = true;
    let y = 16;
    y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y, fallbackName: 'Technical Rider' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });
    doc.setFontSize(18); doc.setTextColor(30); doc.text('Technical Production Package', marginX, y); y += 8;
    doc.setFontSize(12); doc.text(`${eventName || event?.name || 'Event'}${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, marginX, y); y += 8;
    const details = eventDetailRows({ event, stagePlot, businessInfo });
    autoTable(doc, { startY: y, margin: { left: marginX }, body: details, ...tableStyle });
    for (const block of summaryBlocks(riderSummary({ stagePlot, event }))) autoTable(doc, { startY: doc.lastAutoTable.finalY + 6, margin: { left: marginX }, head: [block.head], body: block.body, ...tableStyle });
    const schedule = (event?.schedule || []).filter((item) => item.time || item.name || item.details);
    if (schedule.length) autoTable(doc, { startY: doc.lastAutoTable.finalY + 8, margin: { left: marginX }, head: [['Time', 'Schedule', 'Details']], body: schedule.map((item) => [formatEventTime(item.time), item.name || '', item.details || '']), ...tableStyle });
  }

  if (include.pages) {
    for (const page of sortedPages) {
      if (startedDoc) doc.addPage();
      startedDoc = true;

      // The plot is the point of this page, so the header is two slim lines and the picture takes the rest.
      const plotMarginX = 10;
      let y = 11;
      doc.setFontSize(9);
      doc.setTextColor(110);
      doc.text(businessInfo?.name || 'Stage Plot', plotMarginX, y);
      doc.setFontSize(12);
      doc.setTextColor(30);
      doc.text(`${eventName || 'Event'} — ${page.name}${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, pageWidth - plotMarginX, y, { align: 'right' });
      doc.setDrawColor(...accentRgb);
      doc.setLineWidth(0.4);
      doc.line(plotMarginX, y + 2, pageWidth - plotMarginX, y + 2);
      y += 7;
      // Pros read the stage size, shape and audience side before anything else on the plot.
      const stage = page.scene?.stage;
      if (stage?.width && stage?.depth) {
        const unit = page.scene.unit || 'ft';
        const levels = (page.scene.zones || []).filter((zone) => zone.height > 0);
        const facts = [
          `Stage ${stage.width} × ${stage.depth} ${unit} · ${stage.shape || 'rectangle'} · audience ${stage.audienceEdge || 'bottom'} · directions are from the performer facing the audience`,
          seatingSummary(page.scene),
          levels.length ? `Levels: ${levels.map((zone) => `${zone.name || 'Riser'} ${zone.width}×${zone.depth} at +${zone.height} ${unit}`).join('; ')}` : '',
        ].filter(Boolean);
        doc.setFontSize(8);
        doc.setTextColor(100);
        const lines = doc.splitTextToSize(facts.join('   |   '), pageWidth - plotMarginX * 2);
        doc.text(lines, plotMarginX, y);
        y += lines.length * 3.6 + 1;
      }

      // Drawn from the plot itself, trimmed to its contents and scaled to fill the page, so a small stage and a busy one
      // both come out as large as the page allows. Falls back to the saved thumbnail if the drawing can't be made.
      const maxWidth = pageWidth - plotMarginX * 2; const maxHeight = pageHeight - y - 8;
      let plotImage = null;
      try {
        if ((page.scene?.elements || []).length || page.scene?.stage) {
          const svg = buildStagePlotSvg(page.scene, { icons: STAGE_PLOT_ICONS });
          const [, , svgWidth, svgHeight] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
          const fit = Math.min(maxWidth / svgWidth, maxHeight / svgHeight);
          const widthMm = svgWidth * fit; const heightMm = svgHeight * fit;
          plotImage = { dataUrl: await rasterizeSvg(svg, widthMm, heightMm), widthMm, heightMm };
        }
      } catch { plotImage = null; }
      const thumbnail = plotImage ? null : page.hasThumbnail ? await fetchStagePlotPageThumbnail(eventId, page.id) : null;
      if (plotImage) {
        doc.addImage(plotImage.dataUrl, 'PNG', plotMarginX + (maxWidth - plotImage.widthMm) / 2, y, plotImage.widthMm, plotImage.heightMm);
      } else if (thumbnail) {
        await drawCenteredImage(doc, { dataUrl: thumbnail, x: plotMarginX, y, maxWidth, maxHeight });
      } else {
        doc.setFontSize(10);
        doc.setTextColor(140);
        doc.text('(This page has not been saved yet.)', plotMarginX, y + 10);
      }
    }
  }

  if (include.channels && stagePlot.channels.length) {
    if (startedDoc) doc.addPage();
    startedDoc = true;
    let y = 16;
    y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y, fallbackName: 'Stage Plot' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });

    doc.setFontSize(13);
    doc.setTextColor(30);
    doc.text(`Production List${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, marginX, y);
    y += 4;

    const hasTechnicalDetails = stagePlot.channels.some((channel) => technicalDetails(channel));
    autoTable(doc, {
      startY: y,
      margin: { left: marginX },
      head: [[...['#', 'Musician', 'Instrument', '48V', 'Power', 'Notes'], ...(hasTechnicalDetails ? ['Technical requirements'] : [])]],
      body: rowsWithGroupHeadings(
        stagePlot.channels.slice().sort((a, b) => a.channelNumber - b.channelNumber),
        (c) => [...[c.channelNumber, c.musicianName || '', c.source, c.phantomPower ? '✓' : '', c.powerNeeded ? '✓' : '', stagePlotNotesToPlainText(c.monitorNotes)], ...(hasTechnicalDetails ? [technicalDetails(c)] : [])],
        hasTechnicalDetails ? 7 : 6,
      ),
      ...tableStyle,
    });
  }

  const monitorMixes = include.monitorMixes ? groupMonitorMixes(stagePlot.channels || []) : [];
  if (monitorMixes.length) {
    if (startedDoc) doc.addPage();
    startedDoc = true;
    let y = 16;
    y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y, fallbackName: 'Stage Plot' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });
    doc.setFontSize(13);
    doc.setTextColor(30);
    doc.text(`Monitor Mixes${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, marginX, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      margin: { left: marginX },
      head: [['Mix', 'Who hears it']],
      body: monitorMixes.map((mix) => [mix.label, mix.sources.join(', ')]),
      ...tableStyle,
    });
  }

  if (include.backlineItems && stagePlot.backlineItems?.length) {
    if (startedDoc) doc.addPage();
    startedDoc = true;
    let y = 16;
    y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y, fallbackName: 'Stage Plot' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });

    doc.setFontSize(13);
    doc.setTextColor(30);
    doc.text(`Backline List${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, marginX, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX },
      head: [['Item', 'Qty', 'Provided By', 'Notes']],
      body: rowsWithGroupHeadings(stagePlot.backlineItems, (i) => [i.fragile ? `${i.item}\nFRAGILE – handle with care` : i.item, i.quantity, PROVIDED_BY_LABELS[i.providedBy] || 'TBD', stagePlotNotesToPlainText(i.notesHtml)], 4),
      ...tableStyle,
    });
  }

  // Between each pair of consecutive pages (acts, sets): what the crew strikes, sets and moves.
  const changeoverPages = include.changeovers ? sortedPages : [];
  const changeovers = changeoverPages.slice(1).map((page, index) => {
    const previous = changeoverPages[index];
    return { title: `${previous.name} → ${page.name}`, lines: changeoverLines(diffStagePages(previous.scene, page.scene, STAGE_PLOT_ICONS), page.scene?.unit || 'ft') };
  }).filter((item) => item.lines.length);
  if (changeovers.length) {
    if (startedDoc) doc.addPage();
    startedDoc = true;
    let y = 16;
    y = await drawLetterhead(doc, { businessInfo, layout, scale, marginX, pageWidth, y, fallbackName: 'Stage Plot' });
    y = drawHeaderRule(doc, { layout, accentRgb, marginX, pageWidth, y });
    doc.setFontSize(13);
    doc.setTextColor(30);
    doc.text(`Changeovers${stagePlot.revisionLabel ? ` · ${stagePlot.revisionLabel}` : ''}`, marginX, y);
    y += 4;
    for (const item of changeovers) {
      autoTable(doc, { startY: y, margin: { left: marginX }, head: [[item.title]], body: item.lines.map((line) => [line]), ...tableStyle });
      y = doc.lastAutoTable.finalY + 6;
    }
  }

  const filename = `${(eventName || 'Event').replace(/[^a-z0-9]+/gi, '-')}-${fileSuffix}.pdf`;
  return { doc, filename, empty: !startedDoc };
}

// "combined" is the whole rider in one PDF; "separate" is one PDF per checked part (cover, plot, input list, monitor
// mixes, backline) so each can go straight to the person who needs it.
const DOWNLOAD_GAP_MS = 700;

function checkedSections(include) {
  return RIDER_SECTIONS.filter((section) => include[section.key]);
}

export async function generateStagePlotPdf({ eventId, eventName, event, stagePlot, businessInfo, include = DEFAULT_INCLUDE, mode = 'combined' }) {
  if (mode === 'separate') {
    let saved = 0;
    for (const section of checkedSections(include)) {
      // eslint-disable-next-line no-await-in-loop
      const { doc, filename, empty } = await buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include: { [section.key]: true }, fileSuffix: section.fileSuffix });
      if (empty) continue;
      // Safari drops a download that starts while the one before it is still being handed over.
      // eslint-disable-next-line no-await-in-loop
      if (saved) await new Promise((resolve) => { setTimeout(resolve, DOWNLOAD_GAP_MS); });
      doc.save(filename);
      saved += 1;
    }
    return;
  }
  const { doc, filename } = await buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include });
  doc.save(filename);
}


// Returns the same PDF as a base64 string so it can be sent as an email
// attachment without a round-trip through document storage — same shape as
// generatePrepSheetPdfAttachment in prepSheetPdf.js. `include` is passed
// straight through to buildStagePlotDoc (see its comment).
export async function generateStagePlotPdfAttachment({ eventId, eventName, event, stagePlot, businessInfo, include }) {
  const { doc, filename } = await buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include });
  const dataUri = doc.output('datauristring', filename);
  const base64 = dataUri.slice(dataUri.indexOf(',') + 1);
  return { filename, contentType: 'application/pdf', base64 };
}

// Base64 attachments for email. One combined PDF, or one per checked part. A part with nothing in it (no monitor
// mixes, an empty backline) produces no file, so a separate send never includes a blank page.
export async function generateStagePlotPdfAttachments({ eventId, eventName, event, stagePlot, businessInfo, include = DEFAULT_INCLUDE, mode = 'combined' }) {
  const toAttachment = (doc, filename) => {
    const dataUri = doc.output('datauristring', filename);
    return { filename, contentType: 'application/pdf', base64: dataUri.slice(dataUri.indexOf(',') + 1) };
  };
  if (mode !== 'separate') {
    const { doc, filename } = await buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include });
    return [toAttachment(doc, filename)];
  }
  const attachments = [];
  for (const section of checkedSections(include)) {
    // eslint-disable-next-line no-await-in-loop
    const { doc, filename, empty } = await buildStagePlotDoc({ eventId, eventName, event, stagePlot, businessInfo, include: { [section.key]: true }, fileSuffix: section.fileSuffix });
    if (!empty) attachments.push(toAttachment(doc, filename));
  }
  return attachments;
}
