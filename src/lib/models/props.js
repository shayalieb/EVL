// Small gear and accessories from the production icon sheet: hand percussion, pedals and pads, device boxes, cases,
// wind and brass accessories, stands, cables, tape, cameras. Each is a short parametric build in feet on the floor.
import { MATS } from './materials.js';
import { geo, mesh, tube, anchor, finishAsset, lathe, tripodBase } from './assetKit.js';
import { pedal } from './keyboardDoubleStack.js';

const V = (x, y, z) => [x, y, z];
const box = (T, w, h, d) => geo(T, `b${w}|${h}|${d}`, () => new T.BoxGeometry(w, h, d));
const cyl = (T, r0, r1, h, seg = 16) => geo(T, `c${r0}|${r1}|${h}|${seg}`, () => new T.CylinderGeometry(r0, r1, h, seg));
const sph = (T, r) => geo(T, `s${r}`, () => new T.SphereGeometry(r, 16, 12));
const rotated = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };

// A small percussion table with a cloth; items sit on top at y = 2.6.
function table(T, M, w = 2.2, d = 1.4) {
  const g = new T.Group(); g.name = 'RIG_table';
  g.add(mesh(T, box(T, w, 0.08, d), M.woodPlain, 0, 2.5, 0, 'BODY_tabletop'), mesh(T, box(T, w + 0.04, 0.5, 0.02), M.skirt, 0, 2.2, d / 2 + 0.01, 'BODY_cloth'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(tube(T, M.steelBrushed, V(sx * (w / 2 - 0.1), 2.46, sz * (d / 2 - 0.1)), V(sx * (w / 2 - 0.05), 0.02, sz * (d / 2 - 0.05)), 0.03, 8, 'RIG_leg'));
  return g;
}
const TOP = 2.54;

// ── small hand percussion ──
const hand = {
  cowbell: (T, M) => { const g = new T.Group(); g.add(mesh(T, lathe(T, [[0.22, 0], [0.18, 0.3], [0.1, 0.5]], 4), M.copper, 0, TOP, 0, 'BODY_cowbell')); return g; },
  woodblock: (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 0.7, 0.3, 0.3), M.woodMaple, 0, TOP + 0.15, 0, 'BODY_block'), mesh(T, box(T, 0.5, 0.03, 0.05), M.guitarBlack, 0, TOP + 0.3, 0.1)); return g; },
  shaker: (T, M) => { const g = new T.Group(); g.add(rotated(mesh(T, cyl(T, 0.1, 0.1, 0.6), M.silverPlate, 0, TOP + 0.12, 0, 'BODY_shaker'), 0, 0, Math.PI / 2), mesh(T, sph(T, 0.1), M.silverPlate, -0.3, TOP + 0.12, 0), mesh(T, sph(T, 0.1), M.silverPlate, 0.3, TOP + 0.12, 0)); return g; },
  maraca: (T, M, x = 0) => { const g = new T.Group(); g.add(mesh(T, sph(T, 0.18), M.guitarRed, x, TOP + 0.25, 0, 'BODY_maraca'), mesh(T, cyl(T, 0.03, 0.04, 0.35), M.woodMaple, x, TOP + 0.1, 0.02)); return g; },
  triangle: (T, M) => { const g = new T.Group(); g.position.y = TOP + 0.8; for (const [a, b] of [[[-0.3, 0], [0.3, 0]], [[0.3, 0], [0, -0.5]], [[0, -0.5], [-0.3, 0]]]) g.add(tube(T, M.silverPlate, V(a[0], a[1], 0), V(b[0], b[1], 0), 0.012, 6, 'BODY_triangle')); g.add(tube(T, M.string, V(0, 0, 0), V(0, 0.2, 0), 0.004, 4)); return g; },
  claves: (T, M) => { const g = new T.Group(); for (const x of [-0.15, 0.15]) g.add(rotated(mesh(T, cyl(T, 0.03, 0.03, 0.6, 10), M.woodDark, x, TOP + 0.05, 0.05 * x * 10, 'BODY_clave'), 0, 0, Math.PI / 2)); return g; },
  castanets: (T, M) => { const g = new T.Group(); for (const x of [-0.14, 0.14]) { const c = mesh(T, sph(T, 0.1), M.woodDark, x, TOP + 0.07, 0, 'BODY_castanet'); c.scale.set(1, 0.6, 0.8); g.add(c, mesh(T, sph(T, 0.025), M.guitarRed, x, TOP + 0.16, 0)); } return g; },
  guiro: (T, M) => { const g = new T.Group(); g.add(rotated(mesh(T, cyl(T, 0.13, 0.13, 1.0, 14), M.woodMaple, 0, TOP + 0.14, 0, 'BODY_guiro'), 0, 0, Math.PI / 2)); for (let i = 0; i < 12; i += 1) g.add(mesh(T, box(T, 0.018, 0.015, 0.2), M.woodDark, -0.4 + i * 0.07, TOP + 0.27, 0)); return g; },
  agogo: (T, M) => { const g = new T.Group(); for (const [x, h] of [[-0.14, 0.45], [0.14, 0.35]]) g.add(mesh(T, lathe(T, [[0.12, 0], [0.04, h]], 14), M.copper, x, TOP, 0, 'BODY_agogo')); g.add(tube(T, M.copper, V(-0.14, TOP + 0.42, 0), V(0.14, TOP + 0.32, 0), 0.015)); return g; },
  tambourine: (T, M) => { const g = new T.Group(); g.add(rotated(mesh(T, geo(T, 'ttor', () => new T.TorusGeometry(0.3, 0.035, 8, 24)), M.woodMaple, 0, TOP + 0.05, 0, 'BODY_frame'), Math.PI / 2)); for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; g.add(mesh(T, cyl(T, 0.05, 0.05, 0.01, 8), M.silverPlate, Math.cos(a) * 0.3, TOP + 0.08, Math.sin(a) * 0.3, 'HW_jingle')); } return g; },
};
function percTable(T, M, kinds) {
  const g = table(T, M, Math.max(1.6, kinds.length * 0.7 + 0.8), 1.2);
  kinds.forEach((k, i) => { const item = hand[k](T, M, 0); item.position.x = (i - (kinds.length - 1) / 2) * 0.7; g.add(item); });
  return g;
}
const stickBundle = (T, M, n = 6) => { const g = new T.Group(); g.name = 'BODY_sticks'; for (let i = 0; i < n; i += 1) g.add(tube(T, M.woodPlain, V(-0.15 + i * 0.06, 0.05, 0), V(-0.12 + i * 0.06, 1.3, 0.04 * (i % 2)), 0.018, 8)); return g; };

