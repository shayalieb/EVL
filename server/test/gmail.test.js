import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMimeMessage, createGmailState, gmailAuthorizationUrl, gmailConfigured, parseGmailMessage, verifyGmailState } from '../src/lib/gmail.js';
import { sendThroughGmail } from '../src/lib/gmailMailer.js';
import { importGmailMessage } from '../src/lib/gmailSync.js';

const env = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', GOOGLE_GMAIL_REDIRECT_URI: 'https://api.example.com/api/gmail/callback', GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY: 'x'.repeat(40) };

test('Gmail asks only to send mail unless reading is switched on, and is configured only with its address set', () => {
  assert.equal(gmailConfigured(env), true);
  assert.equal(gmailConfigured({ ...env, GOOGLE_GMAIL_REDIRECT_URI: '' }), false);
  const scopesFor = (extra) => new URL(gmailAuthorizationUrl({ state: 's', nonce: 'n', loginHint: 'a@b.com' }, { ...env, ...extra })).searchParams.get('scope').split(' ');
  assert.deepEqual(scopesFor({}), ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send']);
  assert.deepEqual(scopesFor({ GMAIL_READ_ENABLED: 'true' }), ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly']);
});

test('the connection state is signed, expires and only works for the person who started it', () => {
  const state = createGmailState({ accountId: 'a1', userId: 'u1', nonce: 'n' }, 'secret');
  assert.equal(verifyGmailState(state, { userId: 'u1' }, 'secret').accountId, 'a1');
  assert.throws(() => verifyGmailState(state, { userId: 'someone-else' }, 'secret'), /expired|not valid/);
  assert.throws(() => verifyGmailState(`${state}x`, { userId: 'u1' }, 'secret'), /not valid/);
  assert.throws(() => verifyGmailState(state, { userId: 'u1', now: Date.now() + 11 * 60 * 1000 }, 'secret'), /expired/);
});

test('the message Gmail sends is a real MIME message: encoded names and subject, attachments, inline logo, no header injection', () => {
  const raw = buildMimeMessage({
    from: 'Zoë Band <zoe@band.com>', to: ['pat@client.com'], cc: ['lee@client.com'], subject: 'Contract — Wedding', html: '<p>Hi</p><img src="cid:logo">',
    headers: { 'In-Reply-To': '<abc@mail>', 'X-Evil': 'x\r\nBcc: bad@evil.com' },
    attachments: [{ content: Buffer.from('PDF').toString('base64'), filename: 'contract.pdf', contentType: 'application/pdf' }, { content: Buffer.from('PNG').toString('base64'), filename: 'logo.png', contentType: 'image/png', inlineContentId: 'logo' }],
  });
  assert.match(raw, /^From: =\?UTF-8\?B\?.+\?= <zoe@band.com>\r\n/);
  assert.match(raw, /\r\nTo: pat@client.com\r\nCc: lee@client.com\r\n/);
  assert.match(raw, /\r\nSubject: =\?UTF-8\?B\?.+\?=\r\n/);
  assert.match(raw, /In-Reply-To: <abc@mail>/);
  assert.doesNotMatch(raw, /Bcc: bad@evil/);
  assert.match(raw, /Content-Type: multipart\/mixed; boundary=/);
  assert.match(raw, /Content-Type: multipart\/related; boundary=/);
  assert.match(raw, /Content-ID: <logo>/);
  assert.match(raw, /Content-Disposition: attachment; filename="contract.pdf"/);
  const plain = buildMimeMessage({ from: 'a@b.com', to: 'c@d.com', subject: 'Hi', html: 'x' });
  assert.match(plain, /Content-Type: text\/html; charset=UTF-8/);
  assert.doesNotMatch(plain, /multipart/);
});

test('a Gmail message becomes a record: direction, the contact on the other side, readable body', () => {
  const message = (from, to) => ({ id: 'm1', internalDate: '1800000000000', labelIds: ['INBOX'], payload: { headers: [{ name: 'From', value: from }, { name: 'To', value: to }, { name: 'Subject', value: 'Re: Gig' }, { name: 'Message-ID', value: '<x@mail>' }], mimeType: 'text/plain', body: { data: Buffer.from('Sounds good <script>x</script>').toString('base64url') } } });
  const inbound = parseGmailMessage(message('Pat <pat@client.com>', 'me@band.com'), 'me@band.com');
  assert.equal(inbound.direction, 'inbound');
  assert.equal(inbound.contactEmail, 'pat@client.com');
  assert.equal(inbound.providerMessageId, 'gmail:m1');
  assert.doesNotMatch(inbound.body, /<script>/);
  const outbound = parseGmailMessage(message('me@band.com', 'Pat <pat@client.com>'), 'me@band.com');
  assert.deepEqual([outbound.direction, outbound.contactEmail], ['outbound', 'pat@client.com']);
});

test('sending goes through Gmail from their address, and falls back (returns null) when there is no connection or Gmail fails', async () => {
  const noConnection = { gmailConnection: { findUnique: async () => null } };
  assert.equal(await sendThroughGmail({ accountId: 'a', from: 'Band <hello@gigworks.io>', to: 'x@y.com', subject: 's', html: 'h' }, { db: noConnection }), null);

  const connection = { id: 'c1', status: 'active', googleEmail: 'zoe@band.com', accessTokenExpiresAt: new Date(Date.now() + 3600_000), accessTokenEncrypted: 'ignored' };
  const updates = [];
  const db = { gmailConnection: { findUnique: async () => connection, update: async (args) => { updates.push(args.data); } } };
  process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY = 'x'.repeat(40);
  const { encryptSecret } = await import('../src/lib/secretBox.js');
  connection.accessTokenEncrypted = encryptSecret('access-1', 'x'.repeat(40));
  let sentBody;
  const ok = async (url, init) => { sentBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ id: 'g1', threadId: 't1' }) }; };
  const sent = await sendThroughGmail({ accountId: 'a', from: 'Band <hello@gigworks.io>', to: 'x@y.com', subject: 's', html: 'h' }, { db, fetchImpl: ok });
  assert.deepEqual(sent, { providerMessageId: 'gmail:g1', fromAddress: 'Band <zoe@band.com>' });
  assert.match(Buffer.from(sentBody.raw, 'base64url').toString(), /^From: "Band" <zoe@band.com>/);

  const rejected = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid Credentials' } }) });
  assert.equal(await sendThroughGmail({ accountId: 'a', from: 'Band <hello@gigworks.io>', to: 'x@y.com', subject: 's', html: 'h' }, { db, fetchImpl: rejected }), null);
  assert.equal(updates.at(-1).status, 'needs_reconnect');
});

