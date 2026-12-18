import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { paLayout, paPlacement, paCounts, paDescribe, normalizePa, PA_SUBS } from '../../src/lib/stagePlotPa.js';
import { buildInstrumentModel } from '../../src/lib/stagePlot3dModels.js';
import { build3dModel } from '../../src/lib/stagePlot3d.js';

const count = (layout, kind) => layout.boxes.filter((b) => b.kind === kind).length;

test('ground stack: subs form the base and tops stack above them', () => {
  for (const subs of [1, 2, 3]) {
    for (const tops of [1, 2, 3]) {
      const layout = paLayout({ deployment: 'ground', subs, tops, topKind: 'lineCompact', subKind: 'sub18' });
      assert.equal(count(layout, 'sub'), subs);
      assert.equal(count(layout, 'line'), tops);
      const highestSub = Math.max(...layout.boxes.filter((b) => b.kind === 'sub').map((b) => b.y + b.h));
      const lowestTop = Math.min(...layout.boxes.filter((b) => b.kind === 'line').map((b) => b.y));
      assert.ok(lowestTop >= highestSub - 1e-9, `${subs} subs / ${tops} tops: tops start at or above the subs`);
    }
  }
});

test('subs beyond three stack into extra columns; the row arrangement puts them side by side', () => {
  const stacked = paLayout({ deployment: 'ground', subs: 6, tops: 2, subArrangement: 'stacked' });
  assert.equal(new Set(stacked.boxes.filter((b) => b.kind === 'sub').map((b) => b.x)).size, 2);
  const row = paLayout({ deployment: 'ground', subs: 4, tops: 4, subArrangement: 'row', topKind: 'point12' });
  assert.equal(new Set(row.boxes.filter((b) => b.kind === 'sub').map((b) => b.x)).size, 4);
  assert.ok(Math.max(...row.boxes.filter((b) => b.kind === 'sub').map((b) => b.y)) === 0);
});

test('tops on poles sit above the subs on poles', () => {
  const layout = paLayout({ deployment: 'pole', subs: 2, tops: 2, topKind: 'point15', subKind: 'sub18' });
  assert.equal(layout.poles.length, 2);
  const top = layout.boxes.find((b) => b.kind === 'top');
  assert.ok(top.y > PA_SUBS.sub18.h + 2);
});

test('a flown array hangs above the floor with chains, and subs can hang or stand below', () => {
  const layout = paLayout({ deployment: 'flown', cabs: 10, flyHeight: 16, hungSubs: 3, groundSubs: 2, topKind: 'lineLarge' });
  assert.equal(count(layout, 'line'), 10);
  assert.equal(count(layout, 'sub'), 5);
  const hung = layout.boxes.filter((b) => b.kind === 'line');
  const bottom = hung.at(-1);
  const frontBottom = bottom.y + bottom.h / 2 - bottom.h / 2 * Math.cos(bottom.tilt) - bottom.d / 2 * Math.sin(bottom.tilt);
  assert.ok(Math.abs(frontBottom - 16) < 1e-8, 'the selected fly height is the bottom edge of the array');
  assert.ok(layout.rigging.length >= 3 && layout.flown);
  assert.ok(layout.height > Math.max(...hung.map((b) => b.y + b.h)), 'rigging extends above the cabinets');
});

