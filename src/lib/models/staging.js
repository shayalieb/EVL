// Staging infrastructure and furniture: modular risers with carpet, trim and skirting, steps with handrail, ramps,
// crowd barricade, choir risers, chairs, stools, benches, lectern, stage box. Feet, floor origin, front +z.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const scaleY = (m, v) => { m.scale.y = v; return m; };
const tiltX = (m, v) => { m.rotation.x = v; return m; };
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));
const fin = (T, root, f, s) => finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });

// A deck: carpeted top, aluminium edge trim, hidden legs and bracing, pleated skirt on the visible sides.
function deck(T, M, { w, d, h, y = 0, skirt = true, skirtSides = ['front', 'left', 'right'], name = 'riser' }) {
  const g = new T.Group(); g.name = `BODY_${name}`;
  g.add(mesh(T, box(T, w, 0.1, d), M.carpet, 0, y + h - 0.05, 0, `BODY_${name}_deck`));
  g.add(mesh(T, box(T, w + 0.02, 0.05, 0.05), M.trim, 0, y + h - 0.12, d / 2, 'HW_edge_trim'), mesh(T, box(T, w + 0.02, 0.05, 0.05), M.trim, 0, y + h - 0.12, -d / 2, 'HW_edge_trim'));
  g.add(mesh(T, box(T, 0.05, 0.05, d), M.trim, w / 2, y + h - 0.12, 0, 'HW_edge_trim'), mesh(T, box(T, 0.05, 0.05, d), M.trim, -w / 2, y + h - 0.12, 0, 'HW_edge_trim'));
  if (skirt) {
    const folds = (len) => Math.max(4, Math.round(len / 0.35));
    const side = (len, fn) => { const n = folds(len); for (let i = 0; i < n; i += 1) fn((i + 0.5) / n * len - len / 2, len / n, i % 2); };
    if (skirtSides.includes('front')) side(w, (x, sw, k) => g.add(mesh(T, box(T, sw * 0.98, h - 0.2, 0.04), M.skirt, x, y + (h - 0.2) / 2 + 0.02, d / 2 - 0.05 + k * 0.03, 'BODY_skirt')));
    if (skirtSides.includes('back')) side(w, (x, sw, k) => g.add(mesh(T, box(T, sw * 0.98, h - 0.2, 0.04), M.skirt, x, y + (h - 0.2) / 2 + 0.02, -d / 2 + 0.05 - k * 0.03, 'BODY_skirt')));
    if (skirtSides.includes('left')) side(d, (z, sd, k) => g.add(mesh(T, box(T, 0.04, h - 0.2, sd * 0.98), M.skirt, -w / 2 + 0.05 - k * 0.03, y + (h - 0.2) / 2 + 0.02, z, 'BODY_skirt')));
    if (skirtSides.includes('right')) side(d, (z, sd, k) => g.add(mesh(T, box(T, 0.04, h - 0.2, sd * 0.98), M.skirt, w / 2 - 0.05 + k * 0.03, y + (h - 0.2) / 2 + 0.02, z, 'BODY_skirt')));
  }
  const nx = Math.max(2, Math.round(w / 4) + 1); const nz = Math.max(2, Math.round(d / 4) + 1);
  for (let i = 0; i < nx; i += 1) for (let j = 0; j < nz; j += 1) g.add(scaleY(mesh(T, geo(T, 'dleg', () => new T.CylinderGeometry(0.05, 0.05, 1, 8)), M.steelBrushed, (i / (nx - 1) - 0.5) * (w - 0.3), y + (h - 0.1) / 2, (j / (nz - 1) - 0.5) * (d - 0.3), 'RIG_leg'), h - 0.1));
  return g;
}

export function riserModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'riser';
  const w = Math.max(2, s.w || 4); const d = Math.max(2, s.d || 4); const h = Math.min(4, Math.max(0.5, (s.h && s.h < 5 ? s.h : 1.5)));
  root.add(deck(T, M, { w, d, h, name: 'riser' }));
  return fin(T, root, f, { w, d, h });
}

