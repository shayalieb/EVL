import test from 'node:test';
import assert from 'node:assert/strict';
import { plotItems, powerRows, backlineGroups, drawingScale, trussSheets, riserRows } from '../../src/lib/stagePlotTechPackData.js';

const scene = {
  unit: 'ft', scalePxPerUnit: 20, stage: { width: 40, depth: 24, x: 48, y: 58, audienceEdge: 'bottom', shape: 'rectangle' },
  zones: [{ id: 'z', name: 'Drum riser', x: 10, y: 2, width: 8, depth: 6, height: 2 }],
  elements: [
    { id: 'front', iconId: 'vocal-mic', x: 48 + 400, y: 58 + 400 },
    { id: 'back', iconId: 'power-drop', label: 'Drum power', x: 48 + 200, y: 58 + 80, realWidth: 1, realDepth: 1 },
    { id: 'rig', iconId: 'truss-structure', x: 448, y: 100, truss: { structure: 'goalpost', width: 30, height: 14 } },
  ],
};

test('items are numbered upstage to downstage and placed from the performer\'s point of view', () => {
  const items = plotItems(scene, {}, [{ elementId: 'front', channelNumber: 3 }]);
  assert.deepEqual(items.map((i) => i.id), ['rig', 'back', 'front']);
  assert.equal(items[1].position, '10 ft from stage right, 20 ft from the front edge');
  assert.equal(items[2].channels, '3');
  assert.deepEqual(riserRows(scene), [['Drum riser', '8 × 6 ft', '+2 ft']]);
});

test('power lists the drops on the plot and the channels that need power', () => {
  const { drops, needs } = powerRows(scene, {}, [{ channelNumber: 2, source: 'Keys', musicianName: 'Sam', powerNeeded: true }, { channelNumber: 1, source: 'Kick' }]);
  assert.equal(drops.length, 1);
  assert.match(drops[0][0], /Drum power/);
  assert.deepEqual(needs, [['Ch 2 Keys', 'Sam']]);
});

test('backline is split by who provides it', () => {
  const groups = backlineGroups([{ item: 'Kit', providedBy: 'venue' }, { item: 'Bass', providedBy: 'band' }, { item: 'Fan', providedBy: null }]);
  assert.deepEqual(groups.map((g) => g.title), ['Venue provides', 'Artist brings', 'To be decided']);
});

test('the plot is printed at the largest standard scale that fits the paper', () => {
  const fit = drawingScale({ widthPx: 1000, heightPx: 600, pxPerUnit: 20, unit: 'ft', maxWidthMm: 269, maxHeightMm: 160 });
  assert.equal(fit.ratio, 75);
  assert.ok(fit.widthMm <= 269 && fit.heightMm <= 160);
});

test('a truss sheet has both views, the parts and the height', () => {
  const [sheet] = trussSheets(scene);
  assert.equal(sheet.height, 14);
  assert.equal(sheet.planPoints.length, 2);
  assert.equal(sheet.front.length, 3);
  assert.ok(sheet.parts.some(([name]) => name === 'Base plates'));
});

import { keyRows, stageZone } from '../../src/lib/stagePlotTechPackData.js';
test('the plot key gives zones, merges duplicates and never prints negative distances', () => {
  const base = { unit: 'ft', stage: { width: 24, depth: 16 } };
  const items = plotItems({ ...base, elements: [
    { id: 'a', iconId: 'wedge', label: 'Monitor Wedge', x: 100, y: 100 },
    { id: 'b', iconId: 'wedge', label: 'Monitor Wedge', x: 600, y: 100 },
  ] }, {}, []);
  const rows = keyRows(items);
  assert.equal(rows.length, 1);
  assert.match(rows[0][1], /×2/);
  assert.doesNotMatch(rows[0][3], /ft from/);
  assert.doesNotMatch(stageZone({ x: -900, y: 100 }, base), /-\d/);
});
test('zones read naturally: riser, downstage, off stage', () => {
  const g = (ft) => ({ x: 48 + ft[0] * 20, y: 58 + ft[1] * 20 });
  assert.equal(stageZone({ ...g([14, 5]) }, scene), 'On Drum riser');
  assert.match(stageZone({ ...g([20, 22]) }, scene), /^Downstage center$/);
  assert.equal(stageZone({ ...g([-5, 10]) }, scene), 'Off stage, stage right side');
});

import { riderSummary } from '../../src/lib/stagePlotTechPackData.js';
test('the rider summary counts what is there and lists what the venue must supply and what is open', () => {
  const s = riderSummary({
    stagePlot: {
      pages: [{ order: 1, scene: { unit: 'ft', stage: { width: 24, depth: 16 } } }],
      channels: [{ channelNumber: 1, source: 'Kick', musicianName: 'Sam', monitorMix: 'Mix 1', powerNeeded: true }, { channelNumber: 2, musicianName: 'Sam', monitorMix: 'mix 1' }],
      backlineItems: [{ item: 'Drum kit', quantity: 1, providedBy: 'venue' }, { item: 'Guitar amp', quantity: 2, providedBy: 'band' }, { item: 'Keyboard stand', quantity: 1 }],
    },
    event: { venue: {} },
  });
  assert.deepEqual(s.glance.find(([k]) => k === 'People on stage'), ['People on stage', '1']);
  assert.deepEqual(s.glance.find(([k]) => k === 'Monitor mixes'), ['Monitor mixes', '1']);
  assert.ok(s.venueNeeds.includes('Drum kit'));
  assert.ok(s.toConfirm.some((t) => /Keyboard stand/.test(t)));
  assert.ok(s.toConfirm.some((t) => /Load-in/.test(t)));
  assert.ok(s.toConfirm.some((t) => /no source/.test(t)));
});
