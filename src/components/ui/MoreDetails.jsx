import { useEffect, useState } from 'react';

// Optional fields folded away so a form leads with what is needed. It opens by itself when any of its fields already has
// something in it (including when a saved record finishes loading), so nothing entered is ever hidden.
export default function MoreDetails({ title, hint, hasContent = false, testId, children }) {
  const [open, setOpen] = useState(!!hasContent);
  useEffect(() => { if (hasContent) setOpen(true); }, [hasContent]);
  return (
    <div className="rounded-xl border border-slate-200">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        data-testid={testId}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left hover:bg-slate-50"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-700">{title}</span>
          {hint && !open && <span className="block truncate text-xs text-slate-400">{hint}</span>}
        </span>
        <span aria-hidden="true" className={`shrink-0 text-xs text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
      </button>
      {open && <div className="space-y-5 border-t border-slate-100 p-3.5">{children}</div>}
    </div>
  );
}
