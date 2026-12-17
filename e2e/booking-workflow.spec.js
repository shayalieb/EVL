import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';
import { prisma } from '../server/src/lib/prisma.js';

// One booking walked through inquiry -> proposal -> contract -> invoice, asserting at every
// hand-off that the details the previous step held arrive intact. Only outgoing email is stubbed.
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const VENUE = { venueName: 'Grand Ballroom', address1: '12 Harbor Road', address2: 'Suite 4', city: 'Brooklyn', state: 'NY', zip: '11201', venueContactName: 'Vera Venue', venueContactEmail: 'vera@venue.test' };

async function csrf(page) {
  const cookies = await page.context().cookies();
  return decodeURIComponent(cookies.find((c) => c.name === 'csrf_token')?.value || '');
}
async function api(page, method, path, data) {
  const response = await page.context().request.fetch(`http://127.0.0.1:4100${path}`, { method, data, headers: { 'X-CSRF-Token': await csrf(page) } });
  const text = await response.text();
  return { status: response.status(), json: text ? JSON.parse(text) : null };
}
async function publicApi(page, method, path, data) {
  const response = await page.context().request.fetch(`http://127.0.0.1:4100${path}`, { method, data, headers: { 'X-CSRF-Token': 'public' , Cookie: 'csrf_token=public' } });
  const text = await response.text();
  return { status: response.status(), json: text ? JSON.parse(text) : null };
}

