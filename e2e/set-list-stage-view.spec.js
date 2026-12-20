import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Stage plot feature, end to end. These run against the real API (port 4100)
// and a real browser. Autosave uploads a canvas thumbnail, so run the server
// with CI=1 (the same as CI does) unless real file storage is configured —
// see the thumbnail branch in server/src/routes/stagePlots.js.
const API = 'http://127.0.0.1:4100/api';

// Sign in once per file and reuse the session: dozens of UI logins in a
// minute trip the auth rate limiter and make later tests land on /auth.
const STORAGE_STATE = 'test-results/.set-list-auth.json';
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

async function signIn(page) {
  await page.goto('/home');
  await expect(page).toHaveURL(/\/home$/);
}

let eventCounter = 0;
async function createEvent(page, name = 'Stage Plot Gig') {
  eventCounter += 1;
  const id = `e2e-stageplot-${Date.now().toString(36)}-${eventCounter}`;
  const res = await page.request.post(`${API}/events`, { data: { id, name: `${name} ${eventCounter}`, eventDate: '2027-03-03' } });
  expect(res.status(), await res.text()).toBeLessThan(300);
  return id;
}

test('stage view shows the set list large, with charts saved for when the signal drops', async ({ page, context, browserName }) => {
  await signIn(page);
  const eventId = await createEvent(page, 'Set List Gig');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==', 'base64');
  // File storage is not available in tests, so the chart is served here.
  await page.route('**/api/documents/chart-1/preview', (route) => route.fulfill({ contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': new URL(page.url()).origin, 'access-control-allow-credentials': 'true' } }));
  const song = (id, songTitle, extra = {}) => ({ id, songTitle, description: '', link: '', ...extra });
  const saved = await page.request.patch(`${API}/events/${eventId}`, { data: { setLists: [{ id: 'sl1', name: 'Set 1', items: [song('a', 'September'), song('b', 'Valerie')] }] } });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  // A saved attachment needs a stored file, so the chart is added to the event as it loads.
  await page.route(`**/api/events/${eventId}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    Object.assign((body.event || body).setLists[0].items[0], { documentId: 'chart-1', documentName: 'chart.png', documentContentType: 'image/png' });
    return route.fulfill({ response, json: body });
  });
  await page.goto(`/events/${eventId}/set-lists`);

  await page.getByTestId('setlist-stage-view-button').click();
  const view = page.getByTestId('setlist-stage-view');
  await expect(view.getByTestId('setlist-stage-song')).toHaveCount(2);
  await expect(view.getByTestId('setlist-stage-chart-status')).toContainText('Chart downloaded', { timeout: 15000 });
  await view.getByTestId('setlist-stage-next').click();
  await expect(view.getByTestId('setlist-stage-song').nth(1)).toHaveAttribute('aria-current', 'true');

  // Playwright's WebKit offline mode also blocks in-memory (blob:) images, which a real lost signal does not.
  if (browserName !== 'webkit') await context.setOffline(true);
  await view.getByTestId('setlist-stage-chart-button').click();
  const chart = view.getByTestId('setlist-stage-chart').locator('img');
  await expect(chart).toBeVisible();
  await expect.poll(() => chart.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await context.setOffline(false);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
});