export function stepsModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'stage-steps';
  const w = Math.max(2, s.w || 3); const d = Math.max(1.5, s.d || 3); const h = Math.max(1, Math.min(4, s.h || 3));
  const n = Math.max(2, Math.round(h / 0.6)); const run = d / n;
  for (let i = 0; i < n; i += 1) {
    const top = ((i + 1) * h) / n;
    root.add(mesh(T, box(T, w, 0.08, run), M.carpet, 0, top - 0.04, d / 2 - (i + 0.5) * run, 'BODY_tread'));
    root.add(mesh(T, box(T, w, top - 0.08, 0.05), M.skirt, 0, (top - 0.08) / 2, d / 2 - (i + 1) * run + 0.03, 'BODY_riser_face'));
    root.add(mesh(T, box(T, w, 0.03, 0.06), M.hazard, 0, top - 0.02, d / 2 - i * run - run + 0.03, 'HW_nosing'));
  }
  for (const sx of [-1, 1]) {
    const stringer = new T.Shape(); stringer.moveTo(0, 0); stringer.lineTo(d, 0); stringer.lineTo(d, 0.1); stringer.lineTo(0, h); stringer.lineTo(0, 0);
    const sg = new T.ExtrudeGeometry(stringer, { depth: 0.06, bevelEnabled: false }); sg.rotateY(Math.PI / 2); sg.translate(sx * w / 2 - 0.03, 0, -d / 2 + d);
    const st = new T.Mesh(sg, M.trim); st.name = 'RIG_stringer'; st.scale.z = -1; root.add(st);
    root.add(tube(T, M.chrome, V(sx * (w / 2 - 0.05), 1.0, d / 2), V(sx * (w / 2 - 0.05), h + 1.0, -d / 2), 0.025, 8, 'RIG_handrail'));
    for (const t of [0, 1]) root.add(tube(T, M.chrome, V(sx * (w / 2 - 0.05), t ? h : 0, t ? -d / 2 : d / 2), V(sx * (w / 2 - 0.05), (t ? h : 0) + 1.0, t ? -d / 2 : d / 2), 0.025, 8, 'RIG_handrail_post'));
  }
  return fin(T, root, f, { w, d, h });
}

export function rampModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'ramp';
  const w = Math.max(2, s.w || 3); const d = Math.max(2, s.d || 6); const h = Math.max(0.5, Math.min(2, s.h || 1.5));
  const shape = new T.Shape(); shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(-d / 2, h); shape.closePath();
  const g = new T.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-w / 2, 0, 0);
  const slope = new T.Mesh(g, M.gripTape); slope.name = 'BODY_ramp'; root.add(slope);
  for (const sx of [-1, 1]) root.add(tiltX(mesh(T, box(T, 0.05, 0.12, Math.hypot(d, h)), M.hazard, sx * (w / 2 - 0.03), h / 2, 0, 'HW_edge_stripe'), -Math.atan2(h, d)));
  return fin(T, root, f, { w, d, h });
}

export function barricadeModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'barricade';
  const w = Math.max(3, s.w || 6); const n = Math.max(1, Math.round(w / 3));
  for (let i = 0; i < n; i += 1) {
    const cx = -w / 2 + (i + 0.5) * (w / n); const sw = w / n - 0.04;
    for (const y of [3.3, 2.7, 1.1]) root.add(mesh(T, box(T, sw, 0.07, 0.07), M.steelBrushed, cx, y, 0, 'RIG_rail'));
    for (let j = 0; j <= 8; j += 1) root.add(mesh(T, box(T, 0.035, 2.3, 0.035), M.steelBrushed, cx - sw / 2 + (j / 8) * sw, 1.1, 0, 'RIG_picket'));
    for (const sx of [-1, 1]) { root.add(mesh(T, box(T, 0.1, 3.4, 0.1), M.steelBrushed, cx + sx * sw / 2, 0, 0, 'RIG_post').translateY(1.7)); root.add(mesh(T, box(T, 0.1, 0.06, 1.1), M.steelBrushed, cx + sx * sw / 2, 0.03, 0, 'RIG_foot')); }
    root.add(mesh(T, box(T, sw * 0.8, 0.5, 0.01), M.hazard, cx, 1.95, 0.05, 'BODY_sign'));
  }
  return fin(T, root, f, s);
}

export function choirRiserModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'choir-riser';
  const w = Math.max(3, s.w || 8); const d = Math.max(2, s.d || 6); const n = 3; const run = d / n;
  for (let i = 0; i < n; i += 1) { const tier = deck(T, M, { w, d: run, h: 0.67 * (i + 1), name: `tier_${i + 1}`, skirtSides: i === 0 ? ['front', 'left', 'right'] : ['left', 'right'] }); tier.position.z = d / 2 - (i + 0.5) * run; root.add(tier); }
  for (const sx of [-1, 1]) root.add(tube(T, M.chrome, V(sx * (w / 2 - 0.05), 2.0, d / 2 - 0.2), V(sx * (w / 2 - 0.05), 3.0, -d / 2 + 0.2), 0.025, 8, 'RIG_handrail'));
  return fin(T, root, f, { w, d, h: 2 });
}

