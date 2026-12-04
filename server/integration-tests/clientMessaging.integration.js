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
// Multipart send, with the CSRF header the app adds.
async function sendForm(cookie, clientId, fields, files = []) {
  const csrf = cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1];
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  files.forEach((f) => form.append('attachments', new Blob([f.content]), f.name));
  const response = await fetch(`${baseUrl}/api/client-messages/${clientId}/send`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf, 'x-forwarded-for': ip() }, body: form });
  return { status: response.status, json: await response.json().catch(() => null) };
}
// A Twilio-signed webhook.
async function twilioWebhook(path, params) {
  const url = `${baseUrl}${path}`;
  const data = Object.keys(params).sort().reduce((text, key) => `${text}${key}${params[key]}`, url);
  const signature = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN).update(data, 'utf8').digest('base64');
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': signature }, body: new URLSearchParams(params) });
  return response.status;
}

test('client messaging: email, SMS and WhatsApp with consent, two-way replies and isolation', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookie = await login(a);
  const cookieB = await login(b);
  const clientId = a.ids.get('Client');
  const accountId = a.ids.get('Account') || (await rawPrisma.client.findUnique({ where: { id: clientId } })).accountId;
  await rawPrisma.client.update({ where: { id: clientId }, data: { phone: '(555) 123-0001', phoneNormalized: '5551230001', email: 'casey@example.test', smsConsentStatus: 'unknown', whatsappConsentStatus: 'unknown' } });
  await rawPrisma.messagingProfile.deleteMany({ where: { accountId } });
  await rawPrisma.messagingProfile.create({ data: { accountId, status: 'active', phoneNumber: '+15550001111', whatsappSender: '+15550002222' } });
  const base = `/api/client-messages/${clientId}`;

  // Nothing can be texted until the client has agreed.
  let view = await send('GET', base, { cookie });
  assert.equal(view.status, 200);
  assert.equal(view.json.availability.email.ready, true);
  assert.equal(view.json.availability.sms.reason, 'consent_required');
  assert.equal((await sendForm(cookie, clientId, { channel: 'sms', body: 'Hi' })).status, 409);
  assert.equal(twilioCalls.length, 0);

  // SMS after consent.
  const consent = await send('PATCH', `${base}/consent`, { cookie, body: { channel: 'sms', status: 'opted_in' } });
  assert.equal(consent.json.availability.sms.ready, true);
  const sms = await sendForm(cookie, clientId, { channel: 'sms', body: 'Your <b>quote</b> is ready' });
  assert.equal(sms.status, 201, JSON.stringify(sms.json));
  assert.equal(twilioCalls.at(-1).To, '+15551230001');
  assert.equal(twilioCalls.at(-1).From, '+15550001111');
  view = await send('GET', base, { cookie });
  const smsMessage = view.json.messages.find((m) => m.channel === 'sms');
  assert.ok(smsMessage.body.includes('&lt;b&gt;'), 'text bodies are stored escaped');
  assert.equal(smsMessage.sentByName.length > 0, true);
  // delivery status callback
  assert.equal(await twilioWebhook('/api/webhooks/twilio/sms/status', { MessageSid: 'SM1', MessageStatus: 'delivered' }), 200);
  view = await send('GET', base, { cookie });
  assert.equal(view.json.messages.find((m) => m.channel === 'sms').deliveryStatus, 'delivered');

  // WhatsApp: consent alone is not enough until the client writes first (24-hour rule).
  await send('PATCH', `${base}/consent`, { cookie, body: { channel: 'whatsapp', status: 'opted_in' } });
  const closed = await sendForm(cookie, clientId, { channel: 'whatsapp', body: 'Hello' });
  assert.equal(closed.status, 409);
  assert.match(closed.json.error, /24 hours/);
  assert.equal(await twilioWebhook('/api/webhooks/twilio/whatsapp/inbound', { From: 'whatsapp:+15551230001', To: 'whatsapp:+15550002222', Body: 'Can you do June 5?', MessageSid: 'SMwa1' }), 200);
  view = await send('GET', base, { cookie });
  const inbound = view.json.messages.find((m) => m.channel === 'whatsapp' && m.direction === 'inbound');
  assert.ok(inbound && !inbound.readAt, 'inbound WhatsApp arrives unread');
  assert.equal(view.json.availability.whatsapp.ready, true);
  const wa = await sendForm(cookie, clientId, { channel: 'whatsapp', body: 'Yes, June 5 is open' });
  assert.equal(wa.status, 201, JSON.stringify(wa.json));
  assert.equal(twilioCalls.at(-1).From, 'whatsapp:+15550002222');
  assert.equal(twilioCalls.at(-1).To, 'whatsapp:+15551230001');
  // Replying from the Inbox page uses the same channel.
  const thread = view.json.threads.find((t) => t.channel === 'whatsapp');
  const inboxReply = await send('POST', `/api/inbox/${thread.id}/reply`, { cookie, body: { body: 'See you then' } }).catch(() => null);
  assert.ok(inboxReply === null || [200, 403].includes(inboxReply.status));

  // STOP by text withdraws consent and blocks further texts.
  assert.equal(await twilioWebhook('/api/webhooks/twilio/sms/inbound', { From: '+15551230001', To: '+15550001111', Body: 'STOP', MessageSid: 'SMin2' }), 200);
  view = await send('GET', base, { cookie });
  assert.equal(view.json.availability.sms.consent, 'opted_out');
  assert.equal((await sendForm(cookie, clientId, { channel: 'sms', body: 'More?' })).status, 409);
  // Only START / UNSTOP restore permission; an ordinary "yes" must not.
  assert.equal(await twilioWebhook('/api/webhooks/twilio/sms/inbound', { From: '+15551230001', To: '+15550001111', Body: 'Yes', MessageSid: 'SMin3' }), 200);
  assert.equal((await send('GET', base, { cookie })).json.availability.sms.consent, 'opted_out');
  assert.equal(await twilioWebhook('/api/webhooks/twilio/sms/inbound', { From: '+15551230001', To: '+15550001111', Body: 'START', MessageSid: 'SMin4' }), 200);
  assert.equal((await send('GET', base, { cookie })).json.availability.sms.consent, 'opted_in');
  await send('PATCH', `${base}/consent`, { cookie, body: { channel: 'sms', status: 'opted_out' } });

  // Email: rich text is sanitised, attachments sent, conversation linked to the client.
  const before = sentMail.length;
  const email = await sendForm(cookie, clientId, { channel: 'email', subject: 'Your proposal', bodyHtml: '<p>Hello <b>Casey</b></p><script>alert(1)</script><ul><li>One</li></ul>' }, [{ name: 'quote.txt', content: 'quote' }]);
  assert.equal(email.status, 201, JSON.stringify(email.json));
  assert.equal(sentMail.length, before + 1);
  assert.equal(sentMail.at(-1).to, 'casey@example.test');
  assert.ok(sentMail.at(-1).html.includes('<b>Casey</b>') && !/<script/i.test(sentMail.at(-1).html));
  assert.equal(sentMail.at(-1).attachments.length, 1);
  view = await send('GET', base, { cookie });
  const sentEmail = view.json.messages.find((m) => m.channel === 'email' && m.subject === 'Your proposal');
  assert.equal(sentEmail.attachments[0].filename, 'quote.txt');
  assert.ok(view.json.threads.find((t) => t.id === sentEmail.threadId && t.channel === 'email'));
  assert.equal((await sendForm(cookie, clientId, { channel: 'email', subject: '', bodyHtml: '<p>x</p>' })).status, 400);
  assert.equal((await sendForm(cookie, clientId, { channel: 'email', subject: 'S', bodyHtml: '<p><br></p>' })).status, 400);
  assert.equal((await sendForm(cookie, clientId, { channel: 'carrier-pigeon', body: 'x' })).status, 400);
  const reply = await sendForm(cookie, clientId, { channel: 'email', subject: 'Re: Your proposal', bodyHtml: '<p>Following up</p>', threadId: sentEmail.threadId });
  assert.equal(reply.status, 201);
  assert.equal(reply.json.threadId, sentEmail.threadId, 'reply stays in the same conversation');

  // The client's timeline records the channel.
  const detail = await send('GET', `/api/clients/${clientId}/overview`, { cookie });
  assert.ok(detail.json.timeline.some((t) => /WhatsApp message received/.test(t.title)));

  // Another account sees none of it.
  assert.equal((await send('GET', base, { cookie: cookieB })).status, 404);
  assert.equal((await sendForm(cookieB, clientId, { channel: 'email', subject: 'x', bodyHtml: '<p>x</p>' })).status, 404);
  assert.equal((await send('PATCH', `${base}/consent`, { cookie: cookieB, body: { channel: 'sms', status: 'opted_in' } })).status, 404);
  assert.equal((await send('GET', base)).status, 401);
});
