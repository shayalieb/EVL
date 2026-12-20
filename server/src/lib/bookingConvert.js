// Turns a booking into its event exactly once. The booking row is locked for the duration, so two tabs, or a
// signature arriving while someone clicks "Create Event", cannot each make one.
import { randomUUID } from 'node:crypto';
import { prisma } from './prisma.js';
import { computeOfferingTotal } from './offeringPricing.js';

const emptyVenue = {
  name: '', address1: '', address2: '', city: '', state: '', zip: '', locationNote: '', loadInInfo: '',
  contactName: '', contactEmail: '', contactPhone: '', contactPhoneExt: '',
};
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function contractTotal(snapshot) {
  const items = (snapshot?.lineItems || []).reduce((sum, item) => sum + (Number(item?.amount) || 0), 0);
  return items + (snapshot?.offerings || []).reduce((sum, offering) => sum + computeOfferingTotal(offering), 0);
}

export async function ensureEventForBooking({ accountId, bookingId, actor = null }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findFirst({ where: { id: bookingId, accountId, deletedAt: null } });
    if (!booking) return null;
    if (booking.convertedEventId) {
      const existing = await tx.event.findFirst({ where: { id: booking.convertedEventId, accountId } });
      return { booking, event: existing, created: false };
    }

    const [contract, client, accountData] = await Promise.all([
      tx.contract.findFirst({ where: { accountId, bookingId, status: 'fully_signed' }, orderBy: { createdAt: 'desc' } }),
      booking.clientId ? tx.client.findFirst({ where: { id: booking.clientId, accountId } }) : null,
      tx.accountData.findUnique({ where: { accountId }, select: { data: true } }),
    ]);
    const signed = contract?.snapshot?.booking || null;
    const eventType = (signed ? signed.eventType : booking.eventType) || '';
    const clientName = client ? `${client.firstName} ${client.lastName}`.trim() : '';
    const name = (!contract && booking.eventName) || [clientName, eventType].filter(Boolean).join(' ') || 'New Event';
    // A fully signed contract means the event is confirmed; a blank status shows as "Status required".
    const confirmed = contract && (accountData?.data?.eventStatuses || []).find((status) => String(status.label || status.id).toLowerCase() === 'confirmed');
    const eventNote = contract ? [
      'Created from a fully signed contract.',
      contract.snapshot?.hours ? `Estimated hours: ${contract.snapshot.hours}` : null,
      `Contract total: ${money.format(contractTotal(contract.snapshot))}`,
    ].filter(Boolean).join('\n') : null;

    const event = await tx.event.create({
      data: {
        id: `evt-${randomUUID()}`,
        accountId,
        groupId: booking.groupId || null,
        name,
        eventType,
        eventDate: (signed ? signed.eventDate : booking.eventDate) || '',
        clientId: booking.clientId || '',
        brideName: booking.brideName || '',
        groomName: booking.groomName || '',
        guestCount: booking.guestCount ?? '',
        contactEmail: client?.email || '',
        contactPhone: client?.phone || '',
        ...(eventNote ? { eventNote } : {}),
        ...(confirmed ? { eventStatus: confirmed.id } : {}),
        venue: { ...emptyVenue, ...(signed?.venue || booking.venue) },
        schedule: booking.schedule || [],
        history: [{
          id: `hist-${randomUUID()}`, at: new Date().toISOString(), type: 'created',
          actorEmail: actor?.email || null, actorName: actor?.name || 'Signed contract',
        }],
      },
    });
    const updated = await tx.booking.update({ where: { id: booking.id }, data: { convertedEventId: event.id } });
    return { booking: updated, event, created: true };
  });
}

// For the signing routes: a signature must never fail because the event could not be made. The booking page
// asks again when it is next opened.
export async function createEventForSignedContract(contract) {
  if (!contract.bookingId) return;
  try {
    await ensureEventForBooking({ accountId: contract.accountId, bookingId: contract.bookingId });
  } catch (error) {
    console.error(`Failed to create the event for signed contract ${contract.id}:`, error);
  }
}
