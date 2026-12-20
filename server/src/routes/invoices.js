import { bookingReferenceError } from '../lib/ownedReferences.js';
import { Router } from 'express';
import { viewGuard } from '../lib/viewAccess.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { RECORD_PAYMENT_MESSAGE, attachMembership, effectivePermissions } from '../lib/membership.js';
import { sendMail, resolveFromHeader, escapeHtml, buildActionEmailHtml } from '../lib/mailer.js';
import { hashToken, generateToken } from '../lib/resetToken.js';
import { paidCheckoutSessionMatchesInvoice } from '../lib/invoicePaymentVerification.js';
import { getStripeClient } from '../lib/stripe.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';
import { recordInvoicePayment } from '../lib/financialLedger.js';
import { nextDocumentDisplayNumber } from '../lib/documentDisplayNumber.js';

const router = Router();

function frontendUrl() {
  return process.env.FRONTEND_URL || 'http://localhost:5173';
}

// Mirrors src/lib/offerings.js's computeOfferingTotal/computeOfferingsTotal
// exactly — duplicated here (not imported, frontend and backend are
// separate bundles) as a server-side sanity check before real money moves,
// rather than trusting the client-supplied snapshot's total blindly.
// Exported so stripeWebhooks.js can compute the same total when a webhook
// marks an invoice paid, without a second copy of this math.
export function lineItemTotal(item) {
  if (item?.type === 'package') {
    return Number(item.amount) || 0;
  }
  if (item?.type === 'perUnit') {
    return (Number(item.unitCount) || 0) * (Number(item.ratePerUnit) || 0);
  }
  return Number(item?.amount) || 0;
}
export function invoiceTotal(invoice) {
  return (invoice.snapshot?.lineItems || []).reduce((sum, item) => sum + lineItemTotal(item), 0);
}

function serializeForOwner(invoice) {
  return {
    id: invoice.id,
    bookingId: invoice.bookingId,
    number: invoice.number,
    displayNumber: invoice.displayNumber,
    snapshot: invoice.snapshot,
    dueDate: invoice.dueDate,
    memo: invoice.memo,
    status: invoice.status,
    acceptPayment: invoice.acceptPayment,
    recipientEmail: invoice.recipientEmail,
    recipientName: invoice.recipientName,
    total: invoiceTotal(invoice),
    paidAmount: invoice.paidAmount ?? 0,
    paymentMethod: invoice.paymentMethod,
    paymentReference: invoice.paymentReference,
    paymentMemo: invoice.paymentMemo,
    sentAt: invoice.sentAt,
    paidAt: invoice.paidAt,
    voidedAt: invoice.voidedAt,
    receiptSentAt: invoice.receiptSentAt,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
  };
}

function serializeForPublic(invoice) {
  return {
    id: invoice.id,
    number: invoice.number,
    displayNumber: invoice.displayNumber,
    snapshot: invoice.snapshot,
    dueDate: invoice.dueDate,
    memo: invoice.memo,
    status: invoice.status,
    acceptPayment: invoice.acceptPayment,
    recipientName: invoice.recipientName,
    total: invoiceTotal(invoice),
    paidAmount: invoice.paidAmount ?? 0,
    sentAt: invoice.sentAt,
    paidAt: invoice.paidAt,
    createdAt: invoice.createdAt,
  };
}

// ---- Authenticated (owner-side) ----
// Same permission model as contracts.js — any member of the account can
// create/send/void invoices, no extra role/permission gate beyond having
// account access at all. Connect *setup* (billing.js) is owner/admin-only
// separately; day-to-day invoicing isn't.

router.use(requireAuth, asyncHandler(attachMembership));
router.use(viewGuard('viewBookings'));

// bookingId is optional — omit it for the account's full invoice list (used
// by HomePage's Overdue Invoices panel), or pass it to scope to one
// booking's invoices (the Invoices tab's original, still-primary use).
router.get('/', asyncHandler(async (req, res) => {
  const { bookingId } = req.query;
  const invoices = await prisma.invoice.findMany({
    where: { accountId: req.membership.accountId, ...(bookingId ? { bookingId } : {}) },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ invoices: invoices.map(serializeForOwner) });
}));

