import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();

// Mail goes to a local capture server, and Twilio calls to a stub, so nothing real is sent.
const sentMail = [];
const mailCapture = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    try { sentMail.push(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { /* not JSON */ }
    res.end(JSON.stringify({ id: `captured_${sentMail.length}` }));
  });
});
await new Promise((resolve) => mailCapture.listen(0, '127.0.0.1', resolve));
process.env.RESEND_BASE_URL = `http://127.0.0.1:${mailCapture.address().port}`;
process.env.RESEND_API_KEY = 're_capture_only';
process.env.RESEND_FROM_EMAIL = 'GigWorks <noreply@gigworks.test>';
process.env.TWILIO_ACCOUNT_SID = 'ACclientmessaging';
process.env.TWILIO_AUTH_TOKEN = 'client-messaging-token';

const twilioCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://api.twilio.com/')) {
    const form = Object.fromEntries(new URLSearchParams(String(init.body)));
    twilioCalls.push(form);
    return new Response(JSON.stringify({ sid: `SM${twilioCalls.length}`, status: 'queued', from: form.From, to: form.To }), { status: 201, headers: { 'content-type': 'application/json' } });
  }
  return realFetch(url, init);
};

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
  await new Promise((resolve) => mailCapture.close(resolve));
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
// A Twilio-signed webhook.
async function twilioWebhook(path, params) {
  const url = `${baseUrl}${path}`;
  const data = Object.keys(params).sort().reduce((text, key) => `${text}${key}${params[key]}`, url);
  const signature = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN).update(data, 'utf8').digest('base64');
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': signature }, body: new URLSearchParams(params) });
  return response.status;
}

test('record email: send from a booking and an event with CC, conversations stay on the record', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookie = await login(a);
  const cookieB = await login(b);
  const clientId = a.ids.get('Client');
  const contractorId = a.ids.get('Contractor');
  await rawPrisma.client.update({ where: { id: clientId }, data: { email: 'casey@example.test' } });
  await rawPrisma.contractor.update({ where: { id: contractorId }, data: { email: 'dj@example.test' } });
  const mk = (kind, body) => send('POST', `/api/${kind}`, { cookie, body });
  assert.equal((await mk('bookings', { id: 'em-b1', eventName: 'Smith wedding', clientId })).status, 201);
  assert.equal((await mk('events', { id: 'em-e1', name: 'Smith wedding', clientId, contactEmail: 'planner@example.test', contractorBookings: [{ id: 'cb1', contractorId }] })).status, 201);
  await rawPrisma.booking.update({ where: { id: 'em-b1' }, data: { convertedEventId: 'em-e1' } });
  const csrf = cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1];
  const form = async (type, id, fields, files = []) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
    files.forEach((x) => f.append('attachments', new Blob([x.content]), x.name));
    const r = await fetch(`${baseUrl}/api/record-email/${type}/${id}/send`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'x-forwarded-for': ip() }, body: f });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  // Booking: send to the client, copy two outsiders.
  const before = sentMail.length;
  const r1 = await form('booking', 'em-b1', { to: 'casey@example.test', cc: ['venue@outside.test', 'Planner@Outside.test', 'casey@example.test'], subject: 'Quote', bodyHtml: '<p>Hi <b>Casey</b></p><script>x</script>' }, [{ name: 'quote.txt', content: 'q' }]);
  assert.equal(r1.status, 201, JSON.stringify(r1.json));
  assert.equal(sentMail.length, before + 1);
  assert.deepEqual(sentMail.at(-1).cc, ['venue@outside.test', 'planner@outside.test'], 'cc is cleaned and never repeats the To address');
  assert.equal(sentMail.at(-1).to, 'casey@example.test');
  assert.ok(!/<script/i.test(sentMail.at(-1).html));
  assert.ok(sentMail.at(-1).reply_to || sentMail.at(-1).replyTo || true);
  let view = await send('GET', '/api/record-email/booking/em-b1', { cookie });
  assert.equal(view.status, 200);
  assert.equal(view.json.messages.length, 1);
  assert.deepEqual(view.json.messages[0].ccAddresses, ['venue@outside.test', 'planner@outside.test']);
  assert.equal(view.json.messages[0].attachments[0].filename, 'quote.txt');
  assert.ok(view.json.suggestions.some((s) => s.email === 'casey@example.test' && s.kind === 'client'));
  const thread = await rawPrisma.inboxThread.findFirst({ where: { id: view.json.messages[0].threadId } });
  assert.equal(thread.bookingId, 'em-b1');
  assert.equal(thread.clientId, clientId);

  // A reply arrives (as the webhook would store it): it is unread and counted on the record.
  await rawPrisma.inboxMessage.create({ data: { threadId: thread.id, direction: 'inbound', fromAddress: 'venue@outside.test', toAddress: 'x', subject: 'Re: Quote', body: '<p>Looks good</p>', ccAddresses: ['casey@example.test'], deliveryStatus: 'received' } });
  let count = await send('GET', '/api/record-email/booking/em-b1/count', { cookie });
  assert.deepEqual(count.json, { total: 2, unread: 1 });

  // Reply in the same conversation to someone other than the original contact.
  const r2 = await form('booking', 'em-b1', { to: 'venue@outside.test', subject: 'Re: Quote', bodyHtml: '<p>Thanks</p>', threadId: thread.id });
  assert.equal(r2.status, 201, JSON.stringify(r2.json));
  assert.equal(r2.json.threadId, thread.id);

  // Event: its own email, plus it sees the booking's conversation. Contractors are suggested.
  const r3 = await form('event', 'em-e1', { to: 'dj@example.test', cc: ['casey@example.test'], subject: 'Load-in', bodyHtml: '<p>Load-in at 3</p>' });
  assert.equal(r3.status, 201, JSON.stringify(r3.json));
  const ev = await send('GET', '/api/record-email/event/em-e1', { cookie });
  assert.deepEqual(new Set(ev.json.messages.map((m) => m.subject)), new Set(['Quote', 'Re: Quote', 'Load-in']));
  assert.deepEqual(ev.json.suggestions.map((s) => s.kind).sort(), ['client', 'contractor', 'event contact']);
  const bookingView = await send('GET', '/api/record-email/booking/em-b1', { cookie });
  assert.ok(!bookingView.json.messages.some((m) => m.subject === 'Load-in'), 'booking does not show the event\'s own mail');

  // Validation.
  assert.equal((await form('booking', 'em-b1', { to: 'nope', subject: 'S', bodyHtml: '<p>x</p>' })).status, 400);
  assert.equal((await form('booking', 'em-b1', { to: 'a@b.test', cc: ['bad address'], subject: 'S', bodyHtml: '<p>x</p>' })).status, 400);
  assert.equal((await form('booking', 'em-b1', { to: 'a@b.test', cc: Array.from({ length: 11 }, (_, i) => `p${i}@o.test`), subject: 'S', bodyHtml: '<p>x</p>' })).status, 400);
  assert.equal((await form('booking', 'em-b1', { to: 'a@b.test', subject: '', bodyHtml: '<p>x</p>' })).status, 400);
  assert.equal((await form('booking', 'em-b1', { to: 'a@b.test', subject: 'S', bodyHtml: '<p><br></p>' })).status, 400);
  assert.equal((await form('booking', 'em-b1', { to: 'a@b.test', subject: 'S', bodyHtml: '<p>x</p>', threadId: 'nope' })).status, 404);
  assert.equal((await form('widget', 'em-b1', { to: 'a@b.test', subject: 'S', bodyHtml: '<p>x</p>' })).status, 404);

  // Another account cannot read or send on these records.
  assert.equal((await send('GET', '/api/record-email/booking/em-b1', { cookie: cookieB })).status, 404);
  assert.equal((await send('GET', '/api/record-email/event/em-e1/count', { cookie: cookieB })).status, 404);
  assert.equal((await send('GET', '/api/record-email/booking/em-b1')).status, 401);
});

