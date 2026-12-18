import { useEffect, useRef, useState } from 'react';
import Modal from './ui/Modal';
import { HANG_CATEGORIES, HANG_ITEMS, HANG_LIMITS, HANG_TARGETS, hangText, normalizeCustomHang, normalizeHangGroup } from '../lib/stagePlotHangs';
import { PERIMETER_SIDES, PERIMETER_SUPPORT, TRUSS_DEFAULTS, TRUSS_LIMITS, TRUSS_STRUCTURES, TRUSS_TYPES, normalizeTruss, sectionsText, trussLayout } from '../lib/stagePlotTruss';

const FIELD_LABELS = { length: 'Length (ft)', width: 'Width (ft)', depth: 'Depth (ft)', diameter: 'Diameter (ft)', height: 'Height (ft)' };
const HEIGHT_HINT = { perimeter: 'Top of the truss above the stage floor (towers) or its bottom chord (flown)', span: 'Bottom of the truss above the floor', goalpost: 'Top of the header above the floor', roof: 'Top of the roof truss above the floor', frame: 'Bottom of the frame above the floor', ladder: 'Bottom of the ladder above the floor', circle: 'Bottom of the ring above the floor', totem: 'Height of the tower' };

const PRESETS = [
  { id: 'perimeter', label: 'Truss round the stage', cfg: { structure: 'perimeter', trussType: 'box12', height: 16, support: 'towers', hangs: [{ item: 'par-led', count: 8, target: 'front' }, { item: 'mover-spot', count: 6, target: 'back' }] } },
  { id: 'upstage', label: 'Upstage truss only', cfg: { structure: 'perimeter', trussType: 'box12', height: 16, support: 'towers', sides: { up: true, down: false, left: false, right: false } } },
  { id: 'dj', label: 'DJ goalpost', cfg: { structure: 'goalpost', trussType: 'tri12', width: 12, height: 10, hangs: [{ item: 'par-led', count: 4 }, { item: 'led-bar', count: 1 }] } },
  { id: 'band', label: 'Band lighting span', cfg: { structure: 'span', trussType: 'box12', length: 30, height: 16, hangs: [{ item: 'mover-spot', count: 4 }, { item: 'par-led', count: 8 }] } },
  { id: 'roof', label: 'Outdoor stage roof', cfg: { structure: 'roof', trussType: 'box20', width: 32, depth: 24, height: 20, hangs: [{ item: 'mover-wash', count: 4, target: 'front' }, { item: 'par-led', count: 6, target: 'back' }, { item: 'speaker', count: 1, target: 'left' }, { item: 'speaker', count: 1, target: 'right' }] } },
  { id: 'ladder', label: 'Lighting ladder', cfg: { structure: 'ladder', trussType: 'box12', length: 30, depth: 6, height: 16, hangs: [{ item: 'ers', count: 8, target: 'front' }, { item: 'mover-spot', count: 4, target: 'back' }] } },
  { id: 'ring', label: 'Feature ring', cfg: { structure: 'circle', trussType: 'box12', diameter: 20, height: 14, hangs: [{ item: 'mirrorball', count: 1 }, { item: 'led-bar', count: 6 }] } },
];

const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700';
const labelClass = 'block text-xs font-semibold text-slate-500';

