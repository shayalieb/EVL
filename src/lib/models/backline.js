// Detailed backline: guitar/bass amps (combo, cabinet, head, half stack), DI box, weighted boom mic stand, music stand.
// Feet, origin on the floor, front toward +z. Names follow docs/3d-asset-architecture.md.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));

// Tolex box with piping, corner protectors, a top handle and feet.
function cabinetShell(T, M, { w, h, d, name, tolex = M.tolex, handle = true, casters = false }) {
  const g = new T.Group(); g.name = name;
  g.add(mesh(T, box(T, w, h, d), tolex, 0, h / 2, 0, `BODY_${name}_cab`));
  for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) g.add(mesh(T, geo(T, 'corner', () => new T.SphereGeometry(0.045, 8, 6)), M.chrome, sx * (w / 2), sy ? h : 0.0, sz * (d / 2), 'HW_corner'));
  if (handle) {
    const hd = mesh(T, geo(T, 'handle', () => new T.TorusGeometry(0.17, 0.022, 8, 16, Math.PI)), M.blackHardware, 0, h, 0, 'HW_handle'); hd.rotation.x = 0; hd.rotation.z = 0;
    g.add(hd);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(T, geo(T, casters ? 'caster' : 'rfoot2', () => (casters ? new T.SphereGeometry(0.06, 10, 8) : new T.CylinderGeometry(0.05, 0.05, 0.05, 10))), M.rubber, sx * (w / 2 - 0.1), 0.0, sz * (d / 2 - 0.1)));
  return g;
}

// Grille cloth with white piping on the front of a cabinet; `speakers` cones hinted by a subtle round boss behind the cloth.
function grille(T, M, { w, h, z, y, name = 'BODY_grille', silver = false }) {
  const g = new T.Group(); g.name = name;
  g.add(mesh(T, box(T, w, h, 0.02), silver ? M.grilleSilver : M.grille, 0, y, z));
  for (const dy of [-1, 1]) g.add(mesh(T, box(T, w + 0.03, 0.025, 0.03), M.keyWhite, 0, y + dy * h / 2, z + 0.005, 'HW_piping'));
  for (const dx of [-1, 1]) g.add(mesh(T, box(T, 0.025, h + 0.03, 0.03), M.keyWhite, dx * w / 2, y, z + 0.005, 'HW_piping'));
  return g;
}

function logoPlate(T, M, x, y, z) { return mesh(T, box(T, 0.3, 0.07, 0.01), M.aluminium, x, y, z, 'HW_badge'); }

function head(T, M, { w = 2.3, h = 0.95, d = 0.8, name = 'head', knobs = 8 }) {
  const g = new T.Group(); g.name = name;
  g.add(mesh(T, box(T, w, h, d), M.tolex, 0, h / 2, 0, 'BODY_head_chassis'));
  g.add(mesh(T, box(T, w - 0.1, h * 0.35, 0.015), M.aluminium, 0, h * 0.72, d / 2 + 0.005, 'BODY_head_panel'));
  const k = geo(T, 'amp_knob', () => new T.CylinderGeometry(0.04, 0.045, 0.06, 14));
  const kn = new T.InstancedMesh(k, M.knob, knobs); kn.name = 'CTRL_knobs';
  const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < knobs; i += 1) kn.setMatrixAt(i, m.compose(new T.Vector3(-w / 2 + 0.35 + (i / (knobs - 1)) * (w - 0.9), h * 0.72, d / 2 + 0.04), q, new T.Vector3(1, 1, 1)));
  g.add(kn);
  g.add(mesh(T, geo(T, 'jewel', () => new T.SphereGeometry(0.03, 10, 8)), M.jewel, w / 2 - 0.2, h * 0.72, d / 2 + 0.035, 'CTRL_jewel_lamp'));
  g.add(mesh(T, box(T, 0.18, 0.05, 0.02), M.knobCap, w / 2 - 0.45, h * 0.72, d / 2 + 0.02, 'CTRL_toggle'));
  g.add(mesh(T, box(T, w * 0.5, 0.04, 0.02), M.blackHardware, 0, h * 0.97, -d / 2, 'HW_vent'));
  g.add(anchor(T, 'PWR_IN', w / 2 - 0.3, 0.3, -d / 2 - 0.02, { kind: 'power' }), anchor(T, 'CBL_IN_instrument', -w / 2 + 0.3, h * 0.72, d / 2 + 0.05, { kind: 'instrument' }), anchor(T, 'SPK_OUT', 0, 0.3, -d / 2 - 0.02, { kind: 'speaker' }));
  return g;
}

function speakerCab(T, M, { w, h, d, name, tolex }) {
  const g = cabinetShell(T, M, { w, h, d, name, tolex, casters: h > 2 });
  g.add(grille(T, M, { w: w - 0.1, h: h - 0.1, z: d / 2 + 0.012, y: h / 2 }));
  g.add(logoPlate(T, M, w / 2 - 0.3, 0.12, d / 2 + 0.03));
  g.add(anchor(T, 'SPK_IN', 0, 0.2, -d / 2 - 0.02, { kind: 'speaker' }));
  return g;
}

