import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';
import { prisma } from '../server/src/lib/prisma.js';

// A plain in-app link (no ?groupId=) is simulated with history.pushState, which is what
// react-router does for <Link to="/bookings">.
async function goInApp(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

test.describe('agency group selection sticks across the app', () => {
  let accountId;
  let originalTier;
  let groupId;

  test.beforeAll(async () => {
    const account = await prisma.account.findFirst({ where: { memberships: { some: { user: { email: E2E.email } } } } });
    accountId = account.id;
    originalTier = account.planTier;
    await prisma.account.update({ where: { id: accountId }, data: { planTier: 'agency' } });
    groupId = (await prisma.agencyGroup.create({ data: { accountId, name: 'Sticky Group' } })).id;
    await prisma.agencyGroup.create({ data: { accountId, name: 'Other Group' } });
  });

  test.afterAll(async () => {
    await prisma.agencyGroup.deleteMany({ where: { accountId } });
    await prisma.account.update({ where: { id: accountId }, data: { planTier: originalTier } });
  });

  test('stays selected through plain links, then clears only when All groups is chosen', async ({ page }) => {
    await page.goto('/auth');
    await page.getByTestId('auth-signin-email-input').fill(E2E.email);
    await page.getByTestId('auth-signin-password-input').fill(E2E.password);
    await page.getByTestId('auth-signin-submit-button').click();
    await expect(page).toHaveURL(/\/home/);

    const select = page.locator('select').filter({ has: page.locator('option', { hasText: 'Sticky Group' }) }).first();
    await select.selectOption(groupId);
    await expect(page).toHaveURL(new RegExp(`groupId=${groupId}`));

    // Away to an unscoped page and back by a plain link with no groupId.
    await goInApp(page, '/clients');
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
    await expect(select).toHaveValue(groupId);
    for (const path of ['/bookings', '/events', '/financials', '/home']) {
      await goInApp(page, path);
      await expect(page).toHaveURL(new RegExp(`${path}\\?.*groupId=${groupId}`));
      await expect(select).toHaveValue(groupId);
    }

    // A new booking opened by a plain link carries the group into its form.
    await goInApp(page, '/bookings/new');
    await expect(page).toHaveURL(new RegExp(`groupId=${groupId}`));
    await expect(page.getByTestId('booking-form-event-name-input')).toBeVisible();
    await expect(page.locator('select').filter({ has: page.locator('option', { hasText: 'Sticky Group' }) }).last()).toHaveValue(groupId);

    // Choosing All groups is the one thing that clears it.
    await goInApp(page, '/bookings');
    await select.selectOption('');
    await expect(page).not.toHaveURL(/groupId=/);
    await goInApp(page, '/events');
    await goInApp(page, '/bookings');
    await expect(page).not.toHaveURL(/groupId=/);
    await expect(select).toHaveValue('');
  });
});
