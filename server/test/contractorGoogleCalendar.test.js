import test from 'node:test';
import assert from 'node:assert/strict';
import { contractorGoogleAuthorizationUrl, contractorGoogleConfigured, createContractorGoogleState, ensureGigCalendar, googleEventId, gigToGoogleEvent, syncGigsToGoogle, verifyContractorGoogleState } from '../src/lib/contractorGoogleCalendar.js';

const env = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 'secret', GOOGLE_CONTRACTOR_CALENDAR_REDIRECT_URI: 'https://api.example.com/api/contractor-calendar/google/callback', GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY: 'x'.repeat(40) };
const gig = (extra = {}) => ({ id: 'e1', name: 'Wedding', eventDate: '2027-03-05', startTime: '18:00', endTime: '23:00', bucket: 'confirmed', venue: { name: 'Hall', city: 'Austin', state: 'TX' }, ...extra });
const ctx = { linkId: 'L1', token: 'tok', frontendUrl: 'https://app.example.com', timeZone: 'America/Chicago' };

// A stand-in for Google: records calls, and answers from a small in-memory calendar.
function fakeGoogle({ existing = [], calendarExists = true } = {}) {
  const calls = [];
  const events = new Set(existing);
  const fetchImpl = async (url, init = {}) => {
    const method = init.method || 'GET';
    const path = new URL(url).pathname.replace('/calendar/v3', '');
    calls.push({ method, path, body: init.body ? JSON.parse(init.body) : null });
    const reply = (status, data = {}) => ({ ok: status < 300, status, json: async () => data });
    if (method === 'GET' && path === '/users/me/settings/timezone') return reply(200, { value: 'America/Chicago' });
    if (method === 'GET' && path.startsWith('/calendars/')) return calendarExists ? reply(200, { timeZone: 'America/Chicago' }) : reply(404);
    if (method === 'POST' && path === '/calendars') return reply(200, { id: 'cal-new', timeZone: 'America/Chicago' });
    const id = path.split('/').pop();
    if (method === 'POST') { const body = JSON.parse(init.body); if (events.has(body.id)) return reply(409); events.add(body.id); return reply(200, body); }
    if (method === 'PUT') return reply(200);
    if (method === 'DELETE') return events.delete(id) ? reply(204) : reply(404);
    return reply(500);
  };
  return { fetchImpl, calls, events };
}

test('it asks only for the narrow calendar permissions and checks its configuration', () => {
  assert.equal(contractorGoogleConfigured(env), true);
  assert.equal(contractorGoogleConfigured({ ...env, GOOGLE_CONTRACTOR_CALENDAR_REDIRECT_URI: '' }), false);
  const url = new URL(contractorGoogleAuthorizationUrl({ state: 's' }, env));
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.settings.readonly');
  assert.equal(url.searchParams.get('access_type'), 'offline');
});

test('the connection state is signed, tied to a link and expires', () => {
  const state = createContractorGoogleState({ token: 'tok' }, 'secret');
  assert.equal(verifyContractorGoogleState(state, {}, 'secret').token, 'tok');
  assert.throws(() => verifyContractorGoogleState(`${state}x`, {}, 'secret'), /not valid/);
  assert.throws(() => verifyContractorGoogleState(state, {}, 'other'), /not valid/);
  assert.throws(() => verifyContractorGoogleState(state, { now: Date.now() + 11 * 60 * 1000 }, 'secret'), /expired/);
});

test('a gig becomes a Google event with a stable id, its own time zone, and no money', () => {
  const event = gigToGoogleEvent(gig({ amount: 900 }), ctx);
  assert.match(event.id, /^gw[0-9a-f]{40}$/);
  assert.equal(event.id, googleEventId('L1', 'e1'));
  assert.deepEqual(event.start, { dateTime: '2027-03-05T18:00:00', timeZone: 'America/Chicago' });
  assert.equal(event.status, 'confirmed');
  assert.doesNotMatch(JSON.stringify(event), /900/);
  const tentative = gigToGoogleEvent(gig({ bucket: 'tentative', startTime: '' }), ctx);
  assert.equal(tentative.summary, 'Tentative: Wedding');
  assert.deepEqual(tentative.start, { date: '2027-03-05' });
  assert.equal(gigToGoogleEvent(gig({ eventDate: '' }), ctx), null);
});

test('syncing inserts new gigs, updates ones already there, and removes gigs that no longer apply', async () => {
  const google = fakeGoogle({ existing: [googleEventId('L1', 'e2')] });
  const result = await syncGigsToGoogle({ accessToken: 'a', calendarId: 'cal', timeZone: 'America/Chicago', gigs: [gig({ id: 'e1' }), gig({ id: 'e2' })], previousIds: [googleEventId('L1', 'e2'), googleEventId('L1', 'gone')], ...ctx }, google.fetchImpl);
  const methods = google.calls.map((call) => call.method);
  assert.deepEqual(methods, ['POST', 'POST', 'PUT', 'DELETE']); // e1 inserted, e2 conflicts then updates, 'gone' removed
  assert.deepEqual(result.ids.sort(), [googleEventId('L1', 'e1'), googleEventId('L1', 'e2')].sort());
});

test('a calendar the contractor deleted is created again, using their own time zone', async () => {
  const google = fakeGoogle({ calendarExists: false });
  const calendar = await ensureGigCalendar('a', { calendarId: 'old', businessName: 'Acme' }, google.fetchImpl);
  assert.equal(calendar.calendarId, 'cal-new');
  assert.equal(google.calls.find((call) => call.path === '/calendars').body.timeZone, 'America/Chicago');
  assert.equal(google.calls.find((call) => call.path === '/calendars').body.summary, 'Acme gigs');
});
