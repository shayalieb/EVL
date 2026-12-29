import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership } from '../lib/membership.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { approveAuthRequest, denyAuthRequest, purgeExpiredOAuth } from './oauthProvider.js';

// The GigWorks side of connecting an AI app: the consent screen (signed in with the normal
// session) and the list of connected apps, each of which can be disconnected.
const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

const limiter = createRateLimiter('oauth-consent', { windowMs: 60 * 1000, limit: 30, keyGenerator: (req) => req.session.userId, message: { error: 'Too many attempts. Please wait a moment.' } });

async function loadRequest(id) {
  const request = await prisma.oAuthAuthRequest.findUnique({ where: { id: String(id) }, include: { client: true } });
  if (!request || request.expiresAt < new Date()) return null;
  return request;
}

router.get('/request/:id', limiter, asyncHandler(async (req, res) => {
  const request = await loadRequest(req.params.id);
  if (!request) return res.status(404).json({ error: 'This connection request expired. Start again from your AI app.' });
  res.json({
    appName: request.client.metadata?.client_name || 'AI app',
    // Where the browser returns after approval. Shown so the person can tell who is asking.
    returnsTo: new URL(request.redirectUri).host,
    accountName: req.membership.account.name || 'your GigWorks account',
  });
}));

router.post('/request/:id/approve', limiter, asyncHandler(async (req, res) => {
  const request = await loadRequest(req.params.id);
  if (!request) return res.status(404).json({ error: 'This connection request expired. Start again from your AI app.' });
  const redirectUrl = await approveAuthRequest({ requestId: request.id, userId: req.session.userId, accountId: req.membership.accountId });
  purgeExpiredOAuth().catch(() => {});
  res.json({ redirectUrl });
}));

router.post('/request/:id/deny', limiter, asyncHandler(async (req, res) => {
  const redirectUrl = await denyAuthRequest(String(req.params.id));
  res.json({ redirectUrl });
}));

// One entry per connected app (a "family" of tokens), newest first.
router.get('/connections', asyncHandler(async (req, res) => {
  const rows = await prisma.oAuthToken.findMany({
    where: { userId: req.session.userId, accountId: req.membership.accountId, kind: 'refresh', revokedAt: null, expiresAt: { gt: new Date() } },
    include: { client: true },
    orderBy: { createdAt: 'desc' },
  });
  const lastUsed = await prisma.oAuthToken.groupBy({ by: ['familyId'], where: { familyId: { in: rows.map((row) => row.familyId) }, lastUsedAt: { not: null } }, _max: { lastUsedAt: true } });
  const usedByFamily = new Map(lastUsed.map((row) => [row.familyId, row._max.lastUsedAt]));
  const seen = new Set();
  const connections = [];
  for (const row of rows) {
    if (seen.has(row.familyId)) continue;
    seen.add(row.familyId);
    connections.push({ id: row.familyId, appName: row.client.metadata?.client_name || 'AI app', connectedAt: row.createdAt, lastUsedAt: usedByFamily.get(row.familyId) || null });
  }
  res.json({ connections });
}));

router.delete('/connections/:familyId', asyncHandler(async (req, res) => {
  await prisma.oAuthToken.updateMany({ where: { familyId: String(req.params.familyId), userId: req.session.userId, accountId: req.membership.accountId, revokedAt: null }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

export default router;