// What a brand-new invoice composer should start from: the account's
// running invoice-number sequence and its sticky footer memo (whatever was
// last used, carried forward until someone types over it — see POST / and
// PATCH /:id below, which are what actually advance/update these).
router.get('/next-number', asyncHandler(async (req, res) => {
  const account = await prisma.account.findUnique({ where: { id: req.membership.accountId } });
  res.json({ number: account.nextInvoiceNumber, memo: account.defaultInvoiceMemo || '' });
}));

function parsePositiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

router.post('/', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { bookingId, recipientEmail, recipientName, snapshot, dueDate, memo, number, acceptPayment } = req.body || {};
  const normalizedRecipientEmail = normalizeValidEmail(recipientEmail);
  if (!bookingId?.trim() || !normalizedRecipientEmail || !snapshot) {
    return res.status(400).json({ error: 'bookingId, a valid recipient email, and snapshot are required.' });
  }

  { const referenceError = await bookingReferenceError(req.membership.accountId, bookingId); if (referenceError) return res.status(400).json({ error: referenceError }); }
  const [owner, account] = await Promise.all([
    prisma.user.findUnique({ where: { id: req.session.userId }, select: { email: true } }),
    prisma.account.findUnique({ where: { id: req.membership.accountId } }),
  ]);
  const normalizedOwnerEmail = normalizeValidEmail(owner?.email);
  if (!normalizedOwnerEmail) return res.status(400).json({ error: 'Your account needs a valid owner email address before invoices can be created.' });
  const usedNumber = parsePositiveInt(number) ?? account.nextInvoiceNumber;
  const displayNumber = await nextDocumentDisplayNumber();

  const invoice = await prisma.invoice.create({
    data: {
      accountId: req.membership.accountId,
      bookingId,
      number: usedNumber,
      displayNumber,
      snapshot,
      dueDate: dueDate ? new Date(dueDate) : null,
      memo: memo || null,
      status: 'draft',
      acceptPayment: acceptPayment !== undefined ? !!acceptPayment : true,
      recipientEmail: normalizedRecipientEmail,
      recipientName: recipientName || null,
      ownerEmail: normalizedOwnerEmail,
    },
  });

  // Only ever moves the counter forward — typing a lower number by mistake
  // shouldn't roll the whole sequence backward for future invoices.
  await prisma.account.update({
    where: { id: req.membership.accountId },
    data: {
      nextInvoiceNumber: Math.max(account.nextInvoiceNumber, usedNumber + 1),
      ...(memo !== undefined ? { defaultInvoiceMemo: memo || null } : {}),
    },
  });

  res.status(201).json({ invoice: serializeForOwner(invoice) });
}));

// Snapshot/dueDate/memo/recipient/number stay editable only while still a
// draft — once sent, a pay link is out in the world pointing at this exact
// content.
router.patch('/:id', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!invoice || invoice.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  if (invoice.status !== 'draft') {
    return res.status(400).json({ error: 'Only draft invoices can be edited.' });
  }

  const { recipientEmail, recipientName, snapshot, dueDate, memo, number, acceptPayment } = req.body || {};
  const normalizedRecipientEmail = recipientEmail === undefined ? undefined : normalizeValidEmail(recipientEmail);
  if (recipientEmail !== undefined && !normalizedRecipientEmail) return res.status(400).json({ error: 'A valid recipient email address is required.' });
  const parsedNumber = parsePositiveInt(number);
  const STALE = 'Someone else changed this draft. Reopen it to see their version before saving.';
  const expected = req.body?.expectedUpdatedAt;
  if (expected && new Date(expected).getTime() !== invoice.updatedAt.getTime()) return res.status(409).json({ error: STALE, code: 'STALE_INVOICE' });
  const { count } = await prisma.invoice.updateMany({
    where: { id: invoice.id, status: 'draft', ...(expected ? { updatedAt: invoice.updatedAt } : {}) },
    data: {
      ...(normalizedRecipientEmail !== undefined ? { recipientEmail: normalizedRecipientEmail } : {}),
      ...(recipientName !== undefined ? { recipientName: recipientName || null } : {}),
      ...(snapshot !== undefined ? { snapshot } : {}),
      ...(dueDate !== undefined ? { dueDate: dueDate ? new Date(dueDate) : null } : {}),
      ...(memo !== undefined ? { memo: memo || null } : {}),
      ...(parsedNumber !== null ? { number: parsedNumber } : {}),
      ...(acceptPayment !== undefined ? { acceptPayment: !!acceptPayment } : {}),
    },
  });
  if (!count) return res.status(409).json({ error: STALE, code: 'STALE_INVOICE' });
  const updated = await prisma.invoice.findUnique({ where: { id: invoice.id } });

  // Same forward-only sync as POST / — editing a draft's number/memo should
  // carry forward into the next invoice's defaults too, same as creating
  // one with those values in the first place.
  if (parsedNumber !== null || memo !== undefined) {
    const account = await prisma.account.findUnique({ where: { id: req.membership.accountId } });
    await prisma.account.update({
      where: { id: req.membership.accountId },
      data: {
        ...(parsedNumber !== null ? { nextInvoiceNumber: Math.max(account.nextInvoiceNumber, parsedNumber + 1) } : {}),
        ...(memo !== undefined ? { defaultInvoiceMemo: memo || null } : {}),
      },
    });
  }

  res.json({ invoice: serializeForOwner(updated) });
}));

