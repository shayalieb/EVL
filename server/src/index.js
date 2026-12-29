import 'dotenv/config';
import inboxRouter from './routes/inbox.js';
import * as Sentry from '@sentry/node';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import session from 'express-session';
import { PrismaSessionStore } from '@quixo3/prisma-session-store';
import { prisma } from './lib/prisma.js';
import { withTouchThrottle } from './lib/touchThrottledStore.js';
import authRouter from './routes/auth.js';
import googleAuthRouter from './routes/googleAuth.js';
import oauthConsentRouter from './mcp/oauthRoutes.js';
import messageLogRouter from './routes/messageLog.js';
import { mountMcp } from './mcp/mcpServer.js';
import gmailRouter from './routes/gmail.js';
import { startGmailSyncScheduler } from './lib/gmailSync.js';
import teamRouter from './routes/team.js';
import accountDataRouter from './routes/accountData.js';
import emailRouter from './routes/email.js';
import emailThreadsRouter from './routes/emailThreads.js';
import messagingRouter, { publicMessagingRouter } from './routes/messaging.js';
import emailWebhooksRouter from './routes/emailWebhooks.js';
import eventDocumentsRouter, { publicSongSheetsRouter } from './routes/eventDocuments.js';
import bookingDocumentsRouter from './routes/bookingDocuments.js';
import contractsRouter, { publicContractsRouter } from './routes/contracts.js';
import proposalResponsesRouter, { publicProposalResponsesRouter } from './routes/proposalResponses.js';
import billingRouter from './routes/billing.js';
import subscriptionRouter from './routes/subscription.js';
import subscriptionWebhooksRouter from './routes/subscriptionWebhooks.js';
import invoicesRouter, { publicInvoicesRouter } from './routes/invoices.js';
import inquiryLinksRouter, { publicInquiryLinksRouter } from './routes/inquiryLinks.js';
import stripeWebhooksRouter from './routes/stripeWebhooks.js';
import calendarRouter from './routes/calendar.js';
import googleCalendarRouter from './routes/googleCalendar.js';
import supportRouter from './routes/support.js';
import { publicLandingRouter } from './routes/landing.js';
import adminRouter from './routes/admin.js';
import designPartnerAgreementsRouter from './routes/designPartnerAgreements.js';
import remindersRouter from './routes/reminders.js';
import emailDomainsRouter from './routes/emailDomains.js';
import stagePlotsRouter, { publicStagePlotsRouter } from './routes/stagePlots.js';
import runOfShowRouter, { publicRunOfShowRouter } from './routes/runOfShow.js';
import runOfShowLibraryRouter from './routes/runOfShowLibrary.js';
import stagePlotLibraryRouter from './routes/stagePlotLibrary.js';
import stagePlotIconsRouter from './routes/stagePlotIcons.js';
import { syncStagePlotIcons } from './lib/stagePlotIcons.js';
import contractorsRouter from './routes/contractors.js';
import { publicContractorCalendarRouter } from './routes/contractorCalendar.js';
import clientsRouter from './routes/clients.js';
import notesRouter from './routes/notes.js';
import clientMessagesRouter from './routes/clientMessages.js';
import recordEmailRouter from './routes/recordEmail.js';
import clientCompaniesRouter from './routes/clientCompanies.js';
import venuesRouter from './routes/venues.js';
import offeringsRouter from './routes/offerings.js';
import contractorGroupsRouter from './routes/contractorGroups.js';
import catalogRouter from './routes/catalog.js';
import setListLibraryRouter from './routes/setListLibrary.js';
import bookingsRouter from './routes/bookings.js';
import eventsRouter from './routes/events.js';
import prepFormsRouter, { publicPrepFormsRouter } from './routes/prepForms.js';
import dashboardRouter from './routes/dashboard.js';
import agencyGroupsRouter from './routes/agencyGroups.js';
import financialsRouter from './routes/financials.js';
import settlementsRouter from './routes/settlements.js';
import aiRouter from './routes/ai.js';
import assistantRouter from './routes/assistant.js';
import importsRouter from './routes/imports.js';
import quickBooksRouter from './routes/quickBooks.js';
import quickBooksSyncRouter from './routes/quickBooksSync.js';
import portalRouter from './routes/portal.js';
import { startReminderScheduler } from './lib/reminderScheduler.js';
import { startDesignPartnerExpiryScheduler } from './lib/designPartnerExpiryScheduler.js';
import { startReminderRuleEngine } from './lib/reminderRuleEngine.js';
import { startDeletedRecordPurger } from './lib/deletedRecordPurger.js';
import { startInquiryLinkPurger } from './lib/inquiryLinkPurger.js';
import { startQuickBooksReconciliationScheduler } from './lib/quickBooksReconciliation.js';
import { startContractorGoogleSyncScheduler } from './lib/contractorGoogleSync.js';
import { startEmailDomainHealthScheduler } from './lib/emailDomainHealthScheduler.js';
import { ensureCsrfCookie } from './lib/csrf.js';
import { asyncHandler } from './lib/asyncHandler.js';
import { validateRuntimeConfig } from './lib/runtimeConfig.js';
import { clientFaultResponse } from './lib/clientFault.js';
import { safeLogPath, scrubTelemetryEvent } from './lib/securityPrivacy.js';
import { requestContext, securityHeaders } from './lib/httpOperations.js';
import { closeRedis, pingRedis } from './lib/rateLimiter.js';
import { releaseInfo } from './lib/releaseInfo.js';
import { checkReadiness } from './lib/readiness.js';

