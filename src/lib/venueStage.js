import { convertStageUnits, stageDefinition } from './canvasEngine/stageGeometry';

// A venue's saved stage and a plot's stage use the same few numbers; these helpers move between them.

export function stageFromScene(scene) {
  const stage = stageDefinition(scene);
  return { width: stage.width, depth: stage.depth, deckHeight: stage.deckHeight, unit: scene.unit === 'in' ? 'in' : scene.unit || 'ft', shape: stage.shape, audienceEdge: stage.audienceEdge };
}

export function describeStage(stage) {
  if (!stage) return '';
  return `${stage.width}×${stage.depth} ${stage.unit} · ${stage.shape} · audience ${stage.audienceEdge}`;
}

// Applies a stage (size, shape, audience side) to a scene, converting the scene to the stage's unit first, and marks
// the stage as chosen so the setup card does not offer itself again.
export function applyStageToScene(scene, stage) {
  const converted = convertStageUnits(scene, stage.unit) || scene;
  return {
    ...converted,
    stage: { ...stageDefinition(converted), width: stage.width, depth: stage.depth, ...(stage.deckHeight != null ? { deckHeight: stage.deckHeight } : {}), shape: stage.shape, audienceEdge: stage.audienceEdge, configured: true },
  };
}

export function sameStage(a, b) {
  if (!a || !b) return false;
  return a.width === b.width && a.depth === b.depth && (a.deckHeight ?? stageDefinition({ unit: a.unit }).deckHeight) === (b.deckHeight ?? stageDefinition({ unit: b.unit }).deckHeight) && a.unit === b.unit && a.shape === b.shape && a.audienceEdge === b.audienceEdge;
}
