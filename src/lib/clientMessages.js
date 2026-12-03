import { API_BASE, apiFetch, csrfHeader } from '../context/AuthContext';

export const CHANNELS = [
  { id: 'email', label: 'Email', icon: '✉️' },
  { id: 'sms', label: 'Text', icon: '💬' },
  { id: 'whatsapp', label: 'WhatsApp', icon: '🟢' },
];
export const channelMeta = (id) => CHANNELS.find((c) => c.id === id) || CHANNELS[0];

// Why a channel can't be used right now, in words for the person at the desk.
export const UNAVAILABLE_TEXT = {
  no_email: 'Add an email address to this client to email them.',
  no_phone: 'Add a phone number to this client to message them.',
  provider_not_configured: 'Text messaging is not set up on this server yet.',
  number_not_active: 'Your dedicated Gigworks number is not active yet. Request one in Settings → Messaging.',
  sender_not_set: 'WhatsApp has not been connected to your account yet. Contact support to set up a WhatsApp sender.',
  consent_required: 'Record that this client has agreed to receive messages on this channel first.',
  opted_out: 'This client has opted out of this channel.',
  limit_reached: 'This account has reached its monthly message allowance.',
  window_closed: 'WhatsApp only allows free-form messages within 24 hours of the client’s last message. Wait for them to write first, or use email.',
};

export function fetchClientMessages(clientId) {
  return apiFetch(`/client-messages/${encodeURIComponent(clientId)}`);
}

export function setClientConsent(clientId, channel, status) {
  return apiFetch(`/client-messages/${encodeURIComponent(clientId)}/consent`, { method: 'PATCH', body: JSON.stringify({ channel, status }) });
}

async function postForm(clientId, form) {
  const response = await fetch(`${API_BASE}/client-messages/${encodeURIComponent(clientId)}/send`, { method: 'POST', credentials: 'include', headers: csrfHeader(), body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The message could not be sent.');
  return result;
}

export function sendClientEmail(clientId, { subject, bodyHtml, files = [], threadId, cc = [] }) {
  const form = new FormData();
  form.append('channel', 'email');
  form.append('cc', JSON.stringify(cc));
  form.append('subject', subject);
  form.append('bodyHtml', bodyHtml);
  if (threadId) form.append('threadId', threadId);
  files.forEach((file) => form.append('attachments', file));
  return postForm(clientId, form);
}

export function sendClientText(clientId, channel, body) {
  const form = new FormData();
  form.append('channel', channel);
  form.append('body', body);
  return postForm(clientId, form);
}

export function markThreadRead(threadId, messageIds) {
  return apiFetch(`/inbox/${encodeURIComponent(threadId)}/read`, { method: 'POST', body: JSON.stringify({ messageIds }) });
}

export async function downloadAttachment(threadId, attachment) {
  const data = await apiFetch(`/inbox/${encodeURIComponent(threadId)}/attachments/${encodeURIComponent(attachment.id)}`);
  const link = document.createElement('a');
  let blobUrl;
  if (data.base64) { blobUrl = URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0))], { type: 'application/octet-stream' })); link.href = blobUrl; }
  else { link.href = data.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  link.download = data.filename; link.click();
  if (blobUrl) setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

// ---- Email from a booking or event ----
export const fetchRecordEmail = (type, id) => apiFetch(`/record-email/${type}/${encodeURIComponent(id)}`);
export const fetchRecordEmailCount = (type, id) => apiFetch(`/record-email/${type}/${encodeURIComponent(id)}/count`);

export async function sendRecordEmail(type, id, { to, cc = [], subject, bodyHtml, files = [], threadId }) {
  const form = new FormData();
  form.append('to', to);
  form.append('cc', JSON.stringify(cc));
  form.append('subject', subject);
  form.append('bodyHtml', bodyHtml);
  if (threadId) form.append('threadId', threadId);
  files.forEach((file) => form.append('attachments', file));
  const response = await fetch(`${API_BASE}/record-email/${type}/${encodeURIComponent(id)}/send`, { method: 'POST', credentials: 'include', headers: csrfHeader(), body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The email could not be sent.');
  return result;
}
