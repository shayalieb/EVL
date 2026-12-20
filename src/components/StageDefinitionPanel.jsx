import { useEffect, useState } from 'react';
import { applyStageToScene, describeStage, sameStage, stageFromScene } from '../lib/venueStage';
import { ZONE_SHAPES } from '../lib/canvasEngine/zoneShapes';
import { centerZoneInArea } from '../lib/canvasEngine/stageCentering';
import { SEATING_KINDS, defaultSeatingPosition, sectionCapacity, sectionSize, seatingCapacity } from '../lib/canvasEngine/seating';
import { STAGE_PRESETS, convertStageUnits, stageDefinition, thrustSize } from '../lib/canvasEngine/stageGeometry';

// The handful of terms a plot actually leans on. Directions are always from the performer facing the audience.
const STAGE_TERMS = [
  ['DS / US', 'Downstage is the front, nearest the audience. Upstage is the back.'],
  ['SL / SR', 'Stage left and right, from the performer facing the audience — not the audience\'s left and right.'],
  ['Wings', 'Offstage areas beside the playing area for gear, tuning and crew.'],
  ['Riser', 'Raised platform, usually for drums, keys or horns.'],
  ['Thrust', 'Part of the stage that extends toward the audience.'],
  ['Wedge', 'Floor monitor angled at a performer. Side fill is a larger monitor at the stage edge; drum fill is a dedicated drummer monitor.'],
  ['IEM', 'In-ear monitors worn instead of wedges. Mixes are labeled M1, M2, M3.'],
  ['FOH / MON', 'Front of house is the main mix position in the audience. MON is the monitor console.'],
  ['Stagebox', 'Collects stage inputs and sends them to the consoles. A split gives FOH and MON their own copy.'],
  ['DI / +48V', 'A DI box converts an instrument signal to a balanced mic-level one. +48V is phantom power for condensers and active DIs.'],
  ['Backline', 'Amps, drums and keys supplied by the venue or promoter. Breakables are the personal items a drummer still brings.'],
  ['Advancing', 'Confirming plot, inputs, backline and schedule with the venue before show day.'],
];

const fieldClass = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700';

function positiveInt(value, max) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 1;
}

