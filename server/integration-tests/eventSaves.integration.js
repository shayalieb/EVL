import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import bcrypt from 'bcrypt';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET ||= 'integration-test-session-secret-32-chars';
process.env.STRIPE_SECRET_KEY ||= 'sk_test_integration';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_integration';

const [{ app }, { prisma }] = await Promise.all([
  import('../src/index.js'),
  import('../src/lib/prisma.js'),
]);

let server;
let baseUrl;
let ipCounter = 0;

const listen = () => new Promise((resolve, reject) => {
  const candidate = app.listen(0, '127.0.0.1', () => resolve(candidate));
  candidate.once('error', reject);
});
const close = (candidate) => new Promise((resolve, reject) => candidate.close((err) => (err ? reject(err) : resolve())));

async function identity({ email, role = 'owner', permissions = {}, accountId } = {}) {
  const account = accountId
    ? await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
    : await prisma.account.create({ data: { approvedAt: new Date() } });
  const user = await prisma.user.create({ data: { firstName: 'Test', lastName: 'User', email, passwordHash: await bcrypt.hash('password-123', 4) } });
  await prisma.membership.create({ data: { userId: user.id, accountId: account.id, role, permissions } });
  return { user, account };
}

const cookiesOf = (response) => (typeof response.headers.getSetCookie === 'function'
  ? response.headers.getSetCookie()
  : [response.headers.get('set-cookie')].filter(Boolean)).map((value) => value.split(';', 1)[0]).join('; ');

async function call(path, { cookie, json, method = 'GET' } = {}) {
  const headers = new Headers({ 'x-forwarded-for': `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}` });
  if (json !== undefined) headers.set('content-type', 'application/json');
  if (cookie) headers.set('cookie', cookie);
  return fetch(`${baseUrl}${path}`, { method, headers, body: json === undefined ? undefined : JSON.stringify(json), redirect: 'manual' });
}

async function login(email) {
  const response = await call('/api/auth/login', { method: 'POST', json: { email, password: 'password-123' } });
  assert.equal(response.status, 200);
  await response.arrayBuffer();
  return cookiesOf(response);
}

before(async () => {
  server = await listen();
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Account", "Session", "BackgroundJobLease", "WaitlistEntry" RESTART IDENTITY CASCADE'));
after(async () => {
  await close(server);
  await prisma.$disconnect();
});

async function gig() {
  const owner = await identity({ email: 'owner@saves.test' });
  const accountId = owner.account.id;
  for (const name of ['ann', 'ben']) await prisma.contractor.create({ data: { id: `${accountId}-${name}`, accountId, firstName: name, lastName: 'Lee', pricingTiers: [{ id: 't1', name: 'Standard', price: 400 }] } });
  const [ann, ben] = ['ann', 'ben'].map((name) => ({ contractorId: `${accountId}-${name}`, pricingTierId: 't1' }));
  const event = await prisma.event.create({ data: { id: `${accountId}-gala`, accountId, name: 'Gala', eventDate: '2026-12-01', contractorBookings: [ann, ben] } });
  return { accountId, event, ann, ben, cookie: await login('owner@saves.test') };
}

test('saving an event again does not post the same contractor payment twice', async () => {
  const { event, ann, ben, cookie } = await gig();
  const paid = { ...ann, paymentStatus: 'paid', paidAmount: 400, paidAt: '2026-12-02' };
  for (const list of [[paid, ben], [paid, ben], [ben, paid], [paid, ben]]) {
    assert.equal((await call(`/api/events/${event.id}`, { cookie, method: 'PATCH', json: { contractorBookings: list } })).status, 200);
  }
  const entries = await prisma.financialTransaction.findMany({ where: { eventId: event.id } });
  assert.deepEqual(entries.map((entry) => entry.amountCents), [-40000]);
});

test('a save built on an old copy of the event is refused', async () => {
  const { event, cookie } = await gig();
  const path = `/api/events/${event.id}`;
  const first = await call(path, { cookie, method: 'PATCH', json: { guestCount: '10', expectedUpdatedAt: event.updatedAt.toISOString() } });
  assert.equal(first.status, 200);
  const stale = await call(path, { cookie, method: 'PATCH', json: { guestCount: '20', expectedUpdatedAt: event.updatedAt.toISOString() } });
  assert.equal(stale.status, 409);
});

test('security: only someone who can manage events can list deleted ones', async () => {
  const { accountId, event, cookie } = await gig();
  await prisma.event.update({ where: { id: event.id }, data: { deletedAt: new Date() } });
  await identity({ email: 'viewer@saves.test', role: 'member', permissions: { viewEvents: true }, accountId });
  const path = '/api/events?page=1&pageSize=25&view=deleted';
  assert.equal((await call(path, { cookie: await login('viewer@saves.test') })).status, 403);
  const listed = await (await call(path, { cookie })).json();
  assert.equal(JSON.stringify(listed).includes(event.id), true);
});
