import { stagePixelGeometry } from './stageGeometry.js';
import { zoneCentre, pointInZone } from './zoneShapes.js';

// "Centre it in its closest stage location": an icon (or a group of them) goes to the middle of the smallest riser,
// level or zone it is standing in, or to the middle of the stage when it is not in one; a riser goes to the middle of
// the bigger riser it sits on, or of the stage. Positions here are scene units measured from the stage corner.

function areas(scene, excludeZoneId) {
  const stage = scene.stage || {};
  const list = [{ kind: 'stage', name: 'the stage', cx: (stage.width || 0) / 2, cy: (stage.depth || 0) / 2, size: (stage.width || 0) * (stage.depth || 0), contains: (x, y) => x >= 0 && x <= stage.width && y >= 0 && y <= stage.depth }];
  for (const zone of scene.zones || []) {
    if (zone.id === excludeZoneId) continue;
    const c = zoneCentre(zone);
    list.push({ kind: 'zone', id: zone.id, name: zone.name || 'zone', cx: c.x, cy: c.y, size: (zone.width || 0) * (zone.depth || 0), contains: (x, y) => pointInZone(zone, x, y) });
  }
  return list;
}

// The area a point belongs to: the smallest one that contains it, else the nearest centre.
export function nearestArea(scene, x, y, { excludeZoneId = null, largerThan = 0 } = {}) {
  const all = areas(scene, excludeZoneId).filter((a) => a.kind === 'stage' || a.size > largerThan);
  const inside = all.filter((a) => a.contains(x, y)).sort((a, b) => a.size - b.size);
  if (inside.length) return inside[0];
  return [...all].sort((a, b) => Math.hypot(a.cx - x, a.cy - y) - Math.hypot(b.cx - x, b.cy - y))[0];
}

const AXES = { both: [true, true], x: [true, false], y: [false, true] };

// Moves the selected icons, as a group (keeping how they are arranged), so their middle is the middle of their
// closest area. axis: 'both', 'x' (across) or 'y' (front to back). Returns the new elements and the area used.
export function centerElementsInArea(scene, ids, axis = 'both') {
  const idSet = new Set(ids);
  const picked = scene.elements.filter((e) => idSet.has(e.id));
  if (!picked.length) return { elements: scene.elements, area: null };
  const geometry = stagePixelGeometry(scene);
  const xs = picked.map((e) => e.x); const ys = picked.map((e) => e.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2; const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const area = nearestArea(scene, (midX - geometry.x) / geometry.scale, (midY - geometry.y) / geometry.scale);
  const [moveX, moveY] = AXES[axis] || AXES.both;
  const dx = moveX ? geometry.x + area.cx * geometry.scale - midX : 0;
  const dy = moveY ? geometry.y + area.cy * geometry.scale - midY : 0;
  return { elements: scene.elements.map((e) => (idSet.has(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e)), area };
}

// Moves a riser or zone to the middle of the bigger riser it sits on, or of the stage. Icons standing on it come
// along. Returns the updated scene and the area used.
export function centerZoneInArea(scene, zoneId, axis = 'both') {
  const zone = (scene.zones || []).find((z) => z.id === zoneId);
  if (!zone) return { scene, area: null };
  const c = zoneCentre(zone);
  const area = nearestArea(scene, c.x, c.y, { excludeZoneId: zoneId, largerThan: (zone.width || 0) * (zone.depth || 0) });
  const [moveX, moveY] = AXES[axis] || AXES.both;
  const r = (v) => Math.round(v * 100) / 100;
  const dx = moveX ? area.cx - c.x : 0; const dy = moveY ? area.cy - c.y : 0;
  const geometry = stagePixelGeometry(scene);
  const carried = (e) => pointInZone(zone, (e.x - geometry.x) / geometry.scale, (e.y - geometry.y) / geometry.scale);
  return {
    area,
    scene: {
      ...scene,
      zones: scene.zones.map((z) => (z.id === zoneId ? { ...z, x: r((z.x || 0) + dx), y: r((z.y || 0) + dy) } : z)),
      elements: (scene.elements || []).map((e) => (carried(e) ? { ...e, x: e.x + dx * geometry.scale, y: e.y + dy * geometry.scale } : e)),
    },
  };
}
