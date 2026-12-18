import { useEffect, useRef, useState } from 'react';
import Modal from './ui/Modal';
import { STAGE_PLOT_ICONS } from '../lib/canvasEngine/stagePlotIcons';
import { PA_TOP_ICONS, PA_SUB_ICONS } from '../lib/canvasEngine/paIcons';
import { PA_CURVES, curveAngle } from '../lib/stagePlotPa';
import {
  PA_DEFAULTS, PA_DEPLOYMENTS, PA_LIMITS, PA_SIDES, PA_SUBS, PA_SUB_ARRANGEMENTS, PA_SUB_SPOTS, PA_TOPS,
  normalizePa, paCounts, paDescribe, paLayout,
} from '../lib/stagePlotPa';

// Typical systems to start from, then adjust.
const PRESETS = [
  { id: 'club', label: 'Club / small room', blurb: 'A 15" top on a pole over an 18" sub, each side', cfg: { deployment: 'pole', topKind: 'point15', tops: 1, subKind: 'sub18', subs: 1 } },
  { id: 'corporate', label: 'Corporate / ballroom', blurb: 'Compact line array tops on a sub, ground stacked', cfg: { deployment: 'ground', topKind: 'lineCompact', tops: 3, subKind: 'sub18', subs: 1, subArrangement: 'stacked' } },
  { id: 'theatre', label: 'Band / theatre', blurb: 'Larger array stacked on two dual 18" subs', cfg: { deployment: 'ground', topKind: 'lineCompact', tops: 4, subKind: 'subDual18', subs: 2, subArrangement: 'stacked' } },
  { id: 'festival', label: 'Outdoor stage', blurb: 'Large-format array on a sub stack', cfg: { deployment: 'ground', topKind: 'lineLarge', tops: 3, subKind: 'subDual18', subs: 3, subArrangement: 'stacked' } },
  { id: 'flown-club', label: 'Flown, mid-size room', blurb: 'Six compact boxes flown, two subs stacked below', cfg: { deployment: 'flown', topKind: 'lineCompact', cabs: 6, flyHeight: 12, hungSubs: 0, groundSubs: 2, subKind: 'sub18' } },
  { id: 'flown-stacked', label: 'Flown array, stacked subs', blurb: 'Eight large boxes flown, a column of dual 18" subs stacked on the floor beside the stage', cfg: { curve: 'jcurve', deployment: 'flownStack', topKind: 'lineLarge', cabs: 8, flyHeight: 14, subKind: 'subDual18', subs: 3, subArrangement: 'stacked', subSpot: 'floor' } },
  { id: 'flown-concert', label: 'Flown concert rig', blurb: 'Twelve large boxes with hung subs and a ground sub row', cfg: { curve: 'jcurve', deployment: 'flown', topKind: 'lineLarge', cabs: 12, flyHeight: 20, hungSubs: 4, groundSubs: 4, subKind: 'subDual18', subArrangement: 'row' } },
];

const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700';
const labelClass = 'block text-xs font-semibold text-slate-500';

