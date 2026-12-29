import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// The assistant's reply streams in, shows what it checked (with links to the real records),
// and offers follow-up questions. The model itself is replaced here; the stream format and
// the chat window are the real ones.
async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

test('a streamed answer shows its sources and follow-up questions, and a follow-up can be asked in one click', async ({ page }) => {
  await signIn(page);
  const asked = [];
  await page.route('**/api/assistant/ask-stream', async (route) => {
    asked.push(JSON.parse(route.request().postData()).question);
    const first = asked.length === 1;
    const done = first
      ? { answer: 'You have **1** overdue invoice.', pendingAction: null, link: null, meta: { sources: { checked: ['overdue invoices'], records: [{ type: 'booking', id: 'b-1', label: 'Invoice for Rivera' }] }, suggestions: ['Draft a reminder email for the overdue invoices'] } }
      : { answer: 'Here is a draft.', pendingAction: null, link: null, meta: { sources: null, suggestions: [] } };
    await route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      body: sse('status', { text: 'Checking overdue invoices…' }) + sse('reset', {}) + sse('delta', { text: 'You have ' }) + sse('delta', { text: '1 overdue invoice.' }) + sse('done', done),
    });
  });

  await page.getByRole('button', { name: /GigWorks Assistant|AI/ }).first().click();
  await expect(page.getByTestId('assistant-modal')).toBeVisible();
  await page.getByTestId('assistant-input-textarea').fill('Show my overdue invoices');
  await page.getByTestId('assistant-send-button').click();

  await expect(page.getByTestId('assistant-sources')).toContainText('Checked overdue invoices.');
  await expect(page.getByTestId('assistant-source-link')).toHaveText('Invoice for Rivera');
  const suggestion = page.getByTestId('assistant-suggestions').getByRole('button', { name: 'Draft a reminder email for the overdue invoices' });
  await expect(suggestion).toBeVisible();

  await suggestion.click();
  await expect(page.getByText('Here is a draft.')).toBeVisible();
  expect(asked).toEqual(['Show my overdue invoices', 'Draft a reminder email for the overdue invoices']);
  // Suggestions belong to the latest answer only.
  await expect(page.getByTestId('assistant-suggestions')).toHaveCount(0);
});

test('the real streaming endpoint sends server-sent events with a final result', async ({ page }) => {
  await signIn(page);
  // The model is not configured in the test environment, so this takes the built-in
  // training answer: it still has to arrive as a proper event stream, flushed to the browser.
  const result = await page.evaluate(async () => {
    const res = await fetch('http://127.0.0.1:4100/api/assistant/ask-stream', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'How do I build a stage plot?' }) });
    return { status: res.status, type: res.headers.get('content-type'), text: await res.text() };
  });
  expect(result.status).toBe(200);
  expect(result.type).toContain('text/event-stream');
  expect(result.text).toContain('event: done');
  const payload = JSON.parse(result.text.split('event: done\ndata: ')[1].split('\n')[0]);
  expect(payload.answer).toMatch(/stage plot/i);

  const missing = await page.evaluate(async () => (await fetch('http://127.0.0.1:4100/api/assistant/ask-stream', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status);
  expect(missing).toBe(400);
});
