import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyScene, addElement } from '../../src/lib/canvasEngine/sceneModel.js';
import { stagePixelGeometry } from '../../src/lib/canvasEngine/stageGeometry.js';
import { fitBoundsToViewport, sceneContentBounds } from '../../src/lib/stagePlotCapture.js';

// How much of the saved picture the stage itself takes up.
function stageShare(scene, viewport = { width: 1000, height: 600 }) {
  const bounds = sceneContentBounds(scene);
  const fit = fitBoundsToViewport(bounds, viewport.width, viewport.height);
  const g = stagePixelGeometry(scene);
  return { share: (g.widthPx * fit.scale) / fit.crop.width, shareDepth: (g.depthPx * fit.scale) / fit.crop.height, fit };
}

test('an empty stage fills the picture', () => {
  const { share, shareDepth } = stageShare(createEmptyScene());
  assert.ok(Math.max(share, shareDepth) > 0.78, `stage takes ${Math.round(Math.max(share, shareDepth) * 100)}% of the picture`);
});

test('gear placed on the stage does not shrink the stage in the picture', () => {
  const empty = createEmptyScene();
  const g = stagePixelGeometry(empty);
  let scene = empty;
  for (const [fx, fy] of [[0.2, 0.3], [0.5, 0.5], [0.8, 0.3], [0.5, 0.2]]) {
    scene = addElement(scene, { iconId: 'vocal-mic', x: g.x + g.widthPx * fx, y: g.y + g.depthPx * fy });
  }
  const before = stageShare(empty);
  const after = stageShare(scene);
  assert.ok(Math.max(after.share, after.shareDepth) > 0.72, `stage takes ${Math.round(Math.max(after.share, after.shareDepth) * 100)}%`);
  assert.ok(Math.abs(after.fit.scale - before.fit.scale) / before.fit.scale < 0.12, 'about the same size as the empty stage');
});

test('gear off the stage is included, and only then does the stage get smaller', () => {
  const empty = createEmptyScene();
  const g = stagePixelGeometry(empty);
  const mixer = addElement(empty, { iconId: 'mixing-desk', x: g.x + g.widthPx / 2, y: g.y + g.depthPx + 180 });
  const bounds = sceneContentBounds(mixer);
  assert.ok(bounds.bottom > g.y + g.depthPx + 180, 'the mixer position is inside the picture');
  assert.ok(stageShare(mixer).fit.scale < stageShare(empty).fit.scale, 'the stage is drawn smaller to make room');
});

test('a hidden layer and a note off to the side are handled', () => {
  const empty = createEmptyScene();
  const g = stagePixelGeometry(empty);
  const hiddenLayer = { ...empty, layers: empty.layers.map((layer) => ({ ...layer, visible: false })), elements: [{ id: 'x', iconId: 'vocal-mic', layerId: empty.layers[0].id, x: g.x + 3000, y: g.y }] };
  assert.equal(sceneContentBounds(hiddenLayer).right, sceneContentBounds(empty).right, 'hidden gear is not in the picture');
  const note = { ...empty, annotations: [{ id: 'n', layerId: empty.layers[0].id, x: g.x + g.widthPx + 100, y: g.y, text: 'FOH here' }] };
  assert.ok(sceneContentBounds(note).right > g.x + g.widthPx + 100, 'a note beside the stage is in the picture');
});
