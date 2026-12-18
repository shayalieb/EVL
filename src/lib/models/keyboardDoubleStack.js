// Detailed two-tier keyboard stack: Z-style stand, two keyboards with real key layouts (instanced), wheels, control
// panel with knobs and a display, pedals, and a cable loom to the floor. Built in feet, origin on the floor at the
// middle, player faces +z. Node names follow docs/3d-asset-architecture.md.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, cable, finishAsset } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const BLACK = new Set([1, 3, 6, 8, 10]);

// Piano keys as two InstancedMeshes (white, black). 61 keys start on C, 88 on A, as on real keyboards.
export function keybed(T, M, { keys, width, name }) {
  const first = keys === 88 ? 9 : 0;
  const whites = []; const blacks = [];
  let w = 0;
  for (let i = 0; i < keys; i += 1) { if (BLACK.has((i + first) % 12)) blacks.push(w); else { whites.push(w); w += 1; } }
  const kw = width / whites.length;
  const g = new T.Group(); g.name = `CTRL_keys_${name}`;
  const wMesh = new T.InstancedMesh(geo(T, 'wk', () => new T.BoxGeometry(1, 1, 1)), M.keyWhite, whites.length); wMesh.name = 'CTRL_keys_white';
  const bMesh = new T.InstancedMesh(geo(T, 'bk', () => new T.BoxGeometry(1, 1, 1)), M.keyBlack, blacks.length); bMesh.name = 'CTRL_keys_black';
  const m = new T.Matrix4(); const q = new T.Quaternion();
  whites.forEach((idx, i) => wMesh.setMatrixAt(i, m.compose(new T.Vector3((idx + 0.5) * kw - width / 2, 0.035, 0), q, new T.Vector3(kw * 0.93, 0.07, 0.42))));
  blacks.forEach((boundary, i) => bMesh.setMatrixAt(i, m.compose(new T.Vector3(boundary * kw - width / 2, 0.085, -0.07), q, new T.Vector3(kw * 0.58, 0.06, 0.24))));
  g.add(wMesh, bMesh);
  return g;
}

export function keyboardBody(T, M, { w, keys, name }) {
  const g = new T.Group(); g.name = name;
  const bedW = keys === 88 ? Math.min(w - 0.5, 4.75) : Math.min(w - 0.4, 3.35);
  const caseW = bedW + 0.5;
  // chassis: lower tray under the keys and a raised, slightly tilted control panel behind them
  g.add(mesh(T, geo(T, `tray${caseW}`, () => new T.BoxGeometry(caseW, 0.2, 0.95)), M.plasticBody, 0, 0.1, 0, `BODY_${name}_case`));
  const panel = mesh(T, geo(T, `panel${caseW}`, () => new T.BoxGeometry(caseW, 0.1, 0.5)), M.panelBlack, 0, 0.28, -0.33, `BODY_${name}_panel`);
  panel.rotation.x = 0.18; g.add(panel);
  const bed = keybed(T, M, { keys, width: bedW, name }); bed.position.set(0.1, 0.2, 0.26); g.add(bed);
  // controls: knob row, sliders, display
  const knob = geo(T, 'kn', () => new T.CylinderGeometry(0.05, 0.055, 0.07, 14));
  const cap = geo(T, 'kc', () => new T.CylinderGeometry(0.03, 0.03, 0.02, 10));
  const nK = Math.round(bedW * 3.2);
  const knobs = new T.InstancedMesh(knob, M.knob, nK); knobs.name = 'CTRL_knobs';
  const caps = new T.InstancedMesh(cap, M.knobCap, nK); caps.name = 'CTRL_knob_caps';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.18);
  for (let i = 0; i < nK; i += 1) {
    const x = -caseW / 2 + 1.05 + (i / Math.max(1, nK - 1)) * (caseW - 1.5);
    knobs.setMatrixAt(i, m.compose(new T.Vector3(x, 0.38, -0.4), q, new T.Vector3(1, 1, 1)));
    caps.setMatrixAt(i, m.compose(new T.Vector3(x, 0.43, -0.4), q, new T.Vector3(1, 1, 1)));
  }
  g.add(knobs, caps);
  const display = mesh(T, geo(T, 'disp', () => new T.PlaneGeometry(0.55, 0.16)), M.screen, -caseW / 2 + 0.75, 0.36, -0.2, 'CTRL_display'); display.rotation.x = -Math.PI / 2 + 0.18; display.position.y = 0.37; g.add(display);
  g.add(mesh(T, geo(T, 'led', () => new T.SphereGeometry(0.018, 8, 6)), M.ledRed, caseW / 2 - 0.2, 0.36, -0.18, 'CTRL_led'));
  // pitch and mod wheels at the left end
  for (const [i, z] of [[0, 0.1], [1, 0.34]]) { const wheel = mesh(T, geo(T, 'wheel', () => new T.CylinderGeometry(0.1, 0.1, 0.06, 18)), M.knob, -bedW / 2 - 0.15, 0.24, z, i ? 'CTRL_mod_wheel' : 'CTRL_pitch_wheel'); wheel.rotation.z = Math.PI / 2; g.add(wheel); }
  // rear jack field anchors
  for (const [n, x] of [['out_L', -caseW / 2 + 0.3], ['out_R', -caseW / 2 + 0.55], ['midi', caseW / 2 - 0.55]]) g.add(anchor(T, `CBL_${n}`, x, 0.15, -0.5, { kind: n === 'midi' ? 'midi' : 'audio', jack: n }));
  g.add(anchor(T, 'PWR_IN', caseW / 2 - 0.2, 0.15, -0.5, { kind: 'power' }));
  g.userData.caseW = caseW;
  return g;
}

