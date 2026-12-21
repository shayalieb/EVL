import { Router } from 'express';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { hashToken } from '../lib/resetToken.js';
import { statusBucket } from '../lib/inquiryStatusBucket.js';
import { contractorAssignmentCost } from '../lib/financialReports.js';
import { loadLinkGigs } from '../lib/contractorGigs.js';
import { contractorGoogleAuthorizationUrl, contractorGoogleConfigured, createContractorGoogleState, encryptedTokens, exchangeContractorGoogleCode, revokeContractorGoogle, verifyContractorGoogleState } from '../lib/contractorGoogleCalendar.js';
import { syncContractorGoogleConnection } from '../lib/contractorGoogleSync.js';
import { buildContractorFeed } from '../lib/contractorCalendarFeed.js';
import { withSerializableTransaction } from '../lib/serializableTransaction.js';

// Public (unauthenticated, token-based) — mounted separately in index.js,
// same separation as publicRsvpRouter. See contractors.js's
// GET /:id/calendar-link (the authenticated side that issues these links)
// and the ContractorCalendarLink model comment for why the link is
// persistent rather than a one-time magic link.
export const publicContractorCalendarRouter = Router();

// This route does a full-account event scan per hit (no reverse index from
// contractor -> events exists, see contractorBookings on the Event model),
// unlike a single indexed token lookup — a per-IP limiter on the GET itself
// is a deliberate deviation from publicRsvpRouter, which only rate-limits
// its POST (mutation) path.
const calendarViewLimiter = createRateLimiter('contractor-calendar-view', {
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: { error: 'Too many requests. Please try again shortly.' },
});

async function findLinkByToken(token) {
  return prisma.contractorCalendarLink.findUnique({ where: { tokenHash: hashToken(token) } });
}

publicContractorCalendarRouter.get('/:token/manifest.webmanifest', calendarViewLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });

  const accountData = await prisma.accountData.findUnique({ where: { accountId: link.accountId } });
  const businessName = accountData?.data?.businessInfo?.name || 'GigWorks';

  const startUrl = `/gigs/${req.params.token}`;
  res.setHeader('Content-Type', 'application/manifest+json');
  res.json({
    name: `${businessName} — My Gigs`,
    short_name: 'My Gigs',
    start_url: startUrl,
    scope: startUrl,
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#4f46e5',
    icons: [
      { src: '/icons/gig-calendar-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/gig-calendar-512.png', sizes: '512x512', type: 'image/png' },
    ],
  });
}));

publicContractorCalendarRouter.get('/:token', calendarViewLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });
  const loaded = await loadLinkGigs(link);
  if (!loaded) return res.status(404).json({ error: 'This contractor could not be found.' });
  res.json({
    contractor: { firstName: loaded.contractor.firstName },
    businessInfo: loaded.accountData?.data?.businessInfo || null,
    gigs: loaded.gigs,
  });
}));

// The same gigs as a subscribable calendar (Google, Apple, Outlook). Read-only by design: a GET that confirmed or declined a
// gig would fire whenever a link previewer or calendar service fetched it, so answering a gig stays on the gigs page.
publicContractorCalendarRouter.get('/:token/feed.ics', calendarViewLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).send('This link is invalid.');
  const loaded = await loadLinkGigs(link);
  if (!loaded) return res.status(404).send('This contractor could not be found.');
  const body = buildContractorFeed({
    gigs: loaded.gigs,
    businessName: loaded.accountData?.data?.businessInfo?.name,
    token: req.params.token,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  });
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Content-Disposition', 'inline; filename="my-gigs.ics"');
  res.set('Cache-Control', 'private, max-age=300');
  res.send(body);
}));

// ---- Connect the contractor's own Google Calendar --------------------------------------------------------------------
// Anyone holding the gigs link may connect their own Google account to it; the link is already what grants access to the gigs.
const googleLimiter = createRateLimiter('contractor-google', { windowMs: 15 * 60 * 1000, limit: 30, message: { error: 'Too many requests. Please try again shortly.' } });
const googleStatus = (connection) => ({
  configured: contractorGoogleConfigured(),
  connected: connection?.status === 'active',
  needsReconnect: connection?.status === 'needs_reconnect',
  lastSyncedAt: connection?.lastSyncedAt || null,
  lastError: connection?.lastError || null,
});
const googleConnectionFor = (link) => prisma.contractorGoogleConnection.findUnique({ where: { accountId_contractorId: { accountId: link.accountId, contractorId: link.contractorId } } });

