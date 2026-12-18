import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildInstrumentModel } from '../../src/lib/stagePlot3dModels.js';

const build = (iconId, w, d, h, f = 1) => buildInstrumentModel(THREE, { iconId, width: w * f, depth: d * f, height: h * f }, f);
const names = (root) => { const out = []; root.traverse((n) => out.push(n.name)); return out; };
const triangles = (root) => { let n = 0; root.traverse((m) => { if (m.isMesh) { const count = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; n += (count / 3) * (m.isInstancedMesh ? m.count : 1); } }); return n; };

for (const [id, w, d, h] of [['drum-kit', 6, 6, 4], ['double-keyboard-stand', 4.4, 2, 4]]) {
  test(`${id}: origin on the floor, footprint tagged, named parts and anchors`, () => {
    const root = build(id, w, d, h);
    const box = new THREE.Box3().setFromObject(root);
    assert.ok(Math.abs(box.min.y) < 1e-6, `rests on the floor (min y ${box.min.y})`);
    assert.ok(root.children.length > 0);
    const group = root.children[0];
    assert.deepEqual(group.userData.footprint, { w, d, h });
    const all = names(root);
    assert.ok(all.some((n) => n.startsWith('ANCHOR_')), 'has cable/mic anchors');
    assert.ok(triangles(root) > 1500 && triangles(root) < 60000, `triangle count ${triangles(root)}`);
  });
}

test('the drum kit has shells, hardware, cymbals, throne, pedals and mic anchors', () => {
  const all = names(build('drum-kit', 6, 6, 4));
  for (const part of ['BODY_kick_shell', 'BODY_snare_shell', 'HW_kick_pedal', 'HW_hihat', 'RIG_throne', 'MIC_clip_kick'.replace(/^/, 'ANCHOR_'), 'ANCHOR_MIC_clip_OH_L']) assert.ok(all.includes(part), `missing ${part}`);
  assert.ok(all.filter((n) => n.startsWith('CYM_')).length >= 6);
});

test('the keyboard stack has two keyboards with real key counts, pedals, a stand and a cable loom', () => {
  for (const [w, white] of [[4.4, 36], [5.2, 52]]) {
    const root = build('double-keyboard-stand', w, 2, 4);
    const whites = []; root.traverse((n) => { if (n.name === 'CTRL_keys_white') whites.push(n.count); });
    assert.deepEqual(whites, [white, white], `white keys at width ${w}`);
  }
  const all = names(build('double-keyboard-stand', 4.4, 2, 4));
  for (const part of ['RIG_stand', 'BODY_lower', 'BODY_upper', 'CTRL_pedals', 'HW_cable_loom', 'ANCHOR_CBL_out_L', 'ANCHOR_PWR_IN', 'ANCHOR_CBL_OUT_floor']) assert.ok(all.includes(part), `missing ${part}`);
});

test('assets scale with the plot unit (metres)', () => {
  const ft = new THREE.Box3().setFromObject(build('drum-kit', 6, 6, 4, 1)).getSize(new THREE.Vector3());
  const m = new THREE.Box3().setFromObject(build('drum-kit', 6, 6, 4, 0.3048)).getSize(new THREE.Vector3());
  assert.ok(Math.abs(m.x / ft.x - 0.3048) < 0.01);
});

test('backline: amps, DI box, boom stand and music stand sit on the floor with named parts and anchors', () => {
  const cases = [['guitar-amp', 2, 1, 1.7, 'CTRL_knobs'], ['stack-half', 2.5, 1.2, 3.5, 'BODY_grille'], ['bass-amp', 1.9, 1.4, 2.3, 'BODY_grille'], ['amp-head-tube', 2.3, 1, 1, 'CTRL_jewel_lamp'], ['di-box', 0.67, 0.42, 0.2, 'CTRL_xlr_in'], ['boom-mic-stand', 2, 2, 5, 'RIG_counterweight'], ['music-stand', 1.5, 1.5, 4, 'BODY_desk_plate']];
  for (const [id, w, d, h, part] of cases) {
    const root = build(id, w, d, h);
    assert.ok(root.children.length, `${id} builds`);
    const box = new THREE.Box3().setFromObject(root);
    assert.ok(Math.abs(box.min.y) < 1e-6, `${id} rests on the floor`);
    assert.ok(names(root).includes(part), `${id} has ${part}`);
    assert.ok(triangles(root) > 100 && triangles(root) < 60000, `${id} triangles ${triangles(root)}`);
  }
});

test('every icon in the full registry (including the sheet icons with digits) has a 3D model of a sane size', async () => {
  const { STAGE_PLOT_ICON_LIST } = await import('../../src/lib/canvasEngine/stagePlotIcons.js');
  const bad = [];
  for (const icon of STAGE_PLOT_ICON_LIST) {
    const group = buildInstrumentModel(THREE, { iconId: icon.id, width: 3, depth: 3, height: 3 }, 1);
    if (!group) { bad.push(`${icon.id}: no model`); continue; }
    const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    const tall = /line-array|led-wall|truss|drape|flown|tower|pa-sub-stack-flybar|delay-array|hang/.test(icon.id) ? 40 : 14;
    if (!Number.isFinite(size.x + size.y + size.z) || size.y < 0.03 || size.y > tall || size.x > 40 || size.z > 40) bad.push(`${icon.id}: ${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)}`);
  }
  assert.deepEqual(bad, []);
});
