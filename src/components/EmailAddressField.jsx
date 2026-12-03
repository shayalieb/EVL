import { useState } from 'react';

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const inputClass = 'flex-1 min-w-[10rem] bg-transparent text-sm outline-none py-1';

// Type or paste addresses (comma, space, semicolon or Enter adds them) as chips.
// `suggestions` are one-click people from the record.
export default function EmailAddressField({ label, value, onChange, suggestions = [], max = 10, testId }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  function commit(raw) {
    const parts = raw.split(/[,;\s]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    const next = [...value];
    for (const part of parts) {
      if (!EMAIL.test(part)) { setError(`“${part}” isn’t a valid email address.`); setText(part); onChange(next); return; }
      if (!next.includes(part)) next.push(part);
    }
    if (next.length > max) { setError(`You can add at most ${max}.`); return; }
    setError(''); setText(''); onChange(next);
  }

  const remaining = suggestions.filter((s) => !value.includes(s.email));
  return (
    <div>
      <div className="flex items-start gap-2">
        <span className="w-8 pt-1.5 text-xs font-semibold text-slate-500">{label}</span>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100">
            {value.map((email) => (
              <span key={email} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                {email}
                <button type="button" aria-label={`Remove ${email}`} onClick={() => onChange(value.filter((v) => v !== email))} className="text-slate-400 hover:text-rose-600">×</button>
              </span>
            ))}
            <input
              value={text} onChange={(e) => { setText(e.target.value); setError(''); }} data-testid={testId} aria-label={`${label} email addresses`}
              onKeyDown={(e) => { if (['Enter', ',', ';', ' '].includes(e.key) && text.trim()) { e.preventDefault(); commit(text); } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)); }}
              onBlur={() => text.trim() && commit(text)}
              onPaste={(e) => { const pasted = e.clipboardData.getData('text'); if (/[,;\s]/.test(pasted.trim())) { e.preventDefault(); commit(pasted); } }}
              placeholder={value.length ? '' : 'name@example.com'} className={inputClass}
            />
          </div>
          {error && <p role="alert" className="mt-1 text-xs text-rose-600">{error}</p>}
          {remaining.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {remaining.map((s) => (
                <button key={s.email} type="button" onClick={() => onChange([...value, s.email])} title={s.email} className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-500 hover:border-indigo-400 hover:text-indigo-600">+ {s.label || s.email} <span className="text-slate-400">({s.kind})</span></button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
