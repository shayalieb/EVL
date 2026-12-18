// Procedural 3D models of the gear on a stage plot, built from simple shapes (no model files to download).
// Each builder returns a group centred on the item's footprint, sitting on y = 0, with its front toward +z (the
// audience). Sizes are written in feet and scaled by `f` (scene units per foot), so a plot in metres works too.

import { PRODUCTION_ICONS } from './canvasEngine/productionIconArtwork.js';
import { paLayout, normalizePa, hungLineCabinets, curveAngle } from './stagePlotPa.js';
import { ledSpec } from './stagePlotLed.js';
import { trussLayout } from './stagePlotTruss.js';
import { HANG_ITEMS } from './stagePlotHangs.js';
import { micModel, consoleModel, djModel, laptopModel, lightModel, podiumModel, drapeModel, cableRampModel, powerModel } from './models/audioLights.js';
import { propModel } from './models/props.js';
import { catalogEquipment } from './models/catalogEquipment.js';
import { riserModel, stepsModel, rampModel, barricadeModel, choirRiserModel, chairModel, stoolModel, benchModel, lecternModel, stageBoxModel } from './models/staging.js';
import { singleDrum, hiHatModel, cymbalStandModel, throneModel, congaModel, bongoModel, timpaniModel, cajonModel, djembeModel, tambourineModel, malletModel } from './models/percussion.js';
import { keyboardModel, pianoModel, organModel, accordionModel } from './models/keys.js';
import { trumpetModel, tromboneModel, tubaModel, frenchHornModel, saxModel, woodwindModel } from './models/winds.js';
import { guitarModel, banjoModel, bowedModel, harpModel, pedalSteelModel } from './models/strings.js';
import { drumKit } from './models/drumKit.js';
import { ampModel, diBoxModel, boomStandModel, musicStandModel } from './models/backline.js';
import { keyboardDoubleStack } from './models/keyboardDoubleStack.js';
import { buildPaSheetModel, subCabinet, lineModule, topCabinet, ampCabinet, wedgeMonitor, windInstrument } from './stagePlotPaModels.js';

const C = { black: '#1f2937', ink: '#111827', grille: '#4b5563', chrome: '#cbd5e1', steel: '#94a3b8', wood: '#a16207', walnut: '#78350f', red: '#b91c1c', blue: '#1d4ed8', brass: '#d4a017', white: '#f8fafc', cream: '#fef3c7', screen: '#1e3a8a', green: '#15803d' };

function kit(T, f) {
  const mats = {};
  const mat = (color, extra = {}) => { const key = color + JSON.stringify(extra); if (!mats[key]) mats[key] = new T.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...extra }); return mats[key]; };
  const group = new T.Group();
  const add = (geometry, color, x, y, z, rot, extra) => { const mesh = new T.Mesh(geometry, mat(color, extra)); mesh.position.set(x * f, y * f, z * f); if (rot) mesh.rotation.set(...rot); group.add(mesh); return mesh; };
  const box = (w, h, d, color, x, y, z, rot) => add(new T.BoxGeometry(w * f, h * f, d * f), color, x, y + h / 2, z, rot);
  const cyl = (rt, rb, h, color, x, y, z, rot, seg = 24, extra) => add(new T.CylinderGeometry(rt * f, rb * f, h * f, seg), color, x, y + h / 2, z, rot, extra);
  const disc = (r, thick, color, x, y, z, rot) => cyl(r, r, thick, color, x, y - thick / 2, z, rot, 28);
  const sphere = (r, color, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = add(new T.SphereGeometry(r * f, 20, 14), color, x, y, z); m.scale.set(sx, sy, sz); return m; };
  const pole = (x, z, h, color = C.chrome, r = 0.04) => cyl(r, r, h, color, x, 0, z, null, 8);
  const tripod = (x, z, spread = 0.7) => { for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2; const leg = box(0.05, 0.05, spread, C.black, x + Math.sin(a) * spread * 0.45, 0.05, z + Math.cos(a) * spread * 0.45); leg.rotation.y = a; } };
  const stand = (x, z, h) => { tripod(x, z); pole(x, z, h); };
  return { T, f, group, mat, add, box, cyl, disc, sphere, pole, stand, tripod };
}

// One thing hung from a truss, under the bottom chord (`h.y`), turned by `h.yaw`, front toward +z of its own frame.
function buildHung(k, h) {
  const { T, f } = k;
  const spec = HANG_ITEMS[h.kind];
  if (!spec) return;
  const g = new T.Group();
  g.position.set(h.x * f, h.y * f, h.z * f);
  g.rotation.y = h.yaw || 0;
  const std = (color, extra) => k.mat(color, extra);
  const glow = (color) => new T.MeshBasicMaterial({ color });
  const box = (w, hh, d, material, x, y, z, rot) => { const m = new T.Mesh(new T.BoxGeometry(w * f, hh * f, d * f), material); m.position.set(x * f, y * f, z * f); if (rot) m.rotation.set(...rot); g.add(m); return m; };
  const cyl = (rTop, rBottom, len, material, x, y, z, rot) => { const m = new T.Mesh(new T.CylinderGeometry(rTop * f, rBottom * f, len * f, 18), material); m.position.set(x * f, y * f, z * f); if (rot) m.rotation.set(...rot); g.add(m); return m; };
  const body = std(spec.color);
  const clamp = () => box(0.3, 0.12, 0.3, std('#94a3b8'), 0, -0.06, 0);
  const tilt = 0.6; // lights point down toward the stage
  const aimed = (length, radius, y, material = body, lens = '#fde68a') => {
    // A can whose axis points forward and down, hung from a short yoke.
    const rot = [Math.PI / 2 + tilt, 0, 0];
    cyl(radius, radius * 1.05, length, material, 0, y, (length / 2) * Math.cos(tilt) * 0.9, rot);
    cyl(radius * 0.92, radius * 0.92, 0.03, glow(lens), 0, y - length * 0.5 * Math.sin(tilt), length * Math.cos(tilt) * 0.95, rot);
  };
  clamp();
  switch (h.kind) {
    case 'par-led': case 'par64': box(0.05, 0.5, 0.05, std('#94a3b8'), -0.4, -0.3, 0); box(0.05, 0.5, 0.05, std('#94a3b8'), 0.4, -0.3, 0); aimed(spec.d, spec.w / 2, -0.55, body, h.kind === 'par-led' ? '#a5b4fc' : '#fde68a'); break;
    case 'ers': case 'fresnel': box(0.05, 0.5, 0.05, std('#94a3b8'), -0.4, -0.3, 0); box(0.05, 0.5, 0.05, std('#94a3b8'), 0.4, -0.3, 0); aimed(spec.d, h.kind === 'ers' ? 0.28 : 0.4, -0.55, body, '#fef9c3'); break;
    case 'mover-spot': case 'mover-wash': case 'mover-beam':
      box(0.7, 0.3, 0.7, body, 0, -0.27, 0);
      box(0.08, 0.95, 0.3, body, -0.45, -0.85, 0); box(0.08, 0.95, 0.3, body, 0.45, -0.85, 0);
      cyl(0.34, 0.4, 0.8, body, 0, -1.1, 0.12, [Math.PI / 2 + 0.35, 0, 0]);
      cyl(0.34, 0.34, 0.03, glow(h.kind === 'mover-beam' ? '#e0f2fe' : h.kind === 'mover-wash' ? '#c4b5fd' : '#fde68a'), 0, -1.2, 0.46, [Math.PI / 2 + 0.35, 0, 0]); break;
    case 'led-bar': box(spec.w, 0.3, 0.4, body, 0, -0.3, 0); box(spec.w * 0.95, 0.05, 0.3, glow('#a78bfa'), 0, -0.47, 0.05); break;
    case 'cyc': box(spec.w, 0.5, 0.8, body, 0, -0.35, 0.1, [0.5, 0, 0]); box(spec.w * 0.9, 0.04, 0.55, glow('#fde68a'), 0, -0.52, 0.42, [0.5, 0, 0]); break;
    case 'blinder': box(1.2, 1.2, 0.5, body, 0, -0.7, 0); for (const [x, y] of [[-0.3, -0.4], [0.3, -0.4], [-0.3, -1.0], [0.3, -1.0]]) cyl(0.22, 0.22, 0.04, glow('#fef3c7'), x, y, 0.27, [Math.PI / 2, 0, 0]); break;
    case 'strobe': box(1.2, 0.5, 0.5, body, 0, -0.4, 0); box(1.0, 0.25, 0.04, glow('#f8fafc'), 0, -0.4, 0.27); break;
    case 'laser': box(1.1, 0.6, 1.4, body, 0, -0.45, 0.3); cyl(0.08, 0.08, 0.1, glow('#22c55e'), 0, -0.45, 1.05, [Math.PI / 2, 0, 0]); break;
    case 'mirrorball': cyl(0.02, 0.02, spec.drop, std('#94a3b8'), 0, -spec.drop / 2, 0); { const ball = new T.Mesh(new T.SphereGeometry(1 * f, 24, 16), k.mat('#cbd5e1', { metalness: 1, roughness: 0.15 })); ball.position.set(0, -(spec.drop + 1) * f, 0); g.add(ball); } break;
    case 'camera': box(0.7, 0.8, 1.0, body, 0, -0.55, 0); cyl(0.25, 0.25, 0.6, std('#0f172a'), 0, -0.55, 0.75, [Math.PI / 2, 0, 0]); break;
    case 'projector': box(1.6, 0.7, 1.4, body, 0, -0.5, 0); cyl(0.3, 0.3, 0.3, std('#0f172a'), 0, -0.5, 0.8, [Math.PI / 2, 0, 0]); break;
    case 'speaker': box(1.1, 1.6, 1.1, body, 0, -1.0, 0); cyl(0.36, 0.36, 0.04, std('#4b5563'), 0, -1.15, 0.57, [Math.PI / 2, 0, 0]); box(0.6, 0.2, 0.06, std('#94a3b8'), 0, -0.45, 0.58); break;
    case 'mic': cyl(0.02, 0.02, spec.drop, std('#94a3b8'), 0, -spec.drop / 2, 0); cyl(0.07, 0.05, 0.5, std('#475569'), 0, -spec.drop - 0.25, 0); break;
    case 'banner': box(spec.w, spec.h, 0.06, std(spec.color), 0, -spec.drop - spec.h / 2, 0); box(spec.w * 0.8, spec.h * 0.3, 0.07, std('#e0e7ff'), 0, -spec.drop - spec.h / 2, 0.01); break;
    case 'drape': { const folds = 6; for (let i = 0; i < folds; i += 1) box(spec.w / folds * 0.95, spec.h, 0.12, std(i % 2 ? '#1e1b4b' : '#312e81'), (i - (folds - 1) / 2) * (spec.w / folds), -spec.drop - spec.h / 2, i % 2 ? 0.12 : -0.05); } break;
    case 'sign': box(spec.w, spec.h, spec.d, std('#e2e8f0'), 0, -spec.drop - spec.h / 2, 0); box(spec.w * 0.9, spec.h * 0.8, 0.04, glow('#f8fafc'), 0, -spec.drop - spec.h / 2, spec.d / 2 + 0.02); break;
    default: box(spec.w, spec.h, spec.d, body, 0, -spec.h / 2, 0);
  }
  k.group.add(g);
}

