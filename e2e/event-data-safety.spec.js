import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Ways an open event used to lose or overwrite work, against the real API and browser.
const API = 'http://127.0.0.1:4100/api';
const STORAGE_STATE = 'test-results/.event-safety-auth.json';
test.use({ storageState: STORAGE_STATE });

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
  await context.storageState({ path: STORAGE_STATE });
  await context.close();
});

let count = 0;
async function makeEvent(page, extra = {}) {
  count += 1;
  const id = `e2e-safety-${Date.now()}-${count}`;
  const response = await page.request.post(`${API}/events`, { data: { id, name: `Safety gig ${count}`, eventType: 'Wedding', eventDate: '2027-03-03', ...extra } });
  expect(response.status(), await response.text()).toBeLessThan(300);
  await page.goto(`/events/${id}`);
  await expect(page.getByTestId('event-form-name-input')).toHaveValue(/Safety gig/);
  return id;
}
const read = async (page, id) => (await (await page.request.get(`${API}/events/${id}`)).json()).event;

test('editing an event keeps a run of show saved from its panel', async ({ page }) => {
  const id = await makeEvent(page);
  await page.getByTestId('event-form-tab-run-of-show').click();
  const panel = page.getByTestId('event-form-run-of-show-panel');
  await panel.getByRole('button', { name: /add (line|item)/i }).first().click();
  await panel.locator('input:not([type=time])').first().fill('First dance');
  await panel.getByRole('button', { name: /save changes/i }).click();
  await expect.poll(async () => (await read(page, id)).schedule.length).toBe(1);
  await panel.getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('event-form-guest-count-input').fill('150');
  await expect.poll(async () => String((await read(page, id)).guestCount)).toBe('150');
  expect((await read(page, id)).schedule).toHaveLength(1);
});

test('editing an open event keeps a payment recorded somewhere else', async ({ page }) => {
  const contractorId = `e2e-safety-player-${Date.now()}`;
  const created = await page.request.post(`${API}/contractors`, { data: { id: contractorId, firstName: 'Pat', lastName: 'Player', email: `${contractorId}@e2e.test`, contractorType1: 'Musician', pricingTiers: [{ id: 't', name: 'Std', price: 400 }] } });
  expect(created.status(), await created.text()).toBeLessThan(300);
  const booking = { contractorId, pricingTierId: 't' };
  const id = await makeEvent(page, { contractorBookings: [booking] });
  await page.request.patch(`${API}/events/${id}`, { data: { contractorBookings: [{ ...booking, paymentStatus: 'paid', paidAmount: 400 }] } });
  await page.getByTestId('event-form-guest-count-input').fill('10');
  await expect.poll(async () => String((await read(page, id)).guestCount)).toBe('10');
  expect((await read(page, id)).contractorBookings[0].paymentStatus).toBe('paid');
});

test('the set list panel asks before discarding unsaved changes', async ({ page }) => {
  await makeEvent(page);
  await page.getByTestId('event-form-tab-set-lists').click();
  const panel = page.getByTestId('event-form-set-lists-panel');
  await panel.getByRole('button', { name: /new set list|add set list|\+ set list/i }).first().click();
  let asked = 0;
  const refuse = (dialog) => { asked += 1; dialog.dismiss(); };
  page.on('dialog', refuse);
  await page.getByTestId('side-panel-close-button').click();
  await page.keyboard.press('Escape');
  await expect.poll(() => asked).toBe(2);
  await expect(panel).toBeVisible();
  page.off('dialog', refuse);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByTestId('side-panel-close-button').click();
  await expect(panel).toBeHidden();
});

test('Escape in the stage plot closes the window on top, not the editor', async ({ page }) => {
  await makeEvent(page);
  await page.getByTestId('event-form-tab-stage-plot').click();
  await page.getByTestId('stageplot-truss-button').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('truss-modal')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('event-form-stage-plot-panel')).toBeVisible();
});

test('leaving straight after typing still saves the change', async ({ page }) => {
  const id = await makeEvent(page);
  await page.getByTestId('event-form-guest-count-input').fill('222');
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect.poll(async () => String((await read(page, id)).guestCount)).toBe('222');
});

test('removing a filled-in row asks first', async ({ page }) => {
  const id = await makeEvent(page, { otherExpenses: [{ id: 'x1', name: 'Van', amount: 100 }] });
  await page.getByTestId('event-form-tab-financials').click();
  await page.getByTestId('event-form-expense-remove-button').click();
  await page.getByTestId('confirm-dialog-cancel-button').click();
  await expect(page.getByTestId('event-form-expense-row')).toHaveCount(1);
  await page.getByTestId('event-form-expense-remove-button').click();
  await page.getByTestId('confirm-dialog-confirm-button').click();
  await expect.poll(async () => (await read(page, id)).otherExpenses.length).toBe(0);
});

test('a sidebar link asks before dropping unsaved set lists', async ({ page }) => {
  await makeEvent(page);
  await page.getByTestId('event-form-tab-set-lists').click();
  const panel = page.getByTestId('event-form-set-lists-panel');
  await panel.getByRole('button', { name: /new set list|add set list|\+ set list/i }).first().click();
  let asked = 0;
  page.on('dialog', (dialog) => { asked += 1; dialog.dismiss(); });
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect.poll(() => asked).toBe(1);
  await expect(panel).toBeVisible();
});
