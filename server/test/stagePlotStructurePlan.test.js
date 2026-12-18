import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlanStructure, ledPlan, trussPlan, pxPerFoot } from '../../src/lib/stagePlotStructurePlan.js';
import { LED_DEFAULTS } from '../../src/lib/stagePlotLed.js';
import { TRUSS_DEFAULTS } from '../../src/lib/stagePlotTruss.js';

test('plan structures are detected and unit scale is per foot', () => {
  assert.equal(isPlanStructure({ iconId: 'led-wall', led: {} }), true);
  assert.equal(isPlanStructure({ iconId: 'led-wall' }), false);
  assert.equal(isPlanStructure({ iconId: 'drum-kit' }), false);
  assert.equal(pxPerFoot({ unit: 'ft', scalePxPerUnit: 10 }), 10);
  assert.equal(pxPerFoot({ unit: 'in', scalePxPerUnit: 1 }), 12);
  assert.ok(Math.abs(pxPerFoot({ unit: 'm', scalePxPerUnit: 30 }) - 30 / 3.28084) < 1e-6);
});

test('LED and truss plans produce finite geometry', () => {
  const led = ledPlan(LED_DEFAULTS, 10);
  assert.ok(Number.isFinite(led.width || 0));
  const truss = trussPlan(TRUSS_DEFAULTS, 10);
  assert.ok(Array.isArray(truss.lines));
  for (const l of truss.lines) for (const v of [l.x1, l.y1, l.x2, l.y2]) assert.ok(Number.isFinite(v));
});
