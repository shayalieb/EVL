// Drawing kit for the instrument / gear icons from the production icon sheet (sections 1-10). Each drawer returns
// the inner SVG for a 64x64 picture; `wrap` adds the dark outline style used across the set. Self-contained (no
// imports) so the server can seed the icon table from it. Shapes are drawn twice (outline, then fill without an
// outline) wherever several shapes overlap, so a body made of overlapping ellipses has one clean silhouette.

export const K = '#1f2937';
export const COL = {
  wood: '#d99a56', woodD: '#8b5a2b', woodL: '#efc48a', cream: '#f5ead0', brass: '#f0c14b', brassD: '#c9962a', red: '#c0392b', blue: '#4f86c6',
  navy: '#334155', gray: '#9ca3af', lgray: '#e5e7eb', black: '#374151', ink: '#1f2937', green: '#5aa469', purple: '#7c6bb0', orange: '#e08a3c',
  white: '#ffffff', sky: '#bcd9f2', steel: '#cbd5e1', gold: '#e6b84a', sunburst: '#d9822b', pink: '#e58fa8', yellow: '#f4d35e', teal: '#3aa6a0',
};

export const wrap = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="${K}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><style>*{vector-effect:non-scaling-stroke}</style>${inner}</svg>`;

const n = (v) => Math.round(v * 10) / 10;
export const rect = (x, y, w, h, fill = COL.gray, r = 1.5) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${fill}"/>`;
export const circ = (cx, cy, r, fill = COL.gray) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"/>`;
export const ell = (cx, cy, rx, ry, fill = COL.gray) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"/>`;
export const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const poly = (pts, fill = COL.gray) => `<polygon points="${pts.map((p) => p.map(n).join(',')).join(' ')}" fill="${fill}"/>`;
export const ln = (x1, y1, x2, y2, w = 2, c = K) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke-width="${w}" stroke="${c}"/>`;

// Several overlapping filled shapes as a single silhouette: outlines first, then the fills on top without outlines.
function union(shapes, fill) {
  shapes = shapes.map((shape) => shape.replace(/fill="[^"]*"/, 'fill="' + fill + '"'));
  return `<g fill="${fill}">${shapes.join('')}</g><g fill="${fill}" stroke="none">${shapes.join('')}</g>`;
}

// ── drums ──
function cymbalShape(cx, cy, rx, fill = COL.gold, bell = true) { return ell(cx, cy, rx, rx * 0.32, fill) + (bell ? ell(cx, cy - 0.5, rx * 0.22, rx * 0.12, COL.brassD) : ''); }
const stand = (x, y1, y2) => ln(x, y1, x, y2, 1.6) + ln(x, y2, x - 5, y2 + 5, 1.6) + ln(x, y2, x + 5, y2 + 5, 1.6);
function drumBody(cx, cy, rx, ry, color, head = COL.cream) { return rect(cx - rx, cy - ry * 0.4, rx * 2, ry * 1.4, color, 2) + ell(cx, cy - ry * 0.4, rx, ry * 0.45, head); }

export const draw = {
  kit({ toms = 2, floor = 1, c = COL.red, double = 0, electric = 0 } = {}) {
    const body = electric ? COL.black : c;
    let s = ln(14, 6, 14, 30, 1.6) + ln(50, 6, 50, 30, 1.6) + cymbalShape(14, 8, 8) + cymbalShape(50, 8, 8) + ln(7, 12, 7, 34, 1.6) + cymbalShape(7, 13, 5, COL.brass);
    const tw = 8; const startX = 32 - (toms * tw) / 2;
    for (let i = 0; i < Math.min(toms, 4); i += 1) s += rect(startX + i * tw, 16, tw - 1, 7, body, 1.5);
    s += ell(32, 40, 13, 13, COL.white) + circ(32, 40, 4, body) + path('M19 40a13 13 0 0 1 26 0', 'none');
    if (double) s += ell(20, 44, 7, 7, COL.white) + circ(20, 44, 2, body);
    s += rect(48, 30, 9, 7, body, 1.5);
    if (floor > 1) s += rect(6, 34, 7, 7, body, 1.5);
    return s + ln(10, 52, 14, 60, 1.6) + ln(54, 52, 50, 60, 1.6);
  },
  riser() { return poly([[6, 28], [58, 28], [60, 44], [4, 44]], COL.lgray) + rect(4, 44, 56, 6, COL.gray, 1) + ln(10, 50, 10, 58) + ln(54, 50, 54, 58); },
  snare(c = COL.steel) { return drumBody(32, 26, 20, 14, c) + ln(14, 34, 50, 34, 1.2) + ln(14, 38, 50, 38, 1.2) + ln(22, 40, 18, 54, 1.8) + ln(42, 40, 46, 54, 1.8) + ln(32, 40, 32, 54, 1.8); },
  kickFront(c = COL.red) { return circ(32, 32, 24, c) + circ(32, 32, 19, COL.cream) + circ(32, 32, 3.5, COL.gray) + ln(14, 50, 8, 60, 2) + ln(50, 50, 56, 60, 2); },
  tom({ c = COL.red, legs = 0 } = {}) { return drumBody(32, 22, 17, 12, c) + (legs ? ln(20, 38, 17, 58, 2) + ln(44, 38, 47, 58, 2) + ln(32, 38, 32, 56, 2) : ln(32, 38, 32, 50, 2) + ln(24, 52, 40, 52, 2)); },
  tomPair(c = COL.blue) { return drumBody(20, 24, 13, 10, c) + drumBody(44, 24, 13, 10, c) + ln(32, 34, 32, 52, 2) + ln(26, 54, 38, 54, 2); },
  hihat() { return cymbalShape(32, 22, 18, COL.gold, false) + cymbalShape(32, 28, 18, COL.brass, false) + stand(32, 30, 52) + rect(26, 54, 12, 4, COL.gray, 1); },
  cymbalStand(r = 20, c = COL.gold) { return cymbalShape(32, 16, r, c) + stand(32, 20, 50); },
  cymbal(r = 26, c = COL.gold, bell = true) { return cymbalShape(32, 32, r, c, bell) + (bell ? '' : circ(32, 32, 2, COL.brassD)); },
  china() { return path('M8 34 Q32 6 56 34 Q32 28 8 34Z', COL.gold) + ell(32, 26, 6, 3, COL.brassD); },
  cowbell() { return poly([[22, 14], [42, 14], [50, 46], [14, 46]], COL.black) + rect(16, 40, 32, 8, COL.ink, 1.5) + ln(26, 20, 24, 36, 1.2); },
  tambourine() { return circ(32, 32, 22, COL.cream) + circ(32, 32, 16, COL.wood) + circ(32, 32, 12, COL.cream) + [0, 1, 2, 3, 4, 5].map((i) => circ(32 + 19 * Math.cos(i * 1.047), 32 + 19 * Math.sin(i * 1.047), 2.2, COL.gold)).join(''); },
  woodBlock() { return poly([[8, 28], [46, 20], [56, 30], [16, 40]], COL.wood) + poly([[8, 28], [16, 40], [16, 48], [8, 36]], COL.woodD) + poly([[16, 40], [56, 30], [56, 38], [16, 48]], COL.wood) + ln(22, 36, 44, 30, 1.2); },
  chimes(c = COL.gold) { let s = rect(8, 8, 48, 6, COL.woodD, 1); for (let i = 0; i < 9; i += 1) s += rect(10 + i * 5, 14, 2.6, 28 + Math.abs(4 - i) * -2 + 8, c, 1); return s; },
  gong() { return rect(6, 6, 52, 52, 'none', 1) + circ(32, 32, 18, COL.gold) + circ(32, 32, 12, COL.brass) + circ(32, 32, 4, COL.brassD) + ln(6, 6, 58, 6, 3) + ln(6, 58, 58, 58, 3); },
  cajon() { return poly([[14, 10], [44, 10], [50, 18], [20, 18]], COL.woodL) + rect(14, 18, 30, 38, COL.wood, 1) + poly([[44, 18], [50, 12], [50, 50], [44, 56]], COL.woodD) + circ(29, 40, 6, COL.woodD); },
  djembe({ c = COL.woodD, h = 1 } = {}) { return ell(32, 12, 15, 5, COL.cream) + path(`M17 12 Q20 ${28 * h} 25 34 L24 56 L40 56 L39 34 Q44 ${28 * h} 47 12`, c) + ln(22, 22, 42, 22, 1.2) + ln(24, 30, 40, 30, 1.2); },
  conga() { return ell(18, 12, 9, 3.5, COL.cream) + path('M9 12 Q10 36 14 54 L22 54 Q26 36 27 12', COL.gold) + ell(44, 12, 9, 3.5, COL.cream) + path('M35 12 Q36 36 40 54 L48 54 Q52 36 53 12', COL.gold); },
  bongo() { return drumBody(19, 26, 12, 9, COL.woodD) + drumBody(45, 26, 12, 9, COL.woodD) + ln(31, 30, 33, 30, 3); },
  timbale() { return drumBody(18, 22, 12, 9, COL.steel) + drumBody(46, 22, 12, 9, COL.steel) + ln(32, 32, 32, 52, 2) + ln(24, 54, 40, 54, 2); },
  handpan() { return ell(32, 34, 26, 17, COL.steel) + ell(32, 32, 14, 8, COL.gray) + circ(32, 30, 3, COL.black); },
  tube(c = COL.steel, tilt = 38) { return `<g transform="rotate(${tilt} 32 32)">${rect(24, 6, 16, 52, c, 4)}${ln(24, 14, 40, 14, 1.2)}${ln(24, 50, 40, 50, 1.2)}</g>`; },
  triangle() { return path('M32 8 L10 52 L54 52Z', 'none', 'stroke-width="3"') + ln(36, 6, 54, 40, 3, COL.gray); },
  bigDrum() { return circ(32, 32, 24, COL.red) + ell(24, 32, 12, 24, COL.cream) + path('M32 8 Q56 32 32 56', 'none'); },
  throne() { return ell(32, 16, 16, 6, COL.black) + rect(16, 16, 32, 5, COL.ink, 2) + ln(32, 22, 32, 46) + ln(32, 46, 16, 58) + ln(32, 46, 48, 58) + ln(32, 46, 32, 58); },
  rug() { return poly([[10, 22], [54, 22], [60, 46], [4, 46]], COL.lgray) + path('M14 28h36M12 34h40M10 40h44', 'none', 'stroke-width="1"'); },
  pedal() { return poly([[10, 54], [36, 54], [40, 46], [16, 46]], COL.steel) + ln(40, 46, 46, 14) + circ(46, 12, 6, COL.black) + ln(18, 40, 18, 28) + rect(14, 22, 10, 8, COL.gray); },
  pedalDouble() { return poly([[6, 56], [28, 56], [32, 48], [10, 48]], COL.steel) + poly([[34, 56], [56, 56], [60, 48], [38, 48]], COL.steel) + ln(32, 48, 32, 20) + circ(32, 16, 6, COL.black) + ln(8, 46, 24, 26) + ln(56, 46, 40, 26); },
  stickBag() { return rect(18, 10, 12, 46, COL.black, 2) + rect(32, 10, 12, 46, COL.black, 2) + ln(22, 4, 22, 14, 3, COL.woodD) + ln(26, 4, 26, 14, 3, COL.woodD) + ln(36, 4, 36, 14, 3, COL.woodD) + rect(18, 34, 26, 4, COL.orange, 1); },
  samplePad() { let s = rect(8, 10, 48, 34, COL.black, 3); for (let i = 0; i < 6; i += 1) s += rect(11 + (i % 3) * 15, 13 + Math.floor(i / 3) * 14, 13, 11, COL.navy, 2); return s + rect(8, 44, 48, 9, COL.white, 1) + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ln(13 + i * 4.4, 44, 13 + i * 4.4, 53, 1)).join(''); },
  practicePad() { return ell(32, 34, 26, 15, COL.black) + ell(32, 31, 22, 11, COL.navy); },
  drumMachine() { return poly([[6, 34], [30, 14], [58, 24], [34, 50]], COL.black) + poly([[14, 33], [28, 22], [40, 26], [26, 38]], COL.navy) + circ(46, 28, 3, COL.gray); },
  shield() { let s = ''; for (let i = 0; i < 4; i += 1) s += poly([[10 + i * 11, 10 + (i % 2) * 3], [21 + i * 11, 10 + ((i + 1) % 2) * 3], [21 + i * 11, 52 + ((i + 1) % 2) * 3], [10 + i * 11, 52 + (i % 2) * 3]], COL.sky); return s; },
};

// ── mallet / tuned percussion ──
Object.assign(draw, {
  mallets({ bars = 12, c = COL.wood, frame = COL.black, tubes = false, arch = 1, narrow = 0 } = {}) {
    let s = '';
    for (let i = 0; i < bars; i += 1) {
      const u = i / (bars - 1); const x = 6 + u * 46; const len = 30 - narrow * u * 12 - arch * Math.sin(u * Math.PI) * -4;
      const top = 16 - (arch ? Math.sin(u * Math.PI) * 4 : 0);
      s += rect(x, top, Math.max(3, 40 / bars), len, c, 1);
      if (tubes) s += rect(x + 0.6, top + len, Math.max(2, 40 / bars - 1), 10 + (1 - u) * 6, COL.steel, 1);
    }
    return s + ln(6, 50, 6, 60, 2.4, frame) + ln(58, 50, 58, 60, 2.4, frame) + ln(6, 48, 58, 48, 2.4, frame);
  },
  tubular() { let s = rect(8, 6, 48, 5, COL.woodD, 1); for (let i = 0; i < 8; i += 1) s += rect(11 + i * 5.2, 11, 3.2, 36 + (i % 3) * 3, COL.gold, 1.4); return s + ln(8, 6, 8, 58, 2.4) + ln(56, 6, 56, 58, 2.4); },
  timpaniPair() { return path('M6 16h24l-3 30h-18Z', COL.gold) + ell(18, 16, 12, 4, COL.cream) + path('M34 16h24l-3 30h-18Z', COL.gold) + ell(46, 16, 12, 4, COL.cream) + ln(14, 46, 10, 58) + ln(22, 46, 26, 58) + ln(42, 46, 38, 58) + ln(50, 46, 54, 58); },
  steelPan() { return ell(32, 22, 22, 9, COL.steel) + path('M10 22 Q12 44 32 46 Q52 44 54 22', COL.gray) + ln(14, 46, 12, 58, 2) + ln(50, 46, 52, 58, 2); },
  handCymbals() { return ell(24, 32, 18, 18, COL.gold) + ell(40, 32, 18, 18, COL.brass) + circ(40, 32, 4, COL.brassD); },
  shekere() { return `<g transform="rotate(35 32 32)">${ell(32, 40, 14, 18, COL.wood)}${rect(29, 8, 6, 14, COL.woodD, 2)}${[0, 1, 2, 3].map((i) => ln(20, 28 + i * 6, 44, 28 + i * 6, 1.2, COL.cream)).join('')}</g>`; },
  agogo() { return poly([[8, 38], [24, 24], [30, 30], [16, 46]], COL.steel) + poly([[34, 34], [52, 16], [58, 22], [40, 40]], COL.steel) + ln(24, 30, 34, 30, 2); },
  ratchet() { return `<g transform="rotate(-30 32 32)">${rect(10, 22, 30, 20, COL.woodL, 2)}${[0, 1, 2, 3, 4].map((i) => ln(14 + i * 6, 22, 14 + i * 6, 42, 1.2)).join('')}${rect(40, 28, 18, 8, COL.woodD, 3)}</g>`; },
  guiro() { return `<g transform="rotate(-45 32 32)">${rect(6, 24, 52, 14, COL.wood, 7)}${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ln(12 + i * 5.2, 26, 12 + i * 5.2, 36, 1.2, COL.woodD)).join('')}</g>`; },
  barrel() { return path('M12 14 Q8 32 12 50 L48 50 Q52 32 48 14Z', COL.wood) + ell(30, 14, 18, 6, COL.cream) + ln(14, 24, 46, 24, 1.2) + ln(12, 40, 48, 40, 1.2); },
  gourd() { return ell(28, 40, 18, 14, COL.woodD) + circ(26, 42, 3, COL.ink) + path('M38 30 Q46 22 54 10', 'none', 'stroke-width="6" stroke="#8b5a2b"'); },
  maraca() { return `<g transform="rotate(35 32 32)">${ell(32, 22, 12, 16, COL.orange)}${rect(29, 36, 6, 22, COL.woodL, 3)}${ln(26, 14, 38, 14, 1.2)}</g>`; },
  frameDrum({ edge = 1 } = {}) { return circ(32, 32, 24, edge ? COL.wood : COL.woodD) + circ(32, 32, 20, COL.cream); },
  goblet(c = COL.steel) { return ell(32, 10, 15, 5, COL.cream) + path('M17 10 Q18 26 28 34 L26 52 L38 52 L36 34 Q46 26 47 10', c) + rect(22, 52, 20, 5, c, 2); },
  fingerCymbals() { return cymbalShape(32, 14, 14) + stand(32, 16, 48); },
  markTree() { let s = ln(10, 8, 54, 8, 2); for (let i = 0; i < 9; i += 1) s += ln(12 + i * 5, 8, 12 + i * 5, 24 + i * 3, 2, COL.gold); return s; },
  cowbellRack() { return ln(32, 6, 32, 56) + ln(14, 14, 50, 14) + poly([[10, 16], [20, 16], [22, 30], [8, 30]], COL.black) + poly([[44, 16], [54, 16], [56, 30], [42, 30]], COL.black) + ln(20, 56, 44, 56, 2); },
  claves() { return `<g transform="rotate(-35 32 32)">${rect(4, 22, 56, 7, COL.woodD, 3)}${rect(8, 36, 56, 7, COL.wood, 3)}</g>`; },
  maracasPair() { return `<g transform="rotate(-15 20 32)">${ell(20, 22, 10, 13, COL.orange)}${rect(17, 34, 6, 22, COL.woodL, 3)}</g><g transform="rotate(15 44 32)">${ell(44, 22, 10, 13, COL.red)}${rect(41, 34, 6, 22, COL.woodL, 3)}</g>`; },
  castanets() { return ell(20, 34, 11, 14, COL.woodD) + ell(44, 34, 11, 14, COL.woodD) + circ(20, 16, 3, COL.red) + circ(44, 16, 3, COL.red) + ln(20, 18, 20, 22) + ln(44, 18, 44, 22); },
  beater() { return circ(10, 40, 6, COL.gray) + ln(14, 38, 56, 22, 2.4) + circ(56, 22, 6, COL.orange); },
  templeBlock() { return rect(8, 34, 48, 18, COL.wood, 3) + ell(32, 38, 14, 2, COL.woodD) + poly([[8, 34], [56, 34], [50, 26], [14, 26]], COL.woodL); },
  stickRack() { return ln(32, 6, 32, 50) + ln(18, 50, 32, 42) + ln(46, 50, 32, 42) + ln(12, 6, 52, 14, 2.4) + ln(12, 14, 52, 22, 2.4); },
  octapad() { let s = rect(6, 8, 52, 44, COL.black, 4); for (let i = 0; i < 8; i += 1) s += circ(16 + (i % 4) * 11, 22 + Math.floor(i / 4) * 16, 4.6, COL.navy); return s; },
  glockenspiel() { return poly([[6, 28], [58, 20], [58, 36], [6, 40]], COL.black) + [0, 1, 2, 3, 4, 5, 6].map((i) => rect(10 + i * 7, 24 - i * 0.8, 5, 12, COL.steel, 1)).join('') + ln(14, 40, 26, 58) + ln(50, 36, 38, 58); },
  boxDrum() { return rect(14, 8, 36, 44, COL.woodL, 2) + rect(18, 16, 28, 26, COL.gray, 2) + ln(14, 52, 14, 60) + ln(50, 52, 50, 60); },
  shakerPair() { return rect(14, 12, 14, 38, COL.steel, 6) + rect(36, 12, 14, 38, COL.steel, 6) + ln(14, 22, 28, 22, 1.2) + ln(36, 22, 50, 22, 1.2); },
  concertSnare() { return rect(12, 14, 40, 32, COL.gold, 2) + ell(32, 14, 20, 6, COL.cream) + path('M16 44q16 8 32 0', 'none') + ln(18, 20, 20, 44, 1.2) + ln(32, 20, 32, 46, 1.2) + ln(46, 20, 44, 44, 1.2); },
  fieldSnare() { return rect(14, 14, 36, 38, COL.gold, 2) + ell(32, 14, 18, 6, COL.cream) + ln(14, 28, 50, 28, 1.2) + ln(14, 40, 50, 40, 1.2) + ln(32, 52, 32, 60); },
});

// ── keyboards ──
function keysRow(x, y, w, h, count = 14) {
  let s = rect(x, y, w, h, COL.white, 1);
  const kw = w / count; for (let i = 1; i < count; i += 1) s += ln(x + i * kw, y, x + i * kw, y + h, 1);
  for (let i = 0; i < count - 1; i += 1) if (![2, 6, 9, 13].includes(i % 7 + (i >= 7 ? 7 : 0)) && i % 7 !== 2 && i % 7 !== 6) s += rect(x + (i + 0.65) * kw, y, kw * 0.6, h * 0.6, COL.ink, 0.5);
  return s;
}
Object.assign(draw, {
  grandPiano(c = COL.ink, lid = true) { return path('M8 20 Q8 8 24 8 Q52 6 58 24 L58 36 L46 36 L46 28 L8 30Z', c) + (lid ? path('M14 26 Q30 10 52 22', 'none', 'stroke="#9ca3af"') : '') + rect(6, 36, 54, 8, COL.white, 1) + ln(14, 44, 12, 58, 2.4) + ln(52, 44, 54, 58, 2.4) + ln(30, 44, 30, 56, 2.4); },
  upright(c = COL.woodD) { return rect(8, 8, 48, 22, c, 2) + rect(10, 30, 44, 6, COL.white, 1) + rect(8, 36, 48, 20, c, 2) + ln(22, 44, 22, 56) + ln(42, 44, 42, 56); },
  spinet(c = COL.wood) { return rect(8, 6, 48, 18, c, 2) + keysRow(10, 24, 44, 8, 14) + rect(8, 32, 48, 6, c, 2) + ln(12, 38, 12, 58, 2.4) + ln(52, 38, 52, 58, 2.4); },
  organDrawer(c = COL.woodD) { return rect(8, 6, 48, 20, c, 2) + rect(12, 10, 18, 6, COL.cream, 1) + keysRow(10, 26, 44, 10, 14) + rect(8, 36, 48, 20, c, 2) + ln(32, 36, 32, 56, 1.2); },
  cabinet(c = COL.wood, grille = false) { return rect(16, 6, 32, 52, c, 3) + (grille ? rect(20, 12, 24, 40, COL.gray, 2) + ln(20, 20, 44, 20, 1) + ln(20, 28, 44, 28, 1) : rect(20, 12, 24, 40, COL.woodD, 2)); },
  keyboard({ keys = 14, c = COL.black, panel = 1, tall = 0 } = {}) { return rect(6, tall ? 10 : 16, 52, tall ? 24 : 14, c, 3) + (panel ? rect(10, tall ? 14 : 19, 20, 5, COL.sky, 1) + circ(40, tall ? 17 : 21, 2, COL.gray) + circ(47, tall ? 17 : 21, 2, COL.gray) : '') + keysRow(6, tall ? 34 : 30, 52, 16, keys); },
  keyboardOnStand(c = COL.black) { return rect(6, 10, 52, 12, c, 3) + keysRow(6, 22, 52, 10, 14) + ln(14, 34, 50, 56, 2.4) + ln(50, 34, 14, 56, 2.4); },
  doubleStack(c = COL.black) { return rect(8, 8, 48, 8, c, 2) + keysRow(8, 16, 48, 8, 12) + rect(8, 28, 48, 8, c, 2) + keysRow(8, 36, 48, 8, 12) + ln(8, 46, 8, 58, 2.4) + ln(56, 46, 56, 58, 2.4) + ln(8, 52, 56, 52, 2); },
  stage88() { return rect(4, 14, 56, 14, COL.black, 3) + rect(8, 17, 14, 4, COL.sky, 1) + keysRow(4, 28, 56, 20, 22); },
  digitalPiano() { return rect(4, 18, 56, 12, COL.ink, 3) + keysRow(4, 30, 56, 14, 22) + rect(12, 44, 8, 12, COL.ink, 1) + rect(44, 44, 8, 12, COL.ink, 1); },
  synthMod() { let s = rect(4, 12, 56, 40, COL.gray, 2); for (let r = 0; r < 3; r += 1) for (let c = 0; c < 8; c += 1) s += circ(10 + c * 6.4, 20 + r * 11, 2, COL.ink); return s; },
  melodica() { return `<g transform="rotate(-30 32 32)">${rect(6, 24, 48, 16, COL.ink, 3)}${keysRow(10, 24, 40, 8, 11)}${rect(52, 28, 8, 6, COL.red, 2)}</g>`; },
  keytar() { return `<g transform="rotate(-30 32 32)">${rect(4, 26, 40, 12, COL.black, 3)}${keysRow(6, 26, 30, 7, 9)}${rect(42, 28, 18, 5, COL.gray, 2)}${circ(10, 46, 2, COL.red)}</g>`; },
  accordion() { let s = rect(8, 14, 12, 36, COL.red, 2) + rect(44, 14, 12, 36, COL.red, 2); for (let i = 0; i < 6; i += 1) s += rect(20 + i * 4, 16, 3, 32, i % 2 ? COL.ink : COL.red, 0); return s + keysRow(8, 16, 6, 30, 5); },
  harmoniumBox() { return rect(10, 14, 44, 32, COL.woodD, 2) + rect(14, 18, 36, 10, COL.wood, 1) + ln(16, 36, 48, 36, 1.2); },
  stage88B() { return rect(4, 10, 56, 14, COL.ink, 3) + keysRow(4, 24, 56, 22, 22); },
  laptop() { return rect(10, 12, 44, 28, COL.sky, 3) + poly([[4, 42], [60, 42], [54, 52], [10, 52]], COL.steel); },
  bellsOrgan() { let s = rect(8, 6, 48, 8, COL.woodD, 2); for (let i = 0; i < 8; i += 1) s += rect(10 + i * 5.6, 14, 3.4, 38 - (i % 3) * 3, i % 2 ? COL.gold : COL.woodL, 1.4); return s; },
  pedalBoard() { return poly([[8, 48], [56, 48], [60, 36], [4, 36]], COL.ink) + [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ln(10 + i * 5.4, 48, 8 + i * 5.4 + 0, 38, 1, COL.gray)).join(''); },
  sustainPedal() { return poly([[10, 50], [46, 50], [54, 38], [18, 34]], COL.ink) + ln(20, 38, 46, 44, 2, COL.gray) + circ(30, 42, 3, COL.black); },
  benchPiano() { return rect(8, 18, 48, 10, COL.ink, 2) + ln(14, 28, 14, 54, 2.4) + ln(50, 28, 50, 54, 2.4) + ln(14, 44, 50, 44, 1.6); },
  keyStand({ c = COL.ink } = {}) { return rect(4, 12, 56, 6, c, 2) + ln(12, 18, 50, 54, 2.4) + ln(52, 18, 14, 54, 2.4) + ln(10, 56, 18, 56, 3) + ln(46, 56, 54, 56, 3); },
  keyStandDouble() { return rect(4, 8, 56, 5, COL.ink, 2) + rect(4, 20, 56, 5, COL.ink, 2) + ln(12, 25, 50, 56, 2.4) + ln(52, 25, 14, 56, 2.4); },
  keyStandLift() { return poly([[8, 22], [56, 14], [56, 22], [8, 30]], COL.ink) + poly([[6, 50], [54, 46], [58, 52], [10, 56]], COL.steel) + ln(18, 32, 18, 48) + ln(46, 24, 46, 46); },
  toneWheel() { return rect(12, 6, 40, 38, COL.woodD, 2) + rect(16, 10, 32, 22, COL.cream, 1) + keysRow(16, 32, 32, 8, 8) + rect(12, 44, 40, 14, COL.wood, 2); },
  harmonium() { return rect(10, 18, 44, 28, COL.woodD, 2) + keysRow(10, 18, 44, 10, 12) + ln(12, 46, 12, 58, 2.4) + ln(52, 46, 52, 58, 2.4); },
  toyPiano(c = COL.red) { return rect(8, 14, 48, 12, c, 3) + keysRow(8, 26, 48, 10, 12) + ln(12, 36, 12, 56, 2.4) + ln(52, 36, 52, 56, 2.4); },
  petitPiano() { return path('M10 14 Q10 8 30 8 Q52 8 54 28 L54 40 L10 40Z', COL.sunburst) + keysRow(8, 34, 48, 8, 12) + ln(14, 44, 14, 58, 2.4) + ln(50, 44, 50, 58, 2.4); },
  ampBox(c = COL.black) { return rect(14, 12, 36, 38, c, 3) + circ(32, 34, 10, COL.gray) + circ(32, 34, 3, c) + rect(18, 14, 28, 5, COL.gray, 1); },
  controller() { return rect(6, 14, 52, 32, COL.black, 3) + [0, 1, 2, 3].map((i) => circ(14 + i * 12, 22, 3, COL.gray)).join('') + keysRow(8, 30, 48, 14, 12); },
  cableMic() { return circ(32, 14, 10, COL.steel) + ln(32, 24, 30, 38, 3) + path('M30 38 Q8 44 20 56 Q40 64 52 50', 'none'); },
  ampCube() { return rect(10, 12, 44, 40, COL.ink, 3) + circ(32, 34, 12, COL.gray) + circ(32, 34, 4, COL.ink) + [0, 1, 2].map((i) => circ(20 + i * 12, 18, 2, COL.gray)).join(''); },
  rackUnit() { return rect(6, 22, 52, 16, COL.steel, 2) + rect(10, 26, 10, 8, COL.sky, 1) + circ(34, 30, 2.4, COL.ink) + circ(44, 30, 2.4, COL.ink) + circ(52, 30, 2.4, COL.ink); },
});

// ── amps ──
const knobs = (x, y, count, gap) => Array.from({ length: count }, (_, i) => circ(x + i * gap, y, 1.8, COL.gold)).join('');
const speakerCircles = (cx, cy, r, count) => { const pos = count === 1 ? [[0, 0]] : count === 2 ? [[-1, 0], [1, 0]] : count === 4 ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]]; return pos.map(([dx, dy]) => circ(cx + dx * r * 1.1, cy + dy * r * 1.1, r, COL.gray) + circ(cx + dx * r * 1.1, cy + dy * r * 1.1, r * 0.35, COL.ink)).join(''); };
Object.assign(draw, {
  ampHead({ c = COL.black, panel = COL.gold, rack = 0 } = {}) { return rect(6, 22, 52, 22, c, 3) + rect(9, 25, 46, 8, panel, 1) + knobs(13, 29, 8, 5.4) + rect(9, 35, 46, 6, COL.ink, 1) + ln(26, 20, 38, 20, 2) + (rack ? ln(6, 44, 6, 50) + ln(58, 44, 58, 50) : ''); },
  combo({ c = COL.black, cloth = COL.gray, knobsOn = 1, size = 1 } = {}) { const w = 36 * size; const h = 36 * size; const x = 32 - w / 2; const y = 32 - h / 2; return rect(x, y, w, h, c, 3) + rect(x + 3, y + 8, w - 6, h - 11, cloth, 2) + (knobsOn ? knobs(x + 6, y + 4, 5, (w - 12) / 4) : '') + ln(x + w / 2 - 5, y - 2, x + w / 2 + 5, y - 2, 2); },
  cab({ n: count = 4, c = COL.black } = {}) { const w = count === 2 ? 44 : 38; const h = count === 1 ? 36 : 40; return rect(32 - w / 2, 32 - h / 2, w, h, c, 3) + speakerCircles(32, 32, count === 1 ? 11 : count === 2 ? 8 : 7, count); },
  stack({ c = COL.black } = {}) { return rect(14, 6, 36, 14, c, 2) + knobs(18, 12, 6, 5.6) + rect(12, 20, 40, 38, c, 3) + speakerCircles(32, 39, 7, 4); },
  stackTop() { return rect(18, 4, 28, 8, COL.black, 2) + rect(12, 12, 40, 22, COL.black, 3) + speakerCircles(32, 23, 5, 4) + rect(12, 34, 40, 24, COL.black, 3) + speakerCircles(32, 46, 5, 4); },
  tweed() { return rect(10, 16, 44, 34, COL.wood, 3) + rect(14, 22, 36, 24, COL.woodD, 2) + knobs(16, 19, 5, 7) + ln(26, 14, 38, 14, 2); },
  smallCombo() { return rect(14, 20, 36, 28, COL.black, 3) + rect(18, 28, 28, 16, COL.gray, 2) + knobs(20, 24, 4, 7); },
  rackAmp() { return rect(8, 14, 48, 12, COL.steel, 2) + rect(8, 28, 48, 12, COL.steel, 2) + rect(8, 42, 48, 12, COL.steel, 2) + knobs(14, 20, 4, 6) + knobs(14, 34, 5, 5) + knobs(14, 48, 3, 8); },
  floorModeler() { return rect(8, 24, 48, 18, COL.black, 3) + knobs(14, 30, 6, 7.2) + rect(12, 35, 40, 4, COL.navy, 1) + ln(8, 46, 56, 46, 1.2); },
  headSmall() { return rect(8, 26, 48, 14, COL.black, 3) + knobs(14, 33, 6, 7.2) + ln(24, 24, 40, 24, 2); },
  pedalboard() { let s = rect(4, 14, 56, 36, COL.black, 3); for (let r = 0; r < 2; r += 1) for (let c = 0; c < 5; c += 1) s += rect(8 + c * 10.4, 18 + r * 15, 8.4, 12, [COL.red, COL.blue, COL.green, COL.orange, COL.yellow][(c + r) % 5], 1.5) + circ(12 + c * 10.4, 22 + r * 15, 1.2, COL.ink); return s; },
  monitorWedgeAmp() { return poly([[8, 22], [50, 14], [58, 44], [14, 52]], COL.black) + poly([[14, 26], [44, 20], [50, 40], [18, 46]], COL.gray); },
  cabStand() { return `<g transform="rotate(-12 32 30)">${rect(14, 8, 34, 28, COL.black, 4)}${ell(31, 22, 9, 9, COL.gray)}</g>${ln(18, 56, 30, 38, 2.4)}${ln(46, 56, 34, 38, 2.4)}`; },
  powerAmp() { return rect(6, 22, 52, 20, COL.steel, 2) + rect(10, 26, 12, 12, COL.sky, 1) + knobs(30, 32, 4, 7) + ln(6, 44, 6, 50) + ln(58, 44, 58, 50); },
  twoCab() { return rect(8, 8, 22, 22, COL.black, 3) + rect(34, 8, 22, 22, COL.black, 3) + rect(8, 32, 22, 22, COL.black, 3) + rect(34, 32, 22, 22, COL.black, 3) + circ(19, 19, 6, COL.gray) + circ(45, 19, 6, COL.gray) + circ(19, 43, 6, COL.gray) + circ(45, 43, 6, COL.gray); },
  bassCab() { return rect(10, 8, 44, 46, COL.black, 3) + circ(32, 26, 11, COL.gray) + circ(32, 26, 3, COL.ink) + rect(18, 42, 28, 6, COL.ink, 1) + ln(10, 54, 10, 58, 3) + ln(54, 54, 54, 58, 3); },
  slantCab() { return poly([[10, 54], [54, 54], [50, 10], [14, 10]], COL.black) + speakerCircles(32, 32, 7, 4); },
  cableCoil() { return circ(32, 32, 20, 'none') + circ(32, 32, 12, 'none') + circ(32, 32, 16, 'none') + ln(44, 18, 54, 8, 2.4) + rect(50, 4, 8, 6, COL.gray, 1) + ln(20, 46, 12, 54, 2.4); },
  mixerSmall() { let s = rect(6, 16, 52, 32, COL.navy, 3); for (let i = 0; i < 6; i += 1) s += ln(12 + i * 8, 22, 12 + i * 8, 42, 1.2, COL.gray) + rect(10 + i * 8, 30 - (i % 3) * 3, 4, 4, COL.white, 1); return s; },
  powerBrick() { return poly([[10, 40], [34, 26], [58, 40], [34, 54]], COL.black) + poly([[10, 40], [34, 54], [34, 60], [10, 46]], COL.ink) + poly([[34, 54], [58, 40], [58, 46], [34, 60]], COL.navy); },
  twin() { return rect(8, 14, 48, 36, COL.black, 3) + rect(12, 22, 40, 24, COL.cream, 2) + knobs(14, 18, 7, 6) + ln(20, 12, 44, 12, 2); },
  ampPair() { return rect(6, 18, 24, 32, COL.black, 3) + rect(34, 18, 24, 32, COL.black, 3) + circ(18, 34, 8, COL.gray) + circ(46, 34, 8, COL.gray); },
  ampInstrument() { return rect(10, 8, 44, 48, COL.ink, 4) + circ(32, 36, 14, COL.gray) + circ(32, 36, 4, COL.ink) + knobs(16, 15, 5, 8); },
  dualCombo() { return rect(6, 18, 52, 34, COL.black, 3) + speakerCircles(32, 36, 9, 2) + knobs(12, 22, 7, 6.6); },
});

// ── guitars ──
const strumBody = {
  strat: (c) => union([ell(32, 40, 9, 8), ell(32, 52, 12, 9), circ(22, 35, 3.5), circ(42, 33, 3)], c),
  tele: (c) => union([ell(32, 41, 9, 8), ell(33, 52, 11, 9)], c),
  lp: (c) => union([ell(32, 40, 9, 8), ell(32, 52, 13, 10)], c),
  sg: (c) => union([ell(32, 48, 11, 11), poly([[20, 40], [24, 22], [31, 40]], c), poly([[44, 40], [40, 22], [33, 40]], c)], c),
  vee: (c) => union([poly([[32, 36], [46, 62], [38, 62], [32, 50], [26, 62], [18, 62]], c)], c),
  explorer: (c) => union([poly([[32, 34], [44, 44], [37, 62], [31, 52], [21, 60], [20, 44]], c)], c),
  offset: (c) => union([ell(32, 41, 10, 8), ell(30, 52, 13, 9)], c),
  hollow: (c) => union([ell(32, 40, 10, 9), ell(32, 52, 14, 11)], c),
  acoustic: (c) => union([ell(32, 40, 10, 9), ell(32, 53, 15, 11)], c),
  dread: (c) => union([ell(32, 40, 11, 9), ell(32, 53, 16, 11)], c),
  classical: (c) => union([ell(32, 41, 9, 8), ell(32, 52, 13, 10)], c),
  parlor: (c) => union([ell(32, 41, 8, 7), ell(32, 51, 11, 8)], c),
  uke: (c) => union([ell(32, 44, 8, 7), ell(32, 53, 10, 7)], c),
  bassBody: (c) => union([ell(32, 42, 9, 8), ell(33, 54, 12, 8)], c),
  bassHollow: (c) => union([ell(32, 42, 10, 9), ell(32, 53, 13, 9)], c),
  mando: (c) => union([ell(32, 50, 12, 12), circ(37, 36, 4)], c),
  banjo: () => circ(32, 50, 12, COL.white) + circ(32, 50, 9, COL.cream),
  lute: (c) => union([ell(32, 50, 13, 12)], c),
  balalaika: (c) => poly([[32, 38], [46, 62], [18, 62]], c),
  dobro: (c) => union([ell(32, 46, 12, 13)], c),
  lap: (c) => union([rect(26, 34, 12, 26, c, 4)], c),
  harp: () => '',
};
function guitar(shape, { c = COL.red, guard = 0, neck = COL.woodD, head = COL.woodD, pick = 2, tilt = 38, hole = 0, double = 0, long = 0 } = {}) {
  const nx = 32; const top = long ? 0 : 4;
  let s = `<g transform="rotate(${tilt} 32 32)">`;
  s += rect(nx - 2.2, top + 4, 4.4, 34, neck, 1) + rect(nx - 3, top - 2, 6, 8, head, 2);
  if (double) s += rect(nx - 8, top + 6, 4, 32, neck, 1) + rect(nx - 9, top, 6, 8, head, 2);
  s += (strumBody[shape] || strumBody.strat)(c);
  if (guard) s += path('M27 42 Q32 38 37 44 Q35 52 28 52Z', COL.white);
  if (hole) s += circ(32, shape === 'classical' || shape === 'parlor' ? 47 : 48, hole === true || hole === 1 ? 4 : hole, COL.ink);
  for (let i = 0; i < pick; i += 1) s += rect(27, 38 + i * 5, 10, 2.4, COL.ink, 0.6);
  if (shape === 'hollow') s += path('M26 44l2 6M38 44l-2 6', 'none', 'stroke-width="1.4"');
  if (shape === 'banjo') s += ln(24, 50, 40, 50, 1);
  s += `</g>`;
  return s;
}
Object.assign(draw, {
  guitar,
  harp(c = COL.gold, size = 1) { return path('M16 54 L16 12 Q30 4 48 12 L48 24 L16 54Z', 'none', 'stroke-width="3" stroke="' + c + '"') + path('M16 54 L16 12 Q30 4 48 12 L48 24 L16 54Z', 'none') + [0, 1, 2, 3, 4, 5].map((i) => ln(21 + i * 4.6, 12 + i * 1.6, 21 + i * 4.6, 46 - i * 3.6, 1, COL.gray)).join('') + ln(10, 56, 54, 56, 3) + (size ? '' : ''); },
  bow() { return `<g transform="rotate(35 32 32)">${ln(32, 2, 32, 62, 2.4, COL.woodD)}${rect(29, 2, 6, 6, COL.black, 1)}${ln(32, 8, 32, 54, 1.2, COL.cream)}</g>`; },
  violinOnly(c = COL.sunburst, size = 1) { return `<g transform="rotate(0 32 32)">${ln(32, 6, 32, 30, 3, COL.black)}${rect(29, 2, 6, 7, COL.woodD, 2)}${union([ell(32, 34, 9 * size, 8 * size), ell(32, 46, 12 * size, 9 * size)], c)}${ln(28, 38, 28, 44, 1.2)}${ln(36, 38, 36, 44, 1.2)}${rect(26, 49, 12, 2, COL.black, 0.5)}</g>`; },
  instrumentStand() { return ln(32, 8, 32, 46) + ln(32, 46, 16, 58) + ln(32, 46, 48, 58) + ln(32, 46, 32, 58) + ln(22, 16, 42, 16) + ln(22, 16, 22, 24) + ln(42, 16, 42, 24); },
  guitarStandA() { return ln(32, 6, 14, 56) + ln(32, 6, 50, 56) + ln(22, 36, 42, 36) + ln(22, 24, 42, 24); },
  guitarRack() { return rect(6, 14, 52, 6, COL.woodD, 2) + [0, 1, 2, 3, 4].map((i) => rect(12 + i * 9, 6, 3, 10, COL.woodL, 1.4)).join('') + ln(10, 20, 6, 56, 2.4) + ln(54, 20, 58, 56, 2.4) + ln(8, 46, 56, 46, 2.4); },
  hangerStand() { return ln(32, 8, 32, 50, 2.4) + path('M22 10 Q32 -2 42 10', 'none', 'stroke-width="3"') + ln(32, 50, 18, 58, 2.4) + ln(32, 50, 46, 58, 2.4); },
  multiStand() { return ln(8, 56, 56, 56, 2.4) + [0, 1, 2, 3].map((i) => ln(14 + i * 12, 56, 14 + i * 12, 22, 2.4) + path(`M${10 + i * 12} 24 Q${14 + i * 12} 14 ${18 + i * 12} 24`, 'none', 'stroke-width="2"')).join(''); },
  guitarCase() { return rect(8, 24, 48, 20, COL.ink, 6) + rect(40, 20, 10, 5, COL.gray, 2) + ln(14, 30, 50, 30, 1.2, COL.gray); },
  banjoSlide() { return ''; },
  harpLever(c) { return draw.harp(c); },
  flatBack() { return ''; },
});

// ── winds ──
const keyDots = (x0, y0, x1, y1, count) => Array.from({ length: count }, (_, i) => circ(x0 + ((i + 1) / (count + 1)) * (x1 - x0), y0 + ((i + 1) / (count + 1)) * (y1 - y0), 1.7, COL.steel)).join('');
Object.assign(draw, {
  woodwind({ c = COL.steel, len = 1, keys = 6, bell = 0, reed = 0, d = 3 } = {}) { const x0 = 8; const y0 = 56; const x1 = 8 + 48 * len; const y1 = 56 - 48 * len; return ln(x0, y0, x1, y1, d + 2, K) + ln(x0, y0, x1, y1, d, c) + keyDots(x0, y0, x1, y1, keys) + (bell ? circ(x0 + 1, y0 - 1, 4.5, c) : '') + (reed ? ln(x1, y1, x1 + 4, y1 - 4, 2, COL.woodD) : ''); },
  sax({ size = 1, c = COL.gold, curve = 1 } = {}) { return path(`M24 6 Q30 4 32 12 L32 ${38 * size} Q32 ${50 * size} 42 ${48 * size} Q52 ${46 * size} 50 ${36 * size}`, 'none', 'stroke-width="7"') + path(`M24 6 Q30 4 32 12 L32 ${38 * size} Q32 ${50 * size} 42 ${48 * size} Q52 ${46 * size} 50 ${36 * size}`, 'none', `stroke-width="4.4" stroke="${c}"`) + poly([[44, 34 * size], [56, 34 * size], [60, 44 * size], [42, 44 * size]], c) + keyDots(32, 14, 32, 38 * size, 4) + (curve ? ln(18, 8, 26, 6, 2.4, COL.woodD) : ''); },
  bagpipe() { return ell(30, 44, 14, 10, COL.red) + ln(22, 36, 14, 8) + ln(30, 34, 28, 6) + ln(38, 36, 42, 8) + ln(46, 42, 58, 18) + ln(16, 36, 12, 12, 3, COL.woodD); },
  bassoon() { return ln(46, 8, 18, 40, 5) + ln(46, 8, 18, 40, 3, COL.woodD) + ln(18, 40, 40, 56, 4) + ln(18, 40, 40, 56, 2, COL.woodD) + keyDots(46, 8, 18, 40, 4); },
  panpipes() { let s = ''; for (let i = 0; i < 10; i += 1) s += rect(8 + i * 5, 10 + i * 1.8, 4, 40 - i * 1.8, COL.wood, 1.4); return s + ln(8, 24, 56, 30, 2.4, COL.woodD); },
  harmonica() { return rect(6, 24, 52, 16, COL.steel, 2) + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => rect(9 + i * 4.8, 28, 3, 8, COL.ink, 0.6)).join(''); },
  tinWhistle() { return ln(10, 54, 50, 14, 7) + ln(10, 54, 50, 14, 5, COL.gold) + keyDots(10, 54, 50, 14, 6); },
  recorder() { return ln(10, 54, 50, 14, 7) + ln(10, 54, 50, 14, 5, COL.wood) + keyDots(10, 54, 50, 14, 7); },
  ocarina() { return ell(32, 34, 22, 14, COL.wood) + [0, 1, 2, 3].map((i) => circ(22 + i * 7, 32, 2, COL.ink)).join('') + rect(48, 20, 8, 6, COL.woodD, 2); },
  caseOpen(c = COL.black) { return rect(6, 20, 52, 28, c, 3) + ln(10, 34, 54, 34, 1.5, COL.gray) + rect(12, 26, 40, 14, COL.ink, 2) + [0, 1, 2].map((i) => rect(18 + i * 11, 29, 8, 8, COL.red, 1)).join(''); },
  reedCase() { return rect(8, 18, 48, 28, COL.ink, 3) + [0, 1, 2, 3].map((i) => rect(12 + i * 11, 24, 8, 16, COL.woodL, 1)).join(''); },
  mouthpiece() { return poly([[22, 12], [38, 12], [44, 46], [18, 46]], COL.steel) + rect(24, 46, 16, 6, COL.black, 2); },
  neckStrap() { return path('M16 8 Q8 36 32 52 Q56 36 48 8', 'none', 'stroke-width="4"') + path('M16 8 Q8 36 32 52 Q56 36 48 8', 'none', 'stroke="#374151" stroke-width="2.4"') + circ(32, 54, 3, COL.gold); },
  swabs() { return path('M16 10 Q10 40 32 54 Q54 40 48 10', 'none', 'stroke-width="3"') + circ(32, 54, 4, COL.gray); },
  clarinetStand() { return ln(32, 8, 32, 46) + ln(32, 46, 16, 58) + ln(32, 46, 48, 58) + ln(32, 46, 32, 58) + ln(26, 8, 38, 8, 3) + circ(32, 8, 4, COL.black); },
  flutePeg() { return ln(32, 8, 32, 56, 2.4) + ln(18, 56, 46, 56, 3) + rect(28, 10, 8, 14, COL.black, 3); },
  multiPeg() { return ln(10, 56, 54, 56, 3) + [0, 1, 2].map((i) => ln(18 + i * 14, 56, 18 + i * 14, 18 + i * 4, 2.4) + circ(18 + i * 14, 16 + i * 4, 3.4, COL.gold)).join(''); },
  micClip() { return circ(32, 24, 10, COL.black) + path('M24 36 Q32 50 40 36', 'none') + ln(32, 50, 32, 58); },
  reedPad() { return ''; },
});

// ── brass ──
Object.assign(draw, {
  trumpet({ c = COL.gold, size = 1, valves = 3, bellBig = 0 } = {}) { const b = bellBig ? 10 : 7; return path(`M6 40 Q6 52 20 52 L40 52 Q46 52 46 44 L46 36 L${44 + 8 * size} 36`, 'none', 'stroke-width="5"') + path(`M6 40 Q6 52 20 52 L40 52 Q46 52 46 44 L46 36 L${44 + 8 * size} 36`, 'none', `stroke-width="3" stroke="${c}"`) + poly([[48, 36 - b], [60, 26 - b], [60, 46 + b], [48, 36 + b - 0]], c) + ln(14, 38, 38, 38, 3, K) + ln(14, 38, 38, 38, 1.6, c) + Array.from({ length: valves }, (_, i) => ln(20 + i * 6, 30, 20 + i * 6, 40, 2.4) + circ(20 + i * 6, 29, 1.8, COL.white)).join(''); },
  hornCoil({ c = COL.gold } = {}) { return circ(36, 34, 20, 'none') + circ(36, 34, 14, 'none') + circ(36, 34, 20, 'none', '') + path('M16 34 Q6 16 8 10 L22 24', c) + circ(36, 34, 8, COL.steel) + [0, 1, 2, 3].map((i) => ln(36, 34, 36 + 12 * Math.cos(i * 1.57), 34 + 12 * Math.sin(i * 1.57), 1)).join(''); },
  tuba({ c = COL.gold, size = 1 } = {}) { return path(`M22 ${58} L22 ${30 * size} Q22 14 32 14 Q42 14 42 30 L42 56`, 'none', 'stroke-width="9"') + path(`M22 58 L22 ${30 * size} Q22 14 32 14 Q42 14 42 30 L42 56`, 'none', `stroke-width="6" stroke="${c}"`) + poly([[40, 20], [56, 6], [58, 12], [44, 30]], c) + [0, 1, 2].map((i) => rect(28, 30 + i * 5, 8, 3, COL.white, 1)).join(''); },
  sousaphone() { return circ(30, 38, 20, 'none', '') + path('M30 18 Q6 18 8 40 Q10 58 30 58 Q50 58 50 40', 'none', 'stroke-width="9"') + path('M30 18 Q6 18 8 40 Q10 58 30 58 Q50 58 50 40', 'none', 'stroke-width="6" stroke="#f0c14b"') + poly([[34, 4], [60, 4], [60, 30], [38, 30]], COL.gold) + ell(48, 17, 9, 12, COL.brassD); },
  trombone({ c = COL.gold, bass = 0 } = {}) { return ln(8, 24, 52, 10, 4) + ln(8, 24, 52, 10, 2, COL.steel) + ln(8, 32, 52, 18, 4) + ln(8, 32, 52, 18, 2, COL.steel) + path('M8 24 Q2 28 8 32', 'none') + poly([[40, 40], [58, 28], [60, 52], [40, 50]], c) + ln(46, 22, 46, 38, 3) + (bass ? circ(30, 44, 6, c) : ''); },
  mute({ c = COL.steel, band = COL.red, h = 1 } = {}) { return rect(26, 6, 12, 8, c === COL.steel ? COL.white : c, 3) + path(`M26 14 L22 ${34 * h} Q8 ${40 * h} 12 ${52} L52 52 Q56 ${40 * h} 42 ${34 * h} L38 14Z`, c) + rect(14, 46, 36, 5, band, 2); },
  muteStraight(c = COL.gray) { return path('M26 6 L38 6 L36 24 L50 50 L14 50 L28 24Z', c) + rect(18, 46, 28, 5, COL.red, 2); },
  muteBullet(c = COL.gold) { return ell(32, 36, 16, 22, c) + rect(26, 6, 12, 10, COL.steel, 3) + rect(20, 40, 24, 4, COL.red, 1); },
  muteBell() { return path('M22 10 L42 10 L50 54 L14 54Z', COL.gold) + rect(26, 4, 12, 8, COL.steel, 2) + ln(24, 24, 40, 24, 1.2); },
  mutePlunger() { return path('M12 22 Q32 -2 52 22Z', COL.black) + ln(32, 22, 32, 54, 5, COL.woodD) + ln(32, 22, 32, 54, 3, COL.woodL); },
  hornStand() { return poly([[26, 6], [38, 6], [44, 28], [20, 28]], COL.gold) + ln(32, 28, 32, 48) + ln(32, 48, 16, 58) + ln(32, 48, 48, 58); },
  tripodStand() { return ln(32, 6, 32, 50, 2.4) + ln(32, 24, 14, 56) + ln(32, 24, 50, 56) + ln(32, 24, 32, 56); },
  hornStandBell() { return path('M20 8 Q32 4 44 8 L36 36 L28 36Z', COL.gold) + ln(32, 36, 32, 50) + ln(32, 50, 16, 58) + ln(32, 50, 48, 58) + ln(32, 50, 32, 58); },
  gigBag() { return rect(8, 18, 48, 30, COL.ink, 8) + rect(20, 12, 24, 8, COL.ink, 3) + rect(14, 28, 14, 12, COL.gray, 2) + rect(36, 28, 14, 12, COL.gray, 2); },
  micOnBell() { return ln(46, 8, 20, 40, 5) + circ(46, 8, 7, COL.black) + ln(20, 40, 16, 56, 3); },
  clipMic() { return ln(10, 10, 38, 40, 5) + circ(10, 10, 6, COL.black) + ln(38, 40, 38, 56, 3) + ln(26, 56, 50, 56, 3); },
  bellMic2() { return path('M10 12 Q32 -4 54 12 L40 40 L24 40Z', COL.gold) + circ(32, 22, 6, COL.black); },
  mutePair() { return path('M10 10 Q26 8 26 28 L20 54 L6 54 Q4 30 10 10Z', COL.gold) + path('M40 10 Q56 8 56 28 L50 54 L36 54 Q34 30 40 10Z', COL.gold); },
  musicStandSmall() { return poly([[12, 6], [52, 6], [48, 30], [16, 30]], COL.ink) + ln(32, 30, 32, 52) + ln(32, 52, 18, 58) + ln(32, 52, 46, 58); },
  hornPair() { return ln(18, 6, 18, 52, 3) + ln(32, 6, 32, 52, 3) + ln(46, 6, 46, 52, 3) + ln(8, 56, 56, 56, 3); },
  paddedCase() { return rect(6, 18, 52, 30, COL.ink, 8) + rect(18, 12, 28, 8, COL.ink, 3) + rect(12, 28, 16, 12, COL.gray, 2) + rect(34, 28, 16, 12, COL.gray, 2); },
  brassCleaner() { return rect(22, 10, 20, 40, COL.steel, 4) + rect(26, 4, 12, 8, COL.black, 2) + ln(22, 30, 42, 30, 1.2); },
});

// ── audio & stage infrastructure / accessories ──
Object.assign(draw, {
  handheldMic({ c = COL.black, head = COL.steel, tilt = 38 } = {}) { return `<g transform="rotate(${tilt} 32 32)">${rect(27, 22, 10, 36, c, 4)}${circ(32, 14, 11, head)}${ln(24, 14, 40, 14, 1)}${ln(26, 10, 38, 10, 1)}</g>`; },
  micStandStraight() { return ln(32, 6, 32, 52, 2.4) + circ(32, 6, 4, COL.black) + ln(16, 58, 32, 52, 3) + ln(48, 58, 32, 52, 3); },
  micStandBoom() { return ln(32, 54, 32, 18, 2.4) + ln(32, 18, 14, 8, 2.4) + circ(12, 7, 4, COL.black) + ln(18, 58, 32, 54, 3) + ln(46, 58, 32, 54, 3) + circ(32, 54, 2, COL.gold); },
  headset() { return path('M14 32 Q14 8 32 8 Q50 8 50 32', 'none', 'stroke-width="3"') + rect(8, 28, 10, 16, COL.black, 4) + rect(46, 28, 10, 16, COL.black, 4) + path('M14 44 Q16 54 28 56', 'none') + circ(30, 56, 3, COL.black); },
  lavalier() { return path('M18 8 L18 30 Q18 44 32 44 Q46 44 46 30 L46 8', 'none') + ell(18, 8, 5, 8, COL.black) + ell(46, 8, 5, 8, COL.black); },
  clipOn() { return path('M10 26 Q14 14 24 22 L30 40 Q22 44 18 38Z', COL.black) + path('M54 26 Q50 14 40 22 L34 40 Q42 44 46 38Z', COL.black) + ln(32, 40, 32, 54); },
  shotgun() { return rect(8, 18, 36, 12, COL.black, 6) + ln(44, 24, 56, 24, 4) + ln(24, 30, 24, 52) + ln(14, 56, 34, 56, 3) + ln(24, 52, 14, 56) + ln(24, 52, 34, 56); },
  largeDiaphragm() { return rect(24, 6, 16, 28, COL.steel, 8) + path('M16 22 Q16 42 32 42 Q48 42 48 22', 'none') + ln(32, 42, 32, 54) + ln(22, 56, 42, 56, 3); },
  smallCondenser() { return rect(26, 4, 12, 34, COL.steel, 4) + rect(26, 38, 12, 14, COL.black, 2) + ln(32, 52, 32, 58); },
  stereoBar() { return circ(16, 24, 7, COL.black) + circ(48, 24, 7, COL.black) + ln(16, 31, 16, 36) + ln(48, 31, 48, 36) + ln(10, 38, 54, 38, 3) + ln(32, 38, 32, 56) + ln(22, 58, 42, 58, 3); },
  acousticPickup() { return guitar('acoustic', { c: COL.wood, hole: 3, pick: 0, tilt: 30 }); },
  hangingMic() { return ln(16, 8, 32, 14) + ln(48, 8, 32, 14) + ln(32, 14, 32, 22, 2) + path('M24 22 L40 22 L36 50 L28 50Z', COL.steel); },
  ribbonMic() { return rect(24, 4, 16, 32, COL.steel, 8) + path('M16 28 Q16 44 32 44 Q48 44 48 28', 'none') + ln(32, 44, 32, 54) + ln(22, 58, 42, 58, 3); },
  diBox(c = COL.blue) { return poly([[8, 32], [32, 20], [56, 32], [32, 44]], c) + poly([[8, 32], [32, 44], [32, 52], [8, 40]], COL.navy) + poly([[32, 44], [56, 32], [56, 40], [32, 52]], c) + circ(24, 32, 2, COL.white) + circ(40, 32, 2, COL.white); },
  stageBox() { let s = rect(8, 14, 48, 36, COL.navy, 3); for (let r = 0; r < 3; r += 1) for (let c = 0; c < 8; c += 1) s += circ(14 + c * 5.2, 22 + r * 9, 1.8, COL.gray); return s; },
  splitter() { return rect(6, 20, 52, 26, COL.blue, 3) + [0, 1, 2, 3, 4, 5].map((i) => circ(12 + i * 8, 29, 2.4, COL.white)).join('') + [0, 1, 2, 3, 4, 5].map((i) => circ(12 + i * 8, 39, 2.4, COL.ink)).join(''); },
  iemBodypack() { return rect(14, 14, 24, 36, COL.black, 4) + circ(22, 24, 3, COL.blue) + circ(30, 24, 3, COL.blue) + rect(18, 34, 16, 10, COL.ink, 2) + path('M38 20 Q56 10 52 36', 'none'); },
  rxRack() { return rect(6, 28, 52, 18, COL.black, 3) + ln(18, 28, 14, 6) + ln(44, 28, 48, 6) + knobs(14, 37, 4, 8) + rect(40, 33, 14, 8, COL.sky, 1); },
  wedge() { return poly([[6, 40], [50, 20], [58, 44], [14, 52]], COL.black) + poly([[14, 42], [44, 28], [50, 42], [20, 48]], COL.gray) + circ(34, 38, 5, COL.ink); },
  sideFill() { return poly([[6, 50], [58, 50], [46, 14], [18, 14]], COL.black) + circ(32, 26, 6, COL.gray) + circ(32, 42, 7, COL.gray); },
  subBox() { return rect(10, 10, 44, 44, COL.black, 4) + circ(32, 32, 16, COL.gray) + circ(32, 32, 6, COL.ink); },
  nearfield() { return rect(18, 6, 28, 48, COL.black, 3) + circ(32, 20, 6, COL.gray) + circ(32, 40, 9, COL.gray) + ln(24, 58, 40, 58, 3); },
  speakerOnStand() { return rect(20, 4, 24, 26, COL.black, 3) + circ(32, 12, 4, COL.gray) + circ(32, 22, 5, COL.gray) + ln(32, 30, 32, 50, 2.4) + ln(32, 50, 18, 58) + ln(32, 50, 46, 58) + ln(32, 50, 32, 58); },
  ampRack() { return rect(14, 6, 36, 50, COL.ink, 2) + [0, 1, 2, 3, 4, 5].map((i) => rect(17, 9 + i * 8, 30, 6, COL.gray, 1)).join(''); },
  powerCase() { return rect(10, 14, 44, 36, COL.ink, 3) + rect(14, 20, 36, 24, COL.gray, 2) + circ(24, 32, 4, COL.red) + circ(40, 32, 4, COL.red); },
  cableXlr() { return path('M8 36 Q4 20 28 20 Q50 20 50 36 Q50 52 28 52 Q10 52 12 40', 'none', 'stroke-width="5"') + path('M8 36 Q4 20 28 20 Q50 20 50 36 Q50 52 28 52 Q10 52 12 40', 'none', 'stroke="#9ca3af" stroke-width="2.4"') + rect(50, 30, 10, 8, COL.steel, 1); },
  cableCoil2() { return draw.cableCoil(); },
  tvScreen() { return rect(8, 10, 48, 36, COL.ink, 3) + rect(12, 14, 40, 28, COL.sky, 1) + ln(24, 52, 40, 52, 3) + ln(32, 46, 32, 52); },
  stoolWood(c = COL.wood) { return ell(32, 12, 13, 4, c) + ln(22, 14, 18, 56, 3, COL.woodD) + ln(42, 14, 46, 56, 3, COL.woodD) + ln(20, 38, 44, 38, 2, COL.woodD) + ln(32, 14, 32, 56, 2, COL.woodD); },
  stoolBar() { return ell(32, 12, 14, 5, COL.wood) + ln(22, 16, 20, 56, 3, COL.woodD) + ln(42, 16, 44, 56, 3, COL.woodD) + ln(22, 40, 42, 40, 2, COL.woodD) + ln(20, 56, 44, 56, 2, COL.woodD); },
  stoolSwivel() { return ell(32, 12, 14, 5, COL.wood) + ln(32, 16, 32, 38, 3, COL.woodD) + path('M32 38 Q18 46 16 58M32 38 Q46 46 48 58', 'none', 'stroke="#8b5a2b" stroke-width="3"'); },
  stoolDrum() { return ell(32, 12, 14, 5, COL.black) + ln(32, 17, 32, 42, 2.4) + ln(32, 42, 18, 56, 2) + ln(32, 42, 46, 56, 2) + ln(32, 42, 32, 56, 2); },
  benchBlack() { return rect(8, 18, 48, 8, COL.ink, 2) + ln(12, 26, 12, 54, 3) + ln(52, 26, 52, 54, 3) + ln(12, 40, 52, 40, 2); },
  musicStandA(grid = 1) { return poly([[10, 6], [54, 6], [50, 30], [14, 30]], COL.ink) + (grid ? [0, 1, 2].map((i) => ln(12 + i * 3, 12 + i * 6, 52 - i * 3, 12 + i * 6, 1, COL.gray)).join('') : '') + ln(32, 30, 32, 52, 2.4) + ln(32, 52, 18, 58, 2.4) + ln(32, 52, 46, 58, 2.4); },
  musicStandWide() { return rect(6, 6, 52, 24, COL.ink, 2) + [0, 1, 2].map((i) => ln(8, 12 + i * 6, 56, 12 + i * 6, 1, COL.gray)).join('') + ln(32, 30, 32, 52, 2.4) + ln(32, 52, 18, 58, 2.4) + ln(32, 52, 46, 58, 2.4); },
  conductorStand() { return poly([[10, 6], [54, 6], [54, 26], [10, 26]], COL.ink) + ln(32, 26, 32, 52, 3) + ln(32, 52, 14, 58, 3) + ln(32, 52, 50, 58, 3) + rect(12, 30, 40, 3, COL.gray, 1); },
  tabletStand() { return poly([[14, 8], [50, 8], [50, 34], [14, 34]], COL.navy) + rect(17, 11, 30, 20, COL.sky, 1) + ln(32, 34, 32, 52, 2.4) + ln(32, 52, 18, 58, 2.4) + ln(32, 52, 46, 58, 2.4); },
  tablet() { return rect(14, 8, 36, 48, COL.ink, 4) + rect(18, 12, 28, 40, COL.sky, 2); },
  lightStand() { return ln(32, 52, 32, 14, 2.4) + ln(32, 14, 48, 8) + ln(18, 58, 32, 52, 3) + ln(46, 58, 32, 52, 3) + path('M44 4 L54 10 L50 18 L40 12Z', COL.gray); },
  scoreCabinet() { return rect(10, 8, 44, 44, COL.ink, 3) + rect(14, 12, 36, 14, COL.gray, 2) + rect(14, 28, 36, 14, COL.gray, 2); },
  riserStep() { return poly([[6, 32], [54, 32], [60, 22], [12, 22]], COL.lgray) + rect(6, 32, 48, 12, COL.gray, 1); },
  floorFan() { return circ(32, 28, 20, COL.black) + circ(32, 28, 15, COL.sky) + [0, 1, 2].map((i) => path(`M32 28 Q${32 + 10 * Math.cos(i * 2.1)} ${28 + 10 * Math.sin(i * 2.1)} ${32 + 14 * Math.cos(i * 2.1 + 0.6)} ${28 + 14 * Math.sin(i * 2.1 + 0.6)}`, 'none')).join('') + ln(18, 54, 46, 54, 3) + ln(32, 48, 32, 54); },
  clock() { return circ(32, 32, 24, COL.white) + ln(32, 32, 32, 16, 2.4) + ln(32, 32, 42, 38, 2) + circ(32, 32, 2, COL.ink); },
  tabletMount() { return poly([[10, 40], [54, 40], [58, 54], [6, 54]], COL.ink) + poly([[14, 38], [38, 14], [56, 18], [50, 38]], COL.sky); },
  tripod() { return ln(32, 10, 32, 38) + ln(32, 38, 16, 58) + ln(32, 38, 48, 58) + ln(32, 38, 32, 58) + rect(22, 4, 20, 10, COL.black, 3) + circ(40, 9, 3, COL.sky); },
  videoCam() { return rect(10, 20, 30, 22, COL.black, 4) + rect(40, 24, 14, 14, COL.ink, 3) + circ(52, 31, 5, COL.sky) + ln(18, 42, 18, 54) + ln(32, 42, 32, 54); },
  gaffer() { return circ(32, 32, 22, COL.gray) + circ(32, 32, 11, COL.white) + path('M54 40 Q60 50 52 56', 'none'); },
  cableRamp() { return poly([[6, 44], [20, 22], [58, 22], [58, 44]], COL.ink) + rect(14, 30, 44, 6, COL.yellow, 1); },
  tapeRoll() { return ell(32, 32, 24, 18, COL.gray) + ell(32, 32, 11, 7, COL.white); },
  hazardTape() { return poly([[6, 30], [54, 22], [58, 36], [10, 44]], COL.yellow) + poly([[16, 28], [24, 27], [22, 41], [14, 42]], COL.ink) + poly([[32, 25], [40, 24], [38, 38], [30, 39]], COL.ink); },
  roadCase(c = COL.ink) { return rect(6, 18, 52, 32, c, 3) + rect(10, 22, 44, 24, COL.black, 2) + circ(14, 22, 2, COL.gray) + circ(50, 22, 2, COL.gray) + rect(26, 14, 12, 5, COL.gray, 2) + ln(10, 50, 10, 56, 3) + ln(54, 50, 54, 56, 3); },
  rackCase() { return rect(8, 8, 48, 46, COL.ink, 3) + [0, 1, 2, 3, 4].map((i) => rect(12, 12 + i * 8, 40, 6, COL.gray, 1)).join('') + ln(10, 54, 10, 58, 3) + ln(54, 54, 54, 58, 3); },
  flightCase() { return rect(6, 22, 52, 22, COL.ink, 3) + ln(6, 33, 58, 33, 1.5, COL.gray) + circ(14, 28, 1.8, COL.gray) + circ(50, 28, 1.8, COL.gray) + circ(14, 39, 1.8, COL.gray) + circ(50, 39, 1.8, COL.gray); },
  powerDistro() { return rect(12, 8, 40, 48, COL.ink, 4) + [0, 1, 2].map((i) => circ(32, 20 + i * 14, 5, COL.gray)).join(''); },
  coolerBox() { return poly([[6, 40], [34, 24], [58, 36], [30, 52]], COL.black) + poly([[6, 40], [30, 52], [30, 58], [6, 46]], COL.ink); },
  horn() { return poly([[8, 22], [20, 18], [56, 8], [56, 48], [20, 40], [8, 36]], COL.black) + rect(8, 22, 12, 14, COL.gray, 2); },
  wheelClip() { return ''; },
  amp1() { return ''; },
  stageRug() { return draw.rug(); },
});

export const SECTION_COLORS = { Drums: COL.red };
