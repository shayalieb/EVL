// 3D models for the line-array / subwoofer / stacking icons (see canvasEngine/paIcons.js). Each icon has a small
// recipe: layers stacked from the floor up (or hung from the top down for a flown array), plus an optional base.
// Cabinets are drawn properly: wedge-shaped array boxes that splay as the array curves, subs with cones, ports,
// horn mouths and handles, rigging plates, hang bars and chains.

import { hungLineCabinets } from './stagePlotPa.js';

const P = { body: '#1f2937', ink: '#0b1220', grille: '#374151', steel: '#94a3b8', chrome: '#cbd5e1', trim: '#475569', cone: '#0f172a', ring: '#64748b', cap: '#475569', red: '#b91c1c', green: '#16a34a' };
const rot90 = [Math.PI / 2, 0, 0];

// A front-facing speaker cone: surround ring, dark cone, dust cap.
export function driver(k, r, x, y, z) {
  const put = (radius, thick, color, dz) => k.cyl(radius, radius, thick, color, x, y - thick / 2, z + dz, rot90, 28);
  put(r, 0.04, P.ring, 0); put(r * 0.84, 0.06, P.cone, 0.004); put(r * 0.3, 0.08, P.cap, 0.008);
}

// A subwoofer cabinet: body, trim rails, front baffle, `n` cones, side handles, and a feature per type.
export function subCabinet(k, w, h, d, x, y, z, { n = 1, feature = '' } = {}) {
  k.box(w, h, d, P.body, x, y, z);
  k.box(w + 0.03, 0.06, d + 0.03, P.trim, x, y, z); k.box(w + 0.03, 0.06, d + 0.03, P.trim, x, y + h - 0.06, z);
  for (const side of [-1, 1]) {
    k.box(0.05, 0.1, Math.min(0.9, d * 0.4), P.chrome, x + side * (w / 2 + 0.02), y + h * 0.62, z);
    k.box(0.05, 0.1, Math.min(0.9, d * 0.4), P.chrome, x + side * (w / 2 + 0.02), y + h * 0.3, z);
    k.box(0.1, h * 0.9, 0.1, P.trim, x + side * (w / 2 - 0.04), y + h * 0.05, z + d / 2 + 0.02);
  }
  const front = z + d / 2;
  k.box(w * 0.92, h * 0.86, 0.05, P.grille, x, y + h * 0.07, front + 0.015);
  if (feature === 'horn') {
    k.box(w * 0.78, h * 0.78, 0.05, P.ink, x, y + h * 0.11, front + 0.045);
    for (let i = 0; i < 3; i += 1) k.box(w * (0.66 - i * 0.18), h * (0.12), 0.05, P.grille, x, y + h * (0.2 + i * 0.22), front + 0.08);
    return;
  }
  const pitch = feature === 'port' ? 0.62 : 1;
  const r = Math.min(h * (feature === 'infra' ? 0.44 : 0.4), (w * 0.9 * pitch) / (2 * n) * 0.92);
  for (let i = 0; i < n; i += 1) driver(k, r, x + ((i + 0.5) / n - 0.5) * w * 0.9 * pitch - (feature === 'port' ? w * 0.12 : 0), y + h / 2, front + 0.04);
  if (feature === 'port') for (let i = 0; i < 2; i += 1) k.box(w * 0.07, h * 0.6, 0.06, P.ink, x + w * 0.28 + i * w * 0.14, y + h * 0.2, front + 0.05);
  if (feature === 'active') {
    k.box(w * 0.6, h * 0.14, 0.06, P.steel, x, y + h * 0.04, front + 0.05);
    for (let i = 0; i < 3; i += 1) k.cyl(0.05, 0.05, 0.05, i === 2 ? P.green : P.ink, x - w * 0.16 + i * w * 0.16, y + h * 0.1 - 0.025, front + 0.095, rot90, 12);
  }
  if (feature === 'cardioid') {
    const rear = z - d / 2;
    k.box(w * 0.92, h * 0.86, 0.05, P.grille, x, y + h * 0.07, rear - 0.015);
    for (let i = 0; i < n; i += 1) k.cyl(r, r, 0.04, P.ring, x + ((i + 0.5) / n - 0.5) * w * 0.9, y + h / 2 - 0.02, rear - 0.04, rot90, 28);
  }
}

