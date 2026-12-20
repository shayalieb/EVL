import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { documentPreviewUrl } from '../lib/documents';
import { API_BASE } from '../context/AuthContext';

const TEXT_SIZES = ['text-xl', 'text-2xl', 'text-3xl', 'text-4xl'];
const SIZE_KEY = 'evl:stage-view-text-size';

function savedSize() {
  try {
    const stored = window.localStorage.getItem(SIZE_KEY);
    const value = stored === null ? 1 : Number(stored);
    return Number.isInteger(value) && value >= 0 && value < TEXT_SIZES.length ? value : 1;
  } catch {
    return 1;
  }
}

// Keeps the phone from dimming mid-song, where the browser supports it. The lock drops when the tab is hidden, so it
// is taken again on return.
function useScreenAwake() {
  useEffect(() => {
    let lock = null;
    let closed = false;
    const acquire = async () => {
      if (closed || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (closed) lock.release().catch(() => {});
      } catch { /* low battery or not allowed: the view still works */ }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => { closed = true; document.removeEventListener('visibilitychange', acquire); lock?.release().catch(() => {}); };
  }, []);
}

// Downloads every chart when the view opens, so a chart still opens if the venue's signal drops during the show.
function useCharts(setLists) {
  const [charts, setCharts] = useState({});
  const wanted = useRef(setLists.flatMap((list) => list.items).filter((item) => item.documentId).map((item) => item.documentId));

  useEffect(() => {
    let closed = false;
    const urls = [];
    for (const id of new Set(wanted.current)) {
      // The API redirects to file storage. Same-origin credentials sign us in to the API without sending cookies on.
      fetch(documentPreviewUrl(id), { credentials: API_BASE.startsWith('/') ? 'same-origin' : 'include' })
        .then((response) => { if (!response.ok) throw new Error('unavailable'); return response.blob(); })
        .then((blob) => {
          if (closed) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setCharts((prev) => ({ ...prev, [id]: { url } }));
        })
        .catch(() => { if (!closed) setCharts((prev) => ({ ...prev, [id]: { failed: true } })); });
    }
    return () => { closed = true; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, []);

  const total = new Set(wanted.current).size;
  const ready = Object.values(charts).filter((chart) => chart.url).length;
  return { charts, total, ready, failed: Object.values(charts).filter((chart) => chart.failed).length };
}

// The set list as a musician reads it on stage: large text on a dark screen, one tap to a chart.
export default function SetListStageView({ setLists, initialSetListId, eventName, onClose }) {
  const [setListId, setSetListId] = useState(initialSetListId || setLists[0]?.id);
  const [current, setCurrent] = useState(0);
  const [chartSong, setChartSong] = useState(null);
  const [size, setSize] = useState(savedSize);
  const { charts, total, ready, failed } = useCharts(setLists);
  const rows = useRef([]);
  const list = setLists.find((item) => item.id === setListId) || setLists[0];
  const songs = (list?.items || []).filter((item) => item.songTitle?.trim() || item.documentId);
  useScreenAwake();

  useEffect(() => { try { window.localStorage.setItem(SIZE_KEY, String(size)); } catch { /* private mode */ } }, [size]);
  useEffect(() => { rows.current[current]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [current]);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  const step = (delta) => setCurrent((index) => Math.min(Math.max(index + delta, 0), Math.max(songs.length - 1, 0)));

  // Capture first, so Escape closes this view and not the panel underneath it. Page keys cover Bluetooth pedals.
  useEffect(() => {
    const onKey = (event) => {
      const forward = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(event.key);
      const back = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key);
      if (event.key !== 'Escape' && !forward && !back) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') { if (chartSong) setChartSong(null); else onClose(); } else if (!chartSong) step(forward ? 1 : -1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const chart = chartSong ? charts[chartSong.documentId] : null;
  const button = 'rounded-xl bg-slate-800 px-4 py-3 text-base font-semibold text-slate-100 active:bg-slate-700 disabled:opacity-30';

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Stage view" data-testid="setlist-stage-view" className="fixed inset-0 z-[200] flex flex-col bg-black text-slate-100" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <button type="button" onClick={chartSong ? () => setChartSong(null) : onClose} data-testid="setlist-stage-close" className={button}>{chartSong ? '‹ Songs' : '✕ Close'}</button>
        <div className="min-w-0 text-center">
          <div className="truncate text-sm font-semibold">{chartSong ? chartSong.songTitle || chartSong.documentName : list?.name}</div>
          <div className="truncate text-xs text-slate-400">{eventName}</div>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => setSize((value) => Math.max(value - 1, 0))} disabled={size === 0} aria-label="Smaller text" className={button}>A−</button>
          <button type="button" onClick={() => setSize((value) => Math.min(value + 1, TEXT_SIZES.length - 1))} disabled={size === TEXT_SIZES.length - 1} aria-label="Larger text" data-testid="setlist-stage-larger" className={button}>A+</button>
        </div>
      </div>

      {chartSong ? (
        <div className="flex min-h-0 flex-1 flex-col" data-testid="setlist-stage-chart">
          {!chart && <p className="p-6 text-center text-slate-400">Loading chart…</p>}
          {chart?.failed && <p className="p-6 text-center text-amber-300">This chart could not be downloaded. Check the connection, then reopen Stage view.</p>}
          {chart?.url && (chartSong.documentContentType?.startsWith('image/')
            ? <div className="min-h-0 flex-1 overflow-auto"><img src={chart.url} alt={chartSong.documentName || 'Chart'} className="mx-auto max-w-full" /></div>
            : <>
              <iframe title={chartSong.documentName || 'Chart'} src={chart.url} className="min-h-0 w-full flex-1 border-0 bg-white" />
              <a href={chart.url} target="_blank" rel="noreferrer" className={`m-3 text-center ${button}`}>Open full chart (all pages)</a>
            </>)}
        </div>
      ) : (
        <>
          {setLists.length > 1 && (
            <div className="flex gap-2 overflow-x-auto px-3 py-2">
              {setLists.map((item) => (
                <button key={item.id} type="button" onClick={() => { setSetListId(item.id); setCurrent(0); }} data-testid="setlist-stage-tab" aria-pressed={item.id === list?.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${item.id === list?.id ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-300'}`}>{item.name}</button>
              ))}
            </div>
          )}
          <ol className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {!songs.length && <li className="p-6 text-center text-slate-400">No songs in this set list yet.</li>}
            {songs.map((song, index) => (
              <li key={song.id} ref={(node) => { rows.current[index] = node; }} data-testid="setlist-stage-song" aria-current={index === current ? 'true' : undefined} className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-3 ${index === current ? 'bg-indigo-600' : index < current ? 'opacity-50' : ''}`}>
                <button type="button" onClick={() => setCurrent(index)} className="flex min-w-0 flex-1 items-baseline gap-3 text-left">
                  <span className="w-8 shrink-0 text-right text-base text-slate-400">{index + 1}</span>
                  <span className="min-w-0">
                    <span className={`block break-words font-bold ${TEXT_SIZES[size]}`}>{song.songTitle || song.documentName}</span>
                    {song.description && <span className="block break-words text-base text-slate-300">{song.description}</span>}
                  </span>
                </button>
                {song.documentId && <button type="button" onClick={() => { setCurrent(index); setChartSong(song); }} data-testid="setlist-stage-chart-button" className={`shrink-0 ${button}`}>Chart</button>}
                {song.link && <a href={song.link} target="_blank" rel="noreferrer" className={`shrink-0 ${button}`}>Link</a>}
                {song.sheetLink && <a href={song.sheetLink} target="_blank" rel="noreferrer" className={`shrink-0 ${button}`}>Sheet</a>}
              </li>
            ))}
          </ol>
          {total > 0 && (
            <div data-testid="setlist-stage-chart-status" role="status" className={`px-3 py-1 text-center text-xs ${failed ? 'text-amber-300' : 'text-slate-500'}`}>
              {ready === total ? `${total === 1 ? 'Chart' : `All ${total} charts`} downloaded. Keep this screen open to use ${total === 1 ? 'it' : 'them'} without signal.` : failed ? `${failed} of ${total} charts could not be downloaded.` : `Downloading charts: ${ready} of ${total}…`}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 border-t border-slate-800 p-3">
            <button type="button" onClick={() => step(-1)} disabled={current === 0} className={button}>Previous</button>
            <button type="button" onClick={() => step(1)} disabled={current >= songs.length - 1} data-testid="setlist-stage-next" className={button}>Next song</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
