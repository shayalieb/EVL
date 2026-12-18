import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ledSpec, normalizeLed, rowsForAspect, ledPlacement, ledFitToWidth } from '../../src/lib/stagePlotLed.js';
import { trussLayout, sectionsFor, normalizeTruss, trussPlacement } from '../../src/lib/stagePlotTruss.js';
import { buildInstrumentModel } from '../../src/lib/stagePlot3dModels.js';
import { build3dModel } from '../../src/lib/stagePlot3d.js';
import { defaultRealSize } from '../../src/lib/canvasEngine/iconSizes.js';

test('LED wall arithmetic: pixels, size, weight, power, data and rigging', () => {
  const spec = ledSpec({ pitch: 2.6, cabinet: '500x500', cols: 8, rows: 5, environment: 'indoor', mount: 'flown', power: 'us120' });
  assert.equal(spec.cabPxW, 192); // 500 / 2.6
  assert.equal(spec.pixelsW, 1536);
  assert.equal(spec.pixelsH, 960);
  assert.equal(spec.panels, 40);
  assert.equal(spec.weightKg, 320);
  assert.equal(spec.areaM2, 10);
  assert.equal(spec.maxW, 6600);
  assert.equal(spec.circuits, Math.ceil(6600 / (120 * 20 * 0.8)));
  assert.equal(spec.dataPorts, Math.ceil(1536 * 960 / 650000));
  assert.ok(spec.hoists >= 2);
  assert.equal(spec.meets1080, false);
  assert.equal(ledSpec({ pitch: 1.9, cols: 16, rows: 9, cabinet: '500x500' }).aspect, '16:9');
  assert.equal(ledSpec({ pitch: 2.6, cols: 8, rows: 5, cabinet: '500x500', mount: 'ground' }).hoists, 0);
});

test('LED config is normalised and a curve adds depth', () => {
  const cfg = normalizeLed({ cols: 999, rows: -3, pitch: 7, cabinet: 'x', environment: 'moon' });
  assert.deepEqual([cfg.cols, cfg.rows, cfg.pitch, cfg.cabinet, cfg.environment], [40, 1, 2.9, '500x500', 'indoor']);
  assert.ok(ledSpec({ cols: 12, curve: 60 }).sagFt > ledSpec({ cols: 12, curve: 0 }).sagFt);
  assert.equal(rowsForAspect({ cabinet: '500x500', cols: 16 }, 16 / 9), 9);
});

test('truss: sections are built from standard lengths and each structure has the right parts', () => {
  assert.deepEqual(sectionsFor(24), { 10: 2, 4: 1 });
  assert.deepEqual(sectionsFor(7), { 5: 1, 2: 1 });
  const goal = trussLayout({ structure: 'goalpost', width: 24, height: 14 });
  assert.equal(goal.bases.length, 2); assert.equal(goal.bom.corners, 2); assert.equal(goal.bom.hoists, 0);
  const roof = trussLayout({ structure: 'roof' });
  assert.equal(roof.bases.length, 4); assert.equal(roof.runs.filter((r) => r.kind === 'span').length, 4);
  const span = trussLayout({ structure: 'span', length: 40 });
  assert.equal(span.bom.hoists, 3); assert.equal(span.bom.basePlates, 0);
  assert.ok(trussLayout({ structure: 'span', length: 40, trussType: 'box20' }).bom.weightLb > span.bom.weightLb);
  const ring = trussLayout({ structure: 'circle', diameter: 20 });
  assert.ok(ring.bom.curvedSegments >= 4 && ring.bom.hoists === 4);
  assert.equal(trussLayout({ structure: 'span', fixtures: 6 }).fixtureSpots.length, 6);
  assert.equal(normalizeTruss({ structure: 'nope', height: 500 }).height, 50);
});

test('placement builds sized elements that face the audience', () => {
  const stage = { x: 50, y: 50, widthPx: 400, depthPx: 300, scale: 10, audienceEdge: 'bottom' };
  const [led] = ledPlacement({ cols: 8, rows: 4, cabinet: '500x500' }, { stage, unit: 'ft', layerId: 'L' });
  assert.equal(led.iconId, 'led-wall'); assert.ok(Math.abs(led.realWidth - 13.12) < 0.05); assert.ok(led.y < stage.y + stage.depthPx / 2);
  const [truss] = trussPlacement({ structure: 'roof' }, { stage: { ...stage, audienceEdge: 'left' }, unit: 'ft' });
  assert.equal(truss.rotation, 90); assert.equal(truss.iconId, 'truss-structure');
});

