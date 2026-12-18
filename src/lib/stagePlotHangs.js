// Things that hang from truss: the industry-standard fixtures and gear, where they go along the truss (spread
// evenly, at a fixed spacing, or at a chosen distance), and the load, power and DMX totals a rigger or lighting
// designer works out. Pure functions shared by the truss dialog, the plot and the 3D view.
// Weights, power and channel counts are typical figures for each kind of gear, not a specific manufacturer's.

export const HANG_CATEGORIES = ['Lighting', 'Video', 'Audio', 'Soft goods & scenic'];

// w/h/d in feet (width along the truss, height, depth), lb, watts, dmx channels, drop = length hung below the truss.
export const HANG_ITEMS = {
  'par-led': { label: 'LED par (RGBW)', category: 'Lighting', w: 0.9, h: 0.9, d: 0.8, lb: 9, watts: 120, dmx: 8, aim: 'down', color: '#1f2937' },
  par64: { label: 'PAR 64 (conventional)', category: 'Lighting', w: 0.9, h: 0.9, d: 1.0, lb: 8, watts: 1000, dmx: 1, aim: 'down', color: '#27272a' },
  ers: { label: 'Ellipsoidal / profile (750 W)', category: 'Lighting', w: 0.8, h: 0.9, d: 1.6, lb: 16, watts: 750, dmx: 1, aim: 'down', color: '#1f2937' },
  fresnel: { label: 'Fresnel (1 kW)', category: 'Lighting', w: 1.0, h: 1.0, d: 1.1, lb: 14, watts: 1000, dmx: 1, aim: 'down', color: '#292524' },
  'mover-spot': { label: 'Moving head – spot', category: 'Lighting', w: 1.1, h: 1.7, d: 1.0, lb: 40, watts: 450, dmx: 24, aim: 'down', color: '#18181b' },
  'mover-wash': { label: 'Moving head – wash', category: 'Lighting', w: 1.1, h: 1.6, d: 1.0, lb: 35, watts: 400, dmx: 20, aim: 'down', color: '#18181b' },
  'mover-beam': { label: 'Moving head – beam', category: 'Lighting', w: 0.9, h: 1.5, d: 0.9, lb: 33, watts: 350, dmx: 16, aim: 'down', color: '#18181b' },
  'led-bar': { label: 'LED bar / batten (4 ft)', category: 'Lighting', w: 4, h: 0.3, d: 0.4, lb: 18, watts: 200, dmx: 24, aim: 'down', color: '#1f2937' },
  cyc: { label: 'Cyc / wash batten', category: 'Lighting', w: 2, h: 0.7, d: 0.9, lb: 14, watts: 300, dmx: 8, aim: 'down', color: '#1f2937' },
  blinder: { label: 'Audience blinder (4-lite)', category: 'Lighting', w: 1.2, h: 1.2, d: 0.7, lb: 12, watts: 1200, dmx: 1, aim: 'forward', color: '#3f3f46' },
  strobe: { label: 'Strobe', category: 'Lighting', w: 1.2, h: 0.5, d: 0.6, lb: 8, watts: 600, dmx: 4, aim: 'forward', color: '#27272a' },
  laser: { label: 'Laser projector', category: 'Lighting', w: 1.1, h: 0.6, d: 1.4, lb: 45, watts: 400, dmx: 10, aim: 'forward', color: '#111827' },
  mirrorball: { label: 'Mirror ball (with motor)', category: 'Lighting', w: 2, h: 2, d: 2, lb: 20, watts: 30, dmx: 0, aim: 'none', color: '#cbd5e1', drop: 1.5 },
  camera: { label: 'Robotic / PTZ camera', category: 'Video', w: 0.7, h: 0.8, d: 1.0, lb: 25, watts: 90, dmx: 0, aim: 'forward', color: '#111827' },
  projector: { label: 'Video projector', category: 'Video', w: 1.6, h: 0.7, d: 1.4, lb: 60, watts: 600, dmx: 0, aim: 'forward', color: '#f1f5f9' },
  speaker: { label: 'Compact speaker (hung)', category: 'Audio', w: 1.1, h: 1.6, d: 1.1, lb: 30, watts: 0, dmx: 0, aim: 'forward', color: '#1f2937' },
  mic: { label: 'Hanging choir / ambient mic', category: 'Audio', w: 0.1, h: 0.6, d: 0.1, lb: 1, watts: 0, dmx: 0, aim: 'none', color: '#475569', drop: 3 },
  banner: { label: 'Banner (6 × 3 ft)', category: 'Soft goods & scenic', w: 6, h: 3, d: 0.1, lb: 6, watts: 0, dmx: 0, aim: 'none', color: '#6366f1', drop: 0.3 },
  drape: { label: 'Drape / curtain panel', category: 'Soft goods & scenic', w: 6, h: 10, d: 0.5, lb: 25, watts: 0, dmx: 0, aim: 'none', color: '#1e1b4b', drop: 0.3 },
  sign: { label: 'Sign / logo box', category: 'Soft goods & scenic', w: 4, h: 2, d: 0.6, lb: 30, watts: 80, dmx: 0, aim: 'forward', color: '#f8fafc', drop: 1 },
};

