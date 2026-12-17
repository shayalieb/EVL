import test from 'node:test';
import assert from 'node:assert/strict';
import { diffStagePages, describeStagePosition, changeoverLines } from '../../src/lib/stagePlotChangeover.js';

// Stage box: x 48..848, y 58..538 at 20 px per ft; audience at the bottom.
const scene = (elements, extra = {}) => ({ unit: 'ft', scalePxPerUnit: 20, stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'bottom' }, elements, ...extra });
const el = (id, iconId, x, y, label = '') => ({ id, iconId, x, y, label });
const icons = { drums: { label: 'Drum Kit' }, amp: { label: 'Guitar Amp' }, keys: { label: 'Keyboard' } };

test('positions are described from the performer facing the audience', () => {
  assert.equal(describeStagePosition(scene([]), { x: 448, y: 298 }), 'centre stage');
  assert.equal(describeStagePosition(scene([]), { x: 100, y: 100 }), 'upstage right'); // screen left, back
  assert.equal(describeStagePosition(scene([]), { x: 800, y: 520 }), 'downstage left');
  assert.equal(describeStagePosition(scene([], { stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'top' } }), { x: 100, y: 100 }), 'downstage left');
});

test('changeover lists what is struck, set and moved', () => {
  const act1 = scene([el('a', 'drums', 448, 150), el('b', 'amp', 200, 300), el('c', 'amp', 700, 300)]);
  const act2 = scene([el('x', 'keys', 448, 150), el('y', 'amp', 200, 300), el('z', 'amp', 700, 420)]);
  const diff = diffStagePages(act1, act2, icons);
  assert.deepEqual(diff.removed.map((i) => i.name), ['Drum Kit']);
  assert.deepEqual(diff.added.map((i) => i.name), ['Keyboard']);
  assert.equal(diff.moved.length, 1);
  assert.equal(diff.moved[0].distance, 6); // 120px / 20
  assert.equal(diff.stays.length, 1);
  const lines = changeoverLines(diff);
  assert.ok(lines.includes('Strike: Drum Kit (upstage centre)'));
  assert.ok(lines.some((line) => line.startsWith('Move: Guitar Amp from')));
});

test('identical pages need no changeover, and labels tell like items apart', () => {
  const page = scene([el('a', 'amp', 200, 300, 'Bass Amp'), el('b', 'amp', 300, 300, 'Guitar Amp')]);
  const diff = diffStagePages(page, page, icons);
  assert.equal(diff.removed.length + diff.added.length + diff.moved.length, 0);
  const swapped = diffStagePages(page, scene([el('a', 'amp', 200, 300, 'Bass Amp')]), icons);
  assert.deepEqual(swapped.removed.map((i) => i.name), ['Guitar Amp']);
});
