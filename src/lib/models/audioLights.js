// Microphones on their stands, mixing consoles, DJ gear, laptop, stage lights, haze, projector, podium, drape, cable ramp.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, lathe, tripodBase } from './assetKit.js';

const V = (x, y, z) => [x, y, z];
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));
const cyl = (T, r0, r1, h, seg = 16) => geo(T, `c${r0}|${r1}|${h}|${seg}`, () => new T.CylinderGeometry(r0, r1, h, seg));
const sph = (T, r) => geo(T, `s${r}`, () => new T.SphereGeometry(r, 16, 12));
const rot = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
const fin = (T, root, f, s) => finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });

// Microphone bodies, built with the capsule at the origin pointing +z-ish up the local y axis.
const MICS = {
  handheld: (T, M) => { const g = new T.Group(); g.add(mesh(T, lathe(T, [[0.025, 0], [0.032, 0.2], [0.04, 0.3]], 14), M.blackHardware, 0, 0, 0, 'MIC_body'), mesh(T, sph(T, 0.058), M.micGrille, 0, 0.34, 0, 'MIC_grille'), mesh(T, cyl(T, 0.043, 0.043, 0.03), M.silverPlate, 0, 0.3, 0)); return g; },
  large: (T, M) => { const g = new T.Group(); g.add(mesh(T, cyl(T, 0.07, 0.07, 0.34, 20), M.silverPlate, 0, 0.2, 0, 'MIC_body'), mesh(T, cyl(T, 0.085, 0.085, 0.16, 20), M.micGrille, 0, 0.45, 0, 'MIC_grille'), mesh(T, sph(T, 0.085), M.micGrille, 0, 0.53, 0)); g.add(rot(mesh(T, geo(T, 'shock', () => new T.TorusGeometry(0.13, 0.012, 8, 24)), M.blackHardware, 0, 0.3, 0, 'RIG_shockmount'), Math.PI / 2)); return g; },
  small: (T, M) => { const g = new T.Group(); g.add(mesh(T, cyl(T, 0.022, 0.022, 0.45, 12), M.silverPlate, 0, 0.25, 0, 'MIC_body'), mesh(T, sph(T, 0.025), M.chrome, 0, 0.49, 0, 'MIC_capsule')); return g; },
  stereo: (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 1.0, 0.04, 0.06), M.blackHardware, 0, 0.1, 0, 'RIG_bar')); for (const x of [-0.45, 0.45]) { const m = MICS.small(T, M); m.position.set(x, 0.1, 0); m.rotation.z = -Math.sign(x) * 0.5; g.add(m); } return g; },
  shotgun: (T, M) => { const g = new T.Group(); g.add(rot(mesh(T, cyl(T, 0.03, 0.03, 1.3, 14), M.blackHardware, 0, 0.3, 0.55, 'MIC_body'), Math.PI / 2 - 0.2), rot(mesh(T, cyl(T, 0.045, 0.045, 0.2, 14), M.silverPlate, 0, 0.35, 0.0), Math.PI / 2 - 0.2)); return g; },
  ribbon: (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 0.12, 0.5, 0.1), M.silverPlate, 0, 0.25, 0, 'MIC_body'), mesh(T, box(T, 0.1, 0.2, 0.11), M.blackHardware, 0, 0.42, 0, 'MIC_grille')); return g; },
};
function micStand(T, M, { boom = false, h = 4.6, mic = 'handheld', short = false, micTilt = 0 }) {
  const g = new T.Group(); const top = short ? 2.4 : h;
  g.add(tripodBase(T, M, 0, 0, 0.95, 0.9), tube(T, M.chrome, V(0, 0.9, 0), V(0, top, 0), 0.025, 12, 'RIG_pole'));
  const m = MICS[mic](T, M);
  if (boom) { g.add(tube(T, M.chrome, V(0, top, 0.35), V(0, top + 0.4, -1.3), 0.018, 10, 'RIG_boom'), mesh(T, cyl(T, 0.1, 0.1, 0.2, 14), M.blackHardware, 0, top - 0.1, 0.38, 'RIG_counterweight')); m.position.set(0, top + 0.4, -1.3); m.rotation.x = -Math.PI / 2 + 0.5 + micTilt; }
  else { g.add(mesh(T, cyl(T, 0.045, 0.045, 0.12, 12), M.blackHardware, 0, top, 0, 'RIG_clip')); m.position.set(0, top + 0.05, -0.04); m.rotation.x = -0.15 + micTilt; }
  g.add(tube(T, M.cable, V(0, 0.05, -.12), V(0, top-.1, -.04), .009, 8, 'CABLE_mic'));
  g.add(m, anchor(T, 'MIC_clip', m.position.x, m.position.y + 0.3, m.position.z, { type: 'mic' }), anchor(T, 'CBL_OUT_xlr', 0, 0.05, -0.2, { kind: 'audio' }));
  return g;
}
export function micModel(T, s, f = 1) {
  const M = MATS(T); const id = s.iconId || ''; const root = new T.Group(); root.name = id;
  let g;
  if (/large|condenser-mic/.test(id)) g = micStand(T, M, { boom: true, mic: 'large' });
  else if (/small-condenser/.test(id)) g = micStand(T, M, { short: true, mic: 'small' });
  else if (/stereo/.test(id)) g = micStand(T, M, { boom: true, mic: 'stereo', micTilt: -0.2 });
  else if (/shotgun/.test(id)) g = micStand(T, M, { mic: 'shotgun' });
  else if (/ribbon/.test(id)) g = micStand(T, M, { mic: 'ribbon' });
  else if (/instrument|clip-on/.test(id)) g = micStand(T, M, { short: true, mic: 'small', boom: true });
  else if (/hanging/.test(id)) { g = new T.Group(); g.add(tube(T, M.cable, V(0, 8, 0), V(0, 6.2, 0), 0.01), mesh(T, cyl(T, 0.03, 0.03, 0.3), M.blackHardware, 0, 5.9, 0, 'MIC_body'), mesh(T, sph(T, 0.04), M.chrome, 0, 5.85, 0)); }
  else if (/headset/.test(id)) { g = new T.Group(); g.add(mesh(T, geo(T, 'hsarc', () => new T.TorusGeometry(0.4, 0.02, 8, 24, Math.PI)), M.blackHardware, 0, 1.6, 0, 'MIC_headband'), tube(T, M.blackHardware, V(0.4, 1.6, 0), V(0.5, 1.2, 0.3), 0.012), mesh(T, sph(T, 0.025), M.chrome, 0.5, 1.2, 0.3, 'MIC_capsule'), tube(T, M.chrome, V(0, 0.05, 0), V(0, 1.2, 0), 0.03), mesh(T, cyl(T, 0.4, 0.45, 0.06), M.rubber, 0, 0.03, 0)); }
  else if (/lavalier/.test(id)) { g = new T.Group(); g.add(mesh(T, cyl(T, 0.3, 0.35, 0.05), M.rubber, 0, 0.025, 0), mesh(T, sph(T, 0.025), M.chrome, 0, 0.08, 0, 'MIC_capsule'), tube(T, M.cable, V(0, 0.08, 0), V(0.4, 0.06, 0.3), 0.008)); }
  else if (/acoustic-pickup/.test(id)) { g = new T.Group(); g.add(mesh(T, cyl(T, 0.12, 0.12, 0.04), M.guitarBlack, 0, 0.5, 0, 'MIC_body'), tube(T, M.cable, V(0, 0.5, 0), V(0.3, 0.05, 0.3), 0.008), tripodBase(T, M, 0, 0, 0.5, 0.45), tube(T, M.chrome, V(0, 0.45, 0), V(0, 0.48, 0), 0.02)); }
  else g = micStand(T, M, { mic: 'handheld', boom: /boom/.test(id) });
  root.add(g);
  const model = fin(T, root, f, s);
  if (/hanging/.test(id)) {
    // The hanging microphone is suspended, so retain the modeled clearance.
    model.position.y = 0;
  }
  return model;
}

