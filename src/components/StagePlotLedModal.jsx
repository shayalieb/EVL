import { useEffect, useRef, useState } from 'react';
import Modal from './ui/Modal';
import {
  LED_CABINETS, LED_CONTENT, LED_DEFAULTS, LED_ENVIRONMENTS, LED_INPUTS, LED_LIMITS, LED_MOUNTS, LED_PITCHES, LED_POWER, LED_PROCESSORS,
  ledDescribe, ledFitToWidth, ledSpec, normalizeLed, rowsForAspect,
} from '../lib/stagePlotLed';

const PRESETS = [
  { id: 'confidence', label: 'Small IMAG / banner', blurb: 'P2.9, 6 × 3 panels indoor, flown', cfg: { pitch: 2.9, cabinet: '500x500', cols: 6, rows: 3, environment: 'indoor', mount: 'flown', bottom: 9 } },
  { id: 'backdrop', label: 'Band backdrop (16:9)', blurb: 'P2.6, 8 × 5 panels indoor, ground stacked', cfg: { pitch: 2.6, cabinet: '500x500', cols: 8, rows: 5, environment: 'indoor', mount: 'ground', bottom: 1 } },
  { id: 'fine', label: 'Fine-pitch 1080p wall', blurb: 'P1.5 with 16:9 cabinets, 8 × 4 panels', cfg: { pitch: 1.5, cabinet: '600x337', cols: 8, rows: 4, environment: 'indoor', mount: 'ground', bottom: 1 } },
  { id: 'outdoor', label: 'Outdoor stage screen', blurb: 'P3.9 weatherproof, 10 × 6 panels, flown', cfg: { pitch: 3.9, cabinet: '500x500', cols: 10, rows: 6, environment: 'outdoor', mount: 'flown', bottom: 14 } },
  { id: 'curved', label: 'Curved feature wall', blurb: 'P2.9 on a 60° arc', cfg: { pitch: 2.9, cabinet: '500x1000', cols: 12, rows: 3, curve: 60, environment: 'indoor', mount: 'ground', bottom: 1 } },
];

const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700';
const labelClass = 'block text-xs font-semibold text-slate-500';