function Preview({ layout, plan = false }) {
  const pad = 2;
  if (plan) {
    const rx = layout.runs.flatMap((r) => [r.a[0], r.b[0]]); const rz = layout.runs.flatMap((r) => [r.a[2], r.b[2]]);
    const minX = Math.min(...rx) - 4; const maxX = Math.max(...rx) + 4; const minZ = Math.min(...rz) - 4; const maxZ = Math.max(...rz) + 4;
    const half = [layout.cfg.stageA / 2, layout.cfg.stageB / 2];
    return (
      <svg viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`} className="h-48 w-full rounded border border-slate-200 bg-slate-50" role="img" aria-label="Plan view of the truss around the stage" data-testid="truss-preview">
        {layout.cfg.stageShape === 'circle' ? <ellipse cx="0" cy="0" rx={half[0]} ry={half[1]} fill="#e0e7ff" /> : layout.cfg.stageShape === 'semicircle' ? <path d={`M ${half[0]} ${-half[1]} A ${half[0]} ${half[1] * 2} 0 0 1 ${-half[0]} ${-half[1]} Z`} fill="#e0e7ff" /> : <rect x={-half[0]} y={-half[1]} width={half[0] * 2} height={half[1] * 2} fill="#e0e7ff" />}
        {layout.runs.filter((r) => r.kind !== 'tower').map((r, i) => <line key={i} x1={r.a[0]} y1={r.a[2]} x2={r.b[0]} y2={r.b[2]} stroke="#4f46e5" strokeWidth={layout.type.w} strokeLinecap="round" opacity="0.85" />)}
        {layout.bases.map((b, i) => <rect key={`b${i}`} x={b.x - 1} y={b.z - 1} width="2" height="2" fill="#475569" />)}
        {layout.hoists.map((h, i) => <circle key={`h${i}`} cx={h.x} cy={h.z} r="0.9" fill="#dc2626" />)}
        {layout.hangs.map((h, i) => <circle key={`g${i}`} cx={h.x} cy={h.z} r="0.7" fill="#f59e0b" stroke="#92400e" strokeWidth="0.15" />)}
        <text x="0" y={maxZ - 1} textAnchor="middle" fontSize="2.6" fill="#6366f1">AUDIENCE</text>
      </svg>
    );
  }
  const xs = layout.runs.flatMap((r) => [r.a[0], r.b[0]]); const ys = layout.runs.flatMap((r) => [r.a[1], r.b[1]]);
  const minX = Math.min(...xs) - pad; const maxX = Math.max(...xs) + pad; const maxY = Math.max(...ys) + pad;
  return (
    <svg viewBox={`${minX} ${-maxY} ${maxX - minX} ${maxY + 1}`} className="h-48 w-full rounded border border-slate-200 bg-slate-50" role="img" aria-label="Front view of the truss structure" data-testid="truss-preview">
      <rect x={minX} y="0" width={maxX - minX} height="1" fill="#cbd5e1" />
      {layout.hoists.map((h, i) => <line key={`h${i}`} x1={h.x} y1={-h.y} x2={h.x} y2={-maxY} stroke="#94a3b8" strokeWidth="0.1" />)}
      {layout.runs.map((r, i) => <line key={i} x1={r.a[0]} y1={-r.a[1]} x2={r.b[0]} y2={-r.b[1]} stroke={r.kind === 'tower' ? '#475569' : '#4f46e5'} strokeWidth={layout.type.h * 0.8} strokeLinecap="round" opacity="0.85" />)}
      {layout.bases.map((b, i) => <rect key={`b${i}`} x={b.x - 1} y="-0.15" width="2" height="0.3" fill="#64748b" />)}
      {layout.hangs.map((h, i) => <circle key={`g${i}`} cx={h.x} cy={-(h.y - 0.4)} r="0.45" fill="#f59e0b" stroke="#92400e" strokeWidth="0.1" />)}
    </svg>
  );
}

// Builds a truss structure for the plot, or edits the one selected: type of truss, the shape of the build and its size,
// with the bill of materials (sections, corners, base plates, hoists) and estimated weight worked out for you.
export default function StagePlotTrussModal({ open, onClose, onApply, initial = null, editing = false, stageFit = null }) {
  const [cfg, setCfg] = useState(() => normalizeTruss(initial));
  // Reset the form each time the dialog opens (not on every parent render, which would wipe edits in progress).
  const initialRef = useRef(initial);
  initialRef.current = initial;
  useEffect(() => { if (open) setCfg(normalizeTruss(initialRef.current)); }, [open]);
  const patch = (changes) => setCfg((current) => normalizeTruss({ ...current, ...changes }));
  const structure = TRUSS_STRUCTURES.find((s) => s.id === cfg.structure);
  // A perimeter is sized from the stage it goes around.
  const effective = cfg.structure === 'perimeter' && stageFit ? normalizeTruss({ ...cfg, stageA: stageFit.A, stageB: stageFit.B, stageShape: stageFit.shape }) : cfg;
  const layout = trussLayout(effective);
  const { bom } = layout;
  const setHangs = (hangs) => setCfg((current) => normalizeTruss({ ...current, hangs, fixtures: 0 }));
  const patchHang = (index, changes) => setHangs(cfg.hangs.map((group, i) => (i === index ? { ...group, ...changes } : group)));
  const setCustoms = (customHangs) => setCfg((current) => normalizeTruss({ ...current, customHangs }));
  const patchCustom = (index, changes) => setCustoms(cfg.customHangs.map((hang, i) => (i === index ? { ...hang, ...changes } : hang)));
  const setSides = (sides) => setCfg((current) => normalizeTruss({ ...current, sides }));

  return (
    <Modal open={open} onClose={onClose} guardUnsaved={false} title={editing ? 'Edit truss' : 'Add truss'} widthClass="max-w-4xl" testId="truss-modal">
      <div className="max-h-[calc(100vh-15rem)] overflow-y-auto pr-2" data-testid="dialog-scroll">
      <p className="text-sm text-slate-500">Choose what is being built. The plot shows its footprint to scale; the 3D view builds the truss, towers, base plates and hoists.</p>
      {!editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button key={preset.id} type="button" onClick={() => setCfg(normalizeTruss({ ...TRUSS_DEFAULTS, ...preset.cfg }))} data-testid={`truss-preset-${preset.id}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-600">{preset.label}</button>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-5 md:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <div>
            <div className={labelClass}>Structure</div>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {TRUSS_STRUCTURES.map((item) => (
                <button key={item.id} type="button" onClick={() => patch({ structure: item.id })} aria-pressed={cfg.structure === item.id} data-testid={`truss-structure-${item.id}`} className={`rounded-lg border p-2 text-left ${cfg.structure === item.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  <span className="block text-sm font-semibold text-slate-800">{item.label}</span>
                  <span className="block text-[11px] text-slate-500">{item.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          {cfg.structure === 'perimeter' && (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3" data-testid="truss-perimeter-options">
              <p className="text-[11px] text-slate-500" data-testid="truss-perimeter-note">
                Fitted to your stage: {effective.stageA} × {effective.stageB} ft, {effective.stageShape === 'rectangle' ? 'rectangular' : effective.stageShape === 'circle' ? 'round (built from curved segments)' : effective.stageShape === 'semicircle' ? 'semicircle (curved at the front, straight at the back)' : 'L-shaped'}. {stageFit && ['rounded', 'thrust'].includes(stageFit.shape) ? 'The truss follows the main stage block.' : ''}
              </p>
              <div>
                <div className={labelClass}>Sides to build</div>
                <div className="mt-1 flex flex-wrap gap-3">
                  {PERIMETER_SIDES.map((side) => (
                    <label key={side.id} className="flex items-center gap-1.5 text-sm text-slate-700">
                      <input type="checkbox" checked={!!cfg.sides[side.id]} onChange={(e) => setSides({ ...cfg.sides, [side.id]: e.target.checked })} data-testid={`truss-side-${side.id}`} />
                      {side.label}
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => setSides({ up: true, down: true, left: true, right: true })} data-testid="truss-sides-all" className="rounded-full border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">All sides</button>
                  <button type="button" onClick={() => setSides({ up: true, down: false, left: true, right: true })} data-testid="truss-sides-three" className="rounded-full border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">Three sides (open front)</button>
                  <button type="button" onClick={() => setSides({ up: true, down: false, left: false, right: false })} data-testid="truss-sides-back" className="rounded-full border border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-indigo-400">Upstage only</button>
                </div>
              </div>
              <label className={labelClass}>
                Support
                <select value={cfg.support} onChange={(e) => setCfg((current) => normalizeTruss({ ...current, support: e.target.value }))} className={fieldClass} data-testid="truss-support-select">
                  {PERIMETER_SUPPORT.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
            </div>
          )}

          <label className={labelClass}>
            Truss type
            <select value={cfg.trussType} onChange={(e) => patch({ trussType: e.target.value })} className={fieldClass} data-testid="truss-type-select">
              {Object.entries(TRUSS_TYPES).map(([id, type]) => <option key={id} value={id}>{type.label}</option>)}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            {structure.fields.map((field) => (
              <label key={field} className={labelClass}>
                {FIELD_LABELS[field]}
                <input type="number" min={TRUSS_LIMITS[field][0]} max={TRUSS_LIMITS[field][1]} step="0.5" value={cfg[field]} onChange={(e) => patch({ [field]: e.target.value })} className={fieldClass} data-testid={`truss-${field}-input`} />
                {field === 'height' && <span className="mt-0.5 block text-[10px] font-normal text-slate-400">{HEIGHT_HINT[cfg.structure]}</span>}
              </label>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 p-3" data-testid="truss-hangs">
            <div className="flex items-center justify-between">
              <div className={labelClass}>Hung from the truss</div>
              <button type="button" disabled={cfg.hangs.length >= HANG_LIMITS.groups} onClick={() => setHangs([...cfg.hangs, normalizeHangGroup({ item: 'par-led', count: 4 })])} data-testid="truss-add-hang" className="text-xs font-semibold text-indigo-600 disabled:opacity-40">+ Add items</button>
            </div>
            {cfg.hangs.length === 0 && <p className="text-[11px] text-slate-400">Nothing hung yet. Add lights, video, audio or soft goods, choose how many and how far apart.</p>}
            {cfg.hangs.map((group, index) => (
              <div key={group.id} className="grid items-end gap-2 sm:grid-cols-[1fr_4rem_5rem_1fr_auto]" data-testid="truss-hang-row">
                <label className="text-[10px] text-slate-400">What
                  <select value={group.item} onChange={(e) => patchHang(index, { item: e.target.value })} className={fieldClass} data-testid="truss-hang-item-select">
                    {HANG_CATEGORIES.map((category) => (
                      <optgroup key={category} label={category}>
                        {Object.entries(HANG_ITEMS).filter(([, spec]) => spec.category === category).map(([id, spec]) => <option key={id} value={id}>{spec.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="text-[10px] text-slate-400">How many
                  <input type="number" min="0" max={HANG_LIMITS.count} value={group.count} onChange={(e) => patchHang(index, { count: e.target.value })} className={fieldClass} data-testid="truss-hang-count-input" />
                </label>
                <label className="text-[10px] text-slate-400" title="Distance between items in feet; 0 spreads them evenly along the truss">Spacing (ft)
                  <input type="number" min="0" max={HANG_LIMITS.spacing[1]} step="0.25" value={group.spacing} onChange={(e) => patchHang(index, { spacing: e.target.value })} className={fieldClass} data-testid="truss-hang-spacing-input" />
                </label>
                <label className="text-[10px] text-slate-400">Where
                  <select value={group.target} onChange={(e) => patchHang(index, { target: e.target.value })} className={fieldClass} data-testid="truss-hang-target-select">
                    {HANG_TARGETS.map((target) => <option key={target.id} value={target.id}>{target.label}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => setHangs(cfg.hangs.filter((_, i) => i !== index))} aria-label="Remove these items" className="pb-2 text-xs text-red-500">Remove</button>
              </div>
            ))}
            <p className="text-[10px] text-slate-400">Spacing 0 spreads them evenly. With a spacing set, they are centred along the truss.</p>

            <div className="flex items-center justify-between border-t border-slate-100 pt-2">
              <div className={labelClass}>Custom positions</div>
              <button type="button" disabled={cfg.customHangs.length >= HANG_LIMITS.customs} onClick={() => setCustoms([...cfg.customHangs, normalizeCustomHang({ item: 'par-led', at: 2 })])} data-testid="truss-add-custom-hang" className="text-xs font-semibold text-indigo-600 disabled:opacity-40">+ Add one</button>
            </div>
            {cfg.customHangs.map((hang, index) => (
              <div key={hang.id} className="grid items-end gap-2 sm:grid-cols-[1fr_5rem_5.5rem_1fr_auto]" data-testid="truss-custom-row">
                <label className="text-[10px] text-slate-400">What
                  <select value={hang.item} onChange={(e) => patchCustom(index, { item: e.target.value })} className={fieldClass} data-testid="truss-custom-item-select">
                    {HANG_CATEGORIES.map((category) => (
                      <optgroup key={category} label={category}>
                        {Object.entries(HANG_ITEMS).filter(([, spec]) => spec.category === category).map(([id, spec]) => <option key={id} value={id}>{spec.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="text-[10px] text-slate-400">Distance (ft)
                  <input type="number" min="0" max={HANG_LIMITS.at[1]} step="0.25" value={hang.at} onChange={(e) => patchCustom(index, { at: e.target.value })} className={fieldClass} data-testid="truss-custom-at-input" />
                </label>
                <label className="text-[10px] text-slate-400">From the
                  <select value={hang.from} onChange={(e) => patchCustom(index, { from: e.target.value })} className={fieldClass} data-testid="truss-custom-from-select">
                    <option value="start">Left / start</option>
                    <option value="end">Right / end</option>
                  </select>
                </label>
                <label className="text-[10px] text-slate-400">On
                  <select value={hang.target} onChange={(e) => patchCustom(index, { target: e.target.value })} className={fieldClass} data-testid="truss-custom-target-select">
                    {HANG_TARGETS.map((target) => <option key={target.id} value={target.id}>{target.label}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => setCustoms(cfg.customHangs.filter((_, i) => i !== index))} aria-label="Remove this custom position" className="pb-2 text-xs text-red-500">Remove</button>
              </div>
            ))}
          </div>

          <label className={labelClass}>
            Name on the plot (optional)
            <input type="text" maxLength={60} value={cfg.label} onChange={(e) => setCfg((current) => ({ ...current, label: e.target.value }))} placeholder="e.g. Upstage goalpost" className={fieldClass} data-testid="truss-label-input" />
          </label>
        </div>

        <div className="space-y-3 md:sticky md:top-0 md:self-start">
          <Preview layout={layout} plan={cfg.structure === 'perimeter'} />
          <div className="rounded-lg bg-slate-50 p-3 text-xs" data-testid="truss-summary">
            <div className="mb-1 font-semibold text-slate-700">Bill of materials</div>
            <div className="flex justify-between border-b border-slate-100 py-1" data-testid="truss-bom-sections"><span className="text-slate-500">Straight sections</span><span className="text-right font-semibold text-slate-700">{sectionsText(bom.sections)}</span></div>
            {bom.curvedSegments > 0 && <div className="flex justify-between border-b border-slate-100 py-1" data-testid="truss-bom-curved"><span className="text-slate-500">Curved segments</span><span className="font-semibold text-slate-700">{bom.curvedSegments} × ≈ {bom.curvedSegmentLength} ft arc{bom.curvedRadius ? `, ≈ ${bom.curvedRadius} ft radius` : ''}</span></div>}
            <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">Corner blocks / joints</span><span className="font-semibold text-slate-700" data-testid="truss-bom-corners">{bom.corners}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500" title="Where two straight sections join along a run, added automatically">Splice joints (couplers)</span><span className="font-semibold text-slate-700" data-testid="truss-bom-splices">{bom.splices}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">Base plates</span><span className="font-semibold text-slate-700" data-testid="truss-bom-bases">{bom.basePlates}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">Chain hoists</span><span className="font-semibold text-slate-700" data-testid="truss-bom-hoists">{bom.hoists ? `${bom.hoists} × ${bom.hoistTon}-ton` : 'none (ground supported)'}</span></div>
            <div className="flex justify-between py-1"><span className="text-slate-500">Truss total</span><span className="font-semibold text-slate-700" data-testid="truss-bom-weight">{bom.trussFeet} ft · ≈ {bom.weightLb} lb</span></div>
          </div>
          {layout.hangTotals.total > 0 && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs" data-testid="truss-hang-summary">
              <div className="mb-1 font-semibold text-slate-700">Hung load</div>
              <div className="text-slate-600" data-testid="truss-hang-counts">{hangText(layout.hangTotals.counts)}</div>
              <div className="mt-1 flex justify-between border-t border-slate-100 py-1"><span className="text-slate-500">Items / weight</span><span className="font-semibold text-slate-700" data-testid="truss-hang-weight">{layout.hangTotals.total} · ≈ {layout.hungLb} lb</span></div>
              <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">Power</span><span className="font-semibold text-slate-700">{(layout.hangTotals.watts / 1000).toFixed(1)} kW · {layout.hangTotals.circuits} × 20 A (120 V)</span></div>
              <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">DMX</span><span className="font-semibold text-slate-700" data-testid="truss-hang-dmx">{layout.hangTotals.dmxChannels} channels · {layout.hangTotals.universes} universe{layout.hangTotals.universes === 1 ? '' : 's'}</span></div>
              {layout.perHoistLb > 0 && <div className="flex justify-between py-1"><span className="text-slate-500">Load per hoist</span><span className="font-semibold text-slate-700" data-testid="truss-hoist-load">≈ {layout.perHoistLb} of {layout.hoistCapacityLb} lb</span></div>}
            </div>
          )}
          {layout.warnings.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800" data-testid="truss-warnings">
              {layout.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          <p className="text-[11px] text-slate-400">Weights are estimates. Span, load and rigging must be checked against the truss maker&apos;s load tables by a qualified rigger.</p>
        </div>
      </div>

      </div>

      <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600">Cancel</button>
        <button type="button" onClick={() => { onApply(normalizeTruss(effective)); onClose(); }} data-testid="truss-apply-button" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          {editing ? 'Update truss' : 'Add to plot'}
        </button>
      </div>
    </Modal>
  );
}
