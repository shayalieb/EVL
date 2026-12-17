// Who hears what: groups the input list by its "Monitor destination" (e.g. "Mix 1 — wedge"). Destinations that differ
// only in capitalisation or surrounding space are the same mix.
export function groupMonitorMixes(channels = []) {
  const groups = new Map();
  for (const channel of channels) {
    const destination = (channel.monitorMix || '').trim();
    if (!destination) continue;
    const key = destination.toLowerCase();
    if (!groups.has(key)) groups.set(key, { label: destination, sources: [] });
    groups.get(key).sources.push(channel.musicianName ? `${channel.source} (${channel.musicianName})` : channel.source);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}
