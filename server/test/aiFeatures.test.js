import test from 'node:test';
import assert from 'node:assert/strict';
import { askJson } from '../src/lib/ai.js';
import { readInquiry, buildSetLists } from '../src/lib/aiFeatures.js';
import { suggestStaff } from '../src/lib/staffing.js';
import { readClientReply } from '../src/lib/replyReading.js';

test('a refusal or a cut-off answer becomes a clear error, not half a result', async () => {
  for (const stop_reason of ['refusal', 'max_tokens']) {
    const client = { beta: { messages: { create: async () => ({ stop_reason, content: [] }) } } };
    await assert.rejects(askJson({ task: 't', system: 's', data: 'd', schema: {} }, client), { name: 'AiError', status: 422 });
  }
});

test('an inquiry keeps only a real date and a known event type', async () => {
  const fields = await readInquiry({ text: 'x', eventTypes: ['Wedding'], today: '2027-01-01' }, async () => ({ eventDate: 'next June', eventType: 'Rave', clientFirstName: ' Ann ' }));
  assert.equal(fields.eventDate, '');
  assert.equal(fields.eventType, '');
  assert.equal(fields.clientFirstName, 'Ann');
});

test('a set list uses only library songs, each once', async () => {
  const songs = [{ songTitle: 'A' }, { songTitle: 'B' }];
  const result = await buildSetLists({ songs, sets: 2, minutes: 45 }, async () => ({ sets: [{ name: 'One', songNumbers: [2, 2, 9] }, { name: 'Two', songNumbers: [2, 1] }], note: '' }));
  assert.deepEqual(result.sets.map((set) => set.songs.map((song) => song.songTitle)), [['B'], ['A']]);
});

test('someone booked elsewhere the same day is reported', () => {
  const statuses = [{ id: 'yes', label: 'Confirmed' }];
  const event = { id: 'e1', eventDate: '2027-05-01', contractorBookings: [{ contractorId: 'c1', inquiryStatusId: 'yes' }] };
  const other = { id: 'e2', name: 'Other gig', eventDate: '2027-05-01', contractorBookings: [{ contractorId: 'c1', inquiryStatusId: 'yes' }] };
  const result = suggestStaff({ event, events: [event, other], contractors: [{ id: 'c1', firstName: 'Sam', lastName: 'Lee' }], statuses });
  assert.equal(result.doubleBooked[0].alsoOn[0].name, 'Other gig');
});

test('only an unread client email on a client conversation is sent to be read', async (t) => {
  const before = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test';
  t.after(() => { if (before === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before; });
  const run = async (message, readToday = 0) => {
    const saved = [];
    const db = { inboxMessage: { findUnique: async () => message, count: async () => readToday, update: async (args) => saved.push(args.data) } };
    await readClientReply('m1', { db, classify: async () => ({ intent: 'question', summary: 'Asks.' }) });
    return saved.length;
  };
  const base = { id: 'm1', direction: 'inbound', subject: 'Hi', body: '<p>When?</p>', thread: { accountId: 'a', clientId: 'c' } };
  assert.equal(await run(base), 1);
  assert.equal(await run({ ...base, direction: 'outbound' }), 0);
  assert.equal(await run({ ...base, thread: { accountId: 'a', contractorId: 'x' } }), 0);
  assert.equal(await run({ ...base, thread: { accountId: 'a' } }), 0);
  assert.equal(await run(base, 100), 0);
});
