// The "Line Arrays, Subwoofers & Sound Options" icons from the production icon sheet (sections 11 and 12), drawn
// as clean vector symbols. Self-contained (no imports) so the server can seed the icon table from it and the
// tests can read it. Each icon is a front or plan view in the PA & AV teal; the boxes are simple enough to read
// at palette size: a driver circle on a sub, a horn slot on a line-array module, arrows where direction matters.
//
// `three` describes the 3D model: a grid of identical boxes (cols x rows), so every icon has a believable
// cabinet stack without a hand-built model each. Sizes are feet.

const FILL = '#2dd4bf';
const STROKE = '#0f766e';
const LIGHT = '#ccfbf1';

const n1 = (value) => Math.round(value * 10) / 10;
const rect = (x, y, w, h, fill) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="1.5"${fill ? ` fill="${fill}"` : ''}/>`;
const line = (x1, y1, x2, y2, width = 1.5) => `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke-width="${width}"/>`;
const driver = (cx, cy, r) => `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}" fill="${LIGHT}"/><circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r * 0.35)}"/>`;

// A subwoofer box with `count` drivers side by side.
function sub(x, y, w, h, count = 1) {
  const r = Math.max(1.5, Math.min(h / 2 - 2, w / (2 * count) - 1.5));
  let out = rect(x, y, w, h);
  for (let i = 0; i < count; i += 1) out += driver(x + (w * (i + 0.5)) / count, y + h / 2, r);
  return out;
}

// A line-array module: a box with a horn slot across it.
function cab(x, y, w, h) {
  return `${rect(x, y, w, h)}${line(x + 3, y + h / 2, x + w - 3, y + h / 2)}`;
}

// A hung column of modules; each is a skewed box so the column curves (a J or a constant curve).
function hung(cx, y0, count, w, h, curve, gap = 0.8) {
  let out = '';
  for (let i = 0; i < count; i += 1) {
    const top = curve(i); const bottom = curve(i + 1); const y = y0 + i * (h + gap);
    const pts = [[cx - w / 2 + top, y], [cx + w / 2 + top, y], [cx + w / 2 + bottom, y + h], [cx - w / 2 + bottom, y + h]];
    out += `<polygon points="${pts.map(([px, py]) => `${n1(px)},${n1(py)}`).join(' ')}"/>${line(cx - w / 2 + (top + bottom) / 2 + 3, y + h / 2, cx + w / 2 + (top + bottom) / 2 - 3, y + h / 2)}`;
  }
  return out;
}

const flybar = (cx, y, w) => `${rect(cx - w / 2, y, w, 3)}${line(cx - w / 4, y, cx, y - 5)}${line(cx + w / 4, y, cx, y - 5)}`;
const wheels = (x, y, w) => `<circle cx="${n1(x + 5)}" cy="${n1(y)}" r="2.5" fill="${LIGHT}"/><circle cx="${n1(x + w - 5)}" cy="${n1(y)}" r="2.5" fill="${LIGHT}"/>`;

function arrow(x1, y1, x2, y2, head = 4) {
  const angle = Math.atan2(y2 - y1, x2 - x1); const spread = 0.5;
  const wing = (sign) => `${n1(x2 - head * Math.cos(angle + sign * spread))},${n1(y2 - head * Math.sin(angle + sign * spread))}`;
  return `${line(x1, y1, x2, y2, 2)}<polygon points="${n1(x2)},${n1(y2)} ${wing(1)} ${wing(-1)}" fill="${STROKE}" stroke-width="1"/>`;
}

const arc = (k) => (i) => k * i * i;
const mid = (count, curve) => (i) => curve(i) - curve(count) / 2;

// Reusable sub-pictures.
const stackOf = (cx, bottom, subW, subH, tops, topW, topH) => {
  let out = sub(cx - subW / 2, bottom - subH, subW, subH, subW > 30 ? 2 : 1);
  for (let i = 0; i < tops; i += 1) out += cab(cx - topW / 2, bottom - subH - (i + 1) * (topH + 1), topW, topH);
  return out;
};

// id, label, group, drawing, default footprint (ft), 3D grid.
const SPEC = [
  // ── Line arrays ──
  { id: 'pa-large-flown-array', label: 'Large Flown Line Array', group: 'Line Arrays', draw: () => flybar(32, 8, 28) + hung(32, 11, 6, 26, 7, mid(6, arc(0.1))), size: [2.6, 1.8], three: { cols: 1, rows: 8, w: 2.4, h: 0.95, d: 1.6, flown: true } },
  { id: 'pa-compact-line-array', label: 'Compact Line Array', group: 'Line Arrays', draw: () => flybar(32, 8, 22) + hung(32, 11, 5, 20, 6.5, mid(5, arc(0.12))), size: [1.9, 1.2], three: { cols: 1, rows: 6, w: 1.9, h: 0.65, d: 1.1, flown: true } },
  { id: 'pa-j-curve-array', label: 'J-Curve Line Array', group: 'Line Arrays', draw: () => flybar(24, 8, 20) + hung(24, 11, 6, 18, 7, arc(0.5)), size: [2.4, 1.8], three: { cols: 1, rows: 8, w: 2.3, h: 0.95, d: 1.6, flown: true } },
  { id: 'pa-flown-array-top-sub', label: 'Flown Array with Top Sub', group: 'Line Arrays', draw: () => flybar(32, 8, 28) + sub(10, 11, 44, 13, 2) + hung(32, 25, 3, 26, 8, mid(3, arc(0.3))), size: [4.2, 2.5], three: { cols: 1, rows: 4, w: 2.4, h: 1.2, d: 1.8, flown: true } },
  { id: 'pa-flown-subwoofer-array', label: 'Flown Subwoofer Array', group: 'Line Arrays', draw: () => flybar(32, 8, 30) + [0, 1, 2, 3].map((i) => sub(12, 11 + i * 12.5, 40, 11.5, 2)).join(''), size: [4.2, 2.5], three: { cols: 1, rows: 4, w: 4.2, h: 2, d: 2.5, flown: true } },
  { id: 'pa-constant-curvature-array', label: 'Curved (Constant Curvature) Array', group: 'Line Arrays', draw: () => flybar(32, 8, 26) + hung(32, 11, 6, 24, 7, mid(6, (i) => i * 1.1)), size: [2.4, 1.8], three: { cols: 1, rows: 7, w: 2.3, h: 0.95, d: 1.6, flown: true } },
  { id: 'pa-line-array-module', label: 'Line Array Module (Single)', group: 'Line Arrays', draw: () => rect(8, 20, 48, 24) + line(12, 32, 52, 32, 1.5) + driver(20, 26, 3) + driver(44, 26, 3) + driver(20, 38, 3) + driver(44, 38, 3), size: [2.3, 1.6], three: { cols: 1, rows: 1, w: 2.3, h: 0.95, d: 1.6, y: 0 } },
  { id: 'pa-column-array', label: 'Column Array (Stick PA)', group: 'Line Arrays', draw: () => rect(24, 4, 16, 48) + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => driver(32, 9 + i * 5.6, 2)).join('') + rect(14, 54, 36, 5), size: [0.8, 1.0], three: { cols: 1, rows: 1, w: 0.7, h: 5.5, d: 0.9, y: 0 } },
  { id: 'pa-horizontal-line-array', label: 'Horizontal Line Array', group: 'Line Arrays', draw: () => rect(4, 24, 56, 16) + [0, 1, 2, 3, 4, 5].map((i) => driver(10 + i * 8.8, 32, 3)).join(''), size: [5, 1], three: { cols: 5, rows: 1, w: 1, h: 1.3, d: 1, y: 0 } },
  { id: 'pa-line-array-flybar', label: 'Line Array Rigging Flybar', group: 'Line Arrays', draw: () => rect(6, 30, 52, 6) + [14, 32, 50].map((x) => `${line(x, 30, x, 20)}<circle cx="${x}" cy="18" r="2.5" fill="${LIGHT}"/>`).join('') + line(14, 36, 14, 46) + line(50, 36, 50, 46) + rect(10, 46, 44, 5), size: [3, 1], three: { cols: 1, rows: 1, w: 3, h: 0.3, d: 1, flown: true } },
  { id: 'pa-array-ground-frame', label: 'Array Ground Frame', group: 'Line Arrays', draw: () => `${line(10, 56, 32, 14, 2.5)}${line(54, 56, 32, 14, 2.5)}${line(18, 40, 46, 40)}${rect(6, 56, 52, 3)}${cab(18, 4, 28, 8)}`, size: [3, 3], three: { cols: 1, rows: 3, w: 2.2, h: 0.9, d: 1.6, y: 2.2 } },
  { id: 'pa-side-fill-line-array-hang', label: 'Side-Fill Line Array Hang', group: 'Line Arrays', draw: () => flybar(24, 8, 22) + hung(24, 11, 4, 20, 8, mid(4, arc(0.15))) + arrow(58, 34, 40, 34), size: [1.9, 1.2], three: { cols: 1, rows: 4, w: 1.9, h: 0.85, d: 1.1, flown: true } },
  { id: 'pa-delay-array-hang', label: 'Delay Array Hang', group: 'Line Arrays', draw: () => flybar(32, 8, 22) + hung(32, 11, 3, 20, 8, mid(3, arc(0.1))) + `<path d="M46 40q4-4 8 0t8 0" fill="none"/><path d="M46 48q4-4 8 0t8 0" fill="none"/>`, size: [1.9, 1.2], three: { cols: 1, rows: 3, w: 1.9, h: 0.75, d: 1.1, flown: true } },
  // ── Subwoofers ──
  { id: 'pa-sub-dual-18', label: 'Dual 18" Subwoofer Box', group: 'Subwoofers', draw: () => sub(4, 16, 56, 32, 2), size: [4.2, 2.5], three: { cols: 1, rows: 1, w: 4.2, h: 2, d: 2.5 } },
  { id: 'pa-sub-single-18', label: 'Single 18" Subwoofer Box', group: 'Subwoofers', draw: () => sub(10, 12, 44, 40, 1), size: [2.1, 2.4], three: { cols: 1, rows: 1, w: 2.1, h: 2, d: 2.4 } },
  { id: 'pa-sub-dual-15', label: 'Dual 15" Subwoofer Box', group: 'Subwoofers', draw: () => sub(6, 20, 52, 26, 2), size: [3.6, 2.0], three: { cols: 1, rows: 1, w: 3.6, h: 1.8, d: 2 } },
  { id: 'pa-sub-single-15', label: 'Single 15" Subwoofer Box', group: 'Subwoofers', draw: () => sub(12, 16, 40, 32, 1), size: [1.8, 2.0], three: { cols: 1, rows: 1, w: 1.8, h: 1.8, d: 2 } },
  { id: 'pa-sub-21', label: '21" Subwoofer Box', group: 'Subwoofers', draw: () => sub(8, 8, 48, 48, 1), size: [2.4, 2.8], three: { cols: 1, rows: 1, w: 2.4, h: 2.4, d: 2.8 } },
  { id: 'pa-sub-cardioid', label: 'Cardioid Subwoofer', group: 'Subwoofers', draw: () => sub(4, 14, 56, 30, 2) + `<path d="M24 50q8 8 16 0" fill="none"/>${arrow(32, 58, 32, 63, 3)}`, size: [4.2, 3.4], three: { cols: 1, rows: 1, w: 4.2, h: 2, d: 3.4 } },
  { id: 'pa-sub-folded-horn', label: 'Folded Horn Subwoofer', group: 'Subwoofers', draw: () => `${rect(8, 8, 48, 48)}<path d="M14 50V16h14v26h8V16h14v34" fill="none"/>${driver(21, 46, 3)}`, size: [3, 3], three: { cols: 1, rows: 1, w: 3, h: 3, d: 3 } },
  { id: 'pa-sub-infra', label: 'Infra Subwoofer', group: 'Subwoofers', draw: () => `${rect(8, 6, 48, 52)}${driver(32, 32, 14)}<path d="M14 14q4-4 8 0t8 0t8 0t8 0" fill="none"/>`, size: [3, 3.6], three: { cols: 1, rows: 1, w: 3, h: 3.6, d: 3.6 } },
  { id: 'pa-sub-bandpass', label: 'Bandpass Subwoofer', group: 'Subwoofers', draw: () => `${rect(8, 12, 48, 40)}${driver(26, 32, 10)}${rect(42, 18, 5, 28, LIGHT)}${rect(49, 18, 4, 28, LIGHT)}`, size: [2.4, 2.4], three: { cols: 1, rows: 1, w: 2.4, h: 2.2, d: 2.4 } },
  { id: 'pa-sub-compact-12', label: 'Compact Subwoofer 12"', group: 'Subwoofers', draw: () => sub(16, 20, 32, 28, 1), size: [1.5, 1.5], three: { cols: 1, rows: 1, w: 1.5, h: 1.4, d: 1.5 } },
  { id: 'pa-sub-active', label: 'Active (Powered) Subwoofer', group: 'Subwoofers', draw: () => `${sub(10, 8, 44, 40, 1)}${rect(18, 50, 28, 9)}<circle cx="24" cy="54.5" r="1.6" fill="${LIGHT}"/><circle cx="32" cy="54.5" r="1.6" fill="${LIGHT}"/><polygon points="38,51.5 41,51.5 39.5,54 42,54 38.5,58 39.5,55.5 37,55.5" fill="${STROKE}" stroke-width="0.5"/>`, size: [2.1, 2.4], three: { cols: 1, rows: 1, w: 2.1, h: 2.2, d: 2.4 } },
  // ── Speaker stacking & sound options ──
  { id: 'pa-stack-sub-2-array', label: 'Ground Stack: Sub + 2 Array Boxes', group: 'Speaker Stacking', draw: () => stackOf(32, 58, 40, 20, 2, 28, 10), size: [2.2, 2.4], three: { cols: 1, rows: 3, w: 2.1, h: 1.4, d: 2.2, y: 0, mixed: 1 } },
  { id: 'pa-stack-sub-4-array', label: 'Ground Stack: Sub + 4 Array Boxes', group: 'Speaker Stacking', draw: () => stackOf(32, 58, 40, 16, 4, 28, 8), size: [2.2, 2.4], three: { cols: 1, rows: 5, w: 2.1, h: 1.2, d: 2.2, y: 0, mixed: 1 } },
  { id: 'pa-stack-dual-subs-3', label: 'Ground Stack: Dual Subs + 3 Array Boxes', group: 'Speaker Stacking', draw: () => sub(4, 40, 27, 18, 1) + sub(33, 40, 27, 18, 1) + [0, 1, 2].map((i) => cab(16, 28 - i * 11, 32, 10)).join(''), size: [4.2, 2.4], three: { cols: 2, rows: 1, w: 2.1, h: 2, d: 2.4, extraTops: 3 } },
  { id: 'pa-stack-base-plate', label: 'Ground Stack with Base Plate', group: 'Speaker Stacking', draw: () => `${rect(4, 54, 56, 5)}${stackOf(32, 54, 40, 18, 2, 28, 10)}`, size: [2.6, 2.8], three: { cols: 1, rows: 3, w: 2.1, h: 1.4, d: 2.2, y: 0.2, mixed: 1 } },
  { id: 'pa-sub-stacking-frame', label: 'Subwoofer Stacking Frame', group: 'Speaker Stacking', draw: () => `${rect(6, 6, 52, 52)}${line(6, 32, 58, 32, 2.5)}${sub(10, 10, 44, 20, 2)}${sub(10, 35, 44, 20, 2)}`, size: [4.4, 2.6], three: { cols: 1, rows: 2, w: 4.2, h: 2, d: 2.5 } },
  { id: 'pa-stack-outriggers', label: 'Ground Stack with Outriggers', group: 'Speaker Stacking', draw: () => `${line(8, 58, 22, 40, 2.5)}${line(56, 58, 42, 40, 2.5)}${rect(4, 56, 12, 3)}${rect(48, 56, 12, 3)}${stackOf(32, 58, 28, 16, 3, 22, 9)}`, size: [3.6, 2.4], three: { cols: 1, rows: 4, w: 2.1, h: 1.3, d: 2.2, y: 0, mixed: 1 } },
  { id: 'pa-sub-cardioid-stack', label: 'Cardioid Sub Stack (2 Front / 1 Rear)', group: 'Speaker Stacking', draw: () => `${rect(6, 36, 24, 20)}${rect(34, 36, 24, 20)}${rect(20, 8, 24, 20)}${arrow(18, 46, 18, 38)}${arrow(46, 46, 46, 38)}${arrow(32, 18, 32, 26)}`, size: [4.2, 5.2], three: { cols: 2, rows: 1, w: 2.1, h: 2, d: 2.4, rear: 1 } },
  { id: 'pa-sub-horizontal-stack', label: 'Subwoofer Horizontal Stack (3x1)', group: 'Speaker Stacking', draw: () => sub(3, 20, 18, 24, 1) + sub(23, 20, 18, 24, 1) + sub(43, 20, 18, 24, 1), size: [6.3, 2.4], three: { cols: 3, rows: 1, w: 2.1, h: 2, d: 2.4 } },
  { id: 'pa-sub-vertical-stack', label: 'Subwoofer Vertical Stack (3x1)', group: 'Speaker Stacking', draw: () => sub(14, 4, 36, 18, 1) + sub(14, 23, 36, 18, 1) + sub(14, 42, 36, 18, 1), size: [2.1, 2.4], three: { cols: 1, rows: 3, w: 2.1, h: 2, d: 2.4 } },
  { id: 'pa-sub-quad-cluster', label: 'Subwoofer Quad Cluster (2x2)', group: 'Speaker Stacking', draw: () => sub(4, 6, 26, 26, 1) + sub(34, 6, 26, 26, 1) + sub(4, 35, 26, 26, 1) + sub(34, 35, 26, 26, 1), size: [4.2, 2.4], three: { cols: 2, rows: 2, w: 2.1, h: 2, d: 2.4 } },
  { id: 'pa-sub-end-fire', label: 'End-Fire Subwoofer Array', group: 'Speaker Stacking', draw: () => [0, 1, 2, 3].map((i) => rect(18, 6 + i * 14, 28, 11)).join('') + arrow(32, 62, 32, 50, 4) + `<line x1="52" y1="6" x2="52" y2="56" stroke-dasharray="3 3"/>`, size: [2.1, 10], three: { cols: 1, rows: 1, w: 2.1, h: 2, d: 2.4, depthRow: 4 } },
  { id: 'pa-sub-broadside', label: 'Broadside Subwoofer Array', group: 'Speaker Stacking', draw: () => [0, 1, 2, 3].map((i) => rect(3 + i * 15, 30, 13, 22)).join('') + [0, 1, 2, 3].map((i) => arrow(9.5 + i * 15, 27, 9.5 + i * 15, 12, 3.5)).join(''), size: [8.4, 2.4], three: { cols: 4, rows: 1, w: 2.1, h: 2, d: 2.4 } },
  { id: 'pa-sub-gradient', label: 'Gradient Sub Stack', group: 'Speaker Stacking', draw: () => `${rect(10, 40, 44, 16)}${rect(14, 24, 36, 14)}${rect(18, 10, 28, 12)}${arrow(32, 58, 32, 46, 3)}`, size: [2.4, 6], three: { cols: 1, rows: 1, w: 2.1, h: 2, d: 2.4, depthRow: 3 } },
  { id: 'pa-sub-stack-flybar-base', label: 'Sub Stack with Flybar Base', group: 'Speaker Stacking', draw: () => `${sub(10, 6, 44, 22, 2)}${sub(10, 29, 44, 22, 2)}${rect(6, 52, 52, 5)}${line(14, 57, 14, 62)}${line(50, 57, 50, 62)}`, size: [4.2, 2.6], three: { cols: 1, rows: 2, w: 4.2, h: 2, d: 2.5, y: 0.3 } },
  { id: 'pa-pole-top-on-sub', label: 'Pole-Mounted Top on Sub', group: 'Speaker Stacking', draw: () => `${sub(8, 40, 48, 18, 2)}${line(32, 40, 32, 28, 2.5)}${rect(18, 4, 28, 24)}${driver(32, 16, 6)}`, size: [2.4, 2.4], three: { cols: 1, rows: 1, w: 2.1, h: 2, d: 2.4, poleTop: 1 } },
  { id: 'pa-dual-pole-tops', label: 'Dual Pole-Mounted Tops', group: 'Speaker Stacking', draw: () => `${sub(4, 42, 56, 16, 2)}${line(16, 42, 16, 30, 2.5)}${line(48, 42, 48, 30, 2.5)}${rect(5, 6, 22, 24)}${driver(16, 18, 5)}${rect(37, 6, 22, 24)}${driver(48, 18, 5)}`, size: [4.2, 2.5], three: { cols: 1, rows: 1, w: 4.2, h: 2, d: 2.5, poleTop: 2 } },
  { id: 'pa-front-fill-lip-stack', label: 'Front-Fill Lip Speaker Stack', group: 'Speaker Stacking', draw: () => `${rect(2, 16, 60, 8, LIGHT)}${[0, 1, 2].map((i) => rect(6 + i * 19, 28, 15, 15)).join('')}${[0, 1, 2].map((i) => driver(13.5 + i * 19, 35.5, 4)).join('')}${arrow(32, 62, 32, 50, 3)}`, size: [3, 1], three: { cols: 3, rows: 1, w: 1, h: 1, d: 1 } },
  { id: 'pa-stage-apron-fill', label: 'Stage Apron Fill Array', group: 'Speaker Stacking', draw: () => `<path d="M4 22q28 -14 56 0" fill="none" stroke-width="2.5"/>${[[8, 22], [20, 17], [32, 15], [44, 17], [56, 22]].map(([x, y]) => `${rect(x - 5, y, 10, 11)}`).join('')}`, size: [6, 1.2], three: { cols: 5, rows: 1, w: 1, h: 1, d: 1 } },
  { id: 'pa-drum-fill-stack', label: 'Drum Fill Stack', group: 'Speaker Stacking', draw: () => `${rect(4, 54, 56, 5, LIGHT)}${sub(10, 36, 40, 18, 1)}${rect(16, 18, 28, 16)}${driver(30, 26, 5)}${arrow(56, 24, 44, 28, 3)}`, size: [2.6, 2.4], three: { cols: 1, rows: 2, w: 2.1, h: 1.6, d: 2.2, mixed: 1 } },
  { id: 'pa-side-fill-stack', label: 'Side Fill Stack', group: 'Speaker Stacking', draw: () => `${stackOf(24, 58, 34, 18, 2, 28, 10)}${arrow(58, 34, 44, 34)}`, size: [2.2, 2.4], three: { cols: 1, rows: 3, w: 2.1, h: 1.4, d: 2.2, mixed: 1 } },
  { id: 'pa-ground-stack-line-array', label: 'Ground Stack Line Array on Sub', group: 'Speaker Stacking', draw: () => `${sub(8, 44, 48, 16, 2)}${hung(32, 8, 4, 26, 8, mid(4, arc(0.35)), 0.8)}`, size: [4.2, 2.5], three: { cols: 1, rows: 5, w: 2.2, h: 1.1, d: 2.2, mixed: 1 } },
  { id: 'pa-sub-transport-dolly', label: 'Subwoofer Transport Dolly', group: 'Speaker Stacking', draw: () => `${sub(10, 14, 44, 30, 1)}${rect(6, 46, 52, 4, LIGHT)}${wheels(6, 55, 52)}${line(58, 46, 62, 24, 2)}${line(62, 24, 54, 24, 2)}`, size: [2.4, 2.8], three: { cols: 1, rows: 1, w: 2.1, h: 2, d: 2.4, y: 0.5 } },
  { id: 'pa-stacking-skid-cart', label: 'Stacking Skid / Transport Cart', group: 'Speaker Stacking', draw: () => `${rect(4, 44, 56, 5, LIGHT)}${wheels(4, 54, 56)}${sub(8, 24, 24, 19, 1)}${sub(34, 24, 24, 19, 1)}${line(8, 18, 58, 18, 1.5)}${line(8, 18, 8, 24, 1.5)}${line(58, 18, 58, 24, 1.5)}`, size: [4.4, 2.6], three: { cols: 2, rows: 1, w: 2.1, h: 1.8, d: 2.4, y: 0.5 } },
  { id: 'pa-delay-tower-stack', label: 'Delay Tower Ground Stack', group: 'Speaker Stacking', draw: () => `${line(18, 58, 18, 6, 2.5)}${line(46, 58, 46, 6, 2.5)}${[10, 24, 38, 52].map((y) => line(18, y, 46, y, 1.5)).join('')}${[0, 1, 2].map((i) => cab(22, 10 + i * 14, 20, 11)).join('')}${rect(10, 58, 44, 3)}`, size: [2.6, 2.6], three: { cols: 1, rows: 4, w: 1.9, h: 1.2, d: 1.2, y: 0.2 } },
];

const GROUP_TO_CATEGORY = { 'Line Arrays': 'Line Arrays', Subwoofers: 'Subwoofers', 'Speaker Stacking': 'Speaker Stacking' };

function wrap(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="${FILL}" stroke="${STROKE}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><style>*{vector-effect:non-scaling-stroke}</style>${inner}</svg>`;
}

