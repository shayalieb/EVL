// Detailed 5-piece drum kit. Built in feet, origin on the floor at the middle of the kit, drummer at the back (-z)
// facing the audience (+z), kick head toward the audience. Node names follow docs/3d-asset-architecture.md.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const tilted = (m, x, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };

// A shell drum (tom, snare, floor tom): shell, two heads, hoops, tension rods and lugs. Axis is Y; returns a group centred on its middle.
export function shellDrum(T, M, { r, depth, lugs = 8, shell, name, snare = false }) {
  const g = new T.Group(); g.name = name;
  g.add(mesh(T, geo(T, `shell${r}${depth}`, () => new T.CylinderGeometry(r, r, depth, 40, 1, true)), shell, 0, 0, 0, `BODY_${name}_shell`));
  for (const side of [1, -1]) {
    g.add(tilted(mesh(T, geo(T, `head${r}`, () => new T.CircleGeometry(r * 0.99, 40)), side > 0 ? M.drumHeadCoated : M.drumHead, 0, side * depth / 2, 0, `HEAD_${name}_${side > 0 ? 'batter' : 'resonant'}`), -Math.PI / 2 * side));
    g.add(tilted(mesh(T, geo(T, `hoop${r}`, () => new T.TorusGeometry(r + 0.012, 0.016, 8, 48)), M.chrome, 0, side * (depth / 2 + 0.005), 0, `HW_${name}_hoop`), Math.PI / 2));
  }
  const lug = geo(T, 'lug', () => new T.BoxGeometry(0.04, 0.2, 0.035));
  const rod = geo(T, 'rod', () => new T.CylinderGeometry(0.008, 0.008, 1, 6));
  const lugMesh = new T.InstancedMesh(lug, M.chrome, lugs); lugMesh.name = `HW_${name}_lugs`;
  const rods = new T.InstancedMesh(rod, M.chrome, lugs * 2); rods.name = `HW_${name}_rods`;
  const mtx = new T.Matrix4(); const q = new T.Quaternion(); const s = new T.Vector3(1, 1, 1); const p = new T.Vector3();
  for (let i = 0; i < lugs; i += 1) {
    const a = ((i + 0.5) / lugs) * Math.PI * 2;
    q.setFromAxisAngle(new T.Vector3(0, 1, 0), -a);
    p.set(Math.cos(a) * (r + 0.03), 0, Math.sin(a) * (r + 0.03));
    lugMesh.setMatrixAt(i, mtx.compose(p, q, s));
    for (const [k, y] of [[0, 1], [1, -1]]) {
      const sc = new T.Vector3(1, depth * 0.4, 1);
      rods.setMatrixAt(i * 2 + k, mtx.compose(new T.Vector3(p.x, y * depth * 0.28, p.z), q, sc));
    }
  }
  g.add(lugMesh, rods);
  if (snare) {
    g.add(mesh(T, geo(T, 'wires', () => new T.CylinderGeometry(r * 0.8, r * 0.8, 0.012, 24)), M.steelBrushed, 0, -depth / 2 - 0.02, 0, 'HW_snare_wires'));
    g.add(mesh(T, geo(T, 'strainer', () => new T.BoxGeometry(0.14, 0.08, 0.1)), M.chrome, r + 0.07, -depth / 2 + 0.05, 0, 'HW_snare_strainer'));
  }
  return g;
}

// A cymbal from a lathed profile: bell, dome, flared bow. `r` is the radius in feet (a 16" crash is 0.67).
export function cymbal(T, M, r, name) {
  const g = new T.Group(); g.name = name;
  const profile = [[0.012, 0.075], [0.07 * r, 0.072], [0.17 * r, 0.05], [0.2 * r, 0.018], [0.3 * r, 0.012], [0.6 * r, -0.008], [0.9 * r, -0.03], [r, -0.04]].map(([x, y]) => new T.Vector2(x, y));
  g.add(mesh(T, geo(T, `cym${r}`, () => new T.LatheGeometry(profile, 40)), M.cymbal, 0, 0, 0, `CYM_${name}`));
  g.add(mesh(T, geo(T, `bell${r}`, () => new T.SphereGeometry(0.17 * r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), M.cymbalBell, 0, 0.018, 0, `CYM_${name}_bell`));
  return g;
}

export function tripod(T, M, x, z, spread = 0.9, top = 0.7, name = 'RIG_tripod') {
  const g = new T.Group(); g.name = name;
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const leg = tube(T, M.blackHardware, V(x, top, z), V(x + Math.cos(a) * spread, 0.04, z + Math.sin(a) * spread), 0.022);
    g.add(leg, mesh(T, geo(T, 'foot', () => new T.SphereGeometry(0.035, 8, 6)), M.rubber, x + Math.cos(a) * spread, 0.035, z + Math.sin(a) * spread));
  }
  return g;
}

