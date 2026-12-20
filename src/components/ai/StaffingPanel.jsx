import { useState } from 'react';
import { getStaffing } from '../../lib/ai';

// Who is double booked, and who is free and usually says yes. Worked out from the account's saved events.
export default function StaffingPanel({ eventId, dirty, onAdd }) {
  const [data, setData] = useState(null);
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setBusy(true); setError('');
    try { setData(await getStaffing(eventId)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const roles = data ? [...new Set(data.candidates.flatMap((c) => c.roles))].sort() : [];
  const shown = data ? data.candidates.filter((c) => !role || c.roles.includes(role)).slice(0, 8) : [];

  return (
    <div data-testid="event-staffing" className="mb-5 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700">Who is free?</span>
        <button type="button" onClick={load} disabled={busy} data-testid="event-staffing-check" className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 disabled:opacity-50">{busy ? 'Checking…' : data ? 'Check again' : 'Check availability'}</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      {data && (
        <>
          {dirty && <p className="mt-2 text-xs text-slate-400">Based on the last saved version of your events.</p>}
          {data.doubleBooked.map((row) => (
            <p key={row.contractorId} data-testid="event-staffing-double" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{row.name} is also on {row.alsoOn.map((other) => other.name).join(', ')} that day.</p>
          ))}
          {roles.length > 1 && (
            <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" className="mt-2 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
              <option value="">All roles</option>
              {roles.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
          <ul className="mt-2 divide-y divide-slate-100">
            {shown.map((person) => (
              <li key={person.contractorId} data-testid="event-staffing-candidate" className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold text-slate-700">{person.name}</span>
                  <span className="block text-xs text-slate-500">
                    {[person.roles.join(', '), person.busyOn.length ? `Busy: ${person.busyOn.map((other) => other.name).join(', ')}` : 'Free that day', person.gigs ? `${person.gigs} confirmed gig${person.gigs === 1 ? '' : 's'}` : 'No past gigs', person.yesRate === null ? '' : `says yes ${person.yesRate}%`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {onAdd && <button type="button" onClick={() => { onAdd(person.contractorId); setData((d) => ({ ...d, candidates: d.candidates.filter((c) => c.contractorId !== person.contractorId) })); }} className="shrink-0 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600">Add</button>}
              </li>
            ))}
            {!shown.length && <li className="py-2 text-sm text-slate-400">No one else to suggest.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
