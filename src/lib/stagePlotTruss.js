import { hangPositions, hangSummary, normalizeCustomHangs, normalizeHangGroups } from './stagePlotHangs.js';

// Truss structures for the stage plot: the truss type, how the structure is built from it (spans, goalposts, roofs,
// frames, ladders, rings, totems), the bill of materials a rigger would ask for, and where it goes on the plot.
// Pure functions shared by the dialog, the plot, the 3D view and the tests. Weights are planning estimates; the load
// tables of the actual truss and a qualified rigger decide what it can carry.

// Cross-section in feet (w across, h tall), chords, and weight per foot in lb.
export const TRUSS_TYPES = {
  tri12: { label: '12" triangle truss', w: 1, h: 0.87, chords: 3, lbPerFt: 2.6 },
  box12: { label: '12" × 12" box truss', w: 1, h: 1, chords: 4, lbPerFt: 4.2 },
  box16x12: { label: '16" × 12" box truss', w: 1.33, h: 1, chords: 4, lbPerFt: 6 },
  box20: { label: '20.5" × 20.5" heavy box truss', w: 1.71, h: 1.71, chords: 4, lbPerFt: 11 },
};

// Standard section lengths in feet (10, 8, 5, 4, 3, 2 and 1 ft).
export const TRUSS_SECTIONS = [10, 8, 5, 4, 3, 2, 1];

export const TRUSS_STRUCTURES = [
  { id: 'perimeter', label: 'Stage perimeter', blurb: 'Truss around the stage edge, sized to the stage and following its curve: all sides, or only the ones you pick.', fields: ['height'] },
  { id: 'span', label: 'Flown span', blurb: 'One straight truss hung from chain hoists.', fields: ['length', 'height'] },
  { id: 'goalpost', label: 'Goalpost', blurb: 'Two towers with a header truss across the top.', fields: ['width', 'height'] },
  { id: 'roof', label: 'Ground-support roof', blurb: 'Four towers carrying a square roof, as for an outdoor stage.', fields: ['width', 'depth', 'height'] },
  { id: 'frame', label: 'Rectangular frame', blurb: 'A box of trusses flown from hoists, for lighting or a video surround.', fields: ['width', 'depth', 'height'] },
  { id: 'ladder', label: 'Ladder', blurb: 'Two parallel spans tied together with cross pieces.', fields: ['length', 'depth', 'height'] },
  { id: 'circle', label: 'Ring / circle', blurb: 'A circle built from curved segments, flown from hoists.', fields: ['diameter', 'height'] },
  { id: 'totem', label: 'Totem / tower', blurb: 'One free-standing vertical truss on a base plate.', fields: ['height'] },
];

export const TRUSS_LIMITS = { length: [4, 80], width: [4, 80], depth: [3, 60], diameter: [6, 50], height: [4, 50], fixtures: [0, 40] };

export const PERIMETER_SIDES = [
  { id: 'up', label: 'Upstage (back)' },
  { id: 'down', label: 'Downstage (front)' },
  { id: 'left', label: 'Left side' },
  { id: 'right', label: 'Right side' },
];
export const PERIMETER_SUPPORT = [
  { id: 'towers', label: 'Ground towers at the corners and along the run' },
  { id: 'hoists', label: 'Flown from chain hoists' },
];
export const PERIMETER_SPACING = { straight: 30, curved: 18 }; // greatest distance between supports, ft

export const TRUSS_DEFAULTS = { structure: 'goalpost', sides: { up: true, down: true, left: true, right: true }, support: 'towers', stageA: 40, stageB: 24, stageShape: 'rectangle', trussType: 'box12', length: 24, width: 24, depth: 16, diameter: 16, height: 14, fixtures: 0, label: '' };

const clamp = (value, [min, max], fallback) => { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 2) / 2)) : fallback; };

