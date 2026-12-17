import { prisma } from './prisma.js';
import { normalizeValidEmail } from './emailAddress.js';
import { resolveLinkExpiration } from './linkExpiration.js';
import { sendMail, resolveFromHeader, escapeHtml, buildActionEmailHtml } from './mailer.js';
import { brandingFor, contractSnapshot, documentTotal, proposalSnapshot } from './documentSnapshots.js';
import { createProposalResponseRecord, withdrawProposalResponseRecord } from '../routes/proposalResponses.js';
import { createContractRecord, emailContractLink } from '../routes/contracts.js';

// Sending a proposal or contract from chat. The booking page builds these in the browser; here the
// server builds the same frozen snapshot from the saved booking, so what the client receives matches
// what the page would have sent. The proposal email carries a link to review online (the page also
// attaches a PDF, which only a browser can render).

class AssistantSendError extends Error {
  name = 'AssistantSendError';
}

export const assistantSendTools = [
  {
    name: 'propose_send_proposal',
    description: "Propose emailing a booking's proposal to its client for review and acceptance. Uses the saved proposal on the booking and the client's email. Use a bookingId from a lookup. Requires confirmation.",
    input_schema: { type: 'object', properties: { bookingId: { type: 'string' } }, required: ['bookingId'] },
  },
  {
    name: 'propose_send_contract',
    description: "Propose emailing a booking's contract to its client for signature, built from the accepted proposal (or the booking's saved proposal). Only for a booking with no contract yet. Requires confirmation.",
    input_schema: { type: 'object', properties: { bookingId: { type: 'string' } }, required: ['bookingId'] },
  },
];

export const assistantSendPermissions = { propose_send_proposal: ['manageBookings'], propose_send_contract: ['manageBookings'] };
export const assistantSendToolNames = Object.keys(assistantSendPermissions);
export const isAssistantSendAction = (name) => name in assistantSendPermissions;

