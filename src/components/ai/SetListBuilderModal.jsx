import { useState } from 'react';
import Modal from '../ui/Modal';

const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';

// Choices for an AI-built set list. The songs come only from the account's own library.
export default function SetListBuilderModal({ open, busy, onClose, onBuild }) {
  const [sets, setSets] = useState(2);
  const [minutes, setMinutes] = useState(45);
  const [doNotPlay, setDoNotPlay] = useState('');

  return (
    <Modal open={open} onClose={onClose} title="Build set lists with AI">
      <form onSubmit={(e) => { e.preventDefault(); onBuild({ sets: Number(sets), minutes: Number(minutes), doNotPlay }); }} className="space-y-3">
        <p className="text-sm text-slate-500">Uses songs from your set list library, this event’s type, notes and client requests. Review the result before saving.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-500">Sets<input type="number" min="1" max="5" value={sets} onChange={(e) => setSets(e.target.value)} className={fieldClass} /></label>
          <label className="text-xs font-semibold text-slate-500">Minutes each<input type="number" min="15" max="120" step="5" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={fieldClass} /></label>
        </div>
        <label className="block text-xs font-semibold text-slate-500">Do not play<textarea rows={2} value={doNotPlay} onChange={(e) => setDoNotPlay(e.target.value)} placeholder="Songs or artists to leave out" className={fieldClass} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={busy} data-testid="setlist-ai-build-confirm" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Building…' : 'Build'}</button>
        </div>
      </form>
    </Modal>
  );
}
