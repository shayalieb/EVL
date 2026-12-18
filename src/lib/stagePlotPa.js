// PA systems for the stage plot: what the cabinets are, how a ground stack or a flown array is built from them, and
// where it goes on the plot. Pure functions (no 3D library, no React) so the dialog, the plot, the 3D view and the
// tests all agree. Sizes are in feet; a plot in metres is scaled by the caller.

// Full-range / top cabinets. `line` ones are line-array boxes (curved column); `point` ones are two-way boxes.
export const PA_TOPS = {
  point12: { label: '12" two-way point source', short: '12" top', w: 1.5, h: 2.1, d: 1.2, line: false },
  point15: { label: '15" two-way point source', short: '15" top', w: 1.8, h: 2.6, d: 1.4, line: false },
  lineCompact: { label: 'Compact line array (dual 6"–8")', short: 'compact line array', w: 1.9, h: 0.65, d: 1.1, line: true },
  lineLarge: { label: 'Large-format line array (dual 10"–12")', short: 'large line array', w: 2.3, h: 0.95, d: 1.6, line: true },
  lineJCurve: { label: 'J-curve line array', short: 'J-curve array', w: 2.3, h: 0.95, d: 1.6, line: true },
  lineCurved: { label: 'Constant-curvature array', short: 'curved array', w: 2.3, h: 0.95, d: 1.6, line: true },
  column: { label: 'Column array (stick PA)', short: 'column array', w: 0.7, h: 5.5, d: 0.9, line: false },
};

export const PA_SUBS = {
  sub12: { label: 'Compact 12" subwoofer', short: '12" sub', w: 1.5, h: 1.4, d: 1.5 },
  sub15: { label: '15" subwoofer', short: '15" sub', w: 1.8, h: 1.8, d: 2.0 },
  sub18: { label: '18" subwoofer', short: '18" sub', w: 2.1, h: 2.0, d: 2.4 },
  sub21: { label: '21" subwoofer', short: '21" sub', w: 2.4, h: 2.4, d: 2.8 },
  subActive: { label: 'Active (powered) 18" subwoofer', short: 'active sub', w: 2.1, h: 2.2, d: 2.4 },
  subDual15: { label: 'Dual 15" subwoofer', short: 'dual 15" sub', w: 3.6, h: 1.8, d: 2.0 },
  subDual18: { label: 'Dual 18" subwoofer', short: 'dual 18" sub', w: 4.2, h: 2.0, d: 2.5 },
  subCardioid: { label: 'Cardioid dual 18" subwoofer', short: 'cardioid sub', w: 4.2, h: 2.0, d: 3.4 },
};

export const PA_DEPLOYMENTS = [
  { id: 'ground', label: 'Ground stack', blurb: 'Subs on the floor or deck with the tops stacked on them.' },
  { id: 'pole', label: 'Tops on poles', blurb: 'Subs on the floor, each with a top on a pole above it.' },
  { id: 'flown', label: 'Flown / suspended', blurb: 'A hung array, optionally with subs hung beside it or stacked below.' },
  { id: 'flownStack', label: 'Flown array + stacked subs', blurb: 'A hung line array with the subs stacked beside it, on the floor or up on the stage.' },
];

// How a hung line array bends so the sound reaches everyone: straight for a short throw, an even (constant) curve,
// or a J-curve (nearly straight at the top for the back of the room, bending hard at the bottom for the front rows).
export const PA_CURVES = [
  { id: 'straight', label: 'Straight', blurb: 'No splay between boxes: a long, narrow throw.' },
  { id: 'gentle', label: 'Gentle curve', blurb: 'An even bend from top to bottom: a smooth spread for most rooms.' },
  { id: 'jcurve', label: 'J-curve', blurb: 'Straight at the top for the back, bending down at the bottom to cover the front rows.' },
];

