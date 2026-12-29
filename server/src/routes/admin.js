import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../lib/prisma.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { normalizeE164, displayPhone } from '../lib/phoneNumber.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachUser, requirePlatformAdmin, requireAdminPermission, allPermissions } from '../lib/membership.js';
import { hashToken, generateToken } from '../lib/resetToken.js';
import { sendMail, buildFromHeader, buildActionEmailHtml, escapeHtml } from '../lib/mailer.js';
import { uploadFile, getSignedDownloadUrl } from '../lib/fileStorage.js';
import { VERTICALS } from '../lib/verticals.js';
import { requireCsrfHeader } from '../lib/csrf.js';
import { DEFAULT_WEBSITE_CONFIG, getWebsiteAdminConfig, normalizeWebsiteConfig } from '../lib/websiteConfig.js';
import { getStripeClient } from '../lib/stripe.js';
import { priceIdFor } from '../lib/plans.js';
import { resolveLinkExpiration } from '../lib/linkExpiration.js';
import { quickBooksPilotGraduationReadiness, quickBooksPilotHealth, QUICKBOOKS_PILOT_TEST_STEPS, updateQuickBooksPilotTestResults } from '../lib/quickBooksPilot.js';
import { backfillEmailAiClassification } from '../lib/emailAiBackfill.js';
import { buildAgreementDocuments } from '../lib/designPartnerAgreements.js';
import { createTestAccount } from '../lib/testAccount.js';

const router = Router();
const REVIEW_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 3;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES } });

function uploadFiles(req, res, next) {
  upload.array('files', MAX_FILES)(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'One or more files are too large (10MB max).' });
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: `You can attach at most ${MAX_FILES} files.` });
    }
    if (err) return next(err);
    next();
  });
}

async function attachmentsData(accountId, files) {
  return Promise.all((files || []).map(async (f) => {
    const contentType = f.mimetype || 'application/octet-stream';
    const storageKey = await uploadFile({ accountId, buffer: f.buffer, contentType });
    return { filename: f.originalname, contentType, size: f.size, storageKey };
  }));
}

router.use(requireAuth, asyncHandler(attachUser), requirePlatformAdmin);
router.use('/accounts', requireAdminPermission('manageAccounts'));
router.use('/support', requireAdminPermission('manageSupport'));
router.use('/platform-admins', requireAdminPermission('manageAdmins'));
router.use('/website', requireAdminPermission('manageWebsite'));
router.use('/waitlist', requireAdminPermission('manageAccounts'));

// Owner-only, not gated by any per-admin permission (unlike the sections
// above) — these trigger data mutations across every account's bookings at
// once, not scoped to a single account the way the rest of this router is.
function requirePlatformOwner(req, res, next) {
  if (!req.user?.isPlatformOwner) return res.status(403).json({ error: 'Not authorized.' });
  next();
}
router.use('/maintenance', requirePlatformOwner);

function ownerOf(account) {
  const owner = account.memberships.find((m) => m.role === 'owner');
  return owner
    ? { firstName: owner.user.firstName, lastName: owner.user.lastName, email: owner.user.email, hasPassword: !!owner.user.passwordHash }
    : null;
}

const emptyDataSummary = { contractors: 0, clients: 0, events: 0, bookings: 0 };

// Contractor/Client/Booking/Event are all real tables now (see each
// model's schema comment) — a per-model groupBy count is the direct
// equivalent of the jsonb_array_length query this replaced, and stays
// correct as more of AccountData.data gets graduated out of the blob.
// (This replaced a raw-SQL version that counted `data->'contractors'` etc.
// directly in the blob — silently wrong, always 0, ever since Contractor/
// Client moved to their own tables, since neither key exists in the blob
// anymore. Booking/Event would have hit the exact same bug if left as-is.)
// GROUP BY accountId can't use any single-tenant index, so this always scans
// every row on all four tables platform-wide — cost scales with total
// platform volume, not per-account. A short TTL cache keeps repeated admin
// page loads cheap without needing to invalidate on every write elsewhere;
// counts being up to a minute stale is fine for an internal dashboard.
const DATA_SUMMARY_CACHE_TTL_MS = 60 * 1000;
let dataSummaryCache = null; // { byAccountId, expiresAt }

async function fetchDataSummaries() {
  if (dataSummaryCache && dataSummaryCache.expiresAt > Date.now()) {
    return dataSummaryCache.byAccountId;
  }
  const [contractorCounts, clientCounts, bookingCounts, eventCounts] = await Promise.all([
    prisma.contractor.groupBy({ by: ['accountId'], _count: { _all: true } }),
    prisma.client.groupBy({ by: ['accountId'], _count: { _all: true } }),
    prisma.booking.groupBy({ by: ['accountId'], _count: { _all: true }, where: { deletedAt: null } }),
    prisma.event.groupBy({ by: ['accountId'], _count: { _all: true }, where: { deletedAt: null } }),
  ]);
  const byAccountId = new Map();
  const apply = (rows, key) => {
    for (const row of rows) {
      const existing = byAccountId.get(row.accountId) || { ...emptyDataSummary };
      existing[key] = row._count._all;
      byAccountId.set(row.accountId, existing);
    }
  };
  apply(contractorCounts, 'contractors');
  apply(clientCounts, 'clients');
  apply(bookingCounts, 'bookings');
  apply(eventCounts, 'events');
  dataSummaryCache = { byAccountId, expiresAt: Date.now() + DATA_SUMMARY_CACHE_TTL_MS };
  return byAccountId;
}

router.get('/accounts', asyncHandler(async (req, res) => {
  const [accounts, dataSummaries, quickBooksConnections, quickBooksIssueCounts] = await Promise.all([
    prisma.account.findMany({
      include: { memberships: { include: { user: true } }, disabledBy: true, approvedBy: true },
      orderBy: { createdAt: 'desc' },
    }),
    fetchDataSummaries(),
    prisma.quickBooksConnection.findMany({ select: { accountId: true, status: true, companyName: true, lastSuccessfulSyncAt: true, lastHealthCheckAt: true, lastError: true } }),
    prisma.quickBooksEntityLink.groupBy({ by: ['accountId'], where: { status: { in: ['failed', 'needs_review'] } }, _count: { _all: true } }),
  ]);
  const connectionsByAccount = new Map(quickBooksConnections.map((connection) => [connection.accountId, connection]));
  const issuesByAccount = new Map(quickBooksIssueCounts.map((row) => [row.accountId, row._count._all]));
  res.json({
    accounts: accounts.map((a) => {
      const connection = connectionsByAccount.get(a.id);
      const issueCount = issuesByAccount.get(a.id) || 0;
      return ({
      id: a.id,
      createdAt: a.createdAt,
      disabledAt: a.disabledAt,
      disabledReason: a.disabledReason,
      disabledBy: a.disabledBy ? { firstName: a.disabledBy.firstName, lastName: a.disabledBy.lastName } : null,
      approvedAt: a.approvedAt,
      approvedBy: a.approvedBy ? { firstName: a.approvedBy.firstName, lastName: a.approvedBy.lastName } : null,
      vertical: a.vertical,
      allVerticalsEnabled: a.allVerticalsEnabled,
      signupSource: a.signupSource,
      signupPlan: a.signupPlan,
      signupInterval: a.signupInterval,
      planTier: a.planTier,
      billingInterval: a.billingInterval,
      subscriptionStatus: a.subscriptionStatus,
      owner: ownerOf(a),
      memberCount: a.memberships.length,
      dataSummary: dataSummaries.get(a.id) || emptyDataSummary,
      quickBooks: {
        accessEnabled: a.quickBooksAccessEnabled,
        companyName: connection?.companyName || null,
        connectionStatus: connection?.status || null,
        issueCount,
        lastSuccessfulSyncAt: connection?.lastSuccessfulSyncAt || null,
        health: quickBooksPilotHealth({ accessEnabled: a.quickBooksAccessEnabled, connectionStatus: connection?.status, issueCount, lastSuccessfulSyncAt: connection?.lastSuccessfulSyncAt }),
      },
    }); }),
  });
}));

function activityActor(activity) {
  return activity.actor ? { firstName: activity.actor.firstName, lastName: activity.actor.lastName } : null;
}