export function normalizeTruss(raw) {
  const base = { ...TRUSS_DEFAULTS, ...(raw || {}) };
  return {
    structure: TRUSS_STRUCTURES.some((s) => s.id === base.structure) ? base.structure : 'goalpost',
    trussType: TRUSS_TYPES[base.trussType] ? base.trussType : 'box12',
    length: clamp(base.length, TRUSS_LIMITS.length, TRUSS_DEFAULTS.length),
    width: clamp(base.width, TRUSS_LIMITS.width, TRUSS_DEFAULTS.width),
    depth: clamp(base.depth, TRUSS_LIMITS.depth, TRUSS_DEFAULTS.depth),
    diameter: clamp(base.diameter, TRUSS_LIMITS.diameter, TRUSS_DEFAULTS.diameter),
    height: clamp(base.height, TRUSS_LIMITS.height, TRUSS_DEFAULTS.height),
    fixtures: Math.max(0, Math.min(TRUSS_LIMITS.fixtures[1], Math.round(Number(base.fixtures) || 0))),
    hangs: (() => {
      const groups = normalizeHangGroups(base.hangs);
      // Older plots stored one count of lights; keep them as a row of LED pars.
      return !groups.length && Number(base.fixtures) > 0 ? [{ id: 'legacy', item: 'par-led', count: Math.min(80, Math.round(Number(base.fixtures))), spacing: 0, target: 'all' }] : groups;
    })(),
    customHangs: normalizeCustomHangs(base.customHangs),
    sides: Object.fromEntries(PERIMETER_SIDES.map((side) => [side.id, base.sides?.[side.id] !== false && !!(base.sides?.[side.id] ?? true)])),
    support: base.support === 'hoists' ? 'hoists' : 'towers',
    stageA: Math.max(4, Math.min(300, Number(base.stageA) || TRUSS_DEFAULTS.stageA)),
    stageB: Math.max(4, Math.min(300, Number(base.stageB) || TRUSS_DEFAULTS.stageB)),
    stageShape: ['rectangle', 'circle', 'semicircle', 'lshape'].includes(base.stageShape) ? base.stageShape : 'rectangle',
    label: typeof base.label === 'string' ? base.label.slice(0, 60) : '',
  };
}

// The sections that make up a run of `length` ft, longest first; any odd remainder is rounded up to the next 1 ft piece.
export function sectionsFor(length) {
  const result = {};
  let left = Math.ceil(length - 1e-9);
  for (const size of TRUSS_SECTIONS) {
    const n = Math.floor(left / size);
    if (n > 0) { result[size] = n; left -= n * size; }
  }
  return result;
}

function addSections(total, sections, times = 1) {
  for (const [size, n] of Object.entries(sections)) total[size] = (total[size] || 0) + n * times;
}


// The stage outline in feet, in the audience-at-bottom frame centred on the stage (x across, z toward the audience).
// `curved` marks the edges that belong to an arc (and so are built from curved truss).
function stageOutline(shape, A, B) {
  const half = [A / 2, B / 2];
  const point = (a, d) => [a * A - half[0], d * B - half[1]];
  if (shape === 'circle') {
    const n = Math.max(8, Math.round(((Math.PI * (A + B)) / 2 / 9) / 4) * 4);
    return { points: Array.from({ length: n }, (_, i) => point(0.5 + 0.5 * Math.cos((i / n) * Math.PI * 2), 0.5 + 0.5 * Math.sin((i / n) * Math.PI * 2))), curved: Array(n).fill(true) };
  }
  if (shape === 'semicircle') {
    const n = Math.max(4, Math.round(((Math.PI * A) / 2 / 9)));
    const arc = Array.from({ length: n + 1 }, (_, i) => point(0.5 + 0.5 * Math.cos((i / n) * Math.PI), Math.sin((i / n) * Math.PI)));
    // arc runs from the right end round to the left end; the straight chord closes it along the back.
    return { points: arc, curved: [...Array(n).fill(true), false] };
  }
  if (shape === 'lshape') {
    return { points: [point(0, 0), point(0.55, 0), point(0.55, 0.45), point(1, 0.45), point(1, 1), point(0, 1)], curved: Array(6).fill(false) };
  }
  return { points: [point(0, 0), point(1, 0), point(1, 1), point(0, 1)], curved: Array(4).fill(false) };
}

function signedArea(points) {
  return points.reduce((sum, [x, z], i) => { const [x2, z2] = points[(i + 1) % points.length]; return sum + (x * z2 - x2 * z); }, 0) / 2;
}

