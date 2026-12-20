import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}
async function send(page, method, path, data) {
  const cookies = await page.context().cookies();
  const csrf = decodeURIComponent(cookies.find((c) => c.name === 'csrf_token')?.value || '');
  const res = await page.context().request.fetch(`${API}${path}`, { method, data, headers: { 'X-CSRF-Token': csrf } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return res.json();
}

// One sign-in and one account, in order: the AI allowance is per account.
test('AI features fill, draft and check, and leave saving and sending to the person', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const stamp = Date.now().toString(36);

  await test.step('an inquiry fills a new booking without saving it', async () => {
    await page.goto('/bookings/new');
    await page.getByTestId('booking-inquiry-toggle').click();
    await page.getByTestId('booking-inquiry-text').fill('Hi, we are Nina Alvarez and would like a trio on June 12.');
    await page.getByTestId('booking-inquiry-read').click();
    await expect(page.getByTestId('booking-inquiry-paste')).toContainText('Filled from the inquiry');
    await expect(page.locator('input[value="Alvarez Anniversary"]')).toBeVisible();
  });

  const eventId = `ai-event-${stamp}`;
  await send(page, 'POST', '/events', { id: eventId, name: 'AI Gala', eventDate: '2027-08-20', startTime: '18:00', endTime: '22:00', clientId: 'e2e-client' });

  await test.step('the home page lists what needs attention and can say where to start', async () => {
    await page.goto('/home');
    await expect(page.getByTestId('home-briefing')).toBeVisible();
    await page.getByTestId('home-briefing-summarize').click();
    await expect(page.getByTestId('home-briefing-summary')).toContainText('unsigned contract');
  });

  await test.step('a run of show is drafted but not saved', async () => {
    await page.goto(`/events/${eventId}/run-of-show`);
    await page.getByTestId('run-of-show-ai-build-button').click();
    await expect(page.locator('input[value="Load in"]')).toBeVisible();
    await expect(page.getByTestId('run-of-show-save-button')).toBeEnabled();
    expect((await send(page, 'GET', `/events/${eventId}`)).event.schedule || []).toHaveLength(0);
    page.once('dialog', (dialog) => dialog.accept());
  });

  await test.step('a set list is built from the library', async () => {
    const items = ['September', 'Valerie'].map((songTitle, i) => ({ id: `s${i}-${stamp}`, songTitle, description: '', link: '' }));
    await send(page, 'POST', '/set-list-library', { id: `lib-${stamp}`, name: 'Standards', items });
    await page.goto(`/events/${eventId}/set-lists`);
    await page.getByTestId('setlist-ai-build-button').click();
    await page.getByTestId('setlist-ai-build-confirm').click();
    await expect(page.locator('input[value="Dinner set"]')).toBeVisible();
    await expect(page.locator('input[value="Valerie"]')).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
  });

  await test.step('a settlement gets a second look', async () => {
    await page.goto(`/settlements/${eventId}`);
    await page.getByTestId('settlement-ai-check').click();
    await expect(page.getByTestId('settlement-ai-findings')).toContainText('travel expense');
  });

  await test.step('availability is checked from the event', async () => {
    await page.goto(`/events/${eventId}`);
    await page.getByTestId('event-form-tab-contractors').click();
    await page.getByTestId('event-staffing-check').click();
    await expect(page.getByTestId('event-staffing')).toContainText(/Free that day|No one else/);
  });

  await test.step('a reply is drafted into the composer and not sent', async () => {
    let sent = false;
    await page.route('**/api/record-email/event/*/send', (route) => { sent = true; return route.abort(); });
    await page.goto(`/events/${eventId}`);
    await page.getByTestId('event-email-button').click();
    await page.getByTestId('event-email-compose').click();
    await page.getByTestId('event-email-ai-draft').click();
    await expect(page.getByTestId('event-email-editor')).toContainText('Thanks for your note.');
    expect(sent).toBe(false);
  });
});