// The splay of box `i` of `count` as an angle from vertical (radians); the front of the box tips down.
export function curveAngle(curve, i, count) {
  const u = count > 1 ? i / (count - 1) : 0;
  if (curve === 'straight') return 0;
  if (curve === 'jcurve') return u * u * 0.62;
  return u * 0.34;
}

// Cabinet front edges hinge together. Positive tilt points the grille down
// toward the audience (+z); the descending cabinet centers retreat toward -z.
// Positions are in feet, measured from the upper front edge of the first box.
export function hungLineCabinets(spec, count, columnTop, angleFor, z = 0) {
  const boxes = [];
  let frontY = columnTop;
  let frontZ = z + spec.d / 2;
  for (let i = 0; i < count; i += 1) {
    const tilt = angleFor(i);
    const sin = Math.sin(tilt);
    const cos = Math.cos(tilt);
    const centerY = frontY - spec.h / 2 * cos + spec.d / 2 * sin;
    const centerZ = frontZ - spec.h / 2 * sin - spec.d / 2 * cos;
    boxes.push({ kind: 'line', x: 0, y: centerY - spec.h / 2, z: centerZ, w: spec.w, h: spec.h, d: spec.d, tilt });
    frontY -= spec.h * cos;
    frontZ -= spec.h * sin;
  }
  return { boxes, bottom: frontY, z: frontZ - spec.d / 2 };
}


export const PA_SUB_SPOTS = [
  { id: 'floor', label: 'On the floor, beside the stage' },
  { id: 'stage', label: 'On the stage, at the downstage ends' },
];

export const PA_SIDES = [
  { id: 'lr', label: 'Left + right (stereo pair)' },
  { id: 'l', label: 'Left only' },
  { id: 'r', label: 'Right only' },
  { id: 'c', label: 'Centre (mono)' },
];

export const PA_SUB_ARRANGEMENTS = [
  { id: 'stacked', label: 'Stacked in a column (up to 3 high)' },
  { id: 'row', label: 'Side by side in a row' },
];

export const PA_LIMITS = { tops: [1, 12], subs: [0, 12], cabs: [2, 24], flyHeight: [6, 40], hungSubs: [0, 8] };
const MAX_STACK = 3;

export const PA_DEFAULTS = {
  deployment: 'ground', side: 'lr', topKind: 'lineCompact', tops: 3, subKind: 'sub18', subs: 2, subArrangement: 'stacked', subSpot: 'floor',
  cabs: 8, curve: '', flyHeight: 14, hungSubs: 0, groundSubs: 0, frontFills: 0, delays: false,
};

