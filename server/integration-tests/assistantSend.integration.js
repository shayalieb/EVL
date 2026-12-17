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

const [{ app }, { prisma }, { buildAssistantSendDraft }] = await Promise.all([
  import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/assistantSend.js'),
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
  const draft = await buildAssistantSendDraft(tenant.account.id, tool, input);
  return rawPrisma.assistantProposal.create({
    data: { accountId: tenant.account.id, userId: tenant.user.id, type: draft.type, description: draft.description, fields: draft.fields, expiresAt: new Date(Date.now() + 3_600_000) },
  });
}
const confirm = (cookie, proposal, acknowledged = false) => send('POST', '/api/assistant/confirm-action', { cookie, body: { proposalId: proposal.id, acknowledged } });

test('assistant send: proposal then contract carry the booking details, and failures leave nothing behind', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a] = await Promise.all(['A'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));
  await rawPrisma.proposalResponse.deleteMany({});
  await rawPrisma.contract.deleteMany({});
  const cookie = await login(a);
  const bookingId = a.ids.get('Booking');
  const clientId = a.ids.get('Client');
  await rawPrisma.client.update({ where: { id: clientId }, data: { email: 'wendy@example.test', firstName: 'Wendy', lastName: 'Workflow' } });
  const setBooking = (data) => rawPrisma.booking.update({ where: { id: bookingId }, data: { clientId, convertedEventId: null, ...data } });

  // --- guards: nothing to send yet ---
  await setBooking({ eventName: 'Grand Gala', eventDate: '2027-06-12', eventType: 'Wedding', guestCount: '120', venue: { name: 'Hall', city: 'Albany' }, proposal: null });
  await assert.rejects(proposalFor(a, 'propose_send_proposal', { bookingId }), /no proposal yet/);
  await setBooking({ proposal: { lineItems: [], offerings: [], sections: [] } });
  await assert.rejects(proposalFor(a, 'propose_send_proposal', { bookingId }), /no pricing/);
  await assert.rejects(proposalFor(a, 'propose_send_contract', { bookingId }), /nothing priced/);

  // --- send the proposal ---
  await setBooking({ proposal: { hours: '4', lineItems: [{ id: 'l1', name: 'Travel', amount: 100 }], offerings: [{ id: 'o1', name: 'Custom lighting', type: 'general', amount: 900 }], sections: [{ id: 's1', title: 'Custom terms', text: 'Refunds up to 30 days' }] } });
  sentMail.length = 0;
  const sentProposal = await confirm(cookie, await proposalFor(a, 'propose_send_proposal', { bookingId }));
  assert.equal(sentProposal.status, 201, JSON.stringify(sentProposal.json));
  assert.equal(sentProposal.json.result.emailError, undefined);
  assert.equal(sentMail.length, 1);
  assert.match(sentMail[0].html, /\/proposal\//);
  const proposal = await rawPrisma.proposalResponse.findFirst({ where: { bookingId } });
  assert.equal(proposal.status, 'sent');
  assert.equal(proposal.snapshot.booking.eventName, 'Grand Gala');
  assert.equal(proposal.snapshot.booking.guestCount, '120');
  assert.equal(proposal.snapshot.booking.venue.name, 'Hall');
  assert.deepEqual(proposal.snapshot.proposal.offerings.map((o) => o.name), ['Custom lighting']);
  assert.equal(proposal.snapshot.proposal.sections[0].title, 'Custom terms');
  assert.equal((await rawPrisma.booking.findUnique({ where: { id: bookingId } })).proposal.sentTo, 'wendy@example.test');

  // --- a failed email withdraws the proposal and restores the booking ---
  rejectRecipients = new Set(['wendy@example.test']);
  const failed = await confirm(cookie, await proposalFor(a, 'propose_send_proposal', { bookingId }));
  assert.equal(failed.status, 201);
  assert.match(failed.json.result.emailError, /not sent/);
  assert.equal(await rawPrisma.proposalResponse.count({ where: { bookingId } }), 1, 'the failed one was withdrawn');
  assert.equal((await rawPrisma.proposalResponse.findUnique({ where: { id: proposal.id } })).status, 'sent', 'the earlier proposal is live again');
  rejectRecipients = new Set();

  // --- the client accepts, then the contract is built from that accepted proposal ---
  const tokenHash = (await import('../src/lib/resetToken.js')).hashToken;
  const publicToken = 'assistant-send-test-token';
  await rawPrisma.proposalResponse.update({ where: { id: proposal.id }, data: { tokenHash: tokenHash(publicToken) } });
  assert.equal((await send('POST', `/api/proposal-respond/${publicToken}/respond`, { body: { action: 'accept' } })).status, 200);
  await assert.rejects(proposalFor(a, 'propose_send_proposal', { bookingId }), /already accepted/);
  // A later edit to the draft must not leak into the contract: it follows the accepted proposal.
  await setBooking({ proposal: { lineItems: [], offerings: [{ id: 'o9', name: 'Unaccepted add-on', type: 'general', amount: 5 }], sections: [{ id: 's1', title: 'Custom terms', text: 'Refunds up to 30 days' }] } });
  sentMail.length = 0;
  const contractProposal = await proposalFor(a, 'propose_send_contract', { bookingId });
  const unacknowledged = await confirm(cookie, contractProposal);
  assert.equal(unacknowledged.status, 400);
  assert.match(unacknowledged.json.error, /reviewed this legal document/);
  assert.equal(sentMail.length, 0, 'nothing is emailed without the acknowledgement');
  assert.equal((await rawPrisma.assistantProposal.findUnique({ where: { id: contractProposal.id } })).usedAt, null, 'the card stays usable');
  const sentContract = await confirm(cookie, contractProposal, true);
  assert.equal(sentContract.status, 201, JSON.stringify(sentContract.json));
  assert.equal(sentMail.length, 1);
  assert.match(sentMail[0].html, /\/sign\//);
  const contract = await rawPrisma.contract.findFirst({ where: { bookingId } });
  assert.equal(contract.status, 'sent');
  assert.equal(contract.recipientEmail, 'wendy@example.test');
  assert.equal(contract.snapshot.booking.eventName, 'Grand Gala');
  assert.deepEqual(contract.snapshot.offerings.map((o) => o.name), ['Custom lighting']);
  assert.deepEqual(contract.snapshot.lineItems.map((i) => i.name), ['Travel']);
  assert.ok(contract.snapshot.sections.some((s) => s.title === 'Custom terms'));
  assert.ok(contract.snapshot.sections.some((s) => s.title === 'Electronic Signature Consent'));
  assert.match((await rawPrisma.assistantAction.findFirst({ where: { type: 'send_contract' } })).description, /legal review acknowledged/);
  await assert.rejects(proposalFor(a, 'propose_send_contract', { bookingId }), /already has a contract/);
});
