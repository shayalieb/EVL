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
  const owner = await identity({ email: 'owner@settle.test' });
  const accountId = owner.account.id;
  const contractor = await prisma.contractor.create({ data: { id: `${accountId}-ann`, accountId, firstName: 'Ann', lastName: 'Lee', pricingTiers: [{ id: 't1', name: 'Standard', price: 300 }] } });
  await prisma.accountData.create({ data: { accountId, data: { inquiryStatuses: [{ id: 'yes', label: 'Confirmed', bucket: 'confirmed' }] } } });
  const event = await prisma.event.create({ data: { id: `${accountId}-gala`, accountId, name: 'Gala', eventDate: '2026-12-01', contractorBookings: [{ contractorId: contractor.id, pricingTierId: 't1', inquiryStatusId: 'yes' }] } });
  return { owner, accountId, event, cookie: await login('owner@settle.test') };
}

test('security: settlements need the close out permission and stay inside the account', async () => {
  const { accountId, event } = await gig();
  await identity({ email: 'member@settle.test', role: 'member', permissions: { viewEvents: true, manageEvents: true }, accountId });
  await identity({ email: 'cpa@settle.test', role: 'member', permissions: { closeOutGigs: true }, accountId });
  await identity({ email: 'other@settle.test' });
  const member = await login('member@settle.test');
  assert.equal((await call('/api/settlements', { cookie: member })).status, 403);
  assert.equal((await call(`/api/settlements/${event.id}`, { cookie: member })).status, 403);
  assert.equal((await call(`/api/settlements/${event.id}/close`, { cookie: member, method: 'POST' })).status, 403);
  const other = await login('other@settle.test');
  assert.equal((await call(`/api/settlements/${event.id}`, { cookie: other })).status, 404);
  assert.equal((await call(`/api/settlements/${event.id}/close`, { cookie: other, method: 'POST' })).status, 404);
  assert.deepEqual((await (await call('/api/settlements', { cookie: other })).json()).events, []);
  const cpa = await login('cpa@settle.test');
  assert.equal((await call(`/api/settlements/${event.id}`, { cookie: cpa })).status, 200);
  const refused = await call(`/api/settlements/${event.id}`, { cookie: cpa, method: 'PUT', json: { commissionRate: 10, commissionBase: 'full', makeDefault: true } });
  assert.equal(refused.status, 403);
  const closed = await call(`/api/settlements/${event.id}/close`, { cookie: cpa, method: 'POST' });
  assert.equal(closed.status, 200);
  assert.equal((await closed.json()).settlement.closedByName, 'Test User');
});

test('a closed gig keeps its figures until it is reopened', async () => {
  const { event, cookie } = await gig();
  const path = `/api/settlements/${event.id}`;
  const read = async (response) => { assert.equal(response.status, 200); return (await response.json()).settlement; };
  const saved = await read(await call(path, { cookie, method: 'PUT', json: { commissionRate: 10, commissionBase: 'full', bandFee: 2000, note: 'x', makeDefault: true } }));
  assert.equal(saved.figures.net, 1500);
  assert.equal((await read(await call(`${path}/close`, { cookie, method: 'POST' }))).status, 'closed');
  await prisma.event.update({ where: { id: event.id }, data: { otherExpenses: [{ description: 'Van', amount: 100 }] } });
  const later = await read(await call(path, { cookie }));
  assert.equal(later.figures.net, 1500);
  assert.equal(later.changedSinceClose, true);
  assert.equal((await call(path, { cookie, method: 'PUT', json: { commissionRate: 0 } })).status, 409);
  const reopened = await read(await call(`${path}/reopen`, { cookie, method: 'POST' }));
  assert.equal(reopened.figures.net, 1400);
  assert.deepEqual(reopened.history.map((entry) => entry.action), ['closed', 'reopened']);
});
