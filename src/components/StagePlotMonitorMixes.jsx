import { groupMonitorMixes } from '../lib/stagePlotMonitorMixes';

// Who hears what, so the monitor engineer sees each mix at a glance.
export default function StagePlotMonitorMixes({ channels }) {
  const rows = groupMonitorMixes(channels);
  if (rows.length === 0) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="stageplot-monitor-mixes" aria-label="Monitor mixes">
      <h3 className="text-sm font-bold text-slate-800">Monitor mixes</h3>
      <dl className="mt-2 space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap gap-x-3 text-xs">
            <dt className="w-40 shrink-0 font-semibold text-slate-700">{row.label}</dt>
            <dd className="min-w-0 flex-1 text-slate-500">{row.sources.join(', ')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
