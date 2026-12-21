import crypto from 'node:crypto';
import { decryptSecret, encryptSecret } from './secretBox.js';
import { gigTimes } from './contractorCalendarFeed.js';

// A contractor connects their own Google Calendar from their gigs link. GigWorks asks for the narrowest access that works:
// it may create and manage only calendars it made itself (one, called "GigWorks gigs"), plus read the account's time zone.
// It cannot see the contractor's other calendars or events.
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API_URL = 'https://www.googleapis.com/calendar/v3';
export const CONTRACTOR_GOOGLE_SCOPES = ['https://www.googleapis.com/auth/calendar.app.created', 'https://www.googleapis.com/auth/calendar.settings.readonly'];

const encryptionSecret = (env = process.env) => env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY || env.QUICKBOOKS_TOKEN_ENCRYPTION_KEY;
const sign = (payload, secret = process.env.SESSION_SECRET) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export function contractorGoogleConfigured(env = process.env) {
  return !!(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET && env.GOOGLE_CONTRACTOR_CALENDAR_REDIRECT_URI && encryptionSecret(env));
}

// The state travels through Google and back, so it is signed and short-lived, and says which link it was started from.
export function createContractorGoogleState({ token, now = Date.now() }, secret) {
  const payload = Buffer.from(JSON.stringify({ token, nonce: crypto.randomBytes(12).toString('hex'), exp: now + 10 * 60 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}
export function verifyContractorGoogleState(state, { now = Date.now() } = {}, secret) {
  const [payload, signature] = String(state || '').split('.');
  const expected = payload ? sign(payload, secret) : '';
  if (!payload || !signature || signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('This Google connection link is not valid. Please start again.');
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!decoded.token || decoded.exp < now) throw new Error('This Google connection link has expired. Please start again.');
  return decoded;
}

export function contractorGoogleAuthorizationUrl({ state }, env = process.env) {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', env.GOOGLE_CALENDAR_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.GOOGLE_CONTRACTOR_CALENDAR_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', CONTRACTOR_GOOGLE_SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);
  return url.toString();
}

async function tokenRequest(params, { env = process.env, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CALENDAR_CLIENT_ID, client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET, ...params }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || 'Google authorization failed.');
  return data;
}
export const exchangeContractorGoogleCode = (code, options = {}) => tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: (options.env || process.env).GOOGLE_CONTRACTOR_CALENDAR_REDIRECT_URI }, options);

export function encryptedTokens(tokens, previousRefresh = null, now = Date.now(), env = process.env) {
  const secret = encryptionSecret(env);
  return { accessTokenEncrypted: encryptSecret(tokens.access_token, secret), refreshTokenEncrypted: tokens.refresh_token ? encryptSecret(tokens.refresh_token, secret) : previousRefresh, accessTokenExpiresAt: new Date(now + Number(tokens.expires_in || 3600) * 1000) };
}

export async function validAccess(connection, options = {}) {
  const env = options.env || process.env;
  const secret = encryptionSecret(env);
  if (connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) return { accessToken: decryptSecret(connection.accessTokenEncrypted, secret), tokenData: null };
  if (!connection.refreshTokenEncrypted) throw new Error('Google needs to be reconnected.');
  const tokens = await tokenRequest({ refresh_token: decryptSecret(connection.refreshTokenEncrypted, secret), grant_type: 'refresh_token' }, options);
  return { accessToken: tokens.access_token, tokenData: encryptedTokens(tokens, connection.refreshTokenEncrypted, Date.now(), env) };
}

