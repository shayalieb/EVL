import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { API_BASE } from '../../context/AuthContext';
import { getNetworkState, reportNetworkSuccess, subscribeToNetwork } from '../../lib/network';

// One notice for the whole app when the connection drops, and a brief one when it returns. Nothing the person
// typed is discarded, so the notice says so. While the server cannot be reached it checks again every few seconds.
export default function NetworkBanner() {
  const state = useSyncExternalStore(subscribeToNetwork, getNetworkState, () => 'online');
  const [justReturned, setJustReturned] = useState(false);
  const wasDown = useRef(false);

  useEffect(() => {
    if (state !== 'online') { wasDown.current = true; setJustReturned(false); return undefined; }
    if (!wasDown.current) return undefined;
    wasDown.current = false;
    setJustReturned(true);
    const timer = setTimeout(() => setJustReturned(false), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (state !== 'unreachable') return undefined;
    const timer = setInterval(() => {
      fetch(`${API_BASE}/ready`, { cache: 'no-store' }).then((res) => { if (res.ok) reportNetworkSuccess(); }).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [state]);

  if (state === 'online' && !justReturned) return null;
  const back = state === 'online';
  return (
    <div
      role={back ? 'status' : 'alert'}
      aria-live={back ? 'polite' : 'assertive'}
      data-testid={back ? 'network-back-online' : 'network-banner'}
      className={`fixed left-1/2 top-3 z-[60] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-lg ${back ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-900'}`}
    >
      {back
        ? 'Back online.'
        : state === 'offline'
          ? "You're offline. Changes can't be saved until your connection returns. What you've typed stays on this page, so don't close it."
          : "Can't reach GigWorks right now. Changes can't be saved yet. What you've typed stays on this page, so don't close it. Trying again…"}
    </div>
  );
}
