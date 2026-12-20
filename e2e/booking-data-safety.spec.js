import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { PrismaClient } from '../server/node_modules/@prisma/client/index.js';
import { E2E } from '../server/scripts/seedE2e.js';

// Ways a booking could lose data or record money wrongly.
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

let count = 0;
async function makeBooking(page, extra = {}) {
  const id = `e2e-safety-${Date.now()}-${count += 1}`;
  const response = await page.request.post(`${API}/bookings`, { data: { id, eventName: `Safety booking ${id}`, eventType: 'Wedding', eventDate: '2027-03-03', ...extra } });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return id;
}
const read = (id) => db.booking.findUnique({ where: { id } });
const accountId = async () => (await db.booking.findUnique({ where: { id: E2E.signedBookingId } })).accountId;

async function open(page, id, tab = '') {
  await page.goto(`/bookings/${id}${tab}`);
  await expect(page.getByTestId('booking-form-submit-button')).toBeVisible();
}

test('autosave keeps changes made elsewhere, and leaving at once keeps the last edit', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page, { depositAmount: 500, history: [{ id: 'hist-first', at: '2026-01-01T00:00:00.000Z', type: 'created' }] });
  await open(page, id);
  await expect(page.getByTestId('booking-form-cancel-button')).toHaveCount(0);
  await page.request.patch(`${API}/bookings/${id}`, { data: { depositPaid: true, guestCount: '300' } });
  await page.getByTestId('booking-form-notes-textarea').fill('call the client');
  await expect.poll(async () => (await read(id)).notes).toBe('call the client');
  expect(await read(id)).toMatchObject({ depositPaid: true, guestCount: '300' });
  await expect(page.getByTestId('booking-form-guest-count-input')).toHaveValue('300');

  await page.getByTestId('booking-form-notes-textarea').fill('typed then left');
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect.poll(async () => (await read(id)).notes).toBe('typed then left');
  // Saving an edit, and then completing from the list, keeps the earlier history.
  await page.goto('/bookings');
  await page.getByTestId('bookings-search-input').fill((await read(id)).eventName);
  await expect(page.getByTestId('booking-row')).toHaveCount(1);
  await page.getByTestId('booking-row-complete-button').click();
  await expect.poll(async () => (await read(id)).completedAt).toBeTruthy();
  expect((await read(id)).history.map((entry) => entry.type)).toEqual(expect.arrayContaining(['created', 'completed']));
});

test('repeated requests record a payment once and make one event', async ({ page, context }) => {
  await signIn(page);
  const account = await accountId();
  const bookingId = await makeBooking(page);
  const invoice = await db.invoice.create({ data: { accountId: account, bookingId, snapshot: { lineItems: [{ name: 'x', amount: 700 }] }, status: 'sent', acceptPayment: false, recipientEmail: 'client@e2e.test', ownerEmail: E2E.email, sentAt: new Date() } });
  const pay = () => page.request.post(`${API}/invoices/${invoice.id}/mark-payment`, { data: { status: 'paid' } });
  for (const response of await Promise.all([pay(), pay(), pay()])) expect(response.status()).toBe(200);
  const ledger = await db.financialTransaction.findMany({ where: { invoiceId: invoice.id } });
  expect(ledger.map((entry) => entry.amountCents)).toEqual([70000]);

  // Marking it unpaid asks first.
  await open(page, bookingId, '?tab=invoices');
  await page.getByTestId('booking-form-invoice-mark-open-button').click();
  await expect(page.getByText('Mark this invoice as unpaid?')).toBeVisible();
  await page.getByTestId('confirm-dialog-cancel-button').click();
  expect((await db.invoice.findUnique({ where: { id: invoice.id } })).status).toBe('paid');

  const signed = await makeBooking(page);
  await db.contract.create({ data: { accountId: account, bookingId: signed, status: 'fully_signed', snapshot: { booking: { eventType: 'Wedding', eventDate: '2027-03-03' }, lineItems: [{ name: 'x', amount: 900 }], offerings: [] }, recipientEmail: 'client@e2e.test', ownerEmail: E2E.email } });
  const other = await context.newPage();
  const before = await db.event.count({ where: { accountId: account } });
  await Promise.all([page.goto(`/bookings/${signed}`), other.goto(`/bookings/${signed}`)]);
  await expect.poll(async () => (await read(signed)).convertedEventId).toBeTruthy();
  await expect(page.getByTestId('booking-form-view-event-button')).toBeVisible();
  await expect(other.getByTestId('booking-form-view-event-button')).toBeVisible({ timeout: 20000 });
  expect(await db.event.count({ where: { accountId: account } })).toBe(before + 1);
});