// Mixing console: sloped surface with channel strips of instanced faders and knobs, meter bridge, side cheeks, legs.
export function consoleModel(T, s, f = 1, { channels = 24, small = false } = {}) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'mixing-board';
  const w = small ? 1.6 : Math.max(3.5, Math.min(7, channels * 0.2 + 1.0)); const d = small ? 1.2 : 2.3; const hh = small ? 0.6 : 1.0;
  const body = mesh(T, box(T, w, hh, d), M.blackHardware, 0, small ? 2.4 : 2.1, 0, 'BODY_chassis');
  root.add(body);
  const sloped = mesh(T, box(T, w - 0.05, 0.08, d * 0.8), M.panelBlack, 0, (small ? 2.4 : 2.1) + hh / 2 + 0.02, d * 0.1, 'BODY_surface'); sloped.rotation.x = -0.12; root.add(sloped);
  root.add(mesh(T, box(T, w - 0.05, 0.3, 0.45), M.panelBlack, 0, (small ? 2.4 : 2.1) + hh / 2 + 0.2, -d / 2 + 0.2, 'BODY_meter_bridge'));
  const n = channels; const y0 = (small ? 2.4 : 2.1) + hh / 2 + 0.1;
  const faders = new T.InstancedMesh(geo(T, 'fader', () => new T.BoxGeometry(0.06, 0.04, 0.1)), M.keyWhite, n); faders.name = 'CTRL_faders';
  const slots = new T.InstancedMesh(geo(T, 'slot', () => new T.BoxGeometry(0.02, 0.01, 0.6)), M.rubber, n); slots.name = 'CTRL_fader_slots';
  const knobs = new T.InstancedMesh(geo(T, 'ck', () => new T.CylinderGeometry(0.035, 0.04, 0.04, 10)), M.knobCap, n * 4); knobs.name = 'CTRL_knobs';
  const meters = new T.InstancedMesh(geo(T, 'met', () => new T.BoxGeometry(0.05, 0.02, 0.22)), M.screen, n); meters.name = 'CTRL_meters';
  const m = new T.Matrix4(); const q = new T.Quaternion();
  for (let i = 0; i < n; i += 1) {
    const x = -w / 2 + 0.25 + (i / Math.max(1, n - 1)) * (w - 0.5);
    slots.setMatrixAt(i, m.compose(new T.Vector3(x, y0 + 0.01, d * 0.32), q, new T.Vector3(1, 1, 1)));
    faders.setMatrixAt(i, m.compose(new T.Vector3(x, y0 + 0.04, d * 0.32 + ((i * 7) % 5 - 2) * 0.07), q, new T.Vector3(1, 1, 1)));
    meters.setMatrixAt(i, m.compose(new T.Vector3(x, (small ? 2.4 : 2.1) + hh / 2 + 0.36, -d / 2 + 0.43), q, new T.Vector3(1, 1, 1)));
    for (let k = 0; k < 4; k += 1) knobs.setMatrixAt(i * 4 + k, m.compose(new T.Vector3(x, y0 + 0.03, d * 0.05 - k * 0.12 - 0.05), q, new T.Vector3(1, 1, 1)));
  }
  root.add(faders, slots, knobs, meters);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(tube(T, M.steelBrushed, V(sx * (w / 2 - 0.1), (small ? 2.4 : 2.1) - hh / 2, sz * (d / 2 - 0.1)), V(sx * (w / 2 - 0.1), 0.02, sz * (d / 2 - 0.1)), 0.04, 8, 'RIG_leg'));
  root.add(anchor(T, 'CBL_IN_snake', 0, (small ? 2.4 : 2.1) - 0.3, -d / 2 - 0.02, { kind: 'audio' }));
  return fin(T, root, f, s);
}

