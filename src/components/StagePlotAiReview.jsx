import { useEffect, useRef, useState } from 'react';
import { SparkleIcon } from './ui/icons';

const FIELD_LABELS = { groupName: 'Group', inputType: 'Input', preferredDevice: 'Device', standType: 'Stand', connectionType: 'Connection', monitorMix: 'Monitor', powerDetails: 'Power' };
const keyOf = (s) => `${s.action}|${s.action === 'fill' ? s.channelNumber : s.action === 'add_backline' ? s.item : s.source}`;
const nameOf = (s) => (s.action === 'add_backline' ? `${s.quantity > 1 ? `${s.quantity} × ` : ''}${s.item}` : s.source);

function detailsOf(s) {
  const parts = Object.keys(FIELD_LABELS).filter((key) => s[key]).map((key) => `${FIELD_LABELS[key]}: ${s[key]}`);
  if (s.phantomPower) parts.push('48V on');
  if (s.powerNeeded) parts.push('AC power');
  return parts.join(' · ');
}

// A short conversation about the production list. The assistant opens with what it noticed and asks a question or two
// at a time; the person taps a suggested answer or types their own. The suggested rows update beside the chat after
// every turn, and nothing changes on the list until the person ticks what they want and applies it.
export default function StagePlotAiReview({ onReview, onApply }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // { role: 'assistant' | 'user', text }
  const [suggestions, setSuggestions] = useState([]);
  const [quickReplies, setQuickReplies] = useState([]);
  const [done, setDone] = useState(false);
  const [unticked, setUnticked] = useState(new Set());
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const bottom = useRef(null);

  useEffect(() => { bottom.current?.scrollIntoView?.({ block: 'nearest' }); }, [messages, loading]);

  async function turn(history) {
    setLoading(true);
    setQuickReplies([]);
    setMessages(history); // the person's own message shows straight away
    const result = await onReview(history);
    setLoading(false);
    if (!result) return false;
    setMessages([...history, ...(result.reply ? [{ role: 'assistant', text: result.reply }] : [])]);
    // Each reply carries only what is new or changed; a later suggestion for the same row replaces the earlier one.
    setSuggestions((previous) => { const merged = new Map(previous.map((s) => [keyOf(s), s])); for (const s of result.suggestions) merged.set(keyOf(s), s); return [...merged.values()]; });
    setQuickReplies(result.quickReplies || []);
    setDone(!!result.done);
    return true;
  }

  // Starts the conversation, optionally with the person's own first message. If it fails, the typed text stays put.
  async function start(first = '') {
    const text = first.trim();
    setOpen(true);
    setUnticked(new Set());
    setSuggestions([]);
    const ok = await turn(text ? [{ role: 'user', text }] : []);
    if (!ok) { setOpen(false); setMessages([]); return false; }
    setDraft('');
    return true;
  }

  async function send(text) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setDraft('');
    if (!await turn([...messages, { role: 'user', text: trimmed }])) { setMessages(messages); setDraft(trimmed); }
  }

  const chosen = suggestions.filter((s) => !unticked.has(keyOf(s)));
  async function apply() {
    setApplying(true);
    const ok = await onApply(chosen);
    setApplying(false);
    if (ok) { setOpen(false); setMessages([]); setSuggestions([]); }
  }

  if (!open) {
    return (
      <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3" data-testid="stage-plot-ai-start">
        <form onSubmit={async (e) => { e.preventDefault(); if (draft.trim() && !loading) await start(draft); }} className="flex items-center gap-2">
          <SparkleIcon className="h-4 w-4 shrink-0 text-indigo-500" />
          <input type="text" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} disabled={loading} placeholder={'Ask the assistant: "What does this list need?" or "Add 8pc drum mics"'} data-testid="stage-plot-ai-prompt-input"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          <button type="submit" disabled={loading || !draft.trim()} data-testid="stage-plot-ai-prompt-submit-button" className="flex shrink-0 items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
            {loading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />}Ask AI
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>It adds the mics and details a sound engineer would expect, and asks about anything it can't tell.</span>
          <button type="button" onClick={() => start('')} disabled={loading} data-testid="stage-plot-ai-review-button" className="font-semibold text-indigo-700 hover:underline disabled:opacity-60">{loading ? 'Reading your list…' : 'Review my whole list'}</button>
        </div>
      </div>
    );
  }

  const toggle = (s) => setUnticked((current) => { const next = new Set(current); const key = keyOf(s); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const row = (s) => (
    <li key={keyOf(s)} className="flex items-start gap-2 py-1.5">
      <input type="checkbox" checked={!unticked.has(keyOf(s))} onChange={() => toggle(s)} className="mt-1" aria-label={`${s.action === 'fill' ? 'Fill in' : 'Add'} ${nameOf(s)}`} />
      <div className="min-w-0 text-sm">
        <div className="font-semibold text-slate-800">{s.action === 'fill' ? `Ch ${s.channelNumber} · ` : ''}{nameOf(s)}</div>
        {detailsOf(s) && <div className="text-xs text-slate-600">{detailsOf(s)}</div>}
        {s.reason && <div className="text-xs text-slate-400">{s.reason}</div>}
      </div>
    </li>
  );
  const adds = suggestions.filter((s) => s.action === 'add');
  const gear = suggestions.filter((s) => s.action === 'add_backline');
  const fills = suggestions.filter((s) => s.action === 'fill');

  return (
    <section className="rounded-xl border border-indigo-200 bg-white p-4" data-testid="stage-plot-ai-review">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800"><SparkleIcon className="h-4 w-4 text-indigo-500" />Production list assistant</div>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-700">Close</button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex min-h-[16rem] flex-col">
          <div className="flex-1 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3 md:max-h-[26rem]" data-testid="stage-plot-ai-chat" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${m.role === 'user' ? 'ml-auto bg-indigo-600 text-white' : 'bg-white text-slate-700 shadow-sm'}`}>{m.text}</div>
            ))}
            {loading && <div className="text-xs text-slate-400">Thinking…</div>}
            <div ref={bottom} />
          </div>
          {quickReplies.length > 0 && !loading && (
            <div className="mt-2 flex flex-wrap gap-1.5" data-testid="stage-plot-ai-quick-replies">
              {quickReplies.map((option) => (
                <button key={option} type="button" onClick={() => send(option)} className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400">{option}</button>
              ))}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(draft); }} className="mt-2 flex gap-2">
            <input type="text" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} disabled={loading} placeholder={done ? 'Ask for a change, or apply on the right' : 'Type your answer or a question…'} data-testid="stage-plot-ai-chat-input" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button type="submit" disabled={loading || !draft.trim()} data-testid="stage-plot-ai-chat-send" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">Send</button>
          </form>
        </div>

        <div className="flex flex-col" data-testid="stage-plot-ai-suggestions">
          <div className="flex-1 space-y-3 md:max-h-[26rem] md:overflow-y-auto">
            {adds.length > 0 && (<div><div className="text-xs font-bold uppercase tracking-wide text-slate-500">New rows to add</div><ul className="divide-y divide-slate-100">{adds.map(row)}</ul></div>)}
            {gear.length > 0 && (<div><div className="text-xs font-bold uppercase tracking-wide text-slate-500">Equipment and systems to add to the backline</div><ul className="divide-y divide-slate-100">{gear.map(row)}</ul></div>)}
            {fills.length > 0 && (<div><div className="text-xs font-bold uppercase tracking-wide text-slate-500">Details to fill in on existing rows</div><ul className="divide-y divide-slate-100">{fills.map(row)}</ul></div>)}
            {!suggestions.length && <p className="text-sm text-slate-400">{loading ? 'Looking at your list…' : 'Suggestions appear here as we talk.'}</p>}
          </div>
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={apply} disabled={applying || loading || !chosen.length} data-testid="stage-plot-ai-apply-button" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
              {applying ? 'Applying…' : `Apply ${chosen.length} selected`}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