export class InvoiceActionError extends Error {
  constructor(status, message, code) { super(message); this.name = 'InvoiceActionError'; this.status = status; this.code = code; }
}

export const PAYMENT_METHODS = ['ach', 'check', 'card', 'cash', 'wire', 'venmo', 'zelle', 'other'];
export const PAYMENT_METHOD_LABELS = { ach: 'ACH', check: 'Check', card: 'Credit/Debit Card', cash: 'Cash', wire: 'Wire', venmo: 'Venmo', zelle: 'Zelle', other: 'Other' };
const cents = (amount) => Math.round(amount * 100);
const dollars = (amount) => Number(amount).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// Sending more than the signed contract is sometimes right (overtime, an add-on), but never by accident.
async function assertWithinContract(db, accountId, invoice) {
  const contract = await db.contract.findFirst({ where: { accountId, bookingId: invoice.bookingId, status: 'fully_signed' }, orderBy: { createdAt: 'desc' } });
  if (!contract) return;
  const contractTotal = [...(contract.snapshot?.lineItems || []), ...(contract.snapshot?.offerings || [])].reduce((sum, item) => sum + lineItemTotal(item), 0);
  if (!(contractTotal > 0)) return;
  const billed = await db.invoice.findMany({ where: { accountId, bookingId: invoice.bookingId, id: { not: invoice.id }, status: { in: ['sent', 'partial', 'paid'] } } });
  const already = billed.reduce((sum, other) => sum + invoiceTotal(other), 0);
  if (cents(already + invoiceTotal(invoice)) > cents(contractTotal)) {
    throw new InvoiceActionError(409, `This bills more than the signed contract: ${dollars(already)} of ${dollars(contractTotal)} has already been invoiced. To send it anyway, use the booking's Invoices tab and confirm.`, 'OVER_CONTRACT');
  }
}

// The status change behind "send": validates, moves the draft to sent and mints the pay link.
// Shared by the invoice route and the assistant so both enforce identical rules.
export async function markInvoiceSent(db, { accountId, invoiceId, allowOverContract = false }) {
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.accountId !== accountId) throw new InvoiceActionError(404, 'Invoice not found.');
  if (invoice.status !== 'draft') throw new InvoiceActionError(400, 'This invoice has already been sent.');
  if (invoiceTotal(invoice) <= 0) throw new InvoiceActionError(400, 'Add at least one line item before sending.');
  if (!allowOverContract) await assertWithinContract(db, accountId, invoice);

  // Invoices whose payment is arranged outside GigWorks skip the
  // Stripe-connected gate entirely — the pay link just shows the document.
  if (invoice.acceptPayment) {
    const account = await db.account.findUnique({ where: { id: accountId } });
    if (!account.stripeChargesEnabled) {
      throw new InvoiceActionError(400, 'Connect your Stripe account in Settings → Client Payments before sending invoices, or turn off Accept Payment for this invoice.');
    }
  }

  const payToken = generateToken();
  const updated = await db.invoice.update({
    where: { id: invoice.id },
    data: { status: 'sent', sentAt: new Date(), payTokenHash: hashToken(payToken) },
  });
  return { invoice: updated, payUrl: `${frontendUrl()}/invoice/${payToken}` };
}

