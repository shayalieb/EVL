// The numbers behind the tech pack PDF: which item gets which number on the plot, where power goes, who brings what,
// the drawing scale, and the plan and front views of each truss. Pure functions, shared with the tests.
import { stagePixelGeometry } from './canvasEngine/stageGeometry.js';
import { groupMonitorMixes } from './stagePlotMonitorMixes.js';
import { zoneCentre } from './canvasEngine/zoneShapes.js';
import { trussLayout, sectionsText, TRUSS_STRUCTURES } from './stagePlotTruss.js';

const UNIT_MM = { ft: 304.8, m: 1000, in: 25.4 };
export const DRAWING_SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
const POWER_ICON = /^power-(drop|strip|distro)/;

const round = (value) => Math.round(value * 10) / 10;

// Performer's directions, matching the labels drawn on the plot (performer faces the audience).
export function stagePosition(element, scene) {
  const g = stagePixelGeometry(scene);
  const x = (element.x - g.x) / g.scale; const y = (element.y - g.y) / g.scale;
  const width = g.widthPx / g.scale; const depth = g.depthPx / g.scale;
  const edge = g.audienceEdge || 'bottom';
  const [fromRight, fromFront] = edge === 'top' ? [width - x, y] : edge === 'left' ? [y, x] : edge === 'right' ? [depth - y, width - x] : [x, depth - y];
  const unit = scene.unit || 'ft';
  return `${round(fromRight)} ${unit} from stage right, ${round(fromFront)} ${unit} from the front edge`;
}

// A short, human zone instead of coordinates: "Downstage right", "On Drum Riser", "Off stage, stage left side".
const PRODUCTION_ICON = /^(truss|led-|pa-|line-array)/;
const STRUCTURE_ICON = /^(goalpost|truss-structure|stage-perimeter)/;
export function stageZone(element, scene) {
  const g = stagePixelGeometry(scene);
  const x = (element.x - g.x) / g.scale; const y = (element.y - g.y) / g.scale;
  const width = g.widthPx / g.scale; const depth = g.depthPx / g.scale;
  const edge = g.audienceEdge || 'bottom';
  const [fromRight, fromFront] = edge === 'top' ? [width - x, y] : edge === 'left' ? [y, x] : edge === 'right' ? [depth - y, width - x] : [x, depth - y];
  const sideOf = (f) => (f < 1 / 3 ? 'stage right' : f > 2 / 3 ? 'stage left' : 'center');
  if (fromRight < 0 || fromRight > width || fromFront < 0 || fromFront > depth) {
    if (fromFront < 0) return 'Off stage, in front of the stage';
    if (fromFront > depth) return 'Off stage, behind the stage';
    return `Off stage, ${fromRight < 0 ? 'stage right' : 'stage left'} side`;
  }
  const riser = (scene.zones || []).find((zone) => { const c = zoneCentre(zone); return zone.height > 0 && Math.abs(c.x - x) * 2 <= zone.width && Math.abs(c.y - y) * 2 <= zone.depth; });
  if (riser) return `On ${riser.name || 'riser'}`;
  const row = fromFront / depth < 1 / 3 ? 'Downstage' : fromFront / depth > 2 / 3 ? 'Upstage' : 'Mid stage';
  const side = sideOf(fromRight / width);
  return side === 'center' ? (row === 'Mid stage' ? 'Center stage' : `${row} center`) : `${row} ${side.replace('stage ', '')}`;
}

// Every placed item gets its own number, upstage to downstage then left to right, so the plot and its key agree.
export function plotItems(scene, icons = {}, channels = []) {
  const channelsByElement = new Map();
  for (const channel of channels) if (channel.elementId) channelsByElement.set(channel.elementId, [...(channelsByElement.get(channel.elementId) || []), channel.channelNumber]);
  const visible = new Set((scene.layers || []).filter((layer) => layer.visible !== false).map((layer) => layer.id));
  const unit = scene.unit || 'ft';
  return (scene.elements || [])
    .filter((element) => !element.layerId || !visible.size || visible.has(element.layerId))
    .sort((a, b) => Math.round(a.y / 20) - Math.round(b.y / 20) || a.x - b.x)
    .map((element, index) => ({
      id: element.id,
      number: index + 1,
      name: element.label || icons[element.iconId]?.label || element.iconId,
      size: element.realWidth && element.realDepth ? `${round(element.realWidth)} × ${round(element.realDepth)} ${unit}` : '',
      position: stagePosition(element, scene),
      zone: STRUCTURE_ICON.test(element.iconId || '') ? '' : stageZone(element, scene),
      exact: PRODUCTION_ICON.test(element.iconId || '') && !STRUCTURE_ICON.test(element.iconId || '') ? stagePosition(element, scene) : '',
      channels: (channelsByElement.get(element.id) || []).sort((a, b) => a - b).join(', '),
    }));
}

