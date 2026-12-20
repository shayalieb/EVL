// The daily briefing: what is overdue, unsigned, unstaffed or unanswered. Every item comes from a stored record.
import { prisma } from './prisma.js';
import { statusBucket } from './inquiryStatusBucket.js';

const day = 86_400_000;
const LIMIT = 8;

export async function buildBriefing({ accountId, permissions, now = new Date() }) {
  const today = now.toISOString().slice(0, 10);
  const inDays = (count) => new Date(now.getTime() + count * day).toISOString().slice(0, 10);
  const items = [];
  const add = (kind, title, detail, link) => items.push({ kind, title, detail, link });

  if (permissions.manageBookings) {
    const [invoices, contracts, followUps, inquiries, unread] = await Promise.all([
      prisma.invoice.findMany({ where: { accountId, status: { in: ['sent', 'partial'] }, dueDate: { lt: new Date(today) } }, orderBy: { dueDate: 'asc' }, take: LIMIT }),
      prisma.contract.findMany({ where: { accountId, status: { in: ['sent', 'partially_signed'] } }, orderBy: { sentAt: 'asc' }, take: 40 }),
      prisma.booking.findMany({ where: { accountId, deletedAt: null, completedAt: null, nextFollowUpDate: { gt: '', lte: today } }, orderBy: { nextFollowUpDate: 'asc' }, take: LIMIT }),
      prisma.inquiryLink.findMany({ where: { accountId, status: 'submitted' }, orderBy: { submittedAt: 'asc' }, take: LIMIT }),
      prisma.inboxThread.findMany({ where: { accountId, archivedAt: null, messages: { some: { direction: 'inbound', readAt: null } } }, orderBy: { lastMessageAt: 'desc' }, take: LIMIT }),
    ]);
    const bookingIds = [...new Set([...invoices, ...contracts].map((row) => row.bookingId).filter(Boolean))];
    const bookings = bookingIds.length ? await prisma.booking.findMany({ where: { accountId, id: { in: bookingIds }, deletedAt: null }, select: { id: true, eventName: true } }) : [];
    const names = new Map(bookings.map((booking) => [booking.id, booking.eventName || 'a booking']));
    for (const invoice of invoices) if (names.has(invoice.bookingId)) add('invoice', `Overdue invoice #${invoice.displayNumber}`, `${names.get(invoice.bookingId)}, due ${invoice.dueDate.toISOString().slice(0, 10)}`, `/bookings/${invoice.bookingId}?tab=invoices`);
    let waiting = 0;
    for (const contract of contracts) {
      if (!names.has(contract.bookingId) || waiting >= LIMIT) continue;
      const countersign = contract.clientSignedAt && !contract.ownerSignedAt;
      const age = contract.sentAt ? Math.floor((now - contract.sentAt) / day) : 0;
      if (!countersign && age < 3) continue;
      waiting += 1;
      add('contract', countersign ? 'Contract waiting for your signature' : 'Contract not signed', `${names.get(contract.bookingId)}${countersign ? '' : `, sent ${age} days ago`}`, `/bookings/${contract.bookingId}?tab=contract`);
    }
    for (const booking of followUps) add('followup', 'Follow-up due', `${booking.eventName || 'Untitled booking'}, ${booking.nextFollowUpDate}`, `/bookings/${booking.id}`);
    for (const link of inquiries) add('inquiry', 'Inquiry waiting for review', link.recipientName || link.recipientEmail || 'Submitted through your booking link', link.bookingId ? `/bookings/${link.bookingId}` : '/bookings');
    for (const thread of unread) add('email', 'Unread message', `${thread.contactEmail || thread.contactPhone}: ${thread.subject}`, '/inbox');
  }

  if (permissions.manageEvents || permissions.viewEvents) {
    const [events, accountData] = await Promise.all([
      prisma.event.findMany({ where: { accountId, deletedAt: null, completedAt: null, eventDate: { gte: today, lte: inDays(30) } }, orderBy: { eventDate: 'asc' }, take: 60 }),
      prisma.accountData.findUnique({ where: { accountId }, select: { data: true } }),
    ]);
    const statuses = new Map((accountData?.data?.inquiryStatuses || []).map((status) => [status.id, status]));
    let count = 0;
    for (const event of events) {
      if (count >= LIMIT) break;
      const rows = event.contractorBookings || [];
      const tentative = rows.filter((row) => statusBucket(statuses.get(row.inquiryStatusId)) === 'tentative').length;
      const nobody = !rows.length && !event.noOutsideContractorsNeeded;
      if (!nobody && !tentative) continue;
      count += 1;
      add('staffing', nobody ? 'No one booked yet' : `${tentative} not confirmed`, `${event.name || 'Untitled event'}, ${event.eventDate}`, `/events/${event.id}`);
    }
  }

  if (permissions.closeOutGigs) {
    const past = await prisma.event.findMany({ where: { accountId, deletedAt: null, eventDate: { gte: inDays(-60), lt: today }, OR: [{ settlement: null }, { settlement: { status: 'open' } }] }, orderBy: { eventDate: 'asc' }, take: LIMIT });
    for (const event of past) add('settlement', 'Gig not closed out', `${event.name || 'Untitled event'}, ${event.eventDate}`, `/settlements/${event.id}`);
  }

  return items;
}
