// Takes an undone ledger entry off the record it paid, inside the same database transaction.
import { dollarsToCents } from './financialLedger.js';
import { invoiceTotal } from '../routes/invoices.js';

export class UndoPaymentError extends Error {
  constructor(message) { super(message); this.status = 409; }
}

const ALREADY_REMOVED = 'This payment was already taken off the record by a later correction, so there is nothing left to undo.';
const CHANGED = 'This record changed while you were undoing the payment. Try again.';

export async function undoInvoicePayment(db, original) {
  const invoice = await db.invoice.findFirst({ where: { id: original.invoiceId, accountId: original.accountId } });
  if (!invoice || invoice.status === 'void') return;
  const paidCents = dollarsToCents(invoice.paidAmount);
  const totalCents = dollarsToCents(invoiceTotal(invoice));
  if (original.amountCents > paidCents) throw new UndoPaymentError(ALREADY_REMOVED);
  const nextCents = Math.min(totalCents, paidCents - original.amountCents);
  const status = nextCents <= 0 ? 'sent' : nextCents >= totalCents ? 'paid' : 'partial';
  const data = { status, paidAmount: nextCents <= 0 ? null : nextCents / 100 };
  if (status !== 'paid') data.paidAt = null;
  if (status === 'sent') Object.assign(data, { paymentMethod: null, paymentReference: null, paymentMemo: null });
  const { count } = await db.invoice.updateMany({ where: { id: invoice.id, paidAmount: invoice.paidAmount }, data });
  if (!count) throw new UndoPaymentError(CHANGED);
}

export async function undoContractorPayment(db, original) {
  const event = await db.event.findFirst({ where: { id: original.eventId, accountId: original.accountId } });
  if (!event) return;
  const assignments = [...(event.contractorBookings || [])];
  const key = original.metadata?.contractorBookingId;
  const index = assignments.findIndex((item) => (item.id || item.contractorId) === key || item.contractorId === original.contractorId);
  if (index < 0) return;
  const assignment = assignments[index];
  const paidCents = assignment.paymentStatus === 'paid' ? dollarsToCents(assignment.paidAmount) : 0;
  // Money out is stored as a negative amount.
  if (-original.amountCents > paidCents) throw new UndoPaymentError(ALREADY_REMOVED);
  const nextCents = paidCents + original.amountCents;
  assignments[index] = nextCents > 0
    ? { ...assignment, paidAmount: nextCents / 100 }
    : { ...assignment, paymentStatus: 'unpaid', paidAmount: null, paidAt: null, paymentMethod: null, paymentReference: null, paymentMemo: null };
  const { count } = await db.event.updateMany({ where: { id: event.id, updatedAt: event.updatedAt }, data: { contractorBookings: assignments } });
  if (!count) throw new UndoPaymentError(CHANGED);
  if (nextCents <= 0) {
    await db.contractorPaymentRequest.updateMany({ where: { accountId: original.accountId, eventId: event.id, contractorId: assignment.contractorId, status: 'paid' }, data: { status: 'submitted', paidAt: null, reviewedAt: null } });
  }
}
