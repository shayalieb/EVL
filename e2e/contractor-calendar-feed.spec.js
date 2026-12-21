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
});
