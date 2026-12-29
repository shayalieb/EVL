import test from 'node:test';
import assert from 'node:assert/strict';
import { addUsage, buildSources, emptyUsage, estimateCostUsd, followUpSuggestions, recordSourcesFromResult, statusForTool } from '../src/lib/assistantInsights.js';
import { answerAssistantQuestion } from '../src/lib/gigworksAssistant.js';

test('record sources link only the shapes the tools really return, capped and de-duplicated', () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({ id: `b${i}`, eventName: `Event ${i}` }));
  const sources = recordSourcesFromResult('get_upcoming_schedule', rows);
  assert.equal(sources.length, 6);
  assert.deepEqual(sources[0], { type: 'booking', id: 'b0', label: 'Event 0' });
  assert.deepEqual(recordSourcesFromResult('get_overdue_invoices', [{ invoiceId: 'i1', bookingId: 'b1', recipient: 'Rivera' }]), [{ type: 'booking', id: 'b1', label: 'Invoice for Rivera' }]);
  assert.deepEqual(recordSourcesFromResult('get_financial_snapshot', { total: 5 }), []);
  assert.deepEqual(recordSourcesFromResult('find_client', [{ id: 7, name: 'No string id' }]), []);
  const merged = buildSources(['find_client', 'find_client', 'find_venue'], [{ type: 'client', id: 'c1', label: 'A' }, { type: 'client', id: 'c1', label: 'A' }]);
  assert.deepEqual(merged.checked, ['clients', 'venues']);
  assert.equal(merged.records.length, 1);
});

test('follow-ups come from what was checked, newest first, without repeating the question', () => {
  const out = followUpSuggestions(['get_upcoming_schedule', 'get_overdue_invoices']);
  assert.equal(out[0], 'Draft a reminder email for the overdue invoices');
  assert.equal(out.length, 3);
  assert.deepEqual(followUpSuggestions(['get_due_reminders'], { askedQuestion: 'what needs my attention this week?' }), []);
  assert.deepEqual(followUpSuggestions([]), []);
});

test('status text names the data being checked', () => {
  assert.equal(statusForTool('get_overdue_invoices'), 'Checking overdue invoices…');
  assert.equal(statusForTool('propose_create_booking'), 'Preparing that for you…');
});

test('cost estimate prices each token kind and cache reads cost far less than fresh input', () => {
  const usage = addUsage(addUsage(emptyUsage(), { input_tokens: 1000, output_tokens: 500 }), { input_tokens: 0, cache_read_input_tokens: 4000, cache_creation_input_tokens: 0, output_tokens: 100 });
  assert.equal(usage.requests, 2);
  assert.equal(usage.cacheReadTokens, 4000);
  const cost = estimateCostUsd(usage);
  assert.ok(cost > 0.006 && cost < 0.009, `cost was ${cost}`);
  assert.ok(estimateCostUsd({ ...emptyUsage(), cacheReadTokens: 10000 }) < estimateCostUsd({ ...emptyUsage(), inputTokens: 10000 }) / 5);
});

function fakeClient(responses) {
  const calls = [];
  const next = () => { const response = responses.shift(); if (!response) throw new Error('no more fake responses'); return response; };
  return {
    calls,
    messages: {
      create: async (params) => { calls.push(params); return next(); },
      stream: (params) => {
        calls.push(params);
        const handlers = {};
        return {
          on: (name, cb) => { handlers[name] = cb; },
          finalMessage: async () => {
            const response = next();
            for (const block of response.content) if (block.type === 'text') for (const word of block.text.split(/(?<= )/)) handlers.text?.(word);
            return response;
          },
        };
      },
    },
  };
}

test('streaming: text arrives as it is written, tools reset and report status, meta carries usage and suggestions', async () => {
  const client = fakeClient([
    { stop_reason: 'tool_use', usage: { input_tokens: 800, output_tokens: 40, cache_creation_input_tokens: 3000 }, content: [{ type: 'text', text: 'Let me look. ' }, { type: 'tool_use', id: 't1', name: 'find_help_article', input: { query: 'invoice' } }] },
    { stop_reason: 'end_turn', usage: { input_tokens: 200, output_tokens: 60, cache_read_input_tokens: 3000 }, content: [{ type: 'text', text: 'Open Money, then Invoices.' }] },
  ]);
  const events = [];
  const result = await answerAssistantQuestion('acct', 'How do I send an invoice?', [], {}, { userId: 'u', verticals: [], anthropic: client, onEvent: (e) => events.push(e) });
  assert.equal(result.answer, 'Open Money, then Invoices.');
  const order = events.map((e) => e.type).join(',').replace(/(delta,)+/g, 'delta,');
  assert.equal(order, 'delta,reset,status,delta,delta');
  assert.equal(events.filter((e) => e.type === 'delta').map((e) => e.text).join(''), 'Let me look. Open Money, then Invoices.');
  assert.equal(events.find((e) => e.type === 'status').text, 'Checking the Help Center…');
  assert.equal(result.meta.usage.requests, 2);
  assert.equal(result.meta.usage.cacheReadTokens, 3000);
  assert.equal(result.meta.usage.cacheWriteTokens, 3000);
  assert.deepEqual(result.meta.sources.checked, ['the Help Center']);
  assert.ok(result.meta.suggestions.length > 0);
  // The stable prompt is marked cacheable.
  assert.equal(client.calls[0].system[0].cache_control.type, 'ephemeral');
});

test('without onEvent the plain request path is used and still reports usage', async () => {
  const client = fakeClient([{ stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: 'Hi.' }] }]);
  const result = await answerAssistantQuestion('acct', 'Hello', [], {}, { userId: 'u', verticals: [], anthropic: client });
  assert.equal(result.answer, 'Hi.');
  assert.equal(result.meta.usage.inputTokens, 10);
  assert.equal(result.meta.sources, null);
  assert.deepEqual(result.meta.suggestions, []);
});
