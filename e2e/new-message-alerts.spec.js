import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

test('new incoming email: alert, bell list, tab title and a link that opens the booking email', async ({ page }) => {
  await signIn(page);
  const bookingId = `alert-booking-${Date.now()}`;
  const cookies = await page.context().cookies();
  const csrf = decodeURIComponent(cookies.find((c) => c.name === 'csrf_token')?.value || '');
  expect((await page.context().request.post('http://127.0.0.1:4100/api/bookings', { data: { id: bookingId, eventName: 'Alert Gala', clientId: 'e2e-client' }, headers: { 'X-CSRF-Token': csrf } })).ok()).toBeTruthy();

  let summary = { unreadCount: 0, latest: [] };
  await page.route('**/api/inbox/summary*', (route) => route.fulfill({ json: summary }));
  await page.route(`**/api/record-email/booking/${bookingId}*`, (route) => route.fulfill({ json: { canSend: true, repliesTracked: true, hasMore: false, defaultSubject: 'Alert Gala', threads: [], suggestions: [], messages: [{ id: 'm1', threadId: 't1', direction: 'inbound', subject: 'Date question', body: '<p>Can we move it?</p>', fromAddress: 'casey@example.test', toAddress: 'hello@x.test', ccAddresses: [], deliveryStatus: 'received', readAt: new Date().toISOString(), createdAt: new Date().toISOString(), attachments: [] }] } }));

  const firstCheck = page.waitForResponse('**/api/inbox/summary*');
  await page.goto('/home');
  await firstCheck;
  await page.waitForTimeout(300);
  await expect(page.getByTestId('new-message-alert')).toHaveCount(0);

  // A message arrives while the app is open.
  summary = { unreadCount: 1, latest: [{ threadId: 't1', messageId: 'm1', channel: 'email', from: 'casey@example.test', subject: 'Date question', preview: 'Can we move it?', at: new Date().toISOString(), unread: 1, label: 'Booking · Alert Gala', link: `/bookings/${bookingId}?panel=email` }] };
  await page.evaluate(() => window.dispatchEvent(new Event('inbox-changed')));
  const alert = page.getByTestId('new-message-alert');
  await expect(alert).toContainText('New email from casey@example.test');
  await expect(alert).toContainText('Booking · Alert Gala');
  await expect.poll(() => page.title()).toMatch(/^\(1\) /);

  // The same message never alerts twice.
  await page.evaluate(() => window.dispatchEvent(new Event('inbox-changed')));
  await expect(alert).toHaveCount(1);

  // The bell lists it too.
  await page.getByTestId('reminders-bell-button').click();
  await expect(page.getByTestId('bell-new-message')).toContainText('Date question');
  await page.keyboard.press('Escape');

  // Opening it lands on the booking with the email drawer already open.
  await alert.getByRole('link', { name: /Open/ }).click();
  await expect(page).toHaveURL(new RegExp(`/bookings/${bookingId}$`));
  await expect(page.getByTestId('booking-email-drawer')).toBeVisible();
  await expect(page.getByTestId('booking-email-message')).toContainText('Can we move it?');
});
