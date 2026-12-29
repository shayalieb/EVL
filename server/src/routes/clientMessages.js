import { Router } from 'express';
import { publicApiBase } from './messaging.js';
import multer from 'multer';
import { requireCsrfHeader } from '../lib/csrf.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { emailSendLimiter, requireEmailSendPermission } from '../lib/emailSendPolicy.js';
import { resolveFromHeader, sendMail, buildActionEmailHtml } from '../lib/mailer.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { sanitizeNoteHtml, noteHtmlToText } from '../lib/richNote.js';
import { clientChannelStatus, consentData, sendClientText, MessagingError, TEXT_CHANNELS } from '../lib/clientMessaging.js';

// Talking to a client: email (rich text, attachments), SMS and WhatsApp, all
// stored as inbox conversations linked to the client so replies land in the
// same place.
const router = Router();
router.use(requireAuth, asyncHandler(attachMembership), requireEmailSendPermission);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 3, fieldSize: 200000, fields: 6 } });
const textLimiter = createRateLimiter('client-text-send', { windowMs: 60 * 1000, limit: 30, keyGenerator: (req) => req.membership?.accountId || req.ip, message: { error: 'Too many messages. Please wait a moment.' } });
const MAX_MESSAGES = 200;
const MAX_EMAIL_HTML = 50000;

const can = (req, key) => !!effectivePermissions(req.membership)[key];

async function ownedClient(req, res, { manage = false } = {}) {
  if (!can(req, manage ? 'manageClients' : 'viewClients')) { res.status(403).json({ error: 'Not authorized.' }); return null; }
  const client = await prisma.client.findFirst({ where: { id: req.params.clientId, accountId: req.membership.accountId } });
  if (!client) { res.status(404).json({ error: 'Client not found.' }); return null; }
  return client;
}