// Registry entries in the same shape stagePlotIcons.js uses.
export const PA_SHEET_ICONS = SPEC.map((spec) => ({
  id: spec.id,
  label: spec.label,
  category: GROUP_TO_CATEGORY[spec.group],
  svg: wrap(spec.draw()),
  defaultSizeFt: { w: spec.size[0], d: spec.size[1] },
}));

export const PA_SHEET_3D = Object.fromEntries(SPEC.map((spec) => [spec.id, spec.three]));
export const PA_SHEET_CATEGORIES = ['Line Arrays', 'Subwoofers', 'Speaker Stacking'];

// Which palette icon stands for each PA dialog choice (so the dialog can show what it will build).
export const PA_TOP_ICONS = {
  point12: 'pa-sub-compact-12', point15: 'pa-sub-single-15', lineCompact: 'pa-compact-line-array', lineLarge: 'pa-large-flown-array',
  lineJCurve: 'pa-j-curve-array', lineCurved: 'pa-constant-curvature-array', column: 'pa-column-array',
};
export const PA_SUB_ICONS = {
  sub12: 'pa-sub-compact-12', sub15: 'pa-sub-single-15', sub18: 'pa-sub-single-18', sub21: 'pa-sub-21', subDual15: 'pa-sub-dual-15',
  subDual18: 'pa-sub-dual-18', subCardioid: 'pa-sub-cardioid', subActive: 'pa-sub-active',
};