export const riserRows = (scene) => (scene.zones || []).filter((zone) => zone.height > 0).map((zone) => [zone.name || 'Riser', `${zone.width} × ${zone.depth} ${scene.unit || 'ft'}`, `+${zone.height} ${scene.unit || 'ft'}`]);

export function powerRows(scene, icons = {}, channels = []) {
  const drops = plotItems(scene, icons, channels).filter((item) => POWER_ICON.test((scene.elements || []).find((e) => e.id === item.id)?.iconId || ''))
    .map((item) => [`#${item.number} ${item.name}`, item.position]);
  const needs = channels.filter((c) => c.powerNeeded || c.powerDetails).sort((a, b) => a.channelNumber - b.channelNumber)
    .map((c) => [`Ch ${c.channelNumber} ${c.source || ''}`.trim(), [c.musicianName, c.powerDetails].filter(Boolean).join(' · ') || 'Power needed']);
  return { drops, needs };
}

export const BACKLINE_GROUPS = [['venue', 'Venue provides'], ['band', 'Artist brings'], ['rental', 'Rental'], ['', 'To be decided']];

export function backlineGroups(items = []) {
  return BACKLINE_GROUPS.map(([key, title]) => ({ title, items: items.filter((item) => (['venue', 'band', 'rental'].includes(item.providedBy) ? item.providedBy : '') === key) })).filter((group) => group.items.length);
}

// The largest standard scale (1:n) at which a drawing `widthPx` × `heightPx` of the plot fits the box on paper.
export function drawingScale({ widthPx, heightPx, pxPerUnit, unit = 'ft', maxWidthMm, maxHeightMm }) {
  const realMm = (px) => (px / pxPerUnit) * (UNIT_MM[unit] || UNIT_MM.ft);
  const needed = Math.max(realMm(widthPx) / maxWidthMm, realMm(heightPx) / maxHeightMm);
  const ratio = DRAWING_SCALES.find((value) => value >= needed) || Math.ceil(needed / 100) * 100;
  return { ratio, widthMm: realMm(widthPx) / ratio, heightMm: realMm(heightPx) / ratio };
}

// Plan (from above) and front elevation (from the audience) of each truss, in feet, with its parts list.
export function trussSheets(scene) {
  return (scene.elements || []).filter((element) => element.iconId === 'truss-structure').map((element) => {
    const layout = trussLayout(element.truss);
    const { bom, cfg, type } = layout;
    const plan = layout.runs.filter((r) => r.kind !== 'tower').map((r) => [[r.a[0], r.a[2]], [r.b[0], r.b[2]]]);
    const front = layout.runs.map((r) => [[r.a[0], r.a[1]], [r.b[0], r.b[1]]]);
    const hoistRows = layout.hoists.length ? [['Chain hoists', `${bom.hoists} × ${bom.hoistTon} ton (about ${layout.perHoistLb} lb each)`]] : [];
    return {
      title: element.label || TRUSS_STRUCTURES.find((s) => s.id === cfg.structure)?.label || 'Truss',
      plan,
      planPoints: layout.bases.map((b) => [b.x, b.z]),
      front,
      width: round(layout.width),
      depth: round(layout.depth),
      height: round(cfg.height),
      parts: [
        ['Truss type', type.label],
        ['Straight sections', sectionsText(bom.sections)],
        ...(bom.curvedSegments ? [['Curved segments', `${bom.curvedSegments} × ${bom.curvedSegmentLength} ft, radius ${bom.curvedRadius} ft`]] : []),
        ['Corner blocks', String(bom.cornerBlocks)],
        ['Base plates', String(bom.basePlates)],
        ...hoistRows,
        ...(layout.hangs.length ? [['Hung equipment', `${layout.hangs.length} items, about ${Math.round(layout.hungLb)} lb`]] : []),
        ['Total truss', `${bom.trussFeet} ft, about ${bom.weightLb} lb`],
      ],
      warnings: layout.warnings,
    };
  });
}

