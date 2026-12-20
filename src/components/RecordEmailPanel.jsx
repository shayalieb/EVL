import { useCallback, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import RichNoteEditor, { richNoteClass } from './RichNoteEditor';
import EmailAddressField from './EmailAddressField';
import { useToast } from './ui/Toast';
import { fetchRecordEmail, sendRecordEmail, markThreadRead, downloadAttachment } from '../lib/clientMessages';
import ClientIntentBadge from './ai/ClientIntentBadge';
import { draftReply } from '../lib/ai';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const when = (v) => new Date(v).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const notifyInbox = () => window.dispatchEvent(new Event('inbox-changed'));

// Read and send email for one booking or event. Replies (and replies-all from
// anyone you copied) land back here and in the shared Inbox.
export default function RecordEmailPanel({ type, id, onChanged }) {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false); // composer
  const [to, setTo] = useState([]);
  const [cc, setCc] = useState([]);
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [seedHtml, setSeedHtml] = useState('');
  const [instruction, setInstruction] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [files, setFiles] = useState([]);
  const [threadId, setThreadId] = useState(null);
  const [sending, setSending] = useState(false);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      const result = await fetchRecordEmail(type, id);
      setData(result); setError('');
      const unread = new Map();
      result.messages.filter((m) => m.direction === 'inbound' && !m.readAt).forEach((m) => unread.set(m.threadId, [...(unread.get(m.threadId) || []), m.id]));
      if (unread.size) { await Promise.all([...unread].map(([t, ids]) => markThreadRead(t, ids))); notifyInbox(); onChanged?.(); }
    } catch (err) { setError(err.message || 'Could not load email.'); }
  }, [type, id, onChanged]);

  useEffect(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]);

  function startNew() {
    setSeedHtml(''); setHtml('');
    setThreadId(null); setSubject(data?.defaultSubject || ''); setTo(data?.suggestions?.[0] ? [data.suggestions[0].email] : []); setCc([]); setShowCc(false); setOpen(true);
  }
  function startReply(message) {
    setSeedHtml(''); setHtml('');
    setThreadId(message.threadId);
    setSubject(/^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`);
    const mine = message.direction === 'outbound';
    // Reply to whoever wrote; reply-all keeps everyone else copied.
    const primary = mine ? message.toAddress : message.fromAddress;
    setTo(primary ? [primary] : []);
    setCc((message.ccAddresses || []).filter((a) => a !== primary));
    setShowCc((message.ccAddresses || []).length > 0); setOpen(true);
  }

  // Puts a draft in the composer for the person to edit. Sending is still their click.
  async function writeDraft() {
    if (html.replace(/<[^>]+>/g, '').trim() && !window.confirm('Replace what you have written with an AI draft?')) return;
    setDrafting(true);
    try {
      const draft = await draftReply({ type, id, threadId, instruction: instruction.trim() });
      const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const body = draft.body.split(/\n{2,}/).map((part) => `<p>${escape(part).replace(/\n/g, '<br>')}</p>`).join('');
      setSeedHtml(body); setHtml(body); setEditorKey((k) => k + 1);
      if (!threadId && draft.subject) setSubject(draft.subject);
    } catch (err) { showToast(err.message, 'error'); } finally { setDrafting(false); }
  }

  function pickFiles(e) {
    const picked = [...e.target.files];
    if (picked.length > 3 || picked.some((f) => f.size > 5 * 1024 * 1024)) { showToast('Attach at most 3 files, up to 5 MB each.', 'error'); e.target.value = ''; return; }
    setFiles(picked);
  }

  async function submit(e) {
    e.preventDefault();
    if (!to.length) { showToast('Choose one recipient in To. Add everyone else under CC.', 'error'); return; }
    setSending(true);
    try {
      await sendRecordEmail(type, id, { to: to[0], cc, subject, bodyHtml: html, files, threadId });
      setOpen(false); setHtml(''); setSeedHtml(''); setInstruction(''); setEditorKey((k) => k + 1); setFiles([]); setThreadId(null);
      if (fileInput.current) fileInput.current.value = '';
      showToast('Email sent');
      await load(); onChanged?.();
    } catch (err) { showToast(err.message, 'error'); } finally { setSending(false); }
  }

  if (!data) return <p className="py-6 text-sm text-slate-400">{error || 'Loading email…'}</p>;
  const text = html && new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();

  return (
    <section data-testid={`${type}-email-panel`} className="space-y-4 pt-4">
      {error && <div role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      {!data.repliesTracked && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Replies aren’t being captured yet. Set up a receiving domain in Settings → Email Domain so replies show up here.</p>}
      {data.canSend && !open && <button type="button" onClick={startNew} data-testid={`${type}-email-compose`} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">✉️ New email</button>}

      {open && data.canSend && (
        <form onSubmit={submit} data-testid={`${type}-email-form`} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <EmailAddressField label="To" value={to} onChange={(v) => setTo(v.slice(-1))} suggestions={data.suggestions} testId={`${type}-email-to`} />
          {showCc
            ? <EmailAddressField label="CC" value={cc} onChange={setCc} suggestions={data.suggestions.filter((s) => !to.includes(s.email))} testId={`${type}-email-cc`} />
            : <button type="button" onClick={() => setShowCc(true)} data-testid={`${type}-email-add-cc`} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">+ Add CC</button>}
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} placeholder="Subject" aria-label="Email subject" data-testid={`${type}-email-subject`} className={inputClass} />
          {(type === 'booking' || type === 'event') && (
            <div className="flex flex-wrap items-center gap-2">
              <input value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={1000} aria-label="What should the draft say?" placeholder="Optional: what should it say?" data-testid={`${type}-email-ai-instruction`} className={`${inputClass} min-w-0 flex-1`} />
              <button type="button" onClick={writeDraft} disabled={drafting || sending} data-testid={`${type}-email-ai-draft`} className="shrink-0 rounded-lg border border-indigo-300 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{drafting ? 'Drafting…' : '✨ Draft with AI'}</button>
            </div>
          )}
          <RichNoteEditor key={`m-${editorKey}-${threadId || 'new'}`} initialHtml={seedHtml} resetKey={editorKey} onChange={(h) => setHtml(h)} placeholder="Write your message…" label="Email message" testId={`${type}-email-editor`} minHeight={140} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-slate-500">Attachments · up to 3 files, 5 MB each<input ref={fileInput} type="file" multiple onChange={pickFiles} disabled={sending} data-testid={`${type}-email-attachments`} className="mt-1 block max-w-64 text-xs" /></label>
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={sending || !to.length || !subject.trim() || !text} data-testid={`${type}-email-send`} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">{sending ? 'Sending…' : 'Send email'}</button>
            </div>
          </div>
        </form>
      )}

      <div data-testid={`${type}-email-stream`} className="space-y-3">
        {data.messages.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-400">No email on this {type} yet.</p>}
        {[...data.messages].reverse().map((m) => {
          const outbound = m.direction === 'outbound';
          return (
            <article key={m.id} data-testid={`${type}-email-message`} className={`rounded-xl border bg-white p-4 ${outbound ? 'border-indigo-100' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{outbound ? `Sent${m.sentByName ? ` by ${m.sentByName}` : ''}` : `From ${m.fromAddress}`} · {when(m.createdAt)}</span>
                {outbound && <span className={m.deliveryStatus === 'failed' ? 'font-semibold text-rose-600' : ''}>{m.deliveryStatus === 'queued' ? 'Sending…' : m.deliveryStatus}</span>}
              </div>
              <div className="mt-1 break-all text-xs text-slate-400">To: {m.toAddress}{m.ccAddresses?.length > 0 && <> · CC: {m.ccAddresses.join(', ')}</>}</div>
              <h4 className="mt-1 break-words text-sm font-semibold text-slate-800">{m.subject}</h4>
              <ClientIntentBadge intent={m.aiIntent} summary={m.aiSummary} />
              <div className={`mt-2 break-words text-sm text-slate-700 ${richNoteClass}`} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(m.body, { FORBID_TAGS: ['img', 'style', 'iframe', 'form'], FORBID_ATTR: ['style'] }) }} />
              {m.attachments?.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{m.attachments.map((a) => <button key={a.id} type="button" onClick={() => downloadAttachment(m.threadId, a).catch((err) => showToast(err.message, 'error'))} className="max-w-full truncate rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">↓ {a.filename} ({Math.max(1, Math.ceil(a.size / 1024))} KB)</button>)}</div>}
              {data.canSend && <button type="button" data-testid={`${type}-email-reply`} onClick={() => startReply(m)} className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-700">Reply</button>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
