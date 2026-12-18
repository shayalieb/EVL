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
