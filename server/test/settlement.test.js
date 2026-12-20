import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSettlement, normalizeCommission } from '../src/lib/settlement.js';

const statuses = [{ id: 'yes', label: 'Confirmed', bucket: 'confirmed' }, { id: 'maybe', label: 'Tentative' }, { id: 'no', label: 'Not Avail' }];
const contractors = [{ id: 'c1', firstName: 'Ann', lastName: 'Lee', pricingTiers: [{ id: 't1', name: 'Standard', price: 300 }] }];
const assignment = (extra = {}) => ({ contractorId: 'c1', pricingTierId: 't1', inquiryStatusId: 'yes', ...extra });
const contract = { snapshot: { lineItems: [{ amount: 5000 }] } };
const run = (extra = {}) => buildSettlement({ event: { name: 'Gala', contractorBookings: [assignment()], otherExpenses: [{ description: 'Van', amount: 200, paid: true }] }, booking: { depositAmount: 1000, depositPaid: true }, contract, contractors, statuses, commission: { rate: 10, base: 'full' }, ...extra });

test('net is the total due less commission, expenses and musicians', () => {
  const figures = run();
  assert.equal(figures.totalDue, 5000);
  assert.equal(figures.received, 1000);
  assert.equal(figures.balanceDue, 4000);
  assert.equal(figures.musicianPay, 300);
  assert.equal(figures.commission.amount, 500);
  assert.equal(figures.net, 4000);
});

test('commission can be taken on the band fee or on the musicians pay', () => {
  const invoices = [{ status: 'sent', paidAmount: 0, snapshot: { lineItems: [{ amount: 5000 }, { amount: 400 }] } }];
  assert.equal(run({ invoices }).extras, 400);
  assert.equal(run({ invoices, commission: { rate: 10, base: 'full' } }).commission.amount, 540);
  assert.equal(run({ invoices, commission: { rate: 10, base: 'band_fee' } }).commission.amount, 500);
  assert.equal(run({ commission: { rate: 10, base: 'musician_pay' } }).commission.amount, 30);
});

test('a deposit that is also on an invoice is counted once', () => {
  const invoices = [{ status: 'partially_paid', paidAmount: 1000, snapshot: { lineItems: [{ amount: 5000 }] } }];
  assert.equal(run({ invoices }).received, 1000);
});

test('unconfirmed musicians and missing tiers block closing; unavailable ones are left out', () => {
  const event = { contractorBookings: [assignment({ inquiryStatusId: 'maybe' }), assignment({ inquiryStatusId: 'no' }), assignment({ contractorId: 'gone' })] };
  const figures = run({ event });
  assert.equal(figures.musicians.length, 0);
  assert.equal(figures.blockers.length, 2);
});

test('commission input is clamped and unknown bases fall back to the full total', () => {
  assert.deepEqual(normalizeCommission({ commissionRate: 250, commissionBase: 'nope' }), { rate: 100, base: 'full' });
  assert.deepEqual(normalizeCommission(null, { rate: 15, base: 'band_fee' }), { rate: 15, base: 'band_fee' });
});
