import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// Sending a contract from the assistant is a legal act, so the card must stop the user first.
test('sending a contract from chat requires reviewing the legal disclosure', async ({ page }) => {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home/);

  let confirmBody = null;
  await page.route('**/api/assistant/messages', (route) => route.fulfill({ json: {
    messages: [{ id: 'm1', role: 'assistant', content: 'Review the details below.', createdAt: new Date().toISOString() }],
    pendingActions: [{ id: 'p1', type: 'send_contract', description: 'Email the contract for Grand Gala to client@e2e.test — $1,000.00', candidates: [], expiresAt: new Date(Date.now() + 3_600_000).toISOString(), requiresLegalAcknowledgement: true, bookingId: 'b1' }],
  } }));
  await page.route('**/api/assistant/confirm-action', async (route) => {
    confirmBody = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { type: 'send_contract', targetType: 'booking', result: { id: 'b1' } } });
  });

  await page.getByTestId('assistant-open-button').click();
  const card = page.getByTestId('assistant-action-card');
  await expect(card).toContainText('Email the contract for Grand Gala');
  await card.getByTestId('assistant-action-confirm-button').click();

  // The disclosure appears first; nothing has been sent.
  const dialog = page.getByTestId('assistant-legal-disclosure');
  await expect(dialog).toContainText('legal document');
  await expect(dialog).toContainText('read it in full before sending');
  expect(confirmBody).toBeNull();
  await expect(page.getByTestId('assistant-legal-review-link')).toHaveAttribute('href', '/bookings/b1?tab=contract');
  await expect(page.getByTestId('assistant-legal-send-button')).toBeDisabled();

  // "Not yet" backs out without sending.
  await page.getByTestId('assistant-legal-cancel-button').click();
  await expect(dialog).toBeHidden();
  expect(confirmBody).toBeNull();

  // Acknowledging unlocks the send, which passes the acknowledgement to the server.
  await card.getByTestId('assistant-action-confirm-button').click();
  await page.getByTestId('assistant-legal-acknowledge-checkbox').check();
  await page.getByTestId('assistant-legal-send-button').click();
  await expect.poll(() => confirmBody).toMatchObject({ proposalId: 'p1', acknowledged: true });
});
