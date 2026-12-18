import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership } from '../lib/membership.js';
import { resolveFromHeader, sendMail, buildActionEmailHtml, buildInlineImageAttachments, buildPdfAttachments } from '../lib/mailer.js';
import { emailSendLimiter, requireEmailSendPermission } from '../lib/emailSendPolicy.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { brandingForGroupId, groupIdForRecord } from '../lib/groupBranding.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

// This sends real external email from the platform's own domain, so it's
// gated on manageBookings (proposal/contract sends are the only current
// caller) rather than just being logged in, plus a rate limit — bare
// requireAuth would let any self-signed-up account use it as an open relay.
router.post('/send', requireEmailSendPermission, emailSendLimiter, asyncHandler(async (req, res) => {
  const { to, subject, body, fromName, replyTo, pdfAttachment, pdfAttachments, inlineImages, wide, bookingId } = req.body || {};
  if (!to?.trim() || !subject?.trim() || !body?.trim()) {
    return res.status(400).json({ error: 'Recipient, subject, and body are required.' });
  }
  const recipientEmail = normalizeValidEmail(to);
  if (!recipientEmail) return res.status(400).json({ error: 'Enter a valid recipient email address.' });
  if (replyTo && !normalizeValidEmail(replyTo)) return res.status(400).json({ error: 'Enter a valid reply-to email address.' });

  if (bookingId && (typeof bookingId !== 'string' || !await prisma.booking.findFirst({ where: { id: bookingId, accountId: req.membership.accountId } }))) {
    return res.status(400).json({ error: 'Booking not found.' });
  }
  // Ad hoc attachment (e.g. a freshly generated proposal PDF) sent as base64
  // straight from the client — same shape as emailThreads.js's pdfAttachment.
  let attachments;
  try {
    attachments = buildPdfAttachments({ pdfAttachment, pdfAttachments });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
  attachments = [...attachments, ...buildInlineImageAttachments(inlineImages)];

  let data, error;
  try {
    const accountData = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
    const businessInfo = await brandingForGroupId(req.membership.accountId, await groupIdForRecord(req.membership.accountId, { bookingId }), accountData?.data?.businessInfo);
    const from = await resolveFromHeader({ accountId: req.membership.accountId, fromName, localPart: 'hello' });
    // bodyHtml, not escapeHtml(body) — this is already-composed HTML from the
    // client (a proposal cover note, etc.), same trust boundary as every
    // other buildActionEmailHtml caller. `wide` is set by callers whose body
    // carries richer content than a plain cover note (StagePlotEmailModal.jsx's
    // ad hoc, non-roster recipients) — see buildActionEmailHtml's own
    // comment for why the default width squeezes that content.
    ({ data, error } = await sendMail({ tracking: { accountId: req.membership.accountId, bookingId }, from, to: recipientEmail, subject, html: buildActionEmailHtml({ businessInfo, bodyHtml: body, ...(wide ? { maxWidth: 640 } : {}) }), replyTo: replyTo ? normalizeValidEmail(replyTo) : undefined, attachments }));
  } catch (err) {
    const unconfigured = err.message?.includes('RESEND_API_KEY');
    return res.status(unconfigured ? 503 : 502).json({ error: unconfigured ? 'Email sending is not configured yet.' : (err.message || 'Failed to send email.') });
  }

  if (error) return res.status(502).json({ error: error.message || 'Failed to send email.' });
  res.json({ ok: true, id: data?.id });
}));

export default router;
