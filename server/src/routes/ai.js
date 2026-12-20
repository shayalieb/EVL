import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireVertical } from '../lib/verticals.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { brandingForGroupId } from '../lib/groupBranding.js';
import { AiError } from '../lib/ai.js';
import { readInquiry, draftReply, buildSetLists, buildRunOfShow, reviewSettlement, summarizeBriefing } from '../lib/aiFeatures.js';
import { buildBriefing } from '../lib/briefing.js';
import { suggestStaff } from '../lib/staffing.js';
import { loadSettlement } from './settlements.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

const perAccount = (name, windowMs, limit, error) => createRateLimiter(name, { windowMs, limit, keyGenerator: (req) => req.membership.accountId, message: { error } });
// Every model call costs money, so each account has a short-term and a daily allowance.
const spend = [
  perAccount('ai-minute', 60 * 1000, 10, 'Too many AI requests. Wait a moment and try again.'),
  perAccount('ai-day', 24 * 60 * 60 * 1000, Number(process.env.AI_DAILY_LIMIT) || 100, "This account has used today's AI allowance. It resets within 24 hours."),
];

const allow = (...needed) => (req, res, next) => {
  const permissions = effectivePermissions(req.membership);
  return needed.every((permission) => permissions[permission]) ? next() : res.status(403).json({ error: 'Not authorized.' });
};