// One line-array module: a wedge (taller at the front) with a horn slot, two low-frequency cones and rigging plates.
// Built around its own centre, then tilted (front down for a hung array) as one piece.
export function lineModule(k, w, h, d, x, yc, z, tilt) {
  const T = k.T; const f = k.f;
  const before = k.group.children.length;
  const sh = new T.Shape();
  sh.moveTo(-d / 2 * f, -h / 2 * f); sh.lineTo(-d / 2 * f, h / 2 * f); sh.lineTo(d / 2 * f, h * 0.36 * f); sh.lineTo(d / 2 * f, -h * 0.36 * f); sh.closePath();
  const geometry = new T.ExtrudeGeometry(sh, { depth: w * f, bevelEnabled: false });
  geometry.rotateY(Math.PI / 2); geometry.translate(-(w * f) / 2, 0, 0);
  k.group.add(new T.Mesh(geometry, k.mat(P.body)));
  const front = d / 2;
  k.box(w * 0.96, h * 0.88, 0.03, P.grille, 0, -h * 0.44, front + 0.012);
  k.box(w * 0.4, h * 0.46, 0.04, P.ink, 0, -h * 0.23, front + 0.03);
  k.box(w * 0.4, h * 0.06, 0.05, P.steel, 0, -h * 0.03, front + 0.04);
  for (const side of [-1, 1]) {
    driver(k, Math.min(h * 0.3, w * 0.17), side * w * 0.33, 0, front + 0.02);
    k.box(0.03, h * 0.9, d * 0.55, P.chrome, side * (w / 2 + 0.015), -h * 0.45, 0);
  }
  const group = new T.Group();
  for (const part of k.group.children.slice(before)) group.add(part);
  group.name = 'line-array-cabinet';
  group.position.set(x * f, yc * f, z * f); group.rotation.x = tilt;
  k.group.add(group);
}

// A point-source top: a trapezoid-faced two-way box with a horn and a woofer, or a tall column (stick) array.
export function topCabinet(k, w, h, d, x, y, z) {
  if (h > 4 && w < 1.2) {
    k.box(w, h, d, P.body, x, y, z); k.box(w * 0.86, h * 0.94, 0.04, P.grille, x, y + h * 0.03, z + d / 2 + 0.02);
    for (let i = 0; i < 8; i += 1) driver(k, w * 0.2, x, y + h * ((i + 0.5) / 8), z + d / 2 + 0.05);
    k.box(w * 1.4, 0.08, d * 1.3, P.trim, x, y, z); return;
  }
  k.box(w, h, d, P.body, x, y, z);
  k.box(w + 0.03, 0.06, d + 0.03, P.trim, x, y, z); k.box(w + 0.03, 0.06, d + 0.03, P.trim, x, y + h - 0.06, z);
  k.box(w * 0.92, h * 0.88, 0.05, P.grille, x, y + h * 0.06, z + d / 2 + 0.015);
  driver(k, Math.min(w * 0.36, h * 0.2), x, y + h * 0.3, z + d / 2 + 0.04);
  k.box(w * 0.5, h * 0.26, 0.12, P.ink, x, y + h * 0.58, z + d / 2 + 0.06);
  k.box(w * 0.5, h * 0.05, 0.13, P.steel, x, y + h * 0.7, z + d / 2 + 0.07);
  for (const side of [-1, 1]) k.box(0.05, 0.1, Math.min(0.7, d * 0.4), P.chrome, x + side * (w / 2 + 0.02), y + h * 0.55, z);
}

const CURVES = { c: (i) => i * 0.045, j: (i) => i * i * 0.012 + i * 0.01, k: (i) => i * 0.07, g: (i) => -0.02 - i * 0.015 };

// Stacks `n` line modules from `cursor`, up (dir 1) or hanging down (dir -1). Returns the new cursor.
function lineLayer(k, o, cursor, dir, zacc) {
  const curve = CURVES[o.curve] || CURVES.c;
  if (dir < 0) {
    const layout = hungLineCabinets(o, o.n, cursor, (i) => Math.max(0, curve(i)), zacc);
    for (const b of layout.boxes) lineModule(k, b.w, b.h, b.d, b.x, b.y + b.h / 2, b.z, b.tilt);
    return { cursor: layout.bottom, zacc: layout.z };
  }
  let c = cursor;
  for (let i = 0; i < o.n; i += 1) {
    const tilt = curve(i);
    const rise = o.h * Math.cos(tilt);
    lineModule(k, o.w, o.h, o.d, 0, c + rise / 2, zacc, tilt);
    c += rise;
  }
  return { cursor: c, zacc };
}