router.get('/:clientId', asyncHandler(async (req, res) => {
  const client = await ownedClient(req, res);
  if (!client) return;
  const accountId = req.membership.accountId;
  const threads = await prisma.inboxThread.findMany({ where: { accountId, clientId: client.id }, orderBy: { lastMessageAt: 'desc' }, take: 100,
    include: { _count: { select: { messages: { where: { direction: 'inbound', readAt: null } } } } } });
  const messages = threads.length
    ? await prisma.inboxMessage.findMany({ where: { threadId: { in: threads.map((t) => t.id) } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MAX_MESSAGES, include: { attachments: { select: { id: true, filename: true, contentType: true, size: true } } } })
    : [];
  const userIds = [...new Set(messages.map((m) => m.sentByUserId).filter(Boolean))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
  const receivingDomain = await prisma.emailDomain.findUnique({ where: { accountId } });
  res.json({
    availability: await clientChannelStatus(accountId, client),
    canSend: can(req, 'manageClients'),
    repliesTracked: receivingDomain?.receivingStatus === 'verified' || !!process.env.RESEND_INBOUND_DOMAIN,
    threads: threads.map((t) => ({ id: t.id, channel: t.channel, subject: t.subject, contactEmail: t.contactEmail, contactPhone: t.contactPhone, archivedAt: t.archivedAt, lastMessageAt: t.lastMessageAt, unreadCount: t._count.messages })),
    messages: messages.reverse().map((m) => ({ id: m.id, threadId: m.threadId, channel: m.channel, direction: m.direction, subject: m.subject, body: m.body, fromAddress: m.fromAddress, toAddress: m.toAddress, deliveryStatus: m.deliveryStatus, loggedManually: m.loggedManually, readAt: m.readAt, createdAt: m.createdAt, sentByName: m.sentByUserId ? names.get(m.sentByUserId) || null : null, attachments: m.attachments })),
    hasMore: messages.length === MAX_MESSAGES,
  });
}));

router.patch('/:clientId/consent', asyncHandler(async (req, res) => {
  const client = await ownedClient(req, res, { manage: true });
  if (!client) return;
  const channel = req.body?.channel;
  const status = ['opted_in', 'opted_out', 'unknown'].includes(req.body?.status) ? req.body.status : null;
  if (!TEXT_CHANNELS.includes(channel) || !status) return res.status(400).json({ error: 'Choose a channel and a valid status.' });
  const updated = await prisma.client.update({ where: { id: client.id }, data: consentData(channel, status) });
  res.json({ availability: await clientChannelStatus(req.membership.accountId, updated) });
}));

router.post('/:clientId/send', requireCsrfHeader, asyncHandler(async (req, res, next) => {
  if (!await ownedClient(req, res, { manage: true })) return;
  next();
}), upload.array('attachments', 3), asyncHandler(async (req, res, next) => {
  const channel = req.body?.channel;
  const limiter = channel === 'email' ? emailSendLimiter : textLimiter;
  limiter(req, res, next);
}), asyncHandler(async (req, res) => {
  const client = await prisma.client.findFirst({ where: { id: req.params.clientId, accountId: req.membership.accountId } });
  const accountId = req.membership.accountId;
  const channel = req.body?.channel;

  if (TEXT_CHANNELS.includes(channel)) {
    const publicBase = publicApiBase(req);
    try {
      const message = await sendClientText({ accountId, userId: req.session.userId, client, channel, body: req.body?.body, publicBase });
      return res.status(201).json({ message: { id: message.id, channel, deliveryStatus: message.deliveryStatus, createdAt: message.createdAt } });
    } catch (error) {
      if (error instanceof MessagingError) return res.status(error.status).json({ error: error.message, code: error.code });
      throw error;
    }
  }
  if (channel !== 'email') return res.status(400).json({ error: 'Choose email, SMS or WhatsApp.' });

  const to = normalizeValidEmail(client.email);
  if (!to) return res.status(400).json({ error: 'This client needs a valid email address first.' });
  const cc = [];
  for (const entry of (() => { try { const v = JSON.parse(req.body?.cc || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })()) {
    const email = normalizeValidEmail(String(entry || '').trim());
    if (!email) return res.status(400).json({ error: `“${String(entry).slice(0, 80)}” is not a valid CC email address.` });
    if (email !== to && !cc.includes(email)) cc.push(email);
  }
  if (cc.length > 10) return res.status(400).json({ error: 'You can copy at most 10 people.' });
  const subject = String(req.body?.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
  if (!subject) return res.status(400).json({ error: 'Enter a subject.' });
  const rawHtml = String(req.body?.bodyHtml || '');
  if (rawHtml.length > MAX_EMAIL_HTML * 2) return res.status(400).json({ error: 'That message is too long.' });
  const bodyHtml = sanitizeNoteHtml(rawHtml);
  if (!noteHtmlToText(bodyHtml) || bodyHtml.length > MAX_EMAIL_HTML) return res.status(400).json({ error: `Enter a message of at most ${MAX_EMAIL_HTML.toLocaleString()} characters.` });
  let threadId = null;
  if (req.body?.threadId) {
    const thread = await prisma.inboxThread.findFirst({ where: { id: String(req.body.threadId), accountId, clientId: client.id, channel: 'email' } });
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });
    if (thread.contactEmail !== to) return res.status(409).json({ error: 'This client\'s email address has changed since that conversation started. Start a new email instead.' });
    threadId = thread.id;
  }
  const accountData = await prisma.accountData.findUnique({ where: { accountId } });
  const businessInfo = accountData?.data?.businessInfo || {};
  const from = await resolveFromHeader({ accountId, fromName: businessInfo.name, localPart: 'hello' });
  const files = req.files || [];
  const result = await sendMail({
    from, to, cc, subject,
    html: buildActionEmailHtml({ businessInfo, bodyHtml }),
    attachments: files.map((f) => ({ filename: f.originalname, content: f.buffer, contentType: f.mimetype })),
    tracking: { accountId, sentByUserId: req.session.userId, cc, ...(threadId ? { threadId } : {}), body: bodyHtml, storedAttachments: files.map((f) => ({ filename: f.originalname, contentType: f.mimetype, size: f.size, data: f.buffer })) },
  });
  // The thread is matched to a client by address; when several clients share an
  // address that match is ambiguous, so pin it to the client being written to.
  if (result.inboxThreadId) {
    await prisma.inboxThread.updateMany({ where: { id: result.inboxThreadId, accountId }, data: { clientId: client.id } });
  }
  res.status(201).json({ ok: true, threadId: result.inboxThreadId || null, replyTrackingActive: !!result.replyTrackingActive });
}));

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Attach at most 3 files, up to 5 MB each.' });
  next(error);
});
export default router;