// Truss around the stage edge: the outline is pushed outward by the truss's own width, the chosen sides are kept, and
// supports (towers or hoists) go at corners, chain ends and often enough along the run.
function perimeterRuns(cfg, type) {
  const { points, curved } = stageOutline(cfg.stageShape, cfg.stageA, cfg.stageB);
  const offset = -(type.w / 2 + 0.25); // inside the stage edge, so towers and base plates stand on the deck
  const area = signedArea(points);
  const outward = area > 0 ? 1 : -1; // sign so that the normal points away from the inside
  const count = points.length;
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % count];
    const dx = q[0] - p[0]; const dz = q[1] - p[1]; const len = Math.hypot(dx, dz) || 1;
    const normal = [outward * (dz / len), outward * (-dx / len)];
    const side = Math.abs(normal[1]) >= Math.abs(normal[0]) ? (normal[1] < 0 ? 'up' : 'down') : (normal[0] < 0 ? 'left' : 'right');
    return { i, p, q, normal, side, curved: curved[i] };
  });
  // Each vertex moves out along the average of its two edges' normals (scaled so the edge offset stays `offset`).
  const moved = points.map((p, i) => {
    const prev = edges[(i - 1 + count) % count]; const next = edges[i];
    let nx = prev.normal[0] + next.normal[0]; let nz = prev.normal[1] + next.normal[1];
    const len = Math.hypot(nx, nz) || 1; nx /= len; nz /= len;
    const cos = Math.max(0.5, nx * next.normal[0] + nz * next.normal[1]);
    return [p[0] + (nx * offset) / cos, p[1] + (nz * offset) / cos];
  });
  const chosen = edges.filter((e) => cfg.sides[e.side]);
  return { edges, chosen, moved, count };
}

// The joints a build needs, found from its runs: a corner block where runs meet at an angle (or a tower meets a span), a
// tee where a tower is under a span, and a splice (coupler) at each place two straight sections join along a run.
function trussJoints(runs) {
  const joints = [];
  const key = (p) => p.map((v) => String(Math.round(v * 10) / 10 + 0)).join(',');
  const unit = (from, to) => { const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]; const n = Math.hypot(...d) || 1; return d.map((v) => v / n); };
  const ends = new Map();
  for (const r of runs) {
    for (const [point, other] of [[r.a, r.b], [r.b, r.a]]) {
      const k = key(point);
      if (!ends.has(k)) ends.set(k, { point, arms: [], towers: 0 });
      const entry = ends.get(k);
      entry.arms.push(unit(point, other));
      if (r.kind === 'tower') entry.towers += 1;
    }
  }
  for (const { point, arms, towers } of ends.values()) {
    const [x, y, z] = point;
    if (arms.length >= 2) {
      // Two arms heading nearly opposite ways are a straight-through splice (as between curved segments).
      const straight = arms.length === 2 && arms[0][0] * arms[1][0] + arms[0][1] * arms[1][1] + arms[0][2] * arms[1][2] < -0.85;
      joints.push({ x, y, z, kind: straight ? 'splice' : 'corner', arms: arms.length });
    } else if (towers && y > 0.5) {
      joints.push({ x, y, z, kind: 'tee', arms: 1 });
    }
  }
  for (const r of runs) {
    if (r.kind === 'arc') continue;
    const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]);
    const pieces = Object.entries(sectionsFor(len)).flatMap(([size, n]) => Array(n).fill(Number(size))).sort((a, b) => b - a);
    const total = pieces.reduce((sum, size) => sum + size, 0) || 1;
    let at = 0;
    pieces.slice(0, -1).forEach((size) => {
      at += size;
      const t = at / total;
      joints.push({ x: r.a[0] + (r.b[0] - r.a[0]) * t, y: r.a[1] + (r.b[1] - r.a[1]) * t, z: r.a[2] + (r.b[2] - r.a[2]) * t, kind: 'splice', arms: 2 });
    });
  }
  return joints;
}