const SHEET = {
  // A PA system built from its configuration: sub and top cabinets, poles, and for a flown array the bar and chains.
  pa(k, s) {
    const layout = paLayout(normalizePa(s.pa, s.iconId));
    for (const b of layout.boxes) {
      if (b.kind === 'line') lineModule(k, b.w, b.h, b.d, b.x, b.y + b.h / 2, b.z, b.tilt || 0);
      else if (b.kind === 'sub') subCabinet(k, b.w, b.h, b.d, b.x, b.y, b.z, { n: b.w > 3 ? 2 : 1 });
      else if (b.kind === 'plate') k.box(b.w, b.h, b.d, C.steel, b.x, b.y, b.z);
      else topCabinet(k, b.w, b.h, b.d, b.x, b.y, b.z);
    }
    for (const pole of layout.poles) k.cyl(0.07, 0.07, pole.h, C.steel, pole.x, pole.y, pole.z, null, 10);
    for (const r of layout.rigging) k.box(r.w, r.h, r.d, C.steel, r.x, r.y, r.z);
  },
  // An LED video wall: cabinets on a flat or curved front, no stands. Each column is a black frame with a screen
  // face; the 3D view paints a stand-in picture on the faces (see `userData.ledColumn`).
  led(k, s) {
    const T = k.T; const f = k.f;
    const spec = ledSpec(s.led);
    const { cfg } = spec;
    const colW = spec.widthFt / cfg.cols; const height = spec.heightFt; const thick = 0.3;
    const curveRad = (cfg.curve * Math.PI) / 180;
    const step = cfg.cols > 1 ? curveRad / cfg.cols : 0;
    const radius = step > 0.001 ? colW / (2 * Math.sin(step / 2)) : 0;
    const bottom = cfg.bottom;
    for (let i = 0; i < cfg.cols; i += 1) {
      const offset = (i + 0.5 - cfg.cols / 2) * step;
      const x = radius ? radius * Math.sin(offset) : (i + 0.5 - cfg.cols / 2) * colW;
      const z = radius ? -(radius * Math.cos(offset)) + radius * Math.cos(curveRad / 2) - thick : 0;
      const holder = new T.Group();
      holder.position.set(x * f, (bottom + height / 2) * f, (z - spec.sagFt / 2 + 0) * f);
      holder.rotation.y = -offset;
      const frame = new T.Mesh(new T.BoxGeometry(colW * f, height * f, thick * f), k.mat(C.ink));
      holder.add(frame);
      const face = new T.Mesh(new T.PlaneGeometry(colW * 0.97 * f, height * 0.985 * f), new T.MeshBasicMaterial({ color: '#1e3a8a' }));
      face.position.z = (thick / 2 + 0.01) * f;
      face.userData.ledColumn = { index: i, cols: cfg.cols, aspect: spec.widthFt / spec.heightFt, content: cfg.content, text: cfg.contentText || `${spec.pixelsW}×${spec.pixelsH}` };
      holder.add(face);
      k.group.add(holder);
    }
    if (cfg.mount === 'flown') {
      k.box(spec.widthFt * 0.96, 0.3, 0.9, C.steel, 0, bottom + height, -spec.sagFt / 2);
      for (let i = 0; i < spec.hoists; i += 1) {
        const x = (spec.hoists === 1 ? 0 : (i / (spec.hoists - 1) - 0.5)) * spec.widthFt * 0.9;
        k.box(0.05, Math.max(2, 26 - (bottom + height)), 0.05, C.chrome, x, bottom + height + 0.3, -spec.sagFt / 2);
      }
    } else if (bottom > 0.2) {
      k.box(spec.widthFt * 0.98, bottom, 0.9, C.ink, 0, 0, -spec.sagFt / 2);
    }
  },
  // A truss structure: chords and zig-zag bracing along every run, base plates, hoists and chains, hung lights.
  trussStructure(k, s) {
    const T = k.T; const f = k.f;
    const layout = trussLayout(s.truss);
    const { type } = layout;
    const barGeometry = new T.CylinderGeometry(1, 1, 1, 6);
    const up = new T.Vector3(0, 1, 0);
    const bar = (a, b, radius, color = C.chrome) => {
      const from = new T.Vector3(...a).multiplyScalar(f); const to = new T.Vector3(...b).multiplyScalar(f);
      const dir = to.clone().sub(from); const length = dir.length();
      if (length < 1e-6) return;
      const mesh = new T.Mesh(barGeometry, k.mat(color, { metalness: 0.4 }));
      mesh.scale.set(radius * f, length, radius * f);
      mesh.position.copy(from.clone().add(to).multiplyScalar(0.5));
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      k.group.add(mesh);
    };
    const chordOffsets = type.chords === 3 ? [[-type.w / 2, -type.h / 2], [type.w / 2, -type.h / 2], [0, type.h / 2]] : [[-type.w / 2, -type.h / 2], [type.w / 2, -type.h / 2], [type.w / 2, type.h / 2], [-type.w / 2, type.h / 2]];
    const supportHeight = (x, z) => s.towerBases?.find((base) => Math.abs(base.x - x) < 1e-6 && Math.abs(base.z - z) < 1e-6)?.y ?? 0;
    for (const r of layout.runs) {
      const a = new T.Vector3(...r.a); const b = new T.Vector3(...r.b);
      if (r.kind === 'tower') a.y = supportHeight(a.x, a.z) + 0.12;
      const dir = b.clone().sub(a); const length = dir.length();
      if (length < 1e-6) continue;
      dir.normalize();
      const vertical = Math.abs(dir.y) > 0.9;
      const side = vertical ? new T.Vector3(1, 0, 0) : new T.Vector3().crossVectors(dir, up).normalize();
      const lift = vertical ? new T.Vector3(0, 0, 1) : up.clone();
      const at = (point, [u, v]) => point.clone().add(side.clone().multiplyScalar(u)).add(lift.clone().multiplyScalar(v));
      // Hung spans: the top chord is the frame's own centre line, so shift the section down half its height.
      const chordPoints = chordOffsets.map((o) => [at(a, o).toArray(), at(b, o).toArray()]);
      for (const [p, q] of chordPoints) bar(p, q, 0.045);
      const count = Math.max(1, Math.round(length / Math.max(type.w, 1)));
      for (let i = 0; i < count; i += 1) {
        const t1 = i / count; const t2 = (i + 1) / count;
        for (let c = 0; c < chordPoints.length; c += 1) {
          const [p1, q1] = chordPoints[c]; const [p2, q2] = chordPoints[(c + 1) % chordPoints.length];
          const lerp = (p, q, t) => p.map((value, idx) => value + (q[idx] - value) * t);
          const from = i % 2 ? lerp(p1, q1, t2) : lerp(p1, q1, t1);
          const to = i % 2 ? lerp(p2, q2, t1) : lerp(p2, q2, t2);
          bar(from, to, 0.02);
        }
      }
    }
    // Joints: a dark corner block where runs meet, and a slightly larger coupler band at each splice.
    for (const joint of layout.joints) {
      const size = type.w * (joint.kind === 'splice' ? 1.08 : 1.22);
      const height = joint.kind === 'splice' ? type.h * 1.08 : type.h * 1.22;
      const tower = layout.runs.find((r) => r.kind === 'tower' && Math.abs(r.a[0] - joint.x) < 1e-6 && Math.abs(r.a[2] - joint.z) < 1e-6 && joint.y < r.b[1]);
      const jointY = tower ? joint.y + supportHeight(joint.x, joint.z) * (1 - joint.y / tower.b[1]) : joint.y;
      k.box(joint.kind === 'splice' ? 0.16 : size, height, size, joint.kind === 'splice' ? C.chrome : C.ink, joint.x, jointY - height / 2, joint.z);
    }
    for (const base of layout.bases) {
      const plate = k.box(2, 0.12, 2, C.steel, base.x, supportHeight(base.x, base.z), base.z);
      plate.name = 'RIG_truss_base';
    }
    for (const hoist of layout.hoists) {
      k.box(0.5, 0.6, 0.5, C.red, hoist.x, hoist.y + type.h / 2 + 0.1, hoist.z);
      bar([hoist.x, hoist.y + type.h / 2 + 0.7, hoist.z], [hoist.x, Math.max(hoist.y + 6, 26), hoist.z], 0.03, C.chrome);
    }
    for (const hung of layout.hangs) buildHung(k, hung);
  },
  frontFill(k, s) {
    const count = Math.max(2, Math.round(s.w / 1.3));
    for (let i = 0; i < count; i += 1) {
      const x = (i - (count - 1) / 2) * 1.3;
      topCabinet(k, 1.1, 1.0, 1.0, x, 0, 0);
    }
  },
  // Everything below uses the kit() helpers `k`, and the item's footprint/height in feet `s`.
  // The drummer sits at the back (-z) facing the audience (+z): kick head and cymbals toward the audience.
  drums(k) {
    const { cyl, disc, pole, box } = k;
    cyl(0.85, 0.85, 1.3, C.red, 0, 0.25, 0.5, [Math.PI / 2, 0, 0]); disc(0.84, 0.05, C.ink, 0, 0.9, 1.17, [Math.PI / 2, 0, 0]);
    cyl(0.5, 0.5, 0.5, C.red, -0.55, 1.85, 0.3, [-0.35, 0, 0]); cyl(0.55, 0.55, 0.55, C.red, 0.6, 1.85, 0.3, [-0.35, 0, 0]);
    cyl(0.75, 0.75, 0.9, C.red, 1.9, 0.5, -0.5); disc(0.74, 0.03, C.cream, 1.9, 1.42, -0.5);
    pole(-1.3, -0.9, 1.1); disc(0.6, 0.35, C.red, -1.3, 1.45, -0.9);
    pole(-2.3, -0.4, 3.1); disc(0.45, 0.05, C.brass, -2.3, 3.15, -0.4); disc(0.45, 0.05, C.brass, -2.3, 3.0, -0.4);
    pole(-1.2, 0.9, 4.0); disc(0.75, 0.03, C.brass, -1.2, 4.0, 0.9, [-0.12, 0, 0]);
    pole(1.5, 0.7, 3.6); disc(0.85, 0.03, C.brass, 1.5, 3.6, 0.7, [0.1, 0, 0]);
    cyl(0.5, 0.5, 0.2, C.black, 0, 1.55, -2.0); pole(0, -2.0, 1.55, C.steel, 0.05);
    box(0.1, 0.1, 0.1, C.black, 0, 0, 0);
  },
  snare(k) { k.stand(0, 0, 1.9); k.cyl(0.6, 0.6, 0.35, C.chrome, 0, 1.9, 0); k.disc(0.58, 0.02, C.white, 0, 2.27, 0); },
  tom(k) { k.stand(0, 0, 1.6); k.cyl(0.5, 0.5, 0.5, C.red, 0, 1.6, 0, [0.3, 0, 0]); },
  kick(k) { k.cyl(0.85, 0.85, 1.3, C.red, 0, 0.25, 0, [Math.PI / 2, 0, 0]); k.disc(0.84, 0.05, C.ink, 0, 0.9, 0.67, [Math.PI / 2, 0, 0]); },
  hihat(k) { k.pole(0, 0, 3.0); k.disc(0.45, 0.04, C.brass, 0, 3.05, 0); k.disc(0.45, 0.04, C.brass, 0, 2.95, 0); k.tripod(0, 0); },
  cymbalStand(k) { k.tripod(0, 0, 0.9); k.pole(0, 0, 4.2); k.disc(0.8, 0.03, C.brass, 0, 4.2, 0, [0.12, 0, 0]); },
  conga(k) { k.cyl(0.55, 0.38, 2.4, C.wood, -0.45, 0, 0); k.cyl(0.62, 0.42, 2.4, C.wood, 0.5, 0, 0); k.disc(0.55, 0.03, C.cream, -0.45, 2.4, 0); k.disc(0.62, 0.03, C.cream, 0.5, 2.4, 0); },
  bongo(k) { k.stand(0, 0, 2.2); k.cyl(0.32, 0.25, 0.7, C.wood, -0.3, 2.2, 0, [0, 0, 0.15]); k.cyl(0.4, 0.3, 0.7, C.wood, 0.35, 2.2, 0, [0, 0, -0.15]); },
  timpani(k) { k.cyl(0.9, 0.2, 1.4, C.brass, 0, 1.0, 0, null, 28); k.disc(0.92, 0.04, C.cream, 0, 2.4, 0); k.tripod(0, 0, 1.2); },
  cajon(k) { k.box(1.0, 1.6, 1.0, C.wood, 0, 0, 0); k.box(0.7, 0.7, 0.02, C.walnut, 0, 0.45, 0.51); },
  percussion(k) { k.stand(0, 0, 2.4); k.box(2.4, 0.15, 1.2, C.wood, 0, 2.4, 0); k.cyl(0.25, 0.25, 0.4, C.brass, -0.7, 2.55, 0); k.cyl(0.3, 0.3, 0.3, C.red, 0.5, 2.55, 0.1); },
  throne(k) { k.cyl(0.5, 0.5, 0.2, C.black, 0, 1.55, 0); k.pole(0, 0, 1.55, C.steel, 0.07); k.tripod(0, 0, 0.9); },
  amp(k, s, o = {}) { ampCabinet(k, s.w, Math.max(1.2, s.h), Math.max(0.8, s.d), { cones: o.cones || 1, panel: o.top !== false }); },
  rack(k, s) {
    const w = Math.min(s.w, 2.2); const d = Math.max(1.2, s.d);
    k.box(w, s.h, d, C.black, 0, 0, 0);
    for (let i = 0; i < 6; i += 1) { k.box(w * 0.92, 0.22, 0.04, i % 2 ? C.grille : C.steel, 0, 0.2 + i * (s.h - 0.4) / 6, d / 2 + 0.02); k.box(0.12, 0.05, 0.05, C.green, w * 0.3, 0.3 + i * (s.h - 0.4) / 6, d / 2 + 0.05); }
  },
  wedge(k, s) { wedgeMonitor(k, Math.max(1.4, s.w), Math.max(1, Math.min(s.h, 1.8)), Math.max(1, s.d)); k.group.rotation.y = Math.PI; },
  speaker(k, s, o = {}) {
    const w = Math.max(1.2, s.w); const d = Math.max(1, s.d); const h = Math.max(1.5, s.h);
    if (o.sub) subCabinet(k, w, Math.min(h, 2.2), d, 0, 0, 0, { n: 1 }); else topCabinet(k, w, h, d, 0, 0, 0);
  },
  stack(k, s) { const w = Math.max(1.4, s.w); const d = Math.max(1.2, s.d); subCabinet(k, w, 2.2, d, 0, 0, 0, { n: 1 }); topCabinet(k, w * 0.85, 2.4, d * 0.75, 0, 2.2, 0); },
  // The line-array / subwoofer / stacking icons from the icon sheet (recipes in stagePlotPaModels.js).
  paSheet(k, s) { buildPaSheetModel(k, s); },
  // A flown line array: hangs from a bar and chains well above the stage, cabinets curving down toward the audience.
  array(k, s) {
    const w = Math.max(1.2, s.w); const count = 8; const bottom = 9; const top = bottom + count * 0.85;
    k.box(w * 1.1, 0.25, 1.1, C.steel, 0, top, 0);
    for (const x of [-w * 0.4, w * 0.4]) k.box(0.05, 22 - top - 0.25, 0.05, C.chrome, x, top + 0.25, -0.2);
    const layout = hungLineCabinets({ w, h: 0.85, d: 1 }, count, top, (i) => curveAngle('gentle', i, count));
    for (const b of layout.boxes) lineModule(k, b.w, b.h, b.d, b.x, b.y + b.h / 2, b.z, b.tilt);

  },
  keys(k, s, o = {}) {
    const w = Math.max(2.5, s.w); const d = Math.min(1.8, Math.max(1.1, s.d));
    for (const lx of [-w * 0.42, w * 0.42]) { k.box(0.06, 2.4, 0.06, C.steel, lx, 0, -d * 0.3).rotation.z = lx < 0 ? 0.12 : -0.12; k.box(0.06, 2.4, 0.06, C.steel, lx, 0, d * 0.3).rotation.z = lx < 0 ? 0.12 : -0.12; }
    k.box(w, 0.3, d, o.color || C.ink, 0, 2.4, 0);
    k.box(w * 0.96, 0.05, d * 0.35, C.white, 0, 2.7, d * 0.3);
    for (let i = 0; i < 10; i += 1) k.box(w * 0.04, 0.06, d * 0.2, C.ink, (i - 4.5) * w * 0.09, 2.72, d * 0.18);
    if (o.second) { k.box(w, 0.3, d, o.color || C.ink, 0, 3.0, -d * 0.5); k.box(w * 0.96, 0.05, d * 0.35, C.white, 0, 3.3, -d * 0.2); }
  },
  // One keyboard: a body with a control strip at the back, and a bed of white and black keys along the front.
  keyboardBody(k, w, y, z, color = C.ink) {
    const d = 1.0;
    k.box(w, 0.28, d, color, 0, y, z);
    k.box(w * 0.98, 0.1, 0.3, C.black, 0, y + 0.28, z - d * 0.33);
    for (let i = 0; i < 4; i += 1) k.cyl(0.05, 0.05, 0.05, C.chrome, -w * 0.3 + i * w * 0.12, y + 0.38, z - d * 0.33);
    k.box(w * 0.94, 0.05, 0.62, C.white, 0, y + 0.28, z + d * 0.17);
    const whites = 36; const step = (w * 0.94) / whites;
    for (let i = 1; i < whites; i += 1) k.box(0.008, 0.055, 0.62, C.steel, -w * 0.47 + i * step, y + 0.285, z + d * 0.17);
    for (let i = 0; i < whites - 1; i += 1) if ([0, 1, 3, 4, 5].includes(i % 7)) k.box(step * 0.55, 0.1, 0.38, C.ink, -w * 0.47 + (i + 1) * step, y + 0.33, z + d * 0.06);
  },
  // Two keyboards on a two-tier stand: uprights with a foot at each end, a cross tube and a pair of support arms under
  // each keyboard, the upper keyboard higher and set back from the lower one.
  doubleKeys(k, s) {
    const w = Math.min(5.2, Math.max(3.6, s.w));
    const x = w * 0.4;
    const lowY = 2.5; const highY = 3.75; const lowZ = 0.45; const highZ = -0.5;
    for (const side of [-1, 1]) {
      k.box(0.07, 0.07, 1.9, C.black, side * x, 0, -0.05);
      k.pole(side * x, -0.5, highY + 0.1, C.chrome, 0.045);
      k.pole(side * x, 0.45, lowY, C.chrome, 0.045);
      const brace = k.box(0.04, 0.04, 1.1, C.chrome, side * x, 1.1, -0.02); brace.rotation.x = 0.0;
      for (const [y, z] of [[lowY, lowZ], [highY, highZ]]) k.box(0.07, 0.05, 1.1, C.chrome, side * x, y - 0.05, z);
    }
    k.box(w * 0.8, 0.05, 0.05, C.chrome, 0, lowY - 0.08, 0.45);
    k.box(w * 0.8, 0.05, 0.05, C.chrome, 0, highY - 0.08, -0.5);
    k.box(w * 0.8, 0.05, 0.05, C.chrome, 0, 0.9, -0.5);
    SHEET.keyboardBody(k, w, lowY, lowZ);
    SHEET.keyboardBody(k, w, highY, highZ);
  },
  organ(k, s) { SHEET.keys(k, { ...s, w: Math.max(3, s.w) }, { second: true, color: C.walnut }); k.box(Math.max(3, s.w) * 0.9, 0.3, 0.8, C.walnut, 0, 0.6, 0.2); },
  piano(k, s) {
    const T = k.T; const f = k.f; const w = Math.max(4.5, s.w); const d = Math.max(5.5, s.d);
    const shape = new T.Shape();
    shape.moveTo(-w / 2 * f, d / 2 * f); shape.lineTo(w / 2 * f, d / 2 * f); shape.lineTo(w / 2 * f, -d * 0.15 * f); shape.quadraticCurveTo(w * 0.2 * f, -d / 2 * f, -w * 0.1 * f, -d / 2 * f); shape.lineTo(-w / 2 * f, -d * 0.1 * f); shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, { depth: 0.5 * f, bevelEnabled: false });
    geometry.rotateX(Math.PI / 2); geometry.translate(0, 3.1 * f, 0);
    k.group.add(new T.Mesh(geometry, k.mat(C.ink, { metalness: 0.3, roughness: 0.3 })));
    for (const [x, z] of [[-w * 0.42, d * 0.38], [w * 0.42, d * 0.38], [-w * 0.05, -d * 0.4]]) k.box(0.3, 2.6, 0.3, C.ink, x, 0, z);
    k.box(w * 0.92, 0.08, 0.7, C.white, 0, 3.15, d * 0.42);
  },
  guitar(k, s, o = {}) {
    const scale = o.scale || 1;
    k.tripod(0, 0, 0.9); k.pole(0, 0, 0.9, C.black, 0.03);
    k.cyl(0.55 * scale, 0.55 * scale, 0.16, o.color || C.wood, 0, 1.1, 0, [Math.PI / 2, 0, 0], 24);
    k.cyl(0.38 * scale, 0.38 * scale, 0.17, o.color || C.wood, 0, 1.95 * scale, 0, [Math.PI / 2, 0, 0], 24);
    k.box(0.14, 2.2 * scale, 0.09, C.walnut, 0, 1.8, 0.0).position.y = (1.3 + 1.1 * scale) * k.f;
    k.box(0.2, 0.4, 0.08, C.ink, 0, 3.2 * scale + 0.4, 0);
  },
  uprightBass(k) { k.cyl(0.7, 0.7, 0.3, C.wood, 0, 1.4, 0, [Math.PI / 2, 0, 0]); k.cyl(0.5, 0.5, 0.3, C.wood, 0, 2.6, 0, [Math.PI / 2, 0, 0]); k.box(0.2, 3.2, 0.12, C.ink, 0, 3.0, 0.1).position.y = 4.6 * k.f; k.pole(0, 0, 0.8, C.steel, 0.03); },
  cello(k) { k.cyl(0.55, 0.55, 0.3, C.walnut, 0, 1.3, 0, [Math.PI / 2, 0, 0]); k.cyl(0.4, 0.4, 0.3, C.walnut, 0, 2.2, 0, [Math.PI / 2, 0, 0]); k.box(0.12, 2.0, 0.1, C.ink, 0, 3.0, 0.1).position.y = 3.9 * k.f; k.pole(0, 0, 0.4, C.steel, 0.03); },
  violin(k, s, o = {}) { const r = o.scale || 1; k.stand(0, 0, 3.4); k.cyl(0.28 * r, 0.28 * r, 0.12, C.walnut, 0, 3.4, 0, [Math.PI / 2, 0, 0]); k.cyl(0.2 * r, 0.2 * r, 0.12, C.walnut, 0, 3.8, 0, [Math.PI / 2, 0, 0]); k.box(0.07, 0.9 * r, 0.06, C.ink, 0, 4.1, 0); },
  harp(k, s) { const w = Math.max(2, s.w); k.box(0.12, 5.4, 0.12, C.brass, -w * 0.35, 0, 0); k.box(0.12, 4.4, 0.12, C.brass, w * 0.2, 0, 0.0).position.y = 2.2 * k.f; k.box(w * 0.7, 0.12, 0.12, C.brass, -w * 0.08, 5.4, 0).rotation.z = -0.15; k.box(0.5, 3.2, 0.7, C.wood, -w * 0.35, 0, 0).position.y = 1.7 * k.f; },
  banjo(k) { k.tripod(0, 0, 0.9); k.pole(0, 0, 1.0, C.black, 0.03); k.cyl(0.5, 0.5, 0.2, C.cream, 0, 1.3, 0, [Math.PI / 2, 0, 0]); k.box(0.12, 2.4, 0.08, C.walnut, 0, 2.0, 0); },
  pedalSteel(k, s) { const w = Math.max(3, s.w); k.box(w, 0.25, 1.1, C.steel, 0, 2.0, 0); for (const x of [-w * 0.4, w * 0.4]) for (const z of [-0.4, 0.4]) k.box(0.08, 2.0, 0.08, C.black, x, 0, z); k.box(0.2, 0.7, 0.9, C.black, -w * 0.4, 0.8, 0); },
  wind(k, s, o = {}) {
    k.tripod(0, 0, 0.9); k.pole(0, 0, 2.1, C.black, 0.03);
    if (o.coil) { const t = new k.T.Mesh(new k.T.TorusGeometry(o.coil * k.f, 0.11 * k.f, 12, 28), k.mat(C.brass, { metalness: 0.5 })); t.position.set(0, 3.3 * k.f, 0); k.group.add(t); k.cyl(0.08, o.bell, o.coil * 1.1, C.brass, 0, 3.3, 0.1, [0, 0, 0], 20, { metalness: 0.5 }); return; }
    windInstrument(k, { length: o.length || 2.2, bell: o.bell || 0.18, brass: !!o.brass, color: o.color || C.ink, tilt: o.tilt || 0.3 });
  },
  micStand(k, s, o = {}) {
    const h = o.h || 4.8; k.tripod(0, 0, 0.9); k.pole(0, 0, h, C.black, 0.03);
    if (o.boom) { k.box(0.04, 0.04, 1.6, C.black, 0, h - 0.1, 0.7).rotation.x = -0.3; k.cyl(0.06, 0.06, 0.4, C.steel, 0, h - 0.4, 1.5, [Math.PI / 2 + 0.3, 0, 0]); return; }
    if (o.condenser) { k.cyl(0.1, 0.1, 0.7, C.steel, 0, h, 0.1, [-0.4, 0, 0]); return; }
    if (o.instrument) { k.cyl(0.07, 0.07, 0.4, C.steel, 0, h - 0.1, 0.3, [Math.PI / 2 - 0.5, 0, 0]); return; }
    k.sphere(0.12, C.steel, 0, h + 0.15, 0); k.cyl(0.06, 0.05, 0.45, C.black, 0, h - 0.3, 0);
  },
  box(k, s, o = {}) {
    const w = Math.max(0.3, s.w); const d = Math.max(0.3, s.d); const h = Math.max(0.15, o.h || s.h);
    k.box(w, h, d, o.color || C.grille, 0, 0, 0);
    if (o.knobs) for (let i = 0; i < o.knobs; i += 1) k.cyl(0.05, 0.05, 0.05, C.chrome, (i - (o.knobs - 1) / 2) * (w / (o.knobs + 1)), h, d * 0.2, null, 12);
    if (o.ports) for (let i = 0; i < o.ports; i += 1) k.cyl(0.05, 0.05, 0.04, C.chrome, (i - (o.ports - 1) / 2) * (w / (o.ports + 1)), h * 0.5, d / 2 + 0.02, [Math.PI / 2, 0, 0], 10);
    if (o.edges) { k.box(w * 1.02, 0.06, d * 1.02, C.chrome, 0, 0, 0); k.box(w * 1.02, 0.06, d * 1.02, C.chrome, 0, h - 0.06, 0); }
  },
  console(k, s, o = {}) {
    const T = k.T; const f = k.f; const w = Math.max(1.2, s.w); const d = Math.max(1, s.d); const h = o.h || 1.0; const lift = o.lift || 0;
    const shape = new T.Shape();
    shape.moveTo(-d / 2 * f, 0); shape.lineTo(d / 2 * f, 0); shape.lineTo(d / 2 * f, h * 0.4 * f); shape.lineTo(-d / 2 * f, h * f); shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, { depth: w * f, bevelEnabled: false });
    geometry.rotateY(Math.PI / 2); geometry.translate(-(w * f) / 2, lift * f, 0);
    k.group.add(new T.Mesh(geometry, k.mat(C.ink)));
    for (let r = 0; r < 3; r += 1) for (let i = 0; i < (o.cols || 10); i += 1) k.cyl(0.04, 0.04, 0.04, [C.red, C.blue, C.chrome][r], ((i + 0.5) / (o.cols || 10) - 0.5) * w * 0.9, lift + h * (0.85 - r * 0.2), -d * (0.1 + r * 0.12), [-0.5, 0, 0], 10);
    if (lift) for (const x of [-w * 0.45, w * 0.45]) for (const z of [-d * 0.4, d * 0.4]) k.box(0.08, lift, 0.08, C.steel, x, 0, z);
  },
  deck(k, s, o = {}) {
    const w = Math.max(1.2, s.w); const d = Math.max(1, s.d);
    k.box(w, 0.1, d, C.ink, 0, 0.6, 0); for (const x of [-w * 0.45, w * 0.45]) for (const z of [-d * 0.4, d * 0.4]) k.box(0.06, 0.6, 0.06, C.steel, x, 0, z);
    k.cyl(0.55, 0.55, 0.04, C.black, -w * 0.2, 0.7, 0, null, 28); k.cyl(0.55, 0.55, 0.04, C.black, w * 0.2, 0.7, 0, null, 28);
    if (o.laptop !== false) k.box(0.7, 0.04, 0.5, C.steel, 0, 0.7, -d * 0.35);
  },
  turntable(k, s) { const w = Math.max(1, s.w); const d = Math.max(1, s.d); k.box(w, 0.25, d, C.black, 0, 0, 0); k.cyl(w * 0.38, w * 0.38, 0.04, C.chrome, 0, 0.25, 0, null, 32); k.box(0.04, 0.04, d * 0.5, C.steel, w * 0.4, 0.3, 0).rotation.y = 0.4; },
  cdj(k, s) { const w = Math.max(1, s.w); const d = Math.max(1, s.d); k.box(w, 0.25, d, C.ink, 0, 0, 0); k.cyl(w * 0.3, w * 0.3, 0.04, C.chrome, 0, 0.25, d * 0.1, null, 32); },
  laptop(k, s) { const w = Math.max(0.9, s.w); const d = Math.max(0.7, s.d); k.box(w, 0.06, d, C.steel, 0, 0, 0); const screen = k.box(w, 0.6, 0.04, C.ink, 0, 0.06, -d / 2); screen.rotation.x = -0.25; },
  chair(k, s, o = {}) {
    const w = o.w || 1.5; const d = o.d || 1.5;
    k.box(w, 0.12, d, C.black, 0, 1.5, 0); for (const x of [-w * 0.4, w * 0.4]) for (const z of [-d * 0.4, d * 0.4]) k.box(0.07, 1.5, 0.07, C.steel, x, 0, z);
    if (!o.stool) k.box(w, 1.3, 0.1, C.black, 0, 1.6, -d / 2);
    if (o.stand) { k.pole(w * 0.9, d * 0.3, 3.2, C.black, 0.025); k.box(0.9, 0.7, 0.03, C.black, w * 0.9, 3.2, d * 0.3).rotation.x = -0.3; }
  },
  stool(k) { k.cyl(0.6, 0.6, 0.15, C.black, 0, 2.0, 0, null, 24); k.pole(0, 0, 2.0, C.steel, 0.06); k.tripod(0, 0, 1.1); },
  bench(k, s) { const w = Math.max(2, s.w); k.box(w, 0.2, 1.1, C.ink, 0, 1.6, 0); for (const x of [-w * 0.42, w * 0.42]) k.box(0.1, 1.6, 0.9, C.ink, x, 0, 0); },
  musicStand(k) { k.tripod(0, 0, 1.0); k.pole(0, 0, 3.4, C.black, 0.03); k.box(1.2, 0.8, 0.03, C.black, 0, 3.4, 0).rotation.x = -0.35; },
  podium(k, s) { const w = Math.max(2, s.w); const d = Math.max(2, s.d); k.box(w, 0.8, d, C.walnut, 0, 0, 0); k.box(0.05, 1.5, 0.05, C.steel, -w * 0.45, 0.8, -d * 0.45); k.box(0.05, 1.5, 0.05, C.steel, w * 0.45, 0.8, -d * 0.45); k.box(w * 0.9, 0.05, 0.05, C.steel, 0, 2.2, -d * 0.45); },
  lectern(k, s) { const w = Math.max(1.5, s.w); const d = Math.max(1, s.d); k.box(w * 0.8, 3.2, d * 0.7, C.walnut, 0, 0, 0); k.box(w, 0.1, d, C.walnut, 0, 3.2, 0).rotation.x = -0.25; },
  par(k) { k.tripod(0, 0, 1.2); k.pole(0, 0, 5.5, C.black, 0.04); const c = k.cyl(0.4, 0.45, 0.9, C.ink, 0, 5.5, 0.1, [Math.PI / 2 - 0.5, 0, 0]); c.material = k.mat(C.ink); k.cyl(0.38, 0.38, 0.03, C.brass, 0, 5.7, 0.5, [Math.PI / 2 - 0.5, 0, 0]); },
  mover(k) { k.box(0.9, 0.35, 0.9, C.ink, 0, 0, 0); k.box(0.12, 1.1, 0.12, C.black, -0.4, 0.35, 0); k.box(0.12, 1.1, 0.12, C.black, 0.4, 0.35, 0); k.cyl(0.38, 0.38, 0.7, C.ink, 0, 1.0, 0.1, [Math.PI / 2 - 0.3, 0, 0]); },
  followSpot(k) { k.tripod(0, 0, 1.4); k.pole(0, 0, 4.6, C.black, 0.05); k.cyl(0.5, 0.5, 2.0, C.ink, 0, 4.6, 0.4, [Math.PI / 2 - 0.5, 0, 0]); },
  ledBar(k, s) { const w = Math.max(2, s.w); k.tripod(0, 0, 1.0); k.pole(0, 0, 4.4, C.black, 0.03); k.box(w, 0.25, 0.3, C.ink, 0, 4.4, 0); for (let i = 0; i < 8; i += 1) k.box(w * 0.08, 0.06, 0.04, C.red, (i - 3.5) * w * 0.11, 4.52, 0.17); },
  haze(k, s) { const w = Math.max(1.2, s.w); k.box(w, 0.9, Math.max(1, s.d), C.ink, 0, 0, 0); k.cyl(0.08, 0.08, 0.3, C.steel, w * 0.3, 0.9, 0); },
  projector(k) { k.tripod(0, 0, 1.0); k.pole(0, 0, 4.0, C.black, 0.04); k.box(1.2, 0.5, 1.0, C.white, 0, 4.0, 0); k.cyl(0.2, 0.2, 0.3, C.ink, 0, 4.1, 0.6, [Math.PI / 2, 0, 0]); },
  camera(k) { k.tripod(0, 0, 1.2); k.pole(0, 0, 4.5, C.black, 0.04); k.box(0.5, 0.45, 0.9, C.ink, 0, 4.5, 0); k.cyl(0.18, 0.18, 0.5, C.ink, 0, 4.6, 0.6, [Math.PI / 2, 0, 0]); },
  steps(k, s) { const w = Math.max(2, s.w); const d = Math.max(1.5, s.d); const n = 3; for (let i = 0; i < n; i += 1) k.box(w, (i + 1) * (Math.max(1, s.h) / n), d / n, C.steel, 0, 0, d / 2 - (i + 0.5) * (d / n)); },
  ramp(k, s) { const T = k.T; const f = k.f; const w = Math.max(2, s.w); const d = Math.max(2, s.d); const h = Math.max(1, Math.min(2, s.h)); const shape = new T.Shape(); shape.moveTo(-d / 2 * f, 0); shape.lineTo(d / 2 * f, 0); shape.lineTo(-d / 2 * f, h * f); shape.closePath(); const g = new T.ExtrudeGeometry(shape, { depth: w * f, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-(w * f) / 2, 0, 0); k.group.add(new T.Mesh(g, k.mat(C.steel))); },
  barricade(k, s) { const w = Math.max(3, s.w); k.box(w, 0.12, 0.12, C.steel, 0, 3.2, 0); k.box(w, 0.12, 0.12, C.steel, 0, 1.8, 0); for (let i = 0; i <= 4; i += 1) k.box(0.1, 3.4, 0.6, C.steel, (i / 4 - 0.5) * w, 0, 0); },
  tiers(k, s) { const w = Math.max(3, s.w); const d = Math.max(2, s.d); for (let i = 0; i < 3; i += 1) k.box(w, 0.9 * (i + 1), d / 3, C.steel, 0, 0, d / 2 - (i + 0.5) * (d / 3)).rotation.y = 0; for (let i = 0; i < 3; i += 1) k.box(w, 0.04, d / 3 * 0.9, C.ink, 0, 0.9 * (i + 1), d / 2 - (i + 0.5) * (d / 3)); },
  slab(k, s, o = {}) { k.box(Math.max(1, s.w), o.h || 1, Math.max(0.6, s.d), o.color || C.steel, 0, 0, 0); },
  drape(k, s) { const w = Math.max(3, s.w); const n = Math.max(6, Math.round(w / 0.7)); for (let i = 0; i < n; i += 1) k.box(w / n * 0.9, 8, 0.15, i % 2 ? C.ink : C.black, (i / (n - 1) - 0.5) * w, 0, i % 2 ? 0.12 : -0.05); },
  truss(k, s) { const w = Math.max(3, s.w); for (const [x, y] of [[-0.45, 0.2], [0.45, 0.2], [-0.45, 1.1], [0.45, 1.1]]) k.box(w, 0.08, 0.08, C.chrome, 0, y + 1.5, x * 0.8); for (let i = 0; i < w / 0.9; i += 1) k.box(0.05, 1.0, 0.05, C.chrome, (i * 0.9) - w / 2 + 0.45, 1.5, 0).rotation.z = 0.5; },
  cableRamp(k, s) { k.box(Math.max(2, s.w), 0.15, Math.max(0.6, s.d), C.black, 0, 0, 0); k.box(Math.max(2, s.w) * 0.9, 0.06, Math.max(0.6, s.d) * 0.7, C.red, 0, 0.15, 0); },
  powerStrip(k, s) { k.box(Math.max(1, s.w), 0.15, 0.3, C.black, 0, 0, 0); },
  drop(k, s) { k.box(Math.max(0.8, s.w), 0.8, 0.5, C.red, 0, 0, 0); for (let i = 0; i < 3; i += 1) k.cyl(0.07, 0.07, 0.04, C.white, (i - 1) * 0.25, 0.5, 0.26, [Math.PI / 2, 0, 0], 10); },
};