// Best-effort, same as contracts.js's POST / — the invoice already exists and its pay link works
// even if this fails; callers surface a soft error rather than failing the request.
export async function emailInvoiceLink({ accountId, invoice, payUrl }) {
  const fromName = invoice.snapshot?.businessInfo?.name || 'GigWorks';
  const total = invoiceTotal(invoice);
  const totalLabel = total.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  try {
    await sendMail({
      tracking: { accountId: invoice.accountId, bookingId: invoice.bookingId },
      from: await resolveFromHeader({ accountId, fromName, localPart: 'invoices' }),
      to: invoice.recipientEmail,
      subject: `Invoice #${invoice.displayNumber} for ${totalLabel} from ${fromName}`,
      html: buildActionEmailHtml({
        businessInfo: invoice.snapshot?.businessInfo,
        heading: 'You have a new invoice',
        bodyHtml: `<p>Hi ${escapeHtml(invoice.recipientName) || 'there'},</p><p>Invoice #${invoice.displayNumber} for ${totalLabel}${invoice.dueDate ? ` is due ${new Date(invoice.dueDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}.</p>${invoice.snapshot?.contractReference ? `<p>For signed contract #${escapeHtml(invoice.snapshot.contractReference)}.</p>` : ''}${invoice.memo ? `<p>${escapeHtml(invoice.memo)}</p>` : ''}`,
        buttonText: 'Click here to view and pay your invoice',
        buttonUrl: payUrl,
      }),
    });
    return null;
  } catch (err) {
    console.error(`Failed to email invoice ${invoice.id}:`, err);
    return 'Invoice was sent, but the email could not be delivered — copy the link below to share it manually.';
  }
}

router.post('/:id/send', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  try {
    const { invoice, payUrl } = await markInvoiceSent(prisma, { accountId: req.membership.accountId, invoiceId: req.params.id, allowOverContract: req.body?.allowOverContract === true });
    const emailError = await emailInvoiceLink({ accountId: req.membership.accountId, invoice, payUrl });
    res.json({ invoice: serializeForOwner(invoice), payLink: payUrl, emailError });
  } catch (error) {
    if (error instanceof InvoiceActionError) return res.status(error.status).json({ error: error.message, code: error.code });
    throw error;
  }
}));

// Manual payment-status override — covers money collected outside Stripe
// (cash, check, wire, etc.) as well as businesses that never connect Stripe
// at all and just want to track invoices by hand. Stripe's own webhook
// (stripeWebhooks.js) sets 'paid' automatically when the online pay link is
// used; this endpoint is the manual equivalent for everything else,
// including moving a draft straight to sent/partial/paid without ever
// going through the Stripe-gated POST /:id/send. Only 'void' is off-limits
// — there's nothing to record a payment against once cancelled.
// Records money collected outside the online pay link (or moves a draft straight to sent/partial/paid).
export async function markInvoicePayment(db, args) {
  return runInTransaction(db, async (tx) => {
    // Repeat requests wait here, then see the payment already recorded and add nothing to the ledger.
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${args.invoiceId} FOR UPDATE`;
    return applyInvoicePayment(tx, args);
  });
}

async function applyInvoicePayment(db, { accountId, invoiceId, actorUserId, input }) {
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.accountId !== accountId) {
    throw new InvoiceActionError(404, 'Invoice not found.');
  }
  if (invoice.status === 'void') {
    throw new InvoiceActionError(400, 'A voided invoice cannot have its payment status changed.');
  }

  const { status, paidAmount, paidAt, paymentMethod, paymentReference, paymentMemo } = input || {};
  const total = invoiceTotal(invoice);
  if (paymentMethod && !PAYMENT_METHODS.includes(paymentMethod)) {
    throw new InvoiceActionError(400, 'Invalid payment method.');
  }
  // paidAmount is always everything received on this invoice so far, never just the latest payment.
  const details = {
    paymentMethod: paymentMethod || null,
    paymentReference: ['check', 'venmo', 'zelle'].includes(paymentMethod) ? (paymentReference || null) : null,
    paymentMemo: paymentMemo || null,
  };
  let data;
  if (status === 'paid') {
    // May be less than the total (a written-off remainder) but never more: an extra is a new invoice.
    const amount = paidAmount !== undefined && paidAmount !== null && paidAmount !== '' ? Number(paidAmount) : total;
    if (!(amount > 0)) {
      throw new InvoiceActionError(400, 'Amount must be greater than $0.');
    }
    if (cents(amount) > cents(total)) throw new InvoiceActionError(400, `That is more than the ${dollars(total)} invoice total.`);
    data = { status: 'paid', paidAmount: amount, paidAt: paidAt ? new Date(paidAt) : new Date(), ...details };
  } else if (status === 'partial') {
    const amount = Number(paidAmount);
    if (!(amount > 0) || cents(amount) >= cents(total)) {
      throw new InvoiceActionError(400, 'Partial amount must be greater than $0 and less than the invoice total.');
    }
    data = { status: 'partial', paidAmount: amount, paidAt: null, ...details };
  } else if (status === 'sent') {
    data = { status: 'sent', paidAmount: null, paidAt: null, paymentMethod: null, paymentReference: null, paymentMemo: null };
  } else {
    throw new InvoiceActionError(400, "status must be 'sent', 'partial', or 'paid'.");
  }
  // Leaving draft status behind for the first time — stamp sentAt so it
  // reads consistently with an invoice that went out through POST /:id/send.
  if (invoice.status === 'draft') data.sentAt = new Date();

  const postingDate = status !== 'sent' && paidAt ? new Date(paidAt) : new Date();
  if (Number.isNaN(postingDate.getTime())) throw new InvoiceActionError(400, 'Select a valid payment date.');

  const saved = await db.invoice.update({ where: { id: invoice.id }, data });
  await recordInvoicePayment({
    db,
    invoice,
    previousPaidAmount: invoice.paidAmount || 0,
    newPaidAmount: saved.paidAmount || 0,
    sourceType: 'manual_invoice_payment',
    actorUserId,
    occurredAt: postingDate,
    paymentMethod: saved.paymentMethod,
    reference: saved.paymentReference,
    memo: saved.paymentMemo,
  });
  return saved;
}

// Inside an interactive transaction already? Reuse it; otherwise open one.
function runInTransaction(db, work) {
  return typeof db.$transaction === 'function' ? db.$transaction(work) : work(db);
}

router.post('/:id/mark-payment', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).recordFinancialTransactions) {
    return res.status(403).json({ error: RECORD_PAYMENT_MESSAGE });
  }
  try {
    const updated = await markInvoicePayment(prisma, { accountId: req.membership.accountId, invoiceId: req.params.id, actorUserId: req.session.userId, input: req.body });
    res.json({ invoice: serializeForOwner(updated) });
  } catch (error) {
    if (error instanceof InvoiceActionError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}));

// A receipt only makes sense once money has actually landed — gated on
// 'paid' rather than allowing it any time, unlike mark-payment above.
router.post('/:id/send-receipt', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!invoice || invoice.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  if (invoice.status !== 'paid') {
    return res.status(400).json({ error: 'Only a fully paid invoice has a receipt to send.' });
  }

  const fromName = invoice.snapshot?.businessInfo?.name || 'GigWorks';
  const total = invoiceTotal(invoice);
  const totalLabel = total.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const paidDateLabel = invoice.paidAt
    ? new Date(invoice.paidAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const methodLabel = PAYMENT_METHOD_LABELS[invoice.paymentMethod];
  const methodLine = methodLabel
    ? `<p>Method: ${methodLabel}${invoice.paymentMethod === 'check' && invoice.paymentReference ? ` #${escapeHtml(invoice.paymentReference)}` : ''}</p>`
    : '';
  const lineItemsHtml = (invoice.snapshot?.lineItems || [])
    .map((item) => `<tr><td style="padding:4px 16px 4px 0">${escapeHtml(item.name) || 'Item'}</td><td style="padding:4px 0;text-align:right">${lineItemTotal(item).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</td></tr>`)
    .join('');

  let emailError = null;
  try {
    await sendMail({
      tracking: { accountId: invoice.accountId, bookingId: invoice.bookingId },
      from: await resolveFromHeader({ accountId: req.membership.accountId, fromName, localPart: 'invoices' }),
      to: invoice.recipientEmail,
      subject: `Receipt for ${totalLabel} from ${fromName}`,
      html: `<p>Hi ${escapeHtml(invoice.recipientName) || 'there'},</p><p>This confirms your payment of ${totalLabel}${paidDateLabel ? ` received ${paidDateLabel}` : ''}.</p>${methodLine}<table>${lineItemsHtml}</table><p>Thank you for your business!</p><p>${escapeHtml(fromName)}</p>`,
    });
  } catch (err) {
    console.error(`Failed to email receipt for invoice ${invoice.id}:`, err);
    emailError = 'Could not send the receipt email — check the recipient address and try again.';
  }

  const updated = emailError
    ? invoice
    : await prisma.invoice.update({ where: { id: invoice.id }, data: { receiptSentAt: new Date() } });

  res.json({ invoice: serializeForOwner(updated), emailError });
}));

