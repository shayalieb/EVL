import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();

// A local stand-in for the mail provider: records what it receives and can
// be told to reject specific recipients, so nothing real is ever sent.
const sentMail = [];
let providerIds = 0;
let rejectRecipients = new Set();
const mailCapture = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    let payload = null;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
    const to = [payload?.to].flat().filter(Boolean);
    if (to.some((address) => rejectRecipients.has(address))) {
      res.statusCode = 422;
      return res.end(JSON.stringify({ name: 'validation_error', message: 'The recipient was rejected.', statusCode: 422 }));
    }
    sentMail.push(payload);
    providerIds += 1;
    res.end(JSON.stringify({ id: `captured_${providerIds}` }));
  });
});
await new Promise((resolve) => mailCapture.listen(0, '127.0.0.1', resolve));
process.env.RESEND_BASE_URL = `http://127.0.0.1:${mailCapture.address().port}`;
process.env.RESEND_API_KEY = 're_capture_only';
process.env.RESEND_FROM_EMAIL = 'GigWorks <noreply@gigworks.test>';

const [{ app }, { prisma }, { buildAssistantDocumentDraft }] = await Promise.all([
  import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/assistantDocuments.js'),
]);
const rawPrisma = new PrismaClient();

let server;
let baseUrl;
let counter = 0;
before(async () => {
  server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => mailCapture.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

const ip = () => { counter += 1; return `10.8.${(counter >> 8) & 255}.${counter & 255}`; };
async function send(method, path, { cookie, body } = {}) {
  const headers = { 'x-forwarded-for': ip(), 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: response.status, json, cookies: response.headers.getSetCookie?.() || [] };
}
async function login(tenant) {
  const r = await send('POST', '/api/auth/login', { body: { email: tenant.user.email, password: tenant.password } });
  assert.equal(r.status, 200);
  return r.cookies.map((v) => v.split(';', 1)[0]).join('; ');
}
async function proposalFor(tenant, tool, input) {
  const draft = await buildAssistantDocumentDraft(tenant.account.id, tool, input);
  return rawPrisma.assistantProposal.create({
    data: { accountId: tenant.account.id, userId: tenant.user.id, type: draft.type, description: draft.description, fields: draft.fields, expiresAt: new Date(Date.now() + 3_600_000) },
  });
}
const confirm = (cookie, proposal) => send('POST', '/api/assistant/confirm-action', { cookie, body: { proposalId: proposal.id } });

async function makeInvoice(tenant, overrides = {}) {
  return rawPrisma.invoice.create({ data: {
    accountId: tenant.account.id, bookingId: tenant.ids.get('Booking'), status: 'draft', acceptPayment: false,
    recipientEmail: 'payer@example.test', recipientName: 'Pat Payer', ownerEmail: tenant.user.email,
    snapshot: { businessInfo: { name: 'Biz' }, client: { firstName: 'Pat' }, event: { name: 'Gala' }, lineItems: [{ id: 'l1', name: 'Band', type: 'general', amount: 1000 }] },
    ...overrides,
  } });
}

test('assistant documents: send, record payment, void and convert go through the same rules as the pages', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a, b] = await Promise.all(['A', 'B'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));
  await rawPrisma.invoice.deleteMany({});
  const cookie = await login(a);

  // --- send a draft: marked sent, emailed once, cannot be confirmed twice ---
  const draft = await makeInvoice(a);
  const sendProposal = await proposalFor(a, 'propose_send_invoice', { invoiceId: draft.id });
  sentMail.length = 0;
  const sent = await confirm(cookie, sendProposal);
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  assert.equal((await rawPrisma.invoice.findUnique({ where: { id: draft.id } })).status, 'sent');
  assert.equal(sentMail.length, 1);
  assert.match(sentMail[0].html, /\/invoice\//);
  assert.equal((await confirm(cookie, sendProposal)).status, 400);
  assert.equal(sentMail.length, 1, 'a replay never emails again');
  await assert.rejects(proposalFor(a, 'propose_send_invoice', { invoiceId: draft.id }), /already sent/);

  // --- a changed invoice invalidates the prepared action, and the proposal is not burned ---
  const second = await makeInvoice(a);
  const stale = await proposalFor(a, 'propose_send_invoice', { invoiceId: second.id });
  await rawPrisma.invoice.update({ where: { id: second.id }, data: { status: 'void' } });
  const staleResult = await confirm(cookie, stale);
  assert.equal(staleResult.status, 400);
  assert.match(staleResult.json.error, /changed/);
  assert.equal((await rawPrisma.assistantProposal.findUnique({ where: { id: stale.id } })).usedAt, null);

  // --- payments: partial, then the rest ---
  const sentInvoice = await rawPrisma.invoice.findUnique({ where: { id: draft.id } });
  await assert.rejects(proposalFor(a, 'propose_record_invoice_payment', { invoiceId: sentInvoice.id, status: 'partial', amount: 1000 }), /less than the invoice total/);
  const partial = await confirm(cookie, await proposalFor(a, 'propose_record_invoice_payment', { invoiceId: sentInvoice.id, status: 'partial', amount: 400, method: 'check', reference: '1042' }));
  assert.equal(partial.status, 201, JSON.stringify(partial.json));
  let invoice = await rawPrisma.invoice.findUnique({ where: { id: sentInvoice.id } });
  assert.equal(invoice.status, 'partial');
  assert.equal(invoice.paidAmount, 400);
  const paid = await confirm(cookie, await proposalFor(a, 'propose_record_invoice_payment', { invoiceId: sentInvoice.id, status: 'paid', method: 'ach', paidAt: '2027-01-15' }));
  assert.equal(paid.status, 201, JSON.stringify(paid.json));
  invoice = await rawPrisma.invoice.findUnique({ where: { id: sentInvoice.id } });
  assert.equal(invoice.status, 'paid');
  assert.equal(invoice.paidAmount, 1000);
  assert.equal(invoice.paymentMethod, 'ach');
  await assert.rejects(proposalFor(a, 'propose_void_invoice', { invoiceId: sentInvoice.id }), /paid invoice cannot be voided/);

  // --- void an unpaid one ---
  const toVoid = await makeInvoice(a);
  const voided = await confirm(cookie, await proposalFor(a, 'propose_void_invoice', { invoiceId: toVoid.id }));
  assert.equal(voided.status, 201);
  assert.equal((await rawPrisma.invoice.findUnique({ where: { id: toVoid.id } })).status, 'void');

  // --- another account's invoice is never reachable ---
  const foreign = await makeInvoice(b);
  await assert.rejects(proposalFor(a, 'propose_send_invoice', { invoiceId: foreign.id }), /not found/i);

  // --- convert a booking to an event ---
  const bookingId = a.ids.get('Booking');
  await rawPrisma.booking.update({ where: { id: bookingId }, data: { eventName: 'Convert Me', eventDate: '2027-09-09', eventType: 'Wedding', guestCount: '80', convertedEventId: null, venue: { name: 'Hall', city: 'Albany' } } });
  const convertProposal = await proposalFor(a, 'propose_convert_booking_to_event', { bookingId });
  const converted = await confirm(cookie, convertProposal);
  assert.equal(converted.status, 201, JSON.stringify(converted.json));
  const event = await rawPrisma.event.findUnique({ where: { id: converted.json.result.id } });
  assert.deepEqual([event.name, event.eventDate, event.eventType, event.guestCount, event.accountId], ['Convert Me', '2027-09-09', 'Wedding', '80', a.account.id]);
  assert.equal(event.venue.name, 'Hall');
  assert.equal((await rawPrisma.booking.findUnique({ where: { id: bookingId } })).convertedEventId, event.id);
  await assert.rejects(proposalFor(a, 'propose_convert_booking_to_event', { bookingId }), /already been converted/);
});
