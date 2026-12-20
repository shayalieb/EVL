import { Router } from 'express';
import multer from 'multer';
import { requireCsrfHeader } from '../lib/csrf.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { emailSendLimiter } from '../lib/emailSendPolicy.js';
import { resolveFromHeader, sendMail, buildActionEmailHtml } from '../lib/mailer.js';
import { brandingForGroupId } from '../lib/groupBranding.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { sanitizeNoteHtml, noteHtmlToText } from '../lib/richNote.js';

// Email from the booking or event you are working on. Conversations are inbox
// threads tagged with that record, so they also show in the shared Inbox and
// replies land back on the record.
const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 3, fieldSize: 200000, fields: 8 } });
const TYPES = { booking: { view: 'viewBookings', manage: 'manageBookings' }, event: { view: 'viewEvents', manage: 'manageEvents' } };
const MAX_CC = 10;
const MAX_EMAIL_HTML = 50000;
const MAX_MESSAGES = 200;
const can = (req, key) => !!effectivePermissions(req.membership)[key];
const nameOf = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim();

async function loadRecord(req, res, { manage = false } = {}) {
  const cfg = TYPES[req.params.type];
  if (!cfg) { res.status(404).json({ error: 'Record not found.' }); return null; }
  if (!can(req, manage ? cfg.manage : cfg.view)) { res.status(403).json({ error: 'Not authorized.' }); return null; }
  const where = { id: req.params.id, accountId: req.membership.accountId };
  const record = req.params.type === 'booking'
    ? await prisma.booking.findFirst({ where, select: { id: true, eventName: true, clientId: true, groupId: true } })
    : await prisma.event.findFirst({ where, select: { id: true, name: true, clientId: true, contactEmail: true, contractorBookings: true, groupId: true } });
  if (!record) { res.status(404).json({ error: 'Record not found.' }); return null; }
  return record;
}

// Thread filter for this record. An event also shows mail from the booking it came from.
async function threadWhere(req, record) {
  const accountId = req.membership.accountId;
  if (req.params.type === 'booking') return { accountId, channel: 'email', bookingId: record.id };
  const sources = can(req, 'viewBookings') ? await prisma.booking.findMany({ where: { accountId, convertedEventId: record.id, deletedAt: null }, select: { id: true } }) : [];
  return { accountId, channel: 'email', OR: [{ eventId: record.id }, ...(sources.length ? [{ bookingId: { in: sources.map((s) => s.id) } }] : [])] };
}

// People this record's mail usually goes to; the person at the desk picks or types others.
async function suggestionsFor(req, record) {
  const accountId = req.membership.accountId;
  const out = [];
  const add = (email, label, kind) => { const e = normalizeValidEmail(email); if (e && !out.some((o) => o.email === e)) out.push({ email: e, label, kind }); };
  if (record.clientId && can(req, 'viewClients')) {
    const [client, contacts] = await Promise.all([
      prisma.client.findFirst({ where: { id: record.clientId, accountId }, select: { firstName: true, lastName: true, email: true } }),
      prisma.clientContact.findMany({ where: { clientId: record.clientId, accountId }, select: { name: true, email: true, role: true }, take: 25 }),
    ]);
    if (client) add(client.email, nameOf(client), 'client');
    contacts.forEach((c) => add(c.email, c.name, 'client contact'));
  }
  if (req.params.type === 'event') {
    add(record.contactEmail, 'Event contact', 'event contact');
    const ids = [...new Set((Array.isArray(record.contractorBookings) ? record.contractorBookings : []).map((b) => b?.contractorId).filter((v) => typeof v === 'string'))];
    if (ids.length && can(req, 'viewContractors')) {
      const contractors = await prisma.contractor.findMany({ where: { accountId, id: { in: ids } }, select: { firstName: true, lastName: true, email: true } });
      contractors.forEach((c) => add(c.email, nameOf(c), 'contractor'));
    }
  }
  return out;
}

router.get('/:type/:id/count', asyncHandler(async (req, res) => {
  const record = await loadRecord(req, res);
  if (!record) return;
  const where = await threadWhere(req, record);
  const [total, unread] = await Promise.all([
    prisma.inboxMessage.count({ where: { thread: where } }),
    prisma.inboxMessage.count({ where: { thread: where, direction: 'inbound', readAt: null } }),
  ]);
  res.json({ total, unread });
}));