export function cymbalOnBoom(T, M, { x, z, h, r, tilt = 0.1, boom = 0, name }) {
  const g = new T.Group(); g.name = `HW_${name}`;
  g.add(tripod(T, M, x, z, 0.85, 0.75));
  const topY = h;
  g.add(tube(T, M.chrome, V(x, 0.7, z), V(x, topY, z), 0.02));
  g.add(mesh(T, geo(T, 'wing', () => new T.CylinderGeometry(0.04, 0.04, 0.05, 10)), M.blackHardware, x, 0.95, z));
  let cx = x; let cz = z; let cy = topY;
  if (boom) { cx = x + boom.x; cz = z + boom.z; cy = topY + 0.1; g.add(tube(T, M.chrome, V(x, topY - 0.05, z), V(cx, cy, cz), 0.017)); g.add(mesh(T, geo(T, 'cnt', () => new T.CylinderGeometry(0.06, 0.06, 0.1, 12)), M.blackHardware, x - boom.x * 0.25, topY - 0.05, z - boom.z * 0.25)); }
  const c = cymbal(T, M, r, name); c.position.set(cx, cy, cz); c.rotation.x = tilt; g.add(c);
  g.add(tube(T, M.chrome, V(cx, cy - 0.02, cz), V(cx, cy + 0.12, cz), 0.01));
  return g;
}

export function hiHat(T, M, { x, z }) {
  const g = new T.Group(); g.name = 'HW_hihat';
  g.add(tripod(T, M, x, z, 0.8, 0.7));
  g.add(tube(T, M.chrome, V(x, 0.7, z), V(x, 3.0, z), 0.02));
  const bottom = cymbal(T, M, 0.58, 'hihat_bottom'); bottom.position.set(x, 3.0, z); bottom.rotation.x = Math.PI; bottom.position.y = 3.02;
  const top = cymbal(T, M, 0.58, 'hihat_top'); top.position.set(x, 3.1, z);
  g.add(bottom, top, tube(T, M.chrome, V(x, 3.0, z), V(x, 3.22, z), 0.008));
  // pedal: footplate on a short post
  g.add(mesh(T, geo(T, 'plate', () => new T.BoxGeometry(0.28, 0.03, 0.7)), M.footplate, x + 0.15, 0.06, z + 0.75, 'HW_hihat_pedal'));
  g.add(tube(T, M.chrome, V(x + 0.15, 0.1, z + 0.55), V(x, 0.8, z), 0.012));
  return g;
}

export function kickPedal(T, M, x, z) {
  const g = new T.Group(); g.name = 'HW_kick_pedal';
  g.add(mesh(T, geo(T, 'kplate', () => new T.BoxGeometry(0.32, 0.03, 0.78)), M.footplate, x, 0.05, z));
  g.add(tube(T, M.chrome, V(x, 0.1, z - 0.35), V(x, 0.95, z - 0.62), 0.016));
  g.add(tube(T, M.chrome, V(x, 0.78, z - 0.55), V(x, 0.62, z - 0.9), 0.012));
  g.add(mesh(T, geo(T, 'beater', () => new T.SphereGeometry(0.045, 10, 8)), M.rubber, x, 0.58, z - 0.93));
  return g;
}

export function throne(T, M, x, z) {
  const g = new T.Group(); g.name = 'RIG_throne';
  g.add(tripod(T, M, x, z, 0.8, 0.8));
  g.add(tube(T, M.chrome, V(x, 0.8, z), V(x, 1.7, z), 0.03));
  const seat = mesh(T, geo(T, 'seat', () => new T.CylinderGeometry(0.55, 0.52, 0.2, 28)), M.seatVinyl, x, 1.8, z, 'BODY_throne_seat');
  g.add(seat, tilted(mesh(T, geo(T, 'seatrim', () => new T.TorusGeometry(0.54, 0.02, 8, 28)), M.rubber, x, 1.72, z), Math.PI / 2));
  return g;
}