export function djModel(T, s, f = 1, kind = 'controller') {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'dj';
  const y = 2.6;
  const platter = (x, z, r = 0.4) => { const g = new T.Group(); g.add(mesh(T, cyl(T, r, r, 0.04, 28), M.silverPlate, x, y + 0.2, z, 'CTRL_platter'), mesh(T, cyl(T, r * 0.9, r * 0.9, 0.01, 28), M.rubber, x, y + 0.23, z), mesh(T, cyl(T, 0.1, 0.1, 0.015, 16), M.knobCap, x, y + 0.24, z)); return g; };
  if (kind === 'turntable') {
    root.add(mesh(T, box(T, 1.5, 0.22, 1.2), M.blackHardware, 0, y + 0.1, 0, 'BODY_deck'), platter(-0.15, 0, 0.45), tube(T, M.silverPlate, V(0.55, y + 0.3, -0.4), V(0.2, y + 0.3, 0.3), 0.012, 8, 'CTRL_tonearm'), mesh(T, box(T, 0.1, 0.05, 0.14), M.blackHardware, 0.2, y + 0.3, 0.3, 'CTRL_headshell'));
    root.add(mesh(T, cyl(T, 0.045, 0.045, 0.02, 12), M.knobCap, 0.55, y + 0.24, -0.4, 'CTRL_pivot'));
  } else if (kind === 'cdj') {
    root.add(mesh(T, box(T, 1.0, 0.2, 1.4), M.plasticBody, 0, y + 0.1, 0, 'BODY_deck'), platter(0, 0.25, 0.32), mesh(T, box(T, 0.8, 0.01, 0.4), M.screen, 0, y + 0.205, -0.45, 'CTRL_display'));
  } else {
    root.add(mesh(T, box(T, 2.2, 0.2, 1.2), M.plasticBody, 0, y + 0.1, 0, 'BODY_controller'), platter(-0.65, 0.15), platter(0.65, 0.15), mesh(T, box(T, 0.5, 0.02, 0.1), M.knobCap, 0, y + 0.22, 0.45, 'CTRL_crossfader'));
    for (let i = 0; i < 8; i += 1) root.add(mesh(T, cyl(T, 0.03, 0.03, 0.03, 10), M.knobCap, -0.3 + (i % 4) * 0.2, y + 0.22, -0.3 - Math.floor(i / 4) * 0.15, 'CTRL_knob'));
  }
  root.add(mesh(T, box(T, 3.0, 0.08, 1.8), M.woodPlain, 0, y - 0.05, 0, 'RIG_table_top'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) root.add(tube(T, M.steelBrushed, V(sx * 1.4, y - 0.08, sz * 0.8), V(sx * 1.4, 0.02, sz * 0.8), 0.04, 8, 'RIG_leg'));
  return fin(T, root, f, s);
}
export function laptopModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'laptop';
  root.add(mesh(T, box(T, 1.0, 0.04, 0.7), M.silverPlate, 0, 3.0, 0, 'BODY_base'), rot(mesh(T, box(T, 1.0, 0.68, 0.025), M.panelBlack, 0, 3.35, -0.35, 'BODY_lid'), -0.3));
  root.add(rot(mesh(T, box(T, 0.92, 0.6, 0.01), M.screen, 0, 3.35, -0.33), -0.3));
  root.add(tripodBase(T, M, 0, 0, 0.8, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 2.95, 0), 0.03));
  return fin(T, root, f, s);
}

