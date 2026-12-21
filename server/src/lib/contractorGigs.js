import { prisma } from './prisma.js';
import { statusBucket } from './inquiryStatusBucket.js';
import { contractorAssignmentCost, contractorPaymentTiming } from './financialReports.js';
import { contractorCalendarPaymentInfo } from './contractorCalendarPayment.js';

// Only what a contractor needs to see their own gig on the calendar — same
// "narrow projection for a public route" reasoning as guests.js's
// publicEventInfo, plus the derived `bucket` this route computes.
export function publicGigInfo(event, booking, bucket, expectedAmount, paymentRequest) {
  const paymentTiming = contractorPaymentTiming({ dueDate: booking?.paymentDueDate, eventDate: event.eventDate });
  return {
    id: event.id,
    name: event.name || '',
    eventDate: event.eventDate || '',
    startTime: booking?.startTime || event.startTime || '',
    endTime: booking?.endTime || event.endTime || '',
    callTime: booking?.callTime || '',
    venue: {
      name: event.venue?.name || '',
      address: event.venue?.address || '',
      city: event.venue?.city || '',
      state: event.venue?.state || '',
      zipCode: event.venue?.zipCode || '',
      notes: event.venue?.notes || '',
    },
    bucket,
    // This token is scoped to one contractor, so it can show that person's
    // own payment details. Internal bookkeeping memos remain private.
    ...contractorCalendarPaymentInfo(booking, expectedAmount, paymentTiming),
    paymentRequest: paymentRequest ? {
      status: paymentRequest.status,
      amount: paymentRequest.amountCents / 100,
      invoiceNumber: paymentRequest.invoiceNumber,
      note: paymentRequest.note,
      reviewNote: paymentRequest.reviewNote,
      submittedAt: paymentRequest.submittedAt,
    } : null,
  };
}

// The gigs a link may show: the contractor's own bookings, minus anything unavailable, honoring the link's confirmed/tentative switches.
export async function loadLinkGigs(link) {
  const [contractor, accountData, events, paymentRequests] = await Promise.all([
    prisma.contractor.findUnique({ where: { id: link.contractorId }, select: { id: true, firstName: true, accountId: true, pricingTiers: true } }),
    prisma.accountData.findUnique({ where: { accountId: link.accountId } }),
    prisma.event.findMany({
      where: { accountId: link.accountId, deletedAt: null },
      select: { id: true, name: true, eventDate: true, startTime: true, endTime: true, venue: true, contractorBookings: true },
    }),
    prisma.contractorPaymentRequest.findMany({ where: { accountId: link.accountId, contractorId: link.contractorId } }),
  ]);
  if (!contractor || contractor.accountId !== link.accountId) return null;

  const inquiryStatuses = accountData?.data?.inquiryStatuses || [];
  const gigs = [];
  for (const event of events) {
    const booking = (event.contractorBookings || []).find((b) => b.contractorId === link.contractorId);
    if (!booking) continue;
    const status = inquiryStatuses.find((s) => s.id === booking.inquiryStatusId);
    const bucket = statusBucket(status);
    if (bucket === 'unavailable') continue; // not really "their" gig anymore
    if (bucket === 'confirmed' && !link.showConfirmed) continue;
    if (bucket === 'tentative' && !link.showTentative) continue;
    const paymentRequest = paymentRequests.find((request) => request.eventId === event.id);
    gigs.push(publicGigInfo(event, booking, bucket, contractorAssignmentCost(booking, contractor), paymentRequest));
  }
  gigs.sort((a, b) => (a.eventDate || '').localeCompare(b.eventDate || ''));
  return { contractor, accountData, gigs };
}

