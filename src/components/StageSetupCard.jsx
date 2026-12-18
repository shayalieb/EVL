import { useState } from 'react';
import { STAGE_PRESETS, STAGE_SHAPES, presetSize, stageDefinition } from '../lib/canvasEngine/stageGeometry';
import { applyStageToScene, describeStage } from '../lib/venueStage';

const fieldClass = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700';
const AUDIENCE_EDGES = [
  { id: 'bottom', label: 'Bottom' },
  { id: 'top', label: 'Top' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];
const UNITS = [{ id: 'ft', label: 'Feet' }, { id: 'm', label: 'Meters' }];

// A small drawing of the stage so the choice is visible before it is applied. The audience side is shaded.
export function StageShapePreview({ shape, width, depth, audienceEdge, className = '' }) {
  const w = Math.max(1, Number(width) || 1);
  const d = Math.max(1, Number(depth) || 1);
  const box = 100;
  const scale = (box - 30) / Math.max(w, d);
  const sw = w * scale;
  const sd = d * scale;
  const x = (box - sw) / 2;
  const y = (box - sd) / 2 - 2;
  const vertical = audienceEdge === 'top' || audienceEdge === 'bottom';
  const thrust = vertical
    ? { x: x + sw * 0.35, y: audienceEdge === 'top' ? y - sd * 0.18 : y + sd, width: sw * 0.3, height: sd * 0.18 }
    : { x: audienceEdge === 'left' ? x - sw * 0.12 : x + sw, y: y + sd * 0.35, width: sw * 0.12, height: sd * 0.3 };
  const audience = {
    top: { x: 4, y: 2, width: 92, height: 8 },
    bottom: { x: 4, y: 90, width: 92, height: 8 },
    left: { x: 2, y: 4, width: 8, height: 92 },
    right: { x: 90, y: 4, width: 8, height: 92 },
  }[audienceEdge] || { x: 4, y: 90, width: 92, height: 8 };
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={`${shape} stage, ${w} by ${d}`}>
      <rect {...audience} rx="2" fill="#e2e8f0" />
      <rect x={x} y={y} width={sw} height={sd} rx={shape === 'rounded' ? Math.min(sw, sd) * 0.22 : 1} fill="#c7d2fe" stroke="#6366f1" strokeWidth="1.5" />
      {shape === 'thrust' && <rect {...thrust} fill="#c7d2fe" stroke="#6366f1" strokeWidth="1.5" />}
    </svg>
  );
}