test('3D: LED walls have no stands and carry screen faces; trusses build; DI boxes are small', () => {
  const bounds = (group) => new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  const led = buildInstrumentModel(THREE, { iconId: 'led-wall', width: 13, depth: 1, height: 6, led: { cols: 8, rows: 4, mount: 'ground', bottom: 0 } }, 1);
  const faces = []; led.traverse((n) => { if (n.userData?.ledColumn) faces.push(n); });
  assert.equal(faces.length, 8);
  const box = new THREE.Box3().setFromObject(led);
  assert.ok(Math.abs(box.min.y) < 0.01, 'sits on the deck with no feet');
  assert.ok(bounds(led).z < 1.2, 'thin, no stand legs reaching out');
  const flown = new THREE.Box3().setFromObject(buildInstrumentModel(THREE, { iconId: 'led-wall', width: 13, depth: 1, height: 6, led: { cols: 8, rows: 4, mount: 'flown', bottom: 12 } }, 1));
  assert.ok(flown.min.y >= 12 - 0.01);
  for (const structure of ['span', 'goalpost', 'roof', 'frame', 'ladder', 'circle', 'totem']) {
    const group = buildInstrumentModel(THREE, { iconId: 'truss-structure', width: 20, depth: 20, height: 14, truss: { structure, fixtures: 3 } }, 1);
    let meshes = 0; group.traverse((n) => { if (n.isMesh) meshes += 1; });
    assert.ok(meshes > 20, structure);
  }
  const di = bounds(buildInstrumentModel(THREE, { iconId: 'di-box', width: 2.8, depth: 2.8, height: 0.5 }, 1));
  assert.ok(di.x < 0.9 && di.z < 0.6 && di.y < 0.4, `DI ${di.x} x ${di.z} x ${di.y}`);
});

test('small gear gets a real-world default size in the plot unit, and the 3D model reads LED and truss config', () => {
  assert.deepEqual(defaultRealSize({ defaultSizeFt: { w: 0.67, d: 0.42 } }, 'ft'), { realWidth: 0.67, realDepth: 0.42 });
  assert.equal(defaultRealSize({ defaultSizeFt: { w: 1, d: 1 } }, 'm').realWidth, 0.305);
  assert.deepEqual(defaultRealSize({}, 'ft'), {});
  const scene = {
    unit: 'ft', scalePxPerUnit: 10, stage: { width: 24, depth: 16, x: 0, y: 0, shape: 'rectangle', audienceEdge: 'bottom', configured: true }, zones: [],
    elements: [
      { id: 'led', iconId: 'led-wall', x: 120, y: 20, led: { cols: 4, rows: 2, bottom: 5 } },
      { id: 'tr', iconId: 'truss-structure', x: 120, y: 60, truss: { structure: 'goalpost', height: 12 } },
      { id: 'di', iconId: 'di-box', x: 60, y: 60, realWidth: 0.67, realDepth: 0.42 },
    ],
  };
  const items = Object.fromEntries(build3dModel(scene, {}).items.map((i) => [i.id, i]));
  assert.ok(items.led.height > 5 && items.led.led.cols === 4);
  assert.ok(items.tr.height >= 12 && items.tr.truss.structure === 'goalpost');
  assert.ok(items.di.width < 1);
});

test('a fitted LED backdrop is as wide as the stage, flush with the back edge, and starts at the floor', () => {
  assert.deepEqual([ledFitToWidth({ cabinet: '500x500' }, 40).cols, ledFitToWidth({ cabinet: '500x500' }, 40).gapFt < 1.64], [24, true]);
  assert.equal(ledFitToWidth({ cabinet: '500x1000' }, 16.4042).gapFt < 0.01, true);
  const stage = { x: 100, y: 100, widthPx: 800, depthPx: 480, scale: 20, audienceEdge: 'bottom' };
  const [wall] = ledPlacement({ fit: 'stage', cabinet: '500x500', rows: 4, mount: 'ground', bottom: 0 }, { stage, unit: 'ft', layerId: 'L' });
  assert.equal(wall.led.cols, 24);
  assert.ok(wall.realWidth <= 40 && wall.realWidth > 38.3);
  assert.equal(wall.x, stage.x + stage.widthPx / 2);
  assert.ok(Math.abs(wall.y - (wall.realDepth * 20) / 2 - stage.y) < 0.01, 'back face on the upstage edge');
  assert.equal(wall.led.bottom, 0);
  const side = ledPlacement({ fit: 'stage', rows: 3 }, { stage: { ...stage, audienceEdge: 'left' }, unit: 'ft' })[0];
  assert.equal(side.led.cols, 14); // fits the 24 ft side of the stage, 1.64 ft panels
  assert.equal(side.rotation, 90);
  assert.ok(Math.abs(side.x - (stage.x + stage.widthPx - (side.realDepth * 20) / 2)) < 0.01, 'flush with the right (upstage) edge');
});

