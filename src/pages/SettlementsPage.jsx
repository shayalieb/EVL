import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listSettlements } from '../lib/settlements';
import { formatEventDate } from '../lib/format';
import { matchesSearch } from '../lib/search';
import SearchInput from '../components/ui/SearchInput';

export default function SettlementsPage() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('open');

  useEffect(() => { listSettlements().then(setEvents).catch((err) => setError(err.message)); }, []);

  const shown = (events || []).filter((event) => (status === 'all' || event.status === status) && matchesSearch(search, [event.name]));

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-xl font-bold text-slate-800 mb-4">Settlements</h1>
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="flex-1 min-w-[12rem]"><SearchInput value={search} onChange={setSearch} placeholder="Search gigs" /></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" data-testid="settlements-status-filter" className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
          <option value="open">Open</option>
          <option value="closed">Closed</option>
          <option value="all">All</option>
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!events && !error && <p className="text-sm text-slate-400">Loading…</p>}
      {events && !shown.length && <p className="text-sm text-slate-400 border border-dashed border-slate-200 rounded-lg px-3 py-8 text-center">No gigs to show.</p>}
      <div className="space-y-2">
        {shown.map((event) => (
          <Link key={event.id} to={`/settlements/${event.id}`} data-testid="settlements-row" className="flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 px-4 py-3 hover:border-indigo-300">
            <span className="min-w-0">
              <span className="block truncate font-semibold text-slate-800">{event.name || 'Untitled event'}</span>
              <span className="block text-xs text-slate-400">{event.eventDate ? formatEventDate(event.eventDate) : 'No date'}</span>
            </span>
            <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${event.status === 'closed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{event.status}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
