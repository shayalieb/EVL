import test from 'node:test';
import assert from 'node:assert/strict';
import { build3dModel, itemHeightFt } from '../../src/lib/stagePlot3d.js';

const scene = (extra = {}) => ({ unit: 'ft', scalePxPerUnit: 20, stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'bottom', shape: 'rectangle' }, elements: [], zones: [], seating: [], ...extra });
const icons = { amp: { label: 'Guitar Amp', category: 'Amps' }, mic: { label: 'Mic', category: 'Mics' } };

test('items are placed in stage units from the stage corner and lifted onto risers', () => {
  const model = build3dModel(scene({
    zones: [{ id: 'z', name: 'Drum riser', x: 10, y: 4, width: 8, depth: 6, height: 2 }],
    elements: [{ id: 'a', iconId: 'amp', x: 48 + 14 * 20, y: 58 + 7 * 20, rotation: 90, realWidth: 2, realDepth: 1 }, { id: 'b', iconId: 'mic', x: 48 + 30 * 20, y: 58 + 10 * 20 }],
  }), icons);
  assert.equal(model.items[0].x, 14);
  assert.equal(model.items[0].z, 7);
  assert.equal(model.items[0].base, 3 + 2, 'deck plus riser');
  assert.equal(model.items[1].base, 3, 'deck only');
  assert.equal(model.items[0].width, 2);
  assert.deepEqual(model.audience, { x: 0, z: 1 });
});

test('heights come from the icon, in the scene unit', () => {
  assert.equal(itemHeightFt(icons.amp, 'amp'), 3);
  assert.equal(itemHeightFt({ category: 'Amps' }, 'stage-wedge'), 1.5);
  assert.equal(itemHeightFt(undefined, 'unknown'), 2);
  const metric = build3dModel(scene({ unit: 'm', elements: [{ id: 'a', iconId: 'amp', x: 100, y: 100 }] }), icons);
  assert.ok(Math.abs(metric.items[0].height - 3 / 3.28084) < 1e-6);
});

test('outline shapes and seating come through for drawing', () => {
  const round = build3dModel(scene({ stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'bottom', shape: 'circle' } }));
  assert.ok(round.outline.length > 20);
  const seated = build3dModel(scene({ seating: [{ id: 's', kind: 'rows', name: 'Orch', rows: 2, seatsPerRow: 3, x: 0, y: 28 }] }));
  assert.equal(seated.seating[0].seats.length, 6);
  assert.equal(build3dModel(scene({ stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'bottom', shape: 'thrust' } })).thrust.depth, Math.round(24 * 0.18 * 100) / 100);
});

test('a riser placed on another riser stacks on top of it and lifts gear to the top of the stack', async () => {
  const { build3dModel } = await import('../../src/lib/stagePlot3d.js');
  const scene = {
    unit: 'ft', scalePxPerUnit: 10, elements: [{ id: 'e1', iconId: 'x', x: 120, y: 100, rotation: 0 }],
    stage: { width: 24, depth: 16, x: 0, y: 0, shape: 'rectangle', audienceEdge: 'bottom', configured: true },
    zones: [
      { id: 'a', x: 8, y: 4, width: 8, depth: 8, height: 2, shape: 'rectangle', rotation: 0 },
      { id: 'b', x: 10, y: 6, width: 4, depth: 4, height: 1, shape: 'rectangle', rotation: 0 },
    ],
  };
  const model = build3dModel(scene, {});
  assert.equal(model.levels[0].base, 0);
  assert.equal(model.levels[1].base, 2);
  assert.equal(model.levels[1].top, 3);
  assert.equal(model.items[0].base - model.deck, 3);
});


test('default footprints are physical sizes across plot units and microphones use a stand', () => {
  const catalog = { keys: { category: 'Keys', defaultSizeFt: { w: 4.5, d: 2 } }, 'vocal-mic': { category: 'Mics', modelId: 'mic-handheld', defaultSizeFt: { w: 0.4, d: 0.4 } } };
  for (const [unit, factor] of [['ft', 1], ['m', 1 / 3.28084], ['in', 12]]) {
    const model = build3dModel(scene({ unit, elements: [{ id: 'k', iconId: 'keys', x: 100, y: 100 }, { id: 'v', iconId: 'vocal-mic', x: 120, y: 120, realWidth: 0.4 * factor, realDepth: 0.4 * factor }] }), catalog);
    assert.ok(Math.abs(model.items[0].width - 4.5 * factor) < 1e-8);
    assert.ok(Math.abs(model.items[0].depth - 2 * factor) < 1e-8);
    assert.ok(Math.abs(model.items[1].width - 1.8 * factor) < 1e-8);
    assert.ok(Math.abs(model.items[1].height - 5 * factor) < 1e-8);
  }
});

test('gear that partly overlaps is parted, while gear sitting on other gear or flown stays put', () => {
  const place = (id, iconId, ft, extra = {}) => ({ id, iconId, x: 48 + ft[0] * 20, y: 58 + ft[1] * 20, realWidth: 2, realDepth: 2, ...extra });
  const model = build3dModel(scene({ elements: [place('a', 'amp', [10, 10]), place('b', 'amp', [11, 10]), place('mic', 'mic', [20, 10], { realWidth: 0.5, realDepth: 0.5 }), place('kit', 'amp', [20, 10], { realWidth: 5, realDepth: 5 }), place('rig', 'truss-structure', [30, 10]), place('amp3', 'amp', [30, 10])] }), { ...icons, 'truss-structure': { label: 'Truss' } });
  const [a, b, mic, kit, , amp3] = model.items;
  assert.ok(Math.abs(b.x - a.x) >= 2, `amps are at least a body apart (${b.x - a.x})`);
  assert.equal(mic.x, 20); assert.equal(kit.x, 20);
  assert.equal(amp3.x, 30, 'a truss does not push gear aside');
  assert.ok(model.items.every((item) => item.base === 3), 'still on the deck');
});