// Geometry in feet, centred on the footprint (x across, z toward the audience, y up). A run is a straight truss
// between two points; `towerBases` are base plates, `hoists` are chain motors.
export function trussLayout(config) {
  const cfg = normalizeTruss(config);
  const type = TRUSS_TYPES[cfg.trussType];
  const runs = []; const hoists = []; const bases = [];
  let corners = 0; let width = 0; let depth = 0; let ring = null;
  const bottom = cfg.height;
  const run = (kind, a, b) => runs.push({ kind, a, b });
  const hoistCount = (len) => Math.max(2, Math.ceil(len / 20) + 1);
  const spreadHoists = (x1, z1, x2, z2, y, count) => { for (let i = 0; i < count; i += 1) { const t = count === 1 ? 0.5 : i / (count - 1); hoists.push({ x: x1 + (x2 - x1) * (0.08 + 0.84 * t), z: z1 + (z2 - z1) * (0.08 + 0.84 * t), y }); } };
  const tower = (x, z, h) => { run('tower', [x, 0, z], [x, h, z]); bases.push({ x, z }); };

  switch (cfg.structure) {
    case 'perimeter': {
      const { chosen, moved, count } = perimeterRuns(cfg, type);
      const selected = new Set(chosen.map((e) => e.i));
      const y = cfg.height;
      // Group the chosen edges into chains of consecutive edges.
      const chains = [];
      if (selected.size === count) {
        chains.push([...Array(count).keys()]);
      } else {
        for (let start = 0; start < count; start += 1) {
          if (!selected.has(start) || selected.has((start - 1 + count) % count)) continue;
          const chain = [];
          let i = start;
          while (selected.has(i)) { chain.push(i); i = (i + 1) % count; }
          chains.push(chain);
        }
      }
      const supportAt = new Map();
      const addSupport = (x, z) => { const key = `${x.toFixed(1)},${z.toFixed(1)}`; if (!supportAt.has(key)) supportAt.set(key, { x, z }); };
      for (const chain of chains) {
        const pts = [...chain.map((i) => moved[i]), moved[(chain[chain.length - 1] + 1) % count]];
        const kinds = chain.map((i) => (chosen.find((e) => e.i === i).curved ? 'arc' : 'span'));
        chain.forEach((edgeIndex, k) => {
          const a = pts[k]; const b = pts[k + 1];
          run(kinds[k], [a[0], y, a[1]], [b[0], y, b[1]]);
        });
        // Supports: the chain's ends, sharp corners, and gaps wider than the span limit.
        const marks = [0];
        for (let k = 1; k < pts.length - 1; k += 1) {
          const v1 = [pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]]; const v2 = [pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]];
          const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1);
          if (cos < 0.9) marks.push(k);
        }
        marks.push(pts.length - 1);
        const closed = chain.length === count;
        const spaced = [];
        for (let m = 0; m < marks.length - 1; m += 1) {
          const from = marks[m]; const to = marks[m + 1];
          let length = 0; for (let k = from; k < to; k += 1) length += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
          const limit = kinds.slice(from, to).includes('arc') ? PERIMETER_SPACING.curved : PERIMETER_SPACING.straight;
          const pieces = Math.max(1, Math.ceil(length / limit));
          spaced.push(pts[from]);
          for (let n = 1; n < pieces; n += 1) {
            let target = (length * n) / pieces; let k = from;
            while (k < to - 1 && target > Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])) { target -= Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); k += 1; }
            const seg = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]) || 1;
            spaced.push([pts[k][0] + ((pts[k + 1][0] - pts[k][0]) * target) / seg, pts[k][1] + ((pts[k + 1][1] - pts[k][1]) * target) / seg]);
          }
        }
        spaced.push(pts[pts.length - 1]);
        (closed ? spaced.slice(0, -1) : spaced).forEach(([x, z]) => addSupport(x, z));
      }
      for (const { x, z } of supportAt.values()) {
        if (cfg.support === 'hoists') hoists.push({ x, z, y }); else tower(x, z, y);
      }
      corners = chains.reduce((sum, chain) => sum + (chain.length === count ? chain.length : chain.length + 1), 0);
      width = cfg.stageA; depth = cfg.stageB;
      break;
    }
    case 'span': {
      const half = cfg.length / 2;
      run('span', [-half, bottom, 0], [half, bottom, 0]);
      spreadHoists(-half, 0, half, 0, bottom, hoistCount(cfg.length));
      width = cfg.length; depth = type.w;
      break;
    }
    case 'goalpost': {
      const half = cfg.width / 2;
      tower(-half, 0, cfg.height); tower(half, 0, cfg.height);
      run('span', [-half, cfg.height, 0], [half, cfg.height, 0]);
      corners = 2; width = cfg.width + type.w; depth = 2.2;
      break;
    }
    case 'roof': {
      const hw = cfg.width / 2; const hd = cfg.depth / 2;
      for (const [x, z] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) tower(x, z, cfg.height);
      run('span', [-hw, cfg.height, -hd], [hw, cfg.height, -hd]); run('span', [hw, cfg.height, -hd], [hw, cfg.height, hd]);
      run('span', [hw, cfg.height, hd], [-hw, cfg.height, hd]); run('span', [-hw, cfg.height, hd], [-hw, cfg.height, -hd]);
      corners = 4; width = cfg.width + type.w; depth = cfg.depth + type.w;
      break;
    }
    case 'frame': {
      const hw = cfg.width / 2; const hd = cfg.depth / 2;
      run('span', [-hw, bottom, -hd], [hw, bottom, -hd]); run('span', [hw, bottom, -hd], [hw, bottom, hd]);
      run('span', [hw, bottom, hd], [-hw, bottom, hd]); run('span', [-hw, bottom, hd], [-hw, bottom, -hd]);
      corners = 4; width = cfg.width; depth = cfg.depth;
      for (const [x, z] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) hoists.push({ x, z, y: bottom });
      break;
    }
    case 'ladder': {
      const half = cfg.length / 2; const hd = cfg.depth / 2;
      run('span', [-half, bottom, -hd], [half, bottom, -hd]); run('span', [-half, bottom, hd], [half, bottom, hd]);
      const rungs = Math.max(2, Math.round(cfg.length / 10) + 1);
      for (let i = 0; i < rungs; i += 1) { const x = -half + (cfg.length * i) / (rungs - 1); run('rung', [x, bottom, -hd], [x, bottom, hd]); }
      corners = rungs * 2; width = cfg.length; depth = cfg.depth;
      spreadHoists(-half, -hd, half, -hd, bottom, hoistCount(cfg.length)); spreadHoists(-half, hd, half, hd, bottom, hoistCount(cfg.length));
      break;
    }
    case 'circle': {
      const segments = Math.max(4, Math.round((Math.PI * cfg.diameter) / 10 / 2) * 2);
      const r = cfg.diameter / 2;
      ring = { radius: r, segments, y: bottom };
      for (let i = 0; i < segments; i += 1) {
        const a1 = (i / segments) * Math.PI * 2; const a2 = ((i + 1) / segments) * Math.PI * 2;
        run('arc', [Math.cos(a1) * r, bottom, Math.sin(a1) * r], [Math.cos(a2) * r, bottom, Math.sin(a2) * r]);
      }
      corners = segments; width = cfg.diameter; depth = cfg.diameter;
      for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; hoists.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: bottom }); }
      break;
    }
    case 'totem': {
      tower(0, 0, cfg.height);
      width = 2; depth = 2;
      break;
    }
    default: break;
  }

  // Bill of materials.
  const sections = {};
  for (const r of runs) {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]);
    if (r.kind === 'arc') continue;
    addSections(sections, sectionsFor(len));
  }
  const joints = trussJoints(runs);
  const arcRuns = runs.filter((r) => r.kind === 'arc');
  const arcLen = (r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]);
  const arcLength = ring ? (Math.PI * 2 * ring.radius) / ring.segments : (arcRuns.length ? arcRuns.reduce((sum, r) => sum + arcLen(r), 0) / arcRuns.length : 0);
  const trussFeet = runs.reduce((sum, r) => sum + (r.kind === 'arc' ? (ring ? arcLength : arcLen(r)) : arcLen(r)), 0);
  const weightLb = Math.round(trussFeet * type.lbPerFt + corners * 22 + bases.length * 45);
  const bom = {
    sections, curvedSegments: ring ? ring.segments : arcRuns.length, curvedSegmentLength: Math.round(arcLength * 10) / 10,
    curvedRadius: ring ? Math.round(ring.radius * 10) / 10 : (cfg.structure === 'perimeter' && arcRuns.length ? Math.round(((cfg.stageShape === 'semicircle' ? cfg.stageA / 2 : (cfg.stageA + cfg.stageB) / 4) - type.w / 2 - 0.25) * 10) / 10 : 0),
    corners, cornerBlocks: joints.filter((j) => j.kind !== 'splice').length, splices: joints.filter((j) => j.kind === 'splice').length, basePlates: bases.length, hoists: hoists.length, hoistTon: cfg.trussType === 'box20' ? 2 : 1,
    trussFeet: Math.round(trussFeet * 10) / 10, weightLb,
  };
  // Things hung from the truss: groups spread along it, plus any custom positions.
  const facing = ['perimeter', 'frame', 'roof', 'ladder', 'circle'].includes(cfg.structure) ? 'centre' : 'audience';
  const hung = hangPositions(runs, cfg.hangs, cfg.customHangs, { facing, sectionHeight: type.h });
  const hangTotals = hangSummary(hung.items);
  const hungLb = hangTotals.lb;
  const hoistCapacityLb = bom.hoistTon * 2000;
  const perHoistLb = hoists.length ? Math.round((weightLb + hungLb) / hoists.length) : 0;
  const warnings = [...hung.warnings];
  if (hoists.length && perHoistLb > hoistCapacityLb * 0.8) warnings.push(`About ${perHoistLb} lb per hoist is over 80% of a ${bom.hoistTon}-ton hoist: add hoists or have a rigger check the load.`);
  const fixtureSpots = hung.items;
  const height = Math.max(bottom, ...runs.map((r) => Math.max(r.a[1], r.b[1]))) + type.h / 2;
  return { cfg, type, runs, joints, hoists, bases, ring, fixtureSpots, hangs: hung.items, hangTotals, hungLb, perHoistLb, hoistCapacityLb, warnings, bom, width, depth, height };
}

