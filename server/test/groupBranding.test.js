import test from 'node:test';
import assert from 'node:assert/strict';
import { brandingForGroupId, groupIdForRecord } from '../src/lib/groupBranding.js';
import { brandingFromGroups } from '../../src/lib/agencyBranding.js';

const account = { name: 'Agency Co', logo: 'data:agency', email: 'office@agency.test', accentColor: '#111111' };
const group = { id: 'g1', name: 'The Band', logo: 'data:band', stationery: { businessName: 'The Band LLC', email: 'band@band.test' } };

test('a group record gets the group stationery and logo; no group keeps the account letterhead', async () => {
  const db = { agencyGroup: { findFirst: async ({ where }) => (where.id === 'g1' && where.accountId === 'a1' ? group : null) } };
  const branded = await brandingForGroupId('a1', 'g1', account, db);
  assert.equal(branded.name, 'The Band LLC');
  assert.equal(branded.logo, 'data:band');
  assert.equal(branded.email, 'band@band.test');
  assert.equal(branded.accentColor, '#111111', 'account styling still applies');
  assert.deepEqual(await brandingForGroupId('a1', null, account, db), account);
  assert.deepEqual(await brandingForGroupId('a1', 'other', account, db), account, 'an unknown group falls back to the account');
  assert.deepEqual(await brandingForGroupId('a2', 'g1', account, db), account, 'a group of another account is never used');
});

test('a group with no logo of its own falls back to the account logo; the page and server agree', async () => {
  const noLogo = { ...group, logo: '' };
  assert.equal(brandingFromGroups([noLogo], 'g1', account).logo, 'data:agency');
  const db = { agencyGroup: { findFirst: async () => group } };
  const server = await brandingForGroupId('a1', 'g1', account, db);
  assert.deepEqual(brandingFromGroups([{ ...group }], 'g1', account), server);
});

test('the group for a record comes from the event first, then its booking', async () => {
  const db = {
    event: { findFirst: async ({ where }) => (where.id === 'e1' ? { groupId: 'g1' } : where.id === 'e2' ? { groupId: null } : null) },
    booking: { findFirst: async ({ where }) => (where.id === 'b1' ? { groupId: 'g2' } : null) },
  };
  assert.equal(await groupIdForRecord('a1', { eventId: 'e1', bookingId: 'b1' }, db), 'g1');
  assert.equal(await groupIdForRecord('a1', { eventId: 'e2', bookingId: 'b1' }, db), 'g2');
  assert.equal(await groupIdForRecord('a1', {}, db), null);
});
