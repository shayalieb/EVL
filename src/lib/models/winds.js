// Detailed brass and woodwinds on their stands: trumpet family, trombone, tuba/euphonium, French horn, saxophones,
// flute/clarinet/oboe/bassoon. Tubing follows real paths (pipes), bells are lathed, valves and keys are separate parts.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, lathe, pipe, tripodBase } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const tilt = (m, axis, v) => { m.rotation[axis] = v; return m; };
const bell = (T, M, mat, { r0, r1, len, flare = 2.2 }) => new T.Mesh(lathe(T, Array.from({ length: 16 }, (_, i) => { const t = i / 15; return [r0 + (r1 - r0) * Math.pow(t, flare), t * len]; }), 32), mat);

// Trumpet / cornet / flugelhorn resting bell-down on a low instrument peg.
export function trumpetModel(T, s, f = 1, { wide = false, short = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'trumpet';
  const L = short ? 0.8 : 1.0; const br = wide ? 0.3 : 0.24;
  const g = new T.Group(); g.name = 'BODY_trumpet'; g.position.set(0, 1.08, 0);
  g.add(mesh(T, pipe(T, [V(-L, 0.02, 0), V(-0.45, 0.02, 0), V(0.3, 0.02, 0)], 0.022), M.brassLacquer, 0, 0, 0, 'BODY_leadpipe'));
  g.add(mesh(T, pipe(T, [V(0.3, 0.02, 0), V(0.5, 0.14, 0), V(0.3, 0.26, 0), V(-0.5, 0.26, 0), V(-0.7, 0.14, 0), V(-0.5, 0.02, 0)], 0.022, { seg: 80 }), M.brassLacquer, 0, 0, 0, 'BODY_main_loop'));
  const b = bell(T, M, M.brassLacquer, { r0: 0.03, r1: br, len: 0.62 }); b.rotation.z = -Math.PI / 2; b.position.set(0.3, 0.14, 0); b.name = 'BODY_bell'; g.add(b);
  g.add(mesh(T, pipe(T, [V(0.3, 0.14, 0), V(0.05, 0.02, 0.0)], 0.02), M.brassLacquer));
  for (const x of [-0.12, 0.04, 0.2]) {
    g.add(mesh(T, geo(T, 'valve', () => new T.CylinderGeometry(0.04, 0.04, 0.36, 14)), M.brassLacquer, x, 0.14, 0, 'CTRL_valve'));
    g.add(mesh(T, geo(T, 'vbtn', () => new T.CylinderGeometry(0.03, 0.03, 0.05, 12)), M.keyPearl, x, 0.36, 0, 'CTRL_valve_button'));
    g.add(mesh(T, geo(T, 'vcap', () => new T.CylinderGeometry(0.045, 0.045, 0.03, 12)), M.silverPlate, x, 0.0, 0));
  }
  g.add(tilt(mesh(T, geo(T, 'mouthpiece', () => new T.CylinderGeometry(0.035, 0.015, 0.16, 12)), M.silverPlate, -L - 0.06, 0.02, 0, 'BODY_mouthpiece'), 'z', Math.PI / 2));
  g.rotation.z = -Math.PI / 2; root.add(g);
  root.add(tripodBase(T, M, 0.14, 0, 0.35, 0.12), tube(T, M.chrome, V(0.14, 0.12, 0), V(0.14, 0.5, 0), 0.025), mesh(T, geo(T, 'trumpet_peg', () => new T.CylinderGeometry(0.045, 0.13, 0.35, 16)), M.rubber, 0.14, 0.32, 0, 'RIG_peg'));
  root.add(anchor(T, 'MIC_clip_bell', 0.14, 0.22, 0.25, { type: 'mic' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function tromboneModel(T, s, f = 1, { big = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'trombone';
  const g = new T.Group(); g.name = 'BODY_trombone'; g.position.set(0, 2.9, 0);
  const r = big ? 0.026 : 0.02;
  for (const z of [-0.07, 0.07]) g.add(mesh(T, pipe(T, [V(-1.05, 0, z), V(1.0, 0, z)], r), M.silverPlate, 0, 0, 0, 'BODY_slide_tube'));
  for (const x of [-1.05, 0.0]) g.add(mesh(T, new T.BoxGeometry(0.04, 0.04, 0.2), M.brassLacquer, x, 0, 0, 'BODY_slide_brace'));
  g.add(mesh(T, pipe(T, [V(1.0, 0, -0.07), V(1.18, 0, -0.1), V(1.18, 0.0, 0.1), V(1.0, 0, 0.07)], r), M.brassLacquer, 0, 0, 0, 'BODY_slide_bow'));
  g.add(mesh(T, pipe(T, [V(-1.05, 0, 0.07), V(-1.2, 0.0, 0.2), V(-0.9, 0.0, 0.55), V(-0.5, 0.0, 0.6)], r * 1.2, { seg: 40 }), M.brassLacquer, 0, 0, 0, 'BODY_bell_bow'));
  const b = bell(T, M, M.brassLacquer, { r0: 0.04, r1: big ? 0.55 : 0.42, len: 0.9, flare: 2.8 }); b.rotation.z = -Math.PI / 2; b.position.set(-0.5, 0.0, 0.6); b.rotation.y = 0; b.name = 'BODY_bell'; g.add(b);
  g.add(tilt(mesh(T, geo(T, 'tmouth', () => new T.CylinderGeometry(0.035, 0.015, 0.16, 12)), M.silverPlate, -1.12, 0, 0.0, 'BODY_mouthpiece'), 'z', Math.PI / 2));
  root.add(g);
  for (const x of [-0.5, 0.45]) root.add(tripodBase(T, M, x, 0.2, 0.55, 0.8), tube(T, M.chrome, V(x, 0.8, 0.2), V(x, 2.8, 0.2), 0.018));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

// tuba / euphonium / sousaphone-ish: upright, bell up, big coiled tubing and valves
export function tubaModel(T, s, f = 1, { small = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'tuba';
  const k = small ? 0.7 : 1;
  const g = new T.Group(); g.name = 'BODY_tuba'; g.position.y = 0.12;
  for (const [R, y, th] of [[0.75 * k, 0.9 * k + 0.2, 0.1 * k], [0.55 * k, 0.95 * k + 0.2, 0.085 * k]]) g.add(tilt(mesh(T, geo(T, `coil${R}${th}`, () => new T.TorusGeometry(R, th, 14, 40)), M.brassLacquer, 0, y, 0, 'BODY_coil'), 'y', Math.PI / 2));
  g.add(mesh(T, pipe(T, [V(0, 0.2, 0.0), V(0.05, 0.6 * k, 0.1), V(0.0, 1.9 * k, -0.2), V(0.0, 2.3 * k, -0.3)], 0.08 * k, { seg: 40 }), M.brassLacquer, 0, 0, 0, 'BODY_main_tube'));
  const b = bell(T, M, M.brassLacquer, { r0: 0.08 * k, r1: 0.78 * k, len: 1.1 * k, flare: 3.0 }); b.position.set(0, 2.3 * k, -0.3); b.name = 'BODY_bell'; g.add(b);
  for (let i = 0; i < 4; i += 1) { const z = -0.2 + i * 0.16; g.add(mesh(T, geo(T, 'tvalve', () => new T.CylinderGeometry(0.05, 0.05, 0.45, 14)), M.brassLacquer, 0.55 * k, 1.35 * k, z * k, 'CTRL_valve')); g.add(mesh(T, geo(T, 'tbtn', () => new T.CylinderGeometry(0.04, 0.04, 0.06, 12)), M.keyPearl, 0.55 * k, 1.62 * k, z * k, 'CTRL_valve_button')); }
  g.add(mesh(T, pipe(T, [V(0.55 * k, 1.3 * k, -0.2), V(0.5, 1.7 * k, -0.35), V(0.1, 1.95 * k, -0.3)], 0.03, { seg: 20 }), M.brassLacquer, 0, 0, 0, 'BODY_leadpipe'));
  g.add(mesh(T, geo(T, 'tmp', () => new T.CylinderGeometry(0.05, 0.02, 0.22, 12)), M.silverPlate, 0.5, 1.8 * k, -0.5, 'BODY_mouthpiece'));
  root.add(g, mesh(T, geo(T, 'tpad', () => new T.CylinderGeometry(0.35, 0.4, 0.1, 20)), M.rubber, 0, 0.05, 0, 'RIG_pad'));
  root.add(anchor(T, 'MIC_clip_bell', 0, 2.6 * k + 0.9, -0.3, { type: 'mic' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function frenchHornModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'french-horn';
  const g = new T.Group(); g.name = 'BODY_horn'; g.position.set(0, 2.2, 0);
  for (const [R, th] of [[0.55, 0.035], [0.46, 0.035], [0.37, 0.035]]) g.add(mesh(T, geo(T, `hc${R}`, () => new T.TorusGeometry(R, th, 12, 40)), M.brassLacquer, 0, 0, 0, 'BODY_coil'));
  const b = bell(T, M, M.brassLacquer, { r0: 0.05, r1: 0.58, len: 0.95, flare: 3.2 }); b.rotation.x = Math.PI / 2; b.position.set(0, 0, -0.1); b.name = 'BODY_bell'; g.add(b);
  g.add(mesh(T, pipe(T, [V(0.55, 0, 0), V(0.8, 0.05, 0.4), V(0.2, 0.1, 0.7)], 0.03), M.brassLacquer, 0, 0, 0, 'BODY_leadpipe'));
  for (let i = 0; i < 4; i += 1) g.add(tilt(mesh(T, geo(T, 'hv', () => new T.CylinderGeometry(0.035, 0.035, 0.3, 12)), M.brassLacquer, 0.1 + i * 0.1, 0.0, 0.0, 'CTRL_valve'), 'x', Math.PI / 2));
  g.rotation.y = 0.5; root.add(g);
  root.add(tripodBase(T, M, 0, 0, 0.8, 0.8), tube(T, M.chrome, V(0, 0.8, 0), V(0, 1.7, 0), 0.02), mesh(T, geo(T, 'hring', () => new T.TorusGeometry(0.25, 0.02, 8, 20)), M.rubber, 0, 1.75, 0, 'RIG_ring'));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function saxModel(T, s, f = 1, size = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'saxophone';
  const g = new T.Group(); g.name = 'BODY_sax'; g.position.y = 0.35 + 0.2 * size; g.scale.setScalar(size);
  g.add(mesh(T, lathe(T, [[0.055, 0], [0.065, 0.5], [0.08, 1.2], [0.1, 2.0]].map(([r, y]) => [r, y]), 24), M.brassLacquer, 0, 0.0, 0, 'BODY_body'));
  g.add(mesh(T, pipe(T, [V(0, 0, 0), V(0, -0.2, 0.15), V(0, -0.15, 0.45), V(0, 0.15, 0.6)], 0.075, { seg: 40 }), M.brassLacquer, 0, 0, 0, 'BODY_bow'));
  const b = bell(T, M, M.brassLacquer, { r0: 0.08, r1: 0.3, len: 0.5, flare: 2.4 }); b.position.set(0, 0.15, 0.6); b.rotation.x = 0.35; b.name = 'BODY_bell'; g.add(b);
  g.add(mesh(T, pipe(T, [V(0, 2.0, 0), V(0, 2.2, -0.05), V(0, 2.32, -0.25), V(0, 2.3, -0.5)], 0.03, { seg: 24 }), M.brassLacquer, 0, 0, 0, 'BODY_neck'));
  g.add(tilt(mesh(T, geo(T, 'sxmp', () => new T.CylinderGeometry(0.035, 0.022, 0.28, 12)), M.guitarBlack, 0, 2.29, -0.62, 'BODY_mouthpiece'), 'x', Math.PI / 2 - 0.15));
  const keys = new T.InstancedMesh(geo(T, 'sxkey', () => new T.CylinderGeometry(0.035, 0.035, 0.03, 10)), M.keyPearl, 14); keys.name = 'CTRL_keys';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < 14; i += 1) keys.setMatrixAt(i, m.compose(new T.Vector3(i % 2 ? 0.035 : -0.035, 0.45 + i * 0.11, 0.11 + i * 0.004), q, new T.Vector3(1, 1, 1)));
  g.add(keys);
  g.rotation.x = -0.05; root.add(g);
  root.add(tripodBase(T, M, 0, 0.2, 0.55, 0.25), tube(T, M.chrome, V(0, 0.25, 0.2), V(0, g.position.y, 0.2), 0.02));
  root.add(mesh(T, geo(T, 'peg', () => new T.CylinderGeometry(0.03, 0.03, 0.3, 10)), M.rubber, 0, g.position.y, 0.2, 'RIG_peg'));
  root.add(anchor(T, 'MIC_clip_bell', 0, g.position.y + 0.3 * size, 0.65 * size, { type: 'mic' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

const WOODS = {
  flute: { len: 2.0, r: 0.045, mat: 'silverPlate', keys: 14, bell: 0.05 },
  piccolo: { len: 1.15, r: 0.035, mat: 'guitarBlack', keys: 8, bell: 0.04 },
  clarinet: { len: 2.1, r: 0.05, mat: 'guitarBlack', keys: 12, bell: 0.12, reed: true },
  bass: { len: 3.4, r: 0.08, mat: 'guitarBlack', keys: 16, bell: 0.2, reed: true },
  oboe: { len: 2.0, r: 0.04, mat: 'woodDark', keys: 14, bell: 0.1, reed: true },
  bassoon: { len: 3.9, r: 0.06, mat: 'woodMaple', keys: 18, bell: 0.14, double: true },
};
export function woodwindModel(T, s, f = 1, kind = 'clarinet') {
  const M = MATS(T); const spec = WOODS[kind] || WOODS.clarinet; const root = new T.Group(); root.name = s.iconId || kind;
  const y0 = spec.double ? .38 : .32; const g = new T.Group(); g.name = 'BODY_wind'; g.position.y = y0;
  const body = new T.Mesh(lathe(T, [[spec.r * 0.9, 0], [spec.r * 0.9, spec.len * 0.05], [spec.r, spec.len * 0.4], [spec.r * 0.9, spec.len * 0.85], [spec.r * 0.8, spec.len]], 20), M[spec.mat]); body.name = 'BODY_body';
  if (spec.double) {
    body.scale.y = 0.55; body.position.x = -0.07;
    const second = body.clone(); second.position.x = 0.07; second.name = 'BODY_body_2'; g.add(second);
    g.add(mesh(T, pipe(T, [V(-0.07, spec.len * 0.55, 0), V(0, spec.len * 0.6, 0), V(0.07, spec.len * 0.55, 0)], spec.r * 0.85), M[spec.mat], 0, 0, 0, 'BODY_u_bend'));
  }
  g.add(body);
  g.add(mesh(T, new T.CylinderGeometry(spec.r * 1.1, spec.r * (1 + spec.bell * 14), spec.len * 0.07, 20), M[spec.mat], spec.double ? -0.07 : 0, 0.0, 0, 'BODY_bell_flare'));
  const nKeys = spec.keys;
  const keys = new T.InstancedMesh(geo(T, 'wkey', () => new T.CylinderGeometry(0.022, 0.022, 0.025, 8)), M.silverPlate, nKeys); keys.name = 'CTRL_keys';
  const rods = new T.InstancedMesh(geo(T, 'wrod', () => new T.BoxGeometry(0.012, 0.16, 0.012)), M.silverPlate, nKeys); rods.name = 'HW_key_rods';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < nKeys; i += 1) {
    const y = spec.len * 0.10 + (i / nKeys) * spec.len * (spec.double ? 0.42 : 0.73); const x = (i % 2 ? 0.02 : -0.02) + (spec.double ? -0.07 : 0);
    keys.setMatrixAt(i, m.compose(new T.Vector3(x, y, spec.r + 0.01), q, new T.Vector3(1, 1, 1)));
    rods.setMatrixAt(i, m.compose(new T.Vector3(x, y - 0.06, spec.r + 0.008), new T.Quaternion(), new T.Vector3(1, 1, 1)));
  }
  g.add(keys, rods);
  if (spec.reed) g.add(mesh(T, geo(T, 'reed', () => new T.CylinderGeometry(0.02, 0.03, 0.22, 8)), M.woodPlain, spec.double ? 0.07 : 0, spec.len * (spec.double ? .56 : 1) + 0.1, 0, 'BODY_reed'));
  root.add(g);
  root.add(tripodBase(T, M, 0, 0, 0.55, 0.15), tube(T, M.chrome, V(0, 0.15, 0), V(0, y0 - 0.02, 0), 0.015), mesh(T, geo(T, 'wpeg', () => new T.CylinderGeometry(0.014, 0.014, 0.4, 8)), M.rubber, 0, y0 + 0.15, 0, 'RIG_peg'));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
