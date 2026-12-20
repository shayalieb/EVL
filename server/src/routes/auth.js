import { Router } from 'express';
import bcrypt from 'bcrypt';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { allPermissions, getMembershipWithAccount, serializeMembership } from '../lib/membership.js';
import { sendMail, buildFromHeader, escapeHtml } from '../lib/mailer.js';
import { hashToken, generateToken } from '../lib/resetToken.js';
import { MIN_PASSWORD_LENGTH, passwordTooWeak } from '../lib/password.js';
import { SIGNUP_VERTICALS } from '../lib/verticals.js';
import { establishSession } from '../lib/sessionAuth.js';
import { getWebsiteConfig } from '../lib/websiteConfig.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';

const router = Router();
const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

// Any valid bcrypt hash at the same cost factor as SALT_ROUNDS works here —
// its plaintext is irrelevant, since login always compares against it and
// discards the result. Only exists so a nonexistent-email login takes the
// same time as a wrong-password one (see POST /login below); without it,
// skipping bcrypt.compare entirely for a nonexistent user is measurably
// faster and lets a login attempt be used to enumerate valid emails.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

// Keyed by IP (via `trust proxy`, set in index.js, so this reads the real
// client IP behind Railway's proxy rather than Railway's own address).
// Generous enough that a real user mistyping a password a few times never
// notices, tight enough to make brute-forcing credentials impractical.
const credentialsLimiter = createRateLimiter('auth-credentials', {
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: 'Too many attempts. Please wait about 15 minutes and try again.' },
});

// Sign-in only counts failures. Guessing passwords is what this exists to stop, and counting successful
// sign-ins as well meant a team of people behind one office address could lock each other out just by
// starting work at the same time.
const loginLimiter = createRateLimiter('auth-login', {
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please wait about 15 minutes and try again.' },
});

// Stricter — bounds both reset-token guessing and using someone else's
// inbox as a spam target via repeated forgot-password requests.
const passwordResetLimiter = createRateLimiter('auth-password-reset', {
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: { error: 'Too many attempts. Please wait about an hour and try again.' },
});

function sanitize(user, membership) {
  const { passwordHash: _passwordHash, ...safe } = user;
  return { ...safe, ...serializeMembership(membership) };
}