// ── devices: a generic rack/floor unit ──
function device(T, M, { w = 1.0, h = 0.25, d = 0.8, knobs = 6, screen = false, pads = 0, color = 'plasticBody', lift = 0, feet = true }) {
  const g = new T.Group(); g.position.y = lift;
  g.add(mesh(T, box(T, w, h, d), M[color], 0, h / 2, 0, 'BODY_case'), mesh(T, box(T, w - 0.06, 0.012, d * 0.4), M.panelBlack, 0, h + 0.006, d * 0.25, 'BODY_panel'));
  for (let i = 0; i < knobs; i += 1) g.add(mesh(T, cyl(T, 0.035, 0.04, 0.04, 12), M.knobCap, -w / 2 + 0.2 + (i / Math.max(1, knobs - 1)) * (w - 0.4), h + 0.02, d * 0.3, 'CTRL_knob'));
  if (screen) g.add(mesh(T, box(T, w * 0.3, 0.01, d * 0.2), M.screen, w * 0.25, h + 0.015, -d * 0.15, 'CTRL_display'));
  for (let i = 0; i < pads; i += 1) g.add(mesh(T, box(T, 0.28, 0.03, 0.28), M.rubber, -w / 2 + 0.3 + (i % 4) * 0.34, h + 0.015, -d / 2 + 0.3 + Math.floor(i / 4) * 0.34, 'CTRL_pad'));
  if (feet) for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(T, cyl(T, 0.04, 0.04, 0.03, 8), M.rubber, sx * (w / 2 - 0.08), -0.01, sz * (d / 2 - 0.08)));
  g.add(anchor(T, 'CBL_OUT_jack', w / 2 - 0.1, h / 2, -d / 2, { kind: 'audio' }), anchor(T, 'PWR_IN', -w / 2 + 0.1, h / 2, -d / 2, { kind: 'power' }));
  return g;
}
const rackUnits = (T, M, n = 4, w = 1.6, h = 1.8) => { const g = new T.Group(); g.add(mesh(T, box(T, w, h, 1.2), M.blackHardware, 0, h / 2, 0, 'BODY_rack')); for (let i = 0; i < n; i += 1) { g.add(mesh(T, box(T, w - 0.15, h / n - 0.1, 0.02), M.aluminium, 0, 0.12 + i * (h - 0.2) / n + (h / n - 0.1) / 2, 0.61, 'BODY_rack_unit')); for (const sx of [-1, 1]) g.add(mesh(T, sph(T, 0.025), M.knobCap, sx * (w / 2 - 0.1), 0.12 + i * (h - 0.2) / n + (h / n - 0.1) / 2, 0.62)); } for (const sx of [-1, 1]) g.add(mesh(T, box(T, 0.02, 0.03, 0.02), M.rubber, sx * w / 2, 0, 0)); return g; };
const caseHard = (T, M, { w, h, d, color = 'blackHardware', handles = true, latches = 2, rack = false }) => { const g = new T.Group(); g.add(mesh(T, box(T, w, h, d), M[color], 0, h / 2, 0, 'BODY_case')); for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) g.add(mesh(T, sph(T, 0.04), M.silverPlate, sx * w / 2, sy ? h : 0.0, sz * d / 2, 'HW_corner')); for (let i = 0; i < latches; i += 1) g.add(mesh(T, box(T, 0.12, 0.07, 0.02), M.silverPlate, -w / 2 + (i + 0.5) * (w / latches), h * 0.75, d / 2 + 0.01, 'HW_latch')); if (handles) for (const sx of [-1, 1]) g.add(mesh(T, box(T, 0.04, 0.08, 0.25), M.silverPlate, sx * (w / 2 + 0.02), h * 0.6, 0, 'HW_handle')); if (rack) for (let i = 0; i < 4; i += 1) g.add(mesh(T, box(T, w - 0.2, h / 4 - 0.05, 0.02), M.aluminium, 0, 0.15 + i * (h - 0.2) / 4 + 0.1, d / 2 + 0.01, 'BODY_rack_unit')); return g; };
const stand = (T, M, { h = 3.4, top, spread = 0.75 }) => { const g = new T.Group(); g.add(tripodBase(T, M, 0, 0, spread, 0.9), tube(T, M.chrome, V(0, 0.9, 0), V(0, h, 0), 0.02, 10, 'RIG_pole')); if (top) { const t = top(T, M, h); if (t) g.add(t); } return g; };
const desk = (T, M, h, w = 1.5, dd = 1.0) => { const d = mesh(T, box(T, w, dd, 0.02), M.blackHardware, 0, h + 0.3, 0, 'BODY_desk'); d.rotation.x = -0.25; const g = new T.Group(); g.add(d, mesh(T, box(T, w, 0.07, 0.1), M.blackHardware, 0, h - 0.18, 0.12, 'BODY_desk_lip')); return g; };
const coil = (T, M, color = 'cable', r = 0.45) => { const g = new T.Group(); for (let i = 0; i < 5; i += 1) g.add(rotated(mesh(T, geo(T, `coil${r}`, () => new T.TorusGeometry(r, 0.025, 8, 28)), M[color], 0, 0.04 + i * 0.045, 0, 'CABLE_coil'), Math.PI / 2)); return g; };
const roll = (T, M, color, r = 0.28, h = 0.2) => { const g = new T.Group(); g.add(mesh(T, geo(T, `roll${r}|${h}`, () => new T.TorusGeometry(r, h / 2, 8, 28)), M[color], 0, h / 2, 0, 'BODY_tape_roll').rotateX(Math.PI / 2), mesh(T, cyl(T, r - h * 0.5, r - h * 0.5, h * 0.9, 20), M.panelBlack, 0, h / 2, 0)); return g; };

