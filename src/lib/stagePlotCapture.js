import { stagePixelGeometry, stageOutlinePoints, thrustRectPx } from './canvasEngine/stageGeometry.js';
import { footprintBoxes } from './canvasEngine/overlap.js';
import { seatingLayout } from './canvasEngine/seating.js';
import { zoneCentre } from './canvasEngine/zoneShapes.js';

// The saved picture of a stage plot (the page tab, the printed rider) should be the plot itself, not the empty
// editing canvas around it. This finds the smallest box, in canvas pixels, that holds the stage and everything that
// is drawn on or beyond it: gear placed off the stage (a front-of-house mixer, a tent), seating, risers, notes and
// pen lines. With everything on the stage that box is the stage, so the stage fills the picture.
const PAD = 18; // breathing room round the outermost thing
const LABEL = 26; // names and number badges sit just under an icon

export function sceneContentBounds(scene, icons = {}) {
  const g = stagePixelGeometry(scene);
  // The stage's size labels are drawn just outside its left and top edges, so they count as part of the stage.
  const box = { left: g.x - 64, top: g.y - 26, right: g.x + g.widthPx, bottom: g.y + g.depthPx };
  const grow = (x1, y1, x2, y2) => {
    box.left = Math.min(box.left, x1); box.top = Math.min(box.top, y1);
    box.right = Math.max(box.right, x2); box.bottom = Math.max(box.bottom, y2);
  };
  const hiddenLayers = new Set((scene.layers || []).filter((layer) => layer.visible === false).map((layer) => layer.id));
  const shown = (item) => !item.layerId || !hiddenLayers.has(item.layerId);

  if (g.shape === 'thrust') { const t = thrustRectPx(g); grow(t.x, t.y, t.x + t.width, t.y + t.height); }
  const outline = stageOutlinePoints(g);
  if (outline) for (let i = 0; i < outline.length; i += 2) grow(outline[i], outline[i + 1], outline[i], outline[i + 1]);

  for (const element of scene.elements || []) {
    if (!shown(element)) continue;
    const boxes = footprintBoxes(element, scene, icons);
    if (!boxes.length) { grow(element.x - 80, element.y - 28, element.x + 80, element.y + 28 + LABEL); continue; }
    for (const b of boxes) {
      const c = Math.cos(b.a); const s = Math.sin(b.a);
      const reachX = Math.abs(b.hw * c) + Math.abs(b.hh * s);
      const reachY = Math.abs(b.hw * s) + Math.abs(b.hh * c);
      grow(b.cx - reachX, b.cy - reachY, b.cx + reachX, b.cy + reachY + LABEL);
    }
  }
  for (const zone of scene.zones || []) {
    const c = zoneCentre(zone);
    const reach = Math.hypot(zone.width || 0, zone.depth || 0) / 2 * g.scale; // generous: covers any turn
    grow(g.x + c.x * g.scale - reach, g.y + c.y * g.scale - reach, g.x + c.x * g.scale + reach, g.y + c.y * g.scale + reach);
  }
  for (const section of scene.seating || []) {
    const { box: seats } = seatingLayout(section, scene, g);
    grow(seats.x, seats.y, seats.x + seats.width, seats.y + seats.height);
  }
  for (const note of scene.annotations || []) {
    if (shown(note)) grow(note.x, note.y, note.x + 170, note.y + 60);
  }
  for (const stroke of scene.strokes || []) {
    if (!shown(stroke)) continue;
    for (let i = 0; i < (stroke.points || []).length; i += 2) grow(stroke.points[i], stroke.points[i + 1], stroke.points[i], stroke.points[i + 1]);
  }

  return { left: box.left - PAD, top: box.top - PAD, right: box.right + PAD, bottom: box.bottom + PAD };
}

// How to draw the canvas so that `bounds` fills a viewport of the given size: the scale, where the stage origin
// goes, and the rectangle of the viewport to save. The scale may grow beyond 1 so a small stage still fills the picture.
export function fitBoundsToViewport(bounds, viewportWidth, viewportHeight, maxScale = 4) {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const scale = Math.max(0.05, Math.min(viewportWidth / width, viewportHeight / height, maxScale));
  const cropWidth = width * scale;
  const cropHeight = height * scale;
  const cropX = (viewportWidth - cropWidth) / 2;
  const cropY = (viewportHeight - cropHeight) / 2;
  return { scale, x: cropX - bounds.left * scale, y: cropY - bounds.top * scale, crop: { x: cropX, y: cropY, width: cropWidth, height: cropHeight } };
}
