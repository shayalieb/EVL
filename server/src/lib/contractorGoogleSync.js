import { prisma } from './prisma.js';
import { loadLinkGigs } from './contractorGigs.js';
import { ensureGigCalendar, syncGigsToGoogle, validAccess } from './contractorGoogleCalendar.js';

const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

// Bring one contractor's Google calendar up to date with their gigs link. Errors are kept on the connection (and shown on the
// gigs page); a revoked or expired grant marks it as needing a reconnect instead of retrying forever.
export async function syncContractorGoogleConnection(connection, { fetchImpl = fetch, env = process.env } = {}) {
  try {
    const link = await prisma.contractorCalendarLink.findUnique({ where: { accountId_contractorId: { accountId: connection.accountId, contractorId: connection.contractorId } } });
    if (!link) throw new Error('This gigs link no longer exists.');
    const loaded = await loadLinkGigs(link);
    if (!loaded) throw new Error('This contractor could not be found.');
    const access = await validAccess(connection, { env, fetchImpl });
    const calendar = await ensureGigCalendar(access.accessToken, { calendarId: connection.calendarId, timeZone: connection.timeZone, businessName: loaded.accountData?.data?.businessInfo?.name }, fetchImpl);
    const result = await syncGigsToGoogle({
      accessToken: access.accessToken, calendarId: calendar.calendarId, timeZone: calendar.timeZone, gigs: loaded.gigs,
      previousIds: Array.isArray(connection.syncedEventIds) ? connection.syncedEventIds : [], linkId: link.id, token: link.publicToken, frontendUrl: frontendUrl(),
    }, fetchImpl);
    return await prisma.contractorGoogleConnection.update({
      where: { id: connection.id },
      data: { ...(access.tokenData || {}), calendarId: calendar.calendarId, timeZone: calendar.timeZone, syncedEventIds: result.ids, status: 'active', lastError: null, lastSyncedAt: new Date() },
    });
  } catch (error) {
    const needsReconnect = /invalid_grant|reconnected|revoked|expired or revoked/i.test(String(error.message));
    return prisma.contractorGoogleConnection.update({
      where: { id: connection.id },
      data: { status: needsReconnect ? 'needs_reconnect' : connection.status, lastError: String(error.message || 'Google sync failed.').slice(0, 300) },
    });
  }
}

let running = false;
// Hourly catch-up for changes made since the last sync (new gigs, changed times, removed gigs).
export async function tick() {
  if (running) return;
  running = true;
  try {
    const connections = await prisma.contractorGoogleConnection.findMany({ where: { status: 'active' }, take: 500 });
    for (const connection of connections) {
      // eslint-disable-next-line no-await-in-loop
      await syncContractorGoogleConnection(connection);
    }
  } catch (error) {
    console.error('Contractor Google sync tick failed:', error);
  } finally {
    running = false;
  }
}

export function startContractorGoogleSyncScheduler() {
  const timer = setInterval(tick, 60 * 60 * 1000);
  return () => clearInterval(timer);
}
