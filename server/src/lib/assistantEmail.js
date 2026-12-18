import { computeOfferingTotal } from './offeringPricing.js';
import { prisma } from './prisma.js';
import { normalizeValidEmail } from './emailAddress.js';
import { escapeHtml, resolveFromHeader, buildActionEmailHtml, sendMail } from './mailer.js';
import { statusBucket } from './inquiryStatusBucket.js';
import { brandingForGroupId } from './groupBranding.js';

class AssistantEmailDraftError extends Error {
  name = 'AssistantEmailDraftError';
}

const MAX_RECIPIENTS = 10;
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const textToHtml = (text) => escapeHtml(text).replace(/\r?\n/g, '<br>');

export const assistantEmailTools = [
  {
    name: 'propose_staffing_email',
    description: 'Draft an availability email or a follow-up to pending, previously contacted contractors who have not replied. Use real event and contractor IDs from lookups. Leave contractorIds out on a follow-up to include all eligible contractors.',
    input_schema: {
      type: 'object',
      properties: {
        eventId: { type: 'string' },
        followUp: { type: 'boolean' },
        contractorIds: { type: 'array', items: { type: 'string' }, maxItems: MAX_RECIPIENTS },
        subject: { type: 'string' },
        body: { type: 'string', description: 'Plain text, without a greeting. Use verified facts shared by all recipients. For an availability request ask for a reply. Do not include private notes, compensation, or invented links.' },
      },
      required: ['eventId', 'followUp', 'subject', 'body'],
    },
  },
  {
    name: 'propose_pricing_email',
    description: 'Draft an informational price update for the recipient of the latest proposal for a booking, or its primary client if no proposal was sent. Use only an exact USD total explicitly provided by the user. This action only emails the update.',
    input_schema: {
      type: 'object',
      properties: { bookingId: { type: 'string' }, revisedTotal: { type: 'number' } },
      required: ['bookingId', 'revisedTotal'],
    },
  },
];

export const assistantEmailPermissions = {
  propose_staffing_email: ['manageBookings', 'manageEvents', 'viewContractors'],
  propose_pricing_email: ['manageBookings', 'viewClients'],
};

export function isAssistantEmailAction(type) {
  return type === 'staffing_email' || type === 'pricing_email';
}