const layerHeight = (layer) => {
  const [kind, o] = layer;
  if (kind === 'sub') return (o.rows || 1) * o.h;
  if (kind === 'line') return o.n * o.h * 0.97;
  if (kind === 'column') return o.h;
  if (kind === 'bar') return 0.3;
  if (kind === 'pole') return 2.2 + (o.h || 1.6);
  return 0;
};

function baseFor(k, kind, w, d) {
  if (kind === 'plate') { k.box(w + 0.6, 0.14, d + 0.5, P.steel, 0, 0, 0); return 0.14; }
  if (kind === 'dolly') {
    k.box(w + 0.2, 0.14, d + 0.1, P.trim, 0, 0.3, 0);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.16, 0.16, 0.12, P.ink, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.15), [0, 0, Math.PI / 2], 16);
    k.box(0.08, 1.2, 0.08, P.chrome, w / 2 + 0.05, 0.3, -d / 2); k.box(w * 0.5, 0.08, 0.08, P.chrome, w / 4 + 0.05, 1.5, -d / 2);
    return 0.44;
  }
  if (kind === 'cart') {
    k.box(w + 0.3, 0.16, d + 0.3, P.trim, 0, 0.34, 0);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.17, 0.17, 0.12, P.ink, sx * (w / 2), 0, sz * (d / 2), [0, 0, Math.PI / 2], 16);
    for (const sx of [-1, 1]) k.box(0.06, 1.5, 0.06, P.chrome, sx * (w / 2 + 0.1), 0.5, -d / 2);
    k.box(w + 0.3, 0.06, 0.06, P.chrome, 0, 1.95, -d / 2);
    return 0.5;
  }
  if (kind === 'outriggers') {
    for (const sx of [-1, 1]) { k.box(1.5, 0.12, 0.35, P.steel, sx * (w / 2 + 0.7), 0, 0); k.box(0.14, 0.14, 0.5, P.red, sx * (w / 2 + 1.4), 0, 0); }
    return 0;
  }
  return 0;
}

// Frames drawn around the stack: a stacking cage, an A-frame, a tower.
function frameFor(k, kind, w, d, height) {
  const post = (x, z, h, y = 0) => k.box(0.1, h, 0.1, P.steel, x, y, z);
  if (kind === 'cage') { for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * (w / 2 + 0.08), sz * (d / 2 + 0.08), height + 0.2); k.box(w + 0.3, 0.1, d + 0.3, P.steel, 0, height + 0.2, 0); k.box(w + 0.3, 0.1, d + 0.3, P.steel, 0, 0, 0); }
  if (kind === 'tower') { for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * (w / 2 + 0.1), sz * (d / 2 + 0.1), height + 0.3); for (let y = 0.4; y < height + 0.3; y += 1.1) { k.box(w + 0.3, 0.06, 0.06, P.trim, 0, y, d / 2 + 0.1); k.box(w + 0.3, 0.06, 0.06, P.trim, 0, y, -d / 2 - 0.1); } k.box(w + 0.6, 0.14, d + 0.6, P.steel, 0, 0, 0); }
  if (kind === 'aframe') { for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), 2.2); k.box(w + 0.2, 0.1, d + 0.2, P.steel, 0, 2.2, 0); k.box(w + 0.2, 0.1, 0.1, P.trim, 0, 1.1, d / 2 - 0.1); k.box(w + 0.2, 0.1, 0.1, P.trim, 0, 1.1, -d / 2 + 0.1); }
}

const SUB = (w, h, d, n = 1, feature = '') => ['sub', { w, h, d, n, feature }];
const SUBS = (cols, rows, w, h, d, n = 1) => ['sub', { cols, rows, w, h, d, n }];
const LINE = (n, w, h, d, curve = 'c') => ['line', { n, w, h, d, curve }];
const sub1 = (w, h, d, n, feature) => ({ layers: [SUB(w, h, d, n, feature)] });

