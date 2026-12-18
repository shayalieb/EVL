// Single drums and hand percussion: snare on stand, toms, kick, hi-hat, cymbal stand, throne, congas, bongos, timpani,
// cajon, djembe, tambourine, mallet instruments. Feet, floor origin, front +z.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, lathe, tripodBase } from './assetKit.js';
import { shellDrum, hiHat, throne, cymbalOnBoom, kickPedal } from './drumKit.js';

const V = (x, y, z) => [x, y, z];
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));
const fin = (T, root, f, s) => finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });

export function singleDrum(T, s, f = 1, kind = 'snare') {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || kind;
  if (kind === 'snare') {
    const d = shellDrum(T, M, { r: 0.58, depth: 0.45, lugs: 10, shell: M.chrome, name: 'snare', snare: true }); d.position.y = 2.3;
    root.add(d, tripodBase(T, M, 0, 0, 0.75, 1.4), tube(T, M.chrome, V(0, 1.4, 0), V(0, 2.05, 0), 0.025));
    root.add(anchor(T, 'MIC_clip_snare', 0.5, 2.7, 0.5, { type: 'mic' }));
  } else if (kind === 'tom') {
    const d = shellDrum(T, M, { r: 0.55, depth: 0.55, lugs: 8, shell: M.wrapSparkle, name: 'tom' }); d.position.y = 2.6; d.rotation.x = -0.25;
    if (s.iconId === 'tom-pair') {
      d.position.x=-.58; const second=d.clone();second.position.x=.58;root.add(second);
      root.add(tube(T,M.chrome,V(-.58,2.32,0),V(.58,2.32,0),.035,12,'RIG_tom_crossbar'));
    }
    root.add(d, tripodBase(T, M, 0, 0, 0.75, 1.5), tube(T, M.chrome, V(0, 1.5, 0), V(0, 2.35, 0), 0.025));
  } else if (kind === 'floor') {
    const d = shellDrum(T, M, { r: 0.75, depth: 0.9, lugs: 10, shell: M.wrapSparkle, name: 'floor_tom' }); d.position.y = 1.5; root.add(d);
    for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2 + 0.5; root.add(tube(T, M.chrome, V(Math.cos(a) * 0.7, 1.4, Math.sin(a) * 0.7), V(Math.cos(a) * 0.72, 0.05, Math.sin(a) * 0.72), 0.02)); }
  } else if (kind === 'kick') {
    const d = shellDrum(T, M, { r: 0.92, depth: 1.5, lugs: 16, shell: M.wrapSparkle, name: 'kick' }); d.rotation.x = Math.PI / 2; d.position.set(0, 0.95, 0); root.add(d);
    for (const sx of [-1, 1]) root.add(tube(T, M.chrome, V(sx * 0.55, 0.45, 0.55), V(sx * 0.95, 0.04, 0.9), 0.02));
    root.add(kickPedal(T, M, 0, 1.1));
    root.add(anchor(T, 'MIC_clip_kick', 0, 0.9, 1.0, { type: 'mic' }));
  }
  return fin(T, root, f, s);
}
export function hiHatModel(T, s, f = 1) { const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'hi-hat'; root.add(hiHat(T, M, { x: 0, z: 0 })); return fin(T, root, f, s); }
export function cymbalStandModel(T, s, f = 1, { r = 0.8 } = {}) { const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'cymbal-stand'; root.add(cymbalOnBoom(T, M, { x: 0, z: 0, h: 4.2, r, boom: { x: 0.2, z: 0.5 }, name: 'cymbal' })); return fin(T, root, f, s); }
export function throneModel(T, s, f = 1) { const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'drum-throne'; root.add(throne(T, M, 0, 0)); return fin(T, root, f, s); }

