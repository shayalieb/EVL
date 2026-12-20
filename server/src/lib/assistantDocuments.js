import { randomUUID } from 'node:crypto';
import { prisma } from './prisma.js';
import { createWithPreservedId } from './idPreservingCreate.js';
import { PAYMENT_METHODS, emailInvoiceLink, invoiceTotal, markInvoicePayment, markInvoiceSent, voidInvoiceRecord } from '../routes/invoices.js';

// Chat actions for invoices and the booking -> event handoff. Like every assistant write, each is
// proposed first and only runs after the user confirms; the actual rules are the same functions
// the invoice routes use, so the chat can never do something the page would refuse.

export class AssistantDocumentError extends Error {
  name = 'AssistantDocumentError';
}

const money = (value) => Number(value || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export const assistantDocumentTools = [
  {
    name: 'find_invoices',
    description: 'Find invoices by client or event name, booking, or status. Returns real invoice IDs, numbers, totals, balances and status — needed before sending, voiding or recording a payment.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Client or event name, or an invoice number.' },
        bookingId: { type: 'string' },
        status: { type: 'string', enum: ['draft', 'sent', 'partial', 'paid', 'void'] },
      },
    },
  },
  {
    name: 'propose_send_invoice',
    description: 'Propose sending an existing DRAFT invoice to its recipient by email (with the pay link). Use an invoiceId from find_invoices. Requires confirmation.',
    input_schema: { type: 'object', properties: { invoiceId: { type: 'string' } }, required: ['invoiceId'] },
  },
  {
    name: 'propose_record_invoice_payment',
    description: 'Propose recording money received outside the online pay link (cash, check, ACH, card, wire). amount is the money received THIS time, not the running total. status "paid" without an amount records whatever is still owed; "partial" needs an amount below what is owed. Requires confirmation.',
    input_schema: {
      type: 'object',
      properties: {
        invoiceId: { type: 'string' },
        status: { type: 'string', enum: ['paid', 'partial'] },
        amount: { type: 'number', description: 'Dollars received. Optional for a full payment.' },
        method: { type: 'string', enum: PAYMENT_METHODS },
        paidAt: { type: 'string', description: 'YYYY-MM-DD the money arrived. Defaults to today.' },
        reference: { type: 'string', description: 'Check number, for checks.' },
      },
      required: ['invoiceId', 'status'],
    },
  },
  {
    name: 'propose_void_invoice',
    description: 'Propose voiding an invoice that has not been paid. Requires confirmation.',
    input_schema: { type: 'object', properties: { invoiceId: { type: 'string' } }, required: ['invoiceId'] },
  },
  {
    name: 'propose_convert_booking_to_event',
    description: 'Propose turning a booking into an event (copies its date, client, venue and schedule). Use a bookingId from a lookup. Requires confirmation.',
    input_schema: { type: 'object', properties: { bookingId: { type: 'string' } }, required: ['bookingId'] },
  },
];

export const assistantDocumentPermissions = {
  find_invoices: ['viewFinancials'],
  propose_send_invoice: ['manageBookings'],
  propose_record_invoice_payment: ['recordFinancialTransactions'],
  propose_void_invoice: ['manageBookings'],
  propose_convert_booking_to_event: ['manageBookings', 'manageEvents'],
};

export const assistantDocumentTerminalTools = assistantDocumentTools.filter(({ name }) => name.startsWith('propose_')).map(({ name }) => name);
export const isAssistantDocumentAction = (name) => name in assistantDocumentPermissions && name.startsWith('propose_');

function invoiceSummary(invoice) {
  const total = invoiceTotal(invoice);
  return {
    id: invoice.id, number: invoice.number ?? invoice.displayNumber, status: invoice.status, total,
    balance: Math.max(0, total - (invoice.paidAmount || 0)), dueDate: invoice.dueDate?.toISOString().slice(0, 10) || null,
    recipient: invoice.recipientName || invoice.recipientEmail, bookingId: invoice.bookingId,
    event: invoice.snapshot?.event?.name || invoice.snapshot?.event?.type || null,
  };
}

