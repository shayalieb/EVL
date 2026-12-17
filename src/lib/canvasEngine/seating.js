// Audience seating beside the stage plot. A scene holds `seating`: a list of sections laid out in the scene's own
// unit, measured from the stage's top-left corner (so a section in front of a bottom-facing stage has y > stage depth).
//
//   rows     theatre-style rows: { rows, seatsPerRow }
//   tables   round tables:       { tables, seatsPerTable, tablesPerRow }
//   standing general admission:  { capacity, width, depth }

export const SEATING_KINDS = [
  { id: 'rows', label: 'Rows of seats' },
  { id: 'tables', label: 'Tables' },
  { id: 'standing', label: 'Standing / general admission' },
];

const PITCH = { ft: { seat: 2, row: 3, table: 8 }, m: { seat: 0.6, row: 0.9, table: 2.4 }, in: { seat: 24, row: 36, table: 96 } };
export const seatingPitch = (unit) => PITCH[unit] || PITCH.ft;
const clampInt = (value, min, max, fallback) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export function sectionSize(section, unit) {
  const pitch = seatingPitch(unit);
  if (section.kind === 'standing') return { width: Math.max(1, Number(section.width) || pitch.table * 2), depth: Math.max(1, Number(section.depth) || pitch.table) };
  if (section.kind === 'tables') {
    const perRow = clampInt(section.tablesPerRow, 1, 40, 4);
    const tables = clampInt(section.tables, 1, 400, 1);
    return { width: perRow * pitch.table, depth: Math.ceil(tables / perRow) * pitch.table };
  }
  return { width: clampInt(section.seatsPerRow, 1, 100, 10) * pitch.seat, depth: clampInt(section.rows, 1, 100, 5) * pitch.row };
}

export function sectionCapacity(section) {
  if (section.kind === 'standing') return clampInt(section.capacity, 0, 100000, 0);
  if (section.kind === 'tables') return clampInt(section.tables, 1, 400, 1) * clampInt(section.seatsPerTable, 1, 20, 8);
  return clampInt(section.rows, 1, 100, 5) * clampInt(section.seatsPerRow, 1, 100, 10);
}

export function seatingCapacity(scene) {
  return (scene?.seating || []).reduce((total, section) => total + sectionCapacity(section), 0);
}

// One line for the rider: "Seating for 320: Orchestra 200, Balcony 120 (standing)".
export function seatingSummary(scene) {
  const sections = scene?.seating || [];
  if (!sections.length) return '';
  const parts = sections.map((section) => `${section.name || 'Section'} ${sectionCapacity(section)}${section.kind === 'standing' ? ' standing' : ''}`);
  return `Seating for ${seatingCapacity(scene)}: ${parts.join(', ')}`;
}

// Where a new section starts: just beyond the audience edge, centred on the stage.
export function defaultSeatingPosition(scene, size, gap = 4) {
  const stage = scene.stage || {};
  const width = stage.width || 40;
  const depth = stage.depth || 24;
  const edge = stage.audienceEdge || 'bottom';
  if (edge === 'top') return { x: (width - size.width) / 2, y: -gap - size.depth };
  if (edge === 'left') return { x: -gap - size.width, y: (depth - size.depth) / 2 };
  if (edge === 'right') return { x: width + gap, y: (depth - size.depth) / 2 };
  return { x: (width - size.width) / 2, y: depth + gap };
}

// Pixel geometry for drawing: the section box plus every seat/table centre, in canvas pixels.
export function seatingLayout(section, scene, stageGeometry) {
  const scale = stageGeometry.scale;
  const unit = scene.unit;
  const pitch = seatingPitch(unit);
  const size = sectionSize(section, unit);
  const left = stageGeometry.x + (Number(section.x) || 0) * scale;
  const top = stageGeometry.y + (Number(section.y) || 0) * scale;
  const box = { x: left, y: top, width: size.width * scale, height: size.depth * scale };
  const seats = [];
  const tables = [];
  if (section.kind === 'rows') {
    const rows = clampInt(section.rows, 1, 100, 5);
    const perRow = clampInt(section.seatsPerRow, 1, 100, 10);
    for (let r = 0; r < rows; r += 1) for (let s = 0; s < perRow; s += 1) seats.push({ x: left + (s + 0.5) * pitch.seat * scale, y: top + (r + 0.5) * pitch.row * scale });
  } else if (section.kind === 'tables') {
    const perRow = clampInt(section.tablesPerRow, 1, 40, 4);
    const count = clampInt(section.tables, 1, 400, 1);
    for (let t = 0; t < count; t += 1) tables.push({ x: left + ((t % perRow) + 0.5) * pitch.table * scale, y: top + (Math.floor(t / perRow) + 0.5) * pitch.table * scale, seats: clampInt(section.seatsPerTable, 1, 20, 8) });
  }
  return { box, seats, tables, seatRadius: Math.max(2, pitch.seat * scale * 0.32), tableRadius: pitch.table * scale * 0.22 };
}
