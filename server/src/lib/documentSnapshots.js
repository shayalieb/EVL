import { randomUUID } from 'node:crypto';

// Server-side twins of BookingFormPage's buildProposalSnapshot / buildContractSnapshot, used when the
// assistant sends a document without the booking page open. A parity test (documentSnapshots.test.js)
// compares these against the page's own pure builders so the two cannot quietly drift apart.

const DEFAULT_ACCENT_COLOR = '#4f46e5';
const ESIGN_TITLE = 'Electronic Signature Consent';
const ESIGN_TEXT = 'By signing this document electronically, all parties agree that their electronic signature is the legal equivalent of a handwritten signature, and consent to conduct this transaction electronically. Electronic records of this agreement are as valid, binding, and enforceable as a signed paper original, consistent with the U.S. Electronic Signatures in Global and National Commerce Act (E-SIGN) and applicable state law.';

const asList = (value) => (Array.isArray(value) ? value : []);

export function withDefaultEsignSection(sections) {
  if (sections.some((section) => section.title === ESIGN_TITLE)) return sections;
  return [...sections, { id: `section-${randomUUID()}`, title: ESIGN_TITLE, text: ESIGN_TEXT, value: '' }];
}

// Account letterhead, replaced by the managed group's stationery for agency bookings (mirrors useAgencyBranding).
export function brandingFor(accountBusinessInfo, group) {
  if (!group) return accountBusinessInfo || {};
  const stationery = group.stationery || {};
  return { ...(accountBusinessInfo || {}), ...stationery, name: stationery.businessName || group.name, logo: group.logo || accountBusinessInfo?.logo || '' };
}

export function clientForSnapshot(client) {
  return client ? { firstName: client.firstName, lastName: client.lastName, email: client.email, phone: client.phone } : null;
}

// What the client sees of the booking: never internal notes.
export function proposalSnapshot({ businessInfo, client, booking }) {
  const proposal = booking.proposal || {};
  return {
    businessInfo,
    client: clientForSnapshot(client),
    booking: {
      eventName: booking.eventName,
      eventType: booking.eventType,
      eventDate: booking.eventDate,
      guestCount: booking.guestCount,
      venue: booking.venue,
      depositAmount: booking.depositAmount,
      depositDueDate: booking.depositDueDate,
      depositPaid: booking.depositPaid,
      brideName: booking.brideName,
      groomName: booking.groomName,
    },
    proposal: {
      hours: proposal.hours,
      lineItems: proposal.lineItems || [],
      offerings: clientOfferings(proposal.offerings),
      sections: proposal.sections || [],
    },
  };
}

// `accepted` is the newest accepted proposal's snapshot, when there is one; otherwise the booking's own proposal.
export function contractSnapshot({ businessInfo, client, booking, accepted, contractTemplate }) {
  const source = accepted?.proposal || booking.proposal || {};
  const clientFacing = accepted?.booking ? { ...accepted.booking, notes: undefined } : null;
  return {
    businessInfo: accepted?.businessInfo || businessInfo,
    client: accepted?.client || clientForSnapshot(client) || {},
    booking: clientFacing || {
      eventName: booking.eventName,
      eventType: booking.eventType,
      eventDate: booking.eventDate,
      guestCount: booking.guestCount,
      venue: booking.venue,
      depositAmount: booking.depositAmount === '' ? null : booking.depositAmount,
      depositDueDate: booking.depositDueDate,
      depositPaid: booking.depositPaid,
      brideName: booking.brideName,
      groomName: booking.groomName,
    },
    hours: source.hours || '',
    lineItems: asList(source.lineItems),
    offerings: clientOfferings(source.offerings),
    title: contractTemplate?.title || 'Event Contract',
    // The proposal's own sections win; the account template only fills in when the proposal has none.
    sections: withDefaultEsignSection(asList(booking.proposal?.sections).length ? booking.proposal.sections : asList(contractTemplate?.sections)),
    style: {
      accentColor: businessInfo?.accentColor || DEFAULT_ACCENT_COLOR,
      documentLayout: businessInfo?.documentLayout,
      documentTextScale: businessInfo?.documentTextScale,
    },
  };
}

// An ensemble line carries its members, their rate tiers and any package price so the price can follow the rate chosen for
// the gig. That is internal: a client sees the instruments and the total, never who is booked or what each is paid.
const INTERNAL_OFFERING_FIELDS = ['members', 'packagePrice', 'groupId'];
export function clientOfferings(offerings) {
  return asList(offerings).map((offering) => {
    if (!offering || typeof offering !== 'object') return offering;
    const copy = { ...offering };
    for (const field of INTERNAL_OFFERING_FIELDS) delete copy[field];
    return copy;
  });
}

export const documentTotal = (lineItems, offerings) =>
  asList(lineItems).reduce((sum, item) => sum + (Number(item?.amount) || 0), 0)
  + asList(offerings).reduce((sum, offering) => {
    if (!offering) return sum;
    return sum + (offering.type === 'perUnit' ? (Number(offering.unitCount) || 0) * (Number(offering.ratePerUnit) || 0) : Number(offering.amount) || 0);
  }, 0);
