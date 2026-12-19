import { stagePixelGeometry, stageOutlinePoints, thrustRectPx } from './canvasEngine/stageGeometry.js';
import { zoneLocalOutline, zoneCentre } from './canvasEngine/zoneShapes.js';
import { seatingLayout, sectionCapacity } from './canvasEngine/seating.js';
import { stagePlotNotesToPlainText } from './stagePlotNotes.js';
import { stagePlotPlanIcon } from './stagePlotPlanIcon.js';
import { isPlanStructure, ledPlan, pxPerFoot, trussPlan } from './stagePlotStructurePlan.js';

// A true vector (SVG) drawing of one page, built from the scene itself rather than from a screenshot, so it stays
// sharp at any size and opens in Illustrator, Inkscape or a browser. Mirrors what the canvas draws: stage shape and
// grid, zones and risers, audience seating, icons, notes and sketches.

const ICON_SIZE = 56;
const LINEAR_HEIGHT = 18;
const LINEAR_DEFAULT_WIDTH = 160;
const NOTE_WIDTH = 140;
const NOTE_HEIGHT = 60;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
const num = (value) => Math.round(value * 100) / 100;

// LED walls and trusses are drawn as plan-view line work (see stagePlotStructurePlan.js).
function structureSvg(element, ppf) {
  if (element.iconId === 'led-wall') {
    const plan = ledPlan(element.led, ppf);
    if (plan.kind === 'arc') {
      const d = plan.points.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join(' ');
      return `<path d="${d}" fill="none" stroke="#1e293b" stroke-width="${num(plan.thick)}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#c084fc" stroke-width="2"/>`;
    }
    return `<rect x="${num(-plan.width / 2)}" y="${num(-plan.thick / 2)}" width="${num(plan.width)}" height="${num(plan.thick)}" fill="#1e293b" stroke="#4f46e5"/><line x1="${num(-plan.width / 2)}" y1="${num(plan.thick / 2)}" x2="${num(plan.width / 2)}" y2="${num(plan.thick / 2)}" stroke="#c084fc" stroke-width="2"/>`;
  }
  const plan = trussPlan(element.truss, ppf);
  return plan.lines.map((l) => `<line x1="${num(l.x1)}" y1="${num(l.y1)}" x2="${num(l.x2)}" y2="${num(l.y2)}" stroke="#6366f1" stroke-opacity="0.4" stroke-width="${num(l.rung ? Math.max(2, plan.width * 0.6) : plan.width)}" stroke-linecap="round"/><line x1="${num(l.x1)}" y1="${num(l.y1)}" x2="${num(l.x2)}" y2="${num(l.y2)}" stroke="#312e81" stroke-width="1" stroke-dasharray="4 3"/>`).join('')
    + plan.joints.map((j) => (j.kind === 'splice' ? `<rect x="${num(j.x - 1.5)}" y="${num(j.y - 1.5)}" width="3" height="3" fill="#fff" stroke="#312e81" stroke-width="0.75"/>` : `<rect x="${num(j.x - 3)}" y="${num(j.y - 3)}" width="6" height="6" fill="#312e81" stroke="#fff"/>`)).join('')
    + plan.towers.map((t) => `<rect x="${num(t.x - 4)}" y="${num(t.y - 4)}" width="8" height="8" fill="#475569" stroke="#fff"/>`).join('')
    + plan.hoists.map((h) => `<circle cx="${num(h.x)}" cy="${num(h.y)}" r="3.5" fill="#dc2626" stroke="#fff"/>`).join('')
    + plan.hangs.map((h) => `<circle cx="${num(h.x)}" cy="${num(h.y)}" r="2" fill="#f59e0b" stroke="#92400e" stroke-width="0.5"/>`).join('');
}

// Icon markup is hand-authored inline SVG from our own registry; this only sizes it and drops anything scriptable.
function embedIcon(svg, width, height) {
  const safe = String(svg).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
  return safe.replace(/<svg\s([^>]*?)>/, (_, attributes) => `<svg x="${num(-width / 2)}" y="${num(-height / 2)}" width="${num(width)}" height="${num(height)}" ${attributes.replace(/(?:^|\s)(?:width|height|x|y)="[^"]*"/g, '')}>`);
}

function wrapText(text, maxChars) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (line && `${line} ${word}`.length > maxChars) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines;
}

