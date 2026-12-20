import { clientReferenceError } from '../lib/ownedReferences.js';
import { Router } from 'express';
import { viewGuard } from '../lib/viewAccess.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { RECORD_PAYMENT_MESSAGE, attachMembership, effectivePermissions } from '../lib/membership.js';
import { createWithPreservedId } from '../lib/idPreservingCreate.js';
import { unreadByRecord } from '../lib/inboxNotify.js';
import { paginationFromRequest, paginatedResponse, listPageFromRequest, listPageResponse } from '../lib/pagination.js';
import { validateEventSchedule } from './events.js';
import { ensureEventForBooking } from '../lib/bookingConvert.js';

const STALE_BOOKING = 'This booking was updated by someone else. Reload it before saving.';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use(viewGuard('viewBookings'));

function serializeBooking(b) {
  return {
    id: b.id,
    groupId: b.groupId,
    eventName: b.eventName,
    clientId: b.clientId,
    eventDate: b.eventDate,
    eventType: b.eventType,
    brideName: b.brideName,
    groomName: b.groomName,
    guestCount: b.guestCount,
    depositAmount: b.depositAmount,
    depositDueDate: b.depositDueDate,
    depositPaid: b.depositPaid,
    depositType: b.depositType,
    depositPercent: b.depositPercent,
    bookingStatus: b.bookingStatus,
    priority: b.priority,
    nextFollowUpDate: b.nextFollowUpDate,
    contractSignedDate: b.contractSignedDate,
    referralSource: b.referralSource,
    notes: b.notes,
    convertedEventId: b.convertedEventId,
    deletedAt: b.deletedAt,
    completedAt: b.completedAt,
    venue: b.venue,
    schedule: b.schedule,
    activityLog: b.activityLog,
    proposal: b.proposal,
    history: b.history,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

// Fields a caller may set — deliberately excludes id/accountId/createdAt/
// updatedAt, which are handled separately by each route below.
const WRITABLE_FIELDS = [
  'groupId',
  'eventName', 'clientId', 'eventDate', 'eventType', 'brideName', 'groomName', 'guestCount',
  'depositAmount', 'depositDueDate', 'depositPaid', 'depositType', 'depositPercent',
  'bookingStatus', 'priority', 'nextFollowUpDate', 'contractSignedDate', 'referralSource', 'notes',
  'convertedEventId', 'deletedAt', 'completedAt',
  'venue', 'schedule', 'activityLog', 'proposal', 'history',
];

// The list view (and every dashboard/table computation fed by it) never
// reads schedule/activityLog/history, and only ever reads proposal.sentAt
// (BookingsPage's pipeline-stage column, via lib/bookingPipeline.js) — not
// its sections/lineItems/offerings/log. Those are edit-form-only content
// that grows unboundedly with an account's history, so the list route ships
// this lighter shape and the form fetches the full record by id instead.
function serializeBookingLite(b) {
  return {
    id: b.id,
    groupId: b.groupId,
    eventName: b.eventName,
    clientId: b.clientId,
    eventDate: b.eventDate,
    eventType: b.eventType,
    brideName: b.brideName,
    groomName: b.groomName,
    guestCount: b.guestCount,
    depositAmount: b.depositAmount,
    depositDueDate: b.depositDueDate,
    depositPaid: b.depositPaid,
    depositType: b.depositType,
    depositPercent: b.depositPercent,
    bookingStatus: b.bookingStatus,
    priority: b.priority,
    nextFollowUpDate: b.nextFollowUpDate,
    contractSignedDate: b.contractSignedDate,
    referralSource: b.referralSource,
    notes: b.notes,
    convertedEventId: b.convertedEventId,
    deletedAt: b.deletedAt,
    completedAt: b.completedAt,
    venue: b.venue,
    proposal: b.proposal?.sentAt ? { sentAt: b.proposal.sentAt } : null,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

router.get('/', asyncHandler(async (req, res) => {
  if (req.query.page !== undefined) {
    const pagination = listPageFromRequest(req, ['createdAt', 'eventDate', 'eventName', 'updatedAt']);
    const search = String(req.query.search || '').trim();
    let statusValues;
    if (req.query.status) {
      const accountData = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId }, select: { data: true } });
      const legacy = accountData?.data?.bookingStatuses || [];
      const disposition = (label) => {
        const value = String(label || '').toLowerCase();
        if (value === 'cancelled' || value === 'canceled') return 'cancelled';
        if (value === 'lost' || value === 'declined') return 'lost';
        if (value === 'on hold' || value === 'paused') return 'on_hold';
        return 'active';
      };
      statusValues = [req.query.status, ...legacy.filter((item) => disposition(item.label) === req.query.status).map((item) => item.id)];
    }
    let clientIds;
    if (search) {
      const matchingClients = await prisma.client.findMany({
        where: { accountId: req.membership.accountId, OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
        ] },
        select: { id: true },
      });
      clientIds = matchingClients.map((client) => client.id);
    }
    const deleted = req.query.view === 'deleted';
    if (deleted && !effectivePermissions(req.membership).manageBookings) return res.status(403).json({ error: 'Not authorized.' });
    const where = {
      accountId: req.membership.accountId,
      ...(req.query.groupId ? { groupId: req.query.groupId } : {}),
      deletedAt: deleted ? { not: null } : null,
      ...(deleted ? {} : { completedAt: req.query.view === 'completed' ? { not: null } : null }),
      ...(statusValues ? { bookingStatus: { in: statusValues } } : {}),
      ...(req.query.priority ? { priority: req.query.priority } : {}),
      ...(req.query.eventType ? { eventType: req.query.eventType } : {}),
      ...(req.query.deposit === 'paid' ? { depositPaid: true } : {}),
      ...(req.query.deposit === 'due' ? { depositPaid: false, depositAmount: { gt: 0 } } : {}),
      ...(req.query.deposit === 'none' ? { OR: [{ depositAmount: null }, { depositAmount: 0 }] } : {}),
      ...(search ? { OR: [
        { eventName: { contains: search, mode: 'insensitive' } },
        { eventType: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
        ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
      ] } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.booking.findMany({ where, orderBy: [{ [pagination.sort]: pagination.direction }, { id: pagination.direction }], skip: pagination.skip, take: pagination.pageSize }),
      prisma.booking.count({ where }),
    ]);
    const rowClientIds = [...new Set(items.map((item) => item.clientId).filter(Boolean))];
    const clients = rowClientIds.length ? await prisma.client.findMany({
      where: { accountId: req.membership.accountId, id: { in: rowClientIds } },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
    }) : [];
    const clientById = new Map(clients.map((client) => [client.id, client]));
    // Email counts only for people who can open the inbox.
    const unreadEmails = effectivePermissions(req.membership).manageBookings ? await unreadByRecord(req.membership.accountId, 'bookingId', items.map((item) => item.id)) : new Map();
    return res.json({ bookings: listPageResponse(items.map((item) => ({ ...serializeBookingLite(item), client: clientById.get(item.clientId) || null, unreadEmails: unreadEmails.get(item.id) || 0 })), total, pagination) });
  }
  const pagination = paginationFromRequest(req);
  if (!pagination) return res.status(400).json({ error: 'Invalid pagination cursor.' });
  const bookings = await prisma.booking.findMany({
    where: { accountId: req.membership.accountId, deletedAt: null, ...pagination.cursorWhere },
    orderBy: pagination.orderBy,
    take: pagination.limit + 1,
  });
  const { page, nextCursor } = paginatedResponse(bookings, pagination.limit);
  res.json({ bookings: page.map(serializeBookingLite), nextCursor });
}));

router.get('/by-event/:eventId', asyncHandler(async (req, res) => {
  const booking = await prisma.booking.findFirst({
    where: { accountId: req.membership.accountId, convertedEventId: req.params.eventId, deletedAt: null },
  });
  res.json({ booking: booking ? serializeBooking(booking) : null });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!booking || booking.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  res.json({ booking: serializeBooking(booking) });
}));

router.post('/', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { id, ...rest } = req.body || {};
  if (!id?.trim()) {
    return res.status(400).json({ error: 'id is required.' });
  }
  if (rest.schedule !== undefined) {
    const scheduleError = validateEventSchedule(rest.schedule);
    if (scheduleError) return res.status(400).json({ error: scheduleError });
  }

  const data = { id, accountId: req.membership.accountId };
  for (const field of WRITABLE_FIELDS) {
    if (rest[field] !== undefined) data[field] = rest[field];
  }
  if (data.groupId && !await prisma.agencyGroup.findFirst({ where: { id: data.groupId, accountId: req.membership.accountId, active: true } })) return res.status(400).json({ error: 'Invalid managed group.' });
  { const referenceError = await clientReferenceError(req.membership.accountId, data.clientId); if (referenceError) return res.status(400).json({ error: referenceError }); }
  // groupId is a real foreign key (unlike clientId's loose-string pattern
  // elsewhere in this schema) — an empty string isn't "no group" to Postgres
  // the way it is to the check above, and fails the constraint outright.
  if (!data.groupId) data.groupId = null;
  // Historical blob records predate some of these fields entirely (e.g. the
  // seed sample event has no `history`) — default defensively rather than
  // assuming presence, since the blob-migration path (AuthContext.jsx)
  // passes raw historical records straight through to this route.
  if (data.venue === undefined) data.venue = {};
  if (data.schedule === undefined) data.schedule = [];
  if (data.depositPaid && !effectivePermissions(req.membership).recordFinancialTransactions) return res.status(403).json({ error: RECORD_PAYMENT_MESSAGE });
  if (data.activityLog === undefined) data.activityLog = [];
  if (data.history === undefined) data.history = [];

  const booking = await createWithPreservedId(prisma.booking, data, req.membership.accountId);
  res.status(201).json({ booking: serializeBooking(booking) });
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  if (req.body?.schedule !== undefined) {
    const scheduleError = validateEventSchedule(req.body.schedule);
    if (scheduleError) return res.status(400).json({ error: scheduleError });
  }

  const data = {};
  for (const field of WRITABLE_FIELDS) {
    if (req.body?.[field] !== undefined) data[field] = req.body[field];
  }
  if (data.groupId && !await prisma.agencyGroup.findFirst({ where: { id: data.groupId, accountId: req.membership.accountId, active: true } })) return res.status(400).json({ error: 'Invalid managed group.' });
  { const referenceError = await clientReferenceError(req.membership.accountId, data.clientId, existing.clientId); if (referenceError) return res.status(400).json({ error: referenceError }); }
  if (data.groupId === '') data.groupId = null;
  if (data.depositPaid !== undefined && !!data.depositPaid !== !!existing.depositPaid && !effectivePermissions(req.membership).recordFinancialTransactions) {
    return res.status(403).json({ error: RECORD_PAYMENT_MESSAGE });
  }

  // A caller that says which version it edited is refused if the booking has changed since.
  const expected = req.body?.expectedUpdatedAt;
  if (expected) {
    const version = new Date(expected);
    if (Number.isNaN(version.getTime())) return res.status(400).json({ error: 'Invalid expectedUpdatedAt.' });
    const { count } = await prisma.booking.updateMany({ where: { id: existing.id, updatedAt: version }, data });
    if (!count) return res.status(409).json({ error: STALE_BOOKING, code: 'STALE_BOOKING' });
    return res.json({ booking: serializeBooking(await prisma.booking.findUnique({ where: { id: existing.id } })) });
  }
  const booking = await prisma.booking.update({ where: { id: existing.id }, data });
  res.json({ booking: serializeBooking(booking) });
}));

router.post('/:id/convert', asyncHandler(async (req, res) => {
  const permissions = effectivePermissions(req.membership);
  if (!permissions.manageBookings || !permissions.manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const user = await prisma.user.findUnique({ where: { id: req.session.userId }, select: { email: true, firstName: true, lastName: true } });
  const actor = { email: user?.email, name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email };
  const result = await ensureEventForBooking({ accountId: req.membership.accountId, bookingId: req.params.id, actor });
  if (!result) return res.status(404).json({ error: 'Booking not found.' });
  res.json({ booking: serializeBooking(result.booking), eventId: result.booking.convertedEventId, created: result.created });
}));

export default router;
