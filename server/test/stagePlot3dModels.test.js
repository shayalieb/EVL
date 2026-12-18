import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { buildInstrumentModel } from '../../src/lib/stagePlot3dModels.js';

// The icon registry uses extensionless imports Node can't load, so read the ids from its source.
const ICON_IDS = [...readFileSync(new URL('../../src/lib/canvasEngine/stagePlotIcons.js', import.meta.url), 'utf8').matchAll(/id: '([a-z-]+)'/g)].map((m) => m[1]);

test('every icon with a model builds meshes of a sane size', () => {
  const missing = [];
  assert.ok(ICON_IDS.length > 100);
  for (const id of ICON_IDS) {
    const item = { iconId: id, width: 3, depth: 3, height: 3 };
    const group = buildInstrumentModel(THREE, item, 1);
    if (!group) { missing.push(id); continue; }
    let meshes = 0;
    group.traverse((node) => { if (node.isMesh) meshes += 1; });
    assert.ok(meshes >= 1, `${id} has meshes`);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Number.isFinite(size.x + size.y + size.z), `${id} finite`);
    assert.ok(size.y > 0.05 && size.y < (['line-array', 'led-wall', 'truss-structure'].includes(id) ? 30 : 12), `${id} height ${size.y}`);
    assert.ok((size.x < 14 || ['led-wall', 'truss-structure'].includes(id)) && size.z < 14, `${id} footprint ${size.x}x${size.z}`);
  }
  assert.deepEqual(missing, [], `icons without a 3D model: ${missing.join(', ')}`);
});

test('a line array is flown above the stage and the drummer sits behind the kit', () => {
  const array = new THREE.Box3().setFromObject(buildInstrumentModel(THREE, { iconId: 'line-array', width: 3, depth: 3, height: 3 }, 1));
  assert.ok(array.min.y >= 8, `array bottom ${array.min.y}`);
  const kit = buildInstrumentModel(THREE, { iconId: 'drum-kit', width: 6, depth: 6, height: 4 }, 1);
  const box = new THREE.Box3().setFromObject(kit);
  assert.ok(box.max.z > 1 && box.min.z < -1.5, 'kit extends front (kick) and back (throne)');
});

test('common backline is human-scale and grounded in imperial and metric scenes', () => {
  const cases = [
    ['vocal-mic', 1.8, 1.8, 4, 6],
    ['mic-stand-boom', 1.5, 1.5, 4, 6],
    ['electric-guitar', 1.5, 1.5, 3, 4.5],
    ['bass-guitar', 1.5, 1.5, 3.5, 5],
    ['upright-bass', 2, 2, 5, 6.8],
    ['trumpet', 1, 1, 1.5, 2.5],
    ['saxophone', 1, 1, 2, 3.5],
    ['grand-piano', 5, 6, 3, 6],
    ['keyboard', 4, 2, 2.5, 4],
    ['double-keyboard-stand', 4.4, 2.6, 3.5, 5],
    ['monitor-wedge', 1.8, 1.2, 0.5, 2],
  ];
  for (const [iconId, w, d, min, max] of cases) for (const factor of [1, 1 / 3.28084]) {
    const group = buildInstrumentModel(THREE, { iconId, width: w * factor, depth: d * factor, height: 3 * factor }, factor);
    const bounds = new THREE.Box3().setFromObject(group);
    assert.ok(Math.abs(bounds.min.y) < 0.08 * factor, `${iconId} touches the floor`);
    assert.ok(bounds.max.y >= min * factor && bounds.max.y <= max * factor, `${iconId} realistic height: ${bounds.max.y / factor} ft`);
  }
});

test('equipment variants use recognizable physical geometry and support hardware', () => {
  const cases = [
    ['gong', 'BODY_gong', 'RIG_suspension', 3, 5],
    ['tubular-bells', 'BODY_chime', null, 5.5, 6.5],
    ['speaker-on-stand', 'BODY_speaker', 'RIG_speaker_pole', 6, 7],
    ['nearfield-monitor', 'BODY_speaker', 'RIG_speaker_pole', 4, 5],
    ['handpan', 'BODY_pan', 'RIG_tripod', 2, 3],
    ['guitar-stand-rack', 'RIG_padded_cradle', 'RIG_neck_rest', 2, 3],
    ['keyboard-triple-stack', 'tier_3', 'RIG_tier_arm', 4.5, 5.5],
    ['combo-on-stand', 'BODY_combo_cab', 'RIG_amp_stand', 2, 3],
    ['mic-stand-boom', 'MIC_grille', 'RIG_clip', 4.5, 6],
    ['sub-box', 'BODY_speaker', 'BODY_driver', 1.5, 2.1],
  ];
  for (const [iconId, body, support, min, max] of cases) {
    for (const factor of [1, 1 / 3.28084]) {
      const model = buildInstrumentModel(THREE, { iconId, width: 3 * factor, depth: 3 * factor, height: 3 * factor }, factor);
      assert.ok(model.getObjectByName(body), `${iconId} has its own geometry`);
      if (support) assert.ok(model.getObjectByName(support), `${iconId} has appropriate support or hardware`);
      const bounds = new THREE.Box3().setFromObject(model);
      assert.ok(Math.abs(bounds.min.y) < .08 * factor, `${iconId} touches the stage`);
      assert.ok(bounds.max.y >= min * factor && bounds.max.y <= max * factor, `${iconId} height is ${bounds.max.y / factor} ft`);
    }
  }
});
