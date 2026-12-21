import crypto from 'node:crypto';
import { decryptSecret, encryptSecret } from './secretBox.js';
import { inboxHtml, plainEmailHtml } from './inboxContent.js';

// The business connects its own Gmail / Google Workspace mailbox. Two permissions: send mail as them, and read mail so replies
// and conversations with clients and contractors show up in the Inbox. Reading mail is one of Google's "restricted" permissions.
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
// Reading mail is a restricted Google permission that needs a paid security assessment before the public can use it, so it stays
// off (send-only) until GMAIL_READ_ENABLED=true is set.
export const gmailReadEnabled = (env = process.env) => env.GMAIL_READ_ENABLED === 'true';
export const gmailScopes = (env = process.env) => ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send', ...(gmailReadEnabled(env) ? ['https://www.googleapis.com/auth/gmail.readonly'] : [])];

const encryptionSecret = (env = process.env) => env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY || env.QUICKBOOKS_TOKEN_ENCRYPTION_KEY;
const sign = (payload, secret = process.env.SESSION_SECRET) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export const gmailConfigured = (env = process.env) => !!(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET && env.GOOGLE_GMAIL_REDIRECT_URI && encryptionSecret(env));

export function createGmailState({ accountId, userId, nonce, now = Date.now() }, secret) {
  const payload = Buffer.from(JSON.stringify({ accountId, userId, nonce, exp: now + 10 * 60 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}
export function verifyGmailState(state, { userId, now = Date.now() }, secret) {
  const [payload, signature] = String(state || '').split('.');
  const expected = payload ? sign(payload, secret) : '';
  if (!payload || !signature || signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('This Gmail connection link is not valid. Please start again.');
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!decoded.accountId || decoded.userId !== userId || decoded.exp < now) throw new Error('This Gmail connection link has expired. Please start again.');
  return decoded;
}

export function gmailAuthorizationUrl({ state, nonce, loginHint }, env = process.env) {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', env.GOOGLE_CALENDAR_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.GOOGLE_GMAIL_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', gmailScopes(env).join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  if (loginHint) url.searchParams.set('login_hint', loginHint);
  return url.toString();
}

async function tokenRequest(params, { env = process.env, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CALENDAR_CLIENT_ID, client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET, ...params }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || data.error || 'Google authorization failed.');
  return data;
}
export const exchangeGmailCode = (code, options = {}) => tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: (options.env || process.env).GOOGLE_GMAIL_REDIRECT_URI }, options);

export function encryptedGmailTokens(tokens, previousRefresh = null, now = Date.now(), env = process.env) {
  const secret = encryptionSecret(env);
  return { accessTokenEncrypted: encryptSecret(tokens.access_token, secret), refreshTokenEncrypted: tokens.refresh_token ? encryptSecret(tokens.refresh_token, secret) : previousRefresh, accessTokenExpiresAt: new Date(now + Number(tokens.expires_in || 3600) * 1000) };
}

export async function validGmailAccess(connection, options = {}) {
  const env = options.env || process.env;
  const secret = encryptionSecret(env);
  if (connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) return { accessToken: decryptSecret(connection.accessTokenEncrypted, secret), tokenData: null };
  if (!connection.refreshTokenEncrypted) throw Object.assign(new Error('Gmail needs to be reconnected.'), { reconnect: true });
  let tokens;
  try { tokens = await tokenRequest({ refresh_token: decryptSecret(connection.refreshTokenEncrypted, secret), grant_type: 'refresh_token' }, options); } catch (error) {
    throw Object.assign(error, { reconnect: /invalid_grant|revoked|expired/i.test(error.message) });
  }
  return { accessToken: tokens.access_token, tokenData: encryptedGmailTokens(tokens, connection.refreshTokenEncrypted, Date.now(), env) };
}

export async function revokeGmail(connection, { env = process.env, fetchImpl = fetch } = {}) {
  const token = decryptSecret(connection.refreshTokenEncrypted || connection.accessTokenEncrypted, encryptionSecret(env));
  const response = await fetchImpl(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
  if (!response.ok) throw new Error('Google token revocation failed.');
}

async function gmailApi(method, path, accessToken, body, fetchImpl) {
  const response = await fetchImpl(`${API}${path}`, { method, headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message || 'Gmail request failed.'), { status: response.status, reconnect: response.status === 401 });
  return data;
}

// ---- Building the message Gmail sends -----------------------------------------------------------------------------------
const ascii = (value) => /^[\x20-\x7e]*$/.test(value);
const encodeWord = (value) => (ascii(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`);
function address(value) {
  const match = String(value).match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  if (!match) return String(value).trim();
  const name = match[1].replace(/^"|"$/g, '');
  if (!name) return match[2];
  return ascii(name) ? `"${name.replace(/(["\\])/g, '\\$1')}" <${match[2]}>` : `${encodeWord(name)} <${match[2]}>`;
}
const addressList = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean).map(address).join(', ');
const wrap64 = (base64) => base64.replace(/(.{76})/g, '$1\r\n');