// The key printed under the plot: one row per kind of item (duplicates merged, with a count), a zone not coordinates,
// exact distances only for production gear, and the numbers that point at the drawing.
export function keyRows(items) {
  const groups = new Map();
  for (const item of items) {
    const id = `${item.name}|${item.size}|${item.channels}`;
    groups.set(id, [...(groups.get(id) || []), item]);
  }
  return [...groups.values()].map((group) => {
    const first = group[0];
    const zones = [...new Set(group.map((item) => item.zone).filter(Boolean))];
    const where = zones.join(' · ') + (first.exact && group.length === 1 ? `${zones.length ? ' — ' : ''}${first.exact}` : '');
    return [group.map((item) => item.number).join(', '), group.length > 1 ? `${first.name} ×${group.length}` : first.name, first.size, where, first.channels];
  });
}

// The one-glance summary at the top of a rider: the numbers a production manager looks for first, what the venue is
// being asked to supply, and what is still open. Built only from what is already filled in, so nothing is invented.
export function riderSummary({ stagePlot = {}, event = {} } = {}) {
  const pages = (stagePlot.pages || []).slice().sort((a, b) => a.order - b.order);
  const channels = stagePlot.channels || [];
  const backline = stagePlot.backlineItems || [];
  const first = pages[0]?.scene || {};
  const unit = first.unit || 'ft';
  const people = new Set(channels.map((c) => (c.musicianName || '').trim().toLowerCase()).filter(Boolean)).size;
  const mixes = groupMonitorMixes(channels).length;
  const powerNeeds = channels.filter((c) => c.powerNeeded || c.powerDetails).length;
  const qty = (list) => list.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  const by = (who) => backline.filter((item) => item.providedBy === who);
  const venueNeeds = [
    ...by('venue').map((item) => `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.item}`),
    ...(mixes ? [`${mixes} monitor mix${mixes === 1 ? '' : 'es'} (see Monitor Mixes)`] : []),
    ...(powerNeeds ? [`Power at ${powerNeeds} position${powerNeeds === 1 ? '' : 's'} on stage`] : []),
  ];
  const glance = [
    ...(first.stage?.width && first.stage?.depth ? [['Stage needed', `${first.stage.width} × ${first.stage.depth} ${unit}${pages.length > 1 ? ` (first of ${pages.length} plots)` : ''}`]] : []),
    ...(people ? [['People on stage', String(people)]] : []),
    ...(channels.length ? [['Input channels', String(channels.length)]] : []),
    ...(mixes ? [['Monitor mixes', String(mixes)]] : []),
    ...(backline.length ? [['Backline', `${qty(by('band'))} items artist brings · ${qty(by('venue'))} from venue · ${qty(by('rental'))} rental${by('').length || backline.some((i) => !['band', 'venue', 'rental'].includes(i.providedBy)) ? ' · some undecided' : ''}`]] : []),
  ];
  const toConfirm = [];
  const undecided = backline.filter((item) => !['band', 'venue', 'rental'].includes(item.providedBy));
  if (undecided.length) toConfirm.push(`Who supplies: ${undecided.map((item) => item.item).slice(0, 6).join(', ')}${undecided.length > 6 ? ` and ${undecided.length - 6} more` : ''}`);
  if (channels.some((c) => !c.source)) toConfirm.push('Some input channels have no source named');
  if (!event?.venue?.loadInInfo) toConfirm.push('Load-in time and location');
  if (!event?.venue?.contactName && !event?.venue?.contactPhone) toConfirm.push('Venue production contact');
  if (channels.some((c) => c.powerNeeded || c.powerDetails) && !stagePlot.riderNotes?.power) toConfirm.push('Power: what is needed at each position (Rider details)');
  if (!(event?.schedule || []).some((item) => item.time || item.name)) toConfirm.push('Run of show for the day');
  if (channels.length && !stagePlot.advancing?.inputs) toConfirm.push('Input list confirmed by the venue');
  return { glance, venueNeeds, toConfirm };
}