export function ampModel(T, s, f = 1, kind = 'combo') {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'amp';
  const tolex = /tweed/.test(s.iconId || '') ? M.tolexTweed : M.tolex;
  const id = s.iconId || '';
  let nominalW = 2;
  if (kind === 'combo') {
    const [w,h,d] = /mini|practice/.test(id) ? [1.25,1.15,.65]
      : /1x15/.test(id) ? [1.8,2.1,1.25]
        : /2x12|twin|dual|tweed-large/.test(id) ? [2.4,1.85,.98]
          : /bass-combo/.test(id) ? [1.9,1.9,1.2] : [2,1.65,.95];
    nominalW = w;
    const g = cabinetShell(T, M, { w, h, d, name: 'combo', tolex });
    // control strip across the top front, grille below
    g.add(mesh(T, box(T, w - 0.1, 0.22, 0.02), M.aluminium, 0, h - 0.2, d / 2 + 0.01, 'BODY_panel'));
    const kn = new T.InstancedMesh(geo(T, 'amp_knob', () => new T.CylinderGeometry(0.04, 0.045, 0.06, 14)), M.knob, 7); kn.name = 'CTRL_knobs';
    const m = new T.Matrix4(); const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
    for (let i = 0; i < 7; i += 1) kn.setMatrixAt(i, m.compose(new T.Vector3(-w*.36 + i * w*.115, h - 0.2, d / 2 + 0.05), q, new T.Vector3(1, 1, 1)));
    g.add(kn, mesh(T, geo(T, 'jewel', () => new T.SphereGeometry(0.03, 10, 8)), M.jewel, w*.43, h - 0.2, d / 2 + 0.04, 'CTRL_jewel_lamp'));
    g.add(grille(T, M, { w: w - 0.2, h: h - 0.6, z: d / 2 + 0.012, y: (h - 0.45) / 2 }), logoPlate(T, M, 0, 0.18, d / 2 + 0.03));
    g.add(anchor(T, 'CBL_IN_instrument', -0.8, h - 0.2, d / 2 + 0.06, { kind: 'instrument' }), anchor(T, 'PWR_IN', 0.7, 0.3, -d / 2 - 0.02, { kind: 'power' }));
    if (/combo-on-stand/.test(id)) {
      g.position.y = .75;
      g.rotation.x = -.12;
      for (const x of [-w*.37,w*.37]) {
        root.add(tube(T,M.blackHardware,[x,.05,-.65],[x,.72,.28],.035,12,'RIG_amp_stand'));
        root.add(tube(T,M.blackHardware,[x,.05,.65],[x,.82,-.28],.035,12,'RIG_amp_stand'));
        root.add(tube(T,M.rubber,[x,.72,.28],[x,.82,-.28],.035,12,'RIG_amp_cradle'));
      }
    }
    root.add(g);
  } else if (kind === 'cab4x12') {
    const [w,h,d] = /1x12/.test(id) ? [1.55,1.45,.95] : [2.5,2.5,1.2];
    nominalW = w;
    const rows = /quad/.test(id) ? 2 : 1;
    for(let i=0;i<rows;i++) { const cab=speakerCab(T,M,{w,h,d,name:'cab_4x12',tolex});cab.position.y=i*h;root.add(cab); }
  } else if (kind === 'stack') {
    nominalW = 2.5;
    root.add(speakerCab(T, M, { w: 2.5, h: 2.5, d: 1.2, name: 'cab_4x12', tolex }));
    const h = head(T, M, { w: 2.4, h: 0.95, d: 0.85, name: 'head' }); h.position.set(0, 2.5, 0); root.add(h);
  } else if (kind === 'head') {
    nominalW = 2.3; root.add(head(T, M, { name: 'head' }));
  } else if (kind === 'bass') {
    nominalW = 1.9; root.add(speakerCab(T, M, { w: 1.9, h: 2.3, d: 1.4, name: 'cab_bass', tolex }));
  } else if (kind === 'bassCab2x10') {
    const h = /4x10/.test(id) ? 2.4 : 1.7;
    nominalW = 2.0; root.add(speakerCab(T, M, { w: 2.0, h, d: 1.2, name: 'cab_bass', tolex }));
    if (/pair/.test(id)) {const cab=speakerCab(T,M,{w:2,h,d:1.2,name:'cab_2x12_second',tolex});cab.position.y=h;root.add(cab);}
  }
  const fit = Math.min(1.1, Math.max(0.9, (s.w || nominalW) / nominalW));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h }, fit });
}

