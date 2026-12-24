import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

// The sidebar leads with a short list; the rest sits in three folders that open on demand, remember their state,
// and open by themselves when you are on one of their pages.
test('the sidebar shows a short list, with the rest in folders that remember being open', async ({ page }) => {
  await signIn(page);
  const nav = page.locator('#primary-navigation');
  for (const name of ['Home', 'Bookings', 'Events', 'Inbox', 'Reminders', 'Help', 'Settings']) await expect(nav.getByRole('link', { name })).toBeVisible();
  for (const name of ['Financials', 'Clients', 'Venues', 'Contractors', 'Offerings']) await expect(nav.getByRole('link', { name, exact: true })).toHaveCount(0);

  const money = page.getByTestId('nav-folder-money');
  await expect(money).toHaveAttribute('aria-expanded', 'false');
  await money.click();
  await expect(money).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Financials' })).toBeVisible();

  // It stays open after a reload, and closes again on request.
  await page.reload();
  await expect(page.getByTestId('nav-folder-money')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('nav-folder-money').click();
  await expect(nav.getByRole('link', { name: 'Financials' })).toHaveCount(0);

  // Going straight to a page inside a closed folder opens that folder.
  await page.goto('/clients');
  await expect(page.getByTestId('nav-folder-people')).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Clients', exact: true })).toBeVisible();
});

// A getting-started list on Home ticks off the first jobs from what the account really has, and can be hidden for good.
test('Home shows a getting-started list that reflects real progress and can be hidden', async ({ page }) => {
  // The shared test account may have done every job by now, so report a known state: bookings done, email not.
  await page.route('**/api/dashboard*', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.dashboard.setup = { bookings: 3, contractsSent: 0, invoices: 0, emailConnected: false };
    body.dashboard.isFreshAccount = false;
    await route.fulfill({ response, json: body });
  });
  await signIn(page);
  const list = page.getByTestId('getting-started-checklist');
  await expect(list).toBeVisible();
  await expect(page.getByTestId('getting-started-step-booking')).toHaveAttribute('data-done', 'true');
  const open = page.locator('[data-testid^="getting-started-step-"][data-done="false"]');
  expect(await open.count()).toBeGreaterThan(0);
  await open.first().getByRole('button').click();
  await expect(page).not.toHaveURL(/\/home$/);
  await page.goto('/home');
  await page.getByTestId('getting-started-dismiss').click();
  await expect(list).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('getting-started-checklist')).toHaveCount(0);
});
