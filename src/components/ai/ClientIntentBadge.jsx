const LABELS = {
  approval: ['Approves', 'bg-emerald-50 text-emerald-700'],
  change_request: ['Wants a change', 'bg-amber-50 text-amber-800'],
  question: ['Has a question', 'bg-indigo-50 text-indigo-700'],
  cancellation: ['May be cancelling', 'bg-red-50 text-red-700'],
};

// What AI read in an incoming client email. A hint for triage: the email itself is the record.
export default function ClientIntentBadge({ intent, summary }) {
  if (!LABELS[intent]) return null;
  const [label, colors] = LABELS[intent];
  return (
    <p data-testid="client-intent" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span className={`rounded-full px-2 py-0.5 font-semibold ${colors}`}>{label}</span>
      {summary && <span>{summary} <span className="text-slate-400">(AI reading)</span></span>}
    </p>
  );
}
