import { clientReferenceError, contractorReferencesError, assignedContractorIds } from '../lib/ownedReferences.js';
import { Router } from 'express';
import { viewGuard } from '../lib/viewAccess.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { RECORD_PAYMENT_MESSAGE, attachMembership, effectivePermissions } from '../lib/membership.js';
import { createWithPreservedId } from '../lib/idPreservingCreate.js';
import { unreadByRecord } from '../lib/inboxNotify.js';
import { paginationFromRequest, paginatedResponse, listPageFromRequest, listPageResponse } from '../lib/pagination.js';
import { randomUUID } from 'node:crypto';
import { dollarsToCents } from '../lib/financialLedger.js';
import { normalizeNoOutsideContractorsNeeded } from '../lib/eventStaffingState.js';
import { preserveClientPrepRequests } from '../lib/prepForms.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use(viewGuard('viewEvents'));

export function validateEventSetLists(setLists) {
  if (!Array.isArray(setLists) || setLists.length > 25) return 'setLists must contain no more than 25 lists.';
  if (JSON.stringify(setLists).length > 2_000_000) return 'Set list data is too large.';
  let totalSongs = 0;
  const listIds = new Set();
  for (const list of setLists) {
    if (!list || typeof list !== 'object' || typeof list.id !== 'string' || !list.id.trim() || list.id.length > 200 || listIds.has(list.id)) return 'Every set list requires a unique valid id.';
    listIds.add(list.id);
    if (typeof list.name !== 'string' || !list.name.trim() || list.name.length > 200) return 'Every set list requires a valid name.';
    if (!Array.isArray(list.items) || list.items.length > 500) return 'A set list cannot contain more than 500 songs.';
    totalSongs += list.items.length;
    if (totalSongs > 2000) return 'An event cannot contain more than 2,000 set list songs.';
    const songIds = new Set();
    for (const item of list.items) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() || item.id.length > 200 || songIds.has(item.id)) return 'Every song requires a unique valid id.';
      songIds.add(item.id);
      if (typeof item.songTitle !== 'string' || item.songTitle.length > 500) return 'Song titles must be text under 500 characters.';
      if (item.description != null && (typeof item.description !== 'string' || item.description.length > 2000)) return 'Song notes must be text under 2,000 characters.';
      if (item.link != null && (typeof item.link !== 'string' || item.link.length > 2048 || (item.link && !/^https?:\/\//i.test(item.link)))) return 'Song links must be valid http or https links.';
      if (item.sheetLink != null && (typeof item.sheetLink !== 'string' || item.sheetLink.length > 2048 || (item.sheetLink && !/^https?:\/\//i.test(item.sheetLink)))) return 'Sheet music links must be valid http or https links.';
      for (const key of ['documentId', 'documentName', 'documentContentType', 'documentShareToken']) if (item[key] != null && (typeof item[key] !== 'string' || item[key].length > 500)) return 'Song attachment information is invalid.';
    }
  }
  return null;
}

export const SCHEDULE_ITEM_TYPES = ['load_in', 'setup', 'soundcheck', 'doors', 'ceremony', 'cocktail_hour', 'dinner', 'set', 'break', 'load_out', 'other'];

// Applies to both Event.schedule and Booking.schedule — DataContext.jsx's
// convertBookingToEvent copies a Booking's schedule verbatim into the new
// Event, so both need the same shape/limits. Modeled directly on
// validateEventSetLists above; `type` is optional (older/imported rows have
// none — the client treats a missing type as 'other') but whitelisted when
// present so a hand-crafted request can't stash arbitrary category strings.
export function validateEventSchedule(schedule) {
  if (!Array.isArray(schedule) || schedule.length > 200) return 'schedule must contain no more than 200 items.';
  if (JSON.stringify(schedule).length > 500_000) return 'Schedule data is too large.';
  const ids = new Set();
  for (const item of schedule) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() || item.id.length > 200 || ids.has(item.id)) return 'Every schedule item requires a unique valid id.';
    ids.add(item.id);
    if (item.type != null && !SCHEDULE_ITEM_TYPES.includes(item.type)) return 'Invalid schedule item type.';
    if (item.time != null && (typeof item.time !== 'string' || item.time.length > 50)) return 'Schedule item times must be text under 50 characters.';
    if (item.name != null && (typeof item.name !== 'string' || item.name.length > 200)) return 'Schedule item names must be text under 200 characters.';
    if (item.details != null && (typeof item.details !== 'string' || item.details.length > 2000)) return 'Schedule item details must be text under 2,000 characters.';
  }
  return null;
}

async function validateSetListDocuments(accountId, setLists) {
  const ids = [...new Set(setLists.flatMap((list) => list.items.map((item) => item.documentId)).filter(Boolean))];
  if (!ids.length) return null;
  const count = await prisma.eventDocument.count({ where: { accountId, id: { in: ids } } });
  return count === ids.length ? null : 'One or more set list attachments are invalid.';
}

async function normalizeStaffingFlag(accountId, value, contractorBookings) {
  if (!value || !contractorBookings?.length) return Boolean(value);
  const accountData = await prisma.accountData.findUnique({ where: { accountId }, select: { data: true } });
  return normalizeNoOutsideContractorsNeeded(value, contractorBookings, accountData?.data?.inquiryStatuses || []);
}

function serializeEvent(e, paymentRequests = []) {
  return {
    id: e.id,
    groupId: e.groupId,
    name: e.name,
    eventType: e.eventType,
    eventDate: e.eventDate,
    eventDayOfTheWeek: e.eventDayOfTheWeek,
    clientId: e.clientId,
    brideName: e.brideName,
    groomName: e.groomName,
    guestCount: e.guestCount,
    contactPhone: e.contactPhone,
    contactPhoneExt: e.contactPhoneExt,
    contactEmail: e.contactEmail,
    startTime: e.startTime,
    endTime: e.endTime,
    eventNote: e.eventNote,
    prepNotes: e.prepNotes,
    eventStatus: e.eventStatus,
    noOutsideContractorsNeeded: e.noOutsideContractorsNeeded,
    deletedAt: e.deletedAt,
    completedAt: e.completedAt,
    prepFormUnreadCount: e.prepFormUnreadCount,
    prepFormLastSubmittedAt: e.prepFormLastSubmittedAt,
    venue: e.venue,
    contractorBookings: e.contractorBookings,
    categoryTabs: e.categoryTabs,
    schedule: e.schedule,
    prepGroups: e.prepGroups,
    requests: e.requests,
    shotList: e.shotList,
    secondShooters: e.secondShooters,
    otherExpenses: e.otherExpenses,
    history: e.history,
    setLists: e.setLists,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    paymentRequests: paymentRequests.map((request) => ({ id: request.id, contractorId: request.contractorId, assignmentId: request.assignmentId, amount: request.amountCents / 100, invoiceNumber: request.invoiceNumber, note: request.note, status: request.status, submittedAt: request.submittedAt, reviewNote: request.reviewNote })),
  };
}

// Fields a caller may set — deliberately excludes id/accountId/createdAt/
// updatedAt, which are handled separately by each route below.
const WRITABLE_FIELDS = [
  'groupId',
  'name', 'eventType', 'eventDate', 'eventDayOfTheWeek', 'clientId', 'brideName', 'groomName', 'guestCount',
  'contactPhone', 'contactPhoneExt', 'contactEmail', 'startTime', 'endTime', 'eventNote', 'prepNotes',
  'eventStatus', 'noOutsideContractorsNeeded', 'deletedAt', 'completedAt',
  'venue', 'contractorBookings', 'categoryTabs', 'schedule', 'prepGroups', 'requests', 'shotList',
  'secondShooters', 'otherExpenses', 'history', 'setLists',
];

// The list view (table rendering, Home's dashboard aggregates, the vendor-
// status/contractor-count filters) reads contractorBookings and venue, but
// never touches categoryTabs/schedule/prepGroups/requests/shotList/
// secondShooters/otherExpenses/history — those are edit-form-only content
// (see EventFormPage.jsx) that grows unboundedly with an account's history.
// The list route ships this lighter shape and the form fetches the full
// record by id instead.
function serializeEventLite(e) {
  return {
    id: e.id,
    groupId: e.groupId,
    name: e.name,
    eventType: e.eventType,
    eventDate: e.eventDate,
    eventDayOfTheWeek: e.eventDayOfTheWeek,
    clientId: e.clientId,
    brideName: e.brideName,
    groomName: e.groomName,
    guestCount: e.guestCount,
    contactPhone: e.contactPhone,
    contactPhoneExt: e.contactPhoneExt,
    contactEmail: e.contactEmail,
    startTime: e.startTime,
    endTime: e.endTime,
    eventNote: e.eventNote,
    prepNotes: e.prepNotes,
    eventStatus: e.eventStatus,
    noOutsideContractorsNeeded: e.noOutsideContractorsNeeded,
    deletedAt: e.deletedAt,
    completedAt: e.completedAt,
    venue: e.venue,
    contractorBookings: e.contractorBookings,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

router.get('/', asyncHandler(async (req, res) => {
  if (req.query.page !== undefined) {
    // Deleted events can be listed only by someone who could restore them.
    const deleted = req.query.view === 'deleted';
    if (deleted && !effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
    const pagination = listPageFromRequest(req, ['createdAt', 'eventDate', 'name', 'updatedAt']);
    const search = String(req.query.search || '').trim();
    const where = {
      accountId: req.membership.accountId,
      ...(req.query.groupId ? { groupId: req.query.groupId } : {}),
      deletedAt: deleted ? { not: null } : null,
      ...(deleted ? {} : { completedAt: req.query.view === 'completed' ? { not: null } : null }),
      ...(req.query.status ? { eventStatus: req.query.status } : {}),
      ...(req.query.eventType ? { eventType: req.query.eventType } : {}),
      ...(req.query.from || req.query.to ? { eventDate: {
        ...(req.query.from ? { gte: String(req.query.from) } : {}),
        ...(req.query.to ? { lte: String(req.query.to) } : {}),
      } } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { eventType: { contains: search, mode: 'insensitive' } },
        { eventNote: { contains: search, mode: 'insensitive' } },
      ] } : {}),
    };
    let items;
    let total;
    if (req.query.vendor || req.query.contractors) {
      const [matching, accountData] = await Promise.all([
        prisma.event.findMany({ where, orderBy: [{ [pagination.sort]: pagination.direction }, { id: pagination.direction }] }),
        prisma.accountData.findUnique({ where: { accountId: req.membership.accountId }, select: { data: true } }),
      ]);
      const statuses = accountData?.data?.inquiryStatuses || [];
      const filtered = matching.filter((event) => {
        const bookings = event.contractorBookings || [];
        if (req.query.contractors === 'has' && bookings.length === 0) return false;
        if (req.query.contractors === 'none' && bookings.length > 0) return false;
        if (req.query.vendor) {
          const vendor = bookings.length === 0 ? 'none' : bookings.every((booking) => statuses.find((status) => status.id === booking.inquiryStatusId)?.isConfirmed) ? 'confirmed' : 'pending';
          if (vendor !== req.query.vendor) return false;
        }
        return true;
      });
      total = filtered.length;
      items = filtered.slice(pagination.skip, pagination.skip + pagination.pageSize);
    } else {
      [items, total] = await Promise.all([
        prisma.event.findMany({ where, orderBy: [{ [pagination.sort]: pagination.direction }, { id: pagination.direction }], skip: pagination.skip, take: pagination.pageSize }),
        prisma.event.count({ where }),
      ]);
    }
    const unreadEmails = effectivePermissions(req.membership).manageBookings ? await unreadByRecord(req.membership.accountId, 'eventId', items.map((item) => item.id)) : new Map();
    return res.json({ events: listPageResponse(items.map((item) => ({ ...serializeEventLite(item), unreadEmails: unreadEmails.get(item.id) || 0 })), total, pagination) });
  }
  const pagination = paginationFromRequest(req);
  if (!pagination) return res.status(400).json({ error: 'Invalid pagination cursor.' });
  const events = await prisma.event.findMany({
    where: { accountId: req.membership.accountId, deletedAt: null, ...pagination.cursorWhere },
    orderBy: pagination.orderBy,
    take: pagination.limit + 1,
  });
  const { page, nextCursor } = paginatedResponse(events, pagination.limit);
  res.json({ events: page.map(serializeEventLite), nextCursor });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event || event.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  const paymentRequests = effectivePermissions(req.membership).viewFinancials
    ? await prisma.contractorPaymentRequest.findMany({ where: { accountId: event.accountId, eventId: event.id }, orderBy: { submittedAt: 'desc' } })
    : [];
  res.json({ event: serializeEvent(event, paymentRequests) });
}));

router.post('/', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { id, ...rest } = req.body || {};
  if (!id?.trim()) {
    return res.status(400).json({ error: 'id is required.' });
  }
  if (rest.setLists !== undefined) {
    const setListError = validateEventSetLists(rest.setLists) || await validateSetListDocuments(req.membership.accountId, rest.setLists);
    if (setListError) return res.status(400).json({ error: setListError });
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
  { const referenceError = await contractorReferencesError(req.membership.accountId, assignedContractorIds(data.contractorBookings)); if (referenceError) return res.status(400).json({ error: referenceError }); }
  // groupId is a real foreign key (unlike clientId's loose-string pattern
  // elsewhere in this schema) — an empty string isn't "no group" to Postgres
  // the way it is to the check above, and fails the constraint outright.
  if (!data.groupId) data.groupId = null;
  // Historical blob records predate some of these fields entirely (e.g. the
  // seed sample event has no `history`) — default defensively rather than
  // assuming presence, since the blob-migration path (AuthContext.jsx)
  // passes raw historical records straight through to this route.
  if (data.venue === undefined) data.venue = {};
  if (data.contractorBookings === undefined) data.contractorBookings = [];
  if (data.categoryTabs === undefined) data.categoryTabs = [];
  if (data.schedule === undefined) data.schedule = [];
  if (data.prepGroups === undefined) data.prepGroups = [];
  if (data.requests === undefined) data.requests = [];
  if (data.shotList === undefined) data.shotList = [];
  if (data.secondShooters === undefined) data.secondShooters = [];
  if (data.otherExpenses === undefined) data.otherExpenses = [];
  if (data.history === undefined) data.history = [];
  if (data.setLists === undefined) data.setLists = [];
  data.noOutsideContractorsNeeded = await normalizeStaffingFlag(data.accountId, data.noOutsideContractorsNeeded, data.contractorBookings);
  if (!effectivePermissions(req.membership).recordFinancialTransactions && changesContractorPayments(data.contractorBookings, [])) {
    return res.status(403).json({ error: RECORD_PAYMENT_MESSAGE });
  }

  const event = await createWithPreservedId(prisma.event, data, req.membership.accountId);
  res.status(201).json({ event: serializeEvent(event) });
}));

// Assignments have no id of their own; the contractor identifies them (as in financials.js).
const assignmentKey = (booking) => booking.id || booking.contractorId;
const paidAmountOf = (booking) => (booking?.paymentStatus === 'paid' ? Number(booking.paidAmount) || 0 : 0);
// Saving an event sends every contractor back, so only a change in what has been paid counts as recording money.
function changesContractorPayments(next, current) {
  const before = new Map((current || []).map((booking) => [assignmentKey(booking), booking]));
  return (next || []).some((booking) => dollarsToCents(paidAmountOf(booking)) !== dollarsToCents(paidAmountOf(before.get(assignmentKey(booking)))));
}

const STALE_EVENT = 'This event was updated by someone else. Reload it before saving.';

router.patch('/:id', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  if (req.body?.expectedUpdatedAt && existing.updatedAt.toISOString() !== req.body.expectedUpdatedAt) return res.status(409).json({ error: STALE_EVENT });
  if (req.body?.setLists !== undefined) {
    const setListError = validateEventSetLists(req.body.setLists) || await validateSetListDocuments(req.membership.accountId, req.body.setLists);
    if (setListError) return res.status(400).json({ error: setListError });
  }
  if (req.body?.schedule !== undefined) {
    const scheduleError = validateEventSchedule(req.body.schedule);
    if (scheduleError) return res.status(400).json({ error: scheduleError });
  }

  const data = {};
  for (const field of WRITABLE_FIELDS) {
    if (req.body?.[field] !== undefined) data[field] = req.body[field];
  }
  if (Array.isArray(data.requests)) {
    data.requests = preserveClientPrepRequests(data.requests, existing.requests);
  }
  if (data.groupId && !await prisma.agencyGroup.findFirst({ where: { id: data.groupId, accountId: req.membership.accountId, active: true } })) return res.status(400).json({ error: 'Invalid managed group.' });
  { const referenceError = await clientReferenceError(req.membership.accountId, data.clientId, existing.clientId); if (referenceError) return res.status(400).json({ error: referenceError }); }
  { const referenceError = data.contractorBookings === undefined ? null : await contractorReferencesError(req.membership.accountId, assignedContractorIds(data.contractorBookings), assignedContractorIds(existing.contractorBookings)); if (referenceError) return res.status(400).json({ error: referenceError }); }
  if (data.groupId === '') data.groupId = null;
  const effectiveBookings = data.contractorBookings ?? existing.contractorBookings ?? [];
  const effectiveNoOutsideStaffing = data.noOutsideContractorsNeeded ?? existing.noOutsideContractorsNeeded;
  if (effectiveNoOutsideStaffing) {
    data.noOutsideContractorsNeeded = await normalizeStaffingFlag(existing.accountId, effectiveNoOutsideStaffing, effectiveBookings);
  }

  if (data.contractorBookings !== undefined && !effectivePermissions(req.membership).recordFinancialTransactions && changesContractorPayments(data.contractorBookings, existing.contractorBookings)) {
    return res.status(403).json({ error: RECORD_PAYMENT_MESSAGE });
  }

  const event = await prisma.$transaction(async (tx) => {
    // Only write over the version that was just read, so two saves at once cannot both post the same payment.
    const { count } = await tx.event.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data });
    if (!count) return null;
    const saved = await tx.event.findUnique({ where: { id: existing.id } });
    if (data.contractorBookings !== undefined) {
      const previousById = new Map((existing.contractorBookings || []).map((booking) => [assignmentKey(booking), booking]));
      const contractorIds = [...new Set((data.contractorBookings || []).map((booking) => booking.contractorId).filter(Boolean))];
      const contractors = contractorIds.length ? await tx.contractor.findMany({ where: { accountId: existing.accountId, id: { in: contractorIds } }, select: { id: true, firstName: true, lastName: true } }) : [];
      const contractorById = new Map(contractors.map((contractor) => [contractor.id, contractor]));
      for (const booking of data.contractorBookings || []) {
        const previous = previousById.get(assignmentKey(booking));
        const oldPaid = paidAmountOf(previous);
        const newPaid = paidAmountOf(booking);
        const deltaCents = dollarsToCents(newPaid) - dollarsToCents(oldPaid);
        if (deltaCents === 0) continue;
        const postingDate = booking.paidAt ? new Date(`${booking.paidAt}T12:00:00.000Z`) : new Date();
        const contractor = contractorById.get(booking.contractorId);
        const contractorName = contractor ? `${contractor.firstName} ${contractor.lastName}`.trim() : 'Contractor';
        await tx.financialTransaction.create({ data: {
          accountId: existing.accountId,
          groupId: saved.groupId,
          eventId: saved.id,
          contractorId: booking.contractorId || null,
          category: deltaCents > 0 ? 'contractor_payment' : 'payment_adjustment',
          amountCents: -deltaCents,
          description: `${deltaCents > 0 ? 'Contractor paid' : 'Contractor payment correction'} · ${contractorName}`,
          occurredAt: postingDate,
          sourceType: 'event_contractor_payment',
          sourceId: randomUUID(),
          paymentMethod: booking.paymentMethod || null,
          reference: booking.paymentReference || null,
          memo: booking.paymentMemo || null,
          metadata: { contractorBookingId: assignmentKey(booking), previousPaidAmount: oldPaid, newPaidAmount: newPaid },
          createdById: req.session.userId,
        } });
        await tx.contractorPaymentRequest.updateMany({
          where: { accountId: existing.accountId, eventId: saved.id, contractorId: booking.contractorId },
          data: newPaid > 0
            ? { status: 'paid', paidAt: postingDate, reviewedAt: new Date() }
            : { status: 'submitted', paidAt: null, reviewedAt: null },
        });
      }
    }
    return saved;
  });
  if (!event) return res.status(409).json({ error: STALE_EVENT });
  res.json({ event: serializeEvent(event) });
}));

export default router;
