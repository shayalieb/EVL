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

test('the review sends the list and answers, and drops a question that was already answered', async () => {
  let sent;
  const result = await reviewProductionList({ channels, backlineItems: [{ item: '8pc drum kit', quantity: 1 }], elements: ['Drum Kit'], answers: [{ question: 'Wedges or in-ears?', answer: 'Wedges' }] }, async (request) => {
    sent = request;
    return { summary: 'Drums need mics.', suggestions: [{ action: 'add', source: 'Overhead L', inputType: 'mic', phantomPower: 'yes', reason: 'kit' }], questions: [{ question: 'Wedges or in-ears?', why: '', options: ['Wedges'] }, { question: 'Amp mic or DI for the bass?', why: 'Changes the bass row', options: ['Amp mic', 'DI', 'Both'] }] };
  });
  assert.match(sent.data, /8pc drum kit/);
  assert.match(sent.data, /Wedges/);
  assert.equal(result.suggestions[0].phantomPower, true);
  assert.equal(result.questions.length, 1);
  assert.match(result.questions[0].question, /bass/);
  assert.ok(reviewData({ channels }).includes('Kick In'));
});
