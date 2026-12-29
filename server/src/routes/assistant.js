import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, canContribute, effectivePermissions } from '../lib/membership.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { emailSendLimiter, requireEmailSendPermission } from '../lib/emailSendPolicy.js';
import { sendContractorEmail } from './emailThreads.js';
import { sendContractAction, sendProposalAction } from '../lib/assistantSend.js';
import { applyResourceAction, resourcePermission, RESOURCE_ACTION_TYPES } from '../lib/assistantResources.js';
import { activeVerticals } from '../lib/verticals.js';
import { estimateCostUsd } from '../lib/assistantInsights.js';
import { convertBookingToEventAction, recordInvoicePaymentAction, sendInvoiceAction, voidInvoiceAction } from '../lib/assistantDocuments.js';
import { assistantEmailBodyHtml, assistantEmailPermissions, buildAssistantEmailDraft, isAssistantEmailAction, sendAssistantPricingEmail } from '../lib/assistantEmail.js';
import {
  answerAssistantQuestion,
  draftProposalFromInquiry,
  createReminderAction,
  addClientAction,
  updateClientAction,
  addContractorAction,
  updateContractorAction,
  addVenueAction,
  createBookingAction,
  createEventAction,
  updateBookingAction,
  updateEventAction,
  findHelpArticles,
} from '../lib/gigworksAssistant.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

// Per-account, not per-IP — several people on one account sharing an
// office IP shouldn't share a budget, and one account script-looping
// requests shouldn't burn through everyone else's.
const assistantLimiter = createRateLimiter('assistant-query', {
  windowMs: 60 * 1000,
  limit: 12,
  keyGenerator: (req) => req.membership.accountId,
  message: { error: 'Too many assistant requests — please wait a moment and try again.' },
});

function requireBookingsPermission(req, res) {
  if (!effectivePermissions(req.membership).manageBookings) {
    res.status(403).json({ error: 'Not authorized.' });
    return false;
  }
  return true;
}

// How much prior conversation to feed back into the tool loop as context —
// bounds both token cost and how far back "it"/"that" can sensibly refer,
// independent of the 7-day *display* window (a very chatty week could
// still exceed this before it exceeds 7 days).
const HISTORY_CONTEXT_TURNS = 20;
const HISTORY_RETENTION_DAYS = 7;
export const PROPOSAL_TTL_MS = 30 * 60 * 1000;
const TRAINING_GUIDE_STEP_COUNTS = new Map([['setup-business', 4], ['migrate-data', 5], ['first-booking', 4], ['staff-event', 4], ['invoice-payment', 4], ['pay-contractors', 3], ['day-of', 3]]);

export function fallbackTrainingAnswer(question) {
  const migrationQuestion = /(migrat|import|pandadoc|google calendar|client (?:csv|list)|move (?:my|our) (?:data|records|clients))/i.test(String(question || ''));
  if (migrationQuestion) {
    const source = /pandadoc/i.test(question) ? 'PandaDoc' : /google calendar/i.test(question) ? 'Google Calendar' : /client (?:csv|list)/i.test(question) ? 'client list' : null;
    return {
      answer: source
        ? `## Step 1: Export from ${source}\nOpen the migration guide and follow only the ${source} export instructions. Save an untouched copy of the export; nothing should be deleted from the source system.\n\nTell me when the export is ready, or paste any warning you see.`
        : '## Step 1: Choose your source\nWhich system are you moving data from — PandaDoc, Google Calendar, or a client CSV? I’ll give you one step at a time.',
      pendingAction: null,
      link: { recordType: 'help', recordId: 'migration-center', label: 'Migrate your data into GigWorks' },
      fallback: true,
    };
  }
  if (!/(how (?:do|can|should)|teach|train|training|help|getting started|where (?:is|do)|show me how)/i.test(String(question || ''))) return null;
  const articles = findHelpArticles(question);
  if (!articles.length) return null;
  const article = articles[0];
  const usefulLines = String(article.content || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^\d+[.)]\s+/.test(line) || /^(Tip|Note):/.test(line))
    .slice(0, 7);
  const instructions = usefulLines.length ? `\n\n${usefulLines.join('\n')}` : '';
  return {
    answer: `## ${article.title}\n${article.summary}${instructions}\n\nOpen the full guide for screenshots, details, and related guidance.`,
    pendingAction: null,
    link: { recordType: 'help', recordId: article.id, label: article.title },
    fallback: true,
  };
}

