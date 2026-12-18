import { stagePixelGeometry, stageOutlinePoints, thrustSize } from './canvasEngine/stageGeometry.js';
import { zoneLocalOutline, zoneCentre, pointInZone } from './canvasEngine/zoneShapes.js';
import { paLayout, normalizePa } from './stagePlotPa.js';
import { ledSpec } from './stagePlotLed.js';
import { trussLayout } from './stagePlotTruss.js';
import { seatingLayout, seatingPitch } from './canvasEngine/seating.js';

// A plain description of a plot's scene for the 3D view, in the scene's own units: x across the stage, z toward
// the bottom of the plot, y up. Kept free of any 3D library so it can be tested on its own.

const FEET_PER = { ft: 1, m: 3.28084, in: 1 / 12 };
const HEIGHT_FT = { 'Drums & Kits': 3, 'Percussion & Mallets': 3, 'Keyboards & Pianos': 3, 'Guitar & Bass Amps': 3, 'Electric & Bass Guitars': 3.5, 'Acoustic & Strings': 3.5, Woodwinds: 4, Brass: 4, 'Audio & Stage Infrastructure': 3, 'Accessories & Utilities': 2, Amps: 3, Basses: 3.5, 'Brass & Woodwind': 4, 'DJ & Electronic': 3, Drums: 3, Guitars: 3.5, Keys: 3, Lighting: 8, Mics: 5, 'PA & AV': 3.5, 'Line Arrays': 3.5, Subwoofers: 2.5, 'Speaker Stacking': 5, Percussion: 3, Seating: 2.5, Staging: 1, Strings: 3.5, Utility: 1 };
const HEIGHT_BY_ID = [[/^(vocal-mic|wireless-handheld-mic|mic-handheld|talkback-mic)$/, 5], [/double-keyboard/, 4.6], [/line-array/, 24], [/front-fill/, 1], [/wedge|monitor|fill/, 1.5], [/riser|deck|step|ramp/, 1], [/speaker|stack|sub/, 5], [/stand|boom/, 5], [/di-box|box|pedal/, 0.5]];

// Base and top (above the deck) of each raised zone, in order: later zones stack on earlier ones they sit inside.
export function levelStack(levelZones) {
  const result = [];
  levelZones.forEach((zone, index) => {
    const centre = zoneCentre(zone);
    let base = 0;
    for (let i = 0; i < index; i += 1) if (pointInZone(levelZones[i], centre.x, centre.y)) base = Math.max(base, result[i].top);
    result.push({ base, top: base + zone.height });
  });
  return result;
}

export function itemHeightFt(icon, iconId = '') {
  const byId = HEIGHT_BY_ID.find(([pattern]) => pattern.test(iconId));
  return byId ? byId[1] : HEIGHT_FT[icon?.category] || 2;
}

