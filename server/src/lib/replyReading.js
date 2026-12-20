// Reads an incoming client email so the list can say what it wants before anyone opens it. Best effort: the email is
// already saved, and nothing is sent or changed because of what the model says.
import { prisma } from './prisma.js';
import { classifyClientReply } from './aiFeatures.js';

const DAILY_LIMIT = Number(process.env.AI_REPLY_DAILY_LIMIT) || 100;
const plain = (html) => String(html || '').replace(/<blockquote[\s\S]*$/i, '').replace(/<(br|\/p|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

export async function readClientReply(messageId, { db = prisma, classify = classifyClientReply } = {}) {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.AI_FEATURES_BASE_URL) return null;
  const message = await db.inboxMessage.findUnique({ where: { id: messageId }, include: { thread: true } });
  // Contractor replies are read by their own feature, and mail from strangers is not sent to the model at all.
  if (!message || message.direction !== 'inbound' || message.aiIntent) return null;
  const { thread } = message;
  if (thread.contractorId || !(thread.clientId || thread.bookingId)) return null;
  const readToday = await db.inboxMessage.count({ where: { aiIntent: { not: null }, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }, thread: { accountId: thread.accountId } } });
  if (readToday >= DAILY_LIMIT) return null;
  const { intent, summary } = await classify({ text: `${message.subject}\n\n${plain(message.body)}` });
  await db.inboxMessage.update({ where: { id: message.id }, data: { aiIntent: intent, aiSummary: summary } });
  return intent;
}
