import PhoneSendBlock from './PhoneSendBlock';
import { chatLinkFor } from '../lib/format';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import RichNoteEditor, { richNoteClass } from './RichNoteEditor';
import EmailAddressField from './EmailAddressField';
import { useToast } from './ui/Toast';
import {
  CHANNELS, channelMeta, UNAVAILABLE_TEXT, fetchClientMessages, setClientConsent, sendClientEmail, sendClientText, markThreadRead, downloadAttachment,
} from '../lib/clientMessages';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const TEXT_LIMIT = 1600;
const notifyInbox = () => window.dispatchEvent(new Event('inbox-changed'));
const when = (v) => new Date(v).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const STATUS_LABEL = { queued: 'Sending…', sent: 'Sent', delivered: 'Delivered', failed: 'Failed', received: '' };

function ConsentRow({ channel, info, canSend, onChange }) {
  const meta = channelMeta(channel);
  const label = channel === 'sms' ? 'texts' : 'WhatsApp messages';
  if (!info.phone) return <span className="text-xs text-slate-400">{meta.icon} {meta.label}: add a phone number</span>;
  return (
    <span data-testid={`client-msg-consent-${channel}`} className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-600">
      <span>{meta.icon} {meta.label} <span className="text-slate-400">{info.phoneDisplay}</span></span>
      {info.consent === 'opted_in' && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">Agreed</span>}
      {info.consent === 'opted_out' && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">Opted out</span>}
      {info.consent === 'unknown' && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-500">No permission yet</span>}
      {canSend && info.consent !== 'opted_in' && (
        <button type="button" data-testid={`client-msg-consent-${channel}-grant`} onClick={() => { if (window.confirm(`Confirm the client has agreed to receive ${label} from you.`)) onChange(channel, 'opted_in'); }} className="font-semibold text-indigo-600 hover:text-indigo-700">Client agreed to {label}</button>
      )}
      {canSend && info.consent === 'opted_in' && <button type="button" onClick={() => onChange(channel, 'opted_out')} className="font-semibold text-slate-500 hover:text-rose-600">Withdraw</button>}
    </span>
  );
}

// One place to talk to a client: email (rich text, attachments), text and
// WhatsApp. Everything also shows in the Inbox, and replies land back here.
export default function ClientMessagesPanel({ client, initialChannel, onChanged }) {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [channel, setChannel] = useState(['email', 'sms', 'whatsapp'].includes(initialChannel) ? initialChannel : 'email');
  const [subject, setSubject] = useState('');
  const [cc, setCc] = useState([]);
  const [showCc, setShowCc] = useState(false);
  const [html, setHtml] = useState('');
  const [text, setText] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [files, setFiles] = useState([]);
  const [replyThread, setReplyThread] = useState(null);
  const [sending, setSending] = useState(false);
  const fileInput = useRef(null);
  const endRef = useRef(null);
  const clientId = client.id;

  async function copyMessage(m) {
    const plain = String(m.body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    try { await navigator.clipboard.writeText(plain); showToast('Message copied'); } catch { showToast('Could not copy. Select the text instead.', 'error'); }
  }

  const load = useCallback(async () => {
    try {
      const result = await fetchClientMessages(clientId);
      setData(result); setError('');
      // Opening the conversation reads what's waiting.
      const unreadByThread = new Map();
      result.messages.filter((m) => m.direction === 'inbound' && !m.readAt).forEach((m) => unreadByThread.set(m.threadId, [...(unreadByThread.get(m.threadId) || []), m.id]));
      if (unreadByThread.size) {
        await Promise.all([...unreadByThread].map(([threadId, ids]) => markThreadRead(threadId, ids)));
        notifyInbox(); onChanged?.();
      }
    } catch (err) { setError(err.message || 'Could not load messages.'); }
  }, [clientId, onChanged]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  const messages = useMemo(() => (data?.messages || []).filter((m) => filter === 'all' || m.channel === filter), [data, filter]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [messages.length]);

  async function changeConsent(ch, status) {
    try { const r = await setClientConsent(clientId, ch, status); setData((d) => ({ ...d, availability: r.availability })); } catch (err) { showToast(err.message, 'error'); }
  }

  function startReply(message) {
    setChannel('email'); setReplyThread(message.threadId);
    setSubject(/^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`);
  }

  function pickFiles(e) {
    const picked = [...e.target.files];
    if (picked.length > 3 || picked.some((f) => f.size > 5 * 1024 * 1024)) { showToast('Attach at most 3 files, up to 5 MB each.', 'error'); e.target.value = ''; return; }
    setFiles(picked);
  }

  async function submit(e) {
    e.preventDefault();
    setSending(true);
    try {
      if (channel === 'email') {
        await sendClientEmail(clientId, { subject, bodyHtml: html, files, threadId: replyThread, cc });
        setCc([]); setShowCc(false); setSubject(''); setHtml(''); setEditorKey((k) => k + 1); setFiles([]); setReplyThread(null);
        if (fileInput.current) fileInput.current.value = '';
        showToast('Email sent');
      } else {
        await sendClientText(clientId, channel, text);
        setText('');
        showToast(channel === 'sms' ? 'Text sent' : 'WhatsApp message sent');
      }
      await load(); onChanged?.();
    } catch (err) { showToast(err.message, 'error'); } finally { setSending(false); }
  }

  if (!data) return <p className="py-6 text-sm text-slate-400">{error || 'Loading messages…'}</p>;
  const { availability, canSend } = data;
  const status = availability[channel];
  const emailText = html && new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();
  const ready = channel === 'email' ? !!(subject.trim() && emailText) : !!text.trim();

  return (
    <section data-testid="client-messages-panel" className="space-y-4">
      {error && <div role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <span className="text-xs text-slate-600">✉️ Email <span className="text-slate-400">{availability.email.address || 'no address'}</span></span>
        <ConsentRow channel="sms" info={availability.sms} canSend={canSend} onChange={changeConsent} />
        <ConsentRow channel="whatsapp" info={availability.whatsapp} canSend={canSend} onChange={changeConsent} />
      </div>
      {!data.repliesTracked && <p className="text-xs text-amber-700">Email replies are not being captured yet. Set up a receiving domain in Settings → Email Domain so client replies show up here.</p>}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Show messages from">
        {[{ id: 'all', label: 'All' }, ...CHANNELS].map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={filter === c.id} onClick={() => setFilter(c.id)} className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === c.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{c.label}</button>
        ))}
      </div>

      <div data-testid="client-messages-stream" className="max-h-[480px] space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
        {messages.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No messages yet. Send the first one below.</p>}
        {messages.map((m) => {
          const outbound = m.direction === 'outbound';
          const meta = channelMeta(m.channel);
          if (m.channel === 'email') {
            return (
              <article key={m.id} data-testid="client-message-email" className={`rounded-xl border bg-white p-4 ${outbound ? 'border-indigo-100' : 'border-slate-200'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{meta.icon} {outbound ? `Sent${m.sentByName ? ` by ${m.sentByName}` : ''}` : `From ${m.fromAddress}`} · {when(m.createdAt)}</span>
                  <span className={m.deliveryStatus === 'failed' ? 'font-semibold text-rose-600' : ''}>{outbound ? STATUS_LABEL[m.deliveryStatus] || m.deliveryStatus : ''}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-800 break-words">{m.subject}</h4>
                <div className={`mt-2 text-sm text-slate-700 break-words ${richNoteClass}`} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(m.body, { FORBID_TAGS: ['img', 'style', 'iframe', 'form'], FORBID_ATTR: ['style'] }) }} />
                {m.attachments?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.attachments.map((a) => <button key={a.id} type="button" onClick={() => downloadAttachment(m.threadId, a).catch((err) => showToast(err.message, 'error'))} className="max-w-full truncate rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">↓ {a.filename} ({Math.max(1, Math.ceil(a.size / 1024))} KB)</button>)}
                  </div>
                )}
                {canSend && <button type="button" data-testid="client-message-reply" onClick={() => startReply(m)} className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-700">Reply</button>}
              </article>
            );
          }
          return (
            <div key={m.id} data-testid="client-message-text" className={`flex ${outbound ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${outbound ? 'bg-indigo-600 text-white' : 'bg-white text-slate-800 border border-slate-200'}`}>
                <div className="break-words" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(m.body, { ALLOWED_TAGS: ['br'] }) }} />
                <div className={`mt-1 text-[11px] ${outbound ? 'text-indigo-200' : 'text-slate-400'}`}>
                  {meta.icon} {meta.label} · {when(m.createdAt)}{outbound && m.sentByName ? ` · ${m.sentByName}` : ''}{m.loggedManually ? ' · from your phone' : outbound && STATUS_LABEL[m.deliveryStatus] ? ` · ${STATUS_LABEL[m.deliveryStatus]}` : ''}
                </div>
                <div className={`mt-1 flex gap-3 text-[11px] font-semibold ${outbound ? 'text-indigo-100' : 'text-indigo-600'}`}>
                  {chatLinkFor(m.channel, availability[m.channel]?.phone || client.phone) && <a href={chatLinkFor(m.channel, availability[m.channel]?.phone || client.phone)} target="_blank" rel="noreferrer" data-testid="message-open-chat" className="hover:underline">Open chat</a>}
                  <button type="button" onClick={() => copyMessage(m)} data-testid="message-copy" className="hover:underline">Copy message</button>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {canSend ? (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="client-message-composer">
          <div className="flex gap-1.5" role="tablist" aria-label="Send by">
            {CHANNELS.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={channel === c.id} data-testid={`client-compose-${c.id}`} onClick={() => { setChannel(c.id); if (c.id !== 'email') setReplyThread(null); }} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${channel === c.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{c.icon} {c.label}</button>
            ))}
          </div>
          {!status.ready && channel !== 'email' && <p data-testid="client-compose-unavailable" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{UNAVAILABLE_TEXT[status.reason] || 'This channel is not available.'}</p>}
          {channel === 'email' && !status.ready && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{UNAVAILABLE_TEXT[status.reason]}</p>}
          {status.ready && channel === 'email' && (
            <>
              <div className="text-xs text-slate-500">To: {availability.email.address}{replyThread && <> · replying in a conversation <button type="button" onClick={() => { setReplyThread(null); setSubject(''); }} className="font-semibold text-indigo-600">(start a new one instead)</button></>}</div>
              {showCc ? <EmailAddressField label="CC" value={cc} onChange={setCc} testId="client-email-cc" /> : <button type="button" onClick={() => setShowCc(true)} data-testid="client-email-add-cc" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">+ Add CC</button>}
              <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} placeholder="Subject" aria-label="Email subject" data-testid="client-email-subject" className={inputClass} />
              <RichNoteEditor key={`mail-${editorKey}`} resetKey={editorKey} onChange={(h) => setHtml(h)} placeholder="Write your message…" label="Email message" testId="client-email-editor" minHeight={140} />
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-slate-500">Attachments · up to 3 files, 5 MB each<input ref={fileInput} type="file" multiple onChange={pickFiles} disabled={sending} data-testid="client-email-attachments" className="mt-1 block max-w-64 text-xs" /></label>
                <button type="submit" disabled={sending || !ready} data-testid="client-message-send" className="ml-auto rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">{sending ? 'Sending…' : 'Send email'}</button>
              </div>
            </>
          )}
          {channel !== 'email' && (
            <>
              <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={TEXT_LIMIT} placeholder={channel === 'sms' ? `Text ${client.firstName}…` : `WhatsApp ${client.firstName}…`} aria-label="Message" data-testid="client-text-input" className={inputClass} />
              {status.ready ? (
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{channel === 'whatsapp' && status.windowUntil ? `You can reply until ${when(status.windowUntil)}` : `${text.length}/${TEXT_LIMIT}`}</span>
                  <button type="submit" disabled={sending || !ready} data-testid="client-message-send" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">{sending ? 'Sending…' : channel === 'sms' ? 'Send text' : 'Send WhatsApp'}</button>
                </div>
              ) : <div className="text-right text-xs text-slate-400">{text.length}/{TEXT_LIMIT}</div>}
              <PhoneSendBlock channel={channel} phone={availability[channel]?.phone || client.phone} text={text} personKey={{ clientId }} personName={client.firstName} onLogged={load} onTextCleared={() => setText('')} />
            </>
          )}
        </form>
      ) : <p className="text-sm text-slate-400">You can read this conversation but not send messages.</p>}
    </section>
  );
}
