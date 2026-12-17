import { stagePixelGeometry } from './canvasEngine/stageGeometry.js';

// Changeover between two pages of a plot (say Act 1 -> Act 2): what leaves the stage, what comes on and what moves,
// in the terms a stage crew uses. Elements are matched by what they are (icon and label), because each page has its
// own copies with their own ids; the nearest copy is paired first so identical items (two guitar amps) pair sensibly.

const MOVE_THRESHOLD_UNITS = 2;

// "Downstage left", "centre" and so on, from the performer's point of view facing the audience.
export function describeStagePosition(scene, element) {
  const geometry = stagePixelGeometry(scene);
  const u = (element.x - geometry.x) / Math.max(geometry.widthPx, 1);
  const v = (element.y - geometry.y) / Math.max(geometry.depthPx, 1);
  const third = (value) => (value < 1 / 3 ? 0 : value > 2 / 3 ? 2 : 1);
  const a = third(u); const b = third(v);
  let depth; let lateral;
  switch (geometry.audienceEdge) {
    case 'top': depth = ['downstage', 'centre', 'upstage'][b]; lateral = ['stage left', '', 'stage right'][a]; break;
    case 'left': depth = ['downstage', 'centre', 'upstage'][a]; lateral = ['stage right', '', 'stage left'][b]; break;
    case 'right': depth = ['upstage', 'centre', 'downstage'][a]; lateral = ['stage left', '', 'stage right'][b]; break;
    default: depth = ['upstage', 'centre', 'downstage'][b]; lateral = ['stage right', '', 'stage left'][a];
  }
  if (depth === 'centre' && !lateral) return 'centre stage';
  if (depth === 'centre') return lateral;
  return lateral ? `${depth} ${lateral.replace('stage ', '')}`.trim() : `${depth} centre`;
}

function distanceUnits(sceneA, sceneB, a, b) {
  const scaleA = Math.max(1, Number(sceneA.scalePxPerUnit) || 20);
  const geoA = stagePixelGeometry(sceneA); const geoB = stagePixelGeometry(sceneB);
  const ax = (a.x - geoA.x) / scaleA; const ay = (a.y - geoA.y) / scaleA;
  const bx = (b.x - geoB.x) / Math.max(1, Number(sceneB.scalePxPerUnit) || 20); const by = (b.y - geoB.y) / Math.max(1, Number(sceneB.scalePxPerUnit) || 20);
  return Math.hypot(ax - bx, ay - by);
}

const keyOf = (element, icons) => `${element.iconId}|${(element.label || icons?.[element.iconId]?.label || '').trim().toLowerCase()}`;
const nameOf = (element, icons) => (element.label || '').trim() || icons?.[element.iconId]?.label || element.iconId || 'Item';

export function diffStagePages(fromScene, toScene, icons = {}) {
  const from = fromScene?.elements || [];
  const to = toScene?.elements || [];
  const remaining = new Map();
  for (const element of to) {
    const key = keyOf(element, icons);
    remaining.set(key, [...(remaining.get(key) || []), element]);
  }
  const removed = []; const moved = []; const stays = [];
  for (const element of from) {
    const key = keyOf(element, icons);
    const candidates = remaining.get(key) || [];
    if (!candidates.length) { removed.push({ name: nameOf(element, icons), where: describeStagePosition(fromScene, element) }); continue; }
    let best = 0;
    candidates.forEach((candidate, index) => { if (distanceUnits(fromScene, toScene, element, candidate) < distanceUnits(fromScene, toScene, element, candidates[best])) best = index; });
    const [match] = candidates.splice(best, 1);
    const distance = distanceUnits(fromScene, toScene, element, match);
    const entry = { name: nameOf(element, icons), from: describeStagePosition(fromScene, element), to: describeStagePosition(toScene, match), distance: Math.round(distance * 10) / 10 };
    (distance >= MOVE_THRESHOLD_UNITS ? moved : stays).push(entry);
  }
  const added = [...remaining.values()].flat().map((element) => ({ name: nameOf(element, icons), where: describeStagePosition(toScene, element) }));
  return { removed, added, moved, stays };
}

// Plain-text version for the rider PDF and for copying into a message.
export function changeoverLines(diff, unit = 'ft') {
  return [
    ...diff.removed.map((item) => `Strike: ${item.name} (${item.where})`),
    ...diff.added.map((item) => `Set: ${item.name} (${item.where})`),
    ...diff.moved.map((item) => `Move: ${item.name} from ${item.from} to ${item.to} (${item.distance} ${unit})`),
  ];
}
