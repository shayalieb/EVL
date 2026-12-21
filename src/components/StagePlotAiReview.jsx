import { useState } from 'react';
import { SparkleIcon } from './ui/icons';

const FIELD_LABELS = { inputType: 'Input', preferredDevice: 'Device', standType: 'Stand', connectionType: 'Connection', monitorMix: 'Monitor', powerDetails: 'Power' };

function detailsOf(s) {
  const parts = Object.keys(FIELD_LABELS).filter((key) => s[key]).map((key) => `${FIELD_LABELS[key]}: ${s[key]}`);
  if (s.phantomPower) parts.push('48V on');
  if (s.powerNeeded) parts.push('AC power');
  return parts.join(' · ');
}

// Reads the production list, proposes rows to add and details to fill in, and asks the questions it cannot answer
// itself. Nothing changes until the person ticks suggestions and applies them.
export default function StagePlotAiReview({ onReview, onApply }) {
  const [state, setState] = useState(null); // { summary, suggestions, questions }
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [answers, setAnswers] = useState({}); // question text -> answer
  const [ticked, setTicked] = useState(new Set());

  async function run(nextAnswers) {
    setLoading(true);
    const result = await onReview(Object.entries(nextAnswers).filter(([, a]) => a).map(([question, answer]) => ({ question, answer })));
    setLoading(false);
    if (!result) return;
    setState(result);
    setTicked(new Set(result.suggestions.map((s) => s.id)));
  }

  async function apply() {
    setApplying(true);
    const done = await onApply(state.suggestions.filter((s) => ticked.has(s.id)));
    setApplying(false);
    if (done) { setState(null); setAnswers({}); }
  }

  if (!state) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
        <div className="text-xs text-slate-600"><span className="font-semibold text-slate-800">Let the assistant check this list.</span> It adds the mics and details a sound engineer would expect and asks about anything it can't tell.</div>
        <button type="button" onClick={() => run({})} disabled={loading} data-testid="stage-plot-ai-review-button" className="flex shrink-0 items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          {loading ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <SparkleIcon className="h-4 w-4" />}
          {loading ? 'Reading your list…' : 'Review with AI'}
        </button>
      </div>
    );
  }

  const adds = state.suggestions.filter((s) => s.action === 'add');
  const fills = state.suggestions.filter((s) => s.action === 'fill');
  const toggle = (id) => setTicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const row = (s) => (
    <li key={s.id} className="flex items-start gap-2 py-1.5">
      <input type="checkbox" checked={ticked.has(s.id)} onChange={() => toggle(s.id)} className="mt-1" aria-label={`${s.action === 'add' ? 'Add' : 'Fill in'} ${s.source}`} />
      <div className="min-w-0 text-sm">
        <div className="font-semibold text-slate-800">{s.action === 'fill' ? `Ch ${s.channelNumber} · ` : ''}{s.source}</div>
        {detailsOf(s) && <div className="text-xs text-slate-600">{detailsOf(s)}</div>}
        {s.reason && <div className="text-xs text-slate-400">{s.reason}</div>}
      </div>
    </li>
  );

  return (
    <section className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4" data-testid="stage-plot-ai-review">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800"><SparkleIcon className="h-4 w-4 text-indigo-500" />AI review of your production list</div>
        <button type="button" onClick={() => setState(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-700">Close</button>
      </div>
      {state.summary && <p className="text-sm text-slate-600">{state.summary}</p>}

      {state.questions.length > 0 && (
        <div className="space-y-3 rounded-lg bg-slate-50 p-3" data-testid="stage-plot-ai-questions">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">A few questions to get this right</div>
          {state.questions.map((q) => (
            <div key={q.id}>
              <div className="text-sm font-semibold text-slate-800">{q.question}</div>
              {q.why && <div className="text-xs text-slate-400">{q.why}</div>}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {q.options.map((option) => (
                  <button key={option} type="button" aria-pressed={answers[q.question] === option} onClick={() => setAnswers((a) => ({ ...a, [q.question]: a[q.question] === option ? '' : option }))}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${answers[q.question] === option ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'}`}>{option}</button>
                ))}
                <input type="text" placeholder="Something else…" value={q.options.includes(answers[q.question]) ? '' : answers[q.question] || ''} maxLength={200}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.question]: e.target.value }))} className="min-w-[8rem] flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
              </div>
            </div>
          ))}
          <button type="button" onClick={() => run(answers)} disabled={loading || !Object.values(answers).some(Boolean)} data-testid="stage-plot-ai-update-button"
            className="rounded-lg border border-indigo-600 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{loading ? 'Updating…' : 'Update suggestions with my answers'}</button>
        </div>
      )}

      {adds.length > 0 && (<div><div className="text-xs font-bold uppercase tracking-wide text-slate-500">New rows to add</div><ul className="divide-y divide-slate-100">{adds.map(row)}</ul></div>)}
      {fills.length > 0 && (<div><div className="text-xs font-bold uppercase tracking-wide text-slate-500">Details to fill in on existing rows</div><ul className="divide-y divide-slate-100">{fills.map(row)}</ul></div>)}
      {!state.suggestions.length && !state.questions.length && <p className="text-sm text-slate-500">Nothing to add. This list looks complete.</p>}

      {state.suggestions.length > 0 && (
        <div className="flex justify-end">
          <button type="button" onClick={apply} disabled={applying || !ticked.size} data-testid="stage-plot-ai-apply-button" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
            {applying ? 'Applying…' : `Apply ${ticked.size} selected`}
          </button>
        </div>
      )}
    </section>
  );
}