test('a client signature creates the event without anyone opening the booking', async ({ page }) => {
  await signIn(page);
  const account = await accountId();
  const id = await makeBooking(page);
  const token = `sign-${id}`;
  await db.contract.create({ data: { accountId: account, bookingId: id, status: 'partially_signed', ownerSignedAt: new Date(), ownerSignatureName: 'Browser Owner', snapshot: { booking: { eventType: 'Wedding', eventDate: '2027-03-03' }, lineItems: [], offerings: [] }, recipientEmail: 'client@e2e.test', ownerEmail: E2E.email, clientTokenHash: createHash('sha256').update(token).digest('hex') } });
  const signature = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const response = await page.request.post(`${API}/contract-sign/${token}/submit`, { data: { signatureName: 'Casey Client', signatureImage: signature, consentAccepted: true, email: 'client@e2e.test' } });
  expect(response.status(), await response.text()).toBe(200);
  const { convertedEventId } = await read(id);
  expect(convertedEventId).toBeTruthy();
  expect((await db.event.findUnique({ where: { id: convertedEventId } })).eventDate).toBe('2027-03-03');
});

test('unsent invoice and contract edits warn before they are lost', async ({ page }) => {
  await signIn(page);
  for (const [id, tab, field] of [
    [E2E.signedBookingId, 'invoices', 'booking-form-invoice-memo-textarea'],
    [await makeBooking(page, { proposal: { offerings: [], sections: [] } }), 'contract', 'booking-form-contract-title-input'],
  ]) {
    await open(page, id, `?tab=${tab}`);
    await page.getByTestId(field).fill('A long custom entry');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('link', { name: /Home/ }).first().click();
    await expect(page.getByTestId(field)).toHaveValue('A long custom entry');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('link', { name: /Home/ }).first().click();
    await expect(page).toHaveURL(/\/home$/);
  }
});

test('a stale invoice draft is refused', async ({ page }) => {
  await signIn(page);
  const bookingId = await makeBooking(page);
  const draft = await db.invoice.create({ data: { accountId: await accountId(), bookingId, snapshot: { lineItems: [] }, status: 'draft', recipientEmail: 'client@e2e.test', ownerEmail: E2E.email } });
  const save = (memo) => page.request.patch(`${API}/invoices/${draft.id}`, { data: { memo, expectedUpdatedAt: draft.updatedAt.toISOString() } });
  expect((await save('first')).status()).toBe(200);
  expect((await save('second')).status()).toBe(409);
});

test('a deleted booking can be restored, on a phone', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page);
  const name = (await read(id)).eventName;
  await page.request.patch(`${API}/bookings/${id}`, { data: { deletedAt: new Date().toISOString() } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/bookings');
  await page.getByTestId('tabs-tab-deleted-button').click();
  await page.getByTestId('bookings-search-input').fill(name);
  const restore = page.getByTestId('booking-row-restore-button');
  await expect(restore).toHaveCount(1);
  await expect(restore).toBeInViewport({ ratio: 1 });
  await restore.click();
  await expect.poll(async () => (await read(id)).deletedAt).toBeNull();
  await open(page, id);
  await expect(page.getByTestId('booking-form-submit-button')).toBeInViewport({ ratio: 1 });
});

test('someone who can only view bookings can read one', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page, { notes: 'Ring the bell', depositAmount: 4321 });
  const { userId } = await db.membership.findFirst({ where: { accountId: await accountId() } });
  const membership = await db.membership.findFirst({ where: { userId } });
  await db.membership.update({ where: { id: membership.id }, data: { role: 'member', permissions: { ...membership.permissions, manageBookings: false, viewBookings: true } } });
  try {
    await page.goto(`/bookings/${id}`);
    await expect(page.getByTestId('booking-view-page')).toBeVisible();
    await expect(page.getByText('Ring the bell')).toBeVisible();
    await expect(page.getByText('4321')).toHaveCount(0);
  } finally {
    await db.membership.update({ where: { id: membership.id }, data: { role: membership.role, permissions: membership.permissions } });
  }
});

test('the invoice form waits for existing invoices, so typing is never overwritten', async ({ page }) => {
  await signIn(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/\/api\/.*invoices/i, async (route) => { if (route.request().method() === 'GET') await held; await route.continue(); });
  await open(page, E2E.signedBookingId, '?tab=invoices');
  const memo = page.getByTestId('booking-form-invoice-memo-textarea');
  await expect(page.getByTestId('booking-form-invoices-loading')).toBeVisible();
  await expect(memo).toHaveCount(0);
  release();
  await expect(memo).toHaveValue(/Event services/);
  await memo.fill('A long custom entry');
  await page.waitForLoadState('networkidle');
  await expect(memo).toHaveValue('A long custom entry');
});
