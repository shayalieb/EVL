import { apiFetch } from '../context/AuthContext';
import { queryList } from './listQuery';

export function queryContractors(params) {
  return queryList('/contractors', 'contractors', params);
}

export async function getContractors(ids) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (!uniqueIds.length) return [];
  try {
    const data = await apiFetch(`/contractors/batch?ids=${encodeURIComponent(uniqueIds.join(','))}`);
    return data.contractors || [];
  } catch (error) {
    // During a rolling deploy the new browser bundle can briefly reach an
    // older API instance that does not have /batch yet. Preserve the edit
    // screen by falling back to bounded direct-id reads for this one record.
    if (error.status !== 404) throw error;
    const settled = await Promise.allSettled(uniqueIds.map(getContractor));
    return settled.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  }
}

export async function getContractorFacets() {
  return apiFetch('/contractors/facets');
}

export async function getContractor(id) {
  const data = await apiFetch(`/contractors/${encodeURIComponent(id)}`);
  return data.contractor;
}

export async function createContractor(patch) {
  const data = await apiFetch('/contractors', { method: 'POST', body: JSON.stringify(patch) });
  return data.contractor;
}

export async function updateContractorApi(id, patch) {
  const data = await apiFetch(`/contractors/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
  return data.contractor;
}

export async function deleteContractorApi(id) {
  return apiFetch(`/contractors/${id}`, { method: 'DELETE' });
}

// One request, whole batch — returns { sentCount, skipped: [{contractorId,
// name, reason}] } so the caller can report exactly who didn't get it and
// why (no email on file vs. an actual send failure), see
// ContractorsPage.jsx's BulkEmailModal.
export async function bulkEmailContractors({ contractorIds, subject, body, fromName }) {
  return apiFetch('/contractors/bulk-email', {
    method: 'POST',
    body: JSON.stringify({ contractorIds, subject, body, fromName }),
  });
}

// Get-or-create — always returns a usable link, same pattern as
// src/lib/guests.js's getRsvpLink. Returns { calendarLink, showConfirmed,
// showTentative } — the visibility flags come along so the caller can
// initialize checkboxes without a second round trip.
export async function getContractorCalendarLink(contractorId) {
  return apiFetch(`/contractors/${contractorId}/calendar-link`);
}

// Rotates the link's token — the previously-shared URL stops working.
export async function regenerateContractorCalendarLink(contractorId) {
  return apiFetch(`/contractors/${contractorId}/calendar-link/regenerate`, { method: 'POST' });
}

// Which gig buckets this contractor is allowed to see on their own link —
// unavailable/declined gigs are never shown regardless (see the server
// route), only confirmed/tentative are owner-toggleable.
export async function updateContractorCalendarLinkVisibility(contractorId, { showConfirmed, showTentative }) {
  return apiFetch(`/contractors/${contractorId}/calendar-link`, {
    method: 'PATCH',
    body: JSON.stringify({ showConfirmed, showTentative }),
  });
}

// Emails the contractor their own calendar link — requires an email on
// file, 400s otherwise.
export async function emailContractorCalendarLink(contractorId) {
  return apiFetch(`/contractors/${contractorId}/calendar-link/email`, { method: 'POST' });
}

// ---- Public (unauthenticated, token-based — used by ContractorCalendarPage) ----

export async function getContractorCalendarByToken(token) {
  // returns { contractor, businessInfo, gigs }
  return apiFetch(`/contractor-calendar/${encodeURIComponent(token)}`);
}

export async function getContractorGoogleStatus(token) {
  return (await apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/google`)).google;
}
export async function startContractorGoogleConnect(token) {
  return (await apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/google/connect-url`, { method: 'POST' })).url;
}
export async function syncContractorGoogle(token) {
  return (await apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/google/sync`, { method: 'POST' })).google;
}
export async function disconnectContractorGoogle(token) {
  return (await apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/google`, { method: 'DELETE' })).google;
}

export async function respondToGigByToken(token, eventId, action) {
  return apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/gigs/${encodeURIComponent(eventId)}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export async function requestContractorPaymentByToken(token, eventId, request) {
  const data = await apiFetch(`/contractor-calendar/${encodeURIComponent(token)}/gigs/${encodeURIComponent(eventId)}/payment-request`, {
    method: 'POST',
    body: JSON.stringify(request),
  });
  return data.paymentRequest;
}