validateRuntimeConfig();

// No-ops safely with no DSN set — nothing breaks in dev/test environments
// or before SENTRY_DSN is added to Railway's env vars, this just silently
// doesn't report anything until it's configured.
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV || 'development',
  release: process.env.RELEASE_SHA || process.env.RAILWAY_GIT_COMMIT_SHA,
  sendDefaultPii: false,
  beforeSend: scrubTelemetryEvent,
  beforeSendTransaction: scrubTelemetryEvent,
  // Light performance sampling — this is a small internal-tools API, not a
  // high-traffic service, so no need to sample down further than this.
  tracesSampleRate: 0.1,
});

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(requestContext);
// Every response (JSON, email/PDF payloads) was going out uncompressed —
// this cuts bandwidth and client-perceived latency under load. Operates
// purely on the response body, so it's safe ahead of the raw-body webhook
// routes below (those are about request parsing, not this).
app.use(compression());

const extraOrigins = (process.env.EXTRA_CLIENT_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

class CorsOriginError extends Error {
  constructor() {
    super('Not allowed by CORS');
    this.status = 403;
  }
}

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if ((isLocalhost && process.env.NODE_ENV !== 'production') || extraOrigins.includes(origin)) return callback(null, true);
    callback(new CorsOriginError());
  },
  credentials: true,
}));
// Mounted before express.json() — Svix/Stripe signature verification needs
// the exact raw request bytes, not a parsed/re-serialized body. Each raw()
// call only applies to the app.use() it's passed to, so it's repeated per
// webhook router rather than shared.
// Twilio signs URL-encoded form fields rather than a raw JSON body, and must
// be mounted before the catch-all raw webhook parsers consume the request.
app.use('/api/webhooks', express.urlencoded({ extended: false, limit: '100kb' }), publicMessagingRouter);
app.use('/api/webhooks', express.raw({ type: '*/*' }), emailWebhooksRouter);
app.use('/api/webhooks', express.raw({ type: '*/*' }), stripeWebhooksRouter);
// Separate endpoint/secret from stripeWebhooksRouter above — see
// subscriptionWebhooks.js's comment for why these can't share one.
app.use('/api/webhooks', express.raw({ type: '*/*' }), subscriptionWebhooksRouter);

// Also mounted ahead of the global express.json() below, same reasoning —
// once a body-parsing middleware has consumed the request and set req.body,
// body-parser's json() no-ops rather than re-parsing, so the global 100kb
// limit never applies to these two paths. Sending an email carries a full
// PDF (and, since the Stage Plot composer, page thumbnail PNGs) as base64
// in the JSON body — routinely well past 100kb — while every other route
// keeps the smaller default, including accountData.js's own blob-size
// warning, which deliberately assumes that limit for its own math.
app.use('/api/email/threads', express.json({ limit: '20mb' }));
app.use('/api/email', express.json({ limit: '20mb' }));
// Stage-plot saves carry a freshly rendered thumbnail plus an optional,
// aggressively compressed venue-plan background in the scene JSON.
app.use('/api/stage-plots', express.json({ limit: '5mb' }));
app.use('/api/stage-plot-library', express.json({ limit: '5mb' }));
// Calendar exports and client CSVs are text carried inside JSON so preview
// and commit can validate the exact same source bytes. Keep the larger
// allowance scoped to this authenticated import route only.
app.use('/api/imports', express.json({ limit: '10mb' }));