router.get('/accounts/:id/profile', asyncHandler(async (req, res) => {
  const [account, dataSummary, supportSummary, quickBooksIssueCounts, quickBooksRecentIssues] = await Promise.all([
    prisma.account.findUnique({
      where: { id: req.params.id },
      include: {
        memberships: { include: { user: true }, orderBy: { createdAt: 'asc' } }, disabledBy: true, approvedBy: true, accountData: true, messagingProfile: true, quickBooksConnection: true, quickBooksPilot: { include: { owner: true, testRuns: { include: { testedBy: true }, orderBy: { startedAt: 'desc' }, take: 10 } } },
        designPartnerAgreements: true,
        adminNotes: { include: { author: true }, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] },
        activities: { include: { actor: true }, orderBy: { createdAt: 'desc' }, take: 250 },
      },
    }),
    fetchDataSummaries(),
    prisma.supportThread.groupBy({ by: ['status'], where: { accountId: req.params.id }, _count: { _all: true } }),
    prisma.quickBooksEntityLink.groupBy({ by: ['status'], where: { accountId: req.params.id, status: { in: ['failed', 'needs_review'] } }, _count: { _all: true } }),
    prisma.quickBooksEntityLink.findMany({ where: { accountId: req.params.id, status: { in: ['failed', 'needs_review'] } }, select: { id: true, entityType: true, localId: true, displayName: true, status: true, lastError: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 25 }),
  ]);
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  const recordedTypes = new Set(account.activities.map((activity) => activity.type));
  const baseline = [{ id: `created-${account.id}`, type: 'account_created', summary: 'Account created', metadata: { source: account.signupSource }, createdAt: account.createdAt, actor: null }];
  if (account.approvedAt && !recordedTypes.has('account_approved')) baseline.push({ id: `approved-${account.id}`, type: 'account_approved', summary: 'Account approved', metadata: {}, createdAt: account.approvedAt, actor: account.approvedBy ? { firstName: account.approvedBy.firstName, lastName: account.approvedBy.lastName } : null });
  if (account.disabledAt && !recordedTypes.has('account_disabled')) baseline.push({ id: `disabled-${account.id}`, type: 'account_disabled', summary: 'Account disabled', metadata: { reason: account.disabledReason }, createdAt: account.disabledAt, actor: account.disabledBy ? { firstName: account.disabledBy.firstName, lastName: account.disabledBy.lastName } : null });
  const activities = [...account.activities.map((activity) => ({ id: activity.id, type: activity.type, summary: activity.summary, metadata: activity.metadata, createdAt: activity.createdAt, actor: activityActor(activity) })), ...baseline].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const businessInfo = account.accountData?.data?.businessInfo || {};
  const quickBooksIssueCount = quickBooksIssueCounts.reduce((total, row) => total + row._count._all, 0);
  const quickBooksGraduation = quickBooksPilotGraduationReadiness({ pilot: account.quickBooksPilot, hasPassedTest: account.quickBooksPilot?.testRuns.some((run) => run.status === 'passed'), issueCount: quickBooksIssueCount });
  res.json({
    profile: {
      id: account.id, createdAt: account.createdAt, approvedAt: account.approvedAt, disabledAt: account.disabledAt, disabledReason: account.disabledReason,
      vertical: account.vertical, allVerticalsEnabled: account.allVerticalsEnabled, signupSource: account.signupSource, signupPlan: account.signupPlan, signupInterval: account.signupInterval,
      isDesignPartner: account.isDesignPartner, agreementsRequiredAt: account.agreementsRequiredAt, agreementsSignedAt: account.agreementsSignedAt,
      freeAccessExpiresAt: account.freeAccessExpiresAt, designPartnerExpiryNotifiedAt: account.designPartnerExpiryNotifiedAt,
      designPartnerAgreements: account.designPartnerAgreements.map((agreement) => ({ id: agreement.id, type: agreement.type, documentText: agreement.documentText, signedAt: agreement.signedAt, signatureName: agreement.signatureName, signatureImage: agreement.signatureImage, expiresAt: agreement.expiresAt })),
      planTier: account.planTier, billingInterval: account.billingInterval, subscriptionStatus: account.subscriptionStatus, trialEndsAt: account.trialEndsAt,
      stripeConnected: !!account.stripeAccountId, stripeChargesEnabled: account.stripeChargesEnabled, stripePayoutsEnabled: account.stripePayoutsEnabled,
      business: { name: businessInfo.name || '', email: businessInfo.email || '', phone: businessInfo.phone || '', address: businessInfo.address || '' },
      members: account.memberships.map((membership) => ({ id: membership.id, role: membership.role, permissions: membership.permissions, joinedAt: membership.createdAt, user: { id: membership.user.id, firstName: membership.user.firstName, lastName: membership.user.lastName, email: membership.user.email, phone: membership.user.phone, hasPassword: !!membership.user.passwordHash, lastUpdatedAt: membership.user.updatedAt } })),
      dataSummary: dataSummary.get(account.id) || emptyDataSummary,
      supportSummary: Object.fromEntries(supportSummary.map((row) => [row.status, row._count._all])),
      notes: account.adminNotes.map((note) => ({ id: note.id, body: note.body, category: note.category, pinned: note.pinned, followUpAt: note.followUpAt, createdAt: note.createdAt, author: note.author ? { firstName: note.author.firstName, lastName: note.author.lastName } : null })),
      activities,
      messaging: account.messagingProfile ? {
        status: account.messagingProfile.status,
        phoneNumber: account.messagingProfile.phoneNumber,
        phoneDisplay: displayPhone(account.messagingProfile.phoneNumber),
        whatsappSender: account.messagingProfile.whatsappSender,
        areaCodePreference: account.messagingProfile.areaCodePreference,
        businessName: account.messagingProfile.businessName,
        requestedAt: account.messagingProfile.requestedAt,
        activatedAt: account.messagingProfile.activatedAt,
        monthlyMessageLimit: account.messagingProfile.monthlyMessageLimit,
        currentPeriodCount: account.messagingProfile.currentPeriodCount,
        internalNote: account.messagingProfile.internalNote,
      } : { status: 'not_started' },
      quickBooks: {
        accessEnabled: account.quickBooksAccessEnabled, accessEnabledAt: account.quickBooksAccessEnabledAt, connected: account.quickBooksConnection?.status === 'active', connectionStatus: account.quickBooksConnection?.status || null, companyName: account.quickBooksConnection?.companyName || null, lastHealthCheckAt: account.quickBooksConnection?.lastHealthCheckAt || null, lastSuccessfulSyncAt: account.quickBooksConnection?.lastSuccessfulSyncAt || null, lastReconciliationStatus: account.quickBooksConnection?.lastReconciliationStatus || null, lastError: account.quickBooksConnection?.lastError || null,
        issueCount: quickBooksIssueCount,
        issueCounts: Object.fromEntries(quickBooksIssueCounts.map((row) => [row.status, row._count._all])),
        recentIssues: quickBooksRecentIssues,
        health: quickBooksPilotHealth({ accessEnabled: account.quickBooksAccessEnabled, connectionStatus: account.quickBooksConnection?.status, issueCount: quickBooksIssueCount, lastSuccessfulSyncAt: account.quickBooksConnection?.lastSuccessfulSyncAt }),
        pilot: account.quickBooksPilot ? { status: account.quickBooksPilot.status, supportStatus: account.quickBooksPilot.supportStatus, owner: account.quickBooksPilot.owner ? { id: account.quickBooksPilot.owner.id, firstName: account.quickBooksPilot.owner.firstName, lastName: account.quickBooksPilot.owner.lastName } : null, reviewedAt: account.quickBooksPilot.reviewedAt, approvedAt: account.quickBooksPilot.approvedAt, onboardingCompletedAt: account.quickBooksPilot.onboardingCompletedAt, documentationSharedAt: account.quickBooksPilot.documentationSharedAt, firstCycleCompletedAt: account.quickBooksPilot.firstCycleCompletedAt, secondCycleCompletedAt: account.quickBooksPilot.secondCycleCompletedAt, nextFollowUpAt: account.quickBooksPilot.nextFollowUpAt, feedback: account.quickBooksPilot.feedback || '', graduation: quickBooksGraduation, testRuns: account.quickBooksPilot.testRuns.map((run) => ({ id: run.id, status: run.status, results: run.results, startedAt: run.startedAt, completedAt: run.completedAt, testedBy: run.testedBy ? { firstName: run.testedBy.firstName, lastName: run.testedBy.lastName } : null })) } : { status: 'onboarding', supportStatus: 'open', owner: null, reviewedAt: null, approvedAt: null, onboardingCompletedAt: null, documentationSharedAt: null, firstCycleCompletedAt: null, secondCycleCompletedAt: null, nextFollowUpAt: null, feedback: '', graduation: quickBooksGraduation, testRuns: [] },
      },
    },
  });
}));

router.patch('/accounts/:id/quickbooks-access', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const enabled = req.body?.enabled === true;
  const existing = await prisma.account.findUnique({ where: { id: req.params.id }, select: { id: true, quickBooksAccessEnabled: true } });
  if (!existing) return res.status(404).json({ error: 'Account not found.' });
  const now = new Date();
  const account = await prisma.$transaction(async (tx) => {
    const updated = await tx.account.update({ where: { id: req.params.id }, data: { quickBooksAccessEnabled: enabled, quickBooksAccessEnabledAt: enabled ? now : null } });
    await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'quickbooks_access_changed', summary: `QuickBooks access ${enabled ? 'enabled' : 'disabled'}`, metadata: { enabled, previous: existing.quickBooksAccessEnabled } } });
    return updated;
  });
  res.json({ quickBooks: { accessEnabled: account.quickBooksAccessEnabled, accessEnabledAt: account.quickBooksAccessEnabledAt } });
}));

