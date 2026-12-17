// Who hears what: groups the input list by its "Monitor destination" so the monitor engineer sees each mix at a glance.
export default function StagePlotMonitorMixes({ channels }) {
  const groups = new Map();
  for (const channel of channels) {
    const destination = (channel.monitorMix || '').trim();
    if (!destination) continue;
    const key = destination.toLowerCase();
    if (!groups.has(key)) groups.set(key, { label: destination, sources: [] });
    groups.get(key).sources.push(channel.musicianName ? `${channel.source} (${channel.musicianName})` : channel.source);
  }
  if (groups.size === 0) return null;
  const rows = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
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
