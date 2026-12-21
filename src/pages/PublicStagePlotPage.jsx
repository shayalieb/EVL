import { rowsWithGroupMarkers } from '../lib/productionGroups';
import { useEffect, useState } from 'react';
import { riderNoteRows } from '../lib/riderNotes';
import { useParams } from 'react-router-dom';
import { getPublicStagePlot } from '../lib/stagePlotShare';
import { stagePlotNotesToPlainText } from '../lib/stagePlotNotes';
import { groupMonitorMixes } from '../lib/stagePlotMonitorMixes';

const PROVIDED = { artist: 'Artist', venue: 'Venue', rental: 'Rental company' };

export default function PublicStagePlotPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('plot');
  useEffect(() => { getPublicStagePlot(token).then(setData).catch((err) => setError(err.message)); }, [token]);
  if (error) return <PublicShell><div className="mx-auto max-w-lg rounded-xl border border-red-100 bg-white p-8 text-center"><h1 className="text-xl font-bold text-slate-800">Stage plot unavailable</h1><p className="mt-2 text-sm text-slate-500">{error}</p></div></PublicShell>;
  if (!data) return <PublicShell><p className="text-center text-sm text-slate-500">Loading stage plot…</p></PublicShell>;
  const { stagePlot } = data;
  const event = stagePlot.event || {};
  const venue = typeof event.venue === 'object' && event.venue ? event.venue : {};
  const monitorMixes = groupMonitorMixes(stagePlot.channels);
  const riderNotes = stagePlot.riderNotes || {};
  const hasRiderNotes = riderNoteRows(riderNotes).length > 0;
  const advanced = stagePlot.channels.some((channel) => channel.inputType || channel.preferredDevice || channel.monitorMix || channel.stageboxName || channel.splitTo || channel.talkback);
  const tabs = [['plot', 'Stage Plot'], ['inputs', 'Production List'], ...(advanced ? [['audio', 'Audio Details']] : []), ['backline', 'Backline'], ...(hasRiderNotes ? [['notes', 'Hospitality & Notes']] : [])];
  return (
    <PublicShell>
      <header className="mb-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><div className="text-xs font-bold uppercase tracking-widest text-indigo-600">Shared from GigWorks</div><h1 className="mt-1 text-2xl font-bold text-slate-900">{event.name || stagePlot.name}</h1><p className="mt-1 text-sm text-slate-500">{[event.eventType, event.eventDate, venue.name || venue.venueName].filter(Boolean).join(' · ')}</p></div>
          <div className="flex gap-2 print:hidden"><button type="button" onClick={() => window.print()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Print / Save PDF</button></div>
        </div>
        <p className="mt-3 text-xs text-slate-400">Revision {data.share.revision?.revisionNumber || '—'} · Published {data.share.revision?.publishedAt ? new Date(data.share.revision.publishedAt).toLocaleString() : new Date(stagePlot.updatedAt).toLocaleString()}{data.share.revision?.publishedByName ? ` by ${data.share.revision.publishedByName}` : ''}</p>
        {data.share.revision?.note && <p className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-800">Update note: {data.share.revision.note}</p>}
      </header>
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">{tabs.map(([key, label]) => <button key={key} type="button" onClick={() => setTab(key)} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${tab === key ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'}`}>{label}</button>)}</nav>
      <main className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-6 print:border-0 print:p-0 print:shadow-none">
        {tab === 'plot' && <div className="space-y-6">{stagePlot.pages.map((page) => <section key={page.id}><h2 className="mb-2 text-sm font-bold text-slate-700">{page.name}</h2>{page.imageUrl ? <img src={page.imageUrl} alt={page.name} className="h-auto w-full rounded-lg border border-slate-200" /> : <div className="rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-400">No saved preview is available for this page.</div>}</section>)}</div>}
        {tab === 'inputs' && <ResponsiveTable headings={['Ch', 'Musician', 'Instrument', '48V', 'Power', 'Notes']} rows={rowsWithGroupMarkers(stagePlot.channels, (channel) => [channel.channelNumber, channel.musicianName || '—', channel.source, channel.phantomPower ? 'Yes' : '—', channel.powerNeeded ? 'Yes' : '—', stagePlotNotesToPlainText(channel.monitorNotes) || '—'])} />}
        {tab === 'audio' && (
          <div className="space-y-6">
            <ResponsiveTable headings={['Ch', 'Input / Device', 'Stand / Connection', 'Patch', 'Monitor', 'Provider', 'Split / Talkback', 'Power / Cable']} rows={rowsWithGroupMarkers(stagePlot.channels, (channel) => [channel.channelNumber, [channel.inputType, channel.preferredDevice, channel.substituteDevice && `Alt: ${channel.substituteDevice}`].filter(Boolean).join(' · ') || '—', [channel.standType, channel.connectionType, channel.channelFormat].filter(Boolean).join(' · ') || '—', [channel.stageboxName, channel.stageboxInput].filter(Boolean).join(' / ') || '—', channel.monitorMix || '—', PROVIDED[channel.providedBy] || channel.providedBy || '—', [channel.splitTo && `Split: ${channel.splitTo}`, channel.talkback && `Talkback: ${channel.talkback}`].filter(Boolean).join(' · ') || '—', [channel.powerDetails, channel.cableDetails].filter(Boolean).join(' · ') || '—'])} />
            {monitorMixes.length > 0 && (
              <section aria-label="Monitor mixes" data-testid="public-monitor-mixes">
                <h2 className="mb-2 text-sm font-bold text-slate-700">Monitor mixes</h2>
                <ResponsiveTable headings={['Mix', 'Who hears it']} rows={monitorMixes.map((mix) => [mix.label, mix.sources.join(', ')])} />
              </section>
            )}
          </div>
        )}
        {tab === 'notes' && (
          <div className="space-y-6" data-testid="public-rider-notes">
            {riderNoteRows(riderNotes).map(([label, text]) => <section key={label}><h2 className="mb-2 text-sm font-bold text-slate-700">{label}</h2><p className="whitespace-pre-wrap text-sm text-slate-700">{text}</p></section>)}
          </div>
        )}
        {tab === 'backline' && (stagePlot.backlineItems.length ? <ResponsiveTable headings={['Item', 'Qty', 'Provided by', 'Notes']} rows={rowsWithGroupMarkers(stagePlot.backlineItems, (item) => [item.fragile ? `${item.item} — FRAGILE` : item.item, item.quantity, PROVIDED[item.providedBy] || item.providedBy || 'TBD', stagePlotNotesToPlainText(item.notesHtml) || '—'])} /> : <p className="py-10 text-center text-sm text-slate-400">No backline requirements were included.</p>)}
      </main>
    </PublicShell>
  );
}

function PublicShell({ children }) { return <div className="min-h-screen bg-slate-50 px-3 py-6 text-slate-800 sm:px-6"><div className="mx-auto max-w-6xl">{children}</div></div>; }

function ResponsiveTable({ headings, rows }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-slate-400">No items were included.</p>;
  return <><div className="space-y-3 sm:hidden">{rows.map((row, index) => row.heading !== undefined ? <h3 key={index} className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-600" data-testid="public-group-heading">{row.heading}</h3> : <article key={index} className="rounded-lg border border-slate-200 p-3">{row.map((cell, cellIndex) => <div key={headings[cellIndex]} className="grid grid-cols-[7rem_1fr] gap-2 border-b border-slate-100 py-1.5 last:border-0"><span className="text-[11px] font-bold uppercase text-slate-400">{headings[cellIndex]}</span><span className="text-sm text-slate-700">{cell}</span></div>)}</article>)}</div><div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[46rem] text-left text-sm"><thead><tr className="border-b bg-slate-50">{headings.map((heading) => <th key={heading} className="px-3 py-3 text-xs font-bold uppercase text-slate-500">{heading}</th>)}</tr></thead><tbody>{rows.map((row, index) => row.heading !== undefined ? <tr key={index} className="border-b border-slate-200 bg-slate-100" data-testid="public-group-heading"><td colSpan={headings.length} className="px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">{row.heading}</td></tr> : <tr key={index} className="border-b border-slate-100">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-3 align-top text-slate-700">{cell}</td>)}</tr>)}</tbody></table></div></>;
}
