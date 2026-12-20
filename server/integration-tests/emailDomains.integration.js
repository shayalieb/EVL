import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { Webhook } from 'svix';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();

// Stand-ins for the email provider and the DNS host, so nothing real is registered, written or sent.
const provider = { domains: new Map(), sent: [], deleted: [], nextId: 0, recordStatus: 'pending' };
const recordsFor = (name) => {
  const host = name.split('.').slice(0, -2).join('.');
  const at = (prefix) => [prefix, host].filter(Boolean).join('.');
  return [
    { record: 'DKIM', type: 'TXT', name: at('resend._domainkey'), value: 'p=key', status: provider.recordStatus },
    { record: 'SPF', type: 'TXT', name: at('send'), value: 'v=spf1 include:amazonses.com ~all', status: provider.recordStatus },
    { record: 'Receiving', type: 'MX', name: host || '@', value: 'inbound-smtp.us-east-1.amazonaws.com', priority: 10, status: provider.recordStatus },
  ];
};
const capture = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    const [, root, id] = req.url.split('?')[0].split('/');
    if (root === 'emails') { provider.sent.push(body); return res.end(JSON.stringify({ id: `mail_${provider.sent.length}` })); }
    if (req.method === 'POST' && !id) {
      provider.nextId += 1;
      const domainId = `dom_${provider.nextId}`;
      provider.domains.set(domainId, body.name);
      return res.end(JSON.stringify({ id: domainId, status: 'pending', records: recordsFor(body.name) }));
    }
    if (req.method === 'DELETE') { provider.deleted.push(provider.domains.get(id)); provider.domains.delete(id); return res.end(JSON.stringify({ deleted: true })); }
    const name = provider.domains.get(id);
    return res.end(JSON.stringify({ id, name, status: provider.recordStatus, records: recordsFor(name) }));
  });
});
await new Promise((resolve) => capture.listen(0, '127.0.0.1', resolve));
process.env.RESEND_BASE_URL = `http://127.0.0.1:${capture.address().port}`;
process.env.RESEND_API_KEY = 're_capture_only';
process.env.RESEND_FROM_EMAIL = 'GigWorks <noreply@gigworks.test>';
process.env.RESEND_WEBHOOK_SECRET = `whsec_${Buffer.from('integration-webhook-secret').toString('base64')}`;
process.env.GODADDY_API_TOKEN = 'fake-token';

const zone = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
  if (!String(url).startsWith('https://api.godaddy.com/')) return realFetch(url, options);
  zone.push({ method: options.method, url: String(url), body: options.body && JSON.parse(options.body) });
  return new Response(null, { status: 204 });
};

const [{ app }, { prisma }, { dns, checkDomainDns, recordHost }, { resolveFromHeader, resolveReplyDomain }, { refreshEmailDomainStatus }] = await Promise.all([
  import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/dnsCheck.js'), import('../src/lib/mailer.js'), import('../src/lib/emailDomains.js'),
]);
const rawPrisma = new PrismaClient();

const published = { MX: {}, TXT: {}, CNAME: {} };
const answer = (type) => async (name) => {
  const found = published[type][name];
  if (!found) throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
  return found;
};
dns.resolveMx = answer('MX');
dns.resolveTxt = answer('TXT');
dns.resolveCname = answer('CNAME');

