import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();
const [{ app }, { prisma }] = await Promise.all([import('../src/index.js'), import('../src/lib/prisma.js')]);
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

async function send(method, path, { cookie, body } = {}) {
  counter += 1;
  const headers = { 'x-forwarded-for': `10.8.${(counter >> 8) & 255}.${counter & 255}`, 'content-type': 'application/json' };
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

test('record notes: rich text, related notes across booking/event/client/contractor, permissions, isolation', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookieA = await login(a);
  const cookieB = await login(b);
  const clientId = a.ids.get('Client');
  const contractorId = a.ids.get('Contractor');
  const mk = (kind, body) => send('POST', `/api/${kind}`, { cookie: cookieA, body });
  assert.equal((await mk('bookings', { id: 'nb-1', eventName: 'Smith wedding', clientId, notes: 'Inquiry said: outdoor ceremony' })).status, 201);
  assert.equal((await mk('events', { id: 'ne-1', name: 'Smith wedding', clientId, contractorBookings: [{ id: 'cb1', contractorId }] })).status, 201);
  await rawPrisma.booking.update({ where: { id: 'nb-1' }, data: { convertedEventId: 'ne-1' } });

  const post = (type, id, extra) => send('POST', '/api/notes', { cookie: cookieA, body: { type, id, ...extra } });
  const rich = await post('booking', 'nb-1', { bodyHtml: '<p>Client wants <b>live</b> band</p><script>alert(1)</script><ul><li>first dance</li></ul>', noteType: 'decision', pinned: true });
  assert.equal(rich.status, 201, JSON.stringify(rich.json));
  assert.ok(rich.json.note.bodyHtml.includes('<b>live</b>'));
  assert.ok(!rich.json.note.bodyHtml.includes('script'));
  assert.match(rich.json.note.body, /Client wants live band/);
  assert.equal((await post('event', 'ne-1', { body: 'Load-in at 3pm' })).status, 201);
  assert.equal((await post('client', clientId, { body: 'Prefers texts' })).status, 201);
  assert.equal((await post('contractor', contractorId, { body: 'Needs a parking pass' })).status, 201);
  assert.equal((await post('booking', 'nb-1', { body: 'x', noteType: 'bogus' })).status, 400);
  assert.equal((await post('booking', 'nb-1', { body: '   ' })).status, 400);
  assert.equal((await post('booking', 'missing', { body: 'x' })).status, 404);
  assert.equal((await post('widget', 'nb-1', { body: 'x' })).status, 400);

  const eventView = await send('GET', '/api/notes?type=event&id=ne-1', { cookie: cookieA });
  assert.equal(eventView.status, 200);
  assert.equal(eventView.json.notes.length, 1);
  const labels = eventView.json.related.map((g) => `${g.source.type}`).sort();
  assert.deepEqual(labels, ['booking', 'client', 'contractor']);
  const bookingGroup = eventView.json.related.find((g) => g.source.type === 'booking');
  assert.equal(bookingGroup.source.link, '/bookings/nb-1');
  assert.ok(bookingGroup.notes.some((n) => n.legacy && /outdoor ceremony/.test(n.body)), 'inquiry note surfaces on the event');
  assert.ok(bookingGroup.notes.some((n) => n.pinned && n.type === 'decision'));

  const bookingView = await send('GET', '/api/notes?type=booking&id=nb-1', { cookie: cookieA });
  assert.deepEqual(bookingView.json.related.map((g) => g.source.type).sort(), ['client', 'event']);
  const clientView = await send('GET', `/api/notes?type=client&id=${clientId}`, { cookie: cookieA });
  assert.ok(clientView.json.related.some((g) => g.source.type === 'booking') && clientView.json.related.some((g) => g.source.type === 'event'));
  const count = await send('GET', '/api/notes/count?type=event&id=ne-1', { cookie: cookieA });
  assert.equal(count.json.own, 1);
  assert.ok(count.json.related >= 4);

  // pin exclusivity, edit, delete
  const second = await post('booking', 'nb-1', { body: 'Second', pinned: true });
  const list = await send('GET', '/api/notes?type=booking&id=nb-1', { cookie: cookieA });
  assert.equal(list.json.notes.filter((n) => n.pinned).length, 1);
  assert.equal(list.json.notes[0].id, second.json.note.id);
  const edited = await send('PATCH', `/api/notes/booking/${second.json.note.id}`, { cookie: cookieA, body: { bodyHtml: '<i>Changed</i>' } });
  assert.equal(edited.json.note.body, 'Changed');
  assert.equal((await send('DELETE', `/api/notes/booking/${second.json.note.id}`, { cookie: cookieA })).status, 200);

  // tenant isolation: B cannot read, write, edit or delete A's notes
  assert.equal((await send('GET', '/api/notes?type=booking&id=nb-1', { cookie: cookieB })).status, 404);
  assert.equal((await send('POST', '/api/notes', { cookie: cookieB, body: { type: 'booking', id: 'nb-1', body: 'intruder' } })).status, 404);
  assert.equal((await send('PATCH', `/api/notes/booking/${rich.json.note.id}`, { cookie: cookieB, body: { pinned: false } })).status, 404);
  assert.equal((await send('DELETE', `/api/notes/booking/${rich.json.note.id}`, { cookie: cookieB })).status, 404);
  assert.equal((await send('GET', '/api/notes?type=booking&id=nb-1')).status, 401);
});