// A new self-signup starts unapproved (Account.approvedAt is left null —
// see the transaction below) and nothing else surfaces that fact, so
// without this the account would just sit there until someone happened to
// check the admin panel. Best-effort, same shape as support.js's
// notifyAdmin — the signup itself already succeeded regardless of whether
// this send does.
async function notifyPendingSignup(user) {
  const to = process.env.SUPPORT_NOTIFICATION_EMAIL || 'shayalieberman@gmail.com';
  const adminUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/admin/accounts`;
  try {
    await sendMail({
      from: buildFromHeader(),
      to,
      subject: `[New Signup] ${user.firstName} ${user.lastName}`,
      html: `<p>${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)} (${escapeHtml(user.email)}) just signed up and is awaiting approval.</p><p><a href="${adminUrl}">Review in the admin panel</a></p>`,
    });
  } catch {
    // best effort
  }
}

router.post('/signup', credentialsLimiter, asyncHandler(async (req, res) => {
  const { firstName, lastName, email, phone, password, vertical, selectedPlan, billingInterval, groupCount } = req.body || {};
  // JSON can carry any type; every value below is used as text.
  if (![firstName, lastName, email, password].every((value) => typeof value === 'string') || (phone != null && typeof phone !== 'string')) {
    return res.status(400).json({ error: 'First name, last name, a valid email address, and password are required.' });
  }
  const websiteConfig = await getWebsiteConfig();
  if (!websiteConfig.publicSignupsEnabled) {
    return res.status(403).json({ error: 'Public signup is not currently available. Please join the waitlist or use your admin invitation link.' });
  }
  if (!['solo', 'team', 'studio', 'agency'].includes(selectedPlan) || !['month', 'year'].includes(billingInterval)) {
    return res.status(400).json({ error: 'Choose a plan from the pricing page before creating an account.' });
  }
  const normalizedEmail = normalizeValidEmail(email);
  if (!firstName?.trim() || !lastName?.trim() || !normalizedEmail || !password) {
    return res.status(400).json({ error: 'First name, last name, a valid email address, and password are required.' });
  }
  if (passwordTooWeak(password)) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  // Falls back to the schema default rather than 400ing on a missing/invalid
  // value, so an old or cached signup form never hard-fails signup itself —
  // same fallback for a currently-deactivated vertical (see
  // SIGNUP_VERTICALS) as for a genuinely-invalid one.
  const accountVertical = SIGNUP_VERTICALS.includes(vertical) ? vertical : undefined;

  try {
    const { user, membership, account } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { firstName: firstName.trim(), lastName: lastName.trim(), email: normalizedEmail, phone: phone || null, passwordHash },
      });
      const account = await tx.account.create({
        data: {
          ...(accountVertical ? { vertical: accountVertical } : {}),
          signupSource: 'public',
          signupPlan: ['solo', 'team', 'studio', 'agency'].includes(selectedPlan) ? selectedPlan : null,
          signupInterval: ['month', 'year'].includes(billingInterval) ? billingInterval : null,
          agencyGroupLimit: selectedPlan === 'agency' ? Math.min(500, Math.max(2, Number.parseInt(groupCount, 10) || 2)) : null,
        },
      });
      const membership = await tx.membership.create({
        data: { userId: user.id, accountId: account.id, role: 'owner', permissions: allPermissions() },
      });
      await tx.accountActivity.create({ data: { accountId: account.id, actorUserId: user.id, type: 'account_created', summary: 'Account created from public signup', metadata: { source: 'public', selectedPlan: selectedPlan || null, billingInterval: billingInterval || null, groupCount: selectedPlan === 'agency' ? account.agencyGroupLimit : null } } });
      return { user, membership, account };
    });
    await establishSession(req, { userId: user.id });
    await notifyPendingSignup(user);
    res.status(201).json({ user: sanitize(user, { ...membership, account }) });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }
    throw err;
  }
}));

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  const match = await bcrypt.compare(password, user?.passwordHash || DUMMY_PASSWORD_HASH);
  if (!user?.passwordHash || !match) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  await establishSession(req, { userId: user.id });
  const membership = await getMembershipWithAccount(user.id);
  res.json({ user: sanitize(user, membership) });
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

// `?optional=1` is the app's own "is anyone signed in?" check on page load. Answering it with a 200 and no
// user keeps every public page (a client opening a proposal or invoice) from logging a red 401 in their console.
router.get('/me', asyncHandler(async (req, res) => {
  const optional = req.query.optional === '1';
  if (!req.session.userId) {
    return optional ? res.json({ user: null }) : res.status(401).json({ error: 'Not authenticated.' });
  }
  const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
  if (!user) {
    return optional ? res.json({ user: null }) : res.status(401).json({ error: 'Not authenticated.' });
  }
  const membership = await getMembershipWithAccount(user.id);
  res.json({ user: sanitize(user, membership) });
}));

// A person's own name and phone. These belong to their login, not to the business account, so any signed-in
// person may change their own and nobody else's: the only record ever written is the session's user.
router.patch('/profile', requireAuth, asyncHandler(async (req, res) => {
  const { firstName, lastName, phone } = req.body || {};
  if (typeof firstName !== 'string' || typeof lastName !== 'string' || (phone != null && typeof phone !== 'string')) {
    return res.status(400).json({ error: 'First and last name are required.' });
  }
  if (!firstName.trim() || !lastName.trim()) return res.status(400).json({ error: 'First and last name are required.' });
  if (firstName.trim().length > 80 || lastName.trim().length > 80 || (phone || '').trim().length > 40) {
    return res.status(400).json({ error: 'That name or phone number is too long.' });
  }
  const user = await prisma.user.update({
    where: { id: req.session.userId },
    data: { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone?.trim() || null },
  });
  res.json({ user: sanitize(user, await getMembershipWithAccount(user.id)) });
}));

// A hijacked session must not be able to guess the current password at full speed
// (the login limiter is per address and never sees this route).
const changePasswordLimiter = createRateLimiter('auth-change-password', {
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `user:${req.session.userId}`,
  message: { error: 'Too many attempts. Please wait about 15 minutes and try again.' },
});

router.post('/change-password', requireAuth, changePasswordLimiter, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || !newPassword || (currentPassword != null && typeof currentPassword !== 'string')) {
    return res.status(400).json({ error: 'New password is required.' });
  }
  if (passwordTooWeak(newPassword)) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
  const match = user?.passwordHash ? await bcrypt.compare(currentPassword || '', user.passwordHash) : true;
  if (!match) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  // Same rule as a reset: a session someone else may hold must not outlive the old
  // password. Every session of this user is ended, then the caller gets a fresh one.
  await prisma.session.deleteMany({ where: { data: { contains: `"userId":"${user.id}"` } } });
  await establishSession(req, { userId: user.id });
  res.json({ ok: true });
}));

router.post('/forgot-password', passwordResetLimiter, asyncHandler(async (req, res) => {
  const { email } = req.body || {};
  if (typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (user) {
    const token = generateToken();
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, purpose: 'password_reset', usedAt: null } });
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), purpose: 'password_reset', expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });

    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
    try {
      await sendMail({
        from: buildFromHeader(),
        to: normalizedEmail,
        subject: 'Reset your GigWorks password',
        html: `<p>Click below to reset your password. This link expires in 1 hour.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you didn't request this, you can ignore this email.</p>`,
      });
    } catch (err) {
      // best effort — don't let a mail-provider hiccup change the response
      // below, which must stay identical whether or not the email matched.
      console.error(`Failed to email password reset link to user ${user.id}:`, err);
    }
  }

  // Always the same response, whether or not the email matched an account —
  // avoids leaking which emails have accounts.
  res.json({ ok: true });
}));

router.post('/reset-password', passwordResetLimiter, asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (typeof token !== 'string' || !token || typeof newPassword !== 'string' || !newPassword) {
    return res.status(400).json({ error: 'Token and new password are required.' });
  }
  if (passwordTooWeak(newPassword)) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.revokedAt || (record.expiresAt && record.expiresAt < new Date())) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const consumed = await prisma.$transaction(async (tx) => {
    // The conditional update is the single-use boundary. Concurrent reset
    // requests may both read the token above, but only one can change this
    // row from unused to used; the other transaction makes no password
    // change.
    const result = await tx.passwordResetToken.updateMany({
      where: {
        id: record.id,
        usedAt: null,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      data: { usedAt: new Date() },
    });
    if (result.count !== 1) return false;

    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    // Whichever valid setup/recovery link succeeds first completes the
    // account credential flow. Revoke every other outstanding link for the
    // same user so an older invitation cannot later replace the password.
    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, id: { not: record.id }, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    // Account recovery should revoke sessions that may already be in an
    // attacker's possession. PrismaSessionStore JSON-serializes session data
    // without whitespace, so this exact property match avoids matching an ID
    // that merely appears elsewhere in a session.
    if (record.purpose === 'password_reset') {
      await tx.session.deleteMany({ where: { data: { contains: `"userId":"${record.userId}"` } } });
    }
    return true;
  });
  if (!consumed) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  }
  res.json({ ok: true });
}));

export default router;