const handle = (work) => asyncHandler(async (req, res) => {
  try {
    res.json(await work(req, res));
  } catch (error) {
    if (error instanceof AiError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});
const fail = (status, message) => { throw new AiError(message, status); };
const dataOf = async (accountId) => (await prisma.accountData.findUnique({ where: { accountId }, select: { data: true } }))?.data || {};
const findEvent = async (req, id) => (await prisma.event.findFirst({ where: { id: String(id || ''), accountId: req.membership.accountId, deletedAt: null } })) || fail(404, 'Event not found.');
const plain = (html) => String(html || '').replace(/<(br|\/p|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

router.post('/inquiry', allow('manageBookings'), spend, handle(async (req) => {
  const text = String(req.body?.text || '').trim();
  if (!text) fail(400, 'Paste the inquiry first.');
  const { accountId } = req.membership;
  const account = await dataOf(accountId);
  const fields = await readInquiry({ text, eventTypes: account.eventTypes || [], today: new Date().toISOString().slice(0, 10) });
  const match = fields.email
    ? await prisma.client.findFirst({ where: { accountId, email: { equals: fields.email, mode: 'insensitive' } }, select: { id: true, firstName: true, lastName: true } })
    : (fields.clientFirstName && fields.clientLastName
      ? await prisma.client.findFirst({ where: { accountId, firstName: { equals: fields.clientFirstName, mode: 'insensitive' }, lastName: { equals: fields.clientLastName, mode: 'insensitive' } }, select: { id: true, firstName: true, lastName: true } })
      : null);
  return { fields, client: match };
}));

router.post('/reply', allow('manageBookings'), spend, handle(async (req) => {
  const { accountId } = req.membership;
  const { type, id, threadId, instruction } = req.body || {};
  if (!['booking', 'event'].includes(type)) fail(400, 'Choose a booking or event.');
  const where = { id: String(id || ''), accountId, deletedAt: null };
  const record = type === 'booking' ? await prisma.booking.findFirst({ where }) : await prisma.event.findFirst({ where });
  if (!record) fail(404, 'Record not found.');
  const booking = type === 'booking' ? record : await prisma.booking.findFirst({ where: { accountId, convertedEventId: record.id, deletedAt: null } });
  const [client, contract, invoices, account, threads] = await Promise.all([
    record.clientId ? prisma.client.findFirst({ where: { id: record.clientId, accountId } }) : null,
    booking ? prisma.contract.findFirst({ where: { accountId, bookingId: booking.id }, orderBy: { createdAt: 'desc' } }) : null,
    booking ? prisma.invoice.findMany({ where: { accountId, bookingId: booking.id, status: { not: 'void' } } }) : [],
    dataOf(accountId),
    prisma.inboxThread.findMany({
      where: { accountId, channel: 'email', ...(threadId ? { id: String(threadId) } : {}), OR: [type === 'booking' ? { bookingId: record.id } : { eventId: record.id }, ...(booking && type === 'event' ? [{ bookingId: booking.id }] : [])] },
      orderBy: { lastMessageAt: 'desc' }, take: 3, include: { messages: { orderBy: { createdAt: 'desc' }, take: 8 } },
    }),
  ]);
  const venue = record.venue || {};
  const facts = [
    `Client: ${client ? `${client.firstName} ${client.lastName}` : 'unknown'}`,
    `Event: ${record.eventName || record.name || 'untitled'} (${record.eventType || 'type unknown'})`,
    `Date: ${record.eventDate || 'not set'}`,
    record.guestCount ? `Guests: ${record.guestCount}` : '',
    venue.name ? `Venue: ${venue.name}` : '',
    record.startTime ? `Time: ${record.startTime} to ${record.endTime || '?'}` : '',
    booking?.depositAmount ? `Deposit: $${booking.depositAmount}, ${booking.depositPaid ? 'paid' : `not paid${booking.depositDueDate ? `, due ${booking.depositDueDate}` : ''}`}` : '',
    booking ? `Proposal: ${booking.proposal?.sentAt ? 'sent' : 'not sent'}` : '',
    contract ? `Contract: ${contract.status}` : 'Contract: none sent',
    ...invoices.map((invoice) => `Invoice #${invoice.displayNumber}: ${invoice.status}${invoice.dueDate ? `, due ${invoice.dueDate.toISOString().slice(0, 10)}` : ''}`),
  ].filter(Boolean).join('\n');
  const thread = threads.flatMap((item) => item.messages).sort((a, b) => a.createdAt - b.createdAt).slice(-8)
    .map((message) => `${message.direction === 'inbound' ? 'Client' : 'Us'}: ${message.subject}\n${plain(message.body).slice(0, 1500)}`).join('\n---\n');
  const business = await brandingForGroupId(accountId, record.groupId, account.businessInfo);
  return draftReply({ facts, thread, instruction, businessName: business?.name });
}));

router.post('/set-list', requireVertical('band_orchestra'), allow('manageEvents'), spend, handle(async (req) => {
  const { accountId } = req.membership;
  const event = await findEvent(req, req.body?.eventId);
  const library = await prisma.setListLibraryItem.findMany({ where: { accountId }, orderBy: { updatedAt: 'desc' }, take: 200 });
  const songs = new Map();
  for (const entry of library) {
    for (const song of entry.items || []) {
      const key = String(song.songTitle || '').trim().toLowerCase();
      if (key && !songs.has(key) && songs.size < 800) songs.set(key, { songTitle: song.songTitle, description: song.description || '', link: song.link || '', sheetLink: song.sheetLink || '', documentId: song.documentId || null });
    }
  }
  if (!songs.size) fail(400, 'Your set list library has no songs yet. Add some under Set Lists first.');
  return buildSetLists({
    songs: [...songs.values()],
    eventDetails: [event.name, event.eventType, event.eventNote].filter(Boolean).join(', ').slice(0, 1500),
    requests: JSON.stringify(event.requests || []),
    doNotPlay: String(req.body?.doNotPlay || ''),
    sets: Math.min(5, Math.max(1, Number(req.body?.sets) || 2)),
    minutes: Math.min(120, Math.max(15, Number(req.body?.minutes) || 45)),
  });
}));

router.post('/run-of-show', requireVertical('band_orchestra'), allow('manageEvents'), spend, handle(async (req) => {
  const event = await findEvent(req, req.body?.eventId);
  const venue = event.venue || {};
  const eventDetails = [
    `Event: ${event.name || ''} (${event.eventType || 'type unknown'}) on ${event.eventDate || 'date unknown'}`,
    `Start: ${event.startTime || 'unknown'}  End: ${event.endTime || 'unknown'}`,
    event.guestCount ? `Guests: ${event.guestCount}` : '',
    venue.name ? `Venue: ${venue.name}. Load in: ${venue.loadInInfo || 'no notes'}` : '',
    event.eventNote ? `Notes: ${event.eventNote}` : '',
    (event.setLists || []).length ? `Sets: ${event.setLists.map((set) => `${set.name} (${set.items?.length || 0} songs)`).join(', ')}` : '',
  ].filter(Boolean).join('\n');
  return { items: await buildRunOfShow({ eventDetails, instruction: req.body?.instruction }) };
}));

router.post('/settlement-check', allow('closeOutGigs'), spend, handle(async (req) => {
  const loaded = await loadSettlement(req.membership.accountId, String(req.body?.eventId || ''));
  if (!loaded) fail(404, 'Event not found.');
  const context = [loaded.event.name, loaded.event.eventType, loaded.event.eventNote, loaded.event.venue?.name, loaded.record?.note].filter(Boolean).join('\n');
  return { findings: await reviewSettlement({ figures: loaded.figures, context }) };
}));

router.get('/briefing', handle(async (req) => ({ items: await buildBriefing({ accountId: req.membership.accountId, permissions: effectivePermissions(req.membership) }) })));

router.post('/briefing/summary', spend, handle(async (req) => {
  const items = await buildBriefing({ accountId: req.membership.accountId, permissions: effectivePermissions(req.membership) });
  return { summary: items.length ? await summarizeBriefing({ items }) : 'Nothing needs your attention right now.' };
}));

router.get('/staffing/:eventId', allow('manageEvents', 'viewContractors'), handle(async (req) => {
  const { accountId } = req.membership;
  const event = await findEvent(req, req.params.eventId);
  const [events, contractors, account] = await Promise.all([
    prisma.event.findMany({ where: { accountId, deletedAt: null }, select: { id: true, name: true, eventDate: true, contractorBookings: true }, orderBy: { createdAt: 'desc' }, take: 1000 }),
    prisma.contractor.findMany({ where: { accountId } }),
    dataOf(accountId),
  ]);
  return suggestStaff({ event, events, contractors, statuses: account.inquiryStatuses || [], role: String(req.query.role || '') });
}));

export default router;
