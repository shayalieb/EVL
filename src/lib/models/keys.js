// Single keyboards on X stands, grand/upright piano, organ, accordion, piano bench. Feet, floor origin, front +z.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, pointsShape, slabGeometry } from './assetKit.js';
import { keyboardBody, keybed, pedal } from './keyboardDoubleStack.js';

const V = (x, y, z) => [x, y, z];
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));

export function keyboardModel(T, s, f = 1, { keys = 61 } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'keyboard';
  const w = keys === 88 ? 4.9 : 3.8;
  const k = keyboardBody(T, M, { w, keys, name: 'BODY_keyboard' }); k.position.set(0, 2.9, 0); root.add(k);
  const x = w * 0.38; const rig = new T.Group(); rig.name = 'RIG_stand';
  for (const side of [-1, 1]) {
    rig.add(tube(T, M.steelBrushed, V(side * x, 0.05, -0.8), V(side * x, 2.89, 0.4), 0.028, 10, 'RIG_leg_a'));
    rig.add(tube(T, M.steelBrushed, V(side * x, 0.05, 0.8), V(side * x, 2.89, -0.4), 0.028, 10, 'RIG_leg_b'));
    rig.add(mesh(T, geo(T, 'lockk', () => new T.SphereGeometry(0.055, 10, 8)), M.blackHardware, side * x, 1.4, 0, 'RIG_locking_knob'));
  }
  rig.add(tube(T, M.steelBrushed, V(-x, 2.88, 0), V(x, 2.88, 0), 0.02, 8, 'RIG_cross_tube'));
  root.add(rig, pedal(T, M, 0.2, 1.4, 'sustain'));
  root.rotation.y = Math.PI; // player stands upstage facing the audience
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function pianoModel(T, s, f = 1, { upright = false, baby = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'grand-piano';
  if (upright) {
    const w = 4.8; const h = 3.6; const d = 2.0;
    root.add(mesh(T, box(T, w, h, d - 0.4), M.pianoBlack, 0, h / 2 + 0.2, -0.2, 'BODY_case'));
    root.add(mesh(T, box(T, w + 0.1, 0.1, d), M.pianoBlack, 0, h + 0.25, -0.1, 'BODY_top'));
    root.add(mesh(T, box(T, w - 0.2, 0.18, 0.6), M.pianoBlack, 0, 2.5, 0.75, 'BODY_keyslip'));
    const kb = keybed(T, M, { keys: 88, width: 4.75, name: 'upright' }); kb.position.set(0, 2.62, 0.9); root.add(kb);
    root.add(mesh(T, box(T, 3.4, 1.0, 0.05), M.woodDark, 0, 3.15, 0.38, 'BODY_music_desk'));
    for (const sx of [-1, 1]) root.add(mesh(T, box(T, 0.35, 2.2, 1.6), M.pianoBlack, sx * (w / 2 - 0.2), 1.3, 0.05, 'BODY_cheek'));
    for (const [i, x] of [-0.25, 0, 0.25].entries()) root.add(mesh(T, box(T, 0.12, 0.04, 0.4), M.gold, x * 1.5, 0.12, 0.9, `CTRL_pedal_${i}`));
    for (const sx of [-1, 1]) root.add(mesh(T, geo(T, 'pcaster', () => new T.CylinderGeometry(0.08, 0.08, 0.06, 12)), M.gold, sx * (w / 2 - 0.2), 0.04, 0.6, 'HW_caster'));
    return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
  }
  const k = baby ? 0.9 : 1;
  // plan outline: front edge across the keyboard, straight bass side, curved bent side to the tail
  const plan = [[-2.4, 0], [0, 0], [2.4, 0], [2.45, 1.3], [2.2, 2.7], [1.4, 4.1], [0.2, 5.0], [-1.2, 5.4], [-2.35, 4.8], [-2.4, 2.5]].map(([x, d]) => [x * k, -d * k]);
  const shape = pointsShape(T, plan, 120);
  const caseGeo = (depth, y) => { const g = slabGeometry(T, shape, depth, 0.02); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; };
  // rotateX(-90deg): shape y (negative = toward back) -> +z... flip so the keyboard faces +z
  const fix = (m) => { m.rotation.y = Math.PI; return m; };
  const rim = fix(new T.Mesh(caseGeo(0.8, 2.3), M.pianoBlack)); rim.name = 'BODY_rim'; rim.position.z = 2.2 * k;
  root.add(rim);
  const lid = new T.Group(); lid.name = 'BODY_lid';
  const lidMesh = fix(new T.Mesh(caseGeo(0.06, 0), M.pianoBlack)); lidMesh.position.set(0, 0, 0); lid.add(lidMesh);
  lid.position.set(-2.4 * k, 3.1, 2.2 * k); lidMesh.position.x = 2.4 * k;
  lid.rotation.z = 0.42;
  root.add(tube(T, M.woodDark, V(1.7*k,2.72,0.9), V(1.45*k,4.65,0.9), 0.035, 12, 'RIG_lid_prop'));
  root.add(lid);
  const kb = keybed(T, M, { keys: 88, width: 4.75 * k, name: 'grand' }); kb.position.set(0, 2.55, 2.7); root.add(kb);
  root.add(mesh(T, box(T, 4.9 * k, 0.12, 0.8), M.pianoBlack, 0, 2.4, 3.05, 'BODY_keybed_base'));
  root.add(mesh(T, box(T, 3.0, 0.7, 0.04), M.pianoBlack, 0, 3.0, 2.0, 'BODY_music_desk'));
  for (const [x, z] of [[-2.2, 3.0], [2.2, 3.0], [-1.0, -1.9]]) {
    root.add(tube(T, M.pianoBlack, V(x * k, 2.3, z), V(x * k, 0.18, z), 0.14, 14, 'BODY_leg'));
    root.add(mesh(T, geo(T, 'pcast2', () => new T.SphereGeometry(0.11, 10, 8)), M.gold, x * k, 0.1, z, 'HW_caster'));
  }
  root.add(tube(T, M.gold, V(-0.3, 0.4, 3.0), V(-0.3, 2.3, 3.0), 0.03, 8, 'HW_pedal_lyre_rod'), tube(T, M.gold, V(0.3, 0.4, 3.0), V(0.3, 2.3, 3.0), 0.03, 8));
  for (const [i, x] of [-0.3, 0, 0.3].entries()) root.add(mesh(T, box(T, 0.14, 0.04, 0.4), M.gold, x, 0.12, 3.35, `CTRL_pedal_${i}`));
  root.add(anchor(T, 'MIC_clip_lid', 1.5 * k, 3.4, 1.5, { type: 'mic' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function organModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'organ';
  root.add(mesh(T, box(T, 4.1, 2.5, 2.0), M.woodDark, 0, 1.25, 0, 'BODY_cabinet'));
  root.add(mesh(T, box(T, 4.2, 0.12, 2.1), M.woodMaple, 0, 2.55, 0, 'BODY_top'));
  for (const [y, z, n] of [[2.8, 0.75, 'upper'], [2.58, 0.95, 'lower']]) {
    const kb = keybed(T, M, { keys: 61, width: 3.4, name: n }); kb.position.set(0, y, z); root.add(kb);
  }
  const bars = new T.InstancedMesh(geo(T, 'dbar', () => new T.BoxGeometry(0.05, 0.05, 0.4)), M.keyWhite, 18); bars.name = 'CTRL_drawbars';
  const m = new T.Matrix4();
  for (let i = 0; i < 18; i += 1) bars.setMatrixAt(i, m.compose(new T.Vector3(-1.5 + i * 0.1 + Math.floor(i / 9) * 0.5, 3.0, 0.2 + (i % 3) * 0.08), new T.Quaternion(), new T.Vector3(1, 1, 1)));
  root.add(bars);
  root.add(mesh(T, box(T, 4.0, 0.5, 0.5), M.woodDark, 0, 3.1, -0.1, 'BODY_control_panel'));
  for (let i = 0; i < 13; i += 1) root.add(mesh(T, box(T, 0.16, 0.06, 1.0), M.woodMaple, -1.0 + i * 0.17, 0.12, 1.4, 'CTRL_bass_pedal'));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function accordionModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'accordion';
  const g = new T.Group(); g.name = 'BODY_accordion'; g.position.y = 1.6;
  for (const sx of [-1, 1]) g.add(mesh(T, box(T, 0.18, 1.3, 1.1), sx > 0 ? M.guitarRed : M.guitarRed, sx * 0.68, 0, 0, 'BODY_end'));
  const folds = 12;
  for (let i = 0; i < folds; i += 1) g.add(mesh(T, box(T, 1.2 / folds, 1.12 + (i % 2) * 0.1, 0.95 + (i % 2) * 0.1), i % 2 ? M.keyBlack : M.panelBlack, -0.6 + (i + 0.5) * (1.2 / folds), 0, 0, 'BODY_bellows'));
  const btn = new T.InstancedMesh(geo(T, 'abtn', () => new T.CylinderGeometry(0.03, 0.03, 0.03, 8)), M.keyPearl, 20); btn.name = 'CTRL_buttons';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2);
  for (let i = 0; i < 20; i += 1) btn.setMatrixAt(i, m.compose(new T.Vector3(0.78, -0.45 + (i % 10) * 0.1, -0.3 + Math.floor(i / 10) * 0.12), q, new T.Vector3(1, 1, 1)));
  g.add(btn);
  g.add(mesh(T, box(T, 0.08, 0.9, 0.35), M.keyWhite, -0.78, 0, 0.2, 'CTRL_keys'));
  root.add(g, mesh(T, geo(T, 'astand', () => new T.CylinderGeometry(0.5, 0.55, 0.06, 20)), M.rubber, 0, 0.9, 0, 'RIG_pad'));
  root.add(tube(T, M.chrome, V(0, 0.05, 0), V(0, 0.9, 0), 0.03));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