// ── stage lights ──
export function lightModel(T, s, f = 1, kind = 'par') {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || kind;
  if (kind === 'par') {
    root.add(tripodBase(T, M, 0, 0, 1.2, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 5.5, 0), 0.04));
    const head = new T.Group(); head.position.y = 5.5; head.rotation.x = -0.7;
    head.add(rot(mesh(T, cyl(T, 0.3, 0.4, 0.8, 24), M.blackHardware, 0, 0, 0.2, 'BODY_can'), Math.PI / 2), rot(mesh(T, cyl(T, 0.38, 0.38, 0.03, 24), M.cymbalBell, 0, 0, 0.62, 'BODY_lens'), Math.PI / 2));
    for (const sx of [-1, 1]) head.add(mesh(T, box(T, 0.04, 0.7, 0.04), M.blackHardware, sx * 0.45, 0, 0.1, 'RIG_yoke'));
    root.add(head);
  } else if (kind === 'mover') {
    root.add(mesh(T, cyl(T, 0.5, 0.55, 0.3, 24), M.blackHardware, 0, 0.15, 0, 'BODY_base'));
    for (const sx of [-1, 1]) root.add(mesh(T, box(T, 0.1, 1.1, 0.2), M.blackHardware, sx * 0.45, 0.85, 0, 'BODY_arm'));
    const head = new T.Group(); head.position.y = 1.0; head.rotation.x = -0.5;
    head.add(rot(mesh(T, cyl(T, 0.4, 0.4, 0.9, 24), M.panelBlack, 0, 0, 0, 'BODY_head'), Math.PI / 2, 0, Math.PI / 2), rot(mesh(T, cyl(T, 0.3, 0.3, 0.04, 20), M.screen, 0, 0, 0.47, 'BODY_lens'), Math.PI / 2));
    root.add(head);
  } else if (kind === 'follow') {
    root.add(tripodBase(T, M, 0, 0, 1.3, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 4.6, 0), 0.05));
    const head = new T.Group(); head.position.y = 4.7; head.rotation.x = -0.45;
    head.add(rot(mesh(T, cyl(T, 0.45, 0.45, 2.0, 24), M.panelBlack, 0, 0, 0.5, 'BODY_barrel'), Math.PI / 2), rot(mesh(T, cyl(T, 0.42, 0.42, 0.05, 24), M.cymbalBell, 0, 0, 1.55, 'BODY_lens'), Math.PI / 2), mesh(T, box(T, 0.4, 0.08, 0.4), M.blackHardware, 0, 0.55, -0.2, 'CTRL_handle'));
    root.add(head);
  } else if (kind === 'ledbar') {
    const w = Math.max(2, s.w || 3);
    root.add(tripodBase(T, M, 0, 0, 1.0, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 4.4, 0), 0.03), mesh(T, box(T, w, 0.25, 0.3), M.panelBlack, 0, 4.45, 0, 'BODY_bar'));
    const leds = new T.InstancedMesh(geo(T, 'led', () => new T.BoxGeometry(0.08, 0.1, 0.02)), M.screen, 12); leds.name = 'BODY_leds';
    const m = new T.Matrix4(); for (let i = 0; i < 12; i += 1) leds.setMatrixAt(i, m.compose(new T.Vector3(-w / 2 + 0.2 + i * (w - 0.4) / 11, 4.45, 0.16), new T.Quaternion(), new T.Vector3(1, 1, 1)));
    root.add(leds);
  } else if (kind === 'haze') {
    root.add(mesh(T, box(T, 1.5, 0.9, 1.0), M.panelBlack, 0, 0.45, 0, 'BODY_case'), rot(mesh(T, cyl(T, 0.08, 0.1, 0.3, 14), M.silverPlate, 0.4, 0.95, 0.5, 'BODY_nozzle'), 0.4), mesh(T, box(T, 0.4, 0.02, 0.3), M.screen, -0.3, 0.91, 0, 'CTRL_display'));
    for (const sx of [-1, 1]) root.add(mesh(T, box(T, 0.04, 0.08, 0.3), M.silverPlate, sx * 0.76, 0.6, 0, 'HW_handle'));
  } else if (kind === 'projector') {
    root.add(tripodBase(T, M, 0, 0, 1.0, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 4.0, 0), 0.04), mesh(T, box(T, 1.3, 0.5, 1.0), M.keyWhite, 0, 4.25, 0, 'BODY_projector'), rot(mesh(T, cyl(T, 0.2, 0.22, 0.3, 20), M.blackHardware, 0, 4.25, 0.62, 'BODY_lens'), Math.PI / 2));
  }
  return fin(T, root, f, s);
}