export const PA_SHEET_RECIPES = {
  'pa-large-flown-array': { flown: true, layers: [LINE(8, 2.4, 0.95, 1.6, 'c')] },
  'pa-compact-line-array': { flown: true, layers: [LINE(6, 1.9, 0.65, 1.1, 'c')] },
  'pa-j-curve-array': { flown: true, layers: [LINE(8, 2.3, 0.95, 1.6, 'j')] },
  'pa-flown-array-top-sub': { flown: true, layers: [SUB(2.4, 1.6, 2, 2), LINE(3, 2.4, 0.95, 1.6, 'c')] },
  'pa-flown-subwoofer-array': { flown: true, layers: [SUBS(1, 4, 4.2, 1.5, 2.5, 2)] },
  'pa-constant-curvature-array': { flown: true, layers: [LINE(8, 2.3, 0.95, 1.6, 'k')] },
  'pa-line-array-module': { layers: [LINE(1, 2.3, 0.95, 1.6, 'g')], lift: 0 },
  'pa-column-array': { layers: [['column', { w: 0.7, h: 5.5, d: 0.9, n: 8 }]] },
  'pa-horizontal-line-array': { layers: [SUBS(5, 1, 1, 1.3, 1, 1)] },
  'pa-line-array-flybar': { flown: true, layers: [['bar', { w: 3 }]] },
  'pa-array-ground-frame': { frame: 'aframe', frameSize: [2.4, 1.8], lift: 2.3, layers: [LINE(3, 2.2, 0.9, 1.6, 'g')] },
  'pa-side-fill-line-array-hang': { flown: true, layers: [LINE(4, 1.9, 0.85, 1.1, 'c')] },
  'pa-delay-array-hang': { flown: true, layers: [LINE(3, 1.9, 0.75, 1.1, 'c')] },
  'pa-sub-dual-18': sub1(4.2, 2, 2.5, 2), 'pa-sub-single-18': sub1(2.1, 2, 2.4, 1), 'pa-sub-dual-15': sub1(3.6, 1.8, 2, 2), 'pa-sub-single-15': sub1(1.8, 1.8, 2, 1),
  'pa-sub-21': sub1(2.4, 2.4, 2.8, 1), 'pa-sub-cardioid': sub1(4.2, 2, 3.4, 2, 'cardioid'), 'pa-sub-folded-horn': sub1(3, 3, 3, 1, 'horn'),
  'pa-sub-infra': sub1(3, 3.6, 3.6, 1, 'infra'), 'pa-sub-bandpass': sub1(2.4, 2.2, 2.4, 1, 'port'), 'pa-sub-compact-12': sub1(1.5, 1.4, 1.5, 1),
  'pa-sub-active': sub1(2.1, 2.2, 2.4, 1, 'active'),
  'pa-stack-sub-2-array': { layers: [SUB(2.1, 2, 2.2), LINE(2, 1.9, 1, 1.5, 'g')] },
  'pa-stack-sub-4-array': { layers: [SUB(2.1, 2, 2.2), LINE(4, 1.9, 0.8, 1.4, 'g')] },
  'pa-stack-dual-subs-3': { layers: [SUBS(2, 1, 2.1, 2, 2.4), LINE(3, 2.4, 0.9, 1.5, 'g')] },
  'pa-stack-base-plate': { base: 'plate', layers: [SUB(2.1, 2, 2.2), LINE(2, 1.9, 1, 1.5, 'g')] },
  'pa-sub-stacking-frame': { frame: 'cage', layers: [SUBS(1, 2, 4.2, 2, 2.5, 2)] },
  'pa-stack-outriggers': { base: 'outriggers', layers: [SUB(2.1, 2, 2.2), LINE(3, 1.9, 0.95, 1.5, 'g')] },
  'pa-sub-cardioid-stack': { layout: 'cardioidStack', cab: [2.1, 2, 2.4] },
  'pa-sub-horizontal-stack': { layers: [SUBS(3, 1, 2.1, 2, 2.4)] },
  'pa-sub-vertical-stack': { layers: [SUBS(1, 3, 2.1, 2, 2.4)] },
  'pa-sub-quad-cluster': { layers: [SUBS(2, 2, 2.1, 2, 2.4)] },
  'pa-sub-end-fire': { layout: 'depth', count: 4, gap: 0.5, cab: [2.1, 2, 2.4] },
  'pa-sub-broadside': { layers: [SUBS(4, 1, 2.1, 2, 2.4)], colGap: 0.3 },
  'pa-sub-gradient': { layout: 'depth', count: 3, gap: 0.8, cab: [2.1, 2, 2.4] },
  'pa-sub-stack-flybar-base': { base: 'plate', layers: [SUBS(1, 2, 4.2, 2, 2.5, 2)] },
  'pa-pole-top-on-sub': { layers: [SUB(2.4, 2, 2.4, 1), ['pole', { count: 1, w: 1.8 }]] },
  'pa-dual-pole-tops': { layers: [SUB(4.2, 2, 2.5, 2), ['pole', { count: 2, w: 1.8 }]] },
  'pa-front-fill-lip-stack': { layout: 'arc', count: 3, radius: 0, cab: [1.1, 1, 1] },
  'pa-stage-apron-fill': { layout: 'arc', count: 5, radius: 7, cab: [1, 1, 1] },
  'pa-drum-fill-stack': { layers: [SUB(2.1, 1.6, 2.2), LINE(1, 1.8, 1.2, 1.3, 'g')] },
  'pa-side-fill-stack': { layers: [SUB(2.1, 2, 2.2), LINE(2, 1.9, 1, 1.5, 'g')] },
  'pa-ground-stack-line-array': { layers: [SUB(4.2, 2, 2.5, 2), LINE(4, 2.2, 1.1, 1.5, 'j')] },
  'pa-sub-transport-dolly': { base: 'dolly', layers: [SUB(2.1, 2, 2.4, 1)] },
  'pa-stacking-skid-cart': { base: 'cart', layers: [SUBS(2, 1, 2.1, 1.8, 2.4)] },
  'pa-delay-tower-stack': { frame: 'tower', frameSize: [1.9, 1.2], lift: 0.2, layers: [LINE(3, 1.9, 1, 1.2, 'g')] },
};