export function drumKit(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'drum-kit';
  const shell = s.iconId === 'drum-kit-blue' || s.iconId === 'drum-kit-double-bass' ? M.guitarBlue : s.wrap === 'black' ? M.wrapBlack : M.wrapSparkle;
  const body = new T.Group(); body.name = 'LOD0'; root.add(body);

  // kick on its side, head toward the audience, spurs and front-head port
  const kick = shellDrum(T, M, { r: 0.92, depth: 1.5, lugs: 16, shell, name: 'kick' });
  kick.rotation.x = Math.PI / 2; kick.position.set(0, 0.95, 0.45);
  const port = mesh(T, geo(T, 'port', () => new T.RingGeometry(0.1, 0.16, 20)), M.chrome, 0, 0.8, 1.21, 'HW_kick_port');
  body.add(kick, port);
  if (s.iconId === 'drum-kit-double-bass') {
    kick.position.x = -0.95; port.position.x = -0.95;
    const secondKick = shellDrum(T, M, { r: 0.92, depth: 1.5, lugs: 16, shell, name: 'kick_2' });
    secondKick.rotation.x = Math.PI / 2; secondKick.position.set(0.95, 0.95, 0.45);
    body.add(secondKick);
  }
  for (const side of [-1, 1]) body.add(tube(T, M.chrome, V(side * 0.55, 0.45, 1.0), V(side * 0.95, 0.04, 1.35), 0.02, 8, 'HW_kick_spur'));

  // rack toms on arms rising from the kick
  const arm = new T.Group(); arm.name = 'RIG_rack';
  const tomA = shellDrum(T, M, { r: 0.5, depth: 0.55, lugs: 6, shell, name: 'tom_1' });
  tomA.position.set(-0.55, 2.35, 0.3); tomA.rotation.x = -0.3;
  const tomB = shellDrum(T, M, { r: 0.57, depth: 0.6, lugs: 8, shell, name: 'tom_2' });
  tomB.position.set(0.6, 2.35, 0.3); tomB.rotation.x = -0.3;
  arm.add(tube(T, M.chrome, V(0, 1.85, 0.3), V(0, 2.2, 0.3), 0.03), tube(T, M.chrome, V(0, 2.1, 0.3), V(-0.55, 2.05, 0.28), 0.02), tube(T, M.chrome, V(0, 2.1, 0.3), V(0.6, 2.05, 0.28), 0.02));
  body.add(arm, tomA, tomB);
  if (s.iconId === 'drum-kit-7pc') {
    const tom = shellDrum(T, M, { r: 0.43, depth: 0.5, lugs: 6, shell, name: 'tom_3' });
    tom.position.set(-1.5, 2.25, 0.55); tom.rotation.x = -0.3; body.add(tom);
    const floorTwo = shellDrum(T, M, { r: 0.65, depth: 0.85, lugs: 8, shell, name: 'floor_tom_2' });
    floorTwo.position.set(1.85, 1.45, -1.8); body.add(floorTwo);
    for (const x of [1.4, 2.3]) body.add(tube(T, M.chrome, V(x, 1.25, -1.8), V(x, 0.05, -1.8), 0.02));
  }

  // floor tom on three legs
  const floor = shellDrum(T, M, { r: 0.75, depth: 0.9, lugs: 10, shell, name: 'floor_tom' });
  floor.position.set(1.9, 1.5, -0.5);
  body.add(floor);
  for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2 + 0.5; body.add(tube(T, M.chrome, V(1.9 + Math.cos(a) * 0.7, 1.4, -0.5 + Math.sin(a) * 0.7), V(1.9 + Math.cos(a) * 0.72, 0.05, -0.5 + Math.sin(a) * 0.72), 0.02, 8, 'HW_floor_leg')); }

  // snare in its basket stand
  const snare = shellDrum(T, M, { r: 0.58, depth: 0.45, lugs: 10, shell: M.chrome, name: 'snare', snare: true });
  snare.position.set(-1.1, 2.1, -0.85);
  body.add(snare, tripod(T, M, -1.1, -0.85, 0.75, 1.3, 'RIG_snare_stand'), tube(T, M.chrome, V(-1.1, 1.3, -0.85), V(-1.1, 1.85, -0.85), 0.025));

  // hardware: hi-hat, crash, ride, throne, kick pedal
  body.add(hiHat(T, M, { x: -2.1, z: -0.2 }));
  body.add(cymbalOnBoom(T, M, { x: -1.2, z: 0.2, h: 4.2, r: 0.67, boom: { x: 0.2, z: 0.5 }, name: 'crash_L' }));
  body.add(cymbalOnBoom(T, M, { x: 1.4, z: 0.3, h: 3.9, r: 0.85, boom: { x: 0.1, z: 0.5 }, tilt: 0.14, name: 'ride' }));
  body.add(throne(T, M, 0, -2.0));
  body.add(kickPedal(T, M, 0.1, 1.55));

  // mic and cable end points
  for (const [name, x, y, z] of [['kick', 0, 0.9, 1.6], ['snare', -1.1, 2.4, -0.4], ['tom_1', -0.55, 2.8, 0.7], ['tom_2', 0.6, 2.8, 0.7], ['floor_tom', 1.9, 2.1, 0.1], ['hihat', -2.1, 3.5, 0.3], ['OH_L', -1.6, 5.2, 0.4], ['OH_R', 1.6, 5.0, 0.2]]) root.add(anchor(T, `MIC_clip_${name}`, x, y, z, { type: 'mic', source: name }));

  // fit to the item's footprint (the layout above is about 6 × 5.5 ft)
  const fit = Math.min(1.5, Math.max(0.65, Math.min((s.w || 6) / 6, (s.d || 6) / 5.5)));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h }, fit });
}
