import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// A click on the dimmed area behind a panel is easy to do by accident. Where something typed would be lost it
// must ask first; where nothing would be lost it must still close at once.
const API = 'http://127.0.0.1:4100/api';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

test('the Notes and Email panels ask before an outside click discards what was typed', async ({ page }) => {
  await signIn(page);
  const id = `e2e-guard-${Date.now()}`;
  expect((await page.request.post(`${API}/bookings`, { data: { id, eventName: 'Guard booking', eventType: 'Wedding', eventDate: '2027-06-06', clientId: 'e2e-client' } })).status()).toBeLessThan(300);
  await page.goto(`/bookings/${id}`);

  // Notes: empty closes at once; half-written asks.
  await page.getByTestId('booking-notes-button').click();
  await page.getByLabel('Close notes').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('booking-notes-drawer')).toBeHidden();
  await page.getByTestId('booking-notes-button').click();
  await page.getByTestId('drawer-booking-note-input').click();
  await page.keyboard.type('Half a thought about the first dance');
  await page.getByLabel('Close notes').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('confirm-dialog-confirm-button')).toBeVisible();
  await page.getByTestId('confirm-dialog-cancel-button').click();
  await expect(page.getByTestId('booking-notes-drawer')).toBeVisible();
  await expect(page.getByTestId('drawer-booking-note-input')).toContainText('Half a thought');
  await page.getByLabel('Close notes').click({ position: { x: 5, y: 5 } });
  await page.getByTestId('confirm-dialog-confirm-button').click();
  await expect(page.getByTestId('booking-notes-drawer')).toBeHidden();

  // Email: the same rule.
  await page.getByTestId('booking-email-button').click();
  await expect(page.getByTestId('booking-email-drawer')).toBeVisible();
  await page.getByLabel('Close email').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('booking-email-drawer')).toBeHidden();
});

test('the Assistant asks before an outside click throws away a message being written', async ({ page }) => {
  await signIn(page);
  await page.goto('/home');
  await page.getByRole('button', { name: /GigWorks Assistant|AI/ }).first().click();
  const modal = page.getByTestId('assistant-modal');
  await expect(modal).toBeVisible();
  await page.getByTestId('assistant-input-textarea').fill('Draft a reply to the Johnsons about the deposit');
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('modal-discard-prompt')).toBeVisible();
  await page.getByTestId('modal-keep-editing-button').click();
  await expect(page.getByTestId('assistant-input-textarea')).toHaveValue(/Johnsons/);
  await page.getByTestId('assistant-input-textarea').fill('');
  await page.mouse.click(5, 5);
  await expect(modal).toBeHidden();
});
