import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Settlement and close out, against the real API and browser.
const API = 'http://127.0.0.1:4100/api';

test('a gig can be settled, closed and reopened', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const name = `Settlement gig ${Date.now()}`;
  const created = await page.request.post(`${API}/events`, { data: { id: `e2e-settle-${Date.now()}`, name, eventDate: '2027-03-04' } });
  expect(created.status(), await created.text()).toBeLessThan(300);
  await page.goto('/settlements');
  await page.getByRole('textbox', { name: 'Search' }).fill(name);
  await page.getByTestId('settlements-row').first().click();
  await expect(page.getByTestId('settlement-page')).toBeVisible();
  await page.getByTestId('settlement-bandfee-input').fill('2000');
  await page.getByTestId('settlement-rate-input').fill('10');
  await page.getByTestId('settlement-save-button').click();
  await expect(page.getByTestId('settlement-save-button')).toBeDisabled();
  await expect(page.getByTestId('settlement-net')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByTestId('settlement-pdf-button').click();
  expect((await download).suggestedFilename()).toMatch(/Settlement\.pdf$/);

  await page.getByTestId('settlement-close-button').click();
  await page.getByTestId('confirm-dialog-confirm-button').click();
  await expect(page.getByTestId('settlement-closed-banner')).toBeVisible();
  await expect(page.getByTestId('settlement-rate-input')).toBeDisabled();
  await page.getByTestId('settlement-reopen-button').click();
  await page.getByTestId('confirm-dialog-confirm-button').click();
  await expect(page.getByTestId('settlement-closed-banner')).toBeHidden();
});