// Passive/active DI box: steel body, XLR in/out jacks, ground-lift switch. Real size about 0.67 × 0.42 × 0.2 ft.
export function diBoxModel(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'di-box';
  const body = mesh(T, box(T, 0.67, 0.2, 0.42), M.blackHardware, 0, 0.1, 0, 'BODY_di_case'); root.add(body);
  root.add(mesh(T, box(T, 0.6, 0.015, 0.36), M.wrapSparkle, 0, 0.205, 0, 'BODY_di_top'));
  for (const [x, n] of [[-0.2, 'in'], [0.2, 'out']]) {
    const jack = mesh(T, geo(T, 'xlr', () => new T.CylinderGeometry(0.045, 0.045, 0.06, 14)), M.xlrBlack, x, 0.11, 0.22, `CTRL_xlr_${n}`); jack.rotation.x = Math.PI / 2; root.add(jack);
    root.add(anchor(T, `CBL_${n === 'in' ? 'IN' : 'OUT'}_xlr`, x, 0.11, 0.27, { kind: n === 'in' ? 'instrument' : 'audio' }));
  }
  root.add(mesh(T, box(T, 0.06, 0.04, 0.03), M.knobCap, 0, 0.21, 0.12, 'CTRL_ground_lift'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(mesh(T, geo(T, 'difoot', () => new T.CylinderGeometry(0.025, 0.025, 0.02, 8)), M.rubber, sx * 0.28, 0, sz * 0.15));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

function tripodLegs(T, M, x, z, spread, top) {
  const g = new T.Group(); g.name = 'RIG_tripod';
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    g.add(tube(T, M.blackHardware, V(x, top, z), V(x + Math.cos(a) * spread, 0.04, z + Math.sin(a) * spread), 0.022));
    g.add(mesh(T, geo(T, 'tfoot', () => new T.SphereGeometry(0.035, 8, 6)), M.rubber, x + Math.cos(a) * spread, 0.035, z + Math.sin(a) * spread));
  }
  g.add(mesh(T, geo(T, 'hub', () => new T.CylinderGeometry(0.06, 0.08, 0.14, 12)), M.blackHardware, x, top, z));
  return g;
}

// Heavy boom stand with a counterweight, a boom arm, a mic clip and a vocal mic.
export function boomStandModel(T, s, f = 1, { short = false } = {}) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'boom-mic-stand';
  const top = short ? 2.4 : 4.9;
  root.add(tripodLegs(T, M, 0, 0, 0.95, 0.9));
  root.add(tube(T, M.chrome, V(0, 0.9, 0), V(0, top, 0), 0.025, 12, 'RIG_pole'));
  root.add(mesh(T, geo(T, 'knobc', () => new T.CylinderGeometry(0.05, 0.05, 0.08, 10)), M.blackHardware, 0, top - 0.5, 0.0, 'RIG_clutch'));
  const boomEnd = V(0, top + 0.55, -1.4);
  root.add(tube(T, M.chrome, V(0, top, 0.35), boomEnd, 0.018, 10, 'RIG_boom'));
  root.add(mesh(T, geo(T, 'weight', () => new T.CylinderGeometry(0.1, 0.1, 0.2, 14)), M.blackHardware, 0, top - 0.12, 0.38, 'RIG_counterweight'));
  const axis = new T.Vector3(0, .24, -.97);
  const clip = new T.Vector3(...boomEnd);
  const back = clip.clone().addScaledVector(axis,-.12);
  const front = clip.clone().addScaledVector(axis,.27);
  root.add(tube(T,M.blackHardware,back.toArray(),front.toArray(),.034,16,'MIC_body'));
  root.add(mesh(T,geo(T,'micgrille',()=>new T.SphereGeometry(.059,24,16)),M.micGrille,...front.toArray(),'MIC_grille'));
  root.add(mesh(T,geo(T,'boomClip',()=>new T.SphereGeometry(.047,12,8)),M.rubber,...clip.toArray(),'RIG_clip'));
  root.add(tube(T,M.cable,[0,.05,-.04],[0,top,-.04],.009,8,'CABLE_mic'));
  root.add(tube(T,M.cable,[0,top,-.04],back.toArray(),.009,8,'CABLE_boom'));
  root.add(anchor(T,'MIC_clip',...clip.toArray(),{type:'mic'}),anchor(T,'CBL_OUT_xlr',0,.05,-.2,{kind:'audio'}));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}

// Folding music stand: tripod, centre tube, tilted perforated desk with a lip.
export function musicStandModel(T, s, f = 1) {
  const M = MATS(T);
  const root = new T.Group(); root.name = s.iconId || 'music-stand';
  root.add(tripodLegs(T, M, 0, 0, 0.8, 0.9));
  root.add(tube(T, M.chrome, V(0, 0.9, 0), V(0, 3.4, 0), 0.02, 10, 'RIG_pole'));
  const desk = new T.Group(); desk.name = 'BODY_desk'; desk.position.set(0, 3.7, 0); desk.rotation.x = -0.25;
  desk.add(mesh(T, box(T, 1.5, 1.0, 0.02), M.blackHardware, 0, 0, 0, 'BODY_desk_plate'));
  desk.add(mesh(T, box(T, 1.5, 0.07, 0.1), M.blackHardware, 0, -0.5, 0.05, 'BODY_desk_lip'));
  for (let i = -3; i <= 3; i += 1) desk.add(mesh(T, box(T, 0.06, 0.8, 0.022), M.rubber, i * 0.2, 0.05, 0.002, 'BODY_desk_slot'));
  root.add(desk);
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
