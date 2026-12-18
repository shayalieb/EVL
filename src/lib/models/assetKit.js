// Helpers shared by the detailed stage assets. Assets are built in FEET (x across, y up, z toward the audience) with
// the origin on the stage floor, then the root is scaled by `f` (scene units per foot).

const geoCache = new WeakMap();
// Geometry made once per three.js namespace and shared between meshes (and between assets).
export function geo(T, key, make) {
  let map = geoCache.get(T);
  if (!map) { map = new Map(); geoCache.set(T, map); }
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

export function mesh(T, geometry, material, x = 0, y = 0, z = 0, name) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (name) m.name = name;
  return m;
}

// A round tube (stand leg, rail, boom arm) between two points, as one cylinder.
export function tube(T, material, a, b, r = 0.03, seg = 10, name) {
  const from = new T.Vector3(...a); const to = new T.Vector3(...b);
  const length = from.distanceTo(to);
  const m = new T.Mesh(geo(T, `tube${seg}`, () => new T.CylinderGeometry(1, 1, 1, seg)), material);
  m.scale.set(r, length, r);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  if (name) m.name = name;
  return m;
}

// Empty marker for a cable end, mic clip or power inlet. The app reads these by name (ANCHOR_*) and draws cables between them.
export function anchor(T, name, x, y, z, data = {}) {
  const o = new T.Object3D();
  o.name = `ANCHOR_${name}`;
  o.position.set(x, y, z);
  o.userData.anchor = { type: name.split('_')[0].toLowerCase(), ...data };
  return o;
}

// A cable following a smooth curve through points (feet): XLR snakes, power, the cable loom behind a keyboard stack.
export function cable(T, material, points, radius = 0.012, name = 'CABLE') {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const m = new T.Mesh(new T.TubeGeometry(curve, Math.max(12, points.length * 8), radius, 6, false), material);
  m.name = name;
  return m;
}

// Scales the root to scene units, sits the lowest point on the floor and tags the footprint.
export function finishAsset(T, root, f, { footprint, fit } = {}) {
  root.scale.setScalar(f * (fit || 1));
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  root.position.y -= box.min.y;
  root.userData.footprint = footprint;
  root.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return root;
}

// A closed smooth outline from half-widths: profile = [[y, halfWidth], ...] from bottom to top, mirrored left and right.
// Returns a Shape in the x/y plane (y up the instrument), good for guitar and violin bodies.
export function bodyShape(T, profile, samples = 90) {
  const right = profile.map(([y, hw]) => new T.Vector3(hw, y, 0));
  const left = profile.slice().reverse().map(([y, hw]) => new T.Vector3(-hw, y, 0));
  const curve = new T.CatmullRomCurve3([...right, ...left], true, 'catmullrom', 0.5);
  return new T.Shape(curve.getPoints(samples).map((p) => new T.Vector2(p.x, p.y)));
}
// The same, from an arbitrary closed list of [x, y] points (piano cases, plans).
export function pointsShape(T, points, samples = 100) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y]) => new T.Vector3(x, y, 0)), true, 'catmullrom', 0.5);
  return new T.Shape(curve.getPoints(samples).map((p) => new T.Vector2(p.x, p.y)));
}
// A rounded, thick slab of a shape: extruded along z (centred), with a small bevel so edges catch the light.
export function slabGeometry(T, shape, depth, bevel = 0.02) {
  const g = new T.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}
// Surface of revolution from [radius, y] points (bells, drum shells, bowls, tapered bores).
export function lathe(T, points, seg = 28) {
  return new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), seg);
}
// A tube of constant radius following a smooth 3D path (brass tubing, saxophone bow, harp neck).
export function pipe(T, points, radius, { closed = false, seg = 48, radial = 10 } = {}) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)), closed);
  return new T.TubeGeometry(curve, seg, radius, radial, closed);
}

// Three-legged stand base: hub at (x, topY, z), feet on the floor.
export function tripodBase(T, M, x, z, spread = 0.85, topY = 0.8) {
  const g = new T.Group(); g.name = 'RIG_tripod';
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    g.add(tube(T, M.blackHardware, [x, topY, z], [x + Math.cos(a) * spread, 0.04, z + Math.sin(a) * spread], 0.022));
    g.add(mesh(T, geo(T, 'tfoot', () => new T.SphereGeometry(0.035, 8, 6)), M.rubber, x + Math.cos(a) * spread, 0.035, z + Math.sin(a) * spread));
  }
  g.add(mesh(T, geo(T, 'hub', () => new T.CylinderGeometry(0.06, 0.08, 0.14, 12)), M.blackHardware, x, topY, z));
  return g;
}
