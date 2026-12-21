import { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from './ui/ConfirmDialog';
import { hasTypedContent } from '../lib/typedContent';
import { fetchNoteCount } from '../lib/notes';
import NotesPanel from './NotesPanel';

// A "Notes" button for a record's page header. Opens a side drawer with the
// record's notes and the notes of everything connected to it, so they are one
// click away from any tab of the page.
export default function NotesButton({ type, id, name, canEdit, className = '' }) {
  const [open, setOpen] = useState(false);
  const drawerRef = useRef(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // A click on the dimmed area is easy to do by accident, so it asks first when something typed would be lost.
  const requestClose = () => { if (hasTypedContent(drawerRef.current)) setConfirmingDiscard(true); else setOpen(false); };
  const [count, setCount] = useState(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    try { setCount(await fetchNoteCount(type, id)); } catch { setCount(null); }
  }, [type, id]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!id) return null;
  const total = count ? count.own + count.related : 0;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid={`${type}-notes-button`} className={`inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${className}`}>
        📝 Notes
        {total > 0 && <span data-testid={`${type}-notes-count`} className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{total}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Notes for ${name || type}`} data-testid={`${type}-notes-drawer`}>
          <button type="button" aria-label="Close notes" className="absolute inset-0 bg-slate-900/30" onClick={requestClose} />
          <div ref={drawerRef} className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h3 className="text-lg font-bold text-slate-800 truncate">Notes{name ? ` · ${name}` : ''}</h3>
              <button type="button" onClick={() => setOpen(false)} data-testid={`${type}-notes-close`} className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-6">
              <NotesPanel type={type} id={id} name={name} canEdit={canEdit} onChanged={refresh} compact prefix={`drawer-${type}`} />
            </div>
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
