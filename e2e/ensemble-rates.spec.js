import { test, expect } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

// One ensemble covers every distance: the proposal line has a "Rate for this gig", and the price follows the musicians' own
// rates. What a client is sent never includes the members or their rates.
test('an ensemble on a proposal is priced from its musicians\' rate tier for the gig', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);

  const stamp = Date.now().toString(36);
  const musician = async (suffix, instrument, local, regional, withRegional = true) => {
    const id = `e2e-ens-${stamp}-${suffix}`;
    const tiers = [{ id: `${id}-l`, name: 'Local', price: local }, ...(withRegional ? [{ id: `${id}-r`, name: 'Regional', price: regional }] : [])];
    const res = await page.request.post(`${API}/contractors`, { data: { id, firstName: instrument, lastName: 'Player', email: `${id}@e2e.test`, contractorType1: instrument, pricingTiers: tiers } });
    expect(res.status(), await res.text()).toBeLessThan(300);
    return id;
  };
  const violin = await musician('v', 'Violin', 300, 450);
  const cello = await musician('c', 'Cello', 300, 500);
  const harp = await musician('h', 'Harp', 400, 0, false);
  const groupId = `e2e-ensg-${stamp}`;
  const group = await page.request.post(`${API}/contractor-groups`, { data: { id: groupId, name: `Trio ${stamp}`, contractorIds: [violin, cello, harp], memberTiers: { [violin]: `${violin}-r`, 'not-a-member': 'x' } } });
  expect(group.status(), await group.text()).toBeLessThan(300);

  await page.goto('/bookings/new');
  await page.getByTestId('booking-form-event-name-input').fill('Ensemble rate gig');
  await page.getByTestId('booking-form-event-date-input').fill('2027-01-01');
  await page.getByTestId('booking-form-client-combobox-input').fill('Casey');
  await page.getByTestId('booking-form-client-combobox-option').filter({ hasText: 'Casey' }).click();
  await page.getByTestId('booking-form-submit-button').click();
  await expect(page).toHaveURL(/\/bookings\/(?!new$)[^/]+$/);
  const bookingUrl = page.url();
  await page.goto(`${bookingUrl}?tab=proposal`);
  await page.getByTestId('booking-form-push-to-proposal-button').click();
  await page.getByTestId('booking-form-offering-add-button').filter({ visible: true }).click();
  await page.getByTestId('offering-picker-modal-ensemble-button').click();
  await page.getByTestId('offering-picker-ensemble-option').filter({ hasText: `Trio ${stamp}` }).click();

  const row = page.getByTestId('booking-form-offering-row').filter({ visible: true });
  const amount = row.getByTestId('booking-form-offering-amount-input');
  // The ensemble was saved with the violin on Regional (the rate chosen when the ensemble was made): 450 + 300 + 400.
  const saved = await (await page.request.get(`${API}/contractor-groups/${groupId}`)).json();
  expect(saved.contractorGroup.memberTiers).toEqual({ [violin]: `${violin}-r` });
  await expect(amount).toHaveValue(/1,?150/);
  await expect(row.getByTestId('booking-form-ensemble-rate-select')).toHaveValue('');
  // Everyone back on Local: 300 + 300 + 400.
  await row.getByTestId('booking-form-ensemble-rate-select').selectOption('Local');
  await expect(amount).toHaveValue(/1,?000/);

  // Regional: violin 450 + cello 500; the harp has no Regional rate, so it stays at 400 and is flagged.
  await row.getByTestId('booking-form-ensemble-rate-select').selectOption('Regional');
  await expect(amount).toHaveValue(/1,?350/);
  await expect(row.getByTestId('booking-form-ensemble-rate-notice')).toContainText('Harp');

  // One musician can be moved on their own, which makes the rates "mixed".
  await row.getByTestId('booking-form-ensemble-member-rate-select').first().selectOption({ label: 'Local' });
  await expect(amount).toHaveValue(/1,?200/);
  await expect(row.getByTestId('booking-form-ensemble-rate-select')).toHaveValue('');

  // A hand-typed amount is kept, and the musicians' total is one click away.
  await amount.fill('1000');
  await amount.blur();
  await expect(row.getByTestId('booking-form-ensemble-match-button')).toBeVisible();
  await row.getByTestId('booking-form-ensemble-match-button').click();
  await expect(amount).toHaveValue(/1,?200/);
});
