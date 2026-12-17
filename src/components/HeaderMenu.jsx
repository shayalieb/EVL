import { createContext, useContext, useEffect, useRef, useState } from 'react';

const CloseContext = createContext(() => {});

// A small button that opens a list of related actions, so a toolbar stays short. Closes on outside click, Escape
// and after an item is chosen.
export function HeaderMenu({ label, testId, disabled = false, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} disabled={disabled} aria-haspopup="menu" aria-expanded={open} data-testid={testId} className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold disabled:opacity-50">
        {label} <span aria-hidden="true" className="text-slate-400">▾</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 min-w-[13rem] rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <CloseContext.Provider value={() => setOpen(false)}>{children}</CloseContext.Provider>
        </div>
      )}
    </div>
  );
}

export function HeaderMenuItem({ onClick, testId, children }) {
  const close = useContext(CloseContext);
  return (
    <button type="button" role="menuitem" data-testid={testId} onClick={() => { close(); onClick(); }} className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
      {children}
    </button>
  );
}
