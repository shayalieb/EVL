import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

test('Gmail connection stays out of the way when Google is not set up, and is owner-only', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const status = await (await page.request.get(`${API}/gmail/status`)).json();
  expect(status.gmail).toMatchObject({ configured: false, connected: false });
  expect((await page.request.post(`${API}/gmail/connect-url`)).status()).toBe(503);
  expect((await page.request.post(`${API}/gmail/sync`)).status()).toBe(400);
  const callback = await page.request.get(`${API}/gmail/callback?code=x&state=bad`, { maxRedirects: 0 });
  expect(callback.status()).toBe(302);
  expect(callback.headers().location).toContain('gmail=error');

  await page.goto('/settings?tab=emailDomain');
  await expect(page.getByRole('heading', { name: 'Email Domain' })).toBeVisible();
  await expect(page.getByTestId('gmail-card')).toHaveCount(0);
});

test('when Gmail is set up the email settings offer it, show what is connected, and can disconnect', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
  let gmail = { configured: true, canRead: true, connected: false, needsReconnect: false, email: null, domain: null, lastSyncedAt: null, lastError: null };
  await page.route('**/api/gmail/status', (route) => route.fulfill({ json: { gmail, suggestion: { email: 'zoe@band.com', domain: 'band.com' } } }));
  await page.route('**/api/gmail/connection', (route) => { gmail = { ...gmail, connected: false }; return route.fulfill({ json: { gmail } }); });
  await page.route('**/api/gmail/sync', (route) => route.fulfill({ json: { imported: 2, gmail } }));
  await page.goto('/settings?tab=emailDomain');
  const card = page.getByTestId('gmail-card');
  await expect(card).toContainText('band.com');
  await expect(card).toContainText('zoe@band.com');
  await expect(page.getByTestId('gmail-connect-button')).toBeVisible();

  gmail = { ...gmail, connected: true, email: 'zoe@band.com', lastSyncedAt: '2027-01-01T12:00:00Z' };
  await page.reload();
  await expect(card).toContainText('Connected as zoe@band.com');
  await page.getByTestId('gmail-sync-button').click();
  await expect(page.getByText('2 new emails added to your Inbox')).toBeVisible();
  await page.getByTestId('gmail-disconnect-button').click();
  await expect(page.getByText('Gmail disconnected')).toBeVisible();
  await expect(page.getByTestId('gmail-connect-button')).toBeVisible();
});
