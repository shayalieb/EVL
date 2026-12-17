import { useState } from 'react';
import Modal from './ui/Modal';
import { STAGE_LAYOUTS } from '../lib/stagePlotLayouts';

function LayoutPreview({ layout }) {
  return (
    <svg viewBox="0 0 100 64" className="h-16 w-full rounded border border-slate-200 bg-slate-50" role="img" aria-label={`${layout.name} arrangement`}>
      <rect x="4" y="4" width="92" height="50" rx="2" fill="#eef2ff" stroke="#c7d2fe" />
      <rect x="4" y="58" width="92" height="4" rx="1" fill="#e2e8f0" />
      {layout.items.map((item) => (
        <circle key={item.key} cx={4 + item.u * 92} cy={4 + item.v * 50} r="3" fill={item.channel ? '#6366f1' : '#94a3b8'} />
      ))}
    </svg>
  );
}

// Starter arrangements the user adjusts, so a new plot is never a blank canvas. Adding is one undo step.
export default function StageLayoutsModal({ open, onClose, onApply, canCreateChannels, hasContent }) {
  const [withChannels, setWithChannels] = useState(true);
  const [busyId, setBusyId] = useState(null);

  async function choose(layout) {
    setBusyId(layout.id);
    try {
      await onApply(layout, { withChannels: canCreateChannels && withChannels });
      onClose();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} guardUnsaved={false} title="Starter layouts" widthClass="max-w-3xl" testId="stage-layouts-modal">
      <p className="text-sm text-slate-500">
        Drops a typical arrangement onto your stage, sized to it and facing your audience side. Move things around afterwards.
        {hasContent ? ' It is added to what is already on the plot.' : ''}
      </p>
      {canCreateChannels && (
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={withChannels} onChange={(e) => setWithChannels(e.target.checked)} data-testid="stage-layouts-channels-checkbox" />
          Also add the matching input list rows (mics, DIs and stereo pairs)
        </label>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {STAGE_LAYOUTS.map((layout) => (
          <li key={layout.id} className="rounded-lg border border-slate-200 p-3">
            <LayoutPreview layout={layout} />
            <div className="mt-2 text-sm font-semibold text-slate-800">{layout.name}</div>
            <p className="text-xs text-slate-500">{layout.blurb}</p>
            <button
              type="button"
              onClick={() => choose(layout)}
              disabled={!!busyId}
              data-testid={`stage-layout-${layout.id}-button`}
              className="mt-2 w-full rounded-lg border border-indigo-300 px-3 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
            >
              {busyId === layout.id ? 'Adding…' : 'Add to plot'}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
