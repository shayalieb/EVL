import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { resolveFromHeader, resolveReplyDomain, sendMail, buildActionEmailHtml, buildInlineImageAttachments, buildPdfAttachments } from '../lib/mailer.js';
import { downloadFileBuffer } from '../lib/fileStorage.js';
import { emailSendLimiter, requireEmailSendPermission } from '../lib/emailSendPolicy.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { generateToken, hashToken } from '../lib/resetToken.js';
import { statusBucket } from '../lib/inquiryStatusBucket.js';
import { hasContractorConfirmationButton, renderContractorConfirmationButton } from '../lib/contractorConfirmationButton.js';
import { brandingForGroupId, groupIdForRecord } from '../lib/groupBranding.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

async function resolveCommunicationParticipants(accountId, eventId, contractorId) {
  const [event, contractor] = await Promise.all([
    prisma.event.findFirst({ where: { id: eventId, accountId, deletedAt: null }, select: { id: true } }),
    prisma.contractor.findFirst({ where: { id: contractorId, accountId }, select: { id: true, email: true } }),
  ]);
  if (!event) return { error: 'Event not found.' };
  if (!contractor) return { error: 'Contractor not found.' };
  const contractorEmail = normalizeValidEmail(contractor.email);
  if (!contractorEmail) return { error: 'This contractor needs a valid email address before communication can be recorded or sent.' };
  return { contractorEmail };
}

function serializeMessage(m) {
  return {
    id: m.id,
    direction: m.direction,
    channel: m.channel,
    fromAddress: m.fromAddress,
    toAddress: m.toAddress,
    subject: m.subject,
    body: m.body,
    templateId: m.templateId,
    sentByUserId: m.sentByUserId,
    readAt: m.readAt,
    createdAt: m.createdAt,
    aiClassification: m.aiClassification,
    provider: m.provider,
    deliveryStatus: m.deliveryStatus,
    deliveredAt: m.deliveredAt,
    failedAt: m.failedAt,
    failureCode: m.failureCode,
  };
}

