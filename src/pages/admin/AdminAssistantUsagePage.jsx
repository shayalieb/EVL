import { useEffect, useState } from 'react';
import { apiFetch } from '../../context/AuthContext';

const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];
const usd = (value) => (value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`);
const number = (value) => Number(value || 0).toLocaleString('en-US');

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

// What the Assistant costs to run, estimated from token counts at list prices. The
// provider invoice is the source of truth; this shows where the money goes.
export default function AdminAssistantUsagePage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    apiFetch(`/admin/assistant-usage?days=${days}`).then((result) => { if (!cancelled) setData(result); }).catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [days]);

  if (error) return <div className="text-sm text-red-600">{error}</div>;

  return (
    <div className="space-y-6" data-testid="admin-assistant-usage">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assistant usage and cost</h1>
          <p className="text-sm text-slate-500">Estimated from token counts at list prices. Your Anthropic invoice is the exact figure.</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {RANGES.map((range) => (
            <button key={range.days} type="button" onClick={() => setDays(range.days)} className={`rounded-md px-3 py-1 text-sm font-semibold ${days === range.days ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}>{range.label}</button>
          ))}
        </div>
      </div>

      {!data && <div className="text-sm text-slate-400">Loading…</div>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Questions asked" value={number(data.asks)} note={data.failed ? `${number(data.failed)} failed` : 'None failed'} />
            <Stat label="Estimated cost" value={usd(data.estimatedCostUsd)} note={`Last ${data.days} days`} />
            <Stat label="Average per question" value={usd(data.averageCostPerAskUsd)} note={`Most expensive: ${usd(data.mostExpensiveAskUsd)}`} />
            <Stat label="Prompt cache hit" value={`${Math.round(data.cacheReadShare * 100)}%`} note="Share of input read from cache at a lower price" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Model calls per question" value={data.averageModelRequestsPerAsk.toFixed(1)} note="Each tool lookup adds a call" />
            <Stat label="Tool lookups per question" value={data.averageToolCallsPerAsk.toFixed(1)} />
            <Stat label="Average time" value={`${data.averageSeconds.toFixed(1)}s`} />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Tokens</h2>
            <dl className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-4">
              <div><dt className="text-slate-500">Fresh input</dt><dd className="font-semibold">{number(data.tokens.input)}</dd></div>
              <div><dt className="text-slate-500">Output</dt><dd className="font-semibold">{number(data.tokens.output)}</dd></div>
              <div><dt className="text-slate-500">Cache reads</dt><dd className="font-semibold">{number(data.tokens.cacheRead)}</dd></div>
              <div><dt className="text-slate-500">Cache writes</dt><dd className="font-semibold">{number(data.tokens.cacheWrite)}</dd></div>
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Accounts using it most</h2>
            {data.topAccounts.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">No questions in this period.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">Account</th><th className="px-4 py-2">Questions</th><th className="px-4 py-2">Estimated cost</th></tr></thead>
                <tbody>{data.topAccounts.map((row) => <tr key={row.accountId} className="border-t border-slate-100"><td className="px-4 py-2">{row.name || row.accountId}</td><td className="px-4 py-2">{number(row.asks)}</td><td className="px-4 py-2">{usd(row.estimatedCostUsd)}</td></tr>)}</tbody>
              </table>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Most expensive single questions</h2>
            {data.mostExpensiveAsks.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">Nothing yet.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Account</th><th className="px-4 py-2">Cost</th><th className="px-4 py-2">Model calls</th><th className="px-4 py-2">Tool lookups</th></tr></thead>
                <tbody>{data.mostExpensiveAsks.map((row, index) => <tr key={index} className="border-t border-slate-100"><td className="px-4 py-2">{new Date(row.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td className="px-4 py-2">{row.accountName || row.accountId}</td><td className="px-4 py-2">{usd(row.costUsd)}</td><td className="px-4 py-2">{row.requests}</td><td className="px-4 py-2">{row.toolCalls}</td></tr>)}</tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
