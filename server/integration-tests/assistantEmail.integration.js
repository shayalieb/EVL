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

const [{ app }, { prisma }, { buildAssistantEmailDraft }] = await Promise.all([
  import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/assistantEmail.js'),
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
async function proposalFor(tenant, type, input) {
  const draft = await buildAssistantEmailDraft(tenant.account.id, type, input);
  return rawPrisma.assistantProposal.create({
    data: {
      accountId: tenant.account.id, userId: tenant.user.id, type, description: draft.description,
      fields: { input, draft }, expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
}

test('assistant email: claim before send, stale draft, permission and per-recipient accounting', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a, b, c, d] = await Promise.all(['A', 'B', 'C', 'D'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));

  // The seed data includes saved proposals; these scenarios address the client's own email.
  await rawPrisma.proposalResponse.deleteMany({});

  // --- pricing: double submit sends exactly once ---
  await rawPrisma.client.update({ where: { id: a.ids.get('Client') }, data: { email: 'client-a@example.test' } });
  await rawPrisma.booking.update({ where: { id: a.ids.get('Booking') }, data: { clientId: a.ids.get('Client') } });
  const cookieA = await login(a);
  const priceInput = { bookingId: a.ids.get('Booking'), revisedTotal: 4500 };
  const first = await proposalFor(a, 'pricing_email', priceInput);
  sentMail.length = 0;
  const [r1, r2] = await Promise.all([
    send('POST', '/api/assistant/send-email', { cookie: cookieA, body: { proposalId: first.id } }),
    send('POST', '/api/assistant/send-email', { cookie: cookieA, body: { proposalId: first.id } }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409], 'exactly one concurrent submit wins');
  assert.equal(sentMail.length, 1, 'the draft was emailed once');
  assert.equal(r1.status === 200 ? r1.json.result.sent : r2.json.result.sent, 1);

  // --- stale draft: recipient changed after review => nothing is sent ---
  const stale = await proposalFor(a, 'pricing_email', priceInput);
  await rawPrisma.client.update({ where: { id: a.ids.get('Client') }, data: { email: 'changed@example.test' } });
  sentMail.length = 0;
  const staleResult = await send('POST', '/api/assistant/send-email', { cookie: cookieA, body: { proposalId: stale.id } });
  assert.equal(staleResult.status, 409);
  assert.equal(sentMail.length, 0);
  assert.equal((await rawPrisma.assistantProposal.findUnique({ where: { id: stale.id } })).usedAt, null, 'a stale draft is not consumed');

  // --- another user's / another tenant's proposal cannot be sent ---
  const cookieB = await login(b);
  const foreign = await proposalFor(a, 'pricing_email', priceInput);
  const foreignResult = await send('POST', '/api/assistant/send-email', { cookie: cookieB, body: { proposalId: foreign.id } });
  assert.equal(foreignResult.status, 409);
  assert.equal(sentMail.length, 0);

  // --- permission re-check at send time ---
  const member = await rawPrisma.membership.findFirst({ where: { accountId: c.account.id, userId: c.user.id } });
  await rawPrisma.client.update({ where: { id: c.ids.get('Client') }, data: { email: 'client-c@example.test' } });
  await rawPrisma.booking.update({ where: { id: c.ids.get('Booking') }, data: { clientId: c.ids.get('Client') } });
  const cookieC = await login(c);
  const permitted = await proposalFor(c, 'pricing_email', { bookingId: c.ids.get('Booking'), revisedTotal: 100 });
  await rawPrisma.membership.update({ where: { id: member.id }, data: { role: 'member', permissions: { manageBookings: false, viewClients: false } } });
  const denied = await send('POST', '/api/assistant/send-email', { cookie: cookieC, body: { proposalId: permitted.id } });
  assert.equal(denied.status, 403);
  assert.equal(sentMail.length, 0);

  // --- partial failure: one recipient rejected, one delivered ---
  await rawPrisma.contractor.update({ where: { id: d.ids.get('Contractor') }, data: { email: 'ok@example.test', firstName: 'Ok' } });
  const second = await rawPrisma.contractor.create({ data: { accountId: d.account.id, id: `second-${d.account.id}`, firstName: 'No', lastName: 'Way', email: 'rejected@example.test', contractorType1: 'Guitar' } });
  const staffInput = { eventId: d.ids.get('Event'), followUp: false, contractorIds: [d.ids.get('Contractor'), second.id], subject: 'Availability', body: 'Are you free?' };
  const cookieD = await login(d);
  rejectRecipients = new Set(['rejected@example.test']);
  sentMail.length = 0;
  const partial = await proposalFor(d, 'staffing_email', staffInput);
  const partialResult = await send('POST', '/api/assistant/send-email', { cookie: cookieD, body: { proposalId: partial.id } });
  assert.equal(partialResult.status, 200);
  assert.equal(partialResult.json.result.sent, 1);
  assert.deepEqual(partialResult.json.result.failed.map((item) => item.to), ['rejected@example.test']);
  assert.deepEqual(partialResult.json.result.uncertain, [], 'a provider rejection is a definite failure, not uncertain');
  assert.equal(partialResult.json.result.retryable, false);
  assert.notEqual((await rawPrisma.assistantProposal.findUnique({ where: { id: partial.id } })).usedAt, null, 'a partly-sent draft stays consumed');

  // --- nothing sent and nothing uncertain => the draft is released for a retry ---
  const allBad = await proposalFor(d, 'staffing_email', { ...staffInput, contractorIds: [second.id] });
  const allBadResult = await send('POST', '/api/assistant/send-email', { cookie: cookieD, body: { proposalId: allBad.id } });
  assert.equal(allBadResult.status, 200);
  assert.equal(allBadResult.json.result.sent, 0);
  assert.equal(allBadResult.json.result.retryable, true);
  assert.equal((await rawPrisma.assistantProposal.findUnique({ where: { id: allBad.id } })).usedAt, null);
  rejectRecipients = new Set();
});
