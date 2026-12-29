import { useEffect, useState } from 'react';
import Modal from './ui/Modal';
import { chatLinkFor } from '../lib/format';
import { logPhoneMessage } from '../lib/phoneMessages';
import { useToast } from './ui/Toast';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

// Record a text or WhatsApp message that happened on the person's own phone, against a client or contractor.
// `person` is { clientId } or { contractorId }.
export default function LogPhoneMessageModal({ open, onClose, personName, phone, person, bookingId, eventId, initialChannel = 'whatsapp', onLogged }) {
  const { showToast } = useToast();
  const [channel, setChannel] = useState(initialChannel);
  const [direction, setDirection] = useState('inbound');
  const [body, setBody] = useState('');
  const [when, setWhen] = useState(localNow());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChannel(initialChannel); setDirection('inbound'); setBody(''); setWhen(localNow());
  }, [open, initialChannel]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await logPhoneMessage({ channel, direction, body, occurredAt: new Date(when).toISOString(), bookingId, eventId, ...person });
      showToast('Message logged');
      onLogged?.();
      onClose();
    } catch (err) {
      showToast(err.message || 'Could not log that message.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const openChat = chatLinkFor(channel, phone);
  return (
    <Modal open={open} onClose={onClose} title={`Log a message with ${personName || 'this person'}`} guardUnsaved>
      <form onSubmit={save} className="space-y-3" data-testid="log-phone-message-form">
        <p className="text-xs text-slate-500">Keep a text or WhatsApp message from your own phone with this person's history. GigWorks cannot read your phone, so paste the message in.</p>
        <div className="flex gap-4 text-sm" role="radiogroup" aria-label="Which way">
          <label className="flex items-center gap-1.5"><input type="radio" name="direction" checked={direction === 'inbound'} onChange={() => setDirection('inbound')} data-testid="log-direction-inbound" /> They sent it</label>
          <label className="flex items-center gap-1.5"><input type="radio" name="direction" checked={direction === 'outbound'} onChange={() => setDirection('outbound')} data-testid="log-direction-outbound" /> I sent it</label>
        </div>
        <select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="App" data-testid="log-channel" className={inputClass}>
          <option value="whatsapp">WhatsApp</option>
          <option value="sms">Text message</option>
        </select>
        <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1600} placeholder="Paste the message…" aria-label="Message" data-testid="log-body" className={inputClass} />
        <label className="block text-xs text-slate-500">When<input type="datetime-local" value={when} max={localNow()} onChange={(e) => setWhen(e.target.value)} aria-label="When" data-testid="log-when" className={`${inputClass} mt-1`} /></label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {openChat ? <a href={openChat} target="_blank" rel="noreferrer" className="text-xs font-semibold text-emerald-700 hover:underline">Open this chat to copy a message</a> : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving || !body.trim()} data-testid="log-save" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? 'Saving…' : 'Log message'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