export function chairModel(T, s, f = 1, { stand = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'chair';
  root.add(mesh(T, box(T, 1.5, 0.15, 1.4), M.seatVinyl, 0, 1.5, 0, 'BODY_seat'));
  root.add(mesh(T, box(T, 1.4, 1.1, 0.12), M.seatVinyl, 0, 2.05, -0.65, 'BODY_back').rotateX(-0.08));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(tube(T, M.steelBrushed, V(sx * 0.6, 1.45, sz * 0.55), V(sx * 0.62, 0.02, sz * 0.58), 0.035, 8, 'RIG_leg'));
  root.add(tube(T, M.steelBrushed, V(-0.6, 1.0, 0.55), V(0.6, 1.0, 0.55), 0.02, 8, 'RIG_brace'));
  if (stand) {
    root.add(tube(T, M.blackHardware, V(1.0, 0, 0.3), V(1.0, 2.6, 0.3), 0.02, 8, 'RIG_stand_pole'));
    const desk = mesh(T, box(T, 1.1, 0.8, 0.02), M.blackHardware, 1.0, 3.0, 0.3, 'BODY_desk'); desk.rotation.x = -0.25; root.add(desk);
  }
  return fin(T, root, f, s);
}
export function stoolModel(T, s, f = 1, { bar = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'stool';
  const h = bar ? 2.6 : 2.0;
  root.add(mesh(T, geo(T, 'stoolseat', () => new T.CylinderGeometry(0.55, 0.52, 0.18, 28)), M.seatVinyl, 0, h, 0, 'BODY_seat'));
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2 + 0.4; root.add(tube(T, M.steelBrushed, V(Math.cos(a) * 0.35, h - 0.05, Math.sin(a) * 0.35), V(Math.cos(a) * 0.55, 0.02, Math.sin(a) * 0.55), 0.035, 8, 'RIG_leg')); }
  root.add(mesh(T, geo(T, 'srail', () => new T.TorusGeometry(0.46, 0.018, 8, 24)), M.steelBrushed, 0, h * 0.45, 0, 'RIG_footrest').rotateX(Math.PI / 2));
  return fin(T, root, f, s);
}
export function benchModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'bench';
  const w = Math.max(2, s.w || 3);
  root.add(mesh(T, box(T, w, 0.25, 1.1), M.seatVinyl, 0, 1.55, 0, 'BODY_seat'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(tube(T, M.woodDark, V(sx * (w / 2 - 0.15), 1.5, sz * 0.4), V(sx * (w / 2 - 0.15), 0.0, sz * 0.4), 0.06, 8, 'RIG_leg'));
  root.add(mesh(T, box(T, w - 0.3, 0.08, 0.08), M.woodDark, 0, 0.7, 0.4, 'RIG_stretcher'));
  return fin(T, root, f, s);
}
export function lecternModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'lectern';
  const w = Math.max(1.5, s.w || 2); const d = Math.max(1.2, s.d || 1.5);
  root.add(mesh(T, box(T, w * 0.85, 3.4, d * 0.8), M.woodDark, 0, 0, -0.05, 'BODY_cabinet').translateY(1.7));
  const top = mesh(T, box(T, w, 0.1, d), M.woodMaple, 0, 3.5, 0, 'BODY_slant_top'); top.rotation.x = -0.3; root.add(top);
  root.add(mesh(T, box(T, w, 0.08, 0.1), M.woodMaple, 0, 3.4, d * 0.45, 'BODY_lip'));
  return fin(T, root, f, s);
}
export function stageBoxModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'stage-box';
  root.add(mesh(T, box(T, 1.5, 1.0, 1.0), M.blackHardware, 0, 0.5, 0, 'BODY_case'));
  for (const sx of [-1, 1]) root.add(mesh(T, box(T, 0.05, 0.12, 0.3), M.steelBrushed, sx * 0.78, 0.85, 0, 'HW_handle'));
  const jacks = new T.InstancedMesh(geo(T, 'xj', () => new T.CylinderGeometry(0.05, 0.05, 0.05, 12)), M.xlrBlack, 16); jacks.name = 'CTRL_xlr';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < 16; i += 1) jacks.setMatrixAt(i, m.compose(new T.Vector3(-0.6 + (i % 8) * 0.17, 0.35 + Math.floor(i / 8) * 0.25, 0.5), q, new T.Vector3(1, 1, 1)));
  root.add(jacks, mesh(T, box(T, 1.3, 0.12, 0.01), M.keyWhite, 0, 0.8, 0.505, 'BODY_label_strip'));
  root.add(anchor(T, 'CBL_IN_snake', 0, 0.5, -0.55, { kind: 'audio' }));
  return fin(T, root, f, s);
}
