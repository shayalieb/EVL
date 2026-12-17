import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStagePlotSvg } from '../../src/lib/stagePlotSvg.js';

const scene = (extra = {}) => ({
  unit: 'ft', scalePxPerUnit: 20, gridSpacing: 5,
  stage: { width: 40, depth: 24, x: 48, y: 58, shape: 'rectangle', audienceEdge: 'bottom', showGrid: true, showCenterLine: true },
  layers: [{ id: 'l1', visible: true }, { id: 'hidden', visible: false }],
  zones: [], seating: [], strokes: [], annotations: [], elements: [], ...extra,
});
const icons = { mic: { label: 'Vocal Mic', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="8"/></svg>' } };

test('a plot becomes a standalone vector SVG with the stage, icons and labels', () => {
  const svg = buildStagePlotSvg(scene({
    zones: [{ id: 'z', name: 'Drum riser', x: 2, y: 2, width: 8, depth: 6, height: 2 }],
    seating: [{ id: 's', kind: 'rows', name: 'Orchestra', rows: 2, seatsPerRow: 3, x: 0, y: 28 }],
    elements: [{ id: 'a', layerId: 'l1', iconId: 'mic', x: 400, y: 300, rotation: 90, label: 'Lead <&> Vox' }, { id: 'b', layerId: 'hidden', iconId: 'mic', x: 100, y: 100 }],
    annotations: [{ id: 'n', layerId: 'l1', x: 100, y: 500, style: 'note', text: '<p>Check <b>wedges</b></p>' }],
  }), { icons, elementNumbers: { a: 3 }, title: 'Gig — Page 1' });
  assert.ok(svg.startsWith('<?xml'));
  assert.match(svg, /<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="/);
  assert.match(svg, /40 ft WIDE/);
  assert.match(svg, /AUDIENCE \/ DOWNSTAGE \(DS\)/);
  assert.match(svg, /Drum riser · \+2 ft/);
  assert.match(svg, /Orchestra · 6 seats/);
  assert.equal((svg.match(/<circle cx=[^>]*r="[\d.]+" fill="#64748b"\/>/g) || []).length, 6, 'one dot per seat');
  assert.match(svg, /Lead &lt;&amp;&gt; Vox/, 'text is escaped');
  assert.match(svg, /Check wedges/);
  assert.match(svg, /Gig — Page 1/);
  assert.equal((svg.match(/<svg x=/g) || []).length, 1, 'the hidden layer is left out; one icon embedded');
});

test('output carries no script and survives hostile icon markup and text', () => {
  const evil = { x: { label: 'X', svg: '<svg viewBox="0 0 1 1" onload="alert(1)"><script>alert(2)</script><rect/></svg>' } };
  const svg = buildStagePlotSvg(scene({ elements: [{ id: 'a', layerId: 'l1', iconId: 'x', x: 300, y: 300, label: '"><script>alert(3)</script>' }] }), { icons: evil });
  assert.ok(!/<script/i.test(svg));
  assert.ok(!/onload=/i.test(svg));
});

test('every stage shape produces a drawable outline and the view box contains the seating', () => {
  for (const shape of ['rectangle', 'rounded', 'thrust', 'circle', 'semicircle', 'lshape']) {
    const svg = buildStagePlotSvg(scene({ stage: { ...scene().stage, shape } }));
    assert.match(svg, /<(polygon|rect) /, shape);
  }
  const svg = buildStagePlotSvg(scene({ seating: [{ id: 's', kind: 'standing', name: 'Pit', capacity: 100, width: 30, depth: 10, x: 5, y: 40 }] }));
  const [, , , h] = svg.match(/viewBox="([-\d. ]+)"/)[1].split(' ').map(Number);
  assert.ok(h > (58 + 24 * 20) - 58, 'view box is tall enough for the seating');
});
