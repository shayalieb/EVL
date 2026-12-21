import { apiFetch } from '../context/AuthContext';

// `suggestions` (see stagePlotEquipmentUsage.js) is only ever populated
// when this plot is currently empty — a cold-start nudge based on what
// this account has actually confirmed on its recent stage plots, not
// present once a plot has real content.
export async function getOrCreateStagePlot(eventId) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}`);
  return { ...data.stagePlot, suggestions: data.suggestions || [] };
}

// Marks one part of the rider (plot, inputs, backline, schedule) as confirmed — or not — with the venue.
export async function setStagePlotAdvancing(eventId, item, { confirmed, note, dueDate } = {}) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/advancing`, {
    method: 'PATCH',
    body: JSON.stringify({ item, confirmed, note, dueDate }),
  });
  return data.advancing;
}

export async function saveStagePlotRiderNotes(eventId, notes) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/rider-notes`, { method: 'PATCH', body: JSON.stringify(notes) });
  return data.riderNotes;
}

export async function saveStagePlotPage(eventId, pageId, { scene, name, thumbnailBase64, expectedUpdatedAt } = {}) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/pages/${pageId}`, {
    method: 'PATCH',
    body: JSON.stringify({ scene, name, thumbnailBase64, expectedUpdatedAt }),
  });
  return data.page;
}

export async function addStagePlotPage(eventId, name) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/pages`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.page;
}

export async function deleteStagePlotPage(eventId, pageId) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/pages/${pageId}`, { method: 'DELETE' });
}

export async function addStagePlotChannel(eventId, channel) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/channels`, {
    method: 'POST',
    body: JSON.stringify(channel),
  });
  return data.channel;
}

export async function updateStagePlotChannel(eventId, channelId, patch) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/channels/${channelId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.channel;
}

export async function deleteStagePlotChannel(eventId, channelId) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/channels/${channelId}`, { method: 'DELETE' });
}

// channelNumber is the only sort field there is (see the model's schema
// comment) — reordering means renumbering every row 1..N to match
// `orderedIds`, which must list every one of this stage plot's channel ids
// exactly once. Returns the full list, freshly numbered, since the server
// is the source of truth for the final channelNumber values.
export async function reorderStagePlotChannels(eventId, orderedIds) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/channels/reorder`, {
    method: 'POST',
    body: JSON.stringify({ orderedIds }),
  });
  return data.channels;
}

export async function addStagePlotBacklineItem(eventId, item) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/backline-items`, {
    method: 'POST',
    body: JSON.stringify(item),
  });
  return data.item;
}

export async function updateStagePlotBacklineItem(eventId, itemId, patch) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/backline-items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteStagePlotBacklineItem(eventId, itemId) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/backline-items/${itemId}`, { method: 'DELETE' });
}

// Clones a saved Stage Plot Library item into this event's stage plot —
// appends its pages/channels/backline as brand-new, independent rows
// (server-side clone, since the target is normalized across several tables
// rather than one JSON blob). Returns the full merged plot in the same
// shape as getOrCreateStagePlot, so callers can just replace local state.
export async function applyStagePlotLibraryItem(eventId, libraryItemId, options = {}) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/apply-library/${encodeURIComponent(libraryItemId)}`, {
    method: 'POST',
    body: JSON.stringify(options),
  });
  return data.stagePlot;
}

// AI-assisted row proposal — parses a natural-language request (e.g. "Add
// 8pc drum mics") into proposed production-list/backline-list rows. Returns
// the pendingAction unmodified; nothing is added until confirmStagePlotAiItems
// is called with the (possibly user-trimmed) items.
export async function proposeStagePlotAiItems(eventId, prompt) {
  const data = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/ai-items`, {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  });
  return data.pendingAction;
}

export async function confirmStagePlotAiItems(eventId, items) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/ai-items/confirm`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

// Not apiFetch — this redirects (302) to a signed Supabase Storage URL,
// which fetch()'s default redirect:'follow' resolves transparently into
// the actual PNG bytes. Used by stagePlotPdf.js to pull each page's
// browser-rendered snapshot back down for embedding at PDF-export time.
// Two separate fetches, deliberately with different credentials modes: the
// first hits our own API (needs the session cookie), the second hits
// Supabase's signed URL directly (must NOT send credentials — its response
// carries a wildcard CORS header, which browsers reject for credentialed
// requests). See the server route's comment for the full reasoning.
export async function fetchStagePlotPageThumbnail(eventId, pageId) {
  const { url } = await apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/pages/${pageId}/thumbnail`);
  const res = await fetch(url);
  if (!res.ok) return null;
  const blob = await res.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

// The production-list assistant: ask it to talk through the list (the conversation so far goes in `messages`), then apply
// the suggestions the person ticked. Nothing changes until apply.
export async function reviewStagePlotProduction(eventId, messages = []) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/ai-review`, { method: 'POST', body: JSON.stringify({ messages }) });
}

export async function applyStagePlotAiReview(eventId, suggestions) {
  return apiFetch(`/stage-plots/${encodeURIComponent(eventId)}/ai-review/apply`, { method: 'POST', body: JSON.stringify({ suggestions }) });
}
