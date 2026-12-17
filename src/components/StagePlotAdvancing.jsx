import { useState } from 'react';

const ITEMS = [
  { id: 'plot', label: 'Stage plot', hint: 'Layout, stage size and positions' },
  { id: 'inputs', label: 'Input list', hint: 'Channels, mics, DIs and monitor mixes' },
  { id: 'backline', label: 'Backline', hint: 'What the venue provides and what the band brings' },
  { id: 'schedule', label: 'Schedule', hint: 'Load-in, soundcheck, set and changeover times' },
];

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Advancing: confirming the plot, inputs, backline and schedule with the venue before show day. Each part is ticked
// off once the venue has confirmed it, with the date and an optional note ("Mike at the venue, by email").
export default function StagePlotAdvancing({ advancing = {}, onChange, canEdit = true }) {
  const [busy, setBusy] = useState(null);
  const [noteDrafts, setNoteDrafts] = useState({});
  const done = ITEMS.filter((item) => advancing[item.id]).length;

  async function toggle(item, confirmed) {
    setBusy(item.id);
    try {
      await onChange(item.id, { confirmed, note: confirmed ? noteDrafts[item.id] : undefined });
    } finally {
      setBusy(null);
    }
  }

  async function saveNote(item) {
    const draft = noteDrafts[item.id];
    if (draft === undefined || draft === (advancing[item.id]?.note || '')) return;
    setBusy(item.id);
    try {
      await onChange(item.id, { confirmed: true, note: draft });
    } finally {
      setBusy(null);
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4" data-testid="stageplot-advancing" open={done > 0 && done < ITEMS.length ? true : undefined}>
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-800">
        <span>Advancing with the venue</span>
        <span data-testid="stageplot-advancing-progress" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${done === ITEMS.length ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
          {done} of {ITEMS.length} confirmed
        </span>
      </summary>
      <p className="mt-2 text-xs text-slate-500">Tick each part off once the venue has confirmed it, so nothing is assumed on show day.</p>
      <ul className="mt-3 space-y-3">
        {ITEMS.map((item) => {
          const entry = advancing[item.id];
          return (
            <li key={item.id} className="flex flex-wrap items-start gap-3">
              <label className="flex min-w-0 flex-1 items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={!!entry}
                  disabled={!canEdit || busy === item.id}
                  onChange={(event) => toggle(item, event.target.checked)}
                  data-testid={`stageplot-advancing-${item.id}-checkbox`}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold">{item.label}</span>
                  {entry && <span className="ml-2 text-xs text-emerald-600">Confirmed {formatDate(entry.confirmedAt)}</span>}
                  <span className="block text-xs text-slate-400">{item.hint}</span>
                </span>
              </label>
              {entry && (
                <input
                  type="text"
                  maxLength={500}
                  value={noteDrafts[item.id] ?? entry.note ?? ''}
                  onChange={(event) => setNoteDrafts((drafts) => ({ ...drafts, [item.id]: event.target.value }))}
                  onBlur={() => saveNote(item)}
                  disabled={!canEdit}
                  placeholder="Who confirmed, and how"
                  aria-label={`${item.label} confirmation note`}
                  data-testid={`stageplot-advancing-${item.id}-note-input`}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-xs sm:w-56"
                />
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