export function buildPaSheetModel(k, s) {
  const recipe = PA_SHEET_RECIPES[s.iconId]; if (!recipe) return;
  const layers = recipe.layers || [];

  if (recipe.layout === 'depth') {
    const [w, h, d] = recipe.cab; const n = recipe.count;
    for (let i = 0; i < n; i += 1) { const shrink = recipe.gap > 0.6 ? 1 - i * 0.18 : 1; subCabinet(k, w * shrink, h * shrink, d, 0, 0, (i - (n - 1) / 2) * (d + recipe.gap), { n: 1 }); }
    return;
  }
  if (recipe.layout === 'cardioidStack') {
    const [w, h, d] = recipe.cab;
    for (const sx of [-1, 1]) subCabinet(k, w, h, d, sx * (w / 2 + 0.05), 0, d * 0.6, { n: 1 });
    const rear = new k.T.Group(); const before = k.group.children.length;
    subCabinet(k, w, h, d, 0, 0, 0, { n: 1 });
    for (const part of k.group.children.slice(before)) rear.add(part);
    rear.rotation.y = Math.PI; rear.position.set(0, 0, -d * 0.6 * k.f); k.group.add(rear);
    return;
  }
  if (recipe.layout === 'arc') {
    const [w, h, d] = recipe.cab; const n = recipe.count;
    if (recipe.radius) k.box(Math.max(8, n * w * 1.4), 0.4, 1.2, P.trim, 0, -0.4, d * 0.5); else k.box(n * w * 1.3, 0.3, 0.8, P.trim, 0, 0, 0);
    for (let i = 0; i < n; i += 1) {
      const u = n === 1 ? 0 : i / (n - 1) - 0.5;
      const group = new k.T.Group(); const before = k.group.children.length;
      subCabinet(k, w, h, d, 0, 0, 0, { n: 1 });
      for (const part of k.group.children.slice(before)) group.add(part);
      group.position.set(u * (n * w * 1.3) * k.f, (recipe.radius ? 0 : 0.3) * k.f, (recipe.radius ? -Math.abs(u) * 1.2 + 0.3 : 0) * k.f); group.rotation.y = -u * (recipe.radius ? 0.5 : 0.1);
      k.group.add(group);
    }
    return;
  }

  const widest = Math.max(...layers.map(([, o]) => (o.cols || 1) * o.w + ((o.cols || 1) - 1) * (recipe.colGap || 0.05)), 1);
  const deepest = Math.max(...layers.map(([, o]) => o.d || 1), 1);
  const total = layers.reduce((sum, layer) => sum + layerHeight(layer), 0);
  const hung = !!recipe.flown;
  let cursor = hung ? 9 + total : (recipe.lift || 0);
  if (!hung && recipe.base) cursor += baseFor(k, recipe.base, widest, deepest);
  if (!hung && recipe.frame) frameFor(k, recipe.frame, ...(recipe.frameSize || [widest, deepest]), total);
  const dir = hung ? -1 : 1;
  let zacc = 0;

  if (hung) { // hang bar and chains up to the roof
    const top = cursor;
    k.box(widest * 1.1, 0.25, 1.1, P.steel, 0, top, 0);
    for (const x of [-widest * 0.4, widest * 0.4]) k.box(0.05, 22 - top - 0.25, 0.05, P.chrome, x, top + 0.25, -0.2);
  }

  for (const [kind, o] of layers) {
    if (kind === 'bar') { k.box(o.w, 0.3, 1, P.steel, 0, hung ? cursor - 0.3 : cursor, 0); for (const x of [-1, 0, 1]) k.cyl(0.08, 0.08, 0.5, P.chrome, x * o.w * 0.4, (hung ? cursor - 0.3 : cursor) + 0.3, 0, null, 10); cursor += dir * 0.3; }
    else if (kind === 'sub') {
      const cols = o.cols || 1; const rows = o.rows || 1; const gap = recipe.colGap || 0.05;
      const bottom = hung ? cursor - rows * o.h : cursor;
      for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) subCabinet(k, o.w, o.h, o.d, (c - (cols - 1) / 2) * (o.w + gap), bottom + r * o.h, 0, { n: o.n, feature: o.feature });
      cursor += dir * rows * o.h;
    } else if (kind === 'line') {
      ({ cursor, zacc } = lineLayer(k, o, cursor, dir, zacc));
    } else if (kind === 'column') {
      k.box(o.w, o.h, o.d, P.body, 0, cursor, 0); k.box(o.w * 0.86, o.h * 0.94, 0.04, P.grille, 0, cursor + o.h * 0.03, o.d / 2 + 0.02);
      for (let i = 0; i < o.n; i += 1) driver(k, o.w * 0.2, 0, cursor + o.h * ((i + 0.5) / o.n), o.d / 2 + 0.05);
      k.box(o.w * 1.4, 0.08, o.d * 1.3, P.trim, 0, cursor, 0); cursor += o.h;
    } else if (kind === 'pole') {
      const count = o.count; const spread = count === 1 ? 0 : widest * 0.26;
      for (let i = 0; i < count; i += 1) {
        const x = count === 1 ? 0 : (i === 0 ? -spread : spread);
        k.cyl(0.05, 0.05, 2.2, P.chrome, x, cursor, 0, null, 10);
        const tw = Math.min(o.w, widest * 0.5); subCabinet(k, tw, 1.6, 1.4, x, cursor + 2.2, 0, { n: 1 });
      }
      cursor += 2.2 + 1.6;
    }
  }
}

