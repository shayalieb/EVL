import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGE_LAYOUTS, layoutForStage } from '../../src/lib/stagePlotLayouts.js';

const stage = { x: 100, y: 200, width: 40, depth: 24 };
const scale = 20;
const bounds = { left: 100, right: 100 + 40 * 20, top: 200, bottom: 200 + 24 * 20 };

for (const audienceEdge of ['bottom', 'top', 'left', 'right']) {
  test(`every layout stays on the stage and puts its front line toward the audience (${audienceEdge})`, () => {
    for (const layout of STAGE_LAYOUTS) {
      const { elements } = layoutForStage(layout, { stage: { ...stage, audienceEdge }, scale }, { layerId: 'l1' });
      assert.equal(new Set(elements.map((e) => e.id)).size, elements.length, `${layout.id}: unique ids`);
      for (const e of elements) {
        assert.equal(e.rotation, { bottom: 0, top: 180, left: 90, right: -90 }[audienceEdge]);
        assert.ok(e.x >= bounds.left && e.x <= bounds.right && e.y >= bounds.top && e.y <= bounds.bottom, `${layout.id}: ${e.iconId} inside the stage`);
      }
    }
    // The rock band's lead vocal is downstage of its drums, so it must be nearer the audience edge.
    const rock = STAGE_LAYOUTS.find((l) => l.id === 'rock-band');
    const { elements } = layoutForStage(rock, { stage: { ...stage, audienceEdge }, scale }, { layerId: 'l1' });
    const drums = elements.find((e) => e.iconId === 'drum-kit');
    const lead = elements.find((e) => e.iconId === 'vocal-mic');
    const distanceToAudience = (e) => ({ bottom: bounds.bottom - e.y, top: e.y - bounds.top, left: e.x - bounds.left, right: bounds.right - e.x }[audienceEdge]);
    assert.ok(distanceToAudience(lead) < distanceToAudience(drums));
  });
}

test('channel rows point at real icons, and every layout icon id exists', () => {
  // The icon module imports without file extensions (fine for Vite, not Node), so read its ids from the source.
  const source = readFileSync(new URL('../../src/lib/canvasEngine/stagePlotIcons.js', import.meta.url), 'utf8');
  const STAGE_PLOT_ICONS = Object.fromEntries([...source.matchAll(/^    id: '([a-z0-9-]+)'/gm)].map((m) => [m[1], true]));
  for (const layout of STAGE_LAYOUTS) {
    const { elements, channels } = layoutForStage(layout, { stage: { ...stage, audienceEdge: 'bottom' }, scale }, { layerId: 'l1' });
    for (const e of elements) assert.ok(STAGE_PLOT_ICONS[e.iconId], `${layout.id}: unknown icon ${e.iconId}`);
    const ids = new Set(elements.map((e) => e.id));
    const linked = channels.filter((c) => c.elementId);
    assert.equal(new Set(linked.map((c) => c.elementId)).size, linked.length, `${layout.id}: one row per icon`);
    for (const c of linked) assert.ok(ids.has(c.elementId));
    for (const c of channels) assert.ok(c.source);
  }
});
