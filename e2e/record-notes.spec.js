import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

// Sends an API call as the signed-in user, with the CSRF header the app itself adds.
async function post(page, path, data) {
  const cookies = await page.context().cookies();
  const csrf = decodeURIComponent(cookies.find((c) => c.name === 'csrf_token')?.value || '');
  const res = await page.context().request.post(`http://127.0.0.1:4100${path}`, { data, headers: { 'X-CSRF-Token': csrf } });
  return res;
}

test('notes: rich text on a booking show up on its event, and a drawer makes them one click away', async ({ page }) => {
  await signIn(page);
  const stamp = Date.now();
  const bookingId = `notes-booking-${stamp}`;
  const eventId = `notes-event-${stamp}`;
  expect((await post(page, '/api/events', { id: eventId, name: 'Notes Gala', clientId: 'e2e-client' })).ok()).toBeTruthy();
  expect((await post(page, '/api/bookings', { id: bookingId, eventName: 'Notes Gala', clientId: 'e2e-client', convertedEventId: eventId })).ok()).toBeTruthy();

  // Write a rich note on the booking.
  await page.goto(`/bookings/${bookingId}`);
  await page.getByTestId('booking-notes-button').click();
  const editor = page.getByTestId('drawer-booking-note-input');
  await editor.click();
  await page.keyboard.type('Client wants a live band');
  await page.getByTestId('rich-text-toolbar-bullets-button').click();
  await page.keyboard.type('First dance at 9pm');
  await page.getByTestId('drawer-booking-note-type').selectOption('decision');
  await page.getByTestId('drawer-booking-note-add').click();
  const item = page.getByTestId('drawer-booking-note-item');
  await expect(item).toHaveCount(1);
  await expect(item.locator('ul li')).toContainText('First dance at 9pm');
  await expect(page.getByTestId('booking-notes-count')).toHaveText(/\d+/);
  await page.getByTestId('booking-notes-close').click();

  // The event sees that note, labelled and linked back to the booking.
  await page.goto(`/events/${eventId}`);
  await expect(page.getByTestId('event-notes-count')).toBeVisible();
  await page.getByTestId('event-notes-button').click();
  const group = page.getByTestId('drawer-event-related-group').filter({ hasText: 'Booking' });
  await expect(group).toContainText('Client wants a live band');
  await expect(group.getByRole('link', { name: /Notes Gala/ })).toHaveAttribute('href', `/bookings/${bookingId}`);

  // The event can add its own note; scope tabs separate the two.
  await page.getByTestId('drawer-event-note-input').click();
  await page.keyboard.type('Load-in at 3pm');
  await page.getByTestId('drawer-event-note-add').click();
  await expect(page.getByTestId('drawer-event-note-item')).toHaveCount(1);
  await page.getByRole('tab', { name: 'From booking' }).click();
  await expect(page.getByTestId('drawer-event-note-item')).toHaveCount(0);
  await expect(page.getByTestId('drawer-event-related-note')).toHaveCount(1);
});

test('notes: contractor notes can be written and a script in a note is neutralised', async ({ page }) => {
  await signIn(page);
  const contractorId = `notes-contractor-${Date.now()}`;
  expect((await post(page, '/api/contractors', { id: contractorId, firstName: 'Nora', lastName: 'Notes', email: 'nora.notes@example.test', contractorType1: 'DJ' })).ok()).toBeTruthy();
  const posted = await post(page, '/api/notes', { type: 'contractor', id: contractorId, bodyHtml: '<b>Needs parking</b><img src=x onerror="window.__xss=1"><script>window.__xss=1</script>' });
  expect(posted.status()).toBe(201);
  await page.goto(`/contractors?open=${contractorId}`);
  await expect(page.getByTestId('contractor-note-item')).toContainText('Needs parking');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await page.getByTestId('contractor-note-input').click();
  await page.keyboard.type('Prefers Venmo');
  await page.getByTestId('contractor-note-add').click();
  await expect(page.getByTestId('contractor-note-item')).toHaveCount(2);
});
