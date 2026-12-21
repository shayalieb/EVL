import { expect, test } from '@playwright/test';
import { PrismaClient } from '../server/node_modules/@prisma/client/index.js';
import { E2E } from '../server/scripts/seedE2e.js';

// Losing the connection must be announced once, in plain words, and must not cost anyone what they typed.
const API = 'http://127.0.0.1:4100/api';
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

test('going offline shows one notice, keeps what was typed, and clears when the connection returns', async ({ page, context }) => {
  await signIn(page);
  const id = `e2e-offline-${Date.now()}`;
  expect((await page.request.post(`${API}/bookings`, { data: { id, eventName: 'Offline booking', eventType: 'Wedding', eventDate: '2027-05-05' } })).status()).toBeLessThan(300);
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId('booking-form-submit-button')).toBeVisible();
  await expect(page.getByTestId('network-banner')).toHaveCount(0);

  await context.setOffline(true);
  await expect(page.getByTestId('network-banner')).toContainText("You're offline");
  await page.getByTestId('booking-form-notes-textarea').fill('typed with no connection');
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('booking-form-notes-textarea')).toHaveValue('typed with no connection');
  expect(await page.locator('body').innerText()).not.toMatch(/Failed to fetch|Load failed|NetworkError/i);
  await expect(page.getByTestId('network-banner')).toHaveCount(1);

  await context.setOffline(false);
  await expect(page.getByTestId('network-banner')).toHaveCount(0);
  await expect(page.getByTestId('network-back-online')).toBeVisible();
  await expect(page.getByTestId('network-back-online')).toHaveCount(0, { timeout: 8000 });
  // The typed text reaches the server without being typed again.
  await expect.poll(async () => (await db.booking.findUnique({ where: { id } })).notes, { timeout: 30_000 }).toBe('typed with no connection');
});

test('when the server cannot be reached, the notice says so and goes away on its own', async ({ page }) => {
  await signIn(page);
  let down = true;
  await page.route(/\/api\//, (route) => (down ? route.abort('connectionrefused') : route.continue()));
  await page.goto('/bookings');
  await expect(page.getByTestId('network-banner')).toContainText("Can't reach GigWorks");
  down = false;
  await expect(page.getByTestId('network-banner')).toHaveCount(0, { timeout: 15_000 });
});