export function pedal(T, M, x, z, name, wide = false) {
  const g = new T.Group(); g.name = name;
  g.add(mesh(T, geo(T, 'ped_base', () => new T.BoxGeometry(0.3, 0.05, wide ? 0.55 : 0.45)), M.panelBlack, x, 0.025, z));
  const lever = mesh(T, geo(T, 'ped_lever', () => new T.BoxGeometry(0.26, 0.03, wide ? 0.5 : 0.4)), M.footplate, x, 0.1, z); lever.rotation.x = wide ? -0.35 : -0.15;
  g.add(lever, anchor(T, `CBL_IN_${name}`, x, 0.05, z - 0.25, { kind: 'pedal' }));
  return g;
}

export function keyboardDoubleStack(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'double-keyboard-stand';
  const w = Math.min(5.6, Math.max(3.8, s.w || 4.4));
  const keys = w >= 4.9 ? 88 : 61;
  const x = w * 0.4;
  const lowY = 2.5; const highY = 3.7; const lowZ = 0.45; const highZ = -0.5;

  // stand: a side frame at each end with crossed legs, floor runners, tier arms and a cross tube per tier
  const rig = new T.Group(); rig.name = 'RIG_stand';
  for (const side of [-1, 1]) {
    const sx = side * x;
    rig.add(tube(T, M.steelBrushed, V(sx, 0.05, -0.85), V(sx, lowY - 0.1, 0.5), 0.03, 10, 'RIG_leg_a'));
    rig.add(tube(T, M.steelBrushed, V(sx, 0.05, 0.85), V(sx, highY - 0.1, -0.5), 0.03, 10, 'RIG_leg_b'));
    rig.add(tube(T, M.steelBrushed, V(sx, 0.04, -0.9), V(sx, 0.04, 0.9), 0.025, 8, 'RIG_runner'));
    for (const z of [-0.9, 0.9]) rig.add(mesh(T, geo(T, 'rfoot', () => new T.CylinderGeometry(0.05, 0.05, 0.04, 10)), M.rubber, sx, 0.02, z));
    rig.add(mesh(T, geo(T, 'lock', () => new T.SphereGeometry(0.06, 10, 8)), M.blackHardware, sx, 1.45, 0, 'RIG_locking_knob'));
    for (const [y, z] of [[lowY, lowZ], [highY, highZ]]) rig.add(tube(T, M.steelBrushed, V(sx, y - 0.025, z - 0.5), V(sx, y - 0.025, z + 0.5), 0.028, 8, 'RIG_tier_arm'));
  }
  for (const [y, z] of [[lowY, lowZ], [highY, highZ]]) rig.add(tube(T, M.steelBrushed, V(-x, y - 0.1, z), V(x, y - 0.1, z), 0.022, 8, 'RIG_tier_rail'));
  rig.add(tube(T, M.steelBrushed, V(-x, 1.3, 0), V(x, 1.3, 0), 0.02, 8, 'RIG_cross_tube'));
  root.add(rig);

  const lower = keyboardBody(T, M, { w, keys, name: 'BODY_lower' }); lower.position.set(0, lowY, lowZ);
  const upper = keyboardBody(T, M, { w, keys, name: 'BODY_upper' }); upper.position.set(0, highY, highZ);
  root.add(lower, upper);

  // pedals at the player's feet
  const pedals = new T.Group(); pedals.name = 'CTRL_pedals';
  pedals.add(pedal(T, M, -0.35, 1.5, 'sustain'), pedal(T, M, 0.1, 1.55, 'expression', true));
  root.add(pedals);

  // cable loom: the rear jacks of both tiers gather and run down to a floor point behind the stand
  const cw = lower.userData.caseW / 2;
  const loom = new T.Group(); loom.name = 'HW_cable_loom';
  const rear = (body, jx) => V(body.position.x - cw + jx, body.position.y + 0.12, body.position.z - 0.52);
  loom.add(cable(T, M.cable, [rear(upper, 0.3), V(-cw + 0.3, highY - 0.6, highZ - 0.7), V(-x + 0.1, 1.5, -0.9), V(-x + 0.3, 0.03, -1.3)], 0.012, 'CABLE_upper_L'));
  loom.add(cable(T, M.cable, [rear(lower, 0.3), V(-cw + 0.3, lowY - 0.5, lowZ - 0.7), V(-x + 0.15, 1.2, -0.95), V(-x + 0.3, 0.03, -1.3)], 0.012, 'CABLE_lower_L'));
  loom.add(cable(T, M.cable, [V(x - 0.3, highY + 0.12, highZ - 0.52), V(x - 0.2, 2.2, -0.9), V(x, 0.03, -1.1), V(x + 0.6, 0.03, -1.5)], 0.014, 'CABLE_power'));
  loom.add(anchor(T, 'CBL_OUT_floor', -x + 0.3, 0.03, -1.3, { kind: 'audio', note: 'snake / DI end' }));
  root.add(loom);

  root.rotation.y = Math.PI; // let the player face downstage, with pedals upstage
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