router.patch('/accounts/:id/quickbooks-pilot', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const account = await prisma.account.findUnique({ where: { id: req.params.id }, select: { id: true, quickBooksAccessEnabled: true } });
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  if (!account.quickBooksAccessEnabled) return res.status(409).json({ error: 'Enable QuickBooks pilot access before managing the pilot workflow.' });
  const status = ['onboarding', 'active', 'paused', 'graduated', 'offboarded'].includes(req.body?.status) ? req.body.status : null;
  const supportStatus = ['open', 'waiting_customer', 'resolved'].includes(req.body?.supportStatus) ? req.body.supportStatus : null;
  if (!status || !supportStatus) return res.status(400).json({ error: 'Choose valid pilot and support statuses.' });
  const feedback = String(req.body?.feedback || '').trim().slice(0, 10000) || null;
  const nextFollowUpAt = req.body?.nextFollowUpAt ? new Date(req.body.nextFollowUpAt) : null;
  if (nextFollowUpAt && Number.isNaN(nextFollowUpAt.getTime())) return res.status(400).json({ error: 'Choose a valid follow-up date.' });
  const [existing, issueCount] = await Promise.all([
    prisma.quickBooksPilot.findUnique({ where: { accountId: req.params.id }, include: { testRuns: { where: { status: 'passed' }, select: { id: true }, take: 1 } } }),
    prisma.quickBooksEntityLink.count({ where: { accountId: req.params.id, status: { in: ['failed', 'needs_review'] } } }),
  ]);
  const now = new Date();
  const milestone = (input, previous) => input === true ? previous || now : input === false ? null : previous || null;
  const data = { status, supportStatus, feedback, nextFollowUpAt, ownerUserId: req.body?.assignedToMe === true ? req.user.id : req.body?.assignedToMe === false ? null : existing?.ownerUserId || null, reviewedAt: milestone(req.body?.reviewed, existing?.reviewedAt), onboardingCompletedAt: milestone(req.body?.onboardingCompleted, existing?.onboardingCompletedAt), documentationSharedAt: milestone(req.body?.documentationShared, existing?.documentationSharedAt), firstCycleCompletedAt: milestone(req.body?.firstCycleCompleted, existing?.firstCycleCompletedAt), secondCycleCompletedAt: milestone(req.body?.secondCycleCompleted, existing?.secondCycleCompletedAt) };
  const graduation = quickBooksPilotGraduationReadiness({ pilot: data, hasPassedTest: !!existing?.testRuns?.length, issueCount });
  if ((req.body?.approved === true || status === 'graduated') && !graduation.ready) return res.status(409).json({ error: 'Complete every graduation requirement before approving this pilot.', graduation });
  data.approvedAt = req.body?.approved === true ? existing?.approvedAt || now : req.body?.approved === false ? null : existing?.approvedAt || null;
  const pilot = await prisma.$transaction(async (tx) => {
    const updated = await tx.quickBooksPilot.upsert({ where: { accountId: req.params.id }, update: data, create: { accountId: req.params.id, ...data }, include: { owner: true } });
    await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'quickbooks_pilot_updated', summary: `QuickBooks pilot updated: ${status}`, metadata: { status, supportStatus, reviewed: !!updated.reviewedAt, approved: !!updated.approvedAt, assigned: !!updated.ownerUserId } } });
    return updated;
  });
  res.json({ pilot: { status: pilot.status, supportStatus: pilot.supportStatus, owner: pilot.owner ? { id: pilot.owner.id, firstName: pilot.owner.firstName, lastName: pilot.owner.lastName } : null, reviewedAt: pilot.reviewedAt, approvedAt: pilot.approvedAt, onboardingCompletedAt: pilot.onboardingCompletedAt, documentationSharedAt: pilot.documentationSharedAt, firstCycleCompletedAt: pilot.firstCycleCompletedAt, secondCycleCompletedAt: pilot.secondCycleCompletedAt, nextFollowUpAt: pilot.nextFollowUpAt, feedback: pilot.feedback || '', graduation } });
}));

router.post('/accounts/:id/quickbooks-pilot-tests', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const account = await prisma.account.findUnique({ where: { id: req.params.id }, select: { id: true, quickBooksAccessEnabled: true } });
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  if (!account.quickBooksAccessEnabled) return res.status(409).json({ error: 'Enable QuickBooks pilot access before starting a test run.' });
  const run = await prisma.$transaction(async (tx) => {
    const pilot = await tx.quickBooksPilot.upsert({ where: { accountId: account.id }, update: {}, create: { accountId: account.id, ownerUserId: req.user.id } });
    const created = await tx.quickBooksPilotTestRun.create({ data: { pilotId: pilot.id, testedById: req.user.id, results: Object.fromEntries(QUICKBOOKS_PILOT_TEST_STEPS.map((step) => [step, { result: 'pending', evidence: '' }])) }, include: { testedBy: true } });
    await tx.accountActivity.create({ data: { accountId: account.id, actorUserId: req.user.id, type: 'quickbooks_pilot_test_started', summary: 'QuickBooks controlled pilot test started', metadata: { runId: created.id } } });
    return created;
  });
  res.status(201).json({ run: { id: run.id, status: run.status, results: run.results, startedAt: run.startedAt, completedAt: run.completedAt, testedBy: { firstName: run.testedBy.firstName, lastName: run.testedBy.lastName } } });
}));

router.patch('/accounts/:id/quickbooks-pilot-tests/:runId', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const run = await prisma.quickBooksPilotTestRun.findFirst({ where: { id: req.params.runId, pilot: { accountId: req.params.id } }, include: { testedBy: true } });
  if (!run) return res.status(404).json({ error: 'Pilot test run not found.' });
  let update;
  try { update = updateQuickBooksPilotTestResults(run.results, req.body?.step, req.body?.result, req.body?.evidence); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const completedAt = update.complete ? run.completedAt || new Date() : null;
  const saved = await prisma.$transaction(async (tx) => {
    const updated = await tx.quickBooksPilotTestRun.update({ where: { id: run.id }, data: { results: update.results, status: update.status, completedAt }, include: { testedBy: true } });
    if (update.complete && !run.completedAt) await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'quickbooks_pilot_test_completed', summary: `QuickBooks controlled pilot test ${update.status}`, metadata: { runId: run.id, status: update.status } } });
    return updated;
  });
  res.json({ run: { id: saved.id, status: saved.status, results: saved.results, startedAt: saved.startedAt, completedAt: saved.completedAt, testedBy: saved.testedBy ? { firstName: saved.testedBy.firstName, lastName: saved.testedBy.lastName } : null } });
}));

// Provisioning remains an operator action for launch: GigWorks handles the
// carrier/Twilio registration, then records the approved number here. This
// keeps Twilio credentials and compliance complexity out of customer hands.
router.patch('/accounts/:id/messaging', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const status = ['requested', 'pending', 'active', 'suspended', 'rejected'].includes(req.body?.status) ? req.body.status : null;
  if (!status) return res.status(400).json({ error: 'Select a valid messaging status.' });
  const phoneNumber = req.body?.phoneNumber ? normalizeE164(req.body.phoneNumber) : null;
  if (status === 'active' && !phoneNumber) return res.status(400).json({ error: 'An active messaging account requires a valid dedicated phone number.' });
  const monthlyMessageLimit = req.body?.monthlyMessageLimit === null || req.body?.monthlyMessageLimit === '' ? null : Number.parseInt(req.body?.monthlyMessageLimit, 10);
  if (monthlyMessageLimit !== null && (!Number.isInteger(monthlyMessageLimit) || monthlyMessageLimit < 1 || monthlyMessageLimit > 1000000)) return res.status(400).json({ error: 'Message allowance must be between 1 and 1,000,000.' });
  let whatsappSender;
  if (req.body?.whatsappSender !== undefined) {
    whatsappSender = String(req.body.whatsappSender || '').trim() ? normalizeE164(String(req.body.whatsappSender).replace(/^whatsapp:/i, '')) : null;
    if (req.body.whatsappSender && !whatsappSender) return res.status(400).json({ error: 'Enter a valid WhatsApp sender number.' });
  }
  const existingAccount = await prisma.account.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!existingAccount) return res.status(404).json({ error: 'Account not found.' });
  const now = new Date();
  const common = { ...(whatsappSender !== undefined ? { whatsappSender } : {}), status, phoneNumber, providerNumberSid: String(req.body?.providerNumberSid || '').trim() || null, messagingServiceSid: String(req.body?.messagingServiceSid || '').trim() || null, monthlyMessageLimit, internalNote: String(req.body?.internalNote || '').trim().slice(0, 5000) || null, ...(status === 'active' ? { activatedAt: now, suspendedAt: null } : {}), ...(status === 'suspended' ? { suspendedAt: now } : {}) };
  const profile = await prisma.$transaction(async (tx) => {
    const updated = await tx.messagingProfile.upsert({ where: { accountId: req.params.id }, update: common, create: { accountId: req.params.id, ...common } });
    await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'sms_status_changed', summary: `Messaging status changed to ${status}`, metadata: { status, phoneNumber: phoneNumber ? displayPhone(phoneNumber) : null, monthlyMessageLimit } } });
    return updated;
  });
  res.json({ messaging: { status: profile.status, phoneNumber: profile.phoneNumber, phoneDisplay: displayPhone(profile.phoneNumber), monthlyMessageLimit: profile.monthlyMessageLimit, currentPeriodCount: profile.currentPeriodCount } });
}));