// Google sends the browser back here with no token in the path, so this is registered before the "/:token" routes.
publicContractorCalendarRouter.get('/google/callback', googleLimiter, asyncHandler(async (req, res) => {
  const frontend = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  let token = '';
  try {
    const state = verifyContractorGoogleState(req.query.state);
    token = state.token;
    const link = await findLinkByToken(token);
    if (!link) throw new Error('This gigs link is no longer valid.');
    if (req.query.error) throw new Error('Google connection was cancelled.');
    const tokens = await exchangeContractorGoogleCode(String(req.query.code || ''));
    const existing = await googleConnectionFor(link);
    const tokenData = encryptedTokens(tokens, existing?.refreshTokenEncrypted || null);
    if (!tokenData.refreshTokenEncrypted) throw new Error('Google did not allow ongoing access. Please try again.');
    const connection = await prisma.contractorGoogleConnection.upsert({
      where: { accountId_contractorId: { accountId: link.accountId, contractorId: link.contractorId } },
      update: { ...tokenData, status: 'active', lastError: null },
      create: { accountId: link.accountId, contractorId: link.contractorId, ...tokenData },
    });
    await syncContractorGoogleConnection(connection);
    return res.redirect(`${frontend}/gigs/${encodeURIComponent(token)}?google=connected`);
  } catch (error) {
    const target = token ? `${frontend}/gigs/${encodeURIComponent(token)}` : frontend;
    return res.redirect(`${target}?google=error&message=${encodeURIComponent(String(error.message || 'Unable to connect Google.').slice(0, 160))}`);
  }
}));

publicContractorCalendarRouter.get('/:token/google', googleLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });
  res.json({ google: googleStatus(await googleConnectionFor(link)) });
}));

publicContractorCalendarRouter.post('/:token/google/connect-url', googleLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });
  if (!contractorGoogleConfigured()) return res.status(503).json({ error: 'Google connection is not available yet.' });
  res.json({ url: contractorGoogleAuthorizationUrl({ state: createContractorGoogleState({ token: req.params.token }) }) });
}));

publicContractorCalendarRouter.post('/:token/google/sync', googleLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });
  const connection = await googleConnectionFor(link);
  if (!connection) return res.status(400).json({ error: 'Connect Google first.' });
  res.json({ google: googleStatus(await syncContractorGoogleConnection(connection)) });
}));

publicContractorCalendarRouter.delete('/:token/google', googleLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });
  const connection = await googleConnectionFor(link);
  if (connection) {
    try { await revokeContractorGoogle(connection); } catch { /* disconnecting here still wins */ }
    await prisma.contractorGoogleConnection.delete({ where: { id: connection.id } });
  }
  res.json({ google: googleStatus(null) });
}));

const paymentRequestLimiter = createRateLimiter('contractor-payment-request', {
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Too many payment requests. Please try again later.' },
});

publicContractorCalendarRouter.post('/:token/gigs/:eventId/payment-request', paymentRequestLimiter, asyncHandler(async (req, res) => {
  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });

  const [event, contractor] = await Promise.all([
    prisma.event.findUnique({ where: { id: req.params.eventId } }),
    prisma.contractor.findUnique({ where: { id: link.contractorId } }),
  ]);
  if (!event || event.accountId !== link.accountId) return res.status(404).json({ error: 'Event not found.' });
  if (!contractor || contractor.accountId !== link.accountId) return res.status(404).json({ error: 'Contractor not found.' });
  const assignment = (event.contractorBookings || []).find((booking) => booking.contractorId === link.contractorId);
  if (!assignment) return res.status(404).json({ error: 'This gig is not assigned to you.' });
  if (assignment.paymentStatus === 'paid') return res.status(409).json({ error: 'This gig is already marked paid.' });
  if (!event.eventDate || event.eventDate > new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ error: 'Payment can be requested on or after the event date.' });
  }
  if (req.body?.certified !== true) return res.status(400).json({ error: 'Confirm that the services were completed and the request is accurate.' });

  const amount = contractorAssignmentCost(assignment, contractor);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'An agreed rate greater than $0 must be set before payment can be requested.' });
  const invoiceNumber = String(req.body?.invoiceNumber || '').trim().slice(0, 100) || null;
  const note = String(req.body?.note || '').trim().slice(0, 1000) || null;
  const existing = await prisma.contractorPaymentRequest.findUnique({ where: { eventId_contractorId: { eventId: event.id, contractorId: contractor.id } } });
  if (existing && existing.status !== 'disputed') return res.status(409).json({ error: 'A payment request has already been submitted for this gig.' });

  const paymentRequest = existing
    ? await prisma.contractorPaymentRequest.update({ where: { id: existing.id }, data: { amountCents: Math.round(amount * 100), invoiceNumber, note, status: 'submitted', submittedAt: new Date(), reviewedAt: null, reviewedByUserId: null, reviewNote: null } })
    : await prisma.contractorPaymentRequest.create({ data: { accountId: link.accountId, eventId: event.id, contractorId: contractor.id, assignmentId: assignment.id || contractor.id, amountCents: Math.round(amount * 100), invoiceNumber, note } });

  const owner = await prisma.membership.findFirst({ where: { accountId: link.accountId, role: 'owner' } });
  if (owner) {
    // Notification failure must not turn a successfully stored request into a
    // misleading error that encourages the contractor to submit it again.
    await prisma.reminder.create({ data: {
      accountId: link.accountId,
      createdByUserId: owner.userId,
      relatedType: 'event',
      relatedId: event.id,
      relatedName: event.name || 'Event',
      autoGenerated: true,
      note: `${contractor.firstName} ${contractor.lastName} requested ${amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' })} for ${event.name || 'an event'}.`,
      remindAt: new Date(),
      emailEnabled: true,
    } }).catch(() => null);
  }

  res.status(201).json({ paymentRequest: { status: paymentRequest.status, amount: paymentRequest.amountCents / 100, invoiceNumber: paymentRequest.invoiceNumber, note: paymentRequest.note, submittedAt: paymentRequest.submittedAt } });
}));