const guitarType = (id = '') => {
  if (/mandolin/.test(id)) return 'mandolin';
  if (/ukulele/.test(id)) return 'uke';
  if (/classical/.test(id)) return 'classical';
  if (/bass/.test(id)) return 'bass';
  if (/acoustic|dread|12-string|parlor|archtop/.test(id)) return 'acoustic';
  if (/lp|gold-top|sg|semi-hollow/.test(id)) return 'lp';
  if (/tele|offset|baritone/.test(id)) return 'tele';
  return 'strat';
};
const matchers = [
  [/^drum-kit(?:-7pc|-blue|-double-bass)?$/, (k, s) => k.group.add(drumKit(k.T, s, k.f))], [/^drum-kit-electronic$/, (k) => {
    for (const x of [-1.5, 1.5]) { k.pole(x, 0, 2.6); k.box(0.1, 0.1, 1.8, C.steel, x, 0, 0); }
    k.box(3.1, 0.12, 0.12, C.steel, 0, 2.35, 0);
    for (const [x, z, y] of [[-0.7, 0.15, 2.6], [0.15, 0.15, 2.65], [0.9, 0.1, 2.6], [1.25, -0.75, 2.2], [-0.65, -0.75, 2.2]]) {
      k.disc(0.43, 0.11, C.ink, x, y, z, [-0.18, 0, 0]);
      k.disc(0.43, 0.035, C.steel, x, y + 0.06, z, [-0.18, 0, 0]);
    }
    for (const x of [-1.45, 1.45]) { k.pole(x, 0.4, 3.3); k.disc(0.48, 0.05, C.black, x, 3.3, 0.4); }
    k.box(0.6, 0.7, 0.2, C.ink, 0, 0, 0.6);
    k.box(0.65, 0.16, 0.5, C.ink, 1.55, 2.45, -0.4);
    k.group.add(throneModel(k.T, { w: 1.3, d: 1.3, h: 2 }, k.f));
  }], [/^(snare-drum|concert-snare|field-snare)$/, (k, s) => k.group.add(singleDrum(k.T, s, k.f, 'snare'))], [/^(tom-drum|rack-tom|tom-pair)$/, (k, s) => k.group.add(singleDrum(k.T, s, k.f, 'tom'))], [/^floor-tom$/, (k, s) => k.group.add(singleDrum(k.T, s, k.f, 'floor'))], [/^(kick-drum|marching-bass-drum)$/, (k, s) => k.group.add(singleDrum(k.T, s, k.f, 'kick'))], [/^hi-hat$/, (k, s) => k.group.add(hiHatModel(k.T, s, k.f))], [/^(cymbal-stand|cymbal-.*|gong|tam-tam)$/, (k, s) => k.group.add(cymbalStandModel(k.T, s, k.f, { r: /ride/.test(s.iconId) ? 0.9 : /splash/.test(s.iconId) ? 0.42 : 0.75 }))],
  [/^drum-throne$/, (k, s) => k.group.add(throneModel(k.T, s, k.f))], [/^(congas|darbuka|doumbek)$/, (k, s) => k.group.add(congaModel(k.T, s, k.f, { pair: s.iconId === 'congas' }))], [/^(bongos|timbales)$/, (k, s) => k.group.add(bongoModel(k.T, s, k.f))], [/^timpani$/, (k, s) => k.group.add(timpaniModel(k.T, s, k.f))], [/^(cajon|box-drum)$/, (k, s) => k.group.add(cajonModel(k.T, s, k.f))], [/^(djembe|barrel-drum|frame-drum|bodhran|handpan|steel-pan)$/, (k, s) => k.group.add(djembeModel(k.T, s, k.f))], [/^(percussion|tambourine|pandeiro)$/, (k, s) => k.group.add(tambourineModel(k.T, s, k.f))],
  [/^(vibraphone|marimba|marimba-bass|xylophone|glockenspiel|tubular-bells)$/, (k, s) => k.group.add(malletModel(k.T, s, k.f, { bars: /xylo|glock/.test(s.iconId) ? 24 : 30, w: /xylo|glock/.test(s.iconId) ? 3.6 : 4.6, wood: !/vibra|glock|tubular/.test(s.iconId), tubes: !/glock/.test(s.iconId) }))],
  [/^drum-fill$/, SHEET.wedge], [/^monitor-wedge$/, SHEET.wedge],
  [/^(bass-cabinet|cab-4x10.*|cab-2x12-pair)$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'bassCab2x10'))], [/^(guitar-amp|combo-amp|keyboard-amp|combo-.*|twin-reverb|dual-combo|acoustic-amp|small-practice-amp|mini-amp|amp-instrument|bass-combo.*)$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'combo'))], [/^bass-amp$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'bass'))], [/^(cab-4x12|cab-1x12-open|cab-stack-quad|amp-stack)$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'cab4x12'))], [/^(stack-half.*|bass-stack.*)$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'stack'))], [/^amp-head.*$/, (k, s) => k.group.add(ampModel(k.T, s, k.f, 'head'))], [/^amp-rack$/, SHEET.rack],
  [/^led-wall$/, SHEET.led], [/^truss-structure$/, SHEET.trussStructure],
  [/^pa-(ground-stack|flown-array)$/, (k, s) => SHEET.pa(k, s)], [/^pa-(large|compact|j-curve|flown|constant|line-array|column|horizontal|array|side-fill-line|delay-array|sub|stack|stacking|pole|dual-pole|front-fill-lip|stage-apron|drum-fill|side-fill-stack|ground-stack-line|delay-tower)/, SHEET.paSheet], [/^pa-front-fill$/, SHEET.frontFill],
  [/^(pa-speaker|side-fill)$/, (k, s) => SHEET.speaker(k, s, { rows: 2, horn: true })], [/^delay-speaker$/, (k, s) => SHEET.speaker(k, s, { rows: 1, horn: true })], [/^subwoofer$/, (k, s) => SHEET.speaker(k, { ...s, h: 2.6 }, { rows: 1, sub: true })], [/^speaker-stack$/, SHEET.stack], [/^line-array$/, SHEET.array],
  [/^(keyboard|synthesizer|synth-.*|stage-piano|digital-piano|workstation|midi-controller|keytar|rack-synth)$/, (k, s) => k.group.add(keyboardModel(k.T, s, k.f, { keys: /88/.test(s.iconId) || /digital|stage-piano/.test(s.iconId) ? 88 : 61 }))], [/^double-keyboard-stand$/, (k, s) => k.group.add(keyboardDoubleStack(k.T, s, k.f))], [/^(organ|tone-wheel-organ|harmonium|reed-organ|harpsichord)$/, (k, s) => k.group.add(organModel(k.T, s, k.f))], [/^(grand-piano|grand-piano-lid|petite-grand)$/, (k, s) => k.group.add(pianoModel(k.T, s, k.f, { baby: s.iconId !== 'grand-piano' }))], [/^(upright-piano|spinet-piano|toy-piano)$/, (k, s) => k.group.add(pianoModel(k.T, s, k.f, { upright: true }))], [/^(accordion|concertina)$/, (k, s) => k.group.add(accordionModel(k.T, s, k.f))],
  [/^(lute|balalaika|dobro)$/, (k, s) => k.group.add(guitarModel(k.T, s, k.f, s.iconId === 'balalaika' ? 'mandolin' : 'acoustic'))], [/^(electric-guitar|mandolin|ukulele|acoustic-guitar|bass-guitar|guitar-(?!stand|rack|hanger|case)[a-z0-9-]*|bass-(guitar-5|short-scale|hollow|fretless|double-neck))$/, (k, s) => k.group.add(guitarModel(k.T, s, k.f, guitarType(s.iconId)))],
  [/^banjo$/, (k, s) => k.group.add(banjoModel(k.T, s, k.f))], [/^(upright-bass|bass-bow)$/, (k, s) => k.group.add(bowedModel(k.T, s, k.f, 'bass'))], [/^cello$/, (k, s) => k.group.add(bowedModel(k.T, s, k.f, 'cello'))], [/^(violin|viola|violin-bow)$/, (k, s) => k.group.add(bowedModel(k.T, s, k.f, s.iconId === 'viola' ? 'viola' : 'violin'))],
  [/^(harp|harp-lever)$/, (k, s) => k.group.add(harpModel(k.T, s, k.f))], [/^(pedal-steel|lap-steel)$/, (k, s) => k.group.add(pedalSteelModel(k.T, s, k.f))],
  [/^(tuba|euphonium|sousaphone)$/, (k, s) => k.group.add(tubaModel(k.T, s, k.f, { small: s.iconId === 'euphonium' }))], [/^(french-horn|mellophone)$/, (k, s) => k.group.add(frenchHornModel(k.T, s, k.f))],
  [/^(saxophone|sax-.*)$/, (k, s) => k.group.add(saxModel(k.T, s, k.f, { 'sax-soprano': 0.55, 'sax-tenor': 1.2, 'sax-baritone': 1.5 }[s.iconId] || 1))],
  [/^(trumpet|cornet|flugelhorn)$/, (k, s) => k.group.add(trumpetModel(k.T, s, k.f, { wide: s.iconId === 'flugelhorn', short: s.iconId === 'cornet' }))], [/^(trombone|bass-trombone)$/, (k, s) => k.group.add(tromboneModel(k.T, s, k.f, { big: s.iconId === 'bass-trombone' }))],
  [/^(clarinet|oboe|bassoon|bass-clarinet|flute|piccolo|english-horn)$/, (k, s) => k.group.add(woodwindModel(k.T, s, k.f, { 'bass-clarinet': 'bass', 'english-horn': 'oboe' }[s.iconId] || s.iconId))],
  [/^(boom-mic-stand)$/, (k, s) => k.group.add(boomStandModel(k.T, s, k.f))], [/^(short-boom-stand)$/, (k, s) => k.group.add(boomStandModel(k.T, s, k.f, { short: true }))], [/^(straight-mic-stand|mic-stand-straight)$/, (k, s) => k.group.add(micModel(k.T, s, k.f))], [/^mic-stand-boom$/, (k, s) => k.group.add(boomStandModel(k.T, s, k.f))], [/^(condenser-mic|mic-.*)$/, (k, s) => k.group.add(micModel(k.T, s, k.f))],
  [/^(instrument-mic|clip-on-mic)$/, (k, s) => k.group.add(micModel(k.T, s, k.f))], [/^(vocal-mic|wireless-handheld-mic|headset-mic|lavalier-mic|talkback-mic)$/, (k, s) => k.group.add(micModel(k.T, s, k.f))],
  [/^di-box$/, (k, s) => k.group.add(diBoxModel(k.T, { ...s, w: 0.67, d: 0.42 }, k.f))], [/^(stage-box|sub-snake)$/, (k, s) => k.group.add(stageBoxModel(k.T, s, k.f))], [/^(power-distro|quad-box)$/, (k, s) => SHEET.box(k, s, { h: 1.0, color: C.red, ports: 4 })], [/^road-case$/, (k, s) => SHEET.box(k, s, { h: 2, color: C.black, edges: true })], [/^iem-pack$/, (k, s) => SHEET.box(k, { ...s, w: 0.4, d: 0.28 }, { h: 0.12, color: C.ink, knobs: 2 })],
  [/^(mixing-board)$/, (k, s) => k.group.add(consoleModel(k.T, s, k.f, { channels: 24 }))], [/^monitor-console$/, (k, s) => k.group.add(consoleModel(k.T, s, k.f, { channels: 16 }))], [/^(mixer|mixer-small)$/, (k, s) => k.group.add(consoleModel(k.T, s, k.f, { channels: 8, small: true }))], [/^dj-controller$/, (k, s) => k.group.add(djModel(k.T, s, k.f, 'controller'))],
  [/^turntable$/, (k, s) => k.group.add(djModel(k.T, s, k.f, 'turntable'))], [/^cdj$/, (k, s) => k.group.add(djModel(k.T, s, k.f, 'cdj'))], [/^laptop$/, (k, s) => k.group.add(laptopModel(k.T, s, k.f))],
  [/^(chair|chair-music-stand)$/, (k, s) => k.group.add(chairModel(k.T, s, k.f, { stand: s.iconId === 'chair-music-stand' }))], [/^(stool|stool-wood|stool-swivel|stool-drum)$/, (k, s) => k.group.add(stoolModel(k.T, s, k.f))], [/^stool-bar$/, (k, s) => k.group.add(stoolModel(k.T, s, k.f, { bar: true }))], [/^(piano-bench|bench|bench-black)$/, (k, s) => k.group.add(benchModel(k.T, s, k.f))], [/^music-stand$/, (k, s) => k.group.add(musicStandModel(k.T, s, k.f))], [/^conductor-podium$/, (k, s) => k.group.add(podiumModel(k.T, s, k.f))], [/^lectern$/, (k, s) => k.group.add(lecternModel(k.T, s, k.f))],
  [/^par-light$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'par'))], [/^moving-head$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'mover'))], [/^follow-spot$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'follow'))], [/^led-bar$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'ledbar'))], [/^haze-machine$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'haze'))], [/^projector$/, (k, s) => k.group.add(lightModel(k.T, s, k.f, 'projector'))], [/^camera$/, (k, s) => k.group.add(propModel(k.T, { ...s, iconId: 'video-camera', w: s.w, d: s.d, h: s.h }, k.f))],
  [/^(stage-steps|riser-step)$/, (k, s) => k.group.add(stepsModel(k.T, s, k.f))], [/^ramp$/, (k, s) => k.group.add(rampModel(k.T, s, k.f))], [/^barricade$/, (k, s) => k.group.add(barricadeModel(k.T, s, k.f))], [/^choir-riser$/, (k, s) => k.group.add(choirRiserModel(k.T, s, k.f))], [/^(catwalk|riser|drum-riser)$/, (k, s) => k.group.add(riserModel(k.T, s, k.f))], [/^drape$/, (k, s) => k.group.add(drapeModel(k.T, s, k.f))], [/^truss$/, SHEET.truss], [/^cable-ramp$/, (k, s) => k.group.add(cableRampModel(k.T, s, k.f))], [/^(power-strip|power-drop)$/, (k, s) => k.group.add(powerModel(k.T, s, k.f))], [/^power-drop$/, SHEET.drop],
];