export const HANG_TARGETS = [
  { id: 'all', label: 'All of the truss' },
  { id: 'front', label: 'Front (downstage) side' },
  { id: 'back', label: 'Back (upstage) side' },
  { id: 'left', label: 'Left side' },
  { id: 'right', label: 'Right side' },
];

export const HANG_LIMITS = { groups: 12, customs: 40, count: 80, spacing: [0, 40], at: [0, 200] };

let counter = 0;
const newId = () => { counter += 1; return `h${Date.now().toString(36)}${counter}`; };

const num = (value, [min, max], fallback = 0) => { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

export function normalizeHangGroup(raw) {
  const group = raw || {};
  return {
    id: typeof group.id === 'string' && group.id ? group.id.slice(0, 24) : newId(),
    item: HANG_ITEMS[group.item] ? group.item : 'par-led',
    count: Math.round(num(group.count, [0, HANG_LIMITS.count], 4)),
    spacing: Math.round(num(group.spacing, HANG_LIMITS.spacing, 0) * 4) / 4, // ft between items; 0 = spread evenly
    target: HANG_TARGETS.some((t) => t.id === group.target) ? group.target : 'all',
  };
}

export function normalizeCustomHang(raw) {
  const hang = raw || {};
  return {
    id: typeof hang.id === 'string' && hang.id ? hang.id.slice(0, 24) : newId(),
    item: HANG_ITEMS[hang.item] ? hang.item : 'par-led',
    target: HANG_TARGETS.some((t) => t.id === hang.target) ? hang.target : 'all',
    at: Math.round(num(hang.at, HANG_LIMITS.at, 0) * 4) / 4, // ft along the truss from where it starts (or ends)
    from: hang.from === 'end' ? 'end' : 'start',
  };
}

export const normalizeHangGroups = (list) => (Array.isArray(list) ? list.slice(0, HANG_LIMITS.groups).map(normalizeHangGroup) : []);
export const normalizeCustomHangs = (list) => (Array.isArray(list) ? list.slice(0, HANG_LIMITS.customs).map(normalizeCustomHang) : []);

// Which side of a structure a run belongs to, from where its middle sits relative to the structure's centre.
function runSide(run, centre) {
  const mx = (run.a[0] + run.b[0]) / 2 - centre.x; const mz = (run.a[2] + run.b[2]) / 2 - centre.z;
  if (Math.hypot(mx, mz) < 0.75) return null; // a single run through the middle belongs to every side
  return Math.abs(mz) >= Math.abs(mx) ? (mz < 0 ? 'back' : 'front') : (mx < 0 ? 'left' : 'right');
}

// The horizontal runs a target covers, in the order they were built, joined into one path.
export function targetPath(runs, target) {
  const horizontal = runs.filter((r) => r.kind !== 'tower' && r.kind !== 'rung');
  if (!horizontal.length) return { segments: [], length: 0 };
  const centre = {
    x: horizontal.reduce((sum, r) => sum + (r.a[0] + r.b[0]) / 2, 0) / horizontal.length,
    z: horizontal.reduce((sum, r) => sum + (r.a[2] + r.b[2]) / 2, 0) / horizontal.length,
  };
  const chosen = target === 'all' ? horizontal : horizontal.filter((r) => { const side = runSide(r, centre); return side === null || side === target; });
  let length = 0;
  const segments = chosen.map((r) => {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[2] - r.a[2]);
    const seg = { a: r.a, b: r.b, start: length, len };
    length += len;
    return seg;
  });
  return { segments, length, centre };
}