router.patch('/accounts/:id/plan', requireAdminPermission('manageAccountStatus'), asyncHandler(async (req, res) => {
  const planTier = ['solo', 'team', 'studio', 'agency'].includes(req.body?.planTier) ? req.body.planTier : null;
  if (!planTier) return res.status(400).json({ error: 'Select a valid plan.' });
  const seatLimits = { solo: 1, team: 2, studio: 5, agency: null };
  const existing = await prisma.account.findUnique({ where: { id: req.params.id }, select: { planTier: true } });
  if (!existing) return res.status(404).json({ error: 'Account not found.' });
  const account = await prisma.$transaction(async (tx) => {
    const updated = await tx.account.update({ where: { id: req.params.id }, data: { planTier, seatLimit: seatLimits[planTier], ...(planTier === 'agency' ? { subscriptionStatus: 'active', billingInterval: null, agencyGroupLimit: 2 } : {}) } });
    await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'plan_changed', summary: `Plan changed to ${planTier}`, metadata: { from: existing.planTier, to: planTier } } });
    return updated;
  });
  res.json({ planTier: account.planTier, seatLimit: account.seatLimit, subscriptionStatus: account.subscriptionStatus });
}));

const ACCOUNT_NOTE_CATEGORIES = ['general', 'sales', 'onboarding', 'billing', 'support', 'risk'];
router.post('/accounts/:id/notes', asyncHandler(async (req, res) => {
  const { body, category, pinned, followUpAt } = req.body || {};
  if (!body?.trim()) return res.status(400).json({ error: 'Note text is required.' });
  const noteCategory = ACCOUNT_NOTE_CATEGORIES.includes(category) ? category : 'general';
  const followUp = followUpAt ? new Date(followUpAt) : null;
  if (followUpAt && Number.isNaN(followUp.getTime())) return res.status(400).json({ error: 'Follow-up date is invalid.' });
  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.accountAdminNote.create({ data: { accountId: req.params.id, authorUserId: req.user.id, body: body.trim().slice(0, 5000), category: noteCategory, pinned: pinned === true, followUpAt: followUp }, include: { author: true } });
    await tx.accountActivity.create({ data: { accountId: req.params.id, actorUserId: req.user.id, type: 'admin_note_added', summary: `Admin note added · ${noteCategory}`, metadata: { noteId: created.id, category: noteCategory, followUpAt: followUp?.toISOString() || null } } });
    return created;
  });
  res.status(201).json({ note: { id: note.id, body: note.body, category: note.category, pinned: note.pinned, followUpAt: note.followUpAt, createdAt: note.createdAt, author: note.author ? { firstName: note.author.firstName, lastName: note.author.lastName } : null } });
}));

router.patch('/accounts/:accountId/notes/:noteId', asyncHandler(async (req, res) => {
  const data = {};
  if (typeof req.body?.pinned === 'boolean') data.pinned = req.body.pinned;
  if (req.body?.followUpAt !== undefined) {
    const followUp = req.body.followUpAt ? new Date(req.body.followUpAt) : null;
    if (followUp && Number.isNaN(followUp.getTime())) return res.status(400).json({ error: 'Follow-up date is invalid.' });
    data.followUpAt = followUp;
  }
  if (!Object.keys(data).length) return res.status(400).json({ error: 'Nothing to update.' });
  const updated = await prisma.accountAdminNote.updateMany({ where: { id: req.params.noteId, accountId: req.params.accountId }, data });
  if (updated.count !== 1) return res.status(404).json({ error: 'Note not found.' });
  const note = await prisma.accountAdminNote.findUnique({ where: { id: req.params.noteId }, include: { author: true } });
  res.json({ note: { id: note.id, body: note.body, category: note.category, pinned: note.pinned, followUpAt: note.followUpAt, createdAt: note.createdAt, author: note.author ? { firstName: note.author.firstName, lastName: note.author.lastName } : null } });
}));

// Shared by POST /accounts and POST /platform-admins/invite — both create a
// brand-new User (+ their own Account/Membership, so they're never stuck on
// NoAccountAccessPage) with no password, then email a set-your-password
// link reusing the exact forgot-password reset mechanism.
const ADMIN_PERMISSION_KEYS = ['manageAccounts', 'manageAccountStatus', 'manageSupport', 'manageAdmins', 'manageWebsite'];

// Defensive allowlist — only known keys, coerced to plain booleans, so a
// malformed/extra request-body field can never end up stored as-is.
function sanitizeAdminPermissions(input) {
  const result = {};
  for (const key of ADMIN_PERMISSION_KEYS) result[key] = !!input?.[key];
  return result;
}

// A caller holding only a subset of ADMIN_PERMISSION_KEYS (e.g. just
// manageAdmins, from the router.use('/platform-admins', ...) gate above)
// must never be able to grant themself or anyone else a key they don't
// already hold — otherwise manageAdmins alone is a path to full platform-
// admin access via a self-issued PATCH. The owner's access is implicit/
// full and isn't stored as adminPermissions, so this is a no-op for them.
function clampToCallerPermissions(req, input) {
  const sanitized = sanitizeAdminPermissions(input);
  if (req.user?.isPlatformOwner) return sanitized;
  const callerPermissions = req.user?.adminPermissions || {};
  for (const key of ADMIN_PERMISSION_KEYS) {
    if (sanitized[key] && !callerPermissions[key]) sanitized[key] = false;
  }
  return sanitized;
}

// Shared by the initial invite (createInvitedUser below) and the
// "Resend invite" action — same token-issuing logic either way, since a
// resend is really just "do the invite-link part again" for a user that
// already exists. Revokes any outstanding invite tokens for this user
// first so an old, previously-emailed link can't still work after a fresh
// one is issued — same reasoning as /auth/reset-password's own cleanup on
// successful use, just proactive here instead of after the fact.
async function issueInviteToken(userId, purpose, expiration) {
  await prisma.passwordResetToken.updateMany({
    where: { userId, purpose, revokedAt: null, usedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = generateToken();
  const resolvedExpiration = resolveLinkExpiration(expiration, { defaultPreset: '7_days' });
  if (resolvedExpiration.error) throw Object.assign(new Error(resolvedExpiration.error), { status: 400 });
  await prisma.passwordResetToken.create({
    data: { userId, tokenHash: hashToken(token), purpose, expiresAt: resolvedExpiration.expiresAt },
  });
  return {
    setupUrl: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${token}&invite=1`,
    expirationCopy: resolvedExpiration.expiresAt
      ? `This link expires ${resolvedExpiration.expiresAt.toLocaleString()}.`
      : 'This invitation does not expire unless an administrator revokes or replaces it.',
  };
}

// One template, three tones (design partner / admin / plain team invite) —
// a real button instead of a raw link, matching every other transactional
// email in this app (buildActionEmailHtml, mailer.js).
async function sendInviteEmail({ to, inviterName, grantAdmin, requireAgreements, setupUrl, expirationCopy }) {
  const subject = requireAgreements
    ? "You're invited to be a GigWorks design partner"
    : grantAdmin
    ? "You've been invited to GigWorks as an admin"
    : "You've been invited to GigWorks";
  const bodyHtml = requireAgreements
    ? `<p>${escapeHtml(inviterName)} is inviting you to be a test user and design partner for GigWorks — band and orchestra management software for entertainment agencies and bandleaders.</p><p>As a design partner, you'll get free access while you help shape the product with real-world feedback. Set up your account below to get started.</p><p style="color:#94a3b8;">${escapeHtml(expirationCopy)}</p>`
    : `<p>${escapeHtml(inviterName)} has ${grantAdmin ? 'invited you to GigWorks with admin access' : 'created a GigWorks account for you'}. Set up your account below to get started.</p><p style="color:#94a3b8;">${escapeHtml(expirationCopy)}</p>`;
  await sendMail({
    from: buildFromHeader(),
    to,
    subject,
    html: buildActionEmailHtml({
      heading: requireAgreements ? "You're invited to be a design partner" : "You're invited to GigWorks",
      bodyHtml,
      buttonText: 'Set Up Your Account',
      buttonUrl: setupUrl,
    }),
  });
}

async function createInvitedUser({ firstName, lastName, email, expiration, requireAgreements = false }, { grantAdmin = false, permissions, approvedById, inviterName = 'A GigWorks admin' } = {}) {
  const normalizedEmail = normalizeValidEmail(email);
  if (!normalizedEmail) throw Object.assign(new Error('A valid email address is required.'), { status: 400 });

  // Fetched outside the transaction below — this is a read against the
  // shared website config, not something that needs to be transactionally
  // consistent with the account/user creation itself.
  const legal = requireAgreements ? (await getWebsiteAdminConfig()).legal : null;

  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: normalizedEmail,
          passwordHash: null,
          isPlatformAdmin: grantAdmin,
          adminPermissions: grantAdmin ? sanitizeAdminPermissions(permissions) : {},
        },
      });
      // approvedAt set immediately — an admin created this account directly,
      // so it was never really "unreviewed" the way a cold public self-signup
      // is (see schema.prisma's Account.approvedAt).
      const account = await tx.account.create({
        data: {
          approvedAt: new Date(),
          approvedById,
          ...(requireAgreements ? { isDesignPartner: true, agreementsRequiredAt: new Date() } : {}),
        },
      });
      await tx.membership.create({
        data: { userId: newUser.id, accountId: account.id, role: 'owner', permissions: allPermissions() },
      });
      // Design partner program (server/src/lib/designPartnerAgreements.js) —
      // frozen at creation time since the signer's name is already known
      // here; membership.js's attachMembership blocks all account-scoped
      // access until both rows below are signed (see SignAgreementsPage.jsx).
      if (requireAgreements) {
        const signerName = `${firstName.trim()} ${lastName.trim()}`;
        const documents = buildAgreementDocuments({ signerName, entityName: legal.entityName, governingLaw: legal.governingLaw, contactEmail: legal.contactEmail });
        await tx.designPartnerAgreement.createMany({
          data: documents.map((doc) => ({ accountId: account.id, type: doc.type, documentText: doc.documentText })),
        });
      }
      await tx.accountActivity.create({ data: { accountId: account.id, actorUserId: approvedById || null, type: 'account_created', summary: requireAgreements ? 'Account created by platform admin (design partner)' : 'Account created by platform admin', metadata: { source: 'admin', designPartner: requireAgreements } } });
      return newUser;
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw Object.assign(new Error('An account with that email already exists.'), { status: 409 });
    }
    throw err;
  }

  const purpose = grantAdmin ? 'platform_admin_invite' : 'account_invite';
  const { setupUrl, expirationCopy } = await issueInviteToken(user.id, purpose, expiration);
  try {
    await sendInviteEmail({ to: normalizedEmail, inviterName, grantAdmin, requireAgreements, setupUrl, expirationCopy });
  } catch {
    // best effort — the account still exists even if the invite email fails to send
  }

  return user;
}

