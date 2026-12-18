// Zones are named areas on the stage floor; a zone with a height is a level (riser, deck, tier). A zone has a shape,
// a size and a turn: x/y are the top-left of its (unturned) box, measured from the stage corner in the scene unit.

export const ZONE_SHAPES = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded rectangle' },
  { id: 'circle', label: 'Circle / oval' },
  { id: 'semicircle', label: 'Half circle' },
  { id: 'wedge', label: 'Wedge (triangle)' },
];

const ring = (count, point) => Array.from({ length: count }, (_, i) => point(i / count));

// Outline relative to the zone's centre, in the zone's own units. null for plain rectangles.
export function zoneLocalOutline(zone) {
  const w = Number(zone.width) || 1; const d = Number(zone.depth) || 1;
  switch (zone.shape) {
    case 'circle': return ring(48, (t) => [Math.cos(t * Math.PI * 2) * w / 2, Math.sin(t * Math.PI * 2) * d / 2]);
    case 'semicircle': return Array.from({ length: 25 }, (_, i) => [Math.cos((i / 24) * Math.PI) * w / 2, -d / 2 + Math.sin((i / 24) * Math.PI) * d]);
    case 'wedge': return [[-w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    default: return null;
  }
}

export const zoneCentre = (zone) => ({ x: (Number(zone.x) || 0) + (Number(zone.width) || 0) / 2, y: (Number(zone.y) || 0) + (Number(zone.depth) || 0) / 2 });

// Whether a point (scene units from the stage corner) is on the zone, allowing for its shape and turn.
export function pointInZone(zone, px, py) {
  const c = zoneCentre(zone);
  const a = (-(Number(zone.rotation) || 0) * Math.PI) / 180;
  const dx = px - c.x; const dy = py - c.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  const outline = zoneLocalOutline(zone);
  if (!outline) return Math.abs(lx) <= zone.width / 2 && Math.abs(ly) <= zone.depth / 2;
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [xi, yi] = outline[i]; const [xj, yj] = outline[j];
    if ((yi > ly) !== (yj > ly) && lx < ((xj - xi) * (ly - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