// A front view of one side of the system, drawn from the same layout the plot and the 3D view use.
function Preview({ config }) {
  let layout = paLayout(config);
  if (config.deployment === 'flownStack' && config.subs > 0) {
    // The stacked subs stand beside the flown array (they are a separate item on the plot).
    const subs = paLayout({ ...config, deployment: 'ground', subsOnly: true });
    const shift = layout.width / 2 + subs.width / 2 + 0.6;
    layout = { ...layout, boxes: [...layout.boxes, ...subs.boxes.map((b) => ({ ...b, x: b.x + shift }))], width: (layout.width + subs.width + 0.6), height: Math.max(layout.height, subs.height) };
  }
  const pad = 1.5;
  const halfW = Math.max(layout.width / 2, 2) + pad;
  const centreX = config.deployment === 'flownStack' && config.subs > 0 ? (layout.width / 2 - paLayout(config).width / 2) : 0;
  const topY = layout.flown ? layout.height + 2 : layout.height + pad;
  const w = halfW * 2;
  return (
    <svg viewBox={`${centreX - halfW} ${-topY} ${w} ${topY + 1}`} className="h-56 w-full rounded border border-slate-200 bg-slate-50" role="img" aria-label="Front view of the PA system" data-testid="pa-preview">
      <rect x={centreX - halfW} y="0" width={w} height="1" fill="#cbd5e1" />
      {layout.rigging.map((r, i) => <rect key={`r${i}`} x={r.x - r.w / 2} y={-(r.y + r.h)} width={r.w} height={r.h} fill="#94a3b8" />)}
      {layout.poles.map((p, i) => <rect key={`p${i}`} x={p.x - 0.06} y={-(p.y + p.h)} width="0.12" height={p.h} fill="#64748b" />)}
      {layout.boxes.map((b, i) => (
        <g key={i} transform={`rotate(${(b.tilt * 180) / Math.PI} ${b.x} ${-(b.y + b.h / 2)})`}>
          <rect x={b.x - b.w / 2} y={-(b.y + b.h)} width={b.w} height={b.h} rx="0.06" fill={b.kind === 'sub' ? '#1e293b' : b.kind === 'plate' ? '#64748b' : '#334155'} stroke="#0f172a" strokeWidth="0.04" />
          {b.kind === 'sub' && <circle cx={b.x} cy={-(b.y + b.h / 2)} r={Math.min(b.h, b.w) * 0.32} fill="#475569" />}
          {b.kind === 'top' && <circle cx={b.x} cy={-(b.y + b.h / 2)} r={b.h * 0.2} fill="#64748b" />}
        </g>
      ))}
    </svg>
  );
}

function NumberField({ label, value, limits, onChange, testId, hint }) {
  return (
    <label className={labelClass}>
      {label}
      <input type="number" min={limits[0]} max={limits[1]} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} data-testid={testId} />
      {hint && <span className="mt-0.5 block text-[10px] font-normal text-slate-400">{hint}</span>}
    </label>
  );
}