// Resend-style attachments ({ content: base64, filename, contentType, inlineContentId }) become a standard MIME message.
export function buildMimeMessage({ from, to, cc, subject, html, replyTo, headers = {}, attachments = [] }) {
  const boundary = () => `gw_${crypto.randomBytes(12).toString('hex')}`;
  const asPart = (block) => `${block.headers.join('\r\n')}\r\n\r\n${block.body}`;
  const multipart = (type, blocks) => {
    const id = boundary();
    return { headers: [`Content-Type: multipart/${type}; boundary="${id}"`], body: `${blocks.map((block) => `--${id}\r\n${asPart(block)}`).join('\r\n')}\r\n--${id}--` };
  };
  const fileBlock = (file, inline) => {
    const name = encodeWord(String(file.filename || 'file').replace(/["\r\n]/g, ''));
    return {
      headers: [
        `Content-Type: ${String(file.contentType || 'application/octet-stream').replace(/[\r\n]/g, '')}; name="${name}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: ${inline ? 'inline' : 'attachment'}; filename="${name}"`,
        ...(inline ? [`Content-ID: <${String(file.inlineContentId).replace(/[<>\r\n]/g, '')}>`] : []),
      ],
      body: wrap64(String(file.content || '')),
    };
  };
  let top = { headers: ['Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64'], body: wrap64(Buffer.from(String(html || ''), 'utf8').toString('base64')) };
  const inline = attachments.filter((file) => file.inlineContentId);
  const regular = attachments.filter((file) => !file.inlineContentId);
  if (inline.length) top = multipart('related', [top, ...inline.map((file) => fileBlock(file, true))]);
  if (regular.length) top = multipart('mixed', [top, ...regular.map((file) => fileBlock(file, false))]);

  const lines = [
    `From: ${address(from)}`,
    `To: ${addressList(to)}`,
    ...(cc?.length ? [`Cc: ${addressList(cc)}`] : []),
    ...(replyTo ? [`Reply-To: ${address(replyTo)}`] : []),
    `Subject: ${encodeWord(String(subject || ''))}`,
    'MIME-Version: 1.0',
    ...Object.entries(headers).filter(([name, value]) => /^[A-Za-z0-9-]+$/.test(name) && !/[\r\n]/.test(String(value))).map(([name, value]) => `${name}: ${value}`),
    ...top.headers,
  ];
  return `${lines.join('\r\n')}\r\n\r\n${top.body}\r\n`;
}

export async function sendViaGmail(accessToken, message, fetchImpl = fetch) {
  const data = await gmailApi('POST', '/messages/send', accessToken, { raw: Buffer.from(message, 'utf8').toString('base64url') }, fetchImpl);
  return { id: data.id, threadId: data.threadId };
}

// ---- Reading mail -----------------------------------------------------------------------------------------------------
const headerOf = (payload, name) => (payload?.headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
const decode = (data) => Buffer.from(String(data || ''), 'base64url').toString('utf8');
function bodyOf(payload) {
  const found = { html: '', text: '' };
  (function walk(node) {
    if (!node) return;
    if (node.mimeType === 'text/html' && node.body?.data && !found.html) found.html = decode(node.body.data);
    else if (node.mimeType === 'text/plain' && node.body?.data && !found.text) found.text = decode(node.body.data);
    (node.parts || []).forEach(walk);
  })(payload);
  return found.html ? inboxHtml(found.html) : plainEmailHtml(found.text.slice(0, 200000));
}
const emailIn = (value) => (String(value).match(/<([^<>]+)>/)?.[1] || String(value).split(',')[0]).trim().toLowerCase();

export function parseGmailMessage(message, ownEmail) {
  const from = headerOf(message.payload, 'From');
  const to = headerOf(message.payload, 'To');
  const fromEmail = emailIn(from);
  const outbound = fromEmail === String(ownEmail).toLowerCase();
  return {
    providerMessageId: `gmail:${message.id}`,
    direction: outbound ? 'outbound' : 'inbound',
    contactEmail: outbound ? emailIn(to) : fromEmail,
    fromAddress: from.slice(0, 500), toAddress: to.slice(0, 500),
    subject: (headerOf(message.payload, 'Subject') || '(no subject)').slice(0, 500),
    internetMessageId: headerOf(message.payload, 'Message-ID') || headerOf(message.payload, 'Message-Id') || null,
    body: bodyOf(message.payload),
    at: new Date(Number(message.internalDate) || Date.now()),
    labels: message.labelIds || [],
  };
}

export async function listRecentGmail(accessToken, { afterSeconds, max = 100 }, fetchImpl = fetch) {
  const list = await gmailApi('GET', `/messages?${new URLSearchParams({ q: `after:${afterSeconds} -in:spam -in:trash -in:drafts -category:promotions -category:social -category:forums`, maxResults: String(max) })}`, accessToken, null, fetchImpl);
  return (list.messages || []).map((m) => m.id);
}
export const getGmailMessage = (accessToken, id, fetchImpl = fetch) => gmailApi('GET', `/messages/${encodeURIComponent(id)}?format=full`, accessToken, null, fetchImpl);
