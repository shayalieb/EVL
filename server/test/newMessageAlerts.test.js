import test from 'node:test';
import assert from 'node:assert/strict';
import { freshMessages, alertTitle, pageTitleWithCount } from '../../src/lib/newMessageAlerts.js';

test('the first check learns what is waiting without alerting', () => {
  const seen = new Set();
  assert.deepEqual(freshMessages([{ messageId: 'a' }, { messageId: 'b' }], seen, { first: true }), []);
  assert.equal(seen.size, 2);
});

test('later checks alert only for messages not seen before', () => {
  const seen = new Set(['a']);
  const fresh = freshMessages([{ messageId: 'a' }, { messageId: 'c' }], seen, { first: false });
  assert.deepEqual(fresh.map((m) => m.messageId), ['c']);
  assert.deepEqual(freshMessages([{ messageId: 'c' }], seen, { first: false }), []);
});

test('titles', () => {
  assert.equal(alertTitle({ channel: 'whatsapp', from: '+1555' }), 'New WhatsApp message from +1555');
  assert.equal(pageTitleWithCount('GigWorks', 3), '(3) GigWorks');
  assert.equal(pageTitleWithCount('(3) GigWorks', 0), 'GigWorks');
  assert.equal(pageTitleWithCount('(3) GigWorks', 5), '(5) GigWorks');
});
