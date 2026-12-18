// Detailed plucked and bowed strings: electric/bass/acoustic guitars, ukulele, mandolin, banjo, violin family,
// upright bass, harp and pedal steel. Feet, origin on the floor under the instrument, front toward +z.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, bodyShape, slabGeometry, tripodBase } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const tilt = (m, axis, v) => { m.rotation[axis] = v; return m; };
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));

// Instanced strings between two points on the front of the instrument.
function strings(T, M, { n, from, to, spread0, spread1, z }) {
  const g = new T.Group(); g.name = 'HW_strings';
  for (let i = 0; i < n; i += 1) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    g.add(tube(T, M.string, V(from[0] + t * spread0, from[1], z), V(to[0] + t * spread1, to[1], z), 0.004, 4));
  }
  return g;
}

function neckAssembly(T, M, { baseY, length, w0, w1, thick, z, fretCount, headMat, tuners = 6, board = M.fretboard, neckMat }) {
  const g = new T.Group(); g.name = 'BODY_neck';
  g.add(mesh(T, box(T, (w0 + w1) / 2, length, thick), neckMat || M.woodMaple, 0, baseY + length / 2, z - thick * 0.3, 'BODY_neck_wood'));
  g.add(mesh(T, box(T, (w0 + w1) / 2 - 0.01, length, 0.012), board, 0, baseY + length / 2, z - thick * 0.3 + thick / 2 + 0.006, 'BODY_fretboard'));
  const frets = new T.InstancedMesh(geo(T, 'fret', () => new T.BoxGeometry(1, 0.008, 0.012)), M.silverPlate, fretCount); frets.name = 'HW_frets';
  const m = new T.Matrix4();
  for (let i = 0; i < fretCount; i += 1) {
    const y = baseY + length * (1 - Math.pow(2, -(i + 1) / 12)) / (1 - Math.pow(2, -fretCount / 12)) * 0.95;
    const w = (w0 + w1) / 2 - 0.012 - (i / fretCount) * 0.01;
    frets.setMatrixAt(i, m.compose(new T.Vector3(0, y, z - thick * 0.3 + thick / 2 + 0.012), new T.Quaternion(), new T.Vector3(w, 1, 1)));
  }
  g.add(frets);
  const head = mesh(T, box(T, w1 + 0.08, 0.42, 0.035), headMat || M.woodDark, 0, baseY + length + 0.2, z - thick * 0.3 - 0.02, 'BODY_headstock'); head.rotation.x = 0.1; g.add(head);
  for (let i = 0; i < tuners; i += 1) {
    const side = tuners > 4 ? (i < tuners / 2 ? -1 : 1) : (i % 2 ? 1 : -1);
    const row = tuners > 4 ? i % (tuners / 2) : Math.floor(i / 2);
    g.add(tilt(mesh(T, geo(T, 'peg', () => new T.CylinderGeometry(0.02, 0.02, 0.06, 8)), M.silverPlate, side * (w1 / 2 + 0.07), baseY + length + 0.08 + row * 0.11, z - thick * 0.3 - 0.01, 'HW_tuner'), 'z', Math.PI / 2));
  }
  return g;
}