test('only mail with the account\'s own clients and contractors is imported, and nothing twice', async () => {
  const messages = []; const threads = []; const reminders = [];
  const db = {
    inboxMessage: { findUnique: async ({ where }) => messages.find((m) => m.providerMessageId === where.providerMessageId) || null, create: async ({ data }) => { messages.push(data); return data; } },
    inboxThread: { findFirst: async ({ where }) => threads.find((t) => t.contactEmail === where.contactEmail) || null, create: async ({ data }) => { threads.push(data); return data; }, update: async () => {} },
    client: { findMany: async ({ where }) => (where.email.equals === 'pat@client.com' ? [{ id: 'cl1' }] : []) },
    contractor: { findMany: async () => [] },
    booking: { findMany: async () => [] },
    membership: { findFirst: async () => ({ userId: 'u1' }) }, accountData: { findUnique: async () => null }, reminder: { upsert: async (a) => reminders.push(a) },
  };
  const connection = { accountId: 'a1', googleEmail: 'me@band.com', createdAt: new Date('2026-01-01') };
  const parsed = (contactEmail, id) => ({ providerMessageId: `gmail:${id}`, direction: 'inbound', contactEmail, fromAddress: contactEmail, toAddress: 'me@band.com', subject: 'Hi', internetMessageId: null, body: '<p>x</p>', at: new Date('2026-06-01') });
  assert.equal(await importGmailMessage(connection, parsed('pat@client.com', 'a'), db), 'imported');
  assert.equal(await importGmailMessage(connection, parsed('pat@client.com', 'a'), db), 'duplicate');
  assert.equal(await importGmailMessage(connection, parsed('stranger@spam.com', 'b'), db), 'skipped');
  assert.equal(messages.length, 1);
  assert.equal(threads[0].clientId, 'cl1');
  assert.equal(reminders.length, 1);
});