const clamp = (value, [min, max], fallback) => { const n = Math.round(Number(value)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

// A usable config from whatever is stored (or nothing); the palette icons imply a deployment.
export function normalizePa(raw, iconId = '') {
  const base = { ...PA_DEFAULTS, ...(iconId === 'pa-flown-array' ? { deployment: 'flown', topKind: 'lineLarge', side: 'lr' } : {}), ...(raw || {}) };
  return {
    deployment: PA_DEPLOYMENTS.some((d) => d.id === base.deployment) ? base.deployment : 'ground',
    side: PA_SIDES.some((s) => s.id === base.side) ? base.side : 'lr',
    topKind: PA_TOPS[base.topKind] ? base.topKind : PA_DEFAULTS.topKind,
    tops: clamp(base.tops, PA_LIMITS.tops, PA_DEFAULTS.tops),
    subKind: PA_SUBS[base.subKind] ? base.subKind : PA_DEFAULTS.subKind,
    subs: clamp(base.subs, PA_LIMITS.subs, PA_DEFAULTS.subs),
    subArrangement: base.subArrangement === 'row' ? 'row' : 'stacked',
    subSpot: base.subSpot === 'stage' ? 'stage' : 'floor',
    subsOnly: !!base.subsOnly,
    cabs: clamp(base.cabs, PA_LIMITS.cabs, PA_DEFAULTS.cabs),
    curve: PA_CURVES.some((c) => c.id === base.curve) ? base.curve : base.topKind === 'lineJCurve' ? 'jcurve' : 'gentle',
    flyHeight: clamp(base.flyHeight, PA_LIMITS.flyHeight, PA_DEFAULTS.flyHeight),
    hungSubs: clamp(base.hungSubs, PA_LIMITS.hungSubs, 0),
    groundSubs: clamp(base.groundSubs, PA_LIMITS.subs, 0),
    frontFills: clamp(base.frontFills, [0, 12], 0),
    delays: !!base.delays,
    label: typeof base.label === 'string' ? base.label.slice(0, 60) : '',
  };
}

function spread(count, perColumn) {
  const columns = [];
  let left = count;
  while (left > 0) { columns.push(Math.min(perColumn, left)); left -= perColumn; }
  return columns;
}

// Even split of `count` over `columns`, the extra ones going to the middle.
function distribute(count, columns) {
  const result = Array(columns).fill(Math.floor(count / columns));
  let extra = count % columns;
  const order = [...Array(columns).keys()].sort((a, b) => Math.abs(a - (columns - 1) / 2) - Math.abs(b - (columns - 1) / 2));
  for (const index of order) { if (extra <= 0) break; result[index] += 1; extra -= 1; }
  return result;
}

// Every cabinet as a box (feet, relative to the footprint's centre, y from the ground), plus poles and rigging.
export function paLayout(config) {
  const cfg = normalizePa(config);
  const top = PA_TOPS[cfg.topKind]; const sub = PA_SUBS[cfg.subKind];
  const boxes = []; const poles = []; const rigging = [];
  const pushColumn = (kind, spec, x, y, z, count, tiltStep = 0) => {
    let level = y;
    for (let i = 0; i < count; i += 1) { boxes.push({ kind, x, y: level, z, w: spec.w, h: spec.h, d: spec.d, tilt: tiltStep * i }); level += spec.h; }
    return level;
  };

  if (cfg.subsOnly) {
    // Just the subwoofers (the stack that goes with a flown array): a column or row on the floor or deck.
    const columns = cfg.subs === 0 ? [] : (cfg.subArrangement === 'row' ? Array(Math.min(cfg.subs, 12)).fill(1) : spread(cfg.subs, MAX_STACK));
    let top = 0;
    columns.forEach((count, c) => { top = Math.max(top, pushColumn('sub', sub, (c - (columns.length - 1) / 2) * sub.w, 0, 0, count)); });
    return { cfg, boxes, poles, rigging, width: Math.max(columns.length * sub.w, sub.w), depth: sub.d, height: top, flown: false };
  }

  if (cfg.deployment === 'flown' || cfg.deployment === 'flownStack') {
    const columnTop = cfg.flyHeight + (top.line ? Array.from({ length: cfg.cabs }, (_, i) => top.h * Math.cos(curveAngle(cfg.curve, i, cfg.cabs))).reduce((a, b) => a + b, 0) : cfg.cabs * top.h);
    if (top.line) boxes.push(...hungLineCabinets(top, cfg.cabs, columnTop, (i) => curveAngle(cfg.curve, i, cfg.cabs)).boxes);
    else for (let i = 0; i < cfg.cabs; i += 1) boxes.push({ kind: 'top', x: 0, y: columnTop - (i + 1) * top.h, z: 0, w: top.w, h: top.h, d: top.d, tilt: 0 });
    const barTop = columnTop + 0.3;
    const rearEdge = Math.min(...boxes.map((b) => b.z - (b.d * Math.cos(b.tilt) + b.h * Math.sin(b.tilt)) / 2));
    let width = top.w; let depth = Math.max(top.d, top.d / 2 - rearEdge);
    if (cfg.hungSubs > 0) {
      const columns = spread(cfg.hungSubs, MAX_STACK);
      const z = rearEdge - sub.d / 2 - 0.4;
      columns.forEach((count, c) => {
        const x = (c - (columns.length - 1) / 2) * sub.w;
        for (let i = 0; i < count; i += 1) boxes.push({ kind: 'sub', x, y: columnTop - (i + 1) * sub.h, z, w: sub.w, h: sub.h, d: sub.d, tilt: 0 });
      });
      width = Math.max(width, columns.length * sub.w); depth = top.d / 2 - (z - sub.d / 2);
      rigging.push({ x: 0, y: columnTop, z, w: columns.length * sub.w * 1.05, h: 0.3, d: 1.2 });
      for (const dx of [-0.38, 0.38]) rigging.push({ x: dx * columns.length * sub.w, y: barTop, z, w: 0.06, h: Math.max(2, 24 - barTop), d: 0.06 });
    }
    rigging.push({ x: 0, y: columnTop, z: -0.2, w: width * 1.05, h: 0.3, d: 1.2 });
    for (const dx of [-0.38, 0.38]) rigging.push({ x: dx * width, y: barTop, z: -0.2, w: 0.06, h: 24 - barTop > 2 ? 24 - barTop : 4, d: 0.06 });
    let groundTop = 0;
    if (cfg.groundSubs > 0 && cfg.deployment === 'flown') {
      const columns = cfg.subArrangement === 'row' ? Array(Math.min(cfg.groundSubs, 8)).fill(1) : spread(cfg.groundSubs, MAX_STACK);
      columns.forEach((count, c) => { const x = (c - (columns.length - 1) / 2) * sub.w; groundTop = Math.max(groundTop, pushColumn('sub', sub, x, 0, 0, count)); });
      width = Math.max(width, columns.length * sub.w); depth = Math.max(depth, sub.d);
    }
    return { cfg, boxes, poles, rigging, width, depth, height: Math.max(barTop + 1, groundTop, ...rigging.map((r) => r.y + r.h)), flown: true };
  }

  // Ground-based: subs form the base, tops go on them (stacked, or each on a pole).
  const subColumns = cfg.subs === 0 ? [] : (cfg.subArrangement === 'row' || cfg.deployment === 'pole' ? Array(Math.min(cfg.subs, 12)).fill(1) : spread(cfg.subs, MAX_STACK));
  const columnTops = [];
  subColumns.forEach((count, c) => {
    const x = (c - (subColumns.length - 1) / 2) * sub.w;
    columnTops.push({ x, y: pushColumn('sub', sub, x, 0, 0, count) });
  });
  const tiltStep = top.line ? 0.035 : 0;
  const kind = top.line ? 'line' : 'top';
  if (cfg.deployment === 'pole' || (subColumns.length === 0 && !top.line)) {
    // Each top on a pole: over a sub when there is one, on a stand otherwise.
    const spots = subColumns.length ? columnTops : (() => { const standCount = Math.min(cfg.tops, 6); return Array.from({ length: standCount }, (_, i) => ({ x: (i - (standCount - 1) / 2) * (top.w + 0.4), y: 0 })); })();
    const share = distribute(cfg.tops, spots.length);
    spots.forEach((spot, i) => {
      if (!share[i]) return;
      const poleHeight = subColumns.length ? 3.2 : 5.2;
      poles.push({ x: spot.x, z: 0, y: spot.y, h: poleHeight });
      pushColumn(kind, top, spot.x, spot.y + poleHeight, 0, share[i], tiltStep);
    });
  } else if (subColumns.length) {
    // Tops stacked in one column on the middle of the subs.
    const near = columnTops.filter((column) => Math.abs(column.x) <= sub.w * 0.75);
    const baseY = Math.max(...(near.length ? near : columnTops).map((column) => column.y));
    pushColumn(kind, top, 0, baseY, 0, cfg.tops, tiltStep);
  } else {
    // A line array with no subs: a column on a low base plate.
    boxes.push({ kind: 'plate', x: 0, y: 0, z: 0, w: top.w * 1.1, h: 0.3, d: top.d * 1.2, tilt: 0 });
    pushColumn(kind, top, 0, 0.3, 0, cfg.tops, tiltStep);
  }
  const maxX = Math.max(...boxes.map((b) => Math.abs(b.x) + b.w / 2));
  const maxZ = Math.max(...boxes.map((b) => Math.abs(b.z) + b.d / 2));
  const height = Math.max(...boxes.map((b) => b.y + b.h), ...poles.map((p) => p.y + p.h));
  return { cfg, boxes, poles, rigging, width: maxX * 2, depth: maxZ * 2, height, flown: false };
}

export function paCounts(config) {
  const cfg = normalizePa(config);
  const subs = cfg.deployment === 'flown' ? cfg.hungSubs + cfg.groundSubs : cfg.deployment === 'flownStack' ? cfg.hungSubs + cfg.subs : cfg.subs;
  const tops = cfg.subsOnly ? 0 : cfg.deployment === 'flown' || cfg.deployment === 'flownStack' ? cfg.cabs : cfg.tops;
  const sides = cfg.side === 'lr' ? 2 : 1;
  return { tops, subs, perSide: tops + subs, total: (tops + subs) * sides, sides };
}

export function paDescribe(config) {
  const cfg = normalizePa(config);
  const top = PA_TOPS[cfg.topKind]; const sub = PA_SUBS[cfg.subKind];
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const stackedFly = cfg.deployment === 'flownStack';
  const subCount = cfg.deployment === 'flown' ? cfg.hungSubs + cfg.groundSubs : stackedFly ? cfg.hungSubs + cfg.subs : cfg.subs;
  const parts = [];
  if (cfg.subsOnly) return `${plural(cfg.subs, sub.short)} stacked ${cfg.subSpot === 'stage' ? 'on the stage' : 'on the floor'}`;
  if (cfg.deployment === 'flown' || stackedFly) parts.push(`${plural(cfg.cabs, top.line ? 'box' : 'top')} (${top.short}) flown at ${cfg.flyHeight} ft${top.line ? `, ${(PA_CURVES.find((c) => c.id === cfg.curve) || PA_CURVES[1]).label.toLowerCase()}` : ''}`);
  else parts.push(plural(cfg.tops, top.short));
  if (subCount) parts.push(plural(subCount, sub.short) + (cfg.deployment === 'flown' && cfg.hungSubs && cfg.groundSubs ? ` (${cfg.hungSubs} hung, ${cfg.groundSubs} ground)` : stackedFly ? `${cfg.hungSubs ? ` (${cfg.hungSubs} hung, ${cfg.subs} stacked` : ' (stacked'} ${cfg.subSpot === 'stage' ? 'on the stage' : 'on the floor'})` : cfg.deployment === 'flown' && cfg.hungSubs ? ' hung' : ''));
  return parts.join(' + ');
}

export function paLabel(config, sideWord = '') {
  const cfg = normalizePa(config);
  const kind = cfg.subsOnly ? 'Subs' : { ground: 'Ground stack', pole: 'Pole-mounted tops', flown: 'Flown PA', flownStack: 'Flown PA' }[cfg.deployment];
  return cfg.label || `${kind}${sideWord ? ` ${sideWord}` : ''}`;
}

const SIDE_WORD = { l: 'L', r: 'R', c: 'Centre' };

// (a, b) in the audience-at-bottom frame (a along the audience edge from house left, b from upstage down) -> canvas px.
function framePoint(a, b, A, B, edge) {
  if (edge === 'top') return [A - a, B - b];
  if (edge === 'left') return [B - b, a];
  if (edge === 'right') return [b, A - a];
  return [a, b];
}
const FACING = { bottom: 0, top: 180, left: 90, right: -90 };

// The elements to add to a scene for a PA system: one per side, plus any front fills and delay speakers. Ground
// stacks go on the floor just outside the stage ends; flown arrays hang at the downstage corners.
export function paPlacement(config, { stage, unit = 'ft', layerId }) {
  const cfg = normalizePa(config);
  const scale = stage.scale; const perFoot = unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1;
  const toPx = (feet) => feet * perFoot * scale;
  const edge = stage.audienceEdge || 'bottom';
  const alongEdge = edge === 'left' || edge === 'right';
  const A = alongEdge ? stage.depthPx : stage.widthPx; const B = alongEdge ? stage.widthPx : stage.depthPx;
  const layout = paLayout(cfg);
  const footW = Math.max(layout.width, 1.5) * perFoot; const footD = Math.max(layout.depth, 1.5) * perFoot;
  const stamp = Date.now().toString(36);
  const elements = [];
  let n = 0;
  const make = (iconId, a, b, extra) => {
    const [fx, fy] = framePoint(a, b, A, B, edge);
    n += 1;
    elements.push({ id: `el_${stamp}_pa${n}`, layerId, iconId, x: stage.x + fx, y: stage.y + fy, rotation: FACING[edge] ?? 0, scaleX: 1, scaleY: 1, ...extra });
  };
  const sides = cfg.side === 'lr' ? ['l', 'r'] : [cfg.side];
  const gap = toPx(1.5);
  for (const side of sides) {
    const a = side === 'l' ? -(toPx(footW) / 2 + gap) : side === 'r' ? A + toPx(footW) / 2 + gap : A / 2;
    const flown = layout.flown;
    const b = flown ? B - toPx(footD) / 2 - toPx(1) : side === 'c' ? B + toPx(footD) / 2 + toPx(2) : B - toPx(footD) / 2;
    make(flown ? 'pa-flown-array' : 'pa-ground-stack', flown && side !== 'c' ? (side === 'l' ? toPx(1) : A - toPx(1)) : a, b, {
      label: paLabel(cfg, SIDE_WORD[side]), pa: { ...cfg, side }, realWidth: Math.round(footW * 100) / 100, realDepth: Math.round(footD * 100) / 100,
    });
    if (cfg.deployment === 'flownStack' && cfg.subs > 0) {
      // The stacked subs are their own item, on the floor beside the stage or on the deck at its downstage end.
      const subCfg = { ...cfg, deployment: 'ground', subsOnly: true, side };
      const subLayout = paLayout(subCfg);
      const subW = Math.max(subLayout.width, 1.5) * perFoot; const subD = Math.max(subLayout.depth, 1.5) * perFoot;
      const onStage = cfg.subSpot === 'stage';
      const sa = onStage ? (side === 'l' ? toPx(subW) / 2 + toPx(2.5) : side === 'r' ? A - toPx(subW) / 2 - toPx(2.5) : A / 2) : a;
      const sb = onStage ? B - toPx(subD) / 2 - toPx(0.5) : side === 'c' ? B + toPx(subD) / 2 + toPx(2) : B - toPx(subD) / 2;
      make('pa-ground-stack', sa, sb, { label: paLabel(subCfg, SIDE_WORD[side]), pa: subCfg, realWidth: Math.round(subW * 100) / 100, realDepth: Math.round(subD * 100) / 100 });
    }
  }
  if (cfg.frontFills > 0) {
    const wide = cfg.frontFills * 1.3 * perFoot;
    make('pa-front-fill', A / 2, B - toPx(0.7), { label: `Front fills ×${cfg.frontFills}`, realWidth: Math.round(wide * 100) / 100, realDepth: Math.round(1 * perFoot * 100) / 100 });
  }
  if (cfg.delays) {
    for (const a of [A * 0.12, A * 0.88]) make('delay-speaker', a, B + toPx(40), { label: 'Delay' });
  }
  return elements;
}
