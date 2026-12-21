import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership } from '../lib/membership.js';
import { gmailReadEnabled, createGmailState, encryptedGmailTokens, exchangeGmailCode, gmailAuthorizationUrl, gmailConfigured, revokeGmail, verifyGmailState } from '../lib/gmail.js';
import { verifyIdToken } from '../lib/googleLogin.js';
import { syncGmailConnection } from '../lib/gmailSync.js';

// The business's own Gmail. Connecting changes who emails come from, so only the account owner may do it.
const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
const frontend = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
const ownerOnly = (req, res) => { if (req.membership.role !== 'owner') { res.status(403).json({ error: 'Only the account owner can connect Gmail.' }); return false; } return true; };

const statusJson = (connection) => ({
  configured: gmailConfigured(),
  canRead: gmailReadEnabled(),
  connected: connection?.status === 'active',
  needsReconnect: connection?.status === 'needs_reconnect',
  email: connection?.googleEmail || null,
  domain: connection?.hostedDomain || null,
  lastSyncedAt: connection?.lastSyncedAt || null,
  lastError: connection?.lastError || null,
});

router.get('/status', asyncHandler(async (req, res) => {
  const [connection, user] = await Promise.all([
    prisma.gmailConnection.findUnique({ where: { accountId: req.membership.accountId } }),
    prisma.user.findUnique({ where: { id: req.session.userId }, select: { email: true, googleHostedDomain: true } }),
  ]);
  // Offered to a Workspace sign-in: the domain they signed in with, and the address that goes with it.
  res.json({ gmail: statusJson(connection), suggestion: { email: user?.email || null, domain: user?.googleHostedDomain || null } });
}));

router.post('/connect-url', asyncHandler(async (req, res) => {
  if (!ownerOnly(req, res)) return;
  if (!gmailConfigured()) return res.status(503).json({ error: 'Gmail connection is not available yet.' });
  const nonce = crypto.randomBytes(16).toString('hex');
  const user = await prisma.user.findUnique({ where: { id: req.session.userId }, select: { email: true } });
  res.json({ url: gmailAuthorizationUrl({ state: createGmailState({ accountId: req.membership.accountId, userId: req.session.userId, nonce }), nonce, loginHint: user?.email }) });
}));

router.get('/callback', asyncHandler(async (req, res) => {
  const destination = new URL('/settings', frontend());
  destination.searchParams.set('tab', 'emailDomain');
  try {
    if (req.membership.role !== 'owner') throw new Error('Only the account owner can connect Gmail.');
    if (req.query.error) throw new Error('Gmail connection was cancelled.');
    const state = verifyGmailState(req.query.state, { userId: req.session.userId });
    if (state.accountId !== req.membership.accountId) throw new Error('This Gmail connection does not match your account.');
    const tokens = await exchangeGmailCode(String(req.query.code || ''));
    const identity = await verifyIdToken(tokens.id_token, { nonce: state.nonce });
    const existing = await prisma.gmailConnection.findUnique({ where: { accountId: req.membership.accountId } });
    const tokenData = encryptedGmailTokens(tokens, existing?.refreshTokenEncrypted || null);
    if (!tokenData.refreshTokenEncrypted) throw new Error('Google did not allow ongoing access. Please try again.');
    const data = { ...tokenData, googleEmail: identity.email, hostedDomain: identity.hostedDomain, connectedByUserId: req.session.userId, status: 'active', lastError: null };
    const connection = await prisma.gmailConnection.upsert({ where: { accountId: req.membership.accountId }, update: data, create: { accountId: req.membership.accountId, ...data } });
    await prisma.accountActivity.create({ data: { accountId: req.membership.accountId, actorUserId: req.session.userId, type: 'gmail_connected', summary: `Gmail connected (${identity.email})` } });
    if (gmailReadEnabled()) await syncGmailConnection(connection);
    destination.searchParams.set('gmail', 'connected');
  } catch (error) {
    destination.searchParams.set('gmail', 'error');
    destination.searchParams.set('message', String(error.message || 'Unable to connect Gmail.').slice(0, 180));
  }
  res.redirect(destination.toString());
}));

router.post('/sync', asyncHandler(async (req, res) => {
  if (!ownerOnly(req, res)) return;
  const connection = await prisma.gmailConnection.findUnique({ where: { accountId: req.membership.accountId } });
  if (!connection) return res.status(400).json({ error: 'Connect Gmail first.' });
  if (!gmailReadEnabled()) return res.status(400).json({ error: 'Reading your Gmail is not turned on.' });
  const result = await syncGmailConnection(connection);
  res.json({ imported: result.imported, gmail: statusJson(await prisma.gmailConnection.findUnique({ where: { accountId: req.membership.accountId } })) });
}));

router.delete('/connection', asyncHandler(async (req, res) => {
  if (!ownerOnly(req, res)) return;
  const connection = await prisma.gmailConnection.findUnique({ where: { accountId: req.membership.accountId } });
  if (connection) {
    try { await revokeGmail(connection); } catch { /* disconnecting here still wins */ }
    await prisma.gmailConnection.delete({ where: { id: connection.id } });
    await prisma.accountActivity.create({ data: { accountId: req.membership.accountId, actorUserId: req.session.userId, type: 'gmail_disconnected', summary: 'Gmail disconnected' } });
  }
  res.json({ gmail: statusJson(null) });
}));

export default router;