const GUITARS = {
  strat: { L: 1.45, depth: 0.14, profile: [[0, 0.3], [0.2, 0.5], [0.5, 0.54], [0.72, 0.4], [0.92, 0.38], [1.1, 0.52], [1.3, 0.46], [1.45, 0.2]], body: 'guitarRed', pickups: 3, guard: true, neck: 1.75, scale: 6 },
  lp: { L: 1.35, depth: 0.17, profile: [[0, 0.32], [0.2, 0.52], [0.5, 0.56], [0.72, 0.42], [0.92, 0.5], [1.15, 0.5], [1.35, 0.26]], body: 'sunburst', pickups: 2, guard: false, neck: 1.65, scale: 6 },
  tele: { L: 1.4, depth: 0.14, profile: [[0, 0.3], [0.25, 0.5], [0.6, 0.5], [0.85, 0.42], [1.1, 0.46], [1.4, 0.2]], body: 'guitarCream', pickups: 2, guard: true, neck: 1.75, scale: 6 },
  acoustic: { L: 1.65, depth: 0.3, profile: [[0, 0.3], [0.2, 0.6], [0.5, 0.65], [0.8, 0.5], [1.0, 0.46], [1.25, 0.55], [1.5, 0.5], [1.65, 0.3]], body: 'woodSpruce', pickups: 0, hole: true, neck: 1.7, scale: 6 },
  classical: { L: 1.55, depth: 0.28, profile: [[0, 0.3], [0.2, 0.55], [0.5, 0.58], [0.78, 0.4], [1.0, 0.42], [1.25, 0.5], [1.55, 0.28]], body: 'woodSpruce', pickups: 0, hole: true, neck: 1.7, scale: 6, wide: 0.19, headMat: 'woodDark' },
  bass: { L: 1.6, depth: 0.15, profile: [[0, 0.3], [0.2, 0.5], [0.55, 0.54], [0.8, 0.4], [1.05, 0.38], [1.28, 0.5], [1.45, 0.44], [1.6, 0.2]], body: 'guitarBlue', pickups: 2, guard: true, neck: 2.4, scale: 4 },
  uke: { L: 0.95, depth: 0.2, profile: [[0, 0.22], [0.15, 0.34], [0.35, 0.36], [0.55, 0.26], [0.72, 0.3], [0.95, 0.2]], body: 'woodMaple', pickups: 0, hole: true, neck: 0.95, scale: 4, wide: 0.12 },
  mandolin: { L: 1.05, depth: 0.2, profile: [[0, 0.2], [0.2, 0.42], [0.45, 0.45], [0.7, 0.35], [0.9, 0.22], [1.05, 0.1]], body: 'sunburst', pickups: 0, hole: true, neck: 1.2, scale: 4, oval: true, wide: 0.14 },
};