// Builds whatever `fn` adds into its own group (centred where it was drawn), so it can be moved or tilted as one piece.
function inGroup(k, fn, position, rotation = [0, 0, 0]) {
  const before = k.group.children.length;
  fn();
  const group = new k.T.Group();
  for (const part of k.group.children.slice(before)) group.add(part);
  group.position.set(position[0] * k.f, position[1] * k.f, position[2] * k.f); group.rotation.set(...rotation);
  k.group.add(group);
  return group;
}

// A guitar / bass amp or cabinet: tolex body, grille cloth with piping, speaker rings, control panel with knobs on
// top, a carry handle and chrome corners.
export function ampCabinet(k, w, h, d, { cones = 1, panel = true } = {}) {
  k.box(w, h, d, P.body, 0, 0.06, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.1, 0.06, 0.1, P.ink, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1));
  k.box(w * 0.92, h * 0.74, 0.04, P.grille, 0, h * 0.1, d / 2 + 0.01);
  k.box(w * 0.94, 0.03, 0.05, P.chrome, 0, h * 0.84, d / 2 + 0.03); k.box(w * 0.94, 0.03, 0.05, P.chrome, 0, h * 0.09, d / 2 + 0.03);
  for (let i = 0; i < cones; i += 1) { const r = Math.min((w * 0.9) / cones * 0.4, h * 0.3); driver(k, r, ((i + 0.5) / cones - 0.5) * w * 0.86, h * 0.47, d / 2 + 0.04); }
  if (panel) {
    k.box(w * 0.92, 0.1, d * 0.3, P.steel, 0, h + 0.06, d * 0.32);
    for (let i = 0; i < 6; i += 1) k.cyl(0.05, 0.05, 0.06, P.ink, (i - 2.5) * w * 0.14, h + 0.16, d * 0.36, null, 10);
  }
  k.box(w * 0.3, 0.05, 0.05, P.ink, 0, h + 0.2, -d * 0.1);
  for (const sx of [-1, 1]) k.box(0.05, 0.14, 0.05, P.ink, sx * w * 0.15, h + 0.06, -d * 0.1);
  for (const sx of [-1, 1]) for (const sy of [0.12, h - 0.06]) k.box(0.08, 0.08, 0.08, P.chrome, sx * (w / 2), sy, d / 2);
}