app.use(express.json());

// Deliberately a *separate* PrismaSessionStore instance per session()
// middleware below (see portalSession), not one shared instance — both end
// up persisting to the same underlying Session table (schema.prisma) either
// way, but sharing one JS store instance between two differently-configured
// session() middlewares was observed to leak config between them: the
// business session's cookie ended up with the portal session's `path`
// applied to it. Two independent store instances avoids that entirely,
// whatever the exact mechanism.
function newSessionStore() {
  return withTouchThrottle(new PrismaSessionStore(prisma, { checkPeriodMs: 2 * 60 * 1000, dbRecordIdIsSessionId: true }));
}

// Also a fresh cookie-options object per session() call, same reasoning —
// don't give express-session's Cookie constructor two configs to potentially
// cross-mutate.
function baseSessionCookie() {
  return {
    httpOnly: true,
    // Frontend and backend are always on different origins, so the session
    // cookie needs SameSite=None to survive cross-site fetch() calls — which
    // in turn requires Secure, hence gating both on NODE_ENV.
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

app.use(session({
  store: newSessionStore(),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: baseSessionCookie(),
}));

// Separate cookie (distinct name + path) for the client-portal login (see
// routes/portal.js) — critical, not cosmetic: without this, a client
// logging into the portal in one browser tab would silently log the
// business owner out of their own dashboard in another tab of the same
// browser, since both would otherwise share one `connect.sid` cookie/
// session document. Scoping cookie.path to /api/portal means the browser
// only ever sends this cookie on portal requests, keeping the two
// completely separate regardless of tab/session ordering. Mounted only on
// the portal router below, so no other route is affected by it.
const portalSession = session({
  name: 'portal.sid',
  store: newSessionStore(),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { ...baseSessionCookie(), path: '/api/portal' },
});

// Global — every response carries a CSRF cookie, so it's already in place
// by the time a multipart upload route needs to check it (see lib/csrf.js).
app.use(ensureCsrfCookie);

// Liveness deliberately has no dependencies: it answers whether this process
// can serve HTTP. Readiness additionally verifies the database before a load
// balancer sends business traffic here.
app.get('/api/health', (req, res) => res.json({ ok: true, ...releaseInfo() }));
app.get('/api/ready', asyncHandler(async (req, res) => {
  const result = await checkReadiness({
    database: () => prisma.$queryRaw`SELECT 1`,
    redis: () => pingRedis(),
  });
  if (!result.ok) {
    console.error(JSON.stringify({
      level: 'error',
      type: 'readiness_failed',
      requestId: req.requestId,
      durationMs: result.durationMs,
      failures: result.failures,
      ...releaseInfo(),
    }));
    return res.status(503).json({ ok: false, ...releaseInfo() });
  }
  res.json({ ok: true, ...releaseInfo() });
}));
mountMcp(app);
app.use('/api/oauth', oauthConsentRouter);
app.use('/api/message-log', messageLogRouter);
app.use('/api/auth/google', googleAuthRouter);
app.use('/api/gmail', gmailRouter);
app.use('/api/auth', authRouter);
app.use('/api/team', teamRouter);
app.use('/api/account-data', accountDataRouter);
app.use('/api/agency-groups', agencyGroupsRouter);
app.use('/api/email/threads', emailThreadsRouter);
app.use('/api/messaging', messagingRouter);
app.use('/api/email', emailRouter);
app.use('/api/inbox', inboxRouter);
app.use('/api/documents', eventDocumentsRouter);
// Public/unauthenticated — a band member clicks this from an emailed Set
// List, not while logged into the app. See routes/eventDocuments.js.
app.use('/api/public/song-sheets', publicSongSheetsRouter);
app.use('/api/booking-documents', bookingDocumentsRouter);
app.use('/api/contracts', contractsRouter);
// Public/unauthenticated — recipients click this link from an email, not
// while logged into the app (same reasoning as calendar.js below).
app.use('/api/contract-sign', publicContractsRouter);
app.use('/api/proposal-responses', proposalResponsesRouter);
// Public/unauthenticated — same reasoning as /api/contract-sign above.
app.use('/api/proposal-respond', publicProposalResponsesRouter);
app.use('/api/billing', billingRouter);
app.use('/api/subscription', subscriptionRouter);
app.use('/api/invoices', invoicesRouter);
// Public/unauthenticated — same reasoning as /api/contract-sign above.
app.use('/api/invoice-pay', publicInvoicesRouter);
app.use('/api/inquiry-links', inquiryLinksRouter);
// Public/unauthenticated — same reasoning as /api/contract-sign above.
app.use('/api/inquiry', publicInquiryLinksRouter);
app.use('/api/support', supportRouter);
// Public/unauthenticated — submissions from the marketing site, from
// someone who doesn't have an account yet. See routes/landing.js.
app.use('/api/landing', publicLandingRouter);
app.use('/api/admin', adminRouter);
app.use('/api/reminders', remindersRouter);
app.use('/api/email-domains', emailDomainsRouter);
app.use('/api/stage-plots', stagePlotsRouter);
app.use('/api/public/stage-plots', publicStagePlotsRouter);
app.use('/api/stage-plot-library', stagePlotLibraryRouter);
app.use('/api/stage-plot-icons', stagePlotIconsRouter);
app.use('/api/run-of-show', runOfShowRouter);
app.use('/api/public/run-of-show', publicRunOfShowRouter);
app.use('/api/run-of-show-library', runOfShowLibraryRouter);
app.use('/api/contractors', contractorsRouter);
app.use('/api/clients', clientsRouter);
app.use('/api/notes', notesRouter);
app.use('/api/client-messages', clientMessagesRouter);
app.use('/api/record-email', recordEmailRouter);
app.use('/api/client-companies', clientCompaniesRouter);
app.use('/api/venues', venuesRouter);
app.use('/api/offerings', offeringsRouter);
app.use('/api/contractor-groups', contractorGroupsRouter);
app.use('/api/catalog', catalogRouter);
app.use('/api/set-list-library', setListLibraryRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/prep-forms', prepFormsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/assistant', assistantRouter);
app.use('/api/imports', importsRouter);
app.use('/api/agreements', designPartnerAgreementsRouter);
app.use('/api/financials', financialsRouter);
app.use('/api/settlements', settlementsRouter);
app.use('/api/ai', aiRouter);
app.use('/api/integrations/quickbooks', quickBooksRouter);
app.use('/api/integrations/quickbooks/sync', quickBooksSyncRouter);
app.use('/api/integrations/google-calendar', googleCalendarRouter);
// Client-facing self-service portal — public/token-login, own session
// scope (portalSession above), see routes/portal.js.
app.use('/api/portal', portalSession, portalRouter);
// Public/unauthenticated — same reasoning as /api/contract-sign above.
app.use('/api/prep-request', publicPrepFormsRouter);
// Public/unauthenticated — a contractor opens this from a bookmarked/
// home-screen link, not while logged into the app. See routes/
// contractorCalendar.js.
app.use('/api/contractor-calendar', publicContractorCalendarRouter);
// Public/unauthenticated — recipients click this link from an email, not
// while logged into the app, and it's fully stateless (see calendar.js).
app.use('/api/calendar', calendarRouter);

// Anything under /api that no router claimed. Without this Express answers with its
// own HTML page, which also replaces the app's Content-Security-Policy header.
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Reports to Sentry (a no-op if SENTRY_DSN isn't set) and forwards to the
// catch-all below, which is unchanged — it still decides the actual HTTP
// response, Sentry just gets a copy for reporting first.
Sentry.setupExpressErrorHandler(app);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof CorsOriginError) {
    return res.status(err.status).json({ error: 'Not allowed by CORS.' });
  }
  // body-parser (oversized body, malformed JSON, unsupported charset, etc.)
  // throws via the `http-errors` package, which sets `expose: true` on 4xx
  // errors it considers safe to surface verbatim — forward those as their
  // real status instead of flattening every error to a 500, so a client
  // mistake reports as a client error (e.g. 413) rather than looking like a
  // server bug in logs/monitoring.
  const status = err.status || err.statusCode;
  if (err.expose && status && status < 500) {
    return res.status(status).json({ error: err.message });
  }
  // Failures the caller caused are the caller's to fix: a malformed URL (Express marks it 400 but
  // does not mark the message safe to show), a value of the wrong type or length, a NUL byte that
  // the database cannot store, or a duplicate. Reporting these as 500s makes real faults harder to
  // see and invites probing. Sentry has already recorded the error above this point.
  const carriesInput = Object.keys(req.query || {}).length > 0
    || Number(req.headers['content-length'] || 0) > 0
    || Boolean(req.headers['transfer-encoding'])
    || String(req.route?.path ?? '').includes(':');
  const clientFault = clientFaultResponse(err, { carriesInput });
  if (clientFault) {
    console.log(JSON.stringify({ level: 'warn', type: 'invalid_input', requestId: req.requestId, method: req.method, path: safeLogPath(req.path), error: err instanceof Error ? err.name : 'UnknownError', code: typeof err.code === 'string' && /^[A-Z0-9_]+$/.test(err.code) ? err.code : undefined }));
    return res.status(clientFault.status).json({ error: clientFault.message });
  }
  console.error(JSON.stringify({
    level: 'error',
    type: 'request_error',
    requestId: req.requestId,
    method: req.method,
    path: safeLogPath(req.path),
    error: err instanceof Error ? err.name : 'UnknownError',
    code: typeof err.code === 'string' && /^[A-Z0-9_]+$/.test(err.code) ? err.code : undefined,
  }));
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const port = process.env.PORT || 4000;
const stopBackgroundJobs = [];
let server = null;
// Background jobs only start once listen actually succeeds. Previously these
// ran unconditionally right after the call — but a port-bind failure surfaces
// as an async 'error' event, not a synchronous throw, so a crashed watch-mode
// process (e.g. EADDRINUSE) would silently keep running its own copies of all
// four intervals against the same database forever.
export function startServer() {
  if (server) return server;
  server = app.listen(port, () => {
    console.log(`Server listening on ${port}`);
    // Keep the icon table in step with the icon registry; a failure only means the client uses its built-in copy.
    syncStagePlotIcons(prisma).then((r) => { if (r.created || r.updated) console.log(`Stage plot icons synced: ${r.created} added, ${r.updated} updated`); }).catch((err) => console.error(JSON.stringify({ level: 'error', type: 'icon_sync_failed', error: err.message })));
    stopBackgroundJobs.push(
      startReminderScheduler(),
      startDesignPartnerExpiryScheduler(),
      startReminderRuleEngine(),
      startDeletedRecordPurger(),
      startInquiryLinkPurger(),
      startQuickBooksReconciliationScheduler(),
      startEmailDomainHealthScheduler(),
      startContractorGoogleSyncScheduler(),
      startGmailSyncScheduler(),
    );
  });
  server.once('error', (err) => {
    console.error(JSON.stringify({
      level: 'error',
      type: 'server_bind_failed',
      code: err.code,
      error: err.message,
    }));
    process.exitCode = 1;
  });
  return server;
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: 'info', type: 'shutdown_started', signal }));
  stopBackgroundJobs.forEach((stop) => stop());

  const forceTimer = setTimeout(() => {
    console.error(JSON.stringify({ level: 'error', type: 'shutdown_forced', signal }));
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  if (!server) {
    await Promise.all([prisma.$disconnect(), closeRedis()]);
    clearTimeout(forceTimer);
    return;
  }
  server.close(async () => {
    try {
      await Promise.all([prisma.$disconnect(), closeRedis()]);
      clearTimeout(forceTimer);
      console.log(JSON.stringify({ level: 'info', type: 'shutdown_complete', signal }));
      process.exit(0);
    } catch (err) {
      console.error(err);
      process.exit(1);
    }
  });
  server.closeIdleConnections?.();
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

if (process.env.NODE_ENV !== 'test') startServer();

export { app, shutdown };
