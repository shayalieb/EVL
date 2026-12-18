import test from 'node:test';
import assert from 'node:assert/strict';
import { centerElementsInArea, centerZoneInArea, nearestArea } from '../../src/lib/canvasEngine/stageCentering.js';

// A 40 x 24 ft stage at (100, 100), 10 px per foot, with a 12 x 8 riser whose top-left is (20, 4) ft.
const scene = () => ({
  unit: 'ft', scalePxPerUnit: 10,
  stage: { x: 100, y: 100, width: 40, depth: 24, shape: 'rectangle', audienceEdge: 'bottom' },
  zones: [{ id: 'z1', name: 'Drum riser', shape: 'rectangle', x: 20, y: 4, width: 12, depth: 8, height: 1, rotation: 0 }, { id: 'z2', name: 'Top riser', shape: 'rectangle', x: 22, y: 5, width: 4, depth: 3, height: 1, rotation: 0 }],
  elements: [
    { id: 'kit', iconId: 'drum-kit', x: 100 + 30 * 10, y: 100 + 10 * 10 }, // inside the riser, off its middle
    { id: 'mic', iconId: 'vocal-mic', x: 100 + 5 * 10, y: 100 + 20 * 10 }, // on the stage, not on a riser
  ],
});

test('an icon on a riser is centred on that riser; an icon on bare stage on the stage', () => {
  const s = scene();
  const kit = centerElementsInArea(s, ['kit']);
  assert.equal(kit.area.name, 'Drum riser'); // the smaller riser (Top riser) does not contain it
  const moved = kit.elements.find((e) => e.id === 'kit');
  assert.equal(moved.x, 100 + 26 * 10); assert.equal(moved.y, 100 + 8 * 10);
  const mic = centerElementsInArea(s, ['mic']);
  assert.equal(mic.area.kind, 'stage');
  const m = mic.elements.find((e) => e.id === 'mic');
  assert.equal(m.x, 100 + 20 * 10); assert.equal(m.y, 100 + 12 * 10);
});

test('centring across or front-to-back moves only that axis, and the smallest containing riser wins', () => {
  const s = scene();
  s.elements[0] = { ...s.elements[0], x: 100 + 23 * 10, y: 100 + 6 * 10 }; // inside both risers
  assert.equal(nearestArea(s, 23, 6).name, 'Top riser');
  const across = centerElementsInArea(s, ['kit'], 'x').elements[0];
  assert.equal(across.x, 100 + 24 * 10); assert.equal(across.y, 100 + 6 * 10);
  const depth = centerElementsInArea(s, ['kit'], 'y').elements[0];
  assert.equal(depth.x, 100 + 23 * 10); assert.equal(depth.y, 100 + 6.5 * 10);
});

test('a group keeps its arrangement; an icon off the stage goes to the nearest area', () => {
  const s = scene();
  const group = centerElementsInArea(s, ['kit', 'mic']).elements;
  assert.equal(group[0].x - group[1].x, s.elements[0].x - s.elements[1].x);
  const far = { ...scene(), elements: [{ id: 'sub', x: 100 - 50, y: 100 + 100 }] };
  assert.equal(centerElementsInArea(far, ['sub']).area.kind, 'stage');
});

test('a riser centres on the stage, or on a bigger riser under it, and carries what stands on it', () => {
  const s = scene();
  const result = centerZoneInArea(s, 'z1');
  assert.equal(result.area.kind, 'stage');
  const riser = result.scene.zones.find((z) => z.id === 'z1');
  assert.equal(riser.x, 14); assert.equal(riser.y, 8);
  const kit = result.scene.elements.find((e) => e.id === 'kit');
  assert.equal(kit.x, 100 + (30 - 6) * 10); // moved 6 ft left with the riser
  assert.equal(result.scene.elements.find((e) => e.id === 'mic').x, s.elements[1].x); // not on the riser
  const top = centerZoneInArea(s, 'z2');
  assert.equal(top.area.name, 'Drum riser');
  const t = top.scene.zones.find((z) => z.id === 'z2');
  assert.equal(t.x, 24); assert.equal(t.y, 6.5);
});