test('config is normalised and described in plain words', () => {
  const cfg = normalizePa({ tops: 99, subs: -4, topKind: 'nope', deployment: 'x' });
  assert.deepEqual([cfg.tops, cfg.subs, cfg.topKind, cfg.deployment], [12, 0, 'lineCompact', 'ground']);
  assert.match(paDescribe({ deployment: 'ground', tops: 2, subs: 3 }), /2 compact line array.*3 18" sub/);
  assert.equal(paCounts({ side: 'lr', tops: 3, subs: 2 }).total, 10);
});

test('placement puts a stereo pair on the floor outside the stage ends, facing the audience', () => {
  const stage = { x: 100, y: 100, widthPx: 400, depthPx: 300, scale: 10, audienceEdge: 'bottom' };
  const els = paPlacement({ deployment: 'ground', side: 'lr', subs: 2, tops: 2, frontFills: 4, delays: true }, { stage, unit: 'ft', layerId: 'L' });
  const pa = els.filter((e) => e.iconId === 'pa-ground-stack');
  assert.equal(pa.length, 2);
  assert.ok(pa[0].x < stage.x && pa[1].x > stage.x + stage.widthPx, 'outside the stage, either side');
  assert.equal(pa[0].pa.side, 'l');
  assert.ok(els.some((e) => e.iconId === 'pa-front-fill') && els.filter((e) => e.iconId === 'delay-speaker').length === 2);
  const flipped = paPlacement({ side: 'l' }, { stage: { ...stage, audienceEdge: 'left' }, unit: 'ft' });
  assert.equal(flipped[0].rotation, 90);
});

test('3D: PA models build for every configuration and a stack beside the stage is on the floor', () => {
  for (const deployment of ['ground', 'pole', 'flown']) {
    for (const subs of [0, 1, 3]) {
      const group = buildInstrumentModel(THREE, { iconId: deployment === 'flown' ? 'pa-flown-array' : 'pa-ground-stack', width: 3, depth: 3, height: 3, pa: { deployment, subs, tops: 2, hungSubs: subs, cabs: 6 } }, 1);
      let meshes = 0; group.traverse((n) => { if (n.isMesh) meshes += 1; });
      assert.ok(meshes > 2, `${deployment}/${subs}`);
    }
  }
  const scene = {
    unit: 'ft', scalePxPerUnit: 10, stage: { width: 24, depth: 16, x: 0, y: 0, shape: 'rectangle', audienceEdge: 'bottom', configured: true }, zones: [],
    elements: [
      { id: 'on', iconId: 'pa-ground-stack', x: 120, y: 80, pa: { deployment: 'ground' } },
      { id: 'off', iconId: 'pa-ground-stack', x: -40, y: 150, pa: { deployment: 'ground' } },
      { id: 'fly', iconId: 'pa-flown-array', x: 10, y: 150, pa: { deployment: 'flown' } },
    ],
  };
  const model = build3dModel(scene, {});
  const by = Object.fromEntries(model.items.map((i) => [i.id, i]));
  assert.equal(by.on.base, model.deck);
  assert.equal(by.on.onStage, true);
  assert.equal(by.off.base, 0);
  assert.equal(by.off.onStage, false);
  assert.equal(by.fly.base, 0);
});

test('flown array with stacked subs: the array is hung and the subs are a separate stack on the floor or the stage', () => {
  const cfg = { deployment: 'flownStack', topKind: 'lineLarge', cabs: 8, flyHeight: 14, subKind: 'subDual18', subs: 3, subArrangement: 'stacked' };
  const array = paLayout(cfg);
  assert.equal(array.flown, true);
  assert.equal(count(array, 'sub'), 0, 'subs are their own item, not under the array');
  assert.ok(Math.min(...array.boxes.map((b) => b.y)) >= 14 - 0.01);
  const subs = paLayout({ ...cfg, deployment: 'ground', subsOnly: true });
  assert.equal(count(subs, 'sub'), 3);
  assert.equal(subs.boxes.length, 3);
  assert.equal(subs.flown, false);
  assert.equal(paCounts(cfg).subs, 3);
  assert.match(paDescribe({ ...cfg, subSpot: 'stage' }), /on the stage/);

  const stage = { x: 100, y: 100, widthPx: 400, depthPx: 240, scale: 10, audienceEdge: 'bottom' };
  for (const subSpot of ['floor', 'stage']) {
    const placed = paPlacement({ ...cfg, side: 'lr', subSpot }, { stage, unit: 'ft', layerId: 'l1' });
    assert.equal(placed.length, 4, 'a flown array and a sub stack per side');
    const stacks = placed.filter((e) => e.pa?.subsOnly);
    assert.equal(stacks.length, 2);
    for (const stack of stacks) {
      const inside = stack.x > stage.x && stack.x < stage.x + stage.widthPx;
      assert.equal(inside, subSpot === 'stage', `${subSpot} stack x ${stack.x}`);
    }
  }
});

test('3D: stacked subs beside a flown array build and stand where they were placed', () => {
  const cfg = { deployment: 'flownStack', topKind: 'lineCompact', cabs: 6, flyHeight: 12, subs: 2, subKind: 'sub18' };
  for (const pa of [cfg, { ...cfg, deployment: 'ground', subsOnly: true }]) {
    const group = buildInstrumentModel(THREE, { iconId: pa.subsOnly ? 'pa-ground-stack' : 'pa-flown-array', width: 4, depth: 3, height: 5, pa }, 1);
    assert.ok(group);
    assert.ok(new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()).y > 3);
  }
});

test('a hung array can be straight, gently curved or a J-curve, and bends back as the drivers aim down', () => {
  const base = { deployment: 'flown', topKind: 'lineLarge', cabs: 10 };
  const straight = paLayout({ ...base, curve: 'straight' });
  const gentle = paLayout({ ...base, curve: 'gentle' });
  const jcurve = paLayout({ ...base, curve: 'jcurve' });
  const lines = (layout) => layout.boxes.filter((b) => b.kind === 'line');
  assert.ok(lines(straight).every((b) => b.tilt === 0 && b.z === 0), 'straight has no splay');
  for (const layout of [gentle, jcurve]) {
    const tilts = lines(layout).map((b) => b.tilt);
    assert.equal(tilts[0], 0, 'the top box hangs straight');
    assert.ok(tilts.every((t, i) => i === 0 || t > tilts[i - 1]), 'each box splays more than the one above');
    assert.ok(lines(layout).at(-1).z < 0, 'lower cabinet centers bend back toward the stage');
    for (let i = 1; i < lines(layout).length; i += 1) {
      const previous = lines(layout)[i - 1]; const next = lines(layout)[i];
      const edge = (box, direction) => ({ y: box.y + box.h / 2 + direction * box.h / 2 * Math.cos(box.tilt) - box.d / 2 * Math.sin(box.tilt), z: box.z + direction * box.h / 2 * Math.sin(box.tilt) + box.d / 2 * Math.cos(box.tilt) });
      const a = edge(previous, -1); const b = edge(next, 1);
      assert.ok(Math.hypot(a.y - b.y, a.z - b.z) < 1e-8, 'adjacent front edges meet without gaps');
      assert.ok(-Math.sin(next.tilt) < 0 && Math.cos(next.tilt) > 0, 'grille aims toward audience and down');
    }
  }
  // A J-curve stays straighter at the top and ends more bent than the even curve.
  assert.ok(lines(jcurve)[3].tilt < lines(gentle)[3].tilt);
  assert.ok(lines(jcurve).at(-1).tilt > lines(gentle).at(-1).tilt);
  assert.ok(jcurve.depth > straight.depth, 'a curved array takes more depth');
  // The saved choice is kept, and an older plot without one gets the even curve (or a J-curve for that box).
  assert.equal(normalizePa({ ...base, curve: 'jcurve' }).curve, 'jcurve');
  assert.equal(normalizePa({ deployment: 'flown' }).curve, 'gentle');
  assert.equal(normalizePa({ deployment: 'flown', topKind: 'lineJCurve' }).curve, 'jcurve');
  assert.match(JSON.stringify(paDescribe({ ...base, curve: 'jcurve' })), /j-curve/);
});
