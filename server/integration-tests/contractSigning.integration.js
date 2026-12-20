import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();
const [{ app }, { prisma }] = await Promise.all([import('../src/index.js'), import('../src/lib/prisma.js')]);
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
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

async function send(method, path, { cookie, body } = {}) {
  counter += 1;
  const headers = { 'x-forwarded-for': `10.9.0.${counter}`, 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json().catch(() => null), cookies: response.headers.getSetCookie?.() || [] };
}
const signature = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('contract signing: simultaneous signatures count once, and many clients signing at once all succeed', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a] = await Promise.all([seedTenant(rawPrisma, 'A', 'band_orchestra')]);
  const accountId = a.account.id;
  const signIn = await send('POST', '/auth/login', { body: { email: a.user.email, password: a.password } });
  const cookie = signIn.cookies.map((v) => v.split(';', 1)[0]).join('; ');
  const snapshot = { booking: { eventType: 'Wedding', eventDate: '2035-03-03' }, lineItems: [{ id: 'l', name: 'Band', type: 'general', amount: 900 }], offerings: [] };

  // Make contracts through the real route (manual, so no email is attempted) and keep each client's link.
  const made = [];
  for (let i = 0; i < 30; i += 1) {
    const id = `sign-b-${i}`;
    await rawPrisma.booking.create({ data: { id, accountId, eventName: `Gig ${i}`, eventDate: '2035-03-03', eventType: 'Wedding' } });
    const created = await send('POST', '/contracts', { cookie, body: { bookingId: id, recipientEmail: `client${i}@example.test`, recipientName: 'Client', snapshot, manual: true, reason: 'test' } });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    made.push({ bookingId: id, contractId: created.json.contract.id, token: created.json.signLink.split('/').pop(), email: `client${i}@example.test` });
  }

  // Thirty different clients sign in the same instant: none of them may be turned away with a server error.
  const clientSigns = await Promise.all(made.map((m) => send('POST', `/contract-sign/${m.token}/submit`, { body: { signatureName: 'Client', signatureImage: signature, consentAccepted: true, email: m.email } })));
  assert.deepEqual(clientSigns.map((r) => r.status).filter((status) => status !== 200), [], 'every client signature is accepted');

  const eventsBefore = await rawPrisma.event.count({ where: { accountId } });

  // The owner presses Sign five times at once on each of five contracts: one signature, one completion record, one event.
  for (const m of made.slice(0, 5)) {
    const attempts = await Promise.all(Array.from({ length: 5 }, () => send('POST', `/contracts/${m.contractId}/owner-sign`, { cookie, body: { signatureName: 'Owner', signatureImage: signature, consentAccepted: true } })));
    assert.equal(attempts.filter((r) => r.status === 200).length, 1, `statuses ${attempts.map((r) => r.status)}`);
    assert.deepEqual(attempts.filter((r) => r.status !== 200).map((r) => r.status), [400, 400, 400, 400]);
    const contract = await rawPrisma.contract.findUnique({ where: { id: m.contractId } });
    assert.equal(contract.status, 'fully_signed');
    assert.equal(contract.log.filter((entry) => entry.type === 'owner_signed').length, 1);
    const booking = await rawPrisma.booking.findUnique({ where: { id: m.bookingId } });
    assert.ok(booking.convertedEventId, 'a signed contract made an event');
  }
  assert.equal(await rawPrisma.event.count({ where: { accountId } }) - eventsBefore, 5, 'one event per signed booking, never two');
});
