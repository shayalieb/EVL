import test from 'node:test';
import assert from 'node:assert/strict';
import { changedFields, mergeEventForm } from '../../src/lib/eventMerge.js';

const base = { guestCount: '10', schedule: [], contractorBookings: [{ contractorId: 'a' }, { contractorId: 'b' }], venue: { name: 'Hall', city: '' } };

test('only edited fields are sent, whatever order the stored keys come back in', () => {
  assert.deepEqual(changedFields(base, { ...base, guestCount: '20', venue: { city: '', name: 'Hall' } }), { guestCount: '20' });
});

test('a payment and a run of show saved elsewhere survive an edit made here', () => {
  const local = { ...base, guestCount: '20', contractorBookings: [{ contractorId: 'a', startTime: '18:00' }, { contractorId: 'b' }] };
  const remote = { ...base, schedule: [{ id: 's1', name: 'First dance' }], contractorBookings: [{ contractorId: 'a', paymentStatus: 'paid', paidAmount: 400 }, { contractorId: 'b' }] };
  const { merged, conflicts } = mergeEventForm(base, local, remote);
  assert.equal(merged.guestCount, '20');
  assert.equal(merged.schedule.length, 1);
  assert.deepEqual(merged.contractorBookings[0], { contractorId: 'a', startTime: '18:00', paymentStatus: 'paid', paidAmount: 400 });
  assert.deepEqual(conflicts, []);
});

test('a removed row stays removed unless someone else changed it', () => {
  const local = { ...base, contractorBookings: [{ contractorId: 'b' }] };
  assert.equal(mergeEventForm(base, local, base).merged.contractorBookings.length, 1);
  const paid = { ...base, contractorBookings: [{ contractorId: 'a', paymentStatus: 'paid' }, { contractorId: 'b' }] };
  const { merged, conflicts } = mergeEventForm(base, local, paid);
  assert.equal(merged.contractorBookings.length, 2);
  assert.deepEqual(conflicts, ['contractorBookings']);
});

test('the same field edited on both sides keeps the edit on screen and says so', () => {
  const { merged, conflicts } = mergeEventForm(base, { ...base, guestCount: '20' }, { ...base, guestCount: '30' });
  assert.equal(merged.guestCount, '20');
  assert.deepEqual(conflicts, ['guestCount']);
});
