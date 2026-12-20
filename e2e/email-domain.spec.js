import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// The provider is stubbed here; the server rules are covered by emailDomains.integration.js.
async function open(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/settings?tab=emailDomain');
  const tab = page.getByTestId('settings-tab-emailDomain');
  if (await tab.isVisible()) await tab.click();
}

const pending = { domain: 'mail.acme.test', isCustomDomain: true, status: 'pending', sendingStatus: 'pending', receivingStatus: 'pending', dnsRecords: [{ type: 'TXT', name: 'send.mail', value: 'v=spf1 include:amazonses.com ~all', status: 'pending' }] };

for (const [label, viewport] of [['laptop', { width: 1366, height: 850 }], ['phone', { width: 390, height: 844 }]]) {
  test(`email domain: confirm a domain that already has mail, then check DNS, on a ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const sent = [];
    let domain = null;
    await page.route('**/api/email-domains', (route) => route.fulfill({ json: { domain, rootDomain: 'gigworks.io' } }));
    await page.route('**/api/email-domains/custom-domain', async (route) => {
      const body = route.request().postDataJSON();
      sent.push(body);
      if (!body.confirmExistingMail) return route.fulfill({ status: 409, json: { error: 'mail.acme.test already receives email.', code: 'DOMAIN_HAS_EMAIL' } });
      domain = pending;
      return route.fulfill({ status: 201, json: { domain } });
    });
    await page.route('**/api/email-domains/check-dns', (route) => route.fulfill({ json: { check: { domain: 'mail.acme.test',
      records: [{ type: 'TXT', host: 'send.mail.acme.test', result: 'doubled', message: 'The domain was added twice.' }],
      dmarc: { type: 'TXT', host: '_dmarc.mail.acme.test', result: 'missing', expected: 'v=DMARC1; p=none;', message: 'Recommended.' } } } }));

    await open(page);
    await page.getByTestId('settings-email-domain-customdomain-input').fill('mail.acme.test');
    await page.getByTestId('settings-email-domain-create-custom-button').click();
    await page.getByRole('button', { name: 'Use it anyway' }).click();
    await expect(page.getByTestId('settings-email-domain-status-badge')).toBeVisible();
    expect(sent.map((body) => !!body.confirmExistingMail)).toEqual([false, true]);

    await page.getByTestId('settings-email-domain-check-dns-button').click();
    const results = page.getByTestId('settings-email-domain-dns-results');
    await expect(results).toContainText('The domain was added twice.');
    await expect(results).toContainText('v=DMARC1; p=none;');
    expect(await page.evaluate(() => { const main = document.querySelector('#main-content') || document.querySelector('main'); return main.scrollWidth - main.clientWidth; })).toBeLessThanOrEqual(1);
  });
}