export function trussDescribe(config) {
  const layout = trussLayout(config);
  const { cfg, type, bom } = layout;
  const label = TRUSS_STRUCTURES.find((s) => s.id === cfg.structure).label.toLowerCase();
  return `${label}, ${type.label}, ${bom.trussFeet} ft of truss`;
}

export function trussLabel(config) {
  const cfg = normalizeTruss(config);
  return cfg.label || TRUSS_STRUCTURES.find((s) => s.id === cfg.structure).label;
}

export function sectionsText(sections) {
  return Object.keys(sections).map(Number).sort((a, b) => b - a).map((size) => `${sections[size]} × ${size} ft`).join(', ') || 'none';
}

// An element for the scene, upstage centre; the footprint is the structure's plan size.
export function trussPlacement(config, { stage, unit = 'ft', layerId }) {
  const raw = normalizeTruss(config);
  const alongEdgeFt = (stage.audienceEdge === 'left' || stage.audienceEdge === 'right' ? stage.depthPx : stage.widthPx) / stage.scale / (unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1);
  const depthFt = (stage.audienceEdge === 'left' || stage.audienceEdge === 'right' ? stage.widthPx : stage.depthPx) / stage.scale / (unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1);
  // A perimeter is sized from the stage it goes around; remember that size so the plot and 3D view can rebuild it.
  const fitted = raw.structure === 'perimeter' ? normalizeTruss({ ...raw, stageA: Math.round(alongEdgeFt * 100) / 100, stageB: Math.round(depthFt * 100) / 100, stageShape: stage.shape }) : raw;
  const layout = trussLayout(fitted);
  if (fitted.structure === 'perimeter') {
    const rot = { bottom: 0, top: 180, left: 90, right: -90 }[stage.audienceEdge || 'bottom'] ?? 0;
    const pf = unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1;
    return [{
      id: `el_${Date.now().toString(36)}_truss`, layerId, iconId: 'truss-structure', x: stage.x + stage.widthPx / 2, y: stage.y + stage.depthPx / 2, rotation: rot, scaleX: 1, scaleY: 1,
      label: trussLabel(fitted), truss: layout.cfg,
      realWidth: Math.round(layout.width * pf * 100) / 100, realDepth: Math.round(layout.depth * pf * 100) / 100,
    }];
  }
  const perFoot = unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1;
  const edge = stage.audienceEdge || 'bottom';
  const alongEdge = edge === 'left' || edge === 'right';
  const A = alongEdge ? stage.depthPx : stage.widthPx; const B = alongEdge ? stage.widthPx : stage.depthPx;
  const a = A / 2; const b = Math.min(B * 0.3, 4 * perFoot * stage.scale) + (layout.depth * perFoot * stage.scale) / 2;
  const point = edge === 'top' ? [A - a, B - b] : edge === 'left' ? [B - b, a] : edge === 'right' ? [b, A - a] : [a, b];
  const rotation = { bottom: 0, top: 180, left: 90, right: -90 }[edge] ?? 0;
  return [{
    id: `el_${Date.now().toString(36)}_truss`, layerId, iconId: 'truss-structure', x: stage.x + point[0], y: stage.y + point[1], rotation, scaleX: 1, scaleY: 1,
    label: trussLabel(config), truss: layout.cfg,
    realWidth: Math.round(layout.width * perFoot * 100) / 100, realDepth: Math.round(layout.depth * perFoot * 100) / 100,
  }];
}
