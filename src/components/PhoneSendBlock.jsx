import { useState } from 'react';
import { chatLinkFor } from '../lib/format';
import { logPhoneMessage } from '../lib/phoneMessages';
import { useToast } from './ui/Toast';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const CHANNEL_WORD = { sms: 'Messages', whatsapp: 'WhatsApp' };

// Send from the person's own phone number instead of a GigWorks number: the button opens their own
// WhatsApp or Messages with the text ready, they press Send there, then confirm here so the message is
// kept with the client's history. GigWorks cannot see what happens in the other app, so "sent" is
// the person's word. Replies they received can be added by hand.
export default function PhoneSendBlock({ channel, phone, text, personKey, personName, onLogged, onTextCleared }) {
  const { showToast } = useToast();
  const [awaiting, setAwaiting] = useState(null); // the exact text that was opened
  const [saving, setSaving] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [reply, setReply] = useState('');
  const url = chatLinkFor(channel, phone, text);
  const app = CHANNEL_WORD[channel] || 'Messages';

  async function record(direction, body) {
    setSaving(true);
    try {
      await logPhoneMessage({ channel, direction, body, ...personKey });
      showToast(direction === 'outbound' ? 'Logged in this history' : 'Reply logged');
      onLogged?.();
      return true;
    } catch (err) {
      showToast(err.message || 'Could not log that message.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }

  if (!url) return <p className="text-xs text-slate-500" data-testid="phone-send-no-number">Add a phone number to {personName || 'this person'} to message them from your own phone.</p>;

  return (
    <div className="space-y-2 rounded-lg border border-emerald-100 bg-emerald-50/50 p-3" data-testid="phone-send-block">
      <p className="text-xs font-semibold text-slate-700">Or send from your own phone</p>
      <p className="text-xs text-slate-500">Opens {app} on your phone with your message ready, from your own number. Nothing is sent until you press Send there.</p>
      {awaiting === null ? (
        <div className="flex flex-wrap items-center gap-2">
          <a href={url} target="_blank" rel="noreferrer" onClick={() => { if (text.trim()) setAwaiting(text.trim()); }} data-testid="phone-send-open" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Open {app}</a>
          <button type="button" onClick={() => setReplyOpen((open) => !open)} data-testid="phone-log-reply-toggle" className="text-xs font-semibold text-indigo-600 hover:underline">Log a reply they sent</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2" data-testid="phone-send-confirm">
          <span className="text-sm text-slate-700">Did you send it?</span>
          <button type="button" disabled={saving} onClick={async () => { if (await record('outbound', awaiting)) { setAwaiting(null); onTextCleared?.(); } }} data-testid="phone-send-yes" className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Yes, log it</button>
          <button type="button" onClick={() => setAwaiting(null)} data-testid="phone-send-no" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-white">Not yet</button>
        </div>
      )}
      {replyOpen && (
        <div className="space-y-2" data-testid="phone-log-reply">
          <textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1600} placeholder="Paste what they wrote…" aria-label="Reply they sent" data-testid="phone-log-reply-input" className={inputClass} />
          <button type="button" disabled={saving || !reply.trim()} onClick={async () => { if (await record('inbound', reply)) { setReply(''); setReplyOpen(false); } }} data-testid="phone-log-reply-save" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50">Save reply</button>
        </div>
      )}
    </div>
  );
}
