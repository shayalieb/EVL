import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getBriefing, summarizeBriefing } from '../../lib/ai';
import { SparkleIcon } from '../ui/icons';

// What needs attention today. The list comes from the account's own records; AI only orders it in words, on request.
export default function BriefingCard() {
  const [items, setItems] = useState(null);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getBriefing().then((list) => { if (!cancelled) setItems(list); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!items?.length) return null;

  async function summarize() {
    setBusy(true); setError('');
    try { setSummary(await summarizeBriefing()); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <section data-testid="home-briefing" className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-800">Needs your attention · {items.length}</h3>
        <button type="button" onClick={summarize} disabled={busy} data-testid="home-briefing-summarize" className="flex items-center gap-1.5 rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
          <SparkleIcon className="h-3.5 w-3.5" />{busy ? 'Reading…' : 'What should I do first?'}
        </button>
      </div>
      {summary && <p data-testid="home-briefing-summary" className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-slate-700">{summary}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <ul className="mt-3 divide-y divide-slate-100">
        {(all ? items : items.slice(0, 6)).map((item) => (
          <li key={`${item.kind}-${item.link}-${item.title}`}>
            <Link to={item.link} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm hover:text-indigo-700">
              <span className="font-semibold text-slate-700">{item.title}</span>
              <span className="text-xs text-slate-500">{item.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > 6 && <button type="button" onClick={() => setAll((value) => !value)} className="mt-2 text-xs font-semibold text-indigo-600">{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
    </section>
  );
}