let server;
let baseUrl;
let counter = 0;
before(async () => {
  server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => capture.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

async function send(method, path, { cookie, body, headers = {}, raw } = {}) {
  counter += 1;
  const response = await realFetch(`${baseUrl}/api${path}`, { method, headers: { 'x-forwarded-for': `10.6.0.${counter}`, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const json = await response.json().catch(() => null);
  return { status: response.status, json, cookies: response.headers.getSetCookie?.() || [] };
}

test('host names follow the provider’s naming, on a main domain or a subdomain', () => {
  assert.equal(recordHost('send.mail', 'mail.acme.com'), 'send.mail.acme.com');
  assert.equal(recordHost('mail', 'mail.acme.com'), 'mail.acme.com');
  assert.equal(recordHost('send', 'acme.com'), 'send.acme.com');
  assert.equal(recordHost('@', 'acme.com'), 'acme.com');
  assert.equal(recordHost('resend._domainkey.mail', 'mail.acme.co.uk'), 'resend._domainkey.mail.acme.co.uk');
});

test('the DNS check tells missing, mistyped and doubled records apart', async () => {
  published.TXT = { 'resend._domainkey.mail.acme.com.acme.com': [['p=key']], 'send.mail.acme.com': [['v=spf1 typo']] };
  published.MX = {};
  const check = await checkDomainDns('mail.acme.com', recordsFor('mail.acme.com'));
  assert.deepEqual(check.records.map((record) => record.result), ['doubled', 'wrong', 'missing']);
  assert.equal(check.dmarc.result, 'missing');
  published.TXT = { 'resend._domainkey.mail.acme.com': [['p=', 'key']], 'send.mail.acme.com': [['v=spf1 include:amazonses.com ~all']], '_dmarc.acme.com': [['v=DMARC1; p=none;']] };
  published.MX = { 'mail.acme.com': [{ exchange: 'inbound-smtp.us-east-1.amazonaws.com.', priority: 10 }] };
  const fixed = await checkDomainDns('mail.acme.com', recordsFor('mail.acme.com'));
  assert.deepEqual(fixed.records.map((record) => record.result), ['ok', 'ok', 'ok']);
  assert.equal(fixed.dmarc.result, 'ok');
});

test('email domains: setup, verification, sending, breakage, removal and delivery reports', { timeout: 180_000 }, async () => {
  await resetAllTables(prisma);
  published.MX = { 'acme.com': [{ exchange: 'aspmx.l.google.com', priority: 1 }] };
  published.TXT = {};
  const [a] = await Promise.all(['A'].map((label) => seedTenant(rawPrisma, label, 'band_orchestra')));
  const accountId = a.account.id;
  await rawPrisma.emailDomain.deleteMany({});
  const signIn = await send('POST', '/auth/login', { body: { email: a.user.email, password: a.password } });
  const cookie = signIn.cookies.map((v) => v.split(';', 1)[0]).join('; ');
  const call = (method, path, body) => send(method, path, { cookie, body });

  // A domain that already gets mail is refused until confirmed; nothing is registered meanwhile.
  const refused = await call('POST', '/email-domains/custom-domain', { domain: 'acme.com' });
  assert.equal(refused.status, 409, JSON.stringify(refused.json));
  assert.equal(refused.json.code, 'DOMAIN_HAS_EMAIL');
  assert.equal(provider.domains.size, 0);

  // A subdomain goes straight through, and a second one is refused without registering anything.
  const added = await call('POST', '/email-domains/custom-domain', { domain: 'mail.acme.com' });
  assert.equal(added.status, 201, JSON.stringify(added.json));
  assert.equal((await call('POST', '/email-domains/custom-domain', { domain: 'other.acme.com' })).status, 409);
  assert.equal(provider.domains.size, 1);

  // Before verification, mail still goes out from the shared address.
  assert.match(await resolveFromHeader({ accountId, fromName: 'Acme', localPart: 'invoices' }), /@gigworks\.test>/);
  const check = await call('POST', '/email-domains/check-dns');
  assert.deepEqual(check.json.check.records.map((record) => record.result), ['missing', 'missing', 'missing']);

  provider.recordStatus = 'verified';
  assert.equal((await call('POST', '/email-domains/verify')).json.domain.sendingStatus, 'verified');
  assert.equal(await resolveFromHeader({ accountId, fromName: 'Acme', localPart: 'invoices' }), 'Acme <invoices@mail.acme.com>');
  assert.equal(await resolveReplyDomain(accountId), 'mail.acme.com');
  assert.equal((await call('PATCH', '/email-domains/sender-address', { localPart: 'bookings' })).status, 200);
  assert.equal(await resolveFromHeader({ accountId, fromName: 'Acme', localPart: 'invoices' }), 'Acme <bookings@mail.acme.com>');

  // When the records break, the owner is told once, from the shared address.
  provider.sent.length = 0;
  provider.recordStatus = 'failed';
  await refreshEmailDomainStatus(accountId, { recheck: false });
  await refreshEmailDomainStatus(accountId, { recheck: false });
  assert.equal(provider.sent.length, 1);
  assert.match(provider.sent[0].from, /noreply@gigworks\.test/);
  assert.match(provider.sent[0].subject, /mail\.acme\.com stopped sending/);
  assert.match(await resolveFromHeader({ accountId, fromName: 'Acme', localPart: 'invoices' }), /@gigworks\.test>/);
  assert.equal((await call('DELETE', '/email-domains')).status, 204);
  assert.deepEqual(provider.deleted, ['mail.acme.com']);
  assert.equal(zone.length, 0, 'a business’s own DNS is never touched');

  // A gigworks.io address: records are written on setup and taken out again on removal.
  provider.recordStatus = 'pending';
  assert.equal((await call('POST', '/email-domains', { subdomain: 'acme' })).status, 201);
  assert.equal(zone[0].method, 'PATCH');
  assert.deepEqual(zone[0].body.map((record) => record.name), ['resend._domainkey.acme', 'send.acme', 'acme']);
  assert.equal((await call('DELETE', '/email-domains')).status, 204);
  assert.deepEqual(zone.slice(1).map((entry) => [entry.method, entry.url.split('/records/')[1]]), [['DELETE', 'TXT/resend._domainkey.acme'], ['DELETE', 'TXT/send.acme'], ['DELETE', 'MX/acme']]);

  // Bounces and spam complaints mark the message; an unsigned report is refused.
  const thread = await rawPrisma.inboxThread.create({ data: { accountId, subject: 'Hello', contactEmail: 'b@example.test' } });
  for (const [providerMessageId, type] of [['pm_bounce', 'email.bounced'], ['pm_complaint', 'email.complained']]) {
    const message = await rawPrisma.inboxMessage.create({ data: { threadId: thread.id, direction: 'outbound', providerMessageId, deliveryStatus: 'sent', fromAddress: 'a@gigworks.test', toAddress: 'b@example.test', subject: 'Hello', body: '<p>Hi</p>' } });
    const payload = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: providerMessageId } });
    const timestamp = new Date();
    const signature = new Webhook(process.env.RESEND_WEBHOOK_SECRET).sign(`msg_${providerMessageId}`, timestamp, payload);
    const headers = { 'svix-id': `msg_${providerMessageId}`, 'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)), 'svix-signature': signature };
    assert.equal((await send('POST', '/webhooks/resend', { raw: payload, headers: { ...headers, 'svix-signature': 'v1,bad' } })).status, 400);
    assert.equal((await send('POST', '/webhooks/resend', { raw: payload, headers })).status, 200);
    assert.equal((await rawPrisma.inboxMessage.findUnique({ where: { id: message.id } })).deliveryStatus, 'failed');
  }
});
