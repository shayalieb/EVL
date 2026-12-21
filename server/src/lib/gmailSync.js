import { randomUUID } from 'node:crypto';
import { prisma } from './prisma.js';
import { matchInboxContact } from './inboxMail.js';
import { raiseUnreadReminder } from './inboxNotify.js';
import { getGmailMessage, gmailReadEnabled, listRecentGmail, parseGmailMessage, validGmailAccess } from './gmail.js';
import { normalizeValidEmail } from './emailAddress.js';

const FIRST_SYNC_DAYS = 14;
const OVERLAP_MS = 60 * 60 * 1000;

// Mail with the account's own clients and contractors only. Anyone else in the mailbox is never copied into GigWorks.
export async function importGmailMessage(connection, parsed, db = prisma) {
  if (await db.inboxMessage.findUnique({ where: { providerMessageId: parsed.providerMessageId } })) return 'duplicate';
  const contactEmail = normalizeValidEmail(parsed.contactEmail);
  if (!contactEmail || contactEmail === connection.googleEmail.toLowerCase()) return 'skipped';
  let thread = await db.inboxThread.findFirst({ where: { accountId: connection.accountId, contactEmail, channel: 'email' }, orderBy: { lastMessageAt: 'desc' } });
  if (!thread) {
    const contact = await matchInboxContact(connection.accountId, contactEmail, db);
    if (!contact.clientId && !contact.contractorId) return 'skipped';
    thread = await db.inboxThread.create({ data: { id: randomUUID(), accountId: connection.accountId, contactEmail, subject: parsed.subject, ...contact, lastMessageAt: parsed.at } });
  }
  // Mail from before the connection existed is history, not something new waiting on them.
  const old = parsed.at < connection.createdAt;
  try {
    await db.inboxMessage.create({ data: {
      threadId: thread.id, direction: parsed.direction, fromAddress: parsed.fromAddress, toAddress: parsed.toAddress, subject: parsed.subject, body: parsed.body,
      providerMessageId: parsed.providerMessageId, internetMessageId: parsed.internetMessageId?.slice(0, 998) || null,
      deliveryStatus: parsed.direction === 'inbound' ? 'received' : 'sent', readAt: parsed.direction === 'outbound' || old ? parsed.at : null, createdAt: parsed.at,
    } });
  } catch (error) {
    if (error.code === 'P2002') return 'duplicate';
    throw error;
  }
  if (parsed.at > thread.lastMessageAt) await db.inboxThread.update({ where: { id: thread.id }, data: { lastMessageAt: parsed.at, ...(parsed.direction === 'inbound' && !old ? { archivedAt: null } : {}) } });
  if (parsed.direction === 'inbound' && !old) await raiseUnreadReminder(thread, { from: parsed.fromAddress, subject: parsed.subject, channel: 'email' }, db);
  return 'imported';
}

// One pass over the mailbox. Errors are kept on the connection; a revoked grant marks it as needing a reconnect.
export async function syncGmailConnection(connection, { fetchImpl = fetch, env = process.env } = {}) {
  if (!gmailReadEnabled(env)) return { imported: 0, readDisabled: true };
  const startedAt = new Date();
  try {
    const access = await validGmailAccess(connection, { env, fetchImpl });
    const since = connection.syncedThrough ? new Date(connection.syncedThrough.getTime() - OVERLAP_MS) : new Date(Date.now() - FIRST_SYNC_DAYS * 24 * 60 * 60 * 1000);
    const ids = await listRecentGmail(access.accessToken, { afterSeconds: Math.floor(since.getTime() / 1000) }, fetchImpl);
    let imported = 0;
    for (const id of ids) {
      // eslint-disable-next-line no-await-in-loop
      if (await prisma.inboxMessage.findUnique({ where: { providerMessageId: `gmail:${id}` }, select: { id: true } })) continue;
      // eslint-disable-next-line no-await-in-loop
      const message = await getGmailMessage(access.accessToken, id, fetchImpl);
      // eslint-disable-next-line no-await-in-loop
      if (await importGmailMessage(connection, parseGmailMessage(message, connection.googleEmail)) === 'imported') imported += 1;
    }
    await prisma.gmailConnection.update({ where: { id: connection.id }, data: { ...(access.tokenData || {}), status: 'active', lastError: null, syncedThrough: startedAt, lastSyncedAt: new Date() } });
    return { imported };
  } catch (error) {
    await prisma.gmailConnection.update({ where: { id: connection.id }, data: { status: error.reconnect ? 'needs_reconnect' : connection.status, lastError: String(error.message || 'Gmail sync failed.').slice(0, 300) } }).catch(() => {});
    return { imported: 0, error: error.message };
  }
}

let running = false;
export async function tick() {
  if (running || !gmailReadEnabled()) return;
  running = true;
  try {
    const connections = await prisma.gmailConnection.findMany({ where: { status: 'active' }, take: 200 });
    for (const connection of connections) {
      // eslint-disable-next-line no-await-in-loop
      await syncGmailConnection(connection);
    }
  } catch (error) {
    console.error('Gmail sync tick failed:', error);
  } finally {
    running = false;
  }
}
export function startGmailSyncScheduler() {
  const timer = setInterval(tick, 5 * 60 * 1000);
  return () => clearInterval(timer);
}
