import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

test('a modal with typed input asks before an accidental dismissal', async ({ page }) => {
  await signIn(page);
  await page.goto('/clients');
  await page.getByTestId('clients-add-button').click();
  const modal = page.getByRole('dialog');

  // Nothing typed yet: a stray click or Escape just closes it.
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();

  await page.getByTestId('clients-add-button').click();
  await page.getByTestId('client-modal-firstname-input').fill('Typed');
  // Clicking the dimmed backdrop and pressing Escape both ask first.
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('modal-discard-prompt')).toBeVisible();
  await page.getByTestId('modal-keep-editing-button').click();
  await expect(page.getByTestId('client-modal-firstname-input')).toHaveValue('Typed');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('modal-discard-prompt')).toBeVisible();
  // Escape again backs out of the question, not the form.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('modal-discard-prompt')).toBeHidden();
  await expect(modal).toBeVisible();

  // Discarding really closes it.
  await page.mouse.click(5, 5);
  await page.getByTestId('modal-discard-button').click();
  await expect(modal).toBeHidden();
});

test('cancelling a new booking that has data asks before throwing it away', async ({ page }) => {
  await signIn(page);
  await page.goto('/bookings/new');
  // Untouched form: Cancel leaves straight away.
  await page.getByTestId('booking-form-cancel-button').click();
  await expect(page).toHaveURL(/\/bookings$/);

  await page.goto('/bookings/new');
  await page.getByTestId('booking-form-guest-count-input').fill('120');
  await page.getByTestId('booking-form-cancel-button').click();
  await expect(page.getByText('Discard this new booking?')).toBeVisible();
  await page.getByTestId('confirm-dialog-cancel-button').click();
  await expect(page).toHaveURL(/\/bookings\/new/);
  await expect(page.getByTestId('booking-form-guest-count-input')).toHaveValue('120');

  await page.getByTestId('booking-form-cancel-button').click();
  await page.getByTestId('confirm-dialog-confirm-button').click();
  await expect(page).toHaveURL(/\/bookings$/);
});

test('scrolling over a focused number field does not change it', async ({ page }) => {
  await signIn(page);
  await page.goto('/bookings/new');
  const guests = page.getByTestId('booking-form-guest-count-input');
  await guests.fill('50');
  await guests.focus();
  await guests.hover();
  await page.mouse.wheel(0, 100);
  await expect(guests).not.toBeFocused();
  await expect(guests).toHaveValue('50');
});
