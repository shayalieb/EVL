import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { MessagingError } from '../lib/clientMessaging.js';
import { logPhoneMessage } from '../lib/messageLog.js';

// Record a text or WhatsApp message from the person's own phone against a client or contractor.
const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const limiter = createRateLimiter('phone-message-log', { windowMs: 60 * 1000, limit: 60, keyGenerator: (req) => req.membership?.accountId || req.ip, message: { error: 'Too many entries. Please wait a moment.' } });

router.post('/', limiter, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const permissions = effectivePermissions(req.membership);
  if (!permissions[b.contractorId ? 'manageContractors' : 'manageClients']) return res.status(403).json({ error: 'Not authorized.' });
  try {
    const { message, thread } = await logPhoneMessage({
      accountId: req.membership.accountId, userId: req.session.userId,
      channel: b.channel, direction: b.direction, body: b.body, occurredAt: b.occurredAt,
      clientId: b.clientId, contractorId: b.contractorId, bookingId: b.bookingId, eventId: b.eventId,
    });
    res.status(201).json({ message: { id: message.id, threadId: thread.id, channel: message.channel, direction: message.direction, createdAt: message.createdAt, loggedManually: true } });
  } catch (error) {
    if (error instanceof MessagingError) return res.status(error.status).json({ error: error.message, code: error.code });
    throw error;
  }
}));

export default router;
