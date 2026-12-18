import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { PA_SHEET_ICONS, PA_SHEET_CATEGORIES, PA_TOP_ICONS, PA_SUB_ICONS } from '../../src/lib/canvasEngine/paIcons.js';
import { STAGE_PLOT_ICON_LIST, STAGE_PLOT_ICONS, stagePlotPaletteIcons } from '../../src/lib/canvasEngine/stagePlotIcons.js';
import { PA_TOPS, PA_SUBS, normalizePa, paLayout } from '../../src/lib/stagePlotPa.js';
import { applyIconRows, isUsableSvg } from '../../src/lib/stagePlotIconRows.js';
import { PA_SHEET_RECIPES } from '../../src/lib/stagePlotPaModels.js';
import { buildInstrumentModel } from '../../src/lib/stagePlot3dModels.js';
import { PRODUCTION_ICONS } from '../../src/lib/canvasEngine/productionIconArtwork.js';
import { MODEL_REFERENCE_SVGS } from '../../src/lib/canvasEngine/productionModelReferences.js';
import { isSystemElement } from '../../src/lib/canvasEngine/plotGroups.js';
import { catalogFromRegistry } from '../scripts/exportStagePlotIcons.js';
import { syncStagePlotIcons, loadIconCatalog, serializeIcon } from '../src/lib/stagePlotIcons.js';

test('the sheet icons are all in the registry, uniquely named, with a drawing and a 3D recipe', () => {
  assert.equal(PA_SHEET_ICONS.length, 48);
  const ids = STAGE_PLOT_ICON_LIST.map((icon) => icon.id);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate icon ids');
  for (const icon of PA_SHEET_ICONS) {
    assert.ok(STAGE_PLOT_ICONS[icon.id], `${icon.id} registered`);
    assert.ok(PA_SHEET_CATEGORIES.includes(icon.category), `${icon.id} category`);
    assert.ok(isUsableSvg(icon.svg) && !icon.svg.includes('NaN'), `${icon.id} svg`);
    assert.ok(icon.defaultSizeFt.w > 0 && icon.defaultSizeFt.d > 0, `${icon.id} size`);
    assert.ok(PA_SHEET_RECIPES[icon.id], `${icon.id} 3D recipe`);
  }
});

test('every sheet icon builds a 3D model, and counts as a system (PA) item', () => {
  for (const icon of PA_SHEET_ICONS) {
    const group = buildInstrumentModel(THREE, { iconId: icon.id, width: 3, depth: 3, height: 3 }, 1);
    assert.ok(group, `${icon.id} has a model`);
    const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    assert.ok(size.y > 0.2 && size.y < 30 && size.x < 16 && size.z < 16, `${icon.id} size ${size.x}x${size.y}x${size.z}`);
    assert.ok(isSystemElement({ iconId: icon.id }, STAGE_PLOT_ICONS[icon.id]), `${icon.id} is a system item`);
  }
});

test('the PA dialog choices each have a drawn icon, and the new boxes lay out', () => {
  for (const id of Object.keys(PA_TOPS)) assert.ok(STAGE_PLOT_ICONS[PA_TOP_ICONS[id]], `top ${id} has an icon`);
  for (const id of Object.keys(PA_SUBS)) assert.ok(STAGE_PLOT_ICONS[PA_SUB_ICONS[id]], `sub ${id} has an icon`);
  for (const topKind of Object.keys(PA_TOPS)) for (const subKind of Object.keys(PA_SUBS)) {
    for (const deployment of ['ground', 'pole', 'flown', 'flownStack']) {
      const layout = paLayout(normalizePa({ deployment, topKind, subKind }));
      assert.ok(layout.boxes.length > 0 && Number.isFinite(layout.width) && Number.isFinite(layout.height), `${deployment} ${topKind}/${subKind}`);
    }
  }
});

test('the committed icon snapshot matches the registry (run npm run icons:export if this fails)', () => {
  const committed = JSON.parse(readFileSync(new URL('../src/data/stagePlotIcons.json', import.meta.url), 'utf8'));
  assert.deepEqual(committed, catalogFromRegistry());
  assert.ok(committed.length > 150);
});

function fakePrisma(rows = []) {
  const table = new Map(rows.map((r) => [r.id, { ...r }]));
  return { table, stagePlotIcon: {
    findMany: async () => [...table.values()],
    create: async ({ data }) => { table.set(data.id, { ...data }); },
    update: async ({ where, data }) => { table.set(where.id, { ...table.get(where.id), ...data }); },
  } };
}

