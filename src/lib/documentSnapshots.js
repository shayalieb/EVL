import { DEFAULT_ACCENT_COLOR } from './colorTheme.js';

// The frozen documents a booking sends. Pure so the browser and the server-side assistant
// (server/src/lib/documentSnapshots.js) can be checked against each other in a test.

const clientFields = (client) => (client ? { firstName: client.firstName, lastName: client.lastName, email: client.email, phone: client.phone } : null);
const withoutNotes = (booking) => ({ ...booking, notes: undefined });

export function buildProposalSnapshot({ businessInfo, client, patch }) {
  return {
    businessInfo,
    client: clientFields(client),
    booking: {
      eventName: patch.eventName,
      eventType: patch.eventType,
      eventDate: patch.eventDate,
      guestCount: patch.guestCount,
      venue: patch.venue,
      depositAmount: patch.depositAmount,
      depositDueDate: patch.depositDueDate,
      depositPaid: patch.depositPaid,
      brideName: patch.brideName,
      groomName: patch.groomName,
    },
    proposal: {
      hours: patch.proposal?.hours,
      lineItems: patch.proposal?.lineItems || [],
      offerings: patch.proposal?.offerings || [],
      sections: patch.proposal?.sections || [],
    },
  };
}

// `acceptedSnapshot` is the accepted proposal's snapshot when the contract starts from one; `form` is the booking form.
export function buildContractSnapshot({ businessInfo, client, form, acceptedSnapshot, hours, lineItems, offerings, title, sections }) {
  return {
    businessInfo: acceptedSnapshot?.businessInfo || businessInfo,
    client: acceptedSnapshot?.client || clientFields(client) || {},
    // A proposal accepted before notes were kept off client documents still carries them in its snapshot.
    booking: acceptedSnapshot?.booking ? withoutNotes(acceptedSnapshot.booking) : {
      eventName: form.eventName,
      eventType: form.eventType,
      eventDate: form.eventDate,
      guestCount: form.guestCount,
      venue: form.venue,
      depositAmount: form.depositAmount === '' ? null : Number(form.depositAmount),
      depositDueDate: form.depositDueDate,
      depositPaid: form.depositPaid,
      brideName: form.brideName,
      groomName: form.groomName,
    },
    hours,
    lineItems,
    offerings,
    title,
    sections,
    style: {
      accentColor: businessInfo?.accentColor || DEFAULT_ACCENT_COLOR,
      documentLayout: businessInfo?.documentLayout,
      documentTextScale: businessInfo?.documentTextScale,
    },
  };
}
