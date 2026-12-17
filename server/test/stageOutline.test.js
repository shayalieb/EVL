import test from 'node:test';
import assert from 'node:assert/strict';
import { stageOutlinePoints, STAGE_SHAPES, OUTLINE_SHAPES } from '../../src/lib/canvasEngine/stageGeometry.js';
import { sanitizeVenueStage } from '../src/lib/venueStage.js';

const box = { x: 100, y: 200, widthPx: 400, depthPx: 200 };
const pairs = (points) => points.reduce((all, value, index) => (index % 2 ? all : [...all, [value, points[index + 1]]]), []);

test('custom stage outlines stay inside the stage box for every audience edge', () => {
  for (const shape of OUTLINE_SHAPES) {
    for (const audienceEdge of ['bottom', 'top', 'left', 'right']) {
      const points = pairs(stageOutlinePoints({ ...box, shape, audienceEdge }));
      assert.ok(points.length >= 6, `${shape} has an outline`);
      for (const [x, y] of points) {
        assert.ok(x >= box.x - 1e-6 && x <= box.x + box.widthPx + 1e-6, `${shape}/${audienceEdge} x`);
        assert.ok(y >= box.y - 1e-6 && y <= box.y + box.depthPx + 1e-6, `${shape}/${audienceEdge} y`);
      }
    }
  }
  assert.equal(stageOutlinePoints({ ...box, shape: 'rectangle', audienceEdge: 'bottom' }), null);
});

test('a semicircle is flat at the back and curves toward the audience', () => {
  const bottom = pairs(stageOutlinePoints({ ...box, shape: 'semicircle', audienceEdge: 'bottom' }));
  assert.ok(Math.max(...bottom.map(([, y]) => y)) > box.y + box.depthPx - 1, 'bulges to the audience (bottom)');
  assert.ok(bottom.some(([, y]) => Math.abs(y - box.y) < 1e-6), 'flat edge at the top (upstage)');
  const top = pairs(stageOutlinePoints({ ...box, shape: 'semicircle', audienceEdge: 'top' }));
  assert.ok(Math.min(...top.map(([, y]) => y)) < box.y + 1, 'bulges to the audience (top)');
});

test('every selectable shape is accepted for a venue stage', () => {
  for (const { id } of STAGE_SHAPES) {
    assert.ok(sanitizeVenueStage({ width: 20, depth: 10, unit: 'ft', shape: id, audienceEdge: 'bottom' }), id);
  }
  assert.equal(sanitizeVenueStage({ width: 20, depth: 10, unit: 'ft', shape: 'octagon', audienceEdge: 'bottom' }), undefined);
});
