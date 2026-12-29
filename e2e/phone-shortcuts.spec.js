import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

test('the app can be installed on a phone: manifest, icons and an Ask shortcut', async ({ page, request }) => {
  await page.goto('/auth');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/home');
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  expect((await request.get('/app-icons/apple-touch-icon.png')).status()).toBe(200);
  expect(manifest.shortcuts.some((shortcut) => shortcut.url === '/home?assistant=1')).toBe(true);
});

test('the home-screen "Ask" shortcut opens the assistant', async ({ page }) => {
  await signIn(page);
  await page.goto('/home?assistant=1');
  await expect(page.getByTestId('assistant-modal')).toBeVisible();
  await expect(page).toHaveURL(/\/home$/);
});

test('dictation fills the question box for review and never sends by itself', async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'add a client' }]] }); setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'add a client named Dana Cohen' }]] }); this.onend?.(); }, 50); }, 50); }
      stop() { this.onend?.(); }
      abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
  });
  let asked = 0;
  await page.route('**/api/assistant/ask-stream', (route) => { asked += 1; return route.abort(); });
  await signIn(page);
  await page.goto('/home?assistant=1');
  await expect(page.getByTestId('assistant-modal')).toBeVisible();
  await page.getByTestId('assistant-mic-button').click();
  await expect(page.getByTestId('assistant-input-textarea')).toHaveValue('add a client named Dana Cohen');
  await expect(page.getByTestId('assistant-mic-button')).toHaveText(/Dictate/);
  expect(asked).toBe(0);
});