router.post('/accounts/test', asyncHandler(async (req, res) => {
  try {
    const account = await createTestAccount(prisma, req.body || {}, req.user.id, allPermissions());
    res.status(201).json({ account });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

router.post('/accounts', asyncHandler(async (req, res) => {
  const { firstName, lastName, email, expiration, requireAgreements } = req.body || {};
  if (!firstName?.trim() || !lastName?.trim() || !normalizeValidEmail(email)) {
    return res.status(400).json({ error: 'First name, last name, and a valid email address are required.' });
  }
  try {
    await createInvitedUser({ firstName, lastName, email, expiration, requireAgreements: !!requireAgreements }, { approvedById: req.user.id, inviterName: `${req.user.firstName} ${req.user.lastName}`.trim() });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
  res.status(201).json({ ok: true });
}));

// For an account still sitting in "Invited" status (owner has never set a
// password) — issues a fresh token/link and re-sends the same invite email
// createInvitedUser above sends, using this account's own already-decided
// isDesignPartner/isPlatformAdmin state rather than letting the caller
// re-specify them (those aren't things a resend should be able to change).
router.post('/accounts/:id/resend-invite', asyncHandler(async (req, res) => {
  const account = await prisma.account.findUnique({
    where: { id: req.params.id },
    include: { memberships: { where: { role: 'owner' }, include: { user: true } } },
  });
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  const owner = account.memberships[0]?.user;
  if (!owner) return res.status(404).json({ error: 'This account has no owner to invite.' });
  if (owner.passwordHash) return res.status(400).json({ error: 'This invite has already been used — the account owner has already set a password.' });

  const grantAdmin = owner.isPlatformAdmin;
  const purpose = grantAdmin ? 'platform_admin_invite' : 'account_invite';
  const { setupUrl, expirationCopy } = await issueInviteToken(owner.id, purpose, req.body?.expiration);
  await sendInviteEmail({
    to: owner.email,
    inviterName: `${req.user.firstName} ${req.user.lastName}`.trim(),
    grantAdmin,
    requireAgreements: account.isDesignPartner,
    setupUrl,
    expirationCopy,
  });
  await prisma.accountActivity.create({ data: { accountId: account.id, actorUserId: req.user.id, type: 'invite_resent', summary: 'Invite email resent by platform admin', metadata: {} } });
  res.json({ ok: true });
}));

// Disabling/enabling is a materially more consequential action than plain
// account viewing/creation, so it needs its own stricter permission on top
// of the blanket 'manageAccounts' gate this route already sits behind.
function requireManageAccountStatus(req, res) {
  if (req.user?.isPlatformOwner || req.user?.adminPermissions?.manageAccountStatus) return true;
  res.status(403).json({ error: 'Not authorized.' });
  return false;
}

router.patch('/accounts/:id', asyncHandler(async (req, res) => {
  if (!requireManageAccountStatus(req, res)) return;
  const { disabled, reason, allVerticalsEnabled, vertical, approved } = req.body || {};
  const data = {};
  // One-way — there's no "un-approve" here, revoking access after the fact
  // is what disable is for. approved: false is accepted as a no-op rather
  // than rejected, so a caller that always sends the field doesn't need to
  // special-case the true/false split.
  if (approved === true) {
    data.approvedAt = new Date();
    data.approvedById = req.user.id;
  }
  if (disabled !== undefined) {
    if (typeof disabled !== 'boolean') {
      return res.status(400).json({ error: 'disabled must be a boolean.' });
    }
    if (disabled && !reason?.trim()) {
      return res.status(400).json({ error: 'A reason is required to disable an account.' });
    }
    Object.assign(data, disabled
      ? { disabledAt: new Date(), disabledReason: reason.trim(), disabledById: req.user.id }
      : { disabledAt: null, disabledReason: null, disabledById: null });
  }
  // Manual multi-vertical unlock — no billing gate yet, see verticals.js.
  if (allVerticalsEnabled !== undefined) {
    if (typeof allVerticalsEnabled !== 'boolean') {
      return res.status(400).json({ error: 'allVerticalsEnabled must be a boolean.' });
    }
    data.allVerticalsEnabled = allVerticalsEnabled;
  }
  if (vertical !== undefined) {
    if (!VERTICALS.includes(vertical)) {
      return res.status(400).json({ error: 'Invalid vertical.' });
    }
    data.vertical = vertical;
  }
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: 'Nothing to update.' });
  }
  const account = await prisma.$transaction(async (tx) => {
    const previous = await tx.account.findUnique({ where: { id: req.params.id } });
    if (!previous) throw Object.assign(new Error('Account not found.'), { status: 404 });
    const updated = await tx.account.update({ where: { id: req.params.id }, data, include: { disabledBy: true, approvedBy: true } });
    const entries = [];
    if (approved === true && !previous.approvedAt) entries.push({ type: 'account_approved', summary: 'Account approved', metadata: {} });
    if (disabled === true && !previous.disabledAt) entries.push({ type: 'account_disabled', summary: 'Account disabled', metadata: { reason: reason.trim() } });
    if (disabled === false && previous.disabledAt) entries.push({ type: 'account_enabled', summary: 'Account re-enabled', metadata: {} });
    if (vertical !== undefined && vertical !== previous.vertical) entries.push({ type: 'vertical_changed', summary: `Business type changed to ${vertical}`, metadata: { from: previous.vertical, to: vertical } });
    if (allVerticalsEnabled !== undefined && allVerticalsEnabled !== previous.allVerticalsEnabled) entries.push({ type: 'vertical_access_changed', summary: allVerticalsEnabled ? 'All business types enabled' : 'Restricted to primary business type', metadata: { enabled: allVerticalsEnabled } });
    if (entries.length) await tx.accountActivity.createMany({ data: entries.map((entry) => ({ accountId: req.params.id, actorUserId: req.user.id, ...entry })) });
    return updated;
  });
  res.json({
    ok: true,
    disabledAt: account.disabledAt,
    disabledReason: account.disabledReason,
    disabledBy: account.disabledBy ? { firstName: account.disabledBy.firstName, lastName: account.disabledBy.lastName } : null,
    approvedAt: account.approvedAt,
    approvedBy: account.approvedBy ? { firstName: account.approvedBy.firstName, lastName: account.approvedBy.lastName } : null,
    allVerticalsEnabled: account.allVerticalsEnabled,
    vertical: account.vertical,
  });
}));

router.delete('/accounts/:id', asyncHandler(async (req, res) => {
  if (!requireManageAccountStatus(req, res)) return;
  // Deleting just the Account would cascade-remove its Memberships but leave
  // the member Users behind — since User.email is unique, that silently
  // blocks re-inviting the same email later. Delete the users first so their
  // email frees up.
  const memberships = await prisma.membership.findMany({
    where: { accountId: req.params.id },
    select: { userId: true },
  });
  await prisma.$transaction([
    prisma.user.deleteMany({ where: { id: { in: memberships.map((m) => m.userId) } } }),
    prisma.account.delete({ where: { id: req.params.id } }),
  ]);
  res.json({ ok: true });
}));

// Assistant cost and usage over the last N days (default 30): what the AI chat costs,
// how much the prompt cache saves, and which accounts use it most. Estimated from token
// counts at list prices; the provider invoice is the source of truth.
router.get('/assistant-usage', requireAdminPermission('manageAccounts'), asyncHandler(async (req, res) => {
  const days = Math.min(365, Math.max(1, Number.parseInt(req.query.days, 10) || 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const where = { createdAt: { gte: since } };
  const [totals, failed, byAccount, slowest] = await Promise.all([
    prisma.assistantUsage.aggregate({ where, _count: true, _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, requests: true, toolCalls: true, costUsd: true, durationMs: true }, _max: { costUsd: true, durationMs: true } }),
    prisma.assistantUsage.count({ where: { ...where, failed: true } }),
    prisma.assistantUsage.groupBy({ by: ['accountId'], where, _count: true, _sum: { costUsd: true, inputTokens: true, outputTokens: true }, orderBy: { _sum: { costUsd: 'desc' } }, take: 10 }),
    prisma.assistantUsage.findMany({ where, orderBy: { costUsd: 'desc' }, take: 5, select: { accountId: true, costUsd: true, requests: true, toolCalls: true, inputTokens: true, outputTokens: true, durationMs: true, createdAt: true } }),
  ]);
  const accounts = await prisma.account.findMany({ where: { id: { in: [...new Set([...byAccount, ...slowest].map((row) => row.accountId))] } }, select: { id: true, name: true } });
  const nameById = new Map(accounts.map((account) => [account.id, account.name]));
  const sum = totals._sum;
  const asks = totals._count;
  const cachedShare = (sum.inputTokens || 0) + (sum.cacheReadTokens || 0) + (sum.cacheWriteTokens || 0);
  res.json({
    days,
    asks,
    failed,
    estimatedCostUsd: sum.costUsd || 0,
    averageCostPerAskUsd: asks ? (sum.costUsd || 0) / asks : 0,
    mostExpensiveAskUsd: totals._max.costUsd || 0,
    averageModelRequestsPerAsk: asks ? (sum.requests || 0) / asks : 0,
    averageToolCallsPerAsk: asks ? (sum.toolCalls || 0) / asks : 0,
    averageSeconds: asks ? (sum.durationMs || 0) / asks / 1000 : 0,
    tokens: { input: sum.inputTokens || 0, output: sum.outputTokens || 0, cacheRead: sum.cacheReadTokens || 0, cacheWrite: sum.cacheWriteTokens || 0 },
    cacheReadShare: cachedShare ? (sum.cacheReadTokens || 0) / cachedShare : 0,
    topAccounts: byAccount.map((row) => ({ accountId: row.accountId, name: nameById.get(row.accountId) || null, asks: row._count, estimatedCostUsd: row._sum.costUsd || 0 })),
    mostExpensiveAsks: slowest.map((row) => ({ ...row, accountName: nameById.get(row.accountId) || null })),
  });
}));

router.get('/website/config', asyncHandler(async (req, res) => {
  res.json({ config: await getWebsiteAdminConfig() });
}));

// publishedById is a loose string (see WebsiteSettingVersion's schema
// comment, same non-FK convention as WebsiteSetting.updatedById) — resolved
// to a name here with one lookup rather than a Prisma relation include.
router.get('/website/history', asyncHandler(async (req, res) => {
  const versions = await prisma.websiteSettingVersion.findMany({ orderBy: { publishedAt: 'desc' }, take: 20, select: { id: true, publishedAt: true, publishedById: true } });
  const userIds = [...new Set(versions.map((v) => v.publishedById).filter(Boolean))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const userById = new Map(users.map((u) => [u.id, u]));
  res.json({ versions: versions.map((v) => ({ id: v.id, publishedAt: v.publishedAt, publishedBy: userById.get(v.publishedById) ? { firstName: userById.get(v.publishedById).firstName, lastName: userById.get(v.publishedById).lastName } : null })) });
}));

router.get('/website/history/:id', asyncHandler(async (req, res) => {
  const version = await prisma.websiteSettingVersion.findUnique({ where: { id: req.params.id } });
  if (!version) return res.status(404).json({ error: 'Version not found.' });
  res.json({ config: normalizeWebsiteConfig(version.config) });
}));

function reviewRequestLink(request) { return `${process.env.FRONTEND_URL || 'http://localhost:5173'}/review/${request.publicToken}`; }
function serializeReviewRequest(request) {
  return { ...request, tokenHash: undefined, publicToken: undefined, reviewLink: reviewRequestLink(request) };
}
async function emailReviewRequest(request) {
  await sendMail({
    from: buildFromHeader(), to: request.recipientEmail, subject: 'Share your experience with GigWorks',
    html: buildActionEmailHtml({ heading: 'How is GigWorks working for you?', bodyHtml: `<p>Hi ${escapeHtml(request.recipientName) || 'there'},</p><p>We'd value your honest feedback about GigWorks. Your review will be moderated before anything is displayed publicly.</p>`, buttonText: 'Write a review', buttonUrl: reviewRequestLink(request) }),
  });
  return prisma.websiteReviewRequest.update({ where: { id: request.id }, data: { sentAt: new Date() } });
}

router.get('/website/review-requests', asyncHandler(async (req, res) => {
  const requests = await prisma.websiteReviewRequest.findMany({ orderBy: { createdAt: 'desc' } });
  res.json({ requests: requests.map(serializeReviewRequest) });
}));

router.post('/website/review-requests', asyncHandler(async (req, res) => {
  const { recipientName, recipientEmail, groupName, sendEmail } = req.body || {};
  const email = recipientEmail?.trim().toLowerCase();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'A valid customer email is required.' });
  const token = generateToken();
  let request = await prisma.websiteReviewRequest.create({ data: { tokenHash: hashToken(token), publicToken: token, recipientName: recipientName?.trim().slice(0, 120) || null, recipientEmail: email, requestedGroupName: groupName?.trim().slice(0, 140) || null, expiresAt: new Date(Date.now() + REVIEW_LINK_TTL_MS) } });
  let emailError = null;
  if (sendEmail === true) {
    try { request = await emailReviewRequest(request); }
    catch (err) { console.error(`Failed to send review request ${request.id}:`, err); emailError = 'The link was created, but the email could not be sent. Copy the link and share it manually.'; }
  }
  res.status(201).json({ request: serializeReviewRequest(request), emailError });
}));

router.post('/website/review-requests/:id/send', asyncHandler(async (req, res) => {
  let request = await prisma.websiteReviewRequest.findUnique({ where: { id: req.params.id } });
  if (!request) return res.status(404).json({ error: 'Review request not found.' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Only open review requests can be sent.' });
  if (request.expiresAt <= new Date()) {
    const token = generateToken();
    request = await prisma.websiteReviewRequest.update({ where: { id: request.id }, data: { tokenHash: hashToken(token), publicToken: token, expiresAt: new Date(Date.now() + REVIEW_LINK_TTL_MS) } });
  }
  request = await emailReviewRequest(request);
  res.json({ request: serializeReviewRequest(request) });
}));

router.post('/website/review-requests/:id/approve', asyncHandler(async (req, res) => {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.websiteReviewRequest.findUnique({ where: { id: req.params.id } });
    if (!request) return { error: 'Review request not found.', status: 404 };
    if (request.status !== 'submitted') return { error: 'Only pending submissions can be approved.', status: 409 };
    const row = await tx.websiteSetting.findUnique({ where: { id: 'main' } });
    const config = normalizeWebsiteConfig(row?.config || {});
    const reviewId = `submission-${request.id}`;
    if (!config.testimonials.reviews.some((review) => review.id === reviewId)) config.testimonials.reviews.unshift({ id: reviewId, groupName: request.groupName, reviewerName: request.reviewerName || '', groupType: request.groupType || '', quote: request.quote, rating: request.rating, published: false, featured: false, storyPublished: false, storyTitle: request.storyTitle || '', storySummary: request.storySummary || '', storyBody: request.storyBody || '' });
    const normalized = normalizeWebsiteConfig(config);
    await tx.websiteSetting.upsert({ where: { id: 'main' }, create: { id: 'main', config: normalized, updatedById: req.user.id }, update: { config: normalized, updatedById: req.user.id } });
    const updated = await tx.websiteReviewRequest.update({ where: { id: request.id }, data: { status: 'approved', reviewedAt: new Date() } });
    return { request: updated, config: normalized };
  });
  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ request: serializeReviewRequest(result.request), config: result.config });
}));

