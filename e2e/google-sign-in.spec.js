import { expect, test } from '@playwright/test';

const API = 'http://127.0.0.1:4100/api';

// Google sign-in is only offered when the server has it set up. These checks run without Google configured, and with the
// status answer faked on, to cover both pages the visitor can see.
test('the sign-in page hides Google when it is not set up, and every failure lands back with a plain message', async ({ page, request }) => {
  expect((await (await request.get(`${API}/auth/google/status`)).json()).configured).toBe(false);
  await page.goto('/auth');
  await expect(page.getByTestId('auth-signin-submit-button')).toBeVisible();
  await expect(page.getByTestId('auth-google-signin-button')).toHaveCount(0);

  // Starting without setup, or returning with a bad or foreign state, never signs anyone in.
  const start = await request.get(`${API}/auth/google/start`, { maxRedirects: 0 });
  expect(start.status()).toBe(302);
  expect(start.headers().location).toContain('google=error');
  const callback = await request.get(`${API}/auth/google/callback?code=x&state=nope`, { maxRedirects: 0 });
  expect(callback.status()).toBe(302);
  expect(callback.headers().location).toContain('google=error');
  expect((await request.get(`${API}/auth/me`)).status()).toBe(401);

  await page.goto('/auth?google=error&message=' + encodeURIComponent('Google sign-in was cancelled.'));
  await expect(page.getByText('Google sign-in was cancelled.')).toBeVisible();
});

test('when Google is set up, the sign-in page offers it, and sign-up offers it only with a plan chosen', async ({ page }) => {
  await page.route('**/auth/google/status', (route) => route.fulfill({ json: { configured: true } }));
  await page.goto('/auth');
  const signIn = page.getByTestId('auth-google-signin-button');
  await expect(signIn).toBeVisible();
  expect(await signIn.getAttribute('href')).toMatch(/\/auth\/google\/start\?mode=signin$/);

  await page.goto('/auth?mode=signup&plan=team&interval=year');
  const signUp = page.getByTestId('auth-google-signup-button');
  await expect(signUp).toBeVisible();
  const href = await signUp.getAttribute('href');
  expect(href).toContain('mode=signup');
  expect(href).toContain('plan=team');
  expect(href).toContain('interval=year');
});