test('syncing seeds an empty table, is a no-op the second time, repairs system rows and leaves custom ones', async () => {
  const catalog = loadIconCatalog();
  const db = fakePrisma();
  assert.deepEqual(await syncStagePlotIcons(db, catalog), { created: catalog.length, updated: 0 });
  assert.deepEqual(await syncStagePlotIcons(db, catalog), { created: 0, updated: 0 });
  db.table.get('pa-sub-21').svg = '<svg>old</svg>';
  db.table.get('pa-sub-21').source = 'system';
  db.table.set('my-icon', { id: 'my-icon', label: 'Mine', category: 'Utility', svg: '<svg/>', source: 'custom' });
  db.table.get('vocal-mic').source = 'custom';
  db.table.get('vocal-mic').label = 'Lead Vocal';
  const result = await syncStagePlotIcons(db, catalog);
  assert.deepEqual(result, { created: 0, updated: 1 });
  assert.equal(db.table.get('pa-sub-21').svg, catalog.find((i) => i.id === 'pa-sub-21').svg);
  assert.equal(db.table.get('vocal-mic').label, 'Lead Vocal', 'custom rows are never overwritten');
});

test('stored rows replace built-in drawings and add new icons, and unsafe or incomplete rows are ignored', () => {
  const list = [{ id: 'a', label: 'A', category: 'Mics', svg: '<svg>a</svg>' }];
  const map = { a: list[0] };
  const rows = [
    serializeIcon({ id: 'a', label: 'A2', category: 'Mics', svg: '<svg>new</svg>', defaultWidthFt: 1, defaultDepthFt: 2, linearKind: null }),
    serializeIcon({ id: 'b', label: 'B', category: 'Utility', svg: '<svg>b</svg>' }),
    { id: 'evil', label: 'E', category: 'Utility', svg: '<svg><script>alert(1)</script></svg>' },
    { id: 'evil2', label: 'E', category: 'Utility', svg: '<svg onload="x()"></svg>' },
    { id: 'nosvg', label: 'N', category: 'Utility', svg: 'hello' },
    { id: 'nolabel', category: 'Utility', svg: '<svg/>' },
  ];
  assert.equal(applyIconRows(list, map, rows), true);
  assert.equal(map.a.svg, '<svg>new</svg>');
  assert.equal(map.a.label, 'A2');
  assert.deepEqual(map.b.defaultSizeFt, undefined);
  assert.deepEqual(list.map((i) => i.id), ['a', 'b']);
  assert.equal(applyIconRows(list, map, rows), false, 'second pass changes nothing');
});

test('all 408 extracted icons appear in the picker and resolve to actual 3D equipment geometry', () => {
  const palette = new Set(stagePlotPaletteIcons().map(({ id }) => id));
  assert.equal(PRODUCTION_ICONS.length, 408);
  for (const icon of PRODUCTION_ICONS) {
    assert.ok(palette.has(icon.id), `${icon.id} available for placement`);
    assert.equal(STAGE_PLOT_ICONS[icon.id].svg, icon.svg);
    assert.ok(isUsableSvg(icon.svg) && icon.svg.includes('data:image/png;base64,'), `${icon.id} artwork`);
    assert.ok(STAGE_PLOT_ICONS[icon.modelId], `${icon.id} has a known equipment model`);
    if (icon.reference) assert.ok(MODEL_REFERENCE_SVGS[icon.reference], `${icon.id} reference image`);
    const { w, d } = icon.defaultSizeFt;
    const group = buildInstrumentModel(THREE, { iconId: icon.id, width: w, depth: d, height: 3 }, 1);
    assert.ok(group, `${icon.id} has a model`);
    const bounds = new THREE.Box3().setFromObject(group);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(!bounds.isEmpty() && Number.isFinite(size.x + size.y + size.z) && size.y > 0, `${icon.id} renders non-empty finite geometry`);
  }
  for (const id of ['vocal-mic', 'double-keyboard-stand', 'side-fill', 'riser-step', 'pa-ground-stack', 'led-wall', 'truss-structure']) {
    assert.ok(palette.has(id), `${id} existing plot tool remains available`);
  }
});

test('all new icons supply a transparent artwork texture for the illustrated stage view', async () => {
  const { equipmentArtwork, showsIllustratedEquipment, artworkDimensions } = await import('../../src/lib/stagePlotArtwork.js');
  for (const icon of PRODUCTION_ICONS) {
    const texture = equipmentArtwork(icon, MODEL_REFERENCE_SVGS);
    assert.ok(texture?.startsWith('data:image/png;base64,'), icon.id);
    if (icon.reference) assert.equal(texture, equipmentArtwork({ svg: MODEL_REFERENCE_SVGS[icon.reference] }));
  }
  assert.equal(showsIllustratedEquipment('artwork', 'audience'), true);
  assert.equal(showsIllustratedEquipment('artwork', 'angle'), true);
  for (const view of ['top', 'side']) assert.equal(showsIllustratedEquipment('artwork', view), false);
  assert.equal(showsIllustratedEquipment('models', 'audience'), false);
  const size = artworkDimensions({ min: { y: 2 }, max: { y: 6 } }, 0.5, { width: 2, depth: 2 });
  assert.deepEqual(size, { width: 2, height: 4, base: 2 });
});
