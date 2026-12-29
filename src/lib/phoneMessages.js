import { apiFetch } from '../context/AuthContext';

// Record a text or WhatsApp message that was sent or received on the person's own phone.
// `person` is { clientId } or { contractorId }; optional bookingId/eventId tie it to a gig.
export function logPhoneMessage({ channel, direction, body, occurredAt, bookingId, eventId, ...person }) {
  return apiFetch('/message-log', { method: 'POST', body: JSON.stringify({ channel, direction, body, occurredAt, bookingId, eventId, ...person }) });
}