router.post('/website/review-requests/:id/decline', asyncHandler(async (req, res) => {
  const updated = await prisma.websiteReviewRequest.updateMany({ where: { id: req.params.id, status: 'submitted' }, data: { status: 'declined', reviewedAt: new Date() } });
  if (updated.count !== 1) return res.status(409).json({ error: 'Only pending submissions can be declined.' });
  const request = await prisma.websiteReviewRequest.findUnique({ where: { id: req.params.id } });
  res.json({ request: serializeReviewRequest(request) });
}));

router.put('/website/config', asyncHandler(async (req, res) => {
  const existingRow = await prisma.websiteSetting.findUnique({ where: { id: 'main' } });
  const current = normalizeWebsiteConfig(existingRow?.config || DEFAULT_WEBSITE_CONFIG);
  const config = normalizeWebsiteConfig(req.body?.config);
  let stripe = null;
  for (const tier of config.pricing.tiers) {
    const previous = current.pricing.tiers.find((item) => item.id === tier.id);
    // Agency checkout uses a calculated recurring price based on the chosen
    // group count, so there is intentionally no single reusable Stripe Price.
    if (tier.id === 'agency') continue;
    for (const interval of ['month', 'year']) {
      const amountKey = interval === 'month' ? 'monthlyAmountCents' : 'annualAmountCents';
      const priceKey = interval === 'month' ? 'monthlyPriceId' : 'annualPriceId';
      tier[priceKey] = previous?.[priceKey] || null;
      if (tier[amountKey] === previous?.[amountKey]) continue;
      stripe ||= getStripeClient();
      const oldPriceId = previous?.[priceKey] || priceIdFor(tier.id, interval);
      if (!oldPriceId) return res.status(400).json({ error: `Stripe is not configured for the ${tier.name} ${interval}ly plan.` });
      const oldPrice = await stripe.prices.retrieve(oldPriceId);
      const newPrice = await stripe.prices.create({
        currency: oldPrice.currency || 'usd',
        unit_amount: tier[amountKey],
        recurring: { interval },
        product: typeof oldPrice.product === 'string' ? oldPrice.product : oldPrice.product.id,
        metadata: { gigworksTier: tier.id, gigworksInterval: interval },
      });
      tier[priceKey] = newPrice.id;
    }
  }
  await prisma.$transaction([
    ...(existingRow ? [prisma.websiteSettingVersion.create({ data: { config: existingRow.config, publishedById: existingRow.updatedById, publishedAt: existingRow.updatedAt } })] : []),
    prisma.websiteSetting.upsert({
      where: { id: 'main' },
      create: { id: 'main', config, updatedById: req.user.id },
      update: { config, updatedById: req.user.id },
    }),
  ]);
  // Best-effort cleanup, not correctness-critical — keep only the most
  // recent 20 snapshots so this table doesn't grow unbounded.
  const staleIds = (await prisma.websiteSettingVersion.findMany({ orderBy: { publishedAt: 'desc' }, skip: 20, select: { id: true } })).map((v) => v.id);
  if (staleIds.length) await prisma.websiteSettingVersion.deleteMany({ where: { id: { in: staleIds } } });
  res.json({ config });
}));