// Shown on a plot's first page until the stage has been chosen (or deliberately kept as-is), so each show
// starts from the right size and shape instead of silently inheriting a 40 x 24 ft rectangle.
export default function StageSetupCard({ scene, onApply, onSkip, venue }) {
  const current = stageDefinition(scene);
  const [unit, setUnit] = useState(scene.unit === 'm' ? 'm' : 'ft');
  const [shape, setShape] = useState(current.shape);
  const [width, setWidth] = useState(current.width);
  const [depth, setDepth] = useState(current.depth);
  const [deckHeight, setDeckHeight] = useState(current.deckHeight);
  const [audienceEdge, setAudienceEdge] = useState(current.audienceEdge);
  const [presetId, setPresetId] = useState('');

  function chooseUnit(next) {
    if (next === unit) return;
    const factor = next === 'm' ? 0.3048 : 1 / 0.3048;
    setWidth(Math.round(width * factor * 2) / 2);
    setDepth(Math.round(depth * factor * 2) / 2);
    setDeckHeight(Math.round(deckHeight * factor * 100) / 100);
    setUnit(next);
  }

  function choosePreset(preset) {
    const size = presetSize(preset, unit);
    setPresetId(preset.id);
    setWidth(size.width);
    setDepth(size.depth);
  }

  function apply() {
    const w = Math.max(1, Number(width) || current.width);
    const d = Math.max(1, Number(depth) || current.depth);
    onApply((scene0) => applyStageToScene(scene0, { width: w, depth: d, deckHeight: Math.max(0, Number(deckHeight) || 0), unit, shape, audienceEdge }));
  }

  return (
    <section className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4" data-testid="stage-setup-card" aria-labelledby="stage-setup-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="stage-setup-title" className="text-sm font-bold text-slate-800">Set up this stage</h2>
          <p className="text-xs text-slate-500">Shows differ — choose the stage this plot is for. You can change it any time from the Stage button.</p>
        </div>
        <button type="button" onClick={onSkip} data-testid="stage-setup-skip-button" className="text-xs font-semibold text-slate-500 hover:text-slate-700">
          Keep the default ({current.width}×{current.depth} ft)
        </button>
      </div>

      {venue?.stage && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2" data-testid="stage-setup-venue-stage">
          <div className="text-xs text-emerald-800">
            <span className="font-semibold">{venue.name}</span> has a saved stage: {describeStage(venue.stage)}
          </div>
          <button type="button" onClick={() => onApply((scene0) => applyStageToScene(scene0, venue.stage))} data-testid="stage-setup-use-venue-button" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
            Use {venue.name}'s stage
          </button>
        </div>
      )}

      <div className="mt-3 grid gap-4 md:grid-cols-[1fr_1fr_8rem]">
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-500">Shape</div>
            <div className="grid grid-cols-3 gap-2">
              {STAGE_SHAPES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setShape(option.id)}
                  aria-pressed={shape === option.id}
                  data-testid={`stage-setup-shape-${option.id}`}
                  title={option.hint}
                  className={`rounded-lg border bg-white p-1.5 text-center text-[11px] font-semibold ${shape === option.id ? 'border-indigo-500 ring-2 ring-indigo-200 text-indigo-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                >
                  <StageShapePreview shape={option.id} width={width} depth={depth} audienceEdge={audienceEdge} className="mx-auto h-12 w-12" />
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-500">Audience side</div>
            <div className="grid grid-cols-4 gap-1">
              {AUDIENCE_EDGES.map((edge) => (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => setAudienceEdge(edge.id)}
                  aria-pressed={audienceEdge === edge.id}
                  data-testid={`stage-setup-audience-${edge.id}`}
                  className={`rounded border px-2 py-1 text-xs font-semibold ${audienceEdge === edge.id ? 'border-indigo-500 bg-white text-indigo-700' : 'border-slate-200 bg-white text-slate-600'}`}
                >
                  {edge.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-500">Size</div>
            <div className="flex flex-wrap gap-1">
              {STAGE_PRESETS.map((preset) => {
                const size = presetSize(preset, unit);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => choosePreset(preset)}
                    aria-pressed={presetId === preset.id}
                    data-testid={`stage-setup-preset-${preset.id}`}
                    className={`rounded border px-2 py-1 text-xs ${presetId === preset.id ? 'border-indigo-500 bg-white font-semibold text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
                  >
                    {preset.label} <span className="text-slate-400">{size.width}×{size.depth}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] text-slate-500">Width
              <input type="number" min="1" value={width} onChange={(e) => { setWidth(e.target.value); setPresetId(''); }} className={fieldClass} data-testid="stage-setup-width-input" />
            </label>
            <label className="text-[11px] text-slate-500">Depth
              <input type="number" min="1" value={depth} onChange={(e) => { setDepth(e.target.value); setPresetId(''); }} className={fieldClass} data-testid="stage-setup-depth-input" />
            </label>
            <label className="text-[11px] text-slate-500">Units
              <select value={unit} onChange={(e) => chooseUnit(e.target.value)} className={fieldClass} data-testid="stage-setup-unit-select">
                {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-[11px] text-slate-500">Stage height above floor ({unit})
            <input type="number" min="0" step="any" value={deckHeight} onChange={(e) => setDeckHeight(e.target.value)} className={fieldClass} data-testid="stage-setup-height-input" />
          </label>
        </div>

        <div className="flex flex-col items-center justify-between gap-2">
          <StageShapePreview shape={shape} width={width} depth={depth} audienceEdge={audienceEdge} className="h-28 w-28 rounded-lg border border-slate-200 bg-white" />
          <button type="button" onClick={apply} data-testid="stage-setup-apply-button" className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Use this stage
          </button>
        </div>
      </div>
    </section>
  );
}
