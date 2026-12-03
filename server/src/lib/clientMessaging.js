import { prisma } from './prisma.js';
import { normalizeE164, displayPhone } from './phoneNumber.js';
import { plainEmailHtml } from './inboxContent.js';
import { raiseUnreadReminder } from './inboxNotify.js';
import { sendSms, sendWhatsApp, smsProviderConfigured } from './twilioSms.js';

export const TEXT_CHANNELS = ['sms', 'whatsapp'];
export const TEXT_MAX_LENGTH = 1600;
// WhatsApp only allows free-form messages for 24 hours after the customer last wrote.
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const TWILIO_STATUS = { accepted: 'queued', queued: 'queued', sending: 'queued', sent: 'sent', delivered: 'delivered', read: 'delivered', undelivered: 'failed', failed: 'failed', received: 'received' };
const STOP_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);
const START_WORDS = new Set(['START', 'UNSTOP', 'YES']);

export class MessagingError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

const consentField = (channel) => (channel === 'sms' ? 'smsConsentStatus' : 'whatsappConsentStatus');

export function consentData(channel, status) {
  const prefix = channel === 'sms' ? 'sms' : 'whatsapp';
  return {
    [`${prefix}ConsentStatus`]: status,
    [`${prefix}ConsentedAt`]: status === 'opted_in' ? new Date() : null,
    [`${prefix}OptedOutAt`]: status === 'opted_out' ? new Date() : null,
  };
}

async function lastWhatsAppInbound(accountId, clientId) {
  const message = await prisma.inboxMessage.findFirst({
    where: { direction: 'inbound', channel: 'whatsapp', thread: { accountId, clientId } },
    orderBy: { createdAt: 'desc' }, select: { createdAt: true },
  });
  return message?.createdAt || null;
}

// What can be sent to this client right now, and if not, why not. The UI shows
// the reason; sendClientText enforces the same rules.
export async function clientChannelStatus(accountId, client) {
  const [profile, lastInbound] = await Promise.all([
    prisma.messagingProfile.findUnique({ where: { accountId } }),
    lastWhatsAppInbound(accountId, client.id),
  ]);
  const phone = normalizeE164(client.phone);
  const numberActive = profile?.status === 'active' && !!profile.phoneNumber;
  const limitReached = !!(profile?.monthlyMessageLimit && profile.currentPeriodCount >= profile.monthlyMessageLimit);
  const textStatus = (channel, providerReady, consent) => {
    if (!phone) return { ready: false, reason: 'no_phone' };
    if (!smsProviderConfigured()) return { ready: false, reason: 'provider_not_configured' };
    if (!providerReady) return { ready: false, reason: channel === 'sms' ? 'number_not_active' : 'sender_not_set' };
    if (consent === 'opted_out') return { ready: false, reason: 'opted_out' };
    if (consent !== 'opted_in') return { ready: false, reason: 'consent_required' };
    if (limitReached) return { ready: false, reason: 'limit_reached' };
    return { ready: true, reason: null };
  };
  const windowUntil = lastInbound ? new Date(lastInbound.getTime() + WHATSAPP_WINDOW_MS) : null;
  const whatsapp = textStatus('whatsapp', !!profile?.whatsappSender, client.whatsappConsentStatus);
  if (whatsapp.ready && (!windowUntil || windowUntil < new Date())) { whatsapp.ready = false; whatsapp.reason = 'window_closed'; }
  return {
    email: client.email ? { ready: true, reason: null, address: client.email } : { ready: false, reason: 'no_email', address: null },
    sms: { ...textStatus('sms', numberActive, client.smsConsentStatus), consent: client.smsConsentStatus, phone, phoneDisplay: displayPhone(phone), from: profile?.phoneNumber ? displayPhone(profile.phoneNumber) : null },
    whatsapp: { ...whatsapp, consent: client.whatsappConsentStatus, phone, phoneDisplay: displayPhone(phone), windowUntil },
  };
}

export async function ensureTextThread(accountId, client, channel, phone) {
  const existing = await prisma.inboxThread.findFirst({ where: { accountId, clientId: client.id, channel, contactPhone: phone } });
  if (existing) return existing;
  return prisma.inboxThread.create({ data: {
    accountId, clientId: client.id, channel, contactEmail: '', contactPhone: phone,
    subject: channel === 'sms' ? 'Text messages' : 'WhatsApp',
  } });
}

