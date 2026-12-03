import { apiFetch } from '../context/AuthContext';

export const NOTE_TYPES = [
  { value: 'general', label: 'General', style: 'bg-slate-100 text-slate-600' },
  { value: 'call', label: 'Call', style: 'bg-sky-100 text-sky-700' },
  { value: 'meeting', label: 'Meeting', style: 'bg-violet-100 text-violet-700' },
  { value: 'decision', label: 'Decision', style: 'bg-indigo-100 text-indigo-700' },
  { value: 'task', label: 'To-do', style: 'bg-amber-100 text-amber-700' },
  { value: 'preference', label: 'Preference', style: 'bg-emerald-100 text-emerald-700' },
  { value: 'issue', label: 'Issue', style: 'bg-rose-100 text-rose-700' },
];

export const noteTypeMeta = (value) => NOTE_TYPES.find((t) => t.value === value) || NOTE_TYPES[0];

const q = (type, id) => `type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;

// { notes, related: [{ source: { type, id, label, link }, relation, notes }], relatedCount }
export function fetchNotes(type, id) {
  return apiFetch(`/notes?${q(type, id)}`);
}

// { own, related } counts for the button on a page header.
export function fetchNoteCount(type, id) {
  return apiFetch(`/notes/count?${q(type, id)}`);
}

export async function addNote(type, id, { bodyHtml, noteType = 'general', pinned = false }) {
  const data = await apiFetch('/notes', { method: 'POST', body: JSON.stringify({ type, id, bodyHtml, noteType, pinned }) });
  return data.note;
}

export async function editNote(type, noteId, patch) {
  const data = await apiFetch(`/notes/${encodeURIComponent(type)}/${encodeURIComponent(noteId)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  return data.note;
}

export function removeNote(type, noteId) {
  return apiFetch(`/notes/${encodeURIComponent(type)}/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
}
