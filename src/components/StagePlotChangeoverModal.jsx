import { useState } from 'react';
import Modal from './ui/Modal';
import { STAGE_PLOT_ICONS } from '../lib/canvasEngine/stagePlotIcons';
import { diffStagePages, changeoverLines } from '../lib/stagePlotChangeover';
import { useToast } from './ui/Toast';

function Section({ title, tone, children }) {
  return (
    <section>
      <h3 className={`mb-1 text-xs font-bold uppercase ${tone}`}>{title}</h3>
      <ul className="space-y-1 text-sm text-slate-700">{children}</ul>
    </section>
  );
}

// What the crew does between two pages of the plot (acts, sets or bands): strike, set and move.
export default function StagePlotChangeoverModal({ open, onClose, pages }) {
  const { showToast } = useToast();
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const from = pages.find((page) => page.id === fromId) || pages[0];
  const to = pages.find((page) => page.id === toId) || pages[1] || pages[0];
  const diff = from && to && from.id !== to.id ? diffStagePages(from.scene, to.scene, STAGE_PLOT_ICONS) : null;
  const unit = to?.scene?.unit || 'ft';
  const nothing = diff && !diff.removed.length && !diff.added.length && !diff.moved.length;

  async function copy() {
    const text = [`Changeover: ${from.name} → ${to.name}`, ...changeoverLines(diff, unit)].join('\n');
    try { await navigator.clipboard.writeText(text); showToast('Changeover copied', 'success'); } catch { showToast('Could not copy. Select the text and copy it instead.', 'error'); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Changeover" widthClass="max-w-xl">
      <div className="space-y-4" data-testid="stageplot-changeover">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-500">From
            <select value={from?.id || ''} onChange={(event) => setFromId(event.target.value)} data-testid="stageplot-changeover-from-select" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal">
              {pages.map((page) => <option key={page.id} value={page.id}>{page.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-500">To
            <select value={to?.id || ''} onChange={(event) => setToId(event.target.value)} data-testid="stageplot-changeover-to-select" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal">
              {pages.map((page) => <option key={page.id} value={page.id}>{page.name}</option>)}
            </select>
          </label>
        </div>
        {!diff && <p className="text-sm text-slate-500">Choose two different pages to see what changes between them.</p>}
        {nothing && <p className="text-sm text-slate-500" data-testid="stageplot-changeover-none">Nothing changes between these pages.</p>}
        {diff && !nothing && (
          <div className="space-y-4">
            {diff.removed.length > 0 && <Section title="Strike (take off)" tone="text-red-600">{diff.removed.map((item, index) => <li key={index}>{item.name} <span className="text-slate-400">· {item.where}</span></li>)}</Section>}
            {diff.added.length > 0 && <Section title="Set (bring on)" tone="text-emerald-600">{diff.added.map((item, index) => <li key={index}>{item.name} <span className="text-slate-400">· {item.where}</span></li>)}</Section>}
            {diff.moved.length > 0 && <Section title="Move" tone="text-amber-600">{diff.moved.map((item, index) => <li key={index}>{item.name} <span className="text-slate-400">· {item.from} → {item.to} ({item.distance} {unit})</span></li>)}</Section>}
            <button type="button" onClick={copy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Copy as text</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