export async function sendContractorEmail({ accountId, userId, payload, expectedEmail }) {
  const { eventId, contractorId, subject, body, templateId, fromName, documentIds, pdfAttachment, pdfAttachments, inlineImages } = payload;
  if (!eventId?.trim() || !contractorId?.trim() || !subject?.trim() || !body?.trim()) {
    throw Object.assign(new Error('eventId, contractorId, subject, and body are required.'), { status: 400, notSent: true });
  }

  const participants = await resolveCommunicationParticipants(accountId, eventId, contractorId);
  if (participants.error) throw Object.assign(new Error(participants.error), { status: 400, notSent: true });
  const { contractorEmail } = participants;
  if (expectedEmail && contractorEmail !== expectedEmail) throw Object.assign(new Error('The contractor email address changed.'), { status: 409, notSent: true });

  let attachments;
  if (documentIds?.length) {
    const documents = await prisma.eventDocument.findMany({ where: { id: { in: documentIds }, accountId } });
    attachments = await Promise.all(documents.map(async (d) => ({
      content: (d.storageKey ? await downloadFileBuffer(d.storageKey) : d.data).toString('base64'),
      filename: d.filename,
      contentType: d.contentType,
    })));
  }
  // Ad hoc attachment (e.g. a freshly generated prep-sheet PDF) that isn't
  // stored as an EventDocument — sent as base64 straight from the client.
  const pdfFiles = buildPdfAttachments({ pdfAttachment, pdfAttachments, fallbackFilename: 'prep-sheet.pdf' });
  if (pdfFiles.length) attachments = [...(attachments || []), ...pdfFiles];
  // Inline images (e.g. a stage plot page thumbnail) the client's own HTML
  // body already references via cid: — see buildInlineImageAttachments.
  attachments = [...(attachments || []), ...buildInlineImageAttachments(inlineImages)];
  let thread = await prisma.emailThread.upsert({
    where: { accountId_eventId_contractorId: { accountId, eventId, contractorId } },
    update: { contractorEmail },
    create: { accountId, eventId, contractorId, contractorEmail },
  });

  if (!thread.replyToAlias) {
    const replyDomain = await resolveReplyDomain(accountId);
    if (replyDomain) {
      thread = await prisma.emailThread.update({
        where: { id: thread.id },
        data: { replyToAlias: `reply+${thread.id}@${replyDomain}` },
      });
    }
  }

  const lastMessage = await prisma.emailMessage.findFirst({
    where: { threadId: thread.id },
    orderBy: { createdAt: 'desc' },
  });

  // Both the From display name and local-part follow the sending template's
  // own configuration (see EmailTemplatesPage.jsx's "Sends As" fields) when
  // one was used — display name works regardless of whether the account has
  // a verified domain, local-part only takes effect once one's verified
  // (resolveFromHeader falls back to the platform default address
  // otherwise). Falls back to the request's own fromName/'hello' for ad hoc
  // (no template) sends.
  let localPart = 'hello';
  let effectiveFromName = fromName;
  const accountData = await prisma.accountData.findUnique({ where: { accountId } });
  if (templateId) {
    const template = accountData?.data?.emailTemplates?.find((t) => t.id === templateId);
    if (template?.fromLocalPart) localPart = template.fromLocalPart;
    if (template?.fromDisplayName) effectiveFromName = template.fromDisplayName;
  }
  const businessInfo = await brandingForGroupId(accountId, await groupIdForRecord(accountId, { eventId }), accountData?.data?.businessInfo);
  const fromAddress = await resolveFromHeader({ accountId, fromName: effectiveFromName, localPart });
  const headers = lastMessage?.resendMessageId
    ? { 'In-Reply-To': lastMessage.resendMessageId, References: lastMessage.resendMessageId }
    : undefined;

  // Availability inquiries should be actionable from the email itself. The
  // persistent contractor calendar remains useful as a portal, while these
  // event-scoped URLs take the contractor straight to the relevant gig and
  // make the intended response explicit. GET never mutates state; the public
  // page still requires a deliberate button press before POSTing a response.
  const wantsConfirmationButton = hasContractorConfirmationButton(body);
  let actionBlock = '';
  const event = await prisma.event.findFirst({ where: { id: eventId, accountId, deletedAt: null }, select: { name: true, contractorBookings: true } });
  const assignment = (event?.contractorBookings || []).find((item) => item.contractorId === contractorId);
  const assignmentStatus = accountData?.data?.inquiryStatuses?.find((item) => item.id === assignment?.inquiryStatusId);
  if (wantsConfirmationButton && assignment && statusBucket(assignmentStatus) === 'tentative') {
    let calendarLink = await prisma.contractorCalendarLink.findUnique({ where: { accountId_contractorId: { accountId, contractorId } } });
    if (!calendarLink) {
      const token = generateToken();
      calendarLink = await prisma.contractorCalendarLink.create({ data: { accountId, contractorId, tokenHash: hashToken(token), publicToken: token } });
    }
    const base = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/gigs/${calendarLink.publicToken}?event=${encodeURIComponent(eventId)}`;
    actionBlock = `<div style="margin:24px 0 8px;text-align:center"><a href="${base}&response=confirm" style="display:inline-block;background:#059669;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:700">Confirm</a><p style="margin:10px 0 0;font-size:12px;color:#64748b">Review the gig details and confirm or decline on your private page.</p></div>`;
  }
  const emailBody = renderContractorConfirmationButton(body, actionBlock);

  let sent;
  try {
    // bodyHtml, not escapeHtml(body) — this is already-composed HTML from
    // the client (free text or a loaded email template), same trust
    // boundary as every other buildActionEmailHtml caller.
    // Wider than buildActionEmailHtml's 480px default — this route carries
    // richer content than a plain action-link notification (a prep sheet's
    // tables, a Stage Plot page image), which get uncomfortably squeezed
    // (or, for the image, can visibly clip in Outlook) at the narrower
    // width. See that function's own comment for the full reasoning.
    sent = await sendMail({ from: fromAddress, to: contractorEmail, subject, html: buildActionEmailHtml({ businessInfo, bodyHtml: emailBody, maxWidth: 640 }), replyTo: thread.replyToAlias, headers, attachments });
  } catch (err) {
    const unconfigured = err.message?.includes('RESEND_API_KEY');
    // notSent: the provider rejected it or never got it. A timeout is the
    // one ambiguous case — the request may still complete upstream.
    throw Object.assign(new Error(unconfigured ? 'Email sending is not configured yet.' : (err.message || 'Failed to send email.')), { status: unconfigured ? 503 : 502, notSent: !err.timedOut });
  }
  if (sent.error) throw Object.assign(new Error(sent.error.message || 'Failed to send email.'), { status: 502, notSent: true });

  const message = await prisma.emailMessage.create({
    data: {
      threadId: thread.id,
      direction: 'outbound',
      channel: 'email',
      fromAddress,
      toAddress: contractorEmail,
      subject,
      body: emailBody,
      templateId: templateId || null,
      sentByUserId: userId,
      resendMessageId: sent.data?.id || null,
      provider: 'resend',
      providerMessageId: sent.data?.id || null,
      deliveryStatus: 'sent',
    },
  });
  await prisma.emailThread.update({
    where: { id: thread.id },
    data: { lastMessageAt: new Date(), subjectHint: thread.subjectHint || subject },
  });

  if (actionBlock) {
    const owner = await prisma.membership.findFirst({ where: { accountId, role: 'owner' } });
    if (owner) {
      const remindAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      await prisma.reminder.upsert({
        where: { accountId_relatedType_relatedId_ruleKey: { accountId, relatedType: 'event', relatedId: eventId, ruleKey: `contractor-response:${contractorId}` } },
        update: { remindAt, completedAt: null, emailSentAt: null, emailClaimedAt: null, emailLastFailedAt: null },
        create: {
          accountId,
          createdByUserId: owner.userId,
          relatedType: 'event',
          relatedId: eventId,
          relatedName: event?.name || 'Event',
          autoGenerated: true,
          ruleKey: `contractor-response:${contractorId}`,
          note: `No contractor response has been recorded after 48 hours. Follow up or find a replacement.`,
          remindAt,
          emailEnabled: true,
        },
      });
    }
  }

  return { ok: true, threadId: thread.id, messageId: message.id, resendId: sent.data?.id, replyTrackingActive: !!thread.replyToAlias, responseActionsIncluded: !!actionBlock };
}

router.post('/send', requireEmailSendPermission, emailSendLimiter, asyncHandler(async (req, res) => {
  try {
    res.json(await sendContractorEmail({ accountId: req.membership.accountId, userId: req.session.userId, payload: req.body || {} }));
  } catch (error) {
    if (!error.status) throw error;
    res.status(error.status).json({ error: error.message });
  }
}));

// Logs a non-email touchpoint (phone call, text, in-person, etc.) into the
// same thread as a manual EmailMessage — reuses the existing model instead
// of a parallel table since `direction` is a plain string, not an enum.
router.post('/log', asyncHandler(async (req, res) => {
  const permissions = effectivePermissions(req.membership);
  if (!permissions.manageEvents && !permissions.manageBookings) return res.status(403).json({ error: 'Not authorized.' });
  const { eventId, contractorId, channel, note } = req.body || {};
  if (!eventId?.trim() || !contractorId?.trim() || !note?.trim()) {
    return res.status(400).json({ error: 'eventId, contractorId, and note are required.' });
  }

  const { accountId } = req.membership;
  const participants = await resolveCommunicationParticipants(accountId, eventId, contractorId);
  if (participants.error) return res.status(400).json({ error: participants.error });
  const { contractorEmail } = participants;
  const thread = await prisma.emailThread.upsert({
    where: { accountId_eventId_contractorId: { accountId, eventId, contractorId } },
    update: { contractorEmail },
    create: { accountId, eventId, contractorId, contractorEmail },
  });

  const message = await prisma.emailMessage.create({
    data: {
      threadId: thread.id,
      direction: 'manual',
      channel: channel === 'Text Message' ? 'sms' : channel === 'Phone Call' ? 'phone' : channel === 'In Person' ? 'in_person' : 'other',
      fromAddress: 'internal',
      toAddress: contractorEmail,
      subject: channel?.trim() || 'Manual entry',
      body: note.trim(),
      sentByUserId: req.session.userId,
      deliveryStatus: 'sent',
    },
  });
  await prisma.emailThread.update({
    where: { id: thread.id },
    data: { lastMessageAt: new Date() },
  });

  res.json({ ok: true, threadId: thread.id, messageId: message.id });
}));

router.get('/', asyncHandler(async (req, res) => {
  const { eventId, contractorId } = req.query;
  if (!eventId || !contractorId) {
    return res.status(400).json({ error: 'eventId and contractorId are required.' });
  }

  const thread = await prisma.emailThread.findUnique({
    where: { accountId_eventId_contractorId: { accountId: req.membership.accountId, eventId, contractorId } },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  if (!thread) return res.json({ thread: null });

  const unreadCount = thread.messages.filter((m) => m.direction === 'inbound' && !m.readAt).length;
  res.json({
    thread: {
      id: thread.id,
      replyToAlias: thread.replyToAlias,
      unreadCount,
      lastMessageAt: thread.lastMessageAt,
      messages: thread.messages.map(serializeMessage),
    },
  });
}));

router.get('/summary', asyncHandler(async (req, res) => {
  const { eventId } = req.query;
  if (!eventId) return res.status(400).json({ error: 'eventId is required.' });

  const threads = await prisma.emailThread.findMany({
    where: { accountId: req.membership.accountId, eventId },
    include: { messages: { select: { direction: true, readAt: true } } },
  });

  const summaries = {};
  for (const thread of threads) {
    summaries[thread.contractorId] = {
      hasThread: true,
      unreadCount: thread.messages.filter((m) => m.direction === 'inbound' && !m.readAt).length,
      lastMessageAt: thread.lastMessageAt,
    };
  }
  res.json({ summaries });
}));

// Same shape as GET /summary above, but account-wide instead of scoped to
// one event — the roster page (ContractorsPage.jsx) needs "was this
// contractor contacted at all, on any gig" at a glance, not "on this one
// event." A contractor can have threads on several events; this collapses
// them to one row per contractor (latest lastMessageAt across all of them,
// unread counts summed). Grouped in JS, not a Prisma groupBy — groupBy
// can't include the nested `messages` needed for the unread count in the
// same query, and GET /summary above already solves that the same way.
router.get('/roster-summary', asyncHandler(async (req, res) => {
  const threads = await prisma.emailThread.findMany({
    where: { accountId: req.membership.accountId },
    include: { messages: { select: { direction: true, readAt: true } } },
  });

  const summaries = {};
  for (const thread of threads) {
    const unread = thread.messages.filter((m) => m.direction === 'inbound' && !m.readAt).length;
    const existing = summaries[thread.contractorId];
    if (!existing) {
      summaries[thread.contractorId] = { hasThread: true, unreadCount: unread, lastMessageAt: thread.lastMessageAt, threadCount: 1 };
    } else {
      existing.unreadCount += unread;
      existing.threadCount += 1;
      if (thread.lastMessageAt > existing.lastMessageAt) existing.lastMessageAt = thread.lastMessageAt;
    }
  }
  res.json({ summaries });
}));

router.patch('/:threadId/read', asyncHandler(async (req, res) => {
  const thread = await prisma.emailThread.findUnique({ where: { id: req.params.threadId } });
  if (!thread || thread.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Thread not found.' });
  }
  await prisma.emailMessage.updateMany({
    where: { threadId: thread.id, direction: 'inbound', readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ ok: true });
}));

export default router;
