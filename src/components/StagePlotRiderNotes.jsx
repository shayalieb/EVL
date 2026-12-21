import { useState } from 'react';
import { RIDER_FIELDS } from '../lib/riderNotes';

const FIELDS = RIDER_FIELDS;

// The written rider details. They travel with the rider: the PDF cover, the email and the share page.
export default function StagePlotRiderNotes({ notes = {}, onSave, canEdit = true }) {
  const [drafts, setDrafts] = useState({});
  const filled = FIELDS.filter((field) => notes[field.key]).length;

  async function commit(key) {
    const draft = drafts[key];
    if (draft === undefined || draft.trim() === (notes[key] || '')) return;
    await onSave({ [key]: draft });
    setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4" data-testid="stageplot-rider-notes" open={filled > 0 ? true : undefined}>
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-800">
        <span>Rider details: power, stage, crew, hospitality</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{filled ? 'Added to the rider' : 'Optional'}</span>
      </summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((field) => (
          <label key={field.key} className="block text-xs font-semibold text-slate-500">
            {field.label}
            <textarea
              rows={4}
              maxLength={4000}
              value={drafts[field.key] ?? notes[field.key] ?? ''}
              onChange={(event) => setDrafts((current) => ({ ...current, [field.key]: event.target.value }))}
              onBlur={() => commit(field.key)}
              disabled={!canEdit}
              placeholder={field.placeholder}
              data-testid={`stageplot-rider-notes-${field.key}-input`}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm font-normal text-slate-700"
            />
          </label>
        ))}
      </div>
    </details>
  );
}
