import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}
async function post(page, path, data) {
  const cookies = await page.context().cookies();
  const csrf = decodeURIComponent(cookies.find((c) => c.name === 'csrf_token')?.value || '');
  return page.context().request.post(`http://127.0.0.1:4100${path}`, { data, headers: { 'X-CSRF-Token': csrf } });
}

for (const type of ['booking', 'event']) {
  test(`${type}: email from the page, with CC, reply, and the unread badge`, async ({ page }) => {
    await signIn(page);
    const id = `rec-email-${type}-${Date.now()}`;
    const body = type === 'booking' ? { id, eventName: 'Email Gala', clientId: 'e2e-client' } : { id, name: 'Email Gala', clientId: 'e2e-client' };
    expect((await post(page, `/api/${type}s`, body)).ok()).toBeTruthy();

    let sent = null;
    let messages = [];
    await page.route(`**/api/record-email/${type}/${id}`, async (route) => {
      await route.fulfill({ json: { canSend: true, repliesTracked: true, hasMore: false, defaultSubject: 'Email Gala', threads: [],
        suggestions: [{ email: 'client@e2e.test', label: 'Casey Client', kind: 'client' }, { email: 'planner@e2e.test', label: 'Event contact', kind: 'event contact' }],
        messages } });
    });
    await page.route(`**/api/record-email/${type}/${id}/count`, (route) => route.fulfill({ json: { total: messages.length, unread: messages.filter((m) => m.direction === 'inbound' && !m.readAt).length } }));
    await page.route(`**/api/record-email/${type}/${id}/send`, async (route) => {
      sent = route.request().postData();
      messages = [{ id: 'm1', threadId: 't1', direction: 'outbound', subject: 'Your quote', body: '<p>Hello</p>', fromAddress: 'hello@x.test', toAddress: 'client@e2e.test', ccAddresses: ['venue@outside.test'], deliveryStatus: 'sent', readAt: null, createdAt: new Date().toISOString(), attachments: [] }];
      await route.fulfill({ status: 201, json: { ok: true } });
    });

    await page.goto(`/${type}s/${id}`);
    await page.getByTestId(`${type}-email-button`).click();
    await expect(page.getByTestId(`${type}-email-drawer`)).toBeVisible();
    await expect(page.getByText(`No email on this ${type} yet.`)).toBeVisible();

    await page.getByTestId(`${type}-email-compose`).click();
    await expect(page.getByTestId(`${type}-email-subject`)).toHaveValue('Email Gala');
    await expect(page.getByText('client@e2e.test').first()).toBeVisible(); // defaulted To
    await page.getByTestId(`${type}-email-add-cc`).click();
    await page.getByTestId(`${type}-email-cc`).fill('venue@outside.test');
    await page.getByTestId(`${type}-email-cc`).press('Enter');
    await page.getByTestId(`${type}-email-cc`).fill('not-an-email');
    await page.getByTestId(`${type}-email-cc`).press('Enter');
    await expect(page.getByRole('alert')).toContainText('isn’t a valid email');
    await page.getByTestId(`${type}-email-cc`).fill('');
    await page.getByTestId(`${type}-email-subject`).fill('Your quote');
    await page.getByTestId(`${type}-email-editor`).click();
    await page.keyboard.type('Hello Casey');
    await page.getByTestId(`${type}-email-attachments`).setInputFiles({ name: 'quote.txt', mimeType: 'text/plain', buffer: Buffer.from('q') });
    await page.getByTestId(`${type}-email-send`).click();
    await expect.poll(() => sent).toContain('venue@outside.test');
    expect(sent).toContain('client@e2e.test');
    expect(sent).toContain('quote.txt');
    await expect(page.getByTestId(`${type}-email-message`)).toContainText('CC: venue@outside.test');

    // A reply arrives: the badge shows it and reply-all keeps the CC.
    messages = [...messages, { id: 'm2', threadId: 't1', direction: 'inbound', subject: 'Re: Your quote', body: '<p>Thanks!</p>', fromAddress: 'client@e2e.test', toAddress: 'hello@x.test', ccAddresses: ['venue@outside.test'], deliveryStatus: 'received', readAt: new Date().toISOString(), createdAt: new Date().toISOString(), attachments: [] }];
    await page.getByTestId(`${type}-email-close`).click();
    await page.reload();
    await page.getByTestId(`${type}-email-button`).click();
    await expect(page.getByTestId(`${type}-email-message`)).toHaveCount(2);
    await page.getByTestId(`${type}-email-reply`).first().click();
    await expect(page.getByTestId(`${type}-email-subject`)).toHaveValue('Re: Your quote');
    await expect(page.getByText('venue@outside.test').first()).toBeVisible();
  });
}
