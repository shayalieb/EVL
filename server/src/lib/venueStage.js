// A venue's saved stage: { width, depth, unit, shape, audienceEdge, note? }. Anything malformed is rejected rather
// than stored, because stage plots read these numbers straight into the canvas.
const UNITS = ['ft', 'm', 'in'];
const SHAPES = ['rectangle', 'rounded', 'thrust', 'circle', 'semicircle', 'lshape'];
const EDGES = ['bottom', 'top', 'left', 'right'];

// Returns a clean stage object, null (clear it), or undefined (invalid).
export function sanitizeVenueStage(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const width = Number(value.width);
  const depth = Number(value.depth);
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0 || width > 2000 || depth > 2000) return undefined;
  if (!UNITS.includes(value.unit) || !SHAPES.includes(value.shape) || !EDGES.includes(value.audienceEdge)) return undefined;
  if (value.note != null && (typeof value.note !== 'string' || value.note.length > 300)) return undefined;
  const stage = { width: Math.round(width * 100) / 100, depth: Math.round(depth * 100) / 100, unit: value.unit, shape: value.shape, audienceEdge: value.audienceEdge };
  if (value.deckHeight != null) {
    const deckHeight = Number(value.deckHeight);
    if (!Number.isFinite(deckHeight) || deckHeight < 0 || deckHeight > 2000) return undefined;
    stage.deckHeight = Math.round(deckHeight * 100) / 100;
  }
  if (typeof value.note === 'string' && value.note.trim()) stage.note = value.note.trim();
  return stage;
}
