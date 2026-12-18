import { isSystemElement } from './plotGroups.js';
import { isPlanStructure, ledPlan, pxPerFoot, trussPlan } from '../stagePlotStructurePlan.js';

// Keeps production systems (PA, LED walls, truss, lighting) from sitting on top of each other. Each item is reduced to
// the turned rectangles it really covers (a perimeter truss is its runs and towers, not the whole stage), and an item
// that overlaps another is moved to the nearest clear spot. Band gear is never moved by this.

const ICON_SIZE = 56;
const CLEARANCE_FT = 0.4; // air left between two systems
const STEP_FT = 0.25;
const REACH_FT = 80;

const rad = (deg) => ((Number(deg) || 0) * Math.PI) / 180;

function rotate(x, y, angle) {
  return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
}

// A turned rectangle: centre, half sizes, and turn (radians). Local parts are relative to the element centre and turned with it.
function box(element, lx, ly, hw, hh, localAngle = 0) {
  const turn = rad(element.rotation);
  const [dx, dy] = rotate(lx, ly, turn);
  return { cx: element.x + dx, cy: element.y + dy, hw, hh, a: turn + localAngle };
}

function segmentBoxes(element, points, thick) {
  const boxes = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [x1, y1] = points[i]; const [x2, y2] = points[i + 1];
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 0.01) continue;
    boxes.push(box(element, (x1 + x2) / 2, (y1 + y2) / 2, length / 2 + thick / 4, thick / 2, Math.atan2(y2 - y1, x2 - x1)));
  }
  return boxes;
}

// Every rectangle an element covers, in canvas pixels.
export function footprintBoxes(element, scene, icons = {}) {
  const ppf = pxPerFoot(scene);
  const unitScale = scene.scalePxPerUnit || 20;
  if (isPlanStructure(element)) {
    if (element.iconId === 'led-wall') {
      const plan = ledPlan(element.led, ppf);
      const thick = Math.max(plan.thick, (element.realDepth || 0) * unitScale);
      if (plan.kind === 'arc') return segmentBoxes(element, plan.points, thick);
      return [box(element, 0, 0, plan.width / 2, thick / 2)];
    }
    const plan = trussPlan(element.truss, ppf);
    const half = Math.max(plan.width, 4) / 2;
    return [
      ...plan.lines.flatMap((line) => segmentBoxes(element, [[line.x1, line.y1], [line.x2, line.y2]], half * 2)),
      ...plan.towers.map((tower) => box(element, tower.x, tower.y, ppf, ppf)),
    ];
  }
  if (icons[element.iconId]?.linearKind) return [];
  const w = Math.max(element.realWidth ? 8 : 20, element.realWidth ? element.realWidth * unitScale : element.width || ICON_SIZE * (element.scaleX || 1));
  const h = Math.max(element.realDepth ? 8 : 20, element.realDepth ? element.realDepth * unitScale : element.height || ICON_SIZE * (element.scaleY || 1));
  return [box(element, 0, 0, w / 2, h / 2)];
}

function corners(b) {
  const c = Math.cos(b.a); const s = Math.sin(b.a);
  return [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].map(([x, y]) => [b.cx + x * c - y * s, b.cy + x * s + y * c]);
}

// Separating-axis test, with `gap` pixels of clearance required between the two.
export function boxesOverlap(a, b, gap = 0) {
  const pa = corners({ ...a, hw: a.hw + gap / 2, hh: a.hh + gap / 2 }); const pb = corners({ ...b, hw: b.hw + gap / 2, hh: b.hh + gap / 2 });
  for (const shape of [a, b]) {
    for (const angle of [shape.a, shape.a + Math.PI / 2]) {
      const ax = Math.cos(angle); const ay = Math.sin(angle);
      const project = (points) => points.reduce(([lo, hi], [x, y]) => { const v = x * ax + y * ay; return [Math.min(lo, v), Math.max(hi, v)]; }, [Infinity, -Infinity]);
      const [aLo, aHi] = project(pa); const [bLo, bHi] = project(pb);
      if (aHi <= bLo || bHi <= aLo) return false;
    }
  }
  return true;
}