function NumberField({ label, value, limits, onChange, testId, hint, step = 1 }) {
  return (
    <label className={labelClass}>
      {label}
      <input type="number" min={limits[0]} max={limits[1]} step={step} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} data-testid={testId} />
      {hint && <span className="mt-0.5 block text-[10px] font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

function Spec({ label, value, testId }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 py-1 text-xs" data-testid={testId}>
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-semibold text-slate-700">{value}</span>
    </div>
  );
}

function Preview({ spec }) {
  const { cfg } = spec;
  const w = spec.widthFt; const h = spec.heightFt;
  const pad = Math.max(w, h) * 0.08;
  return (
    <svg viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`} className="h-44 w-full rounded border border-slate-200 bg-slate-50" role="img" aria-label="LED wall panel layout" data-testid="led-preview">
      <defs>
        <linearGradient id="ledFaux" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f46e5" /><stop offset="0.5" stopColor="#db2777" /><stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width={w} height={h} fill="url(#ledFaux)" />
      {Array.from({ length: cfg.cols + 1 }, (_, i) => <line key={`c${i}`} x1={(w / cfg.cols) * i} y1="0" x2={(w / cfg.cols) * i} y2={h} stroke="#0f172a" strokeWidth={w * 0.004} opacity="0.55" />)}
      {Array.from({ length: cfg.rows + 1 }, (_, i) => <line key={`r${i}`} x1="0" y1={(h / cfg.rows) * i} x2={w} y2={(h / cfg.rows) * i} stroke="#0f172a" strokeWidth={w * 0.004} opacity="0.55" />)}
    </svg>
  );
}

// Builds an LED video wall for the plot, or edits the one selected. It captures what a video tech needs: cabinets,
// pitch, wall size, mounting, curve, and the resulting resolution, processing, power, weight and rigging.
export default function StagePlotLedModal({ open, onClose, onApply, initial = null, editing = false, stageAlongFt = 0 }) {
  const [cfg, setCfg] = useState(() => normalizeLed(initial));
  // Reset the form each time the dialog opens (not on every parent render, which would wipe edits in progress).
  const initialRef = useRef(initial);
  initialRef.current = initial;
  useEffect(() => { if (open) setCfg(normalizeLed(initialRef.current)); }, [open]);
  const patch = (changes) => setCfg((current) => normalizeLed({ ...current, ...changes }));
  const num = (key) => (value) => patch({ [key]: value === '' ? 0 : value });
  const fitted = cfg.fit === 'stage' && stageAlongFt > 0 ? ledFitToWidth(cfg, stageAlongFt) : null;
  // A backdrop takes its width from the stage, so the panel count is worked out rather than typed.
  const effective = fitted ? normalizeLed({ ...cfg, cols: fitted.cols }) : cfg;
  const spec = ledSpec(effective);
  const flown = cfg.mount === 'flown';

  return (
    <Modal open={open} onClose={onClose} guardUnsaved={false} title={editing ? 'Edit LED screen' : 'Add an LED screen'} widthClass="max-w-5xl" testId="led-modal">
      <p className="text-sm text-slate-500">Set up the wall the way it will be built. The plot shows it to scale and the 3D view shows it with a stand-in picture on the screen.</p>
      {!editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button key={preset.id} type="button" title={preset.blurb} onClick={() => setCfg(normalizeLed({ ...LED_DEFAULTS, ...preset.cfg }))} data-testid={`led-preset-${preset.id}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-600">
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-5 md:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          {stageAlongFt > 0 && (
            <div>
              <div className={labelClass}>Size</div>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => patch({ fit: 'stage', mount: 'ground', bottom: 0 })} aria-pressed={cfg.fit === 'stage'} data-testid="led-fit-stage" className={`rounded-lg border p-2 text-left ${cfg.fit === 'stage' ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  <span className="block text-sm font-semibold text-slate-800">Stage backdrop — full width</span>
                  <span className="block text-[11px] text-slate-500">As wide as the stage, flush with its back edge, standing on the stage floor. You set the height.</span>
                </button>
                <button type="button" onClick={() => patch({ fit: '' })} aria-pressed={cfg.fit !== 'stage'} data-testid="led-fit-custom" className={`rounded-lg border p-2 text-left ${cfg.fit !== 'stage' ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  <span className="block text-sm font-semibold text-slate-800">Custom wall</span>
                  <span className="block text-[11px] text-slate-500">Any size: a banner, IMAG screen or feature wall. Choose the panels and where it goes.</span>
                </button>
              </div>
              {fitted && (
                <p className="mt-1 text-[11px] text-slate-500" data-testid="led-fit-note">
                  Stage is {stageAlongFt.toFixed(1)} ft across: {fitted.cols} panels = {fitted.wallFt.toFixed(2)} ft{fitted.gapFt > 0.05 ? `, leaving ${fitted.gapFt.toFixed(2)} ft (${Math.round(fitted.gapFt * 12)} in) — add a filler or a narrower panel if it must be exactly flush` : ', exactly flush'}.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={labelClass}>
              Pixel pitch
              <select value={cfg.pitch} onChange={(e) => patch({ pitch: e.target.value })} className={fieldClass} data-testid="led-pitch-select">
                {LED_PITCHES.map((pitch) => <option key={pitch} value={pitch}>P{pitch} mm</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Panel (cabinet) size
              <select value={cfg.cabinet} onChange={(e) => patch({ cabinet: e.target.value })} className={fieldClass} data-testid="led-cabinet-select">
                {Object.entries(LED_CABINETS).map(([id, cab]) => <option key={id} value={id}>{cab.label}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Environment
              <select value={cfg.environment} onChange={(e) => patch({ environment: e.target.value })} className={fieldClass} data-testid="led-environment-select">
                {Object.entries(LED_ENVIRONMENTS).map(([id, env]) => <option key={id} value={id}>{env.label}</option>)}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField label={fitted ? 'Panels wide (set by the stage)' : 'Panels wide'} value={effective.cols} limits={LED_LIMITS.cols} onChange={fitted ? () => {} : num('cols')} testId="led-cols-input" />
            <NumberField label="Panels high" value={cfg.rows} limits={LED_LIMITS.rows} onChange={num('rows')} testId="led-rows-input" />
            <NumberField label="Curve (° across the wall)" value={cfg.curve} limits={LED_LIMITS.curve} onChange={num('curve')} testId="led-curve-input" hint="0 = flat" />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            Match a shape:
            {[['16:9', 16 / 9], ['4:3', 4 / 3], ['21:9', 21 / 9], ['1:1', 1]].map(([name, ratio]) => (
              <button key={name} type="button" onClick={() => patch({ rows: rowsForAspect(cfg, ratio) })} data-testid={`led-ratio-${name.replace(':', 'x')}`} className="rounded-full border border-slate-300 px-2 py-0.5 font-semibold hover:border-indigo-400 hover:text-indigo-600">{name}</button>
            ))}
            <span>(keeps the width, changes the rows)</span>
          </div>

          <div>
            <div className={labelClass}>Mounting</div>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {LED_MOUNTS.map((mount) => (
                <button key={mount.id} type="button" onClick={() => patch({ mount: mount.id, bottom: mount.id === 'flown' ? Math.max(cfg.bottom, 8) : Math.min(cfg.bottom, 2) })} aria-pressed={cfg.mount === mount.id} data-testid={`led-mount-${mount.id}`} className={`rounded-lg border p-2 text-left ${cfg.mount === mount.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  <span className="block text-sm font-semibold text-slate-800">{mount.label}</span>
                  <span className="block text-[11px] text-slate-500">{mount.blurb}</span>
                </button>
              ))}
            </div>
          </div>
          <NumberField label={flown ? 'Height of the bottom edge above the floor (ft)' : 'Base frame / riser height under the wall (ft)'} value={cfg.bottom} limits={LED_LIMITS.bottom} onChange={num('bottom')} testId="led-bottom-input" hint={flown ? 'Measured from the floor of where it hangs' : 'Usually 0–2 ft; stacked walls over 3 rows need bracing'} />

          <div className="grid gap-3 sm:grid-cols-3">
            <label className={labelClass}>
              Processing
              <select value={cfg.processor} onChange={(e) => patch({ processor: e.target.value })} className={fieldClass} data-testid="led-processor-select">
                {Object.entries(LED_PROCESSORS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Video input
              <select value={cfg.input} onChange={(e) => patch({ input: e.target.value })} className={fieldClass} data-testid="led-input-select">
                {LED_INPUTS.map((input) => <option key={input} value={input}>{input}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Power
              <select value={cfg.power} onChange={(e) => patch({ power: e.target.value })} className={fieldClass} data-testid="led-power-select">
                {Object.entries(LED_POWER).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>
              Picture shown in the 3D view
              <select value={cfg.content} onChange={(e) => patch({ content: e.target.value })} className={fieldClass} data-testid="led-content-select">
                {LED_CONTENT.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Text on the picture (optional)
              <input type="text" maxLength={40} value={cfg.contentText} onChange={(e) => setCfg((current) => ({ ...current, contentText: e.target.value }))} placeholder="e.g. band name" className={fieldClass} data-testid="led-content-text-input" />
            </label>
          </div>
          <label className={labelClass}>
            Name on the plot (optional)
            <input type="text" maxLength={60} value={cfg.label} onChange={(e) => setCfg((current) => ({ ...current, label: e.target.value }))} placeholder="e.g. Upstage LED wall" className={fieldClass} data-testid="led-label-input" />
          </label>
        </div>

        <div className="space-y-3">
          <Preview spec={spec} />
          <div className="rounded-lg bg-slate-50 p-3" data-testid="led-summary">
            <div className="mb-1 text-xs font-semibold text-slate-700">{ledDescribe(effective)}</div>
            <Spec label="Size" value={`${(spec.widthMm / 1000).toFixed(2)} × ${(spec.heightMm / 1000).toFixed(2)} m (${spec.widthFt.toFixed(1)} × ${spec.heightFt.toFixed(1)} ft)`} testId="led-spec-size" />
            <Spec label="Resolution" value={`${spec.pixelsW} × ${spec.pixelsH} px · ${spec.aspect}${spec.meets1080 ? ' · ≥ 1080p' : ''}`} testId="led-spec-resolution" />
            <Spec label="Per panel" value={`${spec.cabPxW} × ${spec.cabPxH} px`} />
            <Spec label="Panels" value={spec.panels} testId="led-spec-panels" />
            <Spec label="Brightness" value={`≈ ${spec.nits.toLocaleString()} nits · ${spec.ip}`} />
            <Spec label="Best viewed from" value={`${spec.minViewM} m (${Math.round(spec.minViewM * 3.28)} ft) or more`} />
            <Spec label="Weight (panels only)" value={`≈ ${spec.weightKg} kg / ${spec.weightLb} lb`} testId="led-spec-weight" />
            <Spec label="Power (avg / max)" value={`${(spec.avgW / 1000).toFixed(1)} / ${(spec.maxW / 1000).toFixed(1)} kW`} />
            <Spec label="Circuits at max" value={`${spec.circuits} × ${LED_POWER[cfg.power].amps} A (${spec.amps} A total)`} testId="led-spec-circuits" />
            <Spec label="Data" value={`${spec.dataPorts} network port${spec.dataPorts === 1 ? '' : 's'} (Cat6)`} testId="led-spec-ports" />
            {flown && <Spec label="Rigging" value={`${spec.hoists} × 1-ton hoists + bumper`} testId="led-spec-hoists" />}
          </div>
          <p className="text-[11px] text-slate-400">Weight, power and data are planning estimates. Use the panel maker&apos;s figures and a qualified rigger for load and rigging.</p>
        </div>
      </div>

      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600">Cancel</button>
        <button type="button" onClick={() => { onApply(normalizeLed(effective)); onClose(); }} data-testid="led-apply-button" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          {editing ? 'Update LED screen' : 'Add to plot'}
        </button>
      </div>
    </Modal>
  );
}
