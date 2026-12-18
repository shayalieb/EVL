import { prisma } from './prisma.js';
import { brandingFor } from './documentSnapshots.js';

// The letterhead for an email or public page: the managed group's stationery and logo when the booking, event or
// inquiry belongs to a group (agency plans), otherwise the account's own. A single-group account has no group on its
// records, so nothing changes for it.
export async function brandingForGroupId(accountId, groupId, accountBusinessInfo, db = prisma) {
  if (!groupId) return accountBusinessInfo || {};
  const group = await db.agencyGroup.findFirst({ where: { id: String(groupId), accountId }, select: { name: true, logo: true, stationery: true } });
  return brandingFor(accountBusinessInfo, group);
}

// The group a booking or event belongs to (an event takes its own, then its source booking's).
export async function groupIdForRecord(accountId, { bookingId = null, eventId = null } = {}, db = prisma) {
  if (eventId) {
    const event = await db.event.findFirst({ where: { id: String(eventId), accountId }, select: { groupId: true } });
    if (event?.groupId) return event.groupId;
  }
  if (bookingId) {
    const booking = await db.booking.findFirst({ where: { id: String(bookingId), accountId }, select: { groupId: true } });
    if (booking?.groupId) return booking.groupId;
  }
  return null;
}
