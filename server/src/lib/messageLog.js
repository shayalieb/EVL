import { prisma } from './prisma.js';
import { normalizeE164 } from './phoneNumber.js';
import { plainEmailHtml } from './inboxContent.js';
import { TEXT_CHANNELS, TEXT_MAX_LENGTH, MessagingError } from './clientMessaging.js';

// A text or WhatsApp message the person sent or received on their own phone, recorded in
// GigWorks by hand. It uses the same inbox threads as everything else, so it shows up next
// to the person's emails, and it is marked so nobody mistakes it for a provider-tracked
// message (there is no delivery status). Nothing is sent, and nothing is read from the phone.

const MAX_AGE_MS = 5 * 365 * 24 * 60 * 60 * 1000;
const SUBJECTS = { sms: 'Texts from your phone', whatsapp: 'WhatsApp from your phone' };

function parseWhen(value) {
  if (value === undefined || value === null || value === '') return new Date();
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) throw new MessagingError('That date is not valid.', 400, 'BAD_DATE');
  if (when.getTime() > Date.now() + 5 * 60 * 1000) throw new MessagingError('A message cannot be dated in the future.', 400, 'FUTURE');
  if (Date.now() - when.getTime() > MAX_AGE_MS) throw new MessagingError('That date is too far in the past.', 400, 'TOO_OLD');
  return when;
}

export async function logPhoneMessage({ accountId, userId, channel, direction, body, occurredAt, clientId, contractorId, bookingId, eventId }) {
  if (!TEXT_CHANNELS.includes(channel)) throw new MessagingError('Choose text or WhatsApp.', 400, 'BAD_CHANNEL');
  if (!['outbound', 'inbound'].includes(direction)) throw new MessagingError('Say whether you sent it or received it.', 400, 'BAD_DIRECTION');
  const text = String(body || '').trim();
  if (!text) throw new MessagingError('Enter the message.', 400, 'EMPTY');
  if (text.length > TEXT_MAX_LENGTH) throw new MessagingError(`Messages are limited to ${TEXT_MAX_LENGTH.toLocaleString()} characters.`, 400, 'TOO_LONG');
  if (Boolean(clientId) === Boolean(contractorId)) throw new MessagingError('Choose one client or one contractor.', 400, 'BAD_PERSON');
  const when = parseWhen(occurredAt);

  const person = clientId
    ? await prisma.client.findFirst({ where: { id: String(clientId), accountId } })
    : await prisma.contractor.findFirst({ where: { id: String(contractorId), accountId } });
  if (!person) throw new MessagingError('That person was not found.', 404, 'NOT_FOUND');
  const phone = normalizeE164(person.phone);
  if (!phone) throw new MessagingError('Add a phone number to this person first.', 409, 'NO_PHONE');

  // Booking and event ids are loose references, so confirm they belong to this account.
  if (bookingId && !await prisma.booking.findFirst({ where: { id: String(bookingId), accountId }, select: { id: true } })) throw new MessagingError('That booking was not found.', 404, 'NOT_FOUND');
  if (eventId && !await prisma.event.findFirst({ where: { id: String(eventId), accountId }, select: { id: true } })) throw new MessagingError('That event was not found.', 404, 'NOT_FOUND');

  const link = clientId ? { clientId: person.id } : { contractorId: person.id };
  const context = { bookingId: bookingId ? String(bookingId) : null, eventId: eventId ? String(eventId) : null };
  let thread = await prisma.inboxThread.findFirst({ where: { accountId, channel, contactPhone: phone, ...link, ...context } });
  if (!thread) thread = await prisma.inboxThread.create({ data: { accountId, channel, contactEmail: '', contactPhone: phone, subject: SUBJECTS[channel], ...link, ...context } });

  const outbound = direction === 'outbound';
  const message = await prisma.inboxMessage.create({ data: {
    threadId: thread.id, direction, channel, sentByUserId: outbound ? userId : null,
    fromAddress: outbound ? 'Your phone' : phone, toAddress: outbound ? phone : 'Your phone',
    subject: thread.subject, body: plainEmailHtml(text), deliveryStatus: outbound ? 'sent' : 'received',
    loggedManually: true, readAt: new Date(), createdAt: when,
  } });
  if (when > thread.lastMessageAt || thread.createdAt === thread.lastMessageAt) await prisma.inboxThread.update({ where: { id: thread.id }, data: { lastMessageAt: when, archivedAt: null } });
  return { message, thread };
}
