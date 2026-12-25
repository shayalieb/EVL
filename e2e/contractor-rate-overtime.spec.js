import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

// In an event's contractor list, Edit always shows which rate a musician is booked at, and what overtime could add.
test('the contractor edit panel shows the rate and the potential overtime, even before any overtime exists', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const stamp = Date.now().toString(36);
  const make = async (key, first, tiers) => {
    const id = `e2e-rate-${key}-${stamp}`;
    const res = await page.request.post(`${API}/contractors`, { data: { id, firstName: first, lastName: 'Rate', email: `${id}@e2e.test`, contractorType1: 'Drums', pricingTiers: tiers.map((t, i) => ({ id: `${id}-t${i}`, ...t })) } });
    expect(res.status(), await res.text()).toBeLessThan(300);
    return id;
  };
  const single = await make('single', 'Solo', [{ name: 'Standard', price: 700 }]);
  const ot = await make('ot', 'Overtime', [{ name: 'Full band', price: 1200, includedHours: 4, overtimeRate: 150 }, { name: 'Duo', price: 800 }]);
  const eventId = `e2e-rate-event-${stamp}`;
  const created = await page.request.post(`${API}/events`, { data: { id: eventId, name: `Rate gig ${stamp}`, eventType: 'Wedding', eventDate: '2027-08-08', contractorBookings: [
    { contractorId: single, pricingTierId: `${single}-t0` },
    { contractorId: ot, pricingTierId: `${ot}-t0` },
  ] } });
  expect(created.status(), await created.text()).toBeLessThan(300);

  await page.goto(`/events/${eventId}`);
  await page.getByRole('tab', { name: /Contractors/ }).click();
  const rows = page.getByTestId('contractor-picker-row');
  const singleRow = rows.filter({ hasText: 'Solo Rate' });
  const otRow = rows.filter({ hasText: 'Overtime Rate' });

  await singleRow.getByTestId('contractor-picker-row-details-button').click();
  await expect(singleRow.getByTestId('contractor-picker-row-rate-readonly')).toContainText('Standard');
  await expect(singleRow.getByTestId('contractor-picker-row-rate-readonly')).toContainText('$700.00');
  await expect(singleRow.getByTestId('contractor-picker-row-overtime-note')).toContainText('No overtime is set');

  await otRow.getByTestId('contractor-picker-row-details-button').click();
  await expect(otRow.getByTestId('contractor-picker-row-tier-select')).toContainText('Full band · $1,200.00');
  const note = otRow.getByTestId('contractor-picker-row-overtime-note');
  await expect(note).toContainText('includes 4 hrs, then $150.00/hr');
  await expect(note).toContainText('Set a start and end time');
  await otRow.getByTestId('contractor-picker-row-start-time-input').fill('17:00');
  await otRow.getByTestId('contractor-picker-row-end-time-input').fill('23:00');
  await expect(note).toContainText('2.0 hrs over = +$300.00');
});