export async function revokeContractorGoogle(connection, { env = process.env, fetchImpl = fetch } = {}) {
  const token = decryptSecret(connection.refreshTokenEncrypted || connection.accessTokenEncrypted, encryptionSecret(env));
  const response = await fetchImpl(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
  if (!response.ok) throw new Error('Google token revocation failed.');
}

async function api(method, path, accessToken, body, fetchImpl) {
  const response = await fetchImpl(`${API_URL}${path}`, { method, headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, data };
}
const fail = (result, fallback) => new Error(result.data?.error?.message || fallback);

export async function userTimeZone(accessToken, fetchImpl = fetch) {
  const result = await api('GET', '/users/me/settings/timezone', accessToken, null, fetchImpl);
  return result.ok && result.data?.value ? String(result.data.value) : 'UTC';
}

// Make "GigWorks gigs" once; if the contractor deleted it, make it again.
export async function ensureGigCalendar(accessToken, { calendarId, timeZone, businessName }, fetchImpl = fetch) {
  if (calendarId) {
    const existing = await api('GET', `/calendars/${encodeURIComponent(calendarId)}`, accessToken, null, fetchImpl);
    if (existing.ok) return { calendarId, timeZone: existing.data.timeZone || timeZone };
  }
  const zone = timeZone || await userTimeZone(accessToken, fetchImpl);
  const created = await api('POST', '/calendars', accessToken, { summary: `${businessName || 'GigWorks'} gigs`, description: 'Gigs shared with you through GigWorks. Updated automatically.', timeZone: zone }, fetchImpl);
  if (!created.ok || !created.data.id) throw fail(created, 'Could not create the calendar in Google.');
  return { calendarId: created.data.id, timeZone: created.data.timeZone || zone };
}

// Google event ids must be 5-1024 characters of a-v and 0-9. The same gig always maps to the same id, so a changed gig is an
// update and never a duplicate.
export const googleEventId = (linkId, eventId) => `gw${crypto.createHash('sha256').update(`${linkId}:${eventId}`).digest('hex').slice(0, 40)}`;

const dashDate = (key) => `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`;
const dashDateTime = (key) => `${dashDate(key)}T${key.slice(9, 11)}:${key.slice(11, 13)}:${key.slice(13, 15)}`;

export function gigToGoogleEvent(gig, { linkId, token, frontendUrl, timeZone }) {
  const times = gigTimes(gig);
  if (!times) return null;
  const tentative = gig.bucket === 'tentative';
  const pageUrl = `${frontendUrl}/gigs/${token}`;
  const venue = gig.venue || {};
  const location = [venue.name, venue.address, [venue.city, venue.state].filter(Boolean).join(', '), venue.zipCode].filter(Boolean).join(', ');
  return {
    id: googleEventId(linkId, gig.id),
    summary: `${tentative ? 'Tentative: ' : ''}${gig.name || 'Gig'}`,
    ...(location ? { location } : {}),
    description: [tentative ? 'Not confirmed yet. Open your gigs page to accept or decline.' : '', gig.callTime ? `Call time: ${gig.callTime}` : '', `Your gigs page: ${pageUrl}`].filter(Boolean).join('\n'),
    start: times.allDay ? { date: dashDate(times.start) } : { dateTime: dashDateTime(times.start), timeZone },
    end: times.allDay ? { date: dashDate(times.end) } : { dateTime: dashDateTime(times.end), timeZone },
    status: tentative ? 'tentative' : 'confirmed',
    transparency: tentative ? 'transparent' : 'opaque',
    source: { title: 'GigWorks', url: pageUrl },
  };
}

// Write the gigs into the calendar (insert, or update when it already exists) and remove the ones that no longer apply.
export async function syncGigsToGoogle({ accessToken, calendarId, timeZone, gigs, previousIds = [], linkId, token, frontendUrl }, fetchImpl = fetch) {
  const events = gigs.map((gig) => gigToGoogleEvent(gig, { linkId, token, frontendUrl, timeZone })).filter(Boolean);
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  for (const event of events) {
    // eslint-disable-next-line no-await-in-loop
    let result = await api('POST', base, accessToken, event, fetchImpl);
    if (result.status === 409) {
      // eslint-disable-next-line no-await-in-loop
      result = await api('PUT', `${base}/${event.id}`, accessToken, event, fetchImpl);
    }
    if (!result.ok) throw fail(result, 'Could not write a gig to Google Calendar.');
  }
  const keep = new Set(events.map((event) => event.id));
  for (const id of previousIds.filter((previous) => !keep.has(previous))) {
    // eslint-disable-next-line no-await-in-loop
    const result = await api('DELETE', `${base}/${id}`, accessToken, null, fetchImpl);
    if (!result.ok && result.status !== 404 && result.status !== 410) throw fail(result, 'Could not remove a gig from Google Calendar.');
  }
  return { ids: [...keep], written: events.length };
}
