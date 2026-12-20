import { useEffect, useRef, useState } from 'react';
import Modal from './ui/Modal';
import DocumentPreviewModal from './DocumentPreviewModal';
import EventCombobox from './EventCombobox';
import { useData } from '../context/DataContext';
import { useToast } from './ui/Toast';
import { uid } from '../lib/storage';
import { normalizeUrl } from '../lib/format';
import { uploadDocument, deleteDocument } from '../lib/documents';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1';

function emptySong() {
  return { id: uid('song'), songTitle: '', description: '', link: '', sheetLink: '', documentId: null, documentName: null, documentContentType: null, documentShareToken: null };
}

// Add/edit modal for a reusable Set List Library entry — same song fields
// as an event's own set list items (SetListsEditorPage.jsx), including
// sheet music: uploadDocument/documents.js now accepts an omitted eventId
// for account-level attachments not tied to any event (see
// server/prisma/schema.prisma's EventDocument.eventId). When a set list is
// later pulled into a real gig, its songs' PDFs are server-side COPIED
// (copyDocument), not referenced — see SetListsEditorPage.jsx's
// pullFromLibrary — so deleting the gig's copy or the library original
// never affects the other.
export default function SetListLibraryModal({ open, onClose, setList, onSaved }) {
  const { addSetListLibraryItem, updateSetListLibraryItem, events, loadEvent } = useData();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState([]);
  const [eventIds, setEventIds] = useState([]);
  const [error, setError] = useState('');
  const [uploadingItemId, setUploadingItemId] = useState(null);
  const [previewDocument, setPreviewDocument] = useState(null);
  const dragIndex = useRef(null);
  const pendingDocumentDeletes = useRef(new Set());
  const uploadedDraftDocuments = useRef(new Set());
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(setList?.name || '');
      setDescription(setList?.description || '');
      setItems(setList?.items?.length ? setList.items : [emptySong()]);
      // eventId (singular) is the pre-multi-link shape — read it as a
      // one-item list so a set list saved before this change still shows
      // its existing link instead of appearing unlinked.
      setEventIds(setList?.eventIds || (setList?.eventId ? [setList.eventId] : []));
      const linkedIds = setList?.eventIds || (setList?.eventId ? [setList.eventId] : []);
      Promise.allSettled(linkedIds.map(loadEvent));
      setError('');
      setSaving(false);
      pendingDocumentDeletes.current.clear();
      uploadedDraftDocuments.current.clear();
    }
  }, [open, setList, loadEvent]);

  const selectedEvents = eventIds.map((id) => events.find((e) => e.id === id)).filter(Boolean);

  function addEvent(event) {
    setEventIds((prev) => (prev.includes(event.id) ? prev : [...prev, event.id]));
  }

  function removeEvent(eventId) {
    setEventIds((prev) => prev.filter((id) => id !== eventId));
  }

  function updateItem(id, patch) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function addItem() {
    setItems((prev) => [...prev, emptySong()]);
  }

  function removeItem(id) {
    const item = items.find((it) => it.id === id);
    setItems((prev) => prev.filter((it) => it.id !== id));
    if (item?.documentId) pendingDocumentDeletes.current.add(item.documentId);
  }

  function moveItem(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function handleUploadPdf(itemId, file) {
    if (!file) return;
    setUploadingItemId(itemId);
    try {
      const item = items.find((it) => it.id === itemId);
      if (item?.documentId) pendingDocumentDeletes.current.add(item.documentId);
      const doc = await uploadDocument(null, file);
      uploadedDraftDocuments.current.add(doc.id);
      updateItem(itemId, { documentId: doc.id, documentName: doc.filename, documentContentType: doc.contentType, documentShareToken: doc.shareToken });
    } catch (err) {
      showToast(err.message || 'Failed to upload PDF', 'error');
    } finally {
      setUploadingItemId(null);
    }
  }

  function handleRemovePdf(itemId) {
    const item = items.find((it) => it.id === itemId);
    updateItem(itemId, { documentId: null, documentName: null, documentContentType: null, documentShareToken: null });
    if (item?.documentId) pendingDocumentDeletes.current.add(item.documentId);
  }

  function handleDrop(targetIndex) {
    const sourceIndex = dragIndex.current;
    dragIndex.current = null;
    setDragOverIndex(null);
    if (sourceIndex === null || sourceIndex === targetIndex) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Set list name is required.');
      return;
    }
    const keptItems = items.filter((it) => it.songTitle.trim());
    const droppedItems = items.filter((it) => !it.songTitle.trim());
    // A title-less row (e.g. a PDF attached before typing a title, then
    // saved without ever filling it in) gets silently dropped below — clean
    // up its upload too, or it orphans in storage with nothing referencing it.
    droppedItems.forEach((it) => { if (it.documentId) pendingDocumentDeletes.current.add(it.documentId); });
    // eventId: undefined explicitly drops the old single-event field (if
    // this record predates multi-event linking) once JSON-serialized, so it
    // doesn't linger stale alongside the new eventIds array.
    const payload = { name: name.trim(), description: description.trim(), items: keptItems, eventIds, eventId: undefined, ...(setList?.updatedAt ? { expectedUpdatedAt: setList.updatedAt } : {}) };
    setSaving(true);
    setError('');
    try {
      const record = setList ? await updateSetListLibraryItem(setList.id, payload) : await addSetListLibraryItem(payload);
      pendingDocumentDeletes.current.forEach((id) => deleteDocument(id).catch(() => {}));
      pendingDocumentDeletes.current.clear();
      uploadedDraftDocuments.current.clear();
      onSaved?.(record);
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save this set list.');
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    uploadedDraftDocuments.current.forEach((id) => deleteDocument(id).catch(() => {}));
    pendingDocumentDeletes.current.clear();
    uploadedDraftDocuments.current.clear();
    onClose();
  }

  return (
    <Modal open={open} onClose={saving ? () => {} : handleCancel} title={setList ? 'Edit Set List' : 'Add Set List'} widthClass="max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div data-testid="setlist-library-modal-error-banner" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}

        <div>
          <label className={labelClass}>Set List Name *</label>
          <input required autoFocus value={name} onChange={(e) => setName(e.target.value)} data-testid="setlist-library-modal-name-input" className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Description</label>
          <textarea
            rows={2}
            placeholder="e.g. Cocktail hour jazz standards, low volume, ~45 min"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            data-testid="setlist-library-modal-description-textarea"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Email / Export Context</label>
          <EventCombobox
            events={events}
            selectedEvents={selectedEvents}
            onAdd={addEvent}
            onRemove={removeEvent}
            testId="setlist-library-modal-event-picker"
          />
          <p className="text-xs text-slate-400 mt-1">
            Optional. Choose which events may use this library template for recipients and document headings. This does not add the template to the event; use “Add from Library” inside the Event to create its working copy.
          </p>
        </div>

        <div>
          <label className={labelClass}>Songs</label>
          <div className="space-y-1.5">
            {items.map((item, i) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => { dragIndex.current = i; }}
                onDragOver={(e) => { e.preventDefault(); setDragOverIndex(i); }}
                onDrop={() => handleDrop(i)}
                data-testid="setlist-library-modal-item-row"
                className={`grid grid-cols-[auto_1fr_auto] sm:flex sm:items-center gap-2 border border-slate-200 rounded-lg p-2 ${dragOverIndex === i && dragIndex.current !== i ? 'border-indigo-400 bg-indigo-50/40' : ''}`}
              >
                <div className="flex flex-col items-center gap-0.5 shrink-0">
                  <span className="hidden sm:inline cursor-grab text-slate-300 select-none" aria-hidden="true">⠿</span>
                  <span className="text-slate-400 text-sm">{i + 1}.</span>
                </div>
                <div className="grid grid-cols-1 sm:flex gap-2 min-w-0">
                  <input
                    aria-label={`Song ${i + 1} title`}
                    placeholder="Song title"
                    value={item.songTitle}
                    onChange={(e) => updateItem(item.id, { songTitle: e.target.value })}
                    data-testid="setlist-library-modal-item-title-input"
                    className={`${inputClass} sm:flex-[2] min-w-0`}
                  />
                  <input
                    aria-label={`Song ${i + 1} notes`}
                    placeholder="Description / notes"
                    value={item.description}
                    onChange={(e) => updateItem(item.id, { description: e.target.value })}
                    data-testid="setlist-library-modal-item-description-input"
                    className={`${inputClass} sm:flex-[2] min-w-0`}
                  />
                  <input
                    aria-label={`Song ${i + 1} reference link`}
                    placeholder="Reference link"
                    value={item.link}
                    onChange={(e) => updateItem(item.id, { link: e.target.value })}
                    onBlur={(e) => updateItem(item.id, { link: normalizeUrl(e.target.value) })}
                    data-testid="setlist-library-modal-item-link-input"
                    className={`${inputClass} sm:flex-1 min-w-0`}
                  />
                  <input
                    aria-label={`Song ${i + 1} sheet music link`}
                    placeholder="Sheet music link"
                    value={item.sheetLink || ''}
                    onChange={(e) => updateItem(item.id, { sheetLink: e.target.value })}
                    onBlur={(e) => updateItem(item.id, { sheetLink: normalizeUrl(e.target.value) })}
                    data-testid="setlist-library-modal-item-sheet-link-input"
                    className={`${inputClass} sm:flex-1 min-w-0`}
                  />
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
                  <button type="button" onClick={() => moveItem(i, -1)} disabled={i === 0} className="w-7 h-7 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-20" aria-label={`Move song ${i + 1} up`}>↑</button>
                  <button type="button" onClick={() => moveItem(i, 1)} disabled={i === items.length - 1} className="w-7 h-7 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-20" aria-label={`Move song ${i + 1} down`}>↓</button>
                  {item.documentId ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewDocument({ id: item.documentId, filename: item.documentName, contentType: item.documentContentType })}
                        title={`Preview ${item.documentName}`}
                        data-testid="setlist-library-modal-item-preview-button"
                        className="w-7 h-7 flex items-center justify-center rounded text-indigo-600 hover:bg-indigo-50"
                      >
                        📄
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemovePdf(item.id)}
                        title="Remove PDF"
                        data-testid="setlist-library-modal-item-remove-pdf-button"
                        className="w-5 h-5 flex items-center justify-center rounded text-slate-300 hover:text-red-600 text-xs"
                        aria-label="Remove PDF"
                      >
                        ✕
                      </button>
                    </>
                  ) : (
                    <label title="Attach PDF" className="w-7 h-7 flex items-center justify-center rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer">
                      {uploadingItemId === item.id ? '…' : '📎'}
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        onChange={(e) => handleUploadPdf(item.id, e.target.files?.[0])}
                        disabled={uploadingItemId === item.id}
                        data-testid="setlist-library-modal-item-upload-input"
                        className="hidden"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    data-testid="setlist-library-modal-item-remove-button"
                    className="w-7 h-7 shrink-0 flex items-center justify-center rounded text-slate-300 hover:text-red-600 hover:bg-red-50"
                    aria-label="Remove song"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={addItem} data-testid="setlist-library-modal-add-item-button" className="mt-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700">
            + Add Song
          </button>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={handleCancel} disabled={saving} data-testid="setlist-library-modal-cancel-button" className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving} data-testid="setlist-library-modal-save-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50">
            {saving ? 'Saving…' : setList ? 'Save Changes' : 'Add Set List'}
          </button>
        </div>
      </form>

      <DocumentPreviewModal document={previewDocument} onClose={() => setPreviewDocument(null)} />
    </Modal>
  );
}