// A floor monitor wedge: a low front and tall back, a grille on the sloped face with a woofer and a horn.
export function wedgeMonitor(k, w, h, d) {
  const T = k.T; const f = k.f;
  const shape = new T.Shape();
  shape.moveTo(-d / 2 * f, 0); shape.lineTo(d / 2 * f, 0); shape.lineTo(d / 2 * f, h * f); shape.lineTo(-d / 2 * f, h * 0.32 * f); shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, { depth: w * f, bevelEnabled: false });
  geometry.rotateY(Math.PI / 2); geometry.translate(-(w * f) / 2, 0, 0);
  k.group.add(new T.Mesh(geometry, k.mat(P.body)));
  const run = Math.hypot(d, h * 0.68); const slope = Math.atan2(h * 0.68, d);
  const normal = [Math.sin(slope) * 0.03, Math.cos(slope) * 0.03];
  inGroup(k, () => {
    k.box(w * 0.92, 0.04, run * 0.94, P.grille, 0, 0, 0);
    const r = Math.min(w * 0.27, run * 0.28);
    k.cyl(r, r, 0.04, P.ring, 0, 0.03, run * 0.1, null, 28); k.cyl(r * 0.84, r * 0.84, 0.05, P.cone, 0, 0.035, run * 0.1, null, 28); k.cyl(r * 0.3, r * 0.3, 0.07, P.cap, 0, 0.04, run * 0.1, null, 14);
    k.box(w * 0.3, 0.05, run * 0.14, P.steel, 0, 0.03, -run * 0.34);
  }, [0, h * 0.66 + normal[1], -d * 0.02 + normal[0]], [slope, 0, 0]);
}

// An instrument on a stand: woodwinds are a tube with keys and a flared bell; brass has a second tube, valves and a bell.
export function windInstrument(k, { length = 2.2, bell = 0.2, brass = false, color = '#111827', tilt = 0.3 } = {}) {
  const body = brass ? '#d4a017' : color; const extra = brass ? { metalness: 0.6 } : { metalness: 0.2 };
  inGroup(k, () => {
    const L = length;
    k.cyl(0.05, 0.05, L * 0.82, body, 0, -L / 2 + L * 0.18, 0, null, 14, extra);
    k.cyl(0.05, bell, L * 0.18, body, 0, -L / 2, 0, null, 20, extra);
    k.cyl(0.03, 0.03, 0.16, '#cbd5e1', 0, L / 2 - 0.02, 0, null, 8);
    if (brass) {
      k.cyl(0.04, 0.04, L * 0.55, body, 0.13, -L * 0.2, 0, null, 12, extra);
      for (let i = 0; i < 3; i += 1) { k.cyl(0.035, 0.035, 0.28, '#cbd5e1', 0.06 + i * 0.07, L * 0.12, 0.04, null, 10); k.cyl(0.05, 0.05, 0.04, '#f8fafc', 0.06 + i * 0.07, L * 0.12 + 0.28, 0.04, null, 10); }
    } else {
      for (let i = 0; i < 6; i += 1) k.sphere(0.045, '#cbd5e1', 0.06, -L * 0.3 + i * 0.22 * (L / 2.4), 0.02);
    }
  }, [0, 2.1 + length / 2 * Math.cos(tilt), 0], [0, 0, tilt]);
}
