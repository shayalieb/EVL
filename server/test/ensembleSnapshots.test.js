import test from 'node:test';
import assert from 'node:assert/strict';
import { clientOfferings, contractSnapshot } from '../src/lib/documentSnapshots.js';

const ensemble = { id: 'o1', type: 'ensemble', name: 'Quartet', amount: '1200', instruments: ['Violin'], groupId: 'g1', packagePrice: '1000', members: [{ contractorId: 'c1', instrument: 'Violin', tierId: 't2' }] };

test('what a client is sent never carries an ensemble\'s members, rate tiers or package price', () => {
  const [safe] = clientOfferings([ensemble, null]);
  assert.deepEqual(Object.keys(safe).sort(), ['amount', 'id', 'instruments', 'name', 'type']);
  assert.equal(ensemble.members.length, 1); // the stored booking is left alone
  const snapshot = contractSnapshot({ businessInfo: {}, client: {}, booking: { proposal: { offerings: [ensemble] } }, accepted: null, contractTemplate: null });
  assert.ok(!JSON.stringify(snapshot.offerings).includes('c1'));
  assert.equal(snapshot.offerings[0].amount, '1200');
});
