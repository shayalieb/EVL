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
  const headers = { 'x-forwarded-for': `10.7.0.${counter}`, 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await response.json().catch(() => null);
  return { status: response.status, json, cookies: response.headers.getSetCookie?.() || [] };
}

test('financials: undo reaches the invoice and the contractor, and the totals agree', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a] = await Promise.all(['A'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));
  const accountId = a.account.id;
  await rawPrisma.invoice.deleteMany({});
  await rawPrisma.financialTransaction.deleteMany({});
  await rawPrisma.event.deleteMany({});
  await rawPrisma.booking.deleteMany({});
  const signIn = await send('POST', '/auth/login', { body: { email: a.user.email, password: a.password } });
  const cookie = signIn.cookies.map((v) => v.split(';', 1)[0]).join('; ');
  const ok = async (method, path, body) => {
    const response = await send(method, path, { cookie, body });
    assert.ok(response.status < 300, `${method} ${path} ${response.status} ${JSON.stringify(response.json)}`);
    return response.json;
  };

  await rawPrisma.contractor.create({ data: { id: 'fin-c', accountId, firstName: 'Dana', lastName: 'Drums', pricingTiers: [{ id: 't', name: 'Gig', price: 400 }] } });
  await rawPrisma.event.create({ data: { id: 'fin-e', accountId, name: 'Gala', eventDate: '2035-01-09', contractorBookings: [{ id: 'as-1', contractorId: 'fin-c', pricingTierId: 't' }] } });
  await rawPrisma.booking.create({ data: { id: 'fin-b', accountId, eventName: 'Gala', convertedEventId: 'fin-e' } });
  const invoice = await rawPrisma.invoice.create({ data: {
    accountId, bookingId: 'fin-b', status: 'sent', acceptPayment: false, recipientEmail: 'p@example.test', ownerEmail: a.user.email,
    snapshot: { lineItems: [{ id: 'l', name: 'Band', type: 'general', amount: 3000 }] },
  } });
  const summary = async () => (await ok('GET', '/financials/summary')).summary;
  const ledger = async () => (await ok('GET', '/financials?pageSize=50')).transactions;
  const undo = (tx) => send('POST', `/financials/${tx.id}/reverse`, { cookie, body: { reason: 'test' } });

  // Undoing a client payment takes it off money received and off the invoice.
  await ok('POST', `/invoices/${invoice.id}/mark-payment`, { status: 'paid', paidAmount: 3000, paymentMethod: 'check', paidAt: '2030-03-01' });
  assert.equal((await undo((await ledger()).find((tx) => tx.amount === 3000))).status, 201);
  let totals = await summary();
  assert.deepEqual([totals.inflow, totals.outflow, totals.accountsReceivable], [0, 0, 3000]);
  assert.equal((await rawPrisma.invoice.findUnique({ where: { id: invoice.id } })).status, 'sent');

  // Undoing a contractor payment puts them back on the list to pay.
  const paid = await ok('PATCH', '/financials/contractor-payments/fin-e/as-1', { markPaid: true, amount: 400, paymentDate: '2030-03-02', paymentMethod: 'zelle' });
  assert.ok(paid.payment.transactionId);
  assert.equal((await summary()).accountsPayable, 0);
  assert.equal((await undo((await ledger()).find((tx) => tx.id === paid.payment.transactionId))).status, 201);
  totals = await summary();
  assert.deepEqual([totals.inflow, totals.outflow, totals.accountsPayable], [0, 0, 400]);
  assert.equal((await rawPrisma.event.findUnique({ where: { id: 'fin-e' } })).contractorBookings[0].paymentStatus, 'unpaid');

  // A payment already taken off by a correction cannot be taken off twice.
  await ok('POST', `/invoices/${invoice.id}/mark-payment`, { status: 'partial', paidAmount: 500, paymentMethod: 'cash' });
  const part = (await ledger()).find((tx) => tx.amount === 500);
  await ok('POST', `/invoices/${invoice.id}/mark-payment`, { status: 'sent' });
  assert.equal((await undo(part)).status, 409);
  assert.equal((await summary()).inflow, 0);

  // Reports and Overview agree on an upcoming gig, whatever dates are sent.
  const reports = (await ok('GET', '/financials/reports?from=2000-01-01&to=2000-12-31')).reports;
  assert.equal(reports.payables.total, 400);

  // A cost entered on the booking lowers its profit.
  const before = (await summary()).profitability[0].estimatedProfit;
  await ok('POST', '/financials/expenses', { amount: 900, category: 'production', description: 'Sound', bookingId: 'fin-b' });
  assert.equal((await summary()).profitability[0].estimatedProfit, before - 900);

  // Nothing is owed on a deleted booking.
  await rawPrisma.booking.update({ where: { id: 'fin-b' }, data: { deletedAt: new Date() } });
  assert.equal((await summary()).accountsReceivable, 0);
  assert.equal((await ok('GET', '/financials/reports')).reports.receivables.total, 0);
});