// A contract is a legal document: sending one needs the user's explicit acknowledgement.
const LEGAL_ACK_TYPES = new Set(['send_contract']);
const LEGAL_ACK_MESSAGE = 'Please confirm you have reviewed this legal document before sending it.';

export function publicProposal({ fields, ...proposal }) {
  // Checked before the email branch so the flag survives if a legal document ever becomes an email action.
  const legal = LEGAL_ACK_TYPES.has(proposal.type)
    ? { requiresLegalAcknowledgement: true, bookingId: fields?.bookingId || null }
    : {};
  if (isAssistantEmailAction(proposal.type)) return { ...proposal, ...legal, emailPreview: fields.draft.messages };
  if (Object.keys(legal).length) return { ...proposal, ...legal };
  return proposal;
}

// Shared by the plain and streaming endpoints. Throws on a failed request; the caller
// decides how to report it.
async function runAsk(req, trimmedQuestion, onEvent = null) {
  const startedAt = Date.now();

  // History now lives server-side (AssistantMessage), not sent by the
  // client — one source of truth, and it's what makes a reloaded chat able
  // to continue with real context instead of starting cold.
  const recent = await prisma.assistantMessage.findMany({
    where: { accountId: req.membership.accountId, userId: req.session.userId },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_CONTEXT_TURNS,
    select: { role: true, content: true },
  });
  const history = recent.reverse();

  let result;
  try {
    result = await answerAssistantQuestion(req.membership.accountId, trimmedQuestion, history, effectivePermissions(req.membership), { userId: req.session.userId, verticals: activeVerticals(req.membership.account), onEvent });
  } catch (error) {
    result = fallbackTrainingAnswer(trimmedQuestion);
    if (!result) {
      recordAssistantUsage(req, { failed: true, durationMs: Date.now() - startedAt, streamed: Boolean(onEvent) });
      throw error;
    }
  }
  // The built-in training answer makes no model call, so there is no cost to record.
  if (!result.fallback) recordAssistantUsage(req, { meta: result.meta, durationMs: Date.now() - startedAt, streamed: Boolean(onEvent) });
  if (result.pendingAction) {
    const action = result.pendingAction;
    const proposal = await prisma.assistantProposal.create({ data: { accountId: req.membership.accountId, userId: req.session.userId, type: action.type, description: action.description, fields: action.fields, candidates: action.candidates || [], expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS) } });
    result.pendingAction = publicProposal({ id: proposal.id, type: proposal.type, description: proposal.description, candidates: proposal.candidates, expiresAt: proposal.expiresAt, fields: proposal.fields });
    result.answer = isAssistantEmailAction(proposal.type)
      ? 'Review the recipients and message below before sending.'
      : 'Review the details below, then click Confirm. This record is not saved in Gigworks yet.';
    // Something may already have been saved before this question, such as a new set list before its links.
    if (result.saved?.length) result.answer = `Saved: ${result.saved.join(', ')}. Review the details below, then click Confirm to apply them as well.`;
  }
  delete result.saved;
  // A proposed action can come back with no accompanying text (e.g. the
  // model went straight to propose_update_booking) — pendingAction/link
  // themselves are never persisted (a stale re-confirmable card for a
  // days-old proposal would be actively wrong to show), but falling back
  // to its description at least avoids a reloaded chat showing the
  // user's question with no reply at all.
  const persistedAnswer = result.answer || (result.pendingAction ? `Proposed: ${result.pendingAction.description}` : null) || (result.link ? `Linked to: ${result.link.label}` : null);
  // Best-effort, same reasoning as the activity log below — persisting
  // history should never block the answer the user is already waiting on.
  Promise.all([
    prisma.assistantMessage.create({ data: { accountId: req.membership.accountId, userId: req.session.userId, role: 'user', content: trimmedQuestion } }),
    persistedAnswer && prisma.assistantMessage.create({ data: { accountId: req.membership.accountId, userId: req.session.userId, role: 'assistant', content: persistedAnswer } }),
  ]).then(() => {
    const cutoff = new Date(Date.now() - HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    return prisma.assistantMessage.deleteMany({ where: { accountId: req.membership.accountId, userId: req.session.userId, createdAt: { lt: cutoff } } });
  }).then(() => prisma.assistantProposal.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } })).catch((err) => console.error('Failed to persist assistant chat history:', err));
  return result;
}

