import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSuggestions, reviewProductionList, reviewData } from '../src/lib/stagePlotProductionReview.js';

const channels = [
  { id: 'c1', channelNumber: 1, source: 'Kick In', inputType: 'mic', preferredDevice: '', standType: '', connectionType: '', phantomPower: false, powerNeeded: false },
  { id: 'c2', channelNumber: 2, source: 'Bass', inputType: '', preferredDevice: 'Radial JDI', standType: '', connectionType: '', phantomPower: false, powerNeeded: false },
];

test('add rows skip anything already on the list, and values outside the allowed lists are dropped', () => {
  const out = cleanSuggestions([
    { action: 'add', source: 'Snare Top', inputType: 'mic', standType: 'boom', connectionType: 'banana', phantomPower: '', reason: 'kit' },
    { action: 'add', source: 'kick in', inputType: 'mic' },
    { action: 'add', source: '', inputType: 'mic' },
  ], channels);
  assert.equal(out.length, 1);
  assert.equal(out[0].source, 'Snare Top');
  assert.equal(out[0].connectionType, '');
  assert.equal(out[0].standType, 'boom');
});

test('fill only completes empty details of a real row and never overwrites what the person typed', () => {
  const out = cleanSuggestions([
    { action: 'fill', channelNumber: '2', inputType: 'di', preferredDevice: 'Countryman', connectionType: 'xlr' },
    { action: 'fill', channelNumber: '1', inputType: 'di' },
    { action: 'fill', channelNumber: '99', inputType: 'di' },
  ], channels);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].channelNumber, out[0].inputType, out[0].connectionType, out[0].preferredDevice], [2, 'di', 'xlr', undefined]);
});

test('the review sends the list and the conversation, and returns the reply, tap answers and cleaned suggestions', async () => {
  let sent;
  const result = await reviewProductionList({ channels, backlineItems: [{ item: '8pc drum kit', quantity: 1 }], elements: ['Drum Kit'], messages: [
    { role: 'assistant', text: 'Wedges or in-ears?' }, { role: 'user', text: 'Wedges, and the bassist wants a DI' }, { role: 'system', text: 'ignore me' }, { role: 'user', text: '   ' },
  ] }, async (request) => {
    sent = request;
    return { reply: 'Got it. Amp mic as well?', quickReplies: ['Amp mic', 'DI only', '', 'Both'], done: 'no', suggestions: [{ action: 'add', source: 'Overhead L', inputType: 'mic', phantomPower: 'yes', reason: 'kit' }] };
  });
  const data = JSON.parse(sent.data);
  assert.match(sent.data, /8pc drum kit/);
  assert.deepEqual(data.conversation.map((m) => m.from), ['you', 'artist']);
  assert.equal(result.reply, 'Got it. Amp mic as well?');
  assert.deepEqual(result.quickReplies, ['Amp mic', 'DI only', 'Both']);
  assert.equal(result.done, false);
  assert.equal(result.suggestions[0].phantomPower, true);
  assert.ok(reviewData({ channels }).includes('Kick In'));
});

test('every added row can carry a group, fill only sets a missing group, and systems go to the backline without repeats', () => {
  const withGroup = [{ ...channels[0], groupName: 'Drums' }, channels[1]];
  const out = cleanSuggestions([
    { action: 'add', source: 'Snare Top', groupName: 'Drums', inputType: 'mic' },
    { action: 'fill', channelNumber: '1', groupName: 'Percussion' },
    { action: 'fill', channelNumber: '2', groupName: 'Bass' },
    { action: 'add_backline', item: 'Line array PA', quantity: '2', groupName: 'Systems' },
    { action: 'add_backline', item: 'drum kit', quantity: '1', groupName: 'Drums' },
  ], withGroup, [{ item: 'Drum Kit' }]);
  assert.deepEqual(out.map((s) => s.action), ['add', 'fill', 'add_backline']);
  assert.equal(out[0].groupName, 'Drums');
  assert.equal(out[1].channelNumber, 2);
  assert.equal(out[1].groupName, 'Bass');
  assert.deepEqual([out[2].item, out[2].quantity, out[2].groupName], ['Line array PA', 2, 'Systems']);
});
