import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { buildSettlement, normalizeCommission } from '../lib/settlement.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use((req, res, next) => (effectivePermissions(req.membership).closeOutGigs ? next() : res.status(403).json({ error: 'Not authorized.' })));

export { load as loadSettlement };
async function load(accountId, eventId) {
  const event = await prisma.event.findFirst({ where: { id: eventId, accountId, deletedAt: null }, include: { settlement: true } });
  if (!event) return null;
  const booking = await prisma.booking.findFirst({ where: { accountId, convertedEventId: event.id } });
  const contractorIds = [...new Set((event.contractorBookings || []).map((item) => item.contractorId).filter(Boolean))];
  const [account, accountData, contractors, invoices, contract] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { settlementDefaults: true } }),
    prisma.accountData.findUnique({ where: { accountId } }),
    prisma.contractor.findMany({ where: { accountId, id: { in: contractorIds } } }),
    booking ? prisma.invoice.findMany({ where: { accountId, bookingId: booking.id } }) : [],
    booking ? prisma.contract.findFirst({ where: { accountId, bookingId: booking.id, status: 'fully_signed' }, orderBy: { createdAt: 'desc' } }) : null,
  ]);
  const record = event.settlement;
  const defaults = normalizeCommission(null, account?.settlementDefaults || {});
  const commission = record ? { rate: record.commissionRate, base: record.commissionBase } : defaults;
  const figures = buildSettlement({ event, booking, invoices, contract, contractors, statuses: accountData?.data?.inquiryStatuses || [], commission, bandFeeCents: record?.bandFeeCents ?? null });
  return { event, record, figures, defaults };
}

// Whether the books have moved since a gig was closed. Warnings are advice, so they do not count.
const money = ({ totalDue, received, musicianPay, expenseTotal, net }) => JSON.stringify([totalDue, received, musicianPay, expenseTotal, net]);

function respond(res, { event, record, figures, defaults }) {
  const closed = record?.status === 'closed';
  res.json({
    settlement: {
      status: record?.status || 'open',
      groupId: event.groupId || null,
      figures: closed ? record.snapshot : figures,
      changedSinceClose: closed && money(record.snapshot) !== money(figures),
      bandFeeOverride: record?.bandFeeCents == null ? null : record.bandFeeCents / 100,
      note: record?.note || '',
      closedAt: record?.closedAt || null,
      closedByName: record?.closedByName || null,
      history: record?.history || [],
    },
    defaults,
  });
}

async function actorName(req) {
  const user = await prisma.user.findUnique({ where: { id: req.session.userId }, select: { firstName: true, lastName: true, email: true } });
  return `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Unknown user';
}

const notFound = (res) => res.status(404).json({ error: 'Event not found.' });
const alreadyClosed = (res) => res.status(409).json({ error: 'This gig is closed. Reopen it to make changes.' });

// Gigs to close out, newest first. Enough to find one, without giving access to the event itself.
router.get('/', asyncHandler(async (req, res) => {
  const events = await prisma.event.findMany({
    where: { accountId: req.membership.accountId, deletedAt: null },
    select: { id: true, name: true, eventDate: true, settlement: { select: { status: true, closedAt: true, closedByName: true } } },
    orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }],
    take: 500,
  });
  res.json({ events: events.map(({ settlement, ...event }) => ({ ...event, status: settlement?.status || 'open', closedAt: settlement?.closedAt || null, closedByName: settlement?.closedByName || null })) });
}));

router.get('/:eventId', asyncHandler(async (req, res) => {
  const data = await load(req.membership.accountId, req.params.eventId);
  return data ? respond(res, data) : notFound(res);
}));

router.put('/:eventId', asyncHandler(async (req, res) => {
  const { accountId } = req.membership;
  const data = await load(accountId, req.params.eventId);
  if (!data) return notFound(res);
  if (data.record?.status === 'closed') return alreadyClosed(res);
  const { commissionRate, commissionBase, bandFee, note, makeDefault } = req.body || {};
  const rate = Number(commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return res.status(400).json({ error: 'Commission must be between 0 and 100 percent.' });
  const hasBandFee = bandFee !== null && bandFee !== undefined && bandFee !== '';
  if (hasBandFee && !(Number(bandFee) >= 0 && Number(bandFee) <= 10_000_000)) return res.status(400).json({ error: 'Enter a valid band fee.' });
  const commission = normalizeCommission({ commissionRate: rate, commissionBase });
  if (makeDefault) {
    const permissions = effectivePermissions(req.membership);
    if (!permissions.manageSettings) return res.status(403).json({ error: 'Only someone who can manage settings can change the default commission.' });
    await prisma.account.update({ where: { id: accountId }, data: { settlementDefaults: commission } });
  }
  const values = { commissionRate: commission.rate, commissionBase: commission.base, bandFeeCents: hasBandFee ? Math.round(Number(bandFee) * 100) : null, note: typeof note === 'string' ? note.trim().slice(0, 2000) : null };
  await prisma.eventSettlement.upsert({ where: { eventId: data.event.id }, create: { accountId, eventId: data.event.id, ...values }, update: values });
  return respond(res, await load(accountId, data.event.id));
}));

router.post('/:eventId/close', asyncHandler(async (req, res) => {
  const { accountId } = req.membership;
  const data = await load(accountId, req.params.eventId);
  if (!data) return notFound(res);
  if (data.record?.status === 'closed') return alreadyClosed(res);
  if (data.figures.blockers.length) return res.status(400).json({ error: data.figures.blockers.join(' ') });
  const by = await actorName(req);
  const now = new Date();
  const closing = { status: 'closed', snapshot: data.figures, closedAt: now, closedByName: by, history: [...(data.record?.history || []), { action: 'closed', at: now.toISOString(), by }] };
  const commission = { commissionRate: data.figures.commission.rate, commissionBase: data.figures.commission.base };
  await prisma.eventSettlement.upsert({ where: { eventId: data.event.id }, create: { accountId, eventId: data.event.id, ...commission, ...closing }, update: closing });
  return respond(res, await load(accountId, data.event.id));
}));

router.post('/:eventId/reopen', asyncHandler(async (req, res) => {
  const { accountId } = req.membership;
  const data = await load(accountId, req.params.eventId);
  if (!data) return notFound(res);
  if (data.record?.status !== 'closed') return res.status(409).json({ error: 'This gig is not closed.' });
  const by = await actorName(req);
  await prisma.eventSettlement.update({ where: { id: data.record.id }, data: { status: 'open', snapshot: Prisma.DbNull, closedAt: null, closedByName: null, history: [...(data.record.history || []), { action: 'reopened', at: new Date().toISOString(), by }] } });
  return respond(res, await load(accountId, data.event.id));
}));

export default router;