async function staffingDraft(accountId, input, db) {
  const subject = typeof input.subject === 'string' ? input.subject.replace(/[\r\n]+/g, ' ').trim() : '';
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  const ids = [...new Set(Array.isArray(input.contractorIds) ? input.contractorIds.filter((id) => typeof id === 'string' && id) : [])];
  if (typeof input.eventId !== 'string' || !subject || subject.length > 300 || !body || body.length > 5000 || ids.length > MAX_RECIPIENTS || (!input.followUp && !ids.length)) {
    throw new AssistantEmailDraftError('Choose an event and up to 10 contractors, and provide a subject and message.');
  }
  const event = await db.event.findFirst({
    where: { id: input.eventId, accountId, deletedAt: null, completedAt: null },
    select: { id: true, name: true, eventDate: true, contractorBookings: true },
  });
  if (!event) throw new AssistantEmailDraftError('Choose an active event before preparing staffing emails.');

  let recipientIds = ids;
  const contactedAddresses = new Map();
  if (input.followUp) {
    const accountData = await db.accountData.findUnique({ where: { accountId }, select: { data: true } });
    const statuses = accountData?.data?.inquiryStatuses || [];
    const pending = (event.contractorBookings || []).filter((item) => statusBucket(statuses.find((status) => status.id === item.inquiryStatusId)) === 'tentative');
    const pendingIds = pending.map((item) => item.contractorId).filter((id) => id && (!ids.length || ids.includes(id)));
    const threads = await db.emailThread.findMany({
      where: { accountId, eventId: event.id, contractorId: { in: pendingIds } },
      select: {
        contractorId: true, contractorEmail: true,
        messages: { where: { channel: 'email' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { direction: true, deliveryStatus: true } },
      },
    });
    for (const thread of threads) {
      const [last] = thread.messages;
      if (last?.direction === 'outbound' && ['sent', 'delivered'].includes(last.deliveryStatus)) {
        contactedAddresses.set(thread.contractorId, normalizeValidEmail(thread.contractorEmail));
      }
    }
    recipientIds = [...contactedAddresses.keys()];
    if (!recipientIds.length) throw new AssistantEmailDraftError('No pending contractors qualify for a follow-up. Check the event’s staffing responses.');
    if (recipientIds.length > MAX_RECIPIENTS) throw new AssistantEmailDraftError('Choose up to 10 pending contractors for this follow-up.');
  }

  const contractors = await db.contractor.findMany({
    where: { accountId, id: { in: recipientIds } },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
  const messages = contractors.sort((a, b) => a.id.localeCompare(b.id)).map((contractor) => ({
    contractorId: contractor.id,
    to: normalizeValidEmail(contractor.email),
    subject,
    body: `Hi ${contractor.firstName?.trim() || 'there'},\n\n${body}`,
  }));
  if (messages.length !== recipientIds.length || messages.some((message) => !message.to)) throw new AssistantEmailDraftError('Each selected contractor needs a valid email address.');
  if (input.followUp && messages.some(({ contractorId, to }) => contactedAddresses.get(contractorId) !== to)) {
    throw new AssistantEmailDraftError('A contractor’s address changed since the last email. Prepare a new availability request for that contractor.');
  }
  if (new Set(messages.map((message) => message.to)).size !== messages.length) throw new AssistantEmailDraftError('Some selected contractors share an email address. Choose one per address.');

  return {
    description: `${input.followUp ? 'Follow up on staffing' : 'Email contractors about availability'} for ${event.name || 'this event'}${event.eventDate ? ` (${event.eventDate})` : ''}`,
    messages,
  };
}

async function pricingDraft(accountId, input, db) {
  if (typeof input.bookingId !== 'string' || typeof input.revisedTotal !== 'number' ||
      !Number.isFinite(input.revisedTotal) || input.revisedTotal <= 0 || input.revisedTotal >= 1e9 ||
      Math.abs(input.revisedTotal * 100 - Math.round(input.revisedTotal * 100)) > 1e-5) {
    throw new AssistantEmailDraftError('Choose a booking and provide a positive USD total in dollars and cents.');
  }
  const booking = await db.booking.findFirst({
    where: { id: input.bookingId, accountId, deletedAt: null, completedAt: null },
    select: { clientId: true, eventName: true },
  });
  if (!booking) throw new AssistantEmailDraftError('Choose an active booking before preparing a pricing email.');
  const proposal = await db.proposalResponse.findFirst({
    where: { accountId, bookingId: input.bookingId, sentAt: { not: null }, status: { in: ['sent', 'accepted', 'revision_requested'] } },
    orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
    select: { id: true, recipientEmail: true, snapshot: true },
  });
  const client = !proposal && booking.clientId ? await db.client.findFirst({
    where: { id: booking.clientId, accountId }, select: { email: true },
  }) : null;
  const to = normalizeValidEmail(proposal ? proposal.recipientEmail : client?.email);
  if (!to) throw new AssistantEmailDraftError('The booking needs a valid proposal recipient or primary client email address.');
  const total = currency.format(input.revisedTotal);
  const name = booking.eventName?.trim() || 'your event';
  const subject = `Pricing update for ${name}`.replace(/[\r\n]+/g, ' ').slice(0, 300);

  const savedPricing = proposal?.snapshot?.proposal;
  const lineItems = Array.isArray(savedPricing?.lineItems) ? savedPricing.lineItems : [];
  const offerings = Array.isArray(savedPricing?.offerings) ? savedPricing.offerings : [];
  // Mirrors BookingFormPage's computeGrandTotal — a proposal's total is exactly
  // line items + offerings. If the snapshot ever carries other price
  // adjustments, omit the comparison rather than show a figure that may be wrong.
  const hasOtherPricing = ['discount', 'discounts', 'tax', 'taxRate', 'fees', 'deposit'].some((key) => savedPricing?.[key] != null);
  const previousTotal = !hasOtherPricing && (lineItems.length || offerings.length)
    ? currency.format(lineItems.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0) + offerings.reduce((sum, offering) => sum + computeOfferingTotal(offering), 0))
    : null;
  return {
    description: `Email a pricing update of ${total} for ${name}.${previousTotal ? ` Previously quoted total ${previousTotal}.` : ''} The saved proposal needs a separate edit for this price to appear there.`,
    messages: [{ to, subject, body: `Hello,\n\nThe updated total for ${name} is ${total}. Please reply if you have any questions.\n\nThank you!` }],
    proposalId: proposal?.id || null,
  };
}

export async function buildAssistantEmailDraft(accountId, type, input, db = prisma) {
  return type === 'staffing_email' ? staffingDraft(accountId, input, db) : pricingDraft(accountId, input, db);
}

export async function sendAssistantPricingEmail({ accountId, userId, bookingId, message }) {
  const accountData = await prisma.accountData.findUnique({ where: { accountId }, select: { data: true } });
  const booking = bookingId ? await prisma.booking.findFirst({ where: { id: bookingId, accountId }, select: { groupId: true } }) : null;
  const businessInfo = await brandingForGroupId(accountId, booking?.groupId, accountData?.data?.businessInfo);
  const from = await resolveFromHeader({ accountId, fromName: businessInfo.name, localPart: 'hello' });
  const body = textToHtml(message.body);
  try {
    return await sendMail({
      from, to: message.to, subject: message.subject, html: buildActionEmailHtml({ businessInfo, bodyHtml: body }),
      tracking: { accountId, sentByUserId: userId, bookingId, body },
    });
  } catch (error) {
    // Anything but a timeout means the provider rejected it or it never left.
    if (!error.timedOut) error.notSent = true;
    throw error;
  }
}

export { textToHtml as assistantEmailBodyHtml };
