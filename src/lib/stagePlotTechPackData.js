// The numbers behind the tech pack PDF: which item gets which number on the plot, where power goes, who brings what,
// the drawing scale, and the plan and front views of each truss. Pure functions, shared with the tests.
import { stagePixelGeometry } from './canvasEngine/stageGeometry.js';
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
