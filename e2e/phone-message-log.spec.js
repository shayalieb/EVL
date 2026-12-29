import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Texts and WhatsApp messages sent from the user's own phone, recorded by hand in GigWorks.
const API = 'http://127.0.0.1:4100/api';

async function login(request) {
  const res = await request.post(`${API}/auth/login`, { data: { email: E2E.email, password: E2E.password } });
  expect(res.ok()).toBeTruthy();
}
async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}
const post = (request, data) => request.post(`${API}/message-log`, { data });

test('logging a phone message validates input and keeps it with the client', async ({ request }) => {
  await login(request);
  const phoneless = await post(request, { clientId: 'e2e-client', channel: 'whatsapp', direction: 'outbound', body: 'Hi' });
  expect(phoneless.status()).toBe(409);

  const update = await request.patch(`${API}/clients/e2e-client`, { data: { firstName: 'Casey', lastName: 'Client', email: 'client@e2e.test', phone: '(555) 123-4567' } });
  expect(update.ok()).toBeTruthy();

  expect((await post(request, { clientId: 'e2e-client', channel: 'fax', direction: 'outbound', body: 'Hi' })).status()).toBe(400);
  expect((await post(request, { clientId: 'e2e-client', channel: 'sms', direction: 'sideways', body: 'Hi' })).status()).toBe(400);
  expect((await post(request, { clientId: 'e2e-client', channel: 'sms', direction: 'outbound', body: '   ' })).status()).toBe(400);
  expect((await post(request, { channel: 'sms', direction: 'outbound', body: 'Hi' })).status()).toBe(400);
  expect((await post(request, { clientId: 'e2e-client', channel: 'sms', direction: 'outbound', body: 'Hi', occurredAt: new Date(Date.now() + 86_400_000).toISOString() })).status()).toBe(400);
  expect((await post(request, { clientId: 'nope', channel: 'sms', direction: 'outbound', body: 'Hi' })).status()).toBe(404);

  const ok = await post(request, { clientId: 'e2e-client', channel: 'whatsapp', direction: 'inbound', body: 'Sounds good <b>thanks</b>' });
  expect(ok.status()).toBe(201);
  const list = await (await request.get(`${API}/client-messages/e2e-client`)).json();
  const logged = list.messages.find((m) => m.loggedManually);
  expect(logged.direction).toBe('inbound');
  expect(logged.body).not.toContain('<b>');
});

test('the messages tab opens your own WhatsApp, asks if you sent it, then logs it', async ({ page, request }) => {
  await login(request);
  await request.patch(`${API}/clients/e2e-client`, { data: { firstName: 'Casey', lastName: 'Client', email: 'client@e2e.test', phone: '(555) 123-4567' } });
  await signIn(page);
  await page.goto('/clients/e2e-client?tab=messages&channel=whatsapp');
  await page.getByTestId('client-text-input').fill('Running 10 minutes late');
  const link = page.getByTestId('phone-send-open');
  await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/15551234567\?text=Running/);
  await page.evaluate(() => { document.querySelector('[data-testid="phone-send-open"]').addEventListener('click', (e) => e.preventDefault()); });
  await link.click();
  await page.getByTestId('phone-send-yes').click();
  await expect(page.getByTestId('client-message-text').filter({ hasText: 'Running 10 minutes late' })).toBeVisible();
  await expect(page.getByTestId('client-message-text').filter({ hasText: 'from your phone' }).first()).toBeVisible();
  await expect(page.getByTestId('client-text-input')).toHaveValue('');
});