test.describe('inquiry to invoice keeps every detail', () => {
  let accountId;
  let originalTier;
  let groupId;

  test.beforeAll(async () => {
    const account = await prisma.account.findFirst({ where: { memberships: { some: { user: { email: E2E.email } } } } });
    accountId = account.id;
    originalTier = account.planTier;
    await prisma.account.update({ where: { id: accountId }, data: { planTier: 'agency' } });
    groupId = (await prisma.agencyGroup.create({ data: { accountId, name: 'Workflow Group' } })).id;
  });
  test.afterAll(async () => {
    await prisma.agencyGroup.deleteMany({ where: { accountId } });
    await prisma.account.update({ where: { id: accountId }, data: { planTier: originalTier } });
  });

  test('details and custom items flow through every document', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/auth');
    await page.getByTestId('auth-signin-email-input').fill(E2E.email);
    await page.getByTestId('auth-signin-password-input').fill(E2E.password);
    await page.getByTestId('auth-signin-submit-button').click();
    await expect(page).toHaveURL(/\/home/);

    // ---- 1. Inquiry -> booking (group, venue, names) ----
    const created = await api(page, 'POST', '/api/inquiry-links', { groupId });
    expect(created.status).toBe(201);
    const inquiryToken = created.json.inquiryLink.split('/').pop();
    const submitted = await publicApi(page, 'POST', `/api/inquiry/${inquiryToken}/submit`, {
      firstName: 'Wendy', lastName: 'Workflow', email: 'wendy.workflow@e2e.test', phone: '5551230000',
      eventDate: '2027-06-12', eventType: 'Wedding', brideName: 'Wendy Workflow', groomName: 'Walter Workflow',
      eventName: 'Workflow Wedding', details: 'Outdoor ceremony, then reception.', ...VENUE,
    });
    expect(submitted.status, JSON.stringify(submitted.json)).toBeLessThan(300);
    const link = (await api(page, 'GET', '/api/inquiry-links')).json.links.find((item) => item.status === 'submitted' && item.response?.email === 'wendy.workflow@e2e.test');
    expect(link.groupId).toBe(groupId);
    const applied = await api(page, 'POST', `/api/inquiry-links/${link.id}/apply`, { createNewClient: true });
    expect(applied.status, JSON.stringify(applied.json)).toBe(200);
    const bookingId = applied.json.bookingId;
    const booking = (await api(page, 'GET', `/api/bookings/${bookingId}`)).json.booking;
    expect(booking.groupId).toBe(groupId);
    expect(booking).toMatchObject({ eventDate: '2027-06-12', eventType: 'Wedding', brideName: 'Wendy Workflow', groomName: 'Walter Workflow' });
    expect(booking.eventName).toContain('Workflow');
    expect(booking.venue).toMatchObject({ name: 'Grand Ballroom', address1: '12 Harbor Road', address2: 'Suite 4', city: 'Brooklyn', state: 'NY', zip: '11201', contactName: 'Vera Venue', contactEmail: 'vera@venue.test' });
    expect(booking.notes).toContain('Outdoor ceremony');
    await api(page, 'PATCH', `/api/bookings/${bookingId}`, { guestCount: '120', depositAmount: 500, depositDueDate: '2027-02-01' });
    const eventName = booking.eventName;

    // ---- 2. Proposal: custom items and sections ----
    await page.route('**/api/email/send', async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.fulfill({ json: { ok: true } }); });
    await page.goto(`/bookings/${bookingId}?tab=proposal`);
    await page.getByTestId('booking-form-push-to-proposal-button').click();
    for (const [name, amount] of [['Custom lighting', '300'], ['Custom photo booth', '450']]) {
      await page.getByTestId('booking-form-offering-add-button').filter({ visible: true }).click();
      await page.getByTestId('offering-picker-modal-quick-item-button').click();
      await page.getByTestId('offering-picker-quick-item-name-input').fill(name);
      await page.getByTestId('offering-picker-quick-item-amount-input').fill(amount);
      await page.getByTestId('offering-picker-quick-item-add-button').click();
    }
    await page.getByTestId('booking-form-section-new-title-input').filter({ visible: true }).fill('Custom cancellation terms');
    await page.getByTestId('booking-form-section-new-text-textarea').filter({ visible: true }).fill('Full refund up to 30 days out.');
    await page.getByTestId('booking-form-section-add-button').filter({ visible: true }).click();

    let respondLink = '';
    page.on('response', async (response) => {
      if (response.url().endsWith('/api/proposal-responses') && response.request().method() === 'POST') respondLink = (await response.json()).respondLink;
    });
    const sendProposal = page.getByTestId('booking-form-proposal-send-button');
    await sendProposal.click();
    // Sending to a client always asks first, naming the recipient.
    await expect(page.getByText('Send this proposal?')).toBeVisible();
    // Backing out sends nothing and leaves the button idle.
    await expect(page.getByRole('dialog')).toContainText('wendy.workflow@e2e.test');
    await page.getByTestId('confirm-dialog-cancel-button').click();
    await expect(sendProposal).toHaveText('Send Proposal');
    await sendProposal.click();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(sendProposal).toHaveText('Sending…'); // loader while the send is in flight
    await expect(sendProposal).toBeDisabled();
    await expect(sendProposal).toHaveText('Resend Proposal', { timeout: 20_000 });

    const proposal = (await api(page, 'GET', `/api/proposal-responses?bookingId=${bookingId}`)).json.proposalResponse;
    expect(proposal.snapshot.booking).toMatchObject({ eventName, eventDate: '2027-06-12', eventType: 'Wedding', guestCount: '120', brideName: 'Wendy Workflow', groomName: 'Walter Workflow' });
    expect(proposal.snapshot.booking.venue).toMatchObject({ name: 'Grand Ballroom', address1: '12 Harbor Road', city: 'Brooklyn', state: 'NY', zip: '11201' });
    expect(proposal.snapshot.client).toMatchObject({ firstName: 'Wendy', email: 'wendy.workflow@e2e.test' });
    const proposalItems = proposal.snapshot.proposal;
    expect([...(proposalItems.lineItems || []), ...(proposalItems.offerings || [])].map((i) => i.name)).toEqual(expect.arrayContaining(['Custom lighting', 'Custom photo booth']));
    expect(proposalItems.sections.map((s) => s.title)).toContain('Custom cancellation terms');

    // The client accepts from the public page.
    expect(respondLink).toContain('/proposal/');
    const accepted = await publicApi(page, 'POST', `/api/proposal-respond/${respondLink.split('/').pop()}/respond`, { action: 'accept', note: 'Looks great' });
    expect(accepted.status, JSON.stringify(accepted.json)).toBe(200);

    // ---- 3. Contract: same details, same custom items and sections ----
    await page.goto(`/bookings/${bookingId}?tab=contract`);
    const contractRows = page.getByTestId('booking-form-offering-name-input').filter({ visible: true });
    await expect(contractRows.first()).toBeVisible();
    const rowValues = await contractRows.evaluateAll((nodes) => nodes.map((node) => node.value));
    expect(rowValues).toEqual(expect.arrayContaining(['Custom lighting', 'Custom photo booth']));
    const sectionTitles = await page.getByTestId('booking-form-section-title-input').filter({ visible: true }).evaluateAll((nodes) => nodes.map((node) => node.value));
    expect(sectionTitles).toContain('Custom cancellation terms');

    let signLink = '';
    page.on('response', async (response) => {
      if (response.url().endsWith('/api/contracts') && response.request().method() === 'POST') signLink = (await response.json()).signLink;
    });
    await page.route('**/api/contracts', async (route) => { if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 700)); await route.fallback(); });
    const sendContract = page.getByTestId('booking-form-contract-send-button');
    await sendContract.click();
    await expect(page.getByText('Send this contract?')).toBeVisible();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(sendContract).toHaveText('Sending…');
    await expect(sendContract).toBeDisabled();
    await expect(page.getByTestId('booking-form-contract-what-was-sent-toggle')).toBeVisible({ timeout: 20_000 });

    const contract = (await api(page, 'GET', `/api/contracts?bookingId=${bookingId}`)).json.contract;
    const cs = contract.snapshot;
    expect(cs.booking).toMatchObject({ eventName, eventDate: '2027-06-12', eventType: 'Wedding', guestCount: '120', brideName: 'Wendy Workflow', groomName: 'Walter Workflow' });
    expect(cs.booking.venue).toMatchObject({ name: 'Grand Ballroom', address1: '12 Harbor Road', city: 'Brooklyn', state: 'NY', zip: '11201' });
    expect(cs.client).toMatchObject({ firstName: 'Wendy', email: 'wendy.workflow@e2e.test' });
    expect([...(cs.lineItems || []), ...(cs.offerings || [])].map((i) => i.name)).toEqual(expect.arrayContaining(['Custom lighting', 'Custom photo booth']));
    expect(cs.sections.map((s) => s.title)).toContain('Custom cancellation terms');

    // Both parties sign.
    expect(signLink).toContain('/sign/');
    const clientSigned = await publicApi(page, 'POST', `/api/contract-sign/${signLink.split('/').pop()}/submit`, { email: 'wendy.workflow@e2e.test', signatureName: 'Wendy Workflow', signatureImage: SIGNATURE, consentAccepted: true });
    expect(clientSigned.status, JSON.stringify(clientSigned.json)).toBe(200);
    const ownerSigned = await api(page, 'POST', `/api/contracts/${contract.id}/owner-sign`, { signatureName: 'Browser Owner', signatureImage: SIGNATURE, consentAccepted: true });
    expect(ownerSigned.status, JSON.stringify(ownerSigned.json)).toBe(200);

    // ---- 4. Invoice: financials only ----
    await page.route('**/api/invoices/*/send', async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.fallback(); });
    await page.goto(`/bookings/${bookingId}?tab=invoices`);
    const invoiceRows = page.getByTestId('booking-form-offering-name-input').filter({ visible: true });
    await expect(invoiceRows.first()).toBeVisible();
    expect(await invoiceRows.evaluateAll((nodes) => nodes.map((node) => node.value))).toEqual(expect.arrayContaining(['Custom lighting', 'Custom photo booth']));
    await expect(page.getByText('Custom cancellation terms')).toHaveCount(0); // no contract sections on an invoice
    const sendInvoice = page.getByTestId('booking-form-invoice-send-button');
    await sendInvoice.click();
    await expect(page.getByText('Send this invoice?')).toBeVisible();
    await page.getByTestId('confirm-dialog-confirm-button').click();
    await expect(sendInvoice).toHaveText('Sending…');
    await expect(sendInvoice).toBeDisabled();
    await expect(sendInvoice).toHaveText('Send Invoice', { timeout: 20_000 });

    const invoice = (await api(page, 'GET', `/api/invoices?bookingId=${bookingId}`)).json.invoices[0];
    const is = invoice.snapshot;
    expect(is.client).toMatchObject({ firstName: 'Wendy', email: 'wendy.workflow@e2e.test' });
    expect(is.event).toMatchObject({ name: eventName, type: 'Wedding', date: '2027-06-12' });
    expect(is.event.venue).toContain('Grand Ballroom');
    expect(is.event.venue).toContain('Brooklyn');
    expect(is.lineItems.map((i) => i.name)).toEqual(expect.arrayContaining(['Custom lighting', 'Custom photo booth']));
    expect(is.contractReference).toBeTruthy();
    expect(is.sections).toBeUndefined();
    expect(is.terms).toBeUndefined();
  });
});