export async function voidInvoiceRecord(db, { accountId, invoiceId }) {
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.accountId !== accountId) throw new InvoiceActionError(404, 'Invoice not found.');
  if (invoice.status === 'paid') throw new InvoiceActionError(400, 'A paid invoice cannot be voided.');
  if (invoice.status === 'void') throw new InvoiceActionError(400, 'This invoice is already void.');
  return db.invoice.update({ where: { id: invoice.id }, data: { status: 'void', voidedAt: new Date() } });
}

router.post('/:id/void', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageBookings) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  try {
    const updated = await voidInvoiceRecord(prisma, { accountId: req.membership.accountId, invoiceId: req.params.id });
    res.json({ invoice: serializeForOwner(updated) });
  } catch (error) {
    if (error instanceof InvoiceActionError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}));

// ---- Public (unauthenticated, token-based) ----
// Mounted separately in index.js under a distinct path prefix (see
// contracts.js/publicContractsRouter for the identical pattern) so it never
// passes through the requireAuth/attachMembership pair above.

export const publicInvoicesRouter = Router();

async function findByToken(token) {
  const hash = hashToken(token);
  return prisma.invoice.findFirst({ where: { payTokenHash: hash } });
}

function checkEmail(invoice, email) {
  return !!email?.trim() && email.trim().toLowerCase() === invoice.recipientEmail.toLowerCase();
}