function pointAt(path, distance) {
  const d = Math.min(Math.max(distance, 0), path.length);
  const seg = path.segments.find((s) => d <= s.start + s.len + 1e-9) || path.segments[path.segments.length - 1];
  const t = seg.len ? (d - seg.start) / seg.len : 0;
  return { x: seg.a[0] + (seg.b[0] - seg.a[0]) * t, y: seg.a[1], z: seg.a[2] + (seg.b[2] - seg.a[2]) * t, dir: [seg.b[0] - seg.a[0], seg.b[2] - seg.a[2]] };
}

// Every hung item with its position (feet, centred like the truss layout; y is the truss line), plus warnings.
export function hangPositions(runs, groups, customs, { facing = 'audience', sectionHeight = 1 } = {}) {
  const items = []; const warnings = [];
  const paths = {};
  const pathFor = (target) => { if (!paths[target]) paths[target] = targetPath(runs, target); return paths[target]; };
  const place = (kind, target, distance, extra = {}) => {
    const path = pathFor(target);
    const p = pointAt(path, distance);
    const centre = path.centre || { x: 0, z: 0 };
    const yaw = facing === 'centre' ? Math.atan2(centre.x - p.x, centre.z - p.z) : 0;
    items.push({ kind, x: p.x, y: p.y - sectionHeight / 2, z: p.z, yaw, ...extra });
  };
  for (const group of groups) {
    if (group.count <= 0) continue;
    const path = pathFor(group.target);
    if (!path.length) { warnings.push(`No truss on the ${group.target} side for ${HANG_ITEMS[group.item].label}.`); continue; }
    let count = group.count;
    let start;
    let step;
    if (group.spacing > 0) {
      const fits = Math.floor((path.length - 0.5) / group.spacing) + 1;
      if (fits < count) { warnings.push(`Only ${Math.max(fits, 0)} of ${count} ${HANG_ITEMS[group.item].label} fit at ${group.spacing} ft spacing on the ${group.target === 'all' ? 'truss' : `${group.target} side`}.`); count = Math.max(fits, 0); }
      step = group.spacing; start = (path.length - (count - 1) * step) / 2;
    } else {
      step = path.length / count; start = step / 2;
    }
    for (let i = 0; i < count; i += 1) place(group.item, group.target, start + i * step);
  }
  for (const hang of customs) {
    const path = pathFor(hang.target);
    if (!path.length) { warnings.push(`No truss on the ${hang.target} side for a custom ${HANG_ITEMS[hang.item].label}.`); continue; }
    if (hang.at > path.length) warnings.push(`A custom ${HANG_ITEMS[hang.item].label} at ${hang.at} ft is past the end of the truss (${Math.round(path.length * 10) / 10} ft); it was placed at the end.`);
    place(hang.item, hang.target, hang.from === 'end' ? path.length - hang.at : hang.at, { custom: true });
  }
  return { items, warnings };
}

// Totals for a set of hung items.
export function hangSummary(items) {
  const counts = {};
  let lb = 0; let watts = 0;
  const channels = [];
  for (const item of items) {
    const spec = HANG_ITEMS[item.kind];
    counts[item.kind] = (counts[item.kind] || 0) + 1;
    lb += spec.lb; watts += spec.watts;
    if (spec.dmx > 0) channels.push(spec.dmx);
  }
  // DMX: fixtures fill a universe of 512 channels in order; one that would straddle starts the next universe.
  let universes = channels.length ? 1 : 0; let used = 0;
  for (const need of channels) { if (used + need > 512) { universes += 1; used = 0; } used += need; }
  const dmxChannels = channels.reduce((a, b) => a + b, 0);
  return { counts, total: items.length, lb, watts, dmxChannels, universes, circuits: watts ? Math.ceil(watts / 1920) : 0 };
}

export const hangText = (counts) => Object.entries(counts).map(([kind, n]) => `${n} × ${HANG_ITEMS[kind].label}`).join(', ') || 'nothing';
