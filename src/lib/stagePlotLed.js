// LED video walls for the stage plot: the cabinets, the arithmetic a video tech actually does (pixels, processing,
// power, weight, rigging) and where the wall goes on the plot. Pure functions, shared by the dialog, the plot, the 3D
// view and the tests. Weights, power and port capacities are planning estimates, not manufacturer data.

export const LED_PITCHES = [1.2, 1.5, 1.9, 2.6, 2.9, 3.9, 4.8, 5.9, 6.9, 10];

// Cabinet sizes in mm. kg is the typical weight of one cabinet (indoor / outdoor-rated).
export const LED_CABINETS = {
  '500x500': { label: '500 × 500 mm', w: 500, h: 500, kgIndoor: 8, kgOutdoor: 9.5 },
  '500x1000': { label: '500 × 1000 mm', w: 500, h: 1000, kgIndoor: 14, kgOutdoor: 17 },
  '600x337': { label: '600 × 337.5 mm (16:9 cabinet)', w: 600, h: 337.5, kgIndoor: 6.5, kgOutdoor: 8 },
  '1000x1000': { label: '1000 × 1000 mm', w: 1000, h: 1000, kgIndoor: 28, kgOutdoor: 34 },
};

export const LED_ENVIRONMENTS = {
  indoor: { label: 'Indoor', nits: 1200, avgWm2: 220, maxWm2: 660, ip: 'IP20' },
  outdoor: { label: 'Outdoor (weatherproof)', nits: 5500, avgWm2: 320, maxWm2: 900, ip: 'IP65' },
};

export const LED_MOUNTS = [
  { id: 'flown', label: 'Flown (hung from rigging)', blurb: 'Hung from a bumper and chain hoists, bottom edge at the height you set.' },
  { id: 'ground', label: 'Ground stacked', blurb: 'Stacked on the deck on a base frame, braced or ballasted.' },
];

// Network data: a gigabit port drives roughly this many pixels at 60 Hz, 8-bit.
export const LED_PROCESSORS = {
  novastar: { label: 'Novastar-class processor', portPixels: 650000 },
  brompton: { label: 'Brompton-class processor', portPixels: 525000 },
  disguise: { label: 'Media-server direct (pixel-mapped)', portPixels: 500000 },
};

export const LED_INPUTS = ['HDMI', 'SDI (3G/12G)', 'DisplayPort', 'SDI + HDMI (switcher)', 'NDI / network'];

export const LED_POWER = {
  us120: { label: '120 V · 20 A circuits', volts: 120, amps: 20 },
  us208: { label: '208 V · 20 A circuits', volts: 208, amps: 20 },
  eu230: { label: '230 V · 16 A circuits', volts: 230, amps: 16 },
};

export const LED_CONTENT = [
  { id: 'show', label: 'Show visual (gradient)' },
  { id: 'bars', label: 'Test pattern (colour bars)' },
  { id: 'logo', label: 'Logo / title card' },
];

export const LED_LIMITS = { cols: [1, 40], rows: [1, 24], curve: [0, 120], bottom: [0, 40] };

export const LED_DEFAULTS = {
  pitch: 2.9, cabinet: '500x500', environment: 'indoor', cols: 8, rows: 4, curve: 0, mount: 'flown', bottom: 10,
  processor: 'novastar', input: 'HDMI', power: 'us120', content: 'show', contentText: '', label: '', fit: '',
};