const money = (value) => Number(value || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const frontendUrl = () => process.env.FRONTEND_URL || 'http://localhost:5173';

async function loadContext(db, accountId, bookingId) {
  const booking = typeof bookingId === 'string' && bookingId ? await db.booking.findFirst({ where: { id: bookingId, accountId, deletedAt: null } }) : null;
  if (!booking) throw new AssistantSendError('Booking not found.');
  const [client, accountData, account, latestProposal, contract] = await Promise.all([
    booking.clientId ? db.client.findFirst({ where: { id: booking.clientId, accountId } }) : null,
    db.accountData.findUnique({ where: { accountId }, select: { data: true } }),
    db.account.findUnique({ where: { id: accountId }, select: { planTier: true } }),
    db.proposalResponse.findFirst({ where: { accountId, bookingId }, orderBy: { createdAt: 'desc' } }),
    db.contract.findFirst({ where: { accountId, bookingId }, orderBy: { createdAt: 'desc' }, select: { id: true, status: true } }),
  ]);
  const group = account?.planTier === 'agency' && booking.groupId ? await db.agencyGroup.findFirst({ where: { id: booking.groupId, accountId } }) : null;
  const data = accountData?.data || {};
  return { booking, client, latestProposal, contract, contractTemplate: data.contractTemplate, businessInfo: brandingFor(data.businessInfo, group) };
}

function assertSendable(context, kind) {
  const { booking, client, latestProposal, contract } = context;
  const email = normalizeValidEmail(client?.email);
  if (!email) throw new AssistantSendError("This booking's client needs a valid email address before anything can be sent.");
  const proposal = booking.proposal || {};
  const total = documentTotal(proposal.lineItems, proposal.offerings);
  if (kind === 'proposal') {
    if (!booking.proposal) throw new AssistantSendError('This booking has no proposal yet. Open the booking and build one first.');
    if (!(total > 0)) throw new AssistantSendError('The proposal has no pricing yet, so I will not send it. Add offerings on the booking first.');
    if (latestProposal?.status === 'accepted') throw new AssistantSendError('The client already accepted this proposal. Open the booking if you need to send a revised one.');
  } else {
    if (contract) throw new AssistantSendError('This booking already has a contract. Open the booking to send a revision or addendum.');
    const source = latestProposal?.status === 'accepted' ? latestProposal.snapshot?.proposal : proposal;
    if (!(documentTotal(source?.lineItems, source?.offerings) > 0)) throw new AssistantSendError('There is nothing priced to put in a contract yet. Build or accept a proposal first.');
  }
  return { email, name: `${client.firstName || ''} ${client.lastName || ''}`.trim() };
}

export async function buildAssistantSendDraft(accountId, name, input) {
  const kind = name === 'propose_send_proposal' ? 'proposal' : 'contract';
  const context = await loadContext(prisma, accountId, input.bookingId);
  const { email } = assertSendable(context, kind);
  const { booking, latestProposal } = context;
  const accepted = kind === 'contract' && latestProposal?.status === 'accepted';
  const source = kind === 'contract' && accepted ? latestProposal.snapshot?.proposal : booking.proposal;
  const total = documentTotal(source?.lineItems, source?.offerings);
  const label = booking.eventName || 'this booking';
  const basis = kind === 'contract' ? (accepted ? ' from the accepted proposal' : ' from the booking’s current proposal (the client has not accepted one yet)') : '';
  return {
    type: kind === 'proposal' ? 'send_proposal' : 'send_contract',
    description: `Email ${kind === 'proposal' ? (latestProposal ? 'a revised proposal' : 'the proposal') : 'the contract'} for ${label}${booking.eventDate ? ` (${booking.eventDate})` : ''} to ${email} — ${money(total)}${basis}`,
    fields: { bookingId: booking.id, expectedUpdatedAt: booking.updatedAt.toISOString(), expectedTotal: total },
  };
}

function assertUnchanged(context, fields) {
  const { booking } = context;
  if (fields.expectedUpdatedAt && booking.updatedAt.toISOString() !== fields.expectedUpdatedAt) throw new AssistantSendError('This booking changed after the Assistant prepared the send. Ask me to prepare it again.');
}

export async function sendProposalAction(accountId, userId, fields, db = prisma) {
  const context = await loadContext(db, accountId, fields.bookingId);
  assertUnchanged(context, fields);
  const { email, name } = assertSendable(context, 'proposal');
  const { booking } = context;
  const snapshot = proposalSnapshot({ businessInfo: context.businessInfo, client: context.client, booking });
  const previousProposal = booking.proposal;
  const { proposalResponse, token } = await createProposalResponseRecord(db, {
    accountId, userId, bookingId: booking.id, normalizedRecipientEmail: email, recipientName: name, snapshot, manual: false,
    resolvedExpiration: resolveLinkExpiration(undefined, { defaultPreset: '14_days' }),
  });
  await db.booking.update({ where: { id: booking.id }, data: { proposal: { ...(booking.proposal || {}), sentAt: new Date().toISOString(), sentTo: email } } });
  const respondLink = `${frontendUrl()}/proposal/${token}`;

  return {
    id: booking.id, proposalResponseId: proposalResponse.id,
    afterCommit: async () => {
      const fromName = context.businessInfo?.name || 'GigWorks';
      const eventLine = [booking.eventType ? `your ${booking.eventType.toLowerCase()}` : 'your event', booking.eventDate ? `on ${booking.eventDate}` : null].filter(Boolean).join(' ');
      try {
        await sendMail({
          tracking: { accountId, bookingId: booking.id },
          from: await resolveFromHeader({ accountId, fromName, localPart: 'proposals' }),
          to: email,
          subject: `Proposal #${proposalResponse.displayNumber} from ${fromName}`,
          html: buildActionEmailHtml({
            businessInfo: context.businessInfo,
            heading: 'Your proposal is ready',
            bodyHtml: `<p>Hi ${escapeHtml(context.client.firstName) || 'there'},</p><p>${escapeHtml(fromName)} has sent you proposal #${proposalResponse.displayNumber} for ${escapeHtml(eventLine)}.</p><p><strong>Proposal total: ${escapeHtml(money(documentTotal(booking.proposal?.lineItems, booking.proposal?.offerings)))}</strong></p><p>Open it to review every detail and respond.</p>`,
            buttonText: 'Review and respond to the proposal',
            buttonUrl: respondLink,
          }),
        });
        return { respondLink };
      } catch (error) {
        // Same rule as the page: a proposal the client never received must not stay marked as sent.
        console.error(`Assistant proposal email failed for ${proposalResponse.id}:`, error.message);
        await withdrawProposalResponseRecord(prisma, { accountId, id: proposalResponse.id }).catch(() => {});
        await prisma.booking.update({ where: { id: booking.id }, data: { proposal: previousProposal ?? null } }).catch(() => {});
        return { emailError: `The proposal was not sent: ${error.message || 'the email could not be delivered'}. Nothing was recorded, so it can be prepared again.` };
      }
    },
  };
}

export async function sendContractAction(accountId, userId, fields, db = prisma) {
  const context = await loadContext(db, accountId, fields.bookingId);
  assertUnchanged(context, fields);
  const { email, name } = assertSendable(context, 'contract');
  const { booking, latestProposal } = context;
  const accepted = latestProposal?.status === 'accepted' ? latestProposal.snapshot : null;
  const snapshot = contractSnapshot({ businessInfo: context.businessInfo, client: context.client, booking, accepted, contractTemplate: context.contractTemplate });
  const created = await createContractRecord(db, {
    accountId, userId, bookingId: booking.id, normalizedRecipientEmail: email, recipientName: name, snapshot, terms: '', manual: false,
    resolvedExpiration: resolveLinkExpiration(undefined, { defaultPreset: '30_days' }), previousContract: null,
  });
  return {
    id: booking.id, contractId: created.contract.id,
    afterCommit: async () => {
      const { emailError, signUrl } = await emailContractLink({ accountId, bookingId: booking.id, snapshot, contract: created.contract, created, normalizedRecipientEmail: email, recipientName: name });
      return { emailError, signLink: signUrl };
    },
  };
}
