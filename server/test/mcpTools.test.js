import test from 'node:test';
import assert from 'node:assert/strict';
import { assistantMcpTools } from '../src/lib/gigworksAssistant.js';
import { isAllowedRedirectUri } from '../src/mcp/oauthProvider.js';

const everything = Object.fromEntries(['manageBookings', 'manageEvents', 'manageClients', 'manageContractors', 'manageVenues', 'manageOfferings', 'viewFinancials', 'recordFinancialTransactions', 'manageSettings', 'closeOutGigs', 'sendEmail', 'manageEmail'].map((key) => [key, true]));

test('outside AI apps never get tools that save on their own, browse the web, or draft email directly', () => {
  const { read, propose } = assistantMcpTools(everything);
  const all = [...read, ...propose].map((tool) => tool.name);
  for (const banned of ['add_venues', 'create_set_list', 'create_run_of_show_template', 'navigate_to', 'web_search']) assert.equal(all.includes(banned), false, banned);
  // Reads and proposals are kept apart: a read tool is never a proposal and vice versa.
  const readNames = new Set(read.map((tool) => tool.name));
  for (const tool of propose) assert.equal(readNames.has(tool.name), false);
  assert.ok(read.some((tool) => tool.name === 'get_upcoming_schedule'));
  assert.ok(propose.some((tool) => tool.name === 'propose_add_client'));
  assert.ok(propose.some((tool) => tool.name === 'send_contract' || tool.name === 'propose_send_contract'));
  for (const tool of read) assert.ok(!/^(propose_|send_|void_|record_)/.test(tool.name), `${tool.name} looks like a change but is offered as a lookup`);
});

test('the tool list follows the person\'s permissions', () => {
  const none = assistantMcpTools({});
  // Reminders and help need no module permission (confirming a reminder still requires contribute rights).
  assert.deepEqual(none.propose.map((tool) => tool.name), ['propose_create_reminder']);
  assert.deepEqual(none.read.map((tool) => tool.name).sort(), ['find_help_article', 'get_due_reminders']);
  const clientsOnly = assistantMcpTools({ manageClients: true });
  assert.ok(clientsOnly.propose.some((tool) => tool.name === 'propose_add_client'));
  assert.equal(clientsOnly.propose.some((tool) => tool.name === 'propose_create_booking'), false);
});

test('only https (or local http) redirect addresses are accepted for connecting apps', () => {
  assert.equal(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback'), true);
  assert.equal(isAllowedRedirectUri('http://127.0.0.1:8080/cb'), true);
  assert.equal(isAllowedRedirectUri('http://localhost/cb'), true);
  assert.equal(isAllowedRedirectUri('http://evil.example/cb'), false);
  assert.equal(isAllowedRedirectUri('javascript:alert(1)'), false);
  assert.equal(isAllowedRedirectUri('https://user:pw@evil.example/cb'), false);
  assert.equal(isAllowedRedirectUri('https://x.example/cb#frag'), false);
  assert.equal(isAllowedRedirectUri('not a url'), false);
});
