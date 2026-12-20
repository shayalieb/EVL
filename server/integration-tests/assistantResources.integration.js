import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();

const [{ app }, { prisma }, { answerAssistantQuestion, assistantToolNamesForPermissions }] = await Promise.all([
  import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/gigworksAssistant.js'),
]);
const rawPrisma = new PrismaClient();

let server;
let baseUrl;
let counter = 0;
before(async () => {
  server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

const ip = () => { counter += 1; return `10.9.${(counter >> 8) & 255}.${counter & 255}`; };
async function send(method, path, { cookie, body } = {}) {
  const headers = { 'x-forwarded-for': ip(), 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: response.status, json, cookies: response.headers.getSetCookie?.() || [] };
}
async function login(tenant) {
  const r = await send('POST', '/api/auth/login', { body: { email: tenant.user.email, password: tenant.password } });
  assert.equal(r.status, 200);
  return r.cookies.map((v) => v.split(';', 1)[0]).join('; ');
}
// Stands in for the model: replies with each scripted response in turn and keeps what it was sent.
function scripted(...replies) {
  const requests = [];
  return { requests, messages: { create: async (request) => {
    requests.push(structuredClone(request));
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  } } };
}
const use = (name, input, id = name) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });
const say = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
const all = { viewVenues: true, manageVenues: true, viewEvents: true, manageEvents: true, viewOfferings: true, manageOfferings: true, manageEmailTemplates: true };
const toolResult = (model, request) => JSON.parse(model.requests[request].messages.at(-1).content[0].content);

