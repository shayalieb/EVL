import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContractorFeed, gigTimes } from '../src/lib/contractorCalendarFeed.js';

const gig = (extra = {}) => ({ id: 'e1', name: 'Smith, Wedding; Ball', eventDate: '2027-03-05', startTime: '18:00', endTime: '23:00', callTime: '17:00', bucket: 'confirmed', venue: { name: 'The Hall', address: '1 Main St', city: 'Austin', state: 'TX', zipCode: '78701', notes: '' }, ...extra });
const feed = (gigs) => buildContractorFeed({ gigs, businessName: 'Acme Music', token: 'abcdef1234567890abcdef', frontendUrl: 'https://app.example.com', now: new Date('2027-01-01T00:00:00Z') });

test('a gig becomes one event with a stable UID, escaped text and a link back to the gigs page', () => {
  const out = feed([gig()]);
  assert.match(out, /^BEGIN:VCALENDAR\r\n/);
  assert.match(out, /DTSTART:20270305T180000\r\n/);
  assert.match(out, /DTEND:20270305T230000\r\n/);
  assert.match(out, /SUMMARY:Smith\\, Wedding\\; Ball\r\n/);
  assert.match(out, /UID:gig-e1-abcdef123456@gigworks\r\n/);
  assert.match(out, /STATUS:CONFIRMED/);
  assert.ok(out.includes('https://app.example.com/gigs/abcdef1234567890abcdef'));
  assert.equal(feed([gig()]).replace(/DTSTAMP:\S+/g, ''), out.replace(/DTSTAMP:\S+/g, ''));
});

test('tentative gigs are marked, and money never appears', () => {
  const out = feed([gig({ bucket: 'tentative', amount: 900, paymentRequest: { amount: 500 } })]);
  assert.match(out, /SUMMARY:Tentative: /);
  assert.match(out, /STATUS:TENTATIVE/);
  assert.doesNotMatch(out, /900|500/);
});

test('times: no start is all-day, an early end runs past midnight, no end defaults to three hours, a bad date is skipped', () => {
  assert.deepEqual(gigTimes(gig({ startTime: '' })), { allDay: true, start: '20270305', end: '20270306' });
  assert.equal(gigTimes(gig({ startTime: '21:00', endTime: '01:00' })).end, '20270306T010000');
  assert.equal(gigTimes(gig({ endTime: '' })).end, '20270305T210000');
  assert.equal(gigTimes(gig({ eventDate: 'soon' })), null);
  assert.doesNotMatch(feed([gig({ eventDate: '' })]), /BEGIN:VEVENT/);
});

test('long lines are folded without splitting a character or injecting properties', () => {
  const out = feed([gig({ name: `Évènement ${'é'.repeat(80)}\r\nATTENDEE:mailto:x@y.z` })]);
  for (const line of out.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.doesNotMatch(out, /\r\nATTENDEE:/);
});