// Sheet icons without a model of their own borrow the nearest one.
const ALIASES = [
  [/^drum-kit-/, 'drum-kit'], [/^(cymbal-|hi-hat)/, 'cymbal-stand'], [/^(floor-tom|tom-pair)$/, 'tom-drum'], [/^(concert|field)-snare$/, 'snare-drum'],
  [/^(synth-88|stage-piano|digital-piano|workstation|synth-module|keytar|rack-synth|midi-controller)/, 'keyboard'], [/^keyboard-(double|triple)/, 'double-keyboard-stand'],
  [/^(grand-piano-lid|petite-grand)$/, 'grand-piano'], [/^(tone-wheel-organ|leslie-cabinet|harmonium|reed-organ)$/, 'organ'],
  [/^guitar-(acoustic|classical|parlor|12|dread)/, 'acoustic-guitar'], [/^guitar-/, 'electric-guitar'], [/^bass-(guitar|short|hollow|fretless|double)/, 'bass-guitar'],
  [/^(cab-4x10|bass-stack|bass-combo|amp-head-bass)/, 'bass-cabinet'], [/^(cab-|stack-|combo|amp-head|twin|dual|acoustic-amp|mini-amp|small-practice)/, 'guitar-amp'],
  [/^sax-/, 'saxophone'], [/^(cornet|flugelhorn|bass-trombone)$/, 'trumpet'], [/^(mellophone)$/, 'french-horn'], [/^(sousaphone)$/, 'tuba'], [/^(english-horn)$/, 'oboe'],
  [/^mic-stand-/, 'boom-mic-stand'], [/^mic-/, 'vocal-mic'], [/^(stool-|bench-)/, 'stool'], [/^(sub-box)$/, 'pa-speaker'], [/^(nearfield-monitor|speaker-on-stand)$/, 'pa-speaker'],
  [/^(violin-bow|bass-bow)$/, 'violin'], [/^bells-organ$/, 'organ'], [/^microphone-pad$/, 'vocal-mic'],
];
const sheetAlias = (id) => (ALIASES.find(([pattern]) => pattern.test(id)) || [null, id])[1];