// conga / bongo: tapered shell on a stand or legs
export function congaModel(T, s, f = 1, { pair = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'congas';
  const drum = (x, r, h, name, color) => {
    const g = new T.Group(); g.name = name; g.position.set(x, 0.3, 0);
    g.add(mesh(T, lathe(T, [[r * 0.55, 0], [r * 0.75, h * 0.35], [r * 0.95, h * 0.75], [r, h]], 28), color, 0, 0, 0, 'BODY_shell'));
    g.add(tilt(mesh(T, geo(T, `chead${r}`, () => new T.CircleGeometry(r * 0.97, 28)), M.drumHead, 0, h + 0.005, 0, 'HEAD_skin'), 'x', -Math.PI / 2));
    g.add(tilt(mesh(T, geo(T, `crim${r}`, () => new T.TorusGeometry(r, 0.025, 8, 32)), M.chrome, 0, h + 0.01, 0, 'HW_rim'), 'x', Math.PI / 2));
    for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; g.add(mesh(T, box(T, 0.035, 0.1, 0.035), M.chrome, Math.cos(a) * (r + 0.02), h - 0.06, Math.sin(a) * (r + 0.02), 'HW_lug')); }
    return g;
  };
  const fixRot = (grp) => grp;
  if (pair) {
    root.add(fixRot(drum(-0.55, 0.46, 2.35, 'conga_high', M.wrapSparkle)), fixRot(drum(0.55, 0.51, 2.35, 'conga_low', M.wrapSparkle)));
    for (const x of [-0.9, 0, 0.9]) for (const z of [-0.4, 0.4]) root.add(tube(T, M.blackHardware, V(x, 1.2, z * 0.6), V(x * 1.1, 0.05, z), 0.02));
    root.add(tube(T, M.blackHardware, V(-0.9, 1.2, 0), V(0.9, 1.2, 0), 0.025));
  } else {
    const goblet = mesh(T,lathe(T,[[.28,0],[.23,.4],[.22,.65],[.36,1.0],[.43,1.25]],40),M.silverPlate,0,0,0,'BODY_goblet');
    root.add(goblet,tilt(mesh(T,new T.CircleGeometry(.43,40),M.drumHead,0,1.25,0,'HEAD_skin'),'x',-Math.PI/2));
  }
  return fin(T, root, f, s);
}
export function bongoModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'bongos';
  const timbales=s.iconId==='timbales';
  for (const [x,r,n] of timbales ? [[-.55,.53,'small'],[.55,.58,'large']] : [[-.3,.28,'small'],[.3,.34,'large']]) {
    const g = new T.Group(); g.name = `bongo_${n}`; g.position.set(x, timbales?3.1:2.8, 0);
    g.add(mesh(T, lathe(T, [[r * 0.8, 0], [r * 0.9, 0.3], [r, 0.7]], 24), timbales?M.chrome:M.woodMaple, 0, -0.7, 0, 'BODY_shell'));
    g.add(tilt(mesh(T, geo(T, `bh${r}`, () => new T.CircleGeometry(r * 0.96, 24)), M.drumHead, 0, 0.005, 0, 'HEAD_skin'), -Math.PI / 2));
    g.add(tilt(mesh(T, geo(T, `br${r}`, () => new T.TorusGeometry(r, 0.02, 8, 28)), M.chrome, 0, 0.01, 0, 'HW_rim'), Math.PI / 2));
    root.add(g);
  }
  root.add(mesh(T, box(T, 0.1, 0.1, 0.1), M.woodDark, 0, timbales?2.65:2.35, 0, 'BODY_bridge'));
  root.add(tripodBase(T, M, 0, 0, 0.8, 1.2), tube(T, M.chrome, V(0, 1.2, 0), V(0, timbales?2.65:2.35, 0), 0.025));
  return fin(T, root, f, s);
}
export function timpaniModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'timpani';
  for (const [x, r, n] of [[-0.8, 1.0, 'large'], [0.9, 0.85, 'small']]) {
    const g = new T.Group(); g.name = `timpano_${n}`; g.position.set(x, 0, 0);
    g.add(mesh(T, lathe(T, [[0.01, 0.9], [r * 0.5, 0.95], [r * 0.85, 1.4], [r, 2.0]], 32), M.copper, 0, 0, 0, 'BODY_bowl'));
    g.add(tilt(mesh(T, geo(T, `th${r}`, () => new T.CircleGeometry(r * 0.99, 32)), M.drumHead, 0, 2.005, 0, 'HEAD_skin'), -Math.PI / 2));
    g.add(tilt(mesh(T, geo(T, `tr${r}`, () => new T.TorusGeometry(r, 0.035, 8, 36)), M.chrome, 0, 2.01, 0, 'HW_rim'), Math.PI / 2));
    for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; g.add(tube(T, M.chrome, V(Math.cos(a) * r, 2.0, Math.sin(a) * r), V(Math.cos(a) * r * 0.55, 1.1, Math.sin(a) * r * 0.55), 0.012, 6, 'HW_tension_rod')); }
    for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2 + 0.5; g.add(tube(T, M.blackHardware, V(Math.cos(a) * r * 0.5, 1.0, Math.sin(a) * r * 0.5), V(Math.cos(a) * r * 0.8, 0.05, Math.sin(a) * r * 0.8), 0.04, 8, 'RIG_leg')); }
    g.add(mesh(T, box(T, 0.3, 0.05, 0.6), M.footplate, 0, 0.1, r * 0.7, 'CTRL_pedal'));
    root.add(g);
  }
  return fin(T, root, f, s);
}
export function cajonModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'cajon';
  root.add(mesh(T, box(T, 1.0, 1.55, 1.0), M.woodMaple, 0, 0.78, 0, 'BODY_box'));
  root.add(mesh(T, box(T, 0.95, 0.04, 0.95), M.woodDark, 0, 1.56, 0, 'BODY_tapa'));
  root.add(tilt(mesh(T, geo(T, 'port', () => new T.CircleGeometry(0.18, 20)), M.guitarBlack, 0, 0.75, -0.502, 'BODY_port'), 'y', Math.PI));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(mesh(T, geo(T, 'cfoot', () => new T.CylinderGeometry(0.05, 0.05, 0.04, 8)), M.rubber, sx * 0.4, 0.02, sz * 0.4));
  return fin(T, root, f, s);
}
export function djembeModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'djembe';
  root.add(mesh(T, lathe(T, [[0.18, 0], [0.12, 0.5], [0.28, 0.95], [0.55, 1.25], [0.62, 1.7]], 28), M.woodDark, 0, 0, 0, 'BODY_shell'));
  root.add(tilt(mesh(T, geo(T, 'djh', () => new T.CircleGeometry(0.6, 28)), M.drumHead, 0, 1.705, 0, 'HEAD_skin'), -Math.PI / 2));
  root.add(tilt(mesh(T, geo(T, 'djr', () => new T.TorusGeometry(0.62, 0.025, 8, 32)), M.steelBrushed, 0, 1.69, 0, 'HW_rim'), Math.PI / 2));
  return fin(T, root, f, s);
}
export function tambourineModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'tambourine';
  const g = new T.Group(); g.position.y = 2.6; g.rotation.x = -0.4;
  g.add(tilt(mesh(T, geo(T, 'tamr', () => new T.TorusGeometry(0.45, 0.04, 10, 32)), M.woodMaple, 0, 0, 0, 'BODY_frame'), 'x', 0));
  g.add(mesh(T, geo(T, 'tamh', () => new T.CircleGeometry(0.44, 28)), M.drumHead, 0, 0, 0, 'HEAD_skin'));
  const jingles = new T.InstancedMesh(geo(T, 'jing', () => new T.CylinderGeometry(0.06, 0.06, 0.008, 10)), M.silverPlate, 8); jingles.name = 'HW_jingles';
  const m = new T.Matrix4();
  for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2; jingles.setMatrixAt(i, m.compose(new T.Vector3(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0), new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2), new T.Vector3(1, 1, 1))); }
  g.add(jingles); root.add(g, tripodBase(T, M, 0, 0, 0.7, 1.3), tube(T, M.chrome, V(0, 1.3, 0), V(0, 2.3, 0), 0.02));
  return fin(T, root, f, s);
}
// vibraphone / marimba / xylophone / glockenspiel: bar frame with graduated bars and resonators
export function malletModel(T, s, f = 1, { bars = 30, w = 4.5, wood = true, tubes = true } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'marimba';
  const bm = new T.InstancedMesh(geo(T, 'mbar', () => new T.BoxGeometry(1, 0.04, 1)), wood ? M.woodMaple : M.silverPlate, bars); bm.name = 'CTRL_bars';
  const res = new T.InstancedMesh(geo(T, 'mres', () => new T.CylinderGeometry(1, 1, 1, 12)), M.silverPlate, tubes ? bars : 1); res.name = 'HW_resonators';
  const m = new T.Matrix4(); const q = new T.Quaternion();
  for (let i = 0; i < bars; i += 1) {
    const t = i / (bars - 1); const x = -w / 2 + 0.2 + t * (w - 0.4); const len = 0.9 - t * 0.45;
    bm.setMatrixAt(i, m.compose(new T.Vector3(x, 2.85, 0.1), q, new T.Vector3(w / bars * 0.82, 1, len)));
    if (tubes) res.setMatrixAt(i, m.compose(new T.Vector3(x, 2.15, 0.1), q, new T.Vector3(0.05, 1.3 - t * 0.7, 0.05)));
  }
  root.add(bm); if (tubes) root.add(res);
  root.add(mesh(T, box(T, w, 0.08, 0.08), M.blackHardware, 0, 2.8, 0.55, 'RIG_rail'), mesh(T, box(T, w, 0.08, 0.08), M.blackHardware, 0, 2.8, -0.35, 'RIG_rail'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { root.add(tube(T, M.blackHardware, V(sx * (w / 2 - 0.1), 2.8, sz * 0.5), V(sx * (w / 2 - 0.1), 0.1, sz * 0.55), 0.04, 8, 'RIG_leg')); root.add(mesh(T, geo(T, 'mcast', () => new T.SphereGeometry(0.07, 8, 6)), M.rubber, sx * (w / 2 - 0.1), 0.07, sz * 0.55)); }
  return fin(T, root, f, s);
}
const tilt = (m, axis, v) => { if (typeof axis === 'number') { m.rotation.x = axis; return m; } m.rotation[axis] = v; return m; };