function sideLabels(audienceEdge) {
  const labels = { top: '', bottom: '', left: '', right: '' };
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[audienceEdge];
  labels[audienceEdge] = 'AUDIENCE / DOWNSTAGE (DS)';
  labels[opposite] = 'UPSTAGE (US)';
  if (audienceEdge === 'bottom') { labels.left = 'STAGE RIGHT (SR)'; labels.right = 'STAGE LEFT (SL)'; }
  if (audienceEdge === 'top') { labels.left = 'STAGE LEFT (SL)'; labels.right = 'STAGE RIGHT (SR)'; }
  if (audienceEdge === 'left') { labels.top = 'STAGE RIGHT (SR)'; labels.bottom = 'STAGE LEFT (SL)'; }
  if (audienceEdge === 'right') { labels.top = 'STAGE LEFT (SL)'; labels.bottom = 'STAGE RIGHT (SR)'; }
  return labels;
}

export function buildStagePlotSvg(scene, { icons = {}, elementNumbers = {}, title = '' } = {}) {
  const g = stagePixelGeometry(scene);
  const visible = new Set((scene.layers || []).filter((layer) => layer.visible !== false).map((layer) => layer.id));
  const isVisible = (item) => !item.layerId || visible.has(item.layerId) || !visible.size;
  const parts = [];
  const bounds = { left: g.x - 80, top: g.y - 40, right: g.x + g.widthPx + 20, bottom: g.y + g.depthPx + 20 };
  const grow = (x1, y1, x2, y2) => { bounds.left = Math.min(bounds.left, x1); bounds.top = Math.min(bounds.top, y1); bounds.right = Math.max(bounds.right, x2); bounds.bottom = Math.max(bounds.bottom, y2); };

  // Stage floor.
  const outline = stageOutlinePoints(g);
  const fill = 'fill="#f8fafc" stroke="#334155" stroke-width="2"';
  if (outline) parts.push(`<polygon points="${outline.reduce((all, value, index) => (index % 2 ? all : [...all, `${num(value)},${num(outline[index + 1])}`]), []).join(' ')}" ${fill} stroke-linejoin="round"/>`);
  else parts.push(`<rect x="${num(g.x)}" y="${num(g.y)}" width="${num(g.widthPx)}" height="${num(g.depthPx)}" ${fill}${g.shape === 'rounded' ? ' rx="22"' : ''}/>`);
  if (g.shape === 'thrust') {
    const { x: tx, y: ty, width: tw, height: th } = thrustRectPx(g);
    parts.push(`<rect x="${num(tx)}" y="${num(ty)}" width="${num(tw)}" height="${num(th)}" ${fill}/>`);
    grow(tx, ty, tx + tw, ty + th);
  }
  if (g.showGrid) {
    const step = Math.max(1, (Number(scene.gridSpacing) || 5)) * g.scale;
    for (let x = step; x < g.widthPx; x += step) parts.push(`<line x1="${num(g.x + x)}" y1="${num(g.y)}" x2="${num(g.x + x)}" y2="${num(g.y + g.depthPx)}" stroke="#cbd5e1" stroke-width="0.75"/>`);
    for (let y = step; y < g.depthPx; y += step) parts.push(`<line x1="${num(g.x)}" y1="${num(g.y + y)}" x2="${num(g.x + g.widthPx)}" y2="${num(g.y + y)}" stroke="#cbd5e1" stroke-width="0.75"/>`);
  }
  if (g.showCenterLine) parts.push(`<line x1="${num(g.x + g.widthPx / 2)}" y1="${num(g.y)}" x2="${num(g.x + g.widthPx / 2)}" y2="${num(g.y + g.depthPx)}" stroke="#64748b" stroke-width="1" stroke-dasharray="8 5"/>`);

  // Zones and raised levels.
  for (const zone of scene.zones || []) {
    const c = zoneCentre(zone); const cx = g.x + c.x * g.scale; const cy = g.y + c.y * g.scale;
    const w = zone.width * g.scale; const h = zone.depth * g.scale;
    const raised = zone.height > 0;
    const paint = `fill="${esc(zone.color || '#c7d2fe')}" fill-opacity="${raised ? 0.55 : 0.28}" stroke="${raised ? '#4338ca' : '#6366f1'}" stroke-width="${raised ? 2 : 1}"${raised ? '' : ' stroke-dasharray="5 4"'}`;
    const outline = zoneLocalOutline(zone);
    const shape = outline
      ? `<polygon points="${outline.map(([px, py]) => `${num(px * g.scale)},${num(py * g.scale)}`).join(' ')}" ${paint}/>`
      : `<rect x="${num(-w / 2)}" y="${num(-h / 2)}" width="${num(w)}" height="${num(h)}"${zone.shape === 'rounded' ? ` rx="${num(Math.min(w, h) * 0.25)}"` : ''} ${paint}/>`;
    const label = `${zone.name || 'Zone'}${raised ? ` · +${zone.height} ${scene.unit}` : ''}`;
    parts.push(`<g transform="translate(${num(cx)} ${num(cy)}) rotate(${num(zone.rotation || 0)})">${shape}<g transform="rotate(${num(-(zone.rotation || 0))})"><text x="0" y="4" font-size="11" text-anchor="middle" fill="#4338ca" font-family="sans-serif">${esc(label)}</text></g></g>`);
  }

  // Audience seating.
  for (const section of scene.seating || []) {
    const layout = seatingLayout(section, scene, g);
    parts.push(`<rect x="${num(layout.box.x)}" y="${num(layout.box.y)}" width="${num(layout.box.width)}" height="${num(layout.box.height)}" fill="${section.kind === 'standing' ? '#fef3c7' : '#f1f5f9'}" stroke="#94a3b8" stroke-dasharray="4 3"/>`);
    for (const seat of layout.seats) parts.push(`<circle cx="${num(seat.x)}" cy="${num(seat.y)}" r="${num(layout.seatRadius)}" fill="#64748b"/>`);
    for (const table of layout.tables) {
      parts.push(`<circle cx="${num(table.x)}" cy="${num(table.y)}" r="${num(layout.tableRadius)}" fill="#cbd5e1" stroke="#64748b"/>`);
      for (let i = 0; i < table.seats; i += 1) {
        const angle = (i / table.seats) * Math.PI * 2;
        parts.push(`<circle cx="${num(table.x + Math.cos(angle) * layout.tableRadius * 1.45)}" cy="${num(table.y + Math.sin(angle) * layout.tableRadius * 1.45)}" r="${num(layout.tableRadius * 0.28)}" fill="#64748b"/>`);
      }
    }
    parts.push(`<text x="${num(layout.box.x + 4)}" y="${num(layout.box.y + 12)}" font-size="10" font-weight="bold" fill="#334155" font-family="sans-serif">${esc(`${section.name || 'Seating'} · ${sectionCapacity(section)}${section.kind === 'standing' ? ' standing' : ' seats'}`)}</text>`);
    grow(layout.box.x, layout.box.y, layout.box.x + layout.box.width, layout.box.y + layout.box.height);
  }

  // Dimensions and directions.
  const labels = sideLabels(g.audienceEdge);
  const text = (x, y, value, { size = 10, anchor = 'middle', weight = 'bold', color = '#0f172a' } = {}) => value ? `<text x="${num(x)}" y="${num(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}" font-family="sans-serif">${esc(value)}</text>` : '';
  parts.push(text(g.x + g.widthPx / 2, g.y - 20, `${g.width} ${scene.unit} WIDE`, { size: 11, color: '#475569' }));
  parts.push(text(g.x - 6, g.y + g.depthPx / 2, `${g.depth} ${scene.unit} DEEP`, { size: 10, anchor: 'end', color: '#475569' }));
  parts.push(text(g.x + g.widthPx / 2, g.y + 16, labels.top), text(g.x + g.widthPx / 2, g.y + g.depthPx - 8, labels.bottom));
  parts.push(text(g.x + 5, g.y + g.depthPx / 2 + 14, labels.left, { size: 9, anchor: 'start', color: '#64748b' }), text(g.x + g.widthPx - 5, g.y + g.depthPx / 2 + 14, labels.right, { size: 9, anchor: 'end', color: '#64748b' }));

  // Sketches.
  const arrowDefs = (scene.strokes || []).some((stroke) => stroke.kind === 'arrow') ? '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="context-stroke"/></marker></defs>' : '';
  for (const stroke of (scene.strokes || []).filter(isVisible)) {
    const points = [];
    for (let i = 0; i < stroke.points.length; i += 2) { points.push(`${num(stroke.points[i])},${num(stroke.points[i + 1])}`); grow(stroke.points[i], stroke.points[i + 1], stroke.points[i], stroke.points[i + 1]); }
    parts.push(`<polyline points="${points.join(' ')}" fill="none" stroke="${esc(stroke.color || '#1e293b')}" stroke-width="${num(stroke.strokeWidth || 2)}" stroke-linecap="round" stroke-linejoin="round"${stroke.kind === 'arrow' ? ' marker-end="url(#arrow)"' : ''}/>`);
  }

  // Icons (LED walls and trusses first, as line work, so they sit behind the gear).
  for (const element of (scene.elements || []).filter(isVisible).sort((a, b) => Number(isPlanStructure(b)) - Number(isPlanStructure(a)))) {
    const icon = icons[element.iconId];
    const linear = !!icon?.linearKind;
    const width = linear ? Math.max(40, element.width || LINEAR_DEFAULT_WIDTH) : Math.max(element.realWidth ? 8 : 20, element.realWidth ? element.realWidth * g.scale : element.width || ICON_SIZE * (element.scaleX || 1));
    const height = linear ? LINEAR_HEIGHT : Math.max(element.realDepth ? 8 : 20, element.realDepth ? element.realDepth * g.scale : element.height || ICON_SIZE * (element.scaleY || 1));
    const label = element.label || icon?.label || element.iconId || '';
    const rotation = element.rotation || 0;
    const labelY = linear ? LINEAR_HEIGHT / 2 + 12 : height / 2 + 12;
    // Reserve the turned footprint (not a circle round it), so one long item does not shrink the whole drawing.
    const turn = (rotation * Math.PI) / 180;
    const reachX = (Math.abs(width * Math.cos(turn)) + Math.abs(height * Math.sin(turn))) / 2 + 48;
    const reachY = (Math.abs(width * Math.sin(turn)) + Math.abs(height * Math.cos(turn))) / 2 + 24;
    grow(element.x - reachX, element.y - reachY, element.x + reachX, element.y + reachY);
    const body = isPlanStructure(element) ? structureSvg(element, pxPerFoot(scene)) : linear
      ? `<rect x="${num(-width / 2)}" y="${num(-height / 2)}" width="${num(width)}" height="${num(height)}" fill="#e2e8f0" stroke="#475569" stroke-width="1.5" rx="2"/>`
      : icon?.svg ? embedIcon(stagePlotPlanIcon(icon, element.iconId), width, height) : `<rect x="-20" y="-20" width="40" height="40" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2" rx="4"/>`;
    // The label and number stay upright however the icon is turned.
    const radians = (-rotation * Math.PI) / 180;
    const rot = (x, y) => [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)];
    const [lx, ly] = rot(0, labelY); const [nx, ny] = rot(width / 2 - 5, -height / 2 + 5);
    parts.push(`<g transform="translate(${num(element.x)} ${num(element.y)})"><g transform="rotate(${num(rotation)})">${body}</g>${text(lx, ly + 4, label, { size: 10, weight: 'normal', color: '#334155' })}`
      + `${elementNumbers[element.id] != null ? `<circle cx="${num(nx)}" cy="${num(ny)}" r="9" fill="#4f46e5" stroke="#fff" stroke-width="1.5"/>${text(nx, ny + 3.5, String(elementNumbers[element.id]), { size: 10, color: '#fff' })}` : ''}</g>`);
  }

  // Notes and free text.
  for (const note of (scene.annotations || []).filter(isVisible)) {
    const plain = stagePlotNotesToPlainText(note.text) || '';
    if (note.style === 'text') {
      parts.push(text(note.x, note.y + 14, plain, { size: 13, anchor: 'start', weight: 'normal', color: '#1e293b' }));
      grow(note.x, note.y, note.x + 160, note.y + 32);
    } else {
      const lines = wrapText(plain, 22).slice(0, 4);
      parts.push(`<rect x="${num(note.x)}" y="${num(note.y)}" width="${NOTE_WIDTH}" height="${NOTE_HEIGHT}" rx="4" fill="#fef9c3" stroke="#eab308"/>`);
      lines.forEach((line, index) => parts.push(text(note.x + 8, note.y + 18 + index * 13, line, { size: 11, anchor: 'start', weight: 'normal', color: '#1e293b' })));
      grow(note.x, note.y, note.x + NOTE_WIDTH, note.y + NOTE_HEIGHT);
    }
  }

  const margin = 24;
  const left = bounds.left - margin; const top = bounds.top - margin - (title ? 24 : 0);
  const width = bounds.right - bounds.left + margin * 2; const height = bounds.bottom - bounds.top + margin * 2 + (title ? 24 : 0);
  const heading = title ? text(left + width / 2, top + 22, title, { size: 16, color: '#0f172a' }) : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(left)} ${num(top)} ${num(width)} ${num(height)}" width="${Math.round(width)}" height="${Math.round(height)}">${title ? `<title>${esc(title)}</title>` : ''}${arrowDefs}<rect x="${num(left)}" y="${num(top)}" width="${num(width)}" height="${num(height)}" fill="#ffffff"/>${heading}${parts.join('')}</svg>`;
}
