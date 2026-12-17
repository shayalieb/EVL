import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionCapacity, seatingCapacity, seatingSummary, sectionSize, defaultSeatingPosition, seatingLayout } from '../../src/lib/canvasEngine/seating.js';

const scene = { unit: 'ft', scalePxPerUnit: 20, stage: { width: 40, depth: 24, audienceEdge: 'bottom' }, seating: [
  { id: 'a', name: 'Orchestra', kind: 'rows', rows: 10, seatsPerRow: 20, x: 0, y: 28 },
  { id: 'b', name: 'Tables', kind: 'tables', tables: 6, seatsPerTable: 8, tablesPerRow: 3, x: 0, y: 60 },
  { id: 'c', name: 'Pit', kind: 'standing', capacity: 150, width: 30, depth: 12, x: 5, y: 26 },
] };

test('capacity adds up rows, tables and standing areas', () => {
  assert.equal(sectionCapacity(scene.seating[0]), 200);
  assert.equal(sectionCapacity(scene.seating[1]), 48);
  assert.equal(sectionCapacity(scene.seating[2]), 150);
  assert.equal(seatingCapacity(scene), 398);
  assert.equal(seatingSummary(scene), 'Seating for 398: Orchestra 200, Tables 48, Pit 150 standing');
  assert.equal(seatingSummary({}), '');
});

test('values are clamped so a bad scene cannot explode the canvas', () => {
  assert.equal(sectionCapacity({ kind: 'rows', rows: 100000, seatsPerRow: 100000 }), 100 * 100);
  assert.equal(sectionCapacity({ kind: 'rows', rows: -3, seatsPerRow: 'x' }), 1 * 10);
});

test('a new section starts just past the audience edge, centred', () => {
  const size = sectionSize({ kind: 'rows', rows: 5, seatsPerRow: 10 }, 'ft');
  assert.deepEqual(defaultSeatingPosition(scene, size), { x: (40 - 20) / 2, y: 28 });
  assert.equal(defaultSeatingPosition({ ...scene, stage: { ...scene.stage, audienceEdge: 'top' } }, size).y, -4 - size.depth);
  assert.equal(defaultSeatingPosition({ ...scene, stage: { ...scene.stage, audienceEdge: 'right' } }, size).x, 44);
});

test('layout places one seat per seat inside the section box', () => {
  const geometry = { x: 48, y: 58, scale: 20 };
  const layout = seatingLayout(scene.seating[0], scene, geometry);
  assert.equal(layout.seats.length, 200);
  for (const seat of layout.seats) {
    assert.ok(seat.x > layout.box.x && seat.x < layout.box.x + layout.box.width);
    assert.ok(seat.y > layout.box.y && seat.y < layout.box.y + layout.box.height);
  }
  assert.equal(seatingLayout(scene.seating[1], scene, geometry).tables.length, 6);
});