// Best-effort, like the chat history: a failed write must never block an answer.
function recordAssistantUsage(req, { meta = null, failed = false, durationMs = 0, streamed = false }) {
  const usage = meta?.usage || {};
  prisma.assistantUsage.create({
    data: {
      accountId: req.membership.accountId,
      userId: req.session.userId,
      inputTokens: usage.inputTokens || 0,
      outputTokens: usage.outputTokens || 0,
      cacheReadTokens: usage.cacheReadTokens || 0,
      cacheWriteTokens: usage.cacheWriteTokens || 0,
      requests: usage.requests || 0,
      toolCalls: meta?.toolNames?.length || 0,
      durationMs: Math.min(Math.round(durationMs), 2_000_000_000),
      streamed,
      failed,
      costUsd: meta?.usage ? estimateCostUsd(usage) : 0,
    },
  }).catch((err) => console.error('Failed to record assistant usage:', err));
}

router.post('/ask', assistantLimiter, asyncHandler(async (req, res) => {
  const trimmedQuestion = req.body?.question?.trim();
  if (!trimmedQuestion) return res.status(400).json({ error: 'A question is required.' });
  try {
    res.json(await runAsk(req, trimmedQuestion));
  } catch (err) {
    console.error('GigWorks Assistant /ask failed:', err);
    res.status(502).json({ error: err.message || 'The assistant is unavailable right now.' });
  }
}));

// Same answer, delivered as server-sent events so the reply appears as it is written:
//   event: delta   { text }      a piece of the reply
//   event: reset   {}            discard streamed text (the assistant is using a tool)
//   event: status  { text }      what it is checking
//   event: done    { ...result } the final answer, exactly what /ask returns
//   event: error   { error }
router.post('/ask-stream', assistantLimiter, asyncHandler(async (req, res) => {
  const trimmedQuestion = req.body?.question?.trim();
  if (!trimmedQuestion) return res.status(400).json({ error: 'A question is required.' });
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  let open = true;
  res.on('close', () => { open = false; });
  // The compression middleware holds small writes back unless they are flushed.
  const send = (event, data) => {
    if (!open) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.flush?.();
  };
  try {
    const result = await runAsk(req, trimmedQuestion, (event) => {
      if (event.type === 'delta') send('delta', { text: event.text });
      else if (event.type === 'reset') send('reset', {});
      else if (event.type === 'status') send('status', { text: event.text });
    });
    send('done', result);
  } catch (err) {
    console.error('GigWorks Assistant /ask-stream failed:', err);
    send('error', { error: err.message || 'The assistant is unavailable right now.' });
  }
  res.end();
}));