test('perimeter truss follows the stage outline, only on the chosen sides, with supports where needed', async () => {
  const count = (layout, kind) => layout.runs.filter((r) => r.kind === kind).length;
  const rect = trussLayout({ structure: 'perimeter', stageA: 40, stageB: 24, stageShape: 'rectangle', support: 'towers', height: 16 });
  assert.equal(count(rect, 'span'), 4);
  assert.equal(rect.bases.length, 6); // four corners + a tower mid-way along each 40 ft edge
  assert.equal(rect.bom.corners, 4);
  const inside = rect.runs.filter((r) => r.kind === 'span').every((r) => [r.a, r.b].every(([x, , z]) => Math.abs(x) <= 20 && Math.abs(z) <= 12));
  assert.ok(inside, 'inside the stage edge, standing on the deck');
  const back = trussLayout({ structure: 'perimeter', stageA: 40, stageB: 24, sides: { up: true, down: false, left: false, right: false } });
  assert.equal(count(back, 'span'), 1);
  assert.ok(back.runs.filter((r) => r.kind === 'span').every((r) => r.a[2] < 0 && r.b[2] < 0), 'upstage is toward -z');
  const three = trussLayout({ structure: 'perimeter', stageA: 40, stageB: 24, sides: { up: true, down: false, left: true, right: true } });
  assert.equal(count(three, 'span'), 3);
  const flown = trussLayout({ structure: 'perimeter', stageA: 40, stageB: 24, support: 'hoists' });
  assert.equal(flown.bases.length, 0); assert.ok(flown.hoists.length >= 4);
  const round = trussLayout({ structure: 'perimeter', stageShape: 'circle', stageA: 30, stageB: 30 });
  assert.ok(round.bom.curvedSegments >= 8 && round.bom.curvedRadius > 10 && round.bom.curvedRadius < 15);
  const semi = trussLayout({ structure: 'perimeter', stageShape: 'semicircle', stageA: 40, stageB: 20 });
  assert.ok(semi.bom.curvedSegments > 0 && count(semi, 'span') >= 1);
  const stage = { x: 100, y: 100, widthPx: 800, depthPx: 480, scale: 20, audienceEdge: 'bottom', shape: 'circle' };
  const [el] = trussPlacement({ structure: 'perimeter' }, { stage, unit: 'ft', layerId: 'L' });
  assert.equal(el.x, 500); assert.equal(el.y, 340);
  assert.equal(el.truss.stageA, 40); assert.equal(el.truss.stageShape, 'circle');
  const left = trussPlacement({ structure: 'perimeter' }, { stage: { ...stage, audienceEdge: 'left', shape: 'rectangle' }, unit: 'ft' })[0];
  assert.equal(left.rotation, 90); assert.equal(left.truss.stageA, 24); assert.equal(left.truss.stageB, 40);
  const group = buildInstrumentModel(THREE, { iconId: 'truss-structure', width: 40, depth: 24, height: 16, truss: { structure: 'perimeter', stageShape: 'semicircle', fixtures: 4 } }, 1);
  let meshes = 0; group.traverse((n) => { if (n.isMesh) meshes += 1; });
  assert.ok(meshes > 100);
});