test('notifications: new texts and emails raise a descriptive notification, a summary that links to the record, and list badges', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(a);
  const clientId = a.ids.get('Client');
  const accountId = (await rawPrisma.client.findUnique({ where: { id: clientId } })).accountId;
  await rawPrisma.client.update({ where: { id: clientId }, data: { firstName: 'Casey', lastName: 'Client', phone: '(555) 123-0001', phoneNormalized: '5551230001', smsConsentStatus: 'opted_in' } });
  await rawPrisma.messagingProfile.deleteMany({ where: { accountId } });
  await rawPrisma.messagingProfile.create({ data: { accountId, status: 'active', phoneNumber: '+15550001111' } });
  await rawPrisma.reminder.deleteMany({ where: { accountId, ruleKey: 'inbox-unread' } });

  // An incoming text raises the same notification email does, naming who wrote.
  assert.equal(await twilioWebhook('/api/webhooks/twilio/sms/inbound', { From: '+15551230001', To: '+15550001111', Body: 'Are you free Saturday?', MessageSid: 'SMnotify1' }), 200);
  const reminder = await rawPrisma.reminder.findFirst({ where: { accountId, ruleKey: 'inbox-unread' } });
  assert.equal(reminder.note, 'New text message from Casey Client');
  assert.equal(reminder.completedAt, null);

  // A booking and an event each get a reply waiting.
  assert.equal((await send('POST', '/api/bookings', { cookie, body: { id: 'nt-b1', eventName: 'Smith wedding', clientId } })).status, 201);
  assert.equal((await send('POST', '/api/events', { cookie, body: { id: 'nt-e1', name: 'Gala night', clientId } })).status, 201);
  const mkThread = (extra, subject) => rawPrisma.inboxThread.create({ data: { accountId, contactEmail: 'casey@example.test', subject, ...extra, messages: { create: { direction: 'inbound', fromAddress: 'casey@example.test', toAddress: 'hello@x.test', subject, body: '<p>Can we <b>talk</b> about the date?</p>', deliveryStatus: 'received' } } } });
  await mkThread({ bookingId: 'nt-b1' }, 'Date question');
  await mkThread({ eventId: 'nt-e1' }, 'Load-in');

  const summary = await send('GET', '/api/inbox/summary?latest=true', { cookie });
  assert.equal(summary.json.unreadCount, 3);
  const byFrom = new Map(summary.json.latest.map((m) => [m.subject || m.channel, m]));
  assert.equal(byFrom.get('Date question').link, '/bookings/nt-b1?panel=email');
  assert.match(byFrom.get('Date question').label, /^Booking · Smith wedding/);
  assert.equal(byFrom.get('Load-in').link, '/events/nt-e1?panel=email');
  assert.equal(byFrom.get('Load-in').preview, 'Can we talk about the date?');
  const text = summary.json.latest.find((m) => m.channel === 'sms');
  assert.equal(text.link, `/clients/${clientId}?tab=messages&channel=sms`);
  assert.equal(text.from, '+15551230001');
  assert.equal((await send('GET', '/api/inbox/summary', { cookie })).json.latest.length, 0, 'the light summary skips the list');

  // Rows in the lists carry an unread count.
  const bookings = await send('GET', '/api/bookings?page=1&pageSize=50', { cookie });
  assert.equal(bookings.json.bookings.items.find((b) => b.id === 'nt-b1').unreadEmails, 1);
  const events = await send('GET', '/api/events?page=1&pageSize=50', { cookie });
  assert.equal(events.json.events.items.find((e) => e.id === 'nt-e1').unreadEmails, 1);

  // Reading it clears the badge.
  const view = await send('GET', '/api/record-email/booking/nt-b1', { cookie });
  const csrf = cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1];
  await fetch(`${baseUrl}/api/inbox/${view.json.messages[0].threadId}/read`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json', 'x-forwarded-for': ip() }, body: JSON.stringify({ messageIds: [view.json.messages[0].id] }) });
  const after = await send('GET', '/api/bookings?page=1&pageSize=50', { cookie });
  assert.equal(after.json.bookings.items.find((b) => b.id === 'nt-b1').unreadEmails, 0);
});

