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
  { id: 'span', label: 'Flown span', blurb: 'One straight truss hung from chain hoists.', fields: ['length', 'height'] },
  { id: 'goalpost', label: 'Goalpost', blurb: 'Two towers with a header truss across the top.', fields: ['width', 'height'] },
  { id: 'roof', label: 'Ground-support roof', blurb: 'Four towers carrying a square roof, as for an outdoor stage.', fields: ['width', 'depth', 'height'] },
  { id: 'frame', label: 'Rectangular frame', blurb: 'A box of trusses flown from hoists, for lighting or a video surround.', fields: ['width', 'depth', 'height'] },
  { id: 'ladder', label: 'Ladder', blurb: 'Two parallel spans tied together with cross pieces.', fields: ['length', 'depth', 'height'] },
  { id: 'circle', label: 'Ring / circle', blurb: 'A circle built from curved segments, flown from hoists.', fields: ['diameter', 'height'] },
  { id: 'totem', label: 'Totem / tower', blurb: 'One free-standing vertical truss on a base plate.', fields: ['height'] },
];

export const TRUSS_LIMITS = { length: [4, 80], width: [4, 80], depth: [3, 60], diameter: [6, 50], height: [4, 50], fixtures: [0, 40] };

export const TRUSS_DEFAULTS = { structure: 'goalpost', trussType: 'box12', length: 24, width: 24, depth: 16, diameter: 16, height: 14, fixtures: 0, label: '' };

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
  const arcLength = ring ? (Math.PI * 2 * ring.radius) / ring.segments : 0;
  const trussFeet = runs.reduce((sum, r) => sum + (r.kind === 'arc' ? arcLength : Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2])), 0);
  const weightLb = Math.round(trussFeet * type.lbPerFt + corners * 22 + bases.length * 45);
  const bom = {
    sections, curvedSegments: ring ? ring.segments : 0, curvedSegmentLength: Math.round(arcLength * 10) / 10,
    corners, basePlates: bases.length, hoists: hoists.length, hoistTon: cfg.trussType === 'box20' ? 2 : 1,
    trussFeet: Math.round(trussFeet * 10) / 10, weightLb,
  };
  const fixtureSpots = [];
  if (cfg.fixtures > 0) {
    const top = runs.find((r) => r.kind === 'span' || r.kind === 'arc');
    const span = runs.filter((r) => r.kind === 'span');
    for (let i = 0; i < cfg.fixtures; i += 1) {
      const r = span.length ? span[i % span.length] : top;
      if (!r) break;
      const t = ((Math.floor(i / Math.max(span.length, 1)) + 0.5) / Math.ceil(cfg.fixtures / Math.max(span.length, 1)));
      fixtureSpots.push({ x: r.a[0] + (r.b[0] - r.a[0]) * t, y: r.a[1] - type.h / 2, z: r.a[2] + (r.b[2] - r.a[2]) * t });
    }
  }
  const height = Math.max(bottom, ...runs.map((r) => Math.max(r.a[1], r.b[1]))) + type.h / 2;
  return { cfg, type, runs, hoists, bases, ring, fixtureSpots, bom, width, depth, height };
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
  const layout = trussLayout(config);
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