// ── the table of kinds ──
export const PROPS = [
  [/^(cowbell|cowbell-rack)$/, (T, M) => percTable(T, M, ['cowbell', 'cowbell'])], [/^wood-block$|^temple-blocks$|^slapstick$/, (T, M) => percTable(T, M, ['woodblock', 'woodblock'])],
  [/^(shaker|shaker-pair|shaker-tube|gourd-rattle|shekere|cabasa)$/, (T, M) => percTable(T, M, ['shaker', 'shaker'])], [/^(maracas|maracas-pair)$/, (T, M) => percTable(T, M, ['maraca', 'maraca'])],
  [/^(triangle|triangle-beater|bar-chimes|mark-tree|finger-cymbals|hand-cymbals)$/, (T, M) => percTable(T, M, ['triangle'])], [/^claves$/, (T, M) => percTable(T, M, ['claves'])], [/^castanets$/, (T, M) => percTable(T, M, ['castanets'])],
  [/^guiro$/, (T, M) => percTable(T, M, ['guiro'])], [/^agogo-bells$/, (T, M) => percTable(T, M, ['agogo'])], [/^mallet-beater$|^stick-bag$|^stick-rack$/, (T, M) => { const g = stand(T, M, { h: 0.2 }); g.add(stickBundle(T, M)); return g; }],
  [/^drum-rug$|^stage-rug$/, (T, M, s) => { const g = new T.Group(); g.add(mesh(T, box(T, s.w || 6, 0.03, s.d || 5), M.carpet, 0, 0.015, 0, 'BODY_rug'), mesh(T, box(T, (s.w || 6) - 0.4, 0.035, (s.d || 5) - 0.4), M.deckPaint, 0, 0.018, 0, 'BODY_rug_inlay')); return g; }],
  [/^(bass-drum-pedal|double-bass-pedal)$/, (T, M) => { const g = new T.Group(); g.add(pedal(T, M, 0, 0, 'kick_pedal', true)); return g; }], [/^sustain-pedal$/, (T, M) => pedal(T, M, 0, 0, 'sustain')],
  [/^(sample-pad|octapad|practice-pad)$/, (T, M, s) => device(T, M, { w: /octa/.test(s.iconId) ? 1.8 : 1.3, h: 0.2, d: 1.2, knobs: 0, pads: /practice/.test(s.iconId) ? 1 : 8, screen: !/practice/.test(s.iconId) })],
  [/^drum-machine$/, (T, M) => device(T, M, { w: 1.2, h: 0.2, d: 0.9, knobs: 8, pads: 8, screen: true })],
  [/^drum-shield$/, (T, M, s) => { const g = new T.Group(); const w = Math.max(3, s.w || 6); for (let i = 0; i < 3; i += 1) { const p = mesh(T, box(T, w / 3 - 0.05, 2.8, 0.04), new T.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.35, roughness: 0.05 }), -w / 3 + i * (w / 3), 1.4, 0 + (i === 1 ? 0 : 0.3) * (i === 0 ? 1 : 1), 'BODY_panel'); p.rotation.y = (i - 1) * -0.6; g.add(p); g.add(mesh(T, box(T, 0.05, 2.8, 0.05), M.steelBrushed, p.position.x - w / 6, 1.4, p.position.z)); } return g; }],
  [/^keyboard-stand-(x|double|lift)$/, (T, M, s) => { const g = new T.Group(); const w = /double/.test(s.iconId) ? 4.4 : 3.8; for (const sx of [-1, 1]) { g.add(tube(T, M.steelBrushed, V(sx * w * 0.38, 0.05, -0.8), V(sx * w * 0.38, 2.75, 0.4), 0.028), tube(T, M.steelBrushed, V(sx * w * 0.38, 0.05, 0.8), V(sx * w * 0.38, 2.75, -0.4), 0.028)); } g.add(tube(T, M.steelBrushed, V(-w * 0.38, 2.82, 0), V(w * 0.38, 2.82, 0), 0.02)); if (/double/.test(s.iconId)) g.add(tube(T, M.steelBrushed, V(-w * 0.38, 3.9, 0), V(w * 0.38, 3.9, 0), 0.02)); return g; }],
  [/^(melodica|harmonica|stomp-pedals)$/, (T, M) => device(T, M, { w: 1.4, h: 0.12, d: 0.35, knobs: 0, pads: 0 })],
  [/^(laptop-keys|tablet|tablet-stand|tablet-mount)$/, (T, M) => { const g = stand(T, M, { h: 3.2, top: (TT, MM, h) => { const t = new TT.Group(); t.position.y = h; t.add(rotated(mesh(TT, box(TT, 0.9, 0.7, 0.03), MM.panelBlack, 0, 0.35, 0, 'BODY_tablet'), -0.3), rotated(mesh(TT, box(TT, 0.8, 0.6, 0.01), MM.screen, 0, 0.35, 0.02), -0.3)); return t; } }); return g; }],
  [/^(keyboard-monitor|keyboard-amp-cabinet|keyboard-combo-amp)$/, (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 1.2, 1.5, 0.9), M.tolex, 0, 0.75, 0, 'BODY_cab'), mesh(T, box(T, 1.1, 1.3, 0.02), M.grille, 0, 0.75, 0.46), mesh(T, box(T, 1.0, 0.08, 0.5), M.aluminium, 0, 1.52, 0)); return g; }],
  [/^(preamp-unit|amp-controller|multi-effects|amp-modeler-floor)$/, (T, M, s) => device(T, M, { w: /multi/.test(s.iconId) ? 2.0 : 1.3, h: 0.2, d: 0.9, knobs: 8, screen: /multi|modeler/.test(s.iconId), pads: 0 })],
  [/^(amp-power-rack|rack-case|wireless-rx-rack)$/, (T, M) => rackUnits(T, M, 5)], [/^(power-case|power-distro|quad-box)$/, (T, M) => { const g = caseHard(T, M, { w: 1.6, h: 1.0, d: 1.0, color: 'guitarRed' }); return g; }],
  [/^(flight-case|road-case)$/, (T, M) => caseHard(T, M, { w: 3.0, h: 2.2, d: 2.0, latches: 3 })], [/^cooler-box$/, (T, M) => caseHard(T, M, { w: 1.7, h: 1.2, d: 1.0, color: 'guitarBlue', latches: 2 })],
  [/^(amp-cable-coil|cable-coil-xlr)$/, (T, M) => coil(T, M)], [/^cable-xlr$/, (T, M) => { const g = coil(T, M, 'cable', 0.3); g.add(mesh(T, cyl(T, 0.03, 0.03, 0.15), M.silverPlate, 0.4, 0.05, 0)); return g; }],
  [/^amp-power-brick$/, (T, M) => device(T, M, { w: 0.9, h: 0.3, d: 0.5, knobs: 0, color: 'blackHardware' })], [/^mixer-small$/, (T, M) => device(T, M, { w: 1.4, h: 0.25, d: 1.1, knobs: 10, color: 'plasticBody' })],
  [/^audio-splitter$/, (T, M) => caseHard(T, M, { w: 1.5, h: 0.8, d: 0.9, latches: 0, handles: false, color: 'steelBrushed' })], [/^iem-bodypack$/, (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 0.28, 0.45, 0.1), M.plasticBody, 0, 0.25, 0, 'BODY_pack'), mesh(T, box(T, 0.18, 0.12, 0.01), M.screen, 0, 0.35, 0.055), tube(T, M.blackHardware, V(0, 0.48, 0), V(0, 0.9, 0), 0.01)); return g; }],
  [/^tv-screen$/, (T, M, s) => { const g = new T.Group(); const w = Math.max(2.5, s.w || 3.5); g.add(mesh(T, box(T, w, w * 0.56, 0.1), M.panelBlack, 0, 3.0, 0, 'BODY_tv'), mesh(T, box(T, w - 0.1, w * 0.56 - 0.1, 0.01), M.screen, 0, 3.0, 0.055, 'BODY_screen')); g.add(tripodBase(T, M, 0, 0, 1.0, 1.0), tube(T, M.blackHardware, V(0, 1.0, 0), V(0, 2.7, 0), 0.04)); return g; }],
  [/^(music-stand-wide|conductor-stand|brass-music-stand)$/, (T, M, s) => stand(T, M, { h: 3.4, top: (TT, MM, h) => { const t = desk(TT, MM, h, /wide|conductor/.test(s.iconId) ? 2.2 : 1.3, 0.9); return t; } })],
  [/^light-stand$/, (T, M) => stand(T, M, { h: 6.5, top: (TT, MM, h) => { const t = new TT.Group(); t.add(mesh(TT, cyl(TT, 0.25, 0.3, 0.6), MM.blackHardware, 0, h + 0.3, 0.1, 'BODY_light')); return t; } })],
  [/^tripod$/, (T, M) => stand(T, M, { h: 4.5 })], [/^video-camera$/, (T, M) => { const g = stand(T, M, { h: 4.5, top: (TT, MM, h) => { const t = new TT.Group(); t.position.y = h; t.add(mesh(TT, box(TT, 0.5, 0.45, 0.9), MM.plasticBody, 0, 0.3, 0, 'BODY_camera'), rotated(mesh(TT, cyl(TT, 0.18, 0.18, 0.5), MM.blackHardware, 0, 0.3, 0.7, 'BODY_lens'), Math.PI / 2)); return t; } }); return g; }],
  [/^score-cabinet$/, (T, M) => { const g = new T.Group(); g.add(mesh(T, box(T, 2.0, 3.6, 1.3), M.woodDark, 0, 1.8, 0, 'BODY_cabinet')); for (let i = 0; i < 4; i += 1) g.add(mesh(T, box(T, 1.8, 0.7, 0.03), M.woodMaple, 0, 0.5 + i * 0.85, 0.67), mesh(T, box(T, 0.4, 0.04, 0.05), M.silverPlate, 0, 0.55 + i * 0.85, 0.7)); return g; }],
  [/^floor-fan$/, (T, M) => { const g = new T.Group(); g.add(mesh(T, cyl(T, 0.5, 0.5, 0.1, 24), M.blackHardware, 0, 0.05, 0), tube(T, M.blackHardware, V(0, 0.1, 0), V(0, 1.3, 0), 0.04)); const head = new T.Group(); head.position.set(0, 1.5, 0); head.add(rotated(mesh(T, geo(T, 'fanr', () => new T.TorusGeometry(0.55, 0.025, 8, 32)), M.steelBrushed, 0, 0, 0, 'BODY_fan_guard'), 0, 0, 0), rotated(mesh(T, cyl(T, 0.08, 0.08, 0.2), M.blackHardware, 0, 0, -0.05), Math.PI / 2)); for (let i = 0; i < 3; i += 1) head.add(rotated(mesh(T, box(T, 0.5, 0.18, 0.015), M.knobCap, 0, 0, 0.02, 'BODY_blade'), 0, 0, (i / 3) * Math.PI * 2 + 0.3).translateX(0.26)); g.add(head); return g; }],
  [/^wall-clock$/, (T, M) => stand(T, M, { h: 3.0, top: (TT, MM, h) => { const t = new TT.Group(); t.add(rotated(mesh(TT, cyl(TT, 0.4, 0.4, 0.08, 28), MM.blackHardware, 0, h + 0.4, 0, 'BODY_clock'), Math.PI / 2), rotated(mesh(TT, cyl(TT, 0.36, 0.36, 0.09, 28), MM.keyWhite, 0, h + 0.4, 0.005), Math.PI / 2)); return t; } })],
  [/^(gaffer-tape|tape-roll)$/, (T, M) => roll(T, M, 'knobCap')], [/^hazard-tape$/, (T, M) => roll(T, M, 'hazard')], [/^air-horn$/, (T, M) => { const g = new T.Group(); g.add(mesh(T, cyl(T, 0.09, 0.09, 0.5), M.guitarRed, 0, 0.25, 0, 'BODY_can'), mesh(T, lathe(T, [[0.02, 0], [0.18, 0.3]], 14), M.silverPlate, 0, 0.5, 0, 'BODY_horn')); return g; }],
  // strings and winds accessories
  [/^(instrument-stand|multi-stand|clarinet-stand|flute-peg|wind-peg-multi|horn-stand|brass-tripod|horn-stand-bell)$/, (T, M, s) => { const g = stand(T, M, { h: 1.2 }); const n = /multi|peg-multi/.test(s.iconId) ? 3 : 1; for (let i = 0; i < n; i += 1) g.add(tube(T, M.rubber, V((i - (n - 1) / 2) * 0.5, 1.15, 0), V((i - (n - 1) / 2) * 0.5, 1.6, 0), 0.025)); return g; }],
  [/^(wind-case-open|brass-case|reed-case|brass-gig-bag)$/, (T, M, s) => { const g = caseHard(T, M, { w: /reed/.test(s.iconId) ? 0.5 : 3.2, h: 0.5, d: /reed/.test(s.iconId) ? 0.3 : 1.0, color: /bag/.test(s.iconId) ? 'panelBlack' : 'blackHardware', latches: 2 }); g.add(mesh(T, box(T, /reed/.test(s.iconId) ? 0.4 : 3.0, 0.03, /reed/.test(s.iconId) ? 0.2 : 0.85), M.guitarRed, 0, 0.5, 0, 'BODY_lining')); return g; }],
  [/^(mouthpiece|mute-.*|trombone-mute|mute-pair|brass-cleaner|neck-strap|swab|reed-pad|wind-mic-clip|brass-clip-mic)$/, (T, M, s) => { const g = new T.Group(); g.add(table(T, M, 1.2, 0.8)); const n = /pair/.test(s.iconId) ? 2 : 1; for (let i = 0; i < n; i += 1) g.add(mesh(T, lathe(T, [[0.06, 0], [0.12, 0.2], [0.03, 0.32]], 14), M.silverPlate, (i - (n - 1) / 2) * 0.35, TOP, 0, 'BODY_accessory')); return g; }],
  [/^(brass-bell-mic|brass-bell-mic-2)$/, (T, M) => { const g = stand(T, M, { h: 3.0, top: (TT, MM, h) => { const t = new TT.Group(); t.add(tube(TT, MM.chrome, V(0, h, 0), V(0.5, h + 0.3, 0.3), 0.015), mesh(TT, sph(TT, 0.07), MM.guitarBlack, 0.5, h + 0.3, 0.3, 'MIC_body')); return t; } }); return g; }],
  [/^horn-pair$/, (T, M) => { const g = new T.Group(); for (const x of [-0.6, 0.6]) { const h = stand(T, M, { h: 1.2 }); h.position.x = x; g.add(h); } return g; }],
  [/^(bagpipes|panpipes|tin-whistle|recorder|ocarina)$/, (T, M, s) => {
    const g = new T.Group();
    if (/bagpipes/.test(s.iconId)) { g.add(mesh(T, sph(T, 0.5), M.guitarRed, 0, 1.7, 0, 'BODY_bag'), tube(T, M.woodDark, V(0, 2.1, 0), V(0, 3.4, -0.1), 0.04), tube(T, M.woodDark, V(0.2, 2.0, 0), V(0.5, 3.0, 0), 0.04), tube(T, M.woodDark, V(-0.2, 2.0, 0), V(-0.5, 3.0, 0), 0.04), g.add(tripodBase(T, M, 0, 0, 0.8, 0.9)) && tube(T, M.chrome, V(0, 0.9, 0), V(0, 1.3, 0), 0.025)); }
    else if (/panpipes/.test(s.iconId)) { const p = stand(T, M, { h: 1.0 }); for (let i = 0; i < 10; i += 1) p.add(mesh(T, cyl(T, 0.03, 0.03, 0.9 - i * 0.07, 10), M.woodMaple, -0.3 + i * 0.065, 1.3 + (0.9 - i * 0.07) / 2, 0, 'BODY_pipe')); return p; }
    else { const p = stand(T, M, { h: 1.0 }); p.add(mesh(T, cyl(T, 0.03, 0.03, /ocarina/.test(s.iconId) ? 0.15 : 1.0, 12), /tin/.test(s.iconId) ? M.silverPlate : M.woodMaple, 0, 1.6, 0, 'BODY_tube')); return p; }
    return g;
  }],
];

export function propModel(T, s, f = 1) {
  const M = MATS(T); const id = s.iconId || '';
  const hit = PROPS.find(([re, fn]) => fn && re.test(id));
  if (!hit) return null;
  const root = new T.Group(); root.name = id;
  root.add(hit[1](T, M, s));
  return finishAsset(T, root, f, { footprint: { w: s.w, d: s.d, h: s.h } });
}
