import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

const availability = (over = {}) => ({
  email: { ready: true, reason: null, address: 'client@e2e.test' },
  sms: { ready: true, reason: null, consent: 'opted_in', phone: '+15551230001', phoneDisplay: '(555) 123-0001', from: '(555) 000-1111' },
  whatsapp: { ready: false, reason: 'window_closed', consent: 'opted_in', phone: '+15551230001', phoneDisplay: '(555) 123-0001', windowUntil: null },
  ...over,
});
const now = Date.now();
const stamp = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();

test('client messages: read email, SMS and WhatsApp, reply with rich text and attachments', async ({ page }) => {
  await signIn(page);
  let sent = null;
  await page.route('**/api/client-messages/e2e-client', async (route) => {
    await route.fulfill({ json: {
      availability: availability(), canSend: true, repliesTracked: true, hasMore: false,
      threads: [],
      messages: [
        { id: 'm1', threadId: 't1', channel: 'email', direction: 'inbound', subject: 'Date question', body: '<p>Can we move to <b>June 5</b>?</p>', fromAddress: 'client@e2e.test', toAddress: 'hello@x.test', deliveryStatus: 'received', readAt: stamp(60), createdAt: stamp(120), attachments: [{ id: 'a1', filename: 'venue.pdf', contentType: 'application/pdf', size: 2048 }] },
        { id: 'm2', threadId: 't2', channel: 'sms', direction: 'outbound', subject: 'Text messages', body: 'Running 10 min late', fromAddress: '+15550001111', toAddress: '+15551230001', deliveryStatus: 'delivered', readAt: stamp(50), createdAt: stamp(50), sentByName: 'Browser Owner', attachments: [] },
        { id: 'm3', threadId: 't3', channel: 'whatsapp', direction: 'inbound', subject: 'WhatsApp', body: 'No problem!', fromAddress: '+15551230001', toAddress: '+15550002222', deliveryStatus: 'received', readAt: stamp(40), createdAt: stamp(40), attachments: [] },
      ],
    } });
  });
  await page.route('**/api/client-messages/e2e-client/send', async (route) => {
    sent = route.request().postData();
    await route.fulfill({ status: 201, json: { ok: true } });
  });

  await page.goto('/clients/e2e-client?tab=messages&channel=email');
  await expect(page.getByTestId('client-messages-panel')).toBeVisible();
  await expect(page.getByTestId('client-message-email')).toContainText('Can we move to June 5?');
  await expect(page.getByRole('button', { name: /venue.pdf/ })).toBeVisible();
  await expect(page.getByTestId('client-message-text')).toHaveCount(2);

  // Filter by channel.
  await page.getByRole('tab', { name: 'WhatsApp', exact: true }).first().click();
  await expect(page.getByTestId('client-message-text')).toHaveCount(1);
  await expect(page.getByTestId('client-message-email')).toHaveCount(0);
  await page.getByRole('tab', { name: 'All', exact: true }).click();

  // Reply to the email with rich text and an attachment.
  await page.getByTestId('client-message-reply').click();
  await expect(page.getByTestId('client-email-subject')).toHaveValue('Re: Date question');
  await page.getByTestId('client-email-editor').click();
  await page.keyboard.type('June 5 works for us');
  await page.getByTestId('rich-text-toolbar-bullets-button').click();
  await page.keyboard.type('Arrive at 5pm');
  await page.getByTestId('client-email-attachments').setInputFiles({ name: 'schedule.txt', mimeType: 'text/plain', buffer: Buffer.from('Schedule') });
  await page.getByTestId('client-message-send').click();
  await expect.poll(() => sent).toContain('Re: Date question');
  expect(sent).toContain('schedule.txt');
  expect(sent).toContain('<li>');
  expect(sent).toContain('name="threadId"');

  // WhatsApp is blocked outside the 24-hour window and says why.
  await page.getByTestId('client-compose-whatsapp').click();
  await expect(page.getByTestId('client-compose-unavailable')).toContainText('24 hours');

  // A text goes out as plain text.
  await page.getByTestId('client-compose-sms').click();
  await page.getByTestId('client-text-input').fill('See you at 5');
  sent = null;
  await page.getByTestId('client-message-send').click();
  await expect.poll(() => sent).toContain('See you at 5');
  expect(sent).toContain('name="channel"');
});

test('client messages: texts need the client\'s permission and the page offers the quick actions', async ({ page }) => {
  await signIn(page);
  await page.goto('/clients/e2e-client');
  await page.getByTestId('client-detail-message-sms').click();
  await expect(page).toHaveURL(/tab=messages&channel=sms|channel=sms&tab=messages/);
  await expect(page.getByTestId('client-messages-panel')).toBeVisible();
  // The e2e client has no phone number and the server has no SMS provider.
  await expect(page.getByTestId('client-compose-unavailable')).toBeVisible();
  await page.getByTestId('client-compose-email').click();
  await expect(page.getByTestId('client-email-editor')).toBeVisible();
});
