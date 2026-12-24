import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const dismissKey = (userId) => `gigworksChecklistDismissed:${userId || 'me'}`;

// The first jobs in order, each with one button and a tick once done. It goes away by itself when everything is done, or when
// the owner dismisses it; it never blocks anything.
export default function GettingStartedChecklist({ steps, userId }) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(dismissKey(userId)) === '1'; } catch { return false; } });
  const done = steps.filter((step) => step.done).length;
  if (dismissed || done === steps.length) return null;
  const next = steps.find((step) => !step.done);
  const dismiss = () => { setDismissed(true); try { localStorage.setItem(dismissKey(userId), '1'); } catch { /* optional */ } };
  return (
    <section data-testid="getting-started-checklist" aria-label="Getting started" className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-800">Getting started <span className="ml-1 text-sm font-semibold text-indigo-600">{done} of {steps.length} done</span></h3>
          <p className="text-sm text-slate-500">Do these in order and you're ready to run your first gig. Everything else can wait.</p>
        </div>
        <button type="button" onClick={dismiss} data-testid="getting-started-dismiss" className="shrink-0 text-xs font-semibold text-slate-500 hover:text-slate-700">Hide</button>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-indigo-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ol className="space-y-1.5">
        {steps.map((step) => (
          <li key={step.id} data-testid={`getting-started-step-${step.id}`} data-done={step.done ? 'true' : 'false'} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm">
            <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.done ? 'bg-emerald-500 text-white' : 'border border-slate-300 text-transparent'}`}>✓</span>
            <span className={`min-w-0 flex-1 ${step.done ? 'text-slate-400 line-through' : 'font-semibold text-slate-700'}`}>{step.title}</span>
            {!step.done && (
              <button type="button" onClick={() => navigate(step.to)} className={`shrink-0 rounded-lg px-3 py-1 text-xs font-semibold ${step === next ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'border border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{step.action}</button>
            )}
            {step.done && <span className="sr-only">Done</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