const hits = (mine, theirs, gap) => mine.some((m) => theirs.some((t) => boxesOverlap(m, t, gap)));

// Directions to try at each distance: the four straight ones first, then the diagonals, then in-between.
const DIRECTIONS = [0, 90, 180, 270, 45, 135, 225, 315, 22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((deg) => [Math.cos(rad(deg)), Math.sin(rad(deg))]);

function stageBounds(scene) {
  const stage = scene.stage || {};
  const scale = scene.scalePxPerUnit || 20;
  return { x: stage.x || 0, y: stage.y || 0, w: (stage.width || 0) * scale, d: (stage.depth || 0) * scale };
}
const insideStage = (bounds, x, y) => x >= bounds.x && x <= bounds.x + bounds.w && y >= bounds.y && y <= bounds.y + bounds.d;

// The nearest offset (px) that clears every obstacle. Gear that stands beside the stage is never moved onto it.
function nearestClear(element, mine, obstacles, scene) {
  const ppf = pxPerFoot(scene);
  const gap = CLEARANCE_FT * ppf;
  const bounds = stageBounds(scene);
  const onStage = insideStage(bounds, element.x, element.y);
  const shifted = (dx, dy) => mine.map((b) => ({ ...b, cx: b.cx + dx, cy: b.cy + dy }));
  for (let distance = STEP_FT * ppf; distance <= REACH_FT * ppf; distance += STEP_FT * ppf) {
    for (const [ux, uy] of DIRECTIONS) {
      const dx = ux * distance; const dy = uy * distance;
      if (!onStage && insideStage(bounds, element.x + dx, element.y + dy)) continue; // gear beside the stage does not move onto it
      if (!hits(shifted(dx, dy), obstacles, gap)) return { dx, dy, distance };
    }
  }
  return null;
}

const nameOf = (element, icons) => (element.label || icons[element.iconId]?.label || 'Item').trim();

// Moves the given systems (and anything they land on) clear of other systems. A truss structure holds its place and the
// LED walls and PA around it move instead. Returns the new elements and a list of what moved and why.
export function resolveOverlaps(scene, movingIds, icons = {}) {
  let elements = scene.elements;
  const moves = [];
  const ppf = pxPerFoot(scene);
  const systems = () => elements.filter((e) => isSystemElement(e, icons[e.iconId]));
  const settle = (id, pinned = new Set()) => {
    const element = elements.find((e) => e.id === id);
    if (!element || !isSystemElement(element, icons[element.iconId])) return;
    const mine = footprintBoxes(element, scene, icons);
    const others = systems().filter((e) => e.id !== id);
    const touching = others.filter((o) => hits(mine, footprintBoxes(o, scene, icons), CLEARANCE_FT * ppf));
    if (!touching.length) return;
    // A truss does not move for an LED wall or a PA: they move off it. (Two trusses on each other: the one being placed moves.)
    if (element.iconId === 'truss-structure') {
      const loose = touching.filter((o) => o.iconId !== 'truss-structure' && !pinned.has(o.id));
      loose.forEach((o) => settle(o.id, new Set([...pinned, id])));
      if (touching.every((o) => o.iconId !== 'truss-structure')) return;
    }
    const obstacles = others.flatMap((o) => footprintBoxes(o, scene, icons));
    const fit = nearestClear(element, mine, obstacles, scene);
    if (!fit) return;
    elements = elements.map((e) => (e.id === id ? { ...e, x: e.x + fit.dx, y: e.y + fit.dy } : e));
    moves.push({ id, name: nameOf(element, icons), feet: Math.round((fit.distance / ppf) * 10) / 10, clearedOf: [...new Set(touching.map((o) => nameOf(o, icons)))] });
  };
  for (const id of movingIds) settle(id);
  return { elements, moves };
}

export const describeMoves = (moves) => moves.map((m) => `${m.name} moved ${m.feet} ft to clear ${m.clearedOf.join(', ')}`).join('. ');
