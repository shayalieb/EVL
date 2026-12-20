import { useState } from 'react';
import { readInquiry } from '../../lib/ai';
import { SparkleIcon } from '../ui/icons';

// Paste a client's email or text and fill a new booking from it. The booking is not saved until the person
// saves it, though a client we don't have yet is added to the client list (with a message saying so).
export default function InquiryPasteCard({ onFill }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit() {
    setBusy(true); setError(''); setDone(false);
    try {
      await onFill(await readInquiry(text.trim()));
      setDone(true); setOpen(false);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <section data-testid="booking-inquiry-paste" className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-slate-700"><SparkleIcon className="h-4 w-4 text-indigo-500" />{done ? 'Filled from the inquiry. Check each field before saving.' : 'Have an email or text from the client?'}</p>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} data-testid="booking-inquiry-toggle" className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700">{open ? 'Close' : 'Paste it here'}</button>
      </div>
      {open && (
        <div className="mt-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={12000} aria-label="Client inquiry" data-testid="booking-inquiry-text" placeholder="Paste the whole message…" className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" />
          {error && <p role="alert" className="mt-1 text-sm text-red-600">{error}</p>}
          <button type="button" onClick={submit} disabled={busy || !text.trim()} data-testid="booking-inquiry-read" className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Reading…' : 'Fill the booking'}</button>
        </div>
      )}
    </section>
  );
}