// Returns a THREE.Group for the item, or null when there is no model for it (the caller then draws a plain block).
const productionModelIds = Object.fromEntries(PRODUCTION_ICONS.map(({ id, modelId }) => [id, modelId]));

export function buildInstrumentModel(T, item, perFoot) {
  const modelId = productionModelIds[item.iconId];
  if (modelId && modelId !== item.iconId) item = { ...item, iconId: modelId };
  const dimensions = { iconId: item.iconId, w: item.width / perFoot, d: item.depth / perFoot, h: item.height / perFoot };
  const catalogModel = catalogEquipment(T, dimensions, perFoot);
  if (catalogModel) return catalogModel;
  const direct = matchers.find(([pattern]) => pattern.test(item.iconId || ''));
  if (!direct) {
    const prop = propModel(T, dimensions, perFoot);
    if (prop) return prop;
  }
  const resolvedId = direct ? item.iconId : sheetAlias(item.iconId || '');
  const entry = direct || matchers.find(([pattern]) => pattern.test(resolvedId));
  if (!entry) return null;
  const k = kit(T, perFoot);
  const toFeet = (value) => value / perFoot;
  entry[1](k, { w: toFeet(item.width), d: toFeet(item.depth), h: toFeet(item.height), iconId: resolvedId, pa: item.pa, led: item.led, truss: item.truss, towerBases: item.towerBases });
  return k.group;
}