test('things hung from truss: counts, spacing, sides, custom positions, and the load, power and DMX totals', async () => {
  const { HANG_ITEMS, hangPositions, hangSummary, targetPath } = await import('../../src/lib/stagePlotHangs.js');
  const even = trussLayout({ structure: 'span', length: 30, hangs: [{ item: 'par-led', count: 6, spacing: 0, target: 'all' }] });
  assert.equal(even.hangs.length, 6);
  const xs = even.hangs.map((h) => h.x);
  assert.ok(Math.abs(xs[1] - xs[0] - 5) < 1e-6 && Math.abs(xs[0] + 12.5) < 1e-6, 'spread evenly with half a gap at each end');
  const spaced = trussLayout({ structure: 'span', length: 30, hangs: [{ item: 'mover-spot', count: 4, spacing: 6 }] });
  assert.deepEqual(spaced.hangs.map((h) => h.x), [-9, -3, 3, 9]);
  const tight = trussLayout({ structure: 'span', length: 10, hangs: [{ item: 'par-led', count: 12, spacing: 2 }] });
  assert.equal(tight.hangs.length, 5); assert.match(tight.warnings[0], /Only 5 of 12/);
  const custom = trussLayout({ structure: 'span', length: 20, customHangs: [{ item: 'banner', at: 3 }, { item: 'mirrorball', at: 2, from: 'end' }] });
  assert.deepEqual(custom.hangs.map((h) => Math.round(h.x * 100) / 100), [-7, 8]);
  assert.ok(trussLayout({ structure: 'span', length: 20, customHangs: [{ item: 'par-led', at: 90 }] }).warnings.length === 1);
  // Sides of a built structure.
  const roof = trussLayout({ structure: 'roof', width: 32, depth: 24, hangs: [{ item: 'ers', count: 5, target: 'front' }, { item: 'speaker', count: 1, target: 'left' }] });
  assert.ok(roof.hangs.filter((h) => h.kind === 'ers').every((h) => h.z > 5));
  assert.ok(roof.hangs.filter((h) => h.kind === 'speaker').every((h) => h.x < -5));
  assert.ok(roof.hangs.every((h) => Math.abs(h.yaw) > 0), 'faces the middle of the structure');
  assert.equal(trussLayout({ structure: 'span', hangs: [{ item: 'par-led', count: 3, target: 'left' }] }).hangs.length, 3, 'a single run belongs to every side');
  // Totals.
  const totals = hangSummary([...Array(30)].map(() => ({ kind: 'mover-spot' })).concat([{ kind: 'par64' }, { kind: 'banner' }]));
  assert.equal(totals.total, 32);
  assert.equal(totals.lb, 30 * 40 + 8 + 6);
  assert.equal(totals.watts, 30 * 450 + 1000);
  assert.equal(totals.dmxChannels, 30 * 24 + 1);
  assert.equal(totals.universes, 2); // 21 movers of 24 channels fill a universe (504), the rest roll over
  assert.equal(totals.circuits, Math.ceil(14500 / 1920));
  // Hoist loading warns when the rig is too heavy for the hoists.
  const heavy = trussLayout({ structure: 'span', length: 20, hangs: [{ item: 'mover-spot', count: 40, spacing: 0.5 }] });
  assert.ok(heavy.perHoistLb > 0);
  const overloaded = trussLayout({ structure: 'span', length: 20, hangs: [{ item: 'mover-spot', count: 80, spacing: 0 }, { item: 'mover-spot', count: 40, spacing: 0 }] });
  assert.ok(overloaded.perHoistLb > overloaded.hoistCapacityLb * 0.8);
  assert.ok(overloaded.warnings.some((w) => /per hoist/.test(w)));
  assert.equal(trussLayout({ structure: 'goalpost', hangs: [{ item: 'par-led', count: 40 }] }).hoists.length, 0);
  // Every kind of hung item builds in 3D.
  for (const kind of Object.keys(HANG_ITEMS)) {
    const group = buildInstrumentModel(THREE, { iconId: 'truss-structure', width: 20, depth: 4, height: 14, truss: { structure: 'span', hangs: [{ item: kind, count: 2 }] } }, 1);
    let meshes = 0; group.traverse((n) => { if (n.isMesh) meshes += 1; });
    const bare = buildInstrumentModel(THREE, { iconId: 'truss-structure', width: 20, depth: 4, height: 14, truss: { structure: 'span' } }, 1);
    let bareMeshes = 0; bare.traverse((n) => { if (n.isMesh) bareMeshes += 1; });
    assert.ok(meshes >= bareMeshes + 2, `${kind} adds meshes`);
  }
  assert.ok(targetPath([], 'all').length === 0);
  assert.equal(hangPositions([], [{ item: 'par-led', count: 2, target: 'all', spacing: 0 }], []).warnings.length, 1);
});

test('joints are worked out automatically: corner blocks where runs meet, splices where sections join', () => {
  const goal = trussLayout({ structure: 'goalpost', width: 24, height: 14 });
  assert.equal(goal.joints.filter((j) => j.kind === 'corner').length, 2, 'a corner block where each tower meets the span');
  // 24 ft span = 10 + 10 + 4 (2 splices); each 14 ft tower = 10 + 4 (1 splice)
  assert.equal(goal.joints.filter((j) => j.kind === 'splice').length, 4);
  assert.equal(goal.bom.cornerBlocks, 2); assert.equal(goal.bom.splices, 4);
  const roof = trussLayout({ structure: 'roof', width: 20, depth: 20, height: 12 });
  assert.equal(roof.bom.cornerBlocks, 4);
  const ring = trussLayout({ structure: 'circle', diameter: 16, height: 14 });
  assert.equal(ring.joints.length, ring.ring.segments, 'one joint between each pair of curved segments');
  const span = trussLayout({ structure: 'span', length: 10, height: 14 });
  assert.equal(span.joints.length, 0, 'a single section needs no joint');
  for (const joint of goal.joints) assert.ok([joint.x, joint.y, joint.z].every(Number.isFinite));
});