router.get('/:type/:id', asyncHandler(async (req, res) => {
  const record = await loadRecord(req, res);
  if (!record) return;
  const accountId = req.membership.accountId;
  const threads = await prisma.inboxThread.findMany({ where: await threadWhere(req, record), orderBy: { lastMessageAt: 'desc' }, take: 100, select: { id: true, subject: true, contactEmail: true, lastMessageAt: true } });
  const messages = threads.length
    ? await prisma.inboxMessage.findMany({ where: { threadId: { in: threads.map((t) => t.id) } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MAX_MESSAGES, include: { attachments: { select: { id: true, filename: true, contentType: true, size: true } } } })
    : [];
  const userIds = [...new Set(messages.map((m) => m.sentByUserId).filter(Boolean))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const names = new Map(users.map((u) => [u.id, nameOf(u)]));
  const domain = await prisma.emailDomain.findUnique({ where: { accountId } });
  res.json({
    canSend: can(req, TYPES[req.params.type].manage) && can(req, 'manageBookings'),
    repliesTracked: domain?.receivingStatus === 'verified' || !!process.env.RESEND_INBOUND_DOMAIN,
    suggestions: await suggestionsFor(req, record),
    defaultSubject: (req.params.type === 'booking' ? record.eventName : record.name) || '',
    threads,
    hasMore: messages.length === MAX_MESSAGES,
    messages: messages.reverse().map((m) => ({ id: m.id, threadId: m.threadId, direction: m.direction, subject: m.subject, body: m.body, fromAddress: m.fromAddress, toAddress: m.toAddress, ccAddresses: m.ccAddresses, deliveryStatus: m.deliveryStatus, readAt: m.readAt, aiIntent: m.aiIntent, aiSummary: m.aiSummary, createdAt: m.createdAt, sentByName: m.sentByUserId ? names.get(m.sentByUserId) || null : null, attachments: m.attachments })),
  });
}));

function parseAddresses(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return value.split(/[,;\s]+/); }
}

router.post('/:type/:id/send', requireCsrfHeader, asyncHandler(async (req, res, next) => {
  if (!await loadRecord(req, res, { manage: true })) return;
  if (!can(req, 'manageBookings')) return res.status(403).json({ error: 'Not authorized.' });
  next();
}), upload.array('attachments', 3), emailSendLimiter, asyncHandler(async (req, res) => {
  const record = await loadRecord(req, res, { manage: true });
  if (!record) return;
  const accountId = req.membership.accountId;
  const to = normalizeValidEmail(req.body?.to);
  if (!to) return res.status(400).json({ error: 'Enter a valid recipient email address.' });
  const rawCc = parseAddresses(req.body?.cc).map((v) => String(v || '').trim()).filter(Boolean);
  const cc = [];
  for (const entry of rawCc) {
    const email = normalizeValidEmail(entry);
    if (!email) return res.status(400).json({ error: `“${entry.slice(0, 80)}” is not a valid CC email address.` });
    if (email !== to && !cc.includes(email)) cc.push(email);
  }
  if (cc.length > MAX_CC) return res.status(400).json({ error: `You can copy at most ${MAX_CC} people.` });
  const subject = String(req.body?.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
  if (!subject) return res.status(400).json({ error: 'Enter a subject.' });
  const rawHtml = String(req.body?.bodyHtml || '');
  if (rawHtml.length > MAX_EMAIL_HTML * 2) return res.status(400).json({ error: 'That message is too long.' });
  const bodyHtml = sanitizeNoteHtml(rawHtml);
  if (!noteHtmlToText(bodyHtml) || bodyHtml.length > MAX_EMAIL_HTML) return res.status(400).json({ error: `Enter a message of at most ${MAX_EMAIL_HTML.toLocaleString()} characters.` });
  let threadId = null;
  if (req.body?.threadId) {
    const thread = await prisma.inboxThread.findFirst({ where: { id: String(req.body.threadId), ...(await threadWhere(req, record)) }, select: { id: true } });
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });
    threadId = thread.id;
  }
  const accountData = await prisma.accountData.findUnique({ where: { accountId } });
  const businessInfo = await brandingForGroupId(accountId, record.groupId, accountData?.data?.businessInfo);
  const from = await resolveFromHeader({ accountId, fromName: businessInfo.name, localPart: 'hello' });
  const files = req.files || [];
  const tracking = { accountId, sentByUserId: req.session.userId, anyRecipient: true, cc, ...(threadId ? { threadId } : req.params.type === 'booking' ? { bookingId: record.id } : { eventId: record.id }),
    body: bodyHtml, storedAttachments: files.map((f) => ({ filename: f.originalname, contentType: f.mimetype, size: f.size, data: f.buffer })) };
  const result = await sendMail({
    from, to, cc, subject,
    html: buildActionEmailHtml({ businessInfo, bodyHtml }),
    attachments: files.map((f) => ({ filename: f.originalname, content: f.buffer, contentType: f.mimetype })),
    tracking,
  });
  // Pin a new conversation to this record (and its client) even if address matching found nothing.
  if (result.inboxThreadId && !threadId) {
    await prisma.inboxThread.updateMany({ where: { id: result.inboxThreadId, accountId, ...(req.params.type === 'booking' ? { bookingId: null } : { eventId: null }) }, data: req.params.type === 'booking' ? { bookingId: record.id } : { eventId: record.id } });
  }
  res.status(201).json({ ok: true, threadId: result.inboxThreadId || threadId, replyTrackingActive: !!result.replyTrackingActive });
}));

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Attach at most 3 files, up to 5 MB each.' });
  next(error);
});
export default router;
