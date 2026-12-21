import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

// A contractor can subscribe their own calendar to the gigs on their link. The feed shows only their gigs, carries no money,
// and cannot answer a gig (that stays a button on the page).
test('a contractor can subscribe a calendar to their gigs link', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const stamp = Date.now().toString(36);
  const contractorId = `e2e-feed-${stamp}`;
  const created = await page.request.post(`${API}/contractors`, { data: { id: contractorId, firstName: 'Fiona', lastName: 'Feed', email: `${contractorId}@e2e.test`, contractorType1: 'Violin', pricingTiers: [{ id: `${contractorId}-t`, name: 'Std', price: 777 }] } });
  expect(created.status(), await created.text()).toBeLessThan(300);
  const eventId = `e2e-feed-gig-${stamp}`;
  const event = await page.request.post(`${API}/events`, { data: { id: eventId, name: `Feed gig ${stamp}`, eventType: 'Wedding', eventDate: '2027-04-10', startTime: '18:00', endTime: '22:00', contractorBookings: [{ contractorId, pricingTierId: `${contractorId}-t`, startTime: '17:30', endTime: '22:00' }] } });
  expect(event.status(), await event.text()).toBeLessThan(300);
  const other = await page.request.post(`${API}/events`, { data: { id: `${eventId}-other`, name: `Someone else's gig ${stamp}`, eventType: 'Wedding', eventDate: '2027-04-11' } });
  expect(other.status(), await other.text()).toBeLessThan(300);

  const link = await (await page.request.get(`${API}/contractors/${contractorId}/calendar-link`)).json();
  const token = link.publicToken || link.token || new URL(link.calendarLink).pathname.split('/').pop();

  // The feed is public (no sign-in), lists only this contractor's gig, and has no money in it.
  const feed = await page.context().browser().newContext().then((ctx) => ctx.request.get(`${API}/contractor-calendar/${token}/feed.ics`));
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toContain('text/calendar');
  const body = await feed.text();
  expect(body).toContain(`SUMMARY:Tentative: Feed gig ${stamp}`);
  expect(body).toContain('DTSTART:20270410T173000');
  expect(body).not.toContain("Someone else");
  expect(body).not.toContain('777');
  expect((await page.request.get(`${API}/contractor-calendar/not-a-real-token/feed.ics`)).status()).toBe(404);

  // The gigs page offers the subscription.
  await page.goto(`/gigs/${token}`);
  await expect(page.getByTestId('contractor-calendar-subscribe')).toBeVisible();
  const google = await page.getByTestId('contractor-calendar-add-google').getAttribute('href');
  expect(google).toContain('calendar.google.com/calendar/r?cid=webcal');
  expect(decodeURIComponent(google)).toContain(`/contractor-calendar/${token}/feed.ics`);
  expect(await page.getByTestId('contractor-calendar-add-apple').getAttribute('href')).toMatch(/^webcal:\/\//);

  // Connecting Google is only offered when the server has Google set up; here it does not, and nothing breaks.
  const status = await (await page.request.get(`${API}/contractor-calendar/${token}/google`)).json();
  expect(status.google).toMatchObject({ configured: false, connected: false });
  expect((await page.request.post(`${API}/contractor-calendar/${token}/google/connect-url`)).status()).toBe(503);
  await expect(page.getByTestId('contractor-google-connect')).toHaveCount(0);

  // A returning, unsigned or stale Google callback lands back on the gigs page with a plain message, and connects nothing.
  const bad = await page.request.get(`${API}/contractor-calendar/google/callback?code=x&state=nope`, { maxRedirects: 0 });
  expect(bad.status()).toBe(302);
  await page.goto(`/gigs/${token}?google=error&message=${encodeURIComponent('Google connection was cancelled.')}`);
  await expect(page.getByTestId('contractor-google-message')).toContainText('cancelled');
  await expect(page).toHaveURL(new RegExp(`/gigs/${token}$`));
});

test('when Google is set up, the gigs page offers to connect and shows when it last updated', async ({ page }) => {
  let state = { configured: true, connected: false, needsReconnect: false, lastSyncedAt: null, lastError: null };
  await page.route('**/contractor-calendar/*/google', async (route) => {
    if (route.request().method() === 'DELETE') { state = { ...state, connected: false }; return route.fulfill({ json: { google: state } }); }
    return route.fulfill({ json: { google: state } });
  });
  await page.route('**/contractor-calendar/*/google/sync', (route) => { state = { ...state, lastSyncedAt: '2027-01-01T12:00:00Z' }; return route.fulfill({ json: { google: state } }); });
  await page.route('**/contractor-calendar/*', (route) => (route.request().url().includes('/google') || route.request().url().includes('feed') || route.request().url().includes('manifest') ? route.fallback() : route.fulfill({ json: { contractor: { firstName: 'Fiona' }, businessInfo: { name: 'Acme' }, gigs: [] } })));

  await page.goto('/gigs/sometoken');
  await expect(page.getByTestId('contractor-google-connect-button')).toBeVisible();
  state = { ...state, connected: true, lastSyncedAt: '2027-01-01T12:00:00Z' };
  await page.reload();
  await expect(page.getByTestId('contractor-google-connect')).toContainText('Connected to your Google Calendar');
  await page.getByTestId('contractor-google-sync').click();
  await page.getByTestId('contractor-google-disconnect').click();
  await expect(page.getByTestId('contractor-google-connect-button')).toBeVisible();
  await expect(page.getByTestId('contractor-google-message')).toContainText('Disconnected');
});