// Contractor 1-tap Gig Response (Accept / Decline) directly via token link
publicContractorCalendarRouter.post('/:token/gigs/:eventId/respond', calendarViewLimiter, asyncHandler(async (req, res) => {
  const { action } = req.body; // 'confirm' | 'decline'
  if (action !== 'confirm' && action !== 'decline') {
    return res.status(400).json({ error: 'Action must be confirm or decline.' });
  }

  const link = await findLinkByToken(req.params.token);
  if (!link) return res.status(404).json({ error: 'This link is invalid.' });

  const [event, accountData, contractor] = await Promise.all([
    prisma.event.findUnique({ where: { id: req.params.eventId } }),
    prisma.accountData.findUnique({ where: { accountId: link.accountId } }),
    prisma.contractor.findUnique({ where: { id: link.contractorId } }),
  ]);

  if (!event || event.accountId !== link.accountId) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  if (!contractor || contractor.accountId !== link.accountId) return res.status(404).json({ error: 'Contractor not found.' });

  const inquiryStatuses = accountData?.data?.inquiryStatuses || [];
  const targetBucket = action === 'confirm' ? 'confirmed' : 'unavailable';
  const targetStatus = inquiryStatuses.find((s) => statusBucket(s) === targetBucket);

  if (!targetStatus) {
    return res.status(400).json({ error: `No status found for bucket "${targetBucket}".` });
  }

  const respondedAt = new Date();
  const contractorName = `${contractor.firstName} ${contractor.lastName}`.trim();
  const result = await withSerializableTransaction(prisma, async (tx) => {
    // Re-read inside a serializable transaction so two contractors replying
    // at the same moment cannot overwrite one another in the JSON roster.
    const freshEvent = await tx.event.findUnique({ where: { id: event.id } });
    const currentAssignment = (freshEvent?.contractorBookings || []).find((b) => b.contractorId === link.contractorId);
    if (!currentAssignment) return { error: 'not-assigned' };
    const currentStatus = inquiryStatuses.find((s) => s.id === currentAssignment.inquiryStatusId);
    const currentBucket = statusBucket(currentStatus);
    if (currentBucket !== 'tentative') return { error: 'already-decided', currentBucket };
    const contractorBookings = freshEvent.contractorBookings.map((b) => b.contractorId === link.contractorId
      ? { ...b, inquiryStatusId: targetStatus.id, statusSetByAi: false, respondedAt: respondedAt.toISOString(), responseSource: 'contractor-link' }
      : b);
    const history = [...(freshEvent.history || []), {
      id: `hist_contractor_response_${Date.now()}`,
      at: respondedAt.toISOString(),
      type: 'contractor-response',
      actorEmail: contractor.email || null,
      actorName: contractorName,
      changes: [{ label: `${contractorName} status`, from: currentStatus?.label || '(none)', to: targetStatus.label }],
    }];
    await tx.event.update({ where: { id: freshEvent.id }, data: { contractorBookings, history } });
    await tx.reminder.updateMany({
      where: { accountId: link.accountId, relatedType: 'event', relatedId: freshEvent.id, ruleKey: `contractor-response:${link.contractorId}`, completedAt: null },
      data: { completedAt: respondedAt },
    });
    const owner = await tx.membership.findFirst({ where: { accountId: link.accountId, role: 'owner' } });
    if (owner) await tx.reminder.create({ data: {
      accountId: link.accountId,
      createdByUserId: owner.userId,
      relatedType: 'event',
      relatedId: freshEvent.id,
      relatedName: freshEvent.name || 'Event',
      autoGenerated: true,
      ruleKey: `contractor-response-result:${link.contractorId}:${respondedAt.getTime()}`,
      note: `${contractorName} ${action === 'confirm' ? 'confirmed' : 'declined'} ${freshEvent.name || 'the gig'}${action === 'decline' ? '. Find a replacement.' : '.'}`,
      remindAt: respondedAt,
      emailEnabled: action === 'decline',
    } });
    return { success: true };
  });

  if (result.error === 'not-assigned') return res.status(404).json({ error: 'This gig is not assigned to you.' });
  if (result.error === 'already-decided') return res.status(409).json({ error: `This gig has already been marked ${result.currentBucket === 'confirmed' ? 'confirmed' : 'unavailable'}.` });

  res.json({ success: true, newBucket: targetBucket, statusId: targetStatus.id, respondedAt });
}));

export default publicContractorCalendarRouter;