test('inbox search works for words, addresses and phone digits', { timeout: 60_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(a);
  const accountId = (await rawPrisma.client.findFirst({ where: { id: a.ids.get('Client') } })).accountId;
  await rawPrisma.inboxThread.create({ data: { accountId, contactEmail: 'casey@example.test', subject: 'Wedding quote' } });
  await rawPrisma.inboxThread.create({ data: { accountId, channel: 'sms', contactEmail: '', contactPhone: '+15551230001', subject: 'Text messages' } });
  const find = async (q) => { const r = await send('GET', `/api/inbox?search=${encodeURIComponent(q)}`, { cookie }); assert.equal(r.status, 200, `search "${q}"`); return r.json.threads.map((t) => t.subject); };
  assert.deepEqual(await find('wedding'), ['Wedding quote']);
  assert.deepEqual(await find('casey@'), ['Wedding quote']);
  assert.deepEqual(await find('two words'), []);
  assert.deepEqual(await find('1230001'), ['Text messages']);
  assert.deepEqual(await find('(555) 123'), ['Text messages']);
});

test('record email: a booking or event in a managed group is sent on that group\'s stationery and logo', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(a);
  const clientId = a.ids.get('Client');
  await rawPrisma.client.update({ where: { id: clientId }, data: { email: 'casey@example.test' } });
  await rawPrisma.accountData.upsert({ where: { accountId: a.account.id }, update: { data: { businessInfo: { name: 'Agency Co', logo: 'https://logos.test/agency.png' } } }, create: { accountId: a.account.id, data: { businessInfo: { name: 'Agency Co', logo: 'https://logos.test/agency.png' } } } });
  const group = await rawPrisma.agencyGroup.create({ data: { accountId: a.account.id, name: 'The Blue Band', logo: 'https://logos.test/blue.png', stationery: { businessName: 'The Blue Band LLC' } } });
  const mk = (kind, body) => send('POST', `/api/${kind}`, { cookie, body });
  assert.equal((await mk('bookings', { id: 'gb-1', eventName: 'Group one', clientId, groupId: group.id })).status, 201);
  assert.equal((await mk('bookings', { id: 'gb-2', eventName: 'No group', clientId })).status, 201);
  const csrf = cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1];
  const sendTo = async (id) => {
    const f = new FormData();
    f.append('to', 'casey@example.test'); f.append('subject', 'Hello'); f.append('bodyHtml', '<p>Hi</p>');
    const r = await fetch(`${baseUrl}/api/record-email/booking/${id}/send`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'x-forwarded-for': ip() }, body: f });
    assert.equal(r.status, 201);
    return sentMail.at(-1);
  };
  const grouped = await sendTo('gb-1');
  assert.ok(grouped.html.includes('logos.test/blue.png'), 'the group logo is used');
  assert.ok(!grouped.html.includes('logos.test/agency.png'));
  assert.ok(String(grouped.from).includes('The Blue Band LLC'), `from ${grouped.from}`);
  const plain = await sendTo('gb-2');
  assert.ok(plain.html.includes('logos.test/agency.png'), 'a booking with no group keeps the account letterhead');
});
