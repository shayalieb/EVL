import { apiFetch } from '../context/AuthContext';

// bookingId omitted returns the account's full invoice list (see
// HomePage.jsx's Overdue Invoices panel).
export async function listInvoices(bookingId) {
  const query = bookingId ? `?bookingId=${encodeURIComponent(bookingId)}` : '';
  const data = await apiFetch(`/invoices${query}`);
  return data.invoices;
}

export async function createInvoice({ bookingId, recipientEmail, recipientName, snapshot, dueDate, memo, number, acceptPayment }) {
  const data = await apiFetch('/invoices', {
    method: 'POST',
    body: JSON.stringify({ bookingId, recipientEmail, recipientName, snapshot, dueDate, memo, number, acceptPayment }),
  });
  return data.invoice;
}

// The number/memo a new invoice's composer should start from — the
// account's running sequence and sticky footer memo, carried forward until
// edited (see POST / and PATCH /:id, which advance/update them).
export async function getNextInvoiceInfo() {
  return apiFetch('/invoices/next-number');
}

// Only works while the invoice is still a draft — locked once sent.
export async function updateInvoice(invoiceId, patch) {
  const data = await apiFetch(`/invoices/${invoiceId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.invoice;
}

export async function sendInvoice(invoiceId, { allowOverContract = false } = {}) {
  return apiFetch(`/invoices/${invoiceId}/send`, { method: 'POST', body: JSON.stringify({ allowOverContract }) });
}

// Manual payment-status override (open/partially paid/paid) for money
// collected outside Stripe — see server/src/routes/invoices.js's
// POST /:id/mark-payment for the source-status rules. The paidAt/method/
// reference/memo fields come from the Record Payment popover. paidAmount is
// the total received on the invoice so far.
export async function markInvoicePayment(invoiceId, { status, paidAmount, paidAt, paymentMethod, paymentReference, paymentMemo } = {}) {
  const data = await apiFetch(`/invoices/${invoiceId}/mark-payment`, {
    method: 'POST',
    body: JSON.stringify({ status, paidAmount, paidAt, paymentMethod, paymentReference, paymentMemo }),
  });
  return data.invoice;
}

// Only meaningful once status is 'paid' — see the server route for the gate.
export async function sendReceipt(invoiceId) {
  return apiFetch(`/invoices/${invoiceId}/send-receipt`, { method: 'POST' });
}

export async function voidInvoice(invoiceId) {
  const data = await apiFetch(`/invoices/${invoiceId}/void`, { method: 'POST' });
  return data.invoice;
}

// ---- Public (unauthenticated, token-based — used by InvoicePayPage) ----

export async function getInvoiceByToken(token, sessionId) {
  const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
  const data = await apiFetch(`/invoice-pay/${encodeURIComponent(token)}${query}`);
  return data.invoice;
}

export async function viewInvoiceByToken(token, email, sessionId) {
  const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
  const data = await apiFetch(`/invoice-pay/${encodeURIComponent(token)}/view${query}`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return data.invoice;
}

export async function startInvoiceCheckout(token, email) {
  const data = await apiFetch(`/invoice-pay/${encodeURIComponent(token)}/checkout`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return data.url;
}