router.get('/waitlist', asyncHandler(async (req, res) => {
  const entries = await prisma.waitlistEntry.findMany({
    where: { type: 'waitlist' },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ entries });
}));

router.patch('/waitlist/:id', asyncHandler(async (req, res) => {
  const allowed = ['new', 'contacted', 'converted', 'archived'];
  if (!allowed.includes(req.body?.status)) return res.status(400).json({ error: 'Invalid waitlist status.' });
  const entry = await prisma.waitlistEntry.update({
    where: { id: req.params.id },
    data: { status: req.body.status },
  });
  res.json({ entry });
}));

function serializeThread(thread) {
  const unreadFromUser = thread.messages.filter((m) => m.direction === 'user' && !m.readAt).length;
  // Last message overall (regardless of read state) — if the customer spoke last on
  // an open thread, nobody has answered them yet, which is a different signal than
  // "unread" (viewing the thread marks messages read without necessarily replying).
  const lastMessage = thread.messages.reduce((latest, m) => (!latest || m.createdAt > latest.createdAt ? m : latest), null);
  const awaitingReply = thread.status === 'open' && lastMessage?.direction === 'user';
  return {
    id: thread.id,
    ticketNumber: thread.ticketNumber,
    subject: thread.subject,
    status: thread.status,
    priority: thread.priority,
    closedReason: thread.closedReason,
    closedReasonDetail: thread.closedReasonDetail,
    satisfactionRating: thread.satisfactionRating,
    satisfactionComment: thread.satisfactionComment,
    assignedAdminId: thread.assignedAdminId,
    assignedAdmin: thread.assignedAdmin ? { firstName: thread.assignedAdmin.firstName, lastName: thread.assignedAdmin.lastName } : null,
    lastMessageAt: thread.lastMessageAt,
    createdAt: thread.createdAt,
    unreadFromUser,
    awaitingReply,
    waitingSince: awaitingReply ? lastMessage.createdAt : null,
    account: { id: thread.account.id, owner: ownerOf(thread.account) },
  };
}

const attachmentSelect = { select: { id: true, filename: true, contentType: true, size: true } };
const CLOSE_REASON_LABELS = { completed: 'Completed', not_completed: 'Not Completed', other: 'Other' };

router.get('/support/threads', asyncHandler(async (req, res) => {
  const threads = await prisma.supportThread.findMany({
    include: {
      messages: { include: { attachments: attachmentSelect } },
      account: { include: { memberships: { include: { user: true } } } },
      assignedAdmin: true,
    },
    orderBy: { lastMessageAt: 'desc' },
  });
  res.json({ threads: threads.map(serializeThread) });
}));

// Assignee-picker options — deliberately its own route rather than reusing
// GET /platform-admins, which requires 'manageAdmins' and would 403 for a
// support-scoped admin populating their own ticket's assignee dropdown.
router.get('/support/assignable-admins', asyncHandler(async (req, res) => {
  const admins = await prisma.user.findMany({
    where: { OR: [{ isPlatformOwner: true }, { isPlatformAdmin: true }] },
    orderBy: { firstName: 'asc' },
  });
  const assignable = admins.filter((a) => a.isPlatformOwner || a.adminPermissions?.manageSupport);
  res.json({ admins: assignable.map((a) => ({ id: a.id, firstName: a.firstName, lastName: a.lastName })) });
}));

function serializeNote(note) {
  return { id: note.id, body: note.body, createdAt: note.createdAt, author: { firstName: note.author.firstName, lastName: note.author.lastName } };
}

router.get('/support/threads/:id', asyncHandler(async (req, res) => {
  const thread = await prisma.supportThread.findUnique({
    where: { id: req.params.id },
    include: {
      messages: { orderBy: { createdAt: 'asc' }, include: { attachments: attachmentSelect } },
      notes: { orderBy: { createdAt: 'asc' }, include: { author: true } },
      account: { include: { memberships: { include: { user: true } } } },
      assignedAdmin: true,
    },
  });
  if (!thread) return res.status(404).json({ error: 'Thread not found.' });
  res.json({ thread: { ...serializeThread(thread), messages: thread.messages, notes: thread.notes.map(serializeNote) } });
}));