// Last 7 days only — older messages are opportunistically purged above
// each time this user sends a new question, so this filter is mostly a
// backstop for a user who hasn't asked anything in a while.
router.get('/messages', asyncHandler(async (req, res) => {
  const cutoff = new Date(Date.now() - HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const [messages, pendingActions] = await Promise.all([
    prisma.assistantMessage.findMany({
      where: { accountId: req.membership.accountId, userId: req.session.userId, createdAt: { gte: cutoff } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.assistantProposal.findMany({
      where: { accountId: req.membership.accountId, userId: req.session.userId, usedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, type: true, description: true, candidates: true, expiresAt: true, createdAt: true, fields: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const permissions = effectivePermissions(req.membership);
  const visibleActions = pendingActions.filter(({ type }) =>
    !isAssistantEmailAction(type) || assistantEmailPermissions[`propose_${type}`].every((permission) => permissions[permission] === true));
  res.json({ messages, pendingActions: visibleActions.map(publicProposal) });
}));

// Only ever clears the caller's own chat — never another team member's,
// even though everyone on the account shares the same Activity log above.
router.delete('/messages', asyncHandler(async (req, res) => {
  await prisma.$transaction([
    prisma.assistantMessage.deleteMany({ where: { accountId: req.membership.accountId, userId: req.session.userId } }),
    prisma.assistantProposal.deleteMany({ where: { accountId: req.membership.accountId, userId: req.session.userId, usedAt: null } }),
  ]);
  res.json({ ok: true });
}));

router.get('/training', asyncHandler(async (req, res) => {
  const progress = await prisma.assistantTrainingProgress.findMany({
    where: { accountId: req.membership.accountId, userId: req.session.userId },
    orderBy: { updatedAt: 'desc' },
  });
  res.json({ progress });
}));

router.put('/training/:guideId', asyncHandler(async (req, res) => {
  const { guideId } = req.params;
  if (!TRAINING_GUIDE_STEP_COUNTS.has(guideId)) return res.status(400).json({ error: 'Unknown training guide.' });
  const hasCompletedSteps = Array.isArray(req.body?.completedSteps);
  const completedSteps = hasCompletedSteps
    ? [...new Set(req.body.completedSteps.map(Number).filter((step) => Number.isInteger(step) && step >= 0 && step < 20))].sort((a, b) => a - b)
    : undefined;
  const completedAt = hasCompletedSteps && completedSteps.length >= TRAINING_GUIDE_STEP_COUNTS.get(guideId) ? new Date() : null;
  if (req.body?.dismissDays !== undefined) {
    const dismissDays = Number(req.body.dismissDays);
    if (!Number.isFinite(dismissDays) || dismissDays < 1 || dismissDays > 30) return res.status(400).json({ error: 'Reminder delay must be between 1 and 30 days.' });
  }
  const hasDismissalUpdate = req.body?.dismissDays !== undefined || req.body?.clearDismissal === true;
  const dismissedUntil = req.body?.clearDismissal === true
    ? null
    : req.body?.dismissDays
      ? new Date(Date.now() + Math.min(30, Math.max(1, Number(req.body.dismissDays))) * 86400000)
      : null;
  const progress = await prisma.assistantTrainingProgress.upsert({
    where: { accountId_userId_guideId: { accountId: req.membership.accountId, userId: req.session.userId, guideId } },
    create: { accountId: req.membership.accountId, userId: req.session.userId, guideId, completedSteps: completedSteps || [], completedAt, dismissedUntil },
    update: { ...(hasCompletedSteps ? { completedSteps, completedAt } : {}), ...(hasDismissalUpdate ? { dismissedUntil } : {}) },
  });
  res.json({ progress });
}));

// Every action type re-checks permissions from scratch here — never trusts
// that a client-echoed pendingAction payload is safe just because it
// originated from a prior /ask response. `targetType` matches
// Reminder.relatedType's vocabulary — used to build a "View" link the same
// way relatedRecordPath already does for reminders.
const ACTION_HANDLERS = {
  create_reminder: { handler: (req, fields, db) => createReminderAction(req.membership.accountId, req.session.userId, fields, db), requireContribute: true, targetType: null },
  add_client: { handler: (req, fields, db) => addClientAction(req.membership.accountId, fields, db), requirePermission: 'manageClients', targetType: 'client' },
  update_client: { handler: (req, fields, db) => updateClientAction(req.membership.accountId, fields, db), requirePermission: 'manageClients', targetType: 'client' },
  add_contractor: { handler: (req, fields, db) => addContractorAction(req.membership.accountId, fields, db), requirePermission: 'manageContractors', targetType: 'contractor' },
  update_contractor: { handler: (req, fields, db) => updateContractorAction(req.membership.accountId, fields, db), requirePermission: 'manageContractors', targetType: 'contractor' },
  add_venue: { handler: (req, fields, db) => addVenueAction(req.membership.accountId, fields, db), requirePermission: 'manageVenues', targetType: 'venue' },
  create_booking: { handler: (req, fields, db) => createBookingAction(req.membership.accountId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  create_event: { handler: (req, fields, db) => createEventAction(req.membership.accountId, fields, db), requirePermission: 'manageEvents', targetType: 'event' },
  update_booking: { handler: (req, fields, db) => updateBookingAction(req.membership.accountId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  update_event: { handler: (req, fields, db) => updateEventAction(req.membership.accountId, fields, db), requirePermission: 'manageEvents', targetType: 'event' },
  // Invoice actions report back on the booking they belong to; sending also emails the invoice once saved.
  send_invoice: { handler: (req, fields, db) => sendInvoiceAction(req.membership.accountId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  record_invoice_payment: { handler: (req, fields, db) => recordInvoicePaymentAction(req.membership.accountId, req.session.userId, fields, db), requirePermission: 'recordFinancialTransactions', targetType: 'booking' },
  void_invoice: { handler: (req, fields, db) => voidInvoiceAction(req.membership.accountId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  send_proposal: { handler: (req, fields, db) => sendProposalAction(req.membership.accountId, req.session.userId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  send_contract: { handler: (req, fields, db) => sendContractAction(req.membership.accountId, req.session.userId, fields, db), requirePermission: 'manageBookings', targetType: 'booking' },
  convert_booking_to_event: { handler: (req, fields, db) => convertBookingToEventAction(req.membership.accountId, fields, db), requirePermission: ['manageBookings', 'manageEvents'], targetType: 'event' },
};

for (const type of RESOURCE_ACTION_TYPES) {
  ACTION_HANDLERS[type] = { handler: (req, fields, db) => applyResourceAction(req.membership.accountId, type, fields, db), permissionFrom: resourcePermission, targetType: null };
}

// Applies a saved proposal. Shared by the in-app confirm button and the MCP confirm tool, so
// both go through the same expiry, one-use, permission and legal-acknowledgement checks.
// `req` only needs { membership, session: { userId } }.
export async function confirmAssistantProposal(req, { proposalId, clientChoice = null, acknowledged = false, source = 'the app' }) {
  const completed = await prisma.$transaction(async (tx) => {
    const proposal = await tx.assistantProposal.findFirst({ where: { id: proposalId, accountId: req.membership.accountId, userId: req.session.userId, usedAt: null, expiresAt: { gt: new Date() } } });
    if (!proposal) throw new Error('This Assistant proposal expired or was already used. Ask the Assistant to prepare it again.');
    const action = ACTION_HANDLERS[proposal.type];
    if (!action) throw new Error('Unknown action type.');
    const permissions = effectivePermissions(req.membership);
    const needed = action.permissionFrom ? action.permissionFrom(proposal.fields) || 'manageSettings' : action.requirePermission;
    if (action.requireContribute && !canContribute(req.membership)) throw Object.assign(new Error('Not authorized.'), { status: 403 });
    if (needed && ![needed].flat().every((permission) => permissions[permission])) throw Object.assign(new Error('Not authorized.'), { status: 403 });
    if (LEGAL_ACK_TYPES.has(proposal.type) && acknowledged !== true) throw Object.assign(new Error(LEGAL_ACK_MESSAGE), { status: 400 });
    const fields = { ...proposal.fields };
    if (proposal.type === 'add_client' && clientChoice && clientChoice !== 'new') {
      const allowedIds = Array.isArray(proposal.candidates) ? proposal.candidates.map((candidate) => candidate.id) : [];
      if (!allowedIds.includes(clientChoice)) throw new Error('Choose one of the clients shown in this proposal.');
      fields.useExistingClientId = clientChoice;
    }
    const claimed = await tx.assistantProposal.updateMany({ where: { id: proposal.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new Error('This Assistant proposal was already used.');
    const result = await action.handler(req, fields, tx);
    if (action.targetType && result?.id) {
      const model = action.targetType === 'booking' ? tx.booking : action.targetType === 'event' ? tx.event : null;
      if (model) {
        const persisted = await model.findFirst({ where: { id: result.id, accountId: req.membership.accountId }, select: { id: true } });
        if (!persisted) throw new Error(`The ${action.targetType} could not be verified after saving. Please try again.`);
      }
    }
    await tx.assistantAction.create({ data: { accountId: req.membership.accountId, userId: req.session.userId, type: proposal.type, description: `${LEGAL_ACK_TYPES.has(proposal.type) ? `${proposal.description} (acknowledged by the user in ${source})` : proposal.description}${source === 'the app' ? '' : ` [via ${source}]`}`, targetType: action.targetType, targetId: action.targetType ? result?.id || null : null } });
    return { type: proposal.type, targetType: action.targetType, result };
  });
  // Email goes out only after the change is saved; its outcome is reported, not rolled back.
  if (typeof completed.result?.afterCommit === 'function') {
    const { afterCommit, ...rest } = completed.result;
    completed.result = { ...rest, ...(await afterCommit().catch(() => ({ emailError: 'The email could not be delivered.' }))) };
  }
  return completed;
}

router.post('/confirm-action', assistantLimiter, asyncHandler(async (req, res) => {
  const proposalId = String(req.body?.proposalId || '');
  if (!proposalId) return res.status(400).json({ error: 'A valid Assistant proposal is required.' });
  try {
    const completed = await confirmAssistantProposal(req, { proposalId, clientChoice: req.body?.clientChoice, acknowledged: req.body?.acknowledged === true });
    res.status(201).json(completed);
  } catch (err) {
    console.error('GigWorks Assistant /confirm-action failed:', err);
    res.status(err.status || 400).json({ error: err.message || 'Failed to complete that action.' });
  }
}));

const SEND_BATCH_CONCURRENCY = 3;
const SEND_BATCH_DEADLINE_MS = 35_000;

// A batch uses one shared send slot and has an additional per-account cap.
const assistantEmailBatchLimiter = createRateLimiter('assistant-email-batch', {
  windowMs: 15 * 60 * 1000,
  limit: 3,
  keyGenerator: (req) => req.membership.accountId,
  message: { error: 'Too many assistant email batches. Please try again later.' },
});

// Claim the proposal before the external side effect. Even an uncertain
// provider response must not let a retry replay a previously attempted batch.
router.post('/send-email', requireEmailSendPermission, assistantLimiter, assistantEmailBatchLimiter, emailSendLimiter, asyncHandler(async (req, res) => {
  const accountId = req.membership.accountId;
  const userId = req.session.userId;
  const where = {
    id: String(req.body?.proposalId || ''), accountId, userId, usedAt: null,
    expiresAt: { gt: new Date() }, type: { in: ['staffing_email', 'pricing_email'] },
  };
  const proposal = await prisma.assistantProposal.findFirst({ where });
  if (!proposal) return res.status(409).json({ error: 'This email draft expired or was already used. Check the email history before preparing it again.' });
  if (LEGAL_ACK_TYPES.has(proposal.type) && req.body?.acknowledged !== true) return res.status(400).json({ error: LEGAL_ACK_MESSAGE });
  const permissions = effectivePermissions(req.membership);
  if (!assistantEmailPermissions[`propose_${proposal.type}`].every((permission) => permissions[permission] === true)) {
    return res.status(403).json({ error: 'You do not have permission to send this email.' });
  }

  const { input, draft } = proposal.fields;
  let current;
  try {
    current = await buildAssistantEmailDraft(accountId, proposal.type, input);
  } catch (error) {
    if (error.name !== 'AssistantEmailDraftError') throw error;
    return res.status(409).json({ error: error.message });
  }
  // JSONB can reorder object keys, so compare the stable array of message values.
  const messageValues = (messages) => messages.map(({ contractorId, to, subject, body }) => [contractorId, to, subject, body]);
  if (current.proposalId !== draft.proposalId ||
      current.description !== draft.description ||
      JSON.stringify(messageValues(current.messages)) !== JSON.stringify(messageValues(draft.messages))) {
    return res.status(409).json({ error: 'The event, price, or recipients changed. Ask the assistant to prepare a fresh email draft.' });
  }
  const claim = await prisma.assistantProposal.updateMany({ where: { ...where, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  if (claim.count !== 1) return res.status(409).json({ error: 'This email draft was already used or has expired.' });

  // Bounded concurrency plus a deadline keeps one request well inside the
  // gateway timeout. Anything not started by the deadline is reported as not
  // attempted rather than left in limbo.
  const sentTo = [];
  const failed = []; // definitely not sent: { to, reason }
  const uncertain = []; // may have been sent (timeout, or a failure after the provider accepted it)
  const deadline = Date.now() + SEND_BATCH_DEADLINE_MS;
  const queue = [...current.messages];
  const sendOne = async (message) => {
    try {
      if (proposal.type === 'staffing_email') {
        await sendContractorEmail({
          accountId, userId, expectedEmail: message.to,
          payload: { eventId: input.eventId, contractorId: message.contractorId, subject: message.subject, body: assistantEmailBodyHtml(message.body) },
        });
      } else {
        await sendAssistantPricingEmail({ accountId, userId, bookingId: input.bookingId, message });
      }
      sentTo.push(message.to);
    } catch (error) {
      console.error('Assistant email send failed:', { proposalId: proposal.id, errorName: error.name, code: error.code, notSent: !!error.notSent });
      if (error.notSent) failed.push({ to: message.to, reason: error.status && error.status < 500 ? error.message : 'The email provider did not accept this message.' });
      else uncertain.push(message.to);
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEND_BATCH_CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const message = queue.shift();
      if (Date.now() > deadline) { failed.push({ to: message.to, reason: 'Not attempted — the batch ran out of time.' }); continue; }
      await sendOne(message);
    }
  }));
  const sent = sentTo.length;

  // Nothing went out and nothing is in doubt: give the draft back so the user can retry.
  if (!sent && !uncertain.length) {
    await prisma.assistantProposal.updateMany({ where: { id: proposal.id, usedAt: { not: null } }, data: { usedAt: null } });
  }

  const targetType = proposal.type === 'staffing_email' ? 'event' : 'booking';
  const targetId = input.eventId || input.bookingId;
  if (sent) {
    await prisma.assistantAction.create({
      data: { accountId, userId, type: proposal.type, description: `Sent ${sent} of ${current.messages.length} emails. ${proposal.description}`, targetType, targetId },
    }).catch((error) => console.error('Assistant email activity could not be recorded:', error.name));
  }
  res.json({ type: proposal.type, targetType, result: { id: targetId, sent, failed, uncertain, retryable: !sent && !uncertain.length } });
}));

router.get('/activity', asyncHandler(async (req, res) => {
  const actions = await prisma.assistantAction.findMany({
    where: { accountId: req.membership.accountId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json({ actions });
}));

router.post('/draft-proposal', assistantLimiter, asyncHandler(async (req, res) => {
  if (!requireBookingsPermission(req, res)) return;
  const { bookingId, inquiryText } = req.body || {};
  if (!inquiryText?.trim()) return res.status(400).json({ error: 'Inquiry text is required.' });
  try {
    const draft = await draftProposalFromInquiry(req.membership.accountId, { bookingId, inquiryText: inquiryText.trim() });
    res.json({ draft });
  } catch (err) {
    console.error('GigWorks Assistant /draft-proposal failed:', err);
    res.status(502).json({ error: err.message || 'The assistant is unavailable right now.' });
  }
}));

export default router;
