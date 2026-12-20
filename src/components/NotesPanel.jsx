import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { NOTE_TYPES, noteTypeMeta, fetchNotes, addNote, editNote, removeNote } from '../lib/notes';
import { createReminder, fetchReminders, completeReminder } from '../lib/reminders';
import RichNoteEditor, { NoteBody } from './RichNoteEditor';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const TYPE_LABEL = { booking: 'Booking', event: 'Event', client: 'Client', contractor: 'Contractor' };

function formatWhen(value) {
  return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
const pad = (n) => String(n).padStart(2, '0');
const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return toDateInput(d); };

// Notes + follow-ups for one booking, event, contractor or client. Notes from
// connected records (the booking an event came from, the client, the
// contractors on it…) appear underneath, read-only, each linking back to its
// source — so nothing has to be hunted for on another page.
export default function NotesPanel({ type, id, name, canEdit, onChanged, bare = false, prefix = type, followUps: showFollowUps = true, compact = false }) {
  const { currentUser, role, canContribute } = useAuth();
  const mayRemind = canContribute();
  const [data, setData] = useState({ notes: [], related: [] });
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState({ html: '', text: '' });
  const [editorKey, setEditorKey] = useState(0);
  const [draftType, setDraftType] = useState('general');
  const [draftPinned, setDraftPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null); // { id, html, text, key }
  const [followOpen, setFollowOpen] = useState(false);
  const [followDate, setFollowDate] = useState(tomorrow());
  const [followNote, setFollowNote] = useState('');
  const [followEmail, setFollowEmail] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [scope, setScope] = useState('all'); // all | this | <related type>

  const isManager = role === 'owner' || role === 'admin';

  const load = useCallback(async () => {
    try {
      const [result, reminders] = await Promise.all([fetchNotes(type, id), showFollowUps ? fetchReminders() : []]);
      setData(result);
      setFollowUps(reminders.filter((r) => r.relatedType === type && r.relatedId === id && !r.completedAt));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load notes.');
    } finally {
      setLoading(false);
    }
  }, [type, id, showFollowUps]);

  useEffect(() => { setLoading(true); load(); }, [load]);
  const reload = useCallback(async () => { await load(); onChanged?.(); }, [load, onChanged]);

  async function submitNote(e) {
    e.preventDefault();
    if (!draft.text) return;
    setSaving(true);
    try {
      await addNote(type, id, { bodyHtml: draft.html, noteType: draftType, pinned: draftPinned });
      setDraft({ html: '', text: '' }); setEditorKey((k) => k + 1); setDraftType('general'); setDraftPinned(false);
      await reload();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }

  async function run(action) {
    try { await action(); await reload(); } catch (err) { setError(err.message); }
  }

  async function addFollowUp(e) {
    e.preventDefault();
    if (!followNote.trim() || !followDate) return;
    const remindAt = new Date(`${followDate}T09:00`);
    if (remindAt <= new Date()) { setError('Choose a future date for the follow-up.'); return; }
    setSaving(true);
    try {
      await createReminder({
        relatedType: type, relatedId: id, relatedName: name || '', note: followNote.trim(), remindAt: remindAt.toISOString(),
        emailEnabled: followEmail, emailTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setFollowNote(''); setFollowOpen(false); setFollowEmail(false); setFollowDate(tomorrow());
      await reload();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }

  const needle = search.trim().toLowerCase();
  const matches = useCallback((n) => (!typeFilter || n.type === typeFilter) && (!needle || n.body.toLowerCase().includes(needle) || (n.authorName || '').toLowerCase().includes(needle)), [typeFilter, needle]);
  const ownNotes = useMemo(() => data.notes.filter(matches), [data.notes, matches]);
  const relatedGroups = useMemo(() => data.related.map((g) => ({ ...g, notes: g.notes.filter(matches) })).filter((g) => g.notes.length), [data.related, matches]);
  const relatedTypes = [...new Set(data.related.map((g) => g.source.type))];
  const totalNotes = data.notes.length + data.related.reduce((n, g) => n + g.notes.length, 0);
  const pinned = data.notes.find((n) => n.pinned);
  const canModify = (note) => canEdit && (isManager || note.authorUserId === currentUser?.id);
  const showOwn = scope === 'all' || scope === 'this';
  const visibleGroups = scope === 'all' ? relatedGroups : relatedGroups.filter((g) => g.source.type === scope);
  const filtering = !!(needle || typeFilter);

  return (
    <section data-testid={`${prefix}-notes-panel`} className={`space-y-4 ${bare ? 'pt-4' : compact ? '' : 'mt-6 border-t border-slate-100 pt-4'}`}>
      {error && <div role="alert" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}

      {pinned && (
        <div data-testid={`${prefix}-pinned-note`} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span className="text-xs font-bold uppercase tracking-wide text-amber-700">📌 Pinned</span>
          <NoteBody note={pinned} className="!text-amber-900 mt-0.5" />
        </div>
      )}

      {showFollowUps && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-sm font-bold text-slate-700">Follow-ups</h4>
            {canEdit && mayRemind && !followOpen && <button type="button" onClick={() => setFollowOpen(true)} data-testid={`${prefix}-add-followup-button`} className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">+ Add follow-up</button>}
          </div>
          {followUps.length === 0 && !followOpen && <p className="text-sm text-slate-400">No follow-ups scheduled.</p>}
          <ul className="space-y-1">
            {followUps.map((r) => {
              const overdue = new Date(r.remindAt) < new Date();
              return (
                <li key={r.id} data-testid={`${prefix}-followup-item`} className="flex items-start justify-between gap-2 text-sm">
                  <div className="min-w-0"><span className={`font-semibold ${overdue ? 'text-rose-600' : 'text-slate-700'}`}>{formatWhen(r.remindAt)}{overdue ? ' · overdue' : ''}</span><span className="text-slate-500"> — {r.note}</span></div>
                  {canEdit && mayRemind && <button type="button" onClick={() => run(() => completeReminder(r.id, true))} className="shrink-0 text-xs font-semibold text-emerald-600 hover:text-emerald-700">Done</button>}
                </li>
              );
            })}
          </ul>
          {followOpen && (
            <form onSubmit={addFollowUp} className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="date" min={toDateInput(new Date())} value={followDate} onChange={(e) => setFollowDate(e.target.value)} aria-label="Follow-up date" data-testid={`${prefix}-followup-date`} className={inputClass} />
                <input value={followNote} onChange={(e) => setFollowNote(e.target.value)} placeholder="e.g. Check in about the proposal" aria-label="Follow-up note" data-testid={`${prefix}-followup-note`} className={`${inputClass} sm:col-span-2`} />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={followEmail} onChange={(e) => setFollowEmail(e.target.checked)} /> Email me when it's due</label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setFollowOpen(false)} className="px-3 py-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
                <button type="submit" disabled={saving || !followNote.trim()} data-testid={`${prefix}-followup-save`} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40">Save follow-up</button>
              </div>
            </form>
          )}
        </div>
      )}

      <div>
        <h4 className="text-sm font-bold text-slate-700 mb-2">Notes</h4>
        {canEdit && (
          <form onSubmit={submitNote} className="space-y-2 mb-3">
            <RichNoteEditor key={`new-${editorKey}`} resetKey={editorKey} onChange={(html, text) => setDraft({ html, text })} placeholder="Add a note — call summary, decision, to-do, issue…" label="New note" testId={`${prefix}-note-input`} />
            <div className="flex flex-wrap items-center gap-3">
              <select value={draftType} onChange={(e) => setDraftType(e.target.value)} aria-label="Note type" data-testid={`${prefix}-note-type`} className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-600">
                {NOTE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={draftPinned} onChange={(e) => setDraftPinned(e.target.checked)} /> Pin to top</label>
              <button type="submit" disabled={saving || !draft.text} data-testid={`${prefix}-note-add`} className="ml-auto px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40">Add note</button>
            </div>
          </form>
        )}

        {totalNotes >= 3 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes" aria-label="Search notes" data-testid={`${prefix}-note-search`} className="flex-1 min-w-[10rem] px-3 py-1.5 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by note type" className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-600">
              <option value="">All types</option>
              {NOTE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        )}

        {relatedTypes.length > 0 && (
          <div role="tablist" aria-label="Whose notes" className="mb-3 flex flex-wrap gap-1.5" data-testid={`${prefix}-note-scope`}>
            {[['all', 'All'], ['this', `This ${TYPE_LABEL[type].toLowerCase()}`], ...relatedTypes.map((t) => [t, `From ${TYPE_LABEL[t].toLowerCase()}`])].map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={scope === value} onClick={() => setScope(value)} className={`rounded-full px-3 py-1 text-xs font-semibold ${scope === value ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{label}</button>
            ))}
          </div>
        )}

        {loading ? <p className="text-sm text-slate-400">Loading…</p> : (
          <>
            {showOwn && (ownNotes.length === 0 ? <p className="text-sm text-slate-400">{filtering ? 'No notes match.' : 'No notes yet.'}</p> : (
              <ul className="space-y-2">
                {ownNotes.map((n) => (
                  <li key={n.id} data-testid={`${prefix}-note-item`} className="rounded-lg border border-slate-200 px-3 py-2">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${noteTypeMeta(n.type).style}`}>{noteTypeMeta(n.type).label}</span>
                      <span>{n.authorName || 'Unknown'} · {formatWhen(n.createdAt)}{new Date(n.updatedAt) - new Date(n.createdAt) > 1000 ? ' · edited' : ''}</span>
                      {n.pinned && <span title="Pinned">📌</span>}
                    </div>
                    {editing?.id === n.id ? (
                      <div className="mt-1 space-y-2">
                        <RichNoteEditor key={editing.key} initialHtml={editing.initial} resetKey={editing.key} onChange={(html, text) => setEditing((cur) => ({ ...cur, html, text }))} label="Edit note" testId={`${prefix}-note-edit-input`} minHeight={60} />
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setEditing(null)} className="px-3 py-1 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
                          <button type="button" disabled={!editing.text} onClick={() => run(async () => { await editNote(type, n.id, { bodyHtml: editing.html }); setEditing(null); })} data-testid={`${prefix}-note-edit-save`} className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40">Save</button>
                        </div>
                      </div>
                    ) : <div className="mt-1"><NoteBody note={n} /></div>}
                    {canEdit && editing?.id !== n.id && (
                      <div className="mt-1 flex gap-3 text-xs font-semibold">
                        <button type="button" onClick={() => run(() => editNote(type, n.id, { pinned: !n.pinned }))} className="text-slate-500 hover:text-amber-600">{n.pinned ? 'Unpin' : 'Pin'}</button>
                        {canModify(n) && <button type="button" onClick={() => setEditing({ id: n.id, initial: n.bodyHtml || escapeToHtml(n.body), html: n.bodyHtml || '', text: n.body, key: Date.now() })} className="text-slate-500 hover:text-indigo-600">Edit</button>}
                        {canModify(n) && (confirmDeleteId === n.id ? (
                          <>
                            <button type="button" onClick={() => { setConfirmDeleteId(null); run(() => removeNote(type, n.id)); }} className="text-red-600 hover:text-red-700">Confirm delete</button>
                            <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-slate-500">Cancel</button>
                          </>
                        ) : <button type="button" onClick={() => setConfirmDeleteId(n.id)} className="text-slate-500 hover:text-red-600">Delete</button>)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ))}

            {visibleGroups.map((g) => (
              <div key={`${g.source.type}-${g.source.id}`} data-testid={`${prefix}-related-group`} className="mt-4">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-white">{TYPE_LABEL[g.source.type]}</span>
                  <Link to={g.source.link} className="font-semibold text-indigo-600 hover:text-indigo-700">{g.source.label} →</Link>
                  <span className="text-slate-400">{g.relation}</span>
                </div>
                <ul className="space-y-2 border-l-2 border-slate-200 pl-3">
                  {g.notes.map((n) => (
                    <li key={n.id} data-testid={`${prefix}-related-note`} className="rounded-lg bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${noteTypeMeta(n.type).style}`}>{noteTypeMeta(n.type).label}</span>
                        <span>{n.authorName || 'Unknown'} · {formatWhen(n.createdAt)}</span>
                        {n.pinned && <span title="Pinned">📌</span>}
                      </div>
                      <div className="mt-1"><NoteBody note={n} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function escapeToHtml(text) {
  return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
}
