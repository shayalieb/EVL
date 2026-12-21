import { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from './ui/ConfirmDialog';
import { hasTypedContent } from '../lib/typedContent';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchRecordEmailCount } from '../lib/clientMessages';
import RecordEmailPanel from './RecordEmailPanel';

// "Email" button for a booking or event header. Opens a drawer with that
// record's email conversations and a composer, reachable from any tab.
export default function EmailButton({ type, id, name, className = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const drawerRef = useRef(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // A click on the dimmed area is easy to do by accident, so it asks first when something typed would be lost.
  const requestClose = () => { if (hasTypedContent(drawerRef.current)) setConfirmingDiscard(true); else setOpen(false); };
  // A notification link (?panel=email) lands here with the drawer already open.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('panel') !== 'email') return;
    setOpen(true);
    params.delete('panel');
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : '' }, { replace: true });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);
  const [count, setCount] = useState(null);
  const refresh = useCallback(async () => {
    if (!id) return;
    try { setCount(await fetchRecordEmailCount(type, id)); } catch { setCount(null); }
  }, [type, id]);

  useEffect(() => { refresh(); const timer = setInterval(refresh, 60000); return () => clearInterval(timer); }, [refresh]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => { if (!open) refresh(); }, [open, refresh]);

  if (!id) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid={`${type}-email-button`} className={`inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${className}`}>
        ✉️ Email
        {count?.unread > 0 ? <span data-testid={`${type}-email-unread`} className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{count.unread} new</span>
          : count?.total > 0 && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{count.total}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Email for ${name || type}`} data-testid={`${type}-email-drawer`}>
          <button type="button" aria-label="Close email" className="absolute inset-0 bg-slate-900/30" onClick={requestClose} />
          <div ref={drawerRef} className="relative flex h-full w-full max-w-2xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h3 className="truncate text-lg font-bold text-slate-800">Email{name ? ` · ${name}` : ''}</h3>
              <button type="button" onClick={() => setOpen(false)} data-testid={`${type}-email-close`} className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-6"><RecordEmailPanel type={type} id={id} onChanged={refresh} /></div>
          </div>
        </div>
      )}
      <ConfirmDialog
        zClass="z-[60]"
        open={confirmingDiscard}
        onClose={() => setConfirmingDiscard(false)}
        onConfirm={() => { setConfirmingDiscard(false); setOpen(false); }}
        title="Discard what you've typed?"
        description="It hasn't been sent or saved yet."
        confirmLabel="Discard"
      />
    </>
  );
}