publicInvoicesRouter.get('/:token', asyncHandler(async (req, res) => {
  let invoice = await findByToken(req.params.token);
  if (!invoice) return res.status(404).json({ error: 'This link is invalid or has expired.' });

  const sessionId = req.query.session_id;
  if (sessionId && invoice.status === 'sent') {
    try {
      const account = await prisma.account.findUnique({ where: { id: invoice.accountId } });
      const stripe = getStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId, { stripeAccount: account.stripeAccountId });
      if (paidCheckoutSessionMatchesInvoice(session, invoice)) {
        await prisma.$transaction(async (tx) => {
          const changed = await tx.invoice.updateMany({
            where: { id: invoice.id, status: 'sent', stripeCheckoutSessionId: session.id },
            data: { status: 'paid', paidAmount: invoiceTotal(invoice), paidAt: new Date(), stripePaymentIntentId: session.payment_intent },
          });
          if (changed.count) await recordInvoicePayment({ db: tx, invoice, previousPaidAmount: invoice.paidAmount || 0, newPaidAmount: invoiceTotal(invoice), sourceType: 'stripe_checkout', sourceId: session.id, paymentMethod: 'card', reference: String(session.payment_intent || '') });
        });
        invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
      }
    } catch {
      // best effort — the webhook will still catch this shortly if this check fails
    }
  }

  res.json({ invoice: serializeForPublic(invoice) });
}));

