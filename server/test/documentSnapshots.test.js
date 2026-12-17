import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContractSnapshot as pageContract, buildProposalSnapshot as pageProposal } from '../../src/lib/documentSnapshots.js';
import { contractSnapshot, proposalSnapshot, withDefaultEsignSection } from '../src/lib/documentSnapshots.js';

// The booking page and the assistant must send the same frozen documents.

const businessInfo = { name: 'Biz', accentColor: '#112233', documentLayout: 'classic', documentTextScale: 1 };
const client = { firstName: 'Wendy', lastName: 'Workflow', email: 'w@example.test', phone: '555', extra: 'ignored' };
const booking = {
  eventName: 'Gala', eventType: 'Wedding', eventDate: '2027-06-12', guestCount: '120', brideName: 'A', groomName: 'B',
  venue: { name: 'Hall', city: 'Albany' }, depositAmount: 500, depositDueDate: '2027-02-01', depositPaid: false, notes: 'private',
  proposal: {
    hours: '4', lineItems: [{ id: 'l1', name: 'Fee', amount: 100 }],
    offerings: [{ id: 'o1', name: 'Band', type: 'general', amount: 900 }],
    sections: [{ id: 's1', title: 'Custom', text: 'Terms' }],
  },
};

test('the assistant builds the same proposal snapshot as the booking page', () => {
  assert.deepEqual(proposalSnapshot({ businessInfo, client, booking }), pageProposal({ businessInfo, client, patch: booking }));
  assert.equal(JSON.stringify(proposalSnapshot({ businessInfo, client, booking })).includes('private'), false, 'internal notes never reach the client');
});

test('the assistant builds the same contract snapshot as the booking page, with or without an accepted proposal', () => {
  const sections = withDefaultEsignSection(booking.proposal.sections);
  const ids = (snapshot) => ({ ...snapshot, sections: snapshot.sections.map((section) => ({ ...section, id: undefined })) });
  const page = (acceptedSnapshot) => pageContract({
    businessInfo, client, form: booking, acceptedSnapshot, hours: (acceptedSnapshot?.proposal || booking.proposal).hours,
    lineItems: (acceptedSnapshot?.proposal || booking.proposal).lineItems, offerings: (acceptedSnapshot?.proposal || booking.proposal).offerings,
    title: 'Event Contract', sections,
  });
  assert.deepEqual(ids(contractSnapshot({ businessInfo, client, booking, accepted: null, contractTemplate: null })), ids(page(null)));

  const accepted = proposalSnapshot({ businessInfo, client, booking: { ...booking, proposal: { ...booking.proposal, offerings: [...booking.proposal.offerings, { id: 'o2', name: 'Extra', type: 'general', amount: 50 }] } } });
  assert.deepEqual(ids(contractSnapshot({ businessInfo, client, booking, accepted, contractTemplate: null })), ids(page(accepted)));
  assert.equal(contractSnapshot({ businessInfo, client, booking, accepted, contractTemplate: null }).offerings.length, 2, 'the accepted proposal, not the draft, feeds the contract');
});

test('a contract without proposal sections falls back to the account template, always with the e-signature section', () => {
  const bare = { ...booking, proposal: { lineItems: [{ id: 'l', name: 'x', amount: 1 }], offerings: [] } };
  const snapshot = contractSnapshot({ businessInfo, client, booking: bare, accepted: null, contractTemplate: { title: 'Custom Title', sections: [{ id: 't', title: 'Template clause', text: 'x' }] } });
  assert.equal(snapshot.title, 'Custom Title');
  assert.deepEqual(snapshot.sections.map((section) => section.title), ['Template clause', 'Electronic Signature Consent']);
});