// Sends one text or WhatsApp message to a client and records it in the inbox.
export async function sendClientText({ accountId, userId, client, channel, body, publicBase }) {
  if (!TEXT_CHANNELS.includes(channel)) throw new MessagingError('Unknown channel.', 400, 'BAD_CHANNEL');
  const text = String(body || '').trim();
  if (!text) throw new MessagingError('Enter a message.', 400, 'EMPTY');
  if (text.length > TEXT_MAX_LENGTH) throw new MessagingError(`Messages are limited to ${TEXT_MAX_LENGTH.toLocaleString()} characters.`, 400, 'TOO_LONG');
  const status = (await clientChannelStatus(accountId, client))[channel];
  const messages = {
    no_phone: 'This client needs a valid phone number first.',
    provider_not_configured: 'Text messaging is not set up on this server yet.',
    number_not_active: 'Activate your dedicated Gigworks number before sending texts.',
    sender_not_set: 'A WhatsApp sender has not been connected to your account yet.',
    opted_out: `This client has opted out of ${channel === 'sms' ? 'text messages' : 'WhatsApp messages'}.`,
    consent_required: `Record this client's permission to receive ${channel === 'sms' ? 'texts' : 'WhatsApp messages'} first.`,
    limit_reached: 'This account has reached its monthly message allowance.',
    window_closed: 'WhatsApp only allows free-form replies within 24 hours of the client\'s last message. Ask them to message you first, or email them.',
  };
  if (!status.ready) throw new MessagingError(messages[status.reason] || 'This message cannot be sent.', 409, `${channel.toUpperCase()}_${String(status.reason).toUpperCase()}`);

  const profile = await prisma.messagingProfile.findUnique({ where: { accountId } });
  const from = channel === 'sms' ? profile.phoneNumber : profile.whatsappSender;
  const to = status.phone;
  const thread = await ensureTextThread(accountId, client, channel, to);
  const message = await prisma.inboxMessage.create({ data: {
    threadId: thread.id, direction: 'outbound', channel, sentByUserId: userId, fromAddress: from, toAddress: to,
    subject: thread.subject, body: plainEmailHtml(text), deliveryStatus: 'queued', readAt: new Date(),
  } });
  try {
    const send = channel === 'sms' ? sendSms : sendWhatsApp;
    const sent = await send({ from, to, body: text, messagingServiceSid: profile.messagingServiceSid, statusCallback: `${publicBase}/api/webhooks/twilio/${channel}/status` });
    return await prisma.$transaction(async (tx) => {
      const saved = await tx.inboxMessage.update({ where: { id: message.id }, data: { providerMessageId: sent.id, deliveryStatus: TWILIO_STATUS[sent.status] || 'queued' } });
      await tx.inboxThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date(), archivedAt: null } });
      await tx.messagingProfile.update({ where: { id: profile.id }, data: { currentPeriodCount: { increment: 1 } } });
      return saved;
    });
  } catch (error) {
    await prisma.inboxMessage.update({ where: { id: message.id }, data: { deliveryStatus: 'failed' } });
    throw error;
  }
}

// An inbound text/WhatsApp from a client's phone number. Returns null when the
// number does not belong to a client of this account.
export async function recordInboundClientText({ accountId, profileId, channel, from, to, body, providerMessageId }) {
  const digits = from.replace(/\D/g, '');
  const candidates = await prisma.client.findMany({ where: { accountId, phoneNormalized: { endsWith: digits.slice(-10) } } });
  const matches = candidates.filter((c) => normalizeE164(c.phone) === from);
  if (!matches.length) return null;
  let client = matches[0];
  if (matches.length > 1) {
    const recent = await prisma.inboxThread.findFirst({ where: { accountId, channel, contactPhone: from, clientId: { in: matches.map((m) => m.id) } }, orderBy: { lastMessageAt: 'desc' } });
    client = matches.find((m) => m.id === recent?.clientId) || client;
  }
  const keyword = body.trim().toUpperCase();
  if (STOP_WORDS.has(keyword)) await prisma.client.update({ where: { id: client.id }, data: consentData(channel, 'opted_out') });
  else if (START_WORDS.has(keyword) && client[consentField(channel)] === 'opted_out') await prisma.client.update({ where: { id: client.id }, data: consentData(channel, 'opted_in') });
  const thread = await ensureTextThread(accountId, client, channel, from);
  try {
    await prisma.$transaction([
      prisma.inboxMessage.create({ data: { threadId: thread.id, direction: 'inbound', channel, fromAddress: from, toAddress: to, subject: thread.subject, body: plainEmailHtml(body), providerMessageId, deliveryStatus: 'received' } }),
      prisma.inboxThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date(), archivedAt: null } }),
      prisma.messagingProfile.update({ where: { id: profileId }, data: { currentPeriodCount: { increment: 1 } } }),
    ]);
  } catch (error) { if (error.code === 'P2002') return { clientId: client.id }; throw error; }
  await raiseUnreadReminder(thread, { from: `${client.firstName} ${client.lastName}`.trim() || from, channel }).catch((error) => console.error('Could not raise inbox notification:', error));
  return { clientId: client.id };
}
