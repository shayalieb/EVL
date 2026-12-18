import test from 'node:test';
import assert from 'node:assert/strict';
import { footprintBoxes, boxesOverlap, resolveOverlaps } from '../../src/lib/canvasEngine/overlap.js';
import { stagePixelGeometry } from '../../src/lib/canvasEngine/stageGeometry.js';
import { ledPlacement } from '../../src/lib/stagePlotLed.js';
import { trussPlacement } from '../../src/lib/stagePlotTruss.js';
import { paPlacement } from '../../src/lib/stagePlotPa.js';

const icons = {
  'led-wall': { category: 'PA & AV' }, 'truss-structure': { category: 'Staging' }, 'pa-flown-array': { category: 'PA & AV' }, 'pa-ground-stack': { category: 'PA & AV' }, 'vocal-mic': { category: 'Mics' },
};
const baseScene = () => ({ unit: 'ft', scalePxPerUnit: 10, stage: { x: 200, y: 100, width: 40, depth: 24, shape: 'rectangle', audienceEdge: 'bottom' }, elements: [], zones: [] });
const anyOverlap = (scene, a, b) => footprintBoxes(a, scene, icons).some((x) => footprintBoxes(b, scene, icons).some((y) => boxesOverlap(x, y, 0)));

test('boxes overlap only when they really touch, including turned ones', () => {
  const a = { cx: 0, cy: 0, hw: 10, hh: 2, a: 0 };
  assert.equal(boxesOverlap(a, { cx: 0, cy: 4.5, hw: 10, hh: 2, a: 0 }), false);
  assert.equal(boxesOverlap(a, { cx: 0, cy: 4.5, hw: 10, hh: 2, a: 0 }, 2), true, 'clearance counts');
  assert.equal(boxesOverlap(a, { cx: 0, cy: 3, hw: 10, hh: 2, a: Math.PI / 2 }), true);
});

test('a full-width LED backdrop that cuts into a perimeter truss moves clear of it, and the truss stays put', () => {
  const scene = baseScene();
  const geometry = stagePixelGeometry(scene);
  const truss = trussPlacement({ structure: 'perimeter', stageA: 40, stageB: 24 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const led = ledPlacement({ fit: 'stage', mount: 'ground', bottom: 0, rows: 5 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const placed = { ...scene, elements: [truss, led] };
  assert.equal(anyOverlap(placed, truss, led), true, 'starts out cutting into the truss');
  const { elements, moves } = resolveOverlaps(placed, [led.id], icons);
  const movedLed = elements.find((e) => e.id === led.id);
  assert.equal(elements.find((e) => e.id === truss.id).x, truss.x);
  assert.equal(elements.find((e) => e.id === truss.id).y, truss.y);
  assert.equal(anyOverlap(placed, elements.find((e) => e.id === truss.id), movedLed), false);
  assert.equal(movedLed.x, led.x, 'only moved along the depth of the stage, not sideways');
  assert.ok(Math.abs(movedLed.y - led.y) < 4 * 10, 'a short move: it goes just behind the truss, the closest clear space');
  assert.equal(moves.length, 1);
  assert.match(moves[0].name, /LED/i);
});

test('a truss placed over an LED wall leaves the truss alone and moves the wall', () => {
  const scene = baseScene();
  const geometry = stagePixelGeometry(scene);
  const led = ledPlacement({ fit: 'stage', mount: 'ground', bottom: 0, rows: 5 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const truss = trussPlacement({ structure: 'perimeter', stageA: 40, stageB: 24 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const { elements } = resolveOverlaps({ ...scene, elements: [led, truss] }, [truss.id], icons);
  assert.equal(elements.find((e) => e.id === truss.id).y, truss.y);
  assert.notEqual(elements.find((e) => e.id === led.id).y, led.y);
});

test('flown arrays and stacks that cut into truss are moved to the closest clear space', () => {
  const scene = baseScene();
  const geometry = stagePixelGeometry(scene);
  const truss = trussPlacement({ structure: 'perimeter', stageA: 40, stageB: 24 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const pa = paPlacement({ deployment: 'flown', topKind: 'lineLarge', cabs: 8, flyHeight: 14, side: 'lr' }, { stage: { ...geometry, scale: geometry.scale }, unit: 'ft', layerId: 'l' });
  const placed = { ...scene, elements: [truss, ...pa] };
  const { elements } = resolveOverlaps(placed, pa.map((e) => e.id), icons);
  for (const original of pa) {
    const now = elements.find((e) => e.id === original.id);
    assert.equal(anyOverlap(placed, elements.find((e) => e.id === truss.id), now), false, `${original.label} clear of the truss`);
  }
});

test('band gear is never moved, and items that do not overlap are left exactly where they are', () => {
  const scene = baseScene();
  const geometry = stagePixelGeometry(scene);
  const truss = trussPlacement({ structure: 'perimeter', stageA: 40, stageB: 24 }, { stage: geometry, unit: 'ft', layerId: 'l' })[0];
  const mic = { id: 'm', iconId: 'vocal-mic', x: truss.x + 190, y: truss.y - 110, rotation: 0 };
  const { elements, moves } = resolveOverlaps({ ...scene, elements: [truss, mic] }, [mic.id, truss.id], icons);
  assert.deepEqual(elements.find((e) => e.id === 'm'), mic);
  assert.equal(moves.length, 0);
});
