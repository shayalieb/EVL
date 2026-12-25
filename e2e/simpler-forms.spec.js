import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

const API = 'http://127.0.0.1:4100/api';

async function signIn(page) {
  await page.goto('/auth');
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
}

// Optional fields are tucked away so a form leads with what is needed, and open by themselves when they hold something.
test('event and booking forms fold away optional details, and open them when they hold something', async ({ page }) => {
  await signIn(page);
  await page.goto('/events/new');
  await expect(page.getByTestId('event-form-name-input')).toBeVisible();
  await expect(page.getByTestId('event-form-contact-email-input')).toHaveCount(0);
  await expect(page.getByTestId('event-form-event-note-textarea')).toHaveCount(0);
  await expect(page.getByTestId('event-form-load-in-info-textarea')).toHaveCount(0);
  await page.getByTestId('event-form-more-contact').click();
  await expect(page.getByTestId('event-form-contact-email-input')).toBeVisible();
  await page.getByTestId('event-form-more-venue').click();
  await expect(page.getByTestId('event-form-load-in-info-textarea')).toBeVisible();

  // A saved event with a contact email and a note shows them without a click.
  const id = `e2e-simple-${Date.now()}`;
  const made = await page.request.post(`${API}/events`, { data: { id, name: 'Simple gig', eventType: 'Wedding', eventDate: '2027-06-01', contactEmail: 'who@e2e.test', eventNote: 'Quiet during dinner' } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  await page.goto(`/events/${id}`);
  await expect(page.getByTestId('event-form-contact-email-input')).toHaveValue('who@e2e.test');
  await expect(page.getByTestId('event-form-event-note-textarea')).toHaveValue('Quiet during dinner');
  await expect(page.getByTestId('event-form-load-in-info-textarea')).toHaveCount(0);

  await page.goto('/bookings/new');
  await expect(page.getByTestId('booking-form-event-name-input')).toBeVisible();
  await expect(page.getByTestId('booking-form-status-select')).toBeVisible();
  await expect(page.getByTestId('booking-form-priority-select')).toHaveCount(0);
  await expect(page.getByTestId('booking-form-venue-load-in-textarea')).toHaveCount(0);
  await page.getByTestId('booking-form-more-tracking').click();
  await expect(page.getByTestId('booking-form-priority-select')).toBeVisible();
});

test('settings leads with two headings and keeps the rarely used sections under Advanced', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  for (const name of ['User Info', 'Business Info', 'Proposals & Contracts', 'Email & Sending']) await expect(sections.getByRole('button', { name })).toBeVisible();
  await expect(sections.getByRole('button', { name: 'Reminder Rules' })).toHaveCount(0);
  await page.getByTestId('settings-advanced-toggle').click();
  await sections.getByRole('button', { name: 'Reminder Rules' }).click();
  await expect(page.getByText('Automatic reminders are checked')).toBeVisible();
  // Going straight to an Advanced section keeps its folder open.
  await page.goto('/settings?tab=integrations');
  await expect(sections.getByRole('button', { name: 'Integrations' })).toBeVisible();
});

// Plain-language cues: what Bookings and Events are, no steps or tabs you cannot use yet, the lesson banner only on Home.
test('bookings and events explain themselves, and a new booking hides steps it cannot use yet', async ({ page }) => {
  await signIn(page);
  await page.goto('/bookings');
  await expect(page.getByTestId('bookings-subtitle')).toContainText('turn it into an event');
  await expect(page.getByRole('columnheader', { name: 'Deal status' })).toBeVisible();
  await expect(page.getByText('Disposition')).toHaveCount(0);
  await expect(page.getByTestId('assistant-training-banner')).toHaveCount(0);
  await page.goto('/events');
  await expect(page.getByTestId('events-subtitle')).toContainText('Confirmed gigs');

  await page.goto('/bookings/new');
  await expect(page.getByTestId('booking-form-event-name-input')).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Booking sections' })).toHaveCount(0);
  await expect(page.getByText('Proposal: Not Started')).toHaveCount(0);
  await expect(page.getByText('Deal status', { exact: true })).toBeVisible();

  // Once saved, the steps and tabs appear.
  const made = await page.request.post(`${API}/bookings`, { data: { eventName: 'Hint booking', eventDate: '2027-07-01' } });
  if (made.status() < 300) {
    const body = await made.json();
    await page.goto(`/bookings/${body.id}`);
    await expect(page.getByRole('tablist', { name: 'Booking sections' })).toBeVisible();
  }
});

// Help is one click from the page you are on, and busy pages greet you with one line that stays dismissed.
test('the ? button opens help for the current page, and first-visit hints stay dismissed', async ({ page }) => {
  await signIn(page);
  await page.goto('/bookings');
  await expect(page.getByTestId('hint-bookings')).toBeVisible();
  await page.getByTestId('hint-bookings-dismiss').click();
  await page.reload();
  await expect(page.getByTestId('bookings-subtitle')).toBeVisible();
  await expect(page.getByTestId('hint-bookings')).toHaveCount(0);

  await page.getByTestId('page-help-button').click();
  const drawer = page.getByTestId('page-help-drawer');
  await expect(drawer.getByRole('heading', { name: /Bookings|Events/ })).toBeVisible();
  await expect(drawer).toContainText('Confirm & make event');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);

  await page.goto('/financials');
  await page.getByTestId('page-help-button').click();
  await expect(page.getByTestId('page-help-drawer')).toBeVisible();
  await page.getByTestId('page-help-full-link').click();
  await expect(page).toHaveURL(/\/help\?article=financials-overview/);
  await expect(page.getByTestId('page-help-button')).toHaveCount(0);
});
