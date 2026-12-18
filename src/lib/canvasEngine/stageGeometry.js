export const DEFAULT_STAGE = {
  width: 40,
  depth: 24,
  x: 48,
  y: 58,
  shape: 'rectangle',
  audienceEdge: 'bottom',
  showGrid: true,
  showCenterLine: true,
  showSafeArea: true,
  safeArea: 2,
};

export const STAGE_PRESETS = [
  { id: 'corner', label: 'Small deck', width: 12, depth: 8 },
  { id: 'club', label: 'Small club', width: 24, depth: 16 },
  { id: 'ballroom', label: 'Ballroom', width: 32, depth: 20 },
  { id: 'festival', label: 'Festival', width: 40, depth: 32 },
  { id: 'theater', label: 'Theater', width: 48, depth: 32 },
  { id: 'large-festival', label: 'Large festival', width: 60, depth: 40 },
];

export const STAGE_SHAPES = [
  { id: 'rectangle', label: 'Rectangle', hint: 'Standard proscenium or deck' },
  { id: 'rounded', label: 'Rounded', hint: 'Softened corners' },
  { id: 'thrust', label: 'Thrust', hint: 'Extends into the audience' },
  { id: 'circle', label: 'In the round', hint: 'Audience all the way around' },
  { id: 'semicircle', label: 'Semicircle', hint: 'Flat at the back, curved toward the audience' },
  { id: 'lshape', label: 'L-shaped', hint: 'A corner is cut out, e.g. around a pillar or stairs' },
];

// The thrust (the part that pushes out into the audience), in the scene unit: how far it reaches (`length`) and how
// wide it is across (`across`). Both can be set on the stage; otherwise it is a modest default share of the stage.
export function thrustSize(stage) {
  const edge = stage.audienceEdge || 'bottom';
  const alongEdge = edge === 'left' || edge === 'right' ? stage.depth : stage.width; // the side the thrust grows from
  const reachBasis = edge === 'left' || edge === 'right' ? stage.width : stage.depth;
  const clamp = (value, fallback, max) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.min(Number(value), max) : fallback);
  return {
    across: clamp(stage.thrustWidth, Math.round(alongEdge * 0.3 * 100) / 100, alongEdge * 1.5),
    length: clamp(stage.thrustDepth, Math.round(reachBasis * 0.18 * 100) / 100, reachBasis * 2),
  };
}

// Where the thrust sits, in canvas pixels, centred on the audience edge.
export function thrustRectPx(geometry) {
  const { across, length } = thrustSize(geometry);
  const a = across * geometry.scale; const l = length * geometry.scale;
  const e = geometry.audienceEdge;
  if (e === 'left') return { x: geometry.x - l, y: geometry.y + (geometry.depthPx - a) / 2, width: l, height: a };
  if (e === 'right') return { x: geometry.x + geometry.widthPx, y: geometry.y + (geometry.depthPx - a) / 2, width: l, height: a };
  if (e === 'top') return { x: geometry.x + (geometry.widthPx - a) / 2, y: geometry.y - l, width: a, height: l };
  return { x: geometry.x + (geometry.widthPx - a) / 2, y: geometry.y + geometry.depthPx, width: a, height: l };
}

// Shapes drawn as a custom outline (everything else is a rectangle, optionally rounded or with a thrust).
export const OUTLINE_SHAPES = ['circle', 'semicircle', 'lshape'];

