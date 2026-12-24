import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Stage plot feature, end to end. These run against the real API (port 4100)
// and a real browser. Autosave uploads a canvas thumbnail, so run the server
// with CI=1 (the same as CI does) unless real file storage is configured —
// see the thumbnail branch in server/src/routes/stagePlots.js.
const API = 'http://127.0.0.1:4100/api';

// Sign in once per file and reuse the session: dozens of UI logins in a
// minute trip the auth rate limiter and make later tests land on /auth.
const STORAGE_STATE = 'test-results/.stage-plot-auth.json';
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

async function getPlot(page, eventId) {
  const res = await page.request.get(`${API}/stage-plots/${eventId}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).stagePlot;
}

async function openEditor(page, eventId, { keepSetupCard = false } = {}) {
  await page.goto(`/events/${eventId}/stage-plot`);
  await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
  // Most tests are about the editor itself, so they accept the default stage like a user who skips the picker.
  if (!keepSetupCard) await page.getByTestId('stage-setup-skip-button').click();
}

// The page is split into tabs; the tests that work on a list or checklist switch to its tab first.
async function showTab(page, id) {
  await page.getByTestId(`stageplot-tab-${id}`).click();
}

async function menuItem(page, menuId, itemId) {
  await page.getByTestId(menuId).click();
  await page.getByTestId(itemId).click();
}

async function placeVocalMic(page, position = { x: 300, y: 180 }) {
  await page.getByTestId('stageplot-icon-vocal-mic').click();
  const canvas = page.locator('canvas').last();
  await canvas.click({ position });
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  return canvas;
}

// The canvas fits the stage to the window, so a placed icon snaps to the grid at a zoom the test does not control:
// click around where it was placed until it is selected (the Duplicate button is enabled only with a selection).
async function selectPlacedMic(page, canvas, around = { x: 300, y: 180 }) {
  const duplicate = page.getByTestId('stageplot-duplicate-button');
  for (let radius = 0; radius <= 60; radius += 12) {
    for (const [dx, dy] of radius === 0 ? [[0, 0]] : [[radius, 0], [-radius, 0], [0, radius], [0, -radius], [radius, radius], [-radius, -radius], [radius, -radius], [-radius, radius]]) {
      await canvas.click({ position: { x: around.x + dx, y: around.y + dy } });
      if (await duplicate.isEnabled()) return;
    }
  }
  throw new Error('Could not select the placed icon');
}

async function waitForAutosave(page) {
  await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved', { timeout: 15_000 });
}

async function elementCount(page, eventId) {
  const plot = await getPlot(page, eventId);
  return plot.pages.reduce((total, p) => total + (p.scene?.elements?.length || 0), 0);
}

test.describe('stage plot editor', () => {
  test('opening an event creates a plot with one empty page', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await expect(page.getByTestId('stageplot-page-tab')).toHaveCount(1);
    await showTab(page, 'production');
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(0);
    await showTab(page, 'backline');
    await expect(page.getByTestId('stageplot-backline-row')).toHaveCount(0);
    const plot = await getPlot(page, eventId);
    expect(plot.pages).toHaveLength(1);
    expect(plot.pages[0].name).toBe('Page 1');
  });

  test('placing an icon autosaves and survives a reload', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await placeVocalMic(page);
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(1);

    await page.reload();
    await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
    expect(await elementCount(page, eventId)).toBe(1);
    // Reloading must not trigger another save loop: status stays Saved.
    await page.waitForTimeout(2600);
    await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
  });

  test('reloading an untouched editor never rewrites the page (no autosave loop)', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await placeVocalMic(page);
    await waitForAutosave(page);
    await page.reload();
    await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
    const before = (await getPlot(page, eventId)).pages[0].updatedAt;
    await page.waitForTimeout(4500);
    const after = (await getPlot(page, eventId)).pages[0].updatedAt;
    expect(after).toBe(before);
  });

  test('undo and redo revert and restore placed icons', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await placeVocalMic(page);
    await waitForAutosave(page);
    await expect(page.getByTestId('stageplot-undo-button')).toBeEnabled();

    await page.getByTestId('stageplot-undo-button').click();
    await expect(page.getByTestId('stageplot-redo-button')).toBeEnabled();
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(0);

    await page.getByTestId('stageplot-redo-button').click();
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(1);
  });

  test('size and rotation edits persist, and reset size restores the default', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await expect(page.getByTestId('stageplot-size-inspector')).toBeVisible();
    await page.getByTestId('stageplot-selected-size-input').fill('120');
    await page.getByTestId('stageplot-selected-rotation-input').fill('45');
    await waitForAutosave(page);
    let el = (await getPlot(page, eventId)).pages[0].scene.elements[0];
    expect(el.width).toBe(120);
    expect(el.rotation).toBe(45);

    await page.getByTestId('stageplot-reset-size-button').click();
    await waitForAutosave(page);
    el = (await getPlot(page, eventId)).pages[0].scene.elements[0];
    expect(el.width).not.toBe(120);
  });

  test('duplicate, rotate buttons and delete selected change the scene', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);

    await page.getByTestId('stageplot-duplicate-button').click();
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(2);

    await page.getByTestId('stageplot-rotate-right-button').click();
    await waitForAutosave(page);
    const rotated = (await getPlot(page, eventId)).pages[0].scene.elements.some((e) => e.rotation === 15);
    expect(rotated).toBe(true);

    await page.getByTestId('stageplot-delete-selected-button').click();
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(1);
  });

  test('stage dimensions persist across reload', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByTestId('stage-width-input').fill('40');
    await page.getByTestId('stage-depth-input').fill('28');
    await waitForAutosave(page);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    expect(JSON.stringify(scene)).toMatch(/40/);
    await page.reload();
    await page.getByTestId('stageplot-stage-button').click();
    await expect(page.getByTestId('stage-width-input')).toHaveValue('40');
    await expect(page.getByTestId('stage-depth-input')).toHaveValue('28');
  });
});

test.describe('stage setup, stage panel and full screen', () => {
  test('a new plot offers a stage picker and applies the choice', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId, { keepSetupCard: true });
    await expect(page.getByTestId('stage-setup-card')).toBeVisible();
    await page.getByTestId('stage-setup-shape-thrust').click();
    await page.getByTestId('stage-setup-audience-top').click();
    await page.getByTestId('stage-setup-preset-festival').click();
    await expect(page.getByTestId('stage-setup-width-input')).toHaveValue('40');
    await expect(page.getByTestId('stage-setup-depth-input')).toHaveValue('32');
    await page.getByTestId('stage-setup-unit-select').selectOption('m');
    await expect(page.getByTestId('stage-setup-width-input')).toHaveValue('12');
    await page.getByTestId('stage-setup-apply-button').click();
    await expect(page.getByTestId('stage-setup-card')).toBeHidden();
    await waitForAutosave(page);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    expect(scene.unit).toBe('m');
    expect(scene.stage).toMatchObject({ shape: 'thrust', audienceEdge: 'top', configured: true });
    // The choice sticks: reloading does not offer the picker again.
    await page.reload();
    await expect(page.getByTestId('stageplot-stage-button')).toBeVisible();
    await expect(page.getByTestId('stage-setup-card')).toBeHidden();
  });

  test('keeping the default dismisses the picker for good', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId, { keepSetupCard: true });
    await page.getByTestId('stage-setup-skip-button').click();
    await expect(page.getByTestId('stage-setup-card')).toBeHidden();
    await waitForAutosave(page);
    await page.reload();
    await expect(page.getByTestId('stageplot-stage-button')).toBeVisible();
    await expect(page.getByTestId('stage-setup-card')).toBeHidden();
  });

  test('the Stage button opens size and shape settings, and full screen keeps the session', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 }); // room for full screen to be taller than the normal view
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId, { keepSetupCard: true });
    await page.getByTestId('stage-setup-skip-button').click();
    await page.getByTestId('stageplot-stage-button').click();
    await expect(page.getByTestId('stageplot-stage-panel')).toBeVisible();
    await expect(page.getByTestId('stage-preset-select')).toBeVisible();
    // Pro terminology is one click away, collapsed so the panel stays tidy.
    await page.getByTestId('stage-terms').getByText('Stage terms').click();
    await expect(page.getByTestId('stage-terms')).toContainText('Downstage is the front');
    await expect(page.getByTestId('stageplot-icon-side-fill')).toBeVisible();
    await expect(page.getByTestId('stageplot-icon-monitor-console')).toBeVisible();
    await page.getByTestId('stageplot-stage-panel-close-button').click();
    await expect(page.getByTestId('stageplot-stage-panel')).toBeHidden();

    // Place something, then go full screen: the drawing stays and the canvas gets taller.
    await page.getByTestId('stageplot-icon-vocal-mic').click();
    await page.locator('canvas').last().click({ position: { x: 300, y: 200 } });
    await waitForAutosave(page);
    const normalHeight = (await page.locator('canvas').last().boundingBox()).height;
    await page.getByTestId('stageplot-focus-button').click();
    await expect(page.getByTestId('stageplot-editor-root')).toHaveAttribute('data-focus', 'true');
    await expect.poll(async () => (await page.locator('canvas').last().boundingBox()).height).toBeGreaterThan(normalHeight);
    expect(await elementCount(page, eventId)).toBe(1);
    await page.getByTestId('stageplot-gear-toggle-button').click();
    await expect(page.getByTestId('stageplot-icon-vocal-mic')).toBeHidden();
    await page.getByTestId('stageplot-gear-toggle-button').click();
    // Escape first cancels any active tool, then leaves full screen.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stageplot-editor-root')).toHaveAttribute('data-focus', 'false');
    expect(await elementCount(page, eventId)).toBe(1);
  });
});

test.describe('starter layouts', () => {
  test('a layout drops icons and matching input list rows onto the stage, in one undo step', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-layouts-button').click();
    await expect(page.getByTestId('stage-layouts-modal')).toBeVisible();
    await page.getByTestId('stage-layout-rock-band-button').click();
    await expect(page.getByTestId('stage-layouts-modal')).toBeHidden();
    await showTab(page, 'production');
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(12);
    await waitForAutosave(page);
    const plot = await getPlot(page, eventId);
    expect(plot.pages[0].scene.elements).toHaveLength(10);
    expect(plot.channels).toHaveLength(12);
    // Linked rows point at real icons on the page.
    const ids = new Set(plot.pages[0].scene.elements.map((e) => e.id));
    expect(plot.channels.filter((c) => c.elementId).every((c) => ids.has(c.elementId))).toBe(true);
    // One undo removes the whole arrangement from the drawing.
    await showTab(page, 'plot');
    await page.getByTestId('stageplot-undo-button').click();
    await waitForAutosave(page);
    expect((await getPlot(page, eventId)).pages[0].scene.elements).toHaveLength(0);
  });

  test('without input rows ticked, only icons are added', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-layouts-button').click();
    await page.getByTestId('stage-layouts-channels-checkbox').uncheck();
    await page.getByTestId('stage-layout-duo-button').click();
    await waitForAutosave(page);
    const plot = await getPlot(page, eventId);
    expect(plot.pages[0].scene.elements).toHaveLength(6);
    expect(plot.channels).toHaveLength(0);
  });
});

test.describe('advancing and monitor mixes', () => {
  test('the advancing checklist records confirmations with a date and note, and survives a reload', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'advancing');
    const panel = page.getByTestId('stageplot-advancing');
    await panel.locator('summary').click();
    await expect(page.getByTestId('stageplot-advancing-progress')).toHaveText('0 of 4 confirmed');
    await page.getByTestId('stageplot-advancing-inputs-checkbox').click(); // controlled: updates once the server confirms
    await expect(page.getByTestId('stageplot-advancing-progress')).toHaveText('1 of 4 confirmed');
    await page.getByTestId('stageplot-advancing-inputs-note-input').fill('Mike at the venue, by email');
    await page.getByTestId('stageplot-advancing-inputs-note-input').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).advancing?.inputs?.note).toBe('Mike at the venue, by email');
    const confirmedAt = (await getPlot(page, eventId)).advancing.inputs.confirmedAt;
    await page.reload();
    // The picker may show again on reload until the stage is chosen, so dismiss it if present.
    if (await page.getByTestId('stage-setup-skip-button').count()) await page.getByTestId('stage-setup-skip-button').click();
    await expect(page.getByTestId('stageplot-advancing-progress')).toHaveText('1 of 4 confirmed');
    // Editing the note later does not change when it was confirmed.
    await page.getByTestId('stageplot-advancing-inputs-note-input').fill('Mike, confirmed by phone');
    await page.getByTestId('stageplot-advancing-inputs-note-input').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).advancing.inputs.note).toBe('Mike, confirmed by phone');
    expect((await getPlot(page, eventId)).advancing.inputs.confirmedAt).toBe(confirmedAt);
    await page.getByTestId('stageplot-advancing-inputs-checkbox').click();
    await expect(page.getByTestId('stageplot-advancing-progress')).toHaveText('0 of 4 confirmed');
  });

  test('monitor mixes group the input list by destination', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await expect(page.getByTestId('stageplot-monitor-mixes')).toBeHidden();
    for (const row of [
      { source: 'Lead vocal', musicianName: 'Sam', monitorMix: 'Mix 1 — wedge' },
      { source: 'Guitar', monitorMix: 'mix 1 — wedge' },
      { source: 'Drums', monitorMix: 'Mix 2 — IEM' },
    ]) {
      const res = await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: row });
      expect(res.status(), await res.text()).toBeLessThan(300);
    }
    await page.reload();
    const mixes = page.getByTestId('stageplot-monitor-mixes');
    await expect(mixes).toContainText('Mix 1 — wedge');
    await expect(mixes).toContainText('Lead vocal (Sam), Guitar');
    await expect(mixes).toContainText('Mix 2 — IEM');
  });
});

test.describe('rider export', () => {
  test('the tech pack downloads with a to-scale plot and lists', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'Tech Pack Gig');
    await openEditor(page, eventId);
    await placeVocalMic(page);
    const download = page.waitForEvent('download', { timeout: 30_000 });
    await menuItem(page, 'stageplot-download-menu', 'stageplot-export-techpack-button');
    expect((await download).suggestedFilename()).toMatch(/Tech-Pack-Gig.*-Tech-Pack\.pdf$/);
  });

  test('the rider downloads as one PDF or as separate PDFs, with monitor mixes', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'Rider Gig');
    await openEditor(page, eventId);
    for (const row of [{ source: 'Lead vocal', monitorMix: 'Mix 1 — wedge' }, { source: 'Guitar', monitorMix: 'Mix 2 — IEM' }]) {
      expect((await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: row })).status()).toBeLessThan(300);
    }
    expect((await page.request.post(`${API}/stage-plots/${eventId}/backline-items`, { data: { item: 'Bass amp', quantity: 1, providedBy: 'venue' } })).status()).toBeLessThan(300);
    await page.reload();

    const combined = page.waitForEvent('download');
    await menuItem(page, 'stageplot-download-menu', 'stageplot-export-pdf-button');
    expect((await combined).suggestedFilename()).toMatch(/Rider-Gig.*-Technical-Rider\.pdf$/);

    const names = [];
    page.on('download', (download) => names.push(download.suggestedFilename()));
    await menuItem(page, 'stageplot-download-menu', 'stageplot-export-separate-pdfs-button');
    await expect.poll(() => names.length, { timeout: 30_000 }).toBe(5);
    for (const part of ['Cover', 'Stage-Plot', 'Input-List', 'Monitor-Mixes', 'Backline']) {
      expect(names.some((name) => name.endsWith(`-${part}.pdf`)), `${part} PDF`).toBe(true);
    }
  });
});

test.describe('production list', () => {
  test('add, edit, toggle and delete items; edits persist', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);

    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-button').click();
    await page.getByTestId('stageplot-add-channel-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(2);

    const first = page.getByTestId('stageplot-channel-row').first();
    await first.getByTestId('stageplot-channel-instrument-input').fill('Lead Vocal');
    await first.getByTestId('stageplot-channel-instrument-input').blur();
    await first.getByTestId('stageplot-channel-musician-input').fill('Dana');
    await first.getByTestId('stageplot-channel-musician-input').blur();
    await first.getByTestId('stageplot-channel-48v-checkbox').check();
    await first.getByTestId('stageplot-channel-power-checkbox').check();

    await expect.poll(async () => (await getPlot(page, eventId)).channels[0]).toMatchObject({
      source: 'Lead Vocal', musicianName: 'Dana', phantomPower: true, powerNeeded: true,
    });

    await page.reload();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(2);
    await expect(page.getByTestId('stageplot-channel-row').first().getByTestId('stageplot-channel-instrument-input')).toHaveValue('Lead Vocal');

    await page.getByTestId('stageplot-channel-row').nth(1).getByTestId('stageplot-channel-delete-button').click();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(1);
    expect((await getPlot(page, eventId)).channels).toHaveLength(1);
  });

  test('channel numbers stay unique and sequential after deleting and re-adding', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'production');
    for (let i = 0; i < 3; i += 1) await page.getByTestId('stageplot-add-channel-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(3);
    await page.getByTestId('stageplot-channel-row').nth(1).getByTestId('stageplot-channel-delete-button').click();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(2);
    await page.getByTestId('stageplot-add-channel-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(3);
    const numbers = (await getPlot(page, eventId)).channels.map((c) => c.channelNumber);
    expect(new Set(numbers).size).toBe(3);
  });

  test('rapid adds do not collide on channel numbers', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: `Burst ${i}` } })));
    expect(results.map((r) => r.status())).toEqual(Array(6).fill(201));
    const numbers = (await getPlot(page, eventId)).channels.map((c) => c.channelNumber);
    expect(new Set(numbers).size).toBe(6);
  });

  test('an item can be created for a selected icon, and removing the icon page keeps lists consistent', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-for-selected-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(1);
    await waitForAutosave(page);
    const plot = await getPlot(page, eventId);
    expect(plot.channels[0].elementId).toBe(plot.pages[0].scene.elements[0].id);
    // already linked → button disabled
    await expect(page.getByTestId('stageplot-add-channel-for-selected-button')).toBeDisabled();
  });

  test('technical audio details persist and show on the shared page', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-button').click();
    await page.getByRole('button', { name: /Technical details/ }).click();
    await page.getByPlaceholder('e.g. SM58, Radial JDI').fill('SM58');
    await page.getByPlaceholder('e.g. SM58, Radial JDI').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).channels[0].preferredDevice).toBe('SM58');
  });
});

test.describe('backline list', () => {
  test('add, edit quantity/provider/name, persist, delete', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'backline');
    await page.getByTestId('stageplot-add-backline-item-button').click();
    const row = page.getByTestId('stageplot-backline-row').first();
    await expect(row).toBeVisible();
    await row.getByTestId('stageplot-backline-item-input').fill('Bass Amp');
    await row.getByTestId('stageplot-backline-quantity-input').fill('2');
    await row.getByTestId('stageplot-backline-providedby-select').selectOption('venue');
    await expect.poll(async () => (await getPlot(page, eventId)).backlineItems[0]).toMatchObject({ item: 'Bass Amp', quantity: 2, providedBy: 'venue' });

    await page.reload();
    const reloaded = page.getByTestId('stageplot-backline-row').first();
    await expect(reloaded.getByTestId('stageplot-backline-item-input')).toHaveValue('Bass Amp');
    await expect(reloaded.getByTestId('stageplot-backline-quantity-input')).toHaveValue('2');

    await reloaded.getByTestId('stageplot-backline-delete-button').click();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(page.getByTestId('stageplot-backline-row')).toHaveCount(0);
    expect((await getPlot(page, eventId)).backlineItems).toHaveLength(0);
  });

  test('typing a name key by key persists the final text, not an earlier keystroke', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'backline');
    await page.getByTestId('stageplot-add-backline-item-button').click();
    const input = page.getByTestId('stageplot-backline-row').first().getByTestId('stageplot-backline-item-input');
    await input.fill('');
    await input.pressSequentially('Fender Twin Reverb 65', { delay: 15 });
    await page.waitForTimeout(1500);
    await expect.poll(async () => (await getPlot(page, eventId)).backlineItems[0].item).toBe('Fender Twin Reverb 65');
  });
});

test.describe('pages', () => {
  test('add and delete pages; the last page cannot be deleted', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-add-page-button').click();
    await expect(page.getByTestId('stageplot-page-tab')).toHaveCount(2);
    expect((await getPlot(page, eventId)).pages.map((p) => p.order)).toEqual([0, 1]);

    await page.getByTestId('stageplot-delete-page-button').click();
    // Deleting a page asks first; backing out keeps the page.
    await page.getByTestId('confirm-dialog-cancel-button').click();
    await expect(page.getByTestId('stageplot-delete-page-button')).toBeVisible();
    await page.getByTestId('stageplot-delete-page-button').click();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(page.getByTestId('stageplot-page-tab')).toHaveCount(1);

    const plot = await getPlot(page, eventId);
    const res = await page.request.delete(`${API}/stage-plots/${eventId}/pages/${plot.pages[0].id}`);
    expect(res.status()).toBe(400);
  });

  test('deleting a page removes production items linked to its icons', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-add-page-button').click();
    await expect(page.getByTestId('stageplot-page-tab')).toHaveCount(2);
    await page.getByTestId('stageplot-page-tab').nth(1).click();
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-for-selected-button').click();
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(1);
    await waitForAutosave(page);

    const plot = await getPlot(page, eventId);
    const withIcon = plot.pages.find((p) => p.scene?.elements?.length);
    const res = await page.request.delete(`${API}/stage-plots/${eventId}/pages/${withIcon.id}`);
    expect(res.status()).toBe(200);
    expect((await res.json()).deletedChannelIds).toHaveLength(1);
    expect((await getPlot(page, eventId)).channels).toHaveLength(0);
  });
});

test.describe('library', () => {
  test('save an event plot to the library, then add it to another event without sharing ids', async ({ page }) => {
    await signIn(page);
    const source = await createEvent(page, 'Source Gig');
    await openEditor(page, source);
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-for-selected-button').click();
    await showTab(page, 'backline');
    await page.getByTestId('stageplot-add-backline-item-button').click();
    await waitForAutosave(page);

    await menuItem(page, 'stageplot-library-menu', 'stageplot-save-to-library-button');
    await page.getByTestId('stageplot-save-to-library-name-input').fill('Trio Template');
    await page.getByTestId('stageplot-save-to-library-confirm-button').click();
    await expect(page.getByTestId('stageplot-save-to-library-name-input')).toBeHidden();

    const target = await createEvent(page, 'Target Gig');
    await openEditor(page, target);
    await menuItem(page, 'stageplot-library-menu', 'stageplot-add-from-library-button');
    await page.getByTestId('stageplot-library-picker-item').filter({ hasText: 'Trio Template' }).click();
    const apply = page.getByRole('button', { name: /^(Add|Apply|Use)/ }).last();
    if (await apply.isVisible().catch(() => false)) await apply.click();
    await showTab(page, 'production');
    await expect(page.getByTestId('stageplot-channel-row')).toHaveCount(1);
    await showTab(page, 'backline');
    await expect(page.getByTestId('stageplot-backline-row')).toHaveCount(1);

    const a = await getPlot(page, source);
    const b = await getPlot(page, target);
    const idsA = new Set(a.pages.flatMap((p) => (p.scene?.elements || []).map((e) => e.id)));
    const idsB = b.pages.flatMap((p) => (p.scene?.elements || []).map((e) => e.id));
    expect(idsB.length).toBeGreaterThan(0);
    expect(idsB.some((id) => idsA.has(id))).toBe(false);
    // the copied channel must point at the copied icon, not the original's
    expect(idsB).toContain(b.channels[0].elementId);
  });

  test('replace mode swaps content and keeps at least one page', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: 'Old channel' } });
    const lib = await page.request.post(`${API}/stage-plot-library`, { data: { name: 'Replace Source' } });
    expect(lib.status()).toBe(201);
    const libId = (await lib.json()).stagePlot.id;
    const res = await page.request.post(`${API}/stage-plots/${eventId}/apply-library/${libId}`, { data: { mode: 'replace' } });
    expect(res.status()).toBe(200);
    const plot = (await res.json()).stagePlot;
    expect(plot.pages.length).toBeGreaterThanOrEqual(1);
    expect(plot.channels.find((c) => c.source === 'Old channel')).toBeUndefined();
  });

  test('applying nothing, or an unknown template, is rejected cleanly', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    const none = await page.request.post(`${API}/stage-plots/${eventId}/apply-library/whatever`, { data: { include: { pages: false, channels: false, backlineItems: false } } });
    expect(none.status()).toBe(400);
    const missing = await page.request.post(`${API}/stage-plots/${eventId}/apply-library/does-not-exist`, { data: {} });
    expect(missing.status()).toBe(404);
  });
});

test.describe('sharing and the public page', () => {
  test('publish a share link, view it logged out, publish an update, then revoke', async ({ page, browser }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'Shared Gig');
    await openEditor(page, eventId);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-button').click();
    await page.getByTestId('stageplot-channel-row').first().getByTestId('stageplot-channel-instrument-input').fill('Upright Bass');
    await page.getByTestId('stageplot-channel-row').first().getByTestId('stageplot-channel-instrument-input').blur();
    await showTab(page, 'backline');
    await page.getByTestId('stageplot-add-backline-item-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).channels[0].source).toBe('Upright Bass');

    const created = await page.request.post(`${API}/stage-plots/${eventId}/share`, { data: { expiration: { preset: '30_days' } } });
    expect(created.status(), await created.text()).toBe(201);
    const { share } = await created.json();
    const token = share.url.split('/stage-plot/')[1];

    const visitor = await browser.newContext();
    const pub = await visitor.newPage();
    await pub.goto(`/stage-plot/${token}`);
    await expect(pub.getByRole('heading', { name: /Shared Gig/ })).toBeVisible();
    await pub.getByRole('button', { name: 'Production List' }).click();
    await expect(pub.getByText('Upright Bass').locator('visible=true').first()).toBeVisible();
    await pub.getByRole('button', { name: 'Backline' }).click();
    await expect(pub.getByText('New Item').locator('visible=true').first()).toBeVisible();

    // Edits after publishing must not leak into the shared revision.
    await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: 'Draft-only Trombone' } });
    await pub.reload();
    await pub.getByRole('button', { name: 'Production List' }).click();
    await expect(pub.getByText('Draft-only Trombone')).toHaveCount(0);

    const state = await (await page.request.get(`${API}/stage-plots/${eventId}/share`)).json();
    expect(state.hasUnpublishedChanges).toBe(true);
    const update = await page.request.post(`${API}/stage-plots/${eventId}/share/publish`, { data: { note: 'Added trombone' } });
    expect(update.status()).toBe(201);
    await pub.reload();
    await expect(pub.getByText('Update note: Added trombone')).toBeVisible();
    await pub.getByRole('button', { name: 'Production List' }).click();
    await expect(pub.getByText('Draft-only Trombone').locator('visible=true').first()).toBeVisible();

    const revoked = await page.request.delete(`${API}/stage-plots/${eventId}/share`);
    expect(revoked.status()).toBe(200);
    await pub.reload();
    await expect(pub.getByText('Stage plot unavailable')).toBeVisible();
    const publish = await page.request.post(`${API}/stage-plots/${eventId}/share/publish`, { data: {} });
    expect(publish.status()).toBe(409);
    await visitor.close();
  });

  test('the share modal in the editor creates a link and lists revisions', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('button', { name: 'Create share link' }).click();
    await expect(page.locator('input[readonly]').first()).toHaveValue(/\/stage-plot\//);
    const state = await (await page.request.get(`${API}/stage-plots/${eventId}/share`)).json();
    expect(state.share.status).toBe('active');
    expect(state.revisions).toHaveLength(1);
  });

  test('restoring an earlier revision brings back its content', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await page.request.get(`${API}/stage-plots/${eventId}`);
    await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: 'Keep me' } });
    await page.request.post(`${API}/stage-plots/${eventId}/share`, { data: {} });
    await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: 'Added later' } });
    const restore = await page.request.post(`${API}/stage-plots/${eventId}/share/revisions/1/restore`);
    expect(restore.status(), await restore.text()).toBe(200);
    const plot = (await restore.json()).stagePlot;
    expect(plot.channels.map((c) => c.source)).toEqual(['Keep me']);
    expect(plot.pages.length).toBeGreaterThanOrEqual(1);
  });

  test('unknown, malformed and bad-expiration share requests fail safely', async ({ page, playwright }) => {
    const anon = await playwright.request.newContext({ storageState: undefined });
    const unknown = await anon.get(`${API}/public/stage-plots/not-a-real-token`);
    expect([404, 410]).toContain(unknown.status());
    await anon.dispose();
    await signIn(page);
    const eventId = await createEvent(page);
    await page.request.get(`${API}/stage-plots/${eventId}`);
    const bad = await page.request.post(`${API}/stage-plots/${eventId}/share`, { data: { expiration: { preset: 'forever-and-ever' } } });
    expect(bad.status()).toBe(400);
    const restoreMissing = await page.request.post(`${API}/stage-plots/${eventId}/share/revisions/99/restore`);
    expect(restoreMissing.status()).toBe(404);
  });
});

test.describe('export', () => {
  test('Download Rider produces a PDF', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-button').click();
    const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await menuItem(page, 'stageplot-download-menu', 'stageplot-export-pdf-button');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  });
});

test.describe('api validation and access control', () => {
  test('every stage plot endpoint requires a signed-in user', async ({ playwright }) => {
    const request = await playwright.request.newContext({ storageState: undefined });
    for (const [method, path] of [
      ['get', '/stage-plots/anything'],
      ['post', '/stage-plots/anything/channels'],
      ['patch', '/stage-plots/anything/pages/x'],
      ['delete', '/stage-plots/anything/share'],
      ['get', '/stage-plot-library'],
    ]) {
      const res = await request[method](`${API}${path}`, method === 'get' || method === 'delete' ? {} : { data: {} });
      expect(res.status(), `${method} ${path}`).toBe(401);
    }
    await request.dispose();
  });

  test('unknown events return 404 instead of creating plots', async ({ page }) => {
    await signIn(page);
    const res = await page.request.get(`${API}/stage-plots/no-such-event`);
    expect(res.status()).toBe(404);
  });

  test('stale page saves are refused with a conflict and do not overwrite newer data', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    const plot = await getPlot(page, eventId);
    const pageId = plot.pages[0].id;
    const first = await page.request.patch(`${API}/stage-plots/${eventId}/pages/${pageId}`, { data: { name: 'First', expectedUpdatedAt: plot.pages[0].updatedAt } });
    expect(first.status()).toBe(200);
    const stale = await page.request.patch(`${API}/stage-plots/${eventId}/pages/${pageId}`, { data: { name: 'Stale', expectedUpdatedAt: plot.pages[0].updatedAt } });
    expect(stale.status()).toBe(409);
    expect((await stale.json()).code).toBe('STALE_STAGE_PLOT_PAGE');
    expect((await getPlot(page, eventId)).pages[0].name).toBe('First');
  });

  test('empty page patches and non-PNG thumbnails are rejected', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    const plot = await getPlot(page, eventId);
    const url = `${API}/stage-plots/${eventId}/pages/${plot.pages[0].id}`;
    expect((await page.request.patch(url, { data: {} })).status()).toBe(400);
    expect((await page.request.patch(url, { data: { thumbnailBase64: 'data:image/jpeg;base64,AAAA' } })).status()).toBe(400);
  });

  test('channel and backline input requires real values and never returns a server error', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    const ch = `${API}/stage-plots/${eventId}/channels`;
    const bl = `${API}/stage-plots/${eventId}/backline-items`;
    expect((await page.request.post(ch, { data: { source: '   ' } })).status()).toBe(400);
    expect((await page.request.post(ch, { data: {} })).status()).toBe(400);
    expect((await page.request.post(bl, { data: { item: '' } })).status()).toBe(400);
    // wrong types must be a client error, not a 500
    for (const [url, body] of [
      [ch, { source: 123 }],
      [ch, { source: ['a'] }],
      [bl, { item: 123 }],
      [bl, { item: { a: 1 } }],
    ]) {
      const res = await page.request.post(url, { data: body });
      expect(res.status(), `${url} ${JSON.stringify(body)}`).toBeLessThan(500);
    }
  });

  test('editing a channel cannot blank its instrument; backline names and numbers must be valid types', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    const channel = (await (await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source: 'Guitar' } })).json()).channel;
    const item = (await (await page.request.post(`${API}/stage-plots/${eventId}/backline-items`, { data: { item: 'Drum kit' } })).json()).item;

    const blankChannel = await page.request.patch(`${API}/stage-plots/${eventId}/channels/${channel.id}`, { data: { source: '' } });
    expect(blankChannel.status(), 'channel source can be blanked').toBe(400);
    // Backline names save per keystroke, so a momentarily empty name is allowed — but not a non-string.
    const typedItem = await page.request.patch(`${API}/stage-plots/${eventId}/backline-items/${item.id}`, { data: { item: 42 } });
    expect(typedItem.status(), 'non-string backline name').toBe(400);
    const badNumber = await page.request.patch(`${API}/stage-plots/${eventId}/channels/${channel.id}`, { data: { channelNumber: 'abc' } });
    expect(badNumber.status(), 'non-numeric channelNumber').toBeLessThan(500);
  });

  test('page name and scene must have valid types', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    const plot = await getPlot(page, eventId);
    const url = `${API}/stage-plots/${eventId}/pages/${plot.pages[0].id}`;
    expect((await page.request.patch(url, { data: { name: 12345 } })).status(), 'numeric page name').toBeLessThan(500);
    const badScene = await page.request.patch(url, { data: { scene: 'not-a-scene' } });
    expect(badScene.status(), 'string scene accepted').toBeGreaterThanOrEqual(400);
    const created = await page.request.post(`${API}/stage-plots/${eventId}/pages`, { data: { name: { nested: true } } });
    expect(created.status(), 'object page name').toBeLessThan(500);
  });

  test('reordering requires exactly the plot\'s own channels', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    const ids = [];
    for (const source of ['A', 'B', 'C']) {
      ids.push((await (await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: { source } })).json()).channel.id);
    }
    const url = `${API}/stage-plots/${eventId}/channels/reorder`;
    expect((await page.request.post(url, { data: { orderedIds: ids.slice(0, 2) } })).status()).toBe(400);
    expect((await page.request.post(url, { data: { orderedIds: [ids[0], ids[0], ids[1]] } })).status()).toBe(400);
    const ok = await page.request.post(url, { data: { orderedIds: [ids[2], ids[0], ids[1]] } });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).channels.map((c) => c.source)).toEqual(['C', 'A', 'B']);
  });

  test('AI item confirmation validates and caps what it creates', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await getPlot(page, eventId);
    const url = `${API}/stage-plots/${eventId}/ai-items/confirm`;
    expect((await page.request.post(url, { data: { items: [] } })).status()).toBe(400);
    expect((await page.request.post(url, { data: { items: [{ listType: 'channel', source: '' }, { listType: 'bogus' }] } })).status()).toBe(400);
    const ok = await page.request.post(url, { data: { items: [{ listType: 'channel', source: 'Kick', phantomPower: false }, { listType: 'backline', item: 'Kit', quantity: 100000 }] } });
    expect(ok.status()).toBe(201);
    const body = await ok.json();
    expect(body.channels).toHaveLength(1);
    expect(body.backlineItems[0].quantity).toBe(999);
    const blank = await page.request.post(`${API}/stage-plots/${eventId}/ai-items`, { data: { prompt: '   ' } });
    expect(blank.status()).toBe(400);
  });
});

test.describe('venue-saved stages', () => {
  test('a stage saved to a venue is offered to the next plot at that venue', async ({ page }) => {
    await signIn(page);
    const venueName = `Stage Venue ${Date.now().toString(36)}`;
    const make = async () => {
      eventCounter += 1;
      const id = `e2e-stagevenue-${Date.now().toString(36)}-${eventCounter}`;
      const res = await page.request.post(`${API}/events`, { data: { id, name: `Venue Gig ${eventCounter}`, eventDate: '2027-03-04', venue: { name: venueName } } });
      expect(res.status(), await res.text()).toBeLessThan(300);
      return id;
    };
    const first = await make();
    await openEditor(page, first, { keepSetupCard: true });
    await expect(page.getByTestId('stage-setup-use-venue-button')).toHaveCount(0);
    await page.getByTestId('stage-setup-shape-thrust').click();
    await page.getByTestId('stage-setup-audience-top').click();
    await page.getByTestId('stage-setup-preset-festival').click();
    await page.getByTestId('stage-setup-apply-button').click();
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByTestId('stage-save-to-venue-button').click();
    await expect(page.getByTestId('stage-venue-block')).toContainText('This plot matches the saved stage');

    const venues = await (await page.request.get(`${API}/venues?search=${encodeURIComponent(venueName)}`)).json();
    expect(venues.venues.filter((v) => v.name === venueName)).toHaveLength(1);
    expect(venues.venues.find((v) => v.name === venueName).stage).toMatchObject({ width: 40, depth: 32, unit: 'ft', shape: 'thrust', audienceEdge: 'top' });

    const second = await make();
    await openEditor(page, second, { keepSetupCard: true });
    await page.getByTestId('stage-setup-use-venue-button').click();
    await expect(page.getByTestId('stage-setup-card')).toBeHidden();
    await waitForAutosave(page);
    const scene = (await getPlot(page, second)).pages[0].scene;
    expect(scene.stage).toMatchObject({ width: 40, depth: 32, shape: 'thrust', audienceEdge: 'top', configured: true });
  });
});

test.describe('tablet editing', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test('two fingers pinch to zoom the canvas and tapping places an icon', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit does not allow a script to construct Touch events.');
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = page.locator('canvas').last();
    await expect(page.getByTestId('canvas-zoom-reset-button')).toBeVisible();
    const before = await page.getByTestId('canvas-zoom-reset-button').innerText();

    const box = await canvas.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const pinch = await page.evaluateHandle(() => document.querySelector('.konvajs-content'));
    await pinch.evaluate((el, { cx, cy }) => {
      const touch = (id, x, y) => new Touch({ identifier: id, target: el, clientX: x, clientY: y });
      const fire = (type, points) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: points, targetTouches: points, changedTouches: points }));
      fire('touchstart', [touch(1, cx - 40, cy), touch(2, cx + 40, cy)]);
      for (let step = 1; step <= 8; step += 1) {
        fire('touchmove', [touch(1, cx - 40 - step * 10, cy), touch(2, cx + 40 + step * 10, cy)]);
      }
      const lifted = [touch(1, cx - 120, cy), touch(2, cx + 120, cy)];
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: lifted }));
    }, { cx, cy });
    await expect(page.getByTestId('canvas-zoom-reset-button')).not.toHaveText(before);
    const zoomed = parseInt(await page.getByTestId('canvas-zoom-reset-button').innerText(), 10);
    expect(zoomed).toBeGreaterThan(parseInt(before, 10));

    // Tap-to-place still works with a finger.
    await page.getByTestId('stageplot-icon-vocal-mic').tap();
    await canvas.tap({ position: { x: 300, y: 180 } });
    await waitForAutosave(page);
    expect(await elementCount(page, eventId)).toBe(1);
  });

  test('the editor toolbar and stage panel fit a tablet without sideways scrolling', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').tap();
    await expect(page.getByTestId('stageplot-stage-panel')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('rider details', () => {
  test('split, talkback, fragile gear, hospitality notes and advancing due dates', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);

    // Split and talkback live with the technical details of an input.
    await showTab(page, 'production');
    await page.getByTestId('stageplot-add-channel-button').click();
    await page.getByRole('button', { name: /Technical details/ }).click();
    await page.getByLabel('Split to').fill('FOH + monitors');
    await page.getByLabel('Talkback').fill('Talkback to drummer IEM');
    await page.getByLabel('Talkback').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).channels[0]?.talkback).toBe('Talkback to drummer IEM');
    expect((await getPlot(page, eventId)).channels[0].splitTo).toBe('FOH + monitors');

    // Fragile backline.
    await showTab(page, 'backline');
    await page.getByTestId('stageplot-add-backline-item-button').click();
    await page.getByTestId('stageplot-backline-fragile-checkbox').click();
    await expect.poll(async () => (await getPlot(page, eventId)).backlineItems[0]?.fragile).toBe(true);

    // Hospitality and rider notes persist across a reload.
    await showTab(page, 'advancing');
    await page.getByTestId('stageplot-rider-notes').locator('summary').click();
    await page.getByTestId('stageplot-rider-notes-hospitality-input').fill('Hot meal for 6, green room');
    await page.getByTestId('stageplot-rider-notes-general-input').fill('No pyro');
    await page.getByTestId('stageplot-rider-notes-general-input').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).riderNotes?.general).toBe('No pyro');
    await page.getByTestId('stageplot-rider-notes-power-input').fill('2 x 20A circuits stage left');
    await page.getByTestId('stageplot-rider-notes-power-input').blur();
    await expect.poll(async () => (await getPlot(page, eventId)).riderNotes?.power).toBe('2 x 20A circuits stage left');
    await page.reload();
    await expect(page.getByTestId('stageplot-rider-notes-power-input')).toHaveValue('2 x 20A circuits stage left');
    await expect(page.getByTestId('stageplot-rider-notes-hospitality-input')).toHaveValue('Hot meal for 6, green room');

    // A past due date shows as overdue until the item is confirmed.
    await page.getByTestId('stageplot-advancing').locator('summary').click();
    await page.getByTestId('stageplot-advancing-plot-due-input').fill('2020-01-02');
    await expect(page.getByTestId('stageplot-advancing-plot-due-badge')).toContainText('Overdue');
    await page.getByTestId('stageplot-advancing-plot-checkbox').click();
    await expect(page.getByTestId('stageplot-advancing-plot-due-badge')).toHaveCount(0);
  });
});

test.describe('stage shapes and levels', () => {
  test('a new shape and a riser with a height are saved with the plot', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByLabel('Stage shape').selectOption('semicircle');
    await page.getByTestId('stage-add-riser-button').click();
    await page.getByTestId('stage-zone-height-input').fill('3');
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.zones?.[0]?.height).toBe(3);
    expect((await getPlot(page, eventId)).pages[0].scene.stage?.shape).toBe('semicircle');
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    expect(scene.zones[0]).toMatchObject({ name: 'Riser', height: 3 });
  });

  test('a thrust stage has a size you choose, and a circular riser can be positioned and turned', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByLabel('Stage shape').selectOption('thrust');
    await page.getByTestId('stage-thrust-width-input').fill('14');
    await expect(page.getByTestId('stage-thrust-width-input')).toHaveValue('14');
    await page.getByTestId('stage-thrust-length-input').fill('8');
    await page.getByTestId('stage-add-riser-shape-select').selectOption('circle');
    await page.getByTestId('stage-zone-height-input').fill('2');
    await expect.poll(async () => {
      const stage = (await getPlot(page, eventId)).pages[0].scene.stage || {};
      return [stage.thrustWidth, stage.thrustDepth];
    }).toEqual([14, 8]);
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.zones?.[0]?.shape).toBe('circle');
    const zone = (await getPlot(page, eventId)).pages[0].scene.zones[0];
    expect({ w: zone.width, d: zone.depth }).toEqual({ w: zone.width, d: zone.width });
    await page.getByLabel('Zone rotation').first().fill('45');
    await page.getByLabel('Zone left position').first().fill('4');
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.zones?.[0]?.rotation).toBe(45);
    expect((await getPlot(page, eventId)).pages[0].scene.zones[0].x).toBe(4);
  });

  test('audience seating is added, counted and saved with the plot', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByTestId('stage-add-seating-select').selectOption('rows');
    await page.getByTestId('stage-seating-rows-input').fill('12');
    await expect(page.getByTestId('stage-seating')).toContainText('Audience seating · 240');
    await page.getByTestId('stage-add-seating-select').selectOption('standing');
    await expect(page.getByTestId('stage-seating')).toContainText('Audience seating · 440');
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.seating?.length).toBe(2);
    const seating = (await getPlot(page, eventId)).pages[0].scene.seating;
    expect(seating[0]).toMatchObject({ kind: 'rows', rows: 12, seatsPerRow: 20 });
    expect(seating[0].y).toBeGreaterThan(24); // in front of the stage, past its depth
  });
});

test.describe('changeover', () => {
  test('lists what is struck, set and moved between two pages', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    const plot = await getPlot(page, eventId);
    const second = await (await page.request.post(`${API}/stage-plots/${eventId}/pages`, { data: { name: 'Act 2' } })).json();
    const el = (id, iconId, x, y) => ({ id, layerId: 'layer_default', iconId, x, y, rotation: 0, scaleX: 1, scaleY: 1, label: '' });
    const scene = (elements) => ({ paperSize: 'letter', unit: 'ft', scalePxPerUnit: 20, gridSpacing: 5, stage: { width: 40, depth: 24, x: 48, y: 58, shape: 'rectangle', audienceEdge: 'bottom', configured: true }, zones: [], layers: [{ id: 'layer_default', name: 'Layer 1', visible: true, locked: false }], elements, strokes: [], annotations: [] });
    await page.request.patch(`${API}/stage-plots/${eventId}/pages/${plot.pages[0].id}`, { data: { scene: scene([el('a', 'drum-kit', 448, 150), el('b', 'vocal-mic', 200, 400)]) } });
    await page.request.patch(`${API}/stage-plots/${eventId}/pages/${second.page.id}`, { data: { scene: scene([el('c', 'vocal-mic', 200, 400)]) } });
    await page.goto(`/events/${eventId}/stage-plot`);
    await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
    await page.getByTestId('stageplot-changeover-button').click();
    await expect(page.getByTestId('stageplot-changeover')).toContainText('Strike');
    await expect(page.getByTestId('stageplot-changeover')).toContainText('upstage centre');
    await page.getByTestId('stageplot-changeover-to-select').selectOption({ label: 'Page 1' });
    await expect(page.getByTestId('stageplot-changeover')).toContainText('Choose two different pages');
  });
});

test.describe('canvas fit', () => {
  test('the stage fills the canvas until the zoom is changed by hand', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const zoomLabel = page.getByTestId('canvas-zoom-reset-button');
    await expect(zoomLabel).toBeVisible();
    const fitted = parseInt(await zoomLabel.innerText(), 10);
    expect(fitted).toBeGreaterThan(40);
    await page.getByTestId('canvas-zoom-in-button').click();
    const zoomed = parseInt(await zoomLabel.innerText(), 10);
    expect(zoomed).toBeGreaterThan(fitted);
    // Changing the stage size no longer re-fits once the user has chosen a zoom.
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByLabel('Stage shape').selectOption('rounded');
    await expect(zoomLabel).toHaveText(`${zoomed}%`);
  });
});

test.describe('PA systems', () => {
  test('an LED wall and a PA that cut into a truss are moved to the closest clear space, and the truss shows its joints', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-perimeter').click();
    await expect(page.getByTestId('truss-bom-splices')).not.toHaveText('0');
    await page.getByTestId('truss-apply-button').click();
    await page.getByTestId('stageplot-led-button').click();
    await page.getByTestId('led-apply-button').click();
    await expect(page.getByTestId('stageplot-overlap-note')).toContainText('moved');
    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-deployment-flown').click();
    await page.getByTestId('pa-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(4);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    const truss = scene.elements.find((e) => e.iconId === 'truss-structure');
    const led = scene.elements.find((e) => e.iconId === 'led-wall');
    const stageTop = scene.stage.y;
    // The LED was fitted flush to the back edge; it is now just behind the truss's back run instead of cutting into it.
    expect(led.y).toBeLessThan(stageTop + led.realDepth * scene.scalePxPerUnit);
    expect(led.y).not.toBe(stageTop + (led.realDepth * scene.scalePxPerUnit) / 2);
    expect(truss.y).toBeGreaterThan(stageTop);
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });

  test('a configured PA, truss or LED window asks before an outside click throws the choices away', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    for (const [button, change] of [['stageplot-pa-button', 'pa-deployment-flown'], ['stageplot-truss-button', 'truss-structure-perimeter']]) {
      await page.getByTestId(button).click();
      await page.getByTestId(change).click(); // a choice made by clicking, not typing
      await page.mouse.click(5, 5); // the dimmed area outside the window
      await expect(page.getByTestId('modal-discard-prompt')).toBeVisible();
      await page.getByTestId('modal-keep-editing-button').click();
      await expect(page.getByTestId('modal-discard-prompt')).toBeHidden();
      await page.mouse.click(5, 5);
      await page.getByTestId('modal-discard-button').click();
      await expect(page.getByTestId('modal-discard-prompt')).toBeHidden();
    }
    // Untouched windows still close at once.
    await page.getByTestId('stageplot-pa-button').click();
    await page.mouse.click(5, 5);
    await expect(page.getByTestId('pa-apply-button')).toBeHidden();
  });

  test('with PA, LED and truss on the plot, the band can be shown alone or with the systems faded', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await expect(page.getByTestId('stageplot-systems-view')).toBeHidden(); // nothing to filter yet
    await placeVocalMic(page);
    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-apply-button').click();
    await page.getByTestId('stageplot-led-button').click();
    await page.getByTestId('led-apply-button').click();
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-perimeter').click();
    await page.getByTestId('truss-apply-button').click();
    await expect(page.getByTestId('stageplot-systems-view')).toBeVisible();
    await expect(page.getByTestId('stageplot-view-all')).toHaveAttribute('aria-pressed', 'true');
    for (const view of ['focus', 'band', 'all']) {
      await page.getByTestId(`stageplot-view-${view}`).click();
      await expect(page.getByTestId(`stageplot-view-${view}`)).toHaveAttribute('aria-pressed', 'true');
    }
    await page.getByTestId('stageplot-view-band').click();
    await page.getByTestId('stageplot-view-all').click();
    await waitForAutosave(page);
    // The view is only a way of looking: everything is still saved on the plot.
    expect(((await getPlot(page, eventId)).pages[0].scene.elements || []).length).toBe(5);
  });

  test('the icon library from the production sheet is in the palette and the PA dialog shows each box as a picture', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    // The stored library is served from the database and merged into the palette.
    const iconsRes = await page.request.get(`${API}/stage-plot-icons`);
    expect(iconsRes.ok()).toBe(true);
    const stored = (await iconsRes.json()).map((i) => i.id);
    expect(stored).toContain('pa-sub-dual-18');
    expect(stored.length).toBeGreaterThan(150);
    for (const category of ['Line Arrays', 'Subwoofers', 'Speaker Stacking']) {
      await page.getByTestId('stageplot-icon-category-select').selectOption(category);
    }
    await page.getByTestId('stageplot-icon-category-select').selectOption('Subwoofers');
    await expect(page.getByTestId('stageplot-icon-pa-sub-cardioid')).toBeVisible();
    await page.getByTestId('stageplot-icon-category-select').selectOption('All');
    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-deployment-flown').click();
    await page.getByTestId('pa-curve-jcurve').click();
    await expect(page.getByTestId('pa-summary')).toContainText('J-curve'.toLowerCase());
    await page.getByTestId('pa-deployment-ground').click();
    await page.getByTestId('pa-top-kind-column').click();
    await page.getByTestId('pa-sub-kind-subDual15').click();
    await expect(page.getByTestId('pa-top-kind-column')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pa-summary')).toContainText('dual 15" sub');
    await page.getByTestId('pa-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.some((e) => e.pa?.topKind === 'column' && e.pa?.subKind === 'subDual15' && e.pa?.curve === 'jcurve')).toBe(true);
  });

  test('a flown array with stacked subs puts the array in the air and the subs on the floor or the stage, and the 3D view is full screen with names that can be hidden', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-deployment-flownStack').click();
    await page.getByTestId('pa-subs-input').fill('3');
    await page.getByTestId('pa-sub-spot-select').selectOption('stage');
    await expect(page.getByTestId('pa-summary')).toContainText('on the stage');
    await page.getByTestId('pa-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(4);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    const stacks = scene.elements.filter((e) => e.pa?.subsOnly);
    expect(stacks).toHaveLength(2);
    expect(scene.elements.filter((e) => e.pa?.deployment === 'flownStack')).toHaveLength(2);
    for (const stack of stacks) { expect(stack.x).toBeGreaterThan(scene.stage.x); expect(stack.x).toBeLessThan(scene.stage.x + scene.stage.width * scene.scalePxPerUnit); }

    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
    const size = await page.getByTestId('stageplot-3d-canvas').evaluate((el) => ({ w: el.clientWidth, h: el.clientHeight, vw: window.innerWidth, vh: window.innerHeight }));
    expect(size.w).toBeGreaterThan(size.vw * 0.95);
    expect(size.h).toBeGreaterThan(size.vh * 0.8);
    const toggle = page.getByTestId('stageplot-3d-names-toggle');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stageplot-3d')).toBeHidden();
  });

  test('a double keyboard stand is placed at its real size and builds in 3D', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-icon-double-keyboard-stand').click();
    await page.locator('canvas').last().click({ position: { x: 300, y: 180 } });
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(1);
    const el = (await getPlot(page, eventId)).pages[0].scene.elements[0];
    expect(el.iconId).toBe('double-keyboard-stand');
    expect(el.realWidth).toBeGreaterThan(4);
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });

  test('a selected icon centres in the riser or stage it is in, and a riser centres on the stage', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByTestId('stage-add-riser-button').click();
    await page.getByLabel('Zone left position').fill('3');
    await page.getByLabel('Zone upstage position').fill('2');
    await page.getByTestId('stage-zone-center-button').click();
    await expect(page.getByLabel('Zone left position')).not.toHaveValue('3');
    await page.getByTestId('stageplot-stage-panel-close-button').click();
    await waitForAutosave(page);
    let scene = (await getPlot(page, eventId)).pages[0].scene;
    const zone = scene.zones[0];
    expect(Math.abs(zone.x + zone.width / 2 - scene.stage.width / 2)).toBeLessThan(0.02);
    expect(Math.abs(zone.y + zone.depth / 2 - scene.stage.depth / 2)).toBeLessThan(0.02);

    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await page.getByTestId('stageplot-align-button').click();
    await page.getByTestId('stageplot-center-area-button').click();
    await expect(page.getByTestId('stageplot-center-note')).toContainText('Centred in');
    await waitForAutosave(page);
    scene = (await getPlot(page, eventId)).pages[0].scene;
    const mic = scene.elements[0];
    const target = (scene.zones[0].width * scene.zones[0].depth) > 0 && Math.hypot(((mic.x - scene.stage.x) / scene.scalePxPerUnit) - (zone.x + zone.width / 2), ((mic.y - scene.stage.y) / scene.scalePxPerUnit) - (zone.y + zone.depth / 2)) < 0.05;
    const onStage = Math.hypot(((mic.x - scene.stage.x) / scene.scalePxPerUnit) - scene.stage.width / 2, ((mic.y - scene.stage.y) / scene.scalePxPerUnit) - scene.stage.depth / 2) < 0.05;
    expect(target || onStage).toBe(true); // the riser and the stage share a centre here
  });

  test('a ground stack and a flown array are added from the PA dialog, placed beside the stage, and can be edited', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-deployment-ground').click();
    await page.getByTestId('pa-tops-input').fill('3');
    await page.getByTestId('pa-subs-input').fill('2');
    await expect(page.getByTestId('pa-summary')).toContainText('3 compact line array');
    await expect(page.getByTestId('pa-summary')).toContainText('2 18" sub');
    await page.getByTestId('pa-front-fills-input').fill('4');
    await page.getByTestId('pa-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(3);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    const stacks = scene.elements.filter((e) => e.iconId === 'pa-ground-stack');
    expect(stacks).toHaveLength(2);
    expect(stacks[0].pa).toMatchObject({ deployment: 'ground', tops: 3, subs: 2, side: 'l' });
    expect(stacks[0].x).toBeLessThan(scene.stage.x);
    expect(stacks[1].x).toBeGreaterThan(scene.stage.x + scene.stage.width * scene.scalePxPerUnit);
    expect(scene.elements.some((e) => e.iconId === 'pa-front-fill')).toBe(true);

    await page.getByTestId('stageplot-pa-button').click();
    await page.getByTestId('pa-preset-flown-concert').click();
    await page.getByTestId('pa-side-select').selectOption('l');
    await page.getByTestId('pa-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.filter((e) => e.iconId === 'pa-flown-array').length ?? 0).toBe(1);
    const flown = (await getPlot(page, eventId)).pages[0].scene.elements.find((e) => e.iconId === 'pa-flown-array');
    expect(flown.pa).toMatchObject({ deployment: 'flown', cabs: 12, flyHeight: 20, hungSubs: 4 });

    await page.getByTestId('stageplot-pa-button').click();
    await expect(page.getByTestId('pa-preview')).toBeVisible();
    await page.getByTestId('pa-modal').getByRole('button', { name: 'Cancel' }).click();
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });
});

test.describe('LED screens, trusses and small gear', () => {
  test('an LED screen and a truss are built from their dialogs, with the real-world numbers worked out', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);

    await page.getByTestId('stageplot-led-button').click();
    await page.getByTestId('led-mount-flown').click();
    await page.getByTestId('led-pitch-select').selectOption('2.6');
    await page.getByTestId('led-cols-input').fill('8');
    await page.getByTestId('led-rows-input').fill('5');
    await expect(page.getByTestId('led-spec-resolution')).toContainText('1536 × 960');
    await expect(page.getByTestId('led-spec-panels')).toContainText('40');
    await expect(page.getByTestId('led-spec-hoists')).toBeVisible();
    await page.getByTestId('led-mount-ground').click();
    await expect(page.getByTestId('led-spec-hoists')).toHaveCount(0);
    await page.getByTestId('led-content-text-input').fill('HEADLINER');
    await page.getByTestId('led-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(1);
    const led = (await getPlot(page, eventId)).pages[0].scene.elements[0];
    expect(led).toMatchObject({ iconId: 'led-wall', led: { pitch: 2.6, cols: 8, rows: 5, mount: 'ground', contentText: 'HEADLINER' } });
    expect(led.realWidth).toBeGreaterThan(13);

    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-preset-dj').click();
    await expect(page.getByTestId('truss-bom-bases')).toHaveText('2');
    await expect(page.getByTestId('truss-bom-corners')).toHaveText('2');
    await page.getByTestId('truss-structure-roof').click();
    await expect(page.getByTestId('truss-bom-bases')).toHaveText('4');
    await page.getByTestId('truss-structure-span').click();
    await expect(page.getByTestId('truss-bom-hoists')).toContainText('1-ton');
    await page.getByTestId('truss-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(2);
    const truss = (await getPlot(page, eventId)).pages[0].scene.elements.find((e) => e.iconId === 'truss-structure');
    expect(truss.truss).toMatchObject({ structure: 'span', trussType: 'tri12' });

    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });

  test('a full-width LED backdrop is fitted to the stage, flush with the back edge and standing on the floor', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-led-button').click();
    await expect(page.getByTestId('led-fit-note')).toContainText('panels');
    await page.getByTestId('led-rows-input').fill('5');
    await page.getByTestId('led-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(1);
    const scene = (await getPlot(page, eventId)).pages[0].scene;
    const led = scene.elements[0];
    const stageFt = scene.stage.width;
    expect(led.led).toMatchObject({ fit: 'stage', mount: 'ground', bottom: 0, rows: 5 });
    expect(led.realWidth).toBeLessThanOrEqual(stageFt);
    expect(led.realWidth).toBeGreaterThan(stageFt - 1.7); // less than one panel short of the stage width
    expect(Math.abs(led.x - (scene.stage.x + (scene.stage.width * scene.scalePxPerUnit) / 2))).toBeLessThan(1);
    // Flush with the back (upstage) edge: its back face is on the stage's top edge.
    expect(Math.abs(led.y - led.realDepth * scene.scalePxPerUnit / 2 - scene.stage.y)).toBeLessThan(1);
  });

  test('a perimeter truss is fitted to the stage, on the sides you choose, and follows a curved stage', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-perimeter').click();
    await expect(page.getByTestId('truss-perimeter-note')).toContainText('rectangular');
    await expect(page.getByTestId('truss-bom-bases')).toHaveText('6');
    await page.getByTestId('truss-sides-back').click();
    await expect(page.getByTestId('truss-bom-bases')).toHaveText('3');
    await page.getByTestId('truss-sides-three').click();
    await expect(page.getByTestId('truss-bom-bases')).toHaveText('5');
    await page.getByTestId('truss-support-select').selectOption('hoists');
    await expect(page.getByTestId('truss-bom-hoists')).toContainText('1-ton');
    await page.getByTestId('truss-support-select').selectOption('towers');
    await page.getByTestId('truss-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(1);
    let scene = (await getPlot(page, eventId)).pages[0].scene;
    expect(scene.elements[0].truss).toMatchObject({ structure: 'perimeter', stageShape: 'rectangle', support: 'towers', sides: { up: true, down: false, left: true, right: true } });
    expect(scene.elements[0].realWidth).toBe(scene.stage.width);
    expect(Math.abs(scene.elements[0].x - (scene.stage.x + (scene.stage.width * scene.scalePxPerUnit) / 2))).toBeLessThan(1);

    // On a round stage the same dialog builds curved truss.
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByLabel('Stage shape').selectOption('circle');
    await page.getByTestId('stageplot-stage-panel-close-button').click();
    await page.getByTestId('stageplot-truss-edit-button').waitFor({ state: 'hidden' }).catch(() => {});
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-perimeter').click();
    await expect(page.getByTestId('truss-perimeter-note')).toContainText('round');
    await expect(page.getByTestId('truss-bom-curved')).toContainText('radius');
    await page.getByTestId('truss-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(2);
    scene = (await getPlot(page, eventId)).pages[0].scene;
    expect(scene.elements[1].truss).toMatchObject({ structure: 'perimeter', stageShape: 'circle' });
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });

  test('LED walls and trusses show on the flat plot as line work that does not cover the gear', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-led-button').click();
    await page.getByTestId('led-apply-button').click();
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-perimeter').click();
    await page.getByTestId('truss-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(2);
    // A mic placed in the middle of the stage, inside the perimeter truss, is still selectable.
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await waitForAutosave(page);
    expect(((await getPlot(page, eventId)).pages[0].scene.elements || []).length).toBe(3);
  });

  test('items are hung from a truss: choose what, how many, how far apart, and custom positions', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-truss-button').click();
    await page.getByTestId('truss-structure-span').click();
    await page.getByTestId('truss-length-input').fill('30');
    await page.getByTestId('truss-add-hang').click();
    await page.getByTestId('truss-hang-item-select').selectOption('mover-spot');
    await page.getByTestId('truss-hang-count-input').fill('4');
    await page.getByTestId('truss-hang-spacing-input').fill('6');
    await page.getByTestId('truss-add-hang').click();
    await page.getByTestId('truss-hang-item-select').nth(1).selectOption('par-led');
    await page.getByTestId('truss-hang-count-input').nth(1).fill('6');
    await page.getByTestId('truss-add-custom-hang').click();
    await page.getByTestId('truss-custom-item-select').selectOption('banner');
    await page.getByTestId('truss-custom-at-input').fill('3');
    await expect(page.getByTestId('truss-hang-counts')).toContainText('4 × Moving head – spot');
    await expect(page.getByTestId('truss-hang-counts')).toContainText('6 × LED par (RGBW)');
    await expect(page.getByTestId('truss-hang-counts')).toContainText('1 × Banner');
    await expect(page.getByTestId('truss-hang-weight')).toContainText('11');
    await expect(page.getByTestId('truss-hang-dmx')).toContainText('144 channels');
    await page.getByTestId('truss-hang-spacing-input').nth(1).fill('10');
    await expect(page.getByTestId('truss-warnings')).toContainText('Only 3 of 6');
    await page.getByTestId('truss-hang-spacing-input').nth(1).fill('0');
    await page.getByTestId('truss-apply-button').click();
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.length ?? 0).toBe(1);
    const truss = (await getPlot(page, eventId)).pages[0].scene.elements[0].truss;
    expect(truss.hangs.map((h) => [h.item, h.count, h.spacing])).toEqual([['mover-spot', 4, 6], ['par-led', 6, 0]]);
    expect(truss.customHangs).toMatchObject([{ item: 'banner', at: 3, from: 'start' }]);
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
  });

  test('a DI box is placed at about 8 inches, not at the default icon size', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-icon-di-box').click();
    await page.locator('canvas').last().click({ position: { x: 300, y: 180 } });
    await expect.poll(async () => (await getPlot(page, eventId)).pages[0].scene.elements?.[0]?.realWidth ?? 0).toBeGreaterThan(0);
    const di = (await getPlot(page, eventId)).pages[0].scene.elements[0];
    expect(di.realWidth).toBeLessThan(1);
    expect(di.realDepth).toBeLessThan(0.6);
  });
});

test.describe('3D view', () => {
  test('opens an orbitable 3D view of the saved page and switches camera views', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await placeVocalMic(page);
    await page.getByTestId('stageplot-stage-button').click();
    await page.getByTestId('stage-add-riser-button').click();
    await page.getByTestId('stage-add-seating-select').selectOption('rows');
    await page.getByTestId('stageplot-stage-panel-close-button').click();
    await page.getByTestId('stageplot-3d-button').click();
    await expect(page.getByTestId('stageplot-3d-canvas')).toBeVisible({ timeout: 15000 });
    for (const view of ['top', 'side', 'angle', 'audience']) await page.getByTestId(`stageplot-3d-view-${view}`).click();
    // The canvas actually drew something (not a blank page).
    const drawn = await page.getByTestId('stageplot-3d-canvas').evaluate((canvas) => {
      const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height;
      const ctx = copy.getContext('2d'); ctx.drawImage(canvas, 0, 0);
      const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
      let different = 0; for (let i = 4; i < data.length; i += 4 * 97) if (data[i] !== data[0] || data[i + 1] !== data[1]) different += 1;
      return different;
    });
    expect(drawn).toBeGreaterThan(20);
  });
});

test.describe('image export', () => {
  test('downloads the page as a sharp PNG and as a vector SVG', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await placeVocalMic(page);
    await waitForAutosave(page);

    const [png] = await Promise.all([page.waitForEvent('download'), menuItem(page, 'stageplot-download-menu', 'stageplot-export-png-button')]);
    expect(png.suggestedFilename()).toMatch(/\.png$/);
    const pngBytes = await (await import('node:fs/promises')).readFile(await png.path());
    expect([...pngBytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(pngBytes.length).toBeGreaterThan(5000);

    const [svg] = await Promise.all([page.waitForEvent('download'), menuItem(page, 'stageplot-download-menu', 'stageplot-export-svg-button')]);
    expect(svg.suggestedFilename()).toMatch(/\.svg$/);
    const markup = (await (await import('node:fs/promises')).readFile(await svg.path())).toString('utf8');
    expect(markup).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(markup).toContain('AUDIENCE / DOWNSTAGE (DS)');
    expect(markup).toContain('Vocal Mic');
    expect(markup).not.toMatch(/<script/i);
  });
});


test.describe('section tabs', () => {
  test('tabs switch between plot, production list, backline, advancing and sent emails, and remember the tab on reload', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await expect(page.getByTestId('stageplot-tab-plot')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('stageplot-editor-root')).toBeVisible();
    await expect(page.getByTestId('stageplot-add-channel-button')).toBeHidden();

    await showTab(page, 'production');
    await expect(page.getByTestId('stageplot-add-channel-button')).toBeVisible();
    await expect(page.getByTestId('stageplot-editor-root')).toBeHidden();
    await page.getByTestId('stageplot-add-channel-button').click();
    await expect(page.getByTestId('stageplot-tab-production-badge')).toHaveText('1');

    await showTab(page, 'backline');
    await expect(page.getByTestId('stageplot-add-backline-item-button')).toBeVisible();
    await showTab(page, 'advancing');
    await expect(page.getByTestId('stageplot-advancing')).toBeVisible();
    await expect(page.getByTestId('stageplot-tab-advancing-badge')).toHaveText('0/4');
    await showTab(page, 'sent');
    await expect(page.getByText('No emails sent from here yet.')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('stageplot-tab-sent')).toHaveAttribute('aria-selected', 'true');
    await showTab(page, 'plot');
    await expect(page.getByTestId('stageplot-editor-root')).toBeVisible();
    // Switching away and back keeps the canvas as it was (nothing was thrown away).
    await placeVocalMic(page);
    await showTab(page, 'backline');
    await showTab(page, 'plot');
    await page.getByTestId('stageplot-undo-button').click();
    await waitForAutosave(page);
    expect((await getPlot(page, eventId)).pages[0].scene.elements).toHaveLength(0);

    // The email button is always available, whichever tab is open.
    await showTab(page, 'backline');
    await expect(page.getByTestId('stageplot-email-button')).toBeVisible();
  });
});

test('undoing an edit before it autosaves leaves the plot marked saved', async ({ page }) => {
  await signIn(page);
  const eventId = await createEvent(page);
  await openEditor(page, eventId);
  await placeVocalMic(page);
  await page.getByTestId('stageplot-undo-button').click();
  await expect(page.getByTestId('stageplot-save-status')).toHaveText('Saved');
});

test.describe('placing and sizing', () => {
  test('first opens that arrive together all get the same new plot', async ({ page }) => {
    await signIn(page);
    for (let round = 0; round < 3; round += 1) {
      const eventId = await createEvent(page);
      const responses = await Promise.all([1, 2, 3].map(() => page.request.get(`${API}/stage-plots/${eventId}`)));
      expect(responses.map((r) => r.status())).toEqual([200, 200, 200]);
      const plots = await Promise.all(responses.map(async (r) => (await r.json()).stagePlot));
      expect(new Set(plots.map((p) => p.id)).size).toBe(1);
      expect((await getPlot(page, eventId)).pages).toHaveLength(1);
    }
  });

  test('gear lands within 6 inches of where it is dropped, not on a 5 ft grid', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await expect(page.getByTestId('stageplot-snap-button')).toHaveText('Snap: 6 in');
    await placeVocalMic(page, { x: 300, y: 180 });
    await placeVocalMic(page, { x: 345, y: 180 });
    await waitForAutosave(page);
    const [a, b] = (await getPlot(page, eventId)).pages[0].scene.elements;
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.x - a.x).toBeLessThan(100); // 100 px is one 5 ft grid square
    expect(a.x % 10).toBe(0); // 10 px is 6 in
  });

  test('a stage size can be cleared and retyped', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.getByTestId('stageplot-stage-button').click();
    const width = page.getByTestId('stage-width-input');
    await width.click();
    await width.press('End');
    await width.press('Backspace');
    await width.press('Backspace');
    await expect(width).toHaveValue('');
    await width.pressSequentially('32');
    await width.press('Enter');
    await expect(width).toHaveValue('32');
    await width.fill('-5');
    await width.press('Tab');
    await expect(width).toHaveValue('32');
  });

  test('a failed AI request keeps the typed text', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await page.route('**/ai-review', (route) => route.fulfill({ status: 502, json: { error: 'The AI is unavailable.' } }));
    await showTab(page, 'production');
    const input = page.getByTestId('stage-plot-ai-prompt-input');
    await input.fill('two vocal mics');
    await page.getByTestId('stage-plot-ai-prompt-submit-button').click();
    await expect(page.getByText('The AI is unavailable.')).toBeVisible();
    await expect(input).toHaveValue('two vocal mics');
  });
});

test.describe('ease of use', () => {
  const elements = async (page, eventId) => (await getPlot(page, eventId)).pages[0].scene.elements;

  test('arrow keys nudge and the usual copy shortcuts work on the selected icon', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await placeVocalMic(page);
    await selectPlacedMic(page, canvas);
    await waitForAutosave(page);
    const [before] = await elements(page, eventId);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await waitForAutosave(page);
    const [moved] = await elements(page, eventId);
    expect([moved.x - before.x, moved.y - before.y]).toEqual([10, 40]);
    await page.keyboard.press('ControlOrMeta+d');
    await expect.poll(async () => (await elements(page, eventId)).length).toBe(2);
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await elements(page, eventId)).length).toBe(3);
  });

  test('a save that failed offline goes through when the connection returns', async ({ page, context }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await context.setOffline(true);
    await placeVocalMic(page);
    await expect(page.getByTestId('stageplot-save-status')).toContainText('retry', { timeout: 15_000 });
    await context.setOffline(false);
    await waitForAutosave(page);
    expect(await elements(page, eventId)).toHaveLength(1);
  });

  test('a collision with another tab can keep both versions', async ({ page, context }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    await waitForAutosave(page); // keeping the default stage is itself a change
    const other = await context.newPage();
    await openEditor(other, eventId, { keepSetupCard: true }); // already set up by the first tab
    await placeVocalMic(page);
    await waitForAutosave(page);
    await placeVocalMic(other, { x: 420, y: 180 });
    await other.getByTestId('stageplot-keep-copy-button').click();
    await expect(other.getByTestId('stageplot-save-status')).toHaveText('Saved');
    const { pages } = await getPlot(page, eventId);
    expect(pages.sort((a, b) => a.order - b.order).map((p) => p.scene.elements.length)).toEqual([1, 1]);
  });

  test('on a phone the drawing comes before the gear list and both fit the width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await page.locator('canvas').last().boundingBox();
    const gear = await page.getByTestId('stageplot-icon-vocal-mic').boundingBox();
    expect(canvas.y).toBeLessThan(gear.y);
    expect(canvas.x + canvas.width).toBeLessThanOrEqual(391);
  });
});


test.describe('AI review of the production list', () => {
  test('the assistant asks, fills in empty details, adds rows and never overwrites what was typed', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'AI Review Gig');
    await openEditor(page, eventId);
    await showTab(page, 'production');
    const post = async (data) => (await (await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data })).json()).channel;
    await post({ source: 'Bass', preferredDevice: 'My own DI' });
    await post({ source: 'Kick In' });
    await page.reload();
    await showTab(page, 'production');

    // Turn 1: the assistant opens with a question. Turn 2: after the answer it has the suggestions and says it is done.
    const bodies = [];
    const suggestions = [
      { id: 's0', action: 'add', source: 'Snare Top', inputType: 'mic', standType: 'boom', connectionType: 'xlr', preferredDevice: 'Shure SM57', reason: 'Every kit needs one' },
      { id: 's1', action: 'fill', channelNumber: 2, channelId: 'x', source: 'Kick In', inputType: 'mic', preferredDevice: 'Beta 91A', reason: 'Standard' },
      { id: 's2', action: 'fill', channelNumber: 1, channelId: 'x', source: 'Bass', inputType: 'di', preferredDevice: 'Radial JDI', reason: 'Standard' },
    ];
    await page.route('**/ai-review', async (route) => {
      bodies.push(route.request().postDataJSON());
      const second = bodies.length > 1;
      await route.fulfill({ json: second
        ? { reply: 'Bass on a DI it is. That completes the kit and bass.', quickReplies: [], done: true, suggestions }
        : { reply: 'I see a bass and a kick. Amp mic or DI for the bass?', quickReplies: ['Amp mic', 'DI'], done: false, suggestions: suggestions.slice(0, 1) } });
    });
    await page.getByTestId('stage-plot-ai-prompt-input').fill('Give ideas based on my stage plot of what this production list needs?');
    await page.getByTestId('stage-plot-ai-prompt-submit-button').click();
    await expect(page.getByTestId('stage-plot-ai-chat')).toContainText('Amp mic or DI for the bass?');
    expect(bodies[0].messages).toEqual([{ role: 'user', text: 'Give ideas based on my stage plot of what this production list needs?' }]);
    await page.getByTestId('stage-plot-ai-quick-replies').getByRole('button', { name: 'DI', exact: true }).click();
    await expect(page.getByTestId('stage-plot-ai-chat')).toContainText('That completes the kit and bass.');
    expect(bodies[1].messages.slice(1)).toEqual([{ role: 'assistant', text: 'I see a bass and a kick. Amp mic or DI for the bass?' }, { role: 'user', text: 'DI' }]);
    // A typed reply works too, and a row can be unticked before applying.
    await page.getByLabel('Add Snare Top').uncheck();
    await expect(page.getByTestId('stage-plot-ai-apply-button')).toContainText('Apply 2 selected');
    await page.getByLabel('Add Snare Top').check();
    await page.getByTestId('stage-plot-ai-apply-button').click();

    await expect.poll(async () => {
      const plot = await getPlot(page, eventId);
      return plot.channels.map((c) => `${c.source}|${c.inputType || ''}|${c.preferredDevice || ''}`).sort().join(' ; ');
    }).toBe('Bass|di|My own DI ; Kick In|mic|Beta 91A ; Snare Top|mic|Shure SM57');
  });
});


test.describe('production list groups', () => {
  test('rows can be grouped, shown in sections, renamed together, and the AI can fill groups and add PA to Systems', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'Group Gig');
    await openEditor(page, eventId);
    const post = async (data) => (await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data })).json();
    await post({ source: 'Kick In', groupName: 'Drums' });
    await post({ source: 'Snare Top', groupName: 'Drums' });
    await post({ source: 'Lead Vocal', groupName: 'Vocals' });
    await post({ source: 'Talkback' });
    await page.reload();
    await showTab(page, 'production');

    // Sections appear because rows have groups; ungrouped rows land under Other.
    const headings = page.getByTestId('stageplot-group-heading');
    await expect(headings).toHaveText([/Drums/, /Vocals/, /Other/]);
    await page.getByTestId('stageplot-group-toggle').click();
    await expect(headings).toHaveCount(0);
    await page.getByTestId('stageplot-group-toggle').click();

    // Renaming a group relabels every row in it.
    await headings.first().getByRole('button', { name: 'Rename' }).click();
    await page.getByTestId('stageplot-group-rename-input').fill('Percussion');
    await page.getByTestId('stageplot-group-rename-input').press('Enter');
    await expect.poll(async () => (await getPlot(page, eventId)).channels.filter((c) => c.groupName === 'Percussion').length).toBe(2);

    // The AI fills the missing group and adds the PA to the backline in Systems.
    await page.route('**/ai-review', (route) => route.fulfill({ json: {
      reply: 'Grouped the talkback and added a PA.', quickReplies: [], done: true,
      suggestions: [
        { id: 's0', action: 'fill', channelNumber: 4, channelId: 'x', source: 'Talkback', groupName: 'Systems', reason: 'Not an instrument' },
        { id: 's1', action: 'add_backline', item: 'Line array PA', quantity: 2, groupName: 'Systems', reason: 'Venue needs the PA spec' },
      ],
    } }));
    await page.getByTestId('stage-plot-ai-review-button').click();
    await expect(page.getByTestId('stage-plot-ai-chat')).toContainText('added a PA');
    await page.getByTestId('stage-plot-ai-apply-button').click();
    await expect.poll(async () => {
      const plot = await getPlot(page, eventId);
      return `${plot.channels.find((c) => c.source === 'Talkback')?.groupName}|${plot.backlineItems.map((b) => `${b.item}:${b.quantity}:${b.groupName}`).join(',')}`;
    }).toBe('Systems|Line array PA:2:Systems');
  });
});


test.describe('groups on the shared page and the emailed rider', () => {
  test('the public page shows group headings on the production list and the backline', async ({ page, browser }) => {
    await signIn(page);
    const eventId = await createEvent(page, 'Group Share Gig');
    await openEditor(page, eventId);
    for (const row of [{ source: 'Kick In', groupName: 'Drums' }, { source: 'Lead Vocal', groupName: 'Vocals' }]) await page.request.post(`${API}/stage-plots/${eventId}/channels`, { data: row });
    await page.request.post(`${API}/stage-plots/${eventId}/backline-items`, { data: { item: 'Line array PA', quantity: 2, groupName: 'Systems' } });
    await page.request.post(`${API}/stage-plots/${eventId}/backline-items`, { data: { item: 'Bass amp', quantity: 1, groupName: 'Guitars' } });
    const created = await page.request.post(`${API}/stage-plots/${eventId}/share`, { data: { expiration: { preset: '30_days' } } });
    expect(created.status(), await created.text()).toBe(201);
    const token = (await created.json()).share.url.split('/stage-plot/')[1];

    const visitor = await browser.newContext();
    const pub = await visitor.newPage();
    await pub.goto(`/stage-plot/${token}`);
    await pub.getByRole('button', { name: 'Production List' }).click();
    await expect(pub.getByTestId('public-group-heading').filter({ visible: true })).toHaveText(['Drums', 'Vocals']);
    await pub.getByRole('button', { name: 'Backline' }).click();
    await expect(pub.getByTestId('public-group-heading').filter({ visible: true })).toHaveText(['Guitars', 'Systems']);
    await visitor.close();
  });
  test('the emailed rider puts a heading row before each group', async ({ page }) => {
    await signIn(page);
    const html = await page.evaluate(async () => {
      const { buildStagePlotViewsHtml } = await import('/src/lib/stagePlotEmail.js');
      return (await buildStagePlotViewsHtml({
        eventId: 'e', event: {}, businessInfo: {}, checked: { channels: true, backlineItems: true },
        stagePlot: { pages: [], riderNotes: {}, channels: [{ channelNumber: 1, source: 'Kick In', groupName: 'Drums' }, { channelNumber: 2, source: 'Lead Vocal', groupName: 'Vocals' }], backlineItems: [{ item: 'Line array PA', quantity: 1, groupName: 'Systems' }] },
      })).html;
    });
    expect(html.indexOf('Drums')).toBeGreaterThan(-1);
    expect(html.indexOf('Drums')).toBeLessThan(html.indexOf('Kick In'));
    expect(html.indexOf('Vocals')).toBeLessThan(html.indexOf('Lead Vocal'));
    expect(html.indexOf('Systems')).toBeLessThan(html.indexOf('Line array PA'));
  });
  test('a selected icon never shows its selection highlight in the exported picture', async ({ page }) => {
    await signIn(page);
    const eventId = await createEvent(page);
    await openEditor(page, eventId);
    const canvas = await placeVocalMic(page);
    await waitForAutosave(page);
    const download = async () => {
      const [png] = await Promise.all([page.waitForEvent('download'), menuItem(page, 'stageplot-download-menu', 'stageplot-export-png-button')]);
      return (await import('node:fs/promises')).readFile(await png.path());
    };
    const unselected = await download();
    await selectPlacedMic(page, canvas);
    await expect(page.getByTestId('stageplot-duplicate-button')).toBeEnabled();
    const selected = await download();
    expect(selected.equals(unselected)).toBe(true);
  });
});

// The toolbar leads with what most people use: selection tools appear only with a selection, rarer tools sit under "More" and "Tidy".
test('the toolbar shows selection tools only with a selection, and keeps rarer tools under More and Tidy', async ({ page }) => {
  await signIn(page);
  const eventId = await createEvent(page);
  await openEditor(page, eventId);
  await expect(page.getByTestId('stageplot-duplicate-button')).toHaveCount(0);
  await expect(page.getByTestId('stageplot-delete-selected-button')).toHaveCount(0);
  await expect(page.getByTestId('stageplot-arrow-button')).toHaveCount(0);
  await expect(page.getByTestId('stageplot-center-all-button')).toHaveCount(0);

  await page.getByTestId('stageplot-tools-more-button').click();
  await expect(page.getByTestId('stageplot-note-button')).toBeVisible();
  await expect(page.getByTestId('stageplot-text-button')).toBeVisible();
  await expect(page.getByTestId('stageplot-calibrate-button')).toBeVisible();
  await page.getByTestId('stageplot-arrow-button').click();
  await expect(page.getByTestId('stageplot-tools-more-button')).toContainText('Arrow');
  await page.getByRole('button', { name: 'Select', exact: true }).click();

  await page.getByTestId('stageplot-tidy-more-button').click();
  await expect(page.getByTestId('stageplot-center-all-button')).toBeVisible();
  await expect(page.getByTestId('stageplot-auto-align-all-button')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stageplot-center-all-button')).toHaveCount(0);

  const canvas = await placeVocalMic(page);
  await selectPlacedMic(page, canvas);
  await expect(page.getByTestId('stageplot-duplicate-button')).toBeVisible();
  await expect(page.getByTestId('stageplot-delete-selected-button')).toBeVisible();
});