publicInvoicesRouter.post('/:token/view', asyncHandler(async (req, res) => {
  const { email } = req.body || {};
  let invoice = await findByToken(req.params.token);
  if (!invoice) return res.status(404).json({ error: 'This link is invalid or has expired.' });
  if (email?.trim() && !checkEmail(invoice, email)) {
    return res.status(403).json({ error: "That email doesn't match this link." });
  }

  const sessionId = req.query.session_id;
  if (sessionId && invoice.status === 'sent') {
    try {
      const account = await prisma.account.findUnique({ where: { id: invoice.accountId } });
      const stripe = getStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId, { stripeAccount: account.stripeAccountId });
      if (paidCheckoutSessionMatchesInvoice(session, invoice)) {
        await prisma.$transaction(async (tx) => {
          const changed = await tx.invoice.updateMany({
            where: { id: invoice.id, status: 'sent', stripeCheckoutSessionId: session.id },
            data: { status: 'paid', paidAmount: invoiceTotal(invoice), paidAt: new Date(), stripePaymentIntentId: session.payment_intent },
          });
          if (changed.count) await recordInvoicePayment({ db: tx, invoice, previousPaidAmount: invoice.paidAmount || 0, newPaidAmount: invoiceTotal(invoice), sourceType: 'stripe_checkout', sourceId: session.id, paymentMethod: 'card', reference: String(session.payment_intent || '') });
        });
        invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
      }
    } catch {
      // best effort — the webhook will still catch this shortly if this check fails
    }
  }

  res.json({ invoice: serializeForPublic(invoice) });
}));

publicInvoicesRouter.post('/:token/checkout', asyncHandler(async (req, res) => {
  const { email } = req.body || {};
  const invoice = await findByToken(req.params.token);
  if (!invoice) return res.status(404).json({ error: 'This link is invalid or has expired.' });
  if (email?.trim() && !checkEmail(invoice, email)) {
    return res.status(403).json({ error: "That email doesn't match this link." });
  }
  if (invoice.status !== 'sent' && invoice.status !== 'partial') {
    return res.status(400).json({ error: 'This invoice is no longer payable.' });
  }
  if (!invoice.acceptPayment) {
    return res.status(400).json({ error: 'This invoice is not set up to accept online payment. Please contact the business directly.' });
  }

  const account = await prisma.account.findUnique({ where: { id: invoice.accountId } });
  if (!account.stripeChargesEnabled) {
    return res.status(400).json({ error: 'This business is not currently able to accept payment. Please contact them directly.' });
  }

  const stripe = getStripeClient();
  // A partial invoice has already had some amount recorded against it (e.g.
  // an offline deposit) — charge only what's left as a single lump-sum line
  // rather than the original itemized list, which would overcharge.
  const remaining = invoiceTotal(invoice) - (invoice.paidAmount || 0);
  const lineItems = invoice.status === 'partial'
    ? [{ price_data: { currency: 'usd', product_data: { name: 'Remaining balance' }, unit_amount: Math.round(remaining * 100) }, quantity: 1 }]
    : (invoice.snapshot.lineItems || []).map((item) => ({
        price_data: {
          currency: 'usd',
          product_data: {
            name: item.name || 'Item',
            ...(item.details ? { description: item.details } : {}),
          },
          // Direct charge, created on the connected account itself — funds
          // land in that business's own Stripe balance/payouts, no platform
          // involvement in the money movement (no application_fee_amount set
          // anywhere — that's the one line to add later if a platform fee is
          // ever introduced).
          unit_amount: Math.round(lineItemTotal(item) * 100 / (item.type === 'perUnit' ? (Number(item.unitCount) || 1) : 1)),
        },
        quantity: item.type === 'perUnit' ? (Number(item.unitCount) || 1) : 1,
      }));
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: lineItems,
    metadata: { invoiceId: invoice.id },
    success_url: `${frontendUrl()}/invoice/${req.params.token}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${frontendUrl()}/invoice/${req.params.token}`,
  }, { stripeAccount: account.stripeAccountId });

  await prisma.invoice.update({ where: { id: invoice.id }, data: { stripeCheckoutSessionId: session.id } });
  res.json({ url: session.url });
}));

export default router;
