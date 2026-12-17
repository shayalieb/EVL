import test from 'node:test';
import assert from 'node:assert/strict';
import { assistantEmailBodyHtml, buildAssistantEmailDraft } from '../src/lib/assistantEmail.js';

test('staffing follow-ups exclude contractors whose latest message is a reply', async () => {
  const contractor = { id: 'waiting', firstName: 'Ari', email: 'ari@example.com' };
  const db = {
    event: { findFirst: async ({ where }) => {
      assert.equal(where.accountId, 'team');
      return { id: 'gig', name: 'Wedding', contractorBookings: [{ contractorId: 'waiting' }, { contractorId: 'replied' }] };
    } },
    accountData: { findUnique: async () => null },
    emailThread: { findMany: async () => [
      { contractorId: 'waiting', contractorEmail: 'ari@example.com', messages: [{ direction: 'outbound', deliveryStatus: 'sent' }] },
      { contractorId: 'replied', messages: [{ direction: 'inbound' }] },
    ] },
    contractor: { findMany: async ({ where }) => {
      assert.deepEqual(where, { accountId: 'team', id: { in: ['waiting'] } });
      return [contractor];
    } },
  };
  const draft = await buildAssistantEmailDraft('team', 'staffing_email', {
    eventId: 'gig', followUp: true, subject: 'Checking in', body: 'Can you play?',
  }, db);
  assert.deepEqual(draft.messages, [{
    contractorId: 'waiting', to: contractor.email, subject: 'Checking in', body: 'Hi Ari,\n\nCan you play?',
  }]);
  contractor.email = 'new@example.com';
  await assert.rejects(buildAssistantEmailDraft('team', 'staffing_email', {
    eventId: 'gig', followUp: true, subject: 'Checking in', body: 'Can you play?',
  }, db), /address changed/);
});

test('pricing draft uses the proposal recipient and presents the approved dollar amount', async () => {
  const db = {
    booking: { findFirst: async () => ({ eventName: 'Wedding', clientId: 'client' }) },
    proposalResponse: { findFirst: async ({ where }) => {
      assert.equal(where.accountId, 'team');
      assert.equal(where.bookingId, 'booking');
      return {
        id: 'proposal', recipientEmail: 'client@example.com',
        snapshot: { proposal: { lineItems: [{ amount: 500 }], offerings: [{ type: 'perUnit', unitCount: 3, ratePerUnit: 1000 }] } },
      };
    } },
  };
  const draft = await buildAssistantEmailDraft('team', 'pricing_email', { bookingId: 'booking', revisedTotal: 4500 }, db);
  assert.equal(draft.proposalId, 'proposal');
  assert.equal(draft.messages[0].to, 'client@example.com');
  assert.match(draft.description, /\$3,500\.00/);
  assert.match(draft.messages[0].body, /\$4,500\.00/);
  assert.equal(assistantEmailBodyHtml('<b>Hi</b>\nthere'), '&lt;b&gt;Hi&lt;/b&gt;<br>there');
});

test('pricing draft omits the previous total when the snapshot carries other price adjustments', async () => {
  const db = (pricing) => ({
    booking: { findFirst: async () => ({ eventName: 'Wedding', clientId: 'client' }) },
    proposalResponse: { findFirst: async () => ({ id: 'proposal', recipientEmail: 'client@example.com', snapshot: { proposal: pricing } }) },
  });
  const plain = await buildAssistantEmailDraft('team', 'pricing_email', { bookingId: 'booking', revisedTotal: 100 }, db({ lineItems: [{ amount: 50 }] }));
  assert.match(plain.description, /Previously quoted total \$50\.00/);
  const adjusted = await buildAssistantEmailDraft('team', 'pricing_email', { bookingId: 'booking', revisedTotal: 100 }, db({ lineItems: [{ amount: 50 }], discount: 10 }));
  assert.doesNotMatch(adjusted.description, /Previously quoted/);
});
