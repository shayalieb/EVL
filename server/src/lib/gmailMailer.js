import { prisma } from './prisma.js';
import { buildMimeMessage, sendViaGmail, validGmailAccess } from './gmail.js';

const displayName = (from) => String(from || '').match(/^\s*"?([^"<]*?)"?\s*</)?.[1]?.trim() || '';

// Sends one message through the account's connected Gmail. Returns null when there is no active connection, or when Gmail could
// not send it (the caller then uses the platform's own sender). Nothing here ever throws into the sending path.
export async function sendThroughGmail({ accountId, from, to, cc, subject, html, replyTo, headers, attachments }, { fetchImpl = fetch, db = prisma } = {}) {
  let connection;
  try { connection = await db.gmailConnection.findUnique({ where: { accountId } }); } catch { return null; }
  if (!connection || connection.status !== 'active') return null;
  try {
    const access = await validGmailAccess(connection, { fetchImpl });
    if (access.tokenData) await db.gmailConnection.update({ where: { id: connection.id }, data: access.tokenData });
    const name = displayName(from);
    const fromAddress = name ? `${name} <${connection.googleEmail}>` : connection.googleEmail;
    // With mail reading on, replies come straight back to their mailbox and are read there. Without it the caller keeps the
    // platform's reply address, so replies are still recorded in the Inbox.
    const message = buildMimeMessage({ from: fromAddress, to, cc, subject, html, replyTo, headers, attachments });
    const sent = await sendViaGmail(access.accessToken, message, fetchImpl);
    return { providerMessageId: `gmail:${sent.id}`, fromAddress };
  } catch (error) {
    await db.gmailConnection.update({ where: { id: connection.id }, data: { lastError: String(error.message || 'Gmail could not send.').slice(0, 300), ...(error.reconnect ? { status: 'needs_reconnect' } : {}) } }).catch(() => {});
    console.error(JSON.stringify({ level: 'warn', type: 'gmail_send_failed', accountId, error: error.message }));
    return null;
  }
}

export async function hasActiveGmail(accountId, db = prisma) {
  if (!accountId) return false;
  try { return !!(await db.gmailConnection.findFirst({ where: { accountId, status: 'active' }, select: { id: true } })); } catch { return false; }
}