const clampInt = (value, [min, max], fallback) => { const n = Math.round(Number(value)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

export function normalizeLed(raw) {
  const base = { ...LED_DEFAULTS, ...(raw || {}) };
  const pitch = Number(base.pitch);
  const mount = LED_MOUNTS.some((m) => m.id === base.mount) ? base.mount : 'flown';
  return {
    pitch: LED_PITCHES.includes(pitch) ? pitch : LED_DEFAULTS.pitch,
    cabinet: LED_CABINETS[base.cabinet] ? base.cabinet : LED_DEFAULTS.cabinet,
    environment: LED_ENVIRONMENTS[base.environment] ? base.environment : 'indoor',
    cols: clampInt(base.cols, LED_LIMITS.cols, LED_DEFAULTS.cols),
    rows: clampInt(base.rows, LED_LIMITS.rows, LED_DEFAULTS.rows),
    curve: clampInt(base.curve, LED_LIMITS.curve, 0),
    mount,
    bottom: clampInt(base.bottom, LED_LIMITS.bottom, mount === 'flown' ? 10 : 1),
    processor: LED_PROCESSORS[base.processor] ? base.processor : 'novastar',
    input: LED_INPUTS.includes(base.input) ? base.input : 'HDMI',
    power: LED_POWER[base.power] ? base.power : 'us120',
    content: LED_CONTENT.some((c) => c.id === base.content) ? base.content : 'show',
    contentText: typeof base.contentText === 'string' ? base.contentText.slice(0, 40) : '',
    label: typeof base.label === 'string' ? base.label.slice(0, 60) : '',
    // 'stage' = a backdrop as wide as the stage, flush with its back edge and starting at the floor.
    fit: base.fit === 'stage' ? 'stage' : '',
  };
}

const STANDARD_RATIOS = [['16:9', 16 / 9], ['16:10', 1.6], ['4:3', 4 / 3], ['3:2', 1.5], ['1:1', 1], ['2:1', 2], ['21:9', 21 / 9], ['32:9', 32 / 9], ['3:1', 3], ['9:16', 9 / 16]];
const MM_TO_FT = 1 / 304.8;

export function ledSpec(config) {
  const cfg = normalizeLed(config);
  const cab = LED_CABINETS[cfg.cabinet]; const env = LED_ENVIRONMENTS[cfg.environment];
  const cabPxW = Math.round(cab.w / cfg.pitch); const cabPxH = Math.round(cab.h / cfg.pitch);
  const widthMm = cab.w * cfg.cols; const heightMm = cab.h * cfg.rows;
  const pixelsW = cabPxW * cfg.cols; const pixelsH = cabPxH * cfg.rows;
  const totalPixels = pixelsW * pixelsH;
  const panels = cfg.cols * cfg.rows;
  const areaM2 = (widthMm / 1000) * (heightMm / 1000);
  const ratio = pixelsW / pixelsH;
  const nearest = STANDARD_RATIOS.reduce((best, entry) => (Math.abs(entry[1] - ratio) < Math.abs(best[1] - ratio) ? entry : best));
  const aspect = Math.abs(nearest[1] - ratio) / ratio < 0.03 ? nearest[0] : `${(Math.round(ratio * 100) / 100).toFixed(2)}:1`;
  const weightKg = panels * (cfg.environment === 'outdoor' ? cab.kgOutdoor : cab.kgIndoor);
  const avgW = Math.round(areaM2 * env.avgWm2); const maxW = Math.round(areaM2 * env.maxWm2);
  const supply = LED_POWER[cfg.power];
  const perCircuitW = supply.volts * supply.amps * 0.8;
  const processor = LED_PROCESSORS[cfg.processor];
  const dataPorts = Math.max(1, Math.ceil(totalPixels / processor.portPixels));
  const widthFt = widthMm * MM_TO_FT; const heightFt = heightMm * MM_TO_FT;
  // Curved walls: the cabinets sit on an arc, so the plan depth grows with the curve.
  const curveRad = (cfg.curve * Math.PI) / 180;
  const radiusFt = curveRad > 0.01 ? widthFt / curveRad : 0;
  const sagFt = radiusFt ? radiusFt * (1 - Math.cos(curveRad / 2)) : 0;
  const hoists = cfg.mount === 'flown' ? Math.max(2, Math.ceil(widthMm / 1000 / 2.5)) : 0;
  return {
    cfg, cabPxW, cabPxH, panels, pixelsW, pixelsH, totalPixels, aspect, areaM2,
    widthMm, heightMm, widthFt, heightFt, radiusFt, sagFt, depthFt: Math.max(0.5, 0.35 + sagFt),
    weightKg, weightLb: Math.round(weightKg * 2.20462), avgW, maxW,
    circuits: Math.max(1, Math.ceil(maxW / perCircuitW)), amps: Math.round((maxW / supply.volts) * 10) / 10,
    dataPorts, hoists, nits: env.nits, ip: env.ip,
    minViewM: Math.round(cfg.pitch * 10) / 10,
    meets1080: pixelsW >= 1920 && pixelsH >= 1080,
    heightTopFt: cfg.bottom + heightFt,
    bottomFt: cfg.bottom,
  };
}

// How many panels fit across a stage `widthFt` wide without overhanging it, and how much is left over (ft).
export function ledFitToWidth(config, widthFt) {
  const cab = LED_CABINETS[normalizeLed(config).cabinet];
  const panelFt = cab.w * MM_TO_FT;
  const cols = clampInt(Math.floor(widthFt / panelFt + 1e-6), LED_LIMITS.cols, 1);
  return { cols, wallFt: cols * panelFt, gapFt: Math.max(0, widthFt - cols * panelFt), panelFt };
}

// The number of rows that keeps a wall of `cols` cabinets closest to a target aspect ratio.
export function rowsForAspect(config, ratio, cols = null) {
  const cfg = normalizeLed(config);
  const cab = LED_CABINETS[cfg.cabinet];
  const columns = cols || cfg.cols;
  return clampInt((cab.w * columns) / ratio / cab.h, LED_LIMITS.rows, cfg.rows);
}

export function ledLabel(config) {
  const spec = ledSpec(config);
  return spec.cfg.label || `LED wall ${spec.pixelsW}×${spec.pixelsH}`;
}

export function ledDescribe(config) {
  const spec = ledSpec(config);
  return `${spec.cfg.cols} × ${spec.cfg.rows} panels (${spec.panels}), P${spec.cfg.pitch} ${spec.cfg.environment}, ${spec.pixelsW} × ${spec.pixelsH} px`;
}

// An element for the scene, facing the audience. A fitted backdrop is as wide as the stage, flush with the back edge and
// starting at the floor; any other wall goes upstage centre.
export function ledPlacement(config, { stage, unit = 'ft', layerId }) {
  const perFoot = unit === 'm' ? 1 / 3.28084 : unit === 'in' ? 12 : 1;
  const edge = stage.audienceEdge || 'bottom';
  const alongEdge = edge === 'left' || edge === 'right';
  const A = alongEdge ? stage.depthPx : stage.widthPx; const B = alongEdge ? stage.widthPx : stage.depthPx;
  let cfg = normalizeLed(config);
  if (cfg.fit === 'stage') {
    const fitted = ledFitToWidth(cfg, A / stage.scale / perFoot);
    cfg = normalizeLed({ ...cfg, cols: fitted.cols, bottom: Math.min(cfg.bottom, cfg.mount === 'flown' ? LED_LIMITS.bottom[1] : 2) });
  }
  const spec = ledSpec(cfg);
  const depthPx = spec.depthFt * perFoot * stage.scale;
  const a = A / 2;
  const b = cfg.fit === 'stage' ? depthPx / 2 : Math.min(B * 0.12, 2 * perFoot * stage.scale) + depthPx / 2;
  const point = edge === 'top' ? [A - a, B - b] : edge === 'left' ? [B - b, a] : edge === 'right' ? [b, A - a] : [a, b];
  const rotation = { bottom: 0, top: 180, left: 90, right: -90 }[edge] ?? 0;
  return [{
    id: `el_${Date.now().toString(36)}_led`, layerId, iconId: 'led-wall', x: stage.x + point[0], y: stage.y + point[1], rotation, scaleX: 1, scaleY: 1,
    label: ledLabel(cfg), led: spec.cfg,
    realWidth: Math.round(spec.widthFt * perFoot * 100) / 100, realDepth: Math.round(spec.depthFt * perFoot * 100) / 100,
  }];
}