test('assistant resources: new records save at once; changes and deletions wait for confirmation', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  const [a, b] = await Promise.all(['A', 'B'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));
  const cookie = await login(a);
  const accountId = a.account.id;
  const ask = (anthropic, permissions = all) => answerAssistantQuestion(accountId, 'go', [], permissions, { userId: a.user.id, verticals: ['band_orchestra'], anthropic });
  const confirm = async (result, asCookie = cookie) => {
    const { type, description, fields } = result.pendingAction;
    const proposal = await rawPrisma.assistantProposal.create({ data: { accountId, userId: a.user.id, type, description, fields, expiresAt: new Date(Date.now() + 3_600_000) } });
    return send('POST', '/api/assistant/confirm-action', { cookie: asCookie, body: { proposalId: proposal.id } });
  };

  // --- a venue is saved straight away, once, and what was saved is reported ---
  const venue = { name: 'The Grand Hall', city: 'Lakewood', contactPhone: '732-555-0100', contactEmail: 'not-an-email', sourceUrl: 'https://grand.example/contact' };
  let model = scripted(use('add_venues', { venues: [venue] }), use('add_venues', { venues: [venue] }), say('Added it.'));
  const added = await ask(model);
  assert.match(added.answer, /Saved: The Grand Hall\./);
  assert.equal(added.pendingAction, null);
  const saved = await rawPrisma.venue.findMany({ where: { accountId, name: 'The Grand Hall' } });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].contactEmail, null);
  assert.match(saved[0].locationNote, /Source: https:\/\/grand\.example\/contact/);
  assert.deepEqual(toolResult(model, 2).skipped, ['The Grand Hall (already saved)']);
  assert.ok(model.requests[0].tools.some((tool) => tool.name === 'web_search'));

  // --- set list: songs keep their order and artist ---
  model = scripted(use('create_set_list', { name: 'Jewish wedding', songs: [{ title: 'Od Yishama', artist: 'Traditional', note: 'chuppah' }, { title: 'Siman Tov' }] }), say('Done.'));
  await ask(model);
  const setList = await rawPrisma.setListLibraryItem.findFirst({ where: { accountId, name: 'Jewish wedding' } });
  assert.deepEqual(setList.items.map((item) => [item.songTitle, item.description]), [['Od Yishama', 'Traditional · chuppah'], ['Siman Tov', '']]);

  // --- links are asked about, only real search results count, and nothing already there is replaced ---
  const found = { type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url: 'https://youtube.example/od', title: 'Od Yishama' }] };
  const asking = scripted({ stop_reason: 'tool_use', content: [{ type: 'server_tool_use', id: 's', name: 'web_search', input: {} }, found, { type: 'tool_use', id: 'l', name: 'propose_add_song_links', input: { id: setList.id, links: [{ title: 'od yishama', videoUrl: 'https://youtube.example/od', sheetUrl: 'https://made-up.example/od' }] } }] });
  const links = await ask(asking);
  assert.equal(links.pendingAction.type, 'resource_add_song_links');
  const [first, second] = links.pendingAction.fields.songs;
  assert.deepEqual([first.videoUrl, first.videoFound, first.sheetFound], ['https://youtube.example/od', true, false]);
  assert.match(first.sheetUrl, /google\.com\/search\?q=Od%20Yishama%20Traditional.*sheet%20music/);
  assert.match(second.videoUrl, /youtube\.com\/results\?search_query=Siman%20Tov/);
  assert.equal((await rawPrisma.setListLibraryItem.findUnique({ where: { id: setList.id } })).items[0].link, '');
  await rawPrisma.setListLibraryItem.update({ where: { id: setList.id }, data: { items: setList.items.map((item, i) => (i === 1 ? { ...item, link: 'https://mine.example/siman' } : item)) } });
  assert.equal((await confirm(links)).status, 201);
  const linked = (await rawPrisma.setListLibraryItem.findUnique({ where: { id: setList.id } })).items;
  assert.equal(linked[0].link, 'https://youtube.example/od');
  assert.equal(linked[1].link, 'https://mine.example/siman');
  assert.ok(linked[1].sheetLink);

  // --- a save and a question in one reply: the save still happens ---
  model = scripted({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'c', name: 'create_set_list', input: { name: 'Both at once', songs: [{ title: 'One' }] } }, { type: 'tool_use', id: 'd', name: 'propose_delete_resource', input: { kind: 'set_list', id: setList.id } }] }, say('Saved it.'));
  await ask(model);
  assert.ok(await rawPrisma.setListLibraryItem.findFirst({ where: { accountId, name: 'Both at once' } }));

  // --- web search not switched on for the provider account: everything else still works ---
  const refused = Object.assign(new Error('web_search is not enabled for this organization'), { status: 400 });
  model = scripted(refused, say('Without search.'));
  assert.equal((await ask(model)).answer, 'Without search.');
  assert.ok(!model.requests[1].tools.some((tool) => tool.name === 'web_search'));

  // --- a long search that pauses is continued ---
  model = scripted({ stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }] }, say('Found it.'));
  assert.equal((await ask(model)).answer, 'Found it.');

  // --- a change is only proposed, then applied on confirmation ---
  const change = await ask(scripted(use('propose_update_set_list', { id: setList.id, addSongs: [{ title: 'Hava Nagila' }], removeTitles: ['siman tov'] })));
  assert.equal(change.pendingAction.type, 'resource_update_set_list');
  assert.equal((await rawPrisma.setListLibraryItem.findUnique({ where: { id: setList.id } })).items.length, 2);
  const applied = await confirm(change);
  assert.equal(applied.status, 201, JSON.stringify(applied.json));
  assert.deepEqual((await rawPrisma.setListLibraryItem.findUnique({ where: { id: setList.id } })).items.map((item) => item.songTitle), ['Od Yishama', 'Hava Nagila']);

  // --- a record edited after the proposal is left alone ---
  const stale = await ask(scripted(use('propose_delete_resource', { kind: 'venue', id: saved[0].id })));
  await rawPrisma.venue.update({ where: { id: saved[0].id }, data: { city: 'Toms River' } });
  assert.equal((await confirm(stale)).status, 400);
  const fresh = await ask(scripted(use('propose_delete_resource', { kind: 'venue', id: saved[0].id })));
  assert.equal((await confirm(fresh)).status, 201);
  assert.equal(await rawPrisma.venue.findUnique({ where: { id: saved[0].id } }), null);

  // --- offerings and email templates ---
  const offering = await ask(scripted(use('propose_save_offering', { name: 'Five piece band', type: 'general', amount: '3500' })));
  assert.match(offering.pendingAction.description, /\$3500/);
  assert.equal((await confirm(offering)).status, 201);
  assert.equal((await rawPrisma.offering.findFirst({ where: { accountId, name: 'Five piece band' } })).amount, '3500');
  await rawPrisma.accountData.upsert({ where: { accountId }, create: { accountId, data: { emailTemplates: [] } }, update: { data: { emailTemplates: [] } } });
  const template = await ask(scripted(use('propose_save_email_template', { name: 'Thanks', subject: 'Thank you', body: 'It was a pleasure.' })));
  assert.equal((await confirm(template)).status, 201);
  assert.equal((await rawPrisma.accountData.findUnique({ where: { accountId } })).data.emailTemplates[0].name, 'Thanks');

  // --- another account's record cannot be read, changed or deleted ---
  const theirs = await rawPrisma.setListLibraryItem.findFirst({ where: { accountId: b.account.id } });
  assert.ok(theirs);
  model = scripted(use('get_library_item', { kind: 'set_list', id: theirs.id }), use('propose_delete_resource', { kind: 'set_list', id: theirs.id }), say('No.'));
  const blocked = await ask(model);
  assert.deepEqual(toolResult(model, 1), { error: 'Not found.' });
  assert.equal(blocked.pendingAction, null);
  assert.ok(await rawPrisma.setListLibraryItem.findUnique({ where: { id: theirs.id } }));

  // --- someone who can only look is offered no way to save ---
  const viewer = assistantToolNamesForPermissions({ viewVenues: true, viewEvents: true }, ['band_orchestra']);
  assert.ok(viewer.includes('find_library'));
  for (const name of ['add_venues', 'create_set_list', 'propose_delete_resource']) assert.ok(!viewer.includes(name), name);
  assert.ok(!assistantToolNamesForPermissions(all, ['photography']).includes('create_set_list'));
  model = scripted(use('add_venues', { venues: [{ name: 'Sneaky' }] }), say('ok'));
  await ask(model, { viewVenues: true });
  assert.equal(await rawPrisma.venue.count({ where: { accountId, name: 'Sneaky' } }), 0);
});
