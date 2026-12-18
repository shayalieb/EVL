import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONE_SHAPES, zoneLocalOutline, pointInZone, zoneCentre } from '../../src/lib/canvasEngine/zoneShapes.js';

const base = { x: 10, y: 10, width: 8, depth: 6, rotation: 0 };

test('every shape has an outline inside its own box (rectangles use the box)', () => {
  for (const { id } of ZONE_SHAPES) {
    const outline = zoneLocalOutline({ ...base, shape: id });
    if (id === 'rectangle' || id === 'rounded') { assert.equal(outline, null); continue; }
    for (const [x, y] of outline) assert.ok(Math.abs(x) <= 4 + 1e-9 && Math.abs(y) <= 3 + 1e-9, id);
  }
});

test('points are tested against the real shape and its turn', () => {
  const c = zoneCentre(base);
  assert.deepEqual(c, { x: 14, y: 13 });
  assert.ok(pointInZone({ ...base, shape: 'rectangle' }, 17.5, 15.5));
  assert.ok(!pointInZone({ ...base, shape: 'circle' }, 17.5, 15.5), 'corner of the box is outside a circle');
  assert.ok(pointInZone({ ...base, shape: 'circle' }, 14, 13));
  // A rectangle turned 90 degrees swaps its reach.
  const tall = { ...base, shape: 'rectangle', rotation: 90 };
  assert.ok(pointInZone(tall, 14, 16.5));
  assert.ok(!pointInZone(tall, 17.5, 13));
  // The half circle is flat on top, curved below.
  const half = { ...base, shape: 'semicircle' };
  assert.ok(pointInZone(half, 14, 15.5));
  assert.ok(!pointInZone(half, 10.2, 15.8));
});