export function build3dModel(scene, icons = {}) {
  const geometry = stagePixelGeometry(scene);
  const scale = geometry.scale;
  const unit = scene.unit || 'ft';
  const perFoot = 1 / (FEET_PER[unit] || 1); // units per foot
  const toUnits = (px) => px / scale;
  const outlinePx = stageOutlinePoints(geometry);
  const stageWidth = geometry.width; const stageDepth = geometry.depth;
  const outline = outlinePx
    ? outlinePx.reduce((all, value, index) => (index % 2 ? all : [...all, [toUnits(value - geometry.x), toUnits(outlinePx[index + 1] - geometry.y)]]), [])
    : null;
  let thrust = null;
  if (!outline && geometry.shape === 'thrust') {
    const edge = geometry.audienceEdge;
    const { across, length } = thrustSize(geometry);
    thrust = edge === 'left' || edge === 'right'
      ? { width: length, depth: across, x: edge === 'left' ? -length : stageWidth, z: (stageDepth - across) / 2 }
      : { width: across, depth: length, x: (stageWidth - across) / 2, z: edge === 'top' ? -length : stageDepth };
  }
  const deck = geometry.deckHeight;

  const pointInStage = (x, z) => {
    if (outline) {
      let inside = false;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
        const [xi, zi] = outline[i]; const [xj, zj] = outline[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    }
    const inRect = (r) => x >= r.x && x <= r.x + r.width && z >= r.z && z <= r.z + r.depth;
    return inRect({ x: 0, z: 0, width: stageWidth, depth: stageDepth }) || (thrust ? inRect(thrust) : false);
  };

  const levelZones = (scene.zones || []).filter((zone) => zone.height > 0);
  // A riser whose centre is inside an earlier riser stands on it, so its height adds to that riser's top.
  const stacked = levelStack(levelZones);
  const levels = levelZones.map((zone, index) => {
    const centre = zoneCentre(zone);
    return { base: stacked[index].base, top: stacked[index].top, name: zone.name || 'Riser', x: zone.x, z: zone.y, cx: centre.x, cz: centre.y, width: zone.width, depth: zone.depth, height: zone.height, rotation: zone.rotation || 0, outline: zoneLocalOutline(zone), color: zone.color || '#a5b4fc' };
  });

  const surfaceAt = (x, z) => {
    if (!pointInStage(x, z)) return 0;
    const raised = levelZones.reduce((top, zone, index) => (pointInZone(zone, x, z) ? Math.max(top, stacked[index].top) : top), 0);
    return deck + raised;
  };

  const items = (scene.elements || []).map((element) => {
    const icon = icons[element.iconId];
    const led = element.iconId === 'led-wall' ? ledSpec(element.led) : null;
    const truss = element.iconId === 'truss-structure' ? trussLayout(element.truss) : null;
    const pa = /^pa-(ground-stack|flown-array)$/.test(element.iconId) ? normalizePa(element.pa, element.iconId) : null;
    const linear = !!icon?.linearKind;
    const modelId = icon?.modelId || element.iconId;
    // A vocal or handheld mic placed on stage represents a human-height mic on a tripod.
    const standMic = /^(vocal-mic|wireless-handheld-mic|mic-handheld|talkback-mic)$/.test(modelId);
    const defaultSize = standMic ? { w: 1.8, d: 1.8 } : icon?.defaultSizeFt;
    const defaultWidth = defaultSize ? defaultSize.w * perFoot * (element.scaleX || 1) : (element.width || 56 * (element.scaleX || 1)) / scale;
    const defaultDepth = defaultSize ? defaultSize.d * perFoot * (element.scaleY || 1) : (element.height || 56 * (element.scaleY || 1)) / scale;
    const width = linear ? Math.max(1, (element.width || 120) / scale) : Math.max(0.2 * perFoot, standMic ? Math.max(1.8 * perFoot, element.realWidth || defaultWidth) : element.realWidth || defaultWidth);
    const depth = linear ? 0.6 * perFoot + 0.3 : Math.max(0.2 * perFoot, standMic ? Math.max(1.8 * perFoot, element.realDepth || defaultDepth) : element.realDepth || defaultDepth);
    const cx = toUnits(element.x - geometry.x); const cz = toUnits(element.y - geometry.y);
    // Standing on a riser lifts the item to the riser's top.
    // Gear on the stage stands on the deck (and on any riser); gear beside or in front of it stands on the floor.
    const onStage = pointInStage(cx, cz);
    const rotation = Number(element.rotation) || 0;
    // Every tower has its own floor contact. A roof or perimeter keeps one level header even when
    // its centre happens to fall on a riser or a leg straddles the stage edge.
    const base = pa && paLayout(pa).flown ? 0 : truss && truss.bases.length > 1 ? (onStage ? deck : 0) : surfaceAt(cx, cz);
    const angle = rotation * Math.PI / 180;
    const towerBases = truss?.bases.map(({ x, z }) => {
      const worldX = cx + (x * Math.cos(angle) - z * Math.sin(angle)) * perFoot;
      const worldZ = cz + (x * Math.sin(angle) + z * Math.cos(angle)) * perFoot;
      return { x, z, y: (surfaceAt(worldX, worldZ) - base) / perFoot };
    }) || null;
    return { id: element.id, iconId: element.iconId, name: (element.label || icon?.label || element.iconId || '').trim(), x: cx, z: cz, width, depth, height: (pa ? paLayout(pa).height : led ? led.heightTopFt : truss ? truss.height : itemHeightFt(icon, icon?.modelId || element.iconId)) * perFoot, pa: pa || null, led: led ? led.cfg : null, truss: truss ? truss.cfg : null, onStage, base, towerBases, rotation, svg: icon?.svg || null };
  });

  const seating = (scene.seating || []).map((section) => {
    const layout = seatingLayout(section, scene, geometry);
    const pitch = seatingPitch(unit);
    return {
      kind: section.kind, name: section.name || 'Seating',
      box: { x: toUnits(layout.box.x - geometry.x), z: toUnits(layout.box.y - geometry.y), width: toUnits(layout.box.width), depth: toUnits(layout.box.height) },
      seats: layout.seats.map((seat) => ({ x: toUnits(seat.x - geometry.x), z: toUnits(seat.y - geometry.y) })),
      tables: layout.tables.map((table) => ({ x: toUnits(table.x - geometry.x), z: toUnits(table.y - geometry.y), radius: toUnits(layout.tableRadius), seats: table.seats })),
      seatSize: pitch.seat * 0.7,
    };
  });

  const direction = { bottom: { x: 0, z: 1 }, top: { x: 0, z: -1 }, left: { x: -1, z: 0 }, right: { x: 1, z: 0 } }[geometry.audienceEdge] || { x: 0, z: 1 };
  return { unit, perFoot, width: stageWidth, depth: stageDepth, deck, outline, thrust, audience: direction, levels, items, seating };
}