export async function findInvoices(accountId, input) {
  const query = typeof input?.query === 'string' ? input.query.trim().slice(0, 100) : '';
  const asNumber = Number(query.replace(/^#/, ''));
  const invoices = await prisma.invoice.findMany({
    where: {
      accountId,
      ...(typeof input?.bookingId === 'string' && input.bookingId ? { bookingId: input.bookingId } : {}),
      ...(['draft', 'sent', 'partial', 'paid', 'void'].includes(input?.status) ? { status: input.status } : {}),
      ...(query ? { OR: [
        { recipientName: { contains: query, mode: 'insensitive' } },
        { recipientEmail: { contains: query, mode: 'insensitive' } },
        ...(Number.isInteger(asNumber) && asNumber > 0 ? [{ number: asNumber }, { displayNumber: asNumber }] : []),
      ] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 15,
  });
  return invoices.map(invoiceSummary);
}

async function loadInvoice(accountId, invoiceId) {
  const invoice = typeof invoiceId === 'string' && invoiceId ? await prisma.invoice.findFirst({ where: { id: invoiceId, accountId } }) : null;
  if (!invoice) throw new AssistantDocumentError('Invoice not found. Look it up first so I use the right one.');
  return invoice;
}

export async function buildAssistantDocumentDraft(accountId, name, input) {
  if (name === 'propose_convert_booking_to_event') {
    const booking = typeof input.bookingId === 'string' ? await prisma.booking.findFirst({ where: { id: input.bookingId, accountId, deletedAt: null } }) : null;
    if (!booking) throw new AssistantDocumentError('Booking not found.');
    if (booking.convertedEventId) throw new AssistantDocumentError('That booking has already been converted to an event.');
    return { type: 'convert_booking_to_event', description: `Convert booking "${booking.eventName || 'Untitled'}"${booking.eventDate ? ` (${booking.eventDate})` : ''} into an event`, fields: { bookingId: booking.id, expectedUpdatedAt: booking.updatedAt.toISOString() } };
  }

  const invoice = await loadInvoice(accountId, input.invoiceId);
  const label = `invoice #${invoice.number ?? invoice.displayNumber} (${money(invoiceTotal(invoice))}) for ${invoice.recipientName || invoice.recipientEmail}`;
  if (name === 'propose_send_invoice') {
    if (invoice.status !== 'draft') throw new AssistantDocumentError(`That invoice is already ${invoice.status}; only a draft can be sent.`);
    return { type: 'send_invoice', description: `Email ${label} to ${invoice.recipientEmail}${invoice.dueDate ? `, due ${invoice.dueDate.toISOString().slice(0, 10)}` : ''}`, fields: { invoiceId: invoice.id, expectedStatus: 'draft' } };
  }
  if (name === 'propose_void_invoice') {
    if (['paid', 'void'].includes(invoice.status)) throw new AssistantDocumentError(`A ${invoice.status} invoice cannot be voided.`);
    return { type: 'void_invoice', description: `Void ${label}. This cancels it; it cannot be paid afterwards.`, fields: { invoiceId: invoice.id, expectedStatus: invoice.status } };
  }
  if (name === 'propose_record_invoice_payment') {
    if (invoice.status === 'void') throw new AssistantDocumentError('A voided invoice cannot take a payment.');
    if (invoice.status === 'paid') throw new AssistantDocumentError('That invoice is already paid.');
    const total = invoiceTotal(invoice);
    const already = invoice.status === 'partial' ? Number(invoice.paidAmount) || 0 : 0;
    const owed = Math.round((total - already) * 100) / 100;
    const status = input.status === 'partial' ? 'partial' : 'paid';
    const amount = input.amount === undefined || input.amount === null ? (status === 'paid' ? owed : NaN) : Number(input.amount);
    if (!(amount > 0) || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) throw new AssistantDocumentError('Give the payment amount in dollars and cents.');
    if (status === 'partial' && amount >= owed) throw new AssistantDocumentError('A partial payment must be less than what is still owed; record it as paid instead.');
    if (amount > owed) throw new AssistantDocumentError(`Only ${money(owed)} is still owed on ${label}.`);
    if (input.method && !PAYMENT_METHODS.includes(input.method)) throw new AssistantDocumentError('That payment method is not one GigWorks records.');
    if (input.paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(input.paidAt)) throw new AssistantDocumentError('Payment date must use YYYY-MM-DD.');
    return {
      type: 'record_invoice_payment',
      description: `Record ${status === 'paid' ? 'a final' : 'a partial'} payment of ${money(amount)} on ${label}${already ? ` (${money(already)} was already received)` : ''}${status === 'paid' && amount < owed ? `, writing off the remaining ${money(owed - amount)}` : ''}${input.method ? ` by ${input.method}` : ''}${input.paidAt ? ` received ${input.paidAt}` : ''}`,
      fields: { invoiceId: invoice.id, expectedStatus: invoice.status, expectedPaidAmount: invoice.paidAmount ?? null, status, amount: Math.round((already + amount) * 100) / 100, method: input.method || null, paidAt: input.paidAt || null, reference: input.reference || null },
    };
  }
  return null;
}

function assertCurrent(invoice, fields) {
  if (invoice.status !== fields.expectedStatus) throw new AssistantDocumentError(`This invoice changed to ${invoice.status} after it was prepared. Ask me to prepare it again.`);
}

// Handlers run inside the confirm transaction; anything that sends email returns `afterCommit` so it
// only goes out once the change has actually been saved.
export async function sendInvoiceAction(accountId, fields, db = prisma) {
  const current = await db.invoice.findFirst({ where: { id: fields.invoiceId, accountId } });
  if (!current) throw new AssistantDocumentError('Invoice not found.');
  assertCurrent(current, fields);
  const { invoice, payUrl } = await markInvoiceSent(db, { accountId, invoiceId: current.id });
  return { id: invoice.bookingId, invoiceId: invoice.id, payUrl, afterCommit: async () => ({ emailError: await emailInvoiceLink({ accountId, invoice, payUrl }) }) };
}

export async function voidInvoiceAction(accountId, fields, db = prisma) {
  const current = await db.invoice.findFirst({ where: { id: fields.invoiceId, accountId } });
  if (!current) throw new AssistantDocumentError('Invoice not found.');
  assertCurrent(current, fields);
  const invoice = await voidInvoiceRecord(db, { accountId, invoiceId: current.id });
  return { id: invoice.bookingId, invoiceId: invoice.id };
}

export async function recordInvoicePaymentAction(accountId, userId, fields, db = prisma) {
  const current = await db.invoice.findFirst({ where: { id: fields.invoiceId, accountId } });
  if (!current) throw new AssistantDocumentError('Invoice not found.');
  assertCurrent(current, fields);
  if (fields.expectedPaidAmount !== undefined && (current.paidAmount ?? null) !== fields.expectedPaidAmount) throw new AssistantDocumentError('Another payment was recorded on this invoice after this was prepared. Ask me to prepare it again.');
  const invoice = await markInvoicePayment(db, {
    accountId, invoiceId: current.id, actorUserId: userId,
    input: { status: fields.status, paidAmount: fields.amount, paymentMethod: fields.method || undefined, paidAt: fields.paidAt || undefined, paymentReference: fields.reference || undefined },
  });
  return { id: invoice.bookingId, invoiceId: invoice.id };
}

// Mirrors DataContext.convertBookingToEvent (the page's own conversion), done server-side.
export async function convertBookingToEventAction(accountId, fields, db = prisma) {
  // The same row lock the other conversion paths take, so two of them cannot both create an event.
  if (db.$queryRaw) await db.$queryRaw`SELECT id FROM "Booking" WHERE id = ${fields.bookingId} FOR UPDATE`;
  const booking = await db.booking.findFirst({ where: { id: fields.bookingId, accountId, deletedAt: null } });
  if (!booking) throw new AssistantDocumentError('Booking not found.');
  if (booking.convertedEventId) throw new AssistantDocumentError('That booking has already been converted to an event.');
  if (fields.expectedUpdatedAt && booking.updatedAt.toISOString() !== fields.expectedUpdatedAt) throw new AssistantDocumentError('This booking changed after the Assistant prepared the conversion. Ask me to prepare it again.');
  const client = booking.clientId ? await db.client.findFirst({ where: { id: booking.clientId, accountId }, select: { firstName: true, lastName: true } }) : null;
  const name = booking.eventName || [client ? `${client.firstName} ${client.lastName}` : '', booking.eventType].filter(Boolean).join(' ') || 'New Event';
  const event = await createWithPreservedId(db.event, {
    id: randomUUID(), accountId, groupId: booking.groupId || null, name, eventType: booking.eventType || '', eventDate: booking.eventDate || '',
    clientId: booking.clientId || null, brideName: booking.brideName || '', groomName: booking.groomName || '', guestCount: booking.guestCount ?? '',
    venue: { name: '', address1: '', address2: '', city: '', state: '', zip: '', locationNote: '', loadInInfo: '', contactName: '', contactEmail: '', ...(booking.venue || {}) },
    schedule: booking.schedule || [], contractorBookings: [], categoryTabs: [], prepGroups: [], requests: [], shotList: [], secondShooters: [], otherExpenses: [], setLists: [],
    history: [{ id: randomUUID(), at: new Date().toISOString(), type: 'created', note: 'Converted from a booking via GigWorks Assistant' }],
  }, accountId);
  await db.booking.update({ where: { id: booking.id }, data: { convertedEventId: event.id } });
  return event;
}