router.patch('/support/threads/:id/read', asyncHandler(async (req, res) => {
  const thread = await prisma.supportThread.findUnique({ where: { id: req.params.id } });
  if (!thread) return res.status(404).json({ error: 'Thread not found.' });
  await prisma.supportMessage.updateMany({
    where: { threadId: thread.id, direction: 'user', readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ ok: true });
}));

router.post('/support/threads/:id/notes', asyncHandler(async (req, res) => {
  const { body } = req.body || {};
  if (!body?.trim()) return res.status(400).json({ error: 'Note body is required.' });

  const thread = await prisma.supportThread.findUnique({ where: { id: req.params.id } });
  if (!thread) return res.status(404).json({ error: 'Thread not found.' });

  const note = await prisma.supportNote.create({
    data: { threadId: thread.id, authorUserId: req.session.userId, body: body.trim() },
    include: { author: true },
  });
  res.status(201).json({ note: serializeNote(note) });
}));

router.post('/support/threads/:id/messages', requireCsrfHeader, uploadFiles, asyncHandler(async (req, res) => {
  const { body } = req.body || {};
  if (!body?.trim()) return res.status(400).json({ error: 'Message body is required.' });

  let thread = await prisma.supportThread.findUnique({
    where: { id: req.params.id },
    include: { account: { include: { memberships: { include: { user: true } } } } },
  });
  if (!thread) return res.status(404).json({ error: 'Thread not found.' });

  if (!thread.replyToAlias && process.env.RESEND_INBOUND_DOMAIN) {
    thread = await prisma.supportThread.update({
      where: { id: thread.id },
      data: { replyToAlias: `reply+support-${thread.id}@${process.env.RESEND_INBOUND_DOMAIN}` },
      include: { account: { include: { memberships: { include: { user: true } } } } },
    });
  }

  const dbAttachments = await attachmentsData(thread.accountId, req.files);
  const message = await prisma.supportMessage.create({
    data: {
      threadId: thread.id,
      direction: 'admin',
      senderUserId: req.session.userId,
      body: body.trim(),
      attachments: { create: dbAttachments },
    },
    include: { attachments: attachmentSelect },
  });
  await prisma.supportThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date() } });

  const owner = thread.account.memberships.find((m) => m.role === 'owner');
  if (owner) {
    const lastOutbound = await prisma.supportMessage.findFirst({
      where: { threadId: thread.id, direction: 'admin', resendMessageId: { not: null }, id: { not: message.id } },
      orderBy: { createdAt: 'desc' },
    });
    const headers = lastOutbound?.resendMessageId
      ? { 'In-Reply-To': lastOutbound.resendMessageId, References: lastOutbound.resendMessageId }
      : undefined;
    const attachments = (req.files || []).map((f) => ({
      content: f.buffer.toString('base64'),
      filename: f.originalname,
      contentType: f.mimetype || 'application/octet-stream',
    }));

    try {
      const sent = await sendMail({
        from: buildFromHeader(),
        to: owner.user.email,
        subject: `Re: ${thread.subject}`,
        html: `<p>You have a new reply to your support request "${escapeHtml(thread.subject)}":</p><p>${escapeHtml(body.trim())}</p><p>Reply to this email to continue the conversation, or sign in to GigWorks.</p>`,
        replyTo: thread.replyToAlias || undefined,
        headers,
        attachments: attachments.length ? attachments : undefined,
      });
      if (sent?.data?.id) {
        await prisma.supportMessage.update({ where: { id: message.id }, data: { resendMessageId: sent.data.id } });
      }
    } catch (err) {
      // best effort — the reply is already saved regardless of whether this notification sends
      console.error(`Failed to email support reply notification for thread ${thread.id}:`, err);
    }
  }

  res.status(201).json({ message });
}));

router.patch('/support/threads/:id', asyncHandler(async (req, res) => {
  const { status, priority, assignedAdminId, closedReason, closedReasonDetail } = req.body || {};
  const data = {};
  if (status !== undefined) {
    if (!['open', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'status must be "open" or "closed".' });
    }
    if (status === 'closed') {
      if (!['completed', 'not_completed', 'other'].includes(closedReason)) {
        return res.status(400).json({ error: 'closedReason must be one of completed, not_completed, other.' });
      }
      if (!closedReasonDetail?.trim()) {
        return res.status(400).json({ error: 'A reason is required to close a ticket.' });
      }
      data.closedReason = closedReason;
      data.closedReasonDetail = closedReasonDetail.trim();
    } else {
      // Reopening — the closure record no longer describes the ticket's current state.
      data.closedReason = null;
      data.closedReasonDetail = null;
    }
    data.status = status;
  }
  if (priority !== undefined) {
    if (!['low', 'normal', 'high', 'urgent'].includes(priority)) {
      return res.status(400).json({ error: 'priority must be one of low, normal, high, urgent.' });
    }
    data.priority = priority;
  }
  if (assignedAdminId !== undefined) {
    data.assignedAdminId = assignedAdminId || null;
  }
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: 'Nothing to update.' });
  }
  const thread = await prisma.supportThread.update({
    where: { id: req.params.id },
    data,
    include: { assignedAdmin: true, account: { include: { memberships: { include: { user: true } } } } },
  });

  if (data.status === 'closed') {
    const owner = thread.account.memberships.find((m) => m.role === 'owner');
    if (owner) {
      try {
        await sendMail({
          from: buildFromHeader(),
          to: owner.user.email,
          subject: `Ticket #${thread.ticketNumber} closed: ${thread.subject}`,
          html: `<p>Your support ticket #${thread.ticketNumber} — "${escapeHtml(thread.subject)}" — has been closed as <strong>${escapeHtml(CLOSE_REASON_LABELS[thread.closedReason] || thread.closedReason)}</strong>.</p><p>${escapeHtml(thread.closedReasonDetail)}</p><p>If this isn't resolved, just reply to this email or sign in to GigWorks and reply to reopen it.</p>`,
        });
      } catch (err) {
        // best effort — the ticket is already closed regardless of whether this notification sends
        console.error(`Failed to email ticket-closed notification for thread ${thread.id}:`, err);
      }
    }
  }

  res.json({
    ok: true,
    status: thread.status,
    priority: thread.priority,
    closedReason: thread.closedReason,
    closedReasonDetail: thread.closedReasonDetail,
    assignedAdminId: thread.assignedAdminId,
    assignedAdmin: thread.assignedAdmin ? { firstName: thread.assignedAdmin.firstName, lastName: thread.assignedAdmin.lastName } : null,
  });
}));

router.get('/support/attachments/:id/download', asyncHandler(async (req, res) => {
  const attachment = await prisma.supportAttachment.findUnique({ where: { id: req.params.id } });
  if (!attachment) return res.status(404).json({ error: 'Attachment not found.' });
  if (attachment.storageKey) {
    return res.redirect(302, await getSignedDownloadUrl(attachment.storageKey, attachment.filename));
  }
  res.setHeader('Content-Type', attachment.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${attachment.filename.replace(/"/g, '')}"`);
  res.send(attachment.data);
}));

function serializeAdmin(user) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    isPlatformOwner: user.isPlatformOwner,
    adminPermissions: user.adminPermissions,
    createdAt: user.createdAt,
  };
}

router.get('/platform-admins', asyncHandler(async (req, res) => {
  const admins = await prisma.user.findMany({
    where: { isPlatformAdmin: true },
    orderBy: { isPlatformOwner: 'desc' },
  });
  res.json({ admins: admins.map(serializeAdmin) });
}));

// Grants access to an email that already has an account — the account
// itself still isn't self-serve creatable through this route.
router.post('/platform-admins', asyncHandler(async (req, res) => {
  const { email, permissions } = req.body || {};
  const normalizedEmail = normalizeValidEmail(email);
  if (!normalizedEmail) return res.status(400).json({ error: 'A valid email address is required.' });

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) return res.status(404).json({ error: 'No account exists with that email yet. Use "Invite New Admin" instead.' });

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { isPlatformAdmin: true, adminPermissions: clampToCallerPermissions(req, permissions) },
  });
  res.status(201).json({ admin: serializeAdmin(updated) });
}));

// Combines account creation + admin grant in one step, for someone who
// doesn't have an account yet.
router.post('/platform-admins/invite', asyncHandler(async (req, res) => {
  const { firstName, lastName, email, permissions, expiration } = req.body || {};
  if (!firstName?.trim() || !lastName?.trim() || !normalizeValidEmail(email)) {
    return res.status(400).json({ error: 'First name, last name, and a valid email address are required.' });
  }
  let user;
  try {
    user = await createInvitedUser({ firstName, lastName, email, expiration }, { grantAdmin: true, permissions: clampToCallerPermissions(req, permissions), approvedById: req.user.id, inviterName: `${req.user.firstName} ${req.user.lastName}`.trim() });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
  res.status(201).json({ admin: serializeAdmin(user) });
}));

// Adjust an existing admin's permissions without a revoke-then-regrant
// round trip. The owner's access is implicit/always-full and isn't stored
// as permissions, so there's nothing meaningful to edit for them.
router.patch('/platform-admins/:id', asyncHandler(async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.isPlatformOwner) {
    return res.status(400).json({ error: "The owner's access is always full and can't be edited." });
  }
  const updated = await prisma.user.update({
    where: { id: target.id },
    data: { adminPermissions: clampToCallerPermissions(req, req.body?.permissions) },
  });
  res.json({ admin: serializeAdmin(updated) });
}));

router.delete('/platform-admins/:id', asyncHandler(async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ error: 'User not found.' });
  // The owner is permanently protected — checked on the target, not the
  // caller, so this holds no matter who's attempting the revoke.
  if (target.isPlatformOwner) {
    return res.status(403).json({ error: "The owner's access can't be removed." });
  }

  await prisma.user.update({ where: { id: target.id }, data: { isPlatformAdmin: false, adminPermissions: {} } });
  res.json({ ok: true });
}));

// One-off, idempotent — see server/src/lib/emailAiBackfill.js. Exists as an
// HTTP route (rather than only the CLI script at
// server/scripts/backfillEmailAiClassification.js) because production's DB
// is only reachable from inside the running app, not by running a script
// against it directly — this is how that same logic gets triggered there.
router.post('/maintenance/backfill-email-ai-classification', asyncHandler(async (req, res) => {
  const summary = await backfillEmailAiClassification();
  res.json({ summary });
}));

export default router;