export function podiumModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'conductor-podium';
  const w = Math.max(2, s.w || 3); const d = Math.max(2, s.d || 3);
  root.add(mesh(T, box(T, w, 0.8, d), M.deckPaint, 0, 0.4, 0, 'BODY_platform'), mesh(T, box(T, w - 0.1, 0.05, d - 0.1), M.carpet, 0, 0.82, 0, 'BODY_carpet'));
  for (const sx of [-1, 1]) root.add(tube(T, M.chrome, V(sx * (w / 2 - 0.1), 0.8, -d / 2 + 0.1), V(sx * (w / 2 - 0.1), 2.0, -d / 2 + 0.1), 0.025, 8, 'RIG_rail_post'));
  root.add(tube(T, M.chrome, V(-w / 2 + 0.1, 2.0, -d / 2 + 0.1), V(w / 2 - 0.1, 2.0, -d / 2 + 0.1), 0.025, 8, 'RIG_rail'));
  return fin(T, root, f, s);
}
export function drapeModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'drape';
  const w = Math.max(3, s.w || 10); const n = Math.max(8, Math.round(w / 0.45));
  for (const sx of [-1, 1]) root.add(tube(T, M.chrome, V(sx * w / 2, 0, 0), V(sx * w / 2, 8, 0), 0.04, 10, 'RIG_upright'), mesh(T, box(T, 0.5, 0.05, 1.0), M.blackHardware, sx * w / 2, 0.03, 0, 'RIG_base'));
  root.add(tube(T, M.chrome, V(-w / 2, 8, 0), V(w / 2, 8, 0), 0.03, 10, 'RIG_crossbar'));
  for (let i = 0; i < n; i += 1) root.add(mesh(T, box(T, w / n * 0.95, 7.7, 0.1), M.skirt, -w / 2 + (i + 0.5) * (w / n), 3.9, (i % 2 ? 0.07 : -0.07), 'BODY_pleat'));
  return fin(T, root, f, s);
}
export function cableRampModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'cable-ramp';
  const w = Math.max(2, s.w || 3); const d = Math.max(0.8, s.d || 1.2);
  root.add(mesh(T, box(T, w, 0.18, d), M.blackHardware, 0, 0.09, 0, 'BODY_ramp'), mesh(T, box(T, w * 0.96, 0.03, d * 0.45), M.hazard, 0, 0.19, 0, 'BODY_lid'));
  for (const sz of [-1, 1]) root.add(rot(mesh(T, box(T, w, 0.02, d * 0.3), M.gripTape, 0, 0.1, sz * d * 0.38, 'BODY_slope'), sz * 0.15));
  return fin(T, root, f, s);
}
export function powerModel(T, s, f = 1) {
  const M = MATS(T); const root = new T.Group(); root.name = s.iconId || 'power-strip';
  const w = /strip/.test(s.iconId) ? 1.6 : 1.2;
  root.add(mesh(T, box(T, w, 0.14, 0.3), M.guitarRed, 0, 0.07, 0, 'BODY_strip'));
  for (let i = 0; i < 6; i += 1) root.add(mesh(T, box(T, 0.1, 0.02, 0.1), M.panelBlack, -w / 2 + 0.15 + i * ((w - 0.3) / 5), 0.15, 0, 'HW_outlet'));
  root.add(tube(T, M.cable, V(w / 2, 0.07, 0), V(w / 2 + 0.8, 0.03, 0.3), 0.02));
  return fin(T, root, f, s);
}