// A size field that never rewrites what is being typed, so it can be cleared and retyped. It applies after a
// pause, on Enter or on leaving the field; anything that is not a positive number puts the old size back.
function SizeInput({ value, min = 1, onCommit, ...props }) {
  const [draft, setDraft] = useState(null);

  // Applies a finished number even if the field is never left, e.g. the page is reloaded.
  useEffect(() => {
    const next = Number(draft);
    if (draft === null || !(next >= min) || next === value) return undefined;
    const timer = setTimeout(() => onCommit(next), 700);
    return () => clearTimeout(timer);
    // Only new typing restarts the pause.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  function commit() {
    if (draft === null) return;
    const next = Number(draft);
    setDraft(null);
    if (next > 0 && next !== value) onCommit(Math.max(min, next));
  }

  return (
    <input
      {...props}
      type="number"
      min={min}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
    />
  );
}

// Remembers a venue's stage so the next show there starts correct. `venue` = { name, stage, canSave, onSave }.
function VenueStageBlock({ scene, onChange, venue }) {
  const [saving, setSaving] = useState(false);
  const current = stageFromScene(scene);
  const matches = sameStage(current, venue.stage);

  async function save() {
    setSaving(true);
    try { await venue.onSave(current); } finally { setSaving(false); }
  }

  return (
    <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-[11px] text-emerald-900" data-testid="stage-venue-block">
      <div className="font-semibold">{venue.name}</div>
      {venue.stage ? <div className="mt-0.5">Saved stage: {describeStage(venue.stage)}</div> : <div className="mt-0.5">No stage saved for this venue yet.</div>}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {venue.stage && !matches && (
          <button type="button" onClick={() => onChange((s) => applyStageToScene(s, venue.stage))} data-testid="stage-use-venue-button" className="rounded border border-emerald-300 bg-white px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-100">Use the saved stage</button>
        )}
        {venue.canSave && !matches && (
          <button type="button" onClick={save} disabled={saving} data-testid="stage-save-to-venue-button" className="rounded bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'Saving…' : venue.stage ? 'Update the venue\'s stage' : 'Save this stage to the venue'}
          </button>
        )}
        {matches && <span className="font-semibold text-emerald-700">This plot matches the saved stage.</span>}
      </div>
    </div>
  );
}

export default function StageDefinitionPanel({ scene, onChange, venue }) {
  const [backgroundError, setBackgroundError] = useState('');
  const stage = stageDefinition(scene);
  const zones = scene.zones || [];

  function patchStage(patch) {
    onChange((current) => ({ ...current, stage: { ...stageDefinition(current), ...patch } }));
  }

  // New zones and levels start in the middle of the stage; drag them on the plot or type an exact position.
  function addZone() {
    onChange((current) => {
      const st = stageDefinition(current);
      const w = current.unit === 'm' ? 2.5 : 8; const d = current.unit === 'm' ? 2 : 6;
      return {
        ...current,
        zones: [...(current.zones || []), { id: `zone_${Date.now().toString(36)}`, name: 'New zone', shape: 'rectangle', rotation: 0, x: Math.round((st.width - w) / 2 * 100) / 100, y: Math.round((st.depth - d) / 2 * 100) / 100, width: w, depth: d, color: '#c7d2fe' }],
      };
    });
  }

  // A level is a zone with a height: a riser, deck or tier the performers stand on above the stage floor.
  function addRiser(shape = 'rectangle') {
    onChange((current) => {
      const st = stageDefinition(current);
      const raised = current.unit === 'm' ? 0.6 : current.unit === 'in' ? 24 : 2;
      const round = shape === 'circle';
      const w = current.unit === 'm' ? (round ? 2 : 2.5) : (round ? 6 : 8);
      const d = current.unit === 'm' ? 2 : 6;
      const label = ZONE_SHAPES.find((item) => item.id === shape)?.label || 'Riser';
      return {
        ...current,
        zones: [...(current.zones || []), { id: `zone_${Date.now().toString(36)}`, name: shape === 'rectangle' ? 'Riser' : `${label.split(' ')[0]} riser`, shape, rotation: 0, x: Math.round((st.width - w) / 2 * 100) / 100, y: Math.round((st.depth - (round ? w : d)) / 2 * 100) / 100, width: w, depth: round ? w : d, height: raised, color: '#a5b4fc' }],
      };
    });
  }

  function addSeating(kind = 'rows') {
    onChange((current) => {
      const section = kind === 'tables' ? { kind, name: 'Tables', tables: 8, seatsPerTable: 8, tablesPerRow: 4 }
        : kind === 'standing' ? { kind, name: 'Standing', capacity: 200, width: current.unit === 'm' ? 12 : 40, depth: current.unit === 'm' ? 6 : 20 }
        : { kind: 'rows', name: 'Orchestra', rows: 10, seatsPerRow: 20 };
      const position = defaultSeatingPosition({ stage: stageDefinition(current) }, sectionSize(section, current.unit));
      return { ...current, seating: [...(current.seating || []), { id: `seat_${Date.now().toString(36)}`, ...section, x: Math.round(position.x * 100) / 100, y: Math.round(position.y * 100) / 100 }] };
    });
  }

  function patchSeating(id, patch) {
    onChange((current) => ({ ...current, seating: (current.seating || []).map((section) => (section.id === id ? { ...section, ...patch } : section)) }));
  }

  function removeSeating(id) {
    onChange((current) => ({ ...current, seating: (current.seating || []).filter((section) => section.id !== id) }));
  }

  function patchZone(id, patch) {
    onChange((current) => ({ ...current, zones: (current.zones || []).map((zone) => (zone.id === id ? { ...zone, ...patch } : zone)) }));
  }

  // Centres a riser on the stage (or on the bigger riser it sits on); the icons standing on it move with it.
  function centerZone(id, axis) {
    onChange((current) => centerZoneInArea(current, id, axis).scene);
  }

  function removeZone(id) {
    onChange((current) => ({ ...current, zones: (current.zones || []).filter((zone) => zone.id !== id) }));
  }

  function loadBackground(file) {
    if (!file) return;
    setBackgroundError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setBackgroundError('Choose a PNG, JPG or WebP image.'); return; }
    if (file.size > 5_000_000) { setBackgroundError('The venue plan must be smaller than 5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        let dataUrl = canvas.toDataURL('image/webp', 0.55);
        if (dataUrl.length > 85_000) dataUrl = canvas.toDataURL('image/jpeg', 0.42);
        if (dataUrl.length > 95_000) { setBackgroundError('This plan remains too detailed after optimization. Try a simpler or smaller image.'); return; }
        onChange((current) => ({ ...current, backgroundPlan: { name: file.name, dataUrl, opacity: 0.3 } }));
      };
      image.onerror = () => setBackgroundError('This image could not be read.');
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-4" data-testid="stage-definition-panel">
      {venue && <VenueStageBlock scene={scene} onChange={onChange} venue={venue} />}
      <div>
        <div className="text-xs font-semibold text-slate-600 mb-2">Stage</div>
        <select
          value=""
          onChange={(event) => {
            const preset = STAGE_PRESETS.find((item) => item.id === event.target.value);
            if (preset) patchStage({ width: preset.width, depth: preset.depth });
          }}
          className={fieldClass}
          data-testid="stage-preset-select"
        >
          <option value="">Size preset…</option>
          {STAGE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label} — {preset.width}×{preset.depth} ft</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <label className="text-[11px] text-slate-400">Width
            <SizeInput min={1} value={stage.width} onCommit={(size) => patchStage({ width: size })} className={fieldClass} data-testid="stage-width-input" />
          </label>
          <label className="text-[11px] text-slate-400">Depth
            <SizeInput min={1} value={stage.depth} onCommit={(size) => patchStage({ depth: size })} className={fieldClass} data-testid="stage-depth-input" />
          </label>
        </div>
        <label className="block text-[11px] text-slate-400 mt-2">Stage height above floor ({scene.unit})
          <input type="number" min="0" step="any" value={stage.deckHeight} onChange={(e) => patchStage({ deckHeight: Math.max(0, Number(e.target.value) || 0) })} className={fieldClass} data-testid="stage-height-input" />
        </label>
        <label className="block text-[11px] text-slate-400 mt-2">Units
          <select value={scene.unit} onChange={(e) => onChange((current) => convertStageUnits(current, e.target.value))} className={fieldClass} data-testid="stage-unit-select">
            {scene.unit === 'in' && <option value="in">Inches</option>}
            <option value="ft">Feet</option>
            <option value="m">Meters</option>
          </select>
        </label>
        <label className="block text-[11px] text-slate-400 mt-2">Stage shape
          <select value={stage.shape} onChange={(e) => patchStage({ shape: e.target.value })} className={fieldClass}>
            <option value="rectangle">Rectangle</option>
            <option value="rounded">Rounded</option>
            <option value="thrust">Thrust stage</option>
            <option value="circle">In the round</option>
            <option value="semicircle">Semicircle</option>
            <option value="lshape">L-shaped</option>
          </select>
        </label>
        {stage.shape === 'thrust' && (
          <div className="mt-2 grid grid-cols-2 gap-2" data-testid="stage-thrust-size">
            <label className="text-[11px] text-slate-400">Thrust width ({scene.unit})
              <SizeInput min={1} step="0.5" value={thrustSize(stage).across} onCommit={(size) => patchStage({ thrustWidth: size })} className={fieldClass} data-testid="stage-thrust-width-input" />
            </label>
            <label className="text-[11px] text-slate-400">Thrust length ({scene.unit})
              <SizeInput min={1} step="0.5" value={thrustSize(stage).length} onCommit={(size) => patchStage({ thrustDepth: size })} className={fieldClass} data-testid="stage-thrust-length-input" />
            </label>
          </div>
        )}
        <label className="block text-[11px] text-slate-400 mt-2">Audience edge
          <select value={stage.audienceEdge} onChange={(e) => patchStage({ audienceEdge: e.target.value })} className={fieldClass} data-testid="stage-audience-edge-select">
            <option value="bottom">Bottom</option><option value="top">Top</option><option value="left">Left</option><option value="right">Right</option>
          </select>
        </label>
        <div className="mt-2 space-y-1 text-xs text-slate-600">
          <label className="flex gap-2"><input type="checkbox" checked={stage.showGrid} onChange={(e) => patchStage({ showGrid: e.target.checked })} /> Measurement grid</label>
          <label className="flex gap-2"><input type="checkbox" checked={stage.showCenterLine} onChange={(e) => patchStage({ showCenterLine: e.target.checked })} /> Center line</label>
          <label className="flex gap-2"><input type="checkbox" checked={stage.showSafeArea} onChange={(e) => patchStage({ showSafeArea: e.target.checked })} /> Print-safe edge</label>
        </div>
        {stage.showSafeArea && <label className="block text-[11px] text-slate-400 mt-2">Safe inset ({scene.unit})
          <input type="number" min="0" step="0.25" value={stage.safeArea} onChange={(e) => patchStage({ safeArea: Math.max(0, Number(e.target.value) || 0) })} className={fieldClass} />
        </label>}
      </div>

      <div>
        <div className="flex items-center justify-between"><span className="text-xs font-semibold text-slate-600" title="Zones mark areas on the stage floor. Levels are raised risers and decks.">Zones &amp; levels</span><span className="flex gap-3"><button type="button" onClick={addZone} className="text-xs font-semibold text-indigo-600" data-testid="stage-add-zone-button">+ Zone</button><button type="button" onClick={() => addRiser('rectangle')} className="text-xs font-semibold text-indigo-600" data-testid="stage-add-riser-button">+ Riser</button>
          <select value="" onChange={(e) => { if (e.target.value) addRiser(e.target.value); }} className="text-xs font-semibold text-indigo-600 bg-transparent" data-testid="stage-add-riser-shape-select" aria-label="Add a riser in another shape">
            <option value="">Shape…</option>
            {ZONE_SHAPES.filter((item) => item.id !== 'rectangle').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></span></div>
        <div className="space-y-2 mt-2">
          {zones.map((zone) => (
            <div key={zone.id} className="rounded border border-slate-200 p-2">
              <div className="flex gap-1"><input value={zone.name} onChange={(e) => patchZone(zone.id, { name: e.target.value })} className={fieldClass} aria-label="Zone name" /><button type="button" onClick={() => removeZone(zone.id)} className="text-red-400" aria-label={`Delete ${zone.name}`}>×</button></div>
              <div className="grid grid-cols-2 gap-1 mt-1">
                <label className="text-[10px] text-slate-400">Shape
                  <select value={zone.shape || 'rectangle'} onChange={(e) => patchZone(zone.id, { shape: e.target.value })} className={fieldClass} aria-label="Zone shape" data-testid="stage-zone-shape-select">
                    {ZONE_SHAPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <label className="text-[10px] text-slate-400">Turn (degrees)<input type="number" step="15" value={zone.rotation || 0} onChange={(e) => patchZone(zone.id, { rotation: Number(e.target.value) || 0 })} className={fieldClass} aria-label="Zone rotation" /></label>
                <label className="text-[10px] text-slate-400">Width<SizeInput min={0.25} value={zone.width} onCommit={(size) => patchZone(zone.id, { width: size })} className={fieldClass} aria-label="Zone width" /></label>
                <label className="text-[10px] text-slate-400">Depth<SizeInput min={0.25} value={zone.depth} onCommit={(size) => patchZone(zone.id, { depth: size })} className={fieldClass} aria-label="Zone depth" /></label>
                <label className="text-[10px] text-slate-400">From left<input type="number" min="0" value={zone.x} onChange={(e) => patchZone(zone.id, { x: Number(e.target.value) || 0 })} className={fieldClass} aria-label="Zone left position" /></label>
                <label className="text-[10px] text-slate-400">From upstage<input type="number" min="0" value={zone.y} onChange={(e) => patchZone(zone.id, { y: Number(e.target.value) || 0 })} className={fieldClass} aria-label="Zone upstage position" /></label>
                <div className="col-span-2 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                  Centre on {zones.some((other) => other.id !== zone.id && other.width * other.depth > zone.width * zone.depth) ? 'the stage or the riser under it' : 'the stage'}:
                  <button type="button" onClick={() => centerZone(zone.id, 'both')} data-testid="stage-zone-center-button" className="rounded border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">Centre</button>
                  <button type="button" onClick={() => centerZone(zone.id, 'x')} data-testid="stage-zone-center-x-button" className="rounded border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">Across</button>
                  <button type="button" onClick={() => centerZone(zone.id, 'y')} data-testid="stage-zone-center-y-button" className="rounded border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">Front to back</button>
                </div>
                <label className="col-span-2 text-[10px] text-slate-400">Height ({scene.unit}, above the stage floor, or above the riser it sits on; 0 = floor level)<input type="number" min="0" step="0.25" value={zone.height || 0} onChange={(e) => patchZone(zone.id, { height: Math.max(0, Number(e.target.value) || 0) })} className={fieldClass} aria-label="Zone height" data-testid="stage-zone-height-input" /></label>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div data-testid="stage-seating">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600" title="Audience seating shown beside the stage. It is included on the printed plot.">Audience seating{seatingCapacity(scene) > 0 ? ` · ${seatingCapacity(scene)}` : ''}</span>
          <select value="" onChange={(e) => { if (e.target.value) addSeating(e.target.value); }} className="text-xs font-semibold text-indigo-600 bg-transparent" data-testid="stage-add-seating-select" aria-label="Add seating">
            <option value="">+ Add…</option>
            {SEATING_KINDS.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
          </select>
        </div>
        <div className="space-y-2 mt-2">
          {(scene.seating || []).map((section) => (
            <div key={section.id} className="rounded border border-slate-200 p-2" data-testid="stage-seating-section">
              <div className="flex gap-1"><input value={section.name} onChange={(e) => patchSeating(section.id, { name: e.target.value })} className={fieldClass} aria-label="Seating name" /><button type="button" onClick={() => removeSeating(section.id)} className="text-red-400" aria-label={`Delete ${section.name}`}>×</button></div>
              <div className="grid grid-cols-2 gap-1 mt-1">
                {section.kind === 'rows' && <>
                  <label className="text-[10px] text-slate-400">Rows<input type="number" min="1" max="100" value={section.rows} onChange={(e) => patchSeating(section.id, { rows: positiveInt(e.target.value, 100) })} className={fieldClass} aria-label="Seating rows" data-testid="stage-seating-rows-input" /></label>
                  <label className="text-[10px] text-slate-400">Seats per row<input type="number" min="1" max="100" value={section.seatsPerRow} onChange={(e) => patchSeating(section.id, { seatsPerRow: positiveInt(e.target.value, 100) })} className={fieldClass} aria-label="Seats per row" /></label>
                </>}
                {section.kind === 'tables' && <>
                  <label className="text-[10px] text-slate-400">Tables<input type="number" min="1" max="400" value={section.tables} onChange={(e) => patchSeating(section.id, { tables: positiveInt(e.target.value, 400) })} className={fieldClass} aria-label="Tables" /></label>
                  <label className="text-[10px] text-slate-400">Seats per table<input type="number" min="1" max="20" value={section.seatsPerTable} onChange={(e) => patchSeating(section.id, { seatsPerTable: positiveInt(e.target.value, 20) })} className={fieldClass} aria-label="Seats per table" /></label>
                  <label className="text-[10px] text-slate-400">Tables per row<input type="number" min="1" max="40" value={section.tablesPerRow} onChange={(e) => patchSeating(section.id, { tablesPerRow: positiveInt(e.target.value, 40) })} className={fieldClass} aria-label="Tables per row" /></label>
                </>}
                {section.kind === 'standing' && <>
                  <label className="text-[10px] text-slate-400">Capacity<input type="number" min="0" value={section.capacity} onChange={(e) => patchSeating(section.id, { capacity: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })} className={fieldClass} aria-label="Standing capacity" /></label>
                  <span />
                  <label className="text-[10px] text-slate-400">Width<SizeInput min={1} value={section.width} onCommit={(size) => patchSeating(section.id, { width: size })} className={fieldClass} aria-label="Standing width" /></label>
                  <label className="text-[10px] text-slate-400">Depth<SizeInput min={1} value={section.depth} onCommit={(size) => patchSeating(section.id, { depth: size })} className={fieldClass} aria-label="Standing depth" /></label>
                </>}
                <label className="text-[10px] text-slate-400">From left<input type="number" value={section.x} onChange={(e) => patchSeating(section.id, { x: Number(e.target.value) || 0 })} className={fieldClass} aria-label="Seating left position" /></label>
                <label className="text-[10px] text-slate-400">From upstage<input type="number" value={section.y} onChange={(e) => patchSeating(section.id, { y: Number(e.target.value) || 0 })} className={fieldClass} aria-label="Seating upstage position" /></label>
              </div>
              <div className="mt-1 text-[10px] text-slate-400">{sectionCapacity(section)} {section.kind === 'standing' ? 'standing' : 'seats'}</div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-600 mb-1">Venue plan</div>
        {scene.backgroundPlan ? (
          <>
            <p className="truncate text-[11px] text-slate-500">{scene.backgroundPlan.name}</p>
            <label className="block text-[11px] text-slate-400 mt-1">Opacity
              <input type="range" min="0.05" max="0.8" step="0.05" value={scene.backgroundPlan.opacity || 0.3} onChange={(e) => onChange((current) => ({ ...current, backgroundPlan: { ...current.backgroundPlan, opacity: Number(e.target.value) } }))} className="w-full" />
            </label>
            <button type="button" onClick={() => onChange((current) => ({ ...current, backgroundPlan: null }))} className="text-xs font-semibold text-red-500">Remove plan</button>
          </>
        ) : (
          <label className="block cursor-pointer rounded border border-dashed border-slate-300 p-2 text-center text-[11px] text-slate-500 hover:border-indigo-400">
            Upload image
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => loadBackground(e.target.files?.[0])} className="hidden" data-testid="stage-background-input" />
          </label>
        )}
        <p className="text-[10px] text-slate-400 mt-1">PNG, JPG or WebP up to 5 MB; optimized automatically.</p>
        {backgroundError && <p className="text-[10px] text-red-500 mt-1">{backgroundError}</p>}
      </div>

      <details className="rounded border border-slate-200 bg-slate-50 p-2" data-testid="stage-terms">
        <summary className="cursor-pointer text-xs font-semibold text-slate-600">Stage terms</summary>
        <dl className="mt-2 space-y-1.5">
          {STAGE_TERMS.map(([term, meaning]) => (
            <div key={term}>
              <dt className="text-[11px] font-semibold text-slate-700">{term}</dt>
              <dd className="text-[11px] leading-snug text-slate-500">{meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
