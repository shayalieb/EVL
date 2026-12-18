import { ledSpec } from './stagePlotLed.js';
import { trussLayout } from './stagePlotTruss.js';

// How LED walls and trusses are drawn on the flat stage plot: light line work in plan view (no filled footprint), so a
// perimeter truss or a backdrop sits around and behind the gear without hiding it. Shared by the canvas and the SVG
// export. Coordinates are px relative to the element's centre, with +y toward the audience (before the element turns).

export const isPlanStructure = (element) => (element?.iconId === 'led-wall' && !!element.led) || (element?.iconId === 'truss-structure' && !!element.truss);

export const pxPerFoot = (scene) => (scene.scalePxPerUnit || 20) * ({ m: 1 / 3.28084, in: 12 }[scene.unit] ?? 1);

export function ledPlan(led, ppf) {
  const spec = ledSpec(led);
  const { cfg } = spec;
  const width = spec.widthFt * ppf;
  const thick = Math.max(5, 0.35 * ppf);
  const curveRad = (cfg.curve * Math.PI) / 180;
  const step = cfg.cols > 1 ? curveRad / cfg.cols : 0;
  if (step > 0.001) {
    // Cabinets on an arc: a polyline through the column centres, bowed toward the back.
    const colW = width / cfg.cols; const radius = colW / (2 * Math.sin(step / 2));
    const points = [];
    for (let i = 0; i <= cfg.cols; i += 1) {
      const offset = (i - cfg.cols / 2) * step;
      points.push([radius * Math.sin(offset), -radius * Math.cos(offset)]);
    }
    const mid = (Math.min(...points.map((p) => p[1])) + Math.max(...points.map((p) => p[1]))) / 2;
    return { kind: 'arc', thick, points: points.map(([x, y]) => [x, y - mid]), cols: cfg.cols, width, spec };
  }
  const ticks = Array.from({ length: cfg.cols + 1 }, (_, i) => -width / 2 + (width / cfg.cols) * i);
  return { kind: 'bar', width, thick, ticks, cols: cfg.cols, spec };
}

export function trussPlan(truss, ppf) {
  const layout = trussLayout(truss);
  const w = Math.min(5, Math.max(3, layout.type.w * ppf)); // plan-view line weight, kept light so gear shows through
  const lines = layout.runs.filter((r) => r.kind !== 'tower').map((r) => ({ x1: r.a[0] * ppf, y1: r.a[2] * ppf, x2: r.b[0] * ppf, y2: r.b[2] * ppf, rung: r.kind === 'rung' }));
  const towers = layout.bases.map((b) => ({ x: b.x * ppf, y: b.z * ppf }));
  const hoists = layout.hoists.map((h) => ({ x: h.x * ppf, y: h.z * ppf }));
  const joints = layout.joints.filter((j) => j.y > 0.5 || layout.cfg.structure === 'totem').map((j) => ({ x: j.x * ppf, y: j.z * ppf, kind: j.kind }));
  const hangs = layout.hangs.length <= 80 ? layout.hangs.map((h) => ({ x: h.x * ppf, y: h.z * ppf })) : [];
  return { lines, towers, hoists, joints, hangs, width: w, layout };
}