// The outline of a custom stage shape as flat [x1, y1, x2, y2, …] points inside the stage's own box. It is drawn in
// a frame where the audience is below, then turned to the real audience edge, so "back" always means upstage.
export function stageOutlinePoints(geometry) {
  const { shape, audienceEdge, x, y, widthPx, depthPx } = geometry;
  const local = [];
  if (shape === 'circle') {
    for (let i = 0; i < 72; i += 1) local.push([0.5 + 0.5 * Math.cos((i / 72) * Math.PI * 2), 0.5 + 0.5 * Math.sin((i / 72) * Math.PI * 2)]);
  } else if (shape === 'semicircle') {
    for (let i = 0; i <= 36; i += 1) local.push([0.5 + 0.5 * Math.cos((i / 36) * Math.PI), Math.sin((i / 36) * Math.PI)]);
  } else if (shape === 'lshape') {
    local.push([0, 0], [0.55, 0], [0.55, 0.45], [1, 0.45], [1, 1], [0, 1]);
  } else {
    return null;
  }
  const turn = ([a, d]) => {
    if (audienceEdge === 'top') return [a, 1 - d];
    if (audienceEdge === 'right') return [d, a];
    if (audienceEdge === 'left') return [1 - d, a];
    return [a, d];
  };
  return local.flatMap((point) => { const [u, v] = turn(point); return [x + u * widthPx, y + v * depthPx]; });
}

// Presets are defined in feet; show them in the scene's unit, rounded to something a person would say out loud.
export function presetSize(preset, unit) {
  if (unit === 'm') return { width: Math.round(preset.width * 0.3048 * 2) / 2, depth: Math.round(preset.depth * 0.3048 * 2) / 2 };
  if (unit === 'in') return { width: preset.width * 12, depth: preset.depth * 12 };
  return { width: preset.width, depth: preset.depth };
}

export function stageDefinition(scene) {
  const stage = { ...DEFAULT_STAGE, ...(scene?.stage || {}) };
  const defaultHeight = scene?.unit === 'm' ? 3 / 3.28084 : scene?.unit === 'in' ? 36 : 3;
  const height = stage.deckHeight == null ? defaultHeight : Number(stage.deckHeight);
  return { ...stage, deckHeight: Number.isFinite(height) && height >= 0 ? height : defaultHeight };
}

export function stagePixelGeometry(scene) {
  const stage = stageDefinition(scene);
  const scale = Math.max(1, Number(scene?.scalePxPerUnit) || 20);
  return { ...stage, widthPx: stage.width * scale, depthPx: stage.depth * scale, scale };
}

export function convertStageUnits(scene, nextUnit) {
  if (!scene || scene.unit === nextUnit) return scene;
  const metersPerUnit = { in: 0.0254, ft: 0.3048, m: 1 };
  const factor = (metersPerUnit[scene.unit] || 0.3048) / (metersPerUnit[nextUnit] || 0.3048);
  const stage = stageDefinition(scene);
  return {
    ...scene,
    unit: nextUnit,
    scalePxPerUnit: scene.scalePxPerUnit / factor,
    gridSpacing: Math.max(0.25, scene.gridSpacing * factor),
    stage: {
      ...stage,
      width: Math.round(stage.width * factor * 100) / 100,
      depth: Math.round(stage.depth * factor * 100) / 100,
      deckHeight: Math.round(stage.deckHeight * factor * 100) / 100,
      safeArea: Math.round(stage.safeArea * factor * 100) / 100,
      ...(stage.thrustWidth ? { thrustWidth: Math.round(stage.thrustWidth * factor * 100) / 100 } : {}),
      ...(stage.thrustDepth ? { thrustDepth: Math.round(stage.thrustDepth * factor * 100) / 100 } : {}),
    },
    seating: (scene.seating || []).map((section) => ({
      ...section,
      x: Math.round((section.x || 0) * factor * 100) / 100,
      y: Math.round((section.y || 0) * factor * 100) / 100,
      ...(section.kind === 'standing' ? { width: Math.round((section.width || 0) * factor * 100) / 100, depth: Math.round((section.depth || 0) * factor * 100) / 100 } : {}),
    })),
    zones: (scene.zones || []).map((zone) => ({
      ...zone,
      width: Math.round(zone.width * factor * 100) / 100,
      depth: Math.round(zone.depth * factor * 100) / 100,
      x: Math.round((zone.x || 0) * factor * 100) / 100,
      y: Math.round((zone.y || 0) * factor * 100) / 100,
      ...(zone.height ? { height: Math.round(zone.height * factor * 100) / 100 } : {}),
    })),
  };
}
