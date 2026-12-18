import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSystemElements, isSystemElement } from '../../src/lib/canvasEngine/plotGroups.js';

const icons = { 'vocal-mic': { category: 'Mics' }, 'pa-ground-stack': { category: 'PA & AV' }, 'par-light': { category: 'Lighting' }, 'truss-structure': { category: 'Staging' }, 'led-wall': { category: 'PA & AV' }, riser: { category: 'Staging' } };

test('PA, video, lighting and truss are production systems; band gear and risers are not', () => {
  for (const id of ['pa-ground-stack', 'par-light', 'truss-structure', 'led-wall']) assert.equal(isSystemElement({ iconId: id }, icons[id]), true, id);
  for (const id of ['vocal-mic', 'riser']) assert.equal(isSystemElement({ iconId: id }, icons[id]), false, id);
});

test('the show/fade control is only offered when the page has systems', () => {
  assert.equal(hasSystemElements([{ iconId: 'vocal-mic' }, { iconId: 'riser' }], icons), false);
  assert.equal(hasSystemElements([{ iconId: 'vocal-mic' }, { iconId: 'pa-ground-stack' }], icons), true);
  assert.equal(hasSystemElements([], icons), false);
});
