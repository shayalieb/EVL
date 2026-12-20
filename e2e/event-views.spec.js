import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// The events list and event page on a phone, and getting a deleted event back.
const API = 'http://127.0.0.1:4100/api';

test('a deleted event can be restored, and the phone layouts fit the screen', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const id = `e2e-views-${Date.now()}`;
  const name = `Deleted gig ${Date.now()}`;
  const created = await page.request.post(`${API}/events`, { data: { id, name, eventType: 'Wedding', eventDate: '2027-03-03' } });
  expect(created.status(), await created.text()).toBeLessThan(300);
  await page.request.patch(`${API}/events/${id}`, { data: { deletedAt: new Date().toISOString() } });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/events');
  await page.getByTestId('tabs-tab-deleted-button').click();
  await page.getByTestId('events-search-input').fill(name);
  const restore = page.getByTestId('event-row-undelete-button');
  await expect(restore).toHaveCount(1);
  await expect(restore).toBeInViewport({ ratio: 1 });
  await restore.click();
  await page.getByTestId('tabs-tab-list-button').click();
  await expect(page.getByTestId('event-row-delete-button')).toBeInViewport({ ratio: 1 });

  await page.getByTestId('event-row-name-link').click();
  await expect(page.getByTestId('event-form-submit-button')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('event-form-status-select')).toBeVisible();
  // An existing event saves itself, so it has no Cancel or Save as Draft.
  await expect(page.getByTestId('event-form-save-draft-button')).toHaveCount(0);
  await expect(page.getByTestId('event-form-cancel-button')).toHaveCount(0);
});
