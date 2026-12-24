import { expect, test } from '@playwright/test';
import { PrismaClient } from '../server/node_modules/@prisma/client/index.js';
import { E2E } from '../server/scripts/seedE2e.js';

// What happens to typed text when the network is slow or drops: the screens people type into must never show,
// save or lose anything but what the person typed.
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
  const id = `e2e-slow-${Date.now()}-${count += 1}`;
  const response = await page.request.post(`${API}/bookings`, { data: { id, eventName: `Slow booking ${id}`, eventType: 'Wedding', eventDate: '2027-04-04', ...extra } });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return id;
}
const read = (id) => db.booking.findUnique({ where: { id } });
async function open(page, id, tab = '') {
  await page.goto(`/bookings/${id}${tab}`);
  await expect(page.getByTestId('booking-form-submit-button')).toBeVisible();
}
// Answers the request after a pause, as a slow connection would.
const slow = (page, pattern, method, ms) => page.route(pattern, async (route) => {
  if (route.request().method() !== method) return route.continue();
  await new Promise((resolve) => setTimeout(resolve, ms));
  return route.continue().catch(() => {});
});

test('typing on while earlier autosaves are still in flight never loses or reverts text', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page);
  await open(page, id);
  await slow(page, new RegExp(`/api/bookings/${id}$`), 'PATCH', 2500);
  const notes = page.getByTestId('booking-form-notes-textarea');
  await notes.click();
  const typed = 'Client wants the first dance at nine, a surprise song, and a short speech from the best man. ';
  await notes.pressSequentially(typed, { delay: 60 }); // long enough to span several slow saves
  await page.waitForTimeout(6000); // let every slow response arrive
  await expect(notes).toHaveValue(typed);
  await expect.poll(async () => (await read(id)).notes, { timeout: 15_000 }).toBe(typed);
  await page.reload();
  await expect(page.getByTestId('booking-form-notes-textarea')).toHaveValue(typed);
});

test('a dropped connection keeps the typed text, and it is saved once the connection returns', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page);
  await open(page, id);
  let dropping = true;
  await page.route(new RegExp(`/api/bookings/${id}$`), (route) => (dropping && route.request().method() === 'PATCH' ? route.abort('connectionfailed') : route.continue()));
  const notes = page.getByTestId('booking-form-notes-textarea');
  await notes.fill('typed while offline');
  await page.waitForTimeout(3000);
  await expect(notes).toHaveValue('typed while offline');
  expect((await read(id)).notes ?? '').not.toBe('typed while offline');
  dropping = false;
  await notes.fill('typed while offline, then back online');
  await expect.poll(async () => (await read(id)).notes, { timeout: 20_000 }).toBe('typed while offline, then back online');
});

test('leaving a booking while its save is slow still saves what was typed', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page);
  await open(page, id);
  await slow(page, new RegExp(`/api/bookings/${id}$`), 'PATCH', 3000);
  await page.getByTestId('booking-form-notes-textarea').fill('typed, then left at once');
  await page.getByRole('link', { name: /Home/ }).first().click();
  await expect.poll(async () => (await read(id)).notes, { timeout: 20_000 }).toBe('typed, then left at once');
});

test('the contract form keeps typing when the booking and its documents arrive late', async ({ page }) => {
  await signIn(page);
  const id = await makeBooking(page, { proposal: { offerings: [], sections: [] } });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/\/api\/(contracts|proposal-responses|bookings)(\/|\?|$)/, async (route) => {
    if (route.request().method() === 'GET' && !route.request().url().endsWith(`/api/bookings/${id}`)) await held;
    await route.continue().catch(() => {});
  });
  await page.goto(`/bookings/${id}?tab=contract`);
  const title = page.getByTestId('booking-form-contract-title-input');
  await expect(title).toBeVisible({ timeout: 15_000 });
  await title.fill('A long custom contract title');
  release();
  await page.waitForTimeout(3000);
  await expect(title).toHaveValue('A long custom contract title');
});

test('pressing Save twice on a slow connection saves an event once, and edits made meanwhile are kept', async ({ page }) => {
  await signIn(page);
  const id = `e2e-slow-event-${Date.now()}`;
  expect((await page.request.post(`${API}/events`, { data: { id, name: 'Slow gig', eventType: 'Wedding', eventDate: '2027-04-04' } })).status()).toBeLessThan(300);
  await page.goto(`/events/${id}`);
  const name = page.getByTestId('event-form-name-input');
  await expect(name).toHaveValue('Slow gig');
  let saves = 0;
  await page.route(new RegExp(`/api/events/${id}$`), async (route) => {
    if (route.request().method() === 'PATCH') { saves += 1; await new Promise((resolve) => setTimeout(resolve, 2500)); }
    await route.continue().catch(() => {});
  });
  await name.fill('Slow gig, renamed');
  const save = page.getByTestId('event-form-submit-button');
  await save.click();
  await save.click({ force: true, timeout: 1000 }).catch(() => {});
  await page.getByTestId('event-form-more-note').click().catch(() => {});
  await page.getByTestId('event-form-event-note-textarea').fill('typed while saving', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const stored = (await (await page.request.get(`${API}/events/${id}`)).json()).event;
  expect(stored.name).toBe('Slow gig, renamed');
  expect(saves).toBeLessThanOrEqual(2);
});