export function guitarModel(T, s, f = 1, type = 'strat') {
  const M = MATS(T); const spec = GUITARS[type] || GUITARS.strat;
  const root = new T.Group(); root.name = s.iconId || 'electric-guitar';
  const z = 0;
  const g = new T.Group(); g.name = 'BODY_guitar';
  const finish = /strat-blue|strat-navy/.test(s.iconId) ? 'guitarBlue'
    : /strat-cream|pbass-white/.test(s.iconId) ? 'guitarCream'
      : /strat-red2|sunburst/.test(s.iconId) ? 'sunburst'
        : /lp-dark/.test(s.iconId) ? 'guitarBlack'
          : spec.body;
  const body = new T.Mesh(slabGeometry(T, bodyShape(T, spec.profile), spec.depth, 0.03), M[finish]); body.name = 'BODY_body'; g.add(body);
  const front = spec.depth / 2;
  const nw = spec.wide || 0.15;
  g.add(neckAssembly(T, M, { baseY: spec.L - 0.12, length: spec.neck, w0: nw, w1: nw - 0.02, thick: 0.06, z, fretCount: type === 'bass' ? 20 : 19, tuners: type === 'bass' ? 4 : (type === 'uke' ? 4 : 6), headMat: spec.headMat ? M[spec.headMat] : undefined }));
  // front hardware: pickups, bridge, knobs, pickguard or soundhole
  const nStr = type === 'bass' || type === 'uke' ? 4 : (type === 'mandolin' ? 4 : 6);
  const bridgeY = spec.L * 0.22;
  if (spec.guard) g.add(mesh(T, box(T, 0.62, 0.7, 0.008), M.pickguard, 0, spec.L * 0.5, front + 0.005, 'HW_pickguard'));
  for (let i = 0; i < spec.pickups; i += 1) g.add(mesh(T, box(T, nw * 1.1 + 0.05, 0.05, 0.03), M.blackHardware, 0, bridgeY + 0.28 + i * 0.26, front + 0.02, 'HW_pickup'));
  if (spec.hole) { const hole = mesh(T, geo(T, 'hole', () => new T.CircleGeometry(0.2, 28)), M.guitarBlack, 0, spec.L * 0.58, front + 0.012, 'BODY_soundhole'); g.add(hole); g.add(mesh(T, geo(T, 'rosette', () => new T.RingGeometry(0.2, 0.235, 28)), M.woodDark, 0, spec.L * 0.58, front + 0.014, 'BODY_rosette')); }
  g.add(mesh(T, box(T, nw + 0.2, 0.05, 0.035), spec.hole ? M.woodRose : M.silverPlate, 0, bridgeY, front + 0.02, 'HW_bridge'));
  if (!spec.hole) for (const [x, y] of [[0.22, bridgeY + 0.6], [0.3, bridgeY + 0.4]]) g.add(tilt(mesh(T, geo(T, 'gk', () => new T.CylinderGeometry(0.035, 0.04, 0.04, 12)), M.knob, x, y, front + 0.03, 'CTRL_knob'), 'x', Math.PI / 2));
  g.add(strings(T, M, { n: nStr, from: V(0, bridgeY, 0), to: V(0, spec.L - 0.12 + spec.neck, 0), spread0: nw * 0.85, spread1: nw * 0.75, z: front + 0.045 }));
  // lean back slightly and rest it in a stand
  g.position.set(0, 0.55, 0.0); g.rotation.x = -0.12;
  root.add(g);
  const stand = new T.Group(); stand.name = 'RIG_stand';
  stand.add(tripodBase(T, M, 0, 0.05, 0.7, 0.35));
  stand.add(tube(T, M.chrome, V(0, 0.35, 0.05), V(0, 0.6, 0.05), 0.02));
  for (const sx of [-1, 1]) stand.add(tube(T, M.rubber, V(sx * 0.22, 0.6, 0.15), V(sx * 0.22, 0.6, -0.12), 0.03, 8, 'RIG_yoke'));
  stand.add(tube(T, M.chrome, V(0, 0.6, 0.05), V(0, 0.6 + spec.L * 0.8 + spec.neck * 0.35, -0.1), 0.015, 8, 'RIG_neck_arm'));
  stand.add(tube(T, M.rubber, V(-0.1, 0.6 + spec.L * 0.8 + spec.neck * 0.35, -0.1), V(0.1, 0.6 + spec.L * 0.8 + spec.neck * 0.35, -0.1), 0.025, 8, 'RIG_neck_rest'));
  root.add(stand);
  root.add(anchor(T, 'CBL_OUT_jack', 0.3, 1.45, 0.2, { kind: 'instrument' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function banjoModel(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'banjo';
  const g = new T.Group(); g.name = 'BODY_banjo';
  g.add(tilt(mesh(T, geo(T, 'brim', () => new T.CylinderGeometry(0.55, 0.55, 0.18, 36, 1, true)), M.silverPlate, 0, 0, 0, 'BODY_rim'), 'x', Math.PI / 2));
  g.add(mesh(T, geo(T, 'bhead', () => new T.CircleGeometry(0.54, 36)), M.drumHead, 0, 0, 0.091, 'HEAD_banjo'));
  g.add(mesh(T, geo(T, 'btorus', () => new T.TorusGeometry(0.55, 0.02, 8, 36)), M.chrome, 0, 0, 0.09, 'HW_hoop'));
  g.add(mesh(T, geo(T, 'back', () => new T.CircleGeometry(0.52, 36)), M.woodMaple, 0, 0, -0.1, 'BODY_resonator'));
  g.add(mesh(T, box(T, 0.18, 0.04, 0.03), M.woodRose, 0, -0.17, 0.11, 'HW_bridge'));
  const neck = neckAssembly(T, M, { baseY: 0.4, length: 2.0, w0: 0.14, w1: 0.12, thick: 0.05, z: 0.02, fretCount: 22, tuners: 5 });
  g.add(neck);
  g.add(strings(T, M, { n: 5, from: V(0, -0.2, 0), to: V(0, 2.4, 0), spread0: 0.1, spread1: 0.11, z: 0.13 }));
  g.position.set(0, 1.4, 0); g.rotation.x = -0.1; root.add(g);
  root.add(tripodBase(T, M, 0, 0, 0.9, 0.75), tube(T, M.chrome, V(0, 0.75, 0), V(0, 1.0, 0), 0.02));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

// Violin / viola / cello / upright bass share one build at different sizes.
const BOWED = {
  violin: { k: 1, depth: 0.1, body: 'sunburst', neck: 0.7, y0: 0.9, stand: true },
  viola: { k: 1.14, depth: 0.11, body: 'woodMaple', neck: 0.8, y0: 0.9, stand: true },
  cello: { k: 2.2, depth: 0.36, body: 'sunburst', neck: 1.7, y0: 0.75, endpin: 0.75 },
  bass: { k: 2.7, depth: 0.5, body: 'woodMaple', neck: 2.2, y0: 0.55, endpin: 0.55, gamba: true },
};
export function bowedModel(T, s, f = 1, kind = 'violin') {
  const M = MATS(T); const spec = BOWED[kind] || BOWED.violin; const k = spec.k;
  const root = new T.Group(); root.name = s.iconId || kind;
  const profile = [[0, 0.2], [0.1, 0.4], [0.3, 0.47], [0.5, 0.3], [0.6, 0.27], [0.75, 0.4], [0.95, 0.45], [1.17, 0.24]].map(([y, hw]) => [y * k, hw * k * (spec.gamba ? (y > 0.7 ? 0.8 : 1) : 1)]);
  const g = new T.Group(); g.name = 'BODY_bowed';
  const L = 1.17 * k; const front = spec.depth / 2;
  g.add(new T.Mesh(slabGeometry(T, bodyShape(T, profile), spec.depth, 0.045 * Math.min(2, k)), M[spec.body]));
  g.children[0].name = 'BODY_body';
  // f-holes, bridge, tailpiece, strings, fingerboard, neck, scroll
  for (const sx of [-1, 1]) g.add(tilt(mesh(T, box(T, 0.018 * k, 0.26 * k, 0.006), M.guitarBlack, sx * 0.17 * k, L * 0.5, front + 0.01, 'BODY_f_hole'), 'z', sx * 0.12));
  g.add(mesh(T, box(T, 0.34 * k, 0.1 * k, 0.025 * k), M.woodMaple, 0, L * 0.5, front + 0.03 * k, 'HW_bridge'));
  g.add(mesh(T, box(T, 0.16 * k, 0.4 * k, 0.02 * k), M.woodRose, 0, L * 0.18, front + 0.015 * k, 'HW_tailpiece'));
  const bw = 0.05 * k;
  g.add(mesh(T, box(T, bw * 1.3, spec.neck + 0.55 * k, 0.025 * k), M.fretboard, 0, L * 0.55 + (spec.neck + 0.55 * k) / 2, front + 0.02 * k, 'BODY_fingerboard'));
  g.add(mesh(T, box(T, bw * 1.1, spec.neck + 0.4 * k, 0.04 * k), M.woodMaple, 0, L * 0.9 + (spec.neck) / 2 - 0.05, front - 0.01 * k, 'BODY_neck'));
  const top = L * 0.55 + spec.neck + 0.55 * k;
  g.add(mesh(T, geo(T, `scroll${k}`, () => new T.TorusGeometry(0.06 * k, 0.018 * k, 8, 16)), M.woodMaple, 0, top + 0.07 * k, front, 'BODY_scroll'));
  g.add(mesh(T, box(T, 0.1 * k, 0.1 * k, 0.05 * k), M.woodMaple, 0, top - 0.02 * k, front - 0.01 * k, 'BODY_pegbox'));
  for (let i = 0; i < 4; i += 1) g.add(tilt(mesh(T, geo(T, 'bpeg', () => new T.CylinderGeometry(0.012, 0.012, 0.1, 6)), M.woodDark, (i % 2 ? 1 : -1) * 0.06 * k, top - 0.04 * k + (i >> 1) * 0.07 * k, front - 0.01 * k, 'HW_peg'), 'z', Math.PI / 2));
  g.add(strings(T, M, { n: 4, from: V(0, L * 0.18, 0), to: V(0, top - 0.02 * k, 0), spread0: 0.12 * k, spread1: 0.05 * k, z: front + 0.045 * k }));
  if (kind === 'violin') g.add(mesh(T, geo(T, 'chin', () => new T.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), M.woodDark, 0.12, L * 0.1, front + 0.05, 'BODY_chin_rest'));
  g.position.set(0, spec.y0, 0); g.rotation.x = spec.endpin ? -0.2 : -0.1;
  root.add(g);
  if (spec.endpin) {
    root.add(tube(T, M.chrome, V(0, spec.y0 + 0.1, 0), V(0, 0.05, 0.3), 0.016, 8, 'HW_endpin'));
    root.add(mesh(T, geo(T, 'stopper', () => new T.CylinderGeometry(0.1, 0.12, 0.04, 14)), M.rubber, 0, 0.02, 0.3, 'HW_endpin_stopper'));
  } else {
    root.add(tripodBase(T, M, 0, 0, 0.7, 0.7), tube(T, M.chrome, V(0, 0.7, 0), V(0, 0.9, 0), 0.018));
  }
  root.add(anchor(T, 'MIC_clip_body', 0, spec.y0 + L * 0.6, 0.5, { type: 'mic' }));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function harpModel(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'harp';
  // base with seven pedals
  root.add(mesh(T, box(T, 1.9, 0.3, 1.0), M.woodDark, 0.1, 0.15, 0, 'BODY_base'));
  for (let i = 0; i < 7; i += 1) root.add(mesh(T, box(T, 0.07, 0.03, 0.3), M.gold, -0.55 + i * 0.2, 0.05, 0.62, 'CTRL_pedal'));
  // column, soundbox, neck
  root.add(tube(T, M.gold, V(-0.75, 0.3, 0), V(-0.75, 5.6, 0), 0.09, 14, 'BODY_column'));
  root.add(mesh(T, geo(T, 'capital', () => new T.CylinderGeometry(0.15, 0.1, 0.22, 14)), M.gold, -0.75, 5.62, 0, 'BODY_capital'));
  const sbShape = new T.Shape(); [[-0.65, 0.3], [0.85, 0.3], [0.95, 4.3], [0.55, 4.3]].forEach(([x, y], i) => (i ? sbShape.lineTo(x, y) : sbShape.moveTo(x, y)));
  const sb = new T.Mesh(slabGeometry(T, sbShape, 0.55, 0.03), M.woodMaple); sb.name = 'BODY_soundbox'; sb.position.z = -0.05; root.add(sb);
  root.add(mesh(T, new T.TubeGeometry(new T.CatmullRomCurve3([[-0.75, 5.6, 0], [-0.1, 5.78, 0], [0.55, 5.5, 0], [1.0, 4.95, 0]].map((p) => new T.Vector3(...p))), 24, 0.09, 10), M.gold, 0, 0, 0, 'BODY_neck'));
  const strs = new T.Group(); strs.name = 'HW_strings';
  for (let i = 0; i < 40; i += 1) { const t = i / 39; strs.add(tube(T, i % 7 === 0 ? M.keyBlack : M.string, V(-0.55 + 1.15 * t, 0.9 + 3.2 * t, 0.24), V(-0.5 + 1.45 * t, 5.55 - 0.65 * t, 0.24), 0.005, 4)); }
  root.add(strs);
  root.add(mesh(T, box(T, 0.3, 4.0, 0.05), M.woodDark, 0.38, 2.3, 0.24, 'BODY_soundboard'));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

export function pedalSteelModel(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'pedal-steel';
  const w = Math.min(4.2, Math.max(3, s.w || 3.5));
  root.add(mesh(T, box(T, w, 0.32, 1.2), M.guitarCream, 0, 2.2, 0, 'BODY_case'));
  for (const [z, n] of [[-0.25, 'neck_a'], [0.25, 'neck_b']]) {
    root.add(mesh(T, box(T, w * 0.85, 0.04, 0.2), M.silverPlate, 0, 2.54, z, `BODY_${n}`));
    root.add(strings(T, M, { n: 1, from: V(-w * 0.4, 2.58, z), to: V(w * 0.4, 2.58, z), spread0: 0, spread1: 0, z }));
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) root.add(tube(T, M.steelBrushed, V(sx * (w / 2 - 0.15), 2.05, sz * 0.45), V(sx * (w / 2 - 0.05), 0.05, sz * 0.6), 0.04, 8, 'RIG_leg'));
  root.add(tube(T, M.steelBrushed, V(-w / 2 + 0.1, 0.8, 0.5), V(w / 2 - 0.1, 0.8, 0.5), 0.025, 8, 'RIG_pedal_bar'));
  for (let i = 0; i < 8; i += 1) root.add(mesh(T, box(T, 0.1, 0.03, 0.3), M.footplate, -w * 0.3 + i * 0.18, 0.78, 0.75, 'CTRL_pedal'));
  for (const sx of [-1, 1]) root.add(tube(T, M.chrome, V(sx * 0.3, 1.9, 0.4), V(sx * 0.3, 1.2, 0.2), 0.02, 8, 'CTRL_knee_lever'));
  root.add(mesh(T, box(T, 0.3, 0.12, 0.2), M.blackHardware, w / 2 - 0.3, 2.42, 0.3, 'BODY_changer'));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