// A grid of drawn choices (from the icon library) instead of a plain dropdown, so the box you pick is the box you see.
function IconChoice({ label, options, icons, value, onChange, testId }) {
  return (
    <div>
      <div className={labelClass}>{label}</div>
      <div className="mt-1 grid grid-cols-3 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={label} data-testid={`${testId}-group`}>
        {Object.entries(options).map(([id, spec]) => {
          const svg = STAGE_PLOT_ICONS[icons[id]]?.svg;
          return (
            <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} data-testid={`${testId}-${id}`} title={spec.label}
              className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-center text-[11px] leading-tight ${value === id ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
              {svg && <img alt="" className="h-10 w-10" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} />}
              <span>{spec.short}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 text-[11px] text-slate-500">{options[value]?.label}</div>
    </div>
  );
}

// A side-on sketch of a hung array with the chosen bend, so the options read at a glance.
function CurveSketch({ curve }) {
  const count = 8; const w = 12; const h = 5;
  let y = 4; let z = 0;
  const boxes = [];
  for (let i = 0; i < count; i += 1) {
    const a = curveAngle(curve, i, count);
    const cx = 10 + z; const top = y;
    boxes.push(<g key={i} transform={`rotate(${(a * 180) / Math.PI} ${cx} ${top + h / 2})`}><rect x={cx - w / 2} y={top} width={w} height={h - 0.6} rx="0.8" fill="#2dd4bf" stroke="#0f766e" strokeWidth="0.6" /></g>);
    y += h * Math.cos(a); z += h * Math.sin(a) * 0.9;
  }
  return (
    <svg viewBox="0 0 40 50" className="h-24 w-20" aria-hidden="true">
      <line x1="10" y1="0" x2="10" y2="4" stroke="#475569" strokeWidth="0.8" />
      {boxes}
      <path d={`M${14 + z} ${y - 2} l14 ${6 + (curve === 'straight' ? 0 : 8)}`} stroke="#6366f1" strokeWidth="0.8" strokeDasharray="1.5 1.5" fill="none" />
    </svg>
  );
}

// Builds a PA system for the plot, or edits the one selected. The result is real placement: ground stacks go on the
// floor beside the stage, flown arrays hang at its downstage ends, and the 3D view builds the actual cabinets.
export default function StagePlotPaModal({ open, onClose, onApply, initial = null, editing = false, hasSystem = false }) {
  const [cfg, setCfg] = useState(() => normalizePa(initial));
  // Reset the form each time the dialog opens (not on every parent render, which would wipe edits in progress).
  const initialRef = useRef(initial);
  initialRef.current = initial;
  useEffect(() => { if (open) setCfg(normalizePa(initialRef.current)); }, [open]);

  const patch = (changes) => setCfg((current) => normalizePa({ ...current, ...changes }));
  const num = (key) => (value) => patch({ [key]: value === '' ? 0 : value });
  const flown = cfg.deployment === 'flown' || cfg.deployment === 'flownStack';
  const stacked = cfg.deployment === 'flownStack';
  const top = PA_TOPS[cfg.topKind];
  const counts = paCounts(cfg);

  return (
    <Modal open={open} onClose={onClose} guardUnsaved={false} title={editing ? 'Edit PA system' : 'Add a PA system'} widthClass="max-w-4xl" testId="pa-modal">
      <div className="max-h-[calc(100vh-15rem)] overflow-y-auto pr-2" data-testid="dialog-scroll">
      <p className="text-sm text-slate-500">
        Describe the system and it is drawn to scale on the plot: ground stacks go on the floor beside the stage, flown arrays hang at its downstage corners. The 3D view builds the actual boxes.
      </p>

      {!editing && (
        <div className="mt-3">
          <div className={labelClass}>Start from a typical system</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button key={preset.id} type="button" title={preset.blurb} onClick={() => setCfg((current) => normalizePa({ ...PA_DEFAULTS, side: current.side, ...preset.cfg }))} data-testid={`pa-preset-${preset.id}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-600">
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-5 md:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {!cfg.subsOnly && (<div>
            <div className={labelClass}>How it is deployed</div>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {PA_DEPLOYMENTS.map((deployment) => (
                <button key={deployment.id} type="button" onClick={() => patch({ deployment: deployment.id })} aria-pressed={cfg.deployment === deployment.id} data-testid={`pa-deployment-${deployment.id}`} className={`rounded-lg border p-2 text-left ${cfg.deployment === deployment.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  <span className="block text-sm font-semibold text-slate-800">{deployment.label}</span>
                  <span className="block text-[11px] text-slate-500">{deployment.blurb}</span>
                </button>
              ))}
            </div>
          </div>)}

          {!editing && (
            <label className={labelClass}>
              Sides
              <select value={cfg.side} onChange={(e) => patch({ side: e.target.value })} className={fieldClass} data-testid="pa-side-select">
                {PA_SIDES.map((side) => <option key={side.id} value={side.id}>{side.label}</option>)}
              </select>
            </label>
          )}

          {!cfg.subsOnly && <IconChoice label={flown ? 'Array boxes — type' : 'Tops — type'} options={PA_TOPS} icons={PA_TOP_ICONS} value={cfg.topKind} onChange={(topKind) => patch({ topKind })} testId="pa-top-kind" />}
          {flown && !cfg.subsOnly && top.line && (
            <div>
              <div className={labelClass}>Array curve — how the boxes bend to spread the sound</div>
              <div className="mt-1 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Array curve">
                {PA_CURVES.map((curve) => (
                  <button key={curve.id} type="button" role="radio" aria-checked={cfg.curve === curve.id} onClick={() => patch({ curve: curve.id })} data-testid={`pa-curve-${curve.id}`}
                    className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-center ${cfg.curve === curve.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                    <CurveSketch curve={curve.id} />
                    <span><span className="block text-sm font-semibold text-slate-800">{curve.label}</span><span className="block text-[11px] leading-tight text-slate-500">{curve.blurb}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!cfg.subsOnly && <div className="grid gap-3 sm:grid-cols-2">
            {flown ? (
              <NumberField label="Boxes in the array (per side)" value={cfg.cabs} limits={PA_LIMITS.cabs} onChange={num('cabs')} testId="pa-cabs-input" hint="Typically 4–16 for a mid to large room" />
            ) : (
              <NumberField label={top.line ? 'Line-array boxes (per side)' : 'Tops (per side)'} value={cfg.tops} limits={PA_LIMITS.tops} onChange={num('tops')} testId="pa-tops-input" />
            )}
          </div>}

          <IconChoice label="Subwoofer — type" options={PA_SUBS} icons={PA_SUB_ICONS} value={cfg.subKind} onChange={(subKind) => patch({ subKind })} testId="pa-sub-kind" />
          <div className="grid gap-3 sm:grid-cols-2">
            {stacked ? (
              <>
                <NumberField label="Subs stacked (per side)" value={cfg.subs} limits={PA_LIMITS.subs} onChange={num('subs')} testId="pa-subs-input" hint="Ground or stage stacked, beside the flown array" />
                <NumberField label="Subs also hung with the array (per side)" value={cfg.hungSubs} limits={PA_LIMITS.hungSubs} onChange={num('hungSubs')} testId="pa-hung-subs-input" />
              </>
            ) : flown ? (
              <>
                <NumberField label="Subs hung beside the array (per side)" value={cfg.hungSubs} limits={PA_LIMITS.hungSubs} onChange={num('hungSubs')} testId="pa-hung-subs-input" />
                <NumberField label="Subs on the floor below (per side)" value={cfg.groundSubs} limits={PA_LIMITS.subs} onChange={num('groundSubs')} testId="pa-ground-subs-input" />
              </>
            ) : (
              <NumberField label="Subs (per side)" value={cfg.subs} limits={PA_LIMITS.subs} onChange={num('subs')} testId="pa-subs-input" hint="0 puts the tops on stands" />
            )}
          </div>

          {stacked && !cfg.subsOnly && (
            <label className={labelClass}>
              Where the stacked subs go
              <select value={cfg.subSpot} onChange={(e) => patch({ subSpot: e.target.value })} className={fieldClass} data-testid="pa-sub-spot-select">
                {PA_SUB_SPOTS.map((spot) => <option key={spot.id} value={spot.id}>{spot.label}</option>)}
              </select>
            </label>
          )}

          {(cfg.deployment === 'ground' || stacked || (flown && cfg.groundSubs > 0)) && (
            <label className={labelClass}>
              Sub arrangement
              <select value={cfg.subArrangement} onChange={(e) => patch({ subArrangement: e.target.value })} className={fieldClass} data-testid="pa-sub-arrangement-select">
                {PA_SUB_ARRANGEMENTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
          )}

          {flown && (
            <NumberField label={`Height of the bottom of the array (ft)`} value={cfg.flyHeight} limits={PA_LIMITS.flyHeight} onChange={num('flyHeight')} testId="pa-fly-height-input" hint="Measured from the floor; the rigging point must be above it" />
          )}

          {!editing && (
            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField label="Front fills across the stage lip" value={cfg.frontFills} limits={[0, 12]} onChange={num('frontFills')} testId="pa-front-fills-input" hint="0 for none" />
              <label className="flex items-center gap-2 pt-5 text-sm text-slate-700">
                <input type="checkbox" checked={cfg.delays} onChange={(e) => patch({ delays: e.target.checked })} data-testid="pa-delays-checkbox" />
                Add a pair of delay speakers back in the room
              </label>
            </div>
          )}

          <label className={labelClass}>
            Name on the plot (optional)
            <input type="text" maxLength={60} value={cfg.label} onChange={(e) => setCfg((current) => ({ ...current, label: e.target.value }))} placeholder="e.g. Main PA" className={fieldClass} data-testid="pa-label-input" />
          </label>
        </div>

        <div className="space-y-3 md:sticky md:top-0 md:self-start">
          <Preview config={cfg} />
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" data-testid="pa-summary">
            <div className="font-semibold text-slate-700">Each side</div>
            <div>{paDescribe(cfg)}</div>
            <div className="mt-1 text-slate-500">{counts.tops} {flown || top.line ? 'array boxes' : 'tops'} + {counts.subs} subs = {counts.perSide} cabinets per side{counts.sides === 2 ? `, ${counts.total} in all` : ''}.</div>
            {stacked && editing && !cfg.subsOnly && <div className="mt-1 text-slate-500">The stacked subs are their own item on the plot: select them to change their count or position.</div>}
            {flown && <div className="mt-1 text-slate-500">Flown systems need rigging points and a load calculation — confirm with the venue's rigger.</div>}
          </div>
        </div>
      </div>

      </div>

      <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600">Cancel</button>
        <button type="button" onClick={() => { onApply(normalizePa(cfg)); onClose(); }} data-testid="pa-apply-button" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          {editing ? 'Update PA system' : hasSystem ? 'Add another PA system' : 'Add to plot'}
        </button>
      </div>
    </Modal>
  );
}
