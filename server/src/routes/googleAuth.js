import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { establishSession } from '../lib/sessionAuth.js';
import { getWebsiteConfig } from '../lib/websiteConfig.js';
import { createSignupAccount } from '../lib/signupAccount.js';
import { createLoginState, exchangeLoginCode, googleLoginConfigured, googleLoginUrl, verifyIdToken, verifyLoginState } from '../lib/googleLogin.js';
import { notifyPendingSignup } from './auth.js';

// Mounted at /api/auth/google. Both ends are plain browser navigations, so they answer with redirects (never JSON).
const router = Router();
const limiter = createRateLimiter('auth-google', { windowMs: 15 * 60 * 1000, limit: 40, message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
const frontend = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
const authPage = (params) => `${frontend()}/auth?${new URLSearchParams(params)}`;
const PLANS = ['solo', 'team', 'studio', 'agency'];

router.get('/status', (req, res) => res.json({ configured: googleLoginConfigured() }));

router.get('/start', limiter, asyncHandler(async (req, res) => {
  if (!googleLoginConfigured()) return res.redirect(authPage({ google: 'error', message: 'Sign in with Google is not available yet.' }));
  const signup = req.query.mode === 'signup';
  const plan = String(req.query.plan || '');
  const interval = String(req.query.interval || '');
  if (signup && (!PLANS.includes(plan) || !['month', 'year'].includes(interval))) return res.redirect(authPage({ google: 'error', message: 'Choose a plan before creating an account.' }));
  const nonce = crypto.randomBytes(16).toString('hex');
  req.session.googleLoginNonce = nonce;
  const state = createLoginState({ mode: signup ? 'signup' : 'signin', plan: signup ? plan : undefined, interval: signup ? interval : undefined, groupCount: signup ? String(req.query.groupCount || '') : undefined, nonce });
  await new Promise((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
  res.redirect(googleLoginUrl({ state, nonce }));
}));

router.get('/callback', limiter, asyncHandler(async (req, res) => {
  const fail = (message) => res.redirect(authPage({ google: 'error', message }));
  let state;
  try { state = verifyLoginState(req.query.state); } catch (error) { return fail(error.message); }
  const nonce = req.session?.googleLoginNonce;
  if (!nonce || nonce !== state.nonce) return fail('This Google sign-in did not start in this browser. Please try again.');
  if (req.query.error) return fail('Google sign-in was cancelled.');
  try {
    const tokens = await exchangeLoginCode(String(req.query.code || ''));
    const identity = await verifyIdToken(tokens.id_token, { nonce });

    let user = await prisma.user.findUnique({ where: { googleId: identity.googleId } });
    if (!user) {
      // Google vouches for this address (email_verified), so an existing login with the same address is the same person.
      const byEmail = await prisma.user.findUnique({ where: { email: identity.email } });
      if (byEmail) {
        if (byEmail.googleId && byEmail.googleId !== identity.googleId) return fail('This email is already linked to a different Google account.');
        user = byEmail;
      }
    }
    if (user) {
      user = await prisma.user.update({ where: { id: user.id }, data: { googleId: identity.googleId, googleHostedDomain: identity.hostedDomain } });
    } else {
      if (state.mode !== 'signup') return fail('There is no GigWorks account for that Google address yet. Choose a plan to create one.');
      const websiteConfig = await getWebsiteConfig();
      if (!websiteConfig.publicSignupsEnabled) return fail('Public signup is not currently available. Please join the waitlist or use your admin invitation link.');
      const created = await createSignupAccount({
        firstName: identity.firstName || identity.email.split('@')[0], lastName: identity.lastName || '-', email: identity.email,
        googleId: identity.googleId, googleHostedDomain: identity.hostedDomain,
        selectedPlan: state.plan, billingInterval: state.interval, groupCount: state.groupCount,
      });
      user = created.user;
      await notifyPendingSignup(user);
    }
    await establishSession(req, { userId: user.id });
    return res.redirect(`${frontend()}/home`);
  } catch (error) {
    return fail(String(error.message || 'Google sign-in failed.').slice(0, 160));
  }
}));

export default router;
